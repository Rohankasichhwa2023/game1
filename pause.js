// pause.js — Esc: the game stops, and a menu comes up to change the view
// (first or third person) and the graphics level, or go on. (F7 opens it too,
// at the graphics.)
//
// Everything stops, not only the picture. main.js's loop leaves each frame out
// while paused() says so; the sound is suspended; and the game's own clock
// (performance.now) and its timers (setTimeout) stand still from here, since
// plenty of things wait on those: a car that's pulled up, a fight's word on
// the screen, the way back after you've died.
//
// While the mouse is captured the browser keeps Esc to itself: all we see is
// the mouse let go. So losing it pauses too (which is also right for Alt+Tab),
// unless the game let it go itself (the map).
//
// main.js: installPause({ ready, stop, go, firstPerson, setView, viewFixed }).
// A phone has no Esc: it never gets here, and nothing below is switched on.

// ---------------------------------------------------------------- the clock
const realNow = performance.now.bind(performance), realSet = window.setTimeout.bind(window), realClear = window.clearTimeout.bind(window);
let on = false, lost = 0, since = 0;
const timers = new Map(); // id → { fn, left, from, real }
let nextId = 1e9; // (far from the browser's own, which clearTimeout still takes)
const arm = (id, t) => {
  t.from = realNow();
  t.real = realSet(() => { timers.delete(id); t.fn(); }, t.left);
};
function installClock() {
  performance.now = () => (on ? since : realNow()) - lost;
  window.setTimeout = (fn, ms = 0, ...args) => {
    if (typeof fn !== "function") return realSet(fn, ms);
    const id = nextId++, t = { fn: () => fn(...args), left: Math.max(0, +ms || 0), from: 0, real: null };
    timers.set(id, t);
    if (!on) arm(id, t);
    return id;
  };
  window.clearTimeout = window.clearInterval = (id) => {
    const t = timers.get(id);
    if (!t) return realClear(id);
    realClear(t.real);
    timers.delete(id);
  };
}
function holdClock(hold) {
  if (hold) {
    since = realNow();
    on = true;
    for (const t of timers.values()) {
      realClear(t.real);
      t.left = Math.max(0, t.left - (since - t.from));
    }
  } else {
    lost += realNow() - since;
    on = false;
    for (const [id, t] of timers) arm(id, t);
  }
}

// ---------------------------------------------------------------- the menu
let H = null, el = null, redraw = false, openedAt = 0;
export const paused = () => on;
// (once after each change that shows: the view, the window's size)
export function pausedRedraw() {
  const r = redraw;
  redraw = false;
  return r;
}

const VIEWS = [
  ["first", "First person", "Through your own eyes: on foot, in a car and on a bike."],
  ["third", "Third person", "From behind, so you can see yourself and what's around you."],
];
// a row of buttons, one of them chosen
function choice(box, name, list, at, onPick) {
  box.innerHTML = `<h3></h3><div class="gfx-set" role="radiogroup"></div><p aria-live="polite"></p>`;
  box.querySelector("h3").textContent = name;
  const set = box.querySelector(".gfx-set"), about = box.querySelector("p");
  set.setAttribute("aria-label", name);
  const say = (k) => (about.textContent = list.find((l) => l[0] === k)[2]);
  const mark = (k) => {
    at = k;
    for (const b of set.children) {
      b.setAttribute("aria-checked", String(b.dataset.k === k));
      b.tabIndex = b.dataset.k === k ? 0 : -1;
    }
    say(k);
  };
  const pick = (k) => { if (k !== at) { mark(k); onPick(k); } };
  for (const [k, label] of list) {
    const b = document.createElement("button");
    b.type = "button";
    b.dataset.k = k;
    b.setAttribute("role", "radio");
    b.textContent = label;
    b.addEventListener("click", () => pick(k));
    b.addEventListener("pointerenter", () => say(k));
    b.addEventListener("pointerleave", () => say(at));
    set.append(b);
  }
  mark(at);
  const focus = () => set.querySelector("[aria-checked=true]").focus();
  box.step = (d) => { pick(list[Math.min(list.length - 1, Math.max(0, list.findIndex((l) => l[0] === at) + d))][0]); focus(); };
  return { focus, get at() { return at; } };
}

function show(toGraphics) {
  el = document.createElement("div");
  el.id = "pause";
  el.innerHTML = `<section role="dialog" aria-modal="true" aria-labelledby="pauseTitle"><h2 id="pauseTitle">Paused</h2>
<div class="p-row" id="pView"></div><div class="p-row" id="pGfx"></div>
<p class="p-note"></p><div class="p-end"><button type="button" id="pGo">Resume</button><button type="button" id="pApply" hidden>Apply and reload</button></div></section>`;
  document.body.append(el);
  const G = window.__graphics, go = el.querySelector("#pGo"), apply = el.querySelector("#pApply"), note = el.querySelector(".p-note");
  choice(el.querySelector("#pView"), "View", VIEWS, H.firstPerson() ? "first" : "third", (k) => {
    H.setView(k === "first");
    redraw = true;
  });
  const gfx = choice(el.querySelector("#pGfx"), "Graphics", G.levels, G.level, (k) => {
    const same = k === G.level;
    apply.hidden = same;
    note.textContent = same ? "" : "The game loads again with the new graphics and puts you back where you are.";
  });
  go.addEventListener("click", resume);
  apply.addEventListener("click", () => G.apply(gfx.at));
  toGraphics ? gfx.focus() : go.focus();
}

export function pause(toGraphics = false) {
  if (!H || on || !H.ready()) return;
  H.stop();
  holdClock(true);
  openedAt = realNow();
  document.documentElement.classList.add("paused");
  show(toGraphics);
  if (document.pointerLockElement) document.exitPointerLock();
}
export function resume() {
  if (!on) return;
  el.remove();
  el = null;
  document.documentElement.classList.remove("paused");
  holdClock(false);
  H.go();
  capture(0);
}
// The mouse, captured again. The browser refuses for a second or so after Esc
// has let it go, and without a click (Esc to go on): then a click on the game
// captures it, as ever.
function capture(n) {
  if (on || document.pointerLockElement || !document.hasFocus()) return;
  const again = () => { if (n < 4) realSet(() => capture(n + 1), 400); };
  try {
    const p = H.canvas.requestPointerLock();
    if (p && p.catch) p.catch(again);
  } catch { again(); }
}

function onKey(e) {
  if (e.code === "F7") {
    e.preventDefault(); // (Firefox and Edge: caret browsing)
    e.stopImmediatePropagation();
    if (!e.repeat) on ? resume() : pause(true);
    return;
  }
  if (!on) return;
  // (while it's open the keys are its own)
  e.stopImmediatePropagation();
  const at = document.activeElement, row = at && at.closest && at.closest("#pause .p-row");
  if (e.code === "Escape") {
    // (some browsers let the page see the Esc that let the mouse go: that's the one that paused it)
    if (!e.repeat && realNow() - openedAt > 250) resume();
  } else if (row && /^Arrow(Left|Right)$/.test(e.code)) row.step(e.code === "ArrowLeft" ? -1 : 1);
  else if (/^Arrow(Up|Down)$/.test(e.code) || e.code === "Tab") {
    // round the menu and back to the top: never out to the page behind
    const all = [...el.querySelectorAll("button")].filter((b) => b.tabIndex >= 0 && !b.hidden);
    const back = e.code === "ArrowUp" || (e.code === "Tab" && e.shiftKey), i = all.indexOf(at);
    all[i < 0 ? 0 : (i + (back ? -1 : 1) + all.length) % all.length].focus();
  } else return; // (Enter and Space press the button)
  e.preventDefault();
}

export function installPause(hooks) {
  if (!window.__graphics) return; // (a phone)
  H = hooks;
  installClock();
  addEventListener("keydown", onKey, true);
  addEventListener("resize", () => (redraw = true));
  let had = false;
  document.addEventListener("pointerlockchange", () => {
    const has = !!document.pointerLockElement;
    if (had && !has) pause();
    had = has;
  });
}
