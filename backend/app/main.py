from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from .core.config import Config
from .db import models  # noqa: F401  确保模型注册到 Base
from .db.base import Base
from .db.session import engine
from .routers import auth, farm, game, grove, health, npc, save, saves, shop, task, world


@asynccontextmanager
async def lifespan(_: FastAPI):
    # 启动校验：JWT_SECRET 为空会导致 token 不安全，且更换密钥后旧 token 全部失效
    if not Config.JWT_SECRET:
        print("[启动警告] JWT_SECRET 未配置：请在 backend/.env 中设置非空 JWT_SECRET，"
              "否则签发的 token 不安全，更换密钥后旧 token 将全部失效（登录已过期）")
    # 启动时自动建表；数据库不可用时不阻塞启动，由 /api/health 暴露状态
    try:
        Base.metadata.create_all(bind=engine)
    except Exception as e:
        print(f"[启动警告] 数据库建表失败（服务仍可启动）：{e}")
    yield


app = FastAPI(title="像素农场 API", lifespan=lifespan)

# 开发环境 CORS：允许本地静态服务器（5500）跨域访问 API
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://127.0.0.1:5500",
        "http://localhost:5500",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(RequestValidationError)
async def validation_error_handler(_: Request, exc: RequestValidationError):
    # 统一错误结构为 {"detail": "..."}，覆盖 FastAPI 默认的 422 数组结构
    msgs = []
    for err in exc.errors():
        field = ".".join(str(loc) for loc in err["loc"][1:])
        msgs.append(f"{field}: {err['msg']}")
    return JSONResponse(status_code=422, content={"detail": "参数非法：" + "; ".join(msgs)})


app.include_router(auth.router)
app.include_router(health.router)
app.include_router(save.router)
app.include_router(saves.router)
app.include_router(world.router)
app.include_router(farm.router)
app.include_router(game.router)
app.include_router(shop.router)
app.include_router(task.router)
app.include_router(npc.router)
app.include_router(grove.router)
