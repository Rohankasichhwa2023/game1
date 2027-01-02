// bakeFolk.mjs — turns the quaternius_cc0-*-character models into the light
// people the city's crowd is drawn with (folkData.js and, in full, folkDataHi.js:
// both read by folk.js).
//
//   npm i meshoptimizer        (anywhere above this file, or set MESHOPT to its path)
//   node tools/bakeFolk.mjs
//
// Each character is stood up straight with the arms down, merged into one mesh,
// cut down to a "near" and a "far" version, and every corner is marked with the
// body part it belongs to, how firmly, that part's joint, and which of the
// person's own colours (shirt, trousers, skin, hair ...) it takes.
import fs from "node:fs";
import { pathToFileURL } from "node:url";
const { MeshoptSimplifier: MS } = await import(process.env.MESHOPT ? pathToFileURL(process.env.MESHOPT).href : "meshoptimizer");
await MS.ready;
const NEAR = 1500, FAR = 420;                     // (and uncut, for the MEDIUM and HIGH graphics: folkDataHi.js)
// colours: 0 shirt, 1 trousers, 2 skin, 3 hair, 4 jacket (a deeper shade of the
// shirt), 5 dark (shoes, eyes), 6 pale (collar, cuffs)
const SHIRT = 0, PANTS = 1, SKIN = 2, HAIR = 3, JACKET = 4, DARK = 5, PALE = 6;
const KINDS = [
  { f: "female-character-1348", c: { Skin: SKIN, Eyes: DARK, Eyebrows: HAIR, Shirt: PALE, Pants: PANTS, Shoes: DARK, HairBase: HAIR, Jacket: SHIRT, LightJacket: JACKET, Hair: HAIR } },
  { f: "female-character-1349", c: { Skin: SKIN, Eyes: DARK, Hair: HAIR, Shirt: SHIRT, Pants: PANTS, Socks: PALE, Shoes: DARK, HairBase: HAIR } },
  { f: "female-character-1350", c: { Skin: SKIN, Eyes: DARK, Hair: HAIR, Dress: SHIRT, Shoes: DARK } },
  { f: "male-character-1354", c: { Skin: SKIN, Eyes: DARK, Hair: HAIR, Hair2: HAIR, Shirt: SHIRT, Shirt2: JACKET, Pants: PANTS, Socks: PALE, Shoes: DARK } },
  { f: "male-character-1355", c: { Skin: SKIN, TieTexture: JACKET, Eyes: DARK, Hair: HAIR, Shirt: SHIRT, Pants: PANTS, Details: PALE } },
];
// ---- small maths (column-major 4x4)
const mul = (a, b) => { const o = new Array(16).fill(0); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]; return o; };
const trs = (t = [0, 0, 0], q = [0, 0, 0, 1], s = [1, 1, 1]) => {
  const [x, y, z, w] = q;
  return [(1 - 2 * (y * y + z * z)) * s[0], 2 * (x * y + z * w) * s[0], 2 * (x * z - y * w) * s[0], 0,
    2 * (x * y - z * w) * s[1], (1 - 2 * (x * x + z * z)) * s[1], 2 * (y * z + x * w) * s[1], 0,
    2 * (x * z + y * w) * s[2], 2 * (y * z - x * w) * s[2], (1 - 2 * (x * x + y * y)) * s[2], 0, ...t, 1];
};
const at = (m) => [m[12], m[13], m[14]];
const pt = (m, p) => [0, 1, 2].map((r) => m[r] * p[0] + m[4 + r] * p[1] + m[8 + r] * p[2] + m[12 + r]);
const sub = (a, b) => a.map((v, i) => v - b[i]), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l); };
function between(a, b) { a = norm(a); b = norm(b); const c = cross(a, b), w = 1 + dot(a, b), l = Math.hypot(...c, w); return [c[0] / l, c[1] / l, c[2] / l, w / l]; }
const about = (p, q) => mul(trs(p), mul(trs([0, 0, 0], q), trs(p.map((v) => -v))));

function load(file) {
  const b = fs.readFileSync(file), n = b.readUInt32LE(12), g = JSON.parse(b.subarray(20, 20 + n)), bin = b.subarray(28 + n);
  const acc = (i) => {
    const a = g.accessors[i], v = g.bufferViews[a.bufferView], w = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }[a.type];
    const [rd, sz] = { 5121: ["readUInt8", 1], 5123: ["readUInt16LE", 2], 5125: ["readUInt32LE", 4], 5126: ["readFloatLE", 4] }[a.componentType];
    const st = v.byteStride || w * sz, o = (v.byteOffset || 0) + (a.byteOffset || 0), out = new Array(a.count * w), k = a.normalized ? (sz === 1 ? 1 / 255 : 1 / 65535) : 1;
    for (let e = 0; e < a.count; e++) for (let c = 0; c < w; c++) out[e * w + c] = bin[rd](o + e * st + c * sz) * k;
    return out;
  };
  return { g, acc };
}

function bake({ f, c }) {
  const { g, acc } = load(new URL(`../models/quaternius_cc0-${f}.glb`, import.meta.url));
  const N = g.nodes, par = {}, byName = {};
  N.forEach((o, i) => { byName[o.name] = i; (o.children || []).forEach((k) => (par[k] = i)); });
  // the first frame of standing about
  const an = g.animations.find((a) => /Standing/.test(a.name)) || g.animations.find((a) => /Idle/.test(a.name));
  const T = N.map((o) => ({ t: o.translation, q: o.rotation, s: o.scale, m: o.matrix }));
  for (const ch of an.channels) { const s = an.samplers[ch.sampler], v = acc(s.output); const k = { translation: "t", rotation: "q", scale: "s" }[ch.target.path]; T[ch.target.node][k] = v.slice(0, k === "q" ? 4 : 3); }
  const W = {}, world = (i) => W[i] || (W[i] = mul(par[i] === undefined ? trs() : world(par[i]), T[i].m || trs(T[i].t, T[i].q, T[i].s)));
  N.forEach((_, i) => world(i));
  const turn = (i, M) => { W[i] = mul(M, W[i]); for (const k of N[i].children || []) turn(k, M); };
  const J = (n) => at(W[byName[n]]);
  // limbs straight down: upper part, then the lower
  const straight = (a, b, tip, d1, d2) => {
    turn(byName[a], about(J(a), between(sub(J(b), J(a)), d1)));
    turn(byName[b], about(J(b), between(sub(J(tip), J(b)), d2)));
  };
  for (const s of ["L", "R"]) {
    const sg = Math.sign(J("UpperArm." + s)[0]);
    straight("UpperArm." + s, "LowerArm." + s, "Palm." + s, [sg * 0.1, -1, -0.04], [sg * 0.02, -1, 0.14]);
    straight("UpperLeg." + s, "LowerLeg." + s, "LowerLeg." + s + "_end", [sg * 0.02, -1, 0.02], [0, -1, -0.03]);
    // (the feet are bones of their own: they go where the shins end)
    const foot = byName["Foot." + s];
    if (par[foot] !== byName["LowerLeg." + s]) { const d = sub(J("LowerLeg." + s + "_end"), J("Foot." + s)); turn(foot, trs(d)); }
  }
  const skin = g.skins[0], ibm = acc(skin.inverseBindMatrices), jm = skin.joints.map((j, i) => mul(W[j], ibm.slice(i * 16, i * 16 + 16)));
  // body part of each bone: 0 / 1 leg on -x / +x, 2 body, 3 / 4 arm, 5 head.
  // (glTF is right-handed, the game left-handed: x is flipped)
  const partOf = skin.joints.map((j) => {
    const nm = N[j].name, left = /\.L/.test(nm);
    if (/^(Head|Neck)/.test(nm)) return 5;
    if (/Leg|Foot|Pole/.test(nm)) return left ? 0 : 1;
    if (/UpperArm|LowerArm|Palm|Hand|Finger|Thumb/.test(nm)) return left ? 3 : 4;
    return 2;
  });
  const P = [], slot = [], pw = [], tris = [], weld = new Map();
  for (const m of g.meshes) for (const pr of m.primitives) {
    const mat = g.materials[pr.material].name, sl = c[mat];
    if (sl === undefined) throw new Error(`${f}: material ${mat}`);
    const p = acc(pr.attributes.POSITION), j = acc(pr.attributes.JOINTS_0), w = acc(pr.attributes.WEIGHTS_0), ix = acc(pr.indices), map = [];
    for (let v = 0; v < p.length / 3; v++) {
      let q = [0, 0, 0], tot = 0; const parts = [0, 0, 0, 0, 0, 0];
      for (let k = 0; k < 4; k++) { const ww = w[v * 4 + k]; if (!ww) continue; const r = pt(jm[j[v * 4 + k]], p.slice(v * 3, v * 3 + 3)); q = q.map((a, i) => a + r[i] * ww); parts[partOf[j[v * 4 + k]]] += ww; tot += ww; }
      q = q.map((a) => a / tot); q[0] = -q[0];
      const key = q.map((a) => Math.round(a * 1e4)).join() + "," + sl;
      if (!weld.has(key)) { weld.set(key, P.length); P.push(q); slot.push(sl); pw.push(parts.map((a) => a / tot)); }
      map.push(weld.get(key));
    }
    for (let i = 0; i < ix.length; i += 3) { const t = [map[ix[i]], map[ix[i + 1]], map[ix[i + 2]]]; if (t[0] !== t[1] && t[1] !== t[2] && t[0] !== t[2]) tris.push(...t); }
  }
  // the game's size: feet on the ground, 1.76 m tall
  let lo = Infinity, hi = -Infinity; for (const q of P) { lo = Math.min(lo, q[1]); hi = Math.max(hi, q[1]); }
  const k = 1.76 / (hi - lo), cz = J("Hips")[2], fit = (q) => [q[0] * k, (q[1] - lo) * k, (q[2] - cz) * k];
  const joint = (n) => { const q = J(n); return fit([-q[0], q[1], q[2]]); };
  const piv = [joint("UpperLeg.L"), joint("UpperLeg.R"), [0, 0, 0], joint("UpperArm.L"), joint("UpperArm.R"), joint("Neck")];
  const pos = new Float32Array(P.flatMap(fit));
  // ---- cut down (colour edges and part edges count as detail)
  const attrs = new Float32Array(P.length * 13);
  for (let i = 0; i < P.length; i++) { attrs[i * 13 + slot[i]] = 1; for (let q = 0; q < 6; q++) attrs[i * 13 + 7 + q] = pw[i][q]; }
  const wts = [...new Array(7).fill(0.02), ...new Array(6).fill(0.04)];
  const cut = (want) => {
    const [ix, err] = !want ? [new Uint32Array(tris), 0] : MS.simplifyWithAttributes(new Uint32Array(tris), pos, 3, attrs, 13, wts, null, want * 3, 1, ["Prune"]);
    const out = { p: [], n: [], a: [], w: [], v: [], i: [], piv }, id = new Map();
    // smooth normals over everything at one place
    const nm = new Map(), pk = (v) => [0, 1, 2].map((q) => Math.round(pos[v * 3 + q] * 1e4)).join();
    for (let i = 0; i < ix.length; i += 3) {
      const [A, B, C] = [0, 1, 2].map((q) => [...pos.subarray(ix[i + q] * 3, ix[i + q] * 3 + 3)]);
      const fn = cross(sub(C, A), sub(B, A));                        // (x flipped above: the winding turned over)
      for (let q = 0; q < 3; q++) { const key = pk(ix[i + q]), o = nm.get(key) || [0, 0, 0]; nm.set(key, o.map((v, z) => v + fn[z])); }
    }
    for (let i = 0; i < ix.length; i += 3) for (const v of [ix[i], ix[i + 1], ix[i + 2]]) {
      if (!id.has(v)) {
        id.set(v, out.a.length);
        out.p.push(...pos.subarray(v * 3, v * 3 + 3)); out.n.push(...norm(nm.get(pk(v))));
        // the limb it moves with most, and how much
        let best = 2, bw = 0; for (const q of [0, 1, 3, 4, 5]) if (pw[v][q] > bw) { bw = pw[v][q]; best = q; }
        if (bw < 0.04) { best = 2; bw = 1; }
        out.a.push(best * 8 + slot[v]); out.w.push(bw);
      }
      out.i.push(id.get(v));
    }
    console.log(f, "tris", tris.length / 3, "->", out.i.length / 3, "verts", out.a.length, "err", err.toFixed(4));
    return out;
  };
  console.log("  joints", piv.map((q) => q.map((v) => v.toFixed(2)).join(" ")).join(" | "), "palm", joint("Palm.R").map((v) => v.toFixed(2)).join(" "));
  return [cut(NEAR), cut(FAR), cut(0)];
}
// ---- packed: positions 16 bit (2 m each way), normals and weights 8 bit
const b64 = (a) => Buffer.from(a.buffer).toString("base64");
const all = KINDS.map((K) => bake(K).map((m) => ({
  p: b64(Int16Array.from(m.p, (v) => Math.round((v / 2) * 32767))), n: b64(Int8Array.from(m.n, (v) => Math.round(v * 127))),
  a: b64(Uint8Array.from(m.a)), w: b64(Uint8Array.from(m.w, (v) => Math.round(v * 255))), i: b64(Uint16Array.from(m.i)), piv: m.piv.map((q) => q.map((v) => +v.toFixed(4))),
})));
const kinds = all.map((l) => l.slice(0, 2)), full = all.map((l) => l[2]);
fs.writeFileSync(new URL("../folkData.js", import.meta.url), "// Made by tools/bakeFolk.mjs from models/quaternius_cc0-*-character-*.glb (CC0). Don't edit.\nexport default " + JSON.stringify(kinds) + ";\n");
fs.writeFileSync(new URL("../folkDataHi.js", import.meta.url), "// The same people as folkData.js, uncut (MEDIUM and HIGH graphics). Made by tools/bakeFolk.mjs. Don't edit.\nexport default " + JSON.stringify(full) + ";\n");
