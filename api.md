# 接口文档（api.md）

> 依据 spec.md 定稿编写。后端 FastAPI，前端原生 JS 调用。本文档为前后端接口唯一契约，接口调整需先改本文档。

---

## 0. 统一约定

- **Base URL**：`http://localhost:8000`（开发环境，可配）。
- **路径**：业务接口均以 `/api` 开头。
- **认证**：除"公共数据"外均需 JWT；请求头 `Authorization: Bearer <token>`。
- **数据格式**：请求与响应均为 JSON。
- **金币**：整数，禁止浮点。
- **双人数据预留**：存档含可选 `player2_pos` 字段（`null` 表示单机；`{"map","x","y"}` 表示第二玩家位置），PUT /api/save 可选传入；`game_config.json` 含 `multiplayer` 占位配置（mode / 第二玩家键位映射）。单机模式行为完全不变，双人玩法后续阶段实现。
- **CORS**：后端开启 CORS 白名单，允许前端本地静态服务器 `http://127.0.0.1:5500`（含 localhost）跨域访问；前端换端口部署时需同步修改 `backend/app/main.py` 的 `allow_origins`。
- **错误结构**：统一 `{"detail": "错误原因中文描述"}`。
- **错误码语义**：
  - `401` 未登录 / token 无效或过期
  - `404` 资源不存在（物品、NPC、任务等）
  - `409` 业务冲突（金币不足、库存不足、任务已满、用户名重复等）【新增约定，待确认】
  - `422` 参数非法（缺字段、类型错误、不满足 M17 规则等）
  - `500` 服务器内部错误
- **数据所有权**（决定 PUT /api/save 的覆盖范围）：
  - **客户端字段**：玩家位置、引导完成标记——客户端可写，PUT 时覆盖。
  - **服务端字段**：金币、背包、好感度、任务、工具等级、农场地块、天数时段——只能通过服务端动作接口变更；PUT 请求中如携带，服务端忽略并以服务端状态为准。
- **前端动作调用方式（已确认）**：农场动作/商店/任务/升级等接口采用**乐观更新**——前端先本地修改状态并渲染，接口失败时回滚本地状态并提示错误。

### 通用 ID 约定

| 类别 | 取值 |
|------|------|
| NPC id | `pi_ye` / `lao_liu` / `ke_lin` / `ai_yi` |
| 作物/物品 id | 种子：`radish_seed` / `potato_seed` / `tomato_seed` / `pumpkin_seed`；农产品：`radish` / `potato` / `tomato` / `pumpkin` |
| 工具 id | `hoe`（锄头）/ `can`（水壶）；等级 1=初始（1×1），2=升级（3×3） |
| 地图 id | `farm` / `village` |
| 地块状态 | `locked`（未开垦荒地，**初始状态**）/ `tilled`（耕地）；已播种地块另含 `crop`、`stage`、`watered`、`mature` 字段 |
| 时段 | `day` / `night` |

---

## 1. 认证接口（3 个）

### 1.1 注册

| 项目 | 内容 |
|------|------|
| 方法 | `POST` |
| 路径 | `/api/auth/register` |
| 功能 | 创建账号，校验 M17 规则，密码 BCrypt 摘要存储，成功即自动登录返回 JWT |
| 请求参数 | `{"username": "farmer01", "password": "123456"}` |
| 返回示例 | 见下 |
| 错误码 | `422` 用户名<2字符或密码<6位；`409` 用户名已存在 |

```json
{
  "token": "eyJhbGciOiJIUzI1NiIs...",
  "user": {"id": 1, "username": "farmer01"}
}
```

### 1.2 登录

| 项目 | 内容 |
|------|------|
| 方法 | `POST` |
| 路径 | `/api/auth/login` |
| 功能 | 校验凭证（BCrypt 比对），签发 JWT |
| 请求参数 | `{"username": "farmer01", "password": "123456"}` |
| 返回示例 | 同 1.1 |
| 错误码 | `401` 用户名或密码错误；`422` 参数非法 |

### 1.3 当前用户

| 项目 | 内容 |
|------|------|
| 方法 | `GET` |
| 路径 | `/api/auth/me` |
| 功能 | 校验 token 有效性，返回当前用户（用于启动时恢复会话） |
| 请求参数 | 无（Header 携带 JWT） |
| 返回示例 | 见下 |
| 错误码 | `401` 未登录 |

```json
{"id": 1, "username": "farmer01"}
```

---

## 2. 存档接口（3 个）

### 2.0 存档大厅（多存档槽位）

> 每用户最多 10 个存档槽。迁移 007：`saves.slot`（唯一约束 user_id+slot，旧行迁移为 slot=1）、`users.current_slot`（默认 1）、`chat_sessions.slot`（对话记录按槽隔离）。

| 编号 | 接口 | 权限 | 说明 |
|------|------|------|------|
| 2.0.1 | `GET /api/saves` | 登录后 | 大厅：返回 `{"slots": [{"slot": 1, "save": 摘要\|null}, ...共 10 个], "current_slot": 上次游玩槽, "username": 账号名}`；摘要含 `player_name/appearance/day/gold/period/season/updated_at`（季节由天数推导），无存档为 `null` |
| 2.0.2 | `POST /api/saves/select` | 登录后 | 选槽：body `{"slot": 1}`（1~10 校验，非法 `422`），写入 `users.current_slot`，返回 `{"slot", "save": 摘要\|null}`；此后所有游戏接口隐式作用于该槽（签名不变）。空槽进入游戏时按初始状态新建存档 |
| 2.0.3 | `DELETE /api/saves/{slot}` | 登录后 | 删除指定槽存档（槽位保留，进入时按空槽新建）；无存档 `404`，非法槽位 `422` |
| 2.0.4 | 隔离约定 | — | 每槽独立：农场/背包/金币/好感/任务/成就/玩家名与形象随 `saves.slot` 隔离；长期记忆/送礼记录/里程碑/恋人状态按记忆文件 `{user}_s{slot}_{npc}.json` 隔离（旧命名 `{user}_{npc}.json` 按 slot=1 兼容读取）；对话记录按 `chat_sessions.slot` 隔离 |

### 2.1 读取存档

| 项目 | 内容 |
|------|------|
| 方法 | `GET` |
| 路径 | `/api/save` |
| 功能 | 读取当前用户完整存档；无存档时返回初始状态（金币 50、第 1 天白天、初始背包萝卜种子×10、好感度全 0、工具等级 1） |
| 请求参数 | 无 |
| 返回示例 | 见下 |
| 错误码 | `401` |

```json
{
  "day": 1,
  "period": "day",
  "gold": 50,
  "tool_levels": {"hoe": 1, "can": 1},
  "tutorial_done": false,
  "appearance": "short",
  "player_name": "新农夫",
  "tool_index": 0,
  "player_pos": {"map": "farm", "x": 200, "y": 150},
  "player2_pos": null,
  "inventory": [{"item_id": "radish_seed", "count": 10}],
  "favor": {"pi_ye": 0, "lao_liu": 0, "ke_lin": 0, "ai_yi": 0},
  "tasks": [],
  "achievements": [],
  "maps": {
    "farm": {"tiles": []},
    "village": {"tiles": []}
  }
}
```

> `tiles` 采用稀疏存储：仅记录状态与默认值不同的地块，未出现的瓦片一律视为 `locked`（未开垦荒地）。瓦片对象示例：`{"x": 3, "y": 4, "state": "tilled", "crop": "radish", "stage": 1, "watered": true, "mature": false, "planted_day": 3}`。可选字段 `idle_days`：已开垦无作物的地块未播种累计天数（缺省 0，旧存档兼容），睡觉结算 +1，达到 3 退回 `locked` 并清除；播种清零、有作物不累计。

> `achievements`（任务三）：已达成成就数组 `[{"id": "first_till", "day": 3}]`（day = 达成时的游戏天数），旧存档无字段按 `[]` 兼容。世界配置 `achievements` 数组（id/名称/描述，首批 12 个）为图鉴数据源。以下结算点响应均附带 `newly_unlocked`（本次新达成的成就 `[{id, name, desc, day}]`，无新达成时为 `[]`，写入幂等）：`POST /api/farm/till`、`POST /api/farm/harvest`、`POST /api/game/sleep`、`POST /api/shop/sell`、`POST /api/tasks/{id}/deliver`、`POST /api/grove/plant`、`POST /api/grove/pickup`（拾取矿石）、`POST /api/npc/chat`（告白成功）。

### 2.2 写入存档

| 项目 | 内容 |
|------|------|
| 方法 | `PUT` |
| 路径 | `/api/save` |
| 功能 | 幂等覆盖式写入，一人一份，支持防抖高频调用（D1）。仅覆盖**客户端字段**（`player_pos`、`player2_pos`、`tutorial_done`、`appearance`、`player_name`、`tool_index`）；请求中携带的服务端字段一律忽略 |
| 请求参数 | `{"player_pos": {"map": "farm", "x": 210, "y": 160}, "player2_pos": null, "tutorial_done": true}`（`player2_pos` 可选；传 `null` 表示单机，传 `{"map","x","y"}` 存第二玩家位置）。`appearance`（任务二）可选：`"short"`（短发少年）/`"long"`（长发姑娘），开场动画中选择后写入，游戏中途不可更换；缺省/旧存档默认 `"short"`，仅影响渲染与 NPC 称呼，不影响任何玩法数值。`player_name`（任务二）可选：玩家名字，去首尾空格后 1~8 个字符且不含非法字符（非法值 `422`），开场登记时写入，HUD 与对话面板显示；缺省/旧存档按 `"新农夫"` 兼容；`/api/npc/chat` 系统提示注入玩家名字供 NPC 自然称呼。`tool_index`（空手槽批次）可选：手持栏选中槽索引（0~8 工具/种子、9 空手），切槽时写入；服务端仅校验 0~15 整数（非法 `422`），超出手持栏长度的越界值由前端读档时钳制映射到空手槽（末位） |
| 返回示例 | `{"saved": true, "saved_at": "2026-12-24T10:00:00"}` |
| 错误码 | `401`；`422` 字段类型非法 |

### 2.3 世界配置（公共数据）

| 项目 | 内容 |
|------|------|
| 方法 | `GET` |
| 路径 | `/api/world/config` |
| 功能 | 返回作物表、商店价格、6 个 NPC 配置与日程、工具升级价格、季节配置（`season`：`cycle_days`=28 一年、`days_per_season`=7 一季长度、`names`=["春","夏","秋","冬"]，季节由天数换算 `(day-1)/days_per_season % 4`，第 29 天回春；纯展示层，作物不设季节限制）等公共数据；**无需登录** |
| 请求参数 | 无 |
| 返回示例 | 见下 |
| 错误码 | 无 |

```json
{
  "crops": [
    {"crop_id": "radish", "name": "萝卜", "seed_id": "radish_seed", "seed_price": 10, "sell_price": 25, "grow_days": 2},
    {"crop_id": "potato", "name": "土豆", "seed_id": "potato_seed", "seed_price": 20, "sell_price": 45, "grow_days": 3},
    {"crop_id": "tomato", "name": "番茄", "seed_id": "tomato_seed", "seed_price": 30, "sell_price": 70, "grow_days": 4},
    {"crop_id": "pumpkin", "name": "南瓜", "seed_id": "pumpkin_seed", "seed_price": 50, "sell_price": 120, "grow_days": 6}
  ],
  "time": {"day_seconds": 60, "day_duration": 40, "night_duration": 20},
  "favor_levels": [
    {"level": 1, "name": "陌生", "threshold": 0},
    {"level": 2, "name": "相识", "threshold": 20},
    {"level": 3, "name": "朋友", "threshold": 50},
    {"level": 4, "name": "挚友", "threshold": 100}
  ],
  "gift": {"normal_bonus": 3, "preferred_bonus": 8, "daily_limit": 1},
  "favor_milestones": [
    {"threshold": 20, "gold": 30},
    {"threshold": 50, "gold": 80},
    {"threshold": 100, "gold": 150}
  ],
  "tasks": [
    {"task_id": "t_newbie_radish", "title": "新手收成", "npc_id": "lao_liu", "item_id": "radish", "count": 5, "reward_gold": 60, "reward_favor": 10,
     "description": "村里就指望你们这些新农人了。收 5 根萝卜来给大伙儿看看收成，也让老汉我在公告栏上扬扬眉。"},
    {"task_id": "t_potato_stock", "title": "土豆囤货", "npc_id": "pi_ye", "item_id": "potato", "count": 3, "reward_gold": 50, "reward_favor": 8,
     "description": "店里土豆最近缺货，收 3 个土豆来，我这账算得飞快，价钱绝不会亏了你。"},
    {"task_id": "t_tomato_dinner", "title": "晚餐食材", "npc_id": "ke_lin", "item_id": "tomato", "count": 2, "reward_gold": 55, "reward_favor": 8,
     "description": "炉子边一个人吃饭没滋味。带 2 个番茄来，晚饭就算你一份。"},
    {"task_id": "t_pumpkin_gift", "title": "南瓜贺礼", "npc_id": "ai_yi", "item_id": "pumpkin", "count": 1, "reward_gold": 70, "reward_favor": 12,
     "description": "花园的地气正好。挑个最大最圆的南瓜带来给奶奶瞧瞧，奶奶给你讲讲种地的道理。"}
  ],
  "tool_upgrade": {
    "hoe": {"price": 300, "effect": "开垦范围 1×1 → 3×3"},
    "can": {"price": 300, "effect": "浇灌范围 1×1 → 3×3"}
  },
  "farm_area": {"x1": 2, "y1": 2, "x2": 17, "y2": 9},
  "npcs": [
    {
      "npc_id": "pi_ye", "name": "皮爷", "role": "杂货店老板",
      "schedule": [
        {"period": "day", "map": "village", "x": 480, "y": 320, "wander_radius": 48},
        {"period": "night", "map": "village", "x": 640, "y": 448}
      ],
      "preferred_gifts": ["tomato"]
    },
    {
      "npc_id": "lao_liu", "name": "老刘", "role": "村长",
      "schedule": [
        {"period": "day", "map": "village", "x": 496, "y": 432, "wander_radius": 56},
        {"period": "night", "map": "village", "x": 432, "y": 752}
      ],
      "preferred_gifts": ["potato"]
    },
    {
      "npc_id": "ke_lin", "name": "克林", "role": "铁匠",
      "schedule": [
        {"period": "day", "map": "village", "x": 848, "y": 336, "wander_radius": 40},
        {"period": "night", "map": "village", "x": 752, "y": 720}
      ],
      "preferred_gifts": ["pumpkin"]
    },
    {
      "npc_id": "ai_yi", "name": "艾姨", "role": "园丁奶奶",
      "schedule": [
        {"period": "day", "map": "village", "x": 1040, "y": 432,
         "roam": [{"x": 1040, "y": 432}, {"x": 688, "y": 496}]},
        {"period": "night", "map": "village", "x": 1040, "y": 752}
      ],
      "preferred_gifts": ["radish"]
    }
  ]
}
```

> `schedule` 为时段→像素坐标映射：白天在日程点附近缓慢随机踱步（`wander_radius` 为游走半径；`roam` 存在时改为在给定点之间往返巡逻）；夜晚走回 `night` 位置后静止。`preferred_gifts` 为 M8 约定的偏好物品表。`favor_milestones` 为好感里程碑一次性金币奖励（每 NPC 每档仅一次）。

---

## 3. 游戏功能接口（14 个）

### 3.1 商店买入

| 项目 | 内容 |
|------|------|
| 方法 | `POST` |
| 路径 | `/api/shop/buy` |
| 功能 | 校验金币充足 → 扣金币、加种子，更新存档并返回最新状态 |
| 请求参数 | `{"item_id": "radish_seed", "count": 3}` |
| 返回示例 | 见下 |
| 错误码 | `401`；`404` 物品不存在；`409` 金币不足 / 非可购买物品；`422` count 非法（≤0 或超堆叠上限 99） |

```json
{
  "gold": 20,
  "inventory": [{"item_id": "radish_seed", "count": 3}]
}
```

### 3.2 商店卖出

| 项目 | 内容 |
|------|------|
| 方法 | `POST` |
| 路径 | `/api/shop/sell` |
| 功能 | 校验背包数量足够 → 扣物品、加金币（卖价=作物售价；种子不可出售；M25/M26：树林采集物向日葵/木材/石头/矿石按 config `grove.forage` 售价可出售（矿石 25 金），树种子 `tree_seed_*`（含旧 `tree_seed`）不可出售返回 409） |
| 请求参数 | `{"item_id": "radish", "count": 2}` |
| 返回示例 | 同 3.1 结构 |
| 错误码 | `401`；`404` 物品不存在；`409` 库存不足 / 非可出售物品；`422` |

### 3.3 农场动作——开垦 【已确认】

| 项目 | 内容 |
|------|------|
| 方法 | `POST` |
| 路径 | `/api/farm/till` |
| 功能 | 校验瓦片位于 farm 地图农田区域内（范围由 world config 的 `farm_area` 定义）且当前为 `locked` → 变为 `tilled`；锄头等级 2 时以目标为中心作用 3×3（区域外与已开垦瓦片静默跳过） |
| 请求参数 | `{"map": "farm", "x": 3, "y": 4}` |
| 返回示例 | `{"tiles": [{"x": 3, "y": 4, "state": "tilled"}], "inventory": []}` |
| 错误码 | `401`；`409` 非 farm 地图 / 目标不在农田区域内 / 地块不可开垦（已开垦或有作物）；`422` |

### 3.4 农场动作——播种 【已确认】

| 项目 | 内容 |
|------|------|
| 方法 | `POST` |
| 路径 | `/api/farm/plant` |
| 功能 | 校验地块为空耕地且背包有该种子 → 扣 1 包种子，写入作物与阶段 0 |
| 请求参数 | `{"map": "farm", "x": 3, "y": 4, "seed_id": "radish_seed"}` |
| 返回示例 | `{"tiles": [{"x": 3, "y": 4, "state": "tilled", "crop": "radish", "stage": 0, "watered": false, "mature": false}], "inventory": [{"item_id": "radish_seed", "count": 4}]}` |
| 错误码 | `401`；`404` 种子不存在；`409` 地块不是耕地（locked 不能直接种）/ 已有作物 / 种子不足；`422` |

### 3.5 农场动作——浇水 【已确认】

| 项目 | 内容 |
|------|------|
| 方法 | `POST` |
| 路径 | `/api/farm/water` |
| 功能 | 校验地块已播种且当日未浇水 → 标记 `watered`（跨天后由睡觉过日重置）；水壶等级 2 时作用 3×3 |
| 请求参数 | `{"map": "farm", "x": 3, "y": 4}` |
| 返回示例 | `{"tiles": [{"x": 3, "y": 4, "state": "tilled", "crop": "radish", "stage": 0, "watered": true, "mature": false}], "inventory": []}` |
| 错误码 | `401`；`409` 地块没有作物（含未播种/已收获）；`422` 当日已浇水（重复浇水） |

### 3.6 农场动作——收获 【已确认】

| 项目 | 内容 |
|------|------|
| 方法 | `POST` |
| 路径 | `/api/farm/harvest` |
| 功能 | 校验作物成熟 → 移除作物，背包加 1 个农产品（M2），地块回到耕地 |
| 请求参数 | `{"map": "farm", "x": 3, "y": 4}` |
| 返回示例 | `{"tiles": [{"x": 3, "y": 4, "state": "tilled"}], "inventory": [{"item_id": "radish", "count": 1}]}` |
| 错误码 | `401`；`409` 作物未成熟 / 无作物；`422` |

### 3.7 睡觉过日 【已确认】

| 项目 | 内容 |
|------|------|
| 方法 | `POST` |
| 路径 | `/api/game/sleep` |
| 功能 | 睡觉过日：天数 +1 → 结算作物生长（仅 `watered=true` 且未成熟的地块 `stage`+1，达到 `grow_days` 标记 `mature`，spec D3）→ 重置所有 `watered` 标记 → 耕地退化结算（`tilled` 且无作物的地块 `idle_days`+1，达到 3 退回 `locked` 并清除该字段；播种时清零、有作物不累计、浇水不影响，spec M23）→ `period=day` → 强制存档（D1） |
| 请求参数 | `{"elapsed_seconds": 55}`（客户端时钟上报：当前天已进行的秒数）；可选 `"faint": true`（晕倒入睡，M22：仅 `period=night` 允许，跳过"时间尚早"校验，扣 `faint_penalty_gold`（默认 20）金币、不足扣到 0；响应额外返回 `faint`/`penalty_gold`/`gold` 字段） |
| 返回示例 | 见下 |
| 错误码 | `401`；`409` 时间尚早（`elapsed_seconds < day_duration - 5`，即白天末段前不可睡）/ 刚睡过（现实 5 秒内不可连续睡觉） |

**睡觉时机规则**：白天末段（已进行 ≥35 秒）与夜晚（40~60 秒）可睡觉；客户端在秒表中上报 `elapsed_seconds`，服务端按 M3 阈值校验。

> **夜晚停表（M21）**：前端时钟进入夜晚后停在夜晚状态，不再自动循环到下一天（天数不增加）；玩家只能通过睡觉进入下一天，睡觉后 `period=day`、客户端时钟从白天 0 秒重新开始。

```json
{
  "day": 2,
  "period": "day",
  "maps": {"farm": {"tiles": [{"x": 3, "y": 4, "state": "tilled", "crop": "radish", "stage": 1, "watered": false, "mature": false}]}}
}
```

### 3.8 任务列表

| 项目 | 内容 |
|------|------|
| 方法 | `GET` |
| 路径 | `/api/tasks` |
| 功能 | 返回任务目录（world config 下发）与当前用户各任务状态：`offered` 未接取 / `active` 进行中 / `completed` 已完成 |
| 请求参数 | 无 |
| 返回示例 | 见下 |
| 错误码 | `401` |

```json
{
  "tasks": [
    {"task_id": "t_1a2b", "title": "新手收成", "npc_id": "lao_liu", "item_id": "radish", "count": 5,
     "reward_gold": 60, "reward_favor": 10, "status": "active", "created_day": 3,
     "description": "村里就指望你们这些新农人了。收 5 根萝卜来给大伙儿看看收成，也让老汉我在公告栏上扬扬眉。"}
  ]
}
```

### 3.9 接取任务

| 项目 | 内容 |
|------|------|
| 方法 | `POST` |
| 路径 | `/api/tasks/{task_id}/accept` |
| 功能 | 将任务标记为进行中（任务由 NPC 对话产生，状态 `offered` → `active`） |
| 请求参数 | 无（task_id 在路径中） |
| 返回示例 | `{"task_id": "t_1a2b", "status": "active"}` |
| 错误码 | `401`；`404` 任务不存在；`409` 进行中任务已满 3 个（M10）/ 已接取；`422` |

### 3.10 交付任务

| 项目 | 内容 |
|------|------|
| 方法 | `POST` |
| 路径 | `/api/tasks/{task_id}/deliver` |
| 功能 | 校验背包物品数量 → 扣物品 → 发放金币与好感度奖励 → 标记完成 |
| 请求参数 | 无 |
| 返回示例 | 见下 |
| 错误码 | `401`；`404` 任务不存在；`409` 物品不足 / 任务未接取 / 已完成；`422` |

```json
{
  "gold": 150,
  "favor": {"pi_ye": 0, "lao_liu": 10, "ke_lin": 0, "ai_yi": 0},
  "inventory": [],
  "milestones": [],
  "task": {"task_id": "t_1a2b", "status": "completed"}
}
```

> `milestones`：本次交付使好感跨过里程碑阈值时一次性发放的金币档位列表（如 `[{"threshold": 20, "gold": 30}]`），每 NPC 每档仅一次；未跨过时为 `[]`。

### 3.11 工具升级

| 项目 | 内容 |
|------|------|
| 方法 | `POST` |
| 路径 | `/api/game/upgrade` |
| 功能 | 校验工具为锄头/水壶、当前仅 1 级（每件仅一级，M6）、金币 ≥300 → 扣金币、等级 1→2 |
| 请求参数 | `{"tool_id": "hoe"}` |
| 返回示例 | `{"gold": 20, "tool_levels": {"hoe": 2, "can": 1}}` |
| 错误码 | `401`；`404` 工具不存在；`409` 金币不足 / 已升级；`422` |

### 3.12 好感度查询

| 项目 | 内容 |
|------|------|
| 方法 | `GET` |
| 路径 | `/api/favor` |
| 功能 | 返回 4 位 NPC 的好感度数值与等级 |
| 请求参数 | 无 |
| 返回示例 | 见下 |
| 错误码 | `401` |

```json
{
  "favor": {
    "pi_ye": {"points": 25, "level": 2, "level_name": "相识"},
    "lao_liu": {"points": 0, "level": 1, "level_name": "陌生"},
    "ke_lin": {"points": 0, "level": 1, "level_name": "陌生"},
    "ai_yi": {"points": 0, "level": 1, "level_name": "陌生"}
  }
}
```

### 3.13 种树（M25 小树林）

| 项目 | 内容 |
|------|------|
| 方法 | `POST` |
| 路径 | `/api/grove/plant` |
| 功能 | 手持树种子在可种树区域种下新树苗（M26：树林 `grove.area` 或农场林角 `grove.farm_grove.area`；M25+树种遗传：树种按品种拆分为 `tree_seed_maple|tree_seed_sprout|tree_seed_oak`，种出对应树种）：校验目标在任一区域内（玩家所在地图优先，两块区域坐标重叠时按 `player_pos.map` 判定归属）、该地图格未被树/采集物/掉落物占用、背包 `item_id` 对应树种子 ≥1、且目标不在玩家当前格及其上下左右四邻格内（M26 防围堵：树干占格碰撞，贴身种树会困住玩家）→ 消耗 1 个树种子，生成对应 `species` 的树苗（stage=sapling, sapling_stage=0；种在农场林角的树 `map="farm"`，与树林树共用同一套生命周期/掉落逻辑） |
| 请求参数 | `{"x": 12, "y": 8, "item_id": "tree_seed_oak"}`（任一可种树区域内、与玩家曼哈顿距离 ≥2 的 tile 坐标；前端面向格交互即"隔一格"；`item_id` 决定树种，缺省/旧 `tree_seed` 按橡树 oak 兼容） |
| 返回示例 | `{"grove": {…树林全量状态（含农场林角树）}, "inventory": [……]}` |
| 错误码 | `401`；`409` 目标不在可种树区域（树林/农场林角）/ 离自己太近，没法种 / 该位置已被占用 / 树种不足 |

### 3.14 树林拾取（M25）

| 项目 | 内容 |
|------|------|
| 方法 | `POST` |
| 路径 | `/api/grove/pickup` |
| 功能 | 拾取落地实体进背包（M26：不限定地图，按实体 `map` 字段在树林或农场拾取）：`kind=forage`（每日采集物，只在树林：向日葵/木材/石头/矿石）或 `kind=drops`（落地树种子/枯树掉落的木材）；树种子按品种分别堆叠上限 20（超出 409） |
| 请求参数 | `{"kind": "forage", "id": 12}`（实体 id，来自 grove 状态） |
| 返回示例 | `{"grove": {…}, "inventory": [……], "picked": {"item": "sunflower", "x": 17, "y": 14}}` |
| 错误码 | `401`；`409` 该物品已不在了 / 树种已达堆叠上限（20）；`422` kind 非法 |

### 3.15 小树林数据与规则（M25）

- **配置**（`game_config.json` 的 `grove` 段，经 `/api/world/config` 下发）：区域 `area`（x1..x2=4..25, y1..y2=3..16）、树苗 `sapling`（每 2 天长一档共 3 档，绘制缩放 0.35/0.45/0.55）、成年树存活天数 `grown_life_days`（8~12，每棵创建时随机）、老树 `old_days`=2、枯萎 `withered_days`=1、树种掉落 `seed_drop`（25% 概率、5×5 邻域、每天全局限 3）、三树种种子的 `tree_species`（maple/sprout/oak → `tree_seed_maple|tree_seed_sprout|tree_seed_oak`，名"枫树种子/青冠树种子/橡树种子"，各堆叠上限 20；旧 `tree_seed` 条目保留兼容旧档）、采集物 `forage`（每天随机 6~8 个：向日葵 15 金/木材 8 金/石头 6 金/矿石 25 金；其中矿石按 `ore_daily` 每天固定刷 1~2 个，稀有度高于其余采集物）。
- **树种遗传（视觉定稿）**：树实体新增 `species` 字段（`maple`=枫树 FarmRPG / `sprout`=青冠树 Sprout / `oak`=橡树 Sunnyside）；`ensure_grove` 初始树与枯树补苗均随机三选一混排；树下掉落按母树 `species` 掉对应种子（旧档无 `species` 字段按 `oak`）；种树按请求 `item_id` 决定 `species`（旧 `tree_seed` 兼容按 oak）；三种树共用同一套生长/老化/枯萎生命周期，绘制时按品种选贴图（等比宽、统一显示高）。
- **农场林角（M26）**：`grove.farm_grove` = `{map: "farm", area: x1..x2=24..30, y1..y2=12..17}`。手持树种在农场该区域内的空草地也可按 E 种树；农场树实体 `map="farm"` 与树林树存于同一 `save.maps.grove.trees`，生命周期/掉木材/掉树种/新苗补位逻辑完全一致（掉落与补位均发生在树所在区域内），树干碰撞与树冠遮挡表现一致。
- **农场空白装饰（M26）**：`save.maps.farm_deco`（旧存档缺失时 GET /api/save 按 `grove.farm_deco` 配置随机生成并落库）：`{"items": [{"x","y","kind": "bush|stone|flower|tree"}]}`，灌木/石块/成年树占格碰撞、花丛仅视觉；生成时避开主路、农舍门口、农田区边缘、农场林角（blocked 矩形见 config），装饰不可交互、不参与结算。
- **存档字段**（`save.maps.grove`，JSON 列；旧存档缺失时 GET /api/save 自动按初始布局随机生成并落库：成年树 6~8 棵 + 树苗 4~6 棵，树间切比雪夫距离 ≥2；旧存档树实体无 `map` 字段按 `"grove"` 处理）：

```json
{
  "next_id": 3,
  "trees":  [{"id": 1, "map": "grove|farm", "species": "maple|sprout|oak", "x": 10, "y": 6,
              "stage": "sapling|grown|old|withered", "sapling_stage": 0, "days_in_stage": 0, "life_left": 10}],
  "forage": [{"id": 2, "x": 8, "y": 5, "item": "sunflower|wood|stone"}],
  "drops":  [{"id": 3, "map": "grove|farm", "x": 11, "y": 7, "item": "tree_seed_maple|tree_seed_sprout|tree_seed_oak|tree_seed|wood"}]
}
```

- **生命周期**：挂在睡觉过日结算（`/api/game/sleep`）里逐树独立推进——树苗每 2 天 `sapling_stage`+1，满 3 档转 `grown` 并随机 8~12 天寿命；`grown` 每天 `life_left`-1，归零转 `old`（贴图偏黄褐）；`old` 2 天后转 `withered`（灰褐枯树观感）；`withered` 1 天后消失，脚下掉落 1 个木材（拾取方式同采集物）并在随机空位长出新树苗。不浇水、不结果、不可砍伐。
- **树种子/采集物经济**：`tree_seed_maple|tree_seed_sprout|tree_seed_oak`（含旧 `tree_seed`）不可购买、不可出售（sell 返回 409）；采集物与木材可在杂货店按 `sell_price` 出售（`/api/shop/sell` 已扩展）。树干占格碰撞（树所在格实心；**树苗为半格碰撞**：仅整格中心 16×16 区域实心，视觉与碰撞更匹配）、树冠按纵深排序绘制（人物经过被树冠遮挡）。

---

## 4. NPC 智能体接口（1 个）

### 4.1 NPC 对话

| 项目 | 内容 |
|------|------|
| 方法 | `POST` |
| 路径 | `/api/npc/chat` |
| 功能 | 智能体对话主入口：组装人设 + 世界观 RAG 检索片段 + 游戏状态 + 会话历史 → 调用 LLM → 执行工具调用 → 返回回复与副作用 |
| 请求参数 | 见下 |
| 返回示例 | 见下 |
| 错误码 | `401`；`404` npc_id 不存在；`409` 赠送物品不在背包 / 今日已送过（M8）；`422` message 为空；`500` LLM 不可用且无兜底 |

**请求参数：**

```json
{
  "npc_id": "ai_yi",
  "message": "奶奶，我的萝卜什么时候能收呀？",
  "gift_item_id": null
}
```

> `gift_item_id` 可选：赠送礼物时不走自由文本，由前端显式传入。后端**确定性执行**送礼（扣物品、按偏好表加分、写入 NPC 记忆），再把"刚收到了礼物"作为上下文交给 LLM 生成回应——好感度数值不依赖 LLM 输出，防止模型幻觉改数值。
> **可送礼物品范围（M26）**：4 种农产品（`crop_id`）+ 树林采集物 向日葵/木材/石头/矿石（`grove.forage.items`）；树种子 `tree_seed_*`（含旧 `tree_seed`）不可作为礼物（409）。好感规则不变：`preferred_gifts` 命中 +8、其他 +3、每位 NPC 每日限 1 份。非常规礼物（木材/石头等）由 LLM 按 NPC 人设即兴回应，不提供固定台词。

**返回示例（普通对话 + NPC 自主调用了查询农场工具）：**

```json
{
  "reply": "哎哟，你那块萝卜浇过水了，明天就能收啦，到时候给奶奶留两根。",
  "fallback": false,
  "gold": 50,
  "favor": {"points": 12, "delta": 0, "level": 1, "level_name": "陌生"},
  "actions": [
    {"type": "query_farm", "summary": "农田有 3 块萝卜，2 块已浇水，最快明天成熟"}
  ]
}
```

> `gold`：对话可能触发里程碑奖励，返回最新金币供前端同步 HUD。

**返回示例（送礼 + 升档触发里程碑）：**

```json
{
  "reply": "哎呀，萝卜！奶奶最爱这个了，谢谢你呀。咱们这下更熟啦。",
  "fallback": false,
  "gold": 80,
  "favor": {"points": 23, "delta": 8, "level": 2, "level_name": "相识"},
  "actions": [
    {"type": "gift", "item_id": "radish", "favor_delta": 8, "summary": "赠送了萝卜×1，好感 +8"},
    {"type": "milestone", "summary": "好感达到 20，获得 30 金币奖励"}
  ]
}
```

**返回示例（对话中达成任务，NPC 调用接受任务工具）：**

```json
{
  "reply": "村里正缺一批土豆，你要是能弄来 3 个，我给你记一功。",
  "fallback": false,
  "favor": {"points": 30, "delta": 0, "level": 2, "level_name": "相识"},
  "actions": [
    {"type": "task_offered", "task": {"task_id": "t_9c3d", "title": "土豆囤货", "npc_id": "lao_liu", "item_id": "potato", "count": 3, "reward_gold": 50, "reward_favor": 8}}
  ]
}
```

**服务端行为约定：**

| 事项 | 约定 |
|------|------|
| 会话隔离 | 每个（用户, NPC）组合独立会话，保留最近 6 轮（12 条消息，M12），存 MySQL |
| 消息结构 | 系统指令（NPC 角色卡，来自 world config 的 NPC 配置 + 游戏状态摘要 + 长期记忆）始终为第一条消息；会话历史成对保留或丢弃（M12）；每次请求前服务端终端打印本次完整消息列表 |
| 工具调用 | ReAct 循环最多两轮（超时强制收尾）。工具：`query_farm_state`（农场概况+金币，M11 口径）、`search_village_lore`（Chroma 向量检索 top3 片段，模型判断世界观问题时调用）、`give_gift`、`accept_task`、`save_player_memory`（M19）、`confess_love`（M24）。每轮调用服务端终端打印（轮次/工具/参数/结果摘要）；`query_farm_state` 与 `gift`/`task_accepted`/`lover` 写入 `actions` |
| 告白与恋人（M24） | `confess_love`：玩家告白时模型必须调用；同时服务端对告白意图做确定性预检（正则识别），识别命中即直接执行告白校验并以系统提示把判定结果注入对话，保证恋人状态不依赖模型行为。服务端校验好感 ≥ 挚友线（`favor_levels` 最高档阈值，默认 100）：未达标返回失败（模型委婉拒绝，好感不变）；达标写入 `backend/data/memory/{user_id}_{npc_id}.json` 顶层 `lover: true`（跨会话持久，仅成功一次），返回成功并在 `actions` 追加 `{"type": "lover", "summary": "你们成为恋人了"}`；已是恋人时重复告白返回已有恋人提示。`lover=true` 后所有对话（含新会话）系统提示注入恋人关系，NPC 按 persona 恋人线生成称呼与语气 |
| 长期记忆（M19） | 玩家偏好/目标经模型确认后由 `save_player_memory` 工具提取，按类别（偏好/目标/其他）存 `backend/data/memory/{user_id}_{npc_id}.json`；同（用户, NPC, 类别）仅保留最新一条并记录时间，超 30 天过期不注入；每次请求前注入系统指令并终端打印。送礼记录（游戏日）同文件持久化，用于 M8 每日限 1 次校验 |
| 世界观检索（D7） | 语料 `village_lore.md` 按二级标题分片（8 片），智谱 embedding-3 向量化存 ChromaDB（`backend/data/chroma`）；模型经 `search_village_lore` 工具按需检索 top3 片段；检索不到不编造 |
| 基础链路范围（5A） | 5A 已实现：状态注入、6 轮会话、角色卡（world config 的 `persona` 字段）、终端打印、M13 降级。送礼/工具调用/长期记忆/RAG 在 5B 实现，基础版 `actions` 恒为 `[]`、`favor.delta` 恒为 0 |
| 游戏状态注入 | 日期、时段、好感度等级、农场概况（M11：农场+金币，背包仅汇总） |
| 兜底（M13） | LLM 失败/超时返回 `fallback: true`，`reply` 为该 NPC 固定台词，无任何状态副作用 |
| 任务上限 | NPC 经工具发布任务时校验进行中任务 <3（M10），超出则工具返回失败，NPC 改口 |
| 好感里程碑 | 好感跨过 `favor_milestones` 阈值（20/50/100）时服务端一次性发放 30/80/150 金币（每 NPC 每档仅一次，幂等）：送礼通道当场发放并写入 `actions`；任务交付通道在 deliver 响应 `milestones` 字段返回。已发放档位持久化于 `backend/data/memory/{user_id}_{npc_id}.json` |
| 升档提及标记 | 好感等级高于上次对话记录时，系统指令自动注入"主动向玩家提及升档"提示（如克林变朋友后话变多），NPC 自然表达态度变化；已提及档位持久化于记忆文件 |

---

## 5. 接口总数

| 分组 | 数量 | 接口 |
|------|------|------|
| 1. 认证 | 3 | register / login / me |
| 2. 存档 | 3 | GET save / PUT save / world config |
| 3. 游戏功能 | 14 | 商店×2、农场×4、睡觉×1、任务×3、工具升级×1、好感度×1、树林×2（种树/拾取，M25） |
| 4. NPC 智能体 | 1 | chat |
| **合计** | **21** | |

## 6. 补充说明（已于 2026-12-24 全部确认）

1. **农场动作 4 个接口（3.3~3.6）+ 睡觉过日（3.7）**：你的清单未覆盖，但按 project_rules"业务规则与数据校验全部在后端"，锄地/播种/浇水/收获/日期推进必须由服务端校验与结算，否则客户端 PUT 存档可伪造"成熟作物"。故新增这 5 个接口，存档中的瓦片与天数转为服务端字段。
2. **错误码 409**：你约定了 401/404/422，但"金币不足、任务已满、用户名重复"等业务冲突需要独立语义，故新增 409。
3. **送礼通道**：送礼不走自由文本，而是 chat 请求的可选字段 `gift_item_id`，好感度由后端确定性计算，LLM 只负责生成回应。
4. **任务流**：NPC 对话产生任务（`offered`）→ 玩家在任务列表接取（3.9，`active`）→ 交付（3.10，`completed`）。
