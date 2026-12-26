// ===== 种植闭环：手持栏、面向格动作、乐观更新与回滚 =====
import { TILE, getMap, inFarmArea } from "./world.js?v=t28";
import { player } from "./player.js?v=t28";
import { farmAction } from "./api.js?v=t28";
import { toast, updateHotbar, isModalOpen } from "./ui.js?v=t28";
import { playFirstHarvestBanner } from "./cinematic.js?v=t28";

// 手持栏（数字键 1-9 工具/种子 + 数字键 0 空手，共 10 槽）：空手槽固定追加在末尾，
// 旧存档 toolIndex 0~8 与原槽位一一对应不变，越界索引读档时钳制到空手槽（见 applySave 调用方）
export const HOTBAR = [
  { kind: "tool", id: "hoe",   name: "锄头",     color: "#8a6a45" },
  { kind: "tool", id: "can",   name: "水壶",     color: "#4a90d9" },
  { kind: "seed", id: "radish_seed",  name: "萝卜种子", product: "radish",  color: "#e5484d" },
  { kind: "seed", id: "potato_seed",  name: "土豆种子", product: "potato",  color: "#c98a4b" },
  { kind: "seed", id: "tomato_seed",  name: "番茄种子", product: "tomato",  color: "#d9453a" },
  { kind: "seed", id: "pumpkin_seed", name: "南瓜种子", product: "pumpkin", color: "#e88a2a" },
  // 三树种子（M25+树种遗传）：手持哪种就种出哪品种树
  { kind: "seed", id: "tree_seed_maple",  name: "枫树种子",   icon: "@generated/fr_seed_maple.png",  color: "#c0483a" },
  { kind: "seed", id: "tree_seed_sprout", name: "青冠树种子", icon: "@generated/fr_seed_sprout.png", color: "#4a7d3e" },
  { kind: "seed", id: "tree_seed_oak",    name: "橡树种子",   icon: "@generated/fr_seed_oak.png",    color: "#8a6a45" },
  // 空手槽：选中后头顶不显示手持物，按 E 不执行任何农田动作（静默无操作）
  { kind: "hand", id: "hand", name: "空手", icon: "@generated/fr_hand.png", color: "#c9b28e" },
];

export const farm = {
  toolIndex: 0,
  tiles: {},       // "col,row" -> 瓦片对象（缺省=locked）
  inventory: [],   // 与存档 inventory 同步的引用副本
  toolLevels: { hoe: 1, can: 1 }, // 与存档 tool_levels 同步（升级面板/3×3 判定）
  growDays: {},    // crop_id -> grow_days（世界配置注入，作物贴图阶段映射用）
};

// 世界配置加载后注入作物生长天数（数值仍以后端 config 为准）
export function setGrowDays(map) {
  farm.growDays = { ...(map || {}) };
}

export function setTilesFromSave(maps) {
  // 先构建完整快照再整体替换：任何 applySave/槽位切换后瓦片渲染完全重建，无内存残影
  const next = {};
  for (const t of (maps && maps.farm && maps.farm.tiles) || []) {
    next[`${t.x},${t.y}`] = { ...t };
  }
  farm.tiles = next;
}

export function setInventory(inventory) {
  farm.inventory = (inventory || []).map((i) => ({ ...i }));
}

export function setToolLevels(levels) {
  farm.toolLevels = { hoe: 1, can: 1, ...(levels || {}) };
}

function getTile(col, row) {
  return farm.tiles[`${col},${row}`] || null;
}

function setTile(col, row, obj) {
  if (obj === null) delete farm.tiles[`${col},${row}`];
  else farm.tiles[`${col},${row}`] = obj;
}

export function seedCount(seedId) {
  const item = farm.inventory.find((i) => i.item_id === seedId);
  return item ? item.count : 0;
}

// 任意物品持有数（商店卖出/任务进度共用）
export function itemCount(itemId) {
  return seedCount(itemId);
}

function addItem(itemId, delta) {
  let item = farm.inventory.find((i) => i.item_id === itemId);
  if (!item) {
    if (delta <= 0) return;
    item = { item_id: itemId, count: 0 };
    farm.inventory.push(item);
  }
  item.count += delta;
  if (item.count <= 0) farm.inventory = farm.inventory.filter((i) => i !== item);
}

// 面向格：玩家所在格 + 朝向偏移
export function facingTile() {
  const col = Math.floor(player.x / TILE);
  const row = Math.floor(player.y / TILE);
  const d = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }[player.facing];
  return { col: col + d[0], row: row + d[1] };
}

// 当前面向信息（渲染高亮与动作判定共用）
export function facingInfo() {
  const { col, row } = facingTile();
  return { col, row, tile: getTile(col, row), inArea: inFarmArea(col, row) };
}

export function selectTool(index) {
  if (index < 0 || index >= HOTBAR.length) return;
  farm.toolIndex = index;
  updateHotbar(HOTBAR, farm.toolIndex, seedCount);
}

// 供外部（main.js）刷新手持栏
export function updateHotbarFor() {
  updateHotbar(HOTBAR, farm.toolIndex, seedCount);
}

// 乐观更新：先改本地，成功后用服务端数据覆盖，失败回滚 + toast
function optimisticApply(kind, col, row, slot) {
  const prevTile = getTile(col, row);
  const prevInv = farm.inventory.map((i) => ({ ...i }));
  const tile = prevTile ? { ...prevTile } : null;

  if (kind === "till") {
    setTile(col, row, { x: col, y: row, state: "tilled" });
  } else if (kind === "plant") {
    setTile(col, row, {
      x: col, y: row, state: "tilled", crop: slot.product,
      stage: 0, watered: false, mature: false,
    });
    addItem(slot.id, -1);
  } else if (kind === "water") {
    setTile(col, row, { ...prevTile, watered: true });
  } else if (kind === "harvest") {
    setTile(col, row, { x: col, y: row, state: "tilled" });
    addItem(slot.product, 1);
  }
  updateHotbar(HOTBAR, farm.toolIndex, seedCount);
  return () => {  // 回滚函数
    setTile(col, row, prevTile);
    farm.inventory = prevInv;
    updateHotbar(HOTBAR, farm.toolIndex, seedCount);
  };
}

function applyServerResult(resp) {
  if (resp.tiles) {
    for (const t of resp.tiles) farm.tiles[`${t.x},${t.y}`] = { ...t };
  }
  if (resp.inventory) farm.inventory = resp.inventory.map((i) => ({ ...i }));
  updateHotbar(HOTBAR, farm.toolIndex, seedCount);
}

export async function tryFarmAction() {
  if (player.map !== "farm" || isModalOpen()) return;
  const slot = HOTBAR[farm.toolIndex];
  const { col, row, tile } = facingInfo();

  // 空手槽：按 E 静默无操作（不耕作/浇水/播种/收获，也不弹提示）
  if (slot.kind === "hand") return;

  // 优先级：成熟地块收获 > 当前工具动作
  let kind = null;
  let seedId = null;
  if (tile && tile.mature) {
    kind = "harvest";
  } else if (slot.kind === "seed") {
    kind = "plant";
    seedId = slot.id;
  } else if (slot.id === "hoe") {
    kind = "till";
  } else if (slot.id === "can") {
    kind = "water";
  } else {
    return;
  }

  const rollback = optimisticApply(kind, col, row, slot);
  try {
    const resp = await farmAction(kind, { map: "farm", x: col, y: row, seed_id: seedId });
    applyServerResult(resp); // 服务端权威数据覆盖
    if (kind === "harvest") playFirstHarvestBanner(); // 任务一：第一次丰收横幅（localStorage 只演一次）
    if ((resp.newly_unlocked || []).length) { // 任务三：开垦/收获成就动画
      window.dispatchEvent(new CustomEvent("achv:unlocked", { detail: resp.newly_unlocked }));
    }
  } catch (e) {
    rollback();
    toast(e.message); // 后端 detail 原因
  }
}
