// ===== 后端 API 封装：token 管理、统一错误解析、401 自动跳登录 =====
// 仅本机 5500 静态服务器开发方式走绝对地址；其余（8000 同源/公网同源部署）一律相对路径
const API_BASE =
  location.port === "5500" ? "http://127.0.0.1:8000" : "";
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
    // 登录/注册接口自身的 401 是凭证错误（业务失败），不触发全局登出
    if (!path.startsWith("/api/auth/")) {
      clearToken();
      window.dispatchEvent(new CustomEvent("auth:unauthorized"));
      throw new Error("登录已过期");
    }
    const authErr = await res.json().catch(() => ({}));
    throw new Error(parseDetail(authErr) || "用户名或密码错误");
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

// 玩家形象（任务二）：short=短发少年 / long=长发姑娘，开场选择后写入存档
export function saveAppearance(appearance) {
  return apiFetch("/api/save", { method: "PUT", auth: true, body: { appearance } });
}

// 玩家名字（任务二）：开场登记填写，随首次存档写入
export function savePlayerName(playerName) {
  return apiFetch("/api/save", { method: "PUT", auth: true, body: { player_name: playerName } });
}

// 手持槽索引（空手槽批次）：切槽时随存档持久化（fire-and-forget，失败不打断游戏）
export function saveToolIndex(index) {
  return apiFetch("/api/save", { method: "PUT", auth: true, body: { tool_index: index } })
    .catch(() => {});
}

// ===== 存档大厅（多存档槽位）=====
export function listSaves() {
  return apiFetch("/api/saves", { auth: true });
}

export function selectSave(slot) {
  return apiFetch("/api/saves/select", { method: "POST", auth: true, body: { slot } });
}

export function deleteSave(slot) {
  return apiFetch(`/api/saves/${slot}`, { method: "DELETE", auth: true });
}

// 农场动作与睡觉（本阶段种植闭环）
export function farmAction(action, body) {
  return apiFetch(`/api/farm/${action}`, { method: "POST", auth: true, body });
}

export function gameSleep(elapsedSeconds, faint = false) {
  return apiFetch("/api/game/sleep", { method: "POST", auth: true, body: { elapsed_seconds: elapsedSeconds, faint } });
}

// ===== 经济闭环（商店/任务/工具升级/世界配置） =====
export function getWorldConfig() {
  return apiFetch("/api/world/config"); // 公共数据，无需登录
}

export function shopBuy(itemId, count = 1) {
  return apiFetch("/api/shop/buy", { method: "POST", auth: true, body: { item_id: itemId, count } });
}

export function shopSell(itemId, count = 1) {
  return apiFetch("/api/shop/sell", { method: "POST", auth: true, body: { item_id: itemId, count } });
}

export function listTasks() {
  return apiFetch("/api/tasks", { auth: true });
}

export function acceptTask(taskId) {
  return apiFetch(`/api/tasks/${taskId}/accept`, { method: "POST", auth: true });
}

export function deliverTask(taskId) {
  return apiFetch(`/api/tasks/${taskId}/deliver`, { method: "POST", auth: true });
}

export function upgradeTool(toolId) {
  return apiFetch("/api/game/upgrade", { method: "POST", auth: true, body: { tool_id: toolId } });
}

// ===== 小树林（M25）：种树 / 拾取（item_id 决定树种遗传） =====
export function grovePlant(x, y, itemId) {
  return apiFetch("/api/grove/plant", { method: "POST", auth: true, body: { x, y, item_id: itemId } });
}

export function grovePickup(kind, id) {
  return apiFetch("/api/grove/pickup", { method: "POST", auth: true, body: { kind, id } });
}

// ===== NPC 智能体对话（gift_item_id：送礼通道，可空） =====
export function npcChat(npcId, message, giftItemId = null) {
  return apiFetch("/api/npc/chat", {
    method: "POST", auth: true,
    body: { npc_id: npcId, message, gift_item_id: giftItemId },
  });
}
