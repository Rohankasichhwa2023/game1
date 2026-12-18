// horse.js — horses in the Stormholm Isles' villages, and riding one.
//
// The model is models/horse.glb with its coat models/horse.jpg: the static
// models/fbx/Horse_basemesh.fbx given a skeleton in Node (three.js: the
// bones placed by hand down the legs, neck and tail; each vertex weighted by
// its distance to them, smoothed over the mesh, the same weights on both
// sides of every UV seam; metres, +z ahead, hooves at y = 0). The FBX came
// with no rig and no animations, so everything a horse does is posed here,
// bone by bone: the walk (four beats), the trot (diagonal pairs), the gallop
// (four beats, the body rocking), standing and shifting, grazing, the head
// nodding with the stride, the tail swishing (and streaming out at the
// gallop), the jump (forelegs folded under).
//
// Bones (every rest turn is the identity, so a turn about x is a turn about
// the model's x as seen from the parent): Body → Hips (→ Tail1-3, and HThi →
// HGas → HCan → HPas, L and R) and Chest (→ Neck1 → Neck2 → Head, and FUp →
// FFore → FCan → FPas). +x: an upper leg bone swings back, the neck drops,
// the tail lifts; knees (FCan), fetlocks (FPas, HPas) and stifles (HGas) bend
// with +x, hocks (HCan) with −x. The model is mirrored left-right (glTF is
// right-handed), which leaves turns about x alone and flips those about y.
//
// A few stand in every village (isles.js horseSpots): grazing, looking up
// at you, wandering a few steps; gunfire sends them galloping off. Walk up
// beside one and press E to ride (main.js: vehicle kind "horse").
import { scene, angDiff, addSolidR, removeSolid, query, circleHit, pushOut } from "./engine.js";
import { pushCircle } from "./isleObstacles.js";
import { isleRawH } from "./realm.js";
import { importGlb } from "./hero.js";
import * as sfx from "./sound.js";

export const HORSE = {
  url: "models/horse.glb",
  skin: "models/horse.jpg",
  walk: 1.7, // m/s
  canter: 6.5, // W
  gallop: 15, // Shift + W
  back: 1.3, // backing up (S)
  turn: [2.0, 1.1], // rad/s: at a walk … flat out
  jump: 4.6, // m/s up off the ground (Space)
  gravity: 12.5,
  wade: -0.55, // m: deeper water than this it won't go into
  steep: 0.9, // rise / run it won't climb
  shown: 520, // m: further off than this, not drawn
  posed: 170, // m: further off than this its bones aren't moved
  think: 260, // m: further off than this it doesn't wander
};
const B = BABYLON;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const sstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const rr = (a, b) => a + (b - a) * Math.random();
const TAU = Math.PI * 2;

// the rig (model space, metres): where the Body bone sits, a leg's length
// (shoulder / hip to hoof), the top of the saddle
const BODY = [0, 1.278, -0.09];
const LEG = 1.15;
const SEAT_TOP = 1.6;
// where the rider sits (the player's origin, ~0.8 m under the seat), in the
// frame of the horse's seat node (which rides on the Body bone)
export const HORSE_SEAT = [0, SEAT_TOP - BODY[1] - 0.8, -0.02];

// The barrel under the saddle (measured from the model): how far the coat is
// from a line along the body at y = GIRTH_Y, at z = −0.3 … 0.3 m (rows) and
// at −90° … 90° from straight up (15° apart; + toward +x).
const GIRTH_Y = 1.22;
const GIRTH = [
  [0.253, 0.281, 0.314, 0.359, 0.37, 0.379, 0.383, 0.379, 0.37, 0.359, 0.314, 0.281, 0.253],
  [0.228, 0.249, 0.283, 0.317, 0.337, 0.355, 0.361, 0.355, 0.337, 0.317, 0.283, 0.249, 0.228],
  [0.249, 0.261, 0.282, 0.292, 0.315, 0.335, 0.341, 0.335, 0.315, 0.292, 0.282, 0.261, 0.249],
  [0.27, 0.273, 0.276, 0.287, 0.298, 0.322, 0.327, 0.322, 0.298, 0.287, 0.276, 0.273, 0.27],
  [0.271, 0.269, 0.275, 0.279, 0.289, 0.316, 0.324, 0.316, 0.289, 0.279, 0.275, 0.269, 0.271],
  [0.257, 0.257, 0.264, 0.272, 0.311, 0.328, 0.339, 0.328, 0.311, 0.272, 0.264, 0.257, 0.257],
  [0.243, 0.244, 0.261, 0.277, 0.3, 0.358, 0.371, 0.358, 0.3, 0.277, 0.261, 0.244, 0.243],
];
function girth(z, th) {
  const fi = clamp((z + 0.3) / 0.1, 0, 5.999),
    i = Math.floor(fi),
    ti = fi - i;
  const fj = clamp((th + Math.PI / 2) / (Math.PI / 12), 0, 11.999),
    j = Math.floor(fj),
    tj = fj - j;
  const a = GIRTH[i][j] + (GIRTH[i][j + 1] - GIRTH[i][j]) * tj,
    b = GIRTH[i + 1][j] + (GIRTH[i + 1][j + 1] - GIRTH[i + 1][j]) * tj;
  return a + (b - a) * ti;
}

// ---------------------------------------------------------------- the saddle
// A blanket (each horse its own colour, a cream stripe down each side), the
// saddle on it (raised at the pommel and the cantle), stirrups on their
// leathers: one mesh, coloured by vertex, laid on the coat (the table above)
// in model space, hung off the Body bone.
const CLOTH = [
  [0.52, 0.12, 0.1],
  [0.16, 0.25, 0.46],
  [0.2, 0.36, 0.22],
  [0.62, 0.45, 0.16],
  [0.36, 0.18, 0.4],
];
function coloured(m, rgb) {
  const n = m.getTotalVertices(),
    c = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) c.set([rgb[0], rgb[1], rgb[2], 1], i * 4);
  m.setVerticesData(B.VertexBuffer.ColorKind, c);
  return m;
}
function sheet(name, z0, z1, th0, th1, off, rgb, lift = null, nz = 8, nt = 14) {
  const paths = [];
  for (let i = 0; i <= nz; i++) {
    const z = z0 + ((z1 - z0) * i) / nz,
      row = [];
    for (let j = 0; j <= nt; j++) {
      const th = th0 + ((th1 - th0) * j) / nt,
        r = girth(z, th) + off + (lift ? lift(z, th) : 0);
      row.push(new B.Vector3(Math.sin(th) * r, GIRTH_Y + Math.cos(th) * r, z));
    }
    paths.push(row);
  }
  return coloured(B.MeshBuilder.CreateRibbon(name, { pathArray: paths, sideOrientation: B.Mesh.DOUBLESIDE }, scene), rgb);
}
let saddleMat = null;
function buildSaddle(i) {
  const LEATHER = [0.3, 0.17, 0.08],
    IRON = [0.42, 0.42, 0.44],
    cloth = CLOTH[i % CLOTH.length];
  const parts = [
    sheet("hBlanket", -0.3, 0.27, -1.45, 1.45, 0.012, cloth),
    sheet("hTrim", -0.29, 0.26, 1.2, 1.38, 0.016, [0.86, 0.8, 0.64], null, 6, 2),
    sheet("hTrim", -0.29, 0.26, -1.38, -1.2, 0.016, [0.86, 0.8, 0.64], null, 6, 2),
    // the seat: the pommel up in front, the cantle behind, flaps down the sides
    sheet("hSeat", -0.2, 0.15, -1.15, 1.15, 0.022, LEATHER, (z, th) =>
      (sstep(-0.12, -0.2, z) * 0.07 + sstep(0.08, 0.15, z) * 0.05) * (1 - sstep(0.35, 0.75, Math.abs(th))),
    ),
  ];
  for (const s of [-1, 1]) {
    const th = s * 1.12,
      r = girth(0.02, th) + 0.03,
      x = Math.sin(th) * r + s * 0.012,
      y = GIRTH_Y + Math.cos(th) * r;
    const strap = B.MeshBuilder.CreateBox("hStrap", { width: 0.012, height: 0.42, depth: 0.035 }, scene);
    strap.position.set(x, y - 0.21, 0.02);
    parts.push(coloured(strap, LEATHER));
    const ring = B.MeshBuilder.CreateTorus("hIron", { diameter: 0.11, thickness: 0.014, tessellation: 12 }, scene);
    ring.rotation.x = Math.PI / 2;
    ring.position.set(x, y - 0.46, 0.02);
    parts.push(coloured(ring, IRON));
  }
  const m = B.Mesh.MergeMeshes(parts, true, true);
  m.name = "horseSaddle" + i;
  if (!saddleMat) {
    saddleMat = new B.StandardMaterial("horseSaddleM", scene);
    saddleMat.diffuseColor = new B.Color3(1, 1, 1);
    saddleMat.specularColor = new B.Color3(0.08, 0.07, 0.06);
    saddleMat.backFaceCulling = false;
  }
  m.material = saddleMat;
  m.isPickable = false;
  return m;
}

// ---------------------------------------------------------------- the gaits
// Where each leg's footfall comes in the stride (0…1), fore left, fore
// right, hind left, hind right; how much of the stride each foot is down.
const OFFS = [
  [0.25, 0.75, 0.0, 0.5], // walk: four even beats, a hind then the fore on that side
  [0.0, 0.5, 0.5, 0.0], // trot: diagonal pairs together
  [0.6, 0.48, 0.1, 0.0], // gallop (left lead): right hind, left hind, right fore, left fore
];
const DUTY = [0.62, 0.44, 0.3];
// strides a second, at speed v (m/s): slow steps turning on the spot
const freqAt = (v) => (v < 2.6 ? 0.5 + 0.27 * v : v < 7.5 ? 1.2 + 0.068 * (v - 2.6) : 1.53 + 0.035 * (v - 7.5));
// a leg's footfall, the gaits mixed (W: how much walk / trot / gallop), round the circle
function offAt(i, W) {
  let c = 0,
    s = 0;
  for (let g = 0; g < 3; g++) {
    const a = OFFS[g][i] * TAU;
    c += W[g] * Math.cos(a);
    s += W[g] * Math.sin(a);
  }
  return (Math.atan2(s, c) / TAU + 1) % 1;
}
// one leg at p (0…1) through its stride → [how far forward it reaches (rad),
// how folded (0…1)]. Down (p < duty): planted, swept back under the body;
// up: lifted, folded and swung forward again.
function legAt(p, duty, A, lift, out) {
  if (p < duty) {
    out[0] = A * (1 - (2 * p) / duty);
    out[1] = 0;
  } else {
    const u = (p - duty) / (1 - duty),
      s = u * u * (3 - 2 * u);
    out[0] = -A + 2 * A * s;
    out[1] = Math.sin(Math.PI * u) * lift;
  }
  return out;
}

// ---------------------------------------------------------------- the horses
const horses = [];
let mat = null,
  ridden = null,
  T = 0,
  seen = null; // (you, on foot: { x, z, onFoot } from isles.js)
export const horsesBuilt = () => horses.length;
export const horseList = () => horses; // (for the map, and tests)
const NAMES = ["Body", "Hips", "Chest", "Neck1", "Neck2", "Head", "Tail1", "Tail2", "Tail3"];
for (const k of ["L", "R"]) for (const b of ["FUp", "FFore", "FCan", "FPas", "HThi", "HGas", "HCan", "HPas"]) NAMES.push(b + k);

// parent: the isles' root (switched off with them); spots: [{ x, z, h }] (world)
export async function buildHorses(parent, spots) {
  for (let i = 0; i < spots.length; i++) {
    const res = await importGlb(HORSE.url, scene);
    if (!res) {
      console.info(`No ${HORSE.url}: no horses in the isles.`);
      return 0;
    }
    if (!mat) {
      mat = new B.StandardMaterial("horseM", scene);
      mat.diffuseTexture = new B.Texture(HORSE.skin, scene, false, false); // (the glTF way up, as the loader's own)
      mat.specularColor = new B.Color3(0.12, 0.1, 0.08);
      mat.specularPower = 22;
    }
    for (const g of res.animationGroups) g.dispose();
    const root = res.meshes[0];
    const holder = new B.TransformNode("horse" + i, scene);
    holder.parent = parent;
    holder.rotationQuaternion = new B.Quaternion();
    root.parent = holder;
    root.rotationQuaternion = new B.Quaternion();
    root.scaling.set(-1, 1, 1); // (glTF is right-handed: mirrored left-right)
    root.position.set(0, 0, 0);
    for (const m of res.meshes) {
      if (m === root) continue;
      if (m.material && m.material !== mat) m.material.dispose(false, true);
      m.material = mat;
      m.isPickable = false;
      // (room for the legs flung out, the head down to the grass)
      m.getBoundingInfo().reConstruct(new B.Vector3(-0.7, -0.3, -1.7), new B.Vector3(0.7, 2.6, 2.1));
    }
    const by = {};
    for (const n of root.getChildTransformNodes(false)) by[n.name] = n;
    const n = {};
    for (const k of NAMES) {
      const t = by[k];
      if (!t) throw new Error("horse.glb has no bone " + k);
      if (!t.rotationQuaternion) t.rotationQuaternion = new B.Quaternion();
      n[k] = t;
    }
    const saddle = buildSaddle(i);
    saddle.parent = n.Body;
    saddle.position.set(-BODY[0], -BODY[1], -BODY[2]);
    // the rider's seat: on the Body bone, but not mirrored
    const seat = new B.TransformNode("horseSeat" + i, scene);
    seat.parent = holder;
    seat.position.set(BODY[0], BODY[1], BODY[2]);
    const s = spots[i];
    const d = {
      i,
      holder,
      root,
      n,
      seat,
      saddle,
      x: s.x,
      y: 0,
      z: s.z,
      h: s.h,
      speed: 0,
      turn: 0,
      vy: 0,
      air: false,
      airK: 0,
      slope: 0,
      roll: 0,
      phase: Math.random(),
      amp: 0,
      W: [1, 0, 0],
      down: [true, true, true, true], // (each hoof on the ground: for the hoof-beats)
      graze: 0,
      grazeTo: 0,
      look: 0,
      lookTo: 0,
      lookT: 0,
      toss: 0, // (a head toss: 1 … 0)
      swishT: rr(2, 6),
      swish: 0,
      seed: Math.random() * 10,
      mode: "graze",
      modeT: rr(2, 12),
      tx: 0,
      tz: 0,
      fx: 0,
      fz: 0,
      home: { x: s.x, z: s.z },
      solid: null,
      solidAt: null,
      shown: true,
      dist: 0,
      pan: 0,
      voiceT: rr(8, 40),
      bump: 0,
      balk: false,
    };
    d.y = groundAt(d.x, d.z, isleRawH(d.x, d.z));
    pose(d, 0);
    setSolid(d, true);
    horses.push(d);
  }
  return horses.length;
}

// ---------------------------------------------------------------- the ground, and running into things
// the land (sea bed in the shallows), or the top of something low it can step onto
function groundAt(x, z, y) {
  let best = isleRawH(x, z);
  for (const s of query(x - 0.3, x + 0.3, z - 0.3, z + 0.3)) {
    if (s.maxY > y + 0.45 || s.maxY <= best) continue;
    if (circleHit(s, x, z, 0.3)) best = s.maxY;
  }
  return best;
}
// three circles down the body (nose to rump); pushed out of walls, houses,
// rocks... (not out of anything low enough to step over, or to clear in a jump)
const CIRC = [
  [0.85, 0.36],
  [0.05, 0.42],
  [-0.75, 0.38],
];
const _c = { x: 0, z: 0 };
function collide(d, p) {
  const fx = Math.sin(d.h),
    fz = Math.cos(d.h),
    clear = d.y + (d.air ? 0.35 : 0.45);
  let hit = 0;
  for (let it = 0; it < 2; it++)
    for (const [o, r] of CIRC) {
      _c.x = p.x + fx * o;
      _c.z = p.z + fz * o;
      for (const s of query(_c.x - r - 0.1, _c.x + r + 0.1, _c.z - r - 0.1, _c.z + r + 0.1)) {
        if (s.walkOver || s.maxY <= clear || s.minY >= d.y + 1.9) continue;
        const ox = _c.x,
          oz = _c.z;
        if (pushOut(s, _c, r)) {
          p.x += _c.x - ox;
          p.z += _c.z - oz;
          hit += Math.hypot(_c.x - ox, _c.z - oz);
        }
      }
      // trees and boulders (trunks: it walks under the branches)
      const ox = _c.x,
        oz = _c.z;
      if (pushCircle(_c, r, clear, d.y + 1.9)) {
        p.x += _c.x - ox;
        p.z += _c.z - oz;
        hit += Math.hypot(_c.x - ox, _c.z - oz);
      }
    }
  return hit;
}
// standing (or wandering) without a rider, it's something you bump into
function setSolid(d, on) {
  if (d.solid) removeSolid(d.solid);
  d.solid = on ? addSolidR(d.x, d.z, d.h, 0.32, 1.05, d.y, d.y + 1.75) : null;
  d.solidAt = on ? { x: d.x, z: d.z, h: d.h } : null;
}

// ---------------------------------------------------------------- moving
// want: the speed it's after (m/s, − backing); turnIn: −1 … 1 (+ to the
// right); jump: leap now (if it's going fast enough); brake: pulled up hard
const _p = { x: 0, z: 0 };
function step(d, dt, want, turnIn, jump = false, brake = false) {
  const R = HORSE,
    v = Math.abs(d.speed);
  d.bump = 0;
  d.balk = false;
  // turning: quick at a walk (on the spot, even), wide at a gallop, hardly at all in the air
  const rate = R.turn[0] + (R.turn[1] - R.turn[0]) * clamp(v / R.gallop, 0, 1);
  d.turn += (turnIn * rate * (d.air ? 0.25 : 1) - d.turn) * Math.min(1, dt * 6);
  d.h += d.turn * dt;
  // speed (nothing to push against in the air)
  if (!d.air) {
    const acc = want * d.speed < 0 || Math.abs(want) < Math.abs(d.speed) ? (brake ? 10 : 6) : v < R.canter ? 3.4 : 2.4;
    d.speed += clamp(want - d.speed, -acc * dt, acc * dt);
  }
  const fx = Math.sin(d.h),
    fz = Math.cos(d.h),
    dir = d.speed < 0 ? -1 : 1;
  _p.x = d.x + fx * d.speed * dt;
  _p.z = d.z + fz * d.speed * dt;
  // ahead: deep water, or a slope too steep → it won't go on
  if (Math.abs(d.speed) > 0.05 && !d.air) {
    const lx = _p.x + fx * dir * 1.1,
      lz = _p.z + fz * dir * 1.1,
      gl = groundAt(lx, lz, d.y),
      deep = isleRawH(lx, lz) < R.wade;
    if (deep || (gl - d.y) / 1.1 > R.steep) {
      _p.x = d.x;
      _p.z = d.z;
      d.speed *= Math.max(0, 1 - dt * 8);
      d.balk = true;
    }
  }
  if (d.solid) d.solid.off = true; // (not out of its own box)
  const hit = collide(d, _p);
  if (d.solid) d.solid.off = false;
  if (hit > 0.004) {
    // into a wall: pulled up (at speed, with a jolt)
    if (v > 5) d.bump = v;
    d.speed *= Math.max(0, 1 - dt * (v > 5 ? 12 : 5));
  }
  d.x = _p.x;
  d.z = _p.z;
  // up and down: following the ground, jumping, falling off edges
  const gF = groundAt(d.x + fx * 0.65, d.z + fz * 0.65, d.y),
    gB = groundAt(d.x - fx * 0.75, d.z - fz * 0.75, d.y),
    g = Math.max((gF + gB) / 2, groundAt(d.x, d.z, d.y) - 0.15);
  if (d.air) {
    d.vy -= R.gravity * dt;
    d.y += d.vy * dt;
    if (d.y <= g && d.vy < 0) {
      if (d.vy < -7) d.bump = -d.vy; // (a hard landing)
      d.y = g;
      d.vy = 0;
      d.air = false;
      d.landT = 0.25;
    }
  } else if (jump && v > 1.5) {
    d.air = true;
    d.vy = R.jump;
    d.y += 0.02;
  } else if (g < d.y - 0.7) {
    d.air = true; // (off an edge)
    d.vy = 0;
  } else d.y += (g - d.y) * Math.min(1, dt * 14);
  d.slope += (clamp(Math.atan2(gF - gB, 1.4), -0.4, 0.4) * (d.air ? 0 : 1) - d.slope) * Math.min(1, dt * 8);
  // leaning into the turns
  d.roll += (clamp(d.turn * d.speed * 0.035, -0.18, 0.18) - d.roll) * Math.min(1, dt * 5);
}

// ---------------------------------------------------------------- posing
const _l = [0, 0];
function rot(node, rx, ry = 0, rz = 0) {
  B.Quaternion.RotationYawPitchRollToRef(ry, rx, rz, node.rotationQuaternion);
}
function pose(d, dt) {
  const n = d.n,
    v = Math.abs(d.speed);
  // which gait (and how much of the next one)
  const wT = sstep(2.3, 3.3, v),
    wG = sstep(7.0, 9.5, v);
  const W = d.W;
  W[0] = 1 - wT;
  W[1] = wT * (1 - wG);
  W[2] = wG;
  // (turning on the spot, it steps round)
  const vs = Math.max(v, Math.abs(d.turn) * 0.8 * (d.air ? 0 : 1));
  const f = freqAt(vs),
    duty = W[0] * DUTY[0] + W[1] * DUTY[1] + W[2] * DUTY[2];
  if (!d.air) d.phase = (d.phase + f * dt * (d.speed < -0.05 ? -1 : 1) + 1) % 1;
  const A = vs < 0.03 ? 0 : Math.min(0.55, Math.asin(Math.min(0.95, (vs * duty) / (2 * f * LEG))));
  d.amp += (A - d.amp) * Math.min(1, dt * 5);
  const lift = clamp(vs / 1.2, 0, 1) * (1 + 0.25 * W[2]);
  d.airK += ((d.air ? 1 : 0) - d.airK) * Math.min(1, dt * (d.air ? 10 : 6));
  const k = d.airK,
    fall = sstep(1.5, -2.5, d.vy);
  const ph = d.phase * TAU,
    slope = d.slope;
  // the legs (counter to the body's tilt on a slope, so they stand upright)
  const hard = 0.3 + 0.7 * clamp(v / 12, 0, 1);
  for (let i = 0; i < 4; i++) {
    const p = (d.phase + offAt(i, W)) % 1;
    legAt(p, duty, d.amp, lift, _l);
    const a = _l[0],
      fl = _l[1];
    const down = p < duty;
    if (down && !d.down[i] && !d.air && vs > 0.2 && d.dist < 60) sfx.hoof(d.dist, d.pan, hard);
    d.down[i] = down;
    const k1 = 1 - k;
    if (i < 2) {
      const s = i === 0 ? "L" : "R";
      rot(n["FUp" + s], k1 * (-a * 0.75 + slope) + k * -0.55);
      rot(n["FFore" + s], k1 * (-a * 0.25 - fl * 0.35) + k * -0.4);
      rot(n["FCan" + s], k1 * fl * 1.25 + k * 1.7);
      rot(n["FPas" + s], k1 * fl * 0.85 + k * 0.9);
    } else {
      const s = i === 2 ? "L" : "R";
      rot(n["HThi" + s], k1 * (-a * 0.8 + slope) + k * (0.45 - 0.7 * fall));
      rot(n["HGas" + s], k1 * fl * 0.45 + k * 0.5 * fall);
      rot(n["HCan" + s], k1 * -fl * 0.85 + k * -0.9 * fall);
      rot(n["HPas" + s], k1 * fl * 0.9 + k * (0.2 + 0.6 * fall));
    }
  }
  // the body: bobbing with the stride (twice a stride walking and trotting,
  // a rocking-horse swing at the gallop; mostly up from where it stands, so
  // the planted hooves don't sink), a little lower for the longer strides,
  // nose up leaving the ground and down coming in to land
  const go = clamp(vs / 1.5, 0, 1);
  const bob =
    (W[0] * 0.012 * (0.4 + Math.cos(2 * ph)) + W[1] * 0.035 * (0.4 + Math.cos(2 * ph + 0.5)) + W[2] * 0.06 * (0.4 + Math.cos(ph + 1.2))) * go * (1 - k) +
    0.004 * Math.sin(T * 1.6 + d.seed) * (1 - go) -
    0.35 * LEG * (1 - Math.cos(d.amp)) * (1 - k);
  const pitch = -slope + W[2] * 0.07 * Math.sin(ph + 0.4) * clamp(vs / 8, 0, 1) * (1 - k) - 0.22 * clamp(d.vy / HORSE.jump, -1, 1) * k;
  n.Body.position.set(BODY[0], BODY[1] + bob, BODY[2]);
  rot(n.Body, pitch);
  d.seat.position.set(BODY[0], BODY[1] + bob, BODY[2]);
  d.seat.rotation.x = pitch;
  // grazing, looking round, tossing its head; the neck nodding with the stride
  d.graze += (d.grazeTo - d.graze) * Math.min(1, dt * 1.4);
  if ((d.lookT -= dt) < 0 && d !== ridden) {
    d.lookT = rr(2, 6);
    if (!d.watching) d.lookTo = d.graze > 0.5 ? 0 : rr(-0.6, 0.6);
  }
  const lookTo = d === ridden ? clamp(d.turn * 0.35, -0.5, 0.5) : d.lookTo;
  d.look += (lookTo - d.look) * Math.min(1, dt * 3);
  d.toss = Math.max(0, d.toss - dt * 1.4);
  const g = d.graze,
    toss = Math.sin(Math.PI * d.toss) * (d.toss > 0 ? 1 : 0);
  const nod = (W[0] * 0.07 * Math.sin(2 * ph) + W[1] * 0.03 * Math.sin(2 * ph) + W[2] * 0.16 * Math.sin(ph + 2.0)) * go;
  const reach = (W[0] * 0.1 + W[1] * 0.05 + W[2] * 0.24) * go;
  // (the head stays about level when the body tips: on a slope, rocking in
  // the gallop; grazing, it reaches just as far down)
  const steady = -pitch * (0.6 + 0.4 * g);
  rot(n.Neck1, 0.95 * g + reach + nod - 0.45 * toss - 0.1 * k + steady, -0.45 * d.look);
  rot(n.Neck2, 0.55 * g + nod * 0.4 + 0.2 * toss, -0.35 * d.look);
  rot(n.Head, 0.5 * g + 0.05 * Math.sin(T * 8 + d.seed) * g - W[2] * 0.12 * go + 0.25 * toss, -0.25 * d.look);
  // the tail: hanging, swaying, now and then a swish (at flies); lifted and
  // streaming out behind at the gallop and in a jump
  if ((d.swishT -= dt) < 0) {
    d.swishT = rr(2.5, 8);
    d.swish = 1;
  }
  d.swish = Math.max(0, d.swish - dt * 1.3);
  const sw = Math.sin(d.swish * Math.PI * 3) * d.swish * 0.5 + 0.06 * Math.sin(T * 1.3 + d.seed) + W[0] * go * 0.08 * Math.sin(ph);
  const up = W[1] * go * 0.15 + W[2] * go * 0.6 + k * 0.5;
  rot(n.Tail1, up, 0, sw * 0.6);
  rot(n.Tail2, up * 0.35, 0, sw);
  rot(n.Tail3, up * 0.2 + W[2] * go * 0.1 * Math.sin(ph * 2), 0, sw * 0.8);
  // where it stands, which way it faces, leaning into the turns
  d.holder.position.set(d.x, d.y, d.z);
  B.Quaternion.RotationYawPitchRollToRef(d.h, 0, -d.roll, d.holder.rotationQuaternion);
}

// ---------------------------------------------------------------- left to themselves
function setMode(d, m, t) {
  d.mode = m;
  d.modeT = t ?? (m === "graze" ? rr(6, 18) : rr(3, 9));
}
function think(d, dt) {
  d.modeT -= dt;
  let want = 0,
    turnIn = 0;
  if (d.mode === "flee") {
    // away from the fright: a gallop, then a trot, then it calms down
    const a = Math.atan2(d.x - d.fx, d.z - d.fz);
    turnIn = clamp(angDiff(a, d.h) * 2, -1, 1);
    want = d.modeT > 2.5 ? HORSE.gallop * 0.7 : HORSE.canter * 0.6;
    if (d.balk) d.fx = d.x - Math.sin(d.h + 1.5) * 5; // (cornered: off to the side)
    if (d.modeT <= 0) {
      d.home = { x: d.x, z: d.z };
      setMode(d, "stand");
    }
  } else if (d.mode === "walk") {
    // a few steps somewhere near its spot
    const dx = d.tx - d.x,
      dz = d.tz - d.z,
      dist = Math.hypot(dx, dz),
      off = angDiff(Math.atan2(dx, dz), d.h);
    turnIn = clamp(off * 1.5, -1, 1);
    want = Math.abs(off) > 1.1 ? 0.25 : HORSE.walk * 0.75;
    if (dist < 0.7 || d.modeT <= 0 || d.balk) setMode(d, Math.random() < 0.6 ? "graze" : "stand");
  } else if (d.modeT <= 0) {
    const r = Math.random();
    if (r < 0.3) {
      const away = Math.hypot(d.x - d.home.x, d.z - d.home.z);
      const a = away > 4 ? Math.atan2(d.home.x - d.x, d.home.z - d.z) + rr(-0.5, 0.5) : rr(0, TAU),
        s = rr(2, 5);
      d.tx = d.x + Math.sin(a) * s;
      d.tz = d.z + Math.cos(a) * s;
      setMode(d, "walk", 10);
    } else setMode(d, r < 0.7 ? "graze" : "stand");
  }
  // you, on foot and close: it looks up at you (and doesn't walk into you)
  d.watching = false;
  if (seen && seen.onFoot) {
    const dx = seen.x - d.x,
      dz = seen.z - d.z,
      dist = Math.hypot(dx, dz);
    if (dist < 7 && d.mode !== "flee") {
      const off = angDiff(Math.atan2(dx, dz), d.h);
      d.watching = Math.abs(off) < 1.6;
      if (d.watching) {
        d.lookTo = clamp(off, -0.8, 0.8);
        if (d.mode === "graze" && dist < 4) setMode(d, "stand", rr(3, 6));
      }
      if (dist < 2.6 && Math.abs(off) < 0.8) want = Math.min(want, 0);
    }
  }
  d.grazeTo = d.mode === "graze" ? 1 : 0;
  step(d, dt, want, turnIn);
  // its box follows it
  const sa = d.solidAt;
  if (!sa || Math.hypot(d.x - sa.x, d.z - sa.z) > 0.25 || Math.abs(angDiff(d.h, sa.h)) > 0.12) setSolid(d, true);
  // a snort now and then (a whinny, more rarely), when you're near enough to hear
  if ((d.voiceT -= dt) < 0) {
    d.voiceT = rr(15, 45);
    if (d.dist < 35) Math.random() < 0.25 ? sfx.neigh(d.dist, d.pan) : sfx.snort(d.dist, d.pan);
  }
}

// ---------------------------------------------------------------- per frame (the riderless ones)
// cam: the camera (what's near enough to draw / pose / hear)
export function updateHorses(dt, cam) {
  if (!horses.length) return;
  T += dt;
  const c = cam.position,
    right = cam.getDirection(B.Axis.X);
  for (const d of horses) {
    const dx = d.x - c.x,
      dz = d.z - c.z,
      dist = Math.hypot(dx, dz);
    d.dist = dist;
    d.pan = dist > 0.5 ? clamp((dx * right.x + dz * right.z) / dist, -1, 1) : 0;
    if (d === ridden) continue;
    const shown = dist < HORSE.shown;
    if (shown !== d.shown) {
      d.shown = shown;
      d.holder.setEnabled(shown);
    }
    if (!shown) continue;
    if (dist < HORSE.think) think(d, dt);
    if (dist < HORSE.posed) pose(d, dt);
  }
}
// isles.js: where you are ({ x, z, onFoot }), for the horses to notice you
export function noticeHorses(pl) {
  seen = pl;
}
// gunfire, an explosion, a dragon's fire...: the horses near it bolt
export function scareHorses(x, z, r) {
  for (const d of horses) {
    if (d === ridden || Math.hypot(d.x - x, d.z - z) > r) continue;
    if (d.mode !== "flee" && d.dist < 120) sfx.neigh(d.dist, d.pan);
    d.fx = x;
    d.fz = z;
    d.toss = 1;
    setMode(d, "flee", rr(5, 7));
  }
}

// ---------------------------------------------------------------- riding one
// The horse (not ridden, standing on the ground) whose side you're beside,
// from its shoulder to its rump → the horse, or null
export function horseNear(x, y, z) {
  let best = null,
    bd = 1.7;
  for (const d of horses) {
    if (d === ridden || d.air || !d.shown || Math.abs(y - d.y) > 1.3) continue;
    const fx = Math.sin(d.h),
      fz = Math.cos(d.h),
      dx = x - d.x,
      dz = z - d.z,
      along = clamp(dx * fx + dz * fz, -0.9, 1.0);
    const dist = Math.hypot(dx - fx * along, dz - fz * along);
    if (dist < bd) {
      bd = dist;
      best = d;
    }
  }
  return best;
}
function info(d) {
  const v = d.speed;
  const gait = d.air
    ? "jumping"
    : v < -0.1
      ? "backing up"
      : v < 0.15
        ? "standing"
        : v < 2.6
          ? "walking"
          : v < 7.2
            ? "trotting"
            : v < 10.5
              ? "cantering"
              : "galloping";
  return { horse: d, x: d.x, y: d.y, z: d.z, h: d.h, speed: d.speed, air: d.air, gait, balk: d.balk, bump: d.bump, seat: d.seat };
}
// You're on: it's yours to ride until you get down
export function mountHorse(d) {
  ridden = d;
  setSolid(d, false);
  d.mode = "ridden";
  d.grazeTo = 0;
  d.watching = false;
  d.lookTo = 0;
  sfx.snort(0, 0);
  return info(d);
}
let jumpHeld = false;
// keys: the pressed keys (by code) → { x, y, z, h, speed, air, gait, balk
// (it won't go on: deep water / too steep), bump (ran into something at
// this speed, or landed hard), seat (the node the rider sits on) }
export function rideHorse(dt, keys) {
  const d = ridden;
  T += dt;
  const fwd = keys.KeyW || keys.ArrowUp,
    back = keys.KeyS || keys.ArrowDown,
    fast = keys.ShiftLeft || keys.ShiftRight;
  let want = 0;
  if (fwd) want = fast ? HORSE.gallop : HORSE.canter;
  else if (back) want = d.speed > 0.4 ? 0 : -HORSE.back; // (pulled up, then backing)
  const turnIn = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0);
  const jump = !!keys.Space && !jumpHeld;
  jumpHeld = !!keys.Space;
  // (Space standing still: it tosses its head and whinnies)
  if (jump && Math.abs(d.speed) < 1.5 && !d.air && d.toss <= 0) {
    d.toss = 1;
    sfx.neigh(0, 0);
  }
  step(d, dt, want, turnIn, jump, back && d.speed > 0.4);
  if (d.air && d.vy > HORSE.jump - 0.5 && d.jumpSaid !== true) {
    d.jumpSaid = true;
    sfx.snort(0, 0);
  }
  if (!d.air) d.jumpSaid = false;
  if (d.landT > 0) {
    // the four hooves coming down
    d.landT = 0;
    sfx.hoof(0, 0, 1);
    sfx.hoof(0, 0, 0.8);
  }
  d.dist = 0;
  d.pan = 0;
  pose(d, dt);
  return info(d);
}
export function horseNeigh() {
  if (!ridden) return;
  ridden.toss = 1;
  sfx.neigh(0, 0);
}
// You're off: it stands where you left it (and wanders round there)
export function dismountHorse() {
  const d = ridden;
  if (!d) return;
  ridden = null;
  d.home = { x: d.x, z: d.z };
  d.turn = 0;
  setMode(d, "stand", rr(3, 6));
  setSolid(d, true);
}
