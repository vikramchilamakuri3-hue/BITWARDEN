"""Folder CRUD. Folder names are client-encrypted ciphertext."""

from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from ..database import get_db
from ..deps import get_verified_user
from ..models import Folder, User, VaultItem, utcnow
from ..schemas import FolderCreate, FolderOut, FolderUpdate

router = APIRouter(prefix="/folders", tags=["Folders"])


def _get_owned_folder(db: Session, user: User, folder_id: uuid.UUID) -> Folder:
    folder = db.scalar(select(Folder).where(Folder.id == folder_id, Folder.user_id == user.id))
    if folder is None:
        raise HTTPException(status_code=404, detail="Folder not found")
    return folder


@router.get("", response_model=list[FolderOut])
def list_folders(
    user: User = Depends(get_verified_user), db: Session = Depends(get_db)
) -> list[Folder]:
    return list(
        db.scalars(
            select(Folder).where(Folder.user_id == user.id).order_by(Folder.created_at.asc())
        ).all()
    )


@router.post("", response_model=FolderOut, status_code=status.HTTP_201_CREATED)
def create_folder(
    payload: FolderCreate,
    user: User = Depends(get_verified_user),
    db: Session = Depends(get_db),
) -> Folder:
    folder = Folder(id=payload.id or uuid.uuid4(), user_id=user.id, name=payload.name)
    if payload.id is not None:
        clash = db.scalar(select(Folder.id).where(Folder.id == payload.id))
        if clash is not None:
            raise HTTPException(status_code=409, detail="A folder with this id already exists")
    db.add(folder)
    db.commit()
    db.refresh(folder)
    return folder


@router.patch("/{folder_id}", response_model=FolderOut)
def rename_folder(
    folder_id: uuid.UUID,
    payload: FolderUpdate,
    user: User = Depends(get_verified_user),
    db: Session = Depends(get_db),
) -> Folder:
    folder = _get_owned_folder(db, user, folder_id)
    folder.name = payload.name
    folder.updated_at = utcnow()
    db.commit()
    db.refresh(folder)
    return folder


@router.delete("/{folder_id}", response_model=None, status_code=status.HTTP_204_NO_CONTENT)
def delete_folder(
    folder_id: uuid.UUID,
    user: User = Depends(get_verified_user),
    db: Session = Depends(get_db),
) -> None:
    """Delete the folder and detach its items (items are never deleted here)."""
    folder = _get_owned_folder(db, user, folder_id)
    db.execute(
        update(VaultItem)
        .where(VaultItem.folder_id == folder.id, VaultItem.user_id == user.id)
        .values(folder_id=None)
    )
    db.delete(folder)
    db.commit()
