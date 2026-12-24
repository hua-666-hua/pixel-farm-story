"""迁移 003：saves 表增加 player2_pos 字段（双人数据预留）。运行一次。"""
import pymysql

from app.core.config import Config

conn = pymysql.connect(host=Config.DB_HOST, port=Config.DB_PORT,
                       user=Config.DB_USER, password=Config.DB_PASSWORD,
                       database=Config.DB_NAME, charset="utf8mb4")
try:
    with conn.cursor() as cur:
        cur.execute("""
            SELECT COUNT(*) FROM information_schema.COLUMNS
            WHERE TABLE_SCHEMA=%s AND TABLE_NAME='saves' AND COLUMN_NAME='player2_pos'
        """, (Config.DB_NAME,))
        if cur.fetchone()[0] == 0:
            cur.execute("ALTER TABLE saves ADD COLUMN player2_pos JSON NULL "
                        "AFTER tutorial_done")
            print("OK: 已添加 saves.player2_pos")
        else:
            print("SKIP: player2_pos 已存在")
        conn.commit()
finally:
    conn.close()
