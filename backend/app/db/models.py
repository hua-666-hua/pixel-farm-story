from sqlalchemy import JSON, Boolean, Column, DateTime, Double, Integer, String, UniqueConstraint, func

from .base import Base


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, autoincrement=True)
    username = Column(String(32), unique=True, nullable=False, index=True)
    password_hash = Column(String(128), nullable=False)
    # 多存档大厅：上次游玩的存档槽（1~10，默认 1）
    current_slot = Column(Integer, nullable=False, default=1)
    created_at = Column(DateTime, server_default=func.now())


class Save(Base):
    """一人一份的云存档；金币/背包/好感度/任务/瓦片/天数均为服务端字段。"""

    __tablename__ = "saves"
    __table_args__ = (UniqueConstraint("user_id", "slot", name="uq_save_user_slot"),)

    id = Column(Integer, primary_key=True, autoincrement=True)
    user_id = Column(Integer, nullable=False, index=True)
    # 多存档槽（1~10）：旧行迁移为 slot=1
    slot = Column(Integer, nullable=False, default=1)

    day = Column(Integer, nullable=False, default=1)
    period = Column(String(8), nullable=False, default="day")  # day / night
    gold = Column(Integer, nullable=False, default=50)  # M6
    tutorial_done = Column(Boolean, nullable=False, default=False)
    # 玩家形象（任务二）：short=短发少年 / long=长发姑娘；仅影响渲染与称呼，不影响数值
    appearance = Column(String(8), nullable=False, default="short")
    # 玩家名字（任务二）：开场登记时填写；NULL 时前端按"新农夫"显示
    player_name = Column(String(32), nullable=True, default=None)
    # 手持槽索引（空手槽批次）：0~8 工具/种子、9 空手；越界由前端钳制到空手槽
    tool_index = Column(Integer, nullable=False, default=0)
    player_map = Column(String(16), nullable=False, default="farm")
    player_x = Column(Integer, nullable=False, default=200)
    player_y = Column(Integer, nullable=False, default=150)
    # 双人数据预留：null=单机；{"map","x","y"} 为第二玩家位置
    player2_pos = Column(JSON, nullable=True)

    tool_levels = Column(JSON, nullable=False, default=lambda: {"hoe": 1, "can": 1})  # M5
    inventory = Column(JSON, nullable=False, default=list)
    favor = Column(JSON, nullable=False,
                   default=lambda: {"pi_ye": 0, "lao_liu": 0, "ke_lin": 0, "ai_yi": 0})
    tasks = Column(JSON, nullable=False, default=list)
    # 成就（任务三）：已达成 [{"id", "day"}]；结算点幂等追加
    achievements = Column(JSON, nullable=False, default=list)
    # 最后游玩时间（大厅摘要展示；随任意存档写入自动更新）
    updated_at = Column(DateTime, server_default=func.now(), onupdate=func.now())
    # 稀疏存储：仅记录与默认状态不同的地块，缺省瓦片视为 locked
    maps = Column(JSON, nullable=False,
                  default=lambda: {"farm": {"tiles": []}, "village": {"tiles": []}})
    # 最近一次睡觉的现实时间戳（epoch 秒，DOUBLE 保证精度），用于连续睡觉防护
    last_sleep_at = Column(Double, nullable=True)


class ChatSession(Base):
    """（用户, NPC）独立对话会话；messages 不含系统指令，成对追加（M12）。"""

    __tablename__ = "chat_sessions"
    __table_args__ = (UniqueConstraint("user_id", "npc_id", "slot",
                                       name="uq_session_user_npc_slot"),)

    id = Column(Integer, primary_key=True, autoincrement=True)
    user_id = Column(Integer, nullable=False, index=True)
    # 对话记录按存档槽隔离（多存档大厅）
    slot = Column(Integer, nullable=False, default=1)
    npc_id = Column(String(16), nullable=False, index=True)
    messages = Column(JSON, nullable=False, default=list)  # [{"role", "content"}]
    updated_at = Column(DateTime, server_default=func.now(), onupdate=func.now())
