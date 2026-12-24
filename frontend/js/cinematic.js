// ===== 剧情演出（任务一）：开场动画 / 好感升档演出 / 第一次丰收横幅 =====
// 全部为 DOM 覆盖层 + CSS 动画（css/cinematic.css），不动 Canvas 主循环。
// 开场播放期间 cinematicActive() 为真，main.js 主循环据此冻结游戏时钟。

import { ASSET_MAP, assetPath } from "./assets.js";
import { saveAppearance } from "./api.js";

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

// ===== 开场动画：黑屏 → 标题逐字 → 引入文字 → 形象选择 → 开始游戏按钮 =====
// 播放标记存 localStorage，播放过（含中途跳过）不再播；点击任意处直接跳过。
// 形象选择（任务二）：开始游戏前二选一（short/long），结果随首次存档写入 appearance；
// 游戏中途不可更换，选择结果同步到渲染（hairOf.player）。
export function maybePlayOpening() {
  if (openingEl || localStorage.getItem(OPENING_KEY) === "1") return;
  localStorage.setItem(OPENING_KEY, "1");

  const overlay = document.createElement("div");
  overlay.className = "cin-overlay";
  const title = "望丰村";
  overlay.innerHTML = `
    <div class="cin-opening">
      <div class="cin-title">${[...title].map((ch, i) =>
        `<span class="cin-letter" style="animation-delay:${0.3 + i * 0.45}s">${escHtml(ch)}</span>`).join("")}</div>
      <p class="cin-intro">青山与河流之间，两百年风调雨顺——<br>如今，轮到你接过那片荒芜的田地了。</p>
      <div class="cin-appearance">
        <p class="cin-appearance-tip">选择你的形象（进入后不可更换）</p>
        <div class="cin-appearance-cards">
          <button type="button" class="cin-appearance-card selected" data-appearance="short">
            <span class="cin-portrait" style="${portraitStyle("shorthair", 96)}"></span>
            <span class="cin-appearance-name">短发少年</span>
          </button>
          <button type="button" class="cin-appearance-card" data-appearance="long">
            <span class="cin-portrait" style="${portraitStyle("longhair", 96)}"></span>
            <span class="cin-appearance-name">长发姑娘</span>
          </button>
        </div>
      </div>
      <button type="button" class="cin-btn">开始游戏</button>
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

  const startBtn = overlay.querySelector(".cin-btn");
  startBtn.addEventListener("click", (e) => {
    e.stopPropagation(); // 只走按钮逻辑（含形象写入），不当作跳过
    saveAppearance(appearance).then(() => {
      ASSET_MAP.hairOf.player = appearance === "long" ? "longhair" : "shorthair";
    }).catch(() => { /* 写入失败不影响进入：首次存档请求会再携带 */ })
      .finally(finish);
  });
  overlay.addEventListener("click", finish); // 任意点击跳过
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
