from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from ..core.deps import get_current_user
from ..db.session import get_db
from ..services import save_service

router = APIRouter(prefix="/api/favor", tags=["游戏功能"])


@router.get("")
def read_favor(current_user: dict = Depends(get_current_user),
               db: Session = Depends(get_db)):
    """api.md 3.12：返回全部 NPC 的好感度数值与等级（阈值取 favor_levels）。"""
    cfg = save_service.load_world_config()
    save = save_service.get_or_create_save(db, current_user["id"])
    levels = sorted(cfg.get("favor_levels", []), key=lambda l: l["threshold"])
    result = {}
    for npc in cfg.get("npcs", []):
        points = int(save.favor.get(npc["npc_id"], 0))
        cur = levels[0]
        for lv in levels:
            if points >= lv["threshold"]:
                cur = lv
        result[npc["npc_id"]] = {"points": points, "level": cur["level"],
                                 "level_name": cur["name"]}
    return {"favor": result}
