// ===== 渲染：贴图渲染（Sunnyside 素材），任一贴图缺失自动回退原色块 =====
import { TILE, VIEW_W, VIEW_H, TILE_INFO, T, inFarmArea } from "./world.js";
import { player } from "./player.js";
import { farm, facingInfo, HOTBAR } from "./farm.js";
import { npcs, npcNear, npcFavor } from "./npc.js";
import { ASSET_MAP, sprite, drawEntry, drawSprite } from "./assets.js";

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

// tile 常量 → ASSET_MAP.tiles 键（GROUND 铺满格）；建筑格只铺底色
const GROUND_KEYS = {
  [T.GRASS]: "grass",
  [T.DIRT]: "dirt",
  [T.WATER]: "water",
  [T.ROAD]: "road",
  [T.FIELD]: "grass", // 农田区待垦格 = 草地底 + 杂草石子点缀（locked 辨认）
  [T.PLAZA]: "plaza",
  [T.GARDEN]: "grass", // 花园 = 草地 + 花朵点缀
};

// 建筑占地内贴图就绪时不铺底色（露出草地纹理），贴图缺失才回退色块
function buildingEntryAt(mapName, col, row) {
  const spots = ASSET_MAP.buildingSpots[mapName];
  if (!spots) return null;
  for (const s of spots) {
    const [x1, y1, x2, y2] = s.rect;
    if (col >= x1 && col <= x2 && row >= y1 && row <= y2) {
      return ASSET_MAP.buildings[s.key];
    }
  }
  return null;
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
      const t = map.grid[row][col];
      const info = TILE_INFO[t];
      const px = Math.round(col * TILE - camera.x);
      const py = Math.round(row * TILE - camera.y);
      // 建筑格：贴图就绪 → 先画草地再叠建筑精灵；缺失 → 回退底色色块
      const bEntry = (t === T.HOUSE || t === T.SHOP || t === T.SMITHY)
        ? buildingEntryAt(map.name, col, row) : null;
      if (bEntry && sprite(bEntry[0])) {
        drawEntry(ctx, ASSET_MAP.tiles.grass, px, py, TILE, TILE);
      } else {
        ctx.fillStyle = info.color;
        ctx.fillRect(px, py, TILE, TILE);
      }

      const key = GROUND_KEYS[t];
      if (key) {
        drawEntry(ctx, ASSET_MAP.tiles[key], px, py, TILE, TILE);
        if (t === T.GARDEN) drawGardenFlower(ctx, col, row, px, py);
      } else if (t === T.SIGN) {
        // 路牌：木箱贴图底边对齐格底（失败保持底色）
        drawEntry(ctx, ASSET_MAP.props.sign, px, py + TILE - 48, 32, 48);
      } else if (t === T.TREE) {
        // 树：整棵树冠+树干，2 倍放大，底边对齐格底，树冠上溢相邻格
        drawEntry(ctx, ASSET_MAP.props.tree, px + (TILE - 52) / 2, py + TILE - 68, 52, 68);
      }
      // HOUSE/SHOP/SMITHY 由 drawBuildings 整体绘制
    }
  }

  drawBuildings(ctx, map);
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

// 花园花朵：按格子坐标确定性偏移，避免每帧闪动
function drawGardenFlower(ctx, col, row, px, py) {
  const off = ((col * 7 + row * 13) % 3) - 1; // -1..1
  drawEntry(ctx, ASSET_MAP.props.flower, px + 10 + off * 4, py + 8 + off * 3, 16, 16);
}

// 建筑整体绘制：占地格内水平居中、底边对齐占地底边；失败保持瓦片底色
function drawBuildings(ctx, map) {
  const spots = ASSET_MAP.buildingSpots[map.name];
  if (!spots) return;
  for (const s of spots) {
    const [x1, y1, x2, y2] = s.rect;
    const entry = ASSET_MAP.buildings[s.key];
    const dw = Math.round(entry[3] * s.scale);
    const dh = Math.round(entry[4] * s.scale);
    const bx = x1 * TILE + Math.round(((x2 - x1 + 1) * TILE - dw) / 2) - camera.x;
    const by = (y2 + 1) * TILE - dh - camera.y;
    drawEntry(ctx, entry, bx, by, dw, dh);
  }
}

// 农田瓦片：locked 草地+杂草石子；soil 贴图区分耕地/湿土/播种；作物贴图底边中心对齐
function drawFarmTiles(ctx, map, startCol, endCol, startRow, endRow) {
  if (map.name !== "farm") return;
  const sx = camera.x, sy = camera.y;
  for (let row = Math.max(startRow, 0); row <= endRow; row++) {
    for (let col = Math.max(startCol, 0); col <= endCol; col++) {
      if (!inFarmArea(col, row)) continue;
      const t = farm.tiles[`${col},${row}`];
      const px = col * TILE - sx;
      const py = row * TILE - sy;
      if (!t) { // locked：杂草石子点缀，一眼分辨未开垦
        drawLockedDeco(ctx, col, row, px, py);
        continue;
      }
      if (t.state === "tilled") {
        // soil：无作物 00(干)/01(湿)，有作物 03(干)/04(湿)
        const soilKey = t.crop ? (t.watered ? "04" : "03") : (t.watered ? "01" : "00");
        if (!drawEntry(ctx, ASSET_MAP.soil[soilKey], px, py + 4, TILE, 24)) {
          ctx.fillStyle = "#8a6a45";
          ctx.fillRect(px + 2, py + 2, TILE - 4, TILE - 4);
        }
        if (t.watered) {
          // 湿土加深色湿渍，干/湿一眼可辨
          ctx.fillStyle = "rgba(30, 45, 90, 0.22)";
          ctx.fillRect(px, py + 4, TILE, 24);
        }
        // 耕地退化预警：idle_days ≥ 2 叠加枯草点缀（"再不放着就荒了"）
        if (!t.crop && (t.idle_days || 0) >= 2) {
          drawEntry(ctx, ASSET_MAP.props.tuft, px + 5, py + 8, 10, 8);
          drawEntry(ctx, ASSET_MAP.props.tuft, px + 16, py + 12, 10, 8);
          ctx.fillStyle = "rgba(186, 156, 78, 0.32)"; // 枯黄罩色 → 枯草观感
          ctx.fillRect(px + 4, py + 6, 24, 16);
        }
      }
      if (t.crop && !t.mature) drawCrop(ctx, t, px, py, 0);
      if (t.mature) {
        // 成熟：轻微上下浮动 + 地块高亮描边（一眼识别可收获）
        const bob = Math.round(Math.sin(performance.now() / 280 + col * 3.1 + row * 1.7) * 2);
        ctx.strokeStyle = "rgba(255, 230, 120, 0.95)";
        ctx.lineWidth = 2;
        ctx.strokeRect(px + 1.5, py + 1.5, TILE - 3, TILE - 3);
        if (!drawCrop(ctx, t, px, py, bob)) {
          const size = Math.round(TILE * 0.45);
          const fx = px + (TILE - size) / 2;
          const fy = py + (TILE - size) / 2 + bob;
          ctx.fillStyle = CROP_COLORS[t.crop] || "#e5484d";
          ctx.fillRect(fx, fy, size, size);
          ctx.fillStyle = "rgba(255,255,255,0.85)";
          ctx.fillRect(fx + 2, fy + 2, 3, 3);
        }
      }
    }
  }
}

// locked 格点缀：按格子坐标确定性散布杂草/石子（约 1/3 格有点缀，不闪动）
function drawLockedDeco(ctx, col, row, px, py) {
  const v = (col * 7 + row * 13) % 5;
  if (v >= 2) return; // 3/5 的格子保持纯草地
  const off = ((col * 5 + row * 3) % 3) - 1; // -1..1
  if (v === 0) {
    drawEntry(ctx, ASSET_MAP.props.tuft, px + 9 + off * 5, py + 10 + off * 3, 10, 8);
  } else {
    drawEntry(ctx, ASSET_MAP.props.stone, px + 8 + off * 4, py + 12 + off * 2, 14, 10);
  }
}

const CROP_COLORS = {
  radish: "#e5484d",
  potato: "#c98a4b",
  tomato: "#d9453a",
  pumpkin: "#e88a2a",
};

// 作物贴图：stage/grow_days 比例映射 00~05，3 倍放大，底边中心对齐地块
function drawCrop(ctx, t, px, py, bob) {
  const key = ASSET_MAP.cropKeyOf[t.crop];
  if (!key) return false;
  const growDays = (farm.growDays && farm.growDays[t.crop]) || 0;
  const ratio = growDays > 0 ? Math.min(t.stage / growDays, 1) : 1;
  const idx = t.mature ? 5 : Math.min(5, Math.floor(ratio * 6));
  const img = sprite(`crops/${key}_0${idx}.png`);
  if (!img) return false;
  const dw = img.naturalWidth * 3;
  const dh = img.naturalHeight * 3;
  return drawSprite(
    ctx, img, 0, 0, img.naturalWidth, img.naturalHeight,
    px + Math.round((TILE - dw) / 2), py + TILE - dh - 1 + bob, dw, dh,
  );
}

// 面向格高亮（farm 地图农田区内）：手持锄头时对可开垦格显示微光描边，其余保持黄色高亮
function drawFacingHighlight(ctx, map) {
  if (map.name !== "farm") return;
  const { col, row, inArea } = facingInfo();
  if (!inArea) return;
  const px = col * TILE - camera.x;
  const py = row * TILE - camera.y;
  const held = HOTBAR[farm.toolIndex];
  if (held && held.id === "hoe" && !farm.tiles[`${col},${row}`]) {
    const pulse = 0.55 + Math.sin(performance.now() / 220) * 0.25; // 微光呼吸
    ctx.fillStyle = `rgba(255, 255, 190, ${0.10 + pulse * 0.10})`;
    ctx.fillRect(px + 1, py + 1, TILE - 2, TILE - 2);
    ctx.strokeStyle = `rgba(255, 255, 210, ${pulse})`;
    ctx.lineWidth = 2;
    ctx.strokeRect(px + 1.5, py + 1.5, TILE - 3, TILE - 3);
  } else {
    ctx.strokeStyle = "rgba(255, 235, 150, 0.9)";
    ctx.lineWidth = 2;
    ctx.strokeRect(px + 1, py + 1, TILE - 2, TILE - 2);
  }
}

// 人物双层精灵：身体层 + 头发层同帧叠加；条带默认朝右，左向水平翻转，上下复用侧面帧
// 返回 false 表示贴图不可用（调用方回退色块小人）
function drawChar(ctx, x, y, facing, moving, animT, hairId) {
  const cfg = ASSET_MAP.chars;
  const [sx0, sy0, sw, sh] = cfg.srcRect;
  const S = cfg.scale;
  const dw = sw * S;
  const dh = sh * S;
  const strip = moving ? cfg.baseWalk : cfg.baseIdle;
  const frame = moving ? Math.floor(animT) % 8 : 0;
  const baseImg = sprite(strip[0]);
  const hairEntry = cfg.hair[hairId];
  const hairImg = hairEntry ? sprite((moving ? hairEntry[0] : hairEntry[1])) : null;
  const flip = facing === "left";
  const fx = frame * 96;
  const feetY = Math.round(y - camera.y) + 10; // 脚底与原色块小人足迹一致
  const dx = Math.round(x - camera.x) - (48 - sx0) * S;
  const dy = feetY - cfg.feetInSrc * S;
  const ok = drawSprite(ctx, baseImg, fx + sx0, sy0, sw, sh, dx, dy, dw, dh, flip);
  if (ok && hairImg) {
    drawSprite(ctx, hairImg, fx + sx0, sy0, sw, sh, dx, dy, dw, dh, flip);
  }
  return ok;
}

// 村庄 NPC：精灵（身体+头发）+ 主题色名牌；靠近时"按E对话"，可接任务头顶"!"
// 夜晚到门口淡出消失（alpha→0，名牌/"!"一并隐藏），白天从门口淡入
function drawNPCs(ctx, map) {
  if (map.name !== "village") return;
  const near = npcNear(player);
  for (const npc of npcs) {
    const px = Math.round(npc.x - camera.x);
    const py = Math.round(npc.y - camera.y);
    if (px < -40 || px > VIEW_W + 40 || py < -40 || py > VIEW_H + 40) continue;
    if (npc.alpha <= 0) continue; // 已进屋：整体不绘制

    ctx.save();
    ctx.globalAlpha = npc.alpha;
    ctx.fillStyle = "rgba(0,0,0,0.25)";
    ctx.beginPath();
    ctx.ellipse(px, py + 8, 10, 4, 0, 0, Math.PI * 2);
    ctx.fill();

    const ok = drawChar(ctx, npc.x, npc.y, npc.facing, npc.moving, npc.animT,
      ASSET_MAP.hairOf[npc.npc_id]);
    if (!ok) {
      // 回退：原色块小人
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
    }

    // 主题色名牌（抬高给"按E对话"提示留位）
    ctx.fillStyle = npc.color; // 主题色底，便于远看区分 NPC
    const label = `${npc.name}·${npc.role}`;
    ctx.fillRect(px - 34, py - 46, 68, 13);
    ctx.fillStyle = "rgba(24, 28, 38, 0.95)";
    ctx.font = "11px 'Microsoft YaHei', sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(label, px, py - 36);

    // 玩家靠近：名字下方"按E对话"提示（气泡贴图可选叠加）
    if (near === npc) {
      const chatImg = sprite(ASSET_MAP.ui.chat);
      if (chatImg) {
        drawSprite(ctx, chatImg, 0, 0, chatImg.naturalWidth, chatImg.naturalHeight,
          px - 12, py - 78, 24, 24);
      }
      ctx.fillStyle = "rgba(20, 24, 32, 0.85)";
      ctx.fillRect(px - 30, py - 32, 60, 13);
      ctx.fillStyle = "#9ee37d";
      ctx.fillText("按 E 对话", px, py - 22);
    }

    // 有可接任务：头顶金色"!"气泡（优先）；否则挚友（好感≥100）头顶爱心气泡
    if (npc.isOffered) {
      ctx.fillStyle = "#ffd23f";
      ctx.beginPath();
      ctx.arc(px + 12, py - 34, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#7a3c00";
      ctx.font = "bold 11px sans-serif";
      ctx.fillText("!", px + 12, py - 30);
    } else if ((npcFavor[npc.npc_id] || 0) >= 100) {
      // 爱心气泡循环浮动演出
      const bob = Math.round(Math.sin(performance.now() / 320 + npc.x) * 2);
      const loveImg = sprite(ASSET_MAP.ui.love);
      if (loveImg) {
        drawSprite(ctx, loveImg, 0, 0, loveImg.naturalWidth, loveImg.naturalHeight,
          px + 2, py - 84 + bob, 24, 24);
      } else {
        ctx.fillStyle = "#ff5f7a";
        ctx.beginPath();
        ctx.arc(px + 12, py - 72 + bob, 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#fff";
        ctx.font = "bold 10px sans-serif";
        ctx.fillText("♥", px + 12, py - 68 + bob);
      }
    }
    ctx.textAlign = "start";
    ctx.restore();
  }
}

// 玩家：双层精灵；手持物图标悬于头顶
function drawPlayer(ctx) {
  const { x, y, facing, moving, animT } = player;
  const px = Math.round(x - camera.x);
  const py = Math.round(y - camera.y);

  // 阴影
  ctx.fillStyle = "rgba(0,0,0,0.25)";
  ctx.beginPath();
  ctx.ellipse(px, py + 8, 10, 4, 0, 0, Math.PI * 2);
  ctx.fill();

  const ok = drawChar(ctx, x, y, facing, moving, animT, ASSET_MAP.hairOf.player);
  if (!ok) {
    // 回退：原色块小人
    const swing = moving ? Math.sin(animT) * 3 : 0;
    ctx.fillStyle = "#4a3b8a";
    ctx.fillRect(px - 7, py + 2, 5, 8 + swing);
    ctx.fillRect(px + 2, py + 2, 5, 8 - swing);
    ctx.fillStyle = "#3b6fd9";
    ctx.fillRect(px - 8, py - 10, 16, 13);
    ctx.fillStyle = "#f2c9a0";
    ctx.beginPath();
    ctx.arc(px, py - 15, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#333";
    if (facing === "down") {
      ctx.fillRect(px - 4, py - 16, 2, 2);
      ctx.fillRect(px + 2, py - 16, 2, 2);
    } else if (facing === "left") {
      ctx.fillRect(px - 6, py - 16, 2, 2);
    } else if (facing === "right") {
      ctx.fillRect(px + 4, py - 16, 2, 2);
    }
  }

  // 头顶手持物小图标（脚底 y+10，头顶约 y-38）
  const held = HOTBAR[farm.toolIndex];
  if (held) {
    ctx.fillStyle = held.color;
    ctx.fillRect(px - 5, py - 48, 10, 10);
    ctx.strokeStyle = "rgba(255,255,255,0.8)";
    ctx.lineWidth = 1;
    ctx.strokeRect(px - 5.5, py - 48.5, 11, 11);
  }
}
