// touch.js — playing on a phone or tablet.
//
// On a touch screen (or with ?touch=1; ?touch=0 turns it off) the page gets the
// class "touch" and an overlay of controls:
//
//   left thumb   a stick that appears where you put it down: walk / drive
//                (pushed right out: sprint, on foot)
//   right thumb  drag anywhere to look round; buttons by the thumb: the tool in
//                your hand (shoot / web / punch — drag while holding it to aim),
//                jump (brake in a car), use (E: the prompt's key), aim / zip /
//                block, switch tool, and small ones up top for the map, the
//                first-person view and the sound
//   anywhere     a key shown on screen (<kbd>E</kbd> Take the car, <kbd>C</kbd>
//                continue, <kbd>1</kbd> a choice ...) can be tapped: it presses
//                that key
//
// The stick and the buttons press the same keys the keyboard does (as key
// events), so everything reacts to them as it does to the keys. Only looking,
// the tool and aiming, which are the mouse's, go through main.js (api).

const Q = location.search;
export const TOUCH = /[?&]touch=0\b/.test(Q)
  ? false
  : /[?&]touch(=1)?(&|$)/.test(Q) || (matchMedia("(pointer: coarse)").matches && navigator.maxTouchPoints > 0);
if (TOUCH) document.documentElement.classList.add("touch");

// ---------------------------------------------------------------- keys
const held = new Set();
function key(code, on) {
  if (on === held.has(code)) return;
  if (on) held.add(code);
  else held.delete(code);
  window.dispatchEvent(new KeyboardEvent(on ? "keydown" : "keyup", { code, key: code, bubbles: true, cancelable: true }));
}
function tapKey(code) {
  key(code, true);
  setTimeout(() => key(code, false), 70);
}
// a key as it's written on screen → its code
function codeOf(label) {
  const t = (label || "").trim();
  if (/^[A-Za-z]$/.test(t)) return "Key" + t.toUpperCase();
  if (/^[0-9]$/.test(t)) return "Digit" + t;
  return { Space: "Space", Esc: "Escape", Enter: "Enter", Tab: "Tab", Shift: "ShiftLeft" }[t] || null;
}

// ---------------------------------------------------------------- the overlay
const CSS = `
html.touch, html.touch body { overscroll-behavior: none; -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; -webkit-tap-highlight-color: transparent; }
html.touch { --hudZ: 1; }
/* the panels and text on screen, scaled to the screen (not the markers that
   sit on things in the world: they're placed in screen pixels) */
html.touch :is(#title, #cashHud, #minimap, #navChip, #location, #clock, #prompt, #speed, #district, #controls,
  #missionHud, #missionBanner, #missionSubs, #missionChoice, #missionPhone, #missionTimer,
  #chrUI, #chrTalk, #meleeHud, #wanted, #bossBar) { zoom: var(--hudZ); }
html.touch #hint, html.touch #clickToPlay, html.touch #weapon { display: none !important; }
html.touch #minimap { top: 110px; bottom: auto; width: 190px; height: 190px; pointer-events: auto; }
html.touch #navChip { top: 110px; bottom: auto; left: 236px; }
html.touch #location { top: 410px; }
html.touch #speed { right: auto; left: 50%; transform: translateX(-50%); bottom: 130px; }
html.touch #prompt { bottom: 46px; pointer-events: auto; font-size: 22px; padding: 12px 22px; }
/* keys written on screen can be tapped */
html.touch kbd, html.touch #missionSubs, html.touch #missionChoice .o, html.touch #chrTalk li, html.touch #chrTalk .ft { pointer-events: auto; }
html.touch #missionChoice .o, html.touch #chrTalk li { padding-top: 6px; padding-bottom: 6px; }

#touchUI { position: fixed; inset: 0; z-index: 6; pointer-events: none; display: none; }
html.touch.playing #touchUI { display: block; }
#touchUI .tb { position: absolute; display: flex; align-items: center; justify-content: center; border-radius: 50%;
  background: rgba(20, 22, 26, .42); border: 2px solid rgba(255, 255, 255, .55); color: #fff; font: 700 15px/1.1 "Segoe UI", system-ui, sans-serif;
  text-align: center; text-shadow: 0 1px 2px rgba(0, 0, 0, .6); box-sizing: border-box; touch-action: none; pointer-events: auto; }
#touchUI .tb.on { background: rgba(255, 255, 255, .38); }
#touchUI .tb.lit { border-color: #ffd24a; box-shadow: 0 0 12px rgba(255, 210, 74, .7); }
#touchUI .tb.hide { display: none; }
#touchUI .sm { width: 42px; height: 42px; font-size: 17px; top: calc(var(--hudZ) * 316px); }
#tStick { position: absolute; width: 132px; height: 132px; margin: -66px 0 0 -66px; border-radius: 50%; display: none;
  background: rgba(20, 22, 26, .25); border: 2px solid rgba(255, 255, 255, .45); pointer-events: none; }
#tStick i { position: absolute; left: 50%; top: 50%; width: 56px; height: 56px; margin: -28px 0 0 -28px; border-radius: 50%;
  background: rgba(255, 255, 255, .55); }
#tStick.run { border-color: #ffd24a; }
#turnPhone { position: fixed; inset: 0; z-index: 90; display: none; flex-direction: column; align-items: center; justify-content: center; gap: 18px;
  background: #10141c; color: #fff; font: 600 20px/1.4 "Segoe UI", system-ui, sans-serif; text-align: center; padding: 30px; }
#turnPhone b { font-size: 56px; }
#turnPhone button { font: 600 16px "Segoe UI", system-ui, sans-serif; padding: 10px 18px; border-radius: 8px; border: 1px solid #fff6; background: #ffffff1a; color: #fff; }
html.touch.portrait:not(.portraitOk) #turnPhone { display: flex; }
`;

// where each button sits: [id, label, right, bottom, size] (CSS px from the
// bottom-right corner, inside the safe area), and the small row under the map
const BIG = [
  ["fire", "Shoot", 26, 44, 92],
  ["jump", "Jump", 136, 22, 70],
  ["use", "E", 34, 156, 64],
  ["alt", "Aim", 128, 108, 62],
  ["tool", "⇄", 210, 30, 52],
];
const SMALL = [
  ["map", "🗺", "KeyM"],
  ["view", "👁", "KeyV"],
  ["sound", "🔊", "KeyK"],
  ["time", "☾", "KeyN"],
];

let api = null, ui = null, stickEl = null, btn = {};
// (main.js answers once it's all set up: until then, nothing is "playing")
const IDLE = { playing: false, veh: null, weapon: "gun", aiming: false };
function mode() {
  try {
    return api.mode();
  } catch {
    return IDLE;
  }
}
export function initTouch(a) {
  if (!TOUCH) return;
  api = a;
  const st = document.createElement("style");
  st.textContent = CSS;
  document.head.appendChild(st);
  ui = document.createElement("div");
  ui.id = "touchUI";
  document.body.appendChild(ui);
  stickEl = document.createElement("div");
  stickEl.id = "tStick";
  stickEl.appendChild(document.createElement("i"));
  ui.appendChild(stickEl);
  for (const [id, label, r, b, s] of BIG) {
    const el = document.createElement("div");
    el.className = "tb";
    el.textContent = label;
    Object.assign(el.style, { width: s + "px", height: s + "px", right: `calc(${r}px + env(safe-area-inset-right))`, bottom: `calc(${b}px + env(safe-area-inset-bottom))` });
    ui.appendChild(el);
    btn[id] = el;
  }
  SMALL.forEach(([id, label], i) => {
    const el = document.createElement("div");
    el.className = "tb sm";
    el.textContent = label;
    Object.assign(el.style, { left: `calc(${16 + i * 50}px + env(safe-area-inset-left))` });
    ui.appendChild(el);
    btn[id] = el;
  });
  const turn = document.createElement("div");
  turn.id = "turnPhone";
  turn.innerHTML = `<b>⟳</b><div>Turn your phone sideways to play</div><button>Play upright anyway</button>`;
  turn.querySelector("button").onclick = () => document.documentElement.classList.add("portraitOk");
  document.body.appendChild(turn);

  // the buttons, and the 3D view (fingers there steer and look; the text on
  // screen that can be tapped sits over it and takes its own taps)
  ui.addEventListener("pointerdown", down, { passive: false });
  document.getElementById("renderCanvas").addEventListener("pointerdown", down, { passive: false });
  window.addEventListener("pointermove", move, { passive: false });
  window.addEventListener("pointerup", up);
  window.addEventListener("pointercancel", up);
  // taps on keys written on screen (and on the map in the corner)
  document.addEventListener("click", onTapKey, true);
  window.addEventListener("resize", fit);
  fit();
  // the first touch: whole screen, sideways if the phone lets us
  const once = () => {
    window.removeEventListener("pointerdown", once, true);
    const d = document.documentElement;
    if (!document.fullscreenElement && d.requestFullscreen) d.requestFullscreen({ navigationUI: "hide" }).catch(() => {});
    if (screen.orientation && screen.orientation.lock) screen.orientation.lock("landscape").catch(() => {});
  };
  window.addEventListener("pointerdown", once, true);
  tick();
}
// the on-screen text is scaled with the screen: as on a laptop at 760 px tall
function fit() {
  const h = Math.min(innerHeight, innerWidth * 0.75);
  document.documentElement.style.setProperty("--hudZ", Math.max(0.42, Math.min(1, h / 760)).toFixed(3));
  document.documentElement.classList.toggle("portrait", innerHeight > innerWidth * 1.05);
}

// ---------------------------------------------------------------- pointers
// what each finger is doing: { kind: "stick" | "look" | button id, x, y, ... }
const fingers = new Map();
const STICK_R = 54;
const stick = { id: null, x0: 0, y0: 0, x: 0, y: 0 };
function down(e) {
  if ((e.pointerType === "mouse" && !/[?&]touch/.test(Q)) || !mode().playing) return;
  e.preventDefault();
  api.unlock();
  const t = e.target.closest ? e.target.closest(".tb") : null;
  const id = t && Object.keys(btn).find((k) => btn[k] === t);
  if (id) {
    fingers.set(e.pointerId, { kind: id, x: e.clientX, y: e.clientY });
    press(id, true);
    return;
  }
  // left part of the screen: the stick; the rest: looking round
  if (e.clientX < innerWidth * 0.42 && stick.id === null) {
    stick.id = e.pointerId;
    stick.x0 = stick.x = e.clientX;
    stick.y0 = stick.y = e.clientY;
    stickEl.style.display = "block";
    stickEl.style.left = e.clientX + "px";
    stickEl.style.top = e.clientY + "px";
    fingers.set(e.pointerId, { kind: "stick" });
    steer();
    return;
  }
  fingers.set(e.pointerId, { kind: "look", x: e.clientX, y: e.clientY });
}
function move(e) {
  const f = fingers.get(e.pointerId);
  if (!f) return;
  e.preventDefault();
  if (f.kind === "stick") {
    stick.x = e.clientX;
    stick.y = e.clientY;
    steer();
    return;
  }
  // looking (and aiming while a finger holds the tool button)
  if (f.kind === "look" || f.kind === "fire") {
    api.look(e.clientX - f.x, e.clientY - f.y);
    f.x = e.clientX;
    f.y = e.clientY;
  }
}
function up(e) {
  const f = fingers.get(e.pointerId);
  if (!f) return;
  fingers.delete(e.pointerId);
  if (f.kind === "stick") {
    stick.id = null;
    stickEl.style.display = "none";
    stick.x = stick.x0;
    stick.y = stick.y0;
    steer();
  } else if (f.kind !== "look") press(f.kind, false);
}
// The stick → W A S D (and Shift pushed right out, on foot). Within 25° of
// straight ahead it's W alone; between, two keys at once, as on a keyboard.
function steer() {
  let dx = (stick.x - stick.x0) / STICK_R, dy = (stick.y - stick.y0) / STICK_R;
  const m = Math.hypot(dx, dy);
  if (m > 1) { dx /= m; dy /= m; }
  const knob = stickEl.firstChild;
  knob.style.transform = `translate(${dx * STICK_R}px, ${dy * STICK_R}px)`;
  const on = m > 0.28, nx = m ? dx / Math.max(m, 1e-6) : 0, ny = m ? dy / Math.max(m, 1e-6) : 0;
  key("KeyW", on && ny < -0.42);
  key("KeyS", on && ny > 0.42);
  key("KeyA", on && nx < -0.42);
  key("KeyD", on && nx > 0.42);
  const run = on && m > 1.25 && !mode().veh;     // (dragged well past the rim)
  key("ShiftLeft", run);
  stickEl.classList.toggle("run", run);
}
function press(id, on) {
  const el = btn[id];
  if (el) el.classList.toggle("on", on);
  switch (id) {
    case "fire": api.fire(on); break;
    case "alt": api.alt(on); break;
    case "jump": key("Space", on); break;
    case "use": if (on) tapKey(useKey()); break;
    case "tool": if (on) tapKey("KeyF"); break;
    default: {
      const s = SMALL.find((x) => x[0] === id);
      if (s && on) tapKey(s[2]);
    }
  }
}
// "use" presses the key the prompt asks for (E, or T to talk ...)
const promptEl = document.getElementById("prompt");
function useKey() {
  if (promptEl && promptEl.offsetParent !== null) {
    for (const k of promptEl.querySelectorAll("kbd")) {
      const c = codeOf(k.textContent);
      if (c && !/^Key[WASD]$|^Space$|^ShiftLeft$/.test(c)) return c;
    }
  }
  return "KeyE";
}
// a tap on a key written on screen (or on a row that starts with one: a
// choice, a line of the conversation) presses it; the corner map opens the map
function onTapKey(e) {
  if (!TOUCH || !document.documentElement.classList.contains("touch")) return;
  if (e.target && e.target.id === "minimap") { tapKey("KeyM"); return; }
  let t = e.target, code = null;
  for (let i = 0; t && t !== document.body && i < 5; i++, t = t.parentElement) {
    const k = t.tagName === "KBD" ? t : t.querySelector && t.querySelector(":scope > kbd, :scope > .k > kbd");
    if (k) { code = codeOf(k.textContent); if (code) break; }
  }
  if (!code) return;
  if (code === "Escape" || code === "Tab") return void tapKey(code);
  tapKey(code);
  e.preventDefault();
  e.stopPropagation();
}

// ---------------------------------------------------------------- labels
// A few times a second: the buttons say what they'll do now.
function tick() {
  setTimeout(tick, 200);
  const m = mode();
  document.documentElement.classList.toggle("playing", m.playing);
  if (!m.playing) {
    // (a menu, the big map, a loading screen: let go of everything)
    for (const [id, f] of fingers) if (f.kind !== "look" && f.kind !== "stick") press(f.kind, false);
    fingers.clear();
    stick.id = null;
    stickEl.style.display = "none";
    for (const c of [...held]) key(c, false);
    return;
  }
  const veh = m.veh, wheels = veh === "car" || veh === "bike" || veh === "boat" || veh === "train";
  label("fire", veh ? (veh === "dragon" ? "Fire" : "") : { gun: "Shoot", web: "Web", fists: "Punch", sword: "Strike" }[m.weapon] || "Use");
  label("alt", veh ? "" : { gun: m.aiming ? "Aim ✓" : "Aim", web: "Zip", fists: "Block", sword: "Block" }[m.weapon] || "");
  label("tool", veh ? "" : "⇄");
  label("jump", wheels ? "Brake" : veh === "plane" ? "" : veh ? "Up" : "Jump");
  const k = useKey();
  label("use", k === "KeyE" ? (veh ? "Exit" : "E") : k.replace(/^Key|^Digit/, ""));
  btn.use.classList.toggle("lit", !!(promptEl && promptEl.offsetParent !== null));
}
function label(id, text) {
  const el = btn[id];
  el.classList.toggle("hide", !text);
  if (text && el.textContent !== text) el.textContent = text;
}
