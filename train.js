// train.js — the Sea Line: a steam train from London to the castle cove.
//
// Two stations, one in each world. London's is a pier on its eastern
// waterfront (a ramp up from the street end, an arch with the sign "Train
// to Wizardry School"); the castle's is a platform out past the end of the
// boathouse jetty in the cove. From each, the track runs out over the sea on
// a low trestle: London's east into the sea mist (MIST.e), the castle's out of
// the cove to open water (found by a search over the isles' sea, so it never
// runs over land).
//
// A ride is two legs and nothing to steer: out along one line into the mist
// (13 s), across (main.js realmJump: the fade and the loading screen), and in
// along the other to its platform (15 s); about 30 s in all. The camera cuts
// between set shots: watching it pull out from the platform, alongside, high
// behind it running into the mist; then low over the water as it comes, high
// behind it with the castle ahead, and from the platform as it pulls in.
//
// Each line has its own train, parked at its platform: the one you board
// runs out into the mist (and is back at its platform when you're gone), the
// one at the far end brings you in.
//
// Paths are [x, z] polylines with arc length s from the platform end (s = 0)
// out to sea (s = L). Cars are placed by their two bogies on the path.
import { scene, query, circleHit, addSolidR } from "./engine.js";
import { ISLE, MIST, isleRawH } from "./realm.js";
import { CASTLE, BOAT_GATE, BOAT_DIR } from "./castleLayout.js";
import { castleInfo } from "./castle.js";
import { roadDist } from "./roads.js";
import * as sfx from "./sound.js";

export const TRAIN = {
  name: "the Sea Line",
  railY: 0.85, // m: the top of the rails over the sea
  platY: 1.25, // m: the platforms (the boathouse jetty's height)
  platLen: 92, // m of platform beside the track, from s = 0
  plat: [1.7, 9.6], // m: the platform's near and far edges, right of the track (facing out to sea)
  // On the train ~30 s: a leg out to the mist, the passage across open sea
  // (seaPassage.js — while the far world is switched in behind it: longer if
  // that takes longer), a leg in to the far platform, and the hold there.
  legT: { city: 11, isle: 11 }, // s per leg
  passage: 6, // s at least, out on the open sea
  accel: 0.35, // the part of a leg spent getting up to speed (or slowing to a stop)
  hold: 1.6, // s at the platform before you get off
};
const B = BABYLON;
const PI = Math.PI;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;

// ---------------------------------------------------------------- paths
// Catmull-Rom through control points, a point every ~step m
function spline(P, step) {
  const out = [];
  for (let i = 0; i < P.length - 1; i++) {
    const p0 = P[Math.max(i - 1, 0)],
      p1 = P[i],
      p2 = P[i + 1],
      p3 = P[Math.min(i + 2, P.length - 1)];
    const n = Math.max(2, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / step));
    for (let k = 0; k < n; k++) {
      const t = k / n,
        t2 = t * t,
        t3 = t2 * t;
      const f = (a, b, c, d) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  out.push(P[P.length - 1].slice());
  return out;
}
function makePath(pts) {
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  return { pts, cum, L: cum[cum.length - 1] };
}
// the point s along it (straight on past either end): out { x, z, h }
function at(path, s, out = {}) {
  const { pts, cum, L } = path;
  let i;
  if (s <= 0) i = 0;
  else if (s >= L) i = pts.length - 2;
  else {
    let lo = 0,
      hi = pts.length - 1;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (cum[m] <= s) lo = m;
      else hi = m;
    }
    i = lo;
  }
  const a = pts[i],
    b = pts[i + 1],
    seg = cum[i + 1] - cum[i] || 1,
    t = (s - cum[i]) / seg;
  out.x = a[0] + (b[0] - a[0]) * t;
  out.z = a[1] + (b[1] - a[1]) * t;
  out.h = Math.atan2(b[0] - a[0], b[1] - a[1]);
  return out;
}
// (x, z) as (along, right) in the frame of the path's start (facing out)
function frameOf(line, x, z) {
  const p = at(line.path, 0),
    fx = Math.sin(p.h),
    fz = Math.cos(p.h);
  const dx = x - p.x,
    dz = z - p.z;
  return { a: dx * fx + dz * fz, r: dx * fz - dz * fx };
}
// world point at (along, right) of the path's start
function fromFrame(line, a, r) {
  const p = at(line.path, 0),
    fx = Math.sin(p.h),
    fz = Math.cos(p.h);
  return { x: p.x + fx * a + fz * r, z: p.z + fz * a - fx * r, h: p.h };
}

// ---------------------------------------------------------------- materials
let M = null;
function mats() {
  if (M) return M;
  const m = (name, hex, spec = 0.08, emis = null) => {
    const s = new B.StandardMaterial("train_" + name, scene);
    s.diffuseColor = B.Color3.FromHexString(hex);
    s.specularColor = new B.Color3(spec, spec, spec);
    if (emis) s.emissiveColor = B.Color3.FromHexString(emis);
    return s;
  };
  M = {
    green: m("green", "#1f4a3b", 0.25),
    black: m("black", "#19191b", 0.2),
    brass: m("brass", "#b8923c", 0.6),
    steel: m("steel", "#8a8d92", 0.5),
    red: m("red", "#7a221c", 0.15),
    cream: m("cream", "#e2d4ae", 0.1),
    roof: m("roof", "#3a3a40", 0.1),
    glass: m("glass", "#2a2a2c", 0.4, "#6a5230"),
    coal: m("coal", "#121212", 0.05),
    lamp: m("lamp", "#fff2c8", 0.1, "#ffe9b0"),
    timber: m("timber", "#5c4a3a", 0.05),
    sleeper: m("sleeper", "#3b2e24", 0.03),
    rail: m("rail", "#70747a", 0.6),
    pier: m("pier", "#463a31", 0.03),
    plank: m("plank", "#7a6248", 0.04),
    stone: m("stone", "#8d877c", 0.05),
    sign: m("sign", "#1f3d33", 0.1),
  };
  return M;
}

// ---------------------------------------------------------------- building blocks
// Parts by material, merged into one mesh (one sub-mesh per material).
function kit() {
  const parts = {};
  const put = (k, mesh) => (parts[k] ||= []).push(mesh);
  return {
    box(k, x0, y0, z0, x1, y1, z1) {
      const b = B.MeshBuilder.CreateBox("p", { width: x1 - x0, height: y1 - y0, depth: z1 - z0 }, scene);
      b.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
      put(k, b);
    },
    // a cylinder along z (squash: its height over its width)
    cylZ(k, x, y, z0, z1, r, n = 16, squash = 1) {
      const c = B.MeshBuilder.CreateCylinder("p", { height: z1 - z0, diameter: 2 * r, tessellation: n }, scene);
      c.rotation.x = PI / 2;
      c.scaling.z = squash; // (local z is the world's up once turned)
      c.position.set(x, y, (z0 + z1) / 2);
      put(k, c);
    },
    // a cylinder along x (a wheel)
    cylX(k, x0, x1, y, z, r, n = 14) {
      const c = B.MeshBuilder.CreateCylinder("p", { height: x1 - x0, diameter: 2 * r, tessellation: n }, scene);
      c.rotation.z = PI / 2;
      c.position.set((x0 + x1) / 2, y, z);
      put(k, c);
    },
    cylY(k, x, z, y0, y1, r, n = 12, rTop = null) {
      const c = B.MeshBuilder.CreateCylinder("p", { height: y1 - y0, diameterBottom: 2 * r, diameterTop: 2 * (rTop ?? r), tessellation: n }, scene);
      c.position.set(x, (y0 + y1) / 2, z);
      put(k, c);
    },
    ring(k, y, z, r, t) {
      const c = B.MeshBuilder.CreateTorus("p", { diameter: 2 * r, thickness: t, tessellation: 20 }, scene);
      c.rotation.x = PI / 2;
      c.position.set(0, y, z);
      put(k, c);
    },
    done(name, parent) {
      const M_ = mats(),
        list = [];
      for (const k in parts) {
        const m = parts[k].length > 1 ? B.Mesh.MergeMeshes(parts[k], true, true) : parts[k][0];
        if (parts[k].length === 1) m.bakeCurrentTransformIntoVertices();
        m.material = M_[k];
        list.push(m);
      }
      const out = B.Mesh.MergeMeshes(list, true, true, undefined, false, true);
      out.name = name;
      out.parent = parent;
      out.isPickable = false;
      return out;
    },
  };
}
// a pair of wheels on an axle (each side), at z, radius r
function wheels(K, z, r, gauge = 0.72) {
  for (const s of [-1, 1]) {
    K.cylX("black", s * gauge - 0.07, s * gauge + 0.07, r, z, r);
    K.cylX("steel", s * gauge - 0.075, s * gauge + 0.075, r, z, r * 0.3, 8);
  }
}

// ---------------------------------------------------------------- the train
// Cars in their own frames: +z forward, y = 0 at the top of the rails.
// off: from the train's front to the car's front; len: its length.
const CARS = [
  { kind: "engine", len: 13 },
  { kind: "tender", len: 7 },
  { kind: "carriage", len: 16 },
  { kind: "carriage", len: 16 },
  { kind: "carriage", len: 16 },
];
{
  let o = 0;
  for (const c of CARS) {
    c.off = o;
    o += c.len + 0.8;
  }
  TRAIN.length = o - 0.8;
}
function engineMesh(name, parent) {
  const K = kit();
  K.box("black", -1.45, 1.25, -6.3, 1.45, 1.45, 6.3); // the footplate
  K.box("black", -0.85, 0.5, -6, 0.85, 1.25, 6); // the frames
  for (const z of [-2.3, -0.1, 2.1]) wheels(K, z, 0.82, 1.02);
  for (const z of [4.3, 5.4]) wheels(K, z, 0.42);
  wheels(K, -4.9, 0.5);
  for (const s of [-1, 1]) {
    K.box("steel", s * 1.17 - 0.04, 0.74, -2.4, s * 1.17 + 0.04, 0.9, 2.2); // the coupling rods
    K.cylZ("black", s * 1.2, 0.95, 3.6, 5.0, 0.34); // the cylinders
    K.box("brass", s * 1.42 - 0.01, 1.7, -6.2, s * 1.42 + 0.01, 1.76, -2.5); // lining on the cab
    K.box("glass", s * 1.42 - 0.02, 2.65, -5.6, s * 1.42 + 0.02, 3.45, -4.3); // cab windows
  }
  K.cylZ("green", 0, 2.45, -2.3, 4.6, 0.9, 20); // the boiler
  for (const z of [-1.2, 1.0, 3.2]) K.ring("brass", 2.45, z, 0.92, 0.07);
  K.cylZ("black", 0, 2.45, 4.6, 6.1, 0.95, 20); // the smokebox
  K.cylZ("black", 0, 2.45, 6.1, 6.2, 0.8, 20);
  K.cylY("black", 0, 5.4, 3.2, 4.25, 0.25, 12, 0.3); // the chimney
  K.cylY("black", 0, 5.4, 4.25, 4.42, 0.36);
  K.cylY("brass", 0, 2.1, 3.2, 3.7, 0.36); // the dome
  K.cylY("brass", 0, 2.1, 3.7, 3.82, 0.3, 12, 0.15);
  K.cylY("brass", 0, -1.0, 3.2, 3.55, 0.14); // the safety valve
  K.box("green", -1.4, 1.45, -6.3, 1.4, 4.0, -2.4); // the cab
  K.box("glass", -1.0, 3.0, -2.39, -0.45, 3.6, -2.36);
  K.box("glass", 0.45, 3.0, -2.39, 1.0, 3.6, -2.36);
  K.box("black", -1.55, 4.0, -6.55, 1.55, 4.16, -2.2); // its roof
  K.box("red", -1.45, 0.95, 6.1, 1.45, 1.5, 6.42); // the buffer beam
  for (const s of [-1, 1]) K.cylZ("steel", s * 0.95, 1.22, 6.42, 6.85, 0.17, 10);
  K.box("lamp", -0.22, 3.35, 5.85, 0.22, 3.72, 6.2); // the lamp
  return K.done(name, parent);
}
function tenderMesh(name, parent) {
  const K = kit();
  K.box("black", -1.45, 1.2, -3.5, 1.45, 1.42, 3.5);
  K.box("black", -0.85, 0.45, -3.3, 0.85, 1.2, 3.3);
  for (const z of [-2.2, 0, 2.2]) wheels(K, z, 0.5);
  K.box("green", -1.4, 1.42, -3.3, 1.4, 3.05, 3.3);
  K.box("coal", -1.2, 3.05, -2.4, 1.2, 3.45, 3.0);
  for (const s of [-1, 1]) K.box("brass", s * 1.42 - 0.01, 1.65, -3.2, s * 1.42 + 0.01, 1.71, 3.2);
  return K.done(name, parent);
}
function carriageMesh(name, parent) {
  const K = kit();
  K.box("black", -1.3, 0.95, -7.9, 1.3, 1.25, 7.9); // the underframe
  for (const bz of [-5.6, 5.6]) {
    K.box("black", -1.0, 0.4, bz - 1.5, 1.0, 0.95, bz + 1.5); // a bogie
    for (const dz of [-1.0, 1.0]) wheels(K, bz + dz, 0.45);
  }
  K.box("green", -1.45, 1.25, -7.8, 1.45, 2.3, 7.8);
  K.box("cream", -1.45, 2.3, -7.8, 1.45, 3.25, 7.8);
  K.cylZ("roof", 0, 3.22, -7.95, 7.95, 1.5, 20, 0.32);
  for (const s of [-1, 1]) {
    K.box("brass", s * 1.46 - 0.01, 2.27, -7.7, s * 1.46 + 0.01, 2.32, 7.7);
    for (let z = -6.5; z <= 6.6; z += 1.86) K.box("glass", s * 1.46 - 0.02, 2.45, z - 0.62, s * 1.46 + 0.02, 3.1, z + 0.62);
  }
  for (const s of [-1, 1]) K.box("black", -0.7, 1.25, s * 7.8, 0.7, 3.2, s * 8.15); // the gangways
  return K.done(name, parent);
}
// a puff of white steam (a soft round texture, shared)
let puffTex = null;
function smoke(emitter) {
  if (!puffTex) {
    puffTex = new B.DynamicTexture("trainPuff", { width: 64, height: 64 }, scene, false);
    const c = puffTex.getContext(),
      g = c.createRadialGradient(32, 32, 2, 32, 32, 31);
    g.addColorStop(0, "rgba(255,255,255,0.9)");
    g.addColorStop(0.5, "rgba(255,255,255,0.45)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    c.fillStyle = g;
    c.fillRect(0, 0, 64, 64);
    puffTex.hasAlpha = true;
    puffTex.update();
  }
  const ps = new B.ParticleSystem("trainSmoke", 500, scene);
  ps.particleTexture = puffTex;
  ps.emitter = emitter;
  ps.minEmitBox = new B.Vector3(-0.15, 0, -0.15);
  ps.maxEmitBox = new B.Vector3(0.15, 0.1, 0.15);
  ps.color1 = new B.Color4(0.95, 0.95, 0.95, 0.75);
  ps.color2 = new B.Color4(0.8, 0.8, 0.82, 0.6);
  ps.colorDead = new B.Color4(0.75, 0.75, 0.78, 0);
  ps.minSize = 1.0;
  ps.maxSize = 2.0;
  ps.addSizeGradient(0, 0.8);
  ps.addSizeGradient(1, 4.5);
  ps.minLifeTime = 1.6;
  ps.maxLifeTime = 3.2;
  ps.emitRate = 6;
  ps.direction1 = new B.Vector3(-0.4, 4, -0.4);
  ps.direction2 = new B.Vector3(0.4, 6, 0.4);
  ps.minEmitPower = 0.8;
  ps.maxEmitPower = 1.4;
  ps.gravity = new B.Vector3(0, 0.6, 0);
  ps.blendMode = B.ParticleSystem.BLENDMODE_STANDARD;
  ps.start();
  return ps;
}
function makeTrain(name, parent) {
  const cars = CARS.map((c, i) => {
    const node = new B.TransformNode(`${name}Car${i}`, scene);
    node.parent = parent;
    node.rotationQuaternion = new B.Quaternion();
    const mk = c.kind === "engine" ? engineMesh : c.kind === "tender" ? tenderMesh : carriageMesh;
    mk(`${name}${c.kind}${i}`, node);
    return { ...c, node };
  });
  // (the smoke's emitter: a speck at the chimney's top)
  const chimney = B.MeshBuilder.CreateBox(name + "Chimney", { size: 0.01 }, scene);
  chimney.isVisible = false;
  chimney.isPickable = false;
  chimney.parent = cars[0].node;
  chimney.position.set(0, 4.45, 5.4);
  return { cars, chimney, smoke: smoke(chimney), shown: true };
}
// The train with its front at s, running out (dir 1: toward s = L) or in
// (dir −1: toward s = 0)
const _a = {},
  _b = {};
function poseTrain(T, path, sFront, dir) {
  for (const c of T.cars) {
    const s0 = sFront - dir * (c.off + c.len * 0.18),
      s1 = sFront - dir * (c.off + c.len * 0.82);
    at(path, s0, _a);
    at(path, s1, _b);
    // (front bogie → the way the car faces)
    const h = Math.atan2(_a.x - _b.x, _a.z - _b.z);
    c.node.position.set((_a.x + _b.x) / 2, TRAIN.railY, (_a.z + _b.z) / 2);
    B.Quaternion.RotationYawPitchRollToRef(h, 0, 0, c.node.rotationQuaternion);
  }
}
function showTrain(T, on) {
  if (T.shown === on) return;
  T.shown = on;
  for (const c of T.cars) c.node.setEnabled(on);
  T.smoke.emitRate = on ? 6 : 0;
}

// ---------------------------------------------------------------- the track
// Thin instances (one draw each): the deck on its piers, the sleepers, the
// rails. From s = −2 (the buffer stop) out to s = L + 40.
function thin(mesh, mats) {
  const buf = new Float32Array(mats.length * 16);
  mats.forEach((m, i) => m.copyToArray(buf, i * 16));
  mesh.thinInstanceSetBuffer("matrix", buf, 16, true);
  mesh.thinInstanceRefreshBoundingInfo();
  mesh.isPickable = false;
  mesh.freezeWorldMatrix();
}
function buildTrack(path, parent, name) {
  const Mt = mats(),
    Y = TRAIN.railY,
    deck = [],
    rails = [],
    sleepers = [],
    piers = [];
  const q = new B.Quaternion(),
    one = new B.Vector3(),
    v = new B.Vector3();
  const put = (list, x, y, z, h, sx, sy, sz) => {
    B.Quaternion.RotationYawPitchRollToRef(h, 0, 0, q);
    one.set(sx, sy, sz);
    v.set(x, y, z);
    list.push(B.Matrix.Compose(one, q, v));
  };
  const end = path.L + TRAIN.length + 15; // (room for a train setting out from the far end)
  for (let s = -2; s < end; s += 4) {
    const a = at(path, s, {}),
      b = at(path, Math.min(s + 4, end), {});
    const len = Math.hypot(b.x - a.x, b.z - a.z) + 0.04,
      h = Math.atan2(b.x - a.x, b.z - a.z),
      mx = (a.x + b.x) / 2,
      mz = (a.z + b.z) / 2,
      rx = Math.cos(h),
      rz = -Math.sin(h);
    put(deck, mx, Y - 0.445, mz, h, 3.2, 0.35, len);
    for (const sd of [-0.72, 0.72]) put(rails, mx + rx * sd, Y - 0.075, mz + rz * sd, h, 0.09, 0.15, len);
  }
  for (let s = -1.5; s < end; s += 0.9) {
    const p = at(path, s, {});
    put(sleepers, p.x, Y - 0.21, p.z, p.h, 2.5, 0.12, 0.26);
  }
  for (let s = 0; s < end; s += 12) {
    const p = at(path, s, {}),
      rx = Math.cos(p.h),
      rz = -Math.sin(p.h);
    for (const sd of [-1.25, 1.25]) put(piers, p.x + rx * sd, (Y - 0.6 - 8) / 2, p.z + rz * sd, p.h, 0.45, Y - 0.6 + 8, 0.45);
  }
  const mk = (list, mat, geo) => {
    geo.material = mat;
    geo.parent = parent;
    thin(geo, list);
  };
  mk(deck, Mt.timber, B.MeshBuilder.CreateBox(name + "Deck", { size: 1 }, scene));
  mk(rails, Mt.rail, B.MeshBuilder.CreateBox(name + "Rails", { size: 1 }, scene));
  mk(sleepers, Mt.sleeper, B.MeshBuilder.CreateBox(name + "Sleepers", { size: 1 }, scene));
  mk(piers, Mt.pier, B.MeshBuilder.CreateCylinder(name + "Piers", { height: 1, diameter: 1, tessellation: 6 }, scene));
  // the buffer stop at the platform end
  const K = kit();
  K.box("red", -1.2, 0, -0.3, 1.2, 1.1, 0.3);
  K.box("black", -1.0, -0.4, -0.6, 1.0, 0.1, 0.6);
  const stop = K.done(name + "Stop", parent),
    p0 = at(path, -1.2);
  stop.position.set(p0.x, Y, p0.z);
  stop.rotation.y = p0.h;
}

// ---------------------------------------------------------------- the stations
// a sign board (two faces, so it reads from both sides)
function signBoard(name, lines, w, h, parent) {
  const tex = new B.DynamicTexture(name + "Tex", { width: 1024, height: Math.round((1024 * h) / w) }, scene, true);
  const c = tex.getContext(),
    W = tex.getSize().width,
    H = tex.getSize().height;
  c.fillStyle = "#1f3d33";
  c.fillRect(0, 0, W, H);
  c.strokeStyle = "#c9a24a";
  c.lineWidth = 14;
  c.strokeRect(14, 14, W - 28, H - 28);
  c.fillStyle = "#f1dfa6";
  c.textAlign = "center";
  c.textBaseline = "middle";
  lines.forEach((t, i) => {
    const big = i === 0;
    c.font = `${big ? "bold " : ""}${Math.round(H * (big ? 0.34 : 0.17))}px Georgia, serif`;
    c.fillText(t, W / 2, H * (lines.length === 1 ? 0.5 : big ? 0.4 : 0.76), W - 70);
  });
  tex.update();
  const mat = new B.StandardMaterial(name + "Mat", scene);
  mat.diffuseTexture = tex;
  mat.emissiveColor = new B.Color3(0.35, 0.33, 0.28);
  mat.specularColor = new B.Color3(0, 0, 0);
  const node = new B.TransformNode(name, scene);
  node.parent = parent;
  for (const s of [0, PI]) {
    const p = B.MeshBuilder.CreatePlane(name + "Face", { width: w, height: h }, scene);
    p.material = mat;
    p.parent = node;
    p.rotation.y = s;
    p.position.z = s ? 0.03 : -0.03;
    p.isPickable = false;
  }
  return node;
}
// the platform: a timber deck on piers beside the track (s 0 … platLen), a
// canopy over its far half, lamps, and the station's name board
function buildPlatform(line, parent) {
  const [r0, r1] = TRAIN.plat,
    PY = TRAIN.platY,
    L = TRAIN.platLen;
  const mid = fromFrame(line, L / 2, (r0 + r1) / 2);
  // the deck (one straight run) and what you stand on
  const K = kit();
  K.box("plank", -(r1 - r0) / 2, PY - 0.3, -L / 2, (r1 - r0) / 2, PY, L / 2);
  K.box("stone", -(r1 - r0) / 2, PY - 0.32, -L / 2, -(r1 - r0) / 2 + 0.35, PY + 0.02, L / 2); // the edge by the track
  for (let a = -L / 2 + 2; a <= L / 2 - 2; a += 6)
    for (const x of [-(r1 - r0) / 2 + 0.5, (r1 - r0) / 2 - 0.5]) K.cylY("pier", x, a, -8, PY - 0.3, 0.22, 6);
  // the canopy: posts down the far side, a pitched roof over the platform
  const cx = (r1 - r0) / 2 - 1.2;
  for (let a = -L / 2 + 6; a <= L / 2 - 6; a += 8) K.cylY("black", cx, a, PY, PY + 3.6, 0.1, 8);
  K.box("roof", -(r1 - r0) / 2 + 0.6, PY + 3.6, -L / 2 + 4, (r1 - r0) / 2, PY + 3.75, L / 2 - 4);
  K.box("brass", -(r1 - r0) / 2 + 0.55, PY + 3.5, -L / 2 + 4, -(r1 - r0) / 2 + 0.65, PY + 3.62, L / 2 - 4);
  // lamps along it
  for (let a = -L / 2 + 10; a <= L / 2 - 10; a += 16) {
    K.cylY("black", cx - 0.6, a, PY, PY + 2.9, 0.05, 6);
    K.box("lamp", cx - 0.78, PY + 2.9, a - 0.18, cx - 0.42, PY + 3.3, a + 0.18);
  }
  // benches
  for (let a = -L / 2 + 18; a <= L / 2 - 18; a += 16) {
    K.box("timber", cx - 0.25, PY + 0.42, a - 1.1, cx + 0.25, PY + 0.5, a + 1.1);
    K.box("timber", cx + 0.2, PY + 0.5, a - 1.1, cx + 0.28, PY + 0.95, a + 1.1);
  }
  const deck = K.done(line.id + "Platform", parent);
  // (built along z, its near edge at −x: turned to run along the path, the
  // near edge toward the track)
  deck.position.set(mid.x, 0, mid.z);
  deck.rotation.y = mid.h;
  deck.freezeWorldMatrix();
  const solid = addSolidR(mid.x, mid.z, mid.h, (r1 - r0) / 2, L / 2, -2, PY);
  solid.walkOver = true;
  // the name board, hung from the canopy halfway along, across the platform
  const sb = signBoard(line.id + "Sign", line.sign, 4.6, 1.05, parent),
    sp = fromFrame(line, L / 2 - 14, (r0 + r1) / 2 - 0.4);
  sb.position.set(sp.x, PY + 2.85, sp.z);
  sb.rotation.y = sp.h;
  const sb2 = signBoard(line.id + "Sign2", line.sign, 4.6, 1.05, parent),
    sp2 = fromFrame(line, 12, (r0 + r1) / 2 - 0.4);
  sb2.position.set(sp2.x, PY + 2.85, sp2.z);
  sb2.rotation.y = sp2.h;
}
// steps (2 m each, rising evenly) from (x0, z0) at height y0 to the platform
// end at (x1, z1): each stood on, never walked into
function buildRamp(line, x0, z0, y0, x1, z1, parent) {
  const len = Math.hypot(x1 - x0, z1 - z0),
    n = Math.max(4, Math.round(len / 2)),
    h = Math.atan2(x1 - x0, z1 - z0),
    K = kit();
  const fx = Math.sin(h),
    fz = Math.cos(h);
  for (let i = 0; i < n; i++) {
    const a0 = (len * i) / n,
      a1 = (len * (i + 1)) / n,
      top = y0 + ((TRAIN.platY - y0) * (i + 1)) / n;
    K.box("plank", -2, top - 0.25, a0, 2, top, a1 + 0.02);
    K.cylY("pier", -1.7, (a0 + a1) / 2, -6, top - 0.25, 0.15, 6);
    K.cylY("pier", 1.7, (a0 + a1) / 2, -6, top - 0.25, 0.15, 6);
    const cx = x0 + fx * (a0 + a1) / 2,
      cz = z0 + fz * (a0 + a1) / 2;
    const s = addSolidR(cx, cz, h, 2, (a1 - a0) / 2 + 0.01, -2, top);
    s.walkOver = true;
  }
  const m = K.done(line.id + "Ramp", parent);
  m.position.set(x0, 0, z0);
  m.rotation.y = h;
  m.freezeWorldMatrix();
}

// ---------------------------------------------------------------- the lines
const lines = {};
export const trainLines = () => lines; // (for the map, and tests)
function makeLine(id, realm, path, sign, label, parent) {
  const line = { id, realm, path: makePath(path), sign, label, parent, train: null };
  lines[id] = line;
  buildTrack(line.path, parent, id);
  buildPlatform(line, parent);
  line.train = makeTrain(id + "Train", parent);
  line.parked = { s: TRAIN.length + 5, dir: 1 }; // (waiting to go out)
  poseTrain(line.train, line.path, line.parked.s, line.parked.dir);
  return line;
}

// London: a pier station off the eastern waterfront where a street comes
// down to the shore (and nothing's built in the way), the track running
// east out to the mist. ground(x, z): the city's ground height.
export function buildCityLine(ground) {
  const parent = new B.TransformNode("seaLineCity", scene);
  const X_SHORE = 1596,
    X0 = 1632;
  const free = (x, z, r) => {
    for (const s of query(x - r, x + r, z - r, z + r)) {
      if (s.maxY <= 0.3 || s.minY >= 3) continue;
      if (circleHit(s, x, z, r)) return false;
    }
    return true;
  };
  let pick = null;
  const zs = [];
  for (let z = 0; z <= 440; z += 6) zs.push(z, -z);
  for (const zr of zs) {
    // a street within reach of the shore here?
    let xr = null;
    for (let x = X_SHORE; x > 1480; x -= 2)
      if (roadDist(x, zr) < 0) {
        xr = x;
        break;
      }
    if (xr === null) continue;
    let ok = true;
    for (let x = xr; x <= X0 + TRAIN.platLen + 40 && ok; x += 2) ok = free(x, zr, 2.2);
    // (the track's corridor beside the platform, out to sea)
    const zt = zr + (TRAIN.plat[0] + TRAIN.plat[1]) / 2;
    for (let x = X0 - 4; x <= X0 + 400 && ok; x += 3) ok = free(x, zt, 2.5);
    if (ok) {
      pick = { zr, zt, xr };
      break;
    }
  }
  if (!pick) {
    console.warn("train: no clear waterfront for London's station");
    pick = { zr: 0, zt: (TRAIN.plat[0] + TRAIN.plat[1]) / 2, xr: X_SHORE };
  }
  const { zr, zt } = pick;
  // the track: straight beside the platform, then easing north-east out to the mist
  const P = spline(
    [
      [X0, zt],
      [X0 + 50, zt],
      [X0 + TRAIN.platLen, zt],
      [X0 + 150, zt],
      [1960, zt + 45],
      [2120, zt + 70],
      [MIST.e + 90, zt + 60],
    ],
    2,
  );
  const line = makeLine("seaLineCity", false, P, ["Train to Wizardry School", "The Sea Line · to the castle across the sea"], "Board the train to Wizardry School", parent);
  // the way up from the street: a ramp onto the platform's shore end, an arch over its foot
  const g0 = Math.max(0, ground(X_SHORE, zr));
  buildRamp(line, X_SHORE, zr, g0 + 0.05, X0, zr, parent);
  const K = kit();
  for (const s of [-1, 1]) K.box("black", -0.18, 0, s * 2.4 - 0.18, 0.18, 4.6, s * 2.4 + 0.18);
  K.box("black", -0.2, 4.5, -2.6, 0.2, 4.75, 2.6);
  const arch = K.done("seaLineArch", parent);
  arch.position.set(X_SHORE - 0.5, g0, zr);
  arch.freezeWorldMatrix();
  const sign = signBoard("seaLineArchSign", ["Train to Wizardry School", "The Sea Line · platform ahead"], 4.6, 1.15, parent);
  sign.position.set(X_SHORE - 0.5, g0 + 3.75, zr);
  sign.rotation.y = PI / 2;
  line.street = { x: pick.xr, z: zr };
  line.own = true;
  line.ramp = { x0: X_SHORE, x1: X0, z: zr, y0: g0 + 0.05 };
  // (past the city's edge: the strip of sea round the pier you may walk or swim in)
  line.pierBox = { z0: zr - 12, z1: zt + 8, x1: X0 + TRAIN.platLen + 8 };
  line.mark = { x: X_SHORE - 0.5, z: zr, name: "Sea Line station", desc: "Train to Wizardry School · up the ramp onto the pier, then E on the platform" };
  return line;
}

// The castle cove: the platform carries the boathouse jetty on out into the
// cove; the track runs on out beside it and then, by the shortest way over
// open water, out to sea. root: the isles' root.
export function buildIsleLine(root) {
  const st = castleInfo.steps;
  if (!st) throw new Error("train: the castle has no boathouse steps");
  const ux = BOAT_DIR[0],
    uz = BOAT_DIR[1];
  const O = [ISLE.x + CASTLE.u + BOAT_GATE[0], ISLE.z + CASTLE.v + BOAT_GATE[1]];
  // the jetty's frame: a out along it, b to its left
  const J = (a, b) => [O[0] + a * ux - b * uz, O[1] + a * uz + b * ux];
  // (the platform runs on from the jetty's end, its far edge in line with
  // the jetty's side at b = −2; the track beside it, to the jetty's left
  // looking out, is on a train's right as it goes out: b = −2 + plat[1])
  const s0 = st.len,
    tb = -2 + TRAIN.plat[1];
  const P0 = J(s0 + 26, tb),
    straight = 130;
  const Q = J(s0 + 26 + straight, tb);
  let landHit = 0;
  for (let a = 0; a <= straight; a += 4) {
    const p = J(s0 + 26 + a, tb);
    if (isleRawH(p[0], p[1]) > -0.3) landHit++;
  }
  if (landHit) console.warn(`train: the cove's straight runs over ${landHit} spots of shallows`);
  const route = seaRoute(Q, 650);
  const ctrl = [P0, J(s0 + 26 + 50, tb), J(s0 + 26 + TRAIN.platLen, tb), Q, ...route.slice(1)];
  const line = makeLine("seaLineIsle", "isle", spline(ctrl, 3), ["Castle Cove", "The Sea Line · trains to London"], "Board the train to London", root);
  const m = fromFrame(line, 8, (TRAIN.plat[0] + TRAIN.plat[1]) / 2);
  line.mark = { x: m.x, z: m.z, name: "Castle Cove station", desc: "Trains to London · past the end of the boathouse jetty" };
  // the one here has just come in (facing the shore)
  line.parked = { s: 5, dir: -1 };
  poseTrain(line.train, line.path, line.parked.s, line.parked.dir);
  return line;
}

// ---------------------------------------------------------------- a way out to sea
// Over the isles' sea from (x, z): the shortest way (8-way grid, 16 m cells)
// that keeps 32 m clear of land, to open water — 300 m from any land, at
// least minLen along. → [x, z] points (simplified), starting at (x, z).
function seaRoute(start, minLen) {
  const C = 16,
    N = 340,
    ox = start[0] - (N * C) / 2,
    oz = start[1] - (N * C) / 2;
  const wx = (i) => ox + (i + 0.5) * C,
    wz = (j) => oz + (j + 0.5) * C;
  const NN = N * N,
    land = new Uint8Array(NN),
    dl = new Float32Array(NN);
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const k = j * N + i;
      land[k] = isleRawH(wx(i), wz(j)) > -1.2 ? 1 : 0;
      dl[k] = land[k] ? 0 : 1e9;
    }
  // distance to land (cells): two chamfer passes
  const R2 = Math.SQRT2;
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const k = j * N + i;
      if (i > 0) dl[k] = Math.min(dl[k], dl[k - 1] + 1);
      if (j > 0) {
        dl[k] = Math.min(dl[k], dl[k - N] + 1);
        if (i > 0) dl[k] = Math.min(dl[k], dl[k - N - 1] + R2);
        if (i < N - 1) dl[k] = Math.min(dl[k], dl[k - N + 1] + R2);
      }
    }
  for (let j = N - 1; j >= 0; j--)
    for (let i = N - 1; i >= 0; i--) {
      const k = j * N + i;
      if (i < N - 1) dl[k] = Math.min(dl[k], dl[k + 1] + 1);
      if (j < N - 1) {
        dl[k] = Math.min(dl[k], dl[k + N] + 1);
        if (i < N - 1) dl[k] = Math.min(dl[k], dl[k + N + 1] + R2);
        if (i > 0) dl[k] = Math.min(dl[k], dl[k + N - 1] + R2);
      }
    }
  const si = clamp(Math.floor((start[0] - ox) / C), 0, N - 1),
    sj = clamp(Math.floor((start[1] - oz) / C), 0, N - 1),
    sk = sj * N + si;
  const near = (k) => Math.hypot((k % N) - si, Math.floor(k / N) - sj) * C < 220;
  const pass = (k) => !land[k] && (dl[k] >= 2 || near(k));
  // Dijkstra (a binary heap of [cost, cell])
  const g = new Float32Array(NN).fill(Infinity),
    prev = new Int32Array(NN).fill(-1),
    done = new Uint8Array(NN);
  const hc = [],
    hk = [];
  const push = (c, k) => {
    let i = hc.length;
    hc.push(c);
    hk.push(k);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (hc[p] <= hc[i]) break;
      [hc[p], hc[i]] = [hc[i], hc[p]];
      [hk[p], hk[i]] = [hk[i], hk[p]];
      i = p;
    }
  };
  const pop = () => {
    const k = hk[0],
      lc = hc.pop(),
      lk = hk.pop();
    if (hc.length) {
      hc[0] = lc;
      hk[0] = lk;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1,
          r = l + 1;
        let m = i;
        if (l < hc.length && hc[l] < hc[m]) m = l;
        if (r < hc.length && hc[r] < hc[m]) m = r;
        if (m === i) break;
        [hc[m], hc[i]] = [hc[i], hc[m]];
        [hk[m], hk[i]] = [hk[i], hk[m]];
        i = m;
      }
    }
    return k;
  };
  g[sk] = 0;
  push(0, sk);
  let goal = -1,
    best = sk;
  while (hc.length) {
    const k = pop();
    if (done[k]) continue;
    done[k] = 1;
    if (dl[k] > dl[best] || (dl[k] === dl[best] && g[k] > g[best])) best = k;
    if (g[k] * C >= minLen && dl[k] * C >= 300) {
      goal = k;
      break;
    }
    const i = k % N,
      j = (k - i) / N;
    for (let dj = -1; dj <= 1; dj++)
      for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue;
        const ni = i + di,
          nj = j + dj;
        if (ni < 0 || nj < 0 || ni >= N || nj >= N) continue;
        const nk = nj * N + ni;
        if (done[nk] || !pass(nk)) continue;
        const c = g[k] + (di && dj ? R2 : 1);
        if (c < g[nk]) {
          g[nk] = c;
          prev[nk] = k;
          push(c, nk);
        }
      }
  }
  if (goal < 0) {
    console.warn("train: no open water found from the cove; going as far out as it can");
    goal = best;
  }
  const cells = [];
  for (let k = goal; k >= 0; k = prev[k]) cells.push(k);
  cells.reverse();
  const pts = cells.map((k) => [wx(k % N), wz(Math.floor(k / N))]);
  pts[0] = start.slice();
  // pulled straight where the water allows (sampled every 8 m)
  const clear = (p, q) => {
    const L = Math.hypot(q[0] - p[0], q[1] - p[1]);
    for (let d = 0; d <= L; d += 8) {
      const x = p[0] + ((q[0] - p[0]) * d) / L,
        z = p[1] + ((q[1] - p[1]) * d) / L;
      const i = Math.floor((x - ox) / C),
        j = Math.floor((z - oz) / C);
      if (i < 0 || j < 0 || i >= N || j >= N) return false;
      const k = j * N + i;
      if (land[k] || (dl[k] < 1.5 && !near(k))) return false;
    }
    return true;
  };
  const out = [pts[0]];
  let a = 0;
  while (a < pts.length - 1) {
    let b = pts.length - 1;
    while (b > a + 1 && !clear(pts[a], pts[b])) b--;
    // (long straights broken up, so the spline keeps to them)
    const p = pts[a],
      q = pts[b],
      L = Math.hypot(q[0] - p[0], q[1] - p[1]),
      n = Math.max(1, Math.round(L / 160));
    for (let t = 1; t <= n; t++) out.push([p[0] + ((q[0] - p[0]) * t) / n, p[1] + ((q[1] - p[1]) * t) / n]);
    a = b;
  }
  return out;
}

// ---------------------------------------------------------------- standing on it
// On a Sea Line station (its platform, or London's ramp up to it) at (x, z),
// height y? (It stands over the sea: you're on it, not in the water.)
export function onSeaLinePier(x, z, y) {
  for (const id in lines) {
    const l = lines[id],
      f = frameOf(l, x, z);
    if (f.a > -0.5 && f.a < TRAIN.platLen + 0.5 && f.r > TRAIN.plat[0] - 0.3 && f.r < TRAIN.plat[1] + 0.3 && y > TRAIN.platY - 0.8) return true;
    const rp = l.ramp;
    if (rp && x >= rp.x0 - 0.5 && x <= rp.x1 + 0.5 && Math.abs(z - rp.z) <= 2.3) {
      const top = rp.y0 + (TRAIN.platY - rp.y0) * clamp((x - rp.x0) / (rp.x1 - rp.x0), 0, 1);
      if (y > top - 0.8) return true;
    }
  }
  return false;
}
// London's pier reaches out past the city's edge: the strip you may walk
// (or swim) in out there ({ z0, z1, x1 }), or null
export const seaLinePier = () => (lines.seaLineCity && lines.seaLineCity.pierBox) || null;

// ---------------------------------------------------------------- for the maps
// realm: false (the city) or "isle" → [{ x, z, name, desc, track: [[x, z]…] }]
// (the track every ~10 m, from the platform out to sea)
export function trainMapData(realm) {
  const out = [];
  for (const id in lines) {
    const l = lines[id];
    if (l.realm !== realm || !l.mark) continue;
    const track = [];
    for (let s = 0; s <= l.path.L; s += 10) {
      const p = at(l.path, s);
      track.push([p.x, p.z]);
    }
    out.push({ ...l.mark, track });
  }
  return out;
}

// ---------------------------------------------------------------- per frame (the trains waiting)
// realm: the world you're in (false: the city, "isle", null: indoors)
export function updateTrains(dt, realm) {
  for (const id in lines) {
    const l = lines[id],
      on = realm === l.realm;
    showTrain(l.train, on);
    // (London's station, signs and all, only while you're in the city; the
    // cove's goes with the isles' root)
    if (l.own && l.parent.isEnabled(false) !== on) l.parent.setEnabled(on);
    if (!(ride && ride.leg.line === l)) l.train.smoke.emitRate = on ? 6 : 0;
  }
}

// ---------------------------------------------------------------- boarding
// The station whose platform you're standing on (in this world) → its line
// ({ label, ... }), or null
export function stationNear(x, y, z, realm) {
  if (ride) return null;
  for (const id in lines) {
    const l = lines[id];
    if (l.realm !== realm || Math.abs(y - TRAIN.platY) > 1.1) continue;
    const f = frameOf(l, x, z);
    if (f.a > -1 && f.a < TRAIN.platLen && f.r > TRAIN.plat[0] - 0.6 && f.r < TRAIN.plat[1] + 0.6) return l;
  }
  return null;
}

// ---------------------------------------------------------------- the ride
let ride = null;
export const riding = () => !!ride;
// the part of a leg covered by u (0 … 1): speeding up at the start (out) or
// slowing to a stop at the end (in)
function travel(u, out) {
  const p = TRAIN.accel,
    v = 1 / (1 - p / 2);
  const f = (w) => (w < p ? (v * w * w) / (2 * p) : v * (p / 2 + (w - p)));
  return out ? f(u) : 1 - f(1 - u);
}
function legPose(g) {
  const u = clamp(g.t / g.T, 0, 1),
    k = travel(u, g.out);
  return g.out ? lerp(g.s0, g.line.path.L, k) : lerp(g.line.path.L, 5, k);
}
// Off from line `from` (you're aboard). → the first state (as rideStep)
export function beginRide(from) {
  const mk = (line, out) => ({ line, out, T: TRAIN.legT[line.realm === "isle" ? "isle" : "city"], t: 0, s0: TRAIN.length + 5, sF: 0, whistled: false });
  // (the far end's line is found once you're across: the isles are only
  // built the first time you go there)
  ride = { legs: [mk(from, true), null], to: from.realm === "isle" ? false : "isle", mk, li: 0, phase: "run", hold: 0, chuffT: 0, shot: -1 };
  ride.leg = ride.legs[0];
  // (the one you boarded turned round to face out, if it had come in)
  from.parked = { s: TRAIN.length + 5, dir: 1 };
  poseTrain(from.train, from.path, from.parked.s, 1);
  sfx.trainWhistle(0, 0, true);
  return rideStep(0);
}
// dt: seconds → { phase: "run" | "jump" (cross now, to: the world) |
// "arrived", x, y, z (the engine), h, speed }
const _p = {};
export function rideStep(dt) {
  const R = ride,
    g = R.leg;
  if (R.phase === "run") {
    g.t += dt;
    const before = g.sF;
    g.sF = legPose(g);
    R.speed = dt > 0 ? Math.abs(g.sF - before) / dt : 0;
    poseTrain(g.line.train, g.line.path, g.sF, g.out ? 1 : -1);
    // steam: thick when pulling away, and chuffing as it goes
    g.line.train.smoke.emitRate = 10 + Math.min(70, R.speed * 1.4);
    R.chuffT -= dt;
    if (R.chuffT <= 0 && R.speed > 0.5) {
      sfx.chuff(clamp(1 - R.speed / 90, 0.25, 1), 0);
      R.chuffT = clamp(2.2 / (1 + R.speed / 4), 0.09, 0.6);
    }
    if (!g.out && !g.whistled && g.t > g.T - 5) {
      g.whistled = true;
      sfx.trainWhistle(0, 0, false);
    }
    if (g.t >= g.T) {
      if (g.out) R.phase = "jump";
      else {
        R.phase = "hold";
        R.speed = 0;
      }
    }
  } else if (R.phase === "hold") {
    R.hold += dt;
    if (R.hold >= TRAIN.hold) R.phase = "arrived";
  }
  const e = R.leg.line.train.cars[0].node.position;
  at(R.leg.line.path, R.leg.sF, _p);
  return {
    phase: R.phase,
    to: R.to,
    x: e.x,
    y: TRAIN.railY + 1.3,
    z: e.z,
    h: R.leg.out ? _p.h : _p.h + PI,
    speed: R.speed || 0,
  };
}
// Across (called while the screen is black, the other world switched on):
// the train you left is back at its platform; the one at this end sets out
// toward you from the edge of the mist. → where the engine is ({ x, y, z })
export function rideJumped() {
  const R = ride,
    g0 = R.legs[0];
  g0.line.parked = { s: TRAIN.length + 5, dir: 1 };
  poseTrain(g0.line.train, g0.line.path, g0.line.parked.s, 1);
  const to = R.to === "isle" ? lines.seaLineIsle : lines.seaLineCity;
  if (!to) return null;
  R.legs[1] = R.mk(to, false);
  R.li = 1;
  R.leg = R.legs[1];
  R.phase = "run";
  R.shot = -1;
  const g = R.leg;
  g.sF = g.line.path.L;
  poseTrain(g.line.train, g.line.path, g.sF, -1);
  const e = g.line.train.cars[0].node.position;
  return { x: e.x, y: TRAIN.railY + 1.3, z: e.z };
}
// You're off: on the platform by the first carriage's door, facing the
// shore. (Called when it has arrived, or to cut a ride short.) → { x, y, z, h }
export function endRide() {
  const R = ride;
  if (!R) return null;
  const g = R.leg,
    l = g.line;
  if (R.phase !== "arrived" && R.phase !== "hold") {
    // (cut short: everything back where it waits)
    for (const x of R.legs) if (x) poseTrain(x.line.train, x.line.path, x.line.parked.s, x.line.parked.dir);
  } else l.parked = { s: 5, dir: -1 };
  ride = null;
  const p = fromFrame(l, 30, TRAIN.plat[0] + 1.6);
  return { x: p.x, y: TRAIN.platY, z: p.z, h: p.h + PI, line: l };
}

// ---------------------------------------------------------------- the camera
// The set shots, cut between: leaving, from the platform, then alongside,
// then high behind it into the mist; arriving, low over the water, then high
// behind it with the land ahead, then from the platform as it pulls in.
// → { px, py, pz, tx, ty, tz, fov }
const SHOTS_OUT = [
  [0.3, "platform"],
  [0.62, "alongside"],
  [1, "behind"],
];
const SHOTS_IN = [
  [0.35, "low"],
  [0.66, "ahead"],
  [1, "platform"],
];
const CAM = { px: 0, py: 0, pz: 0, tx: 0, ty: 0, tz: 0, fov: 1, cut: false };
export function rideCamera() {
  const R = ride;
  if (!R) return null;
  const g = R.leg,
    u = R.phase === "hold" || R.phase === "arrived" ? 1 : clamp(g.t / g.T, 0, 1);
  const list = g.out ? SHOTS_OUT : SHOTS_IN;
  let i = 0;
  while (i < list.length - 1 && u > list[i][0]) i++;
  CAM.cut = i !== R.shot;
  R.shot = i;
  const shot = list[i][1],
    k = clamp((u - (i ? list[i - 1][0] : 0)) / (list[i][0] - (i ? list[i - 1][0] : 0)), 0, 1);
  const e = g.line.train.cars[0].node.position,
    E = { x: e.x, y: TRAIN.railY, z: e.z };
  at(g.line.path, g.sF, _p);
  const H = g.out ? _p.h : _p.h + PI,
    fx = Math.sin(H),
    fz = Math.cos(H),
    rx = Math.cos(H),
    rz = -Math.sin(H);
  const set = (px, py, pz, tx, ty, tz, fov) => {
    CAM.px = px;
    CAM.py = py;
    CAM.pz = pz;
    CAM.tx = tx;
    CAM.ty = ty;
    CAM.tz = tz;
    CAM.fov = fov;
  };
  if (shot === "platform") {
    // on the platform, past where the engine stands when it's in
    const p = fromFrame(g.line, TRAIN.length + 26, TRAIN.plat[1] - 1.2);
    set(p.x, TRAIN.platY + 1.9, p.z, E.x, E.y + 2.2, E.z, 0.9);
  } else if (shot === "alongside") {
    set(E.x + rx * 13 - fx * (4 + 8 * k), E.y + 4.2, E.z + rz * 13 - fz * (4 + 8 * k), E.x + fx * 14, E.y + 1.8, E.z + fz * 14, 0.95);
  } else if (shot === "behind") {
    set(E.x - fx * (40 + 10 * k) - rx * 9, E.y + 15, E.z - fz * (40 + 10 * k) - rz * 9, E.x + fx * 60, E.y, E.z + fz * 60, 1.0);
  } else if (shot === "low") {
    // ahead of it and to one side, just over the waves: it comes on and past
    const a = 34 - 52 * k;
    set(E.x + fx * a - rx * 12, 1.9, E.z + fz * a - rz * 12, E.x, E.y + 2.0, E.z, 0.95);
  } else {
    // high behind it, looking on ahead to where it's going
    set(E.x - fx * 28 + rx * 10, E.y + 13, E.z - fz * 28 + rz * 10, E.x + fx * 220, E.y + 22, E.z + fz * 220, 1.05);
  }
  return CAM;
}
