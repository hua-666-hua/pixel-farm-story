// ===== 后端 API 封装：token 管理、统一错误解析、401 自动跳登录 =====
const API_BASE = "http://127.0.0.1:8000";
const TOKEN_KEY = "farm_token";

export function getToken() { return localStorage.getItem(TOKEN_KEY); }
export function setToken(t) { localStorage.setItem(TOKEN_KEY, t); }
export function clearToken() { localStorage.removeItem(TOKEN_KEY); }

// FastAPI detail 可能是字符串或 422 校验数组，统一转成可读文案
function parseDetail(data) {
  const d = data && data.detail;
  if (!d) return "请求失败";
  if (typeof d === "string") return d;
  if (Array.isArray(d)) {
    return d.map((item) => item.msg || JSON.stringify(item)).join("；");
  }
  return JSON.stringify(d);
}

export async function apiFetch(path, { method = "GET", body = null, auth = false } = {}) {
  const headers = { "Content-Type": "application/json" };
  const token = getToken();
  if (auth) {
    if (!token) {
      window.dispatchEvent(new CustomEvent("auth:unauthorized"));
      throw new Error("未登录");
    }
    headers["Authorization"] = `Bearer ${token}`;
  }
  let res;
  try {
    res = await fetch(API_BASE + path, {
      method,
      headers,
      body: body ? JSON.stringify(body) : null,
    });
  } catch {
    throw new Error("无法连接服务器，请确认后端已启动");
  }
  if (res.status === 401) {
    clearToken();
    window.dispatchEvent(new CustomEvent("auth:unauthorized"));
    throw new Error("登录已过期");
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(parseDetail(data));
    err.status = res.status;
    throw err;
  }
  return data;
}

export function register(username, password) {
  return apiFetch("/api/auth/register", { method: "POST", body: { username, password } });
}

export function login(username, password) {
  return apiFetch("/api/auth/login", { method: "POST", body: { username, password } });
}

export function getSave() {
  return apiFetch("/api/save", { auth: true });
}

// 地图切换时持久化玩家位置（api.md：PUT /api/save 仅覆盖玩家位置与引导标记）
export function savePlayerPos(map, x, y) {
  return apiFetch("/api/save", { method: "PUT", auth: true, body: { player_pos: { map, x, y } } });
}

// 农场动作与睡觉（本阶段种植闭环）
export function farmAction(action, body) {
  return apiFetch(`/api/farm/${action}`, { method: "POST", auth: true, body });
}

export function gameSleep(elapsedSeconds) {
  return apiFetch("/api/game/sleep", { method: "POST", auth: true, body: { elapsed_seconds: elapsedSeconds } });
}
