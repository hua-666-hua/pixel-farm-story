"""F 组：统一错误结构 + 树林边界（401/404/409/422 均返回 {detail}）。"""
from conftest import _get, _post, _put_save, new_user


def test_f1_save_without_token_401():
    r = _get("/api/save")
    assert r.status_code == 401 and "detail" in r.json()


def test_f2_shop_without_token_401():
    r = _post("/api/shop/buy", item_id="radish_seed", count=1)
    assert r.status_code == 401 and "detail" in r.json()


def test_f3_unknown_task_404():
    _, token = new_user()
    r = _post("/api/tasks/t_nope/deliver", token)
    assert r.status_code == 404 and "detail" in r.json()


def test_f4_shop_unknown_item_404():
    _, token = new_user()
    r = _post("/api/shop/buy", token, item_id="nope", count=1)
    assert r.status_code == 404 and "detail" in r.json()


def test_f5_tool_index_422():
    _, token = new_user()
    r = _put_save(token, tool_index=50)
    assert r.status_code == 422 and "detail" in r.json()


def test_f6_npc_chat_invalid_npc_404():
    _, token = new_user()
    r = _post("/api/npc/chat", token, npc_id="villain", message="你好")
    assert r.status_code == 404 and "detail" in r.json()


def test_f7_npc_chat_empty_message_422():
    _, token = new_user()
    r = _post("/api/npc/chat", token, npc_id="lao_liu", message="")
    assert r.status_code == 422 and "detail" in r.json()


def test_f8_farm_till_out_of_area_409():
    _, token = new_user()
    r = _post("/api/farm/till", token, map="farm", x=99, y=99)  # 农田区外
    assert r.status_code == 409 and "detail" in r.json()


def test_f9_farm_till_wrong_map_409():
    _, token = new_user()
    r = _post("/api/farm/till", token, map="village", x=3, y=4)
    assert r.status_code == 409 and "detail" in r.json()


def test_f10_grove_plant_outside_area_409():
    _, token = new_user()
    r = _post("/api/grove/plant", token, x=0, y=0, item_id="tree_seed_maple")
    assert r.status_code == 409 and "detail" in r.json()


def test_f11_grove_pickup_bad_id_409():
    _, token = new_user()
    r = _post("/api/grove/pickup", token, kind="forage", id=999999)
    assert r.status_code == 409 and "detail" in r.json()


def test_f12_grove_pickup_bad_kind_422():
    _, token = new_user()
    r = _post("/api/grove/pickup", token, kind="treasure", id=1)
    assert r.status_code == 422 and "detail" in r.json()


def test_f13_grove_state_in_initial_save():
    """新档应自动生成树林与农场装饰（旧档兼容同路径）。"""
    _, token = new_user()
    save = _get("/api/save", token).json()
    assert "grove" in save["maps"] and len(save["maps"]["grove"]["trees"]) > 0
    assert "farm_deco" in save["maps"] and "village_deco" in save["maps"]
