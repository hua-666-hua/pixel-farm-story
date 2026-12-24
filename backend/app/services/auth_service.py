from sqlalchemy.orm import Session

from ..core import security
from ..db.models import User

# M17：用户名 ≥2 字符且唯一，密码 ≥6 位
USERNAME_MIN_LEN = 2
PASSWORD_MIN_LEN = 6


def register_user(db: Session, username: str, password: str) -> User:
    username = username.strip()
    if len(username) < USERNAME_MIN_LEN:
        raise ValueError("用户名至少 2 个字符")
    if len(password) < PASSWORD_MIN_LEN:
        raise ValueError("密码至少 6 位")
    if db.query(User).filter(User.username == username).first():
        raise FileExistsError("用户名已存在")
    user = User(username=username, password_hash=security.hash_password(password))
    db.add(user)
    db.commit()
    db.refresh(user)
    return user


def login_user(db: Session, username: str, password: str) -> User:
    user = db.query(User).filter(User.username == username.strip()).first()
    if user is None or not security.verify_password(password, user.password_hash):
        raise PermissionError("用户名或密码错误")
    return user
