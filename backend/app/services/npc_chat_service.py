import copy
import json
import re

from fastapi import HTTPException
from openai import OpenAI
from sqlalchemy.orm import Session

from ..core.config import Config
from ..db.models import ChatSession
from . import achievements_service, memory_service, task_service
from .knowledge_service import search_lore
from .save_service import load_world_config

# M13：LLM 失败/超时的固定台词，无任何状态副作用
FALLBACK_LINES = {
    "pi_ye": "（皮爷忙着整理货架）……哎哟，这会儿店里事儿多，改日再聊！",
    "lao_liu": "（老刘放下手里的告示）……村里这会儿忙，回头再细说。",
    "ke_lin": "（克林敲了敲铁砧）……嗯。炉子离不开人，先这样。",
    "ai_yi": "（艾姨慢慢直起腰）……哎，奶奶这会儿手上活儿没停，回头花园里慢慢聊。",
    "lily": "（莉莉抱着花盆笑）……哎呀，花园里这会儿浇着水呢，回头聊呀！",
    "shen_qing": "（沈青望着水面）……鱼还没咬钩。……先这样，回头聊。",
}

# M12：保留最近 6 轮（12 条消息）
MAX_HISTORY_MESSAGES = 12
# ReAct 最多两轮工具调用
MAX_TOOL_ROUNDS = 2

TOOLS = [
    {"type": "function", "function": {
        "name": "query_farm_state",
        "description": "查询玩家的农场概况（开垦/种植/成熟）与金币、背包汇总",
        "parameters": {"type": "object", "properties": {}, "required": []},
    }},
    {"type": "function", "function": {
        "name": "search_village_lore",
        "description": "检索望丰村世界观资料（村庄历史、节日风俗、地理、其他村民背景、作物知识）。"
                       "当玩家问及节日、历史、其他村民的背景故事、作物知识等世界观内容时必须调用；"
                       "资料里没有的答案不要编造。",
        "parameters": {"type": "object",
                       "properties": {"query": {"type": "string", "description": "检索关键词"}},
                       "required": ["query"]},
    }},
    {"type": "function", "function": {
        "name": "give_gift",
        "description": "玩家在对话中当面把某件可送礼物品送给你时调用（农产品如 radish/potato；"
                       "采集物如 sunflower/wood/stone/ore。树种子 tree_seed_* 不可作为礼物）"
                       "好感度由系统按偏好表确定，你只负责回应",
        "parameters": {"type": "object",
                       "properties": {"item_id": {"type": "string", "description": "赠送的物品ID，如 radish"}},
                       "required": ["item_id"]},
    }},
    {"type": "function", "function": {
        "name": "accept_task",
        "description": "玩家在对话中答应接下任务时调用，把任务标记为进行中",
        "parameters": {"type": "object",
                       "properties": {"task_id": {"type": "string", "description": "任务ID，如 t_potato_stock"}},
                       "required": ["task_id"]},
    }},
    {"type": "function", "function": {
        "name": "save_player_memory",
        "description": "当玩家明确表达个人偏好或目标（如最喜欢的作物、想攒钱升级的工具）并经你确认时调用，"
                       "把它记成长期记忆。category 固定为：偏好/目标/其他。",
        "parameters": {"type": "object",
                       "properties": {
                           "category": {"type": "string", "enum": ["偏好", "目标", "其他"]},
                           "content": {"type": "string", "description": "要记住的内容，一句话"},
                       },
                       "required": ["category", "content"]},
    }},
    {"type": "function", "function": {
        "name": "confess_love",
        "description": "玩家向你告白（表达爱意、想成为恋人）时必须调用，由系统校验好感是否达到挚友。"
                       "未达标：你会收到失败结果，必须委婉真诚地拒绝，不要答应、不要贬低对方；"
                       "达标：你们成为恋人，请真诚地接受玩家心意。已是恋人时调用会返回提示。",
        "parameters": {"type": "object", "properties": {}, "required": []},
    }},
]


def get_or_create_session(db: Session, user_id: int, npc_id: str,
                          slot: int = 1) -> ChatSession:
    session = (db.query(ChatSession)
               .filter(ChatSession.user_id == user_id, ChatSession.npc_id == npc_id,
                       ChatSession.slot == slot)
               .first())
    if session is None:
        session = ChatSession(user_id=user_id, npc_id=npc_id, slot=slot)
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


def cfg_npcs_name(cfg: dict, npc_id: str) -> str:
    n = next((n for n in cfg["npcs"] if n["npc_id"] == npc_id), None)
    return n["name"] if n else npc_id


def _build_system_prompt(cfg: dict, npc: dict, save, memories: list) -> str:
    farm = _farm_summary(save)
    crops = "、".join(f"{k}×{v}" for k, v in farm["crop_counts"].items()) or "暂无"
    inventory = ("、".join(f"{i['item_id']}×{i['count']}" for i in save.inventory)
                 or "空")
    seed_prices = "；".join(f"{c['name']}种子{c['seed_price']}金币" for c in cfg["crops"])
    sell_prices = "；".join(f"{c['name']}{c['sell_price']}金币" for c in cfg["crops"])
    points = save.favor.get(npc["npc_id"], 0)
    # 任务二：玩家外观注入（按 appearance 换算），称呼自然贴合，不新增工具
    look = "长发姑娘" if (getattr(save, "appearance", "short") or "short") == "long" else "短发少年"
    # 任务二：玩家名字注入，与外观/季节/恋人注入在同一系统提示组装处
    player_name = getattr(save, "player_name", None) or "新农夫"
    # 任务三：当前季节由天数换算（纯展示层语境，玩法不受季节限制）
    season_cfg = cfg.get("season") or {}
    season_names = season_cfg.get("names") or ["春", "夏", "秋", "冬"]
    days_per_season = season_cfg.get("days_per_season") or 7
    season = season_names[(max(save.day, 1) - 1) // days_per_season % len(season_names)]
    states = {t["task_id"]: t["status"] for t in save.tasks}
    offered = [t for t in cfg["tasks"] if states.get(t["task_id"], "offered") == "offered"]
    task_lines = "\n".join(
        f"- {t['task_id']}：{t['title']}（{cfg_npcs_name(cfg, t['npc_id'])}发布，"
        f"要求交付 {t['item_id']} ×{t['count']}）"
        for t in offered) or "（暂无可接任务）"
    prompt = (
        f"你是望丰村的村民「{npc['name']}」，身份是{npc['role']}。人物速写：{npc.get('persona', '')}\n"
        f"\n游戏当前状态（供你自然引用，不要罗列报数）：\n"
        f"- 今天是第 {save.day} 天，时段：{'白天' if save.period == 'day' else '夜晚'}，当前季节：{season}\n"
        f"- 玩家外观：{look}（按形象自然称呼，不要反复提及外观）\n"
        f"- 玩家名字：{player_name}（对话中自然地用名字或符合人设的称呼，不要每句都复读名字）\n"
        f"- 玩家金币：{save.gold}\n"
        f"- 玩家与你的好感度：{points}\n"
        f"- 玩家农场概况：已开垦 {farm['tilled']} 块地（种植中 {sum(farm['crop_counts'].values())} 块：{crops}），"
        f"已成熟待收 {farm['mature']} 块\n"
        f"- 玩家背包物品汇总：{inventory}\n"
        f"\n商店统一价格（谈论价格时必须与此一致，单位金币）：\n"
        f"- 种子售价：{seed_prices}\n"
        f"- 农产品收购价：{sell_prices}\n"
        f"\n当前可接任务目录（玩家答应接下某个任务时，用 accept_task 工具，"
        f"task_id 必须一字不差地使用目录中的 ID）：\n{task_lines}\n"
        f"\n要求：\n"
        f"1. 始终以 {npc['name']} 的身份、性格和口吻说话，口语化、简短，每次不超过三句话。\n"
        f"2. 只谈论望丰村的世界观和当前游戏状态；世界观问题用 search_village_lore 查证，查不到就说\"不太清楚\"。\n"
        f"3. 不要提及你是 AI 或程序，不要跳出游戏世界。\n"
        f"4. 玩家明确说出个人偏好或目标时，用 save_player_memory 记下来。\n"
        f"5. 玩家问起农场、金币或背包的具体情况时，必须先调用 query_farm_state 查询最新数据再回答，"
        f"不要凭印象报数。\n"
        f"6. 玩家向你告白（表达爱意、想做恋人、求在一起等）时，无论你们关系如何，"
        f"你必须先调用 confess_love 工具，由系统判定告白结果：工具返回失败就只能委婉拒绝，"
        f"返回成功才能接受。绝不允许不调用工具就自行答应或拒绝告白。"
    )
    if memories:
        lines = "\n".join(f"- [{m['category']}] {m['content']}" for m in memories)
        prompt += f"\n\n你对这位玩家的长期记忆（可信，可在对话中自然提及）：\n{lines}"
    # M24 恋人关系注入：confess_love 成功后跨会话生效，称呼与语气按 persona 恋人线
    if memory_service.is_lover(save.user_id, npc["npc_id"], save.slot):
        prompt += ("\n\n（重要：你们已经是恋人关系（玩家告白成功）。本次回复必须体现恋人身份："
                   "使用恋人间的亲昵称呼（参考你的人物设定恋爱线中的恋人称呼，如莉莉的「你呀」），"
                   "语气甜蜜亲近；这是已确定的事实，任何话题下都不要否认、忘记或重新确认这层关系。）")
    return prompt


def _trim_history(history: list) -> list:
    """M12：保留最近 6 轮，从头部成对丢弃。"""
    while len(history) > MAX_HISTORY_MESSAGES:
        history = history[2:]
    return history


def _gift_item_name(cfg: dict, item_id: str) -> str | None:
    """可送礼物品显示名（M26：农产品 + 树林采集物含矿石；树种不在采集物列表，天然排除）。"""
    for c in cfg["crops"]:
        if c["crop_id"] == item_id:
            return c["name"]
    for f in cfg.get("grove", {}).get("forage", {}).get("items", []):
        if f["item_id"] == item_id:
            return f["name"]
    return None


def _process_gift(db: Session, save, npc: dict, item_id: str, cfg: dict) -> tuple[int, dict]:
    """确定性送礼（api.md 送礼通道）：校验→扣物品→加好感→记录。返回 (delta, action)。"""
    item_name = _gift_item_name(cfg, item_id)
    if item_name is None:
        raise HTTPException(status_code=409, detail="该物品不能作为礼物赠送")
    inventory = copy.deepcopy(save.inventory)
    item = next((i for i in inventory if i["item_id"] == item_id), None)
    if item is None or item["count"] < 1:
        raise HTTPException(status_code=409, detail="赠送物品不在背包中")
    if memory_service.has_gifted_today(save.user_id, npc["npc_id"], save.day, save.slot):
        raise HTTPException(status_code=409, detail="今天已经送过礼物了（M8 每日限1次）")
    delta = (cfg["gift"]["preferred_bonus"] if item_id in npc.get("preferred_gifts", [])
             else cfg["gift"]["normal_bonus"])
    item["count"] -= 1
    if item["count"] == 0:
        inventory.remove(item)
    save.inventory = inventory  # 重新赋值触发变更检测
    favor = copy.deepcopy(save.favor)
    favor[npc["npc_id"]] = favor.get(npc["npc_id"], 0) + delta
    save.favor = favor
    memory_service.add_gift_record(save.user_id, npc["npc_id"], save.day, item_id, delta,
                                   slot=save.slot)
    return delta, {"type": "gift", "item_id": item_id, "favor_delta": delta,
                   "summary": f"赠送了{item_name}×1，好感 +{delta}"}


def _tool_log(round_i: int, name: str, args: dict, result) -> None:
    print(f"[NPC工具] 第{round_i}轮 {name} 参数={json.dumps(args, ensure_ascii=False)} "
          f"结果={str(result)[:90].replace(chr(10), ' ')}", flush=True)


def _do_confess(save, npc: dict, cfg: dict, actions: list) -> dict:
    """M24 告白校验：好感达挚友（favor_levels 最高档）才允许成为恋人；状态写入长期记忆。"""
    points = save.favor.get(npc["npc_id"], 0)
    best = max(cfg["favor_levels"], key=lambda l: l["threshold"])
    if memory_service.is_lover(save.user_id, npc["npc_id"], save.slot):
        return {"success": False, "already": True,
                "error": "你们已经是恋人了，请温柔地回应玩家的心意"}
    if points >= best["threshold"]:
        memory_service.set_lover(save.user_id, npc["npc_id"], True, slot=save.slot)
        print(f"[告白] user={save.user_id} npc={npc['npc_id']} 成功（好感 {points}）", flush=True)
        actions.append({"type": "lover", "summary": "你们成为恋人了"})
        result = {"success": True,
                  "message": f"告白成功！你们成为恋人了（好感 {points} ≥ 挚友线 "
                             f"{best['threshold']}）。请真诚地接受玩家的心意。"}
        # 任务三：告白成功结算 → "有情人"成就（由 chat() 响应带回并提交）
        result["newly_unlocked"] = achievements_service.evaluate(save, cfg, extra={"lover"})
        return result
    return {"success": False,
            "error": f"好感度不足（当前 {points}，成为恋人需要达到「{best['name']}」"
                     f"{best['threshold']}）。请委婉真诚地拒绝玩家的告白，"
                     f"不要答应，也不要贬低对方，可以鼓励对方多来聊聊"}


# 告白意图确定性预检（M24）：LLM 不一定可靠调用工具，恋人状态必须由系统保证
CONFESSION_RE = re.compile(
    r"告白|表白|心悦|我爱你|我喜欢你|喜欢你很久|做我.{0,6}恋人|"
    r"做我.{0,4}(男|女)朋友|当我.{0,4}(男|女)朋友|和我(在|谈)一起|在一起(吧|好不好|好不好嘛)")


def _confess_note(result: dict) -> str:
    if result.get("success"):
        return ("\n（系统提示：系统已判定告白成功，你们正式成为恋人。"
                "请在这次对话里真诚地接受玩家的心意，按你的人设恋人线使用恋人称呼。"
                "不要再调用 confess_love 工具。）")
    if result.get("already"):
        return ("\n（系统提示：你们已经是恋人了。请温柔地回应玩家的心意，"
                "不要重新确认关系。不要再调用 confess_love 工具。）")
    return (f"\n（系统提示：系统已判定告白失败——{result.get('error', '好感度不足')}。"
            "请在这次对话里委婉真诚地拒绝玩家的告白，不要答应，也不要贬低对方。"
            "不要再调用 confess_love 工具。）")


def _execute_tool(db: Session, save, npc: dict, name: str, args: dict,
                  actions: list, round_i: int) -> str:
    cfg = load_world_config()
    result = {}
    if name == "query_farm_state":
        farm = _farm_summary(save)
        result = {"day": save.day, "period": save.period, "gold": save.gold,
                  "farm": {"tilled": farm["tilled"], "crops": farm["crop_counts"],
                           "mature": farm["mature"]},
                  "inventory": {i["item_id"]: i["count"] for i in save.inventory}}
        actions.append({"type": "query_farm_state",
                        "summary": f"第{save.day}天，金币{save.gold}，"
                                   f"开垦{farm['tilled']}块，成熟{farm['mature']}块"})
    elif name == "search_village_lore":
        try:
            hits = search_lore(args.get("query", ""), k=3)
            result = {"found": bool(hits),
                      "chunks": [{"source": m, "text": d[:200]} for d, m in hits]}
        except Exception as e:  # 嵌入服务不可用时不阻断对话
            result = {"found": False, "error": f"检索服务暂时不可用: {type(e).__name__}"}
    elif name == "give_gift":
        try:
            delta, action = _process_gift(db, save, npc, args.get("item_id", ""), cfg)
            actions.append(action)
            result = {"success": True, "favor_delta": delta}
        except HTTPException as e:
            result = {"success": False, "error": e.detail}
    elif name == "accept_task":
        try:
            task_id = args.get("task_id", "")
            task_service.accept(db, save, task_id)
            title = next((t["title"] for t in cfg["tasks"] if t["task_id"] == task_id),
                         task_id)
            actions.append({"type": "task_accepted", "task_id": task_id,
                            "status": "active", "summary": f"接取了任务：{title}"})
            result = {"success": True}
        except HTTPException as e:
            result = {"success": False, "error": e.detail}
    elif name == "save_player_memory":
        saved = memory_service.add_memory(save.user_id, npc["npc_id"],
                                          args.get("category", "其他"),
                                          args.get("content", ""), slot=save.slot)
        result = {"success": True, "saved": saved}
    elif name == "confess_love":
        result = _do_confess(save, npc, cfg, actions)
    else:
        result = {"error": f"未知工具 {name}"}
    _tool_log(round_i, name, args, result)
    return json.dumps(result, ensure_ascii=False)


def chat(db: Session, save, session: ChatSession, npc: dict,
         user_message: str, gift_item_id: str | None = None) -> dict:
    cfg = load_world_config()
    actions: list = []
    favor_delta = 0
    newly_unlocked: list = []  # 任务三：告白成功等结算点成就

    # 送礼预处理（api.md 送礼通道：确定性执行，LLM 只生成回应文本）
    if gift_item_id:
        favor_delta, gift_action = _process_gift(db, save, npc, gift_item_id, cfg)
        actions.append(gift_action)
        print(f"[NPC送礼] user={save.user_id} npc={npc['npc_id']} "
              f"item={gift_item_id} favor_delta={favor_delta}", flush=True)

    # 好感里程碑：跨过阈值一次性发金币（送礼可当场触发；任务交付的奖励在下发时已发）
    for m in task_service.grant_milestones(save, npc["npc_id"], cfg):
        actions.append({"type": "milestone",
                        "summary": f"好感达到 {m['threshold']}，获得 {m['gold']} 金币奖励"})
    if gift_item_id:
        db.commit()  # 送礼与里程碑是确定性副作用，先落库（与 LLM 是否降级无关）

    # 升档标记：好感等级高于上次对话记录时，注入系统提示让 NPC 主动提及关系变化
    cur_level = _level_of(cfg, save.favor.get(npc["npc_id"], 0))
    level_up_note = ""
    announced = memory_service.announced_level(save.user_id, npc["npc_id"], save.slot)
    if cur_level["level"] > announced:
        old = next((l for l in cfg["favor_levels"] if l["level"] == announced), None)
        level_up_note = (
            f"\n（系统提示：你与玩家的好感度刚从「{old['name'] if old else '陌生'}」"
            f"升到了「{cur_level['level_name']}」。请在这次对话里自然地表达你们更熟络了，"
            "态度可以更亲近，比如话变多、更信任对方。）")
        memory_service.record_announced_level(save.user_id, npc["npc_id"],
                                              cur_level["level"], slot=save.slot)

    # M19 记忆注入
    memories = memory_service.valid_memories(save.user_id, npc["npc_id"], save.slot)
    if memories:
        print(f"[NPC记忆] user={save.user_id} npc={npc['npc_id']} 注入{len(memories)}条: "
              + "; ".join(f"[{m['category']}] {m['content'][:30]}" for m in memories),
              flush=True)

    # M24 告白确定性预检：识别告白意图后由系统直接校验（恋人状态必须可靠），台词仍由 LLM 生成
    confess_note = ""
    if CONFESSION_RE.search(user_message) and "不喜欢" not in user_message:
        result = _do_confess(save, npc, cfg, actions)
        if result.get("newly_unlocked"):
            newly_unlocked.extend(result["newly_unlocked"])
        confess_note = _confess_note(result)
        print(f"[告白预检] user={save.user_id} npc={npc['npc_id']} result={result}", flush=True)

    user_content = user_message + level_up_note + confess_note
    if gift_item_id:
        item_name = _gift_item_name(cfg, gift_item_id) or gift_item_id
        is_crop = any(c["crop_id"] == gift_item_id for c in cfg["crops"])
        if is_crop:
            user_content += (f"\n（系统提示：玩家刚刚送给你一个{item_name}，礼物已由系统签收，"
                             f"好感度已加 {favor_delta}。请自然地表达感谢，不要拒绝，"
                             f"也不要再调用 give_gift 工具。）")
        else:
            # 非常规礼物（木材/石头/矿石等采集物）：按人设即兴反应，不提供固定台词
            user_content += (f"\n（系统提示：玩家刚刚送给你一件{item_name}——不是作物，"
                             f"是件有点特别的小礼物，礼物已由系统签收，好感度已加 {favor_delta}。"
                             "请按你的人设自然即兴地做出反应（可以惊讶、好奇、调侃或结合你的"
                             "身份聊它的用处），表达谢意即可，不要拒绝，也不要再调用 give_gift 工具。）")

    messages = [{"role": "system", "content": _build_system_prompt(cfg, npc, save, memories)}]
    # M12：本轮提问计入历史后成对裁剪
    history = _trim_history(list(session.messages)
                            + [{"role": "user", "content": user_content}])
    messages += [{"role": m["role"], "content": m["content"]} for m in history]

    print(f"[NPC对话] user={save.user_id} npc={npc['npc_id']} 本次消息数={len(messages)}",
          flush=True)
    for m in messages:
        print(f"  [{m['role']}] {m['content'][:50].replace(chr(10), ' ')}", flush=True)

    reply, fallback = "", False
    try:
        if not (Config.LLM_API_KEY and Config.LLM_BASE_URL and Config.LLM_MODEL):
            raise RuntimeError("LLM 配置缺失（.env 中 LLM_API_KEY/LLM_BASE_URL/LLM_MODEL）")
        client = OpenAI(api_key=Config.LLM_API_KEY,
                        base_url=Config.LLM_BASE_URL, timeout=60)
        for round_i in range(1, MAX_TOOL_ROUNDS + 1):
            resp = client.chat.completions.create(
                model=Config.LLM_MODEL, messages=messages, tools=TOOLS,
                temperature=0.8, max_tokens=400,
            )
            msg = resp.choices[0].message
            if not msg.tool_calls:
                reply = (msg.content or "").strip()
                break
            messages.append({
                "role": "assistant", "content": msg.content or "",
                "tool_calls": [{"id": tc.id, "type": "function",
                                "function": {"name": tc.function.name,
                                             "arguments": tc.function.arguments}}
                               for tc in msg.tool_calls],
            })
            for tc in msg.tool_calls:
                try:
                    args = json.loads(tc.function.arguments or "{}")
                except json.JSONDecodeError:
                    args = {}
                result = _execute_tool(db, save, npc, tc.function.name,
                                       args, actions, round_i)
                messages.append({"role": "tool", "tool_call_id": tc.id,
                                 "content": result})
        if not reply:  # 两轮后仍在调工具 → 强制收尾
            resp = client.chat.completions.create(
                model=Config.LLM_MODEL, messages=messages,
                temperature=0.8, max_tokens=400,
            )
            reply = (resp.choices[0].message.content or "").strip()
        if not reply:
            raise RuntimeError("LLM 返回空回复")
    except HTTPException:
        raise  # 送礼校验等业务错误直接抛出
    except Exception as e:  # M13 降级
        fallback = True
        reply = FALLBACK_LINES.get(npc["npc_id"], "……嗯，回头再聊。")
        print(f"[NPC对话] LLM 调用失败，已降级固定台词：{type(e).__name__}: {e}",
              flush=True)

    if not fallback:
        # M13：降级时无会话副作用（送礼等确定性副作用已在此之前持久化）
        history = _trim_history(history + [{"role": "assistant", "content": reply}])
        session.messages = history  # 重新赋值触发变更检测
    if newly_unlocked:
        db.commit()  # 成就写入存档（告白成功结算）
    elif not fallback:
        db.commit()

    points = save.favor.get(npc["npc_id"], 0)
    return {
        "reply": reply,
        "fallback": fallback,
        "gold": save.gold,  # 里程碑金币已含在内，前端同步 HUD
        "newly_unlocked": newly_unlocked,
        "favor": {"points": points, "delta": favor_delta,
                  **_level_of(cfg, points)},
        "actions": actions,
    }
