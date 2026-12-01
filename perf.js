// perf.js — a small frame-rate / frame-time overlay (F3).
//
//   perfBegin()          at the top of each frame
//   perfEnd(paused)      after the frame is drawn (paused: a fade / loading
//                        screen — those frames aren't counted)
//   togglePerfOverlay()  show / hide the overlay
//
// The overlay shows frames per second, the average and worst frame time over
// the last second, how long the game's own work took (update + draw call
// submission, measured on the CPU) and how many meshes were drawn.
//
// (main.js and himalaya.js also read state.viewK, a view-distance factor this
// module could lower to hold the frame rate; it's left alone — 1, full view.)
import { scene, engine } from "./engine.js";

let el = null,
  shown = false,
  t0 = 0,
  lastEnd = 0,
  frames = 0,
  sumDt = 0,
  worstDt = 0,
  sumWork = 0,
  winStart = 0;

function ensure() {
  if (el) return;
  el = document.createElement("div");
  el.style.cssText =
    "position:fixed;left:12px;top:12px;z-index:30;pointer-events:none;font:12px/1.45 ui-monospace,Consolas,monospace;" +
    "color:#e8f0e8;background:rgba(10,12,16,.72);padding:6px 9px;border-radius:5px;white-space:pre;display:none";
  document.body.appendChild(el);
}

// One more line for the overlay: a function returning its text ("" for none).
let note = null;
export function setPerfNote(fn) {
  note = fn;
}

export function togglePerfOverlay() {
  ensure();
  shown = !shown;
  el.style.display = shown ? "block" : "none";
  frames = sumDt = worstDt = sumWork = 0;
  winStart = performance.now();
}

export function perfBegin() {
  if (shown) t0 = performance.now();
}

export function perfEnd(paused = false) {
  if (!shown) return;
  const now = performance.now();
  if (!paused && lastEnd) {
    const dt = now - lastEnd;
    frames++;
    sumDt += dt;
    if (dt > worstDt) worstDt = dt;
    sumWork += now - t0;
  }
  lastEnd = now;
  if (now - winStart < 1000) return;
  const n = Math.max(1, frames);
  let drawn = 0;
  try {
    drawn = scene.getActiveMeshes().length;
  } catch {
    /* (not available) */
  }
  el.textContent =
    `${(frames * 1000 / (now - winStart)).toFixed(0)} fps\n` +
    `frame  ${(sumDt / n).toFixed(1)} ms avg · ${worstDt.toFixed(0)} ms worst\n` +
    `cpu    ${(sumWork / n).toFixed(1)} ms\n` +
    `meshes ${drawn} drawn · ${engine.getHardwareScalingLevel() !== 1 ? "scaled " + engine.getHardwareScalingLevel().toFixed(2) : "full res"}`;
  const extra = note && note();
  if (extra) el.textContent += "\n" + extra;
  frames = sumDt = worstDt = sumWork = 0;
  winStart = now;
}
