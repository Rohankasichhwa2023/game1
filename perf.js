// perf.js — frame timing: the F3 overlay, and the governor that holds the
// frame rate.
//
//   perfBegin()          at the top of each frame
//   perfEnd(paused)      after the frame is drawn (paused: a fade / loading
//                        screen — those frames aren't counted)
//   togglePerfOverlay()  show / hide the overlay
//
// The overlay shows frames per second, the average and worst frame time over
// the last second, how long the game's own work took (update + draw call
// submission, measured on the CPU), how many meshes were drawn and what the
// governor has set.
//
// The governor: once a second it looks at the frame times. If frames are
// running long it sheds work, one small step at a time:
//   * CPU-bound (the game's own work fills most of the frame — the usual
//     case: hundreds of draw calls), it raises the detail level, so small
//     far-off things drop out of the draw list sooner (engine.js);
//   * GPU-bound (the frame takes much longer than the work submitted for
//     it), it renders at a slightly lower resolution instead.
// When there's clear headroom again it steps back up, more slowly. The two
// thresholds are far apart, so it settles instead of see-sawing, and a
// single slow second (a hitch) never triggers it: it needs two in a row.
// ?nogov switches it off.
//
// (main.js and himalaya.js also read state.viewK, a view-distance factor;
// it's left at 1, full view: shedding small detail first looks far better.)
import { scene, engine, setDetailLevel } from "./engine.js";

let el = null,
  shown = false,
  t0 = 0,
  lastEnd = 0,
  frames = 0,
  sumDt = 0,
  worstDt = 0,
  sumWork = 0,
  winStart = 0;

// governor state
const GOV = !/[?&]nogov\b/.test(location.search);
const DETAIL_STEPS = [1, 1.25, 1.55, 1.9, 2.3];   // engine.js detail level
const RES_STEPS = [1, 1.15, 1.3, 1.45];           // hardware scaling (render size ÷)
let detailI = 0,
  resI = 0,
  slowRun = 0,
  fastRun = 0,
  holdT = 0;
// over budget: below ~50 fps; headroom: work under half a 60 Hz frame
const SLOW_MS = 20,
  FAST_WORK_MS = 8.5,
  FAST_MS = 18;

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
}

export function perfBegin() {
  t0 = performance.now();
}

function govern(avgDt, avgWork) {
  if (!GOV) return;
  if (holdT > 0) {
    holdT--;
    return;
  }
  if (avgDt > SLOW_MS) {
    fastRun = 0;
    if (++slowRun < 2) return;
    slowRun = 0;
    // GPU-bound: the frame is much longer than the work we did for it
    const gpu = avgWork < avgDt * 0.5;
    if (gpu && resI < RES_STEPS.length - 1) {
      resI++;
      engine.setHardwareScalingLevel(RES_STEPS[resI]);
      holdT = 2; // (a resize: let it settle before judging again)
    } else if (!gpu && detailI < DETAIL_STEPS.length - 1) {
      // (CPU-bound: fewer pixels wouldn't help, so resolution is left alone)
      detailI++;
      setDetailLevel(DETAIL_STEPS[detailI]);
    }
  } else if (avgDt < FAST_MS && avgWork < FAST_WORK_MS) {
    slowRun = 0;
    if (++fastRun < 4) return;
    fastRun = 0;
    // resolution back first (it shows more), then detail
    if (resI > 0) {
      resI--;
      engine.setHardwareScalingLevel(RES_STEPS[resI]);
      holdT = 2;
    } else if (detailI > 0) {
      detailI--;
      setDetailLevel(DETAIL_STEPS[detailI]);
    }
  } else {
    slowRun = 0;
    fastRun = 0;
  }
}

export function perfEnd(paused = false) {
  const now = performance.now();
  if (!paused && lastEnd) {
    const dt = now - lastEnd;
    frames++;
    sumDt += dt;
    if (dt > worstDt) worstDt = dt;
    sumWork += now - t0;
  } else if (paused) {
    // (a fade / load: start the second over once it's done)
    frames = sumDt = worstDt = sumWork = 0;
    winStart = now;
  }
  lastEnd = now;
  if (now - winStart < 1000) return;
  const n = Math.max(1, frames);
  if (frames >= 3) govern(sumDt / n, sumWork / n);
  if (shown) {
    let drawn = 0;
    try {
      drawn = scene.getActiveMeshes().length;
    } catch {
      /* (not available) */
    }
    el.textContent =
      `${((frames * 1000) / (now - winStart)).toFixed(0)} fps\n` +
      `frame  ${(sumDt / n).toFixed(1)} ms avg · ${worstDt.toFixed(0)} ms worst\n` +
      `cpu    ${(sumWork / n).toFixed(1)} ms\n` +
      `meshes ${drawn} drawn · ${resI ? "res ÷" + RES_STEPS[resI].toFixed(2) : "full res"} · detail ${DETAIL_STEPS[detailI]}${GOV ? "" : " (governor off)"}`;
    const extra = note && note();
    if (extra) el.textContent += "\n" + extra;
  }
  frames = sumDt = worstDt = sumWork = 0;
  winStart = now;
}

// (for tests)
export const perfState = () => ({ detail: DETAIL_STEPS[detailI], res: RES_STEPS[resI] });
