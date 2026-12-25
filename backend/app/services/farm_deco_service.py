"""M26/M30 场景空白装饰：farm 与 village 地图随机散布不可交互装饰。

状态存 save.maps["farm_deco"] / save.maps["village_deco"]（JSON 列，向后兼容：
缺失时按配置随机生成）：
{
  "items": [{"x": int, "y": int, "kind": "bush|stone|flower|tree"}],
}
生成规则（config grove.farm_deco / grove.village_deco，两图共用同一套逻辑）：
- 数量：bushes/stones/flowers/trees 各自 min~max 随机；
- 位置：地图范围内随机，跳过 blocked 矩形（道路/建筑与门口热区/NPC 日程点、
  游走半径与 roam 巡逻线/夜晚归所/出入口通道/水域），保证路线与 NPC 走动畅通；
- 同格不重复；bush/stone/tree 为占格碰撞，flower 仅视觉不挡路。
装饰生成后随存档持久化，睡觉结算不更新（静态场景）。
"""
import random

from .save_service import load_world_config

MAP_SIZES = {"farm_deco": (40, 30), "village_deco": (40, 30)}


def _in_blocked(blocked: list[dict], x: int, y: int) -> bool:
    return any(b["x1"] <= x <= b["x2"] and b["y1"] <= y <= b["y2"] for b in blocked)


def _generate_deco(cfg: dict, w: int, h: int) -> dict:
    blocked = cfg.get("blocked", [])
    free = [(x, y) for x in range(w) for y in range(h)
            if not _in_blocked(blocked, x, y)]
    random.shuffle(free)
    items: list[dict] = []
    for kind, singular in (("bushes", "bush"), ("stones", "stone"),
                           ("flowers", "flower"), ("trees", "tree")):
        n = cfg.get(kind, {})
        count = random.randint(n.get("min", 0), n.get("max", 0)) if n else 0
        for _ in range(count):
            if not free:
                break
            x, y = free.pop()
            items.append({"x": x, "y": y, "kind": singular})
    return {"items": items}


def _ensure_deco(maps: dict, key: str) -> dict:
    """取指定地图的装饰状态；旧存档无字段时按配置随机生成（向后兼容）。"""
    deco = maps.get(key)
    if isinstance(deco, dict) and "items" in deco:
        return deco
    cfg = load_world_config().get("grove", {}).get(key, {})
    w, h = MAP_SIZES[key]
    deco = _generate_deco(cfg, w, h)
    maps[key] = deco
    return deco


def ensure_farm_deco(maps: dict) -> dict:
    return _ensure_deco(maps, "farm_deco")


def ensure_village_deco(maps: dict) -> dict:
    """M30 村庄绿地装饰（与农场装饰共用生成逻辑）。"""
    return _ensure_deco(maps, "village_deco")
