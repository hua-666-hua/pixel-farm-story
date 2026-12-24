// ===== 渲染：可见区 tile 色块 + 色块小人；相机视口居中跟随、边缘不越界 =====
import { TILE, VIEW_W, VIEW_H, TILE_INFO } from "./world.js";
import { player } from "./player.js";

export const camera = { x: 0, y: 0 };

export function updateCamera(map) {
  const mapW = map.w * TILE;
  const mapH = map.h * TILE;
  camera.x = player.x - VIEW_W / 2;
  camera.y = player.y - VIEW_H / 2;
  if (mapW <= VIEW_W) {
    camera.x = (mapW - VIEW_W) / 2; // 地图小于视口时居中
  } else {
    camera.x = Math.min(Math.max(camera.x, 0), mapW - VIEW_W);
  }
  if (mapH <= VIEW_H) {
    camera.y = (mapH - VIEW_H) / 2;
  } else {
    camera.y = Math.min(Math.max(camera.y, 0), mapH - VIEW_H);
  }
}

export function draw(ctx, map) {
  ctx.fillStyle = "#14181f"; // 地图外区域底色
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);

  // 只绘制视口内的 tile
  const startCol = Math.max(0, Math.floor(camera.x / TILE));
  const endCol = Math.min(map.w - 1, Math.ceil((camera.x + VIEW_W) / TILE));
  const startRow = Math.max(0, Math.floor(camera.y / TILE));
  const endRow = Math.min(map.h - 1, Math.ceil((camera.y + VIEW_H) / TILE));

  for (let row = startRow; row <= endRow; row++) {
    for (let col = startCol; col <= endCol; col++) {
      const info = TILE_INFO[map.grid[row][col]];
      ctx.fillStyle = info.color;
      ctx.fillRect(
        Math.round(col * TILE - camera.x),
        Math.round(row * TILE - camera.y),
        TILE, TILE,
      );
    }
  }

  drawPlayer(ctx);
}

// 色块小人：头（肤色圆）+ 身体（蓝色）+ 双腿摆动；朝向用眼睛位置表现
function drawPlayer(ctx) {
  const { x, y, facing, moving, animT } = player;
  const px = Math.round(x - camera.x);
  const py = Math.round(y - camera.y);

  // 阴影
  ctx.fillStyle = "rgba(0,0,0,0.25)";
  ctx.beginPath();
  ctx.ellipse(px, py + 8, 10, 4, 0, 0, Math.PI * 2);
  ctx.fill();

  // 双腿：行走时高度交替摆动
  const swing = moving ? Math.sin(animT) * 3 : 0;
  ctx.fillStyle = "#4a3b8a";
  ctx.fillRect(px - 7, py + 2, 5, 8 + swing);
  ctx.fillRect(px + 2, py + 2, 5, 8 - swing);

  // 身体
  ctx.fillStyle = "#3b6fd9";
  ctx.fillRect(px - 8, py - 10, 16, 13);

  // 头
  ctx.fillStyle = "#f2c9a0";
  ctx.beginPath();
  ctx.arc(px, py - 15, 7, 0, Math.PI * 2);
  ctx.fill();

  // 眼睛（朝向指示）
  ctx.fillStyle = "#333";
  if (facing === "down") {
    ctx.fillRect(px - 4, py - 16, 2, 2);
    ctx.fillRect(px + 2, py - 16, 2, 2);
  } else if (facing === "left") {
    ctx.fillRect(px - 6, py - 16, 2, 2);
  } else if (facing === "right") {
    ctx.fillRect(px + 4, py - 16, 2, 2);
  }
  // up 朝向不画眼睛（后脑勺）
}
