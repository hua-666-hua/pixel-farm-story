// ===== 渲染：贴图渲染（Sunnyside 素材），任一贴图缺失自动回退原色块 =====
import { TILE, VIEW_W, VIEW_H, TILE_INFO, T, inFarmArea, inGroveArea, getMap, GARDEN_RECT } from "./world.js?v=t33";
import { player } from "./player.js?v=t33";
import { farm, facingInfo, HOTBAR } from "./farm.js?v=t33";
import { npcs, npcNear, npcFavor } from "./npc.js?v=t33";
import { grove, plantTarget } from "./grove.js?v=t33";
import { ASSET_MAP, sprite, drawEntry, drawSprite } from "./assets.js?v=t33";
import { currentSeason } from "./season.js?v=t33"; // 任务三：换季色调 + 冬雪（纯展示）
import { cats, catNear } from "./cats.js?v=t33"; // 任务七：流浪猫彩蛋（纯客户端装饰，不进存档）
import { farmAnimals, ANIMAL_PEN, COOP } from "./farm_animals.js?v=t33"; // 任务B：养殖角氛围动物

export const camera = { x: 0, y: 0 };

// ===== 调试工具（任务3）：控制台 __dbgTile(wx, wy) 返回该格及四邻（N/W/E/S）的全部绘制条目 =====
// 用于渲染异物定位：tile 类型/ground 条目/建筑 spot（含素材切割框）/deco（含素材引用）/
// 存档树实体/农田土壤态/养殖角动物/流浪猫/采集物。坐标为世界像素。
function attachDbg() {
  if (typeof window === "undefined" || window.__dbgTile) return;
  window.__dbgTile = (wx, wy) => {
    const map = getMap(player.map);
    const col = Math.floor(wx / TILE);
    const row = Math.floor(wy / TILE);
    const probe = (c, r) => {
      if (!map.grid[r] || map.grid[r][c] === undefined) return null;
      const t = map.grid[r][c];
      const out = { col: c, row: r, tile: Object.keys(T).find(k => T[k] === t) };
      if (GROUND_KEYS[t]) out.ground = { key: GROUND_KEYS[t], asset: ASSET_MAP.tiles[GROUND_KEYS[t]] };
      if (t === T.GARDEN) out.groundExtra = "drawGardenGround(暖罩+花丛)";
      if (t === T.ROAD || t === T.PLAZA || t === T.FIELD) out.groundExtra = "pathBoards 点缀";
      if (t === T.FENCE) out.fence = "drawFence 连接切片";
      for (const s of (ASSET_MAP.buildingSpots[player.map] || [])) {
        const [x1, y1, x2, y2] = s.rect;
        if (c >= x1 && c <= x2 && r >= y1 && r <= y2) {
          out.building = { key: s.key, asset: ASSET_MAP.buildings[s.key], spot: s };
        }
      }
      const decoList = [];
      for (const d of grove.deco) {
        if ((d.map || "farm") === player.map && d.x === c && d.y === r) {
          decoList.push({ kind: d.kind, asset: d.kind === "tree" ? ASSET_MAP.props.tree : ASSET_MAP.props[d.kind] || null });
        }
      }
      if (decoList.length) out.deco = decoList;
      const treesHere = grove.trees.filter(tr => (tr.map || "grove") === player.map && tr.x === c && tr.y === r);
      if (treesHere.length) out.groveTrees = treesHere.map(tr => ({ stage: tr.stage, species: tr.species || "oak", asset: ASSET_MAP.trees[tr.species || "oak"] }));
      if (player.map === "farm" && farm.tiles[c + "," + r]) out.farmTile = farm.tiles[c + "," + r];
      out.animals = farmAnimals.filter(a => Math.floor(a.x / TILE) === c && Math.floor(a.y / TILE) === r && a.alpha > 0)
        .map(a => ({ id: a.id, x: Math.round(a.x), y: Math.round(a.y), sheet: ASSET_MAP.farmAnimalSheets[a.sheet] }));
      out.cats = cats.filter(ct => ct.map === player.map && Math.floor(ct.x / TILE) === c && Math.floor(ct.y / TILE) === r)
        .map(ct => ({ id: ct.id, x: Math.round(ct.x), y: Math.round(ct.y) }));
      const forageHere = (grove.forage || []).filter(f => f.x === c && f.y === r);
      if (forageHere.length) out.forage = forageHere;
      return out;
    };
    const res = { map: player.map, center: probe(col, row) };
    for (const [dx, dy, k] of [[0, -1, "N"], [-1, 0, "W"], [1, 0, "E"], [0, 1, "S"]]) {
      res[k] = probe(col + dx, row + dy);
    }
    return res;
  };
}

// ===== 全景模式（任务二）：开场画面背景渲染村庄地图，隐藏玩家 =====
let panoramaMode = false;
export function setPanorama(mode) {
  panoramaMode = !!mode;
}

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
  attachDbg(); // 调试工具挂载（一次性）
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
      if (t === T.FENCE) {
        // 农田木栅栏（按四邻连接自动选片）：草地底 + 栅栏切片
        drawEntry(ctx, ASSET_MAP.tiles.grass, px, py, TILE, TILE);
        drawFence(ctx, map, col, row, px, py);
      } else if (key) {
        if (t === T.DIRT) {
          drawNaturalDirt(ctx, map, col, row, px, py);
        } else if (t === T.WATER) {
          // 水面 4 帧循环动画（Sprout Water.png）
          const wf = Math.floor(performance.now() / 420) % ASSET_MAP.sprout.waterFrames.length;
          drawEntry(ctx, ASSET_MAP.sprout.waterFrames[wf], px, py, TILE, TILE);
        } else {
          drawEntry(ctx, ASSET_MAP.tiles[key], px, py, TILE, TILE);
          // 路/广场/田垄：净土上叠 Paths 木板点缀（确定性散布，木板小径质感）
          if (t === T.ROAD || t === T.PLAZA || t === T.FIELD) {
            const boards = ASSET_MAP.sprout.pathBoards;
            if ((col * 7 + row * 5) % 3 !== 1) {
              const b = boards[(col * 11 + row * 3) % boards.length];
              drawEntry(ctx, b, px, py, TILE, TILE);
            }
          }
        }
        if (t === T.GARDEN) drawGardenGround(ctx, col, row, px, py);
        // 农田区地皮辨识（栅栏内部）：偏棕罩色 + 稀疏土点；
        // 已开垦/浇水/种植的叠层在农场层后画，不受影响
        if (map.name === "farm" && inFarmArea(col, row)) {
          ctx.fillStyle = "rgba(150, 104, 48, 0.24)";
          ctx.fillRect(px, py, TILE, TILE);
          ctx.fillStyle = "rgba(112, 78, 38, 0.4)";
          if ((col * 7 + row * 13) % 2 === 0) {
            ctx.fillRect(px + 5 + ((col * 5 + row * 3) % 16), py + 7 + ((col * 3 + row * 7) % 16), 4, 3);
          }
          if ((col * 11 + row * 5) % 3 !== 1) {
            ctx.fillRect(px + 20 - ((row * 5 + col) % 14), py + 22 - ((col * 7) % 14), 3, 2);
            ctx.fillRect(px + 12 + ((row * 9 + col * 3) % 10), py + 12 + ((col * 5 + row) % 10), 2, 2);
          }
        }
      } else if (t === T.SIGN) {
        // 路牌：木箱贴图底边对齐格底（失败保持底色）
        drawEntry(ctx, ASSET_MAP.props.sign, px, py + TILE - 48, 32, 48);
      }
      // T.TREE 改为统一树层绘制（见 drawTreesBefore/drawTreesAfter），地面格只铺底色
    }
  }

  drawBuildings(ctx, map);
  drawFarmTiles(ctx, map, startCol, endCol, startRow, endRow);
  drawFacingHighlight(ctx, map);
  drawGroveGround(ctx, map);
  drawFarmDeco(ctx, map);
  drawNPCs(ctx, map);
  drawCats(ctx, map); // 任务七：流浪猫（非交互装饰，点击喵气泡/夜晚农舍旁睡觉）
  drawCoop(ctx, map); // 任务B：养殖角鸡舍（栏内东北角，纯视觉）
  drawFarmAnimals(ctx, map); // 任务B：养殖角鸡牛（无碰撞装饰，靠近可撸/摸）
  drawTrees(ctx, map, true); // 树层（人物脚下方的一半：树画在人物之后）
  if (!panoramaMode) drawPlayer(ctx); // 全景模式（开场画面）不画玩家
  drawTrees(ctx, map, false); // 树层（人物脚上方的一半：树冠遮挡人物）
  flushOverlays(ctx); // 提示条/叫声气泡统一置顶（此前画在玩家之前会被玩家精灵遮挡）
  drawGroveHints(ctx, map);
  drawSeasonTint(ctx); // 任务三：换季全屏色调罩（夜晚遮罩之下）
  if (night) {
    // 夜晚整体变暗遮罩
    ctx.fillStyle = "rgba(10, 10, 40, 0.45)";
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  }
  drawSnow(ctx); // 任务三：冬天顶部飘雪粒子（最上层）
}

// ===== 季节色罩（任务三，纯展示）：春嫩绿轻罩 / 夏暖黄高饱和 / 秋橙金 / 冬提亮降饱和 =====
// 过渡 1 秒渐变（新旧色插值），不引入图片素材；作物/商店等玩法完全不受影响。
const SEASON_TINTS = {
  春: [140, 235, 140, 0.10],
  夏: [255, 200, 80, 0.15],
  秋: [230, 140, 50, 0.16],
  冬: [205, 224, 255, 0.20],
};
const TINT_FADE_MS = 1000;
const seasonBlend = { name: null, from: SEASON_TINTS.春.slice(), start: 0 };
let seasonLastNow = 0;

function mixTint(a, b, t) {
  return a.map((v, i) => v + (b[i] - v) * t);
}

function drawSeasonTint(ctx) {
  const season = currentSeason();
  const target = SEASON_TINTS[season.name] || SEASON_TINTS.春;
  const now = performance.now();
  if (season.name !== seasonBlend.name) {
    // 换季：以当前显示色为新旧色起点，1 秒渐变到目标色
    const t = Math.min((now - seasonBlend.start) / TINT_FADE_MS, 1);
    seasonBlend.from = seasonBlend.name === null ? target.slice() : mixTint(seasonBlend.from, seasonBlend.toRef, t);
    seasonBlend.toRef = target;
    seasonBlend.name = season.name;
    seasonBlend.start = now;
  }
  const t = Math.min((now - seasonBlend.start) / TINT_FADE_MS, 1);
  const [r, g, b, a] = mixTint(seasonBlend.from, seasonBlend.toRef, t);
  ctx.fillStyle = `rgba(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)}, ${a.toFixed(3)})`;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
}

// ===== 冬雪粒子（任务三）：仅冬天绘制，屏幕空间下落 + 横向摆动 =====
const snow = { flakes: null, lastNow: 0 };

function drawSnow(ctx) {
  if (currentSeason().name !== "冬") return;
  const now = performance.now();
  const dt = Math.min((now - (snow.lastNow || now)) / 1000, 0.1);
  snow.lastNow = now;
  if (!snow.flakes) {
    snow.flakes = Array.from({ length: 70 }, () => ({
      x: Math.random() * VIEW_W,
      y: Math.random() * VIEW_H,
      v: 22 + Math.random() * 40,       // 下落速度 px/s
      r: 1 + Math.random() * 1.8,       // 雪花半径
      phase: Math.random() * Math.PI * 2,
      sway: 8 + Math.random() * 14,     // 横向摆动幅度
    }));
  }
  ctx.fillStyle = "rgba(255, 255, 255, 0.85)";
  for (const f of snow.flakes) {
    f.y += f.v * dt;
    f.x += Math.sin(now / 1000 + f.phase) * f.sway * dt;
    if (f.y > VIEW_H + 4) { f.y = -4; f.x = Math.random() * VIEW_W; }
    ctx.beginPath();
    ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
    ctx.fill();
  }
}

// ===== 树层（M25 修复半棵树/遮挡）：按树底边纵深排序，分人物前后两批绘制 =====
// 修复点：① 人物经过树后被树冠遮挡（此前人物永远画在树上）；② 相邻树按行排序
// 不再互相覆盖；③ 树冠完整绘制（贴图源 26×34 已洪泛校验为完整一棵树）。
// staticTiles：地图固定树（村庄老槐树/花园树/树林树墙）；groveTrees：存档树实体
// （树苗缩放分档、老树偏黄褐、枯树灰褐枯木观感，树干占格碰撞在 player.js）
function collectTrees(map) {
  const list = [];
  for (let row = 0; row < map.h; row++) {
    for (let col = 0; col < map.w; col++) {
      if (map.grid[row][col] === T.TREE) {
        // 静态树瓦片（树林树墙/老槐树/花园树）与存档树统一用三树种贴图（确定性混排，
        // 原先走 props.tree 旧圆冠素材，与农场/村庄的树观感割裂）
        const species = ["oak", "maple", "sprout"][(col * 7 + row * 13) % 3];
        list.push({ col, row, stage: "grown", scale: 1, species, base: (row + 1) * TILE });
      }
    }
  }
  if (map.name === "grove" || map.name === "farm") {
    const scales = [0.35, 0.45, 0.55]; // 树苗三档（config grove.sapling.scales）
    for (const t of grove.trees) {
      if ((t.map || "grove") !== map.name) continue; // 树实体按所属地图绘制（M26 农场林角）
      const scale = t.stage === "sapling" ? (scales[t.sapling_stage] || 0.45) : 1;
      // 树种遗传：species 缺省（旧存档）按橡树 oak；静态 TREE 瓦片/装饰树不带 species，
      // 走 props.tree（青冠树切片，维持原村庄观感）
      list.push({ col: t.x, row: t.y, stage: t.stage, scale,
                  species: t.species || "oak", base: (t.y + 1) * TILE });
    }
    if (map.name === "farm" || map.name === "village") {
      for (const d of grove.deco) { // 场景装饰树（静态成年树，随存档持久化）
        if (d.kind === "tree" && (d.map || "farm") === map.name) {
          if (map.name === "farm" && d.x >= ANIMAL_PEN.x1 && d.x <= ANIMAL_PEN.x2
            && d.y >= ANIMAL_PEN.y1 && d.y <= ANIMAL_PEN.y2) continue; // 养殖角内不画装饰树
          list.push({ col: d.x, row: d.y, stage: "grown", scale: 1, base: (d.y + 1) * TILE });
        }
      }
    }
  }
  list.sort((a, b) => a.base - b.base || a.col - b.col);
  return list;
}

function drawOneTree(ctx, t) {
  const px = t.col * TILE - camera.x;
  const py = t.row * TILE - camera.y;
  if (px < -80 || px > VIEW_W + 80 || py < -100 || py > VIEW_H + 80) return;
  // 三树种贴图（maple 40×48 / sprout 24×30 / oak 26×34）：等比宽、统一成年显示高 64px，
  // 底边对齐格底，整体按 scale 缩放（树苗三档随长档可见变大）
  const entry = (t.species && ASSET_MAP.trees[t.species]) || ASSET_MAP.props.tree;
  const sw = entry[3], sh = entry[4];
  const dh = Math.round(64 * t.scale);
  const dw = Math.round((sw / sh) * 64 * t.scale);
  // 相邻树确定性错位（±4px，按格坐标 hash）：两棵竖邻树冠完全对齐时粘连成一团"巨型怪树"
  const jitter = t.scale >= 1 ? (((t.col * 7 + t.row * 13) % 9) - 4) : 0;
  const dx = px + Math.round((TILE - dw) / 2) + jitter;
  const dy = py + TILE - dh;
  ctx.save();
  if (t.stage === "old") {
    ctx.filter = "sepia(0.5) saturate(0.7) brightness(0.92)"; // 老树偏黄褐
  } else if (t.stage === "withered") {
    ctx.filter = "grayscale(0.8) sepia(0.3) brightness(0.72)"; // 枯树灰褐
  }
  const ok = drawEntry(ctx, entry, dx, dy, dw, dh);
  ctx.restore();
  if (!ok) {
    ctx.fillStyle = t.stage === "withered" ? "#6e6255" : "#3e7d3e";
    ctx.fillRect(dx + dw / 2 - 6, dy + dh - 18, 12, 18);
    ctx.fillRect(dx + 4, dy + 4, dw - 8, dh - 22);
  }
}

function drawTrees(ctx, map, beforePlayer) {
  // 人物脚底基线：脚底之前(base≤feet)的树画在人物后面，之后(base>feet)的树冠遮人物
  const feet = player.y + 10;
  for (const t of collectTrees(map)) {
    if (beforePlayer ? t.base <= feet : t.base > feet) drawOneTree(ctx, t);
  }
}

// 花园花朵：按格子坐标确定性偏移，避免每帧闪动
function drawGardenFlower(ctx, col, row, px, py) {
  const off = ((col * 7 + row * 13) % 3) - 1; // -1..1
  drawEntry(ctx, ASSET_MAP.props.flower, px + 9 + off * 4, py + 11 + off * 3, 18, 12);
}

// ===== 艾姨的花园花圃（视觉可辨度提升）：暖亮罩 + 确定性 hash 花丛 + 三边灌木轮廓 =====
// 纯视觉层：不新增实心格、不改碰撞/NPC 日程；位于 tile 循环内 → 季节色罩与夜晚遮罩之下。
// 南界 row=GARDEN_RECT.y2 紧邻主路（不覆盖路面）：南边不画灌木，仅花丛，保持入口敞开。
// 花丛规范（贴图自查后重写）：每格 1~2 朵、小花 ×1 显示（≤16px）、花种参与 hash 消除矩阵感；
// 向日葵整株 16×32 恰好一竖格、约 5% 格点缀；NPC 日程站立格及四邻花密度减半。
const GARDEN_FLOWERS = ["gardenFlowerHeart", "gardenFlowerCherry", "gardenFlowerBud",
  "gardenFlowerRose", "gardenFlowerRose2"];

// NPC 日程站立格集合（"col,row"，含四邻）——由 npcs 日程派生，花园格命中则密度减半
const gardenCalmTiles = new Set();
function refreshGardenCalmTiles() {
  gardenCalmTiles.clear();
  const add = (x, y) => {
    const c = Math.floor(x / TILE), r = Math.floor(y / TILE);
    gardenCalmTiles.add(`${c},${r}`);
    gardenCalmTiles.add(`${c + 1},${r}`);
    gardenCalmTiles.add(`${c - 1},${r}`);
    gardenCalmTiles.add(`${c},${r + 1}`);
    gardenCalmTiles.add(`${c},${r - 1}`);
  };
  for (const n of npcs) {
    if (n.day && (n.day.map || "village") === "village") add(n.day.x, n.day.y);
    if (n.night && (n.night.map || "village") === "village") add(n.night.x, n.night.y);
  }
}

function drawGardenGround(ctx, col, row, px, py) {
  // ① 偏暖亮花圃罩：整片矩形明显区别于普通草地
  ctx.fillStyle = "rgba(255, 236, 170, 0.32)";
  ctx.fillRect(px, py, TILE, TILE);
  if (gardenCalmTiles.size === 0) refreshGardenCalmTiles();
  const calm = gardenCalmTiles.has(`${col},${row}`);
  const h = (((col * 73856093) ^ (row * 19349663)) >>> 0) ^ ((col * 31 + row * 17) << 8);
  // ② 花海密度：每格 2~4 朵（日程格减半只 1~2 朵）；花种参与 hash 消除矩阵感
  const n = calm ? 1 + (h % 2) : 2 + (h % 3);
  for (let i = 0; i < n; i++) {
    let entry, ew, eh;
    if (!calm && i === 1 && (h >>> 20) % 21 === 0) {
      entry = ASSET_MAP.props.gardenSunflower; // 约 5% 格一株完整向日葵
      ew = entry[3]; eh = entry[4];            // ×1 显示：16×32 恰好一竖格，不跨格
    } else {
      entry = ASSET_MAP.props[GARDEN_FLOWERS[(((h >>> (i * 3)) ^ (col * 31 + row * 17)) >>> 0) % GARDEN_FLOWERS.length]];
      ew = entry[3]; eh = entry[4];            // ×1 显示：≤16px 小花
    }
    // 允许 ±2px 相邻格轻交叠营造花海感（canvas 不裁切，单朵花不会被格边裁切）
    const ox = ((h >>> (i * 5 + 3)) % (TILE - ew + 5)) - 2;
    const oy = ((h >>> (i * 7 + 9)) % (TILE - eh + 5)) - 2;
    drawEntry(ctx, entry, px + ox, py + oy, ew, eh);
  }
  // ③ 边界轮廓：北/西/东三边按 hash 间隔叠矮灌木（2/3 概率，避免呆板一排）；南侧留自然入口
  const onEdge = (col === GARDEN_RECT.x1 || col === GARDEN_RECT.x2
    || row === GARDEN_RECT.y1 || row === GARDEN_RECT.y2);
  if (onEdge && row !== GARDEN_RECT.y2 && h % 3 !== 0) {
    drawEntry(ctx, ASSET_MAP.props.bush, px, py + 12, 32, 16);
  }
}

// ===== 树林地面层（M25）：采集物与掉落物（画在人物之下）=====
function drawForageIcon(ctx, item, cx, cy) {
  const bob = Math.round(Math.sin(performance.now() / 400 + cx) * 1.5);
  const y = cy + bob;
  if (item === "stone") {
    if (drawEntry(ctx, ASSET_MAP.props.stone, cx - 11, y - 8, 22, 16)) return;
    ctx.fillStyle = "#9aa0a6";
    ctx.fillRect(cx - 8, y - 6, 16, 10);
    return;
  }
  if (item === "wood") {
    // 木材：两段棕色原木
    ctx.fillStyle = "#8a6a45";
    ctx.fillRect(cx - 10, y - 5, 20, 7);
    ctx.fillStyle = "#c9a06a";
    ctx.fillRect(cx - 10, y - 5, 20, 2);
    ctx.fillStyle = "#6e5433";
    ctx.fillRect(cx - 2, y - 5, 3, 7);
    return;
  }
  if (item === "tree_seed" || item.startsWith("tree_seed_")) {
    // 树种子：三品种调色图标（旧 tree_seed 用通用种子贴图）
    const sp = item.startsWith("tree_seed_") ? item.slice(10) : null;
    const icon = sp && ASSET_MAP.seedIcons[sp];
    if (icon && drawEntry(ctx, [icon, 0, 0, 11, 10], cx - 8, y - 9, 16, 16)) return;
    if (drawEntry(ctx, [ASSET_MAP.ui.seed, 0, 0, 16, 16], cx - 8, y - 9, 16, 16)) return;
    ctx.fillStyle = "#a05a2d";
    ctx.beginPath();
    ctx.arc(cx, y - 3, 5, 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  if (item === "ore") {
    // 矿石（M26）：石块像素调色副本（蓝铜色，generated/ore_rock.png）——
    // 原 crops/ore.png 实为蓝色袋子贴图，即"蓝色小牌"异物真身
    if (drawEntry(ctx, ["@generated/ore_rock.png", 0, 0, 16, 12], cx - 10, y - 9, 20, 15)) return;
    ctx.fillStyle = "#6f9ecf";
    ctx.fillRect(cx - 8, y - 7, 16, 9);
    ctx.fillStyle = "#9cc2e8";
    ctx.fillRect(cx - 5, y - 6, 5, 3);
    return;
  }
  // 向日葵：茎 + 黄瓣 + 褐芯
  ctx.fillStyle = "#4a7d3e";
  ctx.fillRect(cx - 1, y - 8, 2, 10);
  ctx.fillStyle = "#f2c14e";
  for (let i = 0; i < 6; i++) {
    const a = i * Math.PI / 3;
    ctx.beginPath();
    ctx.arc(cx + Math.cos(a) * 5, y - 11 + Math.sin(a) * 5, 3, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = "#7a5230";
  ctx.beginPath();
  ctx.arc(cx, y - 11, 3.5, 0, Math.PI * 2);
  ctx.fill();
}

function drawGroveGround(ctx, map) {
  if (map.name !== "grove" && map.name !== "farm") return;
  for (const f of grove.forage) {
    if ((f.map || "grove") !== map.name) continue;
    drawForageIcon(ctx, f.item, f.x * TILE + TILE / 2 - camera.x, f.y * TILE + TILE / 2 + 6 - camera.y);
  }
  for (const d of grove.drops) {
    if ((d.map || "grove") !== map.name) continue;
    drawForageIcon(ctx, d.item, d.x * TILE + TILE / 2 - camera.x, d.y * TILE + TILE / 2 + 6 - camera.y);
  }
}

// ===== 场景空白装饰（M26 农场 / M30 村庄）：灌木/石块/花丛地面层（树在树层绘制），不可交互 =====
function drawFarmDeco(ctx, map) {
  if (map.name !== "farm" && map.name !== "village") return;
  for (const d of grove.deco) {
    if ((d.map || "farm") !== map.name) continue; // 按所属地图绘制
    if (map.name === "farm" && d.x >= ANIMAL_PEN.x1 && d.x <= ANIMAL_PEN.x2
      && d.y >= ANIMAL_PEN.y1 && d.y <= ANIMAL_PEN.y2) continue; // 养殖角内不画 deco（纯视觉跳过，不动数据）
    // 花园格不画 deco（花园扩容后旧档已有 deco 可能落进花园范围，与花丛/边界灌木叠加显乱）
    if (map.name === "village" && map.grid[d.y][d.x] === T.GARDEN) continue;
    if (d.kind === "tree") continue; // 装饰树走统一树层（collectTrees）
    const px = d.x * TILE - camera.x;
    const py = d.y * TILE - camera.y;
    if (px < -40 || px > VIEW_W + 40 || py < -40 || py > VIEW_H + 40) continue;
    if (d.kind === "stone") {
      if (drawEntry(ctx, ASSET_MAP.props.stone, px + 4, py + 11, 24, 17)) continue;
      ctx.fillStyle = "#9aa0a6";
      ctx.fillRect(px + 7, py + 13, 18, 11);
    } else if (d.kind === "flower") {
      drawGardenFlower(ctx, d.x, d.y, px, py);
    } else if (d.kind === "bush") {
      // 灌木：Sprout 双丛灌木贴图（整只 32×16，1:1 显示防拉伸变形）；失败回退深浅两层绿色圆丛
      if (drawEntry(ctx, ASSET_MAP.props.bush, px, py + 12, 32, 16)) continue;
      ctx.fillStyle = "#3e6b34";
      ctx.beginPath();
      ctx.arc(px + 16, py + 20, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#4f8a3e";
      ctx.beginPath();
      ctx.arc(px + 12, py + 16, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(px + 21, py + 17, 6, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

// ===== 树林/农场提示层（M25/M26）：拾取提示 + 种树目标格高亮 =====
function drawGroveHints(ctx, map) {
  if (map.name !== "grove" && map.name !== "farm") return;
  // 靠近本地图可拾取实体：头顶提示
  const cx0 = player.x, cy0 = player.y;
  let near = null;
  let bestD = 44;
  for (const kind of ["forage", "drops"]) {
    for (const e of grove[kind]) {
      if ((e.map || "grove") !== map.name) continue;
      const d = Math.hypot(cx0 - (e.x * TILE + 16), cy0 - (e.y * TILE + 16));
      if (d < bestD) { near = e; bestD = d; }
    }
  }
  ctx.font = "12px 'Microsoft YaHei', sans-serif";
  ctx.textAlign = "center";
  if (near) {
    const px = near.x * TILE + 16 - camera.x;
    const py = near.y * TILE - camera.y;
    ctx.fillStyle = "rgba(20, 24, 32, 0.85)";
    ctx.fillRect(px - 34, py - 24, 68, 15);
    ctx.fillStyle = "#9ee37d";
    ctx.fillText("按 E 拾取", px, py - 12);
  }
  // 手持树种且面向可种格：白色高亮 + 提示
  const target = plantTarget();
  if (target) {
    const px = target.col * TILE - camera.x;
    const py = target.row * TILE - camera.y;
    ctx.strokeStyle = "rgba(255, 255, 210, 0.9)";
    ctx.lineWidth = 2;
    ctx.strokeRect(px + 1.5, py + 1.5, TILE - 3, TILE - 3);
    ctx.fillStyle = "rgba(20, 24, 32, 0.85)";
    ctx.fillRect(px - 12, py - 22, 56, 15);
    ctx.fillStyle = "#ffd75e";
    ctx.fillText("按 E 种树", px + 16, py - 10);
  }
  ctx.textAlign = "start";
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
        // soil：无作物 00(干)/01(湿)，有作物 03(干)/04(湿)——Sprout 满格犁地
        const soilKey = t.crop ? (t.watered ? "04" : "03") : (t.watered ? "01" : "00");
        if (!drawEntry(ctx, ASSET_MAP.soil[soilKey], px, py, TILE, TILE)) {
          ctx.fillStyle = "#8a6a45";
          ctx.fillRect(px + 2, py + 2, TILE - 4, TILE - 4);
        }
        if (t.watered) {
          // 湿土加深色湿渍（视觉定稿：深蓝褐罩明显加深）+ 确定性 hash 高光水渍点，
          // 干/湿一眼可辨；播种浇水格同走本分支（soil 03/04 底 + 同罩）
          ctx.fillStyle = "rgba(24, 38, 82, 0.42)";
          ctx.fillRect(px, py, TILE, TILE);
          // 水渍高光点：按 (col,row) hash 确定个数与位置（2~3 个源 2px 点，随格缩放）
          const h = ((col * 73856093) ^ (row * 19349663)) >>> 0;
          const k = TILE / 16;
          ctx.fillStyle = "rgba(188, 212, 255, 0.47)";
          const n = 2 + ((h >>> 8) % 2);
          for (let i = 0; i < n; i++) {
            const wx = 1 + ((h >>> (i * 5)) % 13);
            const wy = 1 + ((h >>> (i * 5 + 7)) % 13);
            ctx.fillRect(px + wx * k, py + wy * k, 2 * k, 2 * k);
          }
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

// 农田木栅栏（图集栅栏素材）：按四邻 FENCE 连接自动选片——
// 横向（左端/中段/右端）、竖向（上端/中段/下端）、十字转角、孤立立柱
function drawFence(ctx, map, col, row, px, py) {
  const isF = (c, r) => r >= 0 && r < map.h && c >= 0 && c < map.w
    && map.grid[r][c] === T.FENCE;
  const up = isF(col, row - 1), down = isF(col, row + 1);
  const left = isF(col - 1, row), right = isF(col + 1, row);
  const horiz = left || right, vert = up || down;
  let key;
  if (horiz && vert) {
    key = "fenceV"; // 十字/转角：横竖杆贯穿（素材无专用角片，十字片视觉自然）
  } else if (horiz) {
    key = (left && right) ? "fenceH" : (right ? "fenceHL" : "fenceHR");
  } else if (vert) {
    key = (up && down) ? "fenceV" : (down ? "fenceVT" : "fenceVB");
  } else {
    key = "fencePost";
  }
  drawEntry(ctx, ASSET_MAP.tiles[key], px, py, TILE, TILE);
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

// 泥土块自然化：边缘大幅不规则内缩（草皮侵蚀轮廓）+ 草色斑驳打破斜纹 + 杂草/小花/石子过渡；
// 道路与耕地纹理不走此函数，保持不变
function drawNaturalDirt(ctx, map, col, row, px, py) {
  const isDirt = (c, r) => r >= 0 && r < map.h && c >= 0 && c < map.w
    && map.grid[r][c] === T.DIRT;
  const up = isDirt(col, row - 1), down = isDirt(col, row + 1);
  const left = isDirt(col - 1, row), right = isDirt(col + 1, row);
  // 确定性伪随机（每帧一致，不闪动）
  const h = ((col * 31 + row * 57 + ((col * row) % 7) * 11) % 89) + 1;

  // 轮廓控制点：每条裸露边的两端与中点都随机内缩/抖动（相邻 DIRT 共享边不缩，连片无缝）
  // 缩进幅度 6~16px，让"斜纹矩形"变成一块边缘参差的土斑
  const shrink = (exposed, seed) => exposed ? 6 + ((h * seed) % 11) : 0;
  const tU = shrink(!up, 3), tD = shrink(!down, 5);
  const tL = shrink(!left, 7), tR = shrink(!right, 11);
  const x0 = px + tL, x1 = px + TILE - tR, y0 = py + tU, y1 = py + TILE - tD;
  if (x1 - x0 < 8 || y1 - y0 < 8) { // 内缩过大时退回整格，避免碎块
    drawEntry(ctx, ASSET_MAP.tiles.dirt, px, py, TILE, TILE);
    return;
  }
  // 边中点垂直于边方向的抖动（-3..3），轮廓不再笔直
  const mU = !up ? ((h * 13) % 7) - 3 : 0;
  const mD = !down ? ((h * 17) % 7) - 3 : 0;
  const mL = !left ? ((h * 19) % 7) - 3 : 0;
  const mR = !right ? ((h * 23) % 7) - 3 : 0;
  const cx = px + TILE / 2, cy = py + TILE / 2;

  ctx.save();
  ctx.beginPath();
  // 顺时针：上边（左端 → 中点 → 右端）→ 右边 → 下边 → 左边，转角用二次曲线圆滑
  ctx.moveTo(x0 + 2, y0);
  ctx.quadraticCurveTo(cx, y0 + mU, x1 - 2, y0);
  ctx.quadraticCurveTo(x1, y0 + tR * 0.4, x1, y0 + tR);
  ctx.quadraticCurveTo(x1 + mR, cy, x1, y1 - tR);
  ctx.quadraticCurveTo(x1, y1 - tR * 0.4, x1 - 2, y1);
  ctx.quadraticCurveTo(cx, y1 + mD, x0 + 2, y1);
  ctx.quadraticCurveTo(x0, y1 - tL * 0.4, x0, y1 - tL);
  ctx.quadraticCurveTo(x0 + mL, cy, x0, y0 + tL);
  ctx.quadraticCurveTo(x0, y0 + tL * 0.4, x0 + 2, y0);
  ctx.clip();
  drawEntry(ctx, ASSET_MAP.tiles.dirt, px, py, TILE, TILE);
  // 草色斑驳：叠草绿/深棕半透明圆斑，打破均匀斜纹；随格子变化
  ctx.fillStyle = "rgba(110, 175, 70, 0.28)";
  ctx.beginPath();
  ctx.arc(px + 6 + (h % 8), py + 5 + (h % 6), 4 + (h % 3), 0, Math.PI * 2);
  ctx.arc(px + TILE - 7 - (h % 5), py + TILE - 6 - (h % 7), 3 + (h % 4), 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "rgba(90, 60, 30, 0.22)";
  ctx.beginPath();
  ctx.arc(px + TILE - 8 - (h % 6), py + 7 + (h % 5), 3.5, 0, Math.PI * 2);
  ctx.arc(px + 7 + (h % 7), py + TILE - 8 - (h % 4), 3 + (h % 3), 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // 边缘过渡点缀：杂草/小花/石子贴裸露边散布（约 2/3 的边有点缀）
  const tuft = ASSET_MAP.props.tuft, stone = ASSET_MAP.props.stone;
  const flower = ASSET_MAP.props.flower;
  if (!up && h % 3 !== 0) {
    drawEntry(ctx, tuft, px + 3 + (h % 9), py + 1, 10, 8);
    if (h % 4 === 1) drawEntry(ctx, flower, px + TILE - 15 - (h % 6), py + 3, 12, 8);
  }
  if (!down && (h * 3) % 3 !== 1) {
    drawEntry(ctx, stone, px + 5 + ((h * 3) % 8), py + TILE - 11, 14, 10);
  }
  if (!left && (h * 7) % 3 !== 2) {
    drawEntry(ctx, tuft, px + 1, py + 5 + ((h * 7) % 10), 10, 8);
  }
  if (!right && (h * 5) % 4 !== 0) {
    drawEntry(ctx, flower, px + TILE - 13, py + 4 + ((h * 5) % 10), 12, 12);
    if (h % 5 === 2) drawEntry(ctx, tuft, px + TILE - 12, py + TILE - 14, 10, 8);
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
  const img = sprite(`@generated/crops/fr_${key}_0${idx}.png`);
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

// 人物精灵：FarmRPG 农夫（四向行走 6 帧整表 + 调色副本区分角色）
// down/up/right 原生行（第三行原生朝右），left = right 行水平翻转；待机用 idle 表第 0 帧
// 返回 false 表示贴图不可用（调用方回退色块小人）
function drawChar(ctx, x, y, facing, moving, animT, whoId) {
  const cfg = ASSET_MAP.chars;
  const fm = cfg.farmer;
  const sheets = cfg.farmerSheets[whoId] || cfg.farmerSheets.player;
  const img = sprite(moving ? sheets.walk[0] : sheets.idle[0]);
  if (!img) return false;
  const flip = facing === "left"; // 原生朝右：朝左才翻转
  const rowY = fm.rows[facing] ?? fm.rows.down;
  const frame = moving ? Math.floor(animT * fm.walkFps / fm.animDiv) % fm.walkFrames : 0;
  const sx = frame * fm.stride;
  const sy = rowY;
  const S = fm.scale;
  const feetY = Math.round(y - camera.y) + 10; // 脚底与原色块小人足迹一致
  const dx = Math.round(x - camera.x) - (fm.frameW / 2) * S;
  const dy = feetY - fm.feetInSrc * S;
  return drawSprite(ctx, img, sx, sy, fm.frameW, fm.frameH, dx, dy,
    fm.frameW * S, fm.frameH * S, flip);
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
      npc.npc_id); // Sprout：按 npc_id 取调色副本（hairOf 仅用于名牌主题色）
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

// ===== 流浪猫（任务七彩蛋）：Sprout 小人表调色副本，非战斗装饰动物 =====
// 白天在所在地图溜达（靠近按 E / 点击弹"喵~"气泡）；夜晚走回农舍门口淡出进屋睡觉。
// 不碰撞、无名字、不进对话面板；位置纯客户端随机，不进存档。
const CAT_SEQ = [0, 1, 0, 3]; // 步态：站立-左步-站立-右步

function drawCats(ctx, map) {
  if (panoramaMode) return;
  const sp = ASSET_MAP.chars.sprout;
  const nearCat = catNear(player);
  for (const cat of cats) {
    if (cat.map !== map.name) continue;
    if (cat.alpha <= 0) continue; // 已进屋：整体不绘制
    const px = Math.round(cat.x - camera.x);
    const py = Math.round(cat.y - camera.y);
    if (px < -40 || px > VIEW_W + 40 || py < -40 || py > VIEW_H + 40) continue;

    ctx.save();
    ctx.globalAlpha = cat.alpha;
    // 影子（比人物小一圈）
    ctx.fillStyle = "rgba(0,0,0,0.2)";
    ctx.beginPath();
    ctx.ellipse(px, py + 6, 7, 3, 0, 0, Math.PI * 2);
    ctx.fill();

    const img = sprite(cat.sheet);
    if (img) {
      const S = 2.5; // 40px 显示高（比村民略小，读作小动物）
      const row = sp.rows[cat.facing] ?? sp.rows.down;
      const frame = cat.moving ? CAT_SEQ[Math.floor(cat.animT * sp.walkFps / 10) % 4] : 0;
      const sx = sp.originX + frame * sp.stride;
      const sy = sp.originY + row * sp.stride;
      const feetY = py + 6;
      drawSprite(ctx, img, sx, sy, sp.frameW, sp.frameH,
        px - (sp.frameW / 2) * S, feetY - sp.feetInSrc * S,
        sp.frameW * S, sp.frameH * S, false);
    } else {
      // 回退：色块小猫
      ctx.fillStyle = cat.id === "cat_orange" ? "#e08a3c"
        : (cat.id === "cat_gray" ? "#9aa4b2" : "#f0ede4");
      ctx.fillRect(px - 6, py - 6, 12, 12);
      ctx.fillRect(px - 4, py - 12, 8, 7);
    }

    // 玩家靠近：按 E 撸猫提示（与"按 E 拾取"同款样式）
    if (nearCat === cat) {
      drawHint(ctx, px, py, "按 E 撸猫");
    }
    // 点击/E"喵~"气泡：expression_chat 贴图 + 文字，1 秒淡出（共用 drawBubble）
    if (cat.bubbleT > 0) {
      ctx.globalAlpha = Math.min(1, cat.bubbleT / 0.35);
      drawBubble(ctx, px, py, "喵~");
      ctx.globalAlpha = 1;
    }
    ctx.textAlign = "start";
    ctx.restore();
  }
}

// 共用叫声气泡（流浪猫/养殖角动物）：白底圆角 + expression_chat 图标 + 文字 + 尾部小三角
// （sx, sy) 为动物脚底屏幕坐标；淡出节奏由调用方 globalAlpha 控制。
// 气泡改为"收集→玩家绘制后统一置顶"两段式：猫/动物与气泡都画在玩家之前时，
// 站在玩家身后的猫/动物气泡会被玩家精灵完全遮住（E 按了像没反应），故统一置顶。
const bubbleQueue = [];
function drawBubble(ctx, sx, sy, text) {
  bubbleQueue.push({ sx, sy, text, alpha: ctx.globalAlpha }); // 捕获入队时的淡出透明度
}

// "按 E 撸猫/摸牛/拾取"提示条：同样置顶（动物在玩家身后时提示条会被玩家精灵遮住一半）
const hintQueue = [];
function drawHint(ctx, px, py, text) {
  hintQueue.push({ px, py, text });
}

function flushOverlays(ctx) {
  for (const h of hintQueue) drawOneHint(ctx, h.px, h.py, h.text);
  hintQueue.length = 0;
  for (const b of bubbleQueue) {
    ctx.globalAlpha = b.alpha;
    drawOneBubble(ctx, b.sx, b.sy, b.text);
  }
  bubbleQueue.length = 0;
  ctx.globalAlpha = 1;
}

function drawOneHint(ctx, px, py, text) {
  ctx.fillStyle = "rgba(20, 24, 32, 0.85)";
  ctx.fillRect(px - 34, py - 30, 68, 15);
  ctx.fillStyle = "#9ee37d";
  ctx.font = "12px 'Microsoft YaHei', sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(text, px, py - 18);
  ctx.textAlign = "start";
}

function drawOneBubble(ctx, sx, sy, text) {
  const bob = Math.round(Math.sin(performance.now() / 300) * 1.5);
  const y = sy + bob;
  ctx.fillStyle = "rgba(255, 255, 255, 0.94)";
  ctx.beginPath();
  ctx.roundRect(sx - 26, y - 52, 52, 22, 8);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(sx - 4, y - 30);
  ctx.lineTo(sx + 8, y - 30);
  ctx.lineTo(sx + 1, y - 24);
  ctx.closePath();
  ctx.fill();
  const chatImg = sprite(ASSET_MAP.ui.chat);
  if (chatImg) {
    drawSprite(ctx, chatImg, 0, 0, chatImg.naturalWidth, chatImg.naturalHeight,
      sx - 22, y - 50, 16, 16);
  }
  ctx.fillStyle = "#3a4252";
  ctx.font = "bold 11px 'Microsoft YaHei', sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(text, sx + 5, y - 37);
}

// ===== 养殖角（任务B）：鸡舍贴图 + 鸡牛氛围动物（无碰撞装饰，靠近可撸/摸，点击叫声） =====
function drawCoop(ctx, map) {
  if (map.name !== "farm") return;
  drawEntry(ctx, ASSET_MAP.props.coop, COOP.x - camera.x, COOP.y - camera.y, COOP.w, COOP.h);
}

// 动物源区域有效性校验：越界或全透明的切割区（如历史 bug 中 sy 超表高）静默画空白，
// 是"动物隐身但实体在"的兜底防线——无效时调用方回退 walk 行第 0 帧。结果按区域缓存。
const _regionOK = new Map();
function spriteRegionHasPixels(img, sx, sy, sw, sh) {
  const key = `${(img.src || "").split("/").pop()}#${sx},${sy},${sw},${sh}`;
  const hit = _regionOK.get(key);
  if (hit !== undefined) return hit;
  let ok = false;
  try {
    const c = document.createElement("canvas");
    c.width = 8;
    c.height = 8;
    const c2 = c.getContext("2d");
    c2.drawImage(img, sx, sy, sw, sh, 0, 0, 8, 8);
    const d = c2.getImageData(0, 0, 8, 8).data;
    for (let i = 3; i < d.length; i += 4) {
      if (d[i] > 30) { ok = true; break; }
    }
  } catch (e) { ok = false; }
  _regionOK.set(key, ok);
  return ok;
}

function drawFarmAnimals(ctx, map) {
  if (map.name !== "farm" || panoramaMode) return;
  for (const a of farmAnimals) {
    if (a.alpha <= 0) continue; // 夜晚已进舍
    const px = Math.round(a.x - camera.x);
    const py = Math.round(a.y - camera.y);
    if (px < -60 || px > VIEW_W + 60 || py < -60 || py > VIEW_H + 60) continue;

    ctx.save();
    ctx.globalAlpha = a.alpha;
    // 影子
    ctx.fillStyle = "rgba(0,0,0,0.2)";
    ctx.beginPath();
    ctx.ellipse(px, py + 6, (a.fw * a.scale) / 2 - 2, 4, 0, 0, Math.PI * 2);
    ctx.fill();

    const img = sprite(ASSET_MAP.farmAnimalSheets[a.sheet][0]);
    if (img) {
      let row = a.rows.walk;
      let frame = 0;
      const flip = a.facing === "right"; // 素材原生朝左
      if (a.moving) {
        if (a.kind === "cow" && a.facing === "down") row = a.rows.down;
        else if (a.kind === "cow" && a.facing === "up") row = a.rows.up;
        frame = Math.floor(a.animT) % a.frames;
      } else if (a.kind === "chicken" && a.rows.peck !== null) {
        // 闲时啄食：每 ~5 秒播一次啄食帧（确定性相位，个体错开）
        const t = (performance.now() / 1000 + (a.x % 7)) % 5;
        if (t < 1) {
          row = a.rows.peck;
          frame = Math.floor(t * 4) % a.frames;
        }
      }
      const w = a.fw * a.scale;
      const h = a.fh * a.scale;
      const feetY = py + 8;
      let sx = frame * a.fw;
      let sy = row * a.fh;
      if (!spriteRegionHasPixels(img, sx, sy, a.fw, a.fh)) {
        sx = 0; // 源区域无效（越界/全透明）→ 回退 walk 行第 0 帧，保证任何朝向可见
        sy = 0;
      }
      drawSprite(ctx, img, sx, sy, a.fw, a.fh,
        px - w / 2, feetY - h, w, h, flip);
    } else {
      // 回退：色块动物
      ctx.fillStyle = a.kind === "cow" ? "#c8b28e" : "#d9704a";
      const w = a.fw * a.scale * 0.6;
      ctx.fillRect(px - w / 2, py - w * 0.6, w, w * 0.6);
    }

    // 点击叫声气泡："咕咕~"/"哞~"（共用 drawBubble；按 E 交互已移除，仅鼠标点击触发）
    if (a.bubbleT > 0) {
      ctx.globalAlpha = a.alpha * Math.min(1, a.bubbleT / 0.35);
      drawBubble(ctx, px, py, a.cry);
    }
    ctx.textAlign = "start";
    ctx.restore();
  }
}

// 玩家行走/立绘按存档 appearance 切换（short=黑发 player / long=棕发 player_brown）；
// 开场读档后由 main.js 调 setPlayerAppearance 写入，未写入时默认 short 与旧行为一致
let playerAppearance = "short";
export function setPlayerAppearance(a) {
  playerAppearance = a === "long" ? "long" : "short";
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

  const ok = drawChar(ctx, x, y, facing, moving, animT,
    playerAppearance === "long" ? "player_brown" : "player");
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

  // 头顶手持物小图标（脚底 y+10，头顶约 y-38）；空手槽不显示
  const held = HOTBAR[farm.toolIndex];
  if (held && held.kind !== "hand") {
    ctx.fillStyle = held.color;
    ctx.fillRect(px - 5, py - 48, 10, 10);
    ctx.strokeStyle = "rgba(255,255,255,0.8)";
    ctx.lineWidth = 1;
    ctx.strokeRect(px - 5.5, py - 48.5, 11, 11);
  }
}
