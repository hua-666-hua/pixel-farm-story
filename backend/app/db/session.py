from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from ..core.config import Config

engine = create_engine(Config.database_url(), pool_pre_ping=True)
SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
