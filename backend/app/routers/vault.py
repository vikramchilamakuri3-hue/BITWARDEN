"""Vault item CRUD, soft delete (trash), restore and purge.

Every query is scoped by the authenticated user id; a row that belongs to
somebody else is indistinguishable from a missing row (404, never 403).
"""

from __future__ import annotations

import uuid
from datetime import timedelta

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..database import get_db
from ..deps import get_verified_user
from ..models import DeletedItem, Folder, User, VaultItem, utcnow
from ..schemas import DeletedItemOut, VaultItemCreate, VaultItemOut, VaultItemUpdate

router = APIRouter(prefix="/vault", tags=["Vault"])

TRASH_RETENTION_DAYS = 30


def _get_owned_item(db: Session, user: User, item_id: uuid.UUID) -> VaultItem:
    item = db.scalar(
        select(VaultItem).where(VaultItem.id == item_id, VaultItem.user_id == user.id)
    )
    if item is None:
        raise HTTPException(status_code=404, detail="Vault item not found")
    return item


def _assert_folder_owned(db: Session, user: User, folder_id: uuid.UUID | None) -> None:
    if folder_id is None:
        return
    exists = db.scalar(
        select(Folder.id).where(Folder.id == folder_id, Folder.user_id == user.id)
    )
    if exists is None:
        raise HTTPException(status_code=400, detail="Folder not found")


@router.get("/items", response_model=list[VaultItemOut])
def list_items(
    item_type: str | None = Query(default=None, pattern="^(login|note|card|identity)$"),
    folder_id: uuid.UUID | None = None,
    favorite: bool | None = None,
    user: User = Depends(get_verified_user),
    db: Session = Depends(get_db),
) -> list[VaultItem]:
    stmt = select(VaultItem).where(VaultItem.user_id == user.id)
    if item_type:
        stmt = stmt.where(VaultItem.item_type == item_type)
    if folder_id is not None:
        stmt = stmt.where(VaultItem.folder_id == folder_id)
    if favorite is not None:
        stmt = stmt.where(VaultItem.favorite.is_(favorite))
    stmt = stmt.order_by(VaultItem.updated_at.desc())
    return list(db.scalars(stmt).all())


@router.get("/items/{item_id}", response_model=VaultItemOut)
def get_item(
    item_id: uuid.UUID,
    user: User = Depends(get_verified_user),
    db: Session = Depends(get_db),
) -> VaultItem:
    return _get_owned_item(db, user, item_id)


@router.post("/items", response_model=VaultItemOut, status_code=status.HTTP_201_CREATED)
def create_item(
    payload: VaultItemCreate,
    user: User = Depends(get_verified_user),
    db: Session = Depends(get_db),
) -> VaultItem:
    item_id = payload.id or uuid.uuid4()
    if db.scalar(select(VaultItem.id).where(VaultItem.id == item_id)) is not None:
        raise HTTPException(status_code=409, detail="An item with this id already exists")
    _assert_folder_owned(db, user, payload.folder_id)

    item = VaultItem(
        id=item_id,
        user_id=user.id,
        item_type=payload.item_type,
        encrypted_data=payload.encrypted_data,
        folder_id=payload.folder_id,
        favorite=payload.favorite,
    )
    db.add(item)
    db.commit()
    db.refresh(item)
    return item


@router.patch("/items/{item_id}", response_model=VaultItemOut)
def update_item(
    item_id: uuid.UUID,
    payload: VaultItemUpdate,
    user: User = Depends(get_verified_user),
    db: Session = Depends(get_db),
) -> VaultItem:
    item = _get_owned_item(db, user, item_id)
    data = payload.model_dump(exclude_unset=True)

    if "folder_id" in data:
        _assert_folder_owned(db, user, data["folder_id"])
    for field, value in data.items():
        setattr(item, field, value)
    if data:
        item.updated_at = utcnow()
    db.commit()
    db.refresh(item)
    return item


@router.post("/items/{item_id}/favorite", response_model=VaultItemOut)
def toggle_favorite(
    item_id: uuid.UUID,
    user: User = Depends(get_verified_user),
    db: Session = Depends(get_db),
) -> VaultItem:
    item = _get_owned_item(db, user, item_id)
    item.favorite = not item.favorite
    item.updated_at = utcnow()
    db.commit()
    db.refresh(item)
    return item


@router.delete("/items/{item_id}", response_model=DeletedItemOut)
def delete_item(
    item_id: uuid.UUID,
    user: User = Depends(get_verified_user),
    db: Session = Depends(get_db),
) -> DeletedItem:
    """Soft delete: move the ciphertext to the trash for 30 days."""
    item = _get_owned_item(db, user, item_id)
    trashed = DeletedItem(
        user_id=user.id,
        original_item_id=item.id,
        item_type=item.item_type,
        encrypted_data=item.encrypted_data,
        folder_id=item.folder_id,
        favorite=item.favorite,
        item_created_at=item.created_at,
        deleted_at=utcnow(),
    )
    db.add(trashed)
    db.delete(item)
    db.commit()
    db.refresh(trashed)
    return trashed


# --------------------------------------------------------------------------- #
# Trash
# --------------------------------------------------------------------------- #
@router.get("/trash", response_model=list[DeletedItemOut])
def list_trash(
    user: User = Depends(get_verified_user), db: Session = Depends(get_db)
) -> list[DeletedItem]:
    cutoff = utcnow() - timedelta(days=TRASH_RETENTION_DAYS)
    expired = db.scalars(
        select(DeletedItem).where(DeletedItem.user_id == user.id, DeletedItem.deleted_at < cutoff)
    ).all()
    if expired:
        for row in expired:
            db.delete(row)
        db.commit()

    return list(
        db.scalars(
            select(DeletedItem)
            .where(DeletedItem.user_id == user.id)
            .order_by(DeletedItem.deleted_at.desc())
        ).all()
    )


@router.post("/trash/{trash_id}/restore", response_model=VaultItemOut)
def restore_item(
    trash_id: uuid.UUID,
    user: User = Depends(get_verified_user),
    db: Session = Depends(get_db),
) -> VaultItem:
    trashed = db.scalar(
        select(DeletedItem).where(DeletedItem.id == trash_id, DeletedItem.user_id == user.id)
    )
    if trashed is None:
        raise HTTPException(status_code=404, detail="Item not found in trash")

    existing = db.scalar(
        select(VaultItem.id).where(VaultItem.id == trashed.original_item_id)
    )
    if existing is not None:
        raise HTTPException(status_code=409, detail="An item with this id already exists")

    folder_ok = (
        trashed.folder_id is not None
        and db.scalar(
            select(Folder.id).where(Folder.id == trashed.folder_id, Folder.user_id == user.id)
        )
        is not None
    )

    item = VaultItem(
        id=trashed.original_item_id,
        user_id=user.id,
        item_type=trashed.item_type,
        encrypted_data=trashed.encrypted_data,
        folder_id=trashed.folder_id if folder_ok else None,
        favorite=trashed.favorite,
        created_at=trashed.item_created_at or utcnow(),
        updated_at=utcnow(),
    )
    db.add(item)
    db.delete(trashed)
    db.commit()
    db.refresh(item)
    return item


@router.delete("/trash/{trash_id}", response_model=None, status_code=status.HTTP_204_NO_CONTENT)
def purge_item(
    trash_id: uuid.UUID,
    user: User = Depends(get_verified_user),
    db: Session = Depends(get_db),
) -> None:
    trashed = db.scalar(
        select(DeletedItem).where(DeletedItem.id == trash_id, DeletedItem.user_id == user.id)
    )
    if trashed is None:
        raise HTTPException(status_code=404, detail="Item not found in trash")
    db.delete(trashed)
    db.commit()


@router.delete("/trash", response_model=None, status_code=status.HTTP_204_NO_CONTENT)
def empty_trash(
    user: User = Depends(get_verified_user), db: Session = Depends(get_db)
) -> None:
    for row in db.scalars(select(DeletedItem).where(DeletedItem.user_id == user.id)).all():
        db.delete(row)
    db.commit()
