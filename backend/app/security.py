"""Password hashing, JWT issuing/validation, opaque tokens and rate limiting."""

from __future__ import annotations

import hashlib
import secrets
import threading
import time
import uuid
from collections import deque
from datetime import datetime, timedelta, timezone
from typing import Any

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError, VerifyMismatchError

from .config import get_settings

settings = get_settings()

# argon2id tuned for a server-side, low-volume auth endpoint (OWASP baseline).
_hasher = PasswordHasher(time_cost=3, memory_cost=64 * 1024, parallelism=4, hash_len=32, salt_len=16)


# --------------------------------------------------------------------------- #
# Hashing of the client-side auth hash
# --------------------------------------------------------------------------- #
def hash_secret(secret: str) -> str:
    return _hasher.hash(secret)


def verify_secret(stored_hash: str, secret: str) -> bool:
    try:
        return _hasher.verify(stored_hash, secret)
    except (VerifyMismatchError, VerificationError, InvalidHashError):
        return False


def needs_rehash(stored_hash: str) -> bool:
    try:
        return _hasher.check_needs_rehash(stored_hash)
    except InvalidHashError:
        return True


def burn_time() -> None:
    """Equalise timing when an account does not exist (user-enumeration defence)."""
    _hasher.hash(secrets.token_hex(16))


# --------------------------------------------------------------------------- #
# JWT
# --------------------------------------------------------------------------- #
def create_access_token(user_id: str, extra: dict[str, Any] | None = None) -> tuple[str, int]:
    now = datetime.now(timezone.utc)
    expires_delta = timedelta(minutes=settings.access_token_minutes)
    payload: dict[str, Any] = {
        "sub": str(user_id),
        "type": "access",
        "jti": uuid.uuid4().hex,
        "iat": int(now.timestamp()),
        "exp": int((now + expires_delta).timestamp()),
        "iss": "aegis-vault",
    }
    if extra:
        payload.update(extra)
    token = jwt.encode(payload, settings.jwt_secret, algorithm=settings.jwt_algorithm)
    return token, int(expires_delta.total_seconds())


class TokenError(Exception):
    """Raised for any invalid, expired or wrongly-typed JWT."""


def decode_access_token(token: str) -> dict[str, Any]:
    try:
        payload = jwt.decode(
            token,
            settings.jwt_secret,
            algorithms=[settings.jwt_algorithm],
            issuer="aegis-vault",
            options={"require": ["exp", "iat", "sub", "type"]},
        )
    except jwt.ExpiredSignatureError as exc:
        raise TokenError("expired") from exc
    except jwt.InvalidTokenError as exc:
        raise TokenError("invalid") from exc
    if payload.get("type") != "access":
        raise TokenError("wrong-token-type")
    return payload


# --------------------------------------------------------------------------- #
# Opaque tokens (refresh tokens, verification links, reset links)
# --------------------------------------------------------------------------- #
def new_opaque_token() -> str:
    return secrets.token_urlsafe(32)


def token_digest(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def new_numeric_code(length: int = 6) -> str:
    return "".join(secrets.choice("0123456789") for _ in range(length))


# --------------------------------------------------------------------------- #
# Rate limiting (in-process sliding window)
# --------------------------------------------------------------------------- #
class SlidingWindowLimiter:
    """Thread-safe sliding-window limiter.

    In-process by design: single-node deployments get correct limits for free.
    For multi-node deployments point this at Redis (see README > Scaling).
    """

    def __init__(self, limit: int, window_seconds: int) -> None:
        self.limit = limit
        self.window = window_seconds
        self._hits: dict[str, deque[float]] = {}
        self._lock = threading.Lock()
        self._last_sweep = time.monotonic()

    def check(self, key: str) -> tuple[bool, int]:
        now = time.monotonic()
        cutoff = now - self.window
        with self._lock:
            self._maybe_sweep(now)
            bucket = self._hits.setdefault(key, deque())
            while bucket and bucket[0] < cutoff:
                bucket.popleft()
            if len(bucket) >= self.limit:
                retry_after = max(1, int(self.window - (now - bucket[0])))
                return False, retry_after
            bucket.append(now)
            return True, 0

    def reset(self, key: str) -> None:
        with self._lock:
            self._hits.pop(key, None)

    def _maybe_sweep(self, now: float) -> None:
        if now - self._last_sweep < self.window:
            return
        cutoff = now - self.window
        for key in [k for k, v in self._hits.items() if not v or v[-1] < cutoff]:
            self._hits.pop(key, None)
        self._last_sweep = now


auth_limiter = SlidingWindowLimiter(settings.auth_rate_limit, settings.auth_rate_window_seconds)
global_limiter = SlidingWindowLimiter(settings.global_rate_limit, settings.global_rate_window_seconds)


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def aware(value: datetime | None) -> datetime | None:
    if value is None:
        return None
    return value if value.tzinfo else value.replace(tzinfo=timezone.utc)
