// ===== 入口：登录流程、游戏启动、rAF 主循环 =====
import { getToken, getSave, savePlayerPos, clearToken } from "./api.js";
import { TILE, getMap, entryPos } from "./world.js";
import { player, setPos, update as updatePlayer } from "./player.js";
import { updateCamera, draw } from "./render.js";
import { initInput, consumePressed } from "./input.js";
import { initUI, showLogin, showGame, updateHud } from "./ui.js";

const ctx = document.getElementById("game").getContext("2d", { alpha: false });
ctx.imageSmoothingEnabled = false; // 像素贴图阶段避免模糊

let running = false;
let lastTime = 0;
let currentSave = null;

function loop(now) {
  if (!running) return;
  const dt = Math.min((now - lastTime) / 1000, 0.1); // 帧率无关，切页签不跳变
  lastTime = now;

  updatePlayer(dt);
  const map = getMap(player.map);
  updateCamera(map);
  draw(ctx, map);

  // E 键切图（一次性消费，长按不会连续触发）
  if (consumePressed("KeyE")) {
    trySwitchMap(map);
  }
  requestAnimationFrame(loop);
}

// 玩家中心距路牌中心 48px 内即视为靠近
function trySwitchMap(map) {
  for (const sign of map.signs) {
    const sx = sign.col * TILE + TILE / 2;
    const sy = sign.row * TILE + TILE / 2;
    if (Math.hypot(player.x - sx, player.y - sy) <= 48) {
      switchMap(sign.to, sign.entry);
      return;
    }
  }
}

async function switchMap(toMap, entry) {
  const pos = entryPos(toMap, entry.col, entry.row);
  setPos(pos.x, pos.y, toMap);
  try {
    await savePlayerPos(toMap, pos.x, pos.y); // api.md：切换地图位置入存档
  } catch (e) {
    console.warn("位置保存失败:", e.message);
  }
}

function stopLoop() {
  running = false;
}

function startGame(save) {
  currentSave = save;
  setPos(save.player_pos.x, save.player_pos.y, save.player_pos.map);
  updateHud(save);
  showGame();
  if (!running) {
    running = true;
    lastTime = performance.now();
    requestAnimationFrame(loop);
  }
}

async function tryResumeWithToken() {
  if (!getToken()) return false;
  try {
    const save = await getSave(); // 401 会由 api.js 统一清 token 并广播
    startGame(save);
    return true;
  } catch {
    return false;
  }
}

// ===== 事件接线 =====
window.addEventListener("auth:success", async (e) => {
  try {
    const save = await getSave();
    startGame(save);
  } catch (err) {
    showLogin(`进入游戏失败：${err.message}`);
  }
});

window.addEventListener("auth:unauthorized", () => {
  stopLoop();
  clearToken();
  showLogin("登录已过期，请重新登录");
});

window.addEventListener("auth:logout", () => {
  stopLoop();
  showLogin();
});

// ===== 启动 =====
initUI();
initInput();
tryResumeWithToken();
