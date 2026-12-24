"""第三阶段接口实测脚本：农场动作与睡觉过日（正常+异常场景），输出 PASS/FAIL 汇总。

测试前通过夹具重置 test02 存档（第1天、50金币、5包萝卜种子、空农田），保证可重复运行。
"""
import json
import os
import sys
import time

import requests

sys.path.insert(0, ".")
from test_fixtures import reset_test02_save  # noqa: E402

BASE = os.environ.get("API_BASE", "http://127.0.0.1:8000")
results = []


def record(step, name, expect, status, body, ok):
    results.append({"step": step, "name": name, "expect": expect,
                    "status": status, "body": body, "ok": ok})


reset_test02_save(with_seeds=True)


def run(method, path, data=None, token=None):
    headers = {"Authorization": f"Bearer {token}"} if token else {}
    r = requests.request(method, BASE + path, json=data, headers=headers)
    try:
        return r.status_code, r.json()
    except Exception:
        return r.status_code, {"raw": r.text[:120]}


# 登录
code, body = run("POST", "/api/auth/login", {"username": "test02", "password": "123456"})
token = body.get("token")
assert token, "登录失败，无法继续测试"

# 1. 正常开垦 (3,4)
code, body = run("POST", "/api/farm/till", {"map": "farm", "x": 3, "y": 4}, token)
record(1, "开垦 (3,4)", "200 → tilled", code,
       json.dumps(body, ensure_ascii=False)[:150],
       code == 200 and body["tiles"][0]["state"] == "tilled")

# 2. 重复开垦同一块 → 409
code, body = run("POST", "/api/farm/till", {"map": "farm", "x": 3, "y": 4}, token)
record(2, "重复开垦 (3,4)", "409", code, json.dumps(body, ensure_ascii=False), code == 409)

# 3. 农田区域外开垦 (0,0) → 409
code, body = run("POST", "/api/farm/till", {"map": "farm", "x": 0, "y": 0}, token)
record(3, "农田区域外开垦 (0,0)", "409", code, json.dumps(body, ensure_ascii=False), code == 409)

# 4. 锁定的地直接播种 (5,5) → 409
code, body = run("POST", "/api/farm/plant", {"map": "farm", "x": 5, "y": 5, "seed_id": "radish_seed"}, token)
record(4, "锁定的地直接播种 (5,5)", "409", code, json.dumps(body, ensure_ascii=False), code == 409)

# 5. 不存在的种子 → 404
code, body = run("POST", "/api/farm/plant", {"map": "farm", "x": 3, "y": 4, "seed_id": "corn_seed"}, token)
record(5, "播种不存在的种子 corn_seed", "404", code, json.dumps(body, ensure_ascii=False), code == 404)

# 6. 正常播种 (3,4) → stage=0，种子 5→4
code, body = run("POST", "/api/farm/plant", {"map": "farm", "x": 3, "y": 4, "seed_id": "radish_seed"}, token)
tile = body.get("tiles", [{}])[0]
inv_seed = next((i["count"] for i in body.get("inventory", []) if i["item_id"] == "radish_seed"), 0)
record(6, "播种 (3,4) radish_seed", "200 stage=0 planted_day=1 种子余4", code,
       f"tile={json.dumps(tile, ensure_ascii=False)} seed={inv_seed}",
       code == 200 and tile.get("crop") == "radish" and tile.get("stage") == 0
       and tile.get("planted_day") == 1 and tile.get("watered") is False and inv_seed == 4)

# 7. 浇水 (3,4) → 200 watered=true
code, body = run("POST", "/api/farm/water", {"map": "farm", "x": 3, "y": 4}, token)
record(7, "浇水 (3,4)", "200 watered=true", code,
       json.dumps(body.get("tiles", [{}])[0], ensure_ascii=False),
       code == 200 and body["tiles"][0].get("watered") is True)

# 8. 重复浇水 → 422（按用户指定）
code, body = run("POST", "/api/farm/water", {"map": "farm", "x": 3, "y": 4}, token)
record(8, "重复浇水 (3,4)", "422", code, json.dumps(body, ensure_ascii=False), code == 422)

# 9. 无作物地块浇水：先开垦 (4,4) 再浇水 → 409
run("POST", "/api/farm/till", {"map": "farm", "x": 4, "y": 4}, token)
code, body = run("POST", "/api/farm/water", {"map": "farm", "x": 4, "y": 4}, token)
record(9, "无作物地块浇水 (4,4)", "409", code, json.dumps(body, ensure_ascii=False), code == 409)

# 10. 未成熟收获 → 409
code, body = run("POST", "/api/farm/harvest", {"map": "farm", "x": 3, "y": 4}, token)
record(10, "未成熟收获 (3,4)", "409", code, json.dumps(body, ensure_ascii=False), code == 409)

# 11. 白天早段睡觉 → 409
code, body = run("POST", "/api/game/sleep", {"elapsed_seconds": 10}, token)
record(11, "白天早段睡觉 elapsed=10", "409", code, json.dumps(body, ensure_ascii=False), code == 409)

# 12. 白天末段睡觉 elapsed=55 → day=2，浇水过的 stage+1 且 watered 重置
code, body = run("POST", "/api/game/sleep", {"elapsed_seconds": 55}, token)
tiles = {f"{t['x']},{t['y']}": t for t in body.get("maps", {}).get("farm", {}).get("tiles", [])}
t34 = tiles.get("3,4", {})
record(12, "睡觉 elapsed=55（第1晚）", "200 day=2，(3,4) stage=1 watered=false",
       code, f"day={body.get('day')} tile={json.dumps(t34, ensure_ascii=False)}",
       code == 200 and body.get("day") == 2 and t34.get("stage") == 1
       and t34.get("watered") is False and t34.get("mature") is False)

# 13. 立即再次睡觉 → 409 连续睡觉
code, body = run("POST", "/api/game/sleep", {"elapsed_seconds": 55}, token)
record(13, "立即重复睡觉", "409", code, json.dumps(body, ensure_ascii=False), code == 409)

# 14. 第二天浇水+睡觉（间隔>防护窗口）→ day=3 stage=2 mature
time.sleep(6)
code, body = run("POST", "/api/farm/water", {"map": "farm", "x": 3, "y": 4}, token)
assert code == 200, "第二天浇水失败"
code, body = run("POST", "/api/game/sleep", {"elapsed_seconds": 55}, token)
tiles = {f"{t['x']},{t['y']}": t for t in body.get("maps", {}).get("farm", {}).get("tiles", [])}
t34 = tiles.get("3,4", {})
record(14, "第二晚浇水+睡觉", "200 day=3 stage=2 mature=true（萝卜2天成熟）",
       code, f"day={body.get('day')} tile={json.dumps(t34, ensure_ascii=False)} detail={body.get('detail')}",
       code == 200 and body.get("day") == 3 and t34.get("stage") == 2
       and t34.get("mature") is True)

# 15. 成熟收获 → 背包 +1 萝卜，地块回到 tilled
code, body = run("POST", "/api/farm/harvest", {"map": "farm", "x": 3, "y": 4}, token)
radish = next((i["count"] for i in body.get("inventory", []) if i["item_id"] == "radish"), 0)
tile = body.get("tiles", [{}])[0]
record(15, "收获成熟萝卜 (3,4)", "200 萝卜x1，地块回 tilled（M2 固定1个）",
       code, f"tile={json.dumps(tile, ensure_ascii=False)} radish={radish}",
       code == 200 and radish == 1 and tile.get("state") == "tilled" and "crop" not in tile)

# 16. 种子耗尽 → 409：共 5 包种子，步骤6 用 1 包，此处再播 4 包，第 5 次 409
for x in (5, 6, 7, 8):
    run("POST", "/api/farm/till", {"map": "farm", "x": x, "y": 4}, token)
plant_codes = []
for x in (5, 6, 7, 8):
    code, _ = run("POST", "/api/farm/plant", {"map": "farm", "x": x, "y": 4, "seed_id": "radish_seed"}, token)
    plant_codes.append(code)
run("POST", "/api/farm/till", {"map": "farm", "x": 9, "y": 4}, token)
code, body = run("POST", "/api/farm/plant", {"map": "farm", "x": 9, "y": 4, "seed_id": "radish_seed"}, token)
record(16, "种子耗尽后播种 (9,4)", "409 种子不足",
       code, f"前4次播种={plant_codes}，第5次={code} {json.dumps(body, ensure_ascii=False)}",
       plant_codes == [200, 200, 200, 200] and code == 409
       and "种子不足" in body.get("detail", ""))

# 17. village 地图执行农场操作 → 409
code, body = run("POST", "/api/farm/till", {"map": "village", "x": 3, "y": 4}, token)
record(17, "village 地图开垦", "409", code, json.dumps(body, ensure_ascii=False), code == 409)

# 18. 无 token 开垦 → 401
code, body = run("POST", "/api/farm/till", {"map": "farm", "x": 9, "y": 4})
record(18, "无 token 开垦", "401", code, json.dumps(body, ensure_ascii=False), code == 401)

print("\n===== 第三阶段测试结果汇总 =====")
all_pass = True
for x in results:
    mark = "PASS" if x["ok"] else "FAIL"
    if not x["ok"]:
        all_pass = False
    print(f"[{mark}] 步骤{x['step']} {x['name']}")
    print(f"       期望: {x['expect']} | 实际: {x['status']} {x['body']}")
print("\n总体:", "全部通过" if all_pass else "存在失败项")
