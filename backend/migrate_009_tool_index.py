"""迁移 009：saves 表增加 tool_index 字段（手持槽索引，空手槽批次）。运行一次。"""
import pymysql

from app.core.config import Config

conn = pymysql.connect(host=Config.DB_HOST, port=Config.DB_PORT,
                       user=Config.DB_USER, password=Config.DB_PASSWORD,
                       database=Config.DB_NAME, charset="utf8mb4")
try:
    with conn.cursor() as cur:
        cur.execute("""
            SELECT COUNT(*) FROM information_schema.COLUMNS
            WHERE TABLE_SCHEMA=%s AND TABLE_NAME='saves' AND COLUMN_NAME='tool_index'
        """, (Config.DB_NAME,))
        if cur.fetchone()[0] == 0:
            cur.execute("ALTER TABLE saves ADD COLUMN tool_index INT NOT NULL "
                        "DEFAULT 0 AFTER player_name")
            print("OK: 已添加 saves.tool_index")
        else:
            print("SKIP: tool_index 已存在")
        conn.commit()
finally:
    conn.close()
