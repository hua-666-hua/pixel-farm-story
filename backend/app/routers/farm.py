from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy.orm import Session

from ..core.deps import get_current_user
from ..db.session import get_db
from ..services import farm_service, save_service

router = APIRouter(prefix="/api/farm", tags=["农场动作"])


class FarmActionRequest(BaseModel):
    map: str = "farm"
    x: int
    y: int
    seed_id: str | None = None


def _get_save(current_user: dict, db: Session):
    return save_service.get_or_create_save(db, current_user["id"])


@router.post("/till")
def till(body: FarmActionRequest,
         current_user: dict = Depends(get_current_user),
         db: Session = Depends(get_db)):
    farm_service._check_farm_map(body.map)
    return farm_service.till(db, _get_save(current_user, db), body.x, body.y)


@router.post("/plant")
def plant(body: FarmActionRequest,
          current_user: dict = Depends(get_current_user),
          db: Session = Depends(get_db)):
    if body.seed_id is None:
        from fastapi import HTTPException
        raise HTTPException(status_code=422, detail="缺少 seed_id")
    farm_service._check_farm_map(body.map)
    return farm_service.plant(db, _get_save(current_user, db), body.x, body.y, body.seed_id)


@router.post("/water")
def water(body: FarmActionRequest,
          current_user: dict = Depends(get_current_user),
          db: Session = Depends(get_db)):
    farm_service._check_farm_map(body.map)
    return farm_service.water(db, _get_save(current_user, db), body.x, body.y)


@router.post("/harvest")
def harvest(body: FarmActionRequest,
            current_user: dict = Depends(get_current_user),
            db: Session = Depends(get_db)):
    farm_service._check_farm_map(body.map)
    return farm_service.harvest(db, _get_save(current_user, db), body.x, body.y)
