from openai import OpenAI
from sqlalchemy.orm import Session

from ..core.config import Config
from ..db.models import ChatSession
from .save_service import load_world_config

# M13：LLM 失败/超时的固定台词，无任何状态副作用
FALLBACK_LINES = {
    "pi_ye": "（皮爷忙着整理货架）……哎哟，这会儿店里事儿多，改日再聊！",
    "lao_liu": "（老刘放下手里的告示）……村里这会儿忙，回头再细说。",
    "ke_lin": "（克林敲了敲铁砧）……嗯。炉子离不开人，先这样。",
    "ai_yi": "（艾姨慢慢直起腰）……哎，奶奶这会儿手上活儿没停，回头花园里慢慢聊。",
}

# M12：保留最近 6 轮（12 条消息）
MAX_HISTORY_MESSAGES = 12


def get_or_create_session(db: Session, user_id: int, npc_id: str) -> ChatSession:
    session = (db.query(ChatSession)
               .filter(ChatSession.user_id == user_id, ChatSession.npc_id == npc_id)
               .first())
    if session is None:
        session = ChatSession(user_id=user_id, npc_id=npc_id)
        db.add(session)
        db.commit()
        db.refresh(session)
    return session


def _farm_summary(save) -> dict:
    tilled = mature = 0
    crop_counts: dict = {}
    for tile in save.maps.get("farm", {}).get("tiles", []):
        if tile.get("state") == "tilled":
            tilled += 1
        if "crop" in tile:
            crop_counts[tile["crop"]] = crop_counts.get(tile["crop"], 0) + 1
        if tile.get("mature"):
            mature += 1
    return {"tilled": tilled, "mature": mature, "crop_counts": crop_counts}


def _level_of(cfg: dict, points: int) -> dict:
    level, name = 1, "陌生"
    for lv in cfg["favor_levels"]:
        if points >= lv["threshold"]:
            level, name = lv["level"], lv["name"]
    return {"level": level, "level_name": name}


def _build_system_prompt(cfg: dict, npc: dict, save) -> str:
    farm = _farm_summary(save)
    crops = "、".join(f"{k}×{v}" for k, v in farm["crop_counts"].items()) or "暂无"
    inventory = ("、" .join(f"{i['item_id']}×{i['count']}" for i in save.inventory)
                 or "空")
    seed_prices = "；".join(f"{c['name']}种子{c['seed_price']}金币"
                           for c in cfg["crops"])
    sell_prices = "；".join(f"{c['name']}{c['sell_price']}金币"
                           for c in cfg["crops"])
    points = save.favor.get(npc["npc_id"], 0)
    return (
        f"你是望丰村的村民「{npc['name']}」，身份是{npc['role']}。人物速写：{npc.get('persona', '')}\n"
        f"\n游戏当前状态（供你自然引用，不要罗列报数）：\n"
        f"- 今天是第 {save.day} 天，时段：{'白天' if save.period == 'day' else '夜晚'}\n"
        f"- 玩家金币：{save.gold}\n"
        f"- 玩家与你的好感度：{points}\n"
        f"- 玩家农场概况：已开垦 {farm['tilled']} 块地（种植中 {sum(farm['crop_counts'].values())} 块：{crops}），"
        f"已成熟待收 {farm['mature']} 块\n"
        f"- 玩家背包物品汇总：{inventory}\n"
        f"\n商店统一价格（谈论价格时必须与此一致，单位金币）：\n"
        f"- 种子售价：{seed_prices}\n"
        f"- 农产品收购价：{sell_prices}\n"
        f"\n要求：\n"
        f"1. 始终以 {npc['name']} 的身份、性格和口吻说话，口语化、简短，每次不超过三句话。\n"
        f"2. 只谈论望丰村的世界观和当前游戏状态；资料里没有的事情不要编造，可以说\"不太清楚\"。\n"
        f"3. 不要提及你是 AI 或程序，不要跳出游戏世界。\n"
        f"4. 需要查询农场数据时，直接引用上方\"游戏当前状态\"中的信息即可。"
    )


def _trim_history(history: list) -> list:
    """M12：保留最近 6 轮，从头部成对丢弃。"""
    while len(history) > MAX_HISTORY_MESSAGES:
        history = history[2:]
    return history


def chat(db: Session, save, session: ChatSession, npc: dict, user_message: str) -> dict:
    cfg = load_world_config()

    messages = [{"role": "system", "content": _build_system_prompt(cfg, npc, save)}]
    # M12：把本轮提问计入历史后成对裁剪，发送总数稳定为 13 条（系统指令 + 最近 6 轮）
    history = _trim_history(list(session.messages)
                            + [{"role": "user", "content": user_message}])
    for m in history:
        messages.append({"role": m["role"], "content": m["content"]})

    # 每次请求前打印本次完整消息列表（调试用）
    print(f"[NPC对话] user={save.user_id} npc={npc['npc_id']} 本次消息数={len(messages)}",
          flush=True)
    for m in messages:
        print(f"  [{m['role']}] {m['content'][:50].replace(chr(10), ' ')}", flush=True)

    reply, fallback = "", False
    try:
        if not (Config.LLM_API_KEY and Config.LLM_BASE_URL and Config.LLM_MODEL):
            raise RuntimeError("LLM 配置缺失（.env 中 LLM_API_KEY/LLM_BASE_URL/LLM_MODEL）")
        client = OpenAI(api_key=Config.LLM_API_KEY,
                        base_url=Config.LLM_BASE_URL, timeout=30)
        resp = client.chat.completions.create(
            model=Config.LLM_MODEL, messages=messages,
            temperature=0.8, max_tokens=300,
        )
        reply = (resp.choices[0].message.content or "").strip()
        if not reply:
            raise RuntimeError("LLM 返回空回复")
    except Exception as e:  # M13 降级
        fallback = True
        reply = FALLBACK_LINES.get(npc["npc_id"], "……嗯，回头再聊。")
        print(f"[NPC对话] LLM 调用失败，已降级固定台词：{type(e).__name__}: {e}",
              flush=True)

    if not fallback:
        # M13：降级时无任何状态副作用，仅成功对话才写入会话历史
        history = _trim_history(history + [{"role": "assistant", "content": reply}])
        session.messages = history  # 重新赋值触发变更检测
        db.commit()

    return {
        "reply": reply,
        "fallback": fallback,
        "favor": {"points": save.favor.get(npc["npc_id"], 0), "delta": 0,
                  **_level_of(cfg, save.favor.get(npc["npc_id"], 0))},
        "actions": [],  # 5A 基础版：工具调用在 5B 实现
    }
