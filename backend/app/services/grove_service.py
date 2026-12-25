"""M25 小树林：树生命周期、树种掉落、采集物刷新、种树与拾取。

状态全部存 save.maps["grove"]（JSON 列，向后兼容：缺失时按初始布局随机生成）：
{
  "next_id": int,
  "trees": [{"id", "map": "grove|farm", "species": "maple|sprout|oak", "x", "y",
             "stage": "sapling|grown|old|withered",
             "sapling_stage": 0..stages-1, "days_in_stage": n, "life_left": n}],
  "forage": [{"id", "x", "y", "item"}],          # 每日刷新的采集物（只在树林）
  "drops": [{"id", "map", "x", "y", "item"}],    # 落地实体（树种/枯木掉落木材）
}
旧存档树实体无 map 字段时按 "grove" 处理（向后兼容）。农场林角（grove.farm_grove）
种下的树 map="farm"，与树林树共用同一套生命周期/掉落逻辑，仅区域不同。
"""
import copy
import random

from fastapi import HTTPException
from sqlalchemy.orm import Session

from .save_service import load_world_config
from . import achievements_service

# 树木占用的树干格：与采集物/掉落物/种树判定共用
STAGES = ("sapling", "grown", "old", "withered")


def _cfg_grove(cfg: dict) -> dict:
    return cfg.get("grove", {})


def _areas(cfg: dict) -> dict[str, dict]:
    """可种树区域：树林（map="grove"）+ 农场林角（map="farm"，M26 新增）。"""
    areas = {"grove": _cfg_grove(cfg).get("area", {"x1": 0, "y1": 0, "x2": 0, "y2": 0})}
    fg = _cfg_grove(cfg).get("farm_grove")
    if isinstance(fg, dict) and "area" in fg:
        areas[fg.get("map", "farm")] = fg["area"]
    return areas


def _area_of(cfg: dict, map_name: str) -> dict | None:
    return _areas(cfg).get(map_name)


def _in_area(area: dict, x: int, y: int) -> bool:
    return area["x1"] <= x <= area["x2"] and area["y1"] <= y <= area["y2"]


def _tree_map(tree: dict) -> str:
    return tree.get("map", "grove")


def _occupied(grove: dict, map_name: str) -> set[tuple[int, int]]:
    """指定地图上的占用格：同图树 + 采集物（仅树林）+ 同图落地物。"""
    pts = {(t["x"], t["y"]) for t in grove["trees"] if _tree_map(t) == map_name}
    if map_name == "grove":
        pts |= {(f["x"], f["y"]) for f in grove["forage"]}
    pts |= {(d["x"], d["y"]) for d in grove["drops"] if d.get("map", "grove") == map_name}
    return pts


def _rand_free_tile(cfg: dict, grove: dict, map_name: str = "grove",
                    min_gap: int = 0) -> tuple[int, int] | None:
    """指定地图区域内随机取一个空格；min_gap>0 时与同图现有树保持切比雪夫距离。"""
    area = _area_of(cfg, map_name)
    if area is None:
        return None
    candidates = [(x, y) for x in range(area["x1"], area["x2"] + 1)
                  for y in range(area["y1"], area["y2"] + 1)]
    random.shuffle(candidates)
    occupied = _occupied(grove, map_name)
    same_map_trees = [(t["x"], t["y"]) for t in grove["trees"] if _tree_map(t) == map_name]
    for x, y in candidates:
        if (x, y) in occupied:
            continue
        if min_gap > 0 and any(max(abs(x - tx), abs(y - ty)) < min_gap
                               for tx, ty in same_map_trees):
            continue
        return x, y
    return None


def _new_id(grove: dict) -> int:
    nid = grove.get("next_id", 1)
    grove["next_id"] = nid + 1
    return nid


# ===== 树种遗传（视觉定稿）：三树种 maple|sprout|oak，旧档无 species 按 oak =====
SPECIES = ("maple", "sprout", "oak")
LEGACY_TREE_SEED = "tree_seed"


def _tree_species_map(cfg: dict) -> dict:
    return _cfg_grove(cfg).get("tree_species", {})


def _seed_cfg_by_species(cfg: dict, species: str) -> dict | None:
    return _tree_species_map(cfg).get(species)


def _species_of_tree(tree: dict) -> str:
    """树实体树种；旧存档无字段按橡树（向后兼容）。"""
    sp = tree.get("species", "oak")
    return sp if sp in SPECIES else "oak"


def _species_by_item(cfg: dict, item_id: str) -> str | None:
    """item_id → 树种；旧 tree_seed 按橡树兼容。"""
    for sp, sc in _tree_species_map(cfg).items():
        if sc["item_id"] == item_id:
            return sp
    if item_id == LEGACY_TREE_SEED:
        return "oak"
    return None


def _seed_limit(cfg: dict, item_id: str) -> int | None:
    """item_id 对应树种子堆叠上限（含旧 tree_seed）。"""
    sp = _species_by_item(cfg, item_id)
    if sp is None:
        return None
    sc = _seed_cfg_by_species(cfg, sp)
    if sc is not None:
        return sc["stack_limit"]
    return _cfg_grove(cfg).get("tree_seed", {}).get("stack_limit")


def _make_tree(x: int, y: int, stage: str, cfg: dict, grove: dict,
               map_name: str = "grove", species: str = "oak") -> dict:
    g = _cfg_grove(cfg)
    life = random.randint(g["grown_life_days"]["min"], g["grown_life_days"]["max"])
    return {"id": _new_id(grove), "map": map_name, "species": species,
            "x": x, "y": y, "stage": stage,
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
        pos = _rand_free_tile(cfg, grove, "grove", min_gap=gap)
        if pos:
            grove["trees"].append(_make_tree(pos[0], pos[1], "grown", cfg, grove,
                                             species=random.choice(SPECIES)))
    for _ in range(random.randint(g["initial"]["sapling_min"], g["initial"]["sapling_max"])):
        pos = _rand_free_tile(cfg, grove, "grove", min_gap=gap)
        if pos:
            grove["trees"].append(_make_tree(pos[0], pos[1], "sapling", cfg, grove,
                                             species=random.choice(SPECIES)))
    refresh_forage(cfg, grove)
    maps["grove"] = grove
    return grove

def refresh_forage(cfg: dict, grove: dict) -> None:
    """每日采集物刷新：清空后随机 6~8 个（只刷树林内可通行空地）。

    矿石（M26）：按 forage.ore_daily 每天先固定刷 1~2 个（稀有度高于
    向日葵/木材/石头），其余名额从非矿石采集物里随机。
    """
    grove["forage"] = []
    g = _cfg_grove(cfg)
    f = g["forage"]
    ore_id = f.get("ore_item")
    common = [it["item_id"] for it in f["items"] if it["item_id"] != ore_id]
    n_total = random.randint(f["daily_min"], f["daily_max"])
    n_ore = 0
    if ore_id and f.get("ore_daily"):
        n_ore = min(random.randint(f["ore_daily"]["min"], f["ore_daily"]["max"]), n_total)
        for _ in range(n_ore):
            pos = _rand_free_tile(cfg, grove)
            if pos is None:
                break
            grove["forage"].append({"id": _new_id(grove), "x": pos[0], "y": pos[1],
                                    "item": ore_id})
    for _ in range(n_total - n_ore):
        pos = _rand_free_tile(cfg, grove)
        if pos is None:
            break
        grove["forage"].append({"id": _new_id(grove), "x": pos[0], "y": pos[1],
                                "item": random.choice(common)})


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
                # 枯树消失：脚下掉落 1 个木材（拾取方式同采集物），同时在同区域
                # 随机空位长出新树苗（树林/农场林角各自独立补位）
                tmap = _tree_map(tree)
                grove["drops"].append({"id": _new_id(grove), "map": tmap,
                                       "x": tree["x"], "y": tree["y"], "item": "wood"})
                pos = _rand_free_tile(cfg, grove, tmap, min_gap=g.get("min_tree_gap", 2))
                if pos:
                    grove["trees"].append(_make_tree(pos[0], pos[1], "sapling", cfg, grove,
                                                     map_name=tmap,
                                                     species=random.choice(SPECIES)))
                continue  # 不进入 surviving
        surviving.append(tree)

        # 成年/老树 25% 概率在 5×5 邻域空地掉落 1 个树种子（每天全局限 3 个），
        # 品种随母树（树种遗传），落在树所在区域（树林或农场林角）内
        if tree["stage"] in ("grown", "old") and dropped_seeds < g["seed_drop"]["daily_cap"] \
                and random.random() < g["seed_drop"]["chance"]:
            area = _area_of(cfg, _tree_map(tree))
            if area is not None:
                occupied = _occupied(grove, _tree_map(tree))
                ring = [(tree["x"] + dx, tree["y"] + dy)
                        for dx in range(-g["seed_drop"]["radius"], g["seed_drop"]["radius"] + 1)
                        for dy in range(-g["seed_drop"]["radius"], g["seed_drop"]["radius"] + 1)]
                random.shuffle(ring)
                for x, y in ring:
                    if (x, y) == (tree["x"], tree["y"]) or not _in_area(area, x, y) \
                            or (x, y) in occupied:
                        continue
                    seed_cfg = _seed_cfg_by_species(cfg, _species_of_tree(tree))
                    item_id = seed_cfg["item_id"] if seed_cfg else LEGACY_TREE_SEED
                    grove["drops"].append({"id": _new_id(grove), "map": _tree_map(tree),
                                           "x": x, "y": y, "item": item_id})
                    dropped_seeds += 1
                    break

    grove["trees"] = surviving

    refresh_forage(cfg, grove)


def grove_payload(save) -> dict:
    return ensure_grove(copy.deepcopy(save.maps))


def plant(db: Session, save, x: int, y: int, item_id: str | None = None) -> dict:
    """种树：手持树种子、目标为可种树区域（树林/农场林角）内的空草地格
    → 消耗 1 个树种子生成对应树种的树苗（树种遗传：item_id 决定 species，
    旧 item_id=tree_seed 兼容按橡树）。

    防围堵：拒绝在玩家当前格及其上下左右四邻格种树（树干占格碰撞，
    贴身种树会把玩家困死），只允许隔一格以外。
    """
    cfg = load_world_config()
    areas = _areas(cfg)
    # 玩家所在地图优先（两块区域坐标可能重叠，如 x=24..25/y=12..16 同时
    # 落在 grove.area 与 farm_grove.area 内，须按玩家当前地图判定归属）
    target_map = None
    if save.player_map in areas and _in_area(areas[save.player_map], x, y):
        target_map = save.player_map
    if target_map is None:
        target_map = next((m for m, a in areas.items() if _in_area(a, x, y)), None)
    if target_map is None:
        raise HTTPException(status_code=409, detail="目标不在可种树区域（树林/农场林角）")
    if save.player_map == target_map:
        pcol, prow = save.player_x // 32, save.player_y // 32  # tile=32px
        if abs(x - pcol) + abs(y - prow) <= 1:
            raise HTTPException(status_code=409, detail="离自己太近，没法种")
    # 树种子按请求 item_id 反查树种；缺省/旧 tree_seed 兼容按橡树
    species = _species_by_item(cfg, item_id or LEGACY_TREE_SEED)
    if species is None:
        raise HTTPException(status_code=422, detail="未知树种种子")
    maps = copy.deepcopy(save.maps)
    grove = ensure_grove(maps)
    if (x, y) in _occupied(grove, target_map):
        raise HTTPException(status_code=409, detail="该位置已被占用")
    inventory = copy.deepcopy(save.inventory)
    item = next((i for i in inventory if i["item_id"] == item_id), None)
    if item is None or item["count"] < 1:
        raise HTTPException(status_code=409, detail="树种子不足")
    item["count"] -= 1
    if item["count"] == 0:
        inventory.remove(item)
    save.inventory = inventory
    grove["trees"].append(_make_tree(x, y, "sapling", cfg, grove,
                                     map_name=target_map, species=species))
    save.maps = maps
    new = achievements_service.evaluate(save, cfg, extra={"first_tree"})  # 种树结算
    db.commit()
    return {"grove": grove, "inventory": save.inventory, "newly_unlocked": new}


def pickup(db: Session, save, kind: str, entity_id: int) -> dict:
    """拾取：kind = forage（采集物）| drops（落地树种子/木材）。堆叠上限在树种子侧校验。"""
    if kind not in ("forage", "drops"):
        raise HTTPException(status_code=422, detail="拾取类型非法")
    cfg = load_world_config()
    maps = copy.deepcopy(save.maps)
    grove = ensure_grove(maps)
    entities = grove[kind]
    idx = next((i for i, e in enumerate(entities) if e["id"] == entity_id), None)
    if idx is None:
        raise HTTPException(status_code=409, detail="该物品已不在了")
    item_id = entities[idx]["item"]
    inventory = copy.deepcopy(save.inventory)
    existing = next((i for i in inventory if i["item_id"] == item_id), None)
    limit = _seed_limit(cfg, item_id)  # 仅树种子有堆叠上限（按品种，含旧 tree_seed）
    if limit is not None and existing and existing["count"] + 1 > limit:
        raise HTTPException(status_code=409,
                            detail=f"树种子已达堆叠上限（{limit}），先去种几棵吧")
    entity = entities.pop(idx)
    if existing is None:
        inventory.append({"item_id": item_id, "count": 1})
    else:
        existing["count"] += 1
    save.inventory = inventory
    save.maps = maps
    # 拾取结算：拾到矿石触发"采矿者"（其余物品由状态型成就覆盖）
    new = achievements_service.evaluate(
        save, cfg, extra={"ore_pickup"} if item_id == "ore" else None)
    db.commit()
    return {"grove": grove, "inventory": save.inventory, "newly_unlocked": new,
            "picked": {"item": item_id, "x": entity["x"], "y": entity["y"]}}
