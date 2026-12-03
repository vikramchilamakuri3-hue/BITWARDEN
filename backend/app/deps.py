"""Shared FastAPI dependencies: authentication, authorisation, RLS context."""

from __future__ import annotations

import uuid

from fastapi import Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from .database import apply_rls_context, get_db
from .models import User
from .security import TokenError, decode_access_token

bearer_scheme = HTTPBearer(auto_error=False, description="JWT access token")


def client_ip(request: Request) -> str:
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        return forwarded.split(",")[0].strip()
    return request.client.host if request.client else "unknown"


def _credentials_error(detail: str = "Invalid or expired credentials") -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail=detail,
        headers={"WWW-Authenticate": "Bearer"},
    )


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> User:
    if credentials is None or not credentials.credentials:
        raise _credentials_error("Authentication required")
    try:
        payload = decode_access_token(credentials.credentials)
    except TokenError as exc:
        raise _credentials_error("Session expired, please sign in again") from exc

    try:
        user_id = uuid.UUID(payload["sub"])
    except (KeyError, ValueError) as exc:
        raise _credentials_error() from exc

    user = db.get(User, user_id)
    if user is None or not user.is_active:
        raise _credentials_error("Account not available")

    # Defence in depth: Postgres RLS policies filter every row by this identity.
    apply_rls_context(db, str(user.id))
    return user


def get_verified_user(user: User = Depends(get_current_user)) -> User:
    if not user.is_verified:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Verify your email address before using the vault",
        )
    return user
