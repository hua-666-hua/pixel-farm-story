// ===== 渲染：可见区 tile 色块 + 色块小人；相机视口居中跟随、边缘不越界 =====
import { TILE, VIEW_W, VIEW_H, TILE_INFO, inFarmArea } from "./world.js";
import { player } from "./player.js";
import { farm, facingInfo, HOTBAR } from "./farm.js";
import { npcs, npcNear } from "./npc.js";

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

export function draw(ctx, map, night) {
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

  drawFarmTiles(ctx, map, startCol, endCol, startRow, endRow);
  drawFacingHighlight(ctx, map);
  drawNPCs(ctx, map);
  drawPlayer(ctx);
  if (night) {
    // 夜晚整体变暗遮罩
    ctx.fillStyle = "rgba(10, 10, 40, 0.45)";
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  }
}

// 农田瓦片视觉：locked(底色)/tilled 深褐/湿土加深/作物随 stage 变化/mature 果实
function drawFarmTiles(ctx, map, startCol, endCol, startRow, endRow) {
  if (map.name !== "farm") return;
  const sx = camera.x, sy = camera.y;
  for (let row = Math.max(startRow, 0); row <= endRow; row++) {
    for (let col = Math.max(startCol, 0); col <= endCol; col++) {
      if (!inFarmArea(col, row)) continue;
      const t = farm.tiles[`${col},${row}`];
      if (!t) continue; // locked 显示农田区底色即可
      const px = col * TILE - sx;
      const py = row * TILE - sy;
      if (t.state === "tilled") {
        ctx.fillStyle = "#8a6a45";
        ctx.fillRect(px + 2, py + 2, TILE - 4, TILE - 4);
        if (t.watered) {
          ctx.fillStyle = "#5e4a30"; // 当日湿土
          ctx.fillRect(px + 2, py + 2, TILE - 4, TILE - 4);
        }
      }
      if (t.crop && !t.mature) {
        // 幼苗色块随 stage 变大
        const size = 6 + Math.min(t.stage, 3) * 4;
        ctx.fillStyle = "#9edc72";
        ctx.fillRect(px + (TILE - size) / 2, py + (TILE - size) / 2, size, size);
      }
      if (t.mature) {
        // 成熟：果实放大至 tile 45% + 轻微上下浮动 + 地块高亮描边（一眼识别可收获）
        const bob = Math.round(Math.sin(performance.now() / 280 + col * 3.1 + row * 1.7) * 2);
        const size = Math.round(TILE * 0.45);
        const fx = px + (TILE - size) / 2;
        const fy = py + (TILE - size) / 2 + bob;
        ctx.strokeStyle = "rgba(255, 230, 120, 0.95)";
        ctx.lineWidth = 2;
        ctx.strokeRect(px + 1.5, py + 1.5, TILE - 3, TILE - 3);
        ctx.fillStyle = CROP_COLORS[t.crop] || "#e5484d";
        ctx.fillRect(fx, fy, size, size);
        ctx.fillStyle = "rgba(255,255,255,0.85)";
        ctx.fillRect(fx + 2, fy + 2, 3, 3);
      }
    }
  }
}

const CROP_COLORS = {
  radish: "#e5484d",
  potato: "#c98a4b",
  tomato: "#d9453a",
  pumpkin: "#e88a2a",
};

// 面向格高亮（farm 地图农田区内）
function drawFacingHighlight(ctx, map) {
  if (map.name !== "farm") return;
  const { col, row, inArea } = facingInfo();
  if (!inArea) return;
  ctx.strokeStyle = "rgba(255, 235, 150, 0.9)";
  ctx.lineWidth = 2;
  ctx.strokeRect(col * TILE - camera.x + 1, row * TILE - camera.y + 1, TILE - 2, TILE - 2);
}

// 村庄 NPC 色块小人：阴影 + 身体 + 头 + 名牌；靠近时"按E对话"，可接任务头顶"!"
function drawNPCs(ctx, map) {
  if (map.name !== "village") return;
  const near = npcNear(player);
  for (const npc of npcs) {
    const px = Math.round(npc.x - camera.x);
    const py = Math.round(npc.y - camera.y);
    if (px < -40 || px > VIEW_W + 40 || py < -40 || py > VIEW_H + 40) continue;

    ctx.fillStyle = "rgba(0,0,0,0.25)";
    ctx.beginPath();
    ctx.ellipse(px, py + 8, 10, 4, 0, 0, Math.PI * 2);
    ctx.fill();

    // 双腿：走动时交替摆动
    const swing = npc.moving ? Math.sin(npc.animT) * 3 : 0;
    ctx.fillStyle = "#4a3b8a";
    ctx.fillRect(px - 7, py + 2, 5, 8 + swing);
    ctx.fillRect(px + 2, py + 2, 5, 8 - swing);

    ctx.fillStyle = npc.color;
    ctx.fillRect(px - 8, py - 10, 16, 13);

    ctx.fillStyle = "#f2c9a0";
    ctx.beginPath();
    ctx.arc(px, py - 15, 7, 0, Math.PI * 2);
    ctx.fill();

    // 名牌（抬高给"按E对话"提示留位）
    ctx.fillStyle = "rgba(20, 24, 32, 0.75)";
    const label = `${npc.name}·${npc.role}`;
    ctx.fillRect(px - 34, py - 46, 68, 13);
    ctx.fillStyle = "#ffe9a8";
    ctx.font = "11px 'Microsoft YaHei', sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(label, px, py - 36);

    // 玩家靠近：名字下方"按E对话"提示
    if (near === npc) {
      ctx.fillStyle = "rgba(20, 24, 32, 0.85)";
      ctx.fillRect(px - 30, py - 32, 60, 13);
      ctx.fillStyle = "#9ee37d";
      ctx.fillText("按 E 对话", px, py - 22);
    }

    // 有可接任务：头顶金色"!"气泡
    if (npc.isOffered) {
      ctx.fillStyle = "#ffd23f";
      ctx.beginPath();
      ctx.arc(px + 12, py - 34, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#7a3c00";
      ctx.font = "bold 11px sans-serif";
      ctx.fillText("!", px + 12, py - 30);
    }
    ctx.textAlign = "start";
  }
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

  // 头顶手持物小图标
  const held = HOTBAR[farm.toolIndex];
  if (held) {
    ctx.fillStyle = held.color;
    ctx.fillRect(px - 5, py - 34, 10, 10);
    ctx.strokeStyle = "rgba(255,255,255,0.8)";
    ctx.lineWidth = 1;
    ctx.strokeRect(px - 5.5, py - 34.5, 11, 11);
  }
}
