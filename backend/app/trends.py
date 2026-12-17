"""Daily severity trend calculation.

Kept as pure functions (no database, no clock) so the maths can be unit-tested
directly with hand-built inputs.

Clinical design choices:
* Days are bucketed in the *patient's* timezone. A symptom logged at 23:30 in
  New York belongs to that evening, not to the next UTC day.
* A day with no entries is reported as `None`, never 0. Zero would read as
  "symptom-free", which the data does not tell us; the patient may simply not
  have logged anything.
* Averages are rounded to one decimal place: the 1-10 scale is coarse, and
  more precision would suggest accuracy that self-reported scores do not have.
* Each day also carries its min and max: an average of 5 could be a steady 5
  or a 1 and a 9, which are clinically different days.
* A 7-day rolling average (entry-weighted, over the 7 days ending that day)
  smooths day-to-day noise; it is what clinicians read to judge direction.
  The window reaches 6 days before the chart's first day so even the first
  point has a full week behind it.
"""

from __future__ import annotations

from collections import defaultdict
from collections.abc import Iterable
from dataclasses import dataclass
from datetime import date, datetime, time, timedelta
from zoneinfo import ZoneInfo

from app.models import SymptomLog


ROLLING_DAYS = 7


@dataclass(frozen=True)
class TrendWindow:
    start_date: date
    end_date: date  # inclusive
    start_utc: datetime  # inclusive
    end_utc: datetime  # exclusive
    history_start_utc: datetime  # inclusive; start of the rolling average's look-back


@dataclass(frozen=True)
class DailyAverage:
    day: date
    average_severity: float | None
    entry_count: int
    min_severity: int | None = None
    max_severity: int | None = None
    rolling_average: float | None = None


def trend_window(now: datetime, days: int, tz: ZoneInfo) -> TrendWindow:
    """The last `days` calendar days in `tz`, ending with (and including) today."""
    if days < 1:
        raise ValueError("days must be at least 1")
    today = now.astimezone(tz).date()
    start_date = today - timedelta(days=days - 1)
    start_local = datetime.combine(start_date, time.min, tzinfo=tz)
    end_local = datetime.combine(today + timedelta(days=1), time.min, tzinfo=tz)
    # Local midnight 6 days earlier (not "start minus 144h", which is off by an
    # hour across a daylight-saving change).
    history_local = datetime.combine(start_date - timedelta(days=ROLLING_DAYS - 1), time.min, tzinfo=tz)
    utc = ZoneInfo("UTC")
    return TrendWindow(
        start_date=start_date,
        end_date=today,
        start_utc=start_local.astimezone(utc),
        end_utc=end_local.astimezone(utc),
        history_start_utc=history_local.astimezone(utc),
    )


def daily_averages(logs: Iterable[SymptomLog], window: TrendWindow, tz: ZoneInfo) -> list[DailyAverage]:
    """One point per day in the window, including days with no entries.

    `logs` may include the look-back days before the window; they feed the
    rolling average only, never a day's own figures.
    """
    buckets: dict[date, list[int]] = defaultdict(list)
    for log in logs:
        buckets[log.timestamp.astimezone(tz).date()].append(log.severity)

    points: list[DailyAverage] = []
    day = window.start_date
    while day <= window.end_date:
        scores = buckets.get(day, [])
        week = [s for offset in range(ROLLING_DAYS) for s in buckets.get(day - timedelta(days=offset), [])]
        points.append(
            DailyAverage(
                day=day,
                average_severity=_round_mean(scores),
                entry_count=len(scores),
                min_severity=min(scores) if scores else None,
                max_severity=max(scores) if scores else None,
                rolling_average=_round_mean(week),
            )
        )
        day += timedelta(days=1)
    return points


def _round_mean(scores: list[int]) -> float | None:
    return round(sum(scores) / len(scores), 1) if scores else None


def overall_average(logs: Iterable[SymptomLog]) -> float | None:
    """Mean of every entry in the window (entry-weighted, not a mean of daily means)."""
    scores = [log.severity for log in logs]
    return round(sum(scores) / len(scores), 1) if scores else None
