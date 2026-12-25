// ===== 剧情演出（任务一）：开场动画 / 好感升档演出 / 第一次丰收横幅 =====
// 全部为 DOM 覆盖层 + CSS 动画（css/cinematic.css），不动 Canvas 主循环。
// 开场播放期间 cinematicActive() 为真，main.js 主循环据此冻结游戏时钟。

import { ASSET_MAP, assetPath } from "./assets.js";
import { saveAppearance, savePlayerName } from "./api.js";

const OPENING_KEY = "cinematic_opening_played";
const HARVEST_KEY = "cinematic_first_harvest_done";
const LEVELUP_KEY = "cinematic_levelup_seen";

// 升档演出台词（按 NPC 人设即兴短句，非固定对话，不影响聊天记录）
const LEVEL_LINES = {
  pi_ye: "哎呀，跟你打交道就是踏实！这份交情，可比金币值钱！",
  lao_liu: "年轻人多干点，错不了。村里人都看在眼里呐。",
  ke_lin: "……嗯。你不一样。",
  ai_yi: "好孩子，奶奶没看错你。",
  lily: "哇，感觉我们更亲近了呢！以后常来花园玩呀！",
  shen_qing: "……跟你聊天，鱼都多咬两口钩。",
};

const escHtml = (s) => String(s).replace(/[&<>"']/g,
  (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// ===== 开场动画是否正在播放（主循环据此冻结时钟/NPC/玩家更新） =====
let openingEl = null;
export function cinematicActive() {
  return openingEl !== null;
}

// 立绘样式：idle 条带第 0 帧的 32×32 源区放大（帧宽 96，条带 864×64）
function portraitStyle(hairId, size) {
  const entry = ASSET_MAP.chars.hair[hairId];
  const idle = entry ? entry[1] : null;
  const px = size || 96; // 展示边长（32×32 源区 × 3）
  if (!idle) {
    return `width:${px}px;height:${px}px;background:#3b6fd9;`;
  }
  const k = px / 32;
  return `width:${px}px;height:${px}px;`
    + `background-image:url('${assetPath(idle)}');`
    + `background-size:${96 * 9 * k}px ${64 * k}px;`
    + `background-position:${-32 * k}px ${-16 * k}px;`;
}

function removeAfter(el, ms, onDone) {
  setTimeout(() => {
    el.remove();
    if (onDone) onDone();
  }, ms);
}

// ===== 开场画面（任务二重做）：村庄地图全景缓慢平移（复用主渲染）为背景，
// 标题"望丰村"逐字浮现 + 副标题，下方"新村民登记"卡片（名字 + 形象二选一 +
// 开始新生活按钮）。播放标记与 localStorage 逻辑不变；点击背景直接跳过。
// forceNew：新存档槽（新开局）时忽略 localStorage 标记，完整走开场+登记流程
export function maybePlayOpening(forceNew = false) {
  if (openingEl) return;
  if (!forceNew && localStorage.getItem(OPENING_KEY) === "1") return;
  localStorage.setItem(OPENING_KEY, "1");

  const overlay = document.createElement("div");
  overlay.className = "cin-overlay cin-overlay-panorama";
  const title = "望丰村";
  overlay.innerHTML = `
    <div class="cin-opening">
      <div class="cin-title">${[...title].map((ch, i) =>
        `<span class="cin-letter" style="animation-delay:${0.3 + i * 0.45}s">${escHtml(ch)}</span>`).join("")}</div>
      <p class="cin-subtitle">—— 青山与河流之间，盼望丰收的村庄 ——</p>
      <div class="cin-register">
        <p class="cin-register-title">新村民登记</p>
        <div class="cin-form-row">
          <label for="cin-name-input">你的名字</label>
          <input id="cin-name-input" type="text" maxlength="8" placeholder="2~8 个字，留空则叫「新农夫」" autocomplete="off">
        </div>
        <p class="cin-name-error" hidden></p>
        <div class="cin-appearance-cards cin-appearance-small">
          <button type="button" class="cin-appearance-card selected" data-appearance="short">
            <span class="cin-portrait" style="${portraitStyle("shorthair", 64)}"></span>
            <span class="cin-appearance-name">短发少年</span>
          </button>
          <button type="button" class="cin-appearance-card" data-appearance="long">
            <span class="cin-portrait" style="${portraitStyle("longhair", 64)}"></span>
            <span class="cin-appearance-name">长发姑娘</span>
          </button>
        </div>
        <button type="button" class="cin-btn cin-btn-start">开始新生活</button>
      </div>
      <p class="cin-skip-hint">点击背景任意处跳过</p>
    </div>`;
  document.body.appendChild(overlay);
  openingEl = overlay;

  let appearance = "short";
  overlay.querySelectorAll(".cin-appearance-card").forEach((card) => {
    card.addEventListener("click", (e) => {
      e.stopPropagation(); // 不触发整层跳过
      appearance = card.dataset.appearance;
      overlay.querySelectorAll(".cin-appearance-card").forEach((c) =>
        c.classList.toggle("selected", c === card));
    });
  });

  let closed = false;
  const finish = () => {
    if (closed) return;
    closed = true;
    overlay.classList.add("cin-out"); // 点击后淡出
    removeAfter(overlay, 700, () => { openingEl = null; });
  };

  // 名字校验：去首尾空格后 2~8 字符；为空默认"新农夫"；非法字符提示
  const nameInput = overlay.querySelector("#cin-name-input");
  const errEl = overlay.querySelector(".cin-name-error");
  nameInput.addEventListener("click", (e) => e.stopPropagation());
  nameInput.addEventListener("keydown", (e) => e.stopPropagation());
  const readName = () => {
    const name = nameInput.value.trim();
    if (!name) return { name: "新农夫" }; // 为空默认
    if (name.length < 2 || /[<>\"'\\\\/|?*\x00-\x1f]/.test(name)) {
      errEl.textContent = "名字限 2~8 个字，且不含 < > \\ / 等非法字符";
      errEl.hidden = false;
      return null;
    }
    errEl.hidden = true;
    return { name };
  };
  nameInput.addEventListener("input", () => { errEl.hidden = true; });

  const startBtn = overlay.querySelector(".cin-btn-start");
  startBtn.addEventListener("click", (e) => {
    e.stopPropagation(); // 只走登记逻辑，不当作跳过
    const parsed = readName();
    if (!parsed) return; // 非法名字：提示后停留
    const jobs = [
      saveAppearance(appearance).then(() => {
        ASSET_MAP.hairOf.player = appearance === "long" ? "longhair" : "shorthair";
      }).catch(() => { /* 写入失败不影响进入：首次存档请求会再携带 */ }),
      savePlayerName(parsed.name).then(() => {
        // 即时同步 HUD/面板显示（applySave 已在登录时跑过）
        window.dispatchEvent(new CustomEvent("playername:set", { detail: parsed.name }));
      }).catch(() => { /* 同上，后端缺省兜底"新农夫" */ }),
    ];
    Promise.all(jobs).finally(finish);
  });
  overlay.addEventListener("click", finish); // 点击背景任意处跳过（默认形象/名字兜底）
}

// ===== 开场全景镜头（任务二）：村庄地图自商店缓慢横移至花园并循环（约 24 秒一趟） =====
// 由 main.js 主循环在开场播放期间调用，配合 setPanorama(true) 隐藏玩家。
const VILLAGE_PAN_RANGE = 320; // 地图宽 1280 - 视口 960
const VILLAGE_PAN_Y = 300;     // 镜头固定纵带（覆盖商店→广场→花园）
export function panoramaCamera(now) {
  const t = (now / 12000) % 2; // 12 秒单向
  const x = t < 1 ? t * VILLAGE_PAN_RANGE : (2 - t) * VILLAGE_PAN_RANGE;
  return { x, y: VILLAGE_PAN_Y };
}

// ===== 好感升档演出：屏幕下方剧情条（立绘 + 逐字台词 + 好感条滑档），约 2.5s 收起 =====
// 同一 NPC 同一档位只触发一次（localStorage 记录），不阻塞操作（pointer-events:none）。
export function playLevelUpCinematic(npc, fromFavor, toFavor, favorLevels) {
  if (!npc || !toFavor) return;
  const key = `${npc.npc_id}_${toFavor.level}`;
  let seen = {};
  try { seen = JSON.parse(localStorage.getItem(LEVELUP_KEY) || "{}"); } catch { seen = {}; }
  if (seen[key]) return; // 同档位只演一次
  seen[key] = true;
  try { localStorage.setItem(LEVELUP_KEY, JSON.stringify(seen)); } catch { /* 忽略 */ }

  const levels = [...(favorLevels || [])].sort((a, b) => a.threshold - b.threshold);
  const max = (levels[levels.length - 1] || { threshold: 100 }).threshold || 100;
  const pctOf = (lv) => {
    const cur = levels.find((l) => l.level === lv);
    return cur ? Math.round((cur.threshold / max) * 100) : 0;
  };
  const hairId = ASSET_MAP.hairOf[npc.npc_id];
  const line = LEVEL_LINES[npc.npc_id] || `我们的关系，更近一步了呢。`;

  const bar = document.createElement("div");
  bar.className = "cin-levelup";
  bar.innerHTML = `
    <div class="cin-portrait" style="${portraitStyle(hairId)}"></div>
    <div class="cin-levelup-main">
      <div class="cin-levelup-name">${escHtml(npc.name)} · 好感升至「${escHtml(toFavor.level_name)}」</div>
      <div class="cin-dialog"><span class="cin-dialog-text"></span><span class="cin-caret">▌</span></div>
      <div class="cin-bar"><div class="cin-bar-fill" style="width:${pctOf(fromFavor ? fromFavor.level : 1)}%"></div></div>
    </div>`;
  document.body.appendChild(bar);
  requestAnimationFrame(() => bar.classList.add("cin-show"));
  requestAnimationFrame(() => {
    requestAnimationFrame(() => { // 台词起显后再滑好感条：旧档 → 新档
      bar.querySelector(".cin-bar-fill").style.width = `${pctOf(toFavor.level)}%`;
    });
  });

  const textEl = bar.querySelector(".cin-dialog-text");
  const caret = bar.querySelector(".cin-caret");
  let i = 0;
  const typer = setInterval(() => {
    i += 1;
    textEl.textContent = line.slice(0, i);
    if (i >= line.length) {
      clearInterval(typer);
      setTimeout(() => caret.remove(), 500); // 打完收闪标
    }
  }, 45);

  removeAfter(bar, 2500, () => { // 约 2 秒后自动收起
    bar.classList.remove("cin-show");
    removeAfter(bar, 600);
  });
}

// ===== 中央横幅（第一次丰收）：复用开场标题样式函数，2 秒淡出 =====
export function playFirstHarvestBanner() {
  if (localStorage.getItem(HARVEST_KEY) === "1") return;
  localStorage.setItem(HARVEST_KEY, "1");
  const banner = document.createElement("div");
  banner.className = "cin-banner";
  banner.innerHTML = `<div class="cin-title cin-title-small">${[..."第一次丰收"].map((ch, i) =>
    `<span class="cin-letter" style="animation-delay:${i * 0.12}s">${escHtml(ch)}</span>`).join("")}</div>`;
  document.body.appendChild(banner);
  setTimeout(() => banner.classList.add("cin-out"), 1600); // 共 2 秒淡出
  removeAfter(banner, 2400);
}

// ===== 成就达成横幅（任务三）：复用横幅样式，徽章 + 名称 + 描述，2.5s 淡出；
// 多个同时达成依次播放（队列）。重复触发由后端幂等保证（已达成不再返回）。
const achievementQueue = [];
let achievementPlaying = false;

function showOneAchievement(a, onDone) {
  const banner = document.createElement("div");
  banner.className = "cin-banner cin-achievement";
  banner.innerHTML = `
    <div class="cin-achievement-card">
      <span class="cin-achievement-badge">★</span>
      <div class="cin-achievement-main">
        <p class="cin-achievement-tip">成就达成</p>
        <p class="cin-achievement-name">${escHtml(a.name)}</p>
        <p class="cin-achievement-desc">${escHtml(a.desc)}</p>
      </div>
    </div>`;
  document.body.appendChild(banner);
  requestAnimationFrame(() => banner.classList.add("cin-show"));
  setTimeout(() => banner.classList.add("cin-out"), 1800); // 共 2.5s 淡出
  removeAfter(banner, 2500, onDone);
}

export function playAchievementQueue(list) {
  if (!Array.isArray(list)) return;
  achievementQueue.push(...list);
  if (achievementPlaying) return;
  achievementPlaying = true;
  const next = () => {
    const a = achievementQueue.shift();
    if (!a) { achievementPlaying = false; return; }
    showOneAchievement(a, () => setTimeout(next, 300));
  };
  next();
}
