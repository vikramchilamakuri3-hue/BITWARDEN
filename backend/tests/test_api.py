"""End-to-end API tests: auth lifecycle, vault CRUD, trash, isolation."""

from __future__ import annotations

import base64
import os
import uuid

import pytest

API = "/api"


def b64(n: int, fill: bytes = b"k") -> str:
    return base64.b64encode(fill * n).decode()


def auth_hash(seed: str) -> str:
    """Deterministic 32-byte base64 value standing in for the client auth hash."""
    raw = (seed.encode() * 32)[:32]
    return base64.b64encode(raw).decode()


def register(client, email: str, seed: str = "master-1") -> dict:
    payload = {
        "email": email,
        "auth_hash": auth_hash(seed),
        "kdf_configuration": {
            "algorithm": "PBKDF2-SHA256",
            "iterations": 600_000,
            "salt": b64(16, b"s"),
        },
        "encrypted_key_material": b64(64, b"e"),
        "recovery_key_material": b64(64, b"r"),
    }
    resp = client.post(f"{API}/auth/register", json=payload)
    assert resp.status_code == 201, resp.text
    return resp.json()


def verify(client, token: str) -> None:
    resp = client.post(f"{API}/auth/verify-email", json={"token": token})
    assert resp.status_code == 200, resp.text


def login(client, email: str, seed: str = "master-1"):
    return client.post(
        f"{API}/auth/login", json={"email": email, "auth_hash": auth_hash(seed)}
    )


def make_user(client, email: str, seed: str = "master-1") -> str:
    data = register(client, email, seed)
    verify(client, data["dev_verification_token"])
    resp = login(client, email, seed)
    assert resp.status_code == 200, resp.text
    return resp.json()["access_token"]


def hdr(token: str) -> dict:
    return {"Authorization": f"Bearer {token}"}


CIPHERTEXT = b64(48, b"c")


# --------------------------------------------------------------------------- #
# health
# --------------------------------------------------------------------------- #
def test_health(client):
    resp = client.get(f"{API}/health")
    assert resp.status_code == 200
    assert resp.json()["database"] == "up"


# --------------------------------------------------------------------------- #
# registration & verification
# --------------------------------------------------------------------------- #
def test_register_returns_token_and_hides_secrets(client):
    email = f"reg-{uuid.uuid4().hex[:8]}@example.com"
    data = register(client, email)
    assert data["user"]["is_verified"] is False
    assert data["dev_verification_token"]
    assert "password" not in data["user"]


def test_duplicate_registration_rejected(client):
    email = f"dup-{uuid.uuid4().hex[:8]}@example.com"
    register(client, email)
    payload = {
        "email": email,
        "auth_hash": auth_hash("x"),
        "kdf_configuration": {"algorithm": "PBKDF2-SHA256", "iterations": 600_000, "salt": b64(16, b"s")},
        "encrypted_key_material": b64(64, b"e"),
    }
    resp = client.post(f"{API}/auth/register", json=payload)
    assert resp.status_code == 409


def test_register_rejects_weak_kdf_and_bad_hash(client):
    base = {
        "email": f"bad-{uuid.uuid4().hex[:8]}@example.com",
        "auth_hash": auth_hash("x"),
        "kdf_configuration": {"algorithm": "PBKDF2-SHA256", "iterations": 1000, "salt": b64(16, b"s")},
        "encrypted_key_material": b64(64, b"e"),
    }
    assert client.post(f"{API}/auth/register", json=base).status_code == 422

    base["kdf_configuration"]["iterations"] = 600_000
    base["auth_hash"] = base64.b64encode(b"short").decode()
    assert client.post(f"{API}/auth/register", json=base).status_code == 422


def test_login_blocked_until_verified(client):
    email = f"unverified-{uuid.uuid4().hex[:8]}@example.com"
    register(client, email)
    resp = login(client, email)
    assert resp.status_code == 403
    assert "erify" in resp.json()["detail"]


def test_verify_email_token_single_use(client):
    email = f"single-{uuid.uuid4().hex[:8]}@example.com"
    token = register(client, email)["dev_verification_token"]
    verify(client, token)
    again = client.post(f"{API}/auth/verify-email", json={"token": token})
    assert again.status_code == 400


def test_login_wrong_master_password(client):
    email = f"wrong-{uuid.uuid4().hex[:8]}@example.com"
    make_user(client, email, "right-pass")
    assert login(client, email, "wrong-pass").status_code == 401


def test_account_lockout_after_repeated_failures(client):
    email = f"lock-{uuid.uuid4().hex[:8]}@example.com"
    make_user(client, email, "right-pass")
    for _ in range(3):  # MAX_FAILED_LOGINS=3 in tests
        assert login(client, email, "nope").status_code == 401
    locked = login(client, email, "right-pass")
    assert locked.status_code == 429
    assert "Retry-After" in locked.headers


def test_unknown_email_login_is_generic(client):
    resp = client.post(
        f"{API}/auth/login",
        json={"email": f"ghost-{uuid.uuid4().hex[:8]}@example.com", "auth_hash": auth_hash("z")},
    )
    assert resp.status_code == 401
    assert resp.json()["detail"] == "Incorrect email or master password"


def test_kdf_params_lookup(client):
    email = f"kdf-{uuid.uuid4().hex[:8]}@example.com"
    register(client, email)
    resp = client.post(f"{API}/auth/kdf-params", json={"email": email})
    assert resp.status_code == 200
    assert resp.json()["kdf_configuration"]["iterations"] == 600_000

    # Unknown accounts still return a plausible config (no enumeration).
    ghost = client.post(
        f"{API}/auth/kdf-params", json={"email": f"none-{uuid.uuid4().hex[:8]}@example.com"}
    )
    assert ghost.status_code == 200
    assert ghost.json()["kdf_configuration"]["salt"]


# --------------------------------------------------------------------------- #
# sessions
# --------------------------------------------------------------------------- #
def test_me_and_refresh_rotation(client):
    email = f"session-{uuid.uuid4().hex[:8]}@example.com"
    token = make_user(client, email)
    me = client.get(f"{API}/auth/me", headers=hdr(token))
    assert me.status_code == 200 and me.json()["email"] == email

    old_cookie = client.cookies.get("aegis_refresh")
    refreshed = client.post(f"{API}/auth/refresh")
    assert refreshed.status_code == 200
    assert client.cookies.get("aegis_refresh") != old_cookie

    # Presenting the just-rotated token again is a benign race (a tab that
    # unloaded mid-refresh), so it is allowed inside the grace window.
    replay = client.post(f"{API}/auth/refresh", cookies={"aegis_refresh": old_cookie})
    assert replay.status_code == 200


def test_replayed_token_after_grace_revokes_everything(client):
    from datetime import timedelta

    from sqlalchemy import select

    from app.database import SessionLocal
    from app.models import RefreshSession
    from app.security import token_digest, utcnow

    email = f"replay-{uuid.uuid4().hex[:8]}@example.com"
    make_user(client, email)
    stolen = client.cookies.get("aegis_refresh")
    assert client.post(f"{API}/auth/refresh").status_code == 200  # rotates

    db = SessionLocal()
    row = db.scalar(select(RefreshSession).where(RefreshSession.token_hash == token_digest(stolen)))
    row.revoked_at = utcnow() - timedelta(minutes=5)  # age past the grace window
    db.commit()
    db.close()

    assert client.post(f"{API}/auth/refresh", cookies={"aegis_refresh": stolen}).status_code == 401
    # reuse detection killed the whole family, including the newest token
    assert client.post(f"{API}/auth/refresh").status_code == 401


def test_logout_revokes_session(client):
    email = f"logout-{uuid.uuid4().hex[:8]}@example.com"
    token = make_user(client, email)
    assert client.post(f"{API}/auth/logout", headers=hdr(token)).status_code == 200
    assert client.post(f"{API}/auth/refresh").status_code == 401


def test_missing_or_bad_token_rejected(client):
    assert client.get(f"{API}/vault/items").status_code == 401
    assert client.get(f"{API}/vault/items", headers=hdr("not-a-jwt")).status_code == 401


# --------------------------------------------------------------------------- #
# vault CRUD
# --------------------------------------------------------------------------- #
def test_vault_item_lifecycle(client):
    email = f"vault-{uuid.uuid4().hex[:8]}@example.com"
    token = make_user(client, email)
    h = hdr(token)

    item_id = str(uuid.uuid4())
    created = client.post(
        f"{API}/vault/items",
        headers=h,
        json={"id": item_id, "item_type": "login", "encrypted_data": CIPHERTEXT, "favorite": False},
    )
    assert created.status_code == 201, created.text
    assert created.json()["id"] == item_id
    assert created.json()["encrypted_data"] == CIPHERTEXT

    listed = client.get(f"{API}/vault/items", headers=h)
    assert listed.status_code == 200 and len(listed.json()) == 1

    fetched = client.get(f"{API}/vault/items/{item_id}", headers=h)
    assert fetched.status_code == 200

    updated_blob = b64(52, b"u")
    patched = client.patch(
        f"{API}/vault/items/{item_id}", headers=h, json={"encrypted_data": updated_blob}
    )
    assert patched.status_code == 200 and patched.json()["encrypted_data"] == updated_blob

    fav = client.post(f"{API}/vault/items/{item_id}/favorite", headers=h)
    assert fav.json()["favorite"] is True
    only_fav = client.get(f"{API}/vault/items", headers=h, params={"favorite": True})
    assert len(only_fav.json()) == 1

    # soft delete -> trash
    deleted = client.delete(f"{API}/vault/items/{item_id}", headers=h)
    assert deleted.status_code == 200
    assert client.get(f"{API}/vault/items/{item_id}", headers=h).status_code == 404
    trash = client.get(f"{API}/vault/trash", headers=h)
    assert len(trash.json()) == 1
    trash_id = trash.json()[0]["id"]

    # restore
    restored = client.post(f"{API}/vault/trash/{trash_id}/restore", headers=h)
    assert restored.status_code == 200 and restored.json()["id"] == item_id
    assert client.get(f"{API}/vault/items", headers=h).json()[0]["favorite"] is True

    # delete again and purge for good
    client.delete(f"{API}/vault/items/{item_id}", headers=h)
    trash_id = client.get(f"{API}/vault/trash", headers=h).json()[0]["id"]
    assert client.delete(f"{API}/vault/trash/{trash_id}", headers=h).status_code == 204
    assert client.get(f"{API}/vault/trash", headers=h).json() == []


def test_duplicate_item_id_rejected(client):
    token = make_user(client, f"dupitem-{uuid.uuid4().hex[:8]}@example.com")
    h = hdr(token)
    item_id = str(uuid.uuid4())
    body = {"id": item_id, "item_type": "note", "encrypted_data": CIPHERTEXT}
    assert client.post(f"{API}/vault/items", headers=h, json=body).status_code == 201
    assert client.post(f"{API}/vault/items", headers=h, json=body).status_code == 409


def test_item_requires_ciphertext(client):
    token = make_user(client, f"noblob-{uuid.uuid4().hex[:8]}@example.com")
    resp = client.post(
        f"{API}/vault/items",
        headers=hdr(token),
        json={"item_type": "login", "encrypted_data": "not-base64!!"},
    )
    assert resp.status_code == 422


def test_vault_items_are_isolated_between_users(client, other_client):
    owner_token = make_user(client, f"owner-{uuid.uuid4().hex[:8]}@example.com")
    item_id = str(uuid.uuid4())
    client.post(
        f"{API}/vault/items",
        headers=hdr(owner_token),
        json={"id": item_id, "item_type": "login", "encrypted_data": CIPHERTEXT},
    )

    other_token = make_user(other_client, f"intruder-{uuid.uuid4().hex[:8]}@example.com")
    assert other_client.get(f"{API}/vault/items", headers=hdr(other_token)).json() == []
    assert other_client.get(f"{API}/vault/items/{item_id}", headers=hdr(other_token)).status_code == 404
    assert (
        other_client.delete(f"{API}/vault/items/{item_id}", headers=hdr(other_token)).status_code
        == 404
    )


def test_unverified_user_cannot_use_vault(client):
    email = f"pending-{uuid.uuid4().hex[:8]}@example.com"
    register(client, email)  # not verified
    # force a token by logging in after manual verification flag change
    from app.database import SessionLocal
    from app.models import User
    from sqlalchemy import select

    db = SessionLocal()
    user = db.scalar(select(User).where(User.email == email))
    user.is_verified = True
    db.commit()
    db.close()
    token = login(client, email).json()["access_token"]

    db = SessionLocal()
    user = db.scalar(select(User).where(User.email == email))
    user.is_verified = False
    db.commit()
    db.close()

    resp = client.get(f"{API}/vault/items", headers=hdr(token))
    assert resp.status_code == 403


# --------------------------------------------------------------------------- #
# folders
# --------------------------------------------------------------------------- #
def test_folder_crud_and_item_detach(client):
    token = make_user(client, f"folder-{uuid.uuid4().hex[:8]}@example.com")
    h = hdr(token)

    folder = client.post(f"{API}/folders", headers=h, json={"name": b64(40, b"f")})
    assert folder.status_code == 201
    folder_id = folder.json()["id"]

    item_id = str(uuid.uuid4())
    client.post(
        f"{API}/vault/items",
        headers=h,
        json={
            "id": item_id,
            "item_type": "login",
            "encrypted_data": CIPHERTEXT,
            "folder_id": folder_id,
        },
    )
    in_folder = client.get(f"{API}/vault/items", headers=h, params={"folder_id": folder_id})
    assert len(in_folder.json()) == 1

    renamed = client.patch(f"{API}/folders/{folder_id}", headers=h, json={"name": b64(41, b"g")})
    assert renamed.status_code == 200

    assert client.delete(f"{API}/folders/{folder_id}", headers=h).status_code == 204
    orphan = client.get(f"{API}/vault/items/{item_id}", headers=h)
    assert orphan.status_code == 200 and orphan.json()["folder_id"] is None


def test_item_cannot_reference_foreign_folder(client, other_client):
    owner = make_user(client, f"foldowner-{uuid.uuid4().hex[:8]}@example.com")
    folder_id = client.post(f"{API}/folders", headers=hdr(owner), json={"name": b64(40, b"f")}).json()["id"]

    thief = make_user(other_client, f"foldthief-{uuid.uuid4().hex[:8]}@example.com")
    resp = other_client.post(
        f"{API}/vault/items",
        headers=hdr(thief),
        json={"item_type": "login", "encrypted_data": CIPHERTEXT, "folder_id": folder_id},
    )
    assert resp.status_code == 400


# --------------------------------------------------------------------------- #
# master password / recovery
# --------------------------------------------------------------------------- #
def test_change_master_password(client):
    email = f"change-{uuid.uuid4().hex[:8]}@example.com"
    token = make_user(client, email, "old-master")
    resp = client.post(
        f"{API}/auth/change-master-password",
        headers=hdr(token),
        json={
            "current_auth_hash": auth_hash("old-master"),
            "new_auth_hash": auth_hash("new-master"),
            "kdf_configuration": {
                "algorithm": "PBKDF2-SHA256",
                "iterations": 600_000,
                "salt": b64(16, b"n"),
            },
            "encrypted_key_material": b64(64, b"n"),
            "recovery_key_material": b64(64, b"n"),
        },
    )
    assert resp.status_code == 200, resp.text

    assert login(client, email, "old-master").status_code == 401
    # every existing session was revoked by the change
    assert client.post(f"{API}/auth/refresh").status_code == 401
    assert login(client, email, "new-master").status_code == 200


def test_change_master_password_requires_current(client):
    email = f"changebad-{uuid.uuid4().hex[:8]}@example.com"
    token = make_user(client, email, "right")
    resp = client.post(
        f"{API}/auth/change-master-password",
        headers=hdr(token),
        json={
            "current_auth_hash": auth_hash("wrong"),
            "new_auth_hash": auth_hash("new"),
            "kdf_configuration": {
                "algorithm": "PBKDF2-SHA256",
                "iterations": 600_000,
                "salt": b64(16, b"n"),
            },
            "encrypted_key_material": b64(64, b"n"),
        },
    )
    assert resp.status_code == 403


def test_password_reset_flow(client):
    email = f"reset-{uuid.uuid4().hex[:8]}@example.com"
    make_user(client, email, "forgotten")

    forgot = client.post(f"{API}/auth/forgot-password", json={"email": email})
    assert forgot.status_code == 200
    reset_token = forgot.json()["dev_token"]
    assert reset_token

    done = client.post(
        f"{API}/auth/reset-password",
        json={
            "token": reset_token,
            "auth_hash": auth_hash("brand-new"),
            "kdf_configuration": {
                "algorithm": "PBKDF2-SHA256",
                "iterations": 600_000,
                "salt": b64(16, b"r"),
            },
            "encrypted_key_material": b64(64, b"r"),
        },
    )
    assert done.status_code == 200, done.text
    assert login(client, email, "brand-new").status_code == 200
    assert login(client, email, "forgotten").status_code == 401

    # token cannot be reused
    replay = client.post(
        f"{API}/auth/reset-password",
        json={
            "token": reset_token,
            "auth_hash": auth_hash("again"),
            "kdf_configuration": {
                "algorithm": "PBKDF2-SHA256",
                "iterations": 600_000,
                "salt": b64(16, b"r"),
            },
            "encrypted_key_material": b64(64, b"r"),
        },
    )
    assert replay.status_code == 400


def test_forgot_password_does_not_leak_accounts(client):
    resp = client.post(
        f"{API}/auth/forgot-password", json={"email": f"nobody-{uuid.uuid4().hex[:8]}@example.com"}
    )
    assert resp.status_code == 200
    assert "If an account exists" in resp.json()["message"]


# --------------------------------------------------------------------------- #
# rate limiter unit test
# --------------------------------------------------------------------------- #
def test_sliding_window_limiter():
    from app.security import SlidingWindowLimiter

    limiter = SlidingWindowLimiter(limit=2, window_seconds=60)
    assert limiter.check("k")[0] is True
    assert limiter.check("k")[0] is True
    allowed, retry_after = limiter.check("k")
    assert allowed is False and retry_after >= 1
    assert limiter.check("other")[0] is True
