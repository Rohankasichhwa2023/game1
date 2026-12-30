// boxer.js — the boxers of the Iron Corner (boxing.js): one of the Mixamo
// people (models/npc3.glb) stripped to the waist. The model's picture is
// repainted for each opponent: bare chest and arms with some muscle shaded in,
// trunks with a waistband and a stripe, boots, their own skin, hair and beard —
// and a pair of gloves in their hands (the player gets a pair too).
//
// Where each pixel of the picture sits on the body never changes, so that's
// worked out once (which part, how much shade) and only the colours change.
import { scene, hex } from "./engine.js";
import { importGlb } from "./hero.js";
import { buildKind } from "./crowd.js";
import { loadFists } from "./fistClips.js";
import { INSIDE_MASK } from "./interiors.js";

const MB = BABYLON.MeshBuilder, TN = BABYLON.TransformNode;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const bump = (x, at, w) => Math.exp(-(((x - at) / w) ** 2));

// ---------------------------------------------------------------- the model
const KEEP = 0, OWNSKIN = 1, SKIN = 2, TRUNKS = 3, STRIPE = 4, BAND = 5, BOOT = 6, SOLE = 7, HAIR = 8, SCALP = 9, BEARD = 10, SOCK = 11, BODY = 12;
const CHEST = 13, CHEST2 = 14, LEG = 15, LEG2 = 16; // (the trunk and the legs, bare or, for the fighters of pit.js, clothed)
let kind = null, loading = null, tex = null, src = null, part = null, shade = null, out = null, W = 0, Hh = 0;
// Resolves to the kind (crowd.js) or null: then the opponents are light figures.
export function loadBoxer() {
  return (loading ??= (async () => {
    try {
      if (!(await loadFists()) || !scene.getEngine().getCaps().textureFloat) return null;
      const res = await importGlb("models/npc3.glb", scene);
      if (!res) return null;
      const k = buildKind(scene, res, "boxer"), mat = k.mesh.material, t = mat.diffuseTexture;
      ({ width: W, height: Hh } = t.getSize());
      const px = await t.readPixels();
      src = new Uint8Array(px.buffer, px.byteOffset, px.byteLength).slice();
      mapParts(k);
      out = new Uint8Array(src);
      tex = BABYLON.RawTexture.CreateRGBATexture(out, W, Hh, scene, true, false, BABYLON.Texture.TRILINEAR_SAMPLINGMODE);
      tex.hasAlpha = true;
      tex.anisotropicFilteringLevel = 4;
      mat.diffuseTexture = tex;
      mat.bumpTexture = null;
      mat.specularColor = new BABYLON.Color3(0.1, 0.09, 0.08); // (sweat)
      mat.specularPower = 26;
      mat.emissiveColor = new BABYLON.Color3(0.2, 0.19, 0.18); // (the ring's lights are on them)
      t.dispose();
      await mat.forceCompilationAsync(k.mesh, { useInstances: true });
      kind = k;
    } catch (e) {
      console.warn("Couldn't make the boxers' model (they're light figures instead):", e);
    }
    return kind;
  })());
}

// Every triangle drawn onto the picture: what part of a boxer each pixel is.
function mapParts(k) {
  const K = BABYLON.VertexBuffer, m = k.mesh;
  const [P, N, UV, I, WT] = [K.PositionKind, K.NormalKind, K.UVKind, K.MatricesIndicesKind, K.MatricesWeightsKind].map((q) => m.getVerticesData(q));
  const tri = m.getIndices(), names = k.boneNames;
  part = new Uint8Array(W * Hh);
  shade = new Uint8Array(W * Hh).fill(128); // (128: as it is)
  const hipY = k.joint("Hips")[1], ankleY = k.joint("LeftFoot")[1], shY = k.joint("LeftArm")[1], leg = k.joint("LeftUpLeg");
  const waist = hipY + 0.07, boot = ankleY + 0.13;
  const boneOf = (v) => {
    let b = 0;
    for (let j = 1; j < 4; j++) if (WT[v * 4 + j] > WT[v * 4 + b]) b = j;
    return names[I[v * 4 + b]];
  };
  tuckSleeves(k, P, UV, boneOf);
  const own = (x, y) => x >= W * 0.667 && y >= Hh * 0.5; // (the picture's own skin)
  for (let t = 0; t < tri.length; t += 3) {
    const v = [tri[t], tri[t + 1], tri[t + 2]], b = v.map(boneOf);
    const head = b.some((n) => /Head|Eye|Jaw/.test(n)) || b.every((n) => /Neck/.test(n)), arm = b.filter((n) => /Arm|Hand/.test(n)).length >= 2;
    const X = v.map((a) => (UV[a * 2] - Math.floor(UV[a * 2] - 1e-6)) * W), Y = v.map((a) => (UV[a * 2 + 1] - Math.floor(UV[a * 2 + 1] - 1e-6)) * Hh);
    const det = (Y[1] - Y[2]) * (X[0] - X[2]) + (X[2] - X[1]) * (Y[0] - Y[2]);
    if (Math.abs(det) < 1e-6) continue;
    const x0 = Math.max(0, Math.floor(Math.min(...X)) - 2), x1 = Math.min(W - 1, Math.ceil(Math.max(...X)) + 2);
    const y0 = Math.max(0, Math.floor(Math.min(...Y)) - 2), y1 = Math.min(Hh - 1, Math.ceil(Math.max(...Y)) + 2);
    if ((x1 - x0) * (y1 - y0) > W * Hh * 0.4) continue;
    // (a couple of pixels over the edges, so no seam shows)
    const slack = 2 / Math.sqrt(Math.abs(det)) + 0.001;
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        let a = ((Y[1] - Y[2]) * (x + 0.5 - X[2]) + (X[2] - X[1]) * (y + 0.5 - Y[2])) / det;
        let c = ((Y[2] - Y[0]) * (x + 0.5 - X[2]) + (X[0] - X[2]) * (y + 0.5 - Y[2])) / det;
        let d = 1 - a - c;
        if (a < -slack || c < -slack || d < -slack) continue;
        const inside = a >= 0 && c >= 0 && d >= 0, o = y * W + x;
        if (!inside && part[o]) continue;
        const mix = (A, i) => A[v[0] * 3 + i] * a + A[v[1] * 3 + i] * c + A[v[2] * 3 + i] * d;
        const px = mix(P, 0), py = mix(P, 1), pz = mix(P, 2), nz = mix(N, 2), cloth = !own(x, y) && !(x < W / 3 && y > Hh / 2);
        let r, s = 1;
        if (head) {
          if (!own(x, y)) r = HAIR;
          else {
            const fx = x / W - 0.7526, fy = y / Hh, lum = src[o * 4] * 0.4 + src[o * 4 + 1] * 0.6;
            if (x > W * 0.832 && y > Hh * 0.79) r = KEEP; // eyes, teeth
            else if (fy > 0.972) r = SCALP;
            else if (fy > 0.855 && lum < 118 && (Math.abs(fx) > 0.05 || fy > 0.965)) r = SCALP;
            else if (Math.abs(fx) < 0.062 && fy > 0.815 && fy < 0.9 + Math.abs(fx) * 0.75 && !(Math.abs(fx) < 0.017 && fy > 0.878)) r = BEARD;
            else r = OWNSKIN;
          }
        } else if (arm) {
          r = own(x, y) ? OWNSKIN : SKIN;
          s = 0.97 + 0.05 * nz - 0.12 * bump(Math.abs(px), 0.33, 0.02) * Math.max(0, nz);
        } else if (!cloth && py < boot) r = py < 0.022 ? SOLE : BOOT;
        else if (!cloth && py < boot + 0.05) r = SOCK;
        else if (py < waist && (cloth || py > hipY - 0.25)) {
          // (a stripe down the outside of each leg)
          const ox = Math.abs(px) - Math.abs(leg[0]) * 0.75, oz = pz - leg[2];
          r = py > waist - 0.055 ? BAND : ox > 0.93 * Math.hypot(ox, oz) ? STRIPE : TRUNKS;
          s = 0.98 + 0.06 * nz;
        } else if (py < waist) r = own(x, y) ? OWNSKIN : SKIN, (s = 0.93 + 0.08 * nz);
        else {
          r = own(x, y) ? OWNSKIN : SKIN;
          s = muscle(px, (py - waist) / (shY + 0.06 - waist), nz);
        }
        if (r === OWNSKIN && !head && src[o * 4] < 95) r = SKIN; // (the vest painted on the model's own chest)
        if (r === OWNSKIN && !head) r = BODY;
        if (!head && !arm) r = py >= waist ? (r === BODY ? CHEST2 : r === SKIN ? CHEST : r) : r === BODY ? LEG2 : r === SKIN ? LEG : r;
        part[o] = r || 255;
        shade[o] = clamp(Math.round(s * 128), 40, 170);
      }
  }
}
// The T-shirt's sleeves, standing off the arms: drawn in to them, so there's no
// cloth's edge on a bare arm.
function tuckSleeves(k, P, UV, boneOf) {
  for (const side of ["Left", "Right"]) {
    const a = k.joint(side + "Arm"), b = k.joint(side + "ForeArm"), h = k.joint(side + "Hand"), d = [0, 1, 2].map((i) => b[i] - a[i]), L2 = d[0] ** 2 + d[1] ** 2 + d[2] ** 2;
    for (let v = 0; v < P.length / 3; v++) {
      const bone = boneOf(v);
      if (bone === side + "Hand") {
        // (and the open hand made small, to fit in the glove)
        for (let i = 0; i < 3; i++) P[v * 3 + i] = h[i] + (P[v * 3 + i] - h[i]) * 0.4;
        continue;
      }
      if ((UV[v * 2] > 0.667 && UV[v * 2 + 1] > 0.5) || bone !== side + "Arm") continue;
      const q = [0, 1, 2].map((i) => P[v * 3 + i] - a[i]), t = (q[0] * d[0] + q[1] * d[1] + q[2] * d[2]) / L2;
      if (t < 0.12) continue;
      const o = q.map((c, i) => c - d[i] * t), r = Math.hypot(...o), most = 0.074 - 0.014 * clamp((t - 0.12) * 2.2, 0, 1);
      if (r > most) for (let i = 0; i < 3; i++) P[v * 3 + i] = a[i] + d[i] * t + (o[i] / r) * most;
    }
  }
  k.mesh.setVerticesData(BABYLON.VertexBuffer.PositionKind, P);
}
// A chest, abs and a back, shaded: x across (m), v from the waist (0) to the shoulders (1).
function muscle(x, v, nz) {
  const a = Math.abs(x);
  let s = 1;
  if (nz > -0.1) {
    const edge = 0.6 + 0.9 * (a - 0.085) ** 2 * 6; // (the pecs' lower line, curving up at the sides)
    s -= 0.26 * bump(v, edge, 0.028) * bump(a, 0.09, 0.085);
    s += 0.06 * bump(v, 0.76, 0.1) * bump(a, 0.09, 0.06);
    s -= 0.17 * bump(a, 0, 0.011) * clamp((v - 0.02) * 6, 0, 1) * clamp((0.9 - v) * 8, 0, 1);
    for (const l of [0.13, 0.28, 0.43]) s -= 0.15 * bump(v, l, 0.018) * bump(a, 0.04, 0.045);
    s -= 0.14 * bump(a, 0.09 + v * 0.03, 0.013) * clamp((0.55 - v) * 6, 0, 1);
    s += 0.05 * clamp((0.55 - v) * 6, 0, 1) * bump(a, 0.045, 0.025);
    s -= 0.2 * bump(a, 0.1, 0.011) * bump(v, 0.7, 0.014); // nipples
    s -= 0.14 * bump(v, 0.96, 0.02) * bump(a, 0.09, 0.07); // collar bones
  } else {
    s -= 0.18 * bump(a, 0, 0.012) * clamp(v * 5, 0, 1);
    s -= 0.13 * bump(a, 0.1, 0.018) * bump(v, 0.72, 0.16);
    s += 0.05 * bump(a, 0.055, 0.03) * bump(v, 0.5, 0.3);
  }
  return s - 0.12 * (1 - Math.min(1, Math.abs(nz) * 1.6));
}

const rgb = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
// look: { skin, hair, bald, beard, trunks, trim, boots; top: a shirt's colour,
// pants: long ones, stripe: with a stripe }
// hurt: 0..1, how marked their face is; faceOnly: just the face again
export const bruise = (look, k) => paintBoxer(look, k, true);
export function paintBoxer(look, hurt = 0, faceOnly = false) {
  if (!kind) return;
  const T = rgb(look.skin), A = rgb(look.trunks), B = rgb(look.trim), Bt = rgb(look.boots || "#e8e8ea"), Hr = rgb(look.hair || "#1b1512"), Tp = rgb(look.top || "#ffffff");
  const S0 = [226, 172, 142]; // (the model's own skin)
  const fx0 = Math.floor(W * 0.667), fy0 = Math.floor(Hh * 0.8);
  for (let i = faceOnly ? fy0 * W : 0, o = i * 4; i < part.length; i++, o += 4) {
    if (faceOnly && i % W < fx0) { i += fx0 - (i % W); o = i * 4; }
    const p = part[i];
    if (!p || p === 255) continue; // (never drawn, or as it came)
    const s = shade[i] / 128, n = 1 + ((((i * 7919) ^ (i >> 5)) & 15) - 7.5) * 0.0035;
    let c = null, k = s;
    const lum = (src[o] * 0.35 + src[o + 1] * 0.5 + src[o + 2] * 0.15) / 255;
    out[o + 3] = src[o + 3];
    switch (p) {
      case OWNSKIN: case BEARD:
        for (let j = 0; j < 3; j++) out[o + j] = clamp((src[o + j] / S0[j]) * T[j] * s, 0, 255);
        if (hurt > 0 && p !== BODY) {
          // (round the eyes, a cheek, the nose)
          const x = (i % W) / W - 0.7526, y = Math.floor(i / W) / Hh, b = (at, up, r) => Math.exp(-(((x - at) / r) ** 2 + ((y - up) / (r * 1.3)) ** 2));
          const h = hurt * Math.min(1, b(-0.028, 0.93, 0.015) + 0.75 * b(0.031, 0.918, 0.014) * (hurt > 0.45 ? 1 : 0) + 0.5 * b(0, 0.908, 0.008) + 0.55 * b(0.012, 0.886, 0.008));
          out[o] *= 1 - 0.25 * h; out[o + 1] *= 1 - 0.68 * h; out[o + 2] *= 1 - 0.55 * h;
        }
        if (p === BEARD && look.beard) {
          // (thinning out towards its edges and round the mouth)
          const ax = Math.abs((i % W) / W - 0.7526), y = Math.floor(i / W) / Hh, e = (v) => clamp(v, 0, 1);
          const w = 0.72 * Math.min(e((0.9 + ax * 0.75 - y) / 0.026), e((0.062 - ax) / 0.016), Math.max(e((ax - 0.017) / 0.008), e((0.878 - y) / 0.01)));
          for (let j = 0; j < 3; j++) out[o + j] += (Hr[j] * 0.8 * n - out[o + j]) * w;
        }
        continue;
      case BODY: c = T; k = s * clamp(0.35 + (lum / 0.72) * 0.65, 0.5, 1.12); break; // (the picture's shading, not its pink)
      case CHEST2: if (!look.top) { c = T; k = s * clamp(0.35 + (lum / 0.72) * 0.65, 0.5, 1.12); break; }
      // falls through
      case CHEST: c = look.top ? Tp : T; k = s * n; break;
      case LEG2: if (!look.pants) { c = T; k = s * clamp(0.35 + (lum / 0.72) * 0.65, 0.5, 1.12); break; }
      // falls through
      case LEG: c = look.pants ? A : T; k = look.pants ? s * 0.97 : s * n; break;
      case SKIN: c = T; k = s * n; break;
      case TRUNKS: c = A; k = s * (0.8 + lum * 0.55); break;
      case STRIPE: if (look.pants && !look.stripe) { c = A; k = s * (0.8 + lum * 0.55); break; }
      // falls through
      case BAND: c = B; k = 0.95 * s; break;
      case BOOT: c = Bt; k = 0.75 + lum * 0.35; break;
      case SOCK: c = look.pants ? A : [232, 232, 228]; k = 0.95; break;
      case SOLE: c = [34, 34, 38]; k = 1; break;
      case HAIR: c = Hr; k = 0.55 + lum * 1.1; if (look.bald) out[o + 3] = 0; break;
      case SCALP: c = look.bald ? T : Hr; k = look.bald ? 0.93 : 0.7 + lum * 0.7; break;
    }
    out[o + 3] = p === HAIR ? out[o + 3] : 255;
    for (let j = 0; j < 3; j++) out[o + j] = clamp(c[j] * k, 0, 255);
  }
  tex.update(out);
}

// ---------------------------------------------------------------- gloves
// (a hand node: the arm hangs down −y, the palm toward the body)
let gloveMat = null;
function paintVerts(m, c) {
  const n = m.getTotalVertices(), a = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b, 1], i * 4);
  m.setVerticesData(BABYLON.VertexBuffer.ColorKind, a);
  return m;
}
export function makeGlove(col, side, trim = "#f4f4f0") {
  if (!gloveMat) {
    gloveMat = new BABYLON.StandardMaterial("boxGlove", scene);
    gloveMat.specularColor = new BABYLON.Color3(0.5, 0.5, 0.5);
    gloveMat.specularPower = 60;
    gloveMat.emissiveColor = new BABYLON.Color3(0.12, 0.12, 0.12);
  }
  const c = hex(col), w = hex(trim), k = side === "L" ? -1 : 1;
  const ball = (x, y, z, sx, sy, sz, cc) => {
    const m = MB.CreateSphere("g", { diameter: 1, segments: 10 }, scene);
    m.scaling.set(sx, sy, sz);
    m.position.set(x, y, z);
    return paintVerts(m, cc);
  };
  const cuff = MB.CreateCylinder("g", { diameterTop: 0.112, diameterBottom: 0.108, height: 0.1, tessellation: 14 }, scene);
  cuff.position.y = 0.03;
  const band = MB.CreateCylinder("g", { diameter: 0.118, height: 0.03, tessellation: 14 }, scene);
  band.position.y = 0.055;
  const m = BABYLON.Mesh.MergeMeshes([
    ball(0, -0.085, 0.005, 0.128, 0.165, 0.15, c), // the fist
    ball(0, -0.05, -0.012, 0.112, 0.13, 0.12, c), // the back of the hand
    ball(-0.015 * k, -0.075, 0.068, 0.055, 0.115, 0.055, c.scale(0.86)), // the thumb
    paintVerts(cuff, c.scale(0.9)), paintVerts(band, w),
  ], true, true);
  m.name = "boxGlove";
  m.material = gloveMat;
  m.isPickable = false;
  m.layerMask = INSIDE_MASK;
  return m;
}

// Tape round bare knuckles, for people who don't bother with gloves.
// (round the wrist and the palm; the fist itself stays bare)
let tapeMat = null;
export function makeWrap(col) {
  if (!tapeMat) {
    tapeMat = new BABYLON.StandardMaterial("boxTape", scene);
    tapeMat.specularColor = BABYLON.Color3.Black();
    tapeMat.emissiveColor = new BABYLON.Color3(0.08, 0.08, 0.08);
  }
  const c = hex(col), ring = (y, x, z, h, k, tilt) => {
    const m = MB.CreateCylinder("g", { diameter: 1, height: 1, tessellation: 14 }, scene);
    m.scaling.set(x, h, z); m.position.y = y; m.rotation.x = tilt;
    return paintVerts(m, c.scale(k));
  };
  const m = BABYLON.Mesh.MergeMeshes([
    ring(0.045, 0.076, 0.082, 0.034, 0.9, 0.06), ring(0.018, 0.073, 0.08, 0.034, 1, -0.08), ring(-0.008, 0.07, 0.084, 0.032, 0.92, 0.1), // the wrist
    ring(-0.055, 0.062, 0.1, 0.028, 1, -0.05), // across the palm
  ], true, true);
  m.name = "boxWrap";
  m.material = tapeMat;
  m.isPickable = false;
  m.layerMask = INSIDE_MASK;
  return m;
}

// ---- other people who fight (pit.js), as they come: the Mixamo people of the
// street, in their own clothes. name: "npc1" ... Resolves to their kind, or null.
const others = {};
export function loadFighter(name) {
  return (others[name] ??= (async () => {
    try {
      if (!(await loadFists()) || !scene.getEngine().getCaps().textureFloat) return null;
      const res = await importGlb(`models/${name}.glb`, scene);
      if (!res) return null;
      const k = buildKind(scene, res, "pit_" + name), mat = k.mesh.material;
      mat.emissiveColor = new BABYLON.Color3(0.16, 0.15, 0.14);
      await mat.forceCompilationAsync(k.mesh, { useInstances: true });
      return (others[name].kind = k);
    } catch (e) {
      console.warn(`Couldn't use ${name} as a fighter:`, e);
      return null;
    }
  })());
}

// ---------------------------------------------------------------- one opponent
// fightPose (fistClips.js) says what they're doing; place() puts them there.
export function makeOpponent(look) {
  const root = new TN("boxer", scene);
  const p = {
    x: 0, z: 0, heading: 0, speed: 0, walk: 0, state: "brawl", brawl: {}, fight: null, model: null, root,
    headPivot: { rotation: { x: 0, y: 0, z: 0 } }, crouch: 0, bob: 0, posed: false, ax: [0, 0], az: [0, 0], look,
  };
  root.scaling.set(look.wide || 1, look.high || 1, look.wide || 1);
  const other = look.model && others[look.model] && others[look.model].kind;
  if (other) p.model = other.wear(p);
  if (p.model) p.model.copy.layerMask = INSIDE_MASK;
  else if (kind) {
    paintBoxer(look);
    p.model = kind.wear(p);
  }
  p.kind = p.model ? (other && p.model.kind === other ? other : kind) : null;
  if (p.model && p.kind === kind) {
    const m = p.model;
    m.copy.layerMask = INSIDE_MASK;
    m.handL = new TN("boxerL", scene);
    m.handL.rotationQuaternion = new BABYLON.Quaternion();
    m.handL.parent = root;
    const make = look.wraps ? makeWrap : makeGlove, col = look.wraps || look.gloves || look.trunks;
    p.gloves = [make(col, "L"), make(col, "R")];
    p.gloves[0].parent = m.handL;
    p.gloves[1].parent = m.hand;
  }
  return p;
}
// each frame, once they've been posed (y: the canvas they stand on)
export function drawOpponent(p, dt, y, lean, roll) {
  p.root.position.set(p.x, y, p.z);
  p.root.rotation.set(lean, p.heading, roll);
  if (!p.model) return false; // (a light figure: boxing.js draws it)
  p.kind.pose(p.model, p, dt);
  p.kind.upload();
  return true;
}
export function dropOpponent(p) {
  if (p.gloves) for (const g of p.gloves) g.dispose();
  if (p.model) {
    const m = p.model;
    if (m.handL) m.handL.dispose();
    m.handL = null;
    p.kind.takeOff(m);
    p.model = null;
  }
  p.root.dispose();
}
