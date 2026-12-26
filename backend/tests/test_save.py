"""B 组：存档接口（api.md 第 2 节）——初始态、客户端字段写入、服务端字段忽略、幂等。"""
from conftest import _get, _put_save, new_user


def test_b1_initial_save_state():
    _, token = new_user()
    save = _get("/api/save", token).json()
    assert save["gold"] == 50
    assert save["day"] == 1 and save["period"] == "day"
    assert save["inventory"] == [{"item_id": "radish_seed", "count": 10}]
    assert all(v == 0 for v in save["favor"].values())
    assert save["maps"]["farm"]["tiles"] == []          # 稀疏存储：全 locked 不落行
    assert save["tool_levels"] == {"hoe": 1, "can": 1}
    assert save["tool_index"] == 0 and save["player_name"] == "新农夫"


def test_b2_put_client_fields():
    _, token = new_user()
    r = _put_save(token, player_pos={"map": "village", "x": 123, "y": 456},
                  player_name="验收员", tutorial_done=True, tool_index=9,
                  appearance="long")
    assert r.status_code == 200 and r.json()["saved"] is True
    save = _get("/api/save", token).json()
    assert save["player_pos"] == {"map": "village", "x": 123, "y": 456}
    assert save["player_name"] == "验收员"
    assert save["tutorial_done"] is True and save["tool_index"] == 9
    assert save["appearance"] == "long"


def test_b3_put_ignores_server_fields():
    """篡改服务端字段（金币/背包/好感）必须被忽略。"""
    _, token = new_user()
    _put_save(token, gold=-99999, inventory=[{"item_id": "radish", "count": 999}],
              favor={"lao_liu": 500}, day=999)
    save = _get("/api/save", token).json()
    assert save["gold"] == 50
    assert save["inventory"] == [{"item_id": "radish_seed", "count": 10}]
    assert save["favor"]["lao_liu"] == 0 and save["day"] == 1


def test_b4_put_idempotent_overwrite():
    _, token = new_user()
    for _ in range(3):
        r = _put_save(token, player_pos={"map": "farm", "x": 100, "y": 200})
        assert r.status_code == 200
    save = _get("/api/save", token).json()
    assert save["player_pos"] == {"map": "farm", "x": 100, "y": 200}


def test_b5_put_bad_map_422():
    _, token = new_user()
    r = _put_save(token, player_pos={"map": "moon", "x": 1, "y": 1})
    assert r.status_code == 422 and "detail" in r.json()


def test_b6_put_nonint_coord_422():
    _, token = new_user()
    r = _put_save(token, player_pos={"map": "farm", "x": "abc", "y": 1})
    assert r.status_code == 422 and "detail" in r.json()


def test_b7_put_negative_coord_passthrough():
    """负坐标服务端按整数接受（越界钳制由前端负责）——记录实际契约。"""
    _, token = new_user()
    r = _put_save(token, player_pos={"map": "farm", "x": -100, "y": -100})
    assert r.status_code == 200


def test_b8_put_tool_index_out_of_range_422():
    _, token = new_user()
    assert _put_save(token, tool_index=-1).status_code == 422
    assert _put_save(token, tool_index=99).status_code == 422
    assert _put_save(token, tool_index="abc").status_code == 422


def test_b9_put_player_name_rules():
    _, token = new_user()
    assert _put_save(token, player_name="").status_code == 200        # 空串按未提供
    assert _put_save(token, player_name="   ").status_code == 200
    assert _put_save(token, player_name="超长名字超长名字超长").status_code == 422  # 9 字
    assert _put_save(token, player_name=123).status_code == 422


def test_b10_put_requires_auth_401():
    r = _put_save(None, player_pos={"map": "farm", "x": 1, "y": 1})
    assert r.status_code == 401 and "detail" in r.json()
