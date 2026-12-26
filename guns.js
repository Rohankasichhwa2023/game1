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

// rate: seconds between shots · dmg: per pellet (a cop takes 4, a mugger 3)
// pellets / spread (radians, aimed; hip fire is `hip` times wider) · range (m)
// mag / reload (s) · kick: the view jumps up (radians) · aimFov: zoom aimed
// two: held in both hands · loud: how far people hear it (m) · knock: push
export const GUNS = {
  pistol: {
    name: "Pistol", short: "Pistol", desc: "Quick and accurate",
    rate: 0.16, dmg: 1, pellets: 1, spread: 0, hip: 1, range: 260,
    mag: 15, reload: 1.1, kick: 0, shake: 0, aimFov: 0.62, two: false, loud: 45, knock: 1,
  },
  smg: {
    name: "SMG", short: "SMG", desc: "A storm of bullets, up close",
    rate: 0.075, dmg: 1, pellets: 1, spread: 0.022, hip: 1.8, range: 130,
    mag: 32, reload: 1.5, kick: 0.004, shake: 0, aimFov: 0.6, two: true, loud: 45, knock: 1,
  },
  shotgun: {
    name: "Shotgun", short: "Shotgun", desc: "Eight pellets a shot — get close",
    rate: 0.9, dmg: 1, pellets: 8, spread: 0.07, hip: 1.3, range: 42,
    mag: 6, reload: 2.2, kick: 0.05, shake: 0.22, aimFov: 0.68, two: true, loud: 60, knock: 2.2,
  },
  rifle: {
    name: "Assault rifle", short: "Rifle", desc: "Fast, hard-hitting, long range",
    rate: 0.11, dmg: 2, pellets: 1, spread: 0.008, hip: 3, range: 320,
    mag: 30, reload: 1.9, kick: 0.007, shake: 0, aimFov: 0.5, two: true, loud: 55, knock: 1.3,
  },
  sniper: {
    name: "Sniper rifle", short: "Sniper", desc: "Aim to look down the scope · one shot, one down",
    rate: 1.3, dmg: 8, pellets: 1, spread: 0, hip: 1, hipSpread: 0.045, range: 700,
    mag: 5, reload: 2.6, kick: 0.06, shake: 0.08, aimFov: 0.15, scope: true, two: true, loud: 80, knock: 2.5,
  },
};

// ---------------------------------------------------------------- the models
// Parts as [w, l, h, f, u, colour]: width, length (along the barrel), height;
// where its centre is, forward of the hand (f) and above it (u). The hand
// holds the pistol grip. muzzle: [f, u].
const C = {
  metal: "#202226", polymer: "#2c2e33", steel: "#4a4e55", wood: "#6e4528", olive: "#3d4535", glass: "#1d3442",
};
const MODELS = {
  pistol: {
    muzzle: [0.2, 0.068],
    parts: [
      [0.048, 0.24, 0.072, 0.07, 0.068, "metal"],    // slide
      [0.044, 0.06, 0.13, -0.005, 0, "polymer"],     // grip
      [0.02, 0.03, 0.018, 0.17, 0.11, "metal"],      // front sight
    ],
  },
  smg: {
    muzzle: [0.38, 0.075],
    parts: [
      [0.05, 0.3, 0.085, 0.1, 0.07, "metal"],        // body
      [0.03, 0.14, 0.03, 0.3, 0.075, "steel"],       // barrel
      [0.042, 0.055, 0.12, 0, 0, "polymer"],         // grip
      [0.035, 0.045, 0.17, 0.1, -0.04, "metal"],     // magazine
      [0.03, 0.16, 0.04, -0.13, 0.065, "metal"],     // folding stock
      [0.02, 0.05, 0.025, 0.14, 0.125, "metal"],     // sight
    ],
  },
  shotgun: {
    muzzle: [0.71, 0.09],
    parts: [
      [0.036, 0.62, 0.036, 0.4, 0.09, "steel"],      // barrel
      [0.03, 0.48, 0.03, 0.33, 0.055, "metal"],      // magazine tube
      [0.052, 0.16, 0.052, 0.38, 0.052, "wood"],     // pump
      [0.05, 0.2, 0.08, 0.06, 0.075, "metal"],       // receiver
      [0.045, 0.32, 0.085, -0.18, 0.04, "wood"],     // stock
      [0.04, 0.06, 0.1, -0.01, 0, "wood"],           // grip
    ],
  },
  rifle: {
    muzzle: [0.64, 0.08],
    parts: [
      [0.05, 0.34, 0.085, 0.1, 0.075, "metal"],      // receiver
      [0.055, 0.2, 0.065, 0.37, 0.075, "polymer"],   // handguard
      [0.025, 0.18, 0.025, 0.55, 0.08, "steel"],     // barrel
      [0.042, 0.055, 0.12, 0, 0, "polymer"],         // grip
      [0.035, 0.06, 0.18, 0.13, -0.06, "metal"],     // magazine
      [0.04, 0.22, 0.075, -0.2, 0.06, "polymer"],    // stock
      [0.035, 0.12, 0.04, 0.12, 0.14, "metal"],      // optic
    ],
  },
  sniper: {
    muzzle: [0.87, 0.075],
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
// one gun as one mesh; place(f, u, w, l, h) → [x, y, z, sx, sy, sz] in the parent's frame
function model(scene, name, id, place) {
  if (!mat) {
    mat = litMat("gunV", new BABYLON.Color3(1, 1, 1), 0.5);
  }
  const boxes = MODELS[id].parts.map(([w, l, h, f, u, c]) => {
    const [x, y, z, sx, sy, sz] = place(f, u, w, l, h);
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
    const m = model(scene, "gunPart", id, (f, u, w, l, h) => [0, -f, -(u - U0), w, l, h]);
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
    const m = model(scene, "vmGunPart", id, (f, u, w, l, h) => [0, u, f + F0, w, h, l]);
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
// Where the other hand holds a long gun: [f, u] from the grip hand.
export const FOREGRIP = { smg: [0.2, 0.03], shotgun: [0.38, 0.05], rifle: [0.33, 0.05], sniper: [0.36, 0.05] };
// how far back of the grip each gun's stock ends (the butt, at the shoulder)
export const STOCK = {};
for (const id of GUN_ORDER) STOCK[id] = -Math.min(...MODELS[id].parts.map(([, l, , f]) => f - l / 2));
