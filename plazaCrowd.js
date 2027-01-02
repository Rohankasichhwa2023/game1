// plazaCrowd.js — the crowd that packs Broadway plaza, day and night: hundreds
// of people strolling the sidewalks and the open plaza, stopping to stare at
// the screens, holding phones up for photos, stepping round each other and
// round you, scattering at gunfire.
//
// They're separate from people.js's pedestrians (each of those has its
// own life and behaviour): this crowd is built for numbers.
//
// How it stays cheap:
//   * GPU: they're drawn by folk.js together with the pedestrians, in the same
//     few draw calls; only those in view are sent, the near ones in more detail.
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
import { folkReady, folkPut, folkAt, packLook, FOLK_KINDS, FOLK_NEAR, folkTier } from "./folk.js";
import { LEVEL } from "./gfx.js";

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
// how they look: colours as folk.js packs them; the leg and arm swing they
// were last given
let LOOK, SW, BOB;

const WALK = 0, STAND = 1, PHOTO = 2, FLEE = 3, FIRE = 4, DOWN = 5; // (alight, and burnt: plazaBurn)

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

// ---------------------------------------------------------------- the looks
const SHIRTS = ["#c0392b", "#2c3e50", "#ecf0f1", "#27ae60", "#f1c40f", "#8e44ad", "#3d6fa8", "#d35400", "#1d1d1d", "#7f8c8d", "#e84393", "#00a8a8", "#f5f5f5", "#202838"];
const PANTS = ["#2b3a55", "#1d1d1d", "#b8a27a", "#4a4a4a", "#3a4a6a", "#2a2a33", "#6b5b45"];
const SKINS = ["#e0b08c", "#c08462", "#8d5a3c", "#5c3a26", "#f0c8a8"];
const HAIRS = ["#2a1d14", "#5a3a20", "#b08a50", "#111111", "#7a7a7a", "#8a3a1a"];
const rgb = (h) => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255];

let box = null; // round the plaza: the whole crowd out of view is one test
function setupLooks() {
  LOOK = new Float32Array(4 * N); SW = new Float32Array(N); BOB = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const sh = rgb(SHIRTS[Math.floor(R() * SHIRTS.length)]), pa = rgb(PANTS[Math.floor(R() * PANTS.length)]);
    const sk = rgb(SKINS[Math.floor(R() * SKINS.length)]), ha = rgb(HAIRS[Math.floor(R() * HAIRS.length)]);
    packLook([...sh, ...pa, ...sk, ...ha], LOOK, i * 4);
  }
  box = new BABYLON.BoundingInfo(new BABYLON.Vector3(T.x - RAD, -50, T.z - RAD), new BABYLON.Vector3(T.x + RAD, 300, T.z + RAD));
  folkReady();
}
function setCount(n) {
  nActive = n;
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
  setupLooks();
  setCount(N);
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
    if (d > r * 1.4 || ST[i] >= FIRE) continue;
    ST[i] = FLEE;
    TIM[i] = Rr(4, 8);
    H[i] = Math.atan2(X[i] - x, Z[i] - z) + Rr(-0.4, 0.4);
  }
}

// dragon fire at (x, z): those within r catch light, run, and fall burnt; later
// someone else comes along. -> things to hang flames on ({ x, y, z, down })
const wore = new Map();
export function plazaBurn(x, z, r) {
  const out = [];
  if (!built || !on || Math.hypot(x - T.x, z - T.z) > RAD + r) return out;
  for (let i = 0; i < nActive && out.length < 5; i++) {
    if (ST[i] >= FIRE || Math.hypot(X[i] - x, Z[i] - z) > r) continue;
    ST[i] = FIRE;
    TIM[i] = Rr(2.2, 3.8);
    H[i] = Math.atan2(X[i] - x, Z[i] - z) + Rr(-0.6, 0.6);
    out.push({ get x() { return X[i]; }, get y() { return Y[i]; }, get z() { return Z[i]; }, get down() { return ST[i] === DOWN; } });
  }
  return out;
}
const CHAR = packLook(new Array(12).fill(0.05));
function burnt(i) {
  if (ST[i] === FIRE) {
    ST[i] = DOWN;
    TIM[i] = 45;
    SPD[i] = 0;
    wore.set(i, LOOK.slice(i * 4, i * 4 + 4));
    LOOK.set(CHAR, i * 4);
    return;
  }
  LOOK.set(wore.get(i), i * 4);
  wore.delete(i);
  ST[i] = WALK;
  for (let k = 0; k < 200; k++) {
    const x = gx0 + R() * GW, z = gz0 + R() * GW;
    if (walkable(x, z)) { X[i] = x; Z[i] = z; Y[i] = terrainH(x, z); break; }
  }
}

// ---------------------------------------------------------------- update
const TRY = [0, 0.45, -0.45, 0.9, -0.9, 1.5, -1.5, 2.2, -2.2, Math.PI];
function step(i, dt, ctx) {
  let st = ST[i];
  TIM[i] -= dt;
  if (st >= FIRE) {
    if (TIM[i] <= 0) burnt(i);
    st = ST[i];
    if (st === DOWN) return;
  } else if (TIM[i] <= 0) {
    const r = R();
    if (st !== WALK) { st = WALK; TIM[i] = Rr(5, 18); }
    else if (r < 0.6) { st = STAND; TIM[i] = Rr(3, 12); H[i] = faceScreens(X[i], Z[i]); }
    else if (r < 0.8) { st = PHOTO; TIM[i] = Rr(2.5, 6); H[i] = faceScreens(X[i], Z[i]); }
    else { TIM[i] = Rr(5, 15); H[i] += Rr(-1, 1); }
    ST[i] = st;
  }
  const target = st === WALK ? WANT[i] : st === FLEE || st === FIRE ? 4.2 : 0;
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
  if (st === FIRE) {
    /* nobody's way matters now */
  } else if (d < rr && d > 1e-4) {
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

// Everyone in view, as they stand now.
function draw(camera) {
  const planes = scene.frustumPlanes && scene.frustumPlanes.length === 6 ? scene.frustumPlanes : null;
  const cam = camera.globalPosition, light = world.night ? 1 : 0; // (at night the screens light them a little)
  const nr = (FOLK_NEAR * 0.7) / Math.min(0.9, camera.fov), nr2 = nr * nr; // (packed: fewer of them in detail)
  people: for (let i = 0; i < nActive; i++) {
    const x = X[i], y = Y[i] + BOB[i], z = Z[i], dx = x - cam.x, dz = z - cam.z, d2 = dx * dx + dz * dz;
    const reach = d2 < 1600 ? -6 : -1.3; // (their shadow may still show)
    if (planes) for (let k = 0; k < 6; k++) {
      const p = planes[k], n = p.normal;
      if (n.x * x + n.y * (y + 0.9) + n.z * z + p.d <= reach) continue people;
    }
    const s = SC[i], c = Math.cos(H[i]) * s, sn = Math.sin(H[i]) * s, sw = SW[i];
    // (one with a phone holds it up at the screens)
    const o = folkPut(i % FOLK_KINDS, folkTier(d2, nr2), LOOK, i * 4, light, sw, -sw, 0, 0, -sw * 0.8, -0.06, ST[i] === PHOTO ? -1.45 : sw * 0.8, 0.06), m = folkAt.m;
    m[o] = c; m[o + 1] = 0; m[o + 2] = -sn; m[o + 3] = 0;
    m[o + 4] = 0; m[o + 5] = s; m[o + 6] = 0; m[o + 7] = 0;
    m[o + 8] = sn; m[o + 9] = 0; m[o + 10] = c; m[o + 11] = 0;
    if (ST[i] === DOWN) { // (on their back)
      m[o + 4] = -sn; m[o + 5] = 0; m[o + 6] = -c;
      m[o + 8] = 0; m[o + 9] = s; m[o + 10] = 0;
    }
    m[o + 12] = x; m[o + 13] = ST[i] === DOWN ? y + 0.12 : y; m[o + 14] = z; m[o + 15] = 1;
  }
}

export function updatePlazaCrowd(dt, ctx) {
  if (!built) return;
  const cam = ctx.camera.position;
  const dc = Math.hypot(cam.x - T.x, cam.z - T.z);
  const want = !ctx.off && dc < ACTIVE;
  on = want;
  if (!on) return;
  frame++;

  // adaptive head count: hold the frame rate
  fpsAvg += (engine.getFps() - fpsAvg) * Math.min(1, dt * 1.5);
  adaptT -= dt;
  if (adaptT <= 0) {
    adaptT = 1.5;
    if (fpsAvg < 40 && nActive > MIN && LEVEL !== "high") setCount(Math.max(MIN, Math.floor(nActive * 0.85)));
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

  const inView = ctx.camera.isInFrustum(box);
  const now = performance.now() / 1000;
  for (let i = 0; i < nActive; i++) {
    const d = Math.hypot(X[i] - cam.x, Z[i] - cam.z);
    const every = !inView ? 10 : d < 45 ? 1 : d < 110 ? 3 : 6;
    if ((frame + i) % every !== 0) continue;
    const dtI = Math.min(0.5, LAST[i] ? now - LAST[i] : dt);
    LAST[i] = now;
    step(i, dtI, ctx);
    // arms and legs move only near enough to see
    const spd = SPD[i], limbs = d < 60;
    SW[i] = limbs ? Math.sin(PH[i]) * Math.min(0.55, spd * 0.32) : 0;
    BOB[i] = limbs ? Math.abs(Math.cos(PH[i])) * Math.min(0.05, spd * 0.03) : 0;
  }
  if (inView) draw(ctx.camera);
}

export function plazaCrowdStatus() {
  return built ? `plaza crowd ${nActive}/${N}${on ? "" : " (off)"}` : "";
}
