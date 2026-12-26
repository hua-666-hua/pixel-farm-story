// ===== NPC：走动实体（日程/坐标来自 world config），白天踱步/巡逻、夜晚归所后淡出 =====
// 配色比玩家（#3b6fd9）更醒目；panel/extra 为按 E 对话面板里的功能入口
import { TILE, getMap, tileAt, isSolid } from "./world.js?v=t25";
import { pointInBuilding } from "./assets.js?v=t25";

const META = {
  pi_ye:  { color: "#f2c14e", panel: "shop",  extraLabel: "打开商店" },
  lao_liu:{ color: "#8f6fd8", panel: "tasks", extraLabel: "任务委托" },
  ke_lin: { color: "#d96a4a", panel: "smith", extraLabel: "工具升级" },
  ai_yi:  { color: "#e07bb0", panel: null,    extraLabel: null },
  lily:     { color: "#f5a8c8", panel: null, extraLabel: null }, // 花匠少女（粉金）
  shen_qing:{ color: "#4aa8d8", panel: null, extraLabel: null }, // 垂钓青年（青蓝）
};

const NPC_SPEED = 80; // 约为玩家（160）的一半

export const npcs = [];
const offeredNpcIds = new Set(); // 有可接任务（offered）的 NPC → 头顶"!"

// 各 NPC 好感值（登录/对话/过天时同步），挚友（≥100）头顶显示爱心气泡
export const npcFavor = {};

export function setNpcFavor(favorMap) {
  for (const k of Object.keys(npcFavor)) delete npcFavor[k];
  Object.assign(npcFavor, favorMap || {});
}

export function setNpcFavorOne(npcId, points) {
  npcFavor[npcId] = points;
}

// 世界配置加载后调用一次，构建实体（初始位置 = 白天日程点）
export function initNpcs(cfgNpcs) {
  npcs.length = 0;
  for (const c of cfgNpcs) {
    const meta = META[c.npc_id] || { color: "#9aa0a6" };
    const day = c.schedule.find((s) => s.period === "day") || null;
    const night = c.schedule.find((s) => s.period === "night") || null;
    npcs.push({
      npc_id: c.npc_id, name: c.name, role: c.role,
      color: meta.color, panel: meta.panel || null,
      extraLabel: meta.extraLabel || null,
      day, night,
      map: "village",
      x: day ? day.x : 0, y: day ? day.y : 0,
      targetX: day ? day.x : 0, targetY: day ? day.y : 0,
      waitT: 1 + Math.random() * 2,   // 到达后停留秒数
      roamIndex: 0,
      moving: false, animT: 0, facing: "down",
      alpha: 1,        // 显示透明度（夜晚到门口淡出、白天淡入）
      lastPeriod: "day",
    });
  }
}

// 任务列表变化时更新"!"标记（offered 状态对应 NPC）
export function setOfferedNpcs(tasks) {
  offeredNpcIds.clear();
  for (const t of tasks) {
    if (t.status === "offered") offeredNpcIds.add(t.npc_id);
  }
}

export function npcNear(player, radius = 48) {
  for (const npc of npcs) {
    if (npc.map !== player.map) continue;
    if (npc.alpha <= 0.1) continue; // 已淡出（夜晚进屋）不可交互
    if (Math.hypot(player.x - npc.x, player.y - npc.y) <= radius) return npc;
  }
  return null;
}

// 每帧更新（村庄时段由前端时钟驱动：day/night）
export function updateNpcs(dt, period) {
  for (const npc of npcs) {
    npc.isOffered = offeredNpcIds.has(npc.npc_id); // 供渲染"!"标记
    // 时段切换：白天从门口淡入并走向日程点；夜晚走向住所淡出
    if (period !== npc.lastPeriod) {
      if (period === "day" && npc.day) {
        npc.targetX = npc.day.x;
        npc.targetY = npc.day.y;
        npc.alpha = 0; // 从门口淡入
      }
      npc.lastPeriod = period;
    }
    updateNpc(npc, dt, period);
  }
}

const FADE_SPEED = 1.5; // 淡入淡出速率（透明度/秒）

function updateNpc(npc, dt, period) {
  const arrived = Math.hypot(npc.x - npc.targetX, npc.y - npc.targetY) < 2;
  if (period === "night" && npc.night) {
    // 夜晚：目标固定为住所位置，走回后淡出消失
    npc.targetX = npc.night.x;
    npc.targetY = npc.night.y;
    if (arrived) {
      npc.alpha = Math.max(0, npc.alpha - FADE_SPEED * dt);
      npc.moving = false;
      return;
    }
  } else if (period === "day") {
    npc.alpha = Math.min(1, npc.alpha + FADE_SPEED * dt); // 白天淡入
    if (npc.day && arrived) {
      npc.waitT -= dt;
      if (npc.waitT <= 0) pickWanderTarget(npc);
    }
  }

  const dx = npc.targetX - npc.x;
  const dy = npc.targetY - npc.y;
  const dist = Math.hypot(dx, dy);
  if (dist > 2) {
    const step = Math.min(NPC_SPEED * dt, dist);
    npc.x += (dx / dist) * step;
    npc.y += (dy / dist) * step;
    npc.moving = true;
    npc.animT += dt * 9;
    npc.facing = Math.abs(dx) > Math.abs(dy)
      ? (dx > 0 ? "right" : "left")
      : (dy > 0 ? "down" : "up");
  } else {
    npc.moving = false;
  }
}

// 白天目标选择：有 roam 点则往返巡逻，否则在日程点附近小范围随机踱步
// （避开不可通行格与建筑空气墙）
function pickWanderTarget(npc) {
  const day = npc.day;
  if (day.roam && day.roam.length > 1) {
    npc.roamIndex = (npc.roamIndex + 1) % day.roam.length;
    npc.targetX = day.roam[npc.roamIndex].x;
    npc.targetY = day.roam[npc.roamIndex].y;
    npc.waitT = 1.5 + Math.random() * 2;
    return;
  }
  const radius = day.wander_radius || 48;
  const mapName = day.map || npc.map;
  for (let tries = 0; tries < 6; tries++) {
    const ang = Math.random() * Math.PI * 2;
    const d = 12 + Math.random() * Math.max(radius - 12, 8);
    const tx = day.x + Math.cos(ang) * d;
    const ty = day.y + Math.sin(ang) * d;
    const col = Math.floor(tx / TILE);
    const row = Math.floor(ty / TILE);
    if (!isSolid(tileAt(getMap(mapName), col, row)) && !pointInBuilding(mapName, tx, ty)) {
      npc.targetX = tx;
      npc.targetY = ty;
      break;
    }
  }
  npc.waitT = 1 + Math.random() * 2.5;
}
