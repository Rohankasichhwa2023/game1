// navhud.js — directions on the screen while you play (the way itself comes
// from navigate.js):
//   beside the minimap  an arrow pointing the way to go next, and how far is left
//   in the world        a blue marker over your own destination (a mission's
//                       objective already has one, see mission.js)
import { nav, fmtDist } from "./navigate.js";

let chip, arrow, dist, name, mark, markText;
const was = new Map(); // what each thing last showed: the page is only touched when it changes
function put(el, key, value) {
  let w = was.get(el);
  if (!w) was.set(el, (w = {}));
  if (w[key] === value) return;
  w[key] = value;
  if (key === "text") el.textContent = value;
  else el.style[key] = value;
}

// s: { hidden (the map's open, indoors ...), x, z (you), yaw (the way the camera
// looks), project(x, z) → [x, y] on the screen or null if it's behind you }
export function updateNavHud(s) {
  if (!chip) {
    const el = (id) => document.getElementById(id);
    [chip, arrow, dist, name, mark, markText] = ["navChip", "navArrow", "navDist", "navName", "navMark", "navMarkText"].map(el);
  }
  const on = !s.hidden && !!nav.dest && !!nav.ahead;
  put(chip, "display", on ? "flex" : "none");
  if (on) {
    const turn = Math.atan2(nav.ahead[0] - s.x, nav.ahead[1] - s.z) - s.yaw;
    put(arrow, "transform", `rotate(${Math.round((turn * 180) / Math.PI)}deg)`);
    put(chip, "borderLeftColor", nav.own ? "#4b93ff" : "#ffb02e");
    put(arrow, "color", nav.own ? "#6ba6ff" : "#ffb02e");
    put(dist, "text", fmtDist(nav.left));
    put(name, "text", nav.dest.label);
  }
  const at = on && nav.own ? s.project(nav.dest.x, nav.dest.z) : null;
  put(mark, "display", at ? "block" : "none");
  if (at) {
    put(mark, "left", `${Math.round(at[0])}px`);
    put(mark, "top", `${Math.round(at[1])}px`);
    put(markText, "text", `${nav.dest.label} · ${fmtDist(Math.hypot(nav.dest.x - s.x, nav.dest.z - s.z))}`);
  }
}
