"""第六阶段夹具：test02 初始状态 + 种子（种植闭环 UI 测试）。"""
import sys

sys.path.insert(0, ".")
from test_fixtures import reset_test02_save  # noqa: E402

reset_test02_save(inventory=[{"item_id": "radish_seed", "count": 2}], gold=50)
print("OK: test02 已重置（radish_seed×2, gold=50, day=1, farm 出生点）")
