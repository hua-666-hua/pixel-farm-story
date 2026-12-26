// ===== 玩家：位置、朝向、行走动画；帧率无关移动 + 分轴 tile/建筑碰撞 =====
import { TILE, tileAt, isSolid, getMap } from "./world.js?v=t23";
import { buildingSolidRects } from "./assets.js?v=t23";
import { obstacleSolidAt } from "./grove.js?v=t23";
import { moveAxis } from "./input.js?v=t23";

export const SPEED = 160; // px/s

export const player = {
  x: 200,
  y: 150,
  map: "farm",
  facing: "down",
  moving: false,
  animT: 0, // 行走动画相位
};

// 足部碰撞包围盒（相对中心）
const BOX = { halfW: 10, top: -8, bottom: 8 };

export function setPos(x, y, map) {
  player.x = x;
  player.y = y;
  player.map = map;
}

function collides(x, y, map) {
  const points = [
    [x - BOX.halfW, y + BOX.top],
    [x + BOX.halfW, y + BOX.top],
    [x - BOX.halfW, y + BOX.bottom],
    [x + BOX.halfW, y + BOX.bottom],
  ];
  for (const [px, py] of points) {
    const t = tileAt(map, Math.floor(px / TILE), Math.floor(py / TILE));
    if (isSolid(t)) return true;
    if (obstacleSolidAt(map.name, px, py)) return true; // M25/M26 树干与农场装饰占格
  }
  // 建筑空气墙（视觉底边占地，与渲染共用 buildingSpots.collision 声明）
  const rects = buildingSolidRects(map.name);
  for (const r of rects) {
    if (x + BOX.halfW > r.x && x - BOX.halfW < r.x + r.w
        && y + BOX.bottom > r.y && y + BOX.top < r.y + r.h) {
      return true;
    }
  }
  return false;
}

export function update(dt) {
  const { dx, dy } = moveAxis();
  const map = getMap(player.map);
  player.moving = dx !== 0 || dy !== 0;

  if (player.moving) {
    // 对角线归一化，保持速度 160px/s
    const len = Math.hypot(dx, dy);
    const vx = (dx / len) * SPEED * dt;
    const vy = (dy / len) * SPEED * dt;

    // 分轴移动：撞墙时另一轴仍可滑动
    const nx = player.x + vx;
    if (!collides(nx, player.y, map)) player.x = nx;
    const ny = player.y + vy;
    if (!collides(player.x, ny, map)) player.y = ny;

    // 地图边界
    player.x = Math.min(Math.max(player.x, BOX.halfW + 1), map.w * TILE - BOX.halfW - 1);
    player.y = Math.min(Math.max(player.y, -BOX.top + 1), map.h * TILE - BOX.bottom - 1);

    // 朝向：取位移更大的轴
    if (Math.abs(dx) >= Math.abs(dy)) {
      player.facing = dx < 0 ? "left" : "right";
    } else {
      player.facing = dy < 0 ? "up" : "down";
    }

    player.animT += dt * 10; // 腿部摆动相位
  } else {
    player.animT = 0;
  }
}
