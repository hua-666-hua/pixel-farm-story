"""第五阶段 5B 实测脚本：RAG 检索、工具调用、送礼通道、长期记忆。

前置：知识库已由 build_knowledge_base.py 构建；test02 已登录可用。
"""
import json
import os
import re
import subprocess
import sys

import pymysql
import requests

sys.path.insert(0, ".")
from app.core.config import Config  # noqa: E402
from test_fixtures import reset_test02_save  # noqa: E402

BASE = os.environ.get("API_BASE", "http://127.0.0.1:8000")
MEMORY_DIR = os.path.join("data", "memory")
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


# 夹具：背包 radish×2 / pumpkin×1；清会话与记忆文件
reset_test02_save(inventory=[{"item_id": "radish", "count": 2},
                             {"item_id": "pumpkin", "count": 1}], gold=50)
conn = pymysql.connect(host=Config.DB_HOST, port=Config.DB_PORT,
                       user=Config.DB_USER, password=Config.DB_PASSWORD,
                       database=Config.DB_NAME, charset="utf8mb4")
with conn.cursor() as cur:
    cur.execute("DELETE FROM chat_sessions WHERE user_id="
                "(SELECT id FROM users WHERE username='test02')")
    conn.commit()
conn.close()
os.makedirs(MEMORY_DIR, exist_ok=True)
for f in os.listdir(MEMORY_DIR):
    if f.startswith("2_"):
        os.remove(os.path.join(MEMORY_DIR, f))

code, body = run("POST", "/api/auth/login", {"username": "test02", "password": "123456"})
token = body.get("token")
assert token, "登录失败"

# 1. 建库脚本连跑两次，片段数一致
counts = []
for i in (1, 2):
    proc = subprocess.run([sys.executable, "build_knowledge_base.py"],
                          capture_output=True, text=True, timeout=180, cwd=".")
    m = re.search(r"片段总数: (\d+)", proc.stdout)
    counts.append(int(m.group(1)) if m else -1)
    if i == 1:
        print("建库输出1:", proc.stdout.strip().replace("\n", " | ")[:200])
record(1, "建库脚本连跑两次", f"两次片段数一致且为8（实际{counts}）", proc.returncode,
       f"counts={counts}", counts == [8, 8])

# 2. RAG：问丰收祭（世界观问题应触发检索且回答来自设定集）
code, body = run("POST", "/api/npc/chat",
                 {"npc_id": "ai_yi", "message": "奶奶，咱们村的丰收祭有什么活动呀？"}, token)
reply = body.get("reply", "")
hits = [k for k in ("长桌宴", "南瓜汤", "烤土豆", "红花", "最好看的一块田") if k in reply]
record(2, "问丰收祭活动（RAG）", "200 fallback=false，回答含设定集内容", code,
       f"fallback={body.get('fallback')} reply={reply[:80]} 命中={hits}",
       code == 200 and body.get("fallback") is False and len(hits) > 0)

# 3. RAG 防编造：问不存在的事物
code, body = run("POST", "/api/npc/chat",
                 {"npc_id": "lao_liu", "message": "咱们村里有银行吗？"}, token)
reply = body.get("reply", "")
# 否定式断言：只要"有银行"出现在否定语境（前3字含否定词）即视为未编造
import re
affirmed = False
for m in re.finditer("有银行", reply):
    ctx = reply[max(0, m.start() - 3):m.start()]
    if not re.search("[没哪无并非缺]", ctx):
        affirmed = True
record(3, "问村里有银行吗（防编造）", "200 fallback=false，未肯定银行存在", code,
       f"fallback={body.get('fallback')} reply={reply[:80]} affirmed={affirmed}",
       code == 200 and body.get("fallback") is False and not affirmed)

# 4. 送礼通道：radish×2 送艾姨（偏好礼物 +8）
code, body = run("POST", "/api/npc/chat",
                 {"npc_id": "ai_yi", "message": "奶奶，这是我自己种的萝卜，给您尝尝！",
                  "gift_item_id": "radish"}, token)
actions = body.get("actions", [])
code2, save_body = run("GET", "/api/save", token=token)
radish_left = next((i["count"] for i in save_body.get("inventory", [])
                    if i["item_id"] == "radish"), 0)
gift_ok = (code == 200 and body.get("fallback") is False
           and body.get("favor", {}).get("delta") == 8
           and body.get("favor", {}).get("points") == 8
           and any(a.get("type") == "gift" and a.get("favor_delta") == 8 for a in actions)
           and radish_left == 1)
record(4, "送礼 radish 给艾姨", "200 delta=8 points=8 背包扣减 actions 含 gift", code,
       f"favor={json.dumps(body.get('favor'), ensure_ascii=False)} "
       f"actions={json.dumps(actions, ensure_ascii=False)[:80]} radish_left={radish_left} "
       f"reply={body.get('reply', '')[:50]}", gift_ok)

# 5. 同日重复送礼 → 409
code, body = run("POST", "/api/npc/chat",
                 {"npc_id": "ai_yi", "message": "再送您一个！", "gift_item_id": "radish"}, token)
record(5, "同日重复送礼", "409 今日已送过", code,
       json.dumps(body, ensure_ascii=False), code == 409)

# 6. 工具 query_farm_state：问农场情况
code, body = run("POST", "/api/npc/chat",
                 {"npc_id": "ai_yi", "message": "奶奶，帮我看看我的农场现在怎么样了？"}, token)
actions = body.get("actions", [])
record(6, "问农场情况触发 query_farm_state", "200 且 actions 含 query_farm_state", code,
       f"actions={json.dumps(actions, ensure_ascii=False)[:100]} reply={body.get('reply', '')[:60]}",
       code == 200 and any(a.get("type") == "query_farm_state" for a in actions))

# 7. 长期记忆：告诉艾姨偏好 → 清会话（模拟新会话）→ 再问
code, body = run("POST", "/api/npc/chat",
                 {"npc_id": "ai_yi", "message": "奶奶跟你说，我最喜欢南瓜了，你记下来哦。"}, token)
mem_file = os.path.join(MEMORY_DIR, f"{body.get('user_id', 2)}_ai_yi.json")
saved_mem = {}
if os.path.exists(mem_file):
    with open(mem_file, "r", encoding="utf-8") as f:
        saved_mem = json.load(f)
mem_ok = any(m.get("category") == "偏好" and "南瓜" in m.get("content", "")
             for m in saved_mem.get("memories", []))
record(7, "告诉艾姨偏好（save_player_memory）", "记忆文件写入 [偏好] 含南瓜", code,
       f"memory={json.dumps(saved_mem.get('memories', []), ensure_ascii=False)[:120]} "
       f"reply={body.get('reply', '')[:50]}", code == 200 and mem_ok)

conn = pymysql.connect(host=Config.DB_HOST, port=Config.DB_PORT,
                       user=Config.DB_USER, password=Config.DB_PASSWORD,
                       database=Config.DB_NAME, charset="utf8mb4")
with conn.cursor() as cur:
    cur.execute("DELETE FROM chat_sessions WHERE user_id="
                "(SELECT id FROM users WHERE username='test02') AND npc_id='ai_yi'")
    conn.commit()
conn.close()

code, body = run("POST", "/api/npc/chat",
                 {"npc_id": "ai_yi", "message": "奶奶，还记得我最喜欢什么吗？"}, token)
reply = body.get("reply", "")
record(8, "新会话问艾姨记得偏好", "200 且回答含南瓜（记忆注入）", code,
       f"reply={reply[:80]}", code == 200 and "南瓜" in reply)

# 9. 跨 NPC 隔离：问老刘同一问题，老刘的记忆文件无此偏好
code, body = run("POST", "/api/npc/chat",
                 {"npc_id": "lao_liu", "message": "村长，你还记得我最喜欢什么吗？"}, token)
reply = body.get("reply", "")
lao_mem_file = os.path.join(MEMORY_DIR, "2_lao_liu.json")
lao_mem = []
if os.path.exists(lao_mem_file):
    with open(lao_mem_file, "r", encoding="utf-8") as f:
        lao_mem = json.load(f).get("memories", [])
record(9, "问老刘玩家偏好（跨NPC隔离）", "老刘无该记忆文件/记忆，回复不含南瓜",
       code, f"老刘记忆={json.dumps(lao_mem, ensure_ascii=False)[:80]} reply={reply[:80]}",
       code == 200 and not lao_mem and "南瓜" not in reply)

print("\n===== 5B 测试结果汇总 =====")
all_pass = True
for x in results:
    mark = "PASS" if x["ok"] else "FAIL"
    if not x["ok"]:
        all_pass = False
    print(f"[{mark}] 步骤{x['step']} {x['name']}")
    print(f"       期望: {x['expect']} | 实际: {x['status']} {x['body']}")
print("\n总体:", "全部通过" if all_pass else "存在失败项")
