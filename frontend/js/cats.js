// ===== 流浪猫彩蛋（任务七）：3 只非战斗装饰猫（Sprout 小人表调色副本） =====
// 纯客户端随机：位置不进存档、每日（夜→昼切换）重置；不碰撞、不进对话面板、无名字无好感。
// 白天 farm/village/grove 三图各分布一只随机溜达（按 E 撸猫弹"喵~"）；
// 夜晚走回农场农舍门口，到位后淡出进屋睡觉（次日白天随机点位淡入）。
import { TILE, getMap, tileAt, isSolid, inFarmArea } from "./world.js?v=t31";
import { pointInBuilding } from "./assets.js?v=t31";
import { player } from "./player.js?v=t31";
import { camera } from "./render.js?v=t31";

const CAT_DEFS = [
  { id: "cat_orange", sheet: "@generated/cat_orange.png" },
  { id: "cat_gray",   sheet: "@generated/cat_gray.png" },
  { id: "cat_white",  sheet: "@generated/cat_white.png" },
];
const SPEED = 45;          // 猫步速（比 NPC 慢，闲逛感）
const NIGHT = "night";

export const cats = [];

// 夜晚进屋点：农舍门口（HOUSE_DOOR = (31,8) 格中心）附近三处草格，走到位后淡出进屋
const SLEEP_SPOTS = [[30, 8], [32, 8], [33, 8]];
const FADE_SPEED = 1.5; // 进屋淡出速率（透明度/秒，与 NPC 一致）

function tileCenter(col, row) {
  return { x: col * TILE + TILE / 2, y: row * TILE + TILE / 2 };
}

// 可停留判定：界内 + 非实心 + 非建筑空气墙 + 农田耕作区外（不进耕作格/门口）
function spotOk(mapName, x, y) {
  const map = getMap(mapName);
  const col = Math.floor(x / TILE);
  const row = Math.floor(y / TILE);
  if (col < 0 || row < 0 || col >= map.w || row >= map.h) return false;
  if (isSolid(tileAt(map, col, row))) return false;
  if (pointInBuilding(mapName, x, y)) return false;
  if (mapName === "farm" && inFarmArea(col, row)) return false;
  return true;
}

function randomSpot(mapName) {
  const map = getMap(mapName);
  for (let tries = 0; tries < 40; tries++) {
    const x = (1 + Math.random() * (map.w - 2)) * TILE;
    const y = (1 + Math.random() * (map.h - 2)) * TILE;
    if (spotOk(mapName, x, y)) return { x, y };
  }
  return { x: TILE * 2, y: TILE * 2 }; // 兜底（理论不可达：地图边缘必可走）
}

function pickWanderTarget(cat) {
  for (let tries = 0; tries < 8; tries++) {
    const ang = Math.random() * Math.PI * 2;
    const d = 24 + Math.random() * 120;
    const tx = cat.x + Math.cos(ang) * d;
    const ty = cat.y + Math.sin(ang) * d;
    if (spotOk(cat.map, tx, ty)) {
      cat.tx = tx;
      cat.ty = ty;
      break;
    }
  }
  cat.waitT = 1.5 + Math.random() * 3; // 停留后再走：猫的悠闲感
}

// 每日重置（夜→昼切换时调用）：三张地图随机分配 + 随机出生点
function rollDay() {
  const maps = ["farm", "village", "grove"].sort(() => Math.random() - 0.5);
  for (let i = 0; i < cats.length; i++) {
    const cat = cats[i];
    const pos = randomSpot(maps[i]);
    cat.map = maps[i];
    cat.x = pos.x;
    cat.y = pos.y;
    cat.tx = pos.x;
    cat.ty = pos.y;
    cat.state = "stroll";
    cat.waitT = 0.5 + Math.random() * 2;
    cat.bubbleT = 0;
    cat.moving = false;
    cat.facing = "down";
    cat.alpha = 1;
  }
}

// 世界配置加载后调用一次；canvas 上挂点击命中检测
export function initCats(canvas) {
  cats.length = 0;
  for (const def of CAT_DEFS) {
    cats.push({ ...def, map: "farm", x: 0, y: 0, tx: 0, ty: 0,
      moving: false, animT: 0, facing: "down", waitT: 0,
      state: "stroll", bubbleT: 0, alpha: 1, lastPeriod: "day" });
  }
  rollDay();
  canvas.addEventListener("click", (e) => {
    // 命中检测：屏幕坐标 → 世界坐标（canvas 固定 960×600，按 CSS 缩放换算）
    const rect = canvas.getBoundingClientRect();
    const wx = (e.clientX - rect.left) * (canvas.width / rect.width) + camera.x;
    const wy = (e.clientY - rect.top) * (canvas.height / rect.height) + camera.y;
    for (const cat of cats) {
      if (cat.map !== player.map) continue;
      // 命中框：以猫脚底点为中心的身位盒（略放大便于点中）
      if (wx >= cat.x - 18 && wx <= cat.x + 18 && wy >= cat.y - 40 && wy <= cat.y + 10) {
        cat.bubbleT = 1.6; // 喵~ 气泡 1 秒淡出
        break;
      }
    }
  });
}

// 玩家附近可撸的猫（同图、在场、44px 内）——E 键互动入口（main.js handleE）
export function catNear(p, radius = 44) {
  let best = null;
  let bestD = radius;
  for (const cat of cats) {
    if (cat.map !== p.map || cat.alpha < 0.5) continue;
    const d = Math.hypot(p.x - cat.x, p.y - cat.y);
    if (d <= bestD) { best = cat; bestD = d; }
  }
  return best;
}

let lastPeriod = "day";

export function updateCats(dt, period) {
  if (period !== lastPeriod) {
    if (period === NIGHT) {
      // 夜晚：全部回农场农舍门口，走到位后淡出"进屋睡觉"
      for (let i = 0; i < cats.length; i++) {
        const [col, row] = SLEEP_SPOTS[i % SLEEP_SPOTS.length];
        const c = tileCenter(col, row);
        const cat = cats[i];
        if (!spotOk("farm", c.x, c.y)) {
          const alt = randomSpot("farm");
          cat.tx = alt.x;
          cat.ty = alt.y;
        } else {
          cat.tx = c.x;
          cat.ty = c.y;
        }
        cat.map = "farm";
        cat.state = "toSleep";
        cat.bubbleT = 0;
      }
    } else {
      rollDay(); // 每日重置位置
    }
    lastPeriod = period;
  }
  for (const cat of cats) {
    if (cat.bubbleT > 0) cat.bubbleT = Math.max(0, cat.bubbleT - dt);
    if (cat.state === "sleep") {
      // 到门口：淡出进屋（alpha→0 后不再绘制，次日白天随机点位淡入）
      cat.moving = false;
      cat.alpha = Math.max(0, cat.alpha - FADE_SPEED * dt);
      if (cat.alpha <= 0) cat.state = "indoors";
      continue;
    }
    if (cat.state === "indoors") continue;
    const dx = cat.tx - cat.x;
    const dy = cat.ty - cat.y;
    const dist = Math.hypot(dx, dy);
    if (dist > 3) {
      const step = Math.min(SPEED * dt, dist);
      cat.x += (dx / dist) * step;
      cat.y += (dy / dist) * step;
      cat.moving = true;
      cat.animT += dt * 9;
      cat.facing = Math.abs(dx) > Math.abs(dy)
        ? (dx > 0 ? "right" : "left") : (dy > 0 ? "down" : "up");
    } else if (cat.state === "toSleep") {
      cat.state = "sleep"; // 到门口：转身进屋（淡出）
      cat.moving = false;
      cat.facing = "up";
    } else {
      cat.moving = false;
      cat.waitT -= dt;
      if (cat.waitT <= 0) pickWanderTarget(cat);
    }
  }
}
