// ===== 贴图资源：ASSET_MAP 集中管理路径与切割坐标，USE_SPRITES 总开关 =====
// 任一贴图加载失败自动回退原色块绘制（sprite() 返回 null），不白屏不阻塞。

export const USE_SPRITES = true;

const BASE = "assets/sunnyside/";

// 拼素材绝对路径（供 UI 面板 <img> 使用）
export function assetPath(p) {
  return BASE + p;
}

// 所有贴图路径与切割坐标集中于此（16px 素材格；tile 切割均为 16×16）
export const ASSET_MAP = {
  // 地面瓦片（tileset.png 1024×1024，[sx, sy] 起点，16×16）
  tiles: {
    grass: ["tileset/tileset.png", 56, 72],
    water: ["tileset/tileset.png", 176, 176],
    road:  ["tileset/tileset.png", 248, 60],
    plaza: ["tileset/tileset.png", 264, 60],
    field: ["tileset/tileset.png", 312, 60],
    dirt:  ["tileset/tileset.png", 160, 88],
    // 木栅栏（农田边界，按四邻连接选片）：水平左端/中段/右端、竖直上端/中段(十字)/下端、孤立立柱
    fenceHL:   ["tileset/tileset.png", 16, 256, 16, 16],
    fenceH:    ["tileset/tileset.png", 32, 256, 16, 16],
    fenceHR:   ["tileset/tileset.png", 96, 256, 16, 16],
    fenceVT:   ["tileset/tileset.png", 48, 240, 16, 16],
    fenceV:    ["tileset/tileset.png", 48, 256, 16, 16],
    fenceVB:   ["tileset/tileset.png", 48, 288, 16, 16],
    fencePost: ["tileset/tileset.png", 64, 272, 16, 16],
  },

  // 立物/装饰（[file, sx, sy, sw, sh]）
  props: {
    tree: ["tileset/tileset.png", 67, 342, 26, 34],    // 整棵树（树冠+树干完整单棵）
    sign: ["tileset/tileset.png", 192, 248, 16, 24],   // 木箱替代路牌
    flower: ["tileset/tileset.png", 18, 183, 8, 7],    // 花园/农田点缀·小花
    tuft: ["tileset/tileset.png", 19, 166, 6, 5],      // 杂草丛
    stone: ["tileset/tileset.png", 50, 198, 11, 8],    // 石子
  },

  // 完整建筑：商店=中屋E、铁匠铺=拱门谷仓F（透空拱门已补深色门口阴影，见
  // buildings/smithy_barn.png）、农舍=宽屋G（同上补色，farmhouse_arch.png）、
  // 民房=四栋小屋 B/C/D2/D4。底边对齐占地底边，等比缩放
  buildings: {
    shop:      ["buildings/buildings.png", 140, 20, 36, 56],      // 中屋E
    smithy:    ["buildings/smithy_barn.png", 0, 0, 88, 56],       // 拱门谷仓F（补色）
    farmHouse: ["buildings/farmhouse_arch.png", 0, 0, 55, 24],    // 宽屋G（补色）
    h1:        ["buildings/buildings.png", 180, 24, 24, 36],      // 小屋B
    h2:        ["buildings/buildings.png", 188, 72, 24, 36],      // 小屋C
    h3:        ["buildings/buildings.png", 236, 24, 24, 36],      // 小屋D2
    h4:        ["buildings/buildings.png", 236, 64, 24, 32],      // 小屋D4
  },

  // 建筑占地（与 world.js 地图 grid 对齐）+ 缩放倍率 + 空气墙
  // collision = [ox, oy, w, h] 占地格内的碰撞格偏移与宽高：覆盖贴图整体投影
  // （防止站上屋顶穿帮），渲染锚点与玩家/NPC 碰撞共用本声明
  buildingSpots: {
    farm: [
      { rect: [30, 4, 33, 7], key: "farmHouse", scale: 2.5, collision: [0, 2, 4, 2] },
    ],
    village: [
      { rect: [7, 5, 11, 9],   key: "shop",    scale: 3, collision: [1, 0, 3, 5] },
      { rect: [24, 5, 28, 9],  key: "smithy",  scale: 2, collision: [0, 2, 5, 3] },
      { rect: [3, 20, 5, 22],  key: "h1", scale: 2, collision: [1, 1, 2, 2] },
      { rect: [12, 20, 14, 22], key: "h2", scale: 2, collision: [1, 1, 2, 2] },
      { rect: [22, 19, 24, 21], key: "h3", scale: 2, collision: [1, 1, 2, 2] },
      { rect: [31, 20, 33, 22], key: "h4", scale: 2.5, collision: [1, 1, 2, 2] },
    ],
  },

  // 人物条带（横向单行 96×64/帧）：walk 8 帧 / idle 9 帧，默认朝向右
  chars: {
    baseWalk: ["characters/base/base_walk_strip8.png", 8],
    baseIdle: ["characters/base/base_idle_strip9.png", 9],
    hair: {
      shorthair: ["characters/walk/shorthair_walk_strip8.png", "characters/idle/shorthair_idle_strip9.png"],
      bowlhair:  ["characters/walk/bowlhair_walk_strip8.png",  "characters/idle/bowlhair_idle_strip9.png"],
      curlyhair: ["characters/walk/curlyhair_walk_strip8.png", "characters/idle/curlyhair_idle_strip9.png"],
      spikeyhair:["characters/walk/spikeyhair_walk_strip8.png","characters/idle/spikeyhair_idle_strip9.png"],
      longhair:  ["characters/walk/longhair_walk_strip8.png",  "characters/idle/longhair_idle_strip9.png"],
      // NPC 主题色调色副本（区分辨识度）
      bowlhair_silver:      ["characters/walk/bowlhair_silver_walk_strip8.png",      "characters/idle/bowlhair_silver_idle_strip9.png"],
      curlyhair_grayblack:  ["characters/walk/curlyhair_grayblack_walk_strip8.png",  "characters/idle/curlyhair_grayblack_idle_strip9.png"],
      spikeyhair_redbrown:  ["characters/walk/spikeyhair_redbrown_walk_strip8.png",  "characters/idle/spikeyhair_redbrown_idle_strip9.png"],
      longhair_silverwhite: ["characters/walk/longhair_silverwhite_walk_strip8.png", "characters/idle/longhair_silverwhite_idle_strip9.png"],
      lily_gold:            ["characters/walk/lily_walk_strip8.png",                 "characters/idle/lily_idle_strip9.png"],
      mophair:              ["characters/walk/mophair_walk_strip8.png",              "characters/idle/mophair_idle_strip9.png"],
    },
    // 帧内角色锚点：脚底 y=40、身体中线 x=48；源绘制区 32×32（(32,16) 起）
    srcRect: [32, 16, 32, 32],
    feetInSrc: 24,        // 脚底相对源区顶部的偏移
    scale: 3,
  },

  // NPC 名 → 发型（玩家 = shorthair；NPC 用主题色调色副本）
  hairOf: {
    player: "shorthair",
    pi_ye: "bowlhair_silver", lao_liu: "curlyhair_grayblack",
    ke_lin: "spikeyhair_redbrown", ai_yi: "longhair_silverwhite",
    lily: "lily_gold", shen_qing: "mophair",
  },

  // 作物 6 阶段（crops/{name}_00~05.png）；番茄用 beetroot 贴图替代
  cropKeyOf: { radish: "radish", potato: "potato", tomato: "beetroot", pumpkin: "pumpkin" },

  // 土壤状态（16×12 整图）：_00 干土 / _01 湿土 / _03 干土+播种孔 / _04 湿土+播种孔
  soil: {
    "00": ["crops/soil_00.png", 0, 0, 16, 12],
    "01": ["crops/soil_01.png", 0, 0, 16, 12],
    "03": ["crops/soil_03.png", 0, 0, 16, 12],
    "04": ["crops/soil_04.png", 0, 0, 16, 12],
  },

  ui: {
    seed: "crops/seeds_generic.png",            // 种子通用图标
    chat: "ui/icons/expression_chat.png",       // "按E对话"气泡
    love: "ui/icons/expression_love.png",       // 挚友/恋人爱心气泡
  },
};

// ===== 加载器：key -> Image|null（失败置 null，回退色块） =====
const sprites = new Map();
let started = false;

function makeImage(path) {
  const img = new Image();
  img.onerror = () => { console.warn(`[assets] 贴图加载失败，回退色块: ${path}`); sprites.set(path, null); };
  img.onload = () => sprites.set(path, img);
  img.src = BASE + path;
  return img;
}

export function loadSprites() {
  if (!USE_SPRITES || started) return;
  started = true;
  for (const t of Object.values(ASSET_MAP.tiles)) makeImage(t[0]);
  for (const p of Object.values(ASSET_MAP.props)) makeImage(p[0]);
  for (const b of Object.values(ASSET_MAP.buildings)) makeImage(b[0]);
  makeImage(ASSET_MAP.chars.baseWalk[0]);
  makeImage(ASSET_MAP.chars.baseIdle[0]);
  for (const [walk, idle] of Object.values(ASSET_MAP.chars.hair)) {
    makeImage(walk);
    makeImage(idle);
  }
  for (let i = 0; i < 6; i++) {
    for (const name of new Set(Object.values(ASSET_MAP.cropKeyOf))) {
      makeImage(`crops/${name}_0${i}.png`);
    }
  }
  for (const [file] of Object.values(ASSET_MAP.soil)) makeImage(file);
  makeImage("crops/ore.png"); // M26 矿石掉落图标（rock 调色副本）
  for (const file of Object.values(ASSET_MAP.ui)) makeImage(file);
}

// 取贴图：未加载完成/加载失败 → null（调用方回退色块）
export function sprite(path) {
  if (!USE_SPRITES) return null;
  const img = sprites.get(path);
  return img && img.complete && img.naturalWidth > 0 ? img : null;
}

// 统一精灵绘制封装：flip 水平翻转；失败返回 false（调用方画色块）
export function drawSprite(ctx, img, sx, sy, sw, sh, dx, dy, dw, dh, flip = false) {
  if (!img) return false;
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  if (flip) {
    ctx.translate(dx + dw, dy);
    ctx.scale(-1, 1);
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, dw, dh);
  } else {
    ctx.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh);
  }
  ctx.restore();
  return true;
}

// 便利封装：按 ASSET_MAP 条目绘制
export function drawEntry(ctx, entry, dx, dy, dw, dh, flip = false) {
  const img = sprite(entry[0]);
  if (!img) return false;
  const [sx, sy, sw, sh] = entry.length >= 5 ? entry.slice(1) : [entry[1], entry[2], 16, 16];
  return drawSprite(ctx, img, sx, sy, sw, sh, dx, dy, dw, dh, flip);
}

// ===== 建筑空气墙：与 buildingSpots.collision 声明共用 =====
// 返回某地图所有建筑的世界像素碰撞矩形 [{x,y,w,h}]
export function buildingSolidRects(mapName) {
  const spots = ASSET_MAP.buildingSpots[mapName];
  if (!spots) return [];
  return spots.map((s) => {
    const [x1, y1] = s.rect;
    const [ox, oy, w, h] = s.collision;
    return { x: (x1 + ox) * 32, y: (y1 + oy) * 32, w: w * 32, h: h * 32 };
  });
}

// 点（像素）是否落在建筑空气墙内
export function pointInBuilding(mapName, px, py) {
  return buildingSolidRects(mapName)
    .some((r) => px >= r.x && px < r.x + r.w && py >= r.y && py < r.y + r.h);
}
