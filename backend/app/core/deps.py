from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from . import security

_bearer = HTTPBearer(auto_error=False)


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(_bearer),
) -> dict:
    """从 Authorization: Bearer <token> 解析当前用户，失败统一 401。"""
    if credentials is None:
        raise HTTPException(status_code=401, detail="未登录")
    payload = security.decode_token(credentials.credentials)
    if payload is None:
        raise HTTPException(status_code=401, detail="登录已过期，请重新登录")
    return {"id": int(payload["sub"]), "username": payload["username"]}
