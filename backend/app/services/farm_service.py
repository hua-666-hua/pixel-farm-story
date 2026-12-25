import copy
import time

from fastapi import HTTPException
from sqlalchemy.orm import Session

from .save_service import load_world_config
from . import achievements_service, grove_service

# 白天末段提前量：距一天结束不足 5 秒即视为"白天末段"，允许睡觉（spec M3/M4）
SLEEP_GRACE_SECONDS = 5
# 现实时间连续睡觉防护窗口（防双击/重复调用）
DOUBLE_SLEEP_WINDOW_SECONDS = 3


def _farm_area(cfg: dict) -> dict:
    return cfg.get("farm_area", {"x1": 0, "y1": 0, "x2": 0, "y2": 0})


def _check_in_farm_area(cfg: dict, x: int, y: int) -> None:
    area = _farm_area(cfg)
    if not (area["x1"] <= x <= area["x2"] and area["y1"] <= y <= area["y2"]):
        raise HTTPException(status_code=409, detail="目标不在农田区域内")


def _tiles(maps: dict) -> list:
    return maps.setdefault("farm", {"tiles": []}).setdefault("tiles", [])


def _find_tile(tiles: list, x: int, y: int) -> dict | None:
    for tile in tiles:
        if tile.get("x") == x and tile.get("y") == y:
            return tile
    return None


def _commit(db: Session, save, maps: dict) -> None:
    # JSON 字段需整体重新赋值才能触发 SQLAlchemy 变更检测
    save.maps = maps
    db.commit()


def _neighbors3x3(x: int, y: int) -> list[tuple[int, int]]:
    return [(x + dx, y + dy) for dx in (-1, 0, 1) for dy in (-1, 0, 1)]


def _check_farm_map(map_id: str) -> None:
    if map_id != "farm":
        raise HTTPException(status_code=409, detail="农场操作只能在 farm 地图进行")


def till(db: Session, save, x: int, y: int) -> dict:
    cfg = load_world_config()
    _check_in_farm_area(cfg, x, y)
    maps = copy.deepcopy(save.maps)
    tiles = _tiles(maps)
    level = save.tool_levels.get("hoe", 1)
    targets = _neighbors3x3(x, y) if level >= 2 else [(x, y)]
    area = _farm_area(cfg)
    changed = []
    for tx, ty in targets:
        if not (area["x1"] <= tx <= area["x2"] and area["y1"] <= ty <= area["y2"]):
            continue  # 3×3 时区域外瓦片静默跳过
        tile = _find_tile(tiles, tx, ty)
        if tile is None:
            tile = {"x": tx, "y": ty, "state": "tilled"}
            tiles.append(tile)
            changed.append(tile)
        elif tile.get("state") == "locked":
            tile["state"] = "tilled"
            changed.append(tile)
        # 已是 tilled / 有作物的瓦片跳过（3×3 模式下静默忽略）
    if not changed:
        raise HTTPException(status_code=409, detail="地块不可开垦（已开垦或已有作物）")
    new = achievements_service.evaluate(save, cfg, extra={"first_till"})  # 开垦结算
    _commit(db, save, maps)
    return {"tiles": changed, "inventory": save.inventory, "newly_unlocked": new}


def plant(db: Session, save, x: int, y: int, seed_id: str) -> dict:
    cfg = load_world_config()
    crop = next((c for c in cfg["crops"] if c["seed_id"] == seed_id), None)
    if crop is None:
        raise HTTPException(status_code=404, detail="种子不存在")
    maps = copy.deepcopy(save.maps)
    tiles = _tiles(maps)
    tile = _find_tile(tiles, x, y)
    if tile is None or tile.get("state") != "tilled":
        raise HTTPException(status_code=409, detail="该地块不是耕地，不能直接种植")
    if "crop" in tile:
        raise HTTPException(status_code=409, detail="该地块已有作物")
    inventory = copy.deepcopy(save.inventory)
    item = next((i for i in inventory if i["item_id"] == seed_id), None)
    if item is None or item["count"] < 1:
        raise HTTPException(status_code=409, detail="种子不足")
    item["count"] -= 1
    if item["count"] == 0:
        inventory.remove(item)
    save.inventory = inventory  # 重新赋值触发变更检测
    tile["crop"] = crop["crop_id"]
    tile["stage"] = 0
    tile["watered"] = False
    tile["mature"] = False
    tile["planted_day"] = save.day
    tile["idle_days"] = 0  # 播种当天清零未播种计数
    _commit(db, save, maps)
    return {"tiles": [tile], "inventory": save.inventory}


def water(db: Session, save, x: int, y: int) -> dict:
    maps = copy.deepcopy(save.maps)
    tiles = _tiles(maps)
    tile = _find_tile(tiles, x, y)
    if tile is None or "crop" not in tile:
        raise HTTPException(status_code=409, detail="该地块没有作物，无需浇水")
    if tile.get("watered"):
        raise HTTPException(status_code=422, detail="该地块今天已浇过水")
    tile["watered"] = True
    changed = [tile]
    level = save.tool_levels.get("can", 1)
    if level >= 2:
        for tx, ty in _neighbors3x3(x, y):
            if (tx, ty) == (x, y):
                continue
            neighbor = _find_tile(tiles, tx, ty)
            if neighbor and "crop" in neighbor and not neighbor.get("watered"):
                neighbor["watered"] = True
                changed.append(neighbor)
    _commit(db, save, maps)
    return {"tiles": changed, "inventory": save.inventory}


def harvest(db: Session, save, x: int, y: int) -> dict:
    maps = copy.deepcopy(save.maps)
    tiles = _tiles(maps)
    tile = _find_tile(tiles, x, y)
    if tile is None or "crop" not in tile:
        raise HTTPException(status_code=409, detail="该地块没有作物")
    if not tile.get("mature"):
        raise HTTPException(status_code=409, detail="作物尚未成熟")
    product = tile["crop"]  # M2：每块地固定产出 1 个农产品
    inventory = copy.deepcopy(save.inventory)
    item = next((i for i in inventory if i["item_id"] == product), None)
    if item is None:
        inventory.append({"item_id": product, "count": 1})
    else:
        item["count"] += 1
    save.inventory = inventory
    tile.clear()
    tile["x"] = x
    tile["y"] = y
    tile["state"] = "tilled"  # 收获后地块回到耕地
    new = achievements_service.evaluate(
        save, load_world_config(), extra={"first_harvest"})  # 收获结算
    _commit(db, save, maps)
    return {"tiles": [tile], "inventory": save.inventory, "newly_unlocked": new}


def sleep(db: Session, save, elapsed_seconds: int, faint: bool = False) -> dict:
    cfg = load_world_config()
    day_duration = cfg["time"]["day_duration"]
    faint_cfg = cfg["time"].get("faint_after_night_seconds", 40)
    penalty_cfg = cfg["time"].get("faint_penalty_gold", 20)
    if faint:
        # 晕倒入睡：仅夜晚允许（elapsed ≥ day_duration 即客户端已入夜，
        # 服务端存档 period 仅在睡觉时更新，不能作为入夜依据）
        if elapsed_seconds < day_duration:
            raise HTTPException(status_code=409, detail="晕倒只能在夜晚发生")
    elif elapsed_seconds < day_duration - SLEEP_GRACE_SECONDS:
        raise HTTPException(status_code=409,
                            detail="时间尚早，还不能睡觉（白天末段或夜晚才可睡觉）")
    now = time.time()
    if (save.last_sleep_at is not None
            and now - save.last_sleep_at < DOUBLE_SLEEP_WINDOW_SECONDS):
        raise HTTPException(status_code=409, detail="刚睡过觉，不能连续睡觉")
    grow_days = {c["crop_id"]: c["grow_days"] for c in cfg["crops"]}
    maps = copy.deepcopy(save.maps)
    for map_tiles in maps.values():
        for tile in map_tiles.get("tiles", []):
            if "crop" not in tile:
                # 耕地退化：已开垦无作物，连续 3 天未播种 → 回 locked 需重新开垦
                # （浇水不影响退化；locked 地块不累计）
                if tile.get("state") == "tilled":
                    idle = tile.get("idle_days", 0) + 1
                    if idle >= 3:
                        tile["state"] = "locked"
                        tile.pop("idle_days", None)
                    else:
                        tile["idle_days"] = idle
                continue
            grew = tile.get("watered") and not tile.get("mature")  # D3：未浇水当天不生长
            tile["watered"] = False  # 重置浇水标记
            if grew:
                tile["stage"] = tile.get("stage", 0) + 1
                if tile["stage"] >= grow_days.get(tile["crop"], 10**9):
                    tile["mature"] = True
    save.maps = maps
    grove_service.settle_day(maps, cfg)  # M25 树林结算：树生命周期/树种掉落/采集物刷新
    save.maps = maps
    save.day += 1
    save.period = "day"
    save.last_sleep_at = now
    penalty_gold = 0
    if faint:  # 晕倒罚金：扣 20 金，不足扣到 0
        penalty_gold = min(penalty_cfg, save.gold)
        save.gold = max(0, save.gold - penalty_cfg)
    new_achv = achievements_service.evaluate(save, cfg)  # 过天结算：金币/好感/过冬/全作物
    db.commit()  # 睡觉结算即强制存档（D1）
    resp = {"day": save.day, "period": save.period, "maps": save.maps}
    resp["newly_unlocked"] = new_achv
    if faint:
        resp["faint"] = True
        resp["penalty_gold"] = penalty_gold
        resp["gold"] = save.gold
    return resp
