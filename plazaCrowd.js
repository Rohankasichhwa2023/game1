// plazaCrowd.js — the crowd that packs Broadway plaza, day and night: hundreds
// of people strolling the sidewalks and the open plaza, stopping to stare at
// the screens, holding phones up for photos, stepping round each other and
// round you, scattering at gunfire.
//
// They're separate from people.js's pedestrians (each of those is ~8 meshes
// with its own animation and behaviour): this crowd is built for numbers.
//
// How it stays cheap:
//   * GPU: the whole crowd is 5 draw calls. Every body part (torsos, heads,
//     hair, legs, arms) is one mesh drawn with thin instances — one 4×4 matrix
//     per person per part in a flat buffer, colours fixed at load.
//   * CPU: no per-person scene nodes, no allocations per frame — everything
//     lives in typed arrays. Walkable ground is a 1 m bitmap worked out once,
//     so "can I step there?" is one array read. Neighbours come from a
//     linked-list grid rebuilt in place each frame.
//   * Level of detail: people near the camera are updated every frame with
//     swinging arms and legs; further out every 3rd / 6th frame with still
//     limbs; while the plaza is off screen every 10th; from more than
//     ACTIVE metres away the crowd is switched off and costs nothing at all.
//   * Adaptive: if the frame rate sags below ~40 fps while you're here, fewer
//     people are drawn and moved (thinInstanceCount — nothing is rebuilt), and
//     they come back once it recovers.
//   * Nothing here uses the shared seeded rand(), so the city stays the same.
import { scene, engine, terrainH, query, circleHit, state as world } from "./engine.js";
import { asphaltDist, roadDist } from "./roads.js";

const MAX = 900; // people at full quality
const MIN = 220; // never fewer than this
const RAD = 100; // plaza radius they live in (m)
const ACTIVE = 300; // switched off beyond this distance from the plaza (m)
const CELL = 2; // neighbour grid (m)

let seed = 0x51a2a7;
const R = () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const Rr = (a, b) => a + (b - a) * R();

let built = false, T = null, on = false, frame = 0;
let N = 0, nActive = 0, fpsAvg = 60, adaptT = 0;
// walk mask
let GW = 0, gx0 = 0, gz0 = 0, mask = null;
// people (structure of arrays)
let X, Z, Y, H, SPD, WANT, PH, TIM, ST, SC, LAST, TURN;
// neighbour grid
let NG = 0, head = null, next = null;
// meshes + buffers
const M = {}; // torso, head, hair, legs, arms
const B = {}; // matrix buffers

const WALK = 0, STAND = 1, PHOTO = 2, FLEE = 3;

const walkable = (x, z) => {
  const i = Math.floor(x - gx0), j = Math.floor(z - gz0);
  return i >= 0 && j >= 0 && i < GW && j < GW && mask[j * GW + i] === 1;
};

function buildMask() {
  GW = RAD * 2;
  gx0 = T.x - RAD; gz0 = T.z - RAD;
  mask = new Uint8Array(GW * GW);
  let n = 0;
  for (let j = 0; j < GW; j++)
    for (let i = 0; i < GW; i++) {
      const x = gx0 + i + 0.5, z = gz0 + j + 0.5;
      if (Math.hypot(x - T.x, z - T.z) > RAD - 1) continue;
      if (asphaltDist(x, z) < 0.6) continue; // the traffic lanes
      // sidewalks everywhere in range; open ground only near the plaza itself
      // (not the back yards behind the buildings)
      if (roadDist(x, z) > 2.5 && Math.hypot(x - T.x, z - T.z) > 40) continue;
      const g = terrainH(x, z);
      let blocked = false;
      for (const s of query(x - 0.5, x + 0.5, z - 0.5, z + 0.5)) {
        if (s.vehicle || s.maxY < g + 0.25 || s.minY > g + 1.9) continue;
        if (circleHit(s, x, z, 0.4)) { blocked = true; break; }
      }
      if (blocked) continue;
      mask[j * GW + i] = 1;
      n++;
    }
  return n;
}

// ---------------------------------------------------------------- the bodies
function makeMeshes() {
  const MB = BABYLON.MeshBuilder;
  const mat = (name) => {
    const m = new BABYLON.StandardMaterial(name, scene);
    m.diffuseColor = new BABYLON.Color3(1, 1, 1);
    m.specularColor = new BABYLON.Color3(0.04, 0.04, 0.04);
    return m;
  };
  const bake = (m) => { m.bakeCurrentTransformIntoVertices(); return m; };
  const torso = MB.CreateCapsule("pcTorso", { radius: 0.19, height: 0.68, tessellation: 7, subdivisions: 1, capSubdivisions: 2 }, scene);
  torso.position.y = 1.2; torso.scaling.set(1.1, 1, 0.72);
  const headM = MB.CreateSphere("pcHead", { diameter: 0.24, segments: 5 }, scene);
  headM.position.y = 1.68;
  const hair = MB.CreateSphere("pcHair", { diameter: 0.26, segments: 5, slice: 0.55 }, scene);
  hair.position.y = 1.7;
  const leg = MB.CreateCapsule("pcLeg", { radius: 0.085, height: 0.9, tessellation: 6, subdivisions: 1, capSubdivisions: 1 }, scene);
  leg.position.y = -0.45; // pivots at the hip
  const arm = MB.CreateCapsule("pcArm", { radius: 0.06, height: 0.64, tessellation: 6, subdivisions: 1, capSubdivisions: 1 }, scene);
  arm.position.y = -0.3; // pivots at the shoulder
  const parts = { torso, head: headM, hair, legs: leg, arms: arm };
  for (const [k, m] of Object.entries(parts)) {
    bake(m);
    m.material = mat("pcM_" + k);
    m.isPickable = false;
    m.alwaysSelectAsActiveMesh = false;
    M[k] = m;
  }
}

const SHIRTS = ["#c0392b", "#2c3e50", "#ecf0f1", "#27ae60", "#f1c40f", "#8e44ad", "#3d6fa8", "#d35400", "#1d1d1d", "#7f8c8d", "#e84393", "#00a8a8", "#f5f5f5", "#202838"];
const PANTS = ["#2b3a55", "#1d1d1d", "#b8a27a", "#4a4a4a", "#3a4a6a", "#2a2a33", "#6b5b45"];
const SKINS = ["#e0b08c", "#c08462", "#8d5a3c", "#5c3a26", "#f0c8a8"];
const HAIRS = ["#2a1d14", "#5a3a20", "#b08a50", "#111111", "#7a7a7a", "#8a3a1a"];
const rgb = (h) => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255];

function setupInstances() {
  const per = { torso: 1, head: 1, hair: 1, legs: 2, arms: 2 };
  const col = {};
  for (const k in per) { B[k] = new Float32Array(16 * N * per[k]); col[k] = new Float32Array(4 * N * per[k]); }
  for (let i = 0; i < N; i++) {
    const sh = rgb(SHIRTS[Math.floor(R() * SHIRTS.length)]), pa = rgb(PANTS[Math.floor(R() * PANTS.length)]);
    const sk = rgb(SKINS[Math.floor(R() * SKINS.length)]), ha = rgb(HAIRS[Math.floor(R() * HAIRS.length)]);
    col.torso.set([...sh, 1], i * 4);
    col.head.set([...sk, 1], i * 4);
    col.hair.set([...ha, 1], i * 4);
    col.legs.set([...pa, 1], i * 8); col.legs.set([...pa, 1], i * 8 + 4);
    // short sleeves now and then: bare arms
    const sl = R() < 0.3 ? sk : sh;
    col.arms.set([...sl, 1], i * 8); col.arms.set([...sl, 1], i * 8 + 4);
  }
  const min = new BABYLON.Vector3(T.x - RAD, -50, T.z - RAD), max = new BABYLON.Vector3(T.x + RAD, 300, T.z + RAD);
  for (const k in per) {
    const m = M[k];
    m.thinInstanceSetBuffer("matrix", B[k], 16, false);
    m.thinInstanceSetBuffer("color", col[k], 4, true);
    // one fixed box round the plaza: the whole crowd is culled in one test
    m.setBoundingInfo(new BABYLON.BoundingInfo(min, max));
    m.doNotSyncBoundingInfo = true;
  }
}
function setCount(n) {
  nActive = n;
  M.torso.thinInstanceCount = M.head.thinInstanceCount = M.hair.thinInstanceCount = n;
  M.legs.thinInstanceCount = M.arms.thinInstanceCount = n * 2;
}

// ---------------------------------------------------------------- spawn
export function spawnPlazaCrowd(times) {
  if (built || !times) return 0;
  T = times;
  const cells = buildMask();
  if (!cells) return 0;
  N = Math.min(MAX, Math.max(MIN, Math.round(cells / 5))); // ~1 person per 5 m² of walkable ground (capped)
  X = new Float32Array(N); Z = new Float32Array(N); Y = new Float32Array(N); H = new Float32Array(N);
  SPD = new Float32Array(N); WANT = new Float32Array(N); PH = new Float32Array(N); TIM = new Float32Array(N);
  ST = new Uint8Array(N); SC = new Float32Array(N); LAST = new Float32Array(N); TURN = new Int8Array(N);
  for (let i = 0; i < N; i++) {
    // denser towards the middle of the plaza
    let x = T.x, z = T.z;
    for (let tries = 0; tries < 400; tries++) {
      const cx = gx0 + R() * GW, cz = gz0 + R() * GW;
      if (!walkable(cx, cz)) continue;
      x = cx; z = cz;
      if (R() < Math.exp(-Math.hypot(cx - T.x, cz - T.z) / 55)) break;
    }
    X[i] = x; Z[i] = z; Y[i] = terrainH(x, z);
    H[i] = R() * Math.PI * 2;
    WANT[i] = Rr(1.05, 1.55);
    SC[i] = Rr(0.9, 1.07);
    PH[i] = R() * 6.28;
    TURN[i] = R() < 0.5 ? -1 : 1;
    const r = R();
    ST[i] = r < 0.62 ? WALK : r < 0.88 ? STAND : PHOTO;
    TIM[i] = Rr(1, 12);
    if (ST[i] !== WALK) H[i] = faceScreens(x, z);
  }
  NG = Math.ceil((RAD * 2) / CELL);
  head = new Int32Array(NG * NG);
  next = new Int32Array(N);
  makeMeshes();
  setupInstances();
  setCount(N);
  for (let i = 0; i < N; i++) writeBody(i, false);
  upload();
  for (const k in M) M[k].setEnabled(false);
  built = true;
  return N;
}
// people who stop look up at the screens round the middle of the plaza
function faceScreens(x, z) {
  return Math.atan2(T.x - x, T.z - z) + Rr(-1.3, 1.3);
}

// ---------------------------------------------------------------- scare
let threatX = 0, threatZ = 0;
export function plazaScare(x, z, r) {
  if (!built || Math.hypot(x - T.x, z - T.z) > RAD + r) return;
  threatX = x; threatZ = z;
  for (let i = 0; i < N; i++) {
    const d = Math.hypot(X[i] - x, Z[i] - z);
    if (d > r * 1.4) continue;
    ST[i] = FLEE;
    TIM[i] = Rr(4, 8);
    H[i] = Math.atan2(X[i] - x, Z[i] - z) + Rr(-0.4, 0.4);
  }
}

// ---------------------------------------------------------------- update
const TRY = [0, 0.45, -0.45, 0.9, -0.9, 1.5, -1.5, 2.2, -2.2, Math.PI];
function step(i, dt, ctx) {
  let st = ST[i];
  TIM[i] -= dt;
  if (TIM[i] <= 0) {
    const r = R();
    if (st !== WALK) { st = WALK; TIM[i] = Rr(5, 18); }
    else if (r < 0.6) { st = STAND; TIM[i] = Rr(3, 12); H[i] = faceScreens(X[i], Z[i]); }
    else if (r < 0.8) { st = PHOTO; TIM[i] = Rr(2.5, 6); H[i] = faceScreens(X[i], Z[i]); }
    else { TIM[i] = Rr(5, 15); H[i] += Rr(-1, 1); }
    ST[i] = st;
  }
  const target = st === WALK ? WANT[i] : st === FLEE ? 4.2 : 0;
  SPD[i] += (target - SPD[i]) * Math.min(1, dt * 4);
  let x = X[i], z = Z[i];
  if (SPD[i] > 0.05) {
    if (st === WALK) H[i] += Rr(-0.25, 0.25) * dt;
    // look ahead: turn until the way is clear (prefer this person's usual side)
    const look = st === FLEE ? 1.6 : 1.1;
    for (let k = 0; k < TRY.length; k++) {
      const h = H[i] + TRY[k] * TURN[i];
      if (walkable(x + Math.sin(h) * look, z + Math.cos(h) * look)) { H[i] = h; break; }
    }
    x += Math.sin(H[i]) * SPD[i] * dt;
    z += Math.cos(H[i]) * SPD[i] * dt;
  }
  // keep a little personal space (walkers give way; people standing barely move)
  const ci = Math.floor((x - gx0) / CELL), cj = Math.floor((z - gz0) / CELL);
  const give = st === STAND || st === PHOTO ? 0.15 : 0.5;
  for (let dj = -1; dj <= 1; dj++)
    for (let di = -1; di <= 1; di++) {
      const a = ci + di, b = cj + dj;
      if (a < 0 || b < 0 || a >= NG || b >= NG) continue;
      for (let o = head[b * NG + a]; o !== -1; o = next[o]) {
        if (o === i) continue;
        const dx = x - X[o], dz = z - Z[o], d2 = dx * dx + dz * dz;
        if (d2 > 0.5 || d2 < 1e-6) continue;
        const d = Math.sqrt(d2), push = (0.71 - d) * give;
        x += (dx / d) * push; z += (dz / d) * push;
      }
    }
  // and out of your way (well out of the way of your car)
  const px = ctx.pos.x, pz = ctx.pos.z, rr = ctx.vehicle ? 3.2 : 0.75;
  const dx = x - px, dz = z - pz, d = Math.hypot(dx, dz);
  if (d < rr && d > 1e-4) {
    x = px + (dx / d) * rr; z = pz + (dz / d) * rr;
    if (ctx.vehicle && Math.abs(ctx.vehicle.speed || 0) > 3) { ST[i] = FLEE; TIM[i] = Rr(1.5, 3); H[i] = Math.atan2(dx, dz); }
  } else if (ctx.vehicle && d < 7 && Math.abs(ctx.vehicle.speed || 0) > 6 && ST[i] !== FLEE) {
    ST[i] = FLEE; TIM[i] = Rr(1.5, 3); H[i] = Math.atan2(dx, dz);
  }
  if (walkable(x, z)) {
    if (Math.abs(x - X[i]) + Math.abs(z - Z[i]) > 0.02) Y[i] = terrainH(x, z);
    X[i] = x; Z[i] = z;
  }
  PH[i] += dt * SPD[i] * 4.4;
}

// write person i's five body-part matrices; `limbs`: animate arms and legs
function writeBody(i, limbs) {
  const s = SC[i], x = X[i], y = Y[i], z = Z[i];
  const c = Math.cos(H[i]), sn = Math.sin(H[i]);
  const spd = SPD[i];
  const sw = limbs ? Math.sin(PH[i]) * Math.min(0.55, spd * 0.32) : 0;
  const bob = limbs ? Math.abs(Math.cos(PH[i])) * Math.min(0.05, spd * 0.03) : 0;
  const yy = y + bob;
  mat(B.torso, i, c, sn, 1, 0, 0, 0, 0, x, yy, z, s);
  mat(B.head, i, c, sn, 1, 0, 0, 0, 0, x, yy, z, s);
  mat(B.hair, i, c, sn, 1, 0, 0, 0, 0, x, yy, z, s);
  mat(B.legs, i * 2, c, sn, Math.cos(sw), Math.sin(sw), -0.1, 0.9, 0, x, yy, z, s);
  mat(B.legs, i * 2 + 1, c, sn, Math.cos(-sw), Math.sin(-sw), 0.1, 0.9, 0, x, yy, z, s);
  let aL = -sw * 0.8, aR = sw * 0.8;
  if (ST[i] === PHOTO) aR = -1.45; // phone held up at the screens
  mat(B.arms, i * 2, c, sn, Math.cos(aL), Math.sin(aL), -0.25, 1.47, 0, x, yy, z, s);
  mat(B.arms, i * 2 + 1, c, sn, Math.cos(aR), Math.sin(aR), 0.25, 1.47, 0, x, yy, z, s);
}
// rotation about x by φ (cp, sp) at pivot (px, py, pz), then heading (c, sn),
// then scale s and move to (X, Y, Z) — written straight into the buffer
function mat(buf, k, c, sn, cp, sp, px, py, pz, X0, Y0, Z0, s) {
  const o = k * 16;
  buf[o] = c * s; buf[o + 1] = 0; buf[o + 2] = -sn * s; buf[o + 3] = 0;
  buf[o + 4] = sp * sn * s; buf[o + 5] = cp * s; buf[o + 6] = sp * c * s; buf[o + 7] = 0;
  buf[o + 8] = cp * sn * s; buf[o + 9] = -sp * s; buf[o + 10] = cp * c * s; buf[o + 11] = 0;
  buf[o + 12] = (px * c + pz * sn) * s + X0; buf[o + 13] = py * s + Y0; buf[o + 14] = (-px * sn + pz * c) * s + Z0; buf[o + 15] = 1;
}
function upload() {
  for (const k in M) M[k].thinInstanceBufferUpdated("matrix");
}

let nightOn = null;
export function updatePlazaCrowd(dt, ctx) {
  if (!built) return;
  const cam = ctx.camera.position;
  const dc = Math.hypot(cam.x - T.x, cam.z - T.z);
  const want = !ctx.off && dc < ACTIVE;
  if (want !== on) {
    on = want;
    for (const k in M) M[k].setEnabled(on);
  }
  if (!on) return;
  frame++;
  // a little light on them at night (the screens are bright)
  if (nightOn !== world.night) {
    nightOn = world.night;
    const e = nightOn ? new BABYLON.Color3(0.16, 0.15, 0.17) : new BABYLON.Color3(0, 0, 0);
    for (const k in M) M[k].material.emissiveColor = e;
  }

  // adaptive head count: hold the frame rate
  fpsAvg += (engine.getFps() - fpsAvg) * Math.min(1, dt * 1.5);
  adaptT -= dt;
  if (adaptT <= 0) {
    adaptT = 1.5;
    if (fpsAvg < 40 && nActive > MIN) setCount(Math.max(MIN, Math.floor(nActive * 0.85)));
    else if (fpsAvg > 56 && nActive < N) setCount(Math.min(N, Math.ceil(nActive * 1.1) + 5));
  }

  // neighbour grid (linked lists in two typed arrays: no allocations)
  head.fill(-1);
  for (let i = 0; i < nActive; i++) {
    const a = Math.floor((X[i] - gx0) / CELL), b = Math.floor((Z[i] - gz0) / CELL);
    if (a < 0 || b < 0 || a >= NG || b >= NG) { next[i] = -1; continue; }
    const c = b * NG + a;
    next[i] = head[c];
    head[c] = i;
  }

  const inView = ctx.camera.isInFrustum(M.torso);
  const now = performance.now() / 1000;
  for (let i = 0; i < nActive; i++) {
    const d = Math.hypot(X[i] - cam.x, Z[i] - cam.z);
    const every = !inView ? 10 : d < 45 ? 1 : d < 110 ? 3 : 6;
    if ((frame + i) % every !== 0) continue;
    const dtI = Math.min(0.5, LAST[i] ? now - LAST[i] : dt);
    LAST[i] = now;
    step(i, dtI, ctx);
    if (inView) writeBody(i, d < 60);
  }
  if (inView) upload();
}

export function plazaCrowdStatus() {
  return built ? `plaza crowd ${nActive}/${N}${on ? "" : " (off)"}` : "";
}
