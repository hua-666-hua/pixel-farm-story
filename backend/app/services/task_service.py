import copy

from fastapi import HTTPException
from sqlalchemy.orm import Session

from . import achievements_service, memory_service
from .save_service import load_world_config

MAX_ACTIVE_TASKS = 3  # M10：同时进行中的任务上限


def _catalog(cfg: dict) -> list:
    return cfg.get("tasks", [])


def _find_catalog(cfg: dict, task_id: str) -> dict | None:
    return next((t for t in _catalog(cfg) if t["task_id"] == task_id), None)


def list_tasks(save) -> list:
    states = {t["task_id"]: t for t in save.tasks}
    cfg = load_world_config()
    result = []
    for task in _catalog(cfg):
        entry = states.get(task["task_id"])
        result.append({
            "task_id": task["task_id"],
            "title": task["title"],
            "description": task.get("description", ""),
            "npc_id": task["npc_id"],
            "item_id": task["item_id"],
            "count": task["count"],
            "reward_gold": task["reward_gold"],
            "reward_favor": task["reward_favor"],
            "status": entry["status"] if entry else "offered",
            "created_day": entry["created_day"] if entry else None,
        })
    return result


def grant_milestones(save, npc_id: str, cfg: dict | None = None) -> list[dict]:
    """好感跨过里程碑阈值时一次性发放金币（每 NPC 每档仅一次，幂等）。"""
    cfg = cfg or load_world_config()
    points = save.favor.get(npc_id, 0)
    claimed = memory_service.milestone_claimed(save.user_id, npc_id, save.slot)
    granted = []
    for m in cfg.get("favor_milestones", []):
        if points >= m["threshold"] and m["threshold"] not in claimed:
            save.gold += m["gold"]
            memory_service.record_milestone(save.user_id, npc_id, m["threshold"],
                                            slot=save.slot)
            granted.append(m)
    return granted


def accept(db: Session, save, task_id: str) -> dict:
    cfg = load_world_config()
    task = _find_catalog(cfg, task_id)
    if task is None:
        raise HTTPException(status_code=404, detail="任务不存在")
    entry = next((t for t in save.tasks if t["task_id"] == task_id), None)
    if entry is not None:
        if entry["status"] == "active":
            raise HTTPException(status_code=409, detail="任务已接取")
        raise HTTPException(status_code=409, detail="任务已完成")
    active_count = sum(1 for t in save.tasks if t["status"] == "active")
    if active_count >= MAX_ACTIVE_TASKS:
        raise HTTPException(status_code=409,
                            detail=f"进行中的任务已满（最多 {MAX_ACTIVE_TASKS} 个）")
    save.tasks = save.tasks + [{"task_id": task_id, "status": "active",
                                "created_day": save.day}]  # 重新赋值触发变更检测
    db.commit()
    return {"task_id": task_id, "status": "active"}


def deliver(db: Session, save, task_id: str) -> dict:
    cfg = load_world_config()
    task = _find_catalog(cfg, task_id)
    if task is None:
        raise HTTPException(status_code=404, detail="任务不存在")
    entries = copy.deepcopy(save.tasks)  # JSON 列需整体重新赋值触发变更检测
    entry = next((t for t in entries if t["task_id"] == task_id), None)
    if entry is None or entry["status"] == "offered":
        raise HTTPException(status_code=409, detail="任务尚未接取")
    if entry["status"] == "completed":
        raise HTTPException(status_code=409, detail="任务已完成，不可重复交付")
    inventory = copy.deepcopy(save.inventory)
    item = next((i for i in inventory if i["item_id"] == task["item_id"]), None)
    if item is None or item["count"] < task["count"]:
        raise HTTPException(status_code=409, detail="交付物数量不足")
    item["count"] -= task["count"]
    if item["count"] == 0:
        inventory.remove(item)
    save.gold += task["reward_gold"]
    favor = copy.deepcopy(save.favor)
    favor[task["npc_id"]] = favor.get(task["npc_id"], 0) + task["reward_favor"]
    save.inventory = inventory
    save.favor = favor
    entry["status"] = "completed"
    save.tasks = entries  # 重新赋值触发变更检测
    milestones = grant_milestones(save, task["npc_id"], cfg)  # 跨过阈值一次性奖励
    new = achievements_service.evaluate(save, cfg, extra={"first_task"})  # 交付结算
    db.commit()
    return {
        "gold": save.gold,
        "favor": save.favor,
        "inventory": save.inventory,
        "milestones": milestones,
        "newly_unlocked": new,
        "task": {"task_id": task_id, "status": "completed"},
    }
