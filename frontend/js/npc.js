// ===== NPC：本阶段村庄静态色块占位（不走路，日程走动后续阶段实现） =====
// panel：按 E 打开的面板类型；坐标为地图像素坐标（村广场老刘、杂货店门口皮爷、铁匠铺门口克林）
import { TILE } from "./world.js";

export const VILLAGE_NPCS = [
  {
    npc_id: "pi_ye", name: "皮爷", role: "杂货店老板", color: "#f2c14e",
    map: "village", x: 9 * TILE + 16, y: 10 * TILE + 16, panel: "shop",
  },
  {
    npc_id: "lao_liu", name: "老刘", role: "村长", color: "#7a5fd0",
    map: "village", x: 16 * TILE + 16, y: 14 * TILE + 16, panel: "tasks",
  },
  {
    npc_id: "ke_lin", name: "克林", role: "铁匠", color: "#8a8a8a",
    map: "village", x: 26 * TILE + 16, y: 10 * TILE + 16, panel: "smith",
  },
];

// 玩家附近的 NPC（按 E 打开对应面板）；返回 null 表示不在任何 NPC 附近
export function npcNear(player, radius = 48) {
  for (const npc of VILLAGE_NPCS) {
    if (npc.map !== player.map) continue;
    if (Math.hypot(player.x - npc.x, player.y - npc.y) <= radius) return npc;
  }
  return null;
}
