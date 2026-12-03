"""Pydantic request/response models with strict validation."""

from __future__ import annotations

import base64
import binascii
import uuid
from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator

ItemType = Literal["login", "note", "card", "identity"]


def _is_base64_of(value: str, nbytes: int) -> bool:
    try:
        raw = base64.b64decode(value, validate=True)
    except (binascii.Error, ValueError):
        return False
    return len(raw) == nbytes


class KdfConfiguration(BaseModel):
    """Client-declared key-derivation parameters, stored verbatim."""

    algorithm: Literal["PBKDF2-SHA256"] = "PBKDF2-SHA256"
    iterations: int = Field(default=600_000, ge=100_000, le=5_000_000)
    salt: str = Field(..., min_length=16, max_length=128)

    @field_validator("salt")
    @classmethod
    def _salt_is_base64(cls, v: str) -> str:
        if not _is_base64_of(v, 16):
            raise ValueError("salt must be base64 of exactly 16 bytes")
        return v


class Ciphertext(BaseModel):
    """Base64 of nonce(12) || AES-256-GCM ciphertext+tag."""

    value: str = Field(..., min_length=20, max_length=200_000)

    @field_validator("value")
    @classmethod
    def _b64(cls, v: str) -> str:
        try:
            base64.b64decode(v, validate=True)
        except (binascii.Error, ValueError) as exc:
            raise ValueError("must be base64") from exc
        return v


# --------------------------------------------------------------------------- #
# Auth
# --------------------------------------------------------------------------- #
class RegisterRequest(BaseModel):
    email: EmailStr
    auth_hash: str = Field(..., min_length=32, max_length=128)
    kdf_configuration: KdfConfiguration
    encrypted_key_material: str = Field(..., min_length=40, max_length=2048)
    recovery_key_material: str | None = Field(default=None, max_length=2048)

    @field_validator("auth_hash")
    @classmethod
    def _auth_hash_shape(cls, v: str) -> str:
        if not _is_base64_of(v, 32):
            raise ValueError("auth_hash must be base64 of exactly 32 bytes")
        return v


class LoginRequest(BaseModel):
    email: EmailStr
    auth_hash: str = Field(..., min_length=32, max_length=128)

    @field_validator("auth_hash")
    @classmethod
    def _auth_hash_shape(cls, v: str) -> str:
        if not _is_base64_of(v, 32):
            raise ValueError("auth_hash must be base64 of exactly 32 bytes")
        return v


class KdfParamsRequest(BaseModel):
    email: EmailStr


class KdfParamsResponse(BaseModel):
    kdf_configuration: KdfConfiguration


class VerifyEmailRequest(BaseModel):
    token: str = Field(..., min_length=16, max_length=256)


class ForgotPasswordRequest(BaseModel):
    email: EmailStr


class ResetPasswordRequest(BaseModel):
    token: str = Field(..., min_length=16, max_length=256)
    auth_hash: str = Field(..., min_length=32, max_length=128)
    kdf_configuration: KdfConfiguration
    encrypted_key_material: str = Field(..., min_length=40, max_length=2048)
    recovery_key_material: str | None = Field(default=None, max_length=2048)


class ResetPrepareRequest(BaseModel):
    token: str = Field(..., min_length=16, max_length=256)


class ResetPrepareResponse(BaseModel):
    """Non-secret material the browser needs to re-wrap the vault key on reset."""

    email_masked: str
    kdf_configuration: KdfConfiguration
    recovery_key_material: str | None = None
    has_recovery_code: bool = False


class ChangeMasterPasswordRequest(BaseModel):
    current_auth_hash: str = Field(..., min_length=32, max_length=128)
    new_auth_hash: str = Field(..., min_length=32, max_length=128)
    kdf_configuration: KdfConfiguration
    encrypted_key_material: str = Field(..., min_length=40, max_length=2048)
    recovery_key_material: str | None = Field(default=None, max_length=2048)


class DeleteAccountRequest(BaseModel):
    auth_hash: str = Field(..., min_length=32, max_length=128)


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    email: EmailStr
    is_verified: bool
    created_at: datetime
    last_login_at: datetime | None = None


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    expires_in: int
    user: UserOut


class RegisterResponse(BaseModel):
    user: UserOut
    message: str
    dev_verification_token: str | None = None


class SecuritySettingsOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    encrypted_key_material: str
    recovery_key_material: str | None = None
    kdf_configuration: dict[str, Any]
    updated_at: datetime


class MessageResponse(BaseModel):
    message: str
    dev_token: str | None = None


# --------------------------------------------------------------------------- #
# Vault
# --------------------------------------------------------------------------- #
class VaultItemCreate(BaseModel):
    id: uuid.UUID | None = None  # client generated so the AAD can bind the id
    item_type: ItemType
    encrypted_data: str = Field(..., min_length=20, max_length=200_000)
    folder_id: uuid.UUID | None = None
    favorite: bool = False


class VaultItemUpdate(BaseModel):
    item_type: ItemType | None = None
    encrypted_data: str | None = Field(default=None, min_length=20, max_length=200_000)
    folder_id: uuid.UUID | None = None
    favorite: bool | None = None


class VaultItemOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    item_type: str
    encrypted_data: str
    folder_id: uuid.UUID | None
    favorite: bool
    created_at: datetime
    updated_at: datetime


class DeletedItemOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    original_item_id: uuid.UUID
    item_type: str
    encrypted_data: str
    folder_id: uuid.UUID | None
    favorite: bool
    item_created_at: datetime | None
    deleted_at: datetime


# --------------------------------------------------------------------------- #
# Folders
# --------------------------------------------------------------------------- #
class FolderCreate(BaseModel):
    # Client generated so the folder name can be bound to its id as AES-GCM AAD.
    id: uuid.UUID | None = None
    name: str = Field(..., min_length=20, max_length=4096)  # base64 ciphertext


class FolderUpdate(BaseModel):
    name: str = Field(..., min_length=20, max_length=4096)


class FolderOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    name: str
    created_at: datetime
    updated_at: datetime
