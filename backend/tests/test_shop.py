"""C 组：商店接口（api.md 3.1/3.2）——买卖闭环、非法输入、价格与 game_config.json 一致。"""
import json
from pathlib import Path

from conftest import _get, _post, grow_radishes, new_user

CONFIG = json.loads(
    (Path(__file__).resolve().parent.parent / "config" / "game_config.json")
    .read_text(encoding="utf-8"))


def _inv(save, item_id):
    for it in save["inventory"]:
        if it["item_id"] == item_id:
            return it["count"]
    return 0


def test_c0_config_prices_consistent():
    """/api/world/config 的价格必须与 game_config.json 一致。"""
    cfg = _get("/api/world/config").json()
    assert cfg["crops"] == CONFIG["crops"]
    assert cfg["tool_upgrade"] == CONFIG["tool_upgrade"]
    assert cfg["favor_levels"] == CONFIG["favor_levels"]
    assert cfg["tasks"] == CONFIG["tasks"]


def test_c1_buy_ok_deducts_gold():
    _, token = new_user()
    r = _post("/api/shop/buy", token, item_id="radish_seed", count=3)
    assert r.status_code == 200
    body = r.json()
    assert body["gold"] == 50 - 10 * 3
    assert _inv({"inventory": body["inventory"]}, "radish_seed") == 13


def test_c2_buy_insufficient_gold_409():
    _, token = new_user()
    assert _post("/api/shop/buy", token, item_id="pumpkin_seed", count=1).status_code == 200  # 恰好 50 金
    r = _post("/api/shop/buy", token, item_id="pumpkin_seed", count=1)  # 金币已耗尽
    assert r.status_code == 409 and "detail" in r.json()


def test_c3_buy_invalid_count_422():
    _, token = new_user()
    assert _post("/api/shop/buy", token, item_id="radish_seed", count=0).status_code == 422
    assert _post("/api/shop/buy", token, item_id="radish_seed", count=-1).status_code == 422


def test_c4_buy_unknown_item_404():
    _, token = new_user()
    r = _post("/api/shop/buy", token, item_id="magic_bean", count=1)
    assert r.status_code == 404 and "detail" in r.json()


def test_c5_buy_non_purchasable_409():
    _, token = new_user()
    r = _post("/api/shop/buy", token, item_id="radish", count=1)  # 农产品不可买
    assert r.status_code == 409 and "detail" in r.json()


def test_c6_sell_ok_adds_gold():
    _, token = new_user()
    assert grow_radishes(token, count=2) == 2
    r = _post("/api/shop/sell", token, item_id="radish", count=1)
    assert r.status_code == 200
    assert r.json()["gold"] == 50 + 25  # 用初始种子种植无开销，卖 1 萝卜 +25


def test_c7_sell_insufficient_stock_409():
    _, token = new_user()
    assert grow_radishes(token, count=2) == 2
    r = _post("/api/shop/sell", token, item_id="radish", count=3)
    assert r.status_code == 409 and "detail" in r.json()


def test_c8_sell_seed_rejected_409():
    _, token = new_user()
    r = _post("/api/shop/sell", token, item_id="radish_seed", count=1)
    assert r.status_code == 409 and "detail" in r.json()


def test_c9_sell_unknown_item_404():
    _, token = new_user()
    r = _post("/api/shop/sell", token, item_id="golden_egg", count=1)
    assert r.status_code == 404 and "detail" in r.json()


def test_c10_sell_invalid_count_422():
    _, token = new_user()
    assert _post("/api/shop/sell", token, item_id="radish", count=0).status_code == 422
