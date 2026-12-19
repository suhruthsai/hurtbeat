"""Rule-based insights over a patient's recent symptom logs.

Why rules and not a language model: every statement shown to a patient or
clinician must be explainable, reproducible and testable, and must never
invent facts. Each rule below has an explicit threshold and a minimum amount
of data before it says anything; when the data is too thin the result says
"insufficient data" rather than guessing.

All functions are pure (no database, no clock) so they are unit-tested
directly. They describe what was logged; they do not diagnose.
"""

from __future__ import annotations

import re
from collections.abc import Sequence
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from enum import StrEnum
from zoneinfo import ZoneInfo

from app.models import SymptomLog

SEVERE_THRESHOLD = 7  # 7-10 is "severe" on the Numeric Rating Scale

# --- Direction of travel --------------------------------------------------
COMPARISON_DAYS = 14  # recent 14 days vs the 14 days before
MIN_ENTRIES_PER_PERIOD = 3
MEANINGFUL_CHANGE_PERCENT = 10.0

# --- Time-of-day pattern ---------------------------------------------------
MIN_ENTRIES_FOR_PATTERN = 6
MIN_ENTRIES_IN_PERIOD = 3
MIN_SEVERITY_GAP = 1.0  # period must average >= 1 point above overall

# --- Alerts ----------------------------------------------------------------
RECENT_SEVERE_DAYS = 3
RECENT_SEVERE_COUNT = 3
RED_FLAG_DAYS = 7

MAX_SEVERE_EPISODES = 5
MAX_TOP_SYMPTOMS = 3
MAX_BODY_AREAS = 4

# Common symptom concepts and the words patients use for them. Matching is on
# word starts, case-insensitive, so "dizzy" matches "Dizzy spells".
SYMPTOM_VOCABULARY: dict[str, tuple[str, ...]] = {
    "Headache": ("headache", "migraine", "head pain", "head ache"),
    "Nausea": ("nausea", "nauseous", "vomit", "queasy", "sick to my stomach"),
    "Dizziness": ("dizz", "lightheaded", "light-headed", "vertigo", "faint"),
    "Fatigue": ("fatigue", "tired", "exhaust", "lethargic", "no energy"),
    "Light sensitivity": ("sensitivity to light", "light sensitivity", "photophobia", "bright light"),
    "Visual disturbance": ("aura", "blurred vision", "blurry", "zig-zag", "double vision"),
    "Eye pain or pressure": ("behind the eyes", "eye pain", "eye strain", "pressure behind"),
    "Neck or back pain": ("neck", "back pain", "lower back"),
    "Muscle or joint pain": ("muscle", "joint", "cramp"),
    "Stomach pain": ("stomach", "abdominal", "bloat", "indigestion"),
    "Cough": ("cough",),
    "Fever or chills": ("fever", "chills", "temperature", "shiver"),
    "Sore throat": ("sore throat", "throat"),
    "Breathing difficulty": ("shortness of breath", "short of breath", "breathless", "difficulty breathing", "wheez"),
    "Chest pain or tightness": ("chest pain", "chest tight", "chest pressure", "palpitation"),
    "Rash or itching": ("rash", "itch", "hives"),
    "Sleep problems": ("insomnia", "poor sleep", "can't sleep", "cannot sleep", "woke up"),
    "Low mood or anxiety": ("anxious", "anxiety", "panic", "low mood", "depressed"),
}

# Phrases that warrant prompt medical attention regardless of the score.
RED_FLAG_PHRASES: tuple[str, ...] = (
    "chest pain",
    "chest tight",
    "difficulty breathing",
    "shortness of breath",
    "short of breath",
    "can't breathe",
    "cannot breathe",
    "fainted",
    "passed out",
    "worst headache",
    "slurred speech",
    "face drooping",
    "weakness on one side",
    "numbness on one side",
    "coughing blood",
    "vomiting blood",
)


def _compile(phrases: Sequence[str]) -> re.Pattern[str]:
    return re.compile(r"\b(?:" + "|".join(re.escape(p) for p in phrases) + ")", re.IGNORECASE)


_VOCABULARY_PATTERNS = {concept: _compile(words) for concept, words in SYMPTOM_VOCABULARY.items()}
_RED_FLAG_PATTERN = _compile(RED_FLAG_PHRASES)


class Direction(StrEnum):
    IMPROVING = "improving"
    WORSENING = "worsening"
    STABLE = "stable"
    INSUFFICIENT_DATA = "insufficient_data"


class TimeOfDay(StrEnum):
    MORNING = "morning"  # 05:00-11:59
    AFTERNOON = "afternoon"  # 12:00-16:59
    EVENING = "evening"  # 17:00-21:59
    NIGHT = "night"  # 22:00-04:59


class AlertLevel(StrEnum):
    URGENT = "urgent"
    WARNING = "warning"


@dataclass(frozen=True)
class DirectionInsight:
    status: Direction
    recent_average: float | None
    previous_average: float | None
    change_percent: float | None


@dataclass(frozen=True)
class SymptomFrequency:
    symptom: str
    count: int
    average_severity: float


@dataclass(frozen=True)
class BodyAreaFrequency:
    area: str
    count: int
    average_severity: float


@dataclass(frozen=True)
class TimeOfDayInsight:
    period: TimeOfDay
    average_severity: float
    entry_count: int
    overall_average: float


@dataclass(frozen=True)
class Alert:
    level: AlertLevel
    code: str
    message: str


@dataclass(frozen=True)
class Insights:
    direction: DirectionInsight
    top_symptoms: list[SymptomFrequency]
    body_areas: list[BodyAreaFrequency]
    time_of_day: TimeOfDayInsight | None
    severe_episodes: list[SymptomLog]
    severe_count: int
    alerts: list[Alert] = field(default_factory=list)


def _mean(values: Sequence[int]) -> float | None:
    return round(sum(values) / len(values), 1) if values else None


def symptom_concepts(description: str) -> list[str]:
    """Concepts mentioned in a free-text description, in vocabulary order."""
    return [concept for concept, pattern in _VOCABULARY_PATTERNS.items() if pattern.search(description)]


# A tapped body area plus a pain word means "<area> pain", even when the
# patient's text doesn't name the place: "Chest: sharp pain when breathing",
# or just "sharp pain" with Chest tapped. Without this, the safety check would
# miss chest pain and headaches would go uncounted.
AREA_PAIN_PHRASE: dict[str, str] = {
    "head": "head pain",
    "chest": "chest pain",
    "neck": "neck pain",
    "upper_back": "back pain",
    "lower_back": "back pain",
    "abdomen": "abdominal pain",
}
_PAIN_WORDS = _compile(
    ("pain", "ache", "aching", "hurt", "sore", "throb", "pound", "sharp", "stabbing", "burning", "pressure", "tight")
)


# The app writes "Head: " into the description when a body part is tapped.
_LEADING_AREA = re.compile(r"^\s*(head|neck|chest|abdomen|upper back|lower back)\s*:", re.IGNORECASE)


def log_text(log: SymptomLog) -> str:
    """The text the rules read: the description, plus "<area> pain" when the
    area (tapped, or written as a leading "Chest:") and a pain word together
    say so."""
    areas = [log.body_area]
    if label := _LEADING_AREA.match(log.description):
        areas.append(label.group(1).lower().replace(" ", "_"))
    # Both are checked: for safety, either one saying "chest" is enough.
    phrases = list(dict.fromkeys(p for area in areas if (p := AREA_PAIN_PHRASE.get(area or ""))))
    if phrases and _PAIN_WORDS.search(log.description):
        return f"{log.description} [{', '.join(phrases)}]"
    return log.description


def direction_of_travel(logs: Sequence[SymptomLog], now: datetime) -> DirectionInsight:
    """Compare the mean severity of the last 14 days with the 14 days before."""
    recent_start = now - timedelta(days=COMPARISON_DAYS)
    previous_start = recent_start - timedelta(days=COMPARISON_DAYS)
    recent = [log.severity for log in logs if recent_start <= log.timestamp <= now]
    previous = [log.severity for log in logs if previous_start <= log.timestamp < recent_start]
    recent_avg, previous_avg = _mean(recent), _mean(previous)

    if len(recent) < MIN_ENTRIES_PER_PERIOD or len(previous) < MIN_ENTRIES_PER_PERIOD:
        return DirectionInsight(Direction.INSUFFICIENT_DATA, recent_avg, previous_avg, None)

    assert recent_avg is not None and previous_avg is not None
    change = round((recent_avg - previous_avg) / previous_avg * 100, 1)
    if change <= -MEANINGFUL_CHANGE_PERCENT:
        status = Direction.IMPROVING  # lower severity is better
    elif change >= MEANINGFUL_CHANGE_PERCENT:
        status = Direction.WORSENING
    else:
        status = Direction.STABLE
    return DirectionInsight(status, recent_avg, previous_avg, change)


def top_symptoms(logs: Sequence[SymptomLog], limit: int = MAX_TOP_SYMPTOMS) -> list[SymptomFrequency]:
    """Most frequently mentioned symptom concepts (an entry can mention several)."""
    scores: dict[str, list[int]] = {}
    for log in logs:
        for concept in symptom_concepts(log_text(log)):
            scores.setdefault(concept, []).append(log.severity)
    ranked = sorted(scores.items(), key=lambda item: (-len(item[1]), -sum(item[1]) / len(item[1]), item[0]))
    return [
        SymptomFrequency(symptom=concept, count=len(values), average_severity=_mean(values) or 0.0)
        for concept, values in ranked[:limit]
    ]


def body_area_frequency(logs: Sequence[SymptomLog], limit: int = MAX_BODY_AREAS) -> list[BodyAreaFrequency]:
    """Where symptoms are felt, most frequent first; entries without a location are skipped."""
    scores: dict[str, list[int]] = {}
    for log in logs:
        if log.body_area:
            scores.setdefault(log.body_area, []).append(log.severity)
    ranked = sorted(scores.items(), key=lambda item: (-len(item[1]), -sum(item[1]) / len(item[1]), item[0]))
    return [
        BodyAreaFrequency(area=area, count=len(values), average_severity=_mean(values) or 0.0)
        for area, values in ranked[:limit]
    ]


def period_of_day(moment: datetime, tz: ZoneInfo) -> TimeOfDay:
    hour = moment.astimezone(tz).hour
    if 5 <= hour < 12:
        return TimeOfDay.MORNING
    if 12 <= hour < 17:
        return TimeOfDay.AFTERNOON
    if 17 <= hour < 22:
        return TimeOfDay.EVENING
    return TimeOfDay.NIGHT


def worst_time_of_day(logs: Sequence[SymptomLog], tz: ZoneInfo) -> TimeOfDayInsight | None:
    """The part of the day with clearly higher severity, if there is one."""
    if len(logs) < MIN_ENTRIES_FOR_PATTERN:
        return None
    overall = sum(log.severity for log in logs) / len(logs)
    by_period: dict[TimeOfDay, list[int]] = {}
    for log in logs:
        by_period.setdefault(period_of_day(log.timestamp, tz), []).append(log.severity)

    candidates = [
        (sum(values) / len(values), period, len(values))
        for period, values in by_period.items()
        if len(values) >= MIN_ENTRIES_IN_PERIOD
    ]
    if not candidates:
        return None
    average, period, count = max(candidates, key=lambda c: (c[0], c[2]))
    if average - overall < MIN_SEVERITY_GAP:
        return None
    return TimeOfDayInsight(period, round(average, 1), count, round(overall, 1))


def severe_episodes(logs: Sequence[SymptomLog], limit: int = MAX_SEVERE_EPISODES) -> list[SymptomLog]:
    """Highest-severity entries (>= 7), most severe first, then most recent."""
    severe = [log for log in logs if log.severity >= SEVERE_THRESHOLD]
    return sorted(severe, key=lambda log: (-log.severity, -log.timestamp.timestamp()))[:limit]


def alerts(logs: Sequence[SymptomLog], now: datetime) -> list[Alert]:
    """Safety prompts. Worded as suggestions to seek care, never as diagnoses."""
    found: list[Alert] = []

    red_flag_since = now - timedelta(days=RED_FLAG_DAYS)
    if any(log.timestamp >= red_flag_since and _RED_FLAG_PATTERN.search(log_text(log)) for log in logs):
        found.append(
            Alert(
                AlertLevel.URGENT,
                "red_flag_symptom",
                "You recently described a symptom that can need urgent care (for example chest pain or "
                "difficulty breathing). If it is happening now, is severe or sudden, call your local "
                "emergency number.",
            )
        )

    severe_since = now - timedelta(days=RECENT_SEVERE_DAYS)
    recent_severe = [log for log in logs if log.timestamp >= severe_since and log.severity >= SEVERE_THRESHOLD]
    if len(recent_severe) >= RECENT_SEVERE_COUNT:
        found.append(
            Alert(
                AlertLevel.WARNING,
                "repeated_severe_scores",
                f"You logged {len(recent_severe)} severe scores (7 or higher) in the last "
                f"{RECENT_SEVERE_DAYS} days. Consider contacting your care team.",
            )
        )
    return found


def build_insights(logs: Sequence[SymptomLog], now: datetime, tz: ZoneInfo) -> Insights:
    """All insights for the logs in the analysis window."""
    severe = [log for log in logs if log.severity >= SEVERE_THRESHOLD]
    return Insights(
        direction=direction_of_travel(logs, now),
        top_symptoms=top_symptoms(logs),
        body_areas=body_area_frequency(logs),
        time_of_day=worst_time_of_day(logs, tz),
        severe_episodes=severe_episodes(logs),
        severe_count=len(severe),
        alerts=alerts(logs, now),
    )
