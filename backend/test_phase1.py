"""第一阶段接口实测脚本：按用户指定 6 步验证，输出 PASS/FAIL 汇总。"""
import json
import os

import requests

BASE = os.environ.get("API_BASE", "http://127.0.0.1:8000")
results = []


def record(step, name, expect, status, body, ok):
    results.append({"step": step, "name": name, "expect": expect,
                    "status": status, "body": body, "ok": ok})


# 1. health
r = requests.get(f"{BASE}/api/health")
body = r.json()
record(1, "GET /api/health", "200 且 database=ok", r.status_code,
       json.dumps(body, ensure_ascii=False),
       r.status_code == 200 and body.get("database") == "ok")

# 2. register test02（回归重跑时账号已存在，409 亦为正确行为）
r = requests.post(f"{BASE}/api/auth/register",
                  json={"username": "test02", "password": "123456"})
body = r.json()
reg_token = body.get("token")
record(2, "POST /api/auth/register (test02/123456)",
       "200 返回 token（首次）或 409（回归时已存在）", r.status_code,
       json.dumps(body, ensure_ascii=False),
       (r.status_code == 200 and bool(reg_token)) or r.status_code == 409)

# 3. duplicate register
r = requests.post(f"{BASE}/api/auth/register",
                  json={"username": "test02", "password": "123456"})
body = r.json()
record(3, "重复注册 test02", "409", r.status_code,
       json.dumps(body, ensure_ascii=False), r.status_code == 409)

# 4. login correct password
r = requests.post(f"{BASE}/api/auth/login",
                  json={"username": "test02", "password": "123456"})
body = r.json()
login_token = body.get("token")
record(4, "POST /api/auth/login 正确密码", "200 且返回 token", r.status_code,
       json.dumps(body, ensure_ascii=False),
       r.status_code == 200 and bool(login_token))

# 5. /me with login token (重点)
r = requests.get(f"{BASE}/api/auth/me",
                 headers={"Authorization": f"Bearer {login_token}"})
body = r.json()
record(5, "GET /api/auth/me（Bearer 登录 token）", "200 且返回 test02", r.status_code,
       json.dumps(body, ensure_ascii=False),
       r.status_code == 200 and body.get("username") == "test02")

# 6. login wrong password
r = requests.post(f"{BASE}/api/auth/login",
                  json={"username": "test02", "password": "wrong"})
body = r.json()
record(6, "POST /api/auth/login 错误密码", "401", r.status_code,
       json.dumps(body, ensure_ascii=False), r.status_code == 401)

# 附加：注册 token 与登录 token 交叉验证 /me（复现历史问题）
if reg_token and login_token:
    r = requests.get(f"{BASE}/api/auth/me",
                     headers={"Authorization": f"Bearer {reg_token}"})
    body = r.json()
    record("5b", "GET /api/auth/me（Bearer 注册 token）", "200", r.status_code,
           json.dumps(body, ensure_ascii=False),
           r.status_code == 200 and body.get("username") == "test02")

print("\n===== 测试结果汇总 =====")
all_pass = True
for x in results:
    mark = "PASS" if x["ok"] else "FAIL"
    if not x["ok"]:
        all_pass = False
    print(f"[{mark}] 步骤{x['step']} {x['name']}")
    print(f"       期望: {x['expect']} | 实际: {x['status']} {x['body']}")
print("\n总体:", "全部通过" if all_pass else "存在失败项")
