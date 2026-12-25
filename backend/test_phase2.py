"""第二阶段接口实测脚本：存档与世界配置，输出 PASS/FAIL 汇总。"""
import json
import os
import sys

import requests

sys.path.insert(0, ".")
from test_fixtures import reset_test02_save  # noqa: E402

BASE = os.environ.get("API_BASE", "http://127.0.0.1:8000")
results = []

# 新存档初始背包（spec M21：开局赠送萝卜种子×10，已有存档重置后同样视为"新建"场景）
INIT_INVENTORY = [{"item_id": "radish_seed", "count": 10}]

# 重置为初始存档，保证"首次读取自动建初始存档"场景可重复验证
reset_test02_save()


def record(step, name, expect, status, body, ok):
    results.append({"step": step, "name": name, "expect": expect,
                    "status": status, "body": body, "ok": ok})


def run(method, path, data=None, token=None):
    headers = {"Authorization": f"Bearer {token}"} if token else {}
    r = requests.request(method, BASE + path, json=data, headers=headers)
    return r.status_code, r.json()


# 1. 世界配置（无需登录）
code, body = run("GET", "/api/world/config")
ok = (code == 200 and len(body.get("crops", [])) == 4
      and len(body.get("npcs", [])) == 6 and "tool_upgrade" in body
      and "grove" in body)
record(1, "GET /api/world/config（无 token）", "200，含 4 作物/6 NPC/工具升级/树林配置",
       code, json.dumps({k: (f"{len(v)}项" if isinstance(v, list) else "…") for k, v in body.items()},
                        ensure_ascii=False), ok)

# 2. 登录 test02 获取 token
code, body = run("POST", "/api/auth/login", {"username": "test02", "password": "123456"})
token = body.get("token")
record(2, "登录 test02", "200 返回 token", code, str(body)[:80], code == 200 and bool(token))

# 3. 首次读取存档 → 自动创建初始存档
code, body = run("GET", "/api/save", token=token)
ok = (code == 200 and body.get("day") == 1 and body.get("period") == "day"
      and body.get("gold") == 50 and body.get("tool_levels") == {"hoe": 1, "can": 1}
      and body.get("inventory") == INIT_INVENTORY
      and all(v == 0 for v in body.get("favor", {}).values())
      and set(body.get("favor", {}).keys()) <= {"pi_ye", "lao_liu", "ke_lin",
                                                "ai_yi", "lily", "shen_qing"}
      and set(body.get("maps", {}).keys()) == {"farm", "village", "grove", "farm_deco", "village_deco"}
      and body["maps"]["farm"]["tiles"] == []
      and set(body["maps"]["farm_deco"].keys()) == {"items"}
      and body.get("player_pos") == {"map": "farm", "x": 200, "y": 150}
      and body.get("tutorial_done") is False)
record(3, "GET /api/save 首次（自动建初始存档）", "初始状态：50金币/萝卜种子×10/工具1级/第1天白天/四地图字段/全locked",
       code, json.dumps(body, ensure_ascii=False)[:220], ok)

# 4. PUT 更新客户端字段
code, body = run("PUT", "/api/save", {"player_pos": {"map": "village", "x": 300, "y": 400},
                                      "tutorial_done": True}, token=token)
record(4, "PUT /api/save 更新位置与引导标记", "200 saved=true", code,
       json.dumps(body, ensure_ascii=False), code == 200 and body.get("saved") is True)

# 5. 再次读取验证生效且服务端字段未变
code, body = run("GET", "/api/save", token=token)
ok = (code == 200 and body.get("player_pos") == {"map": "village", "x": 300, "y": 400}
      and body.get("tutorial_done") is True and body.get("gold") == 50)
record(5, "GET 验证 PUT 生效、金币未被篡改", "位置=village 300/400，引导true，金币仍50",
       code, json.dumps({k: body.get(k) for k in ("player_pos", "tutorial_done", "gold")},
                        ensure_ascii=False), ok)

# 6. PUT 携带服务端字段 → 应被忽略
code, body = run("PUT", "/api/save", {"gold": 99999,
                                      "inventory": [{"item_id": "radish", "count": 99}],
                                      "day": 100}, token=token)
code2, body2 = run("GET", "/api/save", token=token)
ok = (code == 200 and body2.get("gold") == 50 and body2.get("inventory") == INIT_INVENTORY
      and body2.get("day") == 1)
record(6, "PUT 携带 gold/inventory/day（服务端字段）", "被忽略，读取仍为初始值（萝卜种子×10）", code,
       f"gold={body2.get('gold')} inventory={body2.get('inventory')} day={body2.get('day')}", ok)

# 7. PUT 非法 map → 422
code, body = run("PUT", "/api/save", {"player_pos": {"map": "beach"}}, token=token)
record(7, "PUT 非法 map=beach", "422", code,
       json.dumps(body, ensure_ascii=False), code == 422)

# 8. 无 token 读存档 → 401
code, body = run("GET", "/api/save")
record(8, "GET /api/save 无 token", "401", code,
       json.dumps(body, ensure_ascii=False), code == 401)

print("\n===== 第二阶段测试结果汇总 =====")
all_pass = True
for x in results:
    mark = "PASS" if x["ok"] else "FAIL"
    if not x["ok"]:
        all_pass = False
    print(f"[{mark}] 步骤{x['step']} {x['name']}")
    print(f"       期望: {x['expect']} | 实际: {x['status']} {x['body']}")
print("\n总体:", "全部通过" if all_pass else "存在失败项")
