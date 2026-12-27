// ===== UI：登录/注册表单、错误提示、HUD、退出按钮 =====
import { login, register, clearToken, setToken } from "./api.js?v=t32";
import { USE_SPRITES, ASSET_MAP, assetPath, sprite } from "./assets.js?v=t32";
import { currentSeason } from "./season.js?v=t32"; // 任务三：HUD/转盘季节显示

// ===== 贴图图标：swatch 色块兜底，img 加载失败时露出底色 =====
function iconHtml(iconPath, fallbackColor) {
  if (USE_SPRITES && iconPath) {
    return `<span class="swatch icon-wrap" style="background:${fallbackColor || "#999"}">`
      + `<img src="${assetPath(iconPath)}" alt=""></span>`;
  }
  return fallbackColor ? `<span class="swatch" style="background:${fallbackColor}"></span>` : "";
}

// 作物 → 成熟果实贴图路径（FarmRPG 原生，generated/fr_*）
function cropIconPath(cropId) {
  const key = ASSET_MAP.cropKeyOf[cropId];
  return key ? `@generated/crops/fr_${key}_05.png` : null;
}

const $ = (id) => document.getElementById(id);

export function showLogin(message) {
  $("game-page").hidden = true;
  $("lobby-page").hidden = true;
  $("login-page").hidden = false;
  if (message) showAuthError(message);
}

export function showGame() {
  $("login-page").hidden = true;
  $("lobby-page").hidden = true;
  $("game-page").hidden = false;
  clearAuthError();
}

// ===== 存档大厅（多存档槽位）=====
// ctx: {username, currentSlot, slots: [{slot, save}], onEnter(slot), onDelete(slot), onLogout()}
export function showLobby(ctx) {
  $("login-page").hidden = true;
  $("game-page").hidden = true;
  $("lobby-page").hidden = false;
  $("lobby-user").textContent = ctx.username || "";
  const grid = $("lobby-grid");
  grid.innerHTML = "";
  for (const item of ctx.slots) {
    const cell = document.createElement("div");
    cell.className = "lobby-slot";
    if (item.slot === ctx.currentSlot) cell.classList.add("current");
    if (item.save) {
      const s = item.save;
      // 大厅小像：FarmRPG 立绘（黑发原色 / 棕发调色，按存档形象）
      const bg = USE_SPRITES
        ? `background-image:url('${assetPath(s.appearance === "long" ? "@generated/fr_player_brown_portrait.png" : "@generated/fr_player_portrait.png")}');`
        + `background-size:100% 100%;image-rendering:pixelated;` : "";
      cell.classList.add("occupied");
      cell.innerHTML = `
        ${item.slot === ctx.currentSlot ? '<span class="lobby-current-tag">上次游玩</span>' : ""}
        <div class="lobby-slot-head">
          <span class="lobby-avatar" style="${bg}"></span>
          <div>
            <div class="lobby-name">${escHtml(s.player_name)}</div>
            <div class="lobby-sub">第 ${s.day} 天 · ${escHtml(s.season)}</div>
          </div>
        </div>
        <div class="lobby-meta">金币 ${s.gold} · ${s.updated_at || ""}</div>
        <button type="button" class="btn-slot-del" title="删除该存档">×</button>`;
      const main = document.createElement("div");
      main.className = "lobby-slot-main";
      cell.prepend(main); // 整格可点（删除按钮除外）
    } else {
      cell.innerHTML = `
        <div class="lobby-empty">＋<span>新开档</span></div>
        <button type="button" class="btn-slot-del" title="删除该存档" hidden>×</button>`;
    }
    const del = cell.querySelector(".btn-slot-del");
    if (del && item.save) {
      del.addEventListener("click", (e) => { e.stopPropagation(); ctx.onDelete(item.slot); });
    }
    cell.addEventListener("click", () => ctx.onEnter(item.slot));
    grid.appendChild(cell);
  }
}

export function showAuthError(msg) {
  const el = $("auth-error");
  el.textContent = msg;
  el.hidden = false;
}

function clearAuthError() {
  const el = $("auth-error");
  el.textContent = "";
  el.hidden = true;
}

function setBusy(busy) {
  $("btn-login").disabled = busy;
  $("btn-register").disabled = busy;
}

async function submit(kind) {
  const username = $("inp-user").value.trim();
  const password = $("inp-pass").value;
  clearAuthError();
  if (!username || !password) {
    showAuthError("请输入用户名和密码");
    return;
  }
  setBusy(true);
  try {
    const fn = kind === "login" ? login : register;
    const data = await fn(username, password);
    if (data && data.token) setToken(data.token); // 保存 token（D2）
    window.dispatchEvent(new CustomEvent("auth:success", { detail: data }));
  } catch (e) {
    showAuthError(e.message); // 显示后端 detail 文案，如"用户名已存在"
  } finally {
    setBusy(false);
  }
}

export function updateHud(save) {
  setGold(save.gold);
  setPeriod(save.period === "night");
  if (save.day) $("hud-day").dataset.day = save.day;
}

export function setGold(gold) {
  $("hud-gold").textContent = `金币 ${gold}`;
}

// 玩家名字（任务二）：HUD 显示（旧档无字段按"新农夫"）
export function setPlayerName(name) {
  $("hud-name").textContent = name || "新农夫";
}

// 夜晚停留超 20 秒的困意提示（睡觉后隐藏）
export function setSleepyHint(visible) {
  $("hud-sleepy").hidden = !visible;
}

function setDayText(night) {
  const day = $("hud-day").dataset.day || "1";
  $("hud-day").textContent = `第 ${day} 天 · ${night ? "夜晚" : "白天"} · ${currentSeason().name}`;
}

// 转盘底部季节小字（仅变化时写 DOM，避免每帧重排）
function syncDialSeason() {
  const el = $("dial-season");
  const name = currentSeason().name;
  if (el.textContent !== name) el.textContent = name;
}

// 时段实时显示（前端时钟驱动）
export function setPeriod(night) {
  $("hud-day").dataset.night = night ? "1" : "";
  setDayText(night);
}

export function setDay(day) {
  $("hud-day").dataset.day = day;
  setDayText($("hud-day").dataset.night === "1");
}

// ===== 常驻任务追踪栏（HUD 下方）：可接 + 进行中任务进度一览 =====
// ctx: { itemCount(id), itemName(id), npcName(id) }；无可接/进行中任务时整栏隐藏
const trackerState = { tasks: [], ctx: null };

export function renderTaskTracker(tasks, ctx) {
  trackerState.tasks = tasks || [];
  trackerState.ctx = ctx || trackerState.ctx;
  paintTaskTracker();
}

function paintTaskTracker() {
  const el = $("task-tracker");
  if (!el) return;
  const { tasks, ctx } = trackerState;
  if (!ctx) { el.hidden = true; return; }
  const rows = [];
  for (const t of tasks) {
    if (t.status === "offered") {
      rows.push(`<div class="tt-row"><span class="tt-badge">!</span>`
        + `${escHtml(t.title)} · ${escHtml(ctx.npcName(t.npc_id))}发布（对话接取）</div>`);
    } else if (t.status === "active") {
      const owned = ctx.itemCount(t.item_id);
      const enough = owned >= t.count;
      rows.push(`<div class="tt-row"><span class="tt-badge ${enough ? "ok" : ""}">${enough ? "✓" : "…"}</span>`
        + `${escHtml(t.title)} · ${escHtml(ctx.itemName(t.item_id))} ${Math.min(owned, t.count)}/${t.count}`
        + `${enough ? "（找" + escHtml(ctx.npcName(t.npc_id)) + "交付）" : ""}</div>`);
    }
  }
  if (!rows.length) { el.hidden = true; el.innerHTML = ""; return; }
  el.hidden = false;
  el.innerHTML = `<div class="tt-head">任务栏 <span class="tt-hint">J 打开任务日志</span></div>`
    + rows.join("");
}

// ===== 手持栏 =====
export function buildHotbar(hotbar) {
  const bar = $("hotbar");
  bar.innerHTML = "";
  hotbar.forEach((item, i) => {
    const slot = document.createElement("div");
    slot.className = "slot";
    slot.dataset.index = i;
    slot.innerHTML = `<span class="key">${i + 1}</span>`
      + iconHtml(item.icon || (item.kind === "seed" ? ASSET_MAP.ui.seed : null), item.color) + `<br>`
      + `<span class="slot-name">${item.name}</span>`
      + `<span class="count"></span>`;
    bar.appendChild(slot);
  });
}

// 手持栏刷新：选中高亮 + 种子数量；任何背包变动同步刷新已打开的面板（背包/商店等）
export function updateHotbar(hotbar, toolIndex, seedCountFn) {
  document.querySelectorAll("#hotbar .slot").forEach((slot, i) => {
    slot.classList.toggle("selected", i === toolIndex);
    const item = hotbar[i];
    const countEl = slot.querySelector(".count");
    countEl.textContent = item.kind === "seed" ? ` ×${seedCountFn(item.id)}` : "";
  });
  refreshPanel();
}

// ===== 昼夜转盘（HUD 时间指示器）：整圈 = 一天 =====
// 白天段（day_duration 占比）暖金底盘+太阳沿弧移动，夜晚段深蓝+月亮；
// 角度 = elapsed/(day+night)×360°，可睡觉时段呼吸绿光+Zzz，夜晚整盘变暗
const dial = { ctx: null, dayDur: 40, nightDur: 20, elapsed: 0, night: false, timer: null };

export function initDayDial(dayDur, nightDur) {
  dial.dayDur = dayDur;
  dial.nightDur = nightDur;
  if (dial.timer) return; // 防重复 setInterval（重复登录）
  dial.ctx = $("dial-canvas").getContext("2d");
  dial.timer = setInterval(drawDayDial, 250); // 每秒 4 次节流重绘，开销可忽略
}

// main.js 每帧传值（纯赋值无开销），重绘由定时器节流
export function updateDayDial(elapsed, night) {
  dial.elapsed = elapsed;
  dial.night = night;
  syncDialSeason(); // 任务三：转盘底部季节小字
}

function drawDayDial() {
  const ctx = dial.ctx;
  if (!ctx) return;
  const S = 96, c = S / 2, R = 42;
  const total = dial.dayDur + dial.nightDur;
  const TAU = Math.PI * 2;
  const start = -Math.PI / 2; // 顶部 0 点起顺时针
  const dayEnd = start + (dial.dayDur / total) * TAU;
  ctx.clearRect(0, 0, S, S);

  // 环形底盘：白天段暖金 / 夜晚段深蓝
  ctx.lineCap = "butt";
  ctx.beginPath();
  ctx.arc(c, c, R, start, dayEnd);
  ctx.strokeStyle = dial.night ? "#8a7434" : "#e8b64c";
  ctx.lineWidth = 9;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(c, c, R, dayEnd, start + TAU);
  ctx.strokeStyle = "#2c3e6b";
  ctx.stroke();

  // 内盘
  ctx.beginPath();
  ctx.arc(c, c, R - 6, 0, TAU);
  ctx.fillStyle = dial.night ? "#1c2a4f" : "#5a4726";
  ctx.fill();

  // 顶部 0 点刻度（一天起点）
  ctx.strokeStyle = "rgba(255,255,255,0.6)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(c, c - R + 2);
  ctx.lineTo(c, c - R + 8);
  ctx.stroke();

  // 太阳/月亮沿弧移动：elapsed 0~total 映射整圈
  const frac = Math.min(Math.max(dial.elapsed / total, 0), 1);
  const ang = start + frac * TAU;
  const ix = c + Math.cos(ang) * (R - 6);
  const iy = c + Math.sin(ang) * (R - 6);
  if (dial.night) {
    // 月亮：银白圆 + 内切缺口
    ctx.fillStyle = "#dfe6f5";
    ctx.beginPath();
    ctx.arc(ix, iy, 6, 0, TAU);
    ctx.fill();
    ctx.fillStyle = "#1c2a4f";
    ctx.beginPath();
    ctx.arc(ix - 2.5, iy - 2, 5, 0, TAU);
    ctx.fill();
  } else {
    // 太阳：金色圆 + 8 道光芒
    ctx.fillStyle = "#ffd75e";
    ctx.beginPath();
    ctx.arc(ix, iy, 6, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = "#ffb020";
    ctx.lineWidth = 2;
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4;
      ctx.beginPath();
      ctx.moveTo(ix + Math.cos(a) * 8, iy + Math.sin(a) * 8);
      ctx.lineTo(ix + Math.cos(a) * 11, iy + Math.sin(a) * 11);
      ctx.stroke();
    }
  }

  // 状态类：可睡觉绿光+Zzz（仅白天最后 5 秒窗口）/ 夜晚变暗
  const el = $("day-dial");
  const canSleep = !dial.night && dial.elapsed >= dial.dayDur - 5;
  el.classList.toggle("sleep-ok", canSleep);
  $("dial-zzz").hidden = !canSleep;
  el.classList.toggle("night", dial.night);
}

// ===== toast（动作失败显示后端 detail）=====
let toastTimer = null;
export function toast(msg) {
  const el = $("toast");
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 2200);
}

// ===== 睡觉确认框 =====
let sleepCallback = null;

export function showSleepModal(onConfirm) {
  sleepCallback = onConfirm;
  $("sleep-modal").hidden = false;
}

function closeSleepModal() {
  $("sleep-modal").hidden = true;
  sleepCallback = null;
}

export function isModalOpen() {
  return !$("sleep-modal").hidden || !$("panel-modal").hidden;
}

export function confirmSleep() {
  const cb = sleepCallback;
  closeSleepModal();
  if (cb) cb(true);
}

// ===== 过天黑屏渐变 =====
export function showDayTransition(day, onDone) {
  const fade = $("fade");
  $("fade-text").textContent = `第 ${day} 天`;
  fade.hidden = false;
  requestAnimationFrame(() => fade.classList.add("show"));
  setTimeout(() => {
    fade.classList.remove("show");
    setTimeout(() => { fade.hidden = true; if (onDone) onDone(); }, 650);
  }, 1400);
}

// 晕倒黑屏（M22）：同一 fade 层，随后由 showDayTransition 接管显示"第 X 天"
export function showFaintOverlay() {
  const fade = $("fade");
  $("fade-text").textContent = "你困倒了……";
  fade.hidden = false;
  requestAnimationFrame(() => fade.classList.add("show"));
}

export function hideFaintOverlay() {
  const fade = $("fade");
  fade.classList.remove("show");
  setTimeout(() => { fade.hidden = true; }, 650);
}

// 出生/切图淡入：黑屏揭开避免传送观感生硬（seconds 可调，默认 0.5s）
export function spawnFadeIn(seconds = 0.5) {
  const fade = $("fade");
  $("fade-text").textContent = "";
  fade.classList.add("spawn-fade");
  fade.style.transitionDuration = `${seconds}s`;
  fade.hidden = false;
  fade.classList.add("show"); // 先全黑
  setTimeout(() => {
    fade.classList.remove("show");
    setTimeout(() => {
      fade.hidden = true;
      fade.classList.remove("spawn-fade");
      fade.style.transitionDuration = "";
    }, seconds * 1000);
  }, 60);
}

export function initUI(hotbar) {
  $("btn-login").addEventListener("click", () => submit("login"));
  $("btn-register").addEventListener("click", () => submit("register"));
  $("inp-pass").addEventListener("keydown", (e) => {
    if (e.key === "Enter") submit("login");
  });
  // 游戏内"退出"：回存档大厅（保留登录态，不触发任何游戏结算）
  $("btn-logout").addEventListener("click", () => {
    window.dispatchEvent(new CustomEvent("lobby:return"));
  });
  // 大厅"退出登录"
  $("btn-lobby-logout").addEventListener("click", () => {
    clearToken();
    window.dispatchEvent(new CustomEvent("auth:logout"));
  });
  $("btn-sleep-confirm").addEventListener("click", confirmSleep);
  $("btn-sleep-cancel").addEventListener("click", () => {
    const cb = sleepCallback;
    closeSleepModal();
    if (cb) cb(false);
  });
  $("btn-panel-close").addEventListener("click", closePanel);
  buildHotbar(hotbar);
}

// ===== 通用面板（商店/任务/铁匠铺/任务日志）：打开时游戏暂停移动输入 =====
let panelRerender = null; // 当前面板的重绘函数（动作成功后刷新内容）

export function openPanel(title, rerender) {
  $("panel-title").textContent = title;
  $("panel-modal").hidden = false;
  panelRerender = rerender || null;
  rerender();
}

export function closePanel() {
  $("panel-modal").hidden = true;
  panelRerender = null;
}

export function refreshPanel() {
  if (!$("panel-modal").hidden && panelRerender) panelRerender();
}

function rowHtml({ title, sub, swatch, icon, right }) {
  return `<div class="panel-row">`
    + (icon ? iconHtml(icon, swatch)
      : (swatch ? `<span class="swatch" style="background:${swatch}"></span>` : ""))
    + `<div class="row-main"><div class="row-title">${title}</div>`
    + (sub ? `<div class="row-sub">${sub}</div>` : "") + `</div>`
    + (right || "") + `</div>`;
}

// ===== 商店面板：买入页（4 种种子）+ 卖出页（可售农产品） =====
// ctx: { gold, itemCount(id), onBuy(seedId), onSell(itemId), onTab(mode) }
export function renderShopPanel(cfg, mode, ctx) {
  const crops = cfg.crops;
  let rows;
  if (mode === "buy") {
    rows = crops.map((c) => {
      const afford = ctx.gold >= c.seed_price;
      return rowHtml({
        title: `${c.name}种子`,
        sub: `价格 ${c.seed_price} 金币 · 拥有 ×${ctx.itemCount(c.seed_id)}`,
        swatch: SEED_COLORS[c.crop_id] || "#999",
        icon: ASSET_MAP.ui.seed,
        right: `<button class="panel-btn" data-buy="${c.seed_id}" ${afford ? "" : "disabled"}>买入</button>`,
      });
    }).join("");
  } else {
    const sellable = crops.map((c) => ({
      crop: c, count: ctx.itemCount(c.crop_id),
    })).filter((s) => s.count > 0);
    rows = sellable.length
      ? sellable.map((s) => rowHtml({
        title: `${s.crop.name} ×${s.count}`,
        sub: `售价 ${s.crop.sell_price} 金币/个 · 点击卖出 1 个`,
        swatch: CROP_COLORS[s.crop.crop_id] || "#999",
        icon: cropIconPath(s.crop.crop_id),
        right: `<button class="panel-btn" data-sell="${s.crop.crop_id}">卖出 1</button>`,
      })).join("")
      : `<div class="panel-empty">背包中没有可出售的农产品<br>（种子不可出售，先去农场收获吧）</div>`;
  }
  $("panel-body").innerHTML = `
    <div class="panel-tabs">
      <button id="tab-buy" class="${mode === "buy" ? "active" : ""}">买入种子</button>
      <button id="tab-sell" class="${mode === "sell" ? "active" : ""}">卖出农产品</button>
    </div>
    <div class="panel-list">${rows}</div>
    <div class="panel-note">当前金币：${ctx.gold}　|　买入/卖出每次 1 份</div>`;
  $("tab-buy").addEventListener("click", () => ctx.onTab("buy"));
  $("tab-sell").addEventListener("click", () => ctx.onTab("sell"));
  $("panel-body").querySelectorAll("[data-buy]").forEach((btn) => {
    btn.addEventListener("click", () => ctx.onBuy(btn.dataset.buy));
  });
  $("panel-body").querySelectorAll("[data-sell]").forEach((btn) => {
    btn.addEventListener("click", () => ctx.onSell(btn.dataset.sell));
  });
}

// ===== 任务面板：offered 接取 / active 进度与交付 =====
// ctx: { itemCount(id), itemName(id), npcName(id), onAccept(taskId), onDeliver(taskId) }
export function renderTaskPanel(tasks, ctx) {
  const rows = tasks.map((t) => {
    const item = ctx.itemName(t.item_id);
    const npc = ctx.npcName(t.npc_id);
    const reward = `奖励：${t.reward_gold} 金币 + ${t.reward_favor} 好感度`;
    if (t.status === "offered") {
      return rowHtml({
        title: `${t.title}（${npc}发布）`,
        sub: (t.description ? `${t.description}<br>` : "")
          + `需求：${item} ×${t.count}　|　${reward}`,
        right: `<button class="panel-btn" data-accept="${t.task_id}">接取</button>`,
      });
    }
    if (t.status === "active") {
      const owned = ctx.itemCount(t.item_id);
      const enough = owned >= t.count;
      return rowHtml({
        title: `${t.title}（进行中）`,
        sub: `进度：${item} ${owned}/${t.count}　|　${reward}`,
        right: `<button class="panel-btn" data-deliver="${t.task_id}" ${enough ? "" : "disabled"}>交付</button>`,
      });
    }
    return rowHtml({
      title: `${t.title}（已完成 ✓）`,
      sub: `发布：${npc}　|　${reward}`,
    });
  }).join("") || `<div class="panel-empty">暂无任务</div>`;
  $("panel-body").innerHTML = `<div class="panel-list">${rows}</div>`
    + `<div class="panel-note">进行中任务最多 3 个（M10）</div>`;
  $("panel-body").querySelectorAll("[data-accept]").forEach((btn) => {
    btn.addEventListener("click", () => ctx.onAccept(btn.dataset.accept));
  });
  $("panel-body").querySelectorAll("[data-deliver]").forEach((btn) => {
    btn.addEventListener("click", () => ctx.onDeliver(btn.dataset.deliver));
  });
}

// ===== 铁匠铺面板：锄头/水壶等级与升级 =====
// ctx: { onUpgrade(toolId) }
export function renderSmithPanel(cfgTool, toolLevels, gold, ctx) {
  const rows = [["hoe", "锄头"], ["can", "水壶"]].map(([id, name]) => {
    const level = toolLevels[id] || 1;
    const price = cfgTool[id].price;
    const full = level >= 2;
    const afford = gold >= price;
    const info = full
      ? `当前等级：2（3×3 范围）· 已满级`
      : `当前等级：1（1×1 范围）· 升级价格 ${price} 金币 → 3×3 范围`;
    const btn = full
      ? `<button class="panel-btn btn-secondary" disabled>已满级</button>`
      : `<button class="panel-btn" data-upgrade="${id}" ${afford ? "" : "disabled"}>升级</button>`;
    return rowHtml({ title: name, sub: info, swatch: id === "hoe" ? "#8a6a45" : "#4a90d9", right: btn });
  }).join("");
  $("panel-body").innerHTML = `<div class="panel-list">${rows}</div>`
    + `<div class="panel-note">当前金币：${gold}　|　每件工具仅一级升级（M6），升级后以目标格为中心作用 3×3</div>`;
  $("panel-body").querySelectorAll("[data-upgrade]").forEach((btn) => {
    btn.addEventListener("click", () => ctx.onUpgrade(btn.dataset.upgrade));
  });
}

// ===== 任务日志（J 键 / HUD 任务按钮）：可接取 / 进行中 / 已完成 =====
export function renderJournal(tasks, ctx) {
  const offered = tasks.filter((t) => t.status === "offered");
  const active = tasks.filter((t) => t.status === "active");
  const done = tasks.filter((t) => t.status === "completed");
  const line = (t) => {
    const item = ctx.itemName(t.item_id);
    const owned = ctx.itemCount(t.item_id);
    return rowHtml({
      title: t.title,
      sub: t.status === "active"
        ? `${ctx.npcName(t.npc_id)} · 需求 ${item} ×${t.count}（已有 ${owned}）`
        : `${ctx.npcName(t.npc_id)} · ${item} ×${t.count} · 已获奖励 ${t.reward_gold} 金币`,
    });
  };
  const offeredLine = (t) => rowHtml({
    title: `${t.title}（${ctx.npcName(t.npc_id)}发布）`,
    sub: `${t.description || ""}需求 ${ctx.itemName(t.item_id)} ×${t.count} · 奖励 ${t.reward_gold} 金币 + ${t.reward_favor} 好感度`,
  });
  $("panel-body").innerHTML = `<div class="panel-list">`
    + `<div class="panel-note">— 可接取（${offered.length}）· 找发布村民对话接取 —</div>`
    + (offered.map(offeredLine).join("") || `<div class="panel-empty">暂无可接任务</div>`)
    + `<div class="panel-note">— 进行中（${active.length}）—</div>`
    + (active.map(line).join("") || `<div class="panel-empty">无进行中任务</div>`)
    + `<div class="panel-note">— 已完成（${done.length}）—</div>`
    + (done.map(line).join("") || `<div class="panel-empty">暂无完成记录</div>`)
    + `</div>`;
}

// ===== 背包面板（B 键，M16）：农产品 / 种子分两列，数据实时取自 farm.inventory =====
// ctx: { cropIdOf(itemId), itemName(itemId) }
export function renderBackpackPanel(items, ctx) {
  const row = (item, cropId) => rowHtml({
    title: `${ctx.itemName(item.item_id)} ×${item.count}`,
    swatch: CROP_COLORS[cropId] || "#999",
    icon: cropId
      ? (item.item_id === cropId ? cropIconPath(cropId) : ASSET_MAP.ui.seed)
      : null, // 农产品 → 作物果实贴图；种子 → 通用种子贴图
  });
  const crops = [];
  const seeds = [];
  for (const item of items) {
    const cropId = ctx.cropIdOf(item.item_id);
    if (item.item_id === cropId) crops.push(row(item, cropId)); // id 即作物 id → 农产品
    else seeds.push(row(item, cropId || "seed")); // 其余（xx_seed 等）→ 种子
  }
  $("panel-body").innerHTML = `<div class="panel-cols">
    <div class="panel-col">
      <div class="panel-note">— 农产品 —</div>
      <div class="panel-list">${crops.join("") || `<div class="panel-empty">暂无农产品<br>去农场收获吧</div>`}</div>
    </div>
    <div class="panel-col">
      <div class="panel-note">— 种子 —</div>
      <div class="panel-list">${seeds.join("") || `<div class="panel-empty">暂无种子<br>去杂货店买点吧</div>`}</div>
    </div>
  </div>
  <div class="panel-note">锄头/水壶常驻手持栏，升级找克林；种子选中后按 E 播种</div>`;
}

// ===== 成就图鉴（任务三）：网格 12 格，已达成亮起+达成日期，未达成灰色剪影+描述 =====
// cfg: [{id,name,desc}]（world config.achievements）；done: {id: day}（存档 achievements）
// ===== 成就图鉴：像素徽章网格（图标复用现有 UI 素材） =====
// img = assets 下图片路径；bg = tileset sprite 切片 [url, x, y, w, h]；cls = 纯 CSS 图形
const ACH_ICONS = {
  first_till: { img: "crops/soil_01.png" },            // 破土 → 翻土幼苗
  first_harvest: { img: "crops/radish_05.png" },       // 第一份收成 → 成熟果实
  gold_100: { cls: "coin" },                            // 小有积蓄 → 金币
  gold_300: { cls: "coin coin-big" },                   // 家底殷实 → 大金币
  favor_friend: { img: "crops/sunflower_05.png" },     // 新朋友 → 向日葵
  favor_best: { img: "ui/icons/expression_chat.png" }, // 挚友 → 聊天气泡
  lover: { img: "ui/icons/expression_love.png" },      // 有情人 → 爱心气泡
  first_tree: { bg: ["tileset/tileset.png", 67, 342, 26, 34] }, // 植树人 → 树贴图
  ore_pickup: { img: "@generated/ore_rock.png" },        // 采矿者 → 矿石（蓝铜石块副本，替换蓝色袋子旧贴图）
  first_task: { img: "crops/seeds_generic.png" },      // 村里人 → 任务奖励种子
  survive_winter: { cls: "snowflake" },                 // 冬去春来 → 雪花
  all_crops: { img: "crops/pumpkin_05.png" },          // 农人图鉴 → 南瓜
};

function achIconHtml(id) {
  const ic = ACH_ICONS[id];
  if (!ic) return `<span class="ach-icon coin">★</span>`;
  if (ic.img) return `<span class="ach-icon"><img src="${ic.img.startsWith("@") ? assetPath(ic.img) : "assets/sunnyside/" + ic.img}" alt=""></span>`;
  if (ic.bg) {
    const [u, x, y, w, h] = ic.bg;
    return `<span class="ach-icon"><i class="ach-sprite" style="background-image:url(assets/sunnyside/${u});background-position:-${x}px -${y}px;width:${w}px;height:${h}px"></i></span>`;
  }
  return `<span class="ach-icon ${ic.cls}"></span>`;
}

export function renderAchievementsPanel(cfg, done) {
  const list = cfg || [];
  const count = list.filter((a) => done[a.id] != null).length;
  const pct = list.length ? Math.round((count / list.length) * 100) : 0;
  $("panel-title").textContent = `成就图鉴 ${count} / ${list.length}`;
  const cells = list.map((a) => {
    const day = done[a.id];
    const locked = day == null;
    return `<div class="ach-cell${locked ? " locked" : ""}" title="${escHtml(a.desc)}">
      ${achIconHtml(a.id)}
      <div class="ach-cell-main">
        <span class="ach-name">${escHtml(a.name)}</span>
        <span class="ach-desc">${escHtml(a.desc)}</span>
        <span class="ach-date">${locked ? "未达成" : `第 ${day} 天达成`}</span>
      </div>
    </div>`;
  });
  $("panel-body").innerHTML = `
    <div class="ach-bar"><i style="width:${pct}%"></i></div>
    <div class="ach-grid">${cells.join("")}</div>`;
}

// 面板内色值（与手持栏/农田果实色一致）
const SEED_COLORS = {
  radish: "#e5484d", potato: "#c98a4b", tomato: "#d9453a", pumpkin: "#e88a2a",
};
const CROP_COLORS = {
  radish: "#e5484d", potato: "#c98a4b", tomato: "#d9453a", pumpkin: "#e88a2a",
};

// ===== 对话面板（NPC 智能体）：左侧头像/好感条 + 右侧气泡历史 + 底部输入 =====
// ctx: { favor, favorLevels, history, sending, draft, extraLabel,
//        onSend(text), onOpenGift, onOpenExtra }
function escHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[c]));
}

// 对话面板头像：FarmRPG Portrait 调色版立绘（按 npc_id）；贴图未就绪回退色块字母
function drawChatAvatar(npc) {
  const el = document.getElementById("chat-avatar");
  if (!el) return;
  const sheets = ASSET_MAP.chars.farmerSheets[npc.npc_id];
  const img = sheets ? sprite(sheets.portrait[0]) : null;
  if (!img) return; // 贴图未就绪/加载失败：保留色块字母回退
  const cv = document.createElement("canvas");
  cv.width = 96;
  cv.height = 96;
  cv.className = "chat-avatar-img";
  const actx = cv.getContext("2d");
  actx.imageSmoothingEnabled = false;
  if (sheets.portraitFull) {
    // AI 生成头像（256×256 完整人像）：整图缩放铺满
    actx.drawImage(img, 0, 0, img.naturalWidth, img.naturalHeight, 0, 0, 96, 96);
  } else {
    // fr_char 立绘（64×64 帧位于左上角）：裁帧绘制
    actx.drawImage(img, 0, 0, 64, 64, 0, 0, 96, 96);
  }
  el.textContent = "";
  el.appendChild(cv);
}

export function renderChatPanel(npc, ctx) {  // 重绘时保留输入草稿与焦点（送礼/背包变动会触发面板刷新）
  const prev = $("chat-input");
  const draft = prev ? prev.value : (ctx.draft || "");
  const wasFocused = !!(prev && document.activeElement === prev);

  const favor = ctx.favor || { points: 0, level: 1, level_name: "陌生" };
  const levels = [...ctx.favorLevels].sort((a, b) => a.threshold - b.threshold);
  const cur = levels.find((l) => l.level === favor.level) || levels[0];
  const next = levels.find((l) => l.threshold > cur.threshold) || null;
  const pct = next
    ? Math.min(100, Math.max(0, Math.round(
        ((favor.points - cur.threshold) / (next.threshold - cur.threshold)) * 100)))
    : 100;
  const favorSub = next ? `${favor.points} / ${next.threshold}` : `${favor.points}（满）`;

  const bubble = (m) => m.role === "user"
    ? `<div class="chat-msg user"><div class="bubble">${escHtml(m.text)}</div></div>`
    : `<div class="chat-msg npc"><div class="bubble">${escHtml(m.text)}</div>`
      + (m.actions && m.actions.length
        ? `<div class="bubble-actions">${m.actions
            .map((a) => escHtml(a.summary || ""))
            .filter(Boolean).join("<br>")}</div>`
        : "")
      + `</div>`;
  const bubbles = ctx.history.map(bubble).join("")
    || `<div class="chat-empty">还没说过话，打个招呼吧</div>`;

  $("panel-body").innerHTML = `
    <div class="chat-wrap">
      <div class="chat-side">
        <div id="chat-avatar" class="chat-avatar" style="background:${npc.color}">${escHtml(npc.name[0])}</div>
        <div class="chat-npc-name">${escHtml(npc.name)}</div>
        <div class="chat-npc-role">${escHtml(npc.role)}</div>
        <div class="chat-npc-role">我 · ${escHtml(ctx.playerName || "新农夫")}</div>
        <div class="chat-favor-name">好感等级：${escHtml(favor.level_name)}</div>
        <div class="chat-bar"><div class="chat-bar-fill" style="width:${pct}%"></div></div>
        <div class="chat-favor-num">好感 ${favorSub}</div>
        <button id="chat-gift" class="panel-btn btn-secondary">送礼物</button>
        ${ctx.extraLabel
          ? `<button id="chat-extra" class="panel-btn btn-secondary">${escHtml(ctx.extraLabel)}</button>`
          : ""}
      </div>
      <div class="chat-main">
        <div class="chat-list" id="chat-list">${bubbles}</div>
        <div class="chat-input-row">
          <input id="chat-input" maxlength="200" placeholder="说点什么……（Enter 发送）"
                 value="${escHtml(draft)}">
          <button id="chat-send" class="panel-btn" ${ctx.sending ? "disabled" : ""}>发送</button>
        </div>
      </div>
    </div>`;

  drawChatAvatar(npc);

  const list = $("chat-list");
  list.scrollTop = list.scrollHeight;
  const input = $("chat-input");
  // 发送：清空输入框并保持焦点，方便连续对话；发送中不重复触发
  const send = () => {
    if (ctx.sending) return;
    const text = input.value.trim();
    if (!text) return;
    input.value = "";
    input.focus();
    ctx.onSend(text);
  };
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.isComposing) send();
    if (e.key === "Escape") input.blur(); // 失焦后 Esc 关面板生效
  });
  $("chat-send").addEventListener("click", send);
  $("chat-gift").addEventListener("click", ctx.onOpenGift);
  if (ctx.extraLabel) $("chat-extra").addEventListener("click", ctx.onOpenExtra);
  if (wasFocused) {
    input.focus();
    input.setSelectionRange(input.value.length, input.value.length);
  }
}

// 送礼视图：只列背包中的作物类（农产品），每次赠送 1 个
// ctx: { inventoryItems, itemName, cropIdOf, sending, onGift(itemId), onBack }
// M26 非作物礼物色板（向日葵/木材/石头/矿石）
const GIFT_SWATCH = {
  sunflower: "#f2c14e", wood: "#8a6a45", stone: "#9aa0a6", ore: "#6f9ecf",
};

export function renderGiftPanel(npc, ctx) {
  // M26：列出背包中所有可送礼物品（4 种农产品 + 向日葵/木材/石头/矿石），树种除外
  const items = ctx.inventoryItems.filter(
    (it) => ctx.giftIds.includes(it.item_id) && it.count > 0);
  const rows = items.length
    ? items.map((it) => {
      const cropId = ctx.cropIdOf(it.item_id);
      return rowHtml({
        title: `${ctx.itemName(it.item_id)} ×${it.count}`,
        sub: `送给 ${npc.name}，每位 NPC 每天限收 1 份（M8）`,
        swatch: CROP_COLORS[cropId] || GIFT_SWATCH[it.item_id] || "#999",
        icon: cropId ? cropIconPath(cropId) : null,
        right: `<button class="panel-btn" data-gift="${it.item_id}" ${ctx.sending ? "disabled" : ""}>赠送</button>`,
      });
    }).join("")
    : `<div class="panel-empty">背包里没有可赠送的礼物<br>收些作物或去树林采集再来吧</div>`;
  $("panel-body").innerHTML = `<div class="panel-list">${rows}</div>`
    + `<div class="panel-note"><button id="gift-back" class="panel-btn btn-secondary">返回对话</button></div>`;
  $("panel-body").querySelectorAll("[data-gift]").forEach((btn) => {
    btn.addEventListener("click", () => ctx.onGift(btn.dataset.gift));
  });
  $("gift-back").addEventListener("click", ctx.onBack);
}
