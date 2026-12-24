"""一次性迁移：为已存在的 saves 表补充 last_sleep_at 列（新库由 create_all 自动建列，无需执行）。"""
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
        cur.execute("SHOW COLUMNS FROM saves LIKE 'last_sleep_at'")
        if cur.fetchone():
            print("列 last_sleep_at 已存在，跳过")
        else:
            cur.execute("ALTER TABLE saves ADD COLUMN last_sleep_at FLOAT NULL")
            conn.commit()
            print("已添加列 last_sleep_at")
finally:
    conn.close()
