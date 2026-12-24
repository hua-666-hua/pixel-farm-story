"""M25 小树林：树生命周期、树种掉落、采集物刷新、种树与拾取。

状态全部存 save.maps["grove"]（JSON 列，向后兼容：缺失时按初始布局随机生成）：
{
  "next_id": int,
  "trees": [{"id", "x", "y", "stage": "sapling|grown|old|withered",
             "sapling_stage": 0..stages-1, "days_in_stage": n, "life_left": n}],
  "forage": [{"id", "x", "y", "item"}],          # 每日刷新的采集物
  "drops": [{"id", "x", "y", "item"}],           # 落地实体（树种/枯木掉落木材）
}
"""
import copy
import random

from fastapi import HTTPException
from sqlalchemy.orm import Session

from .save_service import load_world_config

# 树木占用的树干格：与采集物/掉落物/种树判定共用
STAGES = ("sapling", "grown", "old", "withered")


def _cfg_grove(cfg: dict) -> dict:
    return cfg.get("grove", {})


def _area(cfg: dict) -> dict:
    return _cfg_grove(cfg).get("area", {"x1": 0, "y1": 0, "x2": 0, "y2": 0})


def _in_area(area: dict, x: int, y: int) -> bool:
    return area["x1"] <= x <= area["x2"] and area["y1"] <= y <= area["y2"]


def _occupied(grove: dict) -> set[tuple[int, int]]:
    pts = {(t["x"], t["y"]) for t in grove["trees"]}
    pts |= {(f["x"], f["y"]) for f in grove["forage"]}
    pts |= {(d["x"], d["y"]) for d in grove["drops"]}
    return pts


def _rand_free_tile(cfg: dict, grove: dict, min_gap: int = 0) -> tuple[int, int] | None:
    """树林区域内随机取一个空格；min_gap>0 时与现有树保持切比雪夫距离。"""
    area = _area(cfg)
    candidates = [(x, y) for x in range(area["x1"], area["x2"] + 1)
                  for y in range(area["y1"], area["y2"] + 1)]
    random.shuffle(candidates)
    occupied = _occupied(grove)
    for x, y in candidates:
        if (x, y) in occupied:
            continue
        if min_gap > 0 and any(max(abs(x - tx), abs(y - ty)) < min_gap
                               for tx, ty in ((t["x"], t["y"]) for t in grove["trees"])):
            continue
        return x, y
    return None


def _new_id(grove: dict) -> int:
    nid = grove.get("next_id", 1)
    grove["next_id"] = nid + 1
    return nid


def _make_tree(x: int, y: int, stage: str, cfg: dict, grove: dict) -> dict:
    g = _cfg_grove(cfg)
    life = random.randint(g["grown_life_days"]["min"], g["grown_life_days"]["max"])
    return {"id": _new_id(grove), "x": x, "y": y, "stage": stage,
            "sapling_stage": 0, "days_in_stage": 0,
            "life_left": life if stage == "grown" else 0}


def ensure_grove(maps: dict) -> dict:
    """取树林状态；旧存档无字段时按初始布局随机生成（向后兼容）。"""
    grove = maps.get("grove")
    if isinstance(grove, dict) and "trees" in grove:
        grove.setdefault("forage", [])
        grove.setdefault("drops", [])
        grove.setdefault("next_id", 1)
        return grove
    cfg = load_world_config()
    g = _cfg_grove(cfg)
    grove = {"next_id": 1, "trees": [], "forage": [], "drops": []}
    gap = g.get("min_tree_gap", 2)
    for _ in range(random.randint(g["initial"]["grown_min"], g["initial"]["grown_max"])):
        pos = _rand_free_tile(cfg, grove, min_gap=gap)
        if pos:
            grove["trees"].append(_make_tree(pos[0], pos[1], "grown", cfg, grove))
    for _ in range(random.randint(g["initial"]["sapling_min"], g["initial"]["sapling_max"])):
        pos = _rand_free_tile(cfg, grove, min_gap=gap)
        if pos:
            grove["trees"].append(_make_tree(pos[0], pos[1], "sapling", cfg, grove))
    refresh_forage(cfg, grove)
    maps["grove"] = grove
    return grove

def refresh_forage(cfg: dict, grove: dict) -> None:
    """每日采集物刷新：清空后随机 6~8 个（只刷树林内可通行空地）。"""
    grove["forage"] = []
    g = _cfg_grove(cfg)
    items = [it["item_id"] for it in g["forage"]["items"]]
    for _ in range(random.randint(g["forage"]["daily_min"], g["forage"]["daily_max"])):
        pos = _rand_free_tile(cfg, grove)
        if pos is None:
            break
        grove["forage"].append({"id": _new_id(grove), "x": pos[0], "y": pos[1],
                                "item": random.choice(items)})


def settle_day(maps: dict, cfg: dict) -> None:
    """睡觉过日的树林结算：树生命周期推进 + 树种掉落 + 采集物刷新。

    生命周期（每棵树独立）：树苗（每 2 天长一档，共 3 档）→ 成年树（存活 8~12 天）
    → 老树（2 天，贴图偏黄褐）→ 枯萎（1 天，灰褐枯树）→ 次日消失并在脚下掉落
    1 个木材，同时在随机空位长出新树苗。
    """
    grove = ensure_grove(maps)
    g = _cfg_grove(cfg)
    sap = g["sapling"]
    dropped_seeds = 0

    surviving = []
    for tree in grove["trees"]:
        stage = tree["stage"]
        if stage == "sapling":
            tree["days_in_stage"] += 1
            if tree["days_in_stage"] >= sap["days_per_stage"]:
                tree["days_in_stage"] = 0
                tree["sapling_stage"] += 1
                if tree["sapling_stage"] >= sap["stages"]:
                    tree["stage"] = "grown"
                    tree["life_left"] = random.randint(g["grown_life_days"]["min"],
                                                       g["grown_life_days"]["max"])
        elif stage == "grown":
            tree["life_left"] -= 1
            if tree["life_left"] <= 0:
                tree["stage"] = "old"
                tree["days_in_stage"] = 0
        elif stage == "old":
            tree["days_in_stage"] += 1
            if tree["days_in_stage"] >= g["old_days"]:
                tree["stage"] = "withered"
                tree["days_in_stage"] = 0
        elif stage == "withered":
            tree["days_in_stage"] += 1
            if tree["days_in_stage"] >= g["withered_days"]:
                # 枯树消失：脚下掉落 1 个木材（拾取方式同采集物），同时在随机空位长出新树苗
                grove["drops"].append({"id": _new_id(grove), "x": tree["x"],
                                       "y": tree["y"], "item": "wood"})
                pos = _rand_free_tile(cfg, grove, min_gap=g.get("min_tree_gap", 2))
                if pos:
                    grove["trees"].append(_make_tree(pos[0], pos[1], "sapling", cfg, grove))
                continue  # 不进入 surviving
        surviving.append(tree)

        # 成年/老树 25% 概率在 5×5 邻域空地掉落 1 个树种（每天全树林上限 3 个）
        if tree["stage"] in ("grown", "old") and dropped_seeds < g["seed_drop"]["daily_cap"] \
                and random.random() < g["seed_drop"]["chance"]:
            area = _area(cfg)
            occupied = _occupied(grove)
            ring = [(tree["x"] + dx, tree["y"] + dy)
                    for dx in range(-g["seed_drop"]["radius"], g["seed_drop"]["radius"] + 1)
                    for dy in range(-g["seed_drop"]["radius"], g["seed_drop"]["radius"] + 1)]
            random.shuffle(ring)
            for x, y in ring:
                if (x, y) == (tree["x"], tree["y"]) or not _in_area(area, x, y) \
                        or (x, y) in occupied:
                    continue
                grove["drops"].append({"id": _new_id(grove), "x": x, "y": y,
                                       "item": g["tree_seed"]["item_id"]})
                dropped_seeds += 1
                break

    grove["trees"] = surviving

    refresh_forage(cfg, grove)


def grove_payload(save) -> dict:
    return ensure_grove(copy.deepcopy(save.maps))


def plant(db: Session, save, x: int, y: int) -> dict:
    """种树：手持树种、目标为树林区域内空草地格 → 消耗 1 个树种生成新树苗。"""
    cfg = load_world_config()
    area = _area(cfg)
    if not _in_area(area, x, y):
        raise HTTPException(status_code=409, detail="目标不在树林区域内")
    maps = copy.deepcopy(save.maps)
    grove = ensure_grove(maps)
    if (x, y) in _occupied(grove):
        raise HTTPException(status_code=409, detail="该位置已被占用")
    seed_cfg = _cfg_grove(cfg)["tree_seed"]
    inventory = copy.deepcopy(save.inventory)
    item = next((i for i in inventory if i["item_id"] == seed_cfg["item_id"]), None)
    if item is None or item["count"] < 1:
        raise HTTPException(status_code=409, detail="树种不足")
    item["count"] -= 1
    if item["count"] == 0:
        inventory.remove(item)
    save.inventory = inventory
    grove["trees"].append(_make_tree(x, y, "sapling", cfg, grove))
    save.maps = maps
    db.commit()
    return {"grove": grove, "inventory": save.inventory}


def pickup(db: Session, save, kind: str, entity_id: int) -> dict:
    """拾取：kind = forage（采集物）| drops（落地树种/木材）。堆叠上限在树种侧校验。"""
    if kind not in ("forage", "drops"):
        raise HTTPException(status_code=422, detail="拾取类型非法")
    cfg = load_world_config()
    maps = copy.deepcopy(save.maps)
    grove = ensure_grove(maps)
    entities = grove[kind]
    idx = next((i for i, e in enumerate(entities) if e["id"] == entity_id), None)
    if idx is None:
        raise HTTPException(status_code=409, detail="该物品已不在了")
    cfg_g = _cfg_grove(cfg)
    item_id = entities[idx]["item"]
    inventory = copy.deepcopy(save.inventory)
    existing = next((i for i in inventory if i["item_id"] == item_id), None)
    if item_id == cfg_g["tree_seed"]["item_id"]:
        limit = cfg_g["tree_seed"]["stack_limit"]
        if existing and existing["count"] + 1 > limit:
            raise HTTPException(status_code=409,
                                detail=f"树种已达堆叠上限（{limit}），先去种几棵吧")
    entity = entities.pop(idx)
    if existing is None:
        inventory.append({"item_id": item_id, "count": 1})
    else:
        existing["count"] += 1
    save.inventory = inventory
    save.maps = maps
    db.commit()
    return {"grove": grove, "inventory": save.inventory,
            "picked": {"item": item_id, "x": entity["x"], "y": entity["y"]}}
