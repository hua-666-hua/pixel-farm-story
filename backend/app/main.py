from contextlib import asynccontextmanager
from pathlib import Path

import mimetypes

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles

from .core.config import Config
from .db import models  # noqa: F401  确保模型注册到 Base
from .db.base import Base
from .db.session import engine
from .routers import auth, farm, favor, game, grove, health, npc, save, saves, shop, task, world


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


@app.middleware("http")
async def no_cache_frontend(request: Request, call_next):
    # 前端静态资源（html/js/css）强制协商缓存：改码后刷新页面即生效，
    # 避免 ES 模块被浏览器启发式缓存导致"改了没反应/新旧模块混跑"
    response = await call_next(request)
    path = request.url.path
    if not path.startswith("/api") and (
        path == "/" or path.endswith((".html", ".js", ".mjs", ".css"))
    ):
        response.headers["Cache-Control"] = "no-cache"
    return response


app.include_router(auth.router)
app.include_router(health.router)
app.include_router(save.router)
app.include_router(saves.router)
app.include_router(world.router)
app.include_router(farm.router)
app.include_router(game.router)
app.include_router(shop.router)
app.include_router(favor.router)
app.include_router(task.router)
app.include_router(npc.router)
app.include_router(grove.router)

# 托管前端静态资源（必须晚于路由注册，避免 / 前缀吞掉 /api/*）：
# 访问 http://localhost:8000/ 直接进游戏，前后端同源免 CORS；
# 5500 静态服务器开发方式仍可用（CORS 白名单保留）
_FRONTEND_DIR = Path(__file__).resolve().parent.parent.parent / "frontend"
if _FRONTEND_DIR.is_dir():
    # Windows 注册表可能把 .js 标成 text/plain，浏览器会拒绝 ES module，显式纠正
    mimetypes.add_type("text/javascript", ".js")
    mimetypes.add_type("text/javascript", ".mjs")
    mimetypes.add_type("text/css", ".css")
    app.mount("/", StaticFiles(directory=_FRONTEND_DIR, html=True), name="frontend")
