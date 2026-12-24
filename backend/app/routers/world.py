from fastapi import APIRouter

from ..services.save_service import load_world_config

router = APIRouter(prefix="/api/world", tags=["世界配置"])


@router.get("/config")
def world_config():
    # 公共数据，无需登录
    return load_world_config()
