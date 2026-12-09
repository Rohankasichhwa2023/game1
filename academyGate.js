// academyGate.js — the academy's grand entrance, out in the viaduct courtyard.
//
// The way in to Hogwarts Academy (academy/) is through the passage in the
// courtyard's west range to the great doors (main.js: walking in past them
// takes you inside). On its own that passage is easy to miss, so this marks
// it: a tall pointed portal in front of the range, between two pinnacled
// pillars hung with banners, a lit name board over it, braziers either side,
// lanterns in the passage, and a carpet from the middle of the courtyard
// right up to the doors.
//
// Built in the Great Hall's frame (castleLayout.js GHF: a along the hall, b
// across it): the doors are at a = 38, the range's courtyard face at a = 48.
import { scene, glow, addSolidR } from "./engine.js";
import { ISLE } from "./realm.js";
import { CASTLE, GHF } from "./castleLayout.js";

const B = BABYLON;
const PI = Math.PI;
const H = CASTLE.H;
export const GATE = {
  face: 48, // a: the range's courtyard face (the portal stands just in front)
  w: 4.3, // m: half the arch's opening
  spring: 6.4, // m over the courtyard: where the arch starts to curve
  name: "Hogwarts Academy",
};
const ca = Math.cos(GHF.ang),
  sa = Math.sin(GHF.ang);
// world (x, z) of the hall frame's (a, b)
export const gateWorld = (a, b) => [
  ISLE.x + CASTLE.u + GHF.x + a * ca - b * sa,
  ISLE.z + CASTLE.v + GHF.y + a * sa + b * ca,
];
const YAW = Math.atan2(ca, sa); // (facing +a: out of the hall, into the courtyard)

let flames = [],
  T = 0;

function mats() {
  const m = (name, hex, spec = 0.06, emis = null) => {
    const s = new B.StandardMaterial("gate_" + name, scene);
    s.diffuseColor = B.Color3.FromHexString(hex);
    s.specularColor = new B.Color3(spec, spec, spec);
    if (emis) s.emissiveColor = B.Color3.FromHexString(emis);
    return s;
  };
  return {
    stone: m("stone", "#9a9384"),
    trim: m("trim", "#c7bda6"),
    dark: m("dark", "#4a463f"),
    gold: m("gold", "#c9a24a", 0.6, "#2a1e08"),
    iron: m("iron", "#26262a", 0.3),
    carpet: m("carpet", "#8a1c24", 0.02),
    flame: m("flame", "#ffb040", 0, "#ff8a1a"),
    lamp: m("lamp", "#fff0c0", 0.1, "#ffd27a"),
  };
}

// In the gate's own frame: x = −b, y up from the courtyard, z = a.
function kit(M) {
  const parts = {};
  const put = (k, mesh) => (parts[k] ||= []).push(mesh);
  const K = {
    box(k, x0, y0, z0, x1, y1, z1) {
      const b = B.MeshBuilder.CreateBox(
        "g",
        { width: x1 - x0, height: y1 - y0, depth: z1 - z0 },
        scene,
      );
      b.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
      put(k, b);
    },
    // a bar from (x0, y0) to (x1, y1) across the face, `th` thick, z0 … z1 deep
    bar(k, x0, y0, x1, y1, th, z0, z1) {
      const L = Math.hypot(x1 - x0, y1 - y0);
      const b = B.MeshBuilder.CreateBox(
        "g",
        { width: L + 0.04, height: th, depth: z1 - z0 },
        scene,
      );
      b.rotation.z = Math.atan2(y1 - y0, x1 - x0);
      b.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
      put(k, b);
    },
    cyl(k, x, z, y0, y1, r, rTop = r, n = 12) {
      const c = B.MeshBuilder.CreateCylinder(
        "g",
        {
          height: y1 - y0,
          diameterBottom: 2 * r,
          diameterTop: 2 * rTop,
          tessellation: n,
        },
        scene,
      );
      c.position.set(x, (y0 + y1) / 2, z);
      put(k, c);
    },
    done(name, parent) {
      const list = [];
      for (const k in parts) {
        const m =
          parts[k].length > 1
            ? B.Mesh.MergeMeshes(parts[k], true, true)
            : parts[k][0];
        if (parts[k].length === 1) m.bakeCurrentTransformIntoVertices();
        m.material = M[k];
        list.push(m);
      }
      const out = B.Mesh.MergeMeshes(list, true, true, undefined, false, true);
      out.name = name;
      out.parent = parent;
      out.isPickable = false;
      return out;
    },
  };
  return K;
}

// a cloth or board with a picture drawn on it (two faces), w × h, facing +z
function picture(name, w, h, px, draw, parent, emissive = 0.3) {
  const tex = new B.DynamicTexture(
    name + "Tex",
    { width: px, height: Math.round((px * h) / w) },
    scene,
    true,
  );
  const c = tex.getContext();
  draw(c, tex.getSize().width, tex.getSize().height);
  tex.update();
  const mat = new B.StandardMaterial(name + "Mat", scene);
  mat.diffuseTexture = tex;
  mat.emissiveColor = new B.Color3(emissive, emissive, emissive);
  mat.specularColor = new B.Color3(0, 0, 0);
  const node = new B.TransformNode(name, scene);
  node.parent = parent;
  for (const s of [PI, 0]) {
    const p = B.MeshBuilder.CreatePlane(
      name + "Face",
      { width: w, height: h },
      scene,
    );
    p.material = mat;
    p.parent = node;
    p.rotation.y = s; // (π: facing +z, out to the courtyard)
    p.position.z = s ? 0.02 : -0.02;
    p.isPickable = false;
  }
  return node;
}
function nameBoard(c, W, Hh) {
  c.fillStyle = "#1f2c3d";
  c.fillRect(0, 0, W, Hh);
  c.strokeStyle = "#d8b25a";
  c.lineWidth = 16;
  c.strokeRect(18, 18, W - 36, Hh - 36);
  c.fillStyle = "#f3dfa2";
  c.textAlign = "center";
  c.textBaseline = "middle";
  c.font = `bold ${Math.round(Hh * 0.38)}px Georgia, serif`;
  c.fillText(GATE.name.toUpperCase(), W / 2, Hh * 0.42, W - 90);
  c.font = `italic ${Math.round(Hh * 0.17)}px Georgia, serif`;
  c.fillText("The Great Doors · Enter Here", W / 2, Hh * 0.78, W - 90);
}
function banner(c, W, Hh) {
  c.fillStyle = "#7a1820";
  c.fillRect(0, 0, W, Hh);
  c.fillStyle = "#d8b25a";
  c.fillRect(W * 0.08, 0, W * 0.05, Hh);
  c.fillRect(W * 0.87, 0, W * 0.05, Hh);
  // a gold key over a star: the academy's mark
  const cx = W / 2,
    cy = Hh * 0.32,
    r = W * 0.26;
  c.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -PI / 2 + (i * PI) / 5,
      rr = i % 2 ? r * 0.45 : r;
    c.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
  }
  c.closePath();
  c.fill();
  c.fillStyle = "#7a1820";
  c.beginPath();
  c.arc(cx, cy, r * 0.22, 0, PI * 2);
  c.fill();
  // the swallow-tail at the bottom
  c.fillStyle = "rgba(0,0,0,0)";
  c.globalCompositeOperation = "destination-out";
  c.beginPath();
  c.moveTo(0, Hh);
  c.lineTo(W / 2, Hh * 0.9);
  c.lineTo(W, Hh);
  c.closePath();
  c.fill();
  c.globalCompositeOperation = "source-over";
}

// root: the isles' root (switched off with them)
export function buildAcademyGate(root) {
  const M = mats();
  const node = new B.TransformNode("academyGate", scene);
  node.parent = root;
  const [ox, oz] = gateWorld(0, 0);
  node.position.set(ox, H, oz);
  node.rotation.y = YAW;
  const K = kit(M);
  const F = GATE.face,
    w = GATE.w,
    ys = GATE.spring,
    z0 = F - 0.1,
    z1 = F + 1.7;
  // the pillars either side: a plinth, the shaft, a cap, a pinnacle
  for (const s of [-1, 1]) {
    const x0 = s * (w + 0.8),
      x1 = s * (w + 2.7),
      xa = Math.min(x0, x1),
      xb = Math.max(x0, x1);
    K.box("dark", xa - 0.3, 0, z0 - 0.1, xb + 0.3, 1.2, z1 + 0.5);
    K.box("stone", xa, 1.2, z0, xb, 16.6, z1 + 0.3);
    K.box("trim", xa - 0.2, 16.6, z0 - 0.1, xb + 0.2, 17.1, z1 + 0.4);
    K.cyl(
      "stone",
      (xa + xb) / 2,
      (z0 + z1 + 0.3) / 2,
      17.1,
      21.2,
      0.9,
      0.05,
      4,
    );
    K.cyl(
      "gold",
      (xa + xb) / 2,
      (z0 + z1 + 0.3) / 2,
      21.1,
      21.8,
      0.12,
      0.02,
      6,
    );
    for (const y of [5, 10, 15])
      K.box("trim", xa - 0.08, y, z0, xb + 0.08, y + 0.3, z1 + 0.38);
  }
  // the pointed arch: two arcs (radius 1.3 w, centred a little past the
  // middle), a band 1 m deep round the opening
  const R = 1.3 * w,
    th = 0.95,
    cOff = R - w,
    top = Math.acos(cOff / R),
    n = 10;
  let apex = 0;
  for (const s of [-1, 1]) {
    const cx = -s * cOff;
    let prev = null;
    for (let i = 0; i <= n; i++) {
      const t = (top * i) / n,
        x = cx + s * Math.cos(t) * (R + th / 2),
        y = ys + Math.sin(t) * (R + th / 2);
      if (prev) K.bar("trim", prev[0], prev[1], x, y, th, z0, z1);
      prev = [x, y];
      apex = Math.max(apex, y);
    }
    // the jambs below it
    K.box("trim", s > 0 ? w : -w - th, 0, z0, s > 0 ? w + th : -w, ys, z1);
  }
  // over the arch: an attic band between the pillars, the name board on it
  K.box("stone", -(w + 0.8), apex + 0.3, z0, w + 0.8, apex + 3.0, z1);
  K.box(
    "trim",
    -(w + 1.0),
    apex + 3.0,
    z0 - 0.05,
    w + 1.0,
    apex + 3.35,
    z1 + 0.1,
  );
  for (let x = -(w + 0.6); x <= w + 0.7; x += 1.1)
    K.box("stone", x, apex + 3.35, z0, x + 0.6, apex + 3.95, z1); // battlements
  // the carpet: from the doors, through the passage, out into the courtyard
  K.box("carpet", -1.6, 0.13, 36.7, 1.6, 0.16, 63);
  for (const s of [-1, 1])
    K.box("gold", s * 1.6 - 0.08, 0.13, 36.7, s * 1.6 + 0.08, 0.165, 63);
  // braziers either side of the portal, and their flames
  const fl = [];
  for (const s of [-1, 1]) {
    const x = s * 8.6,
      z = F + 3;
    K.cyl("iron", x, z, 0, 0.25, 0.6, 0.5);
    K.cyl("iron", x, z, 0.25, 1.5, 0.14);
    K.cyl("iron", x, z, 1.5, 2.0, 0.35, 0.75);
    fl.push([x, z, 2.0, 0.55, 1.5]);
  }
  // lanterns hung in the passage (and two on the pillars' faces)
  for (const z of [43.5, 46.5]) {
    K.box("iron", -0.03, 5.0, z - 0.03, 0.03, 6.0, z + 0.03);
    K.box("lamp", -0.28, 4.4, z - 0.28, 0.28, 5.0, z + 0.28);
    K.box("iron", -0.34, 5.0, z - 0.34, 0.34, 5.1, z + 0.34);
  }
  for (const s of [-1, 1]) {
    const x = s * (w + 1.75);
    K.box("iron", x - 0.05, 3.6, z1 + 0.3, x + 0.05, 3.7, z1 + 0.75);
    K.box("lamp", x - 0.25, 3.1, z1 + 0.55, x + 0.25, 3.7, z1 + 1.05);
  }
  const mesh = K.done("academyGateStone", node);
  node.computeWorldMatrix(true);
  mesh.freezeWorldMatrix();
  // the flames (in the glow), flickering
  for (const [x, z, y, r, h] of fl) {
    const f = B.MeshBuilder.CreateCylinder(
      "gateFlame",
      { height: h, diameterBottom: 2 * r, diameterTop: 0, tessellation: 7 },
      scene,
    );
    f.material = M.flame;
    f.parent = node;
    f.position.set(x, y + h / 2, z);
    f.isPickable = false;
    glow.addIncludedOnlyMesh(f);
    flames.push(f);
  }
  // the name board over the arch, banners down the pillars
  const board = picture(
    "academyGateBoard",
    2 * w + 1.4,
    2.3,
    1024,
    nameBoard,
    node,
    0.45,
  );
  board.position.set(0, apex + 1.65, z1 + 0.06);
  for (const s of [-1, 1]) {
    const b = picture(
      "academyGateBanner" + s,
      1.5,
      7.2,
      256,
      banner,
      node,
      0.2,
    );
    b.position.set(s * (w + 1.75), 10.6, z1 + 0.34);
  }
  // a warm light over the doorway
  const light = new B.PointLight(
    "academyGateLight",
    new B.Vector3(0, 0, 0),
    scene,
  );
  light.parent = node;
  light.position.set(0, 5, F + 4);
  light.diffuse = new B.Color3(1, 0.72, 0.42);
  light.intensity = 0.9;
  light.range = 26;
  // solid: the pillars and the braziers (the arch is high overhead)
  for (const s of [-1, 1]) {
    const [px, pz] = gateWorld((z0 + z1 + 0.3) / 2, -s * (w + 1.75));
    addSolidR(px, pz, YAW, 1.25, (z1 + 0.6 - z0) / 2, H - 1, H + 17);
    const [bx, bz] = gateWorld(F + 3, -s * 8.6);
    addSolidR(bx, bz, YAW, 0.6, 0.6, H - 1, H + 2);
  }
  return node;
}

// the flames flicker (dt: seconds)
export function updateAcademyGate(dt) {
  T += dt;
  for (let i = 0; i < flames.length; i++) {
    const k = 0.85 + 0.2 * Math.sin(T * 11 + i * 2.1) * Math.sin(T * 6.7 + i);
    flames[i].scaling.set(
      k,
      0.8 + 0.35 * Math.abs(Math.sin(T * 8.3 + i * 1.7)),
      k,
    );
  }
}
