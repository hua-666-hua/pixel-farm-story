"""多存档大厅：槽位列表 / 选槽 / 删除存档（每用户最多 10 槽）。"""
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from ..core.deps import get_current_user
from ..db.session import get_db
from ..db.models import Save
from ..services import save_service

router = APIRouter(prefix="/api/saves", tags=["saves"])

MAX_SLOTS = 10


class SelectRequest(BaseModel):
    slot: int


@router.get("")
def list_saves(db: Session = Depends(get_db),
               current_user: dict = Depends(get_current_user)) -> dict:
    """大厅：10 个槽位摘要列表 + 当前槽 + 账号名。"""
    return save_service.list_slot_saves(db, current_user["id"])


@router.post("/select")
def select_slot(body: SelectRequest, db: Session = Depends(get_db),
                current_user: dict = Depends(get_current_user)) -> dict:
    """选槽：写入 users.current_slot，返回该槽摘要（无存档为 null，空槽进游戏即新开局）。"""
    if not (1 <= body.slot <= MAX_SLOTS):
        raise HTTPException(status_code=422, detail="槽位编号须为 1~10")
    save_service.select_slot(db, current_user["id"], body.slot)
    save = (db.query(Save)
            .filter(Save.user_id == current_user["id"], Save.slot == body.slot)
            .first())
    return {"slot": body.slot, "save": save_service.slot_summary(save)}


@router.delete("/{slot}")
def delete_slot_save(slot: int, db: Session = Depends(get_db),
                     current_user: dict = Depends(get_current_user)) -> dict:
    """删除指定槽存档（大厅删除按钮；当前槽指向不变，进入时按空槽新建）。"""
    if not (1 <= slot <= MAX_SLOTS):
        raise HTTPException(status_code=422, detail="槽位编号须为 1~10")
    save = (db.query(Save)
            .filter(Save.user_id == current_user["id"], Save.slot == slot)
            .first())
    if save is None:
        raise HTTPException(status_code=404, detail="该槽位没有存档")
    db.delete(save)
    db.commit()
    return {"ok": True, "slot": slot}
