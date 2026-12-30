// The small "which button does what" panel in a fight, bottom right: in the
// ring (boxing.js) and in a fight on the street (melee.js). A row lights up
// while its button is down, and glows gold when it's the one to press.
// (Not on phones: the thumb buttons there have their names on them.)
const LISTS = {
  ring: [
    ["left", "Jab, then cross"], ["KeyQ", "Hook"], ["KeyE", "Uppercut"], ["KeyC", "Body shot"],
    ["right", "Guard (hold)"], ["Space", "Slip a punch"], ["KeyF", "Power punch"], ["move", "Move"],
  ],
  pit: [
    ["left", "Punch · punch · punch"], ["right", "Kick (knee up close)"], ["KeyC", "Low kick, trips"], ["KeyE", "Grab and throw"],
    ["Space", "Jump, then hit: flying kick"], ["KeyQ", "Dodge"], ["KeyR", "Block (or back off)"], ["KeyF", "Fury"], ["move", "Move"],
  ],
  fists: [["left", "Punch / kick"], ["right", "Block (hold)"], ["KeyR", "Counter (tap)"], ["Space", "Dodge"], ["KeyQ", "Takedown"]],
  sword: [["left", "Slash"], ["right", "Block (hold)"], ["KeyR", "Counter (tap)"], ["Space", "Dodge"], ["KeyQ", "Takedown"]],
};
const CAP = { KeyQ: "Q", KeyE: "E", KeyC: "C", KeyF: "F", KeyR: "R", Space: "Space", move: "WASD" };
const mouse = (side) => `<svg viewBox="0 0 20 28" aria-label="${side} click"><use href="#m-${side}"/></svg>`;
let el = null, id = null, rows = {}, hotNow = "";

function make() {
  const css = document.createElement("style");
  css.textContent = `
#fightKeys{--a:#ffb31a;position:fixed;right:34px;bottom:92px;z-index:16;pointer-events:none;padding:9px 13px 10px;border-radius:9px;background:rgba(12,14,19,.72);color:#fff;font:600 14px/1 "Segoe UI",system-ui,sans-serif;opacity:0;visibility:hidden;transition:opacity .25s,visibility .25s}
#fightKeys.on{opacity:1;visibility:visible}#fightKeys.ring{bottom:26px}
#fightKeys h4{margin:0 0 6px;font:800 11px/1 system-ui;letter-spacing:.16em;color:#ffcf5a}
#fightKeys div{display:grid;grid-template-columns:54px auto;align-items:center;gap:9px;height:27px;padding:0 7px 0 0;border-radius:5px;margin-top:1px}
#fightKeys span{display:flex;justify-content:center}
#fightKeys kbd{min-width:24px;box-sizing:border-box;padding:0 6px;border-radius:4px;background:#f1f3f6;color:#171b22;box-shadow:0 2px 0 #8d96a5;font:700 12.5px/20px "Segoe UI",system-ui,sans-serif;text-align:center}
#fightKeys svg{width:17px;height:24px}
#fightKeys .hot{background:rgba(255,179,26,.28);color:#ffd873;box-shadow:0 0 0 1.5px #ffb31a}
#fightKeys .down{background:rgba(255,255,255,.26)}#fightKeys .down kbd{transform:translateY(2px);box-shadow:none}
html.touch #fightKeys{display:none}
@media (max-height:620px){#fightKeys{zoom:.8}}`;
  document.head.appendChild(css);
  el = document.createElement("div");
  el.id = "fightKeys";
  document.body.appendChild(el);
  const lit = (k, on) => { if (rows[k]) rows[k].classList.toggle("down", on); };
  const key = (c) => (/^(Key[WASD]|Arrow\w+)$/.test(c) ? "move" : c);
  addEventListener("keydown", (e) => lit(key(e.code), true), true);
  addEventListener("keyup", (e) => lit(key(e.code), false), true);
  const btn = (e) => { if (e.pointerType !== "touch") { lit("left", !!(e.buttons & 1)); lit("right", !!(e.buttons & 2)); } };
  for (const t of ["pointerdown", "pointerup", "pointermove", "mousedown", "mouseup"]) addEventListener(t, btn, true);
  addEventListener("blur", () => { for (const k in rows) lit(k, false); });
}

// list: "ring" | "pit" | "fists" | "sword" | null (put away); hot: the row to press now.
// Each of the two fights only ever puts away its own.
const indoors = (l) => l === "ring" || l === "pit";
export function fightKeys(list, hot = "", from = "street") {
  if (!list) {
    if (id && indoors(id) === (from === "ring")) { id = null; el.classList.remove("on"); }
    return;
  }
  if (!el) make();
  if (id !== list) {
    id = list; hotNow = ""; rows = {};
    el.innerHTML = "<h4>CONTROLS</h4>";
    for (const [k, what] of LISTS[list]) {
      const r = rows[k] = document.createElement("div");
      r.innerHTML = `<span>${k === "left" || k === "right" ? mouse(k) : `<kbd>${CAP[k]}</kbd>`}</span>${what}`;
      el.appendChild(r);
    }
    el.classList.toggle("ring", indoors(list));
    el.classList.add("on");
  }
  if (hot !== hotNow) {
    if (rows[hotNow]) rows[hotNow].classList.remove("hot");
    if (rows[hot]) rows[hot].classList.add("hot");
    hotNow = hot;
  }
}
