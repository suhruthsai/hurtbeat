"""Pure business rules in app.domain."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone

import pytest

from app.domain import FUTURE_TOLERANCE, FutureTimestampError, resolve_timestamp

NOW = datetime(2026, 12, 16, 12, 0, tzinfo=timezone.utc)


def test_missing_timestamp_defaults_to_now() -> None:
    assert resolve_timestamp(None, NOW) == NOW


def test_past_timestamp_is_kept() -> None:
    past = NOW - timedelta(days=3)
    assert resolve_timestamp(past, NOW) == past


def test_timestamp_at_the_tolerance_edge_is_accepted() -> None:
    assert resolve_timestamp(NOW + FUTURE_TOLERANCE, NOW) == NOW + FUTURE_TOLERANCE


def test_timestamp_beyond_tolerance_is_rejected() -> None:
    with pytest.raises(FutureTimestampError):
        resolve_timestamp(NOW + FUTURE_TOLERANCE + timedelta(seconds=1), NOW)
