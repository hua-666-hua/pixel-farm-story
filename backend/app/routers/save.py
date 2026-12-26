from datetime import datetime, timezone
import copy

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from ..core.deps import get_current_user
from ..db.session import get_db
from ..services import farm_deco_service, grove_service, save_service

router = APIRouter(prefix="/api/save", tags=["存档"])


class SaveUpdateRequest(BaseModel):
    # 仅客户端字段；其余字段即使传入也会被忽略
    player_pos: dict | None = None
    player2_pos: dict | None = None  # 双人预留：null=单机
    tutorial_done: bool | None = None
    appearance: str | None = None  # M28 玩家形象（short/long）
    player_name: str | None = None  # 任务二 玩家名字（去首尾空格 1~8 字符）
    tool_index: int | None = None   # 手持槽索引（0~8 工具/种子、9 空手；服务端仅限范围）


@router.get("")
def read_save(current_user: dict = Depends(get_current_user),
              db: Session = Depends(get_db)):
    save = save_service.get_or_create_save(db, current_user["id"])
    # M25 向后兼容：旧存档无 grove 字段时按初始布局生成并落库
    # M26 向后兼容：旧存档无 farm_deco 字段时按默认布局生成并落库
    maps = copy.deepcopy(save.maps)
    changed = False
    if "grove" not in maps:
        grove_service.ensure_grove(maps)
        changed = True
    if "farm_deco" not in maps:
        farm_deco_service.ensure_farm_deco(maps)
        changed = True
    # M30 向后兼容：旧存档无 village_deco 字段时按默认布局生成并落库
    if "village_deco" not in maps:
        farm_deco_service.ensure_village_deco(maps)
        changed = True
    if changed:
        save.maps = maps
        db.commit()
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
