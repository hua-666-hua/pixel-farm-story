"""测试共用夹具：重置 test02 存档为初始状态并按需发放种子，保证测试可重复运行。"""
import json
import sys

import pymysql

sys.path.insert(0, ".")
from app.core.config import Config  # noqa: E402

# 新存档初始背包（与 app/services/save_service.py 的 INITIAL_INVENTORY 一致，spec M21）
INITIAL_INVENTORY = [{"item_id": "radish_seed", "count": 10}]


def reset_chat_sessions(user_id: int) -> None:
    """清空指定用户的全部 NPC 对话会话（对话测试隔离用）。"""
    conn = pymysql.connect(
        host=Config.DB_HOST, port=Config.DB_PORT,
        user=Config.DB_USER, password=Config.DB_PASSWORD,
        database=Config.DB_NAME, charset="utf8mb4",
    )
    try:
        with conn.cursor() as cur:
            cur.execute("DELETE FROM chat_sessions WHERE user_id=%s", (user_id,))
            conn.commit()
    finally:
        conn.close()


def reset_test02_save(with_seeds: bool = False, inventory: list | None = None,
                      gold: int = 50) -> int:
    """重置 test02 的存档为初始状态。

    with_seeds=True 时发放 5 包萝卜种子（农场测试用）；
    inventory 传入自定义背包列表（商店/任务测试用）；gold 指定初始金币。
    """
    if inventory is None:
        inventory = [{"item_id": "radish_seed", "count": 5}] if with_seeds else json.loads(json.dumps(INITIAL_INVENTORY))
    conn = pymysql.connect(
        host=Config.DB_HOST, port=Config.DB_PORT,
        user=Config.DB_USER, password=Config.DB_PASSWORD,
        database=Config.DB_NAME, charset="utf8mb4",
    )
    try:
        with conn.cursor() as cur:
            cur.execute("SELECT id FROM users WHERE username='test02'")
            row = cur.fetchone()
            if row is None:
                raise RuntimeError("test02 不存在，请先运行 test_phase1.py")
            user_id = row[0]
            cur.execute(
                "UPDATE saves SET day=1, period='day', gold=%s, tutorial_done=0, "
                "player_map='farm', player_x=200, player_y=150, "
                "tool_levels=%s, inventory=%s, favor=%s, tasks='[]', "
                "maps=%s, last_sleep_at=NULL, appearance='short' WHERE user_id=%s",
                (gold,
                 '{"hoe": 1, "can": 1}',
                 json.dumps(inventory),
                 json.dumps({"pi_ye": 0, "lao_liu": 0, "ke_lin": 0, "ai_yi": 0}),
                 json.dumps({"farm": {"tiles": []}, "village": {"tiles": []}}),
                 user_id))
            conn.commit()
            return user_id
    finally:
        conn.close()
