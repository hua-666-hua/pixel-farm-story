import copy

from fastapi import HTTPException
from sqlalchemy.orm import Session

from .save_service import load_world_config
from . import achievements_service

STACK_LIMIT = 99  # 同类物品堆叠上限（M5）


def buy(db: Session, save, item_id: str, count: int) -> dict:
    cfg = load_world_config()
    crop = next((c for c in cfg["crops"] if c["seed_id"] == item_id), None)
    if crop is None:
        if any(c["crop_id"] == item_id for c in cfg["crops"]):
            raise HTTPException(status_code=409, detail="农产品不可购买，只能购买种子")
        raise HTTPException(status_code=404, detail="物品不存在")
    if count <= 0 or count > STACK_LIMIT:
        raise HTTPException(status_code=422, detail=f"数量非法（1~{STACK_LIMIT}）")
    total = crop["seed_price"] * count
    if save.gold < total:
        raise HTTPException(status_code=409, detail="金币不足")
    inventory = copy.deepcopy(save.inventory)
    item = next((i for i in inventory if i["item_id"] == item_id), None)
    if item is not None and item["count"] + count > STACK_LIMIT:
        raise HTTPException(status_code=422, detail=f"超出堆叠上限（{STACK_LIMIT}）")
    save.gold -= total
    if item is None:
        inventory.append({"item_id": item_id, "count": count})
    else:
        item["count"] += count
    save.inventory = inventory  # 重新赋值触发变更检测
    db.commit()
    return {"gold": save.gold, "inventory": save.inventory}


def sell(db: Session, save, item_id: str, count: int) -> dict:
    cfg = load_world_config()
    crop = next((c for c in cfg["crops"] if c["crop_id"] == item_id), None)
    if crop is None:
        if any(c["seed_id"] == item_id for c in cfg["crops"]):
            raise HTTPException(status_code=409, detail="种子不可出售")
        # M25 树林采集物：可按 config 价格出售
        forage = next((f for f in cfg.get("grove", {}).get("forage", {}).get("items", [])
                       if f["item_id"] == item_id), None)
        if forage is not None:
            if count <= 0:
                raise HTTPException(status_code=422, detail="数量非法")
            inventory = copy.deepcopy(save.inventory)
            item = next((i for i in inventory if i["item_id"] == item_id), None)
            if item is None or item["count"] < count:
                raise HTTPException(status_code=409, detail="库存不足")
            item["count"] -= count
            if item["count"] == 0:
                inventory.remove(item)
            save.gold += forage["sell_price"] * count
            save.inventory = inventory
            new = achievements_service.evaluate(save, cfg)  # 卖出结算：金币类成就
            db.commit()
            return {"gold": save.gold, "inventory": save.inventory, "newly_unlocked": new}
        if item_id == cfg.get("grove", {}).get("tree_seed", {}).get("item_id"):
            raise HTTPException(status_code=409, detail="树种不可出售，拿去树林种下吧")
        raise HTTPException(status_code=404, detail="物品不存在")
    if count <= 0:
        raise HTTPException(status_code=422, detail="数量非法")
    inventory = copy.deepcopy(save.inventory)
    item = next((i for i in inventory if i["item_id"] == item_id), None)
    if item is None or item["count"] < count:
        raise HTTPException(status_code=409, detail="库存不足")
    item["count"] -= count
    if item["count"] == 0:
        inventory.remove(item)
    save.gold += crop["sell_price"] * count
    save.inventory = inventory
    new = achievements_service.evaluate(save, cfg)  # 卖出结算：金币类成就
    db.commit()
    return {"gold": save.gold, "inventory": save.inventory, "newly_unlocked": new}


def upgrade(db: Session, save, tool_id: str) -> dict:
    cfg = load_world_config()
    if tool_id not in cfg["tool_upgrade"]:
        raise HTTPException(status_code=404, detail="工具不存在")
    levels = dict(save.tool_levels)
    if levels.get(tool_id, 1) != 1:
        raise HTTPException(status_code=409, detail="该工具已升级（每件仅一级）")
    price = cfg["tool_upgrade"][tool_id]["price"]
    if save.gold < price:
        raise HTTPException(status_code=409, detail="金币不足")
    save.gold -= price
    levels[tool_id] = 2
    save.tool_levels = levels  # 重新赋值触发变更检测
    db.commit()
    return {"gold": save.gold, "tool_levels": save.tool_levels}
