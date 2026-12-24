from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from ..core.deps import get_current_user
from ..core.security import create_token
from ..db.models import User
from ..db.session import get_db
from ..services import auth_service

router = APIRouter(prefix="/api/auth", tags=["认证"])


class AuthRequest(BaseModel):
    username: str
    password: str


def _auth_response(user: User) -> dict:
    return {
        "token": create_token(user.id, user.username),
        "user": {"id": user.id, "username": user.username},
    }


@router.post("/register")
def register(body: AuthRequest, db: Session = Depends(get_db)):
    try:
        user = auth_service.register_user(db, body.username, body.password)
    except ValueError as e:  # M17 规则不满足
        raise HTTPException(status_code=422, detail=str(e))
    except FileExistsError as e:  # 业务冲突
        raise HTTPException(status_code=409, detail=str(e))
    return _auth_response(user)


@router.post("/login")
def login(body: AuthRequest, db: Session = Depends(get_db)):
    try:
        user = auth_service.login_user(db, body.username, body.password)
    except PermissionError as e:
        raise HTTPException(status_code=401, detail=str(e))
    return _auth_response(user)


@router.get("/me")
def me(current_user: dict = Depends(get_current_user)):
    return current_user
