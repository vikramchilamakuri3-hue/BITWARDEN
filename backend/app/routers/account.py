"""Account settings: profile, active sessions, irreversible account deletion."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..database import get_db
from ..deps import get_current_user
from ..models import RefreshSession, User, utcnow
from ..schemas import DeleteAccountRequest, MessageResponse
from ..security import verify_secret

router = APIRouter(prefix="/account", tags=["Account"])


@router.get("/sessions")
def list_sessions(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = db.scalars(
        select(RefreshSession)
        .where(RefreshSession.user_id == user.id, RefreshSession.revoked_at.is_(None))
        .order_by(RefreshSession.created_at.desc())
    ).all()
    return [
        {
            "id": str(row.id),
            "created_at": row.created_at,
            "expires_at": row.expires_at,
            "user_agent": row.user_agent,
            "ip_address": row.ip_address,
        }
        for row in rows
    ]


@router.delete("/sessions", response_model=MessageResponse)
def revoke_all_sessions(
    user: User = Depends(get_current_user), db: Session = Depends(get_db)
) -> MessageResponse:
    for row in db.scalars(
        select(RefreshSession).where(
            RefreshSession.user_id == user.id, RefreshSession.revoked_at.is_(None)
        )
    ).all():
        row.revoked_at = utcnow()
    db.commit()
    return MessageResponse(message="All other sessions were signed out")


@router.delete("", response_model=None, status_code=status.HTTP_204_NO_CONTENT)
def delete_account(
    payload: DeleteAccountRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> None:
    """Permanently delete the account and every encrypted blob it owns."""
    if not verify_secret(user.password_hash, payload.auth_hash):
        raise HTTPException(status_code=403, detail="Master password is incorrect")
    db.delete(user)  # cascades to items, folders, settings, sessions, tokens
    db.commit()
