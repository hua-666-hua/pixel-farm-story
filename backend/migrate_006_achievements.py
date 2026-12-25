"""迁移 006：saves 表增加 achievements 字段（成就系统，任务三）。运行一次。"""
import pymysql

from app.core.config import Config

conn = pymysql.connect(host=Config.DB_HOST, port=Config.DB_PORT,
                       user=Config.DB_USER, password=Config.DB_PASSWORD,
                       database=Config.DB_NAME, charset="utf8mb4")
try:
    with conn.cursor() as cur:
        cur.execute("""
            SELECT COUNT(*) FROM information_schema.COLUMNS
            WHERE TABLE_SCHEMA=%s AND TABLE_NAME='saves' AND COLUMN_NAME='achievements'
        """, (Config.DB_NAME,))
        if cur.fetchone()[0] == 0:
            cur.execute("ALTER TABLE saves ADD COLUMN achievements JSON NOT NULL "
                        "AFTER tasks")
            print("OK: 已添加 saves.achievements")
        else:
            print("SKIP: achievements 已存在")
        conn.commit()
finally:
    conn.close()
