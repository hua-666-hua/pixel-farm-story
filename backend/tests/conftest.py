"""M8 验收测试公共夹具：走真实 HTTP（对齐前端调用路径），需要 uvicorn 已在 8000 端口运行。"""
import sys
import time
import uuid
from pathlib import Path

import requests

BASE = "http://127.0.0.1:8000"

# 允许 `from app...` 导入（pytest 从 backend/ 目录运行）
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))


def _post(path, token=None, **json_body):
    headers = {"Authorization": f"Bearer {token}"} if token else {}
    return requests.post(f"{BASE}{path}", headers=headers, json=json_body)


def _put_save(token, **body):
    headers = {"Authorization": f"Bearer {token}"} if token else {}
    return requests.put(f"{BASE}/api/save", headers=headers, json=body)


def _get(path, token=None):
    headers = {"Authorization": f"Bearer {token}"} if token else {}
    return requests.get(f"{BASE}{path}", headers=headers)


def unique_username():
    return f"m8_{uuid.uuid4().hex[:10]}"


def new_user():
    """注册全新账号，返回 (username, token)。"""
    username = unique_username()
    r = _post("/api/auth/register", username=username, password="qa123456")
    assert r.status_code == 200, f"注册失败 {r.status_code} {r.text}"
    return username, r.json()["token"]


def grow_radishes(token, tiles_y=2, count=10):
    """在农田区种 count 个萝卜并收获（2 个游戏日）：返回背包中的萝卜数量。"""
    xs = list(range(4, 4 + count))  # 农田区右移后 x1=4（farm_area 4..19×2..9）
    for x in xs:
        r = _post("/api/farm/till", token, map="farm", x=x, y=tiles_y)
        assert r.status_code == 200, f"开垦失败 {r.text}"
    for x in xs:
        r = _post("/api/farm/plant", token, map="farm", x=x, y=tiles_y, seed_id="radish_seed")
        assert r.status_code == 200, f"播种失败 {r.text}"
    for x in xs:
        _post("/api/farm/water", token, map="farm", x=x, y=tiles_y)
    sleep_day(token)  # 第 1 夜
    for x in xs:
        _post("/api/farm/water", token, map="farm", x=x, y=tiles_y)
    sleep_day(token)  # 第 2 夜 → 成熟
    for x in xs:
        r = _post("/api/farm/harvest", token, map="farm", x=x, y=tiles_y)
        assert r.status_code == 200, f"收获失败 {r.text}"
    save = _get("/api/save", token).json()
    for it in save["inventory"]:
        if it["item_id"] == "radish":
            return it["count"]
    return 0


_last_sleep_ts = 0.0


def sleep_day(token):
    """睡觉过日：服务端限制现实 5 秒内不可连续睡、elapsed<35 不可睡，这里统一处理。"""
    global _last_sleep_ts
    wait = 5.5 - (time.time() - _last_sleep_ts)
    if wait > 0:
        time.sleep(wait)
    r = _post("/api/game/sleep", token, elapsed_seconds=55)
    _last_sleep_ts = time.time()
    assert r.status_code == 200, f"睡觉失败 {r.status_code} {r.text}"
    return r.json()


def gift(token, npc_id, item_id):
    """经 NPC 对话通道送礼（好感数值为服务端确定性执行，不依赖 LLM 输出）。"""
    return _post("/api/npc/chat", token, npc_id=npc_id,
                 message="送你个礼物，请收下", gift_item_id=item_id)
