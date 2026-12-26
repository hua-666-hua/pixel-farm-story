// ===== 贴图资源：ASSET_MAP 集中管理路径与切割坐标，USE_SPRITES 总开关 =====
// 任一贴图加载失败自动回退原色块绘制（sprite() 返回 null），不白屏不阻塞。

export const USE_SPRITES = true;

const BASE = "assets/sunnyside/";
const SPROUT_BASE = "assets/sprout/";
const FARMRPG_BASE = "assets/farmrpg/";

// 拼素材绝对路径（供 UI 面板 <img> 使用）；"@xx"=Sprout Lands，"%xx"=FarmRPG，其余相对 Sunnyside
export function assetPath(p) {
  if (p.startsWith("@")) return SPROUT_BASE + p.slice(1);
  if (p.startsWith("%")) return FARMRPG_BASE + p.slice(1);
  return BASE + p;
}

// 立物/装饰/瓦片切割坐标（16px 素材格）
function resolvePath(p) {
  return assetPath(p);
}

// 所有贴图路径与切割坐标集中于此（16px 素材格；tile 切割均为 16×16）
// "@xx" 路径 = Sprout Lands 素材（frontend/assets/sprout/），其余相对 Sunnyside
export const ASSET_MAP = {
  // 地面瓦片：Sprout Lands（草地/水/犁地/净土）
  tiles: {
    grass: ["@Tilesets/Grass.png", 0, 80, 16, 16],
    water: ["@Tilesets/Water.png", 0, 0, 16, 16],
    // 路/广场/田垄：Sprout 净土 + Paths 木板点缀叠加（drawGround）
    road:  ["@Tilesets/Tilled_Dirt_v2.png", 0, 80, 16, 16],
    plaza: ["@Tilesets/Tilled_Dirt_v2.png", 0, 80, 16, 16],
    field: ["@Tilesets/Tilled_Dirt_v2.png", 0, 80, 16, 16],
    dirt:  ["@Tilesets/Tilled_Dirt_v2.png", 0, 80, 16, 16],
    // 木栅栏（农田边界，按四邻连接选片）：水平左端/中段/右端、竖直上端/中段/下端、孤立立柱
    fenceHL:   ["@Tilesets/Fences.png", 16, 0, 16, 16],
    fenceH:    ["@Tilesets/Fences.png", 32, 16, 16, 16],
    fenceHR:   ["@Tilesets/Fences.png", 48, 0, 16, 16],
    fenceVT:   ["@Tilesets/Fences.png", 0, 0, 16, 16],
    fenceV:    ["@Tilesets/Fences.png", 0, 16, 16, 16],
    fenceVB:   ["@Tilesets/Fences.png", 0, 32, 16, 16],
    fencePost: ["@Tilesets/Fences.png", 0, 48, 16, 16],
  },

  // 立物/装饰（[file, sx, sy, sw, sh]）：路牌木箱保留 Sunnyside；花/草丛/石块/灌木换 Sprout。
  // props.tree 仅存档装饰树（farm_deco/village_deco）继续使用；存档树实体按 trees 表三树种绘制
  props: {
    tree: ["@Objects/Basic Grass Biom things 1.png", 20, 1, 24, 31], // 宽冠整树（装饰树用；切割框对齐树形 bbox，避免右冠切平/树底截断/紫杂点）
    sign: ["tileset/tileset.png", 192, 248, 16, 24],   // 木箱替代路牌
    flower: ["@Objects/Basic Grass Biom things 1.png", 97, 37, 12, 8], // 黄花（bbox(99,39,9,5) 外扩；旧框混入花盆右缘）
    tuft: ["@Objects/Basic Grass Biom things 1.png", 111, 67, 14, 10],  // 绿叶丛（对齐 bbox(112,68,13,9)；旧框偏上只含叶丛上半）
    stone: ["@Objects/Basic Grass Biom things 1.png", 80, 67, 16, 12], // 石块（对齐 bbox；旧框顶部混入蓝色水壶滴落碎片）
    bush: ["@Objects/Basic Grass Biom things 1.png", 0, 48, 32, 16],  // 双丛灌木（整只；旧框只切左半=半截"下半身"异物元凶）
    // 艾姨的花园花圃花丛（连通域分析定位的切割坐标，见 drawGardenGround）
    gardenFlowerHeart:  ["@Objects/Basic Grass Biom things 1.png", 0, 36, 12, 8],    // 心形粉花
    gardenFlowerCherry: ["@Objects/Basic Grass Biom things 1.png", 17, 35, 12, 9],   // 樱桃双果花
    gardenFlowerBud:    ["@Objects/Basic Grass Biom things 1.png", 50, 52, 12, 9],   // 小粉花苞
    gardenFlowerRose:   ["@Objects/Basic Grass Biom things 1.png", 96, 48, 16, 16],  // 小粉花+叶
    gardenFlowerRose2:  ["@Objects/Basic Grass Biom things 1.png", 112, 48, 16, 16], // 粉玫瑰+叶
    gardenSunflower:    ["@Objects/Basic Grass Biom things 1.png", 128, 32, 16, 32], // 高杆向日葵（稀有点缀）
    gardenHedge:        ["@Objects/Basic Grass Biom things 1.png", 32, 64, 32, 16],  // 矮篱笆绿丛（边界点缀）
    // 养殖角（氛围动物彩蛋）：Sprout 鸡舍贴图（栏内东北角，72×72 显示）
    coop: ["@Objects/Free_Chicken_House.png", 0, 0, 48, 48],
  },

  // 三树种整树（视觉定稿，generated/fr_tree_*.png 脚本导出；旧档无 species 按 oak）：
  // maple=FarmRPG 枫树 40×48 / sprout=Sprout 青冠树 24×30 / oak=Sunnyside 橡树 26×34
  trees: {
    maple:  ["@generated/fr_tree_maple.png", 0, 0, 40, 48],
    sprout: ["@generated/fr_tree_sprout.png", 0, 0, 24, 30],
    oak:    ["@generated/fr_tree_oak.png", 0, 0, 26, 34],
  },

  // 三树种种子的落地/手持图标（seeds_generic 调色副本，脚本生成）
  seedIcons: {
    maple:  "@generated/fr_seed_maple.png",
    sprout: "@generated/fr_seed_sprout.png",
    oak:    "@generated/fr_seed_oak.png",
  },

  // 完整建筑（视觉定稿，三包混排）：商店/铁匠铺/农舍/民房 h1 h2 = Sunnyside 调色副本
  // （generated/bld_*.png：降饱和 0.85、偏暖 +0.012、提亮 1.06，向同一暖色基准靠拢）；
  // h3 = FarmRPG 红顶房整房、h4 = Sprout 块件拼装木屋。
  // 原条目保留于 buildingsClassic，URL 加 ?bld=classic 可切回原版对比。
  buildings: {
    shop:      ["@generated/bld_shop.png", 0, 0, 36, 56],          // 中屋E（调色）
    smithy:    ["@generated/bld_smithy.png", 0, 0, 88, 56],        // 拱门谷仓F（调色）
    farmHouse: ["@generated/bld_farmhouse.png", 0, 0, 55, 24],     // 宽屋G（调色）
    h1:        ["@generated/bld_h1.png", 0, 0, 24, 36],            // 小屋B（调色）
    h2:        ["@generated/bld_h2.png", 0, 0, 24, 36],            // 小屋C（调色）
    h3:        ["@generated/bld_fr_house.png", 0, 0, 72, 95],      // FarmRPG 红顶房
    h4:        ["@generated/bld_sprout_house.png", 0, 0, 96, 96],  // Sprout 拼装木屋
  },
  buildingsClassic: {
    shop:      ["buildings/buildings.png", 140, 20, 36, 56],
    smithy:    ["buildings/smithy_barn.png", 0, 0, 88, 56],
    farmHouse: ["buildings/farmhouse_arch.png", 0, 0, 55, 24],
    h1:        ["buildings/buildings.png", 180, 24, 24, 36],
    h2:        ["buildings/buildings.png", 188, 72, 24, 36],
    h3:        ["buildings/buildings.png", 236, 24, 24, 36],
    h4:        ["buildings/buildings.png", 236, 64, 24, 32],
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
      { rect: [22, 19, 24, 21], key: "h3", scale: 1, collision: [1, 1, 2, 2] }, // FarmRPG 红顶房 72×95 原比例
      { rect: [31, 20, 33, 22], key: "h4", scale: 1, collision: [1, 1, 2, 2] }, // Sprout 木屋 96×96 原比例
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

    // ===== FarmRPG 农夫（人物主用）：四向行走 6 帧 + 待机 4 帧 + 立绘，帧 32×32 =====
    // 行序：down(y0) / up(y32) / right(y64)——第三行原生朝右（逐帧确认）；left = right 行水平翻转
    farmer: {
      frameW: 32, frameH: 32, stride: 32,
      rows: { down: 0, up: 32, right: 64 },
      walkFrames: 6, idleFrames: 4,
      feetInSrc: 30,   // 帧内脚底 y（32px 框）
      scale: 2,        // 64px 显示高
      walkFps: 8,      // animT 增速 ~10/s → 0.8 循环/s
      animDiv: 10,     // walkFps/animDiv = 每秒步态步
    },
    // 人物 id → FarmRPG 调色副本（generated/fr_*.png，脚本生成；强区分主题色）
    farmerSheets: {
      player:       { walk: ["@generated/fr_player_walk.png"],       idle: ["@generated/fr_player_idle.png"],       portrait: ["@generated/fr_player_portrait.png"] },
      player_brown: { walk: ["@generated/fr_player_brown_walk.png"], idle: ["@generated/fr_player_brown_idle.png"], portrait: ["@generated/fr_player_brown_portrait.png"] },
      pi_ye:        { walk: ["@generated/fr_char_pi_ye_walk.png"],    idle: ["@generated/fr_char_pi_ye_idle.png"],    portrait: ["@generated/portrait_pi_ye.png"], portraitFull: true }, // 皮爷爷：AI 生成像素头像（六 NPC 头像风格统一）
      lao_liu:      { walk: ["@generated/fr_char_lao_liu_walk.png"],  idle: ["@generated/fr_char_lao_liu_idle.png"],  portrait: ["@generated/portrait_lao_liu.png"], portraitFull: true }, // 村长：AI 生成像素头像
      ke_lin:       { walk: ["@generated/fr_char_ke_lin_walk.png"],   idle: ["@generated/fr_char_ke_lin_idle.png"],   portrait: ["@generated/portrait_ke_lin.png"], portraitFull: true }, // 铁匠：AI 生成像素头像
      ai_yi:        { walk: ["@generated/fr_char_ai_yi_walk.png"],    idle: ["@generated/fr_char_ai_yi_idle.png"],    portrait: ["@generated/portrait_ai_yi.png"], portraitFull: true }, // 园丁奶奶：AI 生成像素头像（原 fr 立绘为男角色调色，形象不符）
      lily:         { walk: ["@generated/fr_char_lily_walk.png"],     idle: ["@generated/fr_char_lily_idle.png"],     portrait: ["@generated/portrait_lily.png"], portraitFull: true }, // 花匠少女：AI 生成像素头像
      shen_qing:    { walk: ["@generated/fr_char_shen_qing_walk.png"],idle: ["@generated/fr_char_shen_qing_idle.png"],portrait: ["@generated/portrait_shen_qing.png"], portraitFull: true }, // 垂钓青年：AI 生成像素头像
    },

    // ===== Sprout 小人（猫条目保留，流浪猫系统使用） =====
    sprout: {
      sheet: ["@Characters/Basic Charakter Spritesheet.png"],
      frameW: 16, frameH: 16, stride: 48, originX: 16, originY: 16,
      rows: { down: 0, up: 1, left: 2, right: 3 }, // 行序：下/上/左/右（侧向原生朝向，无需翻转）
      frames: 4,
      feetInSrc: 15,   // 帧内脚底 y（16px 框）
      scale: 3,        // 48px 显示高，与 Sunnyside 人物大小衔接
      walkFps: 4,      // 步态序列播放速率（SEQ 4 步/循环）
    },
    // 人物 id → Sprout 整表调色副本（generated/char_*.png，脚本生成）
    sproutSheets: {
      player: ["@generated/char_player.png"],
      pi_ye: ["@generated/char_pi_ye.png"],          // 皮爷·银灰
      lao_liu: ["@generated/char_lao_liu.png"],      // 老刘·灰黑
      ke_lin: ["@generated/char_ke_lin.png"],        // 克林·红棕
      ai_yi: ["@generated/char_ai_yi.png"],          // 艾姨·银白
      lily: ["@generated/char_lily.png"],            // 莉莉·金
      shen_qing: ["@generated/char_shen_qing.png"],  // 沈青·蓝
    },
  },

  // 流浪猫三色表（Sprout 小人调色副本，cats.js 引用；loadSprites 预加载，缺这里会走色块兜底）
  cats: ["@generated/cat_orange.png", "@generated/cat_gray.png", "@generated/cat_white.png"],

  // 养殖角动物表（FarmRPG Farm Animals 原生，帧向左；右向=侧行镜像；详帧结构见 farm_animals.js）
  // 鸡/雏鸡：16×16 帧 ×4 列，row0=行走 row1=啄食（雏鸡表 row2=鸡蛋不使用）
  // 牛：32×32 帧 ×4 列，row0=侧面行走 row1=朝下 row2=朝上
  farmAnimalSheets: {
    chickenRed:    ["%Farm Animals/Chicken Red.png"],
    chickenBlonde: ["%Farm Animals/Chicken Blonde  Green.png"],
    chickYellow:   ["%Farm Animals/Baby Chicken Yellow.png"],
    cowFemale:     ["%Farm Animals/Female Cow Brown.png"],
    cowMale:       ["%Farm Animals/Male Cow Brown.png"],
  },

  // 作物 6 阶段（FarmRPG Spring Crops 原生，generated/fr_{name}_00~05.png 脚本生成）
  // 番茄=红果实行、萝卜=白块茎行、土豆=薯块行原生；南瓜=洋葱行调橙副本
  cropKeyOf: { radish: "radish", potato: "potato", tomato: "tomato", pumpkin: "pumpkin" },

  // 土壤状态（Sprout 犁地 16×16）：_00 干土（带斑）/ _01 湿土（调暗副本）
  // _03/_04（有作物）同干湿底，作物贴图叠加覆盖
  soil: {
    "00": ["@Tilesets/Tilled_Dirt_v2.png", 0, 96, 16, 16],
    "01": ["@generated/tilled_wet.png", 0, 0, 16, 16],
    "03": ["@Tilesets/Tilled_Dirt_v2.png", 0, 96, 16, 16],
    "04": ["@generated/tilled_wet.png", 0, 0, 16, 16],
  },

  // ===== Sprout 专用：水面动画帧 / 路面木板点缀 =====
  sprout: {
    waterFrames: [
      ["@Tilesets/Water.png", 0, 0, 16, 16],
      ["@Tilesets/Water.png", 16, 0, 16, 16],
      ["@Tilesets/Water.png", 32, 0, 16, 16],
      ["@Tilesets/Water.png", 48, 0, 16, 16],
    ],
    pathBoards: [
      ["@Objects/Paths.png", 0, 16, 16, 16],
      ["@Objects/Paths.png", 0, 32, 16, 16],
    ],
  },

  ui: {
    seed: "crops/seeds_generic.png",            // 种子通用图标
    chat: "ui/icons/expression_chat.png",       // "按E对话"气泡
    love: "ui/icons/expression_love.png",       // 挚友/恋人爱心气泡
  },
};

// 对比开关：URL 带 ?bld=classic 时切回原版 Sunnyside 建筑条目（视觉定稿前后对比用）
if (new URLSearchParams(location.search).get("bld") === "classic") {
  Object.assign(ASSET_MAP.buildings, ASSET_MAP.buildingsClassic);
}

// ===== 加载器：key -> Image|null（失败置 null，回退色块） =====
const sprites = new Map();
let started = false;

function makeImage(path) {
  const img = new Image();
  img.onerror = () => { console.warn(`[assets] 贴图加载失败，回退色块: ${path}`); sprites.set(path, null); };
  img.onload = () => sprites.set(path, img);
  img.src = resolvePath(path);
  return img;
}

export function loadSprites() {
  if (!USE_SPRITES || started) return;
  started = true;
  for (const t of Object.values(ASSET_MAP.tiles)) makeImage(t[0]);
  for (const p of Object.values(ASSET_MAP.props)) makeImage(p[0]);
  for (const t of Object.values(ASSET_MAP.trees)) makeImage(t[0]);
  for (const f of Object.values(ASSET_MAP.seedIcons)) makeImage(f);
  for (const b of Object.values(ASSET_MAP.buildings)) makeImage(b[0]);
  for (const b of Object.values(ASSET_MAP.buildingsClassic)) makeImage(b[0]);
  makeImage(ASSET_MAP.chars.baseWalk[0]);
  makeImage(ASSET_MAP.chars.baseIdle[0]);
  for (const [walk, idle] of Object.values(ASSET_MAP.chars.hair)) {
    makeImage(walk);
    makeImage(idle);
  }
  // Sprout 小人整表（含调色副本，猫/备用）
  makeImage(ASSET_MAP.chars.sprout.sheet[0]);
  for (const [file] of Object.values(ASSET_MAP.chars.sproutSheets)) makeImage(file);
  // FarmRPG 农夫（行走/待机/立绘，含调色副本）
  for (const s of Object.values(ASSET_MAP.chars.farmerSheets)) {
    makeImage(s.walk[0]);
    makeImage(s.idle[0]);
    makeImage(s.portrait[0]);
  }
  for (const [file] of Object.values(ASSET_MAP.farmAnimalSheets)) makeImage(file); // 养殖角动物表（任务B）
  for (const f of ASSET_MAP.sprout.waterFrames) makeImage(f[0]);
  for (const b of ASSET_MAP.sprout.pathBoards) makeImage(b[0]);
  for (const f of ASSET_MAP.cats) makeImage(f); // 流浪猫三色表（任务七）
  for (let i = 0; i < 6; i++) {
    for (const name of new Set(Object.values(ASSET_MAP.cropKeyOf))) {
      makeImage(`@generated/crops/fr_${name}_0${i}.png`);
    }
  }
  for (const [file] of Object.values(ASSET_MAP.soil)) makeImage(file);
  makeImage("@generated/ore_rock.png"); // M26 矿石掉落图标（石块 bbox 蓝铜调色副本，替换蓝色袋子旧贴图）
  makeImage("@generated/fr_hand.png"); // 空手槽图标（手掌，HOTBAR 末位）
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
