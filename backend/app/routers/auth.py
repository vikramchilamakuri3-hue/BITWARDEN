"""Authentication: registration, login, verification, recovery, sessions.

Security model
--------------
The browser derives two things from the master password:

* an **auth hash**  -> sent here, stored as argon2id. Proves identity.
* a **wrapping key** -> never leaves the browser, unlocks the vault key.

The master password itself is never transmitted, logged or stored.
"""

from __future__ import annotations

import secrets
import uuid
from datetime import timedelta

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from ..config import get_settings
from ..database import get_db
from ..deps import client_ip, get_current_user
from ..models import AuthToken, RefreshSession, SecuritySettings, User
from ..schemas import (
    ChangeMasterPasswordRequest,
    ForgotPasswordRequest,
    KdfConfiguration,
    KdfParamsRequest,
    KdfParamsResponse,
    LoginRequest,
    MessageResponse,
    RegisterRequest,
    RegisterResponse,
    ResetPasswordRequest,
    ResetPrepareRequest,
    ResetPrepareResponse,
    SecuritySettingsOut,
    TokenResponse,
    UserOut,
    VerifyEmailRequest,
)
from ..security import (
    aware,
    burn_time,
    create_access_token,
    hash_secret,
    needs_rehash,
    new_opaque_token,
    token_digest,
    utcnow,
    verify_secret,
)

settings = get_settings()
router = APIRouter(prefix="/auth", tags=["Authentication"])

GENERIC_LOGIN_ERROR = "Incorrect email or master password"
GENERIC_RESET_MESSAGE = (
    "If an account exists for that email address, a password reset link has been sent."
)


# --------------------------------------------------------------------------- #
# helpers
# --------------------------------------------------------------------------- #
def _normalise(email: str) -> str:
    return email.strip().lower()


def _set_refresh_cookie(response: Response, token: str) -> None:
    response.set_cookie(
        key=settings.refresh_cookie_name,
        value=token,
        max_age=settings.refresh_token_days * 86_400,
        httponly=True,
        secure=settings.cookie_secure,
        samesite=settings.cookie_samesite,  # type: ignore[arg-type]
        domain=settings.cookie_domain,
        path=f"{settings.api_prefix}/auth",
    )


def _clear_refresh_cookie(response: Response) -> None:
    response.delete_cookie(
        key=settings.refresh_cookie_name,
        domain=settings.cookie_domain,
        path=f"{settings.api_prefix}/auth",
    )


def _create_refresh_session(db: Session, user: User, request: Request) -> str:
    raw = new_opaque_token()
    db.add(
        RefreshSession(
            user_id=user.id,
            token_hash=token_digest(raw),
            user_agent=(request.headers.get("user-agent") or "")[:255] or None,
            ip_address=client_ip(request)[:64],
            expires_at=utcnow() + timedelta(days=settings.refresh_token_days),
        )
    )
    return raw


def _issue_auth_token(db: Session, user: User, purpose: str, lifetime: timedelta) -> str:
    raw = new_opaque_token()
    db.add(
        AuthToken(
            user_id=user.id,
            purpose=purpose,
            token_hash=token_digest(raw),
            expires_at=utcnow() + lifetime,
        )
    )
    return raw


def _consume_auth_token(db: Session, raw: str, purpose: str) -> AuthToken:
    token = db.scalar(
        select(AuthToken).where(
            AuthToken.token_hash == token_digest(raw), AuthToken.purpose == purpose
        )
    )
    if token is None or token.used_at is not None:
        raise HTTPException(status_code=400, detail="This link is invalid or has already been used")
    if aware(token.expires_at) < utcnow():
        raise HTTPException(status_code=400, detail="This link has expired")
    token.used_at = utcnow()
    return token


def _revoke_all_sessions(db: Session, user_id: uuid.UUID, reason: str = "admin") -> None:
    db.execute(
        update(RefreshSession)
        .where(RefreshSession.user_id == user_id, RefreshSession.revoked_at.is_(None))
        .values(revoked_at=utcnow(), revoked_reason=reason)
    )


def _decoy_kdf() -> KdfConfiguration:
    """Same shape as a real config so unknown emails are indistinguishable."""
    import base64

    return KdfConfiguration(
        algorithm="PBKDF2-SHA256",
        iterations=600_000,
        salt=base64.b64encode(secrets.token_bytes(16)).decode(),
    )


# --------------------------------------------------------------------------- #
# registration
# --------------------------------------------------------------------------- #
@router.post("/register", response_model=RegisterResponse, status_code=status.HTTP_201_CREATED)
def register(payload: RegisterRequest, db: Session = Depends(get_db)) -> RegisterResponse:
    email = _normalise(payload.email)
    if db.scalar(select(User.id).where(User.email == email)) is not None:
        raise HTTPException(status_code=409, detail="An account with this email address already exists")

    user = User(
        email=email,
        password_hash=hash_secret(payload.auth_hash),
        is_verified=False,
    )
    db.add(user)
    db.flush()  # assigns the UUID

    db.add(
        SecuritySettings(
            user_id=user.id,
            encrypted_key_material=payload.encrypted_key_material,
            recovery_key_material=payload.recovery_key_material,
            kdf_configuration=payload.kdf_configuration.model_dump(),
        )
    )

    raw_token = _issue_auth_token(
        db, user, "verify_email", timedelta(hours=settings.verification_token_hours)
    )
    db.commit()
    db.refresh(user)

    return RegisterResponse(
        user=UserOut.model_validate(user),
        message="Account created. Check your inbox to verify your email address.",
        dev_verification_token=raw_token if settings.dev_mode else None,
    )


@router.post("/verify-email", response_model=MessageResponse)
def verify_email(payload: VerifyEmailRequest, db: Session = Depends(get_db)) -> MessageResponse:
    token = _consume_auth_token(db, payload.token, "verify_email")
    user = db.get(User, token.user_id)
    if user is None:
        raise HTTPException(status_code=400, detail="This link is invalid")
    user.is_verified = True
    db.commit()
    return MessageResponse(message="Email address verified. You can sign in now.")


@router.post("/resend-verification", response_model=MessageResponse)
def resend_verification(
    payload: ForgotPasswordRequest, db: Session = Depends(get_db)
) -> MessageResponse:
    user = db.scalar(select(User).where(User.email == _normalise(payload.email)))
    raw = None
    if user is not None and not user.is_verified:
        raw = _issue_auth_token(
            db, user, "verify_email", timedelta(hours=settings.verification_token_hours)
        )
        db.commit()
    return MessageResponse(
        message="If that account still needs verification, a new link has been sent.",
        dev_token=raw if settings.dev_mode else None,
    )


# --------------------------------------------------------------------------- #
# login / session
# --------------------------------------------------------------------------- #
@router.post("/kdf-params", response_model=KdfParamsResponse)
def kdf_params(payload: KdfParamsRequest, db: Session = Depends(get_db)) -> KdfParamsResponse:
    """Public KDF parameters so the browser can derive the auth hash before login."""
    user = db.scalar(select(User).where(User.email == _normalise(payload.email)))
    if user is None or user.security is None:
        return KdfParamsResponse(kdf_configuration=_decoy_kdf())
    return KdfParamsResponse(
        kdf_configuration=KdfConfiguration.model_validate(user.security.kdf_configuration)
    )


@router.post("/login", response_model=TokenResponse)
def login(
    payload: LoginRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
) -> TokenResponse:
    email = _normalise(payload.email)
    user = db.scalar(select(User).where(User.email == email))

    if user is None:
        burn_time()
        raise HTTPException(status_code=401, detail=GENERIC_LOGIN_ERROR)

    now = utcnow()
    locked_until = aware(user.locked_until)
    if locked_until is not None and locked_until > now:
        retry = int((locked_until - now).total_seconds())
        raise HTTPException(
            status_code=429,
            detail="Too many failed attempts. Try again shortly.",
            headers={"Retry-After": str(max(retry, 1))},
        )

    if not verify_secret(user.password_hash, payload.auth_hash):
        user.failed_login_attempts += 1
        if user.failed_login_attempts >= settings.max_failed_logins:
            user.locked_until = now + timedelta(minutes=settings.lockout_minutes)
            user.failed_login_attempts = 0
        db.commit()
        raise HTTPException(status_code=401, detail=GENERIC_LOGIN_ERROR)

    if not user.is_active:
        raise HTTPException(status_code=403, detail="This account has been disabled")

    if not user.is_verified:
        raise HTTPException(
            status_code=403,
            detail="Verify your email address before signing in. Request a new link if needed.",
        )

    if needs_rehash(user.password_hash):
        user.password_hash = hash_secret(payload.auth_hash)

    user.failed_login_attempts = 0
    user.locked_until = None
    user.last_login_at = now
    refresh_raw = _create_refresh_session(db, user, request)
    db.commit()

    access_token, expires_in = create_access_token(str(user.id))
    _set_refresh_cookie(response, refresh_raw)
    return TokenResponse(
        access_token=access_token,
        expires_in=expires_in,
        user=UserOut.model_validate(user),
    )


@router.post("/refresh", response_model=TokenResponse)
def refresh(
    request: Request, response: Response, db: Session = Depends(get_db)
) -> TokenResponse:
    raw = request.cookies.get(settings.refresh_cookie_name)
    if not raw:
        raise HTTPException(status_code=401, detail="No active session")

    session = db.scalar(
        select(RefreshSession).where(RefreshSession.token_hash == token_digest(raw))
    )
    if session is None:
        _clear_refresh_cookie(response)
        raise HTTPException(status_code=401, detail="Session expired, please sign in again")

    if session.revoked_at is not None:
        # A token rotated moments ago is almost always a benign race: the browser
        # sent /refresh and then unloaded the page before storing the new cookie.
        revoked_at = aware(session.revoked_at)
        benign = (
            session.revoked_reason == "rotated"
            and revoked_at is not None
            and (utcnow() - revoked_at).total_seconds() <= settings.refresh_grace_seconds
        )
        if not benign:
            # Genuine replay: assume theft and kill every session for this account.
            _revoke_all_sessions(db, session.user_id, "reuse")
            db.commit()
            _clear_refresh_cookie(response)
            raise HTTPException(status_code=401, detail="Session expired, please sign in again")

    if aware(session.expires_at) < utcnow():
        session.revoked_at = utcnow()
        session.revoked_reason = "expired"
        db.commit()
        _clear_refresh_cookie(response)
        raise HTTPException(status_code=401, detail="Session expired, please sign in again")

    user = db.get(User, session.user_id)
    if user is None or not user.is_active:
        _clear_refresh_cookie(response)
        raise HTTPException(status_code=401, detail="Session expired, please sign in again")

    session.revoked_at = session.revoked_at or utcnow()  # rotate
    session.revoked_reason = "rotated"
    new_raw = _create_refresh_session(db, user, request)
    db.commit()

    access_token, expires_in = create_access_token(str(user.id))
    _set_refresh_cookie(response, new_raw)
    return TokenResponse(
        access_token=access_token,
        expires_in=expires_in,
        user=UserOut.model_validate(user),
    )


@router.post("/logout", response_model=MessageResponse)
def logout(
    request: Request, response: Response, db: Session = Depends(get_db)
) -> MessageResponse:
    raw = request.cookies.get(settings.refresh_cookie_name)
    if raw:
        session = db.scalar(
            select(RefreshSession).where(RefreshSession.token_hash == token_digest(raw))
        )
        if session is not None and session.revoked_at is None:
            session.revoked_at = utcnow()
            session.revoked_reason = "logout"
            db.commit()
    _clear_refresh_cookie(response)
    return MessageResponse(message="Signed out")


@router.get("/me", response_model=UserOut)
def me(user: User = Depends(get_current_user)) -> UserOut:
    return UserOut.model_validate(user)


# --------------------------------------------------------------------------- #
# master password / recovery
# --------------------------------------------------------------------------- #
@router.post("/forgot-password", response_model=MessageResponse)
def forgot_password(
    payload: ForgotPasswordRequest, db: Session = Depends(get_db)
) -> MessageResponse:
    user = db.scalar(select(User).where(User.email == _normalise(payload.email)))
    raw = None
    if user is not None:
        raw = _issue_auth_token(
            db, user, "reset_password", timedelta(minutes=settings.reset_token_minutes)
        )
        db.commit()
    return MessageResponse(
        message=GENERIC_RESET_MESSAGE, dev_token=raw if settings.dev_mode else None
    )


@router.post("/reset-password/prepare", response_model=ResetPrepareResponse)
def prepare_reset(
    payload: ResetPrepareRequest, db: Session = Depends(get_db)
) -> ResetPrepareResponse:
    """Validate a reset token and hand back the (non-secret) material needed to
    re-wrap the vault key in the browser. The token is NOT consumed here."""
    token = db.scalar(
        select(AuthToken).where(
            AuthToken.token_hash == token_digest(payload.token),
            AuthToken.purpose == "reset_password",
        )
    )
    if token is None or token.used_at is not None:
        raise HTTPException(status_code=400, detail="This link is invalid or has already been used")
    if aware(token.expires_at) < utcnow():
        raise HTTPException(status_code=400, detail="This link has expired")

    user = db.get(User, token.user_id)
    if user is None or user.security is None:
        raise HTTPException(status_code=400, detail="This link is invalid")

    local, _, domain = user.email.partition("@")
    masked = f"{local[:1]}{'*' * max(len(local) - 1, 2)}@{domain}"

    return ResetPrepareResponse(
        email_masked=masked,
        kdf_configuration=KdfConfiguration.model_validate(user.security.kdf_configuration),
        recovery_key_material=user.security.recovery_key_material,
        has_recovery_code=user.security.recovery_key_material is not None,
    )


@router.post("/reset-password", response_model=MessageResponse)
def reset_password(
    payload: ResetPasswordRequest, db: Session = Depends(get_db)
) -> MessageResponse:
    token = _consume_auth_token(db, payload.token, "reset_password")
    user = db.get(User, token.user_id)
    if user is None:
        raise HTTPException(status_code=400, detail="This link is invalid")

    user.password_hash = hash_secret(payload.auth_hash)
    user.is_verified = True
    user.failed_login_attempts = 0
    user.locked_until = None

    security = user.security
    if security is None:
        security = SecuritySettings(user_id=user.id)
        db.add(security)
    security.encrypted_key_material = payload.encrypted_key_material
    security.recovery_key_material = payload.recovery_key_material
    security.kdf_configuration = payload.kdf_configuration.model_dump()

    _revoke_all_sessions(db, user.id)
    db.commit()
    return MessageResponse(
        message="Master password updated. Sign in with your new master password."
    )


@router.post("/change-master-password", response_model=MessageResponse)
def change_master_password(
    payload: ChangeMasterPasswordRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> MessageResponse:
    if not verify_secret(user.password_hash, payload.current_auth_hash):
        raise HTTPException(status_code=403, detail="Current master password is incorrect")

    user.password_hash = hash_secret(payload.new_auth_hash)
    security = user.security
    if security is None:
        raise HTTPException(status_code=409, detail="Vault key material is missing")
    security.encrypted_key_material = payload.encrypted_key_material
    security.recovery_key_material = payload.recovery_key_material
    security.kdf_configuration = payload.kdf_configuration.model_dump()

    _revoke_all_sessions(db, user.id)
    db.commit()
    return MessageResponse(message="Master password changed. Sign in again everywhere.")


@router.get("/security-settings", response_model=SecuritySettingsOut)
def security_settings(
    user: User = Depends(get_current_user), db: Session = Depends(get_db)
) -> SecuritySettingsOut:
    security = db.scalar(select(SecuritySettings).where(SecuritySettings.user_id == user.id))
    if security is None:
        raise HTTPException(status_code=404, detail="Vault key material not found")
    return SecuritySettingsOut.model_validate(security)
