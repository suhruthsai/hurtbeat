"""Business rules that depend on runtime context (such as the current time).

Pydantic validators can't see FastAPI dependencies, so rules that need "now"
live here and take it as an argument. Routes pass the injectable clock, which
makes these rules deterministic in tests.
"""

from __future__ import annotations

from datetime import datetime, timedelta

# Small allowance for a patient's device clock running slightly ahead.
FUTURE_TOLERANCE = timedelta(minutes=5)


class FutureTimestampError(Exception):
    """The symptom's timestamp is later than the current time allows."""


def resolve_timestamp(requested: datetime | None, now: datetime) -> datetime:
    """When the symptom occurred: the requested time, or `now` if none was given.

    Back-dating is allowed (patients often log after the fact); future times
    beyond the clock-skew tolerance are not.
    """
    if requested is None:
        return now
    if requested > now + FUTURE_TOLERANCE:
        raise FutureTimestampError
    return requested
