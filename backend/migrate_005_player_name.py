"""迁移 005：saves 表增加 player_name 字段（玩家名字，任务二）。运行一次。"""
import pymysql

from app.core.config import Config

conn = pymysql.connect(host=Config.DB_HOST, port=Config.DB_PORT,
                       user=Config.DB_USER, password=Config.DB_PASSWORD,
                       database=Config.DB_NAME, charset="utf8mb4")
try:
    with conn.cursor() as cur:
        cur.execute("""
            SELECT COUNT(*) FROM information_schema.COLUMNS
            WHERE TABLE_SCHEMA=%s AND TABLE_NAME='saves' AND COLUMN_NAME='player_name'
        """, (Config.DB_NAME,))
        if cur.fetchone()[0] == 0:
            cur.execute("ALTER TABLE saves ADD COLUMN player_name VARCHAR(32) NULL "
                        "DEFAULT NULL AFTER appearance")
            print("OK: 已添加 saves.player_name")
        else:
            print("SKIP: player_name 已存在")
        conn.commit()
finally:
    conn.close()
