// cockpit.js — a car seen from the driver's seat (first person, V while
// driving): the dashboard with its gauges, the steering wheel with your hands
// on it, the windscreen pillars, roof and doors round you, and the bonnet out
// ahead in the car's own paint. The car's model is hidden meanwhile (its inside
// is just its outside), so this stands in for it.
// Built once per kind of vehicle, the first time it's driven like this: a
// handful of merged meshes (one per material), plus the wheel, the needles and
// the forearms, which move. Drawn over the world (the hands' rendering group),
// so a wall you've nosed into never pokes through the dashboard.
import { V3, scene, hex, litMat, flatMat, clamp } from "./engine.js";
import { gloss, GLOSS } from "./carGloss.js";

const MB = BABYLON.MeshBuilder;
// Where the driver's eyes are and how the cab is laid out, per vehicle (by its
// spec's name). eye: [x, y, z] in the vehicle's space; wheel: its diameter;
// tilt: how far the wheel's column leans back from upright (a bus's wheel is
// nearly flat); hood: how much bonnet there is out ahead (0: a flat front).
const CABS = {
  car: { eye: [-0.37, 1.12, -0.2], wheel: 0.37, tilt: 1.2, hood: 1 },
  SUV: { eye: [-0.4, 1.56, 0.05], wheel: 0.38, tilt: 1.1, hood: 1 },
  supercar: { eye: [-0.38, 0.92, -0.35], wheel: 0.33, tilt: 1.28, hood: 1, low: 1 },
  nightjar: { eye: [-0.36, 0.93, -0.1], wheel: 0.32, tilt: 1.28, hood: 1, low: 1 },
  van: { eye: [-0.42, 1.8, 1.0], wheel: 0.4, tilt: 0.95, hood: 0.5 },
  truck: { eye: [-0.55, 2.6, 2.75], wheel: 0.46, tilt: 0.72, hood: 0 },
  bus: { eye: [-0.65, 2.25, 4.55], wheel: 0.5, tilt: 0.45, hood: 0 },
  "double-decker": { eye: [-0.65, 2.1, 4.15], wheel: 0.5, tilt: 0.45, hood: 0 },
};
// a kind not in the list: laid out from its size like a car's
function cabOf(spec) {
  return (
    CABS[spec.name] || {
      eye: [-spec.hw * 0.4, Math.min(spec.ht * 0.78, 2.4), spec.ht > 2.2 ? spec.hd - 1.4 : -0.1],
      wheel: 0.38,
      tilt: spec.ht > 2.2 ? 0.7 : 1.15,
      hood: spec.ht > 2.2 ? 0 : 1,
    }
  );
}

let M = null; // the shared materials (made on first use)
function materials(m) {
  if (M) return M;
  const dash = litMat("ckDash", hex("#1c1e21"), 0.12);
  const trim = litMat("ckTrim", hex("#2c2f34"), 0.1);
  const soft = litMat("ckSoft", hex("#4a4741"), 0.04); // door cards
  const lining = litMat("ckLining", hex("#77736b"), 0.03); // the headlining
  const metal = litMat("ckMetal", hex("#8d9399"), 0.6);
  // (the bonnet: the same clearcoat as the car outside)
  const paint = gloss(litMat("ckPaint", hex("#9b1c1c"), 0.85), GLOSS.PAINT);
  paint.specularPower = 260;
  const face = flatMat("ckFace", hex("#10161b"), 0.9); // gauge faces
  const ring = flatMat("ckRing", hex("#c9d2d8"), 0.6);
  const needle = flatMat("ckNeedle", hex("#ff5a1f"), 1);
  const glass = litMat("ckGlass", hex("#2a3946"), 0.8);
  glass.alpha = 0.55;
  M = { dash, trim, soft, lining, metal, paint, face, ring, needle, glass, glove: m.glove, sleeve: m.sleeve };
  return M;
}

// Merge a set of { mesh, mat } into one mesh per material, children of parent.
function merged(parts, parent, group, mask) {
  const by = new Map();
  for (const p of parts) {
    if (!by.has(p.mat)) by.set(p.mat, []);
    by.get(p.mat).push(p.mesh);
  }
  for (const [mat, list] of by) {
    const m = list.length === 1 ? list[0] : BABYLON.Mesh.MergeMeshes(list, true, true);
    finish(m, mat, parent, group, mask);
  }
}
function finish(m, mat, parent, group, mask) {
  m.material = mat;
  m.parent = parent;
  m.renderingGroupId = group;
  m.layerMask = mask;
  m.isPickable = false;
  m.alwaysSelectAsActiveMesh = true; // (always right in front of the camera)
  return m;
}

// spec: the vehicle's spec; m: { glove, sleeve } (the player's materials);
// group / mask: rendering group and layer mask to draw in.
export function makeCockpit(spec, m, group, mask) {
  const mt = materials(m);
  const cab = cabOf(spec);
  const [ex, ey, ez] = cab.eye;
  const hw = spec.hw - 0.06; // (inside the body sides)
  const big = !cab.hood;
  const root = new BABYLON.TransformNode("cockpit", scene);
  const parts = [];
  const put = (mesh, mat, x, y, z, rx = 0, ry = 0, rz = 0) => {
    mesh.position.set(x, y, z);
    mesh.rotation.set(rx, ry, rz);
    parts.push({ mesh, mat });
    return mesh;
  };
  const box = (w, h, d, mat, x, y, z, rx, ry, rz) =>
    put(MB.CreateBox("ck", { width: w, height: h, depth: d }, scene), mat, x, y, z, rx, ry, rz);
  // a bar from a to b (d thick)
  const bar = (mat, a, b, d) => {
    const A = new V3(...a),
      B = new V3(...b);
    const mesh = MB.CreateBox("ck", { width: d, height: d, depth: V3.Distance(A, B) }, scene);
    mesh.position = A.add(B).scaleInPlace(0.5);
    mesh.lookAt(B);
    parts.push({ mesh, mat });
  };

  // ---- the dashboard: a deep shelf right across, its top just under the
  // windscreen, a hooded binnacle over the gauges in front of the driver
  const dashTop = ey - (big ? 0.45 : 0.26),
    dashZ = ez + (big ? 0.85 : 0.72), // its back edge (toward you)
    dashD = big ? 0.5 : 0.45;
  box(hw * 2, 0.34, dashD, mt.dash, 0, dashTop - 0.17, dashZ + dashD / 2);
  // its padded top curls back over the edge
  put(
    MB.CreateCylinder("ck", { diameter: 0.1, height: hw * 2, tessellation: 10 }, scene),
    mt.dash,
    0,
    dashTop - 0.03,
    dashZ + 0.02,
    0,
    0,
    Math.PI / 2,
  );
  // the lower dash / footwell face
  box(hw * 2, 0.36, 0.06, mt.trim, 0, dashTop - 0.5, dashZ + 0.2, -0.35);
  // binnacle: a brow over the gauges
  box(0.44, 0.05, 0.2, mt.dash, ex, dashTop + 0.015, dashZ + 0.02, -0.12);
  // centre stack: vents and a screen, and the console running back between the seats
  box(0.3, 0.32, 0.05, mt.trim, 0.02, dashTop - 0.22, dashZ - 0.01, -0.15);
  box(0.22, 0.13, 0.012, mt.face, 0.02, dashTop - 0.15, dashZ - 0.04, -0.15);
  for (const sx of [-0.08, 0.12]) box(0.12, 0.04, 0.02, mt.metal, sx, dashTop - 0.05, dashZ - 0.03);
  box(0.28, 0.2, 0.75, mt.trim, 0.02, ey - (big ? 1.25 : 0.88), ez + 0.15);
  if (!big) {
    // gear lever
    put(MB.CreateCylinder("ck", { diameter: 0.025, height: 0.18, tessellation: 8 }, scene), mt.metal, 0.02, ey - 0.72, ez + 0.2, -0.25);
    put(MB.CreateSphere("ck", { diameter: 0.06, segments: 8 }, scene), mt.dash, 0.02, ey - 0.63, ez + 0.18);
  }

  // ---- the gauges: speedo and rev counter, faces toward your eyes
  const gauges = [];
  const gy = dashTop - (big ? 0.08 : 0.1),
    gz = dashZ - 0.015;
  const faceRx = -Math.PI / 2 + Math.atan2(ey - gy, gz - ez); // facing the eye
  for (const [gx, d] of [
    [ex - 0.085, 0.125],
    [ex + 0.085, 0.125],
  ]) {
    put(MB.CreateCylinder("ck", { diameter: d, height: 0.012, tessellation: 20 }, scene), mt.face, gx, gy, gz, faceRx);
    put(MB.CreateTorus("ck", { diameter: d, thickness: 0.012, tessellation: 20 }, scene), mt.ring, gx, gy, gz, faceRx);
    gauges.push([gx, d]);
  }

  // ---- the windscreen frame: pillars up from the dash corners, the header
  // across the top, the roof (looking up), the doors and their window sills
  const roofY = ey + (big ? 0.55 : cab.low ? 0.22 : 0.27),
    headZ = ez + (big ? 0.62 : 0.55), // the header rail
    baseZ = dashZ + dashD; // where the glass meets the dash
  const sillY = ey - (big ? 0.5 : 0.32);
  for (const s of [-1, 1]) {
    bar(mt.trim, [s * hw, dashTop - 0.02, baseZ - 0.05], [s * (hw - 0.07), roofY - 0.04, headZ], 0.085);
    // door card and its armrest, the window sill along the top
    box(0.06, sillY - (ey - 1.0), 1.7, mt.soft, s * hw, (sillY + ey - 1.0) / 2, ez - 0.05);
    box(0.11, 0.05, 1.7, mt.trim, s * (hw - 0.03), sillY, ez - 0.05);
    box(0.09, 0.05, 0.5, mt.trim, s * (hw - 0.07), sillY - 0.2, ez - 0.05);
    // B pillar beside / behind you
    box(0.08, roofY - sillY, 0.12, mt.trim, s * hw, (roofY + sillY) / 2, ez - 0.55);
    // door mirror, out past the pillar's foot
    if (!big) {
      // (beside the pillar's foot, by the corner of the side window)
      const mz = ez + 0.62;
      box(0.2, 0.12, 0.08, mt.paint, s * (hw + 0.16), sillY + 0.1, mz, 0, -s * 0.3);
      box(0.17, 0.095, 0.01, mt.glass, s * (hw + 0.16), sillY + 0.1, mz - 0.045, 0, -s * 0.3);
      box(0.12, 0.04, 0.05, mt.trim, s * (hw + 0.05), sillY + 0.06, mz + 0.02);
    } else {
      // a bus's / lorry's big mirrors on arms
      bar(mt.dash, [s * (hw + 0.02), roofY - 0.25, headZ + 0.05], [s * (hw + 0.4), roofY - 0.35, headZ + 0.25], 0.04);
      box(0.2, 0.38, 0.06, mt.dash, s * (hw + 0.42), roofY - 0.6, headZ + 0.25, 0, -s * 0.3);
      box(0.17, 0.34, 0.01, mt.glass, s * (hw + 0.42), roofY - 0.6, headZ + 0.215, 0, -s * 0.3);
    }
  }
  box(hw * 2, 0.08, 0.14, mt.trim, 0, roofY - 0.04, headZ);
  box(hw * 2 + 0.1, 0.04, 1.9, mt.lining, 0, roofY + 0.02, headZ - 0.95);
  // sun visors and the rear-view mirror
  for (const s of [-1, 1]) box(0.42, 0.02, 0.2, mt.lining, s * hw * 0.48, roofY - 0.03, headZ - 0.16, 0.12);
  if (!big) {
    box(0.03, 0.08, 0.03, mt.dash, 0, roofY - 0.08, headZ - 0.04);
    box(0.25, 0.07, 0.03, mt.dash, 0, roofY - 0.14, headZ - 0.06, 0.1);
    box(0.23, 0.055, 0.005, mt.glass, 0, roofY - 0.14, headZ - 0.08, 0.1);
  }

  // ---- the bonnet: from the foot of the windscreen to the nose, falling away
  // to the front, in the car's paint (wipers lying at its back edge)
  if (cab.hood) {
    const len = Math.max(0.6, spec.hd - baseZ - 0.05) * cab.hood + (cab.hood < 1 ? 0.2 : 0);
    const drop = cab.low ? 0.14 : 0.1;
    const a = Math.atan2(drop, len),
      hy = dashTop - 0.06 - drop / 2;
    box(hw * 2 + 0.08, 0.06, len, mt.paint, 0, hy, baseZ + len / 2, a);
    // the wings either side stand a little proud of it
    for (const s of [-1, 1]) box(0.16, 0.08, len, mt.paint, s * (hw - 0.02), hy + 0.025, baseZ + len / 2, a);
    // wipers lying at its back edge
    for (const x0 of [-0.05, hw * 0.62])
      bar(mt.dash, [x0, dashTop - 0.05, baseZ + 0.07], [x0 - 0.5, dashTop - 0.055, baseZ + 0.11], 0.018);
  }

  merged(parts, root, group, mask);

  // ---- the steering wheel: column, rim, three spokes, the hub; your hands on it
  // at a quarter to three. (pivot: tipped back on its column; spin: turns it)
  const wheelR = cab.wheel / 2;
  const pivot = new BABYLON.TransformNode("ckWheel", scene);
  pivot.parent = root;
  pivot.position.set(ex, ey - (big ? 0.52 : 0.36), ez + (big ? 0.45 : 0.45));
  pivot.rotation.x = -cab.tilt;
  const col = MB.CreateCylinder("ck", { diameter: 0.07, height: 0.45, tessellation: 10 }, scene);
  col.position.set(0, -0.25, 0);
  finish(col, mt.dash, pivot, group, mask);
  const spin = new BABYLON.TransformNode("ckSpin", scene);
  spin.parent = pivot;
  const wp = [];
  const wput = (mesh, mat, x, y, z, rx = 0, ry = 0, rz = 0) => {
    mesh.position.set(x, y, z);
    mesh.rotation.set(rx, ry, rz);
    wp.push({ mesh, mat });
  };
  wput(MB.CreateTorus("ck", { diameter: cab.wheel, thickness: 0.034, tessellation: 28 }, scene), mt.dash, 0, 0, 0);
  wput(MB.CreateCylinder("ck", { diameter: 0.13, height: 0.06, tessellation: 16 }, scene), mt.dash, 0, 0.005, 0);
  wput(MB.CreateCylinder("ck", { diameter: 0.05, height: 0.01, tessellation: 12 }, scene), mt.metal, 0, 0.04, 0);
  for (const [x, z, ry] of [
    [wheelR / 2, 0, 0],
    [-wheelR / 2, 0, 0],
    [0, -wheelR / 2, Math.PI / 2],
  ])
    wput(MB.CreateBox("ck", { width: wheelR, height: 0.018, depth: 0.05 }, scene), mt.trim, x, 0.012, z, 0, ry);
  merged(wp, spin, group, mask);
  // Gloved hands wrapped round the rim (a fist and a thumb over it). They turn
  // with the wheel only so far, then the rim slides through them (as hands
  // shuffle round a wheel): turned all the way, an arm swung right across it.
  const grip = new BABYLON.TransformNode("ckGrip", scene);
  grip.parent = pivot;
  wp.length = 0;
  const hands = [];
  for (const s of [-1, 1]) {
    const a = 1.05; // from twelve o'clock: ten to two
    const hx = s * Math.sin(a) * wheelR,
      hz = Math.cos(a) * wheelR;
    // (the fist lies along the rim: its tangent there is turned a from the x axis)
    const fist = MB.CreateSphere("ck", { diameter: 0.075, segments: 10 }, scene);
    fist.scaling.set(0.95, 0.85, 1.45);
    wput(fist, mt.glove, hx, 0.018, hz, 0, s * (a - Math.PI / 2));
    // knuckles over the top of the rim, the thumb round its inside
    const kn = MB.CreateCapsule("ck", { radius: 0.017, height: 0.09, tessellation: 8 }, scene);
    wput(kn, mt.glove, hx, 0.036, hz, Math.PI / 2, s * (a - Math.PI / 2), 0);
    const th = MB.CreateCapsule("ck", { radius: 0.013, height: 0.05, tessellation: 6 }, scene);
    wput(th, mt.glove, hx * 0.86, 0.03, hz * 0.86, Math.PI / 2, s * (a - Math.PI / 2 + 0.6), 0);
    // (where the wrist is, in the wheel's space: for the forearm)
    hands.push(new V3(hx + s * 0.035, 0.05, hz - 0.04));
  }
  merged(wp, grip, group, mask);

  // ---- the forearms: from each wrist back toward the shoulders (placed every
  // frame, so they follow the hands as the wheel turns)
  const arms = [-1, 1].map((s) => {
    const c = MB.CreateCapsule("ck", { radius: 0.05, height: 0.5, tessellation: 10, subdivisions: 1 }, scene);
    c.rotation.x = Math.PI / 2;
    c.bakeCurrentTransformIntoVertices(); // (now along z, for lookAt)
    finish(c, mt.sleeve, root, group, mask);
    // (from the elbow, down by your side: the forearm comes up into view from
    // the bottom corner, as it does when you're sat driving)
    return { mesh: c, shoulder: new V3(ex + s * 0.3, ey - 0.62, ez + 0.08), s };
  });

  // ---- the needles (spin about each gauge's face)
  const needles = gauges.map(([gx, d]) => {
    const n = new BABYLON.TransformNode("ckNeedleP", scene);
    n.parent = root;
    n.position.set(gx, gy, gz);
    n.rotation.x = faceRx;
    const sp = new BABYLON.TransformNode("ckNeedleS", scene);
    sp.parent = n;
    const b = MB.CreateBox("ck", { width: 0.006, height: 0.004, depth: d * 0.42 }, scene);
    b.position.set(0, 0.009, d * 0.17);
    finish(b, mt.needle, sp, group, mask);
    return sp;
  });

  root.setEnabled(false);
  const _w = new V3();
  let rev = 0;
  return {
    root,
    eye: cab.eye,
    // show it in vehicle v (whose paint the bonnet takes), or hide it (null)
    attach(v, paint) {
      if (!v) {
        root.setEnabled(false);
        root.parent = null;
        return;
      }
      root.parent = v.mesh;
      root.position.set(0, 0, 0);
      if (paint) mt.paint.diffuseColor.copyFrom(paint);
      root.setEnabled(true);
    },
    // each frame: the wheel turned as far as you're steering, the needles
    update(v, dt) {
      spin.rotation.y = (v.wheel || 0) * 1.4;
      grip.rotation.y = clamp(spin.rotation.y, -0.45, 0.45);
      const f = clamp(Math.abs(v.speed) / spec.max, 0, 1.2);
      // speedo sweeps from about eight o'clock round to four; the revs rise
      // through each gear and fall back as the next one goes in
      needles[0].rotation.y = -2.3 + f * 3.8;
      const want = 0.18 + ((f * 4.5) % 1) * 0.7 + (Math.abs(v.speed) < 0.5 ? -0.1 : 0);
      rev += (want - rev) * Math.min(1, dt * 8);
      needles[1].rotation.y = -2.3 + rev * 3.4;
      // forearms: shoulder → wrist (the wrist taken through the wheel's turn
      // and its column's tilt into the cockpit's space)
      const t = grip.rotation.y,
        ct = Math.cos(t),
        st = Math.sin(t),
        p = pivot.rotation.x,
        cp = Math.cos(p),
        sp = Math.sin(p);
      for (let i = 0; i < 2; i++) {
        const a = arms[i],
          h = hands[i];
        const x = h.x * ct + h.z * st,
          z = -h.x * st + h.z * ct;
        _w.set(x, h.y * cp - z * sp, h.y * sp + z * cp).addInPlace(pivot.position);
        const len = V3.Distance(a.shoulder, _w);
        a.mesh.position.set((a.shoulder.x + _w.x) / 2, (a.shoulder.y + _w.y) / 2, (a.shoulder.z + _w.z) / 2);
        a.mesh.scaling.set(1, 1, len / 0.5);
        a.mesh.lookAt(_w);
      }
    },
  };
}
