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
"""

from __future__ import annotations

from collections import defaultdict
from collections.abc import Iterable
from dataclasses import dataclass
from datetime import date, datetime, time, timedelta
from zoneinfo import ZoneInfo

from app.models import SymptomLog


@dataclass(frozen=True)
class TrendWindow:
    start_date: date
    end_date: date  # inclusive
    start_utc: datetime  # inclusive
    end_utc: datetime  # exclusive


@dataclass(frozen=True)
class DailyAverage:
    day: date
    average_severity: float | None
    entry_count: int


def trend_window(now: datetime, days: int, tz: ZoneInfo) -> TrendWindow:
    """The last `days` calendar days in `tz`, ending with (and including) today."""
    if days < 1:
        raise ValueError("days must be at least 1")
    today = now.astimezone(tz).date()
    start_date = today - timedelta(days=days - 1)
    start_local = datetime.combine(start_date, time.min, tzinfo=tz)
    end_local = datetime.combine(today + timedelta(days=1), time.min, tzinfo=tz)
    return TrendWindow(
        start_date=start_date,
        end_date=today,
        start_utc=start_local.astimezone(ZoneInfo("UTC")),
        end_utc=end_local.astimezone(ZoneInfo("UTC")),
    )


def daily_averages(logs: Iterable[SymptomLog], window: TrendWindow, tz: ZoneInfo) -> list[DailyAverage]:
    """One point per day in the window, including days with no entries."""
    buckets: dict[date, list[int]] = defaultdict(list)
    for log in logs:
        day = log.timestamp.astimezone(tz).date()
        if window.start_date <= day <= window.end_date:
            buckets[day].append(log.severity)

    points: list[DailyAverage] = []
    day = window.start_date
    while day <= window.end_date:
        scores = buckets.get(day, [])
        average = round(sum(scores) / len(scores), 1) if scores else None
        points.append(DailyAverage(day=day, average_severity=average, entry_count=len(scores)))
        day += timedelta(days=1)
    return points


def overall_average(logs: Iterable[SymptomLog]) -> float | None:
    """Mean of every entry in the window (entry-weighted, not a mean of daily means)."""
    scores = [log.severity for log in logs]
    return round(sum(scores) / len(scores), 1) if scores else None
