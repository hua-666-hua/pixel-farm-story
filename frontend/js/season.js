// ===== 四季氛围（任务三，纯展示层）：由天数推导季节，不改任何玩法规则 =====
// 28 天 = 一年，每 7 天一季：春 1-7 / 夏 8-14 / 秋 15-21 / 冬 22-28，第 29 天回春；
// 天数持续累计（取模推导），存档不新增字段，旧存档天然兼容。
// 作物不设季节限制、不枯死、商店不调整——季节只影响氛围展示与 NPC 聊天语境。

const FALLBACK_CFG = { cycle_days: 28, days_per_season: 7, names: ["春", "夏", "秋", "冬"] };

// 天数 → 季节下标（0 春 / 1 夏 / 2 秋 / 3 冬）；day 从 1 开始
export function seasonIndex(day, seasonCfg = FALLBACK_CFG) {
  const per = seasonCfg.days_per_season || 7;
  return Math.floor((Math.max(day, 1) - 1) / per) % 4;
}

export function seasonName(day, seasonCfg = FALLBACK_CFG) {
  const names = seasonCfg.names || FALLBACK_CFG.names;
  return names[seasonIndex(day, seasonCfg)] || "春";
}

// 模块内当前季节状态（HUD / 昼夜转盘 / 渲染色罩共用）
const current = { day: 1, index: 0, name: "春" };

// main.js 在存档应用 / 过天时调用：更新当前季节
export function updateSeason(day, seasonCfg) {
  current.day = Math.max(day, 1);
  current.index = seasonIndex(current.day, seasonCfg);
  current.name = (seasonCfg && seasonCfg.names || FALLBACK_CFG.names)[current.index] || "春";
}

export function currentSeason() {
  return { ...current };
}
