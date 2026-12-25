from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy.orm import Session

from ..core.deps import get_current_user
from ..db.session import get_db
from ..services import grove_service, save_service

router = APIRouter(prefix="/api/grove", tags=["小树林"])


class PlantRequest(BaseModel):
    x: int
    y: int
    item_id: str | None = None  # 树种子 item_id（决定树种；缺省/旧 tree_seed 按橡树）


class PickupRequest(BaseModel):
    kind: str  # forage（采集物）| drops（落地树种/木材）
    id: int


@router.post("/plant")
def plant(body: PlantRequest,
          current_user: dict = Depends(get_current_user),
          db: Session = Depends(get_db)):
    save = save_service.get_or_create_save(db, current_user["id"])
    return grove_service.plant(db, save, body.x, body.y, body.item_id)


@router.post("/pickup")
def pickup(body: PickupRequest,
           current_user: dict = Depends(get_current_user),
           db: Session = Depends(get_db)):
    save = save_service.get_or_create_save(db, current_user["id"])
    return grove_service.pickup(db, save, body.kind, body.id)
