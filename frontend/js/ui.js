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
  const periodText = save.period === "night" ? "夜晚" : "白天";
  $("hud-day").textContent = `第 ${save.day} 天 · ${periodText}`;
}

export function initUI() {
  $("btn-login").addEventListener("click", () => submit("login"));
  $("btn-register").addEventListener("click", () => submit("register"));
  $("inp-pass").addEventListener("keydown", (e) => {
    if (e.key === "Enter") submit("login");
  });
  $("btn-logout").addEventListener("click", () => {
    clearToken();
    window.dispatchEvent(new CustomEvent("auth:logout"));
  });
}
