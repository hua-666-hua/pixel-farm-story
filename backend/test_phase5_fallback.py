"""M13 降级测试：需在 LLM_API_KEY 无效的服务实例上运行（预期全部 fallback=true）。"""
import json
import os
import sys

import requests

sys.path.insert(0, ".")
from app.core.config import Config  # noqa: E402
from app.services.npc_chat_service import FALLBACK_LINES  # noqa: E402

BASE = os.environ.get("API_BASE", "http://127.0.0.1:8001")

r = requests.post(f"{BASE}/api/auth/login",
                  json={"username": "test02", "password": "123456"})
token = r.json().get("token")
assert token, "登录失败"

# 清空历史会话，保证无副作用检查从零开始
import pymysql
conn = pymysql.connect(host=Config.DB_HOST, port=Config.DB_PORT,
                       user=Config.DB_USER, password=Config.DB_PASSWORD,
                       database=Config.DB_NAME, charset="utf8mb4")
with conn.cursor() as cur:
    cur.execute("DELETE FROM chat_sessions WHERE user_id="
                "(SELECT id FROM users WHERE username='test02')")
    conn.commit()
conn.close()

ok = True
for npc_id in ("pi_ye", "lao_liu"):
    r = requests.post(f"{BASE}/api/npc/chat",
                      json={"npc_id": npc_id, "message": "你好呀"},
                      headers={"Authorization": f"Bearer {token}"})
    body = r.json()
    expected = FALLBACK_LINES[npc_id]
    passed = (r.status_code == 200 and body.get("fallback") is True
              and body.get("reply") == expected)
    ok = ok and passed
    print(f"[{'PASS' if passed else 'FAIL'}] {npc_id}: status={r.status_code} "
          f"fallback={body.get('fallback')} reply={body.get('reply', '')[:40]}")
    # 副作用检查：失败消息不应写入会话历史（M13 无状态副作用）
import pymysql
conn = pymysql.connect(host=Config.DB_HOST, port=Config.DB_PORT,
                       user=Config.DB_USER, password=Config.DB_PASSWORD,
                       database=Config.DB_NAME, charset="utf8mb4")
with conn.cursor() as cur:
    cur.execute("SELECT npc_id, JSON_LENGTH(messages) FROM chat_sessions "
                "WHERE user_id=(SELECT id FROM users WHERE username='test02')")
    rows = cur.fetchall()
conn.close()
no_side_effect = all(row[1] == 0 for row in rows)
ok = ok and no_side_effect
print(f"[{'PASS' if no_side_effect else 'FAIL'}] 降级消息未写入会话历史（无状态副作用）：{rows}")

print("总体:", "全部通过" if ok else "存在失败项")
sys.exit(0 if ok else 1)
