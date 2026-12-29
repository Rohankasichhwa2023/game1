// policeHeli.js — the police helicopters that come at five stars.
//
// Each hunts for a spot in the air with a clear view of you (round buildings,
// over roofs), circles between such spots nose-on, and fires bursts from the
// guns under its nose while it can see you. A roof over your head, a wall or a
// doorway stops both. It can be shot down; another comes after a while.
import { scene, terrainH, clamp, angDiff, query, pointIn, litMat, hex, colorTemplate } from "./engine.js";

const MB = BABYLON.MeshBuilder;
const HP = 70, // (rifle: 35 hits, pistol: 70)
  RESPAWN = 45,
  TOP = 26,
  SIGHT = 170;
let H = {}; // police.js's hooks (shotClear, hurtPlayer, shotSound, blast, crime)
export const initHeli = (hooks) => (H = hooks);

// ---------------------------------------------------------------- the model (nose towards +z)
let T = null;
// lamps: { red, blue } — the police lamps' materials, flashed by police.js
export function buildHeli(lamps) {
  if (T) return;
  const M = {
    navy: litMat("heliNavy", hex("#1c2740")),
    white: litMat("heliWhite", hex("#dfe3e8")),
    glass: litMat("heliGlass", hex("#16222e")),
    dark: litMat("heliDark", hex("#15171b")),
    red: litMat("heliRed", hex("#c0261d")),
  };
  const box = (w, h, d, x, y, z, mat, rx = 0) => {
    const m = MB.CreateBox("h", { width: w, height: h, depth: d }, scene);
    m.position.set(x, y, z);
    m.rotation.x = rx;
    return { mesh: m, mat: M[mat] };
  };
  const ball = (sx, sy, sz, x, y, z, mat) => {
    const m = MB.CreateSphere("h", { diameter: 1, segments: 8 }, scene);
    m.scaling.set(sx, sy, sz);
    m.position.set(x, y, z);
    return { mesh: m, mat: M[mat] };
  };
  const rod = (d0, d1, len, x, y, z, mat, rx = Math.PI / 2) => {
    const m = MB.CreateCylinder("h", { diameterTop: d0, diameterBottom: d1, height: len, tessellation: 10 }, scene);
    m.position.set(x, y, z);
    m.rotation.x = rx;
    return { mesh: m, mat: M[mat] };
  };
  const body = [
    ball(2.0, 2.0, 4.6, 0, 0, 0.3, "navy"),
    ball(1.78, 1.5, 2.6, 0, 0.18, 1.45, "glass"),
    box(2.04, 0.22, 2.2, 0, -0.15, -0.1, "white"),
    ball(1.1, 0.8, 2.6, 0, 1.0, -0.5, "navy"), // engine housing
    rod(0.2, 0.2, 0.6, 0, 1.55, -0.1, "dark", 0), // mast
    rod(0.3, 0.85, 4.8, 0, 0.35, -4.1, "navy", -Math.PI / 2), // tail boom
    box(0.1, 1.5, 0.8, 0, 1.0, -6.4, "white", -0.35), // fin
    box(2.0, 0.07, 0.5, 0, 0.4, -5.6, "navy"), // tailplane
    box(0.3, 0.22, 0.5, 0, -0.98, 1.3, "dark"), // the gun mount
  ];
  for (const s of [-1, 1]) {
    body.push(
      rod(0.09, 0.09, 3.6, s * 1.0, -1.55, 0.2, "dark"), // skids
      rod(0.07, 0.07, 0.85, s * 0.85, -1.15, 1.0, "dark", 0),
      rod(0.07, 0.07, 0.85, s * 0.85, -1.15, -0.7, "dark", 0),
      rod(0.09, 0.09, 1.0, s * 0.12, -1.0, 1.9, "dark"), // the guns
      ball(0.16, 0.16, 0.16, s * 1.0, 0, -5.6, "red"),
    );
  }
  T = {
    body: colorTemplate("policeHeli", body),
    rotor: colorTemplate("policeHeliRotor", [
      box(0.24, 0.05, 9.6, 0, 0, 0, "dark"),
      box(9.6, 0.05, 0.24, 0, 0, 0, "dark"),
      box(0.42, 0.18, 0.42, 0, -0.02, 0, "dark"),
    ]),
    lamps: ["red", "blue"].map((k) => {
      const m = MB.CreateSphere("policeHeliLamp", { diameter: 0.34, segments: 6 }, scene);
      m.material = lamps[k];
      m.setEnabled(false);
      return m;
    }),
    tail: colorTemplate("policeHeliTail", [box(0.05, 1.5, 0.13, 0, 0, 0, "dark"), box(0.05, 0.13, 1.5, 0, 0, 0, "dark")]),
  };
}

// ---------------------------------------------------------------- the ones in the air
const helis = [];
let gap = 0; // s until another can come
function spawnHeli(me, cd) {
  // from behind you, high up
  const a = (cd ? Math.atan2(-cd.x, -cd.z) : Math.random() * 6.28) + (Math.random() - 0.5) * 1.6;
  const root = T.body.createInstance("policeHeli");
  const rotor = T.rotor.createInstance("policeHeliRotor"), tail = T.tail.createInstance("policeHeliTail");
  rotor.parent = tail.parent = root;
  rotor.position.set(0, 1.85, -0.1);
  tail.position.set(0.16, 1.1, -6.5);
  // (so it can be seen at night: a lamp each side, and on the tail)
  for (const [i, x, y, z] of [[0, -1.02, -0.45, 0.6], [1, 1.02, -0.45, 0.6], [0, 0, 1.85, -6.7]]) {
    const l = T.lamps[i].createInstance("policeHeliLamp");
    l.parent = root;
    l.position.set(x, y, z);
  }
  const h = {
    root, rotor, tail,
    x: me.x + Math.sin(a) * 250, y: Math.max(me.y, 0) + 90, z: me.z + Math.cos(a) * 250,
    vx: 0, vy: 0, vz: 0, yaw: a + Math.PI, hp: HP, state: "hunt",
    goal: null, goalT: 0, sees: false, seeT: 0, cool: 2.5, burst: 0, burstT: 0, expo: 0, way: Math.random() < 0.5 ? 1 : -1, spin: 0,
  };
  h.box = { rot: { cx: h.x, cz: h.z, c: 1, s: 0 }, lx0: -1.1, lx1: 1.1, lz0: -6.6, lz1: 2.7, minY: 0, maxY: 0 };
  h.onHit = () => hit(h);
  helis.push(h);
  place(h);
}
function hit(h) {
  if (h.state === "down") return;
  if (H.crime) H.crime("shootCop", 1);
  if (--h.hp > 0) return;
  h.state = "down";
  h.spin = 3.4 * h.way;
  gap = RESPAWN;
  if (H.toast) H.toast("HELICOPTER DOWN<small>Another will be on its way</small>", 2600);
}
function drop(h) {
  h.root.dispose(false, false);
  helis.splice(helis.indexOf(h), 1);
}
// the highest thing within m of (x, z)
function topAt(x, z, m) {
  let top = Math.max(0, terrainH(x, z));
  for (const s of query(x - m, x + m, z - m, z + m)) if (s.maxY > top && pointIn(s, x, s.maxY, z, m)) top = s.maxY;
  return top;
}
// ... and along the way from the helicopter towards (gx, gz), 36 m of it
function topAhead(h, gx, gz) {
  const dx = gx - h.x, dz = gz - h.z, d = Math.hypot(dx, dz) || 1, n = Math.min(d, 36);
  let top = 0;
  for (let s = 0; s <= n; s += 9) top = Math.max(top, topAt(h.x + (dx / d) * s, h.z + (dz / d) * s, 6));
  return top;
}
const clearView = (h, me) => !H.shotClear || H.shotClear({ x: h.x, y: h.y - 1.2, z: h.z }, { x: me.x, y: me.y + 1.2, z: me.z });
// where to go next: round you a bit from here, with a clear view of you
function pickGoal(h, tx, ty, tz) {
  const base = Math.atan2(h.x - tx, h.z - tz);
  for (let k = 0; k < 14; k++) {
    const a = base + h.way * (0.45 + Math.random() * 0.4 + k * 0.42);
    const r = 24 + Math.random() * 18, up = 17 + Math.random() * 10 + (k > 6 ? 16 : 0);
    const x = tx + Math.sin(a) * r, z = tz + Math.cos(a) * r, y = Math.max(ty, terrainH(tx, tz)) + up;
    if (topAt(x, z, 6) > y - 5) continue;
    if (H.shotClear && !H.shotClear({ x, y: y - 1.2, z }, { x: tx, y: ty + 1.2, z: tz })) continue;
    return { x, y, z };
  }
  // nowhere (you're under something, or in a narrow street): right overhead
  return { x: tx, y: topAt(tx, tz, 8) + 16, z: tz };
}
function place(h) {
  h.root.position.set(h.x, h.y, h.z);
  h.root.rotation.y = h.yaw;
  const r = h.box.rot;
  r.cx = h.x;
  r.cz = h.z;
  r.c = Math.cos(h.yaw);
  r.s = Math.sin(h.yaw);
  h.box.minY = h.y - 1.6;
  h.box.maxY = h.y + 1.5;
}
// Every frame. ctx: { me, speed (yours), driving, want (how many should be up),
// last {x, z}: where you were last seen, seen, hidden (indoors), dead, camDir }
export function updateHelis(dt, ctx) {
  gap -= dt;
  const up = helis.filter((h) => h.state === "hunt").length;
  if (up < ctx.want && gap <= 0 && helis.length < 3) {
    spawnHeli(ctx.me, ctx.camDir);
    gap = 7; // (the second a little after the first)
  }
  for (let i = helis.length - 1; i >= 0; i--) {
    const h = helis[i];
    h.rotor.rotation.y += dt * 31;
    h.tail.rotation.x += dt * 43;
    if (h.state === "down") fall(h, dt);
    else fly(h, dt, ctx, i);
  }
}
function fall(h, dt) {
  h.vy -= 9 * dt;
  h.spin *= 1 + dt * 0.5;
  h.yaw += h.spin * dt;
  h.x += h.vx * dt * 0.7;
  h.z += h.vz * dt * 0.7;
  h.y += h.vy * dt;
  h.root.rotation.z = clamp(h.root.rotation.z + dt * 0.3 * h.way, -0.6, 0.6);
  place(h);
  if (h.y > topAt(h.x, h.z, 0.5) + 1.4) return;
  if (H.blast) H.blast({ x: h.x, y: h.y, z: h.z }, 1.4);
  drop(h);
}
function fly(h, dt, ctx, i) {
  const me = ctx.me;
  if (i >= ctx.want) h.state = "leave";
  const leaving = h.state === "leave";
  const dx = me.x - h.x, dz = me.z - h.z, d = Math.hypot(dx, dz), d3 = Math.hypot(d, me.y - h.y);
  if ((h.seeT -= dt) <= 0) {
    h.seeT = 0.2;
    h.sees = !leaving && !ctx.hidden && !ctx.dead && me.y > -1.2 && d3 < SIGHT && clearView(h, me);
  }
  h.expo = h.sees ? h.expo + dt : Math.max(0, h.expo - dt * 2);
  // ---- where to
  const tx = ctx.seen ? me.x : ctx.last.x, tz = ctx.seen ? me.z : ctx.last.z, ty = ctx.seen ? me.y : terrainH(tx, tz);
  if (leaving) {
    h.goal = { x: h.x - (dx / (d || 1)) * 200, y: h.y + 40, z: h.z - (dz / (d || 1)) * 200 };
    if (d > 330) return drop(h);
  } else if ((h.goalT -= dt) <= 0 || !h.goal || Math.hypot(h.goal.x - tx, h.goal.z - tz) > 60) {
    h.goalT = 2.6 + Math.random() * 1.8;
    if (Math.random() < 0.2) h.way = -h.way;
    h.goal = pickGoal(h, tx, ty, tz);
  }
  // ---- fly there, over whatever's in the way
  if ((h.topT = (h.topT || 0) - dt) <= 0) {
    h.topT = 0.15;
    h.top = topAhead(h, h.goal.x, h.goal.z);
  }
  const gx = h.goal.x - h.x, gz = h.goal.z - h.z, gd = Math.hypot(gx, gz) || 1;
  const wantY = Math.max(h.goal.y, h.top + 6);
  const under = h.y < h.top + 3; // (not above it yet: up first)
  const far = gd > 90 ? 48 : TOP;
  const v = under ? 0 : Math.min(far, gd * 0.8), k = Math.min(1, dt * 1.7);
  const ax = (gx / gd) * v - h.vx, az = (gz / gd) * v - h.vz;
  h.vx += ax * (under ? Math.min(1, dt * 4) : k);
  h.vz += az * (under ? Math.min(1, dt * 4) : k);
  h.vy += (clamp((wantY - h.y) * 1.3, -11, 20) - h.vy) * Math.min(1, dt * 3);
  h.x += h.vx * dt;
  h.z += h.vz * dt;
  h.y += h.vy * dt;
  // nose on you (or where it's going, far off); it dips and banks as it goes
  const face = d < 120 && !leaving ? Math.atan2(dx, dz) : Math.atan2(gx, gz);
  h.yaw += clamp(angDiff(face, h.yaw), -1.9 * dt, 1.9 * dt);
  const c = Math.cos(h.yaw), s = Math.sin(h.yaw), fwd = h.vx * s + h.vz * c, side = h.vx * c - h.vz * s;
  const dip = d < 120 && !leaving ? 0.12 : 0;
  h.root.rotation.x += (clamp(fwd * 0.012 + dip, -0.3, 0.4) - h.root.rotation.x) * Math.min(1, dt * 3);
  h.root.rotation.z += (clamp(-side * 0.016, -0.4, 0.4) - h.root.rotation.z) * Math.min(1, dt * 3);
  place(h);
  // ---- the guns: a burst, a pause
  if (!h.sees || Math.abs(angDiff(Math.atan2(dx, dz), h.yaw)) > 0.35) {
    h.burst = 0;
    h.cool = Math.max(h.cool, 0.7); // (a moment to line up again: time to get across the street)
    return;
  }
  if (h.burst > 0) {
    h.burstT -= dt;
    for (let n = 0; n < 3 && h.burst > 0 && h.burstT <= 0; n++) {
      h.burst--;
      h.burstT += 0.09;
      if (H.shotSound) H.shotSound(h.x, h.z);
      let p = 0.26 * clamp(1 - d3 / 190, 0.2, 1) * (0.4 + 0.6 * Math.min(1, h.expo / 1.5));
      if (ctx.speed > 5) p *= 0.6;
      if (Math.random() < p && H.hurtPlayer) H.hurtPlayer(4.5 + Math.random() * 2, dx / (d || 1), dz / (d || 1));
    }
  } else if ((h.cool -= dt) <= 0) {
    h.cool = 1.9 + Math.random() * 1.3;
    h.burst = 8 + Math.floor(Math.random() * 5);
    h.burstT = 0;
  }
}
// can one of them see you?
export const heliSees = () => helis.some((h) => h.state === "hunt" && h.sees);
export const heliList = () => helis;
export const heliTargets = () => helis; // (each has .box and .onHit, for main.js's raycast)
// the nearest one, for its sound
export function heliNear(me) {
  let best = null, bd = 420;
  for (const h of helis) {
    const d = Math.hypot(h.x - me.x, h.y - me.y, h.z - me.z);
    if (d < bd) {
      bd = d;
      best = h;
    }
  }
  return best ? { x: best.x, z: best.z, dist: bd } : null;
}
export function resetHelis() {
  while (helis.length) drop(helis[0]);
  gap = 0;
}
