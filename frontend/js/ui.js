// ===== UI：登录/注册表单、错误提示、HUD、退出按钮 =====
import { login, register, clearToken, setToken } from "./api.js";
import { USE_SPRITES, ASSET_MAP, assetPath, sprite } from "./assets.js";

// ===== 贴图图标：swatch 色块兜底，img 加载失败时露出底色 =====
function iconHtml(iconPath, fallbackColor) {
  if (USE_SPRITES && iconPath) {
    return `<span class="swatch icon-wrap" style="background:${fallbackColor || "#999"}">`
      + `<img src="${assetPath(iconPath)}" alt=""></span>`;
  }
  return fallbackColor ? `<span class="swatch" style="background:${fallbackColor}"></span>` : "";
}

// 作物 → 成熟果实贴图路径（番茄用 beetroot 贴图替代）
function cropIconPath(cropId) {
  const key = ASSET_MAP.cropKeyOf[cropId];
  return key ? `crops/${key}_05.png` : null;
}

const $ = (id) => document.getElementById(id);

export function showLogin(message) {
  $("game-page").hidden = true;
  $("login-page").hidden = false;
  if (message) showAuthError(message);
}

export function showGame() {
  $("login-page").hidden = true;
  $("game-page").hidden = false;
  clearAuthError();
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

// 夜晚停留超 20 秒的困意提示（睡觉后隐藏）
export function setSleepyHint(visible) {
  $("hud-sleepy").hidden = !visible;
}

function setDayText(night) {
  const day = $("hud-day").dataset.day || "1";
  $("hud-day").textContent = `第 ${day} 天 · ${night ? "夜晚" : "白天"}`;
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

// ===== 手持栏 =====
export function buildHotbar(hotbar) {
  const bar = $("hotbar");
  bar.innerHTML = "";
  hotbar.forEach((item, i) => {
    const slot = document.createElement("div");
    slot.className = "slot";
    slot.dataset.index = i;
    slot.innerHTML = `<span class="key">${i + 1}</span>`
      + iconHtml(item.kind === "seed" ? ASSET_MAP.ui.seed : null, item.color) + `<br>`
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
  $("btn-logout").addEventListener("click", () => {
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

// ===== 任务日志（J 键，只读）：进行中 / 已完成 =====
export function renderJournal(tasks, ctx) {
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
  $("panel-body").innerHTML = `<div class="panel-list">`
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

// 对话面板头像：NPC idle 第 0 帧（身体+头发双层）贴图；贴图未就绪回退色块字母
function drawChatAvatar(npc) {
  const el = document.getElementById("chat-avatar");
  if (!el) return;
  const baseImg = sprite(ASSET_MAP.chars.baseIdle[0]);
  if (!baseImg) return; // 贴图未就绪/加载失败：保留色块字母回退
  const hairEntry = ASSET_MAP.chars.hair[ASSET_MAP.hairOf[npc.npc_id]];
  const hairImg = hairEntry ? sprite(hairEntry[1]) : null;
  const cv = document.createElement("canvas");
  cv.width = 96;
  cv.height = 96;
  cv.className = "chat-avatar-img";
  const actx = cv.getContext("2d");
  actx.imageSmoothingEnabled = false;
  const [sx0, sy0, sw, sh] = ASSET_MAP.chars.srcRect;
  actx.drawImage(baseImg, sx0, sy0, sw, sh, 0, 0, 96, 96); // idle 第 0 帧
  if (hairImg) actx.drawImage(hairImg, sx0, sy0, sw, sh, 0, 0, 96, 96);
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
export function renderGiftPanel(npc, ctx) {
  const items = ctx.inventoryItems.filter(
    (it) => ctx.cropIdOf(it.item_id) === it.item_id && it.count > 0);
  const rows = items.length
    ? items.map((it) => rowHtml({
      title: `${ctx.itemName(it.item_id)} ×${it.count}`,
      sub: `送给 ${npc.name}，每位 NPC 每天限收 1 份（M8）`,
      swatch: CROP_COLORS[ctx.cropIdOf(it.item_id)] || "#999",
      icon: cropIconPath(ctx.cropIdOf(it.item_id)),
      right: `<button class="panel-btn" data-gift="${it.item_id}" ${ctx.sending ? "disabled" : ""}>赠送</button>`,
    })).join("")
    : `<div class="panel-empty">背包里没有农产品<br>收些作物再来送吧</div>`;
  $("panel-body").innerHTML = `<div class="panel-list">${rows}</div>`
    + `<div class="panel-note"><button id="gift-back" class="panel-btn btn-secondary">返回对话</button></div>`;
  $("panel-body").querySelectorAll("[data-gift]").forEach((btn) => {
    btn.addEventListener("click", () => ctx.onGift(btn.dataset.gift));
  });
  $("gift-back").addEventListener("click", ctx.onBack);
}
