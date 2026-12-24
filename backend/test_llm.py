"""LLM 连通性测试：验证 DeepSeek 对话模型配置可用（5A-2 前置检查）。"""
import sys

sys.path.insert(0, ".")
from openai import OpenAI  # noqa: E402

from app.core.config import Config  # noqa: E402

print("模型:", Config.LLM_MODEL)
print("BASE_URL:", Config.LLM_BASE_URL)
print("API_KEY:", (Config.LLM_API_KEY[:6] + "…" + Config.LLM_API_KEY[-4:])
      if len(Config.LLM_API_KEY) > 10 else "(未配置)")

if not (Config.LLM_API_KEY and Config.LLM_BASE_URL and Config.LLM_MODEL):
    print("FAIL: LLM 配置缺失")
    sys.exit(1)

client = OpenAI(api_key=Config.LLM_API_KEY, base_url=Config.LLM_BASE_URL, timeout=30)
try:
    resp = client.chat.completions.create(
        model=Config.LLM_MODEL,
        messages=[
            {"role": "system", "content": "你是望丰村村长老刘，说话简短热心。"},
            {"role": "user", "content": "用一句话介绍你自己。"},
        ],
        max_tokens=80, temperature=0.8,
    )
    print("返回模型:", resp.model)
    print("回复:", resp.choices[0].message.content)
    print("PASS: LLM 连通正常")
except Exception as e:
    print(f"FAIL: LLM 调用失败：{type(e).__name__}: {e}")
    sys.exit(1)
