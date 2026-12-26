"""A 组：认证接口（api.md 第 1 节）。"""
import jwt as pyjwt
import pytest
from datetime import datetime, timedelta, timezone

from conftest import _get, _post, BASE, new_user
from app.core.config import Config


def test_a1_register_ok():
    username, token = new_user()
    assert len(token) > 20


def test_a2_register_duplicate_409():
    username, _ = new_user()
    r = _post("/api/auth/register", username=username, password="qa123456")
    assert r.status_code == 409 and "detail" in r.json()


def test_a3_register_short_username_422():
    r = _post("/api/auth/register", username="a", password="qa123456")
    assert r.status_code == 422 and "detail" in r.json()


def test_a4_register_short_password_422():
    r = _post("/api/auth/register", username="m8_shortpwd", password="12345")
    assert r.status_code == 422 and "detail" in r.json()


def test_a5_login_ok():
    username, token = new_user()
    r = _post("/api/auth/login", username=username, password="qa123456")
    assert r.status_code == 200 and r.json().get("token")


def test_a6_login_wrong_password_401():
    username, _ = new_user()
    r = _post("/api/auth/login", username=username, password="wrong!")
    assert r.status_code == 401 and "detail" in r.json()


def test_a7_me_with_token():
    username, token = new_user()
    r = _get("/api/auth/me", token)
    assert r.status_code == 200 and r.json()["username"] == username


def test_a8_me_without_token_401():
    r = _get("/api/auth/me")
    assert r.status_code == 401 and "detail" in r.json()


def test_a9_forged_jwt_401():
    payload = {"sub": "1", "username": "m8_forged",
               "exp": datetime.now(timezone.utc) + timedelta(hours=1)}
    forged = pyjwt.encode(payload, "not-the-real-secret", algorithm="HS256")
    r = _get("/api/auth/me", forged)
    assert r.status_code == 401 and "detail" in r.json()


def test_a10_expired_jwt_401():
    payload = {"sub": "1", "username": "m8_expired",
               "exp": datetime.now(timezone.utc) - timedelta(hours=2)}
    expired = pyjwt.encode(payload, Config.JWT_SECRET, algorithm="HS256")
    r = _get("/api/auth/me", expired)
    assert r.status_code == 401 and "detail" in r.json()
