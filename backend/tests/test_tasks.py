"""D 组：任务接口（api.md 3.8~3.10）——列表/接取/交付/重复拒绝/奖励正确。"""
from conftest import _get, _post, grow_radishes, new_user


def _task(save_tasks_dir, task_id):
    for t in save_tasks_dir["tasks"]:
        if t["task_id"] == task_id:
            return t
    return None


def test_d1_task_list():
    _, token = new_user()
    r = _get("/api/tasks", token)
    assert r.status_code == 200
    tasks = r.json()["tasks"]
    ids = {t["task_id"] for t in tasks}
    assert {"t_newbie_radish", "t_potato_stock", "t_tomato_dinner",
            "t_pumpkin_gift"} <= ids
    assert all(t["status"] == "offered" for t in tasks)


def test_d2_accept_ok():
    _, token = new_user()
    r = _post("/api/tasks/t_newbie_radish/accept", token)
    assert r.status_code == 200 and r.json()["status"] == "active"
    t = _task(_get("/api/tasks", token).json(), "t_newbie_radish")
    assert t["status"] == "active"


def test_d3_accept_duplicate_409():
    _, token = new_user()
    assert _post("/api/tasks/t_newbie_radish/accept", token).status_code == 200
    r = _post("/api/tasks/t_newbie_radish/accept", token)
    assert r.status_code == 409 and "detail" in r.json()


def test_d4_accept_unknown_404():
    _, token = new_user()
    r = _post("/api/tasks/t_nope/accept", token)
    assert r.status_code == 404 and "detail" in r.json()


def test_d5_deliver_insufficient_items_409():
    _, token = new_user()
    assert _post("/api/tasks/t_newbie_radish/accept", token).status_code == 200
    r = _post("/api/tasks/t_newbie_radish/deliver", token)  # 背包 0 萝卜
    assert r.status_code == 409 and "detail" in r.json()


def test_d6_deliver_reward_gold_and_favor():
    _, token = new_user()
    assert grow_radishes(token, count=5) == 5
    assert _post("/api/tasks/t_newbie_radish/accept", token).status_code == 200
    r = _post("/api/tasks/t_newbie_radish/deliver", token)
    assert r.status_code == 200
    body = r.json()
    assert body["task"]["status"] == "completed"
    assert body["gold"] == 50 + 60  # 用初始种子种植无购种开销，任务奖 60 金
    assert body["favor"]["lao_liu"] == 10
    t = _task(_get("/api/tasks", token).json(), "t_newbie_radish")
    assert t["status"] == "completed"


def test_d7_deliver_duplicate_409():
    _, token = new_user()
    assert grow_radishes(token, count=5) == 5
    assert _post("/api/tasks/t_newbie_radish/accept", token).status_code == 200
    assert _post("/api/tasks/t_newbie_radish/deliver", token).status_code == 200
    r = _post("/api/tasks/t_newbie_radish/deliver", token)
    assert r.status_code == 409 and "detail" in r.json()


def test_d8_deliver_not_accepted_409():
    _, token = new_user()
    assert grow_radishes(token, count=5) == 5
    r = _post("/api/tasks/t_newbie_radish/deliver", token)
    assert r.status_code == 409 and "detail" in r.json()
