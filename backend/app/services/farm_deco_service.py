"""M26 农场空白装饰：farm 地图非耕地区随机散布不可交互装饰。

状态存 save.maps["farm_deco"]（JSON 列，向后兼容：缺失时按配置随机生成）：
{
  "items": [{"x": int, "y": int, "kind": "bush|stone|flower|tree"}],
}
生成规则（config grove.farm_deco）：
- 数量：bushes/stones/flowers/trees 各自 min~max 随机；
- 位置：farm 全图随机，跳过 blocked 矩形（河流/农田区+边缘/农舍与门口/
  主路及两侧留白/农场林角/泥土点缀），保证主路、农舍门口与农田区边缘畅通；
- 同格不重复；bush/stone/tree 为占格碰撞，flower 仅视觉不挡路。
装饰生成后随存档持久化，睡觉结算不更新（静态场景）。
"""
import random

from .save_service import load_world_config


def _in_blocked(blocked: list[dict], x: int, y: int) -> bool:
    return any(b["x1"] <= x <= b["x2"] and b["y1"] <= y <= b["y2"] for b in blocked)


def _free_tiles(blocked: list[dict], w: int = 40, h: int = 30) -> list[tuple[int, int]]:
    tiles = [(x, y) for x in range(w) for y in range(h)
             if not _in_blocked(blocked, x, y)]
    random.shuffle(tiles)
    return tiles


def ensure_farm_deco(maps: dict) -> dict:
    """取农场装饰状态；旧存档无字段时按配置随机生成（向后兼容）。"""
    deco = maps.get("farm_deco")
    if isinstance(deco, dict) and "items" in deco:
        return deco
    cfg = load_world_config().get("grove", {}).get("farm_deco", {})
    blocked = cfg.get("blocked", [])
    free = _free_tiles(blocked)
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
    deco = {"items": items}
    maps["farm_deco"] = deco
    return deco
