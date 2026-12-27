// ===== 世界：tile 常量/色值表、两张地图数据、碰撞属性、路牌与切换点 =====
// 结构上预留 image 字段，后续贴图阶段只改 TILE_INFO，不动渲染逻辑。
export const TILE = 32;
export const VIEW_W = 960;
export const VIEW_H = 600;

export const T = {
  GRASS: 0,   // 草地
  DIRT: 1,    // 泥土
  WATER: 2,   // 水
  ROAD: 3,    // 道路
  HOUSE: 4,   // 房屋
  FIELD: 5,   // 农田区（待垦）
  SHOP: 6,    // 杂货店
  SMITHY: 7,  // 铁匠铺
  PLAZA: 8,   // 广场
  GARDEN: 9,  // 花园
  SIGN: 10,   // 路牌
  TREE: 11,   // 树（广场老槐树/花园点缀，solid）
  FENCE: 12,  // 木栅栏（农田边界，solid）
};

// 色值表（纯色块阶段）；solid=不可通行
// 建筑格（HOUSE/SHOP/SMITHY）不再按 tile 实心：碰撞由 ASSET_MAP.buildingSpots
// 的 collision 空气墙声明接管（贴墙可走，见 player.js/npc.js）
export const TILE_INFO = {
  [T.GRASS]:  { name: "草地",   color: "#7ec850", solid: false, image: null },
  [T.DIRT]:   { name: "泥土",   color: "#b8945f", solid: false, image: null },
  [T.WATER]:  { name: "水",     color: "#4a90d9", solid: true,  image: null },
  [T.ROAD]:   { name: "道路",   color: "#c9b28a", solid: false, image: null },
  [T.HOUSE]:  { name: "房屋",   color: "#a0522d", solid: false, image: null },
  [T.FIELD]:  { name: "农田区", color: "#e8d8a0", solid: false, image: null },
  [T.SHOP]:   { name: "杂货店", color: "#f2c14e", solid: false, image: null },
  [T.SMITHY]: { name: "铁匠铺", color: "#8a8a8a", solid: false, image: null },
  [T.PLAZA]:  { name: "广场",   color: "#d9d0b8", solid: false, image: null },
  [T.GARDEN]: { name: "花园",   color: "#b6e3a1", solid: false, image: null },
  [T.SIGN]:   { name: "路牌",   color: "#6b4a2f", solid: true,  image: null },
  [T.TREE]:   { name: "树",     color: "#3e7d3e", solid: true,  image: null },
  [T.FENCE]:  { name: "栅栏",   color: "#8a6a45", solid: true,  image: null },
};

export function isSolid(t) {
  return !!(TILE_INFO[t] && TILE_INFO[t].solid);
}

function makeGrid(w, h, fill) {
  return Array.from({ length: h }, () => Array.from({ length: w }, () => fill));
}

function rect(grid, x1, y1, x2, y2, t) {
  for (let row = y1; row <= y2; row++) {
    for (let col = x1; col <= x2; col++) {
      if (grid[row] && grid[row][col] !== undefined) grid[row][col] = t;
    }
  }
}

// ===== 农场（40×30）：西侧小河、农田区（与后端 farm_area 4..19×2..9 对齐，木栅栏围边）、农舍、南边路牌 =====
// 农田整体右移 2 格（原西栅栏 col1 与小河 col0..1 重叠，栅栏插进河里）
function buildFarm() {
  const g = makeGrid(40, 30, T.GRASS);
  rect(g, 0, 0, 1, 29, T.WATER);          // 西侧小河
  rect(g, 4, 2, 19, 9, T.FIELD);          // 农田区（可开垦范围与后端一致）
  rect(g, 30, 4, 33, 7, T.HOUSE);         // 农舍（内有床，后续睡觉用）
  rect(g, 2, 11, 34, 11, T.ROAD);         // 横向小路（南移一行，为农田南栅栏腾位）
  rect(g, 20, 11, 20, 29, T.ROAD);        // 纵向小路通向南边路牌
  // 农田木栅栏：北/西/东三边 + 南边（南段缺口 cols 10..12，对齐主路入口）
  rect(g, 3, 1, 20, 1, T.FENCE);
  rect(g, 3, 2, 3, 10, T.FENCE);
  rect(g, 20, 2, 20, 10, T.FENCE);
  rect(g, 3, 10, 9, 10, T.FENCE);
  rect(g, 13, 10, 20, 10, T.FENCE);
  rect(g, 22, 5, 22, 5, T.DIRT);          // 泥土点缀（原 (19,5)，农田右移后挪出可垦区）
  rect(g, 22, 14, 23, 15, T.DIRT);
  rect(g, 10, 14, 11, 15, T.DIRT);
  g[29][20] = T.SIGN;                     // 南边路牌 → 村庄
  // 养殖角（氛围动物彩蛋）：农场东南角 (31..38)×(13..26) 栅栏围栏（与 farm_animals.js 的 ANIMAL_PEN
  // 同步），北边靠主路一侧 (33,13)(34,13) 开 2 格口；避开林角(24..30×12..17)/两条路/农舍/泥土点缀
  rect(g, 31, 13, 38, 13, T.FENCE);       // 北边
  rect(g, 31, 26, 38, 26, T.FENCE);       // 南边
  rect(g, 31, 14, 31, 25, T.FENCE);       // 西边
  rect(g, 38, 14, 38, 25, T.FENCE);       // 东边
  g[13][33] = T.GRASS;                    // 北边开口（主路侧，共 2 格）
  g[13][34] = T.GRASS;
  return g;
}

// ===== 村庄（40×30）：青石板路网、杂货店、铁匠铺、广场老槐树、花园、民居、北边路牌、东边树林路牌 =====
// 艾姨的花园矩形（渲染层画暖亮罩/花丛/边界灌木用）：按用户红框扩容为北部大花园 (29..38)×(2..14)，
// 南界收到 row=14——不再覆盖东西主路 row=15（旧版南侧重叠导致花园花丛铺在路面上）
export const GARDEN_RECT = { x1: 29, y1: 2, x2: 38, y2: 14 };

function buildVillage() {
  const g = makeGrid(40, 30, T.GRASS);
  rect(g, 0, 15, 39, 15, T.ROAD);         // 东西主路
  rect(g, 20, 0, 20, 15, T.ROAD);         // 纵向主路通向北边路牌
  rect(g, 8, 9, 8, 15, T.ROAD);           // 通往杂货店
  rect(g, 26, 9, 26, 15, T.ROAD);         // 通往铁匠铺
  rect(g, 7, 5, 11, 9, T.SHOP);           // 皮氏杂货
  rect(g, 24, 5, 28, 9, T.SMITHY);        // 克林铁匠铺
  rect(g, 14, 11, 19, 14, T.PLAZA);       // 村广场
  g[12][16] = T.TREE;                     // 老槐树
  g[12][17] = T.TREE;
  rect(g, GARDEN_RECT.x1, GARDEN_RECT.y1, GARDEN_RECT.x2, GARDEN_RECT.y2, T.GARDEN); // 艾姨的花园（矩形常量供渲染层画边界）
  g[12][31] = T.TREE;
  g[13][33] = T.TREE;
  rect(g, 3, 20, 5, 22, T.HOUSE);         // 村民住所
  rect(g, 12, 20, 14, 22, T.HOUSE);
  rect(g, 22, 19, 24, 21, T.HOUSE);
  rect(g, 31, 20, 33, 22, T.HOUSE);
  rect(g, 2, 25, 5, 27, T.WATER);         // 村南池塘（沈青钓鱼点）
  g[0][20] = T.SIGN;                      // 北边路牌 → 农场
  g[15][39] = T.SIGN;                     // 东边路牌 → 小树林
  return g;
}

// ===== 小树林（30×20）：双层树墙围出林间空地，西边路牌回村庄 =====
// 树冠上溢格：单层树墙在地图上边缘会被裁掉树冠（"半棵树"），故边界铺两层树
function buildGrove() {
  const g = makeGrid(30, 20, T.GRASS);
  for (let col = 0; col < 30; col++) {    // 树墙：上下各两层
    g[0][col] = T.TREE;
    g[1][col] = T.TREE;
    g[18][col] = T.TREE;
    g[19][col] = T.TREE;
  }
  for (let row = 0; row < 20; row++) {    // 树墙：左右各两层（西边留路口）
    g[row][0] = T.TREE;
    g[row][1] = T.TREE;
    g[row][28] = T.TREE;
    g[row][29] = T.TREE;
  }
  rect(g, 8, 7, 12, 7, T.DIRT);           // 林间土径点缀
  rect(g, 17, 12, 22, 12, T.DIRT);
  g[10][0] = T.SIGN;                      // 西边路牌 → 村庄（树墙上的路口）
  g[10][1] = T.ROAD;
  g[10][2] = T.ROAD;
  g[10][3] = T.ROAD;
  return g;
}

// maps[名称].signs：站在路牌附近按 E → 切换到 to 地图的 entry 格中心
export const maps = {
  farm: {
    name: "farm",
    grid: buildFarm(),
    w: 40, h: 30,
    signs: [{ col: 20, row: 29, to: "village", entry: { col: 20, row: 2 } }],
  },
  village: {
    name: "village",
    grid: buildVillage(),
    w: 40, h: 30,
    signs: [
      { col: 20, row: 0, to: "farm", entry: { col: 20, row: 28 } },
      { col: 39, row: 15, to: "grove", entry: { col: 2, row: 10 } },
    ],
  },
  grove: {
    name: "grove",
    grid: buildGrove(),
    w: 30, h: 20,
    signs: [{ col: 0, row: 10, to: "village", entry: { col: 38, row: 15 } }],
  },
};

export function getMap(name) {
  return maps[name] || maps.farm;
}

export function tileAt(map, col, row) {
  if (row < 0 || row >= map.h || col < 0 || col >= map.w) return T.WATER; // 边界外视为不可通行
  return map.grid[row][col];
}

// 农田可开垦范围（与后端 farm_area 4..19 × 2..9 一致；右移 2 格避开西边小河）
export const FARM_AREA = { x1: 4, y1: 2, x2: 19, y2: 9 };

// 树林区域（与后端 grove.area 一致；树/采集物/种树都限制在此范围内）
export const GROVE_AREA = { x1: 4, y1: 3, x2: 25, y2: 16 };

// 农场林角（与后端 grove.farm_grove.area 一致；手持树种可在此空草地种树）
export const FARM_GROVE_AREA = { x1: 24, y1: 12, x2: 30, y2: 17 };

// 农舍门口（睡觉交互点，农舍 cols 30..33 / rows 4..7，门前 row 8）
export const HOUSE_DOOR = { map: "farm", x: 31 * TILE + 16, y: 8 * TILE + 16 };

export function inFarmArea(col, row) {
  return col >= FARM_AREA.x1 && col <= FARM_AREA.x2
    && row >= FARM_AREA.y1 && row <= FARM_AREA.y2;
}

export function inGroveArea(col, row) {
  return col >= GROVE_AREA.x1 && col <= GROVE_AREA.x2
    && row >= GROVE_AREA.y1 && row <= GROVE_AREA.y2;
}

export function inFarmGroveArea(col, row) {
  return col >= FARM_GROVE_AREA.x1 && col <= FARM_GROVE_AREA.x2
    && row >= FARM_GROVE_AREA.y1 && row <= FARM_GROVE_AREA.y2;
}

// 切换入口格中心像素坐标
export function entryPos(mapName, col, row) {
  return { x: col * TILE + TILE / 2, y: row * TILE + TILE / 2 };
}
