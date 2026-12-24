"""第四阶段接口实测脚本：商店买卖、任务三态、工具升级，输出 PASS/FAIL 汇总。

夹具：金币 400，背包 radish×10 / potato×3 / tomato×2 / pumpkin×1。
"""
import json
import os
import sys

import requests

sys.path.insert(0, ".")
from test_fixtures import reset_test02_save  # noqa: E402

BASE = os.environ.get("API_BASE", "http://127.0.0.1:8000")
results = []


def record(step, name, expect, status, body, ok):
    results.append({"step": step, "name": name, "expect": expect,
                    "status": status, "body": body, "ok": ok})


reset_test02_save(
    inventory=[{"item_id": "radish", "count": 10},
               {"item_id": "potato", "count": 3},
               {"item_id": "tomato", "count": 2},
               {"item_id": "pumpkin", "count": 1}],
    gold=400)


def run(method, path, data=None, token=None):
    headers = {"Authorization": f"Bearer {token}"} if token else {}
    r = requests.request(method, BASE + path, json=data, headers=headers)
    try:
        return r.status_code, r.json()
    except Exception:
        return r.status_code, {"raw": r.text[:120]}


def inv_count(body, item_id):
    return next((i["count"] for i in body.get("inventory", []) if i["item_id"] == item_id), 0)


code, body = run("POST", "/api/auth/login", {"username": "test02", "password": "123456"})
token = body.get("token")
assert token, "登录失败"

# --- 商店 ---
# 1. 正常买入 radish_seed×2（10×2=20）
code, body = run("POST", "/api/shop/buy", {"item_id": "radish_seed", "count": 2}, token)
record(1, "买入 radish_seed×2", "200 gold=380 种子×2", code,
       f"gold={body.get('gold')} seed={inv_count(body, 'radish_seed')}",
       code == 200 and body.get("gold") == 380 and inv_count(body, "radish_seed") == 2)

# 2. 金币不足：买 39 包需 390 > 380（count=100 会先触发堆叠上限 422，见步骤3）
code, body = run("POST", "/api/shop/buy", {"item_id": "radish_seed", "count": 39}, token)
record(2, "买入 39 包（金币不足）", "409", code,
       json.dumps(body, ensure_ascii=False),
       code == 409 and "金币不足" in body.get("detail", ""))

# 3. 数量非法：count=200 超 99
code, body = run("POST", "/api/shop/buy", {"item_id": "radish_seed", "count": 200}, token)
record(3, "买入 count=200（超堆叠上限）", "422", code,
       json.dumps(body, ensure_ascii=False), code == 422)

# 4. 买农产品 → 409
code, body = run("POST", "/api/shop/buy", {"item_id": "radish", "count": 1}, token)
record(4, "买入农产品 radish", "409", code,
       json.dumps(body, ensure_ascii=False), code == 409)

# 5. 买不存在的物品 → 404
code, body = run("POST", "/api/shop/buy", {"item_id": "corn_seed", "count": 1}, token)
record(5, "买入 corn_seed", "404", code,
       json.dumps(body, ensure_ascii=False), code == 404)

# 6. 正常卖出 radish×2（25×2=50）
code, body = run("POST", "/api/shop/sell", {"item_id": "radish", "count": 2}, token)
record(6, "卖出 radish×2", "200 gold=430 剩8", code,
       f"gold={body.get('gold')} radish={inv_count(body, 'radish')}",
       code == 200 and body.get("gold") == 430 and inv_count(body, "radish") == 8)

# 7. 卖出超过库存 → 409
code, body = run("POST", "/api/shop/sell", {"item_id": "radish", "count": 99}, token)
record(7, "卖出 radish×99（库存不足）", "409", code,
       json.dumps(body, ensure_ascii=False), code == 409)

# 8. 卖种子 → 409
code, body = run("POST", "/api/shop/sell", {"item_id": "radish_seed", "count": 1}, token)
record(8, "卖出种子 radish_seed", "409", code,
       json.dumps(body, ensure_ascii=False), code == 409)

# 9. 卖不存在的物品 → 404
code, body = run("POST", "/api/shop/sell", {"item_id": "corn", "count": 1}, token)
record(9, "卖出 corn", "404", code,
       json.dumps(body, ensure_ascii=False), code == 404)

# --- 任务 ---
# 10. 任务列表：4 个任务全部 offered
code, body = run("GET", "/api/tasks", token=token)
tasks = {t["task_id"]: t["status"] for t in body.get("tasks", [])}
record(10, "GET /api/tasks", "4 个任务全部 offered", code,
       json.dumps(tasks, ensure_ascii=False),
       code == 200 and len(tasks) == 4 and set(tasks.values()) == {"offered"})

# 11. 接取第 1 个任务
code, body = run("POST", "/api/tasks/t_newbie_radish/accept", token=token)
record(11, "接取 t_newbie_radish", "200 active", code,
       json.dumps(body, ensure_ascii=False), code == 200 and body.get("status") == "active")

# 12. 重复接取 → 409
code, body = run("POST", "/api/tasks/t_newbie_radish/accept", token=token)
record(12, "重复接取同一任务", "409", code,
       json.dumps(body, ensure_ascii=False), code == 409)

# 13. 接取第 2、3 个任务成功，第 4 个 → 409（M10）
code2, _ = run("POST", "/api/tasks/t_potato_stock/accept", token=token)
code3, _ = run("POST", "/api/tasks/t_tomato_dinner/accept", token=token)
code4, body = run("POST", "/api/tasks/t_pumpkin_gift/accept", token=token)
record(13, "接取第 4 个任务（超 M10 上限）", "409", code4,
       f"前3次={code2},{code3} 第4次={code4} {json.dumps(body, ensure_ascii=False)}",
       code2 == 200 and code3 == 200 and code4 == 409)

# 14. 交付未接取的任务 → 409
code, body = run("POST", "/api/tasks/t_pumpkin_gift/deliver", token=token)
record(14, "交付未接取的任务", "409", code,
       json.dumps(body, ensure_ascii=False), code == 409)

# 15. 交付物不足：t_tomato_dinner 需番茄×2，背包有 2 —— 先卖掉 2 个番茄使其不足
code, body = run("POST", "/api/shop/sell", {"item_id": "tomato", "count": 2}, token)
record(15, "卖光番茄（制造交付物不足）", "200", code, f"gold={body.get('gold')}", code == 200)
code, body = run("POST", "/api/tasks/t_tomato_dinner/deliver", token=token)
record(16, "交付物不足交付 t_tomato_dinner", "409", code,
       json.dumps(body, ensure_ascii=False), code == 409)

# 17. 正常交付 t_newbie_radish（需萝卜×5，背包 8 个）→ +60 金币 +10 老刘好感（570+60=630）
code, body = run("POST", "/api/tasks/t_newbie_radish/deliver", token=token)
record(17, "正常交付 t_newbie_radish", "200 gold=630 老刘好感10 萝卜剩3",
       code, f"gold={body.get('gold')} favor={json.dumps(body.get('favor'), ensure_ascii=False)} radish={inv_count(body, 'radish')}",
       code == 200 and body.get("gold") == 630
       and body.get("favor", {}).get("lao_liu") == 10 and inv_count(body, "radish") == 3)

# 18. 重复交付 → 409
code, body = run("POST", "/api/tasks/t_newbie_radish/deliver", token=token)
record(18, "重复交付已完成任务", "409", code,
       json.dumps(body, ensure_ascii=False), code == 409)

# 19. 正常交付 t_potato_stock → +50 金币 +8 皮爷好感（630+50=680）
code, body = run("POST", "/api/tasks/t_potato_stock/deliver", token=token)
record(19, "正常交付 t_potato_stock", "200 gold=680 皮爷好感8 土豆剩0",
       code, f"gold={body.get('gold')} favor={json.dumps(body.get('favor'), ensure_ascii=False)} potato={inv_count(body, 'potato')}",
       code == 200 and body.get("gold") == 680
       and body.get("favor", {}).get("pi_ye") == 8 and inv_count(body, "potato") == 0)

# --- 工具升级 ---
# 20. 不存在的工具 → 404
code, body = run("POST", "/api/game/upgrade", {"tool_id": "axe"}, token)
record(20, "升级不存在的工具 axe", "404", code,
       json.dumps(body, ensure_ascii=False), code == 404)

# 21. 金币足够 → 升级锄头成功（680-300=380，hoe→2）
code, body = run("POST", "/api/game/upgrade", {"tool_id": "hoe"}, token)
record(21, "升级锄头", "200 gold=380 hoe=2", code,
       f"gold={body.get('gold')} levels={json.dumps(body.get('tool_levels'))}",
       code == 200 and body.get("gold") == 380 and body.get("tool_levels", {}).get("hoe") == 2)

# 22. 重复升级 → 409
code, body = run("POST", "/api/game/upgrade", {"tool_id": "hoe"}, token)
record(22, "重复升级锄头", "409", code,
       json.dumps(body, ensure_ascii=False), code == 409)

# 23a. 消耗金币：买入 potato_seed×5（20×5=100）→ gold 280
code, body = run("POST", "/api/shop/buy", {"item_id": "potato_seed", "count": 5}, token)
record(23, "买入 potato_seed×5 消耗金币", "200 gold=280", code,
       f"gold={body.get('gold')}",
       code == 200 and body.get("gold") == 280)

# 23b. 金币不足升级水壶（280 < 300）→ 409
code, body = run("POST", "/api/game/upgrade", {"tool_id": "can"}, token)
record(24, "金币不足升级水壶", "409", code,
       json.dumps(body, ensure_ascii=False),
       code == 409 and "金币不足" in body.get("detail", ""))

# 25. 无 token 买入 → 401
code, body = run("POST", "/api/shop/buy", {"item_id": "radish_seed", "count": 1})
record(25, "无 token 买入", "401", code,
       json.dumps(body, ensure_ascii=False), code == 401)

print("\n===== 第四阶段测试结果汇总 =====")
all_pass = True
for x in results:
    mark = "PASS" if x["ok"] else "FAIL"
    if not x["ok"]:
        all_pass = False
    print(f"[{mark}] 步骤{x['step']} {x['name']}")
    print(f"       期望: {x['expect']} | 实际: {x['status']} {x['body']}")
print("\n总体:", "全部通过" if all_pass else "存在失败项")
