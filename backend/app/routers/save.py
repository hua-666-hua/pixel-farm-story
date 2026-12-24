from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from ..core.deps import get_current_user
from ..db.session import get_db
from ..services import save_service

router = APIRouter(prefix="/api/save", tags=["存档"])


class SaveUpdateRequest(BaseModel):
    # 仅客户端字段；其余字段即使传入也会被忽略
    player_pos: dict | None = None
    player2_pos: dict | None = None  # 双人预留：null=单机
    tutorial_done: bool | None = None


@router.get("")
def read_save(current_user: dict = Depends(get_current_user),
              db: Session = Depends(get_db)):
    save = save_service.get_or_create_save(db, current_user["id"])
    return save_service.save_to_dict(save)


@router.put("")
def write_save(body: SaveUpdateRequest,
               current_user: dict = Depends(get_current_user),
               db: Session = Depends(get_db)):
    save = save_service.get_or_create_save(db, current_user["id"])
    try:
        save_service.update_client_fields(db, save, body.model_dump(exclude_unset=True))
    except ValueError as e:
        raise HTTPException(status_code=422, detail=str(e))
    return {
        "saved": True,
        "saved_at": datetime.now(timezone.utc).isoformat(),
    }
