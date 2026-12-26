// touch.js — playing on a phone or tablet.
//
// On a touch screen (or with ?touch=1; ?touch=0 turns it off) the page gets the
// class "touch" and an overlay of controls:
//
//   left thumb   a stick that appears where you put it down: walk / drive / fly
//                (pushed right out: sprint, on foot; in a plane it's the
//                yoke: pull down to lift the nose, sideways to bank)
//   right thumb  drag anywhere to look round; buttons by the thumb that change
//                with what you're doing (on foot: the tool in your hand, aim /
//                zip / block, jump, use, switch tool; in a car: boost, horn,
//                brake; in a plane: thrust + / −, brake, boost; on a horse,
//                broom or dragon, in the water: what those need), and small
//                ones up top: the map, the first-person view, the sound, the
//                time of day, and ⋯ for the rest (fight style, storm, the
//                controls, the frame rate)
//   anywhere     a key shown on screen (<kbd>E</kbd> Take the car, <kbd>C</kbd>
//                continue, <kbd>1</kbd> a choice ...) can be tapped: it presses
//                that key. Keys that have a button here are written as that
//                button ("Space" → "Jump", "Shift" → "Boost", ...)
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
// A key can be held by more than one thing at once (the stick and a button
// both on Shift): it's let go when the last of them lets go.
const owners = new Map();
function hold(who, code, on) {
  let s = owners.get(code);
  if (!s) owners.set(code, (s = new Set()));
  if (on) s.add(who);
  else s.delete(who);
  key(code, s.size > 0);
}
function letGoAll() {
  owners.clear();
  for (const c of [...held]) key(c, false);
}
// a key as it's written on screen → its code
function codeOf(label) {
  const t = (label || "").trim();
  if (/^[A-Za-z]$/.test(t)) return "Key" + t.toUpperCase();
  if (/^[0-9]$/.test(t)) return "Digit" + t;
  return { Space: "Space", Esc: "Escape", Enter: "Enter", Tab: "Tab", Shift: "ShiftLeft" }[t] || null;
}
// (a key written on screen that we've relabelled keeps its code in data-k)
const kbdCode = (k) => (k.dataset.k !== undefined ? k.dataset.k || null : codeOf(k.textContent));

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
/* a key written as the button that presses it */
html.touch kbd.tk { font-family: "Segoe UI", system-ui, sans-serif; font-weight: 700; padding-left: 7px; padding-right: 7px; border-radius: 999px; }
html.touch kbd.tk + kbd.tk { margin-left: 4px; }

/* (over the mission card and the other corner panels â€” a short screen puts
   them under the thumb buttons â€” but under conversations, choices and menus) */
#touchUI { position: fixed; inset: 0; z-index: 21; pointer-events: none; display: none; }
/* a short screen (a phone with the browser's bars showing): the mission card
   keeps its title and objective, not the longer note under them */
@media (max-height: 480px) { html.touch #missionHud .md { display: none; } }
html.touch.playing #touchUI { display: block; }
#touchUI .tb { position: absolute; display: flex; align-items: center; justify-content: center; border-radius: 50%;
  background: rgba(20, 22, 26, .42); border: 2px solid rgba(255, 255, 255, .55); color: #fff; font: 700 15px/1.1 "Segoe UI", system-ui, sans-serif;
  text-align: center; text-shadow: 0 1px 2px rgba(0, 0, 0, .6); box-sizing: border-box; touch-action: none; pointer-events: auto; }
#touchUI .tb.on { background: rgba(255, 255, 255, .38); }
#touchUI .tb.lit { border-color: #ffd24a; box-shadow: 0 0 12px rgba(255, 210, 74, .7); }
#touchUI .tb.hide { display: none; }
#touchUI .tb.long { font-size: 13px; }
#touchUI .tb.gun { font-size: 12px; white-space: pre-line; line-height: 1.15; }
#touchUI .sm { width: 42px; height: 42px; font-size: 17px; top: calc(var(--hudZ) * 316px); }
#tStick { position: absolute; width: 132px; height: 132px; margin: -66px 0 0 -66px; border-radius: 50%; display: none;
  background: rgba(20, 22, 26, .25); border: 2px solid rgba(255, 255, 255, .45); pointer-events: none; }
#tStick i { position: absolute; left: 50%; top: 50%; width: 56px; height: 56px; margin: -28px 0 0 -28px; border-radius: 50%;
  background: rgba(255, 255, 255, .55); }
#tStick.run { border-color: #ffd24a; }
#tStick.yoke::before, #tStick.yoke::after { position: absolute; left: 0; right: 0; text-align: center; color: #fff; opacity: .75;
  font: 700 11px "Segoe UI", system-ui, sans-serif; text-shadow: 0 1px 2px #000; }
#tStick.yoke::before { content: "nose down"; top: -18px; }
#tStick.yoke::after { content: "nose up"; bottom: -18px; }
#tMenu { position: absolute; top: calc(var(--hudZ) * 316px + 50px); left: calc(16px + env(safe-area-inset-left)); display: none; flex-direction: column;
  min-width: 210px; padding: 6px; border-radius: 12px; background: rgba(16, 18, 22, .88); border: 1px solid rgba(255, 255, 255, .25); pointer-events: auto; }
#tMenu.show { display: flex; }
#tMenu button { all: unset; display: flex; justify-content: space-between; gap: 14px; padding: 11px 12px; border-radius: 8px; color: #fff;
  font: 600 15px "Segoe UI", system-ui, sans-serif; }
#tMenu button:active { background: rgba(255, 255, 255, .16); }
#tMenu button small { opacity: .6; font-weight: 500; }
#tHelp { position: fixed; inset: 0; z-index: 40; display: none; align-items: center; justify-content: center; background: rgba(4, 6, 10, .6);
  padding: max(10px, env(safe-area-inset-top)) max(10px, env(safe-area-inset-right)) max(10px, env(safe-area-inset-bottom)) max(10px, env(safe-area-inset-left)); }
#tHelp.show { display: flex; }
#tHelp .p { width: min(760px, 100%); max-height: 100%; overflow: auto; box-sizing: border-box; padding: 14px 18px 16px; border-radius: 14px;
  background: #14171d; border: 1px solid #ffffff2e; color: #e9edf3; font: 14px/1.4 "Segoe UI", system-ui, sans-serif; -webkit-overflow-scrolling: touch; }
#tHelp h2 { margin: 0 0 8px; font-size: 18px; display: flex; justify-content: space-between; align-items: center; }
#tHelp h2 button { all: unset; padding: 4px 12px; border-radius: 8px; background: #ffffff1f; font-size: 15px; }
#tHelp .g { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 8px 18px; }
#tHelp h3 { margin: 4px 0 2px; font-size: 13px; letter-spacing: 1px; text-transform: uppercase; color: #ffd24a; }
#tHelp p { margin: 0; color: #c5ccd6; }
#tHelp b { color: #fff; }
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
  ["gun", "Pistol", 206, 100, 56],
];
const SMALL = [
  ["map", "🗺", "tap:KeyM"],
  ["view", "👁", "tap:KeyV"],
  ["sound", "🔊", "tap:KeyK"],
  ["time", "☾", "tap:KeyN"],
  ["more", "⋯", "menu"],
];
// the ⋯ menu: [label, note, what]
const MENU = [
  ["Fight style", "fists", "tap:KeyG"],
  ["Reload", "gun", "tap:KeyR"],
  ["Storm", "in the Isles", "tap:KeyO"],
  ["Controls", "", "help"],
  ["Frame rate", "", "tap:F3"],
];

// What the four thumb buttons do now: [label, what] or null (hidden). "what"
// is a key held while the finger is down, "tap:<key>" a key pressed once, or
// "fire" / "alt" (main.js's left and right mouse buttons).
function acts(m) {
  const v = m.veh;
  if (v === "car" || v === "bike" || v === "boat")
    return { fire: ["Boost", "ShiftLeft"], alt: ["Horn", "KeyH"], jump: ["Brake", "Space"], tool: null };
  if (v === "plane") return { fire: ["Thrust +", "KeyW"], alt: ["Thrust −", "KeyS"], jump: ["Brake", "Space"], tool: m.jet ? ["Boost", "ShiftLeft"] : null };
  if (v === "horse") return { fire: ["Gallop", "ShiftLeft"], alt: ["Neigh", "KeyH"], jump: ["Jump", "Space"], tool: null };
  if (v === "broom") return { fire: null, alt: ["Down", "KeyC"], jump: ["Up", "Space"], tool: null };
  if (v === "dragon") return { fire: ["Fire", "fire"], alt: ["Down", "KeyC"], jump: ["Up", "Space"], tool: ["Roar", "KeyR"] };
  if (v === "train") return { fire: null, alt: null, jump: null, tool: null };
  if (v) return { fire: null, alt: null, jump: ["Up", "Space"], tool: null };
  if (m.swim === "dive") return { fire: ["Fast", "ShiftLeft"], alt: ["Down", "KeyC"], jump: ["Up", "Space"], tool: null };
  if (m.swim) return { fire: null, alt: null, jump: [m.swim === "deep" ? "Dive" : "Climb", "Space"], tool: null };
  return {
    fire: [{ gun: "Shoot", web: "Web", fists: "Punch", sword: "Strike" }[m.weapon] || "Use", "fire"],
    alt: { gun: [m.aiming ? "Aim ✓" : "Aim", "alt"], web: ["Zip", "alt"], fists: ["Block", "alt"], sword: ["Block", "alt"] }[m.weapon] || null,
    jump: ["Jump", "Space"],
    tool: ["⇄", "tap:KeyF"],
  };
}

let api = null, ui = null, stickEl = null, menuEl = null, helpEl = null, btn = {};
// (main.js answers once it's all set up: until then, nothing is "playing")
const IDLE = { playing: false, veh: null, weapon: "gun", aiming: false, swim: null, jet: false };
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
    el.className = id === "gun" ? "tb gun" : "tb";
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
  menuEl = document.createElement("div");
  menuEl.id = "tMenu";
  for (const [label, note, what] of MENU) {
    const b = document.createElement("button");
    b.type = "button";
    b.innerHTML = `<span>${label}</span><small>${note}</small>`;
    b.onclick = () => {
      menu(false);
      if (what === "help") help(true);
      else tapKey(what.slice(4));
    };
    menuEl.appendChild(b);
  }
  ui.appendChild(menuEl);
  helpEl = document.createElement("div");
  helpEl.id = "tHelp";
  helpEl.innerHTML = HELP;
  helpEl.onclick = (e) => {
    if (e.target === helpEl || e.target.closest("h2 button")) help(false);
  };
  document.body.appendChild(helpEl);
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
function menu(on) {
  menuEl.classList.toggle("show", on);
  btn.more.classList.toggle("on", on);
}
function help(on) {
  helpEl.classList.toggle("show", on);
  if (on) letGoAll();
}

// ---------------------------------------------------------------- pointers
// what each finger is doing: { kind: "stick" | "look" | button id, act, x, y }
const fingers = new Map();
const STICK_R = 54;
const stick = { id: null, x0: 0, y0: 0, x: 0, y: 0 };
function down(e) {
  if ((e.pointerType === "mouse" && !/[?&]touch/.test(Q)) || !mode().playing) return;
  // (the ⋯ menu takes its own taps)
  if (e.target.closest && e.target.closest("#tMenu")) return;
  e.preventDefault();
  api.unlock();
  const t = e.target.closest ? e.target.closest(".tb") : null;
  const id = t && Object.keys(btn).find((k) => btn[k] === t);
  if (id !== "more" && menuEl.classList.contains("show")) menu(false);
  if (id) {
    const f = { kind: id, act: actOf(id), x: e.clientX, y: e.clientY };
    fingers.set(e.pointerId, f);
    press(id, true, f.act, e.pointerId);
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
  // looking (and aiming while a finger holds the tool or aim button)
  if (f.kind === "look" || f.act === "fire" || f.act === "alt") {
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
  } else if (f.kind !== "look") press(f.kind, false, f.act, e.pointerId);
}
// The stick → W A S D (and Shift pushed right out, on foot). Within 25° of
// straight ahead it's W alone; between, two keys at once, as on a keyboard.
// In a plane it's the yoke: up and down are the nose (↓ / ↑: pulled back, the
// nose comes up), sideways A / D banks, and the throttle is on the buttons.
const STICK_KEYS = ["KeyW", "KeyS", "KeyA", "KeyD", "ArrowUp", "ArrowDown", "ShiftLeft"];
function steer() {
  let dx = (stick.x - stick.x0) / STICK_R, dy = (stick.y - stick.y0) / STICK_R;
  const m = Math.hypot(dx, dy);
  if (m > 1) { dx /= m; dy /= m; }
  const knob = stickEl.firstChild;
  knob.style.transform = `translate(${dx * STICK_R}px, ${dy * STICK_R}px)`;
  const on = m > 0.28, nx = m ? dx / Math.max(m, 1e-6) : 0, ny = m ? dy / Math.max(m, 1e-6) : 0;
  const veh = mode().veh, plane = veh === "plane";
  const want = new Set();
  if (on) {
    if (ny < -0.42) want.add(plane ? "ArrowDown" : "KeyW");
    if (ny > 0.42) want.add(plane ? "ArrowUp" : "KeyS");
    if (nx < -0.42) want.add("KeyA");
    if (nx > 0.42) want.add("KeyD");
  }
  const run = on && m > 1.25 && !veh;     // (dragged well past the rim)
  if (run) want.add("ShiftLeft");
  for (const c of STICK_KEYS) hold("stick", c, want.has(c));
  stickEl.classList.toggle("run", run);
  stickEl.classList.toggle("yoke", plane);
}
// what a button does at the moment it's pressed (kept with the finger, so
// letting go undoes the same thing even if the buttons changed meanwhile)
function actOf(id) {
  if (id === "use") return "use";
  if (id === "gun") return "tap:KeyG";
  const s = SMALL.find((x) => x[0] === id);
  if (s) return s[2];
  const a = acts(mode())[id];
  return a ? a[1] : null;
}
function press(id, on, act, who) {
  const el = btn[id];
  if (el && id !== "more") el.classList.toggle("on", on);
  if (!act) return;
  if (act === "fire") api.fire(on);
  else if (act === "alt") api.alt(on);
  else if (act === "use") { if (on) tapKey(useKey()); }
  else if (act === "menu") { if (on) menu(!menuEl.classList.contains("show")); }
  else if (act.startsWith("tap:")) { if (on) tapKey(act.slice(4)); }
  else hold(who, act, on);
}
// "use" presses the key the prompt asks for (E, or T to talk ...)
const promptEl = document.getElementById("prompt");
function useKey() {
  if (promptEl && promptEl.offsetParent !== null) {
    for (const k of promptEl.querySelectorAll("kbd")) {
      const c = kbdCode(k);
      if (c && !/^Key[WASDHC]$|^Space$|^ShiftLeft$|^Arrow/.test(c)) return c;
    }
  }
  return "KeyE";
}
// What the prompt says that key does, in a word or two ("Drive car" â†’ "Drive",
// "Get out" â†’ "Get out"), for the button: null if there's nothing short to say.
const TWO = /^(get|go|jump|step|climb)$/i;
function useWord(code) {
  if (!promptEl || promptEl.offsetParent === null) return null;
  const k = [...promptEl.querySelectorAll("kbd")].find((k) => kbdCode(k) === code);
  if (!k) return null;
  let s = "";
  for (let n = k.nextSibling; n && s.length < 40; n = n.nextSibling) {
    if (n.nodeName === "KBD") break;
    s += n.textContent;
  }
  const w = s.split(/[Â·,(]/)[0].trim().split(/\s+/).filter(Boolean);
  if (!w.length) return null;
  let t = TWO.test(w[0]) && w[1] && w[1].length <= 4 ? w[0] + " " + w[1] : w[0];
  t = t.charAt(0).toUpperCase() + t.slice(1);
  return t.length <= 8 ? t : null;
}
// a tap on a key written on screen (or on a row that starts with one: a
// choice, a line of the conversation) presses it; the corner map opens the map
function onTapKey(e) {
  if (!TOUCH || !document.documentElement.classList.contains("touch")) return;
  if (e.target && e.target.id === "minimap") { tapKey("KeyM"); return; }
  let t = e.target, code = null;
  for (let i = 0; t && t !== document.body && i < 5; i++, t = t.parentElement) {
    const k = t.tagName === "KBD" ? t : t.querySelector && t.querySelector(":scope > kbd, :scope > .k > kbd");
    if (k) { code = kbdCode(k); if (code) break; }
  }
  if (!code) return;
  if (code === "Tab") return void help(true);
  if (code === "Escape") return void tapKey(code);
  tapKey(code);
  e.preventDefault();
  e.stopPropagation();
}

// ---------------------------------------------------------------- labels
// A few times a second: the buttons say what they'll do now.
let lastVeh = null;
function tick() {
  setTimeout(tick, 200);
  const m = mode();
  document.documentElement.classList.toggle("playing", m.playing);
  watchTips();
  if (!m.playing) {
    // (a menu, the big map, a loading screen: let go of everything)
    for (const [pid, f] of fingers) if (f.kind !== "look" && f.kind !== "stick") press(f.kind, false, f.act, pid);
    fingers.clear();
    stick.id = null;
    stickEl.style.display = "none";
    letGoAll();
    menu(false);
    return;
  }
  // (got in or out with a thumb on the stick: it means other keys now)
  if (m.veh !== lastVeh) {
    lastVeh = m.veh;
    if (stick.id !== null) steer();
  }
  const a = acts(m);
  for (const id of ["fire", "alt", "jump", "tool"]) label(id, a[id] ? a[id][0] : "");
  const k = useKey();
  label("use", useWord(k) || (k === "KeyE" ? (m.veh ? "Exit" : "E") : k.replace(/^Key|^Digit/, "")));
  // the gun in your hand, and what's left in it (tap: the next gun)
  label("gun", m.gun && !m.veh && !m.swim && m.weapon === "gun" ? `${m.gun}\n${m.ammo}` : "");
  btn.use.classList.toggle("lit", !!(promptEl && promptEl.offsetParent !== null));
}
function label(id, text) {
  const el = btn[id];
  el.classList.toggle("hide", !text);
  if (text && el.textContent !== text) {
    el.textContent = text;
    el.classList.toggle("long", text.length > 6);
  }
}

// ---------------------------------------------------------------- the tips
// The game writes its tips for a keyboard ("<kbd>Space</kbd> brakes"). Here
// they're rewritten as they appear, for the buttons on screen: each key that
// has a button becomes that button's name, keys that can just be tapped (E,
// T, C, 1 …) stay, and a few words change ("press T" → "tap T").
const TIP_IDS = ["prompt", "location", "district", "missionHud", "missionBanner", "missionSubs", "missionPhone", "missionChoice", "meleeHud", "chrTalk", "bmCard", "bmList", "bossBar"];
// (main.js writes these whole each time: a tip can be swapped for one written for touch)
const WHOLE = new Set(["prompt", "location", "district"]);
const watched = new Map();
let tipObs = null;
function watchTips() {
  if (!tipObs)
    tipObs = new MutationObserver((recs) => {
      const roots = new Set();
      for (const r of recs) for (const el of watched.values()) if (el.contains(r.target)) roots.add(el);
      for (const el of roots) retip(el);
    });
  for (const id of TIP_IDS) {
    if (watched.has(id)) continue;
    const el = document.getElementById(id);
    if (!el) continue;
    watched.set(id, el);
    tipObs.observe(el, { childList: true, subtree: true, characterData: true });
    retip(el);
  }
}
const chip = (s) => `<kbd class="tk" data-k="">${s}</kbd>`;
// Tips that read better written again from scratch: [pattern, rewrite]
const REWRITE = [
  // a plane: on the ground, stopped
  [/^<kbd>E<\/kbd> Get out · <kbd>W<\/kbd> throttle up · <kbd>A<\/kbd><kbd>D<\/kbd> steer$/,
    () => `<kbd>E</kbd> Get out · hold ${chip("Thrust +")} to roll · stick ←→ steers`],
  // rolling down the runway
  [/^<kbd>A<\/kbd><kbd>D<\/kbd> steer · <kbd>↑<\/kbd> lift the nose past (\d+) km\/h · <kbd>Space<\/kbd> brakes$/,
    (_, v) => `Stick ←→ steers · past ${v} km/h pull the stick <b>down</b> to lift the nose · ${chip("Brake")}`],
  // in the air
  [/^<kbd>W<\/kbd><kbd>S<\/kbd> throttle · <kbd>↑<\/kbd><kbd>↓<\/kbd> nose up \/ down · <kbd>A<\/kbd><kbd>D<\/kbd> bank( · <kbd>Shift<\/kbd> afterburner)? · <kbd>E<\/kbd> eject$/,
    (_, jet) => `${chip("Thrust +")}${chip("Thrust −")} throttle · stick down / up: nose up / down · stick ←→ banks${jet ? ` · ${chip("Boost")} afterburner` : ""} · <kbd>E</kbd> eject`],
  // getting into a plane
  [/^([^<]*)<small><kbd>W<\/kbd>\/<kbd>S<\/kbd> throttle[\s\S]*?past (\d+) km\/h to lift off( · <kbd>Shift<\/kbd> afterburner)?<\/small>$/,
    (_, name, v, jet) => `${name}<small>${chip("Thrust +")}${chip("Thrust −")} throttle · the stick is the yoke: sideways steers, then banks; pull it <b>down</b> for nose up, push it up for nose down — full thrust down the runway, pull down past ${v} km/h to lift off${jet ? ` · ${chip("Boost")} afterburner` : ""}</small>`],
  // the dragon and the broom
  [/^THE DRAGON<small><kbd>Space<\/kbd>[\s\S]*<\/small>$/,
    () => `THE DRAGON<small>Stick to fly · drag to look round · ${chip("Up")} to flap up, ${chip("Down")} to glide down · ${chip("Fire")} · ${chip("Roar")}</small>`],
  [/^ON A BROOM<small><kbd>W<\/kbd>[\s\S]*<\/small>$/,
    () => `ON A BROOM<small>Stick ↑ faster (to 200 km/h) · stick ↓ slower · stick ←→ turn · ${chip("Up")} rise · ${chip("Down")} sink · <kbd>E</kbd> get off</small>`],
  [/^<kbd>W<\/kbd> faster · <kbd>Space<\/kbd>\/<kbd>Shift<\/kbd> up \/ down · <kbd>E<\/kbd> jump off$/,
    () => `Stick ↑ faster · ${chip("Up")} / ${chip("Down")} · <kbd>E</kbd> jump off`],
];
// plain words
const WORDS = [
  [/\b([Pp])ress(?= +(?:[A-Z]\b|$))/g, (_, p) => (p === "P" ? "Tap" : "tap")],
  [/\bright-click\b/gi, "Zip to"],
  [/\bF for web\b/g, "⇄ for web"],
  [/\bG next style\b/g, "⋯ for the next style"],
  [/\bG next gun\b/g, "the gun button for the next"],
  [/\b([Cc])lick (?=a place|anywhere|on )/g, (_, c) => (c === "C" ? "Tap " : "tap ")],
];
// a key (or keys side by side) as written → the button to press now
function keyLabel(keys, m) {
  const a = acts(m), v = m.veh, plane = v === "plane", flier = v === "broom" || v === "dragon";
  const slot = (code) => {
    for (const s of ["fire", "alt", "jump", "tool"]) if (a[s] && a[s][1] === code) return a[s][0];
    return null;
  };
  switch (keys.join("+")) {
    case "W+A+S+D": return "Stick";
    case "W+S": return plane ? "Thrust ±" : "Stick ↑↓";
    case "A+D": case "←+→": return "Stick ←→";
    case "↑+↓": return plane ? "Stick ↑↓" : flier ? "Up/Down" : "Look ↑↓";
    case "Space+Space": return "Double jump";
    case "Shift+W": return slot("ShiftLeft") || "Sprint";
  }
  if (keys.length > 1) return null;
  const k = keys[0];
  switch (k) {
    case "W": return plane ? "Thrust +" : "Stick ↑";
    case "S": return plane ? "Thrust −" : "Stick ↓";
    case "A": case "D": case "←": case "→": return "Stick ←→";
    case "↑": return plane ? "Stick ↓" : flier ? slot("Space") : "Stick ↑";
    case "↓": return plane ? "Stick ↑" : flier ? slot("KeyC") : "Stick ↓";
    case "Space": return slot("Space") || "Jump";
    case "Shift": return flier ? slot("KeyC") : slot("ShiftLeft") || (v ? null : "Sprint");
    case "Click": case "Left click": return slot("fire") || "Shoot";
    case "Right click": return slot("alt") || "Aim";
    case "C": return m.swim === "dive" || flier ? slot("KeyC") : null;
    case "H": return slot("KeyH") || "Horn";
    case "R": return v === "dragon" ? "Roar" : !v && m.weapon === "gun" ? "⋯ Reload" : "Block";
    case "Q": return "Punch";
    case "F": return "⇄";
    case "M": return "🗺 Map";
    case "V": return "👁 View";
    case "K": return "🔊 Sound";
    case "G": return !v && m.weapon === "gun" ? "Gun" : "⋯ Style";
    case "O": return "⋯ Storm";
    case "Tab": return "⋯ Controls";
    case "F3": return "⋯ Frame rate";
  }
  return null;
}
const KEY_CODE = { W: "KeyW", S: "KeyS", A: "KeyA", D: "KeyD", Space: "Space", Shift: "ShiftLeft", C: "KeyC", H: "KeyH", R: "KeyR", Q: "KeyQ",
  F: "KeyF", M: "KeyM", V: "KeyV", K: "KeyK", G: "KeyG", O: "KeyO", Tab: "Tab" };
function retip(root) {
  const m = mode();
  // (once: what's written for touch has its buttons marked .tk, and isn't written again)
  if (WHOLE.has(root.id) && !root.querySelector("kbd.tk")) {
    const h = root.innerHTML;
    for (const [re, fn] of REWRITE) {
      const r = h.match(re);
      if (r) {
        root.innerHTML = fn(...r);
        break;
      }
    }
  }
  // the keys
  for (const k of root.querySelectorAll("kbd:not([data-k])")) {
    if (k.dataset.k !== undefined) continue; // (taken in with the one before it)
    // keys side by side (or with a / or + between) are read together
    const run = [k];
    for (let n = k.nextSibling; n; ) {
      if (n.nodeType === 3 && /^[/+]?$/.test(n.data.trim()) && n.nextSibling && n.nextSibling.tagName === "KBD") n = n.nextSibling;
      if (n.tagName !== "KBD" || n.dataset.k !== undefined) break;
      run.push(n);
      n = n.nextSibling;
    }
    const names = run.map((x) => x.textContent.trim());
    let lab = run.length > 1 ? keyLabel(names, m) : null;
    let use = lab ? run : [k];
    if (!lab) lab = keyLabel([names[0]], m);
    if (!lab) {
      k.dataset.k = codeOf(names[0]) || "";
      continue;
    }
    // the first one shows the button; the rest of the run (and what's between) goes
    k.dataset.k = KEY_CODE[names[0]] || "";
    k.textContent = lab;
    k.classList.add("tk");
    // ("R / Right click" → "Block / Block": once is enough)
    const p = k.previousSibling, pk = p && p.nodeType === 3 && /^\s*[/+]?\s*$/.test(p.data) ? p.previousSibling : p;
    if (pk && pk !== k && pk.tagName === "KBD" && pk.classList.contains("tk") && pk.textContent === lab) {
      if (p !== pk) p.data = "";
      k.style.display = "none";
      continue;
    }
    for (let n = k.nextSibling, last = use[use.length - 1]; n && k !== last; ) {
      const next = n.nextSibling;
      if (n.nodeType === 3) n.data = "";
      else { n.dataset.k = ""; n.style.display = "none"; }
      if (n === last) break;
      n = next;
    }
    // "Gallop gallop", "Jump jump": once is enough ("Zip Web zip" → "Web zip")
    const t = use[use.length - 1].nextSibling;
    if (t && t.nodeType === 3) {
      const w = lab.toLowerCase().split(" ").pop();
      const r = t.data.match(/^(\s*)(\S+)(?:\s+(\S+))?/);
      if (r && (r[2].toLowerCase() === w || (w === "neigh" && r[2] === "whinny"))) t.data = t.data.slice(r[1].length + r[2].length);
      else if (r && r[3] && r[3].toLowerCase() === w && /^[A-Z]/.test(r[2])) {
        k.textContent = r[2] + " " + r[3];
        t.data = t.data.slice(r[0].length);
      }
    }
  }
  // and the words
  const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = tw.nextNode(); n; n = tw.nextNode()) {
    let s = n.data;
    for (const [re, to] of WORDS) s = s.replace(re, to);
    if (s !== n.data) n.data = s;
  }
}

// ---------------------------------------------------------------- the controls
const HELP = `<div class="p"><h2>Controls<button type="button">Close</button></h2><div class="g">
<div><h3>On foot</h3><p><b>Left thumb</b>: the stick, where you put it down — push it past the edge to sprint. <b>Right thumb</b>: drag to look round.
<b>Shoot / Web / Punch / Strike</b>: the tool in your hand (drag while holding it to aim). <b>Aim / Zip / Block</b>. <b>Jump</b>. <b>⇄</b> switches the tool.
<b>E</b> does what the prompt at the bottom says (it glows when there's something).</p></div>
<div><h3>Web shooter</h3><p>Hold <b>Web</b> to swing, let go to fly forward. <b>Zip</b> pulls you to the orange marker. Run into a wall to climb it, <b>Jump</b> to leap off.</p></div>
<div><h3>Guns</h3><p>The <b>gun button</b> (it shows the gun and what's left in it) goes to the next: pistol, SMG, shotgun, assault rifle, sniper rifle. An empty gun reloads by itself; ⋯ → <b>Reload</b> tops it up. <b>Aim</b> with the sniper rifle looks down its scope.</p></div>
<div><h3>Fists</h3><p><b>Punch</b> strings combos. Hold <b>Block</b>; tap it when "Counter now" shows. In a fight <b>Jump</b> dodges. ⋯ → <b>Fight style</b>.</p></div>
<div><h3>Cars, bikes, boats</h3><p>The stick drives. Hold <b>Boost</b>, <b>Horn</b>; <b>Brake</b> (with the stick to one side at speed: drift). <b>Exit</b> gets out.</p></div>
<div><h3>Planes</h3><p>Hold <b>Thrust +</b> / <b>Thrust −</b> for the throttle. The stick is the yoke: pull it down for nose up, push up for nose down, sideways to bank (on the ground: steer). <b>Brake</b>; <b>Boost</b> in a jet. <b>Exit</b> ejects in the air.</p></div>
<div><h3>Horse</h3><p>The stick rides. Hold <b>Gallop</b>; <b>Jump</b>; <b>Neigh</b>.</p></div>
<div><h3>Broom, dragon</h3><p>The stick flies; drag to look round. <b>Up</b> / <b>Down</b>. On the dragon <b>Fire</b> and <b>Roar</b>.</p></div>
<div><h3>In the water</h3><p><b>Dive</b> in deep water, <b>Climb</b> out at a bank. Under water: <b>Up</b> / <b>Down</b>, hold <b>Fast</b>; the stick swims where you look.</p></div>
<div><h3>Up top</h3><p>🗺 the map (or tap the little one) — drag it, pinch to zoom. 👁 first person. 🔊 sound. ☾ skip time. ⋯ fight style, storm (in the Isles), these controls, frame rate.</p></div>
<div><h3>Keys on screen</h3><p>A key written on screen — <b>E</b>, <b>T</b>, <b>C</b>, <b>1 2 3</b> — can be tapped.</p></div>
</div></div>`;
