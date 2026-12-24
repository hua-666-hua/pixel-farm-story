"""第五阶段 5A-2 实测脚本：/api/npc/chat 基础链路。

验证：7 轮连续对话（会话封顶 6 轮）、切换 NPC 上下文隔离（DB 会话数）、回复非空且 fallback=false。
终端打印的消息列表与错误 key 降级测试由主流程单独执行（见汇总说明）。
"""
import json
import os
import sys

import pymysql
import requests

sys.path.insert(0, ".")
from app.core.config import Config  # noqa: E402
from test_fixtures import reset_chat_sessions, reset_test02_save  # noqa: E402

BASE = os.environ.get("API_BASE", "http://127.0.0.1:8000")
results = []


def record(step, name, expect, status, body, ok):
    results.append({"step": step, "name": name, "expect": expect,
                    "status": status, "body": body, "ok": ok})


def run(method, path, data=None, token=None):
    headers = {"Authorization": f"Bearer {token}"} if token else {}
    r = requests.request(method, BASE + path, json=data, headers=headers)
    try:
        return r.status_code, r.json()
    except Exception:
        return r.status_code, {"raw": r.text[:120]}


reset_test02_save()
code, body = run("POST", "/api/auth/login", {"username": "test02", "password": "123456"})
token = body.get("token")
user_id = body.get("user", {}).get("id")
assert token, "登录失败"

# 清空历史会话，保证隔离
conn = pymysql.connect(host=Config.DB_HOST, port=Config.DB_PORT,
                       user=Config.DB_USER, password=Config.DB_PASSWORD,
                       database=Config.DB_NAME, charset="utf8mb4")
with conn.cursor() as cur:
    cur.execute("DELETE FROM chat_sessions WHERE user_id=%s", (user_id,))
    conn.commit()
conn.close()

# 0. NPC 不存在 → 404；无 token → 401
code, body = run("POST", "/api/npc/chat", {"npc_id": "ghost", "message": "你好"}, token)
record(0, "chat 不存在的 NPC", "404", code,
       json.dumps(body, ensure_ascii=False), code == 404)
code, body = run("POST", "/api/npc/chat", {"npc_id": "pi_ye", "message": "你好"})
record(0, "chat 无 token", "401", code,
       json.dumps(body, ensure_ascii=False), code == 401)

# 1. 连续 7 轮对话皮爷：每轮 fallback=false、回复非空（≥第6轮后服务端消息数封顶 13=系统+12）
user_msgs = [
    "皮爷，早啊！",
    "今天店里有什么便宜的种子？",
    "萝卜种子多少钱一包来着？",
    "我这收成不错，多买点能打折不？",
    "你跟村长老刘关系怎么样？",
    "对了，听说你年轻时挑着货担走过好多镇子？",
    "那我改天再来，记得给我留着好货！",
]
round_replies = []
for i, msg in enumerate(user_msgs, 1):
    code, body = run("POST", "/api/npc/chat", {"npc_id": "pi_ye", "message": msg}, token)
    reply = body.get("reply", "")
    round_replies.append(reply)
    record(f"1.{i}", f"皮爷第 {i} 轮对话", "200 fallback=false 回复非空", code,
           f"fallback={body.get('fallback')} reply={reply[:60]}",
           code == 200 and body.get("fallback") is False and len(reply) > 0)

# 2. 切换 NPC：与克林对话，问是否记得刚才跟皮爷聊的内容
code, body = run("POST", "/api/npc/chat",
                 {"npc_id": "ke_lin", "message": "克林，还记得刚才我跟皮爷聊种子的事吗？"}, token)
kelin_reply = body.get("reply", "")
record(2, "切换克林对话（上下文隔离）", "200 fallback=false（克林不应知晓与皮爷的对话细节）",
       code, f"fallback={body.get('fallback')} reply={kelin_reply[:80]}",
       code == 200 and body.get("fallback") is False)

# 3. 艾姨对话：引用游戏状态（应能感知农场概况/天数，不报错）
code, body = run("POST", "/api/npc/chat",
                 {"npc_id": "ai_yi", "message": "奶奶，我农场里现在种着什么呀？"}, token)
aiyi_reply = body.get("reply", "")
record(3, "艾姨对话（状态注入）", "200 fallback=false", code,
       f"fallback={body.get('fallback')} reply={aiyi_reply[:80]}",
       code == 200 and body.get("fallback") is False)

# 4. DB 校验：三个会话独立存在，皮爷会话历史 ≤12 条（6 轮封顶），克林/艾姨各 2 条
conn = pymysql.connect(host=Config.DB_HOST, port=Config.DB_PORT,
                       user=Config.DB_USER, password=Config.DB_PASSWORD,
                       database=Config.DB_NAME, charset="utf8mb4")
with conn.cursor() as cur:
    cur.execute("SELECT npc_id, JSON_LENGTH(messages) FROM chat_sessions WHERE user_id=%s",
                (user_id,))
    sessions = {row[0]: row[1] for row in cur.fetchall()}
conn.close()
record(4, "DB 会话隔离与 6 轮封顶", "3 个独立会话；皮爷=12（7轮后封顶）；克林/艾姨=2",
       code, json.dumps(sessions, ensure_ascii=False),
       len(sessions) == 3 and sessions.get("pi_ye") == 12
       and sessions.get("ke_lin") == 2 and sessions.get("ai_yi") == 2)

print("\n===== 5A-2 测试结果汇总 =====")
all_pass = True
for x in results:
    mark = "PASS" if x["ok"] else "FAIL"
    if not x["ok"]:
        all_pass = False
    print(f"[{mark}] 步骤{x['step']} {x['name']}")
    print(f"       期望: {x['expect']} | 实际: {x['status']} {x['body']}")
print("\n皮爷完整回复链：")
for i, r in enumerate(round_replies, 1):
    print(f"  第{i}轮: {r}")
print("\n总体:", "全部通过" if all_pass else "存在失败项")
