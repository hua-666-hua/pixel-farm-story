"""一次性迁移：saves.last_sleep_at 由 FLOAT 改为 DOUBLE（epoch 秒超出 FLOAT 精度，会造成误判）。"""
import sys

import pymysql

sys.path.insert(0, ".")
from app.core.config import Config  # noqa: E402

conn = pymysql.connect(
    host=Config.DB_HOST, port=Config.DB_PORT,
    user=Config.DB_USER, password=Config.DB_PASSWORD,
    database=Config.DB_NAME, charset="utf8mb4",
)
try:
    with conn.cursor() as cur:
        cur.execute("ALTER TABLE saves MODIFY last_sleep_at DOUBLE NULL")
        conn.commit()
        cur.execute("SHOW COLUMNS FROM saves LIKE 'last_sleep_at'")
        print("当前列定义:", cur.fetchone())
finally:
    conn.close()
