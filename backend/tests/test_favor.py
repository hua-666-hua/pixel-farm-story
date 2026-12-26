"""E 组：好感度（api.md 3.12 + M8 送礼规则）——偏好加成差异、每日限 1、等级阈值、里程碑。"""
from conftest import _get, _post, gift, grow_radishes, new_user, sleep_day


def _favor_one(token, npc_id):
    body = _get("/api/favor", token).json()
    return body["favor"][npc_id]


def test_e1_gift_preferred_vs_normal():
    """艾姨偏好萝卜 +8，皮爷非偏好 +3——同日不同 NPC 各限 1 次。"""
    _, token = new_user()
    assert grow_radishes(token, count=2) == 2
    r = gift(token, "ai_yi", "radish")
    assert r.status_code == 200
    assert _favor_one(token, "ai_yi")["points"] == 8
    r = gift(token, "pi_ye", "radish")
    assert r.status_code == 200
    assert _favor_one(token, "pi_ye")["points"] == 3


def test_e2_gift_daily_limit():
    _, token = new_user()
    assert grow_radishes(token, count=2) == 2
    assert gift(token, "ai_yi", "radish").status_code == 200
    r = gift(token, "ai_yi", "radish")  # 同一游戏日第二次（背包仍有萝卜，应为每日限 1）
    assert r.status_code == 409 and "detail" in r.json()


def test_e3_gift_item_not_in_inventory_409():
    _, token = new_user()
    r = gift(token, "ai_yi", "pumpkin")  # 背包无南瓜
    assert r.status_code == 409 and "detail" in r.json()


def test_e4_gift_invalid_npc_404():
    _, token = new_user()
    r = gift(token, "nobody", "radish")
    assert r.status_code == 404 and "detail" in r.json()


def test_e5_favor_levels_and_thresholds():
    """陌生 0-19 / 相识 20-49：好感 8 → 陌生，跨 20 → 相识 + 30 金里程碑。"""
    _, token = new_user()
    assert grow_radishes(token, count=4) == 4
    # 初始：全 0 → 陌生
    f = _favor_one(token, "ai_yi")
    assert f["points"] == 0 and f["level"] == 1 and f["level_name"] == "陌生"
    # 第 1 份：+8 仍陌生
    assert gift(token, "ai_yi", "radish").status_code == 200
    f = _favor_one(token, "ai_yi")
    assert f["points"] == 8 and f["level"] == 1 and f["level_name"] == "陌生"
    # 跨天解锁每日限 1
    sleep_day(token)
    assert gift(token, "ai_yi", "radish").status_code == 200  # 16
    sleep_day(token)
    r = gift(token, "ai_yi", "radish")  # 24 ≥ 20 → 相识
    assert r.status_code == 200
    body = r.json()
    actions = body.get("actions", [])
    assert any(a.get("type") == "milestone" for a in actions), f"缺少里程碑: {actions}"
    f = _favor_one(token, "ai_yi")
    assert f["points"] == 24 and f["level"] == 2 and f["level_name"] == "相识"
    # 里程碑金币落库：50 + 30 = 80
    assert _get("/api/save", token).json()["gold"] == 80
