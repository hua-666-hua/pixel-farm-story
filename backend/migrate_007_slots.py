"""迁移 007：多存档槽位化（每用户最多 10 个存档槽）。可重复运行（幂等）。

- saves 加 slot 列（1~10，默认 1），旧行自动迁移为 slot=1；唯一约束 (user_id, slot)；
- users 加 current_slot（默认 1），记录上次游玩槽位；
- chat_sessions（chat_logs）加 slot 列，对话记录按槽隔离；唯一约束扩为 (user_id, npc_id, slot)。
"""
import pymysql

from app.core.config import Config

conn = pymysql.connect(host=Config.DB_HOST, port=Config.DB_PORT,
                       user=Config.DB_USER, password=Config.DB_PASSWORD,
                       database=Config.DB_NAME, charset="utf8mb4")
try:
    with conn.cursor() as cur:
        # saves.slot
        cur.execute("""
            SELECT COUNT(*) FROM information_schema.COLUMNS
            WHERE TABLE_SCHEMA=%s AND TABLE_NAME='saves' AND COLUMN_NAME='slot'
        """, (Config.DB_NAME,))
        if cur.fetchone()[0] == 0:
            cur.execute("ALTER TABLE saves ADD COLUMN slot INT NOT NULL DEFAULT 1 "
                        "AFTER user_id")
            print("OK: saves.slot 已添加（旧行迁移为 slot=1）")
        else:
            print("SKIP: saves.slot 已存在")
        # 旧的单列唯一约束 user_id（一人一份时代遗留）→ 移除
        cur.execute("""
            SELECT DISTINCT INDEX_NAME FROM information_schema.STATISTICS
            WHERE TABLE_SCHEMA=%s AND TABLE_NAME='saves'
              AND COLUMN_NAME='user_id' AND NON_UNIQUE=0
              AND INDEX_NAME <> 'uq_save_user_slot'
        """, (Config.DB_NAME,))
        for row in cur.fetchall():
            cur.execute(f"ALTER TABLE saves DROP INDEX {row[0]}")
            print(f"OK: 已移除 saves 旧唯一约束 {row[0]}")
        # 唯一约束 (user_id, slot)
        cur.execute("""
            SELECT COUNT(*) FROM information_schema.STATISTICS
            WHERE TABLE_SCHEMA=%s AND TABLE_NAME='saves'
              AND INDEX_NAME='uq_save_user_slot'
        """, (Config.DB_NAME,))
        if cur.fetchone()[0] == 0:
            cur.execute("ALTER TABLE saves ADD UNIQUE KEY uq_save_user_slot "
                        "(user_id, slot)")
            print("OK: saves 唯一约束 uq_save_user_slot 已添加")
        else:
            print("SKIP: uq_save_user_slot 已存在")
        # users.current_slot
        cur.execute("""
            SELECT COUNT(*) FROM information_schema.COLUMNS
            WHERE TABLE_SCHEMA=%s AND TABLE_NAME='users' AND COLUMN_NAME='current_slot'
        """, (Config.DB_NAME,))
        if cur.fetchone()[0] == 0:
            cur.execute("ALTER TABLE users ADD COLUMN current_slot INT NOT NULL "
                        "DEFAULT 1 AFTER password_hash")
            print("OK: users.current_slot 已添加")
        else:
            print("SKIP: users.current_slot 已存在")
        # saves.updated_at（大厅"最后游玩时间"）
        cur.execute("""
            SELECT COUNT(*) FROM information_schema.COLUMNS
            WHERE TABLE_SCHEMA=%s AND TABLE_NAME='saves' AND COLUMN_NAME='updated_at'
        """, (Config.DB_NAME,))
        if cur.fetchone()[0] == 0:
            cur.execute("ALTER TABLE saves ADD COLUMN updated_at DATETIME "
                        "NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP")
            print("OK: saves.updated_at 已添加")
        else:
            print("SKIP: saves.updated_at 已存在")
        # chat_sessions.slot
        cur.execute("""
            SELECT COUNT(*) FROM information_schema.COLUMNS
            WHERE TABLE_SCHEMA=%s AND TABLE_NAME='chat_sessions' AND COLUMN_NAME='slot'
        """, (Config.DB_NAME,))
        if cur.fetchone()[0] == 0:
            cur.execute("ALTER TABLE chat_sessions ADD COLUMN slot INT NOT NULL "
                        "DEFAULT 1 AFTER user_id")
            print("OK: chat_sessions.slot 已添加（旧对话记录迁移为 slot=1）")
        else:
            print("SKIP: chat_sessions.slot 已存在")
        # 唯一约束扩为 (user_id, npc_id, slot)：先删旧约束（若存在）
        cur.execute("""
            SELECT COUNT(*) FROM information_schema.STATISTICS
            WHERE TABLE_SCHEMA=%s AND TABLE_NAME='chat_sessions'
              AND INDEX_NAME='uq_session_user_npc'
        """, (Config.DB_NAME,))
        if cur.fetchone()[0] > 0:
            cur.execute("ALTER TABLE chat_sessions DROP INDEX uq_session_user_npc")
            print("OK: 已移除旧约束 uq_session_user_npc")
        cur.execute("""
            SELECT COUNT(*) FROM information_schema.STATISTICS
            WHERE TABLE_SCHEMA=%s AND TABLE_NAME='chat_sessions'
              AND INDEX_NAME='uq_session_user_npc_slot'
        """, (Config.DB_NAME,))
        if cur.fetchone()[0] == 0:
            cur.execute("ALTER TABLE chat_sessions ADD UNIQUE KEY "
                        "uq_session_user_npc_slot (user_id, npc_id, slot)")
            print("OK: chat_sessions 唯一约束 uq_session_user_npc_slot 已添加")
        else:
            print("SKIP: uq_session_user_npc_slot 已存在")
        conn.commit()
        print("迁移完成")
finally:
    conn.close()
