// ===== 农场养殖角（任务B）：氛围动物彩蛋（鸡×2 成 + 雏鸡×1，牛×1 成 + 小牛×1） =====
// 定位与流浪猫同级：纯客户端装饰、不进存档、不产蛋产奶、无碰撞、不进对话面板、
// 无名字无好感度；位置每日重置（夜→昼切换）。
// 白天栏内小范围溜达（鸡步频快、牛慢，幼体约成体 60%）；夜晚走到鸡舍门口淡出进舍，
// 黎明在舍门口淡入。住址固定，无流浪猫的跨图长途路线。
import { TILE } from "./world.js?v=t24";
import { player } from "./player.js?v=t24";
import { camera } from "./render.js?v=t24";

// 栅栏围栏格范围（与 world.js buildFarm 的养殖角栅栏同步；北边 (33,13)(34,13) 为主路侧 2 格开口）
export const ANIMAL_PEN = { x1: 31, y1: 13, x2: 38, y2: 26 };

// 鸡舍：显示 72×72，贴栏内东北角；舍门口点为夜晚集合/黎明出现点
export const COOP = { x: 1142, y: 442, w: 72, h: 72 };   // 世界像素（约 (35.7,13.8) 起 2.25 格）
const COOP_DOOR = { x: 36 * TILE + 22, y: 17 * TILE + 16 }; // 舍门正下方格内

// 栏内可溜达范围（避开栅栏格与鸡舍占地）
const BOUNDS = {
  x1: (ANIMAL_PEN.x1 + 1) * TILE, x2: (ANIMAL_PEN.x2 + 1) * TILE - 10,
  y1: (ANIMAL_PEN.y1 + 1) * TILE, y2: (ANIMAL_PEN.y2 + 1) * TILE - 10,
};

// 动物定义（帧结构见 assets.js farmAnimalSheets 注释；朝向左为原生，右=镜像）
const ANIMAL_DEFS = [
  { id: "chicken_red",    sheet: "chickenRed",    fw: 16, fh: 16, rows: { walk: 0, peck: 1, down: null, up: null },
    frames: 4, scale: 2,    speed: 26, animRate: 14, kind: "chicken", cry: "咕咕~", hint: "按 E 撸鸡" },
  { id: "chicken_blonde", sheet: "chickenBlonde", fw: 16, fh: 16, rows: { walk: 0, peck: 1, down: null, up: null },
    frames: 4, scale: 2,    speed: 24, animRate: 13, kind: "chicken", cry: "咕咕~", hint: "按 E 撸鸡" },
  { id: "chick_yellow",   sheet: "chickYellow",   fw: 16, fh: 16, rows: { walk: 0, peck: 1, down: null, up: null },
    frames: 4, scale: 1.2,  speed: 30, animRate: 17, kind: "chicken", cry: "咕咕~", hint: "按 E 撸鸡" },
  { id: "cow_female",     sheet: "cowFemale",     fw: 32, fh: 32, rows: { walk: 0, peck: null, down: 1, up: 2 },
    frames: 4, scale: 2,    speed: 13, animRate: 6,  kind: "cow", cry: "哞~", hint: "按 E 摸牛" },
  { id: "calf_male",      sheet: "cowMale",       fw: 32, fh: 32, rows: { walk: 0, peck: null, down: 1, up: 2 },
    frames: 4, scale: 1.25, speed: 15, animRate: 8,  kind: "cow", cry: "哞~", hint: "按 E 摸牛" },
];

export const farmAnimals = [];

function inCoop(x, y) {
  return x > COOP.x - 6 && x < COOP.x + COOP.w + 6 && y > COOP.y + 12 && y < COOP.y + COOP.h + 10;
}

function pickTarget(animal) {
  for (let tries = 0; tries < 8; tries++) {
    const tx = BOUNDS.x1 + 6 + Math.random() * (BOUNDS.x2 - BOUNDS.x1 - 12);
    const ty = BOUNDS.y1 + 6 + Math.random() * (BOUNDS.y2 - BOUNDS.y1 - 12);
    if (!inCoop(tx, ty)) {
      animal.tx = tx;
      animal.ty = ty;
      return;
    }
  }
}

// 每日重置（夜→昼）：栏内随机分布，从舍门口淡入
function rollDay() {
  for (const a of farmAnimals) {
    a.x = COOP_DOOR.x;
    a.y = COOP_DOOR.y;
    a.tx = COOP_DOOR.x;
    a.ty = COOP_DOOR.y;
    a.state = "emerge";   // 黎明：舍门口淡入后再溜达
    a.alpha = 0;
    a.bubbleT = 0;
    a.moving = false;
    a.waitT = 0.4 + Math.random() * 1.6;
  }
}

// 世界配置加载后调用一次；canvas 挂点击命中检测
export function initFarmAnimals(canvas) {
  farmAnimals.length = 0;
  for (const def of ANIMAL_DEFS) {
    farmAnimals.push({
      ...def, x: COOP_DOOR.x, y: COOP_DOOR.y, tx: COOP_DOOR.x, ty: COOP_DOOR.y,
      moving: false, animT: Math.random() * 10, facing: "left",
      waitT: 0, state: "emerge", alpha: 0, bubbleT: 0,
    });
  }
  rollDay();
  canvas.addEventListener("click", (e) => {
    const rect = canvas.getBoundingClientRect();
    const wx = (e.clientX - rect.left) * (canvas.width / rect.width) + camera.x;
    const wy = (e.clientY - rect.top) * (canvas.height / rect.height) + camera.y;
    if (player.map !== "farm") return;
    for (const a of farmAnimals) {
      if (a.alpha <= 0.3) continue;
      const half = (a.fw * a.scale) / 2 + 4;
      if (wx >= a.x - half && wx <= a.x + half && wy >= a.y - a.fh * a.scale && wy <= a.y + 10) {
        a.bubbleT = 1.6; // 点击动物叫声气泡（时长与按 E 一致）
        break;
      }
    }
  });
}

let lastPeriod = "day";

// 玩家靠近的可交互动物（供渲染提示与按 E；对话面板优先级在 main.js 处理）
// 半径 64：牛体型大且玩家常隔一格站立，过小会导致摸牛落到农田分支弹"不是耕地"
export function petNear(radius = 64) {
  let best = null;
  let bestD = radius;
  for (const a of farmAnimals) {
    if (a.alpha < 0.5 || player.map !== "farm") continue;
    const d = Math.hypot(player.x - a.x, player.y - a.y);
    if (d <= bestD) { best = a; bestD = d; }
  }
  return best;
}

export function updateFarmAnimals(dt, period) {
  if (period !== lastPeriod) {
    if (period === "night") {
      for (const a of farmAnimals) {
        a.tx = COOP_DOOR.x;
        a.ty = COOP_DOOR.y;
        a.state = "toCoop";
        a.bubbleT = 0;
      }
    } else {
      rollDay();
    }
    lastPeriod = period;
  }
  for (const a of farmAnimals) {
    if (a.bubbleT > 0) a.bubbleT = Math.max(0, a.bubbleT - dt);
    if (a.state === "sleep") { a.moving = false; continue; }
    if (a.state === "emerge") {
      a.alpha = Math.min(1, a.alpha + 1.5 * dt); // 黎明舍门口淡入
      if (a.alpha >= 1) {
        a.state = "stroll";
        pickTarget(a);
      }
      continue;
    }
    const dx = a.tx - a.x;
    const dy = a.ty - a.y;
    const dist = Math.hypot(dx, dy);
    if (dist > 3) {
      const step = Math.min(a.speed * dt, dist);
      a.x += (dx / dist) * step;
      a.y += (dy / dist) * step;
      a.moving = true;
      a.animT += dt * a.animRate;
      if (a.kind === "cow" && Math.abs(dx) <= Math.abs(dy)) {
        a.facing = dy > 0 ? "down" : "up";
      } else {
        a.facing = dx > 0 ? "right" : "left";
      }
    } else if (a.state === "toCoop") {
      a.alpha = Math.max(0, a.alpha - 1.5 * dt); // 夜晚到位：门口淡出进舍
      if (a.alpha <= 0) a.state = "sleep";
      a.moving = false;
    } else {
      a.moving = false;
      a.waitT -= dt;
      if (a.waitT <= 0) {
        pickTarget(a);
        a.waitT = 0.8 + Math.random() * 1.7;
      }
    }
  }
}
