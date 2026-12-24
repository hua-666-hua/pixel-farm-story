// ===== 小树林（M25）：树/采集物/掉落实体、树干碰撞、拾取与种树交互 =====
import { TILE, getMap, inGroveArea, tileAt, T } from "./world.js";
import { player } from "./player.js";
import { grovePickup, grovePlant } from "./api.js";
import { HOTBAR, farm, itemCount, setInventory, updateHotbarFor } from "./farm.js";
import { toast } from "./ui.js";

export const grove = {
  trees: [],   // [{id,x,y,stage,sapling_stage,days_in_stage,life_left}]
  forage: [],  // [{id,x,y,item}]
  drops: [],   // [{id,x,y,item}]
  names: {},   // item_id -> 显示名（来自 config grove）
};

// 存档 → 本地实体（applySave 时调用）
export function setGroveFromSave(maps, names) {
  const g = (maps && maps.grove) || {};
  grove.trees = (g.trees || []).map((t) => ({ ...t }));
  grove.forage = (g.forage || []).map((f) => ({ ...f }));
  grove.drops = (g.drops || []).map((d) => ({ ...d }));
  if (names) grove.names = names;
}

// 服务端响应（plant/pickup/sleep 均回传 grove）→ 覆盖本地
export function applyGrove(g) {
  if (!g) return;
  grove.trees = (g.trees || []).map((t) => ({ ...t }));
  grove.forage = (g.forage || []).map((f) => ({ ...f }));
  grove.drops = (g.drops || []).map((d) => ({ ...d }));
}

// 树干占格：树实体所在格视为实心（与 tile 碰撞同一套点检测）
const trunkTiles = new Set();
function rebuildTrunks() {
  trunkTiles.clear();
  for (const t of grove.trees) trunkTiles.add(`${t.x},${t.y}`);
}

// player.js 碰撞检测调用：像素点是否落在树干格（仅 grove 地图）
export function trunkSolidAt(mapName, px, py) {
  if (mapName !== "grove" || !grove.trees.length) return false;
  rebuildTrunks();
  return trunkTiles.has(`${Math.floor(px / TILE)},${Math.floor(py / TILE)}`);
}

function nearestPickable() {
  // 可拾取实体：采集物 + 落地物，靠近（距离 < 44px）取最近一个
  let best = null;
  let bestD = 44;
  for (const kind of ["forage", "drops"]) {
    for (const e of grove[kind]) {
      const cx = e.x * TILE + TILE / 2;
      const cy = e.y * TILE + TILE / 2;
      const d = Math.hypot(player.x - cx, player.y - cy);
      if (d < bestD) { best = { kind, entity: e }; bestD = d; }
    }
  }
  return best;
}

// 种树条件：手持树种 + 面向格是树林区域内无实体占用的草地格
export function plantTarget() {
  const held = HOTBAR[farm.toolIndex];
  if (!held || held.id !== "tree_seed") return null;
  const col = Math.floor(player.x / TILE)
    + { up: 0, down: 0, left: -1, right: 1 }[player.facing];
  const row = Math.floor(player.y / TILE)
    + { up: -1, down: 1, left: 0, right: 0 }[player.facing];
  if (!inGroveArea(col, row)) return null;
  if (tileAt(getMap("grove"), col, row) !== T.GRASS) return null;
  const occupied = grove.trees.some((t) => t.x === col && t.y === row)
    || grove.forage.some((f) => f.x === col && f.y === row)
    || grove.drops.some((d) => d.x === col && d.y === row);
  if (occupied) return null;
  return { col, row };
}

// E 键动作（grove 地图）：拾取 > 种树；无目标时给出提示
export async function tryGroveAction() {
  if (player.map !== "grove") return;
  const pick = nearestPickable();
  if (pick) {
    try {
      const resp = await grovePickup(pick.kind, pick.entity.id);
      applyGrove(resp.grove);
      setInventory(resp.inventory); // 服务端权威背包（树种堆叠上限/堆叠合并）
      const item = resp.picked.item;
      const name = grove.names[item] || item;
      toast(`拾取了 ${name}`);
      updateHotbarFor();
    } catch (e) {
      toast(e.message); // 如"树种已达堆叠上限（20）"
    }
    return;
  }
  const target = plantTarget();
  if (target) {
    try {
      const resp = await grovePlant(target.col, target.row);
      applyGrove(resp.grove);
      setInventory(resp.inventory); // 消耗 1 个树种
      toast("种下了一棵树苗");
      updateHotbarFor();
    } catch (e) {
      toast(e.message); // 如"树种不足"
    }
    return;
  }
  if (itemCount("tree_seed") > 0) toast("这里不能种树（要种在树林内的空草地上）");
}
