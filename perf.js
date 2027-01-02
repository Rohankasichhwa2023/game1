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
// A lower resolution that didn't make frames faster is undone, and the
// resolution is left alone after that. A resolution change is applied at
// the top of a frame, before it's drawn: resizing the canvas wipes it, and
// done after the draw that showed as a one-frame blink.
// ?nogov switches it off.
//
// (main.js and himalaya.js also read state.viewK, a view-distance factor;
// it's left at 1, full view: shedding small detail first looks far better.)
import { scene, engine, setDetailLevel, LITE, state, baseScaling } from "./engine.js";
import { GFX, LEVEL } from "./gfx.js";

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
// (on HIGH it never steps in: you asked for everything. On MEDIUM it may only go a
// little way: a tenth of the resolution, and the smallest far-off things)
const GOV = LEVEL !== "high" && !/[?&]nogov\b/.test(location.search);
// (a phone — lite — starts a few steps down, may go further, aims for a steady
// 30 fps rather than 60, and sees ~2/3 as far: the fog comes in, and so does
// everything past it)
const DETAIL_STEPS = LITE ? [1.55, 1.9, 2.3, 2.8, 3.4] : LEVEL === "medium" ? [1, 1.25, 1.5] : [1, 1.25, 1.55, 1.9, 2.3];   // engine.js detail level
if (LITE) {
  setDetailLevel(DETAIL_STEPS[0]);
  state.viewK = 0.65;
} else if (GFX.view !== 1) state.viewK = GFX.view;
const RES_STEPS = LEVEL === "medium" ? [1, 1.1] : [1, 1.15, 1.3, 1.45];           // hardware scaling (render size ÷)
let detailI = 0,
  resI = 0,
  slowRun = 0,
  fastRun = 0,
  holdT = 0;
// A resolution change resizes the canvas, which wipes it: done after the
// frame was drawn, the browser shows that blank canvas for a frame (a blink).
// So it's queued here and applied at the top of the next frame, before the draw.
let pendingRes = null;
// After lowering the resolution: how long the frames were before (to see if
// it helped), and how long until it may go back up (no see-sawing).
let resBefore = 0,
  resJudge = false,
  resUpLock = 0,
  resUseless = false; // (lowering it didn't help: CPU-bound, leave it at full)
function setRes(i) {
  resI = i;
  pendingRes = RES_STEPS[i];
}
// over budget: below ~50 fps; headroom: work under half a 60 Hz frame
const SLOW_MS = LITE ? 38 : 20,
  FAST_WORK_MS = LITE ? 15 : 8.5,
  FAST_MS = LITE ? 27 : 18;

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
  if (pendingRes !== null) {
    engine.setHardwareScalingLevel(pendingRes * baseScaling());
    pendingRes = null;
  }
  t0 = performance.now();
}

function govern(avgDt, avgWork) {
  if (!GOV) return;
  if (resUpLock > 0) resUpLock--;
  if (holdT > 0) {
    holdT--;
    return;
  }
  // did the last drop in resolution actually help? If not, the GPU wasn't the
  // limit: put it back and don't touch the resolution again this session
  if (resJudge) {
    resJudge = false;
    if (avgDt > resBefore * 0.88) {
      resUseless = true;
      setRes(0);
      holdT = 2;
      return;
    }
  }
  if (avgDt > SLOW_MS) {
    fastRun = 0;
    if (++slowRun < 2) return;
    slowRun = 0;
    // GPU-bound: the frame is much longer than the work we did for it
    const gpu = avgWork < avgDt * 0.5;
    if (gpu && !resUseless && resI < RES_STEPS.length - 1) {
      resBefore = avgDt;
      resJudge = true;
      setRes(resI + 1);
      resUpLock = 20; // (stays down at least 20 s)
      holdT = 2; // (a resize: let it settle before judging again)
    } else if ((!gpu || resUseless) && detailI < DETAIL_STEPS.length - 1) {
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
      if (resUpLock > 0) return;
      setRes(resI - 1);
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
      `meshes ${drawn} drawn · ${resI ? "res ÷" + RES_STEPS[resI].toFixed(2) : "full res"} · detail ${DETAIL_STEPS[detailI]}${GOV ? "" : " (governor off)"}` +
      (LEVEL === "low" ? "" : `\n${LEVEL.toUpperCase()} graphics · ${engine.getRenderWidth()} × ${engine.getRenderHeight()}`);
    const extra = note && note();
    if (extra) el.textContent += "\n" + extra;
  }
  frames = sumDt = worstDt = sumWork = 0;
  winStart = now;
}

// (for tests)
export const perfState = () => ({ detail: DETAIL_STEPS[detailI], res: RES_STEPS[resI] });
