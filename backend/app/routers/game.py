from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy.orm import Session

from ..core.deps import get_current_user
from ..db.session import get_db
from ..services import farm_service, save_service, shop_service

router = APIRouter(prefix="/api/game", tags=["游戏功能"])


class SleepRequest(BaseModel):
    elapsed_seconds: int
    faint: bool = False  # 晕倒入睡（仅夜晚）：跳过时长校验并扣罚金


class UpgradeRequest(BaseModel):
    tool_id: str


@router.post("/sleep")
def sleep(body: SleepRequest,
          current_user: dict = Depends(get_current_user),
          db: Session = Depends(get_db)):
    save = save_service.get_or_create_save(db, current_user["id"])
    return farm_service.sleep(db, save, body.elapsed_seconds, faint=body.faint)


@router.post("/upgrade")
def upgrade(body: UpgradeRequest,
            current_user: dict = Depends(get_current_user),
            db: Session = Depends(get_db)):
    save = save_service.get_or_create_save(db, current_user["id"])
    return shop_service.upgrade(db, save, body.tool_id)
