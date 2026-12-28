// gunfeel.js — what makes the guns feel like a shooter's: recoil you can learn
// and pull against, spread that opens as you move and spray, and what the
// screen tells you about a shot (the crosshair, hit markers, where you're
// being hit from, the spent cases). main.js fires the shots and moves the
// camera; the numbers per gun are in guns.js.
//
// (No muzzle flash, tracer or impact spark here, on purpose.)

import { LITE } from "./engine.js";
import { TOUCH } from "./touch.js";
import { BOTH_MASK } from "./interiors.js";

const V3 = BABYLON.Vector3;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// ---------------------------------------------------------------- recoil
// Every gun climbs, then drifts from side to side: the same way each time, so
// a spray can be learned and pulled down against. want: how far the view should
// have been pushed (radians up / right) · have: how far it has been so far.
// Letting go of the trigger brings it back down — except for what the player
// has already pulled back by hand (absorbRecoil).
const TOUCH_K = TOUCH ? 0.6 : 1; // (a thumb can't pull down as a mouse does)
let wantU = 0, wantR = 0, haveU = 0, haveR = 0;
let burstN = 0, // shots so far without letting up
  bloom = 0, // 0 … 1: how much the spraying has opened the spread
  sinceShot = 9;
const _step = { up: 0, right: 0 };

export function kickRecoil(g, ads) {
  if (sinceShot > g.rate + 0.16) burstN = 0;
  const n = burstN++;
  const k = TOUCH_K * (1.15 - 0.3 * ads);
  // up: the first shot gentle, then the climb, then it levels off
  const up = g.up * (n < 1 ? 0.8 : n < 9 ? 1 : 0.35);
  // sideways: a touch right as it climbs, then sweeping left and right
  const side = g.side * (n < 4 ? 0.35 : -Math.sin((n - 4) * 0.5) * 1.1);
  wantU += k * up * (0.92 + Math.random() * 0.16);
  wantR += k * (side + g.side * (Math.random() - 0.5) * 0.4);
  bloom = Math.min(1, bloom + g.bloom);
  sinceShot = 0;
}
// being hit knocks your aim a little
export function flinch(n) {
  wantU += clamp(n * 0.0011, 0.003, 0.02) * TOUCH_K;
  wantR += (Math.random() - 0.5) * clamp(n * 0.0012, 0.003, 0.02) * TOUCH_K;
}
// how far to push the view this frame (radians): { up, right }
export function stepRecoil(dt, g) {
  sinceShot += dt;
  if (sinceShot > g.rate + 0.05) {
    const k = Math.exp(-dt * g.settle);
    wantU *= k;
    wantR *= k;
  }
  bloom *= Math.exp(-dt * (sinceShot > g.rate + 0.05 ? 9 : 1.2));
  const k = 1 - Math.exp(-dt * 32);
  _step.up = (wantU - haveU) * k;
  _step.right = (wantR - haveR) * k;
  haveU += _step.up;
  haveR += _step.right;
  return _step;
}
// The player moved the view by (right, down): what goes against the recoil is
// taken off what there is to come back, so pulling down isn't undone (or
// doubled) when the gun settles.
export function absorbRecoil(right, down) {
  if (down > 0 && haveU > 0) {
    const a = Math.min(down, haveU);
    haveU -= a;
    wantU = Math.max(0, wantU - a);
  }
  if (right * haveR < 0) {
    const a = Math.sign(haveR) * Math.min(Math.abs(right), Math.abs(haveR));
    if (wantR * haveR > 0) wantR = Math.sign(wantR) * Math.max(0, Math.abs(wantR) - Math.abs(a));
    haveR -= a;
  }
}
export function resetRecoil() {
  wantU = wantR = haveU = haveR = bloom = burstN = 0;
  sinceShot = 9;
}

// ---------------------------------------------------------------- spread
// The cone a shot can go in (radians). ads: 0 from the hip … 1 down the
// sights · move: 0 still … 1 walking … 2 running · air: off the ground
export function spreadNow(g, ads, move, air) {
  const base = g.hipSpread + (g.spread - g.hipSpread) * ads;
  const m = Math.min(move, 2) * g.moveSpread * (1 - 0.75 * ads);
  return base + m + (air ? 0.045 * (1 - 0.4 * ads) : 0) + bloom * g.bloomMax * (1 - 0.7 * ads);
}

// ---------------------------------------------------------------- on the screen
const css = document.createElement("style");
css.textContent = `
#gunCross,#gunDot,#hitMark,#gunNote,#gunHint,.hitFrom{position:fixed;left:50%;top:50%;pointer-events:none;z-index:5}
#gunCross{width:0;height:0;display:none;--g:8px;--c:rgba(255,255,255,.95)}
#gunCross i{position:absolute;background:var(--c);box-shadow:0 0 0 1px rgba(0,0,0,.45)}
#gunCross i:nth-child(1),#gunCross i:nth-child(2){width:2px;height:9px;left:-1px}
#gunCross i:nth-child(3),#gunCross i:nth-child(4){width:9px;height:2px;top:-1px}
#gunCross i:nth-child(1){top:0;transform:translateY(calc(-9px - var(--g)))}
#gunCross i:nth-child(2){top:0;transform:translateY(var(--g))}
#gunCross i:nth-child(3){left:0;transform:translateX(calc(-9px - var(--g)))}
#gunCross i:nth-child(4){left:0;transform:translateX(var(--g))}
#gunCross i:nth-child(5){width:2px;height:2px;left:-1px;top:-1px}
#gunCross.foe{--c:#ff4b3e}
#gunDot{width:5px;height:5px;margin:-2.5px 0 0 -2.5px;border-radius:50%;background:#ff3326;box-shadow:0 0 7px 1px rgba(255,50,35,.8);display:none}
#hitMark{width:0;height:0;opacity:0;--h:#fff}
#hitMark i{position:absolute;left:-1px;top:-5px;width:2px;height:10px;background:var(--h);box-shadow:0 0 2px rgba(0,0,0,.85)}
#hitMark i:nth-child(1){transform:rotate(-45deg) translateY(-12px)}
#hitMark i:nth-child(2){transform:rotate(45deg) translateY(-12px)}
#hitMark i:nth-child(3){transform:rotate(135deg) translateY(-12px)}
#hitMark i:nth-child(4){transform:rotate(-135deg) translateY(-12px)}
#hitMark.head{--h:#ffd35c}
#hitMark.kill{--h:#ff4b3e}
#gunNote{transform:translate(-50%,0);margin-top:74px;text-align:center;opacity:0;color:#fff;font-size:17px;line-height:1.25;font-weight:700;letter-spacing:1.5px;text-transform:uppercase;text-shadow:0 1px 3px rgba(0,0,0,.8);white-space:nowrap}
#gunNote b{display:block;color:#ffd35c;font-size:21px}
#gunHint{transform:translate(-50%,0);margin-top:40px;display:none;color:#ff6a5c;font-weight:700;font-size:14px;letter-spacing:1.5px;text-shadow:0 1px 3px rgba(0,0,0,.8)}
.hitFrom{width:0;height:0;opacity:0}
.hitFrom::before{content:"";position:absolute;left:-75px;top:-165px;width:150px;height:44px;background:radial-gradient(ellipse 75px 130px at 50% 130px,transparent 94%,rgba(255,40,30,.95) 96%,rgba(255,40,30,.55) 100%,transparent 101%);clip-path:polygon(12% 0,88% 0,74% 100%,26% 100%)}
#weapon .ammo.low{color:#ff6a5c}
`;
document.head.appendChild(css);
const mk = (id, n = 0, cls = "") => {
  const e = document.createElement("div");
  if (id) e.id = id;
  if (cls) e.className = cls;
  for (let i = 0; i < n; i++) e.appendChild(document.createElement("i"));
  document.body.appendChild(e);
  return e;
};
const cross = mk("gunCross", 5),
  dot = mk("gunDot"),
  mark = mk("hitMark", 4),
  note = mk("gunNote"),
  hint = mk("gunHint");
const shown = { cross: "none", dot: "none", hint: "", gap: -1, foe: false };

// The crosshair: its gap is where the shots can really go. spread in radians,
// null = not shown · dotOn: the red dot sight's dot · hintText: under it
export function drawCrosshair(spread, fov, foe, dotOn, hintText) {
  const c = spread === null ? "none" : "block";
  if (c !== shown.cross) cross.style.display = shown.cross = c;
  if (spread !== null) {
    const px = (Math.tan(spread) / Math.tan(fov / 2)) * (innerHeight / 2);
    const gap = Math.round(clamp(px, 3, innerHeight * 0.3));
    if (gap !== shown.gap) cross.style.setProperty("--g", (shown.gap = gap) + "px");
    if (foe !== shown.foe) cross.classList.toggle("foe", (shown.foe = foe));
  }
  const d = dotOn ? "block" : "none";
  if (d !== shown.dot) dot.style.display = shown.dot = d;
  if (hintText !== shown.hint) {
    shown.hint = hintText;
    hint.textContent = hintText;
    hint.style.display = hintText ? "block" : "none";
  }
}

// A shot landed: the X. kind: "hit", "head" or "kill"
let markAnim = null;
export function hitMark(kind) {
  mark.className = kind;
  if (markAnim) markAnim.cancel();
  const big = kind === "hit" ? 1.15 : 1.5;
  markAnim = mark.animate(
    [
      { opacity: 1, transform: `scale(${big})` },
      { opacity: 1, transform: "scale(1)", offset: 0.35 },
      { opacity: 0, transform: "scale(.95)" },
    ],
    { duration: kind === "hit" ? 220 : 420, easing: "ease-out" },
  );
}
// Someone who was after you goes down: said under the crosshair, and several
// in quick succession counted up.
let lastKill = -1e9, streak = 0, noteAnim = null;
const STREAK = ["", "", "Double kill", "Triple kill", "Quad kill", "Rampage"];
export function killNote(what, head) {
  const now = performance.now();
  streak = now - lastKill < 4000 ? streak + 1 : 1;
  lastKill = now;
  const top = streak > 1 ? STREAK[Math.min(streak, 5)] : head ? "Headshot" : "";
  note.innerHTML = (top ? `<b>${top}</b>` : "") + what;
  if (noteAnim) noteAnim.cancel();
  noteAnim = note.animate(
    [
      { opacity: 0, transform: "translate(-50%,8px)" },
      { opacity: 1, transform: "translate(-50%,0)", offset: 0.08 },
      { opacity: 1, transform: "translate(-50%,0)", offset: 0.75 },
      { opacity: 0, transform: "translate(-50%,-6px)" },
    ],
    { duration: 1700 },
  );
}

// Being hit: a red arc toward where it came from, that stays on it as you
// turn. (fx, fz): the way the hit pushes you, so away from whoever did it.
const arcs = Array.from({ length: 4 }, () => ({ el: mk("", 0, "hitFrom"), a: 0, t: 0 }));
export function hitFrom(fx, fz) {
  if (!fx && !fz) return;
  const a = Math.atan2(-fx, -fz);
  // (the same shooter again: the same arc, lit up again)
  let s = arcs.find((q) => q.t > 0 && Math.abs(Math.atan2(Math.sin(q.a - a), Math.cos(q.a - a))) < 0.3);
  if (!s) s = arcs.reduce((m, q) => (q.t < m.t ? q : m));
  s.a = a;
  s.t = 1.3;
}
export function drawHitFrom(dt, yaw) {
  for (const s of arcs) {
    if (s.t <= 0) continue;
    s.t = Math.max(0, s.t - dt);
    s.el.style.opacity = String(Math.round(Math.min(1, s.t / 0.7) * 50) / 50);
    s.el.style.transform = `rotate(${(s.a - yaw).toFixed(3)}rad)`;
  }
}

// ---------------------------------------------------------------- spent cases
// Thrown out to the right of the gun, falling and bouncing once. One mesh drawn
// once for all of them, and not at all when there are none. (Not on a phone.)
const N = 16;
let brass = null, buf = null, live = 0;
const cases = Array.from({ length: N }, () => ({ t: 0, p: new V3(), v: new V3(), a: 0, w: 0, s: 1, floor: 0, hit: false }));
const _q = new BABYLON.Quaternion(), _s = new V3(), _m = new BABYLON.Matrix();
let next = 0;
export function throwCase(scene, at, right, up, fwd, carry, floor, big) {
  if (LITE) return;
  if (!brass) {
    brass = BABYLON.MeshBuilder.CreateCylinder("brass", { height: 0.03, diameterBottom: 0.0115, diameterTop: 0.01, tessellation: 7 }, scene);
    const m = new BABYLON.StandardMaterial("brassMat", scene);
    m.diffuseColor = new BABYLON.Color3(0.85, 0.62, 0.24);
    m.emissiveColor = new BABYLON.Color3(0.16, 0.11, 0.03);
    m.specularColor = new BABYLON.Color3(0.6, 0.5, 0.3);
    brass.material = m;
    brass.isPickable = false;
    brass.layerMask = BOTH_MASK;
    brass.alwaysSelectAsActiveMesh = true;
    brass.doNotSyncBoundingInfo = true;
    buf = new Float32Array(N * 16);
    brass.thinInstanceSetBuffer("matrix", buf, 16, false);
  }
  const c = cases[next];
  next = (next + 1) % N;
  const r = Math.random;
  c.t = 1.4;
  c.p.copyFrom(at);
  c.v.set(0, 0, 0)
    .addInPlace(right.scale(1.7 + r() * 0.7))
    .addInPlace(up.scale(1.3 + r() * 0.6))
    .addInPlace(fwd.scale(-0.2 - r() * 0.4));
  c.v.x += carry.x;
  c.v.z += carry.z;
  c.a = r() * 6;
  c.w = 14 + r() * 14;
  c.s = big ? 1.9 : 1;
  c.floor = floor + 0.01;
  c.hit = false;
}
// onLand(): a case has hit the ground (its tinkle)
export function updateCases(dt, onLand) {
  if (!brass) return;
  let n = 0;
  for (const c of cases) {
    if (c.t <= 0) continue;
    c.t -= dt;
    if (c.t <= 0) continue;
    c.v.y -= 9.8 * dt;
    c.p.addInPlaceFromFloats(c.v.x * dt, c.v.y * dt, c.v.z * dt);
    c.a += c.w * dt;
    if (c.p.y < c.floor && c.v.y < 0) {
      c.p.y = c.floor;
      if (!c.hit) onLand();
      c.v.y = c.hit ? 0 : -c.v.y * 0.35;
      c.v.x *= 0.4;
      c.v.z *= 0.4;
      c.w *= c.hit ? 0 : 0.5;
      c.hit = true;
    }
    BABYLON.Quaternion.RotationYawPitchRollToRef(c.a * 0.4, c.a, 1.2, _q);
    _s.setAll(c.s);
    BABYLON.Matrix.ComposeToRef(_s, _q, c.p, _m);
    _m.copyToArray(buf, n++ * 16);
  }
  if (n || live) {
    brass.thinInstanceCount = n;
    if (n) brass.thinInstanceBufferUpdated("matrix");
    brass.isVisible = n > 0;
  }
  live = n;
}
