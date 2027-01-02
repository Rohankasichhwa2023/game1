// sealife.js — what lives in the sea round the cities.
//
//   the floor   kelp forests swaying up toward the light, beds of seagrass,
//               coral reefs (branching coral, brain coral, sea fans, tube
//               sponges, anemones) in the sunlit shallows, rocks, starfish
//   fish        schools of silver sardines and blue-green mackerel out in
//               open water, little groups of yellow, blue and orange reef
//               fish near the bottom, the odd big grouper; they scatter
//               when you swim through them
//   sharks      cruise the deeper water. Dive near one and it comes round
//               to look at you, circles, and may dart in for a bite —
//               then it swims off for a while
//   dolphins    a pod racing along just under the surface, leaping clear
//               of the water (you see them from a boat or the shore too),
//               clicking and whistling when you're under with them
//   a whale     out in the deep: gliding past, rising every minute or so to
//               blow (the spout shows above the water), singing
//
// Everything is placed round the camera, not over the whole sea: the floor
// life is laid out on a 3 m grid from a hash of each cell (so a spot always
// has the same plants, however you come back to it), and the animals are
// moved off into the murk and brought back in somewhere else once they're
// far behind you. The floor life and fish are only drawn while you're under
// water; the dolphins, the whale and the sharks also while you're near deep
// water (a leap or a blow is seen from above).
//
// One shader draws it all (thin instances: one draw call per kind), lit and
// fogged like the sea floor (underwater.js). It bends the bodies as they
// swim: fish and sharks side to side, dolphins and the whale up and down,
// plants swaying in the current.
import { scene, clamp, radialTex } from "./engine.js";
import { GFX, RICH } from "./gfx.js";
import { perlin, sstep } from "./isleGen.js";
import { seabedH, waterDepth, inRiver, SURF_Y } from "./underwater.js";

// ---------------------------------------------------------------- the shader
BABYLON.Effect.ShadersStore.seaLifeVertexShader = `
precision highp float;
attribute vec3 position;
attribute vec3 normal;
attribute vec4 color;     // rgb (tinted: r = shade, g = toward white), a = how much it bends
attribute vec4 world0;
attribute vec4 world1;
attribute vec4 world2;
attribute vec4 world3;
#ifdef TINTED
attribute vec4 instanceColor;
#endif
uniform mat4 viewProjection;
uniform float time;
uniform float bendMode;   // 0 side to side, 1 up and down, 2 swaying in the current
uniform float bendAmp;
uniform float bendFreq;
uniform float bendSpeed;
varying vec3 vPos;
varying vec3 vN;
varying vec3 vCol;
varying vec3 vL;
void main() {
  vL = position;
  mat4 W = mat4(world0, world1, world2, world3);
  vec3 p = position;
  float ph = world3.x * 0.37 + world3.z * 0.23 + world3.y * 0.11;
  float w = color.a;
  if (bendMode < 0.5) p.x += sin(p.z * bendFreq - time * bendSpeed + ph) * bendAmp * w;
  else if (bendMode < 1.5) p.y += sin(p.z * bendFreq - time * bendSpeed + ph) * bendAmp * w;
  else {
    float s = sin(time * bendSpeed + ph + p.y * bendFreq) * bendAmp * w * p.y;
    p.x += s;
    p.z += s * 0.6 + sin(time * bendSpeed * 0.7 + ph * 1.3) * bendAmp * 0.4 * w * p.y;
  }
  vec4 wp = W * vec4(p, 1.0);
  vPos = wp.xyz;
  vN = normalize(mat3(W) * normal);
#ifdef TINTED
  vCol = mix(instanceColor.rgb * color.r, vec3(0.9, 0.92, 0.9), color.g);
#else
  vCol = color.rgb;
#endif
  gl_Position = viewProjection * wp;
}`;
BABYLON.Effect.ShadersStore.seaLifeFragmentShader = `
precision highp float;
varying vec3 vPos;
varying vec3 vN;
varying vec3 vCol;
varying vec3 vL;
uniform vec3 camPos;
uniform float light;
uniform float torch;
uniform float surf;
uniform float time;
uniform vec3 fogColor;
uniform vec2 fogRange;
#ifdef FULL
float h3(vec3 p) { p = fract(p * vec3(0.1031, 0.1130, 0.0973)); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }
float n3(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h3(i), h3(i + vec3(1, 0, 0)), f.x), mix(h3(i + vec3(0, 1, 0)), h3(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(h3(i + vec3(0, 0, 1)), h3(i + vec3(1, 0, 1)), f.x), mix(h3(i + vec3(0, 1, 1)), h3(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
#endif
float caust(vec2 p, float t) {
  float a = sin(p.x * 1.7 + sin(p.y * 1.3 + t * 1.1) * 1.6 + t * 0.8);
  float b = sin(p.y * 1.9 + sin(p.x * 1.1 - t * 0.9) * 1.7 - t * 0.7);
  float c = sin((p.x + p.y) * 1.3 + sin(p.x * 0.7 - p.y * 0.9 + t * 0.6) * 2.0 + t * 0.5);
  return pow(1.0 - abs((a + b + c) * 0.3333), 7.0);
}
void main() {
  vec3 n = normalize(vN);
  if (!gl_FrontFacing) n = -n;
  float dist = length(camPos - vPos);
  float lam = 0.42 + 0.58 * clamp(n.y * 0.7 + 0.3, 0.0, 1.0);
  vec3 col;
  vec3 base = vCol;
#ifdef FULL
  vec3 toCam = (camPos - vPos) / max(dist, 0.001);
  float near = clamp(1.0 - dist / 30.0, 0.0, 1.0), shine = 0.0;
#ifdef PLANT
  // leaves: veined and blotched, and the light from above comes through them
  base *= 0.82 + 0.3 * n3(vL * vec3(14.0, 60.0, 14.0)) * near + 0.14 * n3(vL * vec3(90.0, 260.0, 90.0)) * near;
  lam = mix(lam, 1.05, 0.45) + 0.3 * pow(clamp(-toCam.y * 0.5 + 0.5, 0.0, 1.0), 2.0);
  shine = 0.10 * pow(1.0 - abs(dot(n, toCam)), 3.0);
#endif
#ifdef SKIN
  // skin and scales: faint mottling, a wet sheen along the back
  base *= 0.9 + 0.2 * n3(vL * vec3(26.0, 26.0, 18.0)) + 0.1 * (n3(vL * 120.0) - 0.5) * near;
  shine = (0.05 + 0.3 * pow(clamp(dot(n, normalize(toCam + vec3(0.1, 1.0, 0.15))), 0.0, 1.0), 24.0)) * clamp(n.y + 0.5, 0.0, 1.0);
#endif
#ifdef STONE
  // rock and coral: a rough, pitted face
  float g0 = n3(vL * 34.0), g1 = n3(vL * 85.0);
  n = normalize(n + (vec3(n3(vL * 34.0 + 7.3), g0, n3(vL * 34.0 + 19.1)) - 0.5) * 0.7 * near);
  lam = 0.42 + 0.58 * clamp(n.y * 0.7 + 0.3, 0.0, 1.0);
  base *= 1.0 + near * (0.32 * (g0 - 0.5) + 0.25 * (g1 - 0.5));
#endif
#endif
  if (vPos.y < surf) {
    col = base * lam * light * mix(0.3, 1.0, exp(vPos.y * 0.045));
    col += vec3(0.5, 0.75, 0.7) * caust(vPos.xz * 0.45, time * 1.3) * light * exp(vPos.y * 0.09) * 0.45 * max(n.y, 0.0);
  } else {
    // out in the air (a leap, a whale's back): the sunlight
    col = base * (0.35 + 0.65 * clamp(n.y * 0.6 + 0.45, 0.0, 1.0)) * (0.12 + 0.88 * light);
  }
#ifdef FULL
  col += vec3(0.6, 0.85, 0.9) * shine * (light + torch * near);
#endif
  col += base * torch * 0.55 * clamp(1.0 - dist / 30.0, 0.0, 1.0);
  float f = clamp((fogRange.y - dist) / max(fogRange.y - fogRange.x, 1.0), 0.0, 1.0);
  gl_FragColor = vec4(mix(fogColor, col, f), 1.0);
}`;

const mats = [];
function lifeMat(name, { mode = 0, amp = 0, freq = 1, speed = 1, tinted = false } = {}) {
  // (Babylon adds the thin instances' world0..3 and instanceColor itself)
  const attributes = ["position", "normal", "color"];
  const m = new BABYLON.ShaderMaterial(name, scene, { vertex: "seaLife", fragment: "seaLife" }, {
    attributes,
    uniforms: ["viewProjection", "time", "bendMode", "bendAmp", "bendFreq", "bendSpeed", "camPos", "light", "torch", "surf", "fogColor", "fogRange"],
    defines: [
      ...(tinted ? ["#define TINTED"] : []),
      ...(RICH ? ["#define FULL", mode === 2 && !tinted ? "#define PLANT" : mode < 2 && amp > 0 ? "#define SKIN" : "#define STONE"] : []),
    ],
  });
  m.backFaceCulling = false;
  m.setFloat("bendMode", mode);
  m.setFloat("bendAmp", amp);
  m.setFloat("bendFreq", freq);
  m.setFloat("bendSpeed", speed);
  mats.push(m);
  return m;
}

// ---------------------------------------------------------------- geometry
// (MEDIUM and HIGH) a body's stations with `n` steps between each two, on a
// smooth curve through them all
function smoothProfile(pr, n) {
  if (pr.length < 3) return pr;
  const out = [], at = (i, k) => pr[clamp(i, 0, pr.length - 1)][k] || 0;
  for (let i = 0; i < pr.length - 1; i++)
    for (let s = 0; s < n; s++) {
      const t = s / n;
      out.push([0, 1, 2, 3].map((k) => {
        const a = at(i - 1, k), b = at(i, k), c = at(i + 1, k), d = at(i + 2, k);
        if (k === 0) return b + (c - b) * t;
        const v = 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
        return k === 3 ? v : Math.max(Math.min(b, c) * 0.9, v);
      }));
    }
  out.push(pr[pr.length - 1]);
  return out;
}
// A little builder: rings swept along z (bodies), flat polygons (fins,
// leaves), boxes and spheres; every vertex has a colour and a bend weight.
class Geo {
  constructor() {
    this.pos = [];
    this.col = [];
    this.idx = [];
  }
  v(x, y, z, c) {
    this.pos.push(x, y, z);
    this.col.push(c[0], c[1], c[2], c[3]);
    return this.pos.length / 3 - 1;
  }
  tri(a, b, c) {
    this.idx.push(a, b, c);
  }
  // a body: rings at each profile station [z, half width, half height, y offset];
  // colour(ny, z) → [r, g, b, bend]
  body(profile, segs, colour) {
    if (RICH) (profile = smoothProfile(profile, GFX.tess * 2)), (segs = Math.round(segs * GFX.tess * 1.4));
    const rings = [];
    for (const [z, w, h, yo = 0] of profile) {
      const ring = [];
      for (let s = 0; s < segs; s++) {
        const a = (s / segs) * Math.PI * 2, ny = Math.sin(a);
        ring.push(this.v(Math.cos(a) * w, ny * h + yo, z, colour(ny, z)));
      }
      rings.push(ring);
    }
    for (let r = 0; r < rings.length - 1; r++)
      for (let s = 0; s < segs; s++) {
        const a = rings[r][s], b = rings[r][(s + 1) % segs], c = rings[r + 1][(s + 1) % segs], d = rings[r + 1][s];
        this.tri(a, c, b);
        this.tri(a, d, c);
      }
    return this;
  }
  // a flat polygon (a fan from its first point), drawn from both sides
  poly(pts, c) {
    const ids = pts.map((p) => this.v(p[0], p[1], p[2], typeof c === "function" ? c(p) : c));
    for (let k = 1; k < ids.length - 1; k++) this.tri(ids[0], ids[k], ids[k + 1]);
    return this;
  }
  // a tapering stalk from a to b (4 sides)
  stalk(a, b, r0, r1, c0, c1) {
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], l = Math.hypot(dx, dy, dz);
    const ux = dx / l, uy = dy / l, uz = dz / l;
    // two directions across it
    let px = -uz, py = 0, pz = ux;
    if (Math.hypot(px, pz) < 0.1) (px = 1), (py = 0), (pz = 0);
    const pl = Math.hypot(px, py, pz);
    px /= pl; pz /= pl; py /= pl;
    const qx = uy * pz - uz * py, qy = uz * px - ux * pz, qz = ux * py - uy * px;
    const N = RICH ? 8 : 4;
    const ring = (o, r, c) => Array.from({ length: N }, (_, k) => {
      const an = (k / N) * Math.PI * 2, ca = Math.cos(an) * r, sa = Math.sin(an) * r;
      return this.v(o[0] + px * ca + qx * sa, o[1] + py * ca + qy * sa, o[2] + pz * ca + qz * sa, c);
    });
    const A = ring(a, r0, c0), B = ring(b, r1, c1);
    for (let k = 0; k < N; k++) {
      const k1 = (k + 1) % N;
      this.tri(A[k], B[k1], A[k1]);
      this.tri(A[k], B[k], B[k1]);
    }
    return this;
  }
  // a lumpy ball (rocks, brain coral): an icosphere pushed in and out
  lump(r, sq, rough, c, seed = 1) {
    const s = BABYLON.MeshBuilder.CreateIcoSphere("tmp", RICH ? { radius: 1, subdivisions: GFX.tess * 4, flat: false } : { radius: 1, subdivisions: 2 }, scene);
    const p = s.getVerticesData(BABYLON.VertexBuffer.PositionKind), ix = s.getIndices();
    s.dispose();
    const base = this.pos.length / 3;
    for (let i = 0; i < p.length; i += 3) {
      const x = p[i], y = p[i + 1], z = p[i + 2];
      const k = 1 + rough * (Math.sin(x * 5.1 + seed) * Math.sin(y * 4.3 + seed * 2) * Math.sin(z * 4.7 - seed));
      this.v(x * r * k, Math.max(-0.15, y * r * sq * k), z * r * k, typeof c === "function" ? c(x, y, z) : c);
    }
    for (const i of ix) this.idx.push(base + i);
    return this;
  }
  mesh(name) {
    const m = new BABYLON.Mesh(name, scene);
    const vd = new BABYLON.VertexData();
    vd.positions = this.pos;
    vd.colors = this.col;
    vd.indices = this.idx;
    const nrm = [];
    BABYLON.VertexData.ComputeNormals(this.pos, this.idx, nrm);
    vd.normals = nrm;
    vd.applyToMesh(m);
    m.isPickable = false;
    m.alwaysSelectAsActiveMesh = true; // (thin instances round the camera: never pre-culled)
    return m;
  }
}

// ---------------------------------------------------------------- thin instances
// A kind of thing: a mesh with room for `cap` copies (and their colours).
function kind(mesh, cap, tinted) {
  const k = { mesh, cap, n: 0, mat: new Float32Array(cap * 16), col: tinted ? new Float32Array(cap * 4) : null };
  // (always at least one copy, tucked away: with none, Babylon would build
  // the shader again without instancing — and again with it, later)
  k.mat[0] = k.mat[5] = k.mat[10] = 0.0001;
  k.mat[13] = -5000;
  k.mat[15] = 1;
  mesh.thinInstanceSetBuffer("matrix", k.mat, 16, false);
  if (tinted) mesh.thinInstanceSetBuffer("color", k.col, 4, false);
  mesh.thinInstanceCount = 1;
  return k;
}
function flush(k) {
  if (k.n === 0) {
    k.mat[0] = k.mat[5] = k.mat[10] = 0.0001;
    k.mat[12] = 0; k.mat[13] = -5000; k.mat[14] = 0;
  }
  k.mesh.thinInstanceCount = Math.max(1, k.n);
  k.mesh.thinInstanceBufferUpdated("matrix");
  if (k.col) k.mesh.thinInstanceBufferUpdated("color");
}
// put copy i at (x, y, z): heading yaw, nose up `pitch`, banked `roll`, scale (sx, sy, sz)
function place(k, i, x, y, z, yaw, pitch, roll, sx, sy, sz) {
  const o = i * 16, m = k.mat;
  const sa = Math.sin(yaw), ca = Math.cos(yaw), sp = Math.sin(pitch), cp = Math.cos(pitch);
  const fx = sa * cp, fy = sp, fz = ca * cp; // forward
  let rx = ca, ry = 0, rz = -sa; // right
  let ux = fy * rz - fz * ry, uy = fz * rx - fx * rz, uz = fx * ry - fy * rx; // up
  if (roll) {
    const cr = Math.cos(roll), sr = Math.sin(roll);
    const nrx = rx * cr + ux * sr, nry = ry * cr + uy * sr, nrz = rz * cr + uz * sr;
    ux = ux * cr - rx * sr; uy = uy * cr - ry * sr; uz = uz * cr - rz * sr;
    rx = nrx; ry = nry; rz = nrz;
  }
  m[o] = rx * sx; m[o + 1] = ry * sx; m[o + 2] = rz * sx; m[o + 3] = 0;
  m[o + 4] = ux * sy; m[o + 5] = uy * sy; m[o + 6] = uz * sy; m[o + 7] = 0;
  m[o + 8] = fx * sz; m[o + 9] = fy * sz; m[o + 10] = fz * sz; m[o + 11] = 0;
  m[o + 12] = x; m[o + 13] = y; m[o + 14] = z; m[o + 15] = 1;
}
function tint(k, i, r, g, b) {
  k.col[i * 4] = r; k.col[i * 4 + 1] = g; k.col[i * 4 + 2] = b; k.col[i * 4 + 3] = 1;
}

// ---------------------------------------------------------------- the templates
const shade = (ny, base, belly = 0) => [base * (0.78 + 0.22 * ny), ny < -0.2 ? belly : 0, 0];
function buildTemplates() {
  const T = {};
  // kelp: two crossed ribbons, 1 tall (scaled to the depth), olive to gold-green
  if (RICH) {
    // (the whole plant: a thin stalk, and long wavy blades all the way up it,
    // each from its float, trailing up and out)
    const g = new Geo(), JO = 12, BL = Math.round(15 * GFX.tess), SEG = 7;
    const way = (t) => [0.03 * Math.sin(t * 9), t, 0.03 * Math.sin(t * 7 + 1)];
    const ink = (t, k) => [(0.24 + 0.2 * t) * k, (0.27 + 0.2 * t) * k, (0.07 + 0.06 * t) * k, Math.pow(t, 1.3)];
    for (let s = 0; s < JO; s++) {
      const a = s / JO * 0.93, b = (s + 1) / JO * 0.93;
      g.stalk(way(a), way(b), 0.018 - 0.01 * a, 0.018 - 0.01 * b, ink(a, 0.7), ink(b, 0.7));
    }
    for (let b = 0; b < BL; b++) {
      const t0 = 0.07 + 0.88 * (b / (BL - 1)), an = b * 2.4, o = way(Math.min(t0, 0.93)), k = 0.85 + 0.3 * ((b * 7) % 5) / 5;
      const len = (0.3 + 0.16 * ((b * 3) % 4) / 4) * (1 - 0.35 * t0), rise = 0.05 + 0.05 * t0, wide = 0.042 + 0.014 * ((b * 5) % 3);
      const ox = Math.cos(an), oz = Math.sin(an);
      let prev = null;
      for (let s = 0; s <= SEG; s++) {
        const u = s / SEG, out = len * Math.sin(u * 1.5) * 0.95, y = o[1] + rise * u * (0.5 + u), curl = 0.016 * Math.sin(u * 11 + b);
        const w = wide * Math.pow(Math.sin(Math.PI * Math.min(0.985, 0.06 + u * 0.93)), 0.7), c = ink(Math.min(1, y), k * (0.85 + 0.3 * u)), mid = ink(Math.min(1, y), k * 0.72);
        const x = o[0] + ox * out - oz * curl, z = o[2] + oz * out + ox * curl, ruff = 0.004 * Math.sin(u * 19 + b * 2);
        const row = [g.v(x + oz * w, y + ruff, z - ox * w, c), g.v(x, y - 0.003, z, mid), g.v(x - oz * w, y - ruff, z + ox * w, c)];
        if (prev) for (const q of [0, 1]) { g.tri(prev[q], row[q], prev[q + 1]); g.tri(prev[q + 1], row[q], row[q + 1]); }
        prev = row;
      }
    }
    T.kelp = g.mesh("seaKelp");
    T.kelp.material = lifeMat("seaKelpM", { mode: 2, amp: 0.12, freq: 1.6, speed: 0.9 });
  } else {
    const g = new Geo(), SEG = 10;
    for (const rot of [0, Math.PI / 2]) {
      const cx = Math.cos(rot), cz = Math.sin(rot);
      let prev = null;
      for (let s = 0; s <= SEG; s++) {
        const t = s / SEG, w = 0.06 + 0.16 * Math.sin(Math.min(1, t * 1.4) * Math.PI * 0.9) + 0.04 * Math.sin(t * 23);
        const c = [0.26 + 0.22 * t, 0.33 + 0.22 * t, 0.1 + 0.07 * t, Math.pow(t, 1.3)];
        const a = g.v(-cx * w, t, -cz * w, c), b = g.v(cx * w, t, cz * w, c);
        if (prev) { g.tri(prev[0], a, prev[1]); g.tri(prev[1], a, b); }
        prev = [a, b];
      }
    }
    T.kelp = g.mesh("seaKelp");
    T.kelp.material = lifeMat("seaKelpM", { mode: 2, amp: 0.12, freq: 1.6, speed: 0.9 });
  }
  // seagrass: a tuft of thin blades
  {
    const g = new Geo();
    const NB = RICH ? Math.round(9 * GFX.tess) : 9;
    for (let b = 0; b < NB; b++) {
      const a = (b / 9) * Math.PI * 2 + b, r = 0.05 + 0.12 * ((b * 7) % 5) / 5, h = 0.45 + 0.4 * ((b * 3) % 4) / 4, lean = 0.15;
      const x = Math.cos(a) * r, z = Math.sin(a) * r, tx = x + Math.cos(a) * lean, tz = z + Math.sin(a) * lean;
      const px = -Math.sin(a) * 0.025, pz = Math.cos(a) * 0.025;
      const c0 = [0.2, 0.36, 0.14, 0], c1 = [0.36, 0.55, 0.22, 1];
      if (RICH) {
        // (a long ribbon, bending over at the top)
        let prev = null;
        for (let s = 0; s <= 5; s++) {
          const u = s / 5, o = lean * u * u * 1.5, w = 0.8 * (1 - Math.pow(u, 3) * 0.95), c = c0.map((v, k) => v + (c1[k] - v) * u);
          const X = x + Math.cos(a) * o, Z = z + Math.sin(a) * o, row = [g.v(X - px * w, h * u, Z - pz * w, c), g.v(X + px * w, h * u, Z + pz * w, c)];
          if (prev) { g.tri(prev[0], row[0], prev[1]); g.tri(prev[1], row[0], row[1]); }
          prev = row;
        }
        continue;
      }
      g.poly([[x - px, 0, z - pz], [x + px, 0, z + pz], [tx, h, tz]], (p) => (p[1] > 0 ? c1 : c0));
    }
    T.grass = g.mesh("seaGrass");
    T.grass.material = lifeMat("seaGrassM", { mode: 2, amp: 0.25, freq: 3, speed: 1.3 });
  }
  // branching coral: stalks forking out and up (tinted)
  {
    const g = new Geo();
    const branch = (a, dir, len, r, depth) => {
      const b = [a[0] + dir[0] * len, a[1] + dir[1] * len, a[2] + dir[2] * len];
      g.stalk(a, b, r, r * 0.7, [0.75, 0, 0, 0], [1, 0.12, 0, 0]);
      if (depth > 0)
        for (const s of [-1, 1]) {
          const t = 0.55 * s + depth * 0.3;
          const nd = [dir[0] + Math.cos(t * 3 + depth) * 0.5 * s, dir[1] + 0.2, dir[2] + Math.sin(t * 3 + depth) * 0.5 * s];
          const l = Math.hypot(...nd);
          branch(b, nd.map((v) => v / l), len * 0.72, r * 0.7, depth - 1);
        }
    };
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2 + 0.4, d = [Math.cos(a) * 0.45, 1, Math.sin(a) * 0.45], l = Math.hypot(...d);
      branch([Math.cos(a) * 0.05, 0, Math.sin(a) * 0.05], d.map((v) => v / l), 0.32, 0.05, 2);
    }
    T.branch = g.mesh("seaCoralBranch");
    T.branch.material = lifeMat("seaCoralBranchM", { tinted: true });
  }
  // brain coral: a ridged dome (tinted)
  {
    const g = new Geo();
    g.lump(0.5, 0.65, 0.12, (x, y, z) => [0.7 + 0.3 * Math.abs(Math.sin(x * 14 + Math.sin(z * 9) * 2)), 0.05, 0, 0], 2.3);
    T.brain = g.mesh("seaCoralBrain");
    T.brain.material = lifeMat("seaCoralBrainM", { tinted: true });
  }
  // sea fan: a flat, lacy fan on a short stalk (tinted), swaying a little
  {
    const g = new Geo(), N = RICH ? 0 : 9;
    if (RICH) {
      // (a lace of fine twigs, forking and forking again, all in one plane)
      const twig = (x, y, an, len, r, d) => {
        const X = x + Math.sin(an) * len, Y = y + Math.cos(an) * len, c = (q) => [0.7 + 0.45 * q, 0.03, 0, q * 0.6];
        g.stalk([x, y, 0.012 * Math.sin(y * 30)], [X, Y, 0.012 * Math.sin(Y * 30)], r, r * 0.78, c(y), c(Y));
        if (d > 0) for (const s of [-1, 1]) twig(X, Y, an * 0.97 + s * (0.3 + 0.05 * Math.sin(X * 40 + d)), len * 0.86, r * 0.76, d - 1);
      };
      for (let k = -2; k <= 2; k++) twig(0, 0.12, k * 0.48, 0.135, 0.0125, GFX.tess > 1.5 ? 4 : 3);
    }
    for (let k = 0; k < N; k++) {
      const a0 = -1.1 + (k / N) * 2.2, a1 = -1.1 + ((k + 1) / N) * 2.2;
      const p = (a, r) => [Math.sin(a) * r, 0.12 + Math.cos(a) * r, 0];
      g.poly([p(a0, 0.08), p(a0, 0.62 - 0.08 * (k % 2)), p(a1, 0.62 - 0.08 * ((k + 1) % 2)), p(a1, 0.08)], (q) => [0.65 + 0.4 * (q[1] - 0.1), 0.03, 0, Math.max(0, q[1]) * 0.6]);
    }
    g.stalk([0, 0, 0], [0, 0.14, 0], 0.03, 0.025, [0.5, 0, 0, 0], [0.6, 0, 0, 0]);
    T.fan = g.mesh("seaFan");
    T.fan.material = lifeMat("seaFanM", { mode: 2, amp: 0.08, freq: 2, speed: 0.8, tinted: true });
  }
  // tube sponges: a cluster of hollow tubes (tinted)
  {
    const g = new Geo();
    for (const [x, z, h, r] of [[0, 0, 0.75, 0.09], [0.15, 0.06, 0.52, 0.07], [-0.1, 0.13, 0.4, 0.07], [0.05, -0.15, 0.6, 0.08]]) {
      const n0 = g.pos.length / 3;
      g.body([[0, r, r, 0], [h * 0.98, r * 1.1, r * 1.1, 0]].map(([zz, w, hh]) => [zz, w, hh, 0]), 7, (ny, zz) => [0.75 + 0.35 * (zz / h), 0, 0, 0]);
      // (laid along z by body(): stood upright below)
      const n = g.pos.length / 3;
      for (let i = n0; i < n; i++) {
        const y = g.pos[i * 3 + 2], zz = g.pos[i * 3 + 1];
        g.pos[i * 3] += x;
        g.pos[i * 3 + 1] = y;
        g.pos[i * 3 + 2] = zz + z;
      }
    }
    T.sponge = g.mesh("seaSponge");
    T.sponge.material = lifeMat("seaSpongeM", { tinted: true });
  }
  // anemone: a squat stalk and a crown of waving tentacles (tinted)
  {
    const g = new Geo();
    g.stalk([0, 0, 0], [0, 0.14, 0], 0.09, 0.11, [0.6, 0, 0, 0], [0.75, 0, 0, 0]);
    for (let k = 0; k < 14; k++) {
      const a = (k / 14) * Math.PI * 2, r = 0.08 + 0.03 * (k % 2);
      const b = [Math.cos(a) * r, 0.14, Math.sin(a) * r];
      g.stalk(b, [b[0] * 2.2, 0.32 + 0.05 * (k % 3), b[2] * 2.2], 0.018, 0.008, [0.85, 0.15, 0, 0.3], [1, 0.35, 0, 1]);
    }
    T.anemone = g.mesh("seaAnemone");
    T.anemone.material = lifeMat("seaAnemoneM", { mode: 2, amp: 0.5, freq: 6, speed: 1.6, tinted: true });
  }
  // rocks: lumpy grey stones
  {
    const g = new Geo();
    g.lump(0.5, 0.6, 0.25, (x, y, z) => { const v = 0.36 + 0.08 * Math.sin(x * 7 + z * 5) + 0.06 * y; return [v, v * 0.98, v * 0.93, 0]; }, 0.7);
    T.rock = g.mesh("seaRock");
    T.rock.material = lifeMat("seaRockM");
  }
  // starfish: a flat five-pointed star (tinted)
  {
    const g = new Geo(), pts = [[0, 0.03, 0]];
    for (let k = 0; k <= 10; k++) {
      const a = (k / 10) * Math.PI * 2, r = k % 2 ? 0.07 : 0.2;
      pts.push([Math.cos(a) * r, 0.02, Math.sin(a) * r]);
    }
    g.poly(pts, [0.9, 0, 0, 0]);
    T.star = g.mesh("seaStar");
    T.star.material = lifeMat("seaStarM", { tinted: true });
  }

  // ---- animals: 1 long (scaled to size), head toward +z, bend weight toward the tail
  const tailW = (z, from, to) => Math.pow(clamp((from - z) / (from - to), 0, 1), 1.4);
  // fish (tinted: back to belly)
  {
    const g = new Geo();
    const col = (ny, z) => [0.62 + 0.38 * Math.max(0, ny), ny < -0.25 ? 0.65 : 0, 0, tailW(z, 0.25, -0.55)];
    g.body([[0.5, 0.004, 0.004], [0.4, 0.06, 0.1], [0.18, 0.1, 0.17], [-0.08, 0.08, 0.13], [-0.3, 0.035, 0.06], [-0.38, 0.02, 0.035]], 7, col);
    g.poly([[0, 0, -0.35], [0, 0.17, -0.56], [0, 0.02, -0.48], [0, -0.17, -0.56]], (p) => [0.7, 0, 0, tailW(p[2], 0.25, -0.55)]);
    g.poly([[0, 0.15, 0.12], [0, 0.25, -0.02], [0, 0.12, -0.16]], [0.55, 0, 0, 0.3]);
    g.poly([[0.07, -0.05, 0.12], [0.16, -0.1, 0.0], [0.07, -0.06, 0.04]], [0.75, 0, 0, 0.05]);
    g.poly([[-0.07, -0.05, 0.12], [-0.16, -0.1, 0.0], [-0.07, -0.06, 0.04]], [0.75, 0, 0, 0.05]);
    T.fish = g.mesh("seaFish");
    T.fish.material = lifeMat("seaFishM", { mode: 0, amp: 0.09, freq: 7, speed: 14, tinted: true });
  }
  // shark: grey above, white below, tall dorsal fin, long upper tail lobe
  {
    const g = new Geo();
    const c = (ny, z) => [ny < -0.3 ? 0.88 : 0.4 + 0.08 * ny, ny < -0.3 ? 0.88 : 0.45 + 0.08 * ny, ny < -0.3 ? 0.86 : 0.5 + 0.08 * ny, tailW(z, 0.2, -0.65)];
    g.body([[0.5, 0.004, 0.004, -0.01], [0.44, 0.04, 0.035, -0.01], [0.32, 0.085, 0.08], [0.12, 0.11, 0.12], [-0.1, 0.09, 0.1], [-0.3, 0.05, 0.06], [-0.45, 0.022, 0.03]], 9, c);
    const grey = (w) => (p) => [0.4, 0.45, 0.5, w(p)];
    g.poly([[0, 0.1, 0.12], [0, 0.34, -0.03], [0, 0.3, -0.07], [0, 0.1, -0.08]], grey(() => 0.05));
    g.poly([[0.09, -0.06, 0.15], [0.36, -0.17, -0.05], [0.3, -0.16, -0.06], [0.09, -0.07, 0.02]], grey(() => 0.02));
    g.poly([[-0.09, -0.06, 0.15], [-0.36, -0.17, -0.05], [-0.3, -0.16, -0.06], [-0.09, -0.07, 0.02]], grey(() => 0.02));
    g.poly([[0, 0.0, -0.43], [0, 0.3, -0.68], [0, 0.26, -0.69], [0, 0.03, -0.53]], grey((p) => tailW(p[2], 0.2, -0.65)));
    g.poly([[0, 0.0, -0.43], [0, -0.03, -0.53], [0, -0.16, -0.62]], grey((p) => tailW(p[2], 0.2, -0.65)));
    g.poly([[0, -0.08, -0.2], [0, -0.14, -0.28], [0, -0.07, -0.3]], grey(() => 0.4));
    T.shark = g.mesh("seaShark");
    T.shark.material = lifeMat("seaSharkM", { mode: 0, amp: 0.06, freq: 4, speed: 5 });
  }
  // dolphin: sleek grey, a beak, curved dorsal fin, flukes laid flat
  {
    const g = new Geo();
    const c = (ny, z) => [ny < -0.35 ? 0.82 : 0.47 + 0.07 * ny, ny < -0.35 ? 0.84 : 0.52 + 0.07 * ny, ny < -0.35 ? 0.86 : 0.58 + 0.07 * ny, tailW(z, 0.15, -0.5)];
    g.body([[0.5, 0.012, 0.012, -0.02], [0.43, 0.025, 0.022, -0.02], [0.38, 0.06, 0.07], [0.3, 0.085, 0.1], [0.08, 0.1, 0.115], [-0.15, 0.075, 0.09], [-0.33, 0.035, 0.055], [-0.42, 0.022, 0.03]], 9, c);
    const gr = (w) => (p) => [0.47, 0.52, 0.58, w(p)];
    g.poly([[0, 0.1, 0.04], [0, 0.24, -0.1], [0, 0.2, -0.12], [0, 0.08, -0.1]], gr(() => 0.1));
    g.poly([[0.08, -0.07, 0.24], [0.24, -0.15, 0.1], [0.2, -0.14, 0.08], [0.08, -0.07, 0.15]], gr(() => 0.02));
    g.poly([[-0.08, -0.07, 0.24], [-0.24, -0.15, 0.1], [-0.2, -0.14, 0.08], [-0.08, -0.07, 0.15]], gr(() => 0.02));
    g.poly([[0, 0, -0.4], [0.18, 0.0, -0.52], [0.14, 0.0, -0.55], [0, 0, -0.48], [-0.14, 0.0, -0.55], [-0.18, 0.0, -0.52]], gr(() => 1));
    T.dolphin = g.mesh("seaDolphin");
    T.dolphin.material = lifeMat("seaDolphinM", { mode: 1, amp: 0.06, freq: 4, speed: 6 });
  }
  // whale: bulky and dark, pale belly, long pectoral fins, wide flukes
  {
    const g = new Geo();
    const c = (ny, z) => [ny < -0.4 ? 0.58 : 0.2 + 0.05 * ny, ny < -0.4 ? 0.6 : 0.24 + 0.05 * ny, ny < -0.4 ? 0.62 : 0.3 + 0.05 * ny, tailW(z, 0.05, -0.5)];
    g.body([[0.5, 0.03, 0.03, -0.01], [0.45, 0.08, 0.06], [0.33, 0.12, 0.1], [0.12, 0.135, 0.115], [-0.1, 0.12, 0.1], [-0.27, 0.07, 0.06], [-0.4, 0.03, 0.03], [-0.45, 0.018, 0.018]], 11, c);
    const dk = (w) => (p) => [0.22, 0.26, 0.32, w(p)];
    g.poly([[0.11, -0.05, 0.24], [0.44, -0.16, 0.02], [0.42, -0.17, -0.02], [0.11, -0.06, 0.12]], dk(() => 0.03));
    g.poly([[-0.11, -0.05, 0.24], [-0.44, -0.16, 0.02], [-0.42, -0.17, -0.02], [-0.11, -0.06, 0.12]], dk(() => 0.03));
    g.poly([[0, 0.09, -0.12], [0, 0.14, -0.2], [0, 0.07, -0.21]], dk(() => 0.3));
    g.poly([[0, 0, -0.43], [0.22, 0, -0.52], [0.2, 0, -0.56], [0.04, 0, -0.5], [0, 0, -0.52], [-0.04, 0, -0.5], [-0.2, 0, -0.56], [-0.22, 0, -0.52]], dk(() => 1));
    T.whale = g.mesh("seaWhale");
    T.whale.material = lifeMat("seaWhaleM", { mode: 1, amp: 0.035, freq: 3, speed: 1.6 });
  }
  return T;
}

// ---------------------------------------------------------------- the floor life
// A cell's own random numbers (the same every time you come back to it).
function hash(i, j, k) {
  let h = (Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(k, 2246822519)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
const FC = 3, FW = 60; // cell size, cells across (180 m)
const CORAL = [[1, 0.42, 0.35], [1, 0.62, 0.3], [0.85, 0.35, 0.65], [0.6, 0.38, 0.85], [1, 0.85, 0.4], [0.95, 0.55, 0.6], [0.4, 0.7, 0.75]];
let K = null, floraX = 1e9, floraZ = 1e9;
function layFlora(cx, cz) {
  floraX = cx;
  floraZ = cz;
  for (const k of [K.kelp, K.grass, K.branch, K.brain, K.fan, K.sponge, K.anemone, K.rock, K.star]) k.n = 0;
  const i0 = Math.round(cx / FC) - FW / 2, j0 = Math.round(cz / FC) - FW / 2;
  for (let j = j0; j < j0 + FW; j++)
    for (let i = i0; i < i0 + FW; i++) {
      const r1 = hash(i, j, 1), r2 = hash(i, j, 2), r3 = hash(i, j, 3), r4 = hash(i, j, 4);
      const x = (i + r1) * FC, z = (j + r2) * FC;
      const bed = seabedH(x, z), depth = SURF_Y - bed;
      if (depth < 1.2) continue;
      const yaw = r3 * Math.PI * 2;
      const reef = perlin(x / 60 + 3.3, z / 60 - 2.1) + 0.25 * perlin(x / 13, z / 13);
      const kelpy = perlin(x / 85 - 5.2, z / 85 + 8.4) + 0.2 * perlin(x / 17 + 2, z / 17);
      const grassy = sstep(1.5, 3, depth) * (1 - sstep(9, 14, depth)) * sstep(0.2, 0.38, perlin(x / 31 - 6, z / 31 + 2.2) + 0.12 * perlin(x / 6 + 9.1, z / 6));
      const rocky = sstep(0.24, 0.42, perlin(x / 23 + 1.7, z / 23 - 4.1));
      // coral reefs: in the sunlit shallows
      if (depth > 2 && depth < 16 && reef > 0.18 && r4 < 0.75 * sstep(0.18, 0.4, reef) && !inRiver(x, z)) {
        const pick = hash(i, j, 5), c = CORAL[Math.floor(hash(i, j, 6) * CORAL.length)], s = 0.7 + 1.1 * hash(i, j, 7);
        const k = pick < 0.34 ? K.branch : pick < 0.56 ? K.brain : pick < 0.74 ? K.fan : pick < 0.88 ? K.sponge : K.anemone;
        if (k.n < k.cap) {
          place(k, k.n, x, bed - 0.05, z, yaw, 0, 0, s, s * (k === K.fan ? 1.3 : 1), s);
          tint(k, k.n++, c[0], c[1], c[2]);
        }
        continue;
      }
      // kelp forests: out a little deeper, reaching up toward the light
      if (depth > 4 && depth < 30 && kelpy > 0.15 && r4 < 0.6 * sstep(0.15, 0.35, kelpy)) {
        const k = K.kelp;
        if (k.n < k.cap) place(k, k.n++, x, bed - 0.1, z, yaw, 0, 0, 1 + r1, depth * (0.45 + 0.4 * hash(i, j, 8)), 1 + r2);
        continue;
      }
      if (grassy > 0.2 && r4 < 0.9 * grassy) {
        const k = K.grass;
        for (let t = 0; t < 2 && k.n < k.cap; t++) {
          const gx = x + (hash(i, j, 10 + t) - 0.5) * 2.4, gz = z + (hash(i, j, 12 + t) - 0.5) * 2.4;
          place(k, k.n++, gx, seabedH(gx, gz) - 0.03, gz, yaw + t, 0, 0, 1.1, 0.8 + 0.6 * hash(i, j, 14 + t), 1.1);
        }
        continue;
      }
      if (r4 < 0.03 + 0.18 * rocky) {
        const k = K.rock, s = 0.4 + 1.8 * Math.pow(hash(i, j, 9), 2);
        if (k.n < k.cap) place(k, k.n++, x, bed - 0.08 * s, z, yaw, 0, 0, s * (0.8 + 0.5 * r1), s, s * (0.8 + 0.5 * r2));
        continue;
      }
      if (r4 > 0.985 && depth < 20) {
        const k = K.star, c = [[1, 0.45, 0.15], [0.9, 0.2, 0.2], [0.65, 0.3, 0.8]][Math.floor(r1 * 3)];
        if (k.n < k.cap) {
          place(k, k.n, x, bed + 0.01, z, yaw, 0, 0, 1, 1, 1);
          tint(k, k.n++, c[0], c[1], c[2]);
        }
      }
    }
  for (const k of [K.kelp, K.grass, K.branch, K.brain, K.fan, K.sponge, K.anemone, K.rock, K.star]) flush(k);
}

// ---------------------------------------------------------------- fish
const SPECIES = [
  { name: "sardine", n: 46, size: 0.27, col: [0.62, 0.72, 0.82], speed: 2.3, spread: [2.2, 1, 3.4], lvl: [0.35, 0.8], min: 5 },
  { name: "mackerel", n: 22, size: 0.42, col: [0.3, 0.55, 0.55], speed: 2.0, spread: [3, 1.5, 4], lvl: [0.3, 0.7], min: 5 },
  { name: "tang", n: 9, size: 0.32, col: [1, 0.82, 0.15], speed: 1.1, spread: [2, 0.8, 2], lvl: [0.05, 0.25], min: 2 },
  { name: "blue", n: 8, size: 0.3, col: [0.2, 0.45, 1], speed: 1.2, spread: [2, 0.8, 2], lvl: [0.05, 0.3], min: 2 },
  { name: "orange", n: 6, size: 0.22, col: [1, 0.48, 0.12], speed: 1.0, spread: [1.4, 0.6, 1.4], lvl: [0.02, 0.15], min: 1.5 },
  { name: "grouper", n: 2, size: 0.95, col: [0.5, 0.42, 0.33], speed: 0.6, spread: [3, 0.5, 3], lvl: [0.02, 0.12], min: 4 },
];
const SCHOOLS = [0, 0, 1, 2, 3, 4, 5]; // (which species each of the schools is)
let schools = [];
const R = Math.random;
// A spot in water at least `min` deep, `r0`..`r1` from (x, z): null if none found.
function waterSpot(x, z, r0, r1, min, tries = 12) {
  for (let t = 0; t < tries; t++) {
    const a = R() * Math.PI * 2, r = r0 + R() * (r1 - r0), px = x + Math.sin(a) * r, pz = z + Math.cos(a) * r;
    if (waterDepth(px, pz) >= min) return { x: px, z: pz };
  }
  return null;
}
function placeSchool(s, x, z, r0, r1) {
  const sp = SPECIES[s.sp];
  const at = waterSpot(x, z, r0, r1, sp.min);
  s.live = !!at;
  if (!at) return;
  s.x = at.x;
  s.z = at.z;
  s.h = R() * Math.PI * 2;
  s.lvl = sp.lvl[0] + R() * (sp.lvl[1] - sp.lvl[0]);
  const bed = seabedH(s.x, s.z);
  s.y = bed + 1 + (SURF_Y - 1.5 - bed - 1) * s.lvl;
  for (const f of s.fish) {
    f.x = s.x + f.ox;
    f.y = s.y + f.oy;
    f.z = s.z + f.oz;
    f.vx = f.vy = f.vz = 0;
  }
}
function makeSchools(fishK) {
  let idx = 0;
  schools = SCHOOLS.map((sp, n) => {
    const S = SPECIES[sp], s = { sp, live: false, x: 0, y: 0, z: 0, h: 0, lvl: 0.5, seed: n * 1.7, flee: 0, fish: [] };
    for (let i = 0; i < S.n; i++) {
      const c = S.col, v = 0.85 + 0.3 * R();
      tint(fishK, idx, Math.min(1, c[0] * v), Math.min(1, c[1] * v), Math.min(1, c[2] * v));
      s.fish.push({ i: idx++, ox: (R() - 0.5) * 2 * S.spread[0], oy: (R() - 0.5) * 2 * S.spread[1], oz: (R() - 0.5) * 2 * S.spread[2], ph: R() * 10, sz: S.size * (0.8 + 0.4 * R()), x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0 });
    }
    return s;
  });
  fishK.n = idx;
}
function updateFish(dt, t, cam, player) {
  const k = K.fish;
  for (const s of schools) {
    const S = SPECIES[s.sp];
    if (!s.live || Math.hypot(s.x - cam.x, s.z - cam.z) > 85) {
      placeSchool(s, cam.x, cam.z, s.live ? 45 : 12, s.live ? 70 : 55);
      if (!s.live) {
        for (const f of s.fish) place(k, f.i, 0, -5000, 0, 0, 0, 0, 0.0001, 0.0001, 0.0001);
        continue;
      }
    }
    // the school wanders, turning away from the shallows and from you
    s.h += Math.sin(t * 0.11 + s.seed) * 0.35 * dt;
    const ax = s.x + Math.sin(s.h) * 9, az = s.z + Math.cos(s.h) * 9;
    if (waterDepth(ax, az) < S.min) s.h += 1.6 * dt;
    const pd = Math.hypot(s.x - player.x, s.y - player.y, s.z - player.z);
    s.flee = Math.max(0, s.flee - dt);
    if (pd < 7) {
      s.flee = 2.5;
      s.h += Math.sin(Math.atan2(s.x - player.x, s.z - player.z) - s.h) * 3 * dt;
    }
    const sp = S.speed * (s.flee > 0 ? 2.2 : 1);
    s.x += Math.sin(s.h) * sp * dt;
    s.z += Math.cos(s.h) * sp * dt;
    const bed = seabedH(s.x, s.z), top = SURF_Y - 1.2;
    const want = clamp(bed + 1 + (top - bed - 1) * s.lvl, bed + 0.8, top);
    s.y += (want - s.y) * Math.min(1, dt * 0.6);
    const ch = Math.cos(s.h), sh = Math.sin(s.h);
    for (const f of s.fish) {
      // each fish keeps to its place in the school (turned with it), and away from you
      const wob = Math.sin(t * 0.7 + f.ph) * 0.6;
      const tx = s.x + f.ox * ch + f.oz * sh + wob * ch,
        ty = s.y + f.oy + Math.sin(t * 0.5 + f.ph * 2) * 0.3,
        tz = s.z - f.ox * sh + f.oz * ch - wob * sh;
      let ax2 = (tx - f.x) * 1.8 - f.vx * 1.6, ay2 = (ty - f.y) * 1.8 - f.vy * 1.6, az2 = (tz - f.z) * 1.8 - f.vz * 1.6;
      const dx = f.x - player.x, dy = f.y - player.y, dz = f.z - player.z, d2 = dx * dx + dy * dy + dz * dz;
      if (d2 < 16) {
        const q = 40 / Math.max(0.5, d2);
        ax2 += dx * q;
        ay2 += dy * q;
        az2 += dz * q;
      }
      f.vx += ax2 * dt;
      f.vy += ay2 * dt;
      f.vz += az2 * dt;
      const v = Math.hypot(f.vx, f.vy, f.vz), vmax = sp * 2.2;
      if (v > vmax) {
        f.vx *= vmax / v;
        f.vy *= vmax / v;
        f.vz *= vmax / v;
      }
      // (facing the way the school is going, even when just keeping station)
      const mvx = f.vx + sh * sp, mvz = f.vz + ch * sp;
      f.x += f.vx * dt;
      f.y = clamp(f.y + f.vy * dt, bed + 0.3, SURF_Y - 0.4);
      f.z += f.vz * dt;
      const hv = Math.hypot(mvx, mvz);
      place(k, f.i, f.x, f.y, f.z, Math.atan2(mvx, mvz), clamp(Math.atan2(f.vy, hv), -0.6, 0.6), 0, f.sz, f.sz, f.sz);
    }
  }
  flush(k);
}

// ---------------------------------------------------------------- sharks
const sharks = [];
function placeShark(s, cam, r0, r1) {
  const at = waterSpot(cam.x, cam.z, r0, r1, 9);
  s.live = !!at;
  if (!at) return;
  s.x = at.x;
  s.z = at.z;
  const bed = seabedH(s.x, s.z);
  s.y = Math.max(bed + 2, -4 - R() * 6);
  s.h = R() * Math.PI * 2;
  s.p = 0;
  s.roll = 0;
  s.state = "cruise";
  s.t = 0;
  s.goal = null;
}
// steer a big animal (heading h, pitch p) toward (tx, ty, tz) at up to `turn` rad/s
function steer(a, tx, ty, tz, turn, dt) {
  const want = Math.atan2(tx - a.x, tz - a.z);
  const d = Math.atan2(Math.sin(want - a.h), Math.cos(want - a.h));
  const dh = clamp(d, -turn * dt, turn * dt);
  a.h += dh;
  a.roll += (clamp(-d * 0.8, -0.5, 0.5) - a.roll) * Math.min(1, dt * 2);
  const hd = Math.hypot(tx - a.x, tz - a.z);
  const wp = clamp(Math.atan2(ty - a.y, Math.max(hd, 1)), -0.45, 0.45);
  a.p += (wp - a.p) * Math.min(1, dt * 1.5);
}
function updateSharks(dt, cam, ctx) {
  const k = K.shark;
  for (let n = 0; n < sharks.length; n++) {
    const s = sharks[n];
    if (!s.live || Math.hypot(s.x - cam.x, s.z - cam.z) > 140) placeShark(s, cam, s.live ? 80 : 40, s.live ? 120 : 100);
    if (!s.live) {
      place(k, n, 0, -5000, 0, 0, 0, 0, 0.0001, 0.0001, 0.0001);
      continue;
    }
    s.t -= dt;
    const P = ctx.player, pd = Math.hypot(P.x - s.x, P.y - s.y, P.z - s.z);
    const diver = ctx.diving && P.y < -1.5 && waterDepth(P.x, P.z) > 4;
    let speed = 2.4, turn = 0.6, tx, ty, tz;
    if (s.state === "cruise") {
      if (!s.goal || s.t <= 0 || Math.hypot(s.goal.x - s.x, s.goal.z - s.z) < 6) {
        const g = waterSpot(s.x, s.z, 25, 60, 10);
        s.goal = g ? { x: g.x, z: g.z, y: Math.max(seabedH(g.x, g.z) + 2.5, -3 - R() * 10) } : { x: cam.x, z: cam.z, y: -6 };
        s.t = 12 + R() * 10;
      }
      tx = s.goal.x; ty = s.goal.y; tz = s.goal.z;
      // a diver nearby: come and see
      if (diver && pd < 32 && ctx.sharkCalm <= 0) {
        s.state = "circle";
        s.t = 9 + R() * 8;
      }
    } else if (s.state === "circle") {
      const a = Math.atan2(s.x - P.x, s.z - P.z) + 0.6;
      tx = P.x + Math.sin(a) * 9;
      tz = P.z + Math.cos(a) * 9;
      ty = P.y + 0.5;
      speed = 3;
      turn = 1.1;
      if (!diver || pd > 45) (s.state = "cruise"), (s.goal = null);
      else if (s.t <= 0) s.state = R() < 0.6 ? "attack" : ((s.t = 6 + R() * 6), "circle");
    } else if (s.state === "attack") {
      tx = P.x; ty = P.y; tz = P.z;
      speed = 7;
      turn = 2.4;
      if (!diver) (s.state = "cruise"), (s.goal = null);
      else if (pd < 1.9) {
        ctx.bite(20, s.x, s.z);
        s.state = "leave";
        s.t = 12;
        ctx.calm(14); // (they all leave you be for a while)
      }
    } else {
      // swimming off after a bite
      const a = Math.atan2(s.x - P.x, s.z - P.z);
      tx = s.x + Math.sin(a) * 30; tz = s.z + Math.cos(a) * 30; ty = s.y;
      speed = 4;
      turn = 1.5;
      if (s.t <= 0) (s.state = "cruise"), (s.goal = null);
    }
    // never up into the shallows
    if (waterDepth(s.x + Math.sin(s.h) * 8, s.z + Math.cos(s.h) * 8) < 5) {
      tx = s.x - Math.sin(s.h) * 10;
      tz = s.z - Math.cos(s.h) * 10;
    }
    steer(s, tx, ty, tz, turn, dt);
    s.v = (s.v || 2) + (speed - (s.v || 2)) * Math.min(1, dt * 1.5);
    const cp = Math.cos(s.p);
    s.x += Math.sin(s.h) * cp * s.v * dt;
    s.z += Math.cos(s.h) * cp * s.v * dt;
    s.y = clamp(s.y + Math.sin(s.p) * s.v * dt, seabedH(s.x, s.z) + 1.2, SURF_Y - 1.4);
    const L = s.len;
    place(k, n, s.x, s.y, s.z, s.h, s.p, s.roll, L, L, L);
  }
  k.n = sharks.length;
  flush(k);
}

// ---------------------------------------------------------------- dolphins
const pod = { live: false, x: 0, z: 0, h: 0, members: [] };
let splashPS = null;
function placePod(cam, r0, r1) {
  const at = waterSpot(cam.x, cam.z, r0, r1, 8);
  pod.live = !!at;
  if (!at) return;
  pod.x = at.x;
  pod.z = at.z;
  pod.h = R() * Math.PI * 2;
  for (const d of pod.members) {
    d.x = pod.x + d.ox;
    d.z = pod.z + d.oz;
    d.y = -1.2;
    d.h = pod.h;
    d.leap = -1;
    d.next = 2 + R() * 8;
  }
}
function splash(x, z, big, ctx) {
  if (!splashPS || ctx.under) return; // (from under the water it's only the bubbles: the spray is above the surface)
  splashPS.emitter.set(x, SURF_Y + 0.05, z);
  splashPS.manualEmitCount = big ? 70 : 30;
  const d = Math.hypot(x - ctx.cam.x, z - ctx.cam.z);
  if (d < 90) ctx.sound("splash", d);
}
function updateDolphins(dt, t, cam, ctx) {
  const k = K.dolphin;
  if (!pod.live || Math.hypot(pod.x - cam.x, pod.z - cam.z) > 300) placePod(cam, pod.live ? 160 : 60, pod.live ? 240 : 150);
  if (!pod.live) {
    for (let n = 0; n < pod.members.length; n++) place(k, n, 0, -5000, 0, 0, 0, 0, 0.0001, 0.0001, 0.0001);
    k.n = pod.members.length;
    flush(k);
    return;
  }
  // the pod races along, curving gently, away from the shallows
  pod.h += Math.sin(t * 0.07 + 1.3) * 0.25 * dt;
  if (waterDepth(pod.x + Math.sin(pod.h) * 25, pod.z + Math.cos(pod.h) * 25) < 8) pod.h += 1.2 * dt;
  // (and drift back your way if they get too far)
  const away = Math.hypot(pod.x - cam.x, pod.z - cam.z);
  if (away > 180) {
    const want = Math.atan2(cam.x - pod.x, cam.z - pod.z);
    pod.h += Math.sin(want - pod.h) * 0.5 * dt;
  }
  const PS = 6;
  pod.x += Math.sin(pod.h) * PS * dt;
  pod.z += Math.cos(pod.h) * PS * dt;
  const ch = Math.cos(pod.h), sh = Math.sin(pod.h);
  let clickNear = Infinity;
  pod.members.forEach((d, n) => {
    const tx = pod.x + d.ox * ch + d.oz * sh, tz = pod.z - d.ox * sh + d.oz * ch;
    const oldX = d.x, oldY = d.y, oldZ = d.z;
    d.x += (tx - d.x) * Math.min(1, dt * 1.2);
    d.z += (tz - d.z) * Math.min(1, dt * 1.2);
    // swimming just under the surface, now and then a leap clear of it
    d.next -= dt;
    if (d.leap < 0 && d.next <= 0 && waterDepth(d.x, d.z) > 5) {
      d.leap = 0;
      splash(d.x, d.z, false, ctx);
    }
    if (d.leap >= 0) {
      d.leap += dt / 1.35;
      const u = d.leap;
      d.y = -1.1 + 4 * 2.6 * u * (1 - u);
      if (u >= 1) {
        d.leap = -1;
        d.next = 3 + R() * 9;
        splash(d.x, d.z, true, ctx);
      }
    } else d.y += (-1.3 + Math.sin(t * 1.1 + d.ph) * 0.45 - d.y) * Math.min(1, dt * 2);
    const vx = (d.x - oldX) / Math.max(dt, 1e-3), vz = (d.z - oldZ) / Math.max(dt, 1e-3), vy = (d.y - oldY) / Math.max(dt, 1e-3);
    const hv = Math.hypot(vx, vz);
    if (hv > 0.5) d.h = Math.atan2(vx, vz);
    const p = clamp(Math.atan2(vy, Math.max(hv, PS)), -0.9, 0.9);
    place(k, n, d.x, d.y, d.z, d.h, p, 0, d.len, d.len, d.len);
    clickNear = Math.min(clickNear, Math.hypot(d.x - cam.x, d.y - cam.y, d.z - cam.z));
  });
  k.n = pod.members.length;
  flush(k);
  if (ctx.under && clickNear < 45 && (pod.callT = (pod.callT || 0) - dt) <= 0) {
    pod.callT = 2.5 + R() * 4;
    ctx.sound("dolphin", clickNear);
  }
}

// ---------------------------------------------------------------- the whale
const whale = { live: false };
let spoutPS = null;
function placeWhale(cam, r0, r1) {
  const at = waterSpot(cam.x, cam.z, r0, r1, 24, 30);
  whale.live = !!at;
  if (!at) return;
  whale.x = at.x;
  whale.z = at.z;
  whale.y = -12;
  whale.h = R() * Math.PI * 2;
  whale.p = 0;
  whale.roll = 0;
  whale.mode = "deep";
  whale.t = 20 + R() * 30;
  whale.songT = 3;
}
function updateWhale(dt, t, cam, ctx) {
  const k = K.whale, w = whale;
  if ((!w.live && (w.retry = (w.retry || 0) - dt) <= 0) || (w.live && Math.hypot(w.x - cam.x, w.z - cam.z) > 340)) {
    placeWhale(cam, w.live ? 180 : 60, w.live ? 260 : 280);
    w.retry = 2;
  }
  if (!w.live) {
    place(k, 0, 0, -5000, 0, 0, 0, 0, 0.0001, 0.0001, 0.0001);
    k.n = 1;
    flush(k);
    return;
  }
  const L = 15;
  // a long slow glide; every minute or so up to breathe
  w.h += Math.sin(t * 0.03 + 0.7) * 0.08 * dt;
  if (waterDepth(w.x + Math.sin(w.h) * 40, w.z + Math.cos(w.h) * 40) < 24) w.h += 0.35 * dt;
  const away = Math.hypot(w.x - cam.x, w.z - cam.z);
  if (away > 220) w.h += Math.sin(Math.atan2(cam.x - w.x, cam.z - w.z) - w.h) * 0.15 * dt;
  w.t -= dt;
  let ty = Math.max(seabedH(w.x, w.z) + 6, -14);
  if (w.mode === "deep" && w.t <= 0) (w.mode = "rise"), (w.t = 30);
  if (w.mode === "rise") {
    ty = -0.9;
    if (w.y > -1.6) (w.mode = "blow"), (w.t = 7), (w.blown = 0);
  }
  if (w.mode === "blow") {
    ty = -0.9;
    if ((w.blown -= dt) <= 0 && w.t > 1.5) {
      w.blown = 2.6;
      if (spoutPS) {
        const hx = w.x + Math.sin(w.h) * L * 0.33, hz = w.z + Math.cos(w.h) * L * 0.33;
        spoutPS.emitter.set(hx, SURF_Y + 0.2, hz);
        spoutPS.manualEmitCount = 110;
      }
      const d = Math.hypot(w.x - cam.x, w.z - cam.z);
      if (d < 160) ctx.sound("blow", d);
    }
    if (w.t <= 0) (w.mode = "deep"), (w.t = 45 + R() * 35);
  }
  const want = clamp(Math.atan2(ty - w.y, 30), -0.18, 0.18);
  w.p += (want - w.p) * Math.min(1, dt * 0.5);
  const sp = 2.3;
  w.x += Math.sin(w.h) * Math.cos(w.p) * sp * dt;
  w.z += Math.cos(w.h) * Math.cos(w.p) * sp * dt;
  w.y = clamp(w.y + Math.sin(w.p) * sp * dt + (ty - w.y) * 0.04 * dt, seabedH(w.x, w.z) + 3, -0.7);
  place(k, 0, w.x, w.y, w.z, w.h, w.p, 0, L, L, L);
  k.n = 1;
  flush(k);
  // its song (only heard under water)
  if (ctx.under && (w.songT -= dt) <= 0) {
    w.songT = 9 + R() * 10;
    const d = Math.hypot(w.x - cam.x, w.y - cam.y, w.z - cam.z);
    if (d < 220) ctx.sound("song", d);
  }
}

// ---------------------------------------------------------------- building, updating
let built = false, floorOn = false, bigOn = false;
const time0 = performance.now();
export function buildSeaLife() {
  const T = buildTemplates();
  K = {
    kelp: kind(T.kelp, 1600),
    grass: kind(T.grass, 4000),
    branch: kind(T.branch, 1400, true),
    brain: kind(T.brain, 1000, true),
    fan: kind(T.fan, 900, true),
    sponge: kind(T.sponge, 700, true),
    anemone: kind(T.anemone, 700, true),
    rock: kind(T.rock, 1400),
    star: kind(T.star, 300, true),
    fish: kind(T.fish, 160, true),
    shark: kind(T.shark, 2),
    dolphin: kind(T.dolphin, 5),
    whale: kind(T.whale, 1),
  };
  makeSchools(K.fish);
  flush(K.fish);
  for (let i = 0; i < 2; i++) sharks.push({ live: false, len: 2.6 + R() * 1.0 });
  for (let i = 0; i < 5; i++) pod.members.push({ ox: (R() - 0.5) * 10, oz: (R() - 0.5) * 12, ph: R() * 6, len: 2.2 + R() * 0.5, x: 0, y: -1, z: 0, h: 0, leap: -1, next: 3 });
  // spray: a dolphin's leap, a whale's blow
  const drop = radialTex("seaSprayT", [[0, "rgba(255,255,255,1)"], [0.5, "rgba(240,250,255,0.6)"], [1, "rgba(255,255,255,0)"]], 32);
  splashPS = new BABYLON.ParticleSystem("seaSplash", 300, scene);
  splashPS.particleTexture = drop;
  splashPS.emitter = new BABYLON.Vector3(0, -100, 0);
  splashPS.createCylinderEmitter(0.5, 0.1, 0.3, 0.3);
  splashPS.minSize = 0.08; splashPS.maxSize = 0.25;
  // (short-lived enough that no drop falls back below the surface: it'd hang there under the water)
  splashPS.minLifeTime = 0.4; splashPS.maxLifeTime = 0.7;
  splashPS.minEmitPower = 3.6; splashPS.maxEmitPower = 5.2;
  splashPS.gravity = new BABYLON.Vector3(0, -9.8, 0);
  splashPS.color1 = new BABYLON.Color4(1, 1, 1, 0.9);
  splashPS.color2 = new BABYLON.Color4(0.85, 0.95, 1, 0.7);
  splashPS.colorDead = new BABYLON.Color4(1, 1, 1, 0);
  splashPS.emitRate = 0;
  splashPS.start();
  // the blow: a soft column of mist that spreads and drifts as it fades
  const mist = radialTex("seaMistT", [[0, "rgba(255,255,255,0.7)"], [0.4, "rgba(245,250,255,0.35)"], [1, "rgba(255,255,255,0)"]], 64);
  spoutPS = new BABYLON.ParticleSystem("seaSpout", 260, scene);
  spoutPS.particleTexture = mist;
  spoutPS.emitter = new BABYLON.Vector3(0, -100, 0);
  spoutPS.createConeEmitter(0.45, 0.38);
  spoutPS.blendMode = BABYLON.ParticleSystem.BLENDMODE_STANDARD;
  spoutPS.minSize = 0.6; spoutPS.maxSize = 1.5;
  spoutPS.minScaleX = 1; spoutPS.maxScaleX = 1.4;
  spoutPS.minLifeTime = 1.0; spoutPS.maxLifeTime = 2.2;
  spoutPS.minEmitPower = 5; spoutPS.maxEmitPower = 8;
  spoutPS.gravity = new BABYLON.Vector3(0.4, -2.2, 0);
  spoutPS.addSizeGradient(0, 0.5);
  spoutPS.addSizeGradient(1, 2.2);
  spoutPS.color1 = new BABYLON.Color4(0.97, 0.99, 1, 0.16);
  spoutPS.color2 = new BABYLON.Color4(0.88, 0.93, 0.97, 0.1);
  spoutPS.colorDead = new BABYLON.Color4(1, 1, 1, 0);
  spoutPS.emitRate = 0;
  spoutPS.start();
  for (const k of Object.values(K)) k.mesh.setEnabled(false);
  built = true;
}

let nearT = 0, nearSea = false, sharkCalm = 0;
// ctx: { under: camera under water, light, player: {x, y, z}, diving,
//        bite(n, fromX, fromZ), sound(kind, dist) }
export function updateSeaLife(dt, cam, ctx) {
  if (!built) return;
  const t = (performance.now() - time0) / 1000;
  // near enough to deep water for dolphins / a whale / sharks? (checked now and then)
  if ((nearT -= dt) <= 0) {
    nearT = 1;
    nearSea = ctx.city && (waterDepth(cam.x, cam.z) > 6 || [0, 1, 2, 3, 4, 5, 6, 7].some((i) => waterDepth(cam.x + Math.sin(i * 0.785) * 140, cam.z + Math.cos(i * 0.785) * 140) > 8));
  }
  const flora = ctx.under && ctx.city;
  if (flora !== floorOn) {
    floorOn = flora;
    for (const k of [K.kelp, K.grass, K.branch, K.brain, K.fan, K.sponge, K.anemone, K.rock, K.star, K.fish]) k.mesh.setEnabled(flora);
    if (flora) floraX = 1e9; // (lay it out afresh where you are)
  }
  const big = nearSea || flora;
  if (big !== bigOn) {
    bigOn = big;
    for (const k of [K.shark, K.dolphin, K.whale]) k.mesh.setEnabled(big);
  }
  // shared look: the water's fog and light
  const fogR = new BABYLON.Vector2(scene.fogStart, scene.fogEnd);
  for (const m of mats) {
    m.setFloat("time", t);
    m.setVector3("camPos", cam);
    m.setFloat("light", 0.04 + 0.96 * ctx.light);
    m.setFloat("torch", ctx.under ? 1 - ctx.light : 0);
    m.setFloat("surf", SURF_Y);
    m.setColor3("fogColor", scene.fogColor);
    m.setVector2("fogRange", fogR);
  }
  if (flora) {
    if (Math.abs(cam.x - floraX) > 20 || Math.abs(cam.z - floraZ) > 20) layFlora(Math.round(cam.x / FC) * FC, Math.round(cam.z / FC) * FC);
    updateFish(dt, t, cam, ctx.player);
  }
  if (big) {
    sharkCalm = Math.max(0, sharkCalm - dt);
    const sctx = { ...ctx, cam, sharkCalm, calm: (s) => (sharkCalm = s) };
    updateSharks(dt, cam, sctx);
    updateDolphins(dt, t, cam, sctx);
    updateWhale(dt, t, cam, sctx);
  }
}

// (for tests: where everything is)
export function seaLifeDebug() {
  if (!built) return null;
  const counts = {};
  for (const [n, k] of Object.entries(K)) counts[n] = k.n;
  return {
    counts,
    sharks: sharks.map((s) => ({ live: s.live, state: s.state, x: s.x, y: s.y, z: s.z })),
    pod: { live: pod.live, x: pod.x, z: pod.z, ys: pod.members.map((d) => +d.y.toFixed(2)) },
    whale: { live: whale.live, x: whale.x, y: whale.y, z: whale.z, mode: whale.mode },
    schools: schools.map((s) => ({ sp: SPECIES[s.sp].name, live: s.live, x: s.x, y: s.y, z: s.z })),
  };
}

// (for tests: the whale comes up to blow now)
export function seaLifeTest(cmd) {
  if (cmd === "blow" && whale.live) (whale.mode = "rise"), (whale.t = 30);
}
