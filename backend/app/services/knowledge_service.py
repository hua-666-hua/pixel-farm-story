"""世界观语料向量库（Chroma 本地持久化 + 智谱 embedding-3）。"""
import os

import chromadb
from openai import OpenAI

from ..core.config import Config

# services/ → app/ → backend/
_BACKEND_DIR = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
CHROMA_PATH = os.path.join(_BACKEND_DIR, "data", "chroma")
COLLECTION = "village_lore"

_client = None


def _get_client():
    global _client
    if _client is None:
        _client = chromadb.PersistentClient(path=CHROMA_PATH)
    return _client


def _get_collection():
    return _get_client().get_or_create_collection(COLLECTION)


def embed_texts(texts: list[str]) -> list[list[float]]:
    if not (Config.EMBEDDING_API_KEY and Config.EMBEDDING_BASE_URL
            and Config.EMBEDDING_MODEL):
        raise RuntimeError("嵌入配置缺失（.env 中 EMBEDDING_API_KEY/EMBEDDING_BASE_URL/EMBEDDING_MODEL）")
    client = OpenAI(api_key=Config.EMBEDDING_API_KEY,
                    base_url=Config.EMBEDDING_BASE_URL, timeout=60)
    resp = client.embeddings.create(model=Config.EMBEDDING_MODEL, input=texts)
    return [item.embedding for item in resp.data]


def reset_collection() -> None:
    """重复建库前清空集合。"""
    client = _get_client()
    try:
        client.delete_collection(COLLECTION)
    except Exception:
        pass  # 集合不存在
    client.get_or_create_collection(COLLECTION)


def add_chunks(chunks: list[dict]) -> int:
    """chunks: [{"id", "text", "source"}]，入库并返回向量维度。"""
    col = _get_collection()
    embeddings = embed_texts([c["text"] for c in chunks])
    col.add(
        ids=[c["id"] for c in chunks],
        documents=[c["text"] for c in chunks],
        metadatas=[{"source": c["source"]} for c in chunks],
        embeddings=embeddings,
    )
    return len(embeddings[0])


def search_lore(query: str, k: int = 3) -> list[tuple[str, str]]:
    """返回最相关 k 片 [(文本, 来源标题)]；空库返回空列表。"""
    col = _get_collection()
    if col.count() == 0:
        return []
    embedding = embed_texts([query])[0]
    res = col.query(query_embeddings=[embedding], n_results=k)
    docs = res["documents"][0]
    metas = res["metadatas"][0]
    return [(doc, meta.get("source", "")) for doc, meta in zip(docs, metas)]
