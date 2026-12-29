// guns.js — the guns you can carry: what each one does, and its model, both
// the one in the character's hand (third person) and the one in front of the
// camera (first person).
//
//   pistol         quick, accurate, the one you start with
//   smg            very fast, a little wild, short range
//   shotgun        a spray of 8 pellets: devastating close, useless far
//   rifle          an assault rifle: fast, hard-hitting, accurate when aimed
//   sniper         slow, a scope (aim to look down it), drops anyone in one shot
//
// All of them are yours from the start; G (or the gun button on a touch
// screen) goes to the next one, R reloads (and an empty magazine reloads by
// itself). The ammunition beyond the magazine never runs out.
//
// Each model is a few boxes merged into one mesh (one draw), coloured by
// vertex colour, so carrying five costs no more than carrying one.

import { litMat, hex } from "./engine.js";

export const GUN_ORDER = ["pistol", "smg", "shotgun", "rifle", "sniper"];

// rate: seconds between shots · dmg: per pellet (an officer takes 10, a tactical one 18, a mugger 3; a
// head takes HEADSHOT times that) · pellets · range (m) · mag / reload (s;
// shell: one round at a time instead, s each)
// spread (radians): down the sights · hipSpread: from the hip · moveSpread:
// added walking (twice that running) · bloom / bloomMax: how fast and how far
// spraying opens it
// up / side: how far a shot throws the view (radians) · settle: how fast it
// comes back · ads: seconds to bring the sights up · aimFov: zoom aimed
// back / tip: how far the gun itself jumps back and up in your hands
// dot: a red dot sight · two: held in both hands · loud: how far people hear it (m) · knock: push
export const HEADSHOT = 4;
export const GUNS = {
  pistol: {
    name: "Pistol", short: "Pistol", desc: "Quick and accurate",
    rate: 0.16, dmg: 1, pellets: 1, range: 260, mag: 15, reload: 1.3, dot: true,
    spread: 0.001, hipSpread: 0.012, moveSpread: 0.01, bloom: 0.22, bloomMax: 0.022,
    up: 0.016, side: 0.005, settle: 9, ads: 0.13, aimFov: 0.72, back: 0.05, tip: 0.2,
    shake: 0, two: false, loud: 45, knock: 1,
  },
  smg: {
    name: "SMG", short: "SMG", desc: "A storm of bullets, up close",
    rate: 0.075, dmg: 1, pellets: 1, range: 130, mag: 32, reload: 1.7, dot: true,
    spread: 0.007, hipSpread: 0.024, moveSpread: 0.006, bloom: 0.09, bloomMax: 0.02,
    up: 0.0066, side: 0.0055, settle: 8, ads: 0.15, aimFov: 0.68, back: 0.03, tip: 0.05,
    shake: 0, two: true, loud: 45, knock: 1,
  },
  shotgun: {
    name: "Shotgun", short: "Shotgun", desc: "Eight pellets a shot — get close",
    rate: 0.9, dmg: 1, pellets: 8, range: 42, mag: 6, reload: 2.4, shell: 0.4, dot: true,
    spread: 0.055, hipSpread: 0.075, moveSpread: 0.006, bloom: 0, bloomMax: 0,
    up: 0.062, side: 0.012, settle: 5.5, ads: 0.2, aimFov: 0.74, back: 0.12, tip: 0.28,
    shake: 0.2, two: true, loud: 60, knock: 2.2,
  },
  rifle: {
    name: "Assault rifle", short: "Rifle", desc: "Fast, hard-hitting, long range",
    rate: 0.1, dmg: 2, pellets: 1, range: 320, mag: 30, reload: 2, dot: true,
    spread: 0.0015, hipSpread: 0.026, moveSpread: 0.012, bloom: 0.1, bloomMax: 0.022,
    up: 0.0092, side: 0.0058, settle: 7, ads: 0.19, aimFov: 0.56, back: 0.045, tip: 0.06,
    shake: 0, two: true, loud: 55, knock: 1.3,
  },
  sniper: {
    name: "Sniper rifle", short: "Sniper", desc: "Aim to look down the scope · one shot, one down",
    rate: 1.3, dmg: 8, pellets: 1, range: 700, mag: 5, reload: 2.8, scope: true,
    spread: 0, hipSpread: 0.05, moveSpread: 0.02, bloom: 0, bloomMax: 0,
    up: 0.05, side: 0.01, settle: 5, ads: 0.28, aimFov: 0.15, back: 0.13, tip: 0.25,
    shake: 0.08, two: true, loud: 80, knock: 2.5,
  },
};

// ---------------------------------------------------------------- the models
// Parts as [w, l, h, f, u, colour]: width, length (along the barrel), height;
// where its centre is, forward of the hand (f) and above it (u). The hand
// holds the pistol grip; an optional 7th number is how far off to each side it
// is (one part each side). muzzle: [f, u] · sight: the height you look along ·
// at: where the grip is when you do (m in front of the eyes).
const C = {
  metal: "#202226", polymer: "#2c2e33", steel: "#4a4e55", wood: "#6e4528", olive: "#3d4535", glass: "#1d3442",
};
export const MODELS = {
  pistol: {
    muzzle: [0.2, 0.068], sight: 0.134, at: 0.54,
    parts: [
      [0.048, 0.24, 0.072, 0.07, 0.068, "metal"],    // slide
      [0.044, 0.06, 0.13, -0.005, 0, "polymer"],     // grip
      [0.008, 0.02, 0.018, 0.175, 0.111, "steel"],   // front sight
      [0.036, 0.05, 0.01, -0.01, 0.109, "metal"],    // a small red dot sight: base,
      [0.005, 0.02, 0.042, -0.01, 0.134, "metal", 0.021], // sides
      [0.047, 0.02, 0.005, -0.01, 0.157, "metal"],   // and top
    ],
  },
  smg: {
    muzzle: [0.38, 0.075], sight: 0.152, at: 0.5,
    parts: [
      [0.05, 0.3, 0.085, 0.1, 0.07, "metal"],        // body
      [0.03, 0.14, 0.03, 0.3, 0.075, "steel"],       // barrel
      [0.042, 0.055, 0.12, 0, 0, "polymer"],         // grip
      [0.035, 0.045, 0.17, 0.1, -0.04, "metal"],     // magazine
      [0.03, 0.16, 0.04, -0.13, 0.065, "metal"],     // folding stock
      [0.042, 0.08, 0.014, 0.06, 0.119, "metal"],    // red dot sight: base,
      [0.006, 0.04, 0.054, 0.06, 0.152, "metal", 0.025], // sides
      [0.056, 0.04, 0.006, 0.06, 0.181, "metal"],    // and top
    ],
  },
  shotgun: {
    muzzle: [0.71, 0.09], sight: 0.154, at: 0.52,
    parts: [
      [0.036, 0.62, 0.036, 0.4, 0.09, "steel"],      // barrel
      [0.03, 0.48, 0.03, 0.33, 0.055, "metal"],      // magazine tube
      [0.052, 0.16, 0.052, 0.38, 0.052, "wood"],     // pump
      [0.05, 0.2, 0.08, 0.06, 0.075, "metal"],       // receiver
      [0.045, 0.32, 0.085, -0.18, 0.04, "wood"],     // stock
      [0.04, 0.06, 0.1, -0.01, 0, "wood"],           // grip
      [0.01, 0.014, 0.014, 0.69, 0.115, "steel"],    // bead
      [0.042, 0.08, 0.014, 0.06, 0.121, "metal"],    // red dot sight: base,
      [0.006, 0.04, 0.054, 0.06, 0.154, "metal", 0.025], // sides
      [0.056, 0.04, 0.006, 0.06, 0.183, "metal"],    // and top
    ],
  },
  rifle: {
    muzzle: [0.64, 0.08], sight: 0.158, at: 0.5,
    parts: [
      [0.05, 0.34, 0.085, 0.1, 0.075, "metal"],      // receiver
      [0.055, 0.2, 0.065, 0.37, 0.075, "polymer"],   // handguard
      [0.025, 0.18, 0.025, 0.55, 0.08, "steel"],     // barrel
      [0.042, 0.055, 0.12, 0, 0, "polymer"],         // grip
      [0.035, 0.06, 0.18, 0.13, -0.06, "metal"],     // magazine
      [0.04, 0.22, 0.075, -0.2, 0.06, "polymer"],    // stock
      [0.045, 0.09, 0.014, 0.1, 0.124, "metal"],     // red dot sight: its base,
      [0.006, 0.045, 0.058, 0.1, 0.158, "metal", 0.027], // sides
      [0.06, 0.045, 0.006, 0.1, 0.189, "metal"],     // and top (the dot: gunfeel.js)
    ],
  },
  sniper: {
    muzzle: [0.87, 0.075], sight: 0.14, at: 0.4,
    parts: [
      [0.05, 0.32, 0.07, 0.08, 0.07, "olive"],       // receiver
      [0.03, 0.64, 0.03, 0.55, 0.075, "steel"],      // barrel
      [0.045, 0.3, 0.09, -0.2, 0.05, "olive"],       // stock
      [0.045, 0.3, 0.045, 0.12, 0.14, "metal"],      // scope
      [0.06, 0.04, 0.06, 0.28, 0.14, "metal"],       // scope, front bell
      [0.055, 0.035, 0.055, -0.04, 0.14, "metal"],   // scope, eyepiece
      [0.04, 0.008, 0.04, 0.302, 0.14, "glass"],     // lens
      [0.042, 0.055, 0.12, 0, 0, "olive"],           // grip
      [0.035, 0.05, 0.08, 0.08, -0.03, "metal"],     // magazine
      [0.02, 0.14, 0.02, 0.4, 0.04, "metal"],        // bipod, folded
    ],
  },
};

let mat = null;
const col4 = (h) => {
  const c = hex(h);
  return new BABYLON.Color4(c.r, c.g, c.b, 1);
};
// one gun as one mesh; place(f, u, w, l, h, side) → [x, y, z, sx, sy, sz] in the parent's frame
function model(scene, name, id, place) {
  if (!mat) {
    mat = litMat("gunV", new BABYLON.Color3(1, 1, 1), 0.5);
  }
  const parts = MODELS[id].parts.flatMap((p) => (p[6] ? [p, [...p.slice(0, 6), -p[6]]] : [p]));
  const boxes = parts.map(([w, l, h, f, u, c, side = 0]) => {
    const [x, y, z, sx, sy, sz] = place(f, u, w, l, h, side);
    const cc = col4(C[c]);
    const b = BABYLON.MeshBuilder.CreateBox(name, { width: sx, height: sy, depth: sz, faceColors: [cc, cc, cc, cc, cc, cc] }, scene);
    b.position.set(x, y, z);
    return b;
  });
  const m = BABYLON.Mesh.MergeMeshes(boxes, true, true);
  m.name = `${name}_${id}`;
  m.material = mat;
  m.isPickable = false;
  return m;
}

// In the character's hand. The hand's frame: the barrel points along −y,
// +z is down toward the palm (the mount is turned round), the slide sits at
// the hand. Returns { mesh: {id}, muzzle: {id} }.
export function buildHandGuns(scene, parent) {
  const out = { mesh: {}, muzzle: {} };
  const U0 = 0.068; // (the slide, not the grip, is level with the hand)
  for (const id of GUN_ORDER) {
    const m = model(scene, "gunPart", id, (f, u, w, l, h, s) => [s, -f, -(u - U0), w, l, h]);
    m.parent = parent;
    out.mesh[id] = m;
    const [mf, mu] = MODELS[id].muzzle;
    const n = new BABYLON.TransformNode("muzzle_" + id, scene);
    n.parent = parent;
    n.position.set(0, -mf, -(mu - U0));
    out.muzzle[id] = n;
  }
  return out;
}

// In front of the camera (first person): +z forward, +y up, the fist at
// z 0.31. prep(mesh) puts it in the view model's rendering group.
export function buildViewGuns(scene, parent, prep) {
  const out = { mesh: {}, muzzle: {} };
  const F0 = 0.31;
  for (const id of GUN_ORDER) {
    const m = model(scene, "vmGunPart", id, (f, u, w, l, h, s) => [s, u, f + F0, w, h, l]);
    m.parent = parent;
    prep(m);
    out.mesh[id] = m;
    const [mf, mu] = MODELS[id].muzzle;
    const n = new BABYLON.TransformNode("vmMuzzle_" + id, scene);
    n.parent = parent;
    n.position.set(0, mu, mf + F0);
    out.muzzle[id] = n;
  }
  return out;
}
// Where the other hand holds a gun: [f, u] from the grip hand (the pistol: round
// the first hand, in first person only).
export const FOREGRIP = { pistol: [-0.01, -0.02], smg: [0.2, 0.03], shotgun: [0.38, 0.05], rifle: [0.33, 0.05], sniper: [0.36, 0.05] };
// how far back of the grip each gun's stock ends (the butt, at the shoulder)
export const STOCK = {};
for (const id of GUN_ORDER) STOCK[id] = -Math.min(...MODELS[id].parts.map(([, l, , f]) => f - l / 2));
