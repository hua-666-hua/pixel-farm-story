from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy.orm import Session

from ..core.deps import get_current_user
from ..db.session import get_db
from ..services import save_service, shop_service

router = APIRouter(prefix="/api/shop", tags=["商店"])


class ShopRequest(BaseModel):
    item_id: str
    count: int


def _get_save(current_user: dict, db: Session):
    return save_service.get_or_create_save(db, current_user["id"])


@router.post("/buy")
def buy(body: ShopRequest,
        current_user: dict = Depends(get_current_user),
        db: Session = Depends(get_db)):
    return shop_service.buy(db, _get_save(current_user, db), body.item_id, body.count)


@router.post("/sell")
def sell(body: ShopRequest,
         current_user: dict = Depends(get_current_user),
         db: Session = Depends(get_db)):
    return shop_service.sell(db, _get_save(current_user, db), body.item_id, body.count)
