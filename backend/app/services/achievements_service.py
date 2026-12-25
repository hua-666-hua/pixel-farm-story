"""任务三 成就系统：配置驱动 + 后端结算点评估，幂等写入存档。

存档字段 save.achievements（JSON 数组）：[{"id": str, "day": int}]（day = 达成时的游戏天数）。
各结算点（睡觉过日/商店卖出/任务交付/告白成功/拾取/种树/开垦/收获）调用 evaluate()：
- 状态型成就（金币/好感/过冬/全作物/恋人）由存档状态推导；
- 动作型成就（初次开垦/初次收获/种树/拾取矿石/首个任务）由结算点以 extra 直接触发；
- 已达成的 id 不再重复写入（幂等），仅新达成随该次响应 newly_unlocked 返回。
"""
from . import memory_service


def _has_item(inventory: list, item_id: str) -> bool:
    return any(i.get("item_id") == item_id and i.get("count", 0) > 0 for i in inventory)


def _conditions(save, cfg: dict) -> dict:
    """状态型成就条件表（动作型由 extra 直接触发）。"""
    crop_ids = [c["crop_id"] for c in cfg["crops"]]
    favor_max = max(save.favor.values()) if save.favor else 0
    lover = False
    for n in cfg["npcs"]:
        if memory_service.is_lover(save.user_id, n["npc_id"], save.slot):
            lover = True
            break
    return {
        "gold_100": save.gold >= 100,
        "gold_300": save.gold >= 300,
        "favor_friend": favor_max >= 50,
        "favor_best": favor_max >= 100,
        "lover": lover,
        "survive_winter": save.day >= 29,  # 第 29 天回春 = 活过第一个冬天
        "all_crops": all(_has_item(save.inventory, c) for c in crop_ids),
    }


def evaluate(save, cfg: dict, extra: set | None = None) -> list[dict]:
    """检查全部成就：新达成写入 save.achievements 并返回新达成列表（幂等）。

    extra：本次动作直接触发的成就 id 集合（如初次开垦/种树等动作型成就）。
    注意：调用方负责 db.commit()（各结算点已有提交逻辑）。
    """
    unlocked = {a["id"] for a in (save.achievements or [])}
    conditions = _conditions(save, cfg)
    new = []
    for a in cfg.get("achievements", []):
        aid = a["id"]
        if aid in unlocked:
            continue
        hit = conditions.get(aid, False) or (extra and aid in extra)
        if hit:
            save.achievements = list(save.achievements or []) + [
                {"id": aid, "day": save.day}]
            new.append({"id": aid, "name": a["name"], "desc": a["desc"], "day": save.day})
    return new
