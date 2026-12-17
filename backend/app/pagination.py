"""Opaque keyset cursors for paging through a patient's logs.

The cursor encodes the (timestamp, id) of the last row on a page. The next
page is "rows strictly after that pair" in (timestamp, id) order, which is
stable even if entries are added while a client is paging, unlike
OFFSET-based paging, which skips or repeats rows when the data changes.
"""

from __future__ import annotations

import base64
import binascii
from dataclasses import dataclass
from datetime import datetime, timezone


class InvalidCursorError(ValueError):
    pass


@dataclass(frozen=True)
class Cursor:
    timestamp: datetime
    id: int

    def encode(self) -> str:
        raw = f"{self.timestamp.astimezone(timezone.utc).isoformat()}|{self.id}"
        return base64.urlsafe_b64encode(raw.encode()).decode().rstrip("=")

    @classmethod
    def decode(cls, token: str) -> Cursor:
        try:
            padded = token + "=" * (-len(token) % 4)
            raw = base64.urlsafe_b64decode(padded.encode()).decode()
            stamp, _, ident = raw.partition("|")
            timestamp = datetime.fromisoformat(stamp)
            if timestamp.tzinfo is None:
                raise ValueError("naive timestamp")
            return cls(timestamp=timestamp, id=int(ident))
        except (binascii.Error, UnicodeDecodeError, ValueError) as exc:
            raise InvalidCursorError(token) from exc
