"""M19 长期记忆与送礼记录：按（用户, NPC）持久化到 JSON 文件。

文件路径：backend/data/memory/{user_id}_{npc_id}.json
结构：{"memories": [{"category", "content", "updated_at"}], "gifts": [{"day", "item_id", "favor_delta", "ts"}]}
"""
import json
import os
import time

# services/ → app/ → backend/
_BACKEND_DIR = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
MEMORY_DIR = os.path.join(_BACKEND_DIR, "data", "memory")

# M19：超过 30 天的记忆视为过期，不注入
EXPIRE_SECONDS = 30 * 86400
VALID_CATEGORIES = ("偏好", "目标", "其他")


def _path(user_id: int, npc_id: str) -> str:
    return os.path.join(MEMORY_DIR, f"{user_id}_{npc_id}.json")


def load(user_id: int, npc_id: str) -> dict:
    try:
        with open(_path(user_id, npc_id), "r", encoding="utf-8") as f:
            data = json.load(f)
        if isinstance(data, dict):
            data.setdefault("memories", [])
            data.setdefault("gifts", [])
            return data
    except (FileNotFoundError, json.JSONDecodeError):
        pass
    return {"memories": [], "gifts": []}


def _write(user_id: int, npc_id: str, data: dict) -> None:
    os.makedirs(MEMORY_DIR, exist_ok=True)
    with open(_path(user_id, npc_id), "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)


def add_memory(user_id: int, npc_id: str, category: str, content: str) -> dict:
    """同一（用户, NPC, 类别）只保留最新一条。"""
    if category not in VALID_CATEGORIES:
        category = "其他"
    data = load(user_id, npc_id)
    now = time.time()
    data["memories"] = [m for m in data["memories"] if m.get("category") != category]
    data["memories"].append({"category": category, "content": content,
                             "updated_at": now})
    _write(user_id, npc_id, data)
    return {"category": category, "content": content}


def valid_memories(user_id: int, npc_id: str) -> list[dict]:
    """未过期（≤30 天）的记忆，供系统指令注入。"""
    now = time.time()
    return [m for m in load(user_id, npc_id).get("memories", [])
            if now - m.get("updated_at", 0) <= EXPIRE_SECONDS]


def add_gift_record(user_id: int, npc_id: str, game_day: int,
                    item_id: str, favor_delta: int) -> None:
    data = load(user_id, npc_id)
    data["gifts"].append({"day": game_day, "item_id": item_id,
                          "favor_delta": favor_delta, "ts": time.time()})
    _write(user_id, npc_id, data)


def has_gifted_today(user_id: int, npc_id: str, game_day: int) -> bool:
    return any(g.get("day") == game_day for g in load(user_id, npc_id).get("gifts", []))


# ===== 好感里程碑（每 NPC 每档一次性）与升档提及标记（跨对话持久） =====
def milestone_claimed(user_id: int, npc_id: str) -> list[int]:
    return load(user_id, npc_id).get("milestones", [])


def record_milestone(user_id: int, npc_id: str, threshold: int) -> None:
    data = load(user_id, npc_id)
    claimed = data.setdefault("milestones", [])
    if threshold not in claimed:
        claimed.append(threshold)
        _write(user_id, npc_id, data)


def announced_level(user_id: int, npc_id: str) -> int:
    return load(user_id, npc_id).get("announced_level", 1)


def record_announced_level(user_id: int, npc_id: str, level: int) -> None:
    data = load(user_id, npc_id)
    data["announced_level"] = level
    _write(user_id, npc_id, data)


# ===== 恋人状态（confess_love 成功后写入，跨会话持久） =====
def is_lover(user_id: int, npc_id: str) -> bool:
    return bool(load(user_id, npc_id).get("lover", False))


def set_lover(user_id: int, npc_id: str, flag: bool) -> None:
    data = load(user_id, npc_id)
    data["lover"] = flag
    _write(user_id, npc_id, data)
