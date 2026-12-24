// ===== UI：登录/注册表单、错误提示、HUD、退出按钮 =====
import { login, register, clearToken, setToken } from "./api.js";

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
  $("hud-gold").textContent = `金币 ${save.gold}`;
  setPeriod(save.period === "night");
  if (save.day) $("hud-day").dataset.day = save.day;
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
      + `<span class="swatch" style="background:${item.color}"></span><br>`
      + `<span class="slot-name">${item.name}</span>`
      + `<span class="count"></span>`;
    bar.appendChild(slot);
  });
}

// 手持栏刷新：选中高亮 + 种子数量
export function updateHotbar(hotbar, toolIndex, seedCountFn) {
  document.querySelectorAll("#hotbar .slot").forEach((slot, i) => {
    slot.classList.toggle("selected", i === toolIndex);
    const item = hotbar[i];
    const countEl = slot.querySelector(".count");
    countEl.textContent = item.kind === "seed" ? ` ×${seedCountFn(item.id)}` : "";
  });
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
  return !$("sleep-modal").hidden;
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
  buildHotbar(hotbar);
}
