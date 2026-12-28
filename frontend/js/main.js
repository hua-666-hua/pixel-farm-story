// ===== 入口：登录流程、时钟系统（夜晚停表）、rAF 主循环、睡觉/农田/经济面板接线 =====
import { getToken, getSave, savePlayerPos, saveToolIndex, clearToken, gameSleep,
         getWorldConfig, shopBuy, shopSell, listTasks, acceptTask,
         deliverTask, upgradeTool, npcChat,
         listSaves, selectSave, deleteSave } from "./api.js?v=t34";
import { TILE, getMap, entryPos, HOUSE_DOOR } from "./world.js?v=t34";
import { player, setPos, update as updatePlayer } from "./player.js?v=t34";
import { updateCamera, draw, setPanorama, camera, setPlayerAppearance } from "./render.js?v=t34";
import { initCats, updateCats, catNear, cats } from "./cats.js?v=t34"; // 任务七：流浪猫彩蛋
import { initFarmAnimals, updateFarmAnimals } from "./farm_animals.js?v=t34"; // 任务B：养殖角氛围动物
import { initInput, consumePressed, clearPressed } from "./input.js?v=t34";
import { initUI, showLogin, showGame, showLobby, updateHud, setPeriod, setDay,
         showSleepModal, isModalOpen, showDayTransition, toast,
         setGold, setPlayerName, setSleepyHint, openPanel, closePanel, refreshPanel,
         renderShopPanel, renderTaskPanel, renderSmithPanel, renderJournal,
         renderBackpackPanel, renderChatPanel, renderGiftPanel,
         renderAchievementsPanel, renderTaskTracker,
         showFaintOverlay, hideFaintOverlay, spawnFadeIn, initDayDial, updateDayDial } from "./ui.js?v=t34";
import { HOTBAR, farm, setTilesFromSave, setInventory, setToolLevels, selectTool,
         tryFarmAction, itemCount, updateHotbarFor, setGrowDays } from "./farm.js?v=t34";
import { npcs, initNpcs, updateNpcs, npcNear, setOfferedNpcs, setNpcFavor, setNpcFavorOne } from "./npc.js?v=t34";
import { grove, setGroveFromSave, groveActionKind, tryGroveAction } from "./grove.js?v=t34";
import { maybePlayOpening, cinematicActive, playLevelUpCinematic, panoramaCamera,
         playAchievementQueue } from "./cinematic.js?v=t34";
import { updateSeason } from "./season.js?v=t34"; // 任务三：季节由天数推导（纯展示）
import { loadSprites, ASSET_MAP } from "./assets.js?v=t34";

const ctx = document.getElementById("game").getContext("2d", { alpha: false });
console.log("[main] 版本 t34（若控制台无此行说明浏览器缓存了旧模块，请 Ctrl+F5 强刷）");
ctx.imageSmoothingEnabled = false; // 像素贴图阶段避免模糊

let running = false;
let lastTime = 0;

// ===== 世界配置（GET /api/world/config）：作物价格/任务/工具价格，不硬编码 =====
const world = {
  cfg: null,       // world config 原始对象
  itemNames: {},   // item_id -> 显示名（种子+农产品+采集物）
  npcNames: {},    // npc_id -> 显示名
  giftIds: [],     // M26 可送礼物品集合（农产品+采集物，树种除外）
};
const state = { gold: 0, tasks: [], shopMode: "buy", playerName: "新农夫",
                achievements: [] };

async function loadWorldConfig() {
  world.cfg = await getWorldConfig();
  for (const c of world.cfg.crops) {
    world.itemNames[c.seed_id] = `${c.name}种子`;
    world.itemNames[c.crop_id] = c.name;
  }
  for (const n of world.cfg.npcs) world.npcNames[n.npc_id] = n.name;
  initNpcs(world.cfg.npcs); // NPC 走动实体（日程/坐标来自配置）
  initCats(document.getElementById("game")); // 任务七：流浪猫（客户端随机，点击命中检测挂 canvas）
  initFarmAnimals(document.getElementById("game")); // 任务B：养殖角动物（点击命中检测挂 canvas）
  setGrowDays(Object.fromEntries(world.cfg.crops.map((c) => [c.crop_id, c.grow_days])));
  // M25 树林物品名（三树种子 + 采集物），供背包/商店/拾取提示显示
  const g = world.cfg.grove || {};
  for (const sc of Object.values(g.tree_species || {})) {
    world.itemNames[sc.item_id] = sc.name;
  }
  if (g.tree_seed) world.itemNames[g.tree_seed.item_id] = g.tree_seed.name; // 旧档兼容
  for (const f of (g.forage && g.forage.items) || []) {
    world.itemNames[f.item_id] = f.name;
  }
  // M26 可送礼物品集合：4 种农产品 + 采集物（向日葵/木材/石头/矿石），树种子除外
  const seedIds = new Set(Object.values(g.tree_species || {}).map((sc) => sc.item_id));
  if (g.tree_seed) seedIds.add(g.tree_seed.item_id);
  world.giftIds = world.cfg.crops.map((c) => c.crop_id)
    .concat(((g.forage && g.forage.items) || []).map((f) => f.item_id))
    .filter((id) => !seedIds.has(id));
}

// ===== 前端时钟：白天 40 秒 → 夜晚停表（不再自动过天，天数只在睡觉时+1，M21） =====
const clock = {
  elapsed: 0,      // 距上次睡觉的实际秒数（睡觉时上报后端）
  nightSeconds: 0, // 进入夜晚后的停留秒数（>20 出困意提示）
  period: "day",
  faintTriggered: false, // 本次夜晚是否已触发晕倒（防止重复）
};

function updateClock(dt) {
  if (clock.period === "night") {
    clock.nightSeconds += dt;
    clock.elapsed = 40 + clock.nightSeconds; // 夜晚可睡觉，上报值 ≥40 必过服务端校验
    if (clock.nightSeconds >= 20) setSleepyHint(true);
    // M22：夜晚停留超过 faint_after_night_seconds（默认 40）仍未睡觉 → 自动晕倒
    const faintAfter = (world.cfg && world.cfg.time
      && world.cfg.time.faint_after_night_seconds) || 40;
    if (clock.nightSeconds >= faintAfter && !clock.faintTriggered) {
      clock.faintTriggered = true;
      doFaint();
    }
    return; // 夜晚停表：等待玩家睡觉过日
  }
  clock.elapsed += dt;
  if (clock.elapsed >= 40) {
    clock.elapsed = 40;
    clock.period = "night";
    clock.nightSeconds = 0;
    setPeriod(true);
  }
}

// ===== 主循环 =====
function loop(now) {
  if (!running) return;
  const dt = Math.max(0, Math.min((now - lastTime) / 1000, 0.1)); // 帧率无关，切页签不跳变；下限 0 防 rAF 时间戳回跳（headless/强帧环境下可出现）导致 alpha/clock 倒退
  lastTime = now;

  // 开场演出播放期间时钟冻结（cinematicActive 由 cinematic.js 提供）
  if (!isModalOpen() && !cinematicActive()) {
    updatePlayer(dt);
    checkAutoMapSwitch(getMap(player.map)); // 走进出口格自动过图（含防抖）
    updateClock(dt);
    updateNpcs(dt, clock.period); // NPC 踱步/夜晚归所
    updateCats(dt, clock.period); // 任务七：流浪猫溜达/夜晚回农舍
    updateFarmAnimals(dt, clock.period); // 任务B：养殖角动物溜达/夜晚进舍
    updateDayDial(clock.elapsed, clock.period === "night"); // 昼夜转盘传值（重绘节流在 ui 层）
  }
  // 任务二：开场播放期间渲染村庄地图全景（镜头自商店横移至花园循环），隐藏玩家、强制白天光照
  let map;
  if (cinematicActive()) {
    setPanorama(true);
    const p = panoramaCamera(now);
    camera.x = p.x;
    camera.y = p.y;
    draw(ctx, getMap("village"), false);
    map = getMap(player.map);
  } else {
    setPanorama(false);
    map = getMap(player.map);
    updateCamera(map);
    draw(ctx, map, clock.period === "night");
  }

  if (isModalOpen()) {
    if (consumePressed("Escape")) closePanel(); // Esc 关闭面板
    clearPressed(); // 丢弃面板打开期间的积压按键
    requestAnimationFrame(loop);
    return;
  }
  if (consumePressed("KeyE")) {
    handleE(map);
  }
  // J：只读任务日志；B：背包面板（M16）
  if (consumePressed("KeyJ")) {
    openJournal();
  }
  if (consumePressed("KeyB")) {
    openBackpack();
  }
  // 数字键 1-9 切换手持，数字键 0 选空手槽（HOTBAR 末位）
  for (let i = 0; i < HOTBAR.length; i++) {
    if (consumePressed(`Digit${i + 1}`)) {
      selectTool(i);
      saveToolIndex(i); // 手持槽索引随存档持久化（fire-and-forget）
    }
  }
  if (consumePressed("Digit0")) {
    const handIdx = HOTBAR.length - 1;
    selectTool(handIdx);
    saveToolIndex(handIdx);
  }
  requestAnimationFrame(loop);
}

// E 键优先级：NPC 面板 > 撸猫 > 树林/农场林角拾取与种树 > 农舍睡觉 > 农田动作
// （地图切换改为走进出口格自动触发，不再按 E）
function handleE(map) {
  if (isModalOpen()) return; // 面板打开期间禁用对话交互键（防连按重入）
  const npc = npcNear(player);
  if (npc) {
    openChat(npc); // 所有 NPC 统一进入对话面板（面板内可跳转商店/任务/升级）
    return;
  }
  // 撸猫：按 E 叫声气泡（养殖角动物不参与 E 交互，仅氛围走动+点击叫声）
  const cat = catNear(player);
  if (cat) {
    cat.bubbleT = 1.6; // 撸猫：喵~ 气泡 1.6 秒淡出（与点击命中同款）
    return;
  }
  if (groveActionKind()) { // M26：树林拾取/种树 + 农场林角种树/拾取落地物
    tryGroveAction();
    return;
  }
  if (player.map === HOUSE_DOOR.map
      && Math.hypot(player.x - HOUSE_DOOR.x, player.y - HOUSE_DOOR.y) <= 48) {
    showSleepModal(doSleep);
    return;
  }
  tryFarmAction();
}

// ===== 地图自动切换：玩家靠近出口格（路牌，1.5 格半径）自动切到对图入口格 =====
// 防抖：切换后处于"未武装"状态，必须先离开触发半径再进入才允许再次触发，
// 防止站在边界上原地来回弹跳（路牌格实心，玩家实际站在相邻格触发）
const SWITCH_RADIUS = 48;
let switchArmed = true;

function checkAutoMapSwitch(map) {
  let target = null;
  for (const sign of map.signs) {
    const sx = sign.col * TILE + TILE / 2;
    const sy = sign.row * TILE + TILE / 2;
    if (Math.hypot(player.x - sx, player.y - sy) <= SWITCH_RADIUS) {
      target = sign;
      break;
    }
  }
  if (!target) {
    switchArmed = true; // 离开触发区 → 重新武装
    return;
  }
  if (!switchArmed) return; // 刚切换过：等待玩家离开触发区
  switchArmed = false;
  switchMap(target.to, target.entry);
  spawnFadeIn(0.3); // 切换瞬间 0.3s 淡入防生硬
}

async function switchMap(toMap, entry) {
  const pos = entryPos(toMap, entry.col, entry.row);
  setPos(pos.x, pos.y, toMap);
  try {
    await savePlayerPos(toMap, pos.x, pos.y); // api.md：切换地图位置入存档
  } catch (e) {
    toast(`位置保存失败: ${e.message}`);
  }
}

// ===== 睡觉：上报经过秒数 → 过天结算 → 黑屏过渡 → 刷新存档 =====
async function doSleep(confirmed) {
  if (!confirmed) return;
  let resp;
  try {
    resp = await gameSleep(Math.floor(clock.elapsed));
  } catch (e) {
    toast(e.message); // 如"时间尚早"（白天早段）
    return;
  }
  finishDayTransition(resp);
}

// ===== 自动晕倒（M22）：夜晚超过 faint_after_night_seconds 未睡 → 黑屏 → 晕倒入睡扣罚金 =====
async function doFaint() {
  showFaintOverlay();
  let resp;
  try {
    await new Promise((r) => setTimeout(r, 1400)); // "你困倒了……"黑屏停留
    resp = await gameSleep(Math.floor(clock.elapsed), true);
  } catch (e) {
    hideFaintOverlay();
    toast(e.message);
    // 保持 faintTriggered=true：本夜晚不再重试（避免逐帧重发），白天后自动复位
    return;
  }
  if (typeof resp.gold === "number") setGold(resp.gold);
  if (resp.penalty_gold > 0) toast(`晕倒罚金：-${resp.penalty_gold} 金币`);
  finishDayTransition(resp); // 复用同一黑屏层显示"第 X 天"
}

// 过天结算收尾：时钟复位 → 黑屏"第 X 天" → 刷新存档
function finishDayTransition(resp) {
  // 过日结算响应自带最新 maps（耕地退化/生长/浇水重置已结算）：
  // 立即重建瓦片与树林渲染，不依赖下方二次 getSave（其失败会导致视觉残留旧 tilled）
  setTilesFromSave(resp.maps);
  setGroveFromSave(resp.maps, world.itemNames);
  handleNewlyUnlocked(resp.newly_unlocked); // 任务三：过天结算成就（金币/好感/过冬/全作物）
  clock.elapsed = 0;
  clock.nightSeconds = 0;
  clock.period = "day";
  clock.faintTriggered = false;
  setPeriod(false);
  setSleepyHint(false);
  showDayTransition(resp.day, async () => {
    updateSeason(resp.day, world.cfg && world.cfg.season); // 任务三：跨天同步季节（HUD/色罩/聊天语境）
    setDay(resp.day);
    spawnAt(); // 新的一天：在农舍门口醒来
    spawnFadeIn();
    try {
      const save = await getSave();
      applySave(save); // 生长结算/浇水重置以服务端为准
    } catch (e) {
      toast(`刷新存档失败: ${e.message}`);
    }
  });
}

// ===== 商店（皮爷） =====
function applyGoldInventory(resp) {
  state.gold = resp.gold;
  setGold(resp.gold);
  setInventory(resp.inventory);
  updateHotbarFor();
}

function openShop() {
  state.shopMode = "buy";
  openPanel("皮氏杂货 · 商店", renderShop);
}

function renderShop() {
  renderShopPanel(world.cfg, state.shopMode, {
    gold: state.gold,
    itemCount,
    onTab(mode) { state.shopMode = mode; refreshPanel(); },
    async onBuy(itemId) {
      try {
        applyGoldInventory(await shopBuy(itemId, 1));
        toast(`购买成功`);
        refreshPanel();
      } catch (e) {
        toast(e.message); // 如"金币不足"
      }
    },
    async onSell(itemId) {
      try {
        const resp = await shopSell(itemId, 1);
        applyGoldInventory(resp);
        handleNewlyUnlocked(resp.newly_unlocked); // 任务三：卖出金币类成就
        toast(`出售成功`);
        refreshPanel();
      } catch (e) {
        toast(e.message); // 如"库存不足"
      }
    },
  });
}

// ===== 任务（老刘） =====
async function fetchTasks() {
  const resp = await listTasks();
  state.tasks = resp.tasks;
  setOfferedNpcs(state.tasks); // 同步 NPC 头顶"!"标记
  refreshTracker(); // 同步常驻任务追踪栏
  return state.tasks;
}

// 常驻任务追踪栏：任务列表变化即时刷，物品进度由定时器低频跟随背包刷新
function trackerCtx() {
  return {
    itemCount,
    itemName: (id) => world.itemNames[id] || id,
    npcName: (id) => world.npcNames[id] || id,
  };
}

function refreshTracker() {
  renderTaskTracker(state.tasks, trackerCtx());
}

setInterval(() => { // 背包变动后追踪栏进度跟随（2 秒低频重建，DOM 极小可忽略）
  const gamePage = document.getElementById("game-page");
  if (gamePage && !gamePage.hidden && state.tasks.length) refreshTracker();
}, 2000);

function openTaskPanel() {
  openPanel("村长老刘 · 任务委托", async () => {
    try {
      renderTaskPanel(await fetchTasks(), taskCtx());
    } catch (e) {
      toast(e.message);
    }
  });
}

function taskCtx() {
  return {
    itemCount,
    itemName: (id) => world.itemNames[id] || id,
    npcName: (id) => world.npcNames[id] || id,
    async onAccept(taskId) {
      try {
        await acceptTask(taskId);
        toast(`已接取任务「${taskTitle(taskId)}」`);
        refreshPanel();
      } catch (e) {
        toast(e.message); // 如"任务已接取"/"进行中的任务已满"
      }
    },
    async onDeliver(taskId) {
      const task = state.tasks.find((t) => t.task_id === taskId);
      try {
        const resp = await deliverTask(taskId);
        applyGoldInventory(resp);
        handleNewlyUnlocked(resp.newly_unlocked); // 任务三：首个任务成就
        const npc = task ? world.npcNames[task.npc_id] || "村民" : "村民";
        const gold = task ? task.reward_gold : "";
        const favor = task ? task.reward_favor : "";
        let msg = `交付成功！获得 ${gold} 金币，${npc} 好感度 +${favor}`;
        if (resp.milestones && resp.milestones.length) {
          const total = resp.milestones.reduce((s, m) => s + m.gold, 0);
          msg += `；好感里程碑奖励 +${total} 金币`;
        }
        toast(msg);
        refreshPanel();
      } catch (e) {
        toast(e.message); // 如"交付物数量不足"
      }
    },
  };
}

function taskTitle(taskId) {
  const t = state.tasks.find((t) => t.task_id === taskId);
  return t ? t.title : taskId;
}

// ===== 对话面板（NPC 智能体）：气泡历史/好感条/送礼/任务与商店入口 =====
// 历史仅本次前端会话内（后端无会话查询接口）；好感与 actions 由 chat 响应驱动
const chat = {
  logs: {},     // npc_id -> [{role:'user'|'npc', text, actions}]
  favor: {},    // npc_id -> {points, level, level_name}
  npcId: null,
  view: "chat", // chat | gift（送礼物品选择视图）
  sending: false,
  seq: 0,       // 请求序号：响应返回时只接受最新序号，过期响应丢弃
};

function chatNpc() {
  return npcs.find((n) => n.npc_id === chat.npcId)
    || { npc_id: chat.npcId, name: world.npcNames[chat.npcId] || chat.npcId,
         role: "", color: "#9aa0a6", panel: null, extraLabel: null };
}

function openChat(npc) {
  if (isModalOpen()) return; // 面板打开期间连按 E 不重复打开/发请求
  chat.npcId = npc.npc_id;
  chat.view = "chat";
  if (!chat.logs[npc.npc_id]) chat.logs[npc.npc_id] = [];
  openPanel("", renderChatView); // 顶部不再显示大标题，NPC 信息在左侧栏
}

function renderChatView() {
  if (chat.view === "gift") {
    const npc = chatNpc();
    renderGiftPanel(npc, {
      inventoryItems: farm.inventory,
      itemName: (id) => world.itemNames[id] || id,
      giftIds: world.giftIds, // M26 全部可送礼物品（树种除外）
      cropIdOf(itemId) {
        const c = world.cfg.crops.find((c) => c.crop_id === itemId || c.seed_id === itemId);
        return c ? c.crop_id : null;
      },
      sending: chat.sending,
      onGift(itemId) {
        const name = world.itemNames[itemId] || itemId;
        sendChat(`（送给${npc.name}一份${name}）`, itemId);
      },
      onBack() { chat.view = "chat"; renderChatView(); },
    });
    return;
  }
  const npc = chatNpc();
  renderChatPanel(npc, {
    favor: chat.favor[chat.npcId] || null,
    favorLevels: world.cfg ? world.cfg.favor_levels : [],
    history: chat.logs[chat.npcId] || [],
    sending: chat.sending,
    extraLabel: npc.extraLabel,
    playerName: state.playerName, // 任务二：对话面板显示玩家名
    onSend: (text) => sendChat(text),
    onOpenGift() { chat.view = "gift"; renderChatView(); },
    onOpenExtra() { openExtraPanel(npc); },
  });
}

function openExtraPanel(npc) {
  if (npc.panel === "shop") openShop();
  else if (npc.panel === "tasks") openTaskPanel();
  else if (npc.panel === "smith") openSmithPanel();
}

async function sendChat(text, giftItemId = null) {
  if (!text || chat.sending || !chat.npcId) return;
  const npcId = chat.npcId;
  const log = chat.logs[npcId];
  const seq = ++chat.seq; // 本次请求序号
  chat.sending = true;
  log.push({ role: "user", text });
  renderChatView();
  try {
    const resp = await npcChat(npcId, text, giftItemId);
    if (seq !== chat.seq) return; // 过期响应：已 newer 请求，直接丢弃
    log.push({ role: "npc", text: resp.reply, actions: resp.actions || [] });
    // 好感升档演出：旧档已知且档位提升时触发（首次对话无旧档不演；同档只演一次）
    const prevFavor = chat.favor[npcId];
    if (resp.favor && prevFavor && resp.favor.level > prevFavor.level) {
      playLevelUpCinematic(chatNpc(), prevFavor, resp.favor,
        (world.cfg && world.cfg.favor_levels) || []);
    }
    chat.favor[npcId] = resp.favor;
    setNpcFavorOne(npcId, resp.favor.points); // 好感同步到头顶爱心气泡
    if (typeof resp.gold === "number") {
      state.gold = resp.gold;
      setGold(resp.gold); // 里程碑金币到账即时刷新 HUD
    }
    handleNewlyUnlocked(resp.newly_unlocked); // 任务三：告白成功成就
    if ((resp.actions || []).some((a) => a.type === "task_accepted")) {
      try { await fetchTasks(); } catch { /* 任务状态下次打开面板再取 */ }
    }
    if (giftItemId) {
      chat.view = "chat"; // 送完回到对话视图看回复
      try { setInventory((await getSave()).inventory); updateHotbarFor(); } catch { /* 忽略 */ }
    }
  } catch (e) {
    if (seq !== chat.seq) return; // 过期响应的错误同样丢弃
    toast(e.message); // 如"今天已经送过礼物了（M8 每日限1次）"
    log.push({ role: "npc", text: `（${e.message}）` });
  } finally {
    if (seq === chat.seq) { // 仅最新请求负责收尾（发送态/重绘）
      chat.sending = false;
      renderChatView();
    }
  }
}

// J 键：只读任务日志
async function openJournal() {
  openPanel("任务日志（J）", async () => {
    try {
      renderJournal(await fetchTasks(), {
        itemCount,
        itemName: (id) => world.itemNames[id] || id,
        npcName: (id) => world.npcNames[id] || id,
      });
    } catch (e) {
      toast(e.message);
    }
  });
}

// B 键：背包面板（数据实时取自 farm.inventory，收获后自动同步刷新）
function openBackpack() {
  openPanel("背包（B）", () => {
    renderBackpackPanel(farm.inventory, {
      // 农产品 id === 作物 id；种子 id 为 xx_seed，映射回作物色值
      cropIdOf(itemId) {
        const c = world.cfg.crops.find((c) => c.crop_id === itemId || c.seed_id === itemId);
        return c ? c.crop_id : null;
      },
      itemName: (id) => world.itemNames[id] || id,
    });
  });
}

// ===== 工具升级（克林） =====
function openSmithPanel() {
  openPanel("克林铁匠铺 · 工具升级", () => {
    renderSmithPanel(world.cfg.tool_upgrade, farm.toolLevels, state.gold, {
      async onUpgrade(toolId) {
        const name = toolId === "hoe" ? "锄头" : "水壶";
        try {
          const resp = await upgradeTool(toolId);
          setToolLevels(resp.tool_levels);
          state.gold = resp.gold;
          setGold(resp.gold);
          toast(`${name}升级成功！作用范围 1×1 → 3×3`);
          refreshPanel();
        } catch (e) {
          toast(e.message); // 如"金币不足"/"该工具已升级"
        }
      },
    });
  });
}

// ===== 存档应用 =====
// 好感点数 → {points, level, level_name}（阈值取世界配置 favor_levels，与后端 GET /api/favor 同规则）
function favorInfo(points) {
  const levels = (world.cfg && world.cfg.favor_levels) || [];
  let cur = levels[0] || { level: 1, name: "陌生", threshold: 0 };
  for (const lv of levels) {
    if (points >= lv.threshold) cur = lv;
  }
  return { points, level: cur.level, level_name: cur.name };
}

function applySave(save) {
  state.gold = save.gold;
  setGold(save.gold);
  // 任务二：玩家名字（旧档无字段按"新农夫"）
  state.playerName = save.player_name || "新农夫";
  setPlayerName(state.playerName);
  // 任务三：已达成成就 [{id, day}]（图鉴数据源）
  state.achievements = save.achievements || [];
  // 任务二：按存档形象记录（FarmRPG 立绘/大厅小像按 appearance 取 player/player_brown）
  state.appearance = save.appearance === "long" ? "long" : "short";
  setPlayerAppearance(state.appearance); // 任务三：行走贴图随形象切换（short=黑发 / long=棕发）
  setTilesFromSave(save.maps);
  setGroveFromSave(save.maps, world.itemNames); // M25 树林实体同步
  setInventory(save.inventory);
  setToolLevels(save.tool_levels);
  setNpcFavor(save.favor); // NPC 好感 → 头顶爱心气泡
  // 对话面板好感初始化：读档即显示真实好感档位（此前面板初始显示 0/陌生，说过话才刷新）
  chat.favor = {};
  for (const [npcId, points] of Object.entries(save.favor || {})) {
    chat.favor[npcId] = favorInfo(points);
  }
  // 手持槽索引读档：越界或非法值一律钳制映射到空手槽（HOTBAR 末位），旧档 0~8 原义不变
  const handIdx = HOTBAR.length - 1;
  const idx = Number.isInteger(save.tool_index) ? save.tool_index : -1;
  farm.toolIndex = (idx >= 0 && idx < HOTBAR.length) ? idx : handIdx;
  updateHotbarFor();
}

// 出生点：农舍正门下方 1~2 格可通行处（config.spawn_point）；
// 登录/刷新与每个新的一天（睡觉醒来、晕倒醒来）统一在此出生，
// 不再读取存档 player_pos（字段照常写回，仅读取端不再使用）
function spawnAt() {
  const sp = world.cfg && world.cfg.spawn_point;
  const map = getMap(sp && sp.map); // 无效 map 会回退 farm（getMap 兜底）
  if (sp && sp.map && map.name === sp.map) {
    setPos(sp.x, sp.y, map.name);
  } else {
    setPos(HOUSE_DOOR.x, HOUSE_DOOR.y + 32, HOUSE_DOOR.map); // 缺省：门口下方一格
  }
}

async function startGame(save, isNewSlot = false) {
  if (!world.cfg) {
    try {
      await loadWorldConfig();
    } catch (e) {
      toast(`世界配置加载失败: ${e.message}`); // 商店/任务/升级面板依赖它
    }
  }
  try { await fetchTasks(); } catch { /* "!"标记下次打开面板时再取 */ }
  spawnAt(); // 统一出生在农舍门口（不用存档 player_pos）
  spawnFadeIn(); // 出生瞬间 0.5s 淡入
  const tcfg = world.cfg.time || {};
  initDayDial(tcfg.day_duration || 40, tcfg.night_duration || 20); // 昼夜转盘（时长来自 config）
  updateSeason(save.day, world.cfg.season); // 任务三：登录时按天数定季节
  updateHud(save);
  applySave(save);
  // 与存档时段衔接：夜晚存档停在夜晚，等待睡觉过日（M21）
  clock.elapsed = save.period === "night" ? 40 : 0;
  clock.nightSeconds = 0;
  clock.period = save.period === "night" ? "night" : "day";
  clock.faintTriggered = false;
  setPeriod(clock.period === "night");
  setSleepyHint(false);
  showGame();
  maybePlayOpening(isNewSlot); // 开场动画：新槽（新开局）必播含登记流程；老槽按 localStorage 标记
  if (!running) {
    running = true;
    lastTime = performance.now();
    requestAnimationFrame(loop);
  }
}

async function tryResumeWithToken() {
  if (!getToken()) return false;
  try {
    await loadLobby(); // 有登录态：回存档大厅（选槽后才进入游戏）
    return true;
  } catch {
    return false;
  }
}

// ===== 存档大厅（多存档槽位）=====
async function loadLobby() {
  try {
    const data = await listSaves();
    showLobby({
      username: data.username,
      currentSlot: data.current_slot,
      slots: data.slots,
      onEnter: enterSlot,
      onDelete: removeSlot,
    });
  } catch (err) {
    showLogin(`大厅加载失败：${err.message}`);
  }
}

// 选槽进入游戏：空槽由后端按初始状态新建，并强制播放开场登记流程。
// enterSeq 互斥：快速连点/演出期间返回大厅时，旧的进入链路作废，
// 防止旧槽的 getSave 后返回覆盖新槽瓦片（前端视觉与后端状态不一致的根源）
let enterSeq = 0;

async function enterSlot(slot) {
  const seq = ++enterSeq;
  try {
    const resp = await selectSave(slot);
    if (seq !== enterSeq) return; // 期间已切到其他槽/回大厅，放弃本次进入
    const isNewSlot = resp.save == null; // 空槽 = 新开局
    const save = await getSave();
    if (seq !== enterSeq) return; // 再次校验：getSave 返回时用户意图可能已变
    await startGame(save, isNewSlot);
  } catch (err) {
    toast(`进入存档失败：${err.message}`);
  }
}

// 删除存档：二次确认 → 删除 → 刷新大厅
async function removeSlot(slot) {
  if (!window.confirm(`确定删除第 ${slot} 号存档吗？此操作不可恢复。`)) return;
  try {
    await deleteSave(slot);
    toast(`第 ${slot} 号存档已删除`);
    loadLobby();
  } catch (err) {
    toast(`删除失败：${err.message}`);
  }
}

// 游戏内"退出"回大厅（保留登录态，不触发任何游戏结算）
function backToLobby() {
  running = false;
  ++enterSeq; // 作废仍在飞的 enterSlot 链路
  closePanel();
  loadLobby();
}

// ===== 事件接线 =====
window.addEventListener("auth:success", () => {
  loadLobby(); // 登录成功先进存档大厅（不再直接进游戏）
});

window.addEventListener("lobby:return", backToLobby);

window.addEventListener("auth:unauthorized", () => {
  running = false;
  clearToken();
  showLogin("登录已过期，请重新登录");
});

// 任务二：开场登记写入名字后即时刷新 HUD/面板显示
window.addEventListener("playername:set", (e) => {
  state.playerName = e.detail || "新农夫";
  setPlayerName(state.playerName);
});

// 任务三：开场登记选形象后即时切换行走贴图（applySave 先于开场按默认 short 执行）
window.addEventListener("appearance:set", (e) => {
  state.appearance = e.detail === "long" ? "long" : "short";
  setPlayerAppearance(state.appearance);
});

// ===== 成就（任务三）：达成动画 + 图鉴面板 =====
// 各结算点响应携带 newly_unlocked；farm/grove 侧通过 achv:unlocked 事件汇入
function handleNewlyUnlocked(list) {
  if (!Array.isArray(list) || !list.length) return;
  for (const a of list) {
    if (!state.achievements.some((x) => x.id === a.id)) {
      state.achievements.push({ id: a.id, day: a.day });
    }
  }
  playAchievementQueue(list);
}

window.addEventListener("achv:unlocked", (e) => handleNewlyUnlocked(e.detail));

function openAchievements() {
  // 再次点击可收起（面板开着时 toggle 关闭）
  if (!document.getElementById("panel-modal").hidden) {
    closePanel();
    return;
  }
  openPanel("成就图鉴", () => {
    const done = {};
    for (const a of state.achievements) done[a.id] = a.day;
    renderAchievementsPanel((world.cfg && world.cfg.achievements) || [], done);
  });
}

window.addEventListener("auth:logout", () => {
  running = false;
  showLogin();
});

// ===== 启动 =====
initUI(HOTBAR);
document.getElementById("btn-tasks")
  .addEventListener("click", openJournal); // HUD 任务按钮 → 任务日志面板（J 同款）
document.getElementById("btn-achievements")
  .addEventListener("click", openAchievements); // 任务三：HUD 成就图鉴入口
initInput();
loadSprites(); // 贴图异步加载，逐张就绪后渲染自动切换（失败回退色块，不阻塞）
tryResumeWithToken();

// 调试/自测钩子（控制台可用：__dbg.player / __dbg.farm / __dbg.state / __dbg.cats）
window.__dbg = { player, clock, farm, state, world, npcs, grove, cats };
