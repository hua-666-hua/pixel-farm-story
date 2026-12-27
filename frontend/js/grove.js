// ===== 树林/农场林角（M25/M26）：树/采集物/掉落实体、碰撞、拾取与种树交互 =====
// 树实体带 map 字段（"grove"=树林 / "farm"=农场林角，旧存档缺省按 "grove"），
// 生命周期/掉落逻辑后端共用一套；本模块负责两块区域的碰撞、拾取与种树交互，
// 另承载 farm 地图空白装饰（farm_deco）的碰撞数据。
import { TILE, getMap, inGroveArea, inFarmGroveArea, tileAt, T } from "./world.js?v=t33";
import { player } from "./player.js?v=t33";
import { grovePickup, grovePlant } from "./api.js?v=t33";
import { HOTBAR, farm, itemCount, setInventory, updateHotbarFor } from "./farm.js?v=t33";
import { toast } from "./ui.js?v=t33";

export const grove = {
  trees: [],   // [{id,map,species,x,y,stage,sapling_stage,days_in_stage,life_left}]（species 旧档缺省按 oak）
  forage: [],  // [{id,x,y,item}]（只在树林）
  drops: [],   // [{id,map,x,y,item}]（item 含三树种子 tree_seed_*）
  deco: [],    // 农场装饰 [{x,y,kind}]（kind: bush|stone|flower|tree）
  names: {},   // item_id -> 显示名（来自 config grove）
};

// 存档 → 本地实体（applySave 时调用）
export function setGroveFromSave(maps, names) {
  const g = (maps && maps.grove) || {};
  grove.trees = (g.trees || []).map((t) => ({ ...t, map: t.map || "grove" }));
  grove.forage = (g.forage || []).map((f) => ({ ...f, map: "grove" }));
  grove.drops = (g.drops || []).map((d) => ({ ...d, map: d.map || "grove" }));
  // M30：农场 + 村庄两图装饰共用一个列表，条目带 map 字段（旧档缺省按 farm）
  grove.deco = [
    ...(((maps && maps.farm_deco) || {}).items || []).map((d) => ({ ...d, map: d.map || "farm" })),
    ...(((maps && maps.village_deco) || {}).items || []).map((d) => ({ ...d, map: d.map || "village" })),
  ];
  if (names) grove.names = names;
}

// 服务端响应（plant/pickup/sleep 均回传 grove）→ 覆盖本地（装饰不参与结算，不动）
export function applyGrove(g) {
  if (!g) return;
  grove.trees = (g.trees || []).map((t) => ({ ...t, map: t.map || "grove" }));
  grove.forage = (g.forage || []).map((f) => ({ ...f, map: "grove" }));
  grove.drops = (g.drops || []).map((d) => ({ ...d, map: d.map || "grove" }));
}

// ===== 碰撞：树干占格 + 农场装饰占格（与 tile 碰撞同一套点检测）=====
// 树苗半格碰撞：只占整格中心 16×16 区域（视觉与碰撞更匹配，降低早期围堵概率）；
// 成年/老/枯树与装饰占整格
const solidByMap = new Map(); // map 名 → 全格占格 Set（成年树/装饰）
let saplingBoxes = [];        // 树苗半格 [{map,x,y}]
function rebuildSolids() {
  solidByMap.clear();
  saplingBoxes = [];
  const add = (mapName, x, y) => {
    if (!solidByMap.has(mapName)) solidByMap.set(mapName, new Set());
    solidByMap.get(mapName).add(`${x},${y}`);
  };
  for (const t of grove.trees) {
    if (t.stage === "sapling") saplingBoxes.push({ map: t.map || "grove", x: t.x, y: t.y });
    else add(t.map || "grove", t.x, t.y);
  }
  for (const d of grove.deco) {
    if (d.kind !== "flower") add(d.map || "farm", d.x, d.y); // 花丛仅视觉，不挡路
  }
}

// player.js 碰撞检测调用：像素点是否落在树干/装饰占格（树苗为半格中心区域）
export function obstacleSolidAt(mapName, px, py) {
  if (!grove.trees.length && !grove.deco.length) return false;
  rebuildSolids();
  const col = Math.floor(px / TILE);
  const row = Math.floor(py / TILE);
  if ((solidByMap.get(mapName) || new Set()).has(`${col},${row}`)) return true;
  for (const s of saplingBoxes) {
    if (s.map !== mapName) continue;
    if (px >= s.x * TILE + 8 && px <= s.x * TILE + 24
        && py >= s.y * TILE + 8 && py <= s.y * TILE + 24) return true;
  }
  return false;
}

function nearestPickable() {
  // 可拾取实体：本地图内的采集物 + 落地物，靠近（距离 < 44px）取最近一个
  let best = null;
  let bestD = 44;
  for (const kind of ["forage", "drops"]) {
    for (const e of grove[kind]) {
      if ((e.map || "grove") !== player.map) continue;
      const cx = e.x * TILE + TILE / 2;
      const cy = e.y * TILE + TILE / 2;
      const d = Math.hypot(player.x - cx, player.y - cy);
      if (d < bestD) { best = { kind, entity: e }; bestD = d; }
    }
  }
  return best;
}

// 种树条件：手持树种 + 目标格在当前地图的种树区域（树林/农场林角）内，
// 且是无实体占用的草地格。
// 目标格 = 面向方向隔一格（防围堵：玩家当前格与上下左右四邻格一律不可种，
// 与后端 /api/grove/plant 的距离校验一致），高亮与"按 E 种树"提示落在此格。
export function plantTarget() {
  if (player.map !== "grove" && player.map !== "farm") return null;
  const held = HOTBAR[farm.toolIndex];
  if (!held || !held.id.startsWith("tree_seed")) return null; // 三树种子（含旧 tree_seed）
  const pcol = Math.floor(player.x / TILE);
  const prow = Math.floor(player.y / TILE);
  const col = pcol + { up: 0, down: 0, left: -2, right: 2 }[player.facing];
  const row = prow + { up: -2, down: 2, left: 0, right: 0 }[player.facing];
  const inArea = player.map === "grove" ? inGroveArea(col, row) : inFarmGroveArea(col, row);
  if (!inArea) return null;
  if (tileAt(getMap(player.map), col, row) !== T.GRASS) return null;
  const occupied = grove.trees.some((t) => (t.map || "grove") === player.map
      && t.x === col && t.y === row)
    || grove.forage.some((f) => f.x === col && f.y === row)
    || grove.drops.some((d) => (d.map || "grove") === player.map
      && d.x === col && d.y === row);
  if (occupied) return null;
  return { col, row };
}

// 当前是否 grove 可交互（拾取/种树）：main.js handleE 与 tryGroveAction 共用判定
export function groveActionKind() {
  if (player.map !== "grove" && player.map !== "farm") return null;
  if (nearestPickable()) return "pickup";
  if (plantTarget()) return "plant";
  return null;
}

// E 键动作（grove/farm 地图）：拾取 > 种树
export async function tryGroveAction() {
  if (player.map !== "grove" && player.map !== "farm") return;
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
      if ((resp.newly_unlocked || []).length) { // 任务三：拾取矿石成就动画
        window.dispatchEvent(new CustomEvent("achv:unlocked", { detail: resp.newly_unlocked }));
      }
    } catch (e) {
      toast(e.message); // 如"树种已达堆叠上限（20）"
    }
    return;
  }
  const target = plantTarget();
  if (target) {
    const held = HOTBAR[farm.toolIndex]; // 手持哪种种子的 item_id 决定树种遗传
    try {
      const resp = await grovePlant(target.col, target.row, held.id);
      applyGrove(resp.grove);
      setInventory(resp.inventory); // 消耗 1 个树种
      toast("种下了一棵树苗");
      updateHotbarFor();
      if ((resp.newly_unlocked || []).length) { // 任务三：种树成就动画
        window.dispatchEvent(new CustomEvent("achv:unlocked", { detail: resp.newly_unlocked }));
      }
    } catch (e) {
      toast(e.message); // 如"树种不足"
    }
    return;
  }
  if (player.map === "grove"
      && HOTBAR.some((s) => s.kind === "seed" && s.id.startsWith("tree_seed")
          && itemCount(s.id) > 0)) {
    toast("这里不能种树（要种在树林内的空草地上）");
  }
}
