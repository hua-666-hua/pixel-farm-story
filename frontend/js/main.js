// ===== 入口：登录流程、时钟系统、rAF 主循环、睡觉与种植接线 =====
import { getToken, getSave, savePlayerPos, clearToken, gameSleep } from "./api.js";
import { TILE, getMap, entryPos, HOUSE_DOOR } from "./world.js";
import { player, setPos, update as updatePlayer } from "./player.js";
import { updateCamera, draw } from "./render.js";
import { initInput, consumePressed } from "./input.js";
import { initUI, showLogin, showGame, updateHud, setPeriod, setDay,
         showSleepModal, isModalOpen, showDayTransition, toast } from "./ui.js";
import { HOTBAR, farm, setTilesFromSave, setInventory, selectTool,
         tryFarmAction, seedCount, updateHotbarFor } from "./farm.js";

const ctx = document.getElementById("game").getContext("2d", { alpha: false });
ctx.imageSmoothingEnabled = false; // 像素贴图阶段避免模糊

let running = false;
let lastTime = 0;

// ===== 前端时钟：一天60秒=白天40+夜晚20，循环推进；天数只在睡觉时增加 =====
const clock = {
  elapsed: 0,   // 距上次睡觉的实际秒数（睡觉时上报后端）
  period: "day",
};

function updateClock(dt) {
  clock.elapsed += dt;
  const pos = clock.elapsed % 60;
  const night = pos >= 40;
  const newPeriod = night ? "night" : "day";
  if (newPeriod !== clock.period) {
    clock.period = newPeriod;
    setPeriod(night);
  }
}

// ===== 主循环 =====
function loop(now) {
  if (!running) return;
  const dt = Math.min((now - lastTime) / 1000, 0.1); // 帧率无关，切页签不跳变
  lastTime = now;

  if (!isModalOpen()) {
    updatePlayer(dt);
    updateClock(dt);
  }
  const map = getMap(player.map);
  updateCamera(map);
  draw(ctx, map, clock.period === "night");

  if (!isModalOpen() && consumePressed("KeyE")) {
    handleE(map);
  }
  // 数字键 1-6 切换手持
  for (let i = 0; i < HOTBAR.length; i++) {
    if (consumePressed(`Digit${i + 1}`)) {
      selectTool(i);
    }
  }
  requestAnimationFrame(loop);
}

// E 键优先级：路牌切图 > 农舍睡觉 > 农田动作
function handleE(map) {
  for (const sign of map.signs) {
    const sx = sign.col * TILE + TILE / 2;
    const sy = sign.row * TILE + TILE / 2;
    if (Math.hypot(player.x - sx, player.y - sy) <= 48) {
      switchMap(sign.to, sign.entry);
      return;
    }
  }
  if (player.map === HOUSE_DOOR.map
      && Math.hypot(player.x - HOUSE_DOOR.x, player.y - HOUSE_DOOR.y) <= 48) {
    showSleepModal(doSleep);
    return;
  }
  tryFarmAction();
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
  clock.elapsed = 0;
  clock.period = "day";
  setPeriod(false);
  showDayTransition(resp.day, async () => {
    setDay(resp.day);
    try {
      const save = await getSave();
      applySave(save); // 生长结算/浇水重置以服务端为准
    } catch (e) {
      toast(`刷新存档失败: ${e.message}`);
    }
  });
}

// ===== 存档应用 =====
function applySave(save) {
  document.getElementById("hud-gold").textContent = `金币 ${save.gold}`;
  setTilesFromSave(save.maps);
  setInventory(save.inventory);
  updateHotbarFor();
}

function startGame(save) {
  setPos(save.player_pos.x, save.player_pos.y, save.player_pos.map);
  updateHud(save);
  applySave(save);
  // 与存档时段衔接：夜晚存档从夜晚起点开始计时
  clock.elapsed = save.period === "night" ? 40 : 0;
  clock.period = save.period === "night" ? "night" : "day";
  setPeriod(clock.period === "night");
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
window.addEventListener("auth:success", async () => {
  try {
    const save = await getSave();
    startGame(save);
  } catch (err) {
    showLogin(`进入游戏失败：${err.message}`);
  }
});

window.addEventListener("auth:unauthorized", () => {
  running = false;
  clearToken();
  showLogin("登录已过期，请重新登录");
});

window.addEventListener("auth:logout", () => {
  running = false;
  showLogin();
});

// ===== 启动 =====
initUI(HOTBAR);
initInput();
tryResumeWithToken();
