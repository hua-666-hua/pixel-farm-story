import json
import os

from sqlalchemy.orm import Session

from ..db.models import Save

# 稀疏瓦片的默认状态与默认玩家出生点
DEFAULT_TILE_STATE = "locked"
DEFAULT_PLAYER_POS = {"map": "farm", "x": 200, "y": 150}
VALID_MAPS = ("farm", "village")


def get_or_create_save(db: Session, user_id: int) -> Save:
    save = db.query(Save).filter(Save.user_id == user_id).first()
    if save is None:
        save = Save(user_id=user_id)
        db.add(save)
        db.commit()
        db.refresh(save)
    return save


def save_to_dict(save: Save) -> dict:
    return {
        "day": save.day,
        "period": save.period,
        "gold": save.gold,
        "tool_levels": save.tool_levels,
        "tutorial_done": save.tutorial_done,
        "player_pos": {"map": save.player_map, "x": save.player_x, "y": save.player_y},
        "inventory": save.inventory,
        "favor": save.favor,
        "tasks": save.tasks,
        "maps": save.maps,
    }


def update_client_fields(db: Session, save: Save, data: dict) -> None:
    """PUT /api/save：幂等覆盖，仅接受客户端字段（玩家位置、引导标记），
    请求中携带的服务端字段一律忽略（api.md 数据所有权约定）。"""
    player_pos = data.get("player_pos")
    if player_pos is not None:
        if not isinstance(player_pos, dict):
            raise ValueError("player_pos 必须为对象")
        pos_map = player_pos.get("map")
        pos_x = player_pos.get("x")
        pos_y = player_pos.get("y")
        if pos_map is not None:
            if pos_map not in VALID_MAPS:
                raise ValueError(f"player_pos.map 必须为 {'/'.join(VALID_MAPS)}")
            save.player_map = pos_map
        if pos_x is not None or pos_y is not None:
            if not isinstance(pos_x, int) or not isinstance(pos_y, int):
                raise ValueError("player_pos.x/y 必须为整数")
            save.player_x = pos_x
            save.player_y = pos_y
    tutorial_done = data.get("tutorial_done")
    if tutorial_done is not None:
        if not isinstance(tutorial_done, bool):
            raise ValueError("tutorial_done 必须为布尔值")
        save.tutorial_done = tutorial_done
    db.commit()


def load_world_config() -> dict:
    """读取 backend/config/game_config.json（公共数据，无需登录）。"""
    path = os.path.join(
        os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))),
        "config", "game_config.json",
    )
    with open(path, "r", encoding="utf-8") as f:
        return json.load(f)
