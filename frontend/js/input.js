// ===== 输入：移动用持续按下状态；E 等交互键用一次性按下事件（长按不重复触发）=====
const down = new Set();     // 当前按住的键
const pressed = new Set();  // 本次按下事件（消费型，读一次即清除）

const MOVE_KEYS = new Set([
  "KeyW", "KeyA", "KeyS", "KeyD",
  "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight",
]);

// 输入框聚焦时完全放行：不 preventDefault、不写入游戏输入状态
function isTyping() {
  const el = document.activeElement;
  return !!(el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA"
    || el.isContentEditable));
}

export function initInput() {
  window.addEventListener("keydown", (e) => {
    if (isTyping()) return;
    if (MOVE_KEYS.has(e.code) || e.code === "KeyE") e.preventDefault();
    if (!down.has(e.code)) pressed.add(e.code); // e.repeat 不加入
    down.add(e.code);
  });
  window.addEventListener("keyup", (e) => {
    if (isTyping()) return;
    down.delete(e.code);
  });
  window.addEventListener("blur", () => down.clear());
}

export function isDown(code) {
  return down.has(code);
}

// 消费一次性按键：存在则清除并返回 true
export function consumePressed(code) {
  if (pressed.has(code)) {
    pressed.delete(code);
    return true;
  }
  return false;
}

// 清空一次性按键（模态打开期间丢弃积压按键，防止关闭后误触发）
export function clearPressed() {
  pressed.clear();
}

// 位移向量（WASD/方向键等价）
export function moveAxis() {
  let dx = 0;
  let dy = 0;
  if (isDown("KeyA") || isDown("ArrowLeft")) dx -= 1;
  if (isDown("KeyD") || isDown("ArrowRight")) dx += 1;
  if (isDown("KeyW") || isDown("ArrowUp")) dy -= 1;
  if (isDown("KeyS") || isDown("ArrowDown")) dy += 1;
  return { dx, dy };
}
