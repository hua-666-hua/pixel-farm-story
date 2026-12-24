"""世界观知识库建库脚本：village_lore.md 按二级标题分片 → 智谱 embedding-3 向量化 → ChromaDB 持久化。

用法：cd backend && .venv/Scripts/python.exe build_knowledge_base.py
重复运行时先清空本集合再入库。
"""
import os
import re
import sys

sys.path.insert(0, ".")
from app.services import knowledge_service  # noqa: E402

LORE_PATH = os.path.join("data", "lore", "village_lore.md")

with open(LORE_PATH, "r", encoding="utf-8") as f:
    text = f.read()

# 按二级标题（## ）分片，标题保留作为来源元数据
parts = re.split(r"(?m)^## ", text)
chunks = []
for part in parts[1:]:
    title, _, body = part.partition("\n")
    body = body.strip()
    if body:
        chunks.append({
            "id": f"lore_{len(chunks) + 1}",
            "text": f"【{title}】\n{body}",
            "source": title.strip(),
        })

if not chunks:
    print("FAIL: 未解析到任何分片，请检查 village_lore.md 的二级标题格式")
    sys.exit(1)

knowledge_service.reset_collection()
dim = knowledge_service.add_chunks(chunks)

print(f"片段总数: {len(chunks)}")
print("来源标题:", " / ".join(c["source"] for c in chunks))
print(f"向量维度: {dim}")
print(f"存储目录: {knowledge_service.CHROMA_PATH}")
print("PASS: 知识库构建完成")
