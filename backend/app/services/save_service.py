import copy
import json
import os
import re

from sqlalchemy.orm import Session

from ..db.models import Save, User

# 多存档大厅：槽位上限
MAX_SLOTS = 10

# 稀疏瓦片的默认状态与默认玩家出生点
DEFAULT_TILE_STATE = "locked"
DEFAULT_PLAYER_POS = {"map": "farm", "x": 200, "y": 150}
VALID_MAPS = ("farm", "village", "grove")
# 玩家形象合法取值（任务二）：客户端可选字段，仅影响渲染与 NPC 称呼
VALID_APPEARANCES = ("short", "long")
# 玩家名字（任务二）：去首尾空格后 1~8 字符，禁止 HTML/路径等危险字符与控制字符
PLAYER_NAME_PATTERN = re.compile(r"^[^<>\"'\\/\|?*\x00-\x1f]{1,8}$")

# 新存档初始背包：开局赠送萝卜种子×10（spec M21，参考星露谷开局赠送防风草种子）
INITIAL_INVENTORY = [{"item_id": "radish_seed", "count": 10}]


def current_slot(db: Session, user_id: int) -> int:
    """当前槽位（users.current_slot，默认 1）。"""
    user = db.query(User).filter(User.id == user_id).first()
    return (user.current_slot if user else 1) or 1


def select_slot(db: Session, user_id: int, slot: int) -> None:
    """切换当前槽位（大厅选槽）。"""
    user = db.query(User).filter(User.id == user_id).first()
    if user is not None:
        user.current_slot = slot
        db.commit()


def get_or_create_save(db: Session, user_id: int) -> Save:
    """按 (user_id, 当前槽) 定位存档；空槽进入时按初始状态新建。"""
    slot = current_slot(db, user_id)
    save = (db.query(Save)
            .filter(Save.user_id == user_id, Save.slot == slot)
            .first())
    if save is None:
        save = Save(user_id=user_id, slot=slot,
                    inventory=copy.deepcopy(INITIAL_INVENTORY))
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
        "appearance": save.appearance or "short",
        "player_name": save.player_name or "新农夫",
        "tool_index": save.tool_index,
        "player_pos": {"map": save.player_map, "x": save.player_x, "y": save.player_y},
        "player2_pos": save.player2_pos,
        "inventory": save.inventory,
        "favor": save.favor,
        "tasks": save.tasks,
        "achievements": save.achievements or [],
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
    # 玩家形象（任务二）：客户端可写字段，仅接受 short/long；旧存档默认 short
    appearance = data.get("appearance")
    if appearance is not None:
        if appearance not in VALID_APPEARANCES:
            raise ValueError(f"appearance 必须为 {'/'.join(VALID_APPEARANCES)}")
        save.appearance = appearance
    # 玩家名字（任务二）：客户端可写字段，去首尾空格后 1~8 字符；空串按未提供处理
    player_name = data.get("player_name")
    if player_name is not None:
        if not isinstance(player_name, str):
            raise ValueError("player_name 必须为字符串")
        name = player_name.strip()
        if name and not PLAYER_NAME_PATTERN.match(name):
            raise ValueError("player_name 限 1~8 个字符，且不含非法字符")
        if name:
            save.player_name = name
    # 手持槽索引（空手槽批次）：客户端可写字段，仅接受 0~15；越界语义（钳制到空手槽）由前端处理
    tool_index = data.get("tool_index")
    if tool_index is not None:
        if not isinstance(tool_index, int) or not (0 <= tool_index <= 15):
            raise ValueError("tool_index 必须为 0~15 的整数")
        save.tool_index = tool_index
    # 双人数据预留：键存在才处理（null 清空为单机，对象存第二玩家位置）
    if "player2_pos" in data:
        p2 = data["player2_pos"]
        if p2 is None:
            save.player2_pos = None
        elif isinstance(p2, dict):
            p2_map = p2.get("map")
            if p2_map is not None and p2_map not in VALID_MAPS:
                raise ValueError(f"player2_pos.map 必须为 {'/'.join(VALID_MAPS)}")
            p2_x = p2.get("x", 200)
            p2_y = p2.get("y", 150)
            if not isinstance(p2_x, int) or not isinstance(p2_y, int):
                raise ValueError("player2_pos.x/y 必须为整数")
            save.player2_pos = {"map": p2_map or save.player_map, "x": p2_x, "y": p2_y}
        else:
            raise ValueError("player2_pos 必须为 null 或 {map,x,y} 对象")
    db.commit()


def slot_summary(save: Save | None) -> dict | None:
    """大厅槽位摘要（无存档返回 None）。season 由天数推导（纯展示）。"""
    if save is None:
        return None
    cfg = load_world_config().get("season") or {}
    names = cfg.get("names") or ["春", "夏", "秋", "冬"]
    per = cfg.get("days_per_season") or 7
    season = names[(max(save.day, 1) - 1) // per % len(names)]
    return {
        "player_name": save.player_name or "新农夫",
        "appearance": save.appearance or "short",
        "day": save.day,
        "gold": save.gold,
        "period": save.period,
        "season": season,
        "updated_at": save.updated_at.isoformat(sep=" ", timespec="seconds")
        if save.updated_at else None,
    }


def list_slot_saves(db: Session, user_id: int) -> dict:
    """大厅数据：10 个槽位摘要 + 当前槽 + 账号名。"""
    saves = {s.slot: s for s in
             db.query(Save).filter(Save.user_id == user_id).all()}
    user = db.query(User).filter(User.id == user_id).first()
    slots = []
    for slot in range(1, MAX_SLOTS + 1):
        slots.append({"slot": slot, "save": slot_summary(saves.get(slot))})
    return {"slots": slots, "current_slot": current_slot(db, user_id),
            "username": user.username if user else ""}


def load_world_config() -> dict:
    """读取 backend/config/game_config.json（公共数据，无需登录）。"""
    path = os.path.join(
        os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))),
        "config", "game_config.json",
    )
    with open(path, "r", encoding="utf-8") as f:
        return json.load(f)
