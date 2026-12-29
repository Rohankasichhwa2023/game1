// fire.js — the dragon's fire, and everything it sets alight.
//
//   installFire(hooks)      main.js, once (what each hook does: see there)
//   breathOn(jet, dt)       every frame the dragon breathes: jet = where the
//                           flames start and which way they go
//   updateFire(dt, at)      every frame: what's burning burns on
//
// Whatever the jet washes over heats up, catches, and then burns by itself: in
// real flames, for as long as there is of it, and out. What it leaves:
//   a tree       its leaves go, then a black skeleton of the same tree
//   a person     runs, falls, lies burnt
//   a vehicle    burns, blows up, its wreck burns out (the garage's pair: nothing)
//   a building   the fire climbs it from where it caught, blackening it as it
//                goes; then it comes down, and the heap of it smoulders
//   the ground   a patch of flames, and a scorch mark
// Fire jumps to what stands close by, a couple of times over at most, so a
// wood burns in patches and never to the horizon.
//
// It costs nothing until something burns. All flames are one particle system,
// all smoke another. The merged city has no mesh of its own per house, so a
// building that catches is lifted out of it (carve): its triangles are copied
// to a few small meshes, which can blacken and fall, and folded away to nothing
// where they were. Burnt things stay burnt until the page is loaded again.
import { scene, engine, LITE, clamp, query, removeSolid, solidCenter, addSolidR, pointIn, worldMeshes, allStaticMeshes, staticMeshes, canvasTex, drawLast } from "./engine.js";
import { SHAPE, cityTrees } from "./nature.js";
import { bareTree, barePine } from "./fractalTree.js";
import { treeMaterial } from "./foliage.js";
import { shadowsStale } from "./shadows.js";
import { treesNear, treeAt, bareObstacle } from "./isleObstacles.js";
import { takeTree, villageMeshes, chimneysOut } from "./isles.js";
import * as sfx from "./sound.js";

const B = BABYLON, V3 = B.Vector3, K = B.VertexBuffer;
const REACH = 70;                       // m: how far the jet burns
const MAX_ITEMS = LITE ? 26 : 70, MAX_BUILDINGS = LITE ? 2 : 5;
const SEEN = 420;                       // m: flames further off than this aren't drawn
const R = Math.random, rnd = (a, b) => a + (b - a) * R();
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const hash = (x, z) => { const s = Math.sin(Math.round(x * 10) * 12.9898 + Math.round(z * 10) * 78.233) * 43758.5453; return s - Math.floor(s); };

let H = null;
const items = [];                       // what's alight: { kind, t, life, x, y, z, src(add), tick(dt), end() }
let pending = [];                       // buildings ready to be lifted out, once their shaders are
export function installFire(hooks) { H = hooks; }
export const fireState = () => ({ items: items.map((i) => i.kind + " " + i.t.toFixed(1) + "/" + i.life.toFixed(0)), flames: flames ? flames.ps.particles.length : 0, smoke: smoke ? smoke.ps.particles.length : 0 });

// ---------------------------------------------------------------- flames and smoke
let flames = null, smoke = null;
const from = { f: [], s: [] };          // where each comes from, this frame: x, y, z, spread, size, …
let sumF = 0, sumS = 0;
// tongues of flame, 8 to the picture, worked out pixel by pixel: a leaning,
// torn teardrop, pale yellow inside, through orange, to dark red wisps
const CELL = 128;
function flameTex() {
  const lat = Array.from({ length: 4096 }, R), at = (x, y) => lat[(((y % 64) + 64) % 64) * 64 + (((x % 64) + 64) % 64)];
  const noise = (x, y) => {
    const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g);
    return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v;
  };
  const fbm = (x, y) => noise(x, y) * 0.55 + noise(x * 2.1 + 9, y * 2.1) * 0.29 + noise(x * 4.3, y * 4.3 + 5) * 0.16;
  const RAMP = [[0, 120, 14, 2], [0.22, 205, 48, 6], [0.45, 250, 118, 18], [0.72, 255, 192, 62], [1, 255, 240, 170]];
  return canvasTex("blazeT", CELL * 4, (g) => {
    const im = g.createImageData(CELL * 4, CELL * 2), d = im.data;
    for (let c = 0; c < 8; c++)
      for (let y = 0; y < CELL; y++)
        for (let x = 0; x < CELL; x++) {
          const v = (y + 0.5) / CELL, k = c * 17.3, lean = (fbm(k, v * 2.2) - 0.5) * 1.5 * v + (fbm(k + 5, v * 6) - 0.5) * 0.45 * v;
          const u = ((x + 0.5) / CELL) * 2 - 1 + lean, w = 0.8 * Math.pow(1 - v, 0.85) * (0.6 + 0.4 * smooth(0, 0.25, v)) + 0.02;
          let I = (1 - Math.abs(u) / w) * (1.05 - v * 0.45) + (fbm(k + u * 4, v * 5.5) - 0.52) * 1.5;
          I = clamp(I, 0, 1) * smooth(1, 0.86, v) * smooth(1, 0.8, Math.abs(((x + 0.5) / CELL) * 2 - 1));
          let q = 0;
          while (q < 3 && I > RAMP[q + 1][0]) q++;
          const a = RAMP[q], b = RAMP[q + 1], f = clamp((I - a[0]) / (b[0] - a[0]), 0, 1), o = (((c >> 2) * CELL + y) * CELL * 4 + (c % 4) * CELL + x) * 4;
          for (let n = 0; n < 3; n++) d[o + n] = a[n + 1] + (b[n + 1] - a[n + 1]) * f;
          d[o + 3] = 255 * smooth(0.02, 0.5, I) * smooth(0, 0.3, v);
        }
    g.putImageData(im, 0, 0);
  }, true, CELL * 2);
}
function smokeTex() {
  return canvasTex("sootT", 128, (g, W) => {
    g.clearRect(0, 0, W, W);
    for (let i = 0; i < 26; i++) {
      const a = R() * 6.28, d = R() * W * 0.24, x = W / 2 + Math.cos(a) * d, y = W / 2 + Math.sin(a) * d, r = W * rnd(0.1, 0.22), q = g.createRadialGradient(x, y, 0, x, y, r);
      const v = Math.round(rnd(190, 255));
      q.addColorStop(0, `rgba(${v},${v},${v},0.3)`);
      q.addColorStop(1, `rgba(${v},${v},${v},0)`);
      g.fillStyle = q;
      g.fillRect(0, 0, W, W);
    }
  });
}
function system(name, cap, tex, blend, list, move) {
  const ps = new B.ParticleSystem(name, cap, scene);
  ps.particleTexture = tex;
  ps.particleTexture.hasAlpha = true;
  ps.emitter = new V3();
  ps.blendMode = blend;
  ps.updateSpeed = 1 / 60;
  ps.emitRate = 0;
  ps.color1 = ps.color2 = ps.colorDead = new B.Color4(0, 0, 0, 0); // (unseen till they've moved once)
  ps.manualEmitCount = 0;
  ps.startPositionFunction = (_m, at, p) => {
    // (somewhere that's alight, the bigger fires more often)
    let k = R() * (list === from.f ? sumF : sumS), i = 0;
    while (i < list.length - 7 && (k -= list[i + 6]) > 0) i += 7;
    const w = list[i + 3];
    at.set(list[i] + rnd(-w, w), list[i + 1] + rnd(0, list[i + 5]), list[i + 2] + rnd(-w, w));
    p.big = list[i + 4] * rnd(0.7, 1.25);
    p.ember = R() < 0.07;
    p.wx = rnd(-1, 1); p.wz = rnd(-1, 1);
    p.age = 0;
  };
  ps.startDirectionFunction = (_m, d) => d.set(0, 0, 0);
  ps.updateFunction = (parts) => {
    const dt = Math.min(0.1, ps._scaledUpdateSpeed);
    for (let i = 0; i < parts.length; i++) {
      const p = parts[i];
      p.age += dt;
      if (p.age >= p.lifeTime) { ps.recycleParticle(p); i--; continue; }
      move(p, p.age / p.lifeTime, dt);
    }
  };
  ps.start();
  return { ps };
}
function start() {
  if (flames) return;
  // (the soot first, so that the flames are drawn over it)
  smoke = system("blazeSmoke", LITE ? 110 : 340, smokeTex(), B.ParticleSystem.BLENDMODE_STANDARD, from.s, (p, k, dt) => {
    p.position.x += (1.1 + p.wx * 0.5) * dt;
    p.position.y += (2.2 + Math.sqrt(p.big) * 1.5) * (1 - k * 0.5) * dt;
    p.position.z += (0.5 + p.wz * 0.5) * dt;
    p.size = p.big * (0.8 + 2.4 * k);
    p.scale.set(1, 1);
    p.angle += p.wx * 0.4 * dt;
    const c = (0.045 + 0.1 * k) * light;
    p.color.set(c, c * 0.97, c * 0.94, 0.62 * smooth(0, 0.12, k) * (1 - smooth(0.35, 1, k)));
  });
  smoke.ps.minLifeTime = 2.2; smoke.ps.maxLifeTime = 4.4;
  flames = system("blaze", LITE ? 360 : 1300, flameTex(), B.ParticleSystem.BLENDMODE_STANDARD, from.f, (p, k, dt) => {
    if (p.ember) {
      p.position.x += (1.5 + p.wx * 2.5) * dt;
      p.position.y += (4 + p.big) * (1 - k * 0.6) * dt;
      p.position.z += p.wz * 2.5 * dt;
      p.size = 0.07 + p.big * 0.03;
      p.scale.set(1, 1);
      p.color.set(1, 0.9, 0.6, 1 - k * k);
      return;
    }
    p.position.x += (0.25 + p.wx * 0.35) * dt;
    p.position.y += (0.9 + Math.sqrt(p.big) * 1.5) * dt;
    p.position.z += p.wz * 0.35 * dt;
    const s = p.big * (0.55 + 0.75 * smooth(0, 0.3, k)) * (1 - 0.65 * smooth(0.45, 1, k));
    p.size = s;
    p.scale.set(p.wx < 0 ? -0.95 : 0.95, 1.3 + 0.45 * k);
    // (bright, then redder and thinner as it goes)
    const c = smooth(0.15, 0.9, k);
    p.color.set(1 - 0.25 * c, 1 - 0.55 * c, 1 - 0.75 * c, 0.92 * smooth(0, 0.12, k) * (1 - smooth(0.45, 1, k)));
  });
  flames.ps.minLifeTime = 0.45; flames.ps.maxLifeTime = 1.05;
  flames.ps.billboardMode = B.ParticleSystem.BILLBOARDMODE_Y;
  flames.ps.isAnimationSheetEnabled = true;
  flames.ps.spriteCellWidth = flames.ps.spriteCellHeight = CELL;
  flames.ps.startSpriteCellID = 0; flames.ps.endSpriteCellID = 7;
  drawLast(smoke.ps);
  drawLast(flames.ps);
  const place = flames.ps.startPositionFunction;
  flames.ps.startPositionFunction = (m, at, p) => { place(m, at, p); at.y += p.big * 0.38; p.cellIndex = (R() * 8) | 0; };
}
let light = 1;                          // (how bright the day is, for the smoke)
let flameN = 0, smokeN = 0;             // how many are owed
// a place alight: flames `size` m tall over a patch ±spread, up to `tall` m up;
// hot: how thick with flame (0: only smoke); soot: how much smoke
let eye = null;
function lit(x, y, z, spread, size, tall, hot, soot) {
  const d = Math.hypot(x - eye.x, y - eye.y, z - eye.z);
  if (d > SEEN) return;
  // (bigger ones and fewer of them, far off)
  const far = 1 + smooth(60, SEEN, d) * 1.3, w = hot * far;
  if (w > 0) { from.f.push(x, y, z, spread, size * far, tall, w); sumF += w; }
  if (soot > 0) { from.s.push(x, y + tall * 0.6 + size * 0.5, z, spread, size * 1.1 * far, tall * 0.4, soot); sumS += soot; }
}

// ---------------------------------------------------------------- scorch marks
let marks = null, markN = 0;
const MARKS = 90;
function scorch(x, z, r) {
  const g = H.ground(x, z);
  if (g.water) return;
  if (!marks) {
    const t = canvasTex("scorchT", 128, (c, W) => {
      c.clearRect(0, 0, W, W);
      for (let i = 0; i < 70; i++) {
        const a = R() * 6.28, d = R() * R() * W * 0.38, rr = W * rnd(0.05, 0.13), px = W / 2 + Math.cos(a) * d, py = W / 2 + Math.sin(a) * d, q = c.createRadialGradient(px, py, 0, px, py, rr);
        q.addColorStop(0, "rgba(12,10,9,0.17)");
        q.addColorStop(1, "rgba(12,10,9,0)");
        c.fillStyle = q;
        c.fillRect(0, 0, W, W);
      }
    });
    t.hasAlpha = true;
    const m = new B.StandardMaterial("scorchM", scene);
    m.diffuseTexture = t;
    m.useAlphaFromDiffuseTexture = true;
    m.disableLighting = true;
    m.zOffset = -8;
    marks = B.MeshBuilder.CreateGround("scorch", { width: 2, height: 2 }, scene);
    marks.material = m;
    marks.isPickable = false;
    marks.alwaysSelectAsActiveMesh = true;
    marks.thinInstanceSetBuffer("matrix", new Float32Array(MARKS * 16), 16, false);
  }
  const n = new V3(H.ground(x - 1, z).y - H.ground(x + 1, z).y, 2, H.ground(x, z - 1).y - H.ground(x, z + 1).y);
  if (n.y < 0.5 * n.length()) return;
  n.normalize();
  const a = R() * 6.28, f = V3.Cross(new V3(Math.cos(a), 0, Math.sin(a)), n).normalize(), s = V3.Cross(n, f), at = (markN++ % MARKS) * 16;
  marks._thinInstanceDataStorage.matrixData.set([s.x * r, s.y * r, s.z * r, 0, n.x, n.y, n.z, 0, f.x * r, f.y * r, f.z * r, 0, x, g.y + 0.05, z, 1], at);
  marks.thinInstanceBufferUpdated("matrix");
}

// ---------------------------------------------------------------- trees
const burntTrees = new Set();           // (city: the record; isles: the number)
const bare = {};                        // kind → a thin-instance mesh of the charred ones
const COAL = [0.052, 0.045, 0.04];
let coalM = null;
function charTree(kind, m) {
  let b = bare[kind];
  if (!b) {
    coalM ??= treeMaterial("coalTreeM");
    const mesh = kind === "pine" ? barePine("coalPine", SHAPE.pine, COAL)
      : kind === "islePine" ? barePine("coalIslePine", { seed: 9, height: 1, width: 0.46, trunk: 0.14, girth: 0.05 }, COAL)
      : kind === "isleBirch" ? bareTree("coalBirch", { seed: 83, height: 0.92, width: 0.54, trunk: 0.24, girth: 0.036, forks: [3, 2], spread: 0.45, lift: 0.2, leaf: 0.13, tall: 1.5, droop: 0.45, sides: 5 }, COAL)
      : bareTree("coal_" + kind, SHAPE[kind], COAL);
    mesh.material = coalM;
    mesh.isPickable = false;
    mesh.alwaysSelectAsActiveMesh = true;
    b = bare[kind] = { mesh, n: 0, cap: 64, buf: new Float32Array(64 * 16) };
    mesh.thinInstanceSetBuffer("matrix", b.buf, 16, false);
  }
  if (b.n === b.cap) {
    const buf = new Float32Array((b.cap *= 2) * 16);
    buf.set(b.buf);
    b.mesh.thinInstanceSetBuffer("matrix", (b.buf = buf), 16, false);
  }
  b.buf.set(m, b.n++ * 16);
  b.mesh.thinInstanceCount = b.n;
  b.mesh.thinInstanceBufferUpdated("matrix");
}
const dataOf = (m) => m._thinInstanceDataStorage && m._thinInstanceDataStorage.matrixData;
// blank one thin instance (its mesh's buffer never changes otherwise, so
// Babylon won't: straight to the graphics card)
function blank(mesh, buf, i) {
  buf.fill(0, i, i + 15);
  engine.updateDynamicVertexBuffer(mesh._thinInstanceDataStorage.matrixBuffer.getBuffer(), new Float32Array(16), i * 4, 64);
}
// a city tree out of its chunk (and the far copies): its matrix
function pullTree(t) {
  let m = null;
  for (const mesh of staticMeshes(t.tpl)) {
    const buf = dataOf(mesh);
    if (buf) for (let i = 0; i < buf.length; i += 16)
      if (Math.abs(buf[i + 12] - t.x) < 0.01 && Math.abs(buf[i + 14] - t.z) < 0.01) { m ??= buf.slice(i, i + 16); blank(mesh, buf, i); }
  }
  return m;
}
function burnTree(id, o, gen) {
  burntTrees.add(id);
  const { x, z, y, h, r, pine } = o, life = rnd(13, 19);
  let gone = false, spreadT = rnd(1.5, 3);
  add({
    kind: "tree", x, y: y + h * 0.5, z, life, gen,
    src(t) {
      const up = smooth(0, 3, t), down = 1 - smooth(life * 0.6, life, t), n = LITE ? 2 : 3;
      for (let i = 0; i < n; i++) {
        const f = (i + 0.5) / n, w = r * (pine ? 1.05 - f * 0.85 : 0.35 + 0.5 * Math.sin(Math.PI * f));
        if (up < f * 0.8) continue;
        lit(x, y + h * (0.12 + 0.8 * f) - 0.6, z, w, (0.9 + r * 0.55) * (0.35 + 0.65 * down), h / n, 1.5 * down + 0.15, 0.4 + 0.3 * (1 - down));
      }
    },
    tick(dt) {
      if (!gone && this.t > life * 0.36) {
        gone = true;
        const got = o.take();
        if (got) charTree(got.kind, got.m);
        shadowsStale();
      }
      if ((spreadT -= dt) < 0 && this.t < life * 0.6) { spreadT = rnd(1.4, 3); spread(x, y, z, r + 3.2, gen, 0.4); }
    },
  });
  if (R() < 0.7) scorch(x, z, r * 0.9 + 0.8);
}
// the trees with their crown in reach of (x, y, z): each as { id, … }
function treesIn(x, y, z, r, use) {
  if (H.realm() === "isle") {
    for (const i of treesNear(x, z, r + 4)) {
      if (burntTrees.has(i)) continue;
      const t = treeAt(i), h = t.y1 - t.y0 - 1;
      if (y - r > t.y1 || y + r < t.y0 || Math.hypot(t.x - x, t.z - z) > r + t.r) continue;
      use(i, { x: t.x, z: t.z, y: t.y0 + 1, h, r: Math.max(1.2, t.r), pine: true, take: () => {
        const g = takeTree(t.x, t.z);
        bareObstacle(i);
        return g && { kind: g.kind === "pine" ? "islePine" : "isleBirch", m: g.m };
      } });
    }
  } else if (!H.realm())
    for (const t of cityTrees) {
      if (Math.abs(t.x - x) > 14 || Math.abs(t.z - z) > 14 || burntTrees.has(t)) continue;
      const S = SHAPE[t.kind], h = S.height * t.scale, w = (S.width / 2) * t.scale;
      if (y - r > t.y + h || y + r < t.y || Math.hypot(t.x - x, t.z - z) > r + w) continue;
      use(t, { x: t.x, z: t.z, y: t.y, h, r: w, pine: t.kind === "pine", take: () => { const m = pullTree(t); return m && { kind: t.kind, m }; } });
    }
}

// ---------------------------------------------------------------- people, vehicles, animals
// h: { x, y, z, down } (read live), a person alight
function burnPerson(h, life = rnd(9, 13)) {
  add({
    kind: "person", life, h, x: h.x, y: h.y, z: h.z, gen: 9,
    src(t) {
      const k = 1 - smooth(life * 0.55, life, t);
      if (h.down) lit(h.x, h.y - 0.1, h.z, 0.55, 0.75 * (0.4 + 0.6 * k), 0.25, 0.7 * k + 0.05, 0.25);
      else lit(h.x, h.y + 0.2, h.z, 0.22, 0.85, 1.2, 1, 0.2);
    },
    tick() { this.x = h.x; this.y = h.y; this.z = h.z; },
  });
}
const alight = new WeakSet();           // vehicles, peds, animals: once each
function burnVehicle(v) {
  alight.add(v);
  const o = H.vehicle(v);               // { at() → {x, y, z} | null, hd, hw, ht, fuse, boom() }
  const fuse = o.fuse, life = o.immune ? 4 : fuse + rnd(15, 20);
  let blown = false;
  add({
    kind: "vehicle", life, x: 0, y: 0, z: 0, gen: 0, ...o.at(),
    src(t) {
      const k = (o.immune ? 1 - t / life : smooth(0, fuse * 0.7, t)) * (1 - smooth(life * 0.6, life, t)), fx = Math.sin(o.heading()), fz = Math.cos(o.heading());
      for (const a of o.hd > 1.5 ? [-0.55, 0.1, 0.6] : [0]) lit(this.x + fx * o.hd * a, this.y + o.ht * 0.25, this.z + fz * o.hd * a, o.hw * 0.7, (blown ? 1.5 : 1.1) * (0.4 + 0.6 * k) * Math.min(1.6, 0.5 + o.hw * 0.6), o.ht * 0.5, 1.2 * k, 0.8 * k + 0.12);
    },
    tick() {
      const p = o.at();
      if (!p) { this.t = this.life; return; }
      this.x = p.x; this.y = p.y; this.z = p.z;
      if (!blown && !o.immune && this.t > fuse) {
        blown = true;
        o.boom();
        scorch(p.x, p.z, o.hd + 1);
        spread(p.x, p.y + 1, p.z, 5, 0, 0.7);
      }
    },
  });
}
function burnTarget(m) {                // (an animal, a police helicopter: { box, onHit })
  alight.add(m);
  let hitT = 0;
  const mid = () => ({ x: m.box.x ?? (m.box.minX + m.box.maxX) / 2, z: m.box.z ?? (m.box.minZ + m.box.maxZ) / 2, y: m.box.minY });
  add({
    kind: "animal", life: 5, gen: 9, ...mid(),
    src() { lit(this.x, this.y + 0.3, this.z, 0.5, 0.9, 0.7, 1, 0.3); },
    tick(dt) {
      Object.assign(this, mid());
      if ((hitT -= dt) < 0) { hitT = 0.4; m.onHit(); }
    },
    end() { alight.delete(m); },
  });
}

// ---------------------------------------------------------------- the ground, a wall that won't burn
function burnGround(x, y, z, flat) {
  for (const i of items) if (i.kind === "ground" && Math.hypot(i.x - x, i.y - y, i.z - z) < 2.6) { i.t = Math.min(i.t, 1.5); return; }
  // (no more than so many: the oldest go out)
  const all = items.filter((i) => i.kind === "ground");
  if (all.length > (LITE ? 6 : 18)) all[0].t = 1e3;
  const life = rnd(5, 8), size = rnd(1, 1.5);
  add({ kind: "ground", x, y, z, life, gen: 1, src(t) { const k = smooth(0, 0.6, t) * (1 - smooth(life * 0.4, life, t)); lit(x, y - 0.15, z, 1.3, size * (0.4 + 0.6 * k), 0.1, 1.1 * k, 0.25 * k + 0.05); } });
  if (flat) scorch(x, z, rnd(2, 3));
}

// ---------------------------------------------------------------- buildings
// A building: { pts: its corners on the ground, y0 }. How far (x, z) is outside
// it (negative: inside)
function outside(b, x, z) {
  let d = -1e9;
  const p = b.pts, n = p.length;
  for (let i = 0; i < n; i++) {
    const a = p[i], c = p[(i + 1) % n], ex = c[0] - a[0], ez = c[1] - a[1], l = Math.hypot(ex, ez) || 1;
    d = Math.max(d, (((x - a[0]) * ez - (z - a[1]) * ex) / l) * b.turn);
  }
  return d;
}
const known = new WeakSet();
function ready(b) {
  if (known.has(b)) return b;
  known.add(b);
  const p = b.pts;
  let area = 0;
  b.box = [1e9, 1e9, -1e9, -1e9];
  p.forEach((a, i) => {
    const c = p[(i + 1) % p.length];
    area += a[0] * c[1] - c[0] * a[1];
    b.box = [Math.min(b.box[0], a[0]), Math.min(b.box[1], a[1]), Math.max(b.box[2], a[0]), Math.max(b.box[3], a[1])];
  });
  b.turn = area > 0 ? 1 : -1;
  b.cx = (b.box[0] + b.box[2]) / 2;
  b.cz = (b.box[1] + b.box[3]) / 2;
  return b;
}
const around = (b, m) => H.buildings().filter((o) => (ready(o), o !== b && o.box[0] < b.box[2] + m && o.box[2] > b.box[0] - m && o.box[1] < b.box[3] + m && o.box[3] > b.box[1] - m));
function buildingAt(x, z, m) {
  let best = null, bd = m;
  for (const b of H.buildings()) {
    ready(b);
    if (b.burnt || x < b.box[0] - m || x > b.box[2] + m || z < b.box[1] - m || z > b.box[3] + m) continue;
    const d = outside(b, x, z);
    if (d < bd) { bd = d; best = b; }
  }
  return best;
}
// A mesh's numbers: Babylon's own copy, or (phones, which let go of theirs:
// engine.js releaseStaticData) read back from the graphics card.
function readBack(buffer, Type) {
  const gl = engine._gl;
  gl.bindBuffer(gl.COPY_READ_BUFFER, buffer.underlyingResource);
  const out = new Type(gl.getBufferParameter(gl.COPY_READ_BUFFER, gl.BUFFER_SIZE) / Type.BYTES_PER_ELEMENT);
  gl.getBufferSubData(gl.COPY_READ_BUFFER, 0, out);
  gl.bindBuffer(gl.COPY_READ_BUFFER, null);
  return out;
}
function numbers(mesh, kind) {
  const vb = mesh.getVertexBuffer(kind);
  if (!vb) return null;
  const has = vb.getData();
  if (has) return mesh.getVerticesData(kind);
  const n = mesh.getTotalVertices() || mesh.subMeshes.reduce((a, s) => Math.max(a, s.verticesStart + s.verticesCount), 0);
  return K.GetFloatData(readBack(vb.getBuffer(), Uint8Array).buffer, vb.getSize(), vb.type, vb.byteOffset, vb.byteStride, vb.normalized, n, true);
}
function indicesOf(mesh) {
  const i = mesh.getIndices();
  if (i && i.length) return i;
  const ib = mesh.geometry.getIndexBuffer();
  return ib ? readBack(ib, ib.is32Bits ? Uint32Array : Uint16Array) : null;
}
// Which triangles of the merged world are building b's: copied into meshes of
// its own; hide() then folds the originals away.
function carve(b) {
  const near = around(b, 3), [x0, z0, x1, z1] = b.box, M = 2.2, own = [], hides = [];
  const mine = (x, z) => {
    const d = outside(b, x, z);
    if (d < 0.02) return true;
    if (d > 1.9) return false;
    for (const o of near) if (outside(o, x, z) < d) return false;
    return true;
  };
  const isle = H.realm() === "isle";
  const list = isle ? villageMeshes() : [...worldMeshes, ...scene.meshes.filter((m) => m.name === "timesScreens" || m.name === "timesTickers")];
  for (const mesh of list) {
    if (mesh.isDisposed()) continue;
    const bb = mesh.getBoundingInfo().boundingBox, lo = bb.minimumWorld, hi = bb.maximumWorld;
    if (hi.x < x0 - M || lo.x > x1 + M || hi.z < z0 - M || lo.z > z1 + M || hi.y < b.y0) continue;
    const pos = numbers(mesh, K.PositionKind), idx = indicesOf(mesh);
    if (!pos || !idx) continue;
    const map = new Map(), tris = [];
    // (only the stretches of it near the building)
    const parts = mesh.subMeshes.filter((s) => !s.__box || (s.__box[2] > x0 - M && s.__box[0] < x1 + M && s.__box[3] > z0 - M && s.__box[1] < z1 + M));
    for (const s of parts)
      for (let i = s.indexStart, e = s.indexStart + s.indexCount; i < e; i += 3) {
        const p = idx[i] * 3, q = idx[i + 1] * 3, r = idx[i + 2] * 3;
        const cx = (pos[p] + pos[q] + pos[r]) / 3, cz = (pos[p + 2] + pos[q + 2] + pos[r + 2]) / 3;
        if (cx < x0 - M || cx > x1 + M || cz < z0 - M || cz > z1 + M) continue;
        if (Math.max(pos[p + 1], pos[q + 1], pos[r + 1]) < b.y0 + 0.28) continue; // (paving)
        // (a wall two houses share belongs to the one it faces out of)
        const ux = pos[q] - pos[p], uy = pos[q + 1] - pos[p + 1], uz = pos[q + 2] - pos[p + 2], vx = pos[r] - pos[p], vy = pos[r + 1] - pos[p + 1], vz = pos[r + 2] - pos[p + 2];
        const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.hypot(nx, ny, nz) || 1;
        let side = 0;
        const N = nrmSide(mesh, idx[i], nx / l, nz / l);
        side = 0.12 * N;
        if (!mine(cx - (nx / l) * side, cz - (nz / l) * side)) continue;
        for (const v of [idx[i], idx[i + 1], idx[i + 2]]) {
          let k = map.get(v);
          if (k === undefined) map.set(v, (k = map.size));
          tris.push(k);
        }
      }
    if (!map.size) continue;
    const verts = [...map.keys()];
    if (!mesh.name.startsWith("times")) own.push(part(mesh, verts, tris, pos));
    hides.push(() => {
      // (every vertex to one point: triangles of no size)
      const vb = mesh.getVertexBuffer(K.PositionKind), gb = vb.getBuffer(), sorted = verts.sort((a, c) => a - c), kept = vb.getData();
      for (let i = 0; i < sorted.length; ) {
        let j = i;
        while (j + 1 < sorted.length && sorted[j + 1] === sorted[j] + 1) j++;
        const run = new Float32Array((j - i + 1) * 3);
        for (let k = 0; k < run.length; k += 3) { run[k] = b.cx; run[k + 1] = b.y0 - 3; run[k + 2] = b.cz; }
        engine.updateDynamicVertexBuffer(gb, run, sorted[i] * 12, run.byteLength);
        if (kept) for (let k = 0; k < run.length; k++) kept[sorted[i] * 3 + k] = run[k];
        i = j + 1;
      }
    });
  }
  // what stands on it or hangs off it (water tanks, lamps, door markers)
  for (const mesh of isle ? [] : allStaticMeshes()) {
    const bb = mesh.getBoundingInfo().boundingBox, lo = bb.minimumWorld, hi = bb.maximumWorld;
    if (hi.x < x0 - 1 || lo.x > x1 + 1 || hi.z < z0 - 1 || lo.z > z1 + 1) continue;
    const buf = dataOf(mesh), at = [];
    if (buf) for (let i = 0; i < buf.length; i += 16) if (buf[i + 15] && buf[i + 12] > x0 - 1 && buf[i + 12] < x1 + 1 && buf[i + 14] > z0 - 1 && buf[i + 14] < z1 + 1 && buf[i + 13] > b.y0 + 0.5 && outside(b, buf[i + 12], buf[i + 14]) < 0.6) at.push(i);
    if (at.length) hides.push(() => at.forEach((i) => blank(mesh, buf, i)));
  }
  return { own, hide: () => { for (const f of hides) f(); } };
}
// which way a triangle faces, by its own winding: +1 as (nx, nz) says, -1 the
// other way (its first vertex's normal knows)
const nrmOf = new WeakMap();
function nrmSide(mesh, v, nx, nz) {
  let n = nrmOf.get(mesh);
  if (n === undefined) {
    n = numbers(mesh, K.NormalKind);
    nrmOf.set(mesh, n);
    if (LITE) setTimeout(() => nrmOf.delete(mesh), 0);
  }
  return n && n[v * 3] * nx + n[v * 3 + 2] * nz < 0 ? -1 : 1;
}
// one of them: { mesh, pos, was (its colours), y (as built) }
function part(src, verts, tris, pos0) {
  const n = verts.length, m = new B.Mesh("burning", scene), out = {};
  for (const kind of src.getVerticesDataKinds()) {
    if (/^(matricesI|matricesW|world)/.test(kind)) continue;
    const vb = src.getVertexBuffer(kind), s = vb.getSize() === 4 && kind === K.NormalKind ? 3 : vb.getSize(), d = kind === K.PositionKind ? pos0 : numbers(src, kind), a = new Float32Array(n * s);
    if (!d) continue;
    for (let i = 0; i < n; i++) for (let k = 0; k < s; k++) a[i * s + k] = d[verts[i] * s + k];
    out[kind] = { a, s };
  }
  const col = new Float32Array(n * 4).fill(1), was = out[K.ColorKind];
  if (was) for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) col[i * 4 + k] = was.a[i * was.s + k];
  out[K.ColorKind] = { a: col, s: 4 };
  for (const kind in out) m.setVerticesData(kind, out[kind].a, kind === K.PositionKind || kind === K.ColorKind, out[kind].s);
  m.setIndices(tris);
  m.hasVertexAlpha = false;
  m.material = src.material;
  m.isPickable = false;
  m.alwaysSelectAsActiveMesh = false;
  m.freezeWorldMatrix();
  return { mesh: m, src, pos: out[K.PositionKind].a, y: Float32Array.from({ length: n }, (_, i) => out[K.PositionKind].a[i * 3 + 1]), col, was: col.slice(), idx: tris };
}
let ashM = null;
function ashMat() {
  if (ashM) return ashM;
  ashM = new B.StandardMaterial("ashM", scene);
  ashM.diffuseColor = new B.Color3(1, 1, 1);
  ashM.specularColor = new B.Color3(0.015, 0.015, 0.015);
  ashM.backFaceCulling = false;
  ashM.twoSidedLighting = true;
  ashM.__noMerge = true;
  return ashM;
}
// how high what's left stands at (x, z): mostly a low heap, here and there a
// stump of wall
const stump = (x, z, tall) => 0.25 + 1.5 * hash(x, z) ** 2 + (hash(z + 7, x - 3) > 0.86 ? tall : 0);
function burnBuilding(b, at, gen) {
  if (b.burnt || pending.length + items.filter((i) => i.kind === "building").length >= MAX_BUILDINGS) return false;
  b.burnt = true;
  const cut = carve(b);
  if (!cut.own.length) return false;    // (nothing of it to be found: leave it be)
  pending.push({ b, cut, at, gen, t: 0 });
  return true;
}
// (lifted out once the graphics card has the shaders: no gap, no flash)
function settlePending(dt) {
  for (const p of pending.slice()) {
    p.t += dt;
    if (p.t < 2.5 && !p.cut.own.every((o) => o.mesh.isReady(true))) continue;
    pending.splice(pending.indexOf(p), 1);
    p.cut.hide();
    shadowsStale();
    light1(p);
  }
}
function light1({ b, cut, at, gen }) {
  const { own } = cut;
  let top = b.y0;
  for (const o of own) for (const y of o.y) top = Math.max(top, y);
  const h = top - b.y0, wide = Math.max(b.box[2] - b.box[0], b.box[3] - b.box[1]);
  const burn = clamp(15 + h * 0.45, 17, 42), fall = Math.sqrt((2 * h) / 7), glow = 16, life = burn + fall + glow + 14;
  const reach = Math.hypot(wide, h);
  // where flames can sit: all over its walls and its roof, each once the fire
  // has climbed that far
  const spots = [], pts = b.pts, big = 1 + clamp((h - 14) / 32, 0, 1.6), floors = Math.max(1, Math.round(h / (3.4 * big)));
  pts.forEach((p, i) => {
    const q = pts[(i + 1) % pts.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]), n = Math.max(1, Math.round(l / (3.2 * big)));
    for (let k = 0; k < n; k++) for (let f = 0; f < floors; f++) {
      const s = (k + 0.5) / n;
      spots.push({ x: p[0] + (q[0] - p[0]) * s, z: p[1] + (q[1] - p[1]) * s, y: b.y0 + (h * (f + 0.35)) / floors });
    }
  });
  const N = Math.max(2, Math.round(wide / 5));
  for (let i = 0; i < N; i++) for (let k = 0; k < N; k++) {
    const x = b.box[0] + ((i + 0.5) / N) * (b.box[2] - b.box[0]), z = b.box[1] + ((k + 0.5) / N) * (b.box[3] - b.box[1]);
    if (outside(b, x, z) < -0.5) spots.push({ x, z, y: top - 0.6, roof: true });
  }
  // (fire climbs three times as fast as it creeps down)
  const far = (x, y, z) => Math.hypot(x - at.x, z - at.z, y > at.y ? (y - at.y) * 0.45 : (at.y - y) * 1.3);
  const most = Math.max(...spots.map((s) => far(s.x, s.y, s.z)), 1), speed = most / (burn * 0.5);
  for (const s of spots) { s.on = far(s.x, s.y, s.z) / speed + R() * 1.5; s.k = rnd(0.6, 1.3); }
  const some = LITE ? 14 : 34;
  let drop = 0, tintT = 0, down = false, dropping = false, spreadT = 3, dustT = 0;
  const tint = (t) => {
    for (const o of own) {
      const p = o.pos;
      for (let i = 0, n = o.y.length; i < n; i++) {
        const since = t - far(p[i * 3], o.y[i], p[i * 3 + 2]) / speed, k = 1 - 0.87 * smooth(0, burn * 0.38, since);
        o.col[i * 4] = o.was[i * 4] * k;
        o.col[i * 4 + 1] = o.was[i * 4 + 1] * k * (0.94 + 0.06 * k);
        o.col[i * 4 + 2] = o.was[i * 4 + 2] * k * (0.9 + 0.1 * k);
      }
      o.mesh.updateVerticesData(K.ColorKind, o.col);
    }
  };
  tint(0);
  add({
    kind: "building", x: b.cx, y: b.y0, z: b.cz, life, gen, b,
    src(t) {
      if (!down) {
        // (a few dozen of the places alight, turn and turn about)
        const live = spots.filter((s) => s.on < t && (s.y - drop > b.y0 || s.roof));
        const step = Math.max(1, live.length / some), off = (Math.floor(t * 3) * 0.37) % 1;
        for (let i = off * step; i < live.length; i += step) {
          const s = live[i | 0], k = smooth(0, 4, t - s.on), flare = 0.5 + 0.5 * Math.sin(t * (0.7 + s.k * 0.5) + s.x * 1.7 + s.y * 2.3 + s.z);
          if (!s.roof && flare < 0.3) continue;
          lit(s.x, Math.max(b.y0, s.y - drop), s.z, s.roof ? wide / N / 2 : 1.3 * big, big * (1.3 + 1.2 * k) * s.k * (s.roof ? 1.35 : 0.55 + 0.6 * flare), 1.6, 1.3 * Math.min(step, 2.5) * (0.4 + 0.6 * k), s.roof ? 1.6 : 0.35);
        }
      } else {
        const u = t - burn - fall, k = 1 - smooth(2, glow, u), n = LITE ? 4 : 8;
        for (let i = 0; i < n; i++) {
          const x = b.box[0] + (0.15 + 0.7 * hash(i, 3)) * (b.box[2] - b.box[0]), z = b.box[1] + (0.15 + 0.7 * hash(5, i)) * (b.box[3] - b.box[1]);
          if (outside(b, x, z) < -0.3) lit(x, b.y0 + 0.3, z, wide / 7, 1.9 * (0.35 + 0.65 * k), 0.4, 1.4 * k, 0.75 * (1 - smooth(glow, glow + 14, u)));
        }
      }
    },
    tick(dt) {
      const t = this.t;
      if (!down && (tintT -= dt) < 0) { tintT = 0.3; tint(t); }
      if ((spreadT -= dt) < 0 && t < burn + fall + glow * 0.5) {
        spreadT = rnd(2, 4);
        const a = R() * 6.28, r = wide * 0.5;
        spread(b.cx + Math.cos(a) * r, b.y0 + 2, b.cz + Math.sin(a) * r, 5, gen, 0.5);
      }
      if (t < burn || down) return;
      if (!dropping) {
        dropping = true;
        H.collapse(b, h);
        clearSolids(b, top);
      }
      const u = t - burn;
      drop = 3.5 * u * u;
      for (const o of own) {
        for (let i = 0; i < o.y.length; i++) {
          const y = o.y[i], low = Math.min(y, b.y0 + stump(o.pos[i * 3], o.pos[i * 3 + 2], Math.min(2.6, h * 0.3)));
          o.pos[i * 3 + 1] = Math.max(y - drop, low);
        }
        o.mesh.updateVerticesData(K.PositionKind, o.pos);
      }
      if ((dustT -= dt) < 0) { dustT = 0.05; smokeN += LITE ? 3 : 9; }
      if (u >= fall) { down = true; rubble(b, own, h); shadowsStale(); }
    },
  });
}
// how high the heap of a building h m tall is
const heapH = (h) => clamp(0.5 + h * 0.035, 0.7, 2.6);
// its walls and floors aren't there any more: a low heap you can walk over
function clearSolids(b, top) {
  for (const s of query(b.box[0] - 1, b.box[2] + 1, b.box[1] - 1, b.box[3] + 1).slice()) {
    if (s.vehicle || s.maxY < b.y0 + 0.4 || s.minY > top + 4) continue;
    const [x, z] = solidCenter(s);
    if (outside(b, x, z) < 0.5) removeSolid(s);
  }
  if (b.pts.length !== 4) return;
  const [p, q, , r] = b.pts, w = Math.hypot(q[0] - p[0], q[1] - p[1]) / 2, d = Math.hypot(r[0] - p[0], r[1] - p[1]) / 2;
  // (in steps, each low enough to walk up)
  for (let k = 0, n = Math.max(1, Math.round((heapH(top - b.y0) * 0.7) / 0.33)); k < n; k++) {
    if (Math.min(w, d) - k * 1.1 < 0.8) break;
    addSolidR((q[0] + r[0]) / 2, (q[1] + r[1]) / 2, Math.atan2(r[0] - p[0], r[1] - p[1]), w - k * 1.1, d - k * 1.1, b.y0 - 1, b.y0 + 0.33 * (k + 1));
  }
}
// what's left of it, all in one black mesh
function rubble(b, own, h) {
  const pos = [], idx = [], col = [], P = (o, i) => [o.pos[i * 3], o.pos[i * 3 + 1], o.pos[i * 3 + 2]];
  const shade = (x, y, z) => { const v = 0.08 + 0.2 * hash(x * 1.7 + y, z * 1.3 - y) ** 1.6; return [v, v * 0.95, v * 0.9, 1]; };
  const tri = (p, q, r) => {
    const n = pos.length / 3;
    for (const v of [p, q, r]) { pos.push(...v); col.push(...shade(...v)); }
    idx.push(n, n + 1, n + 2);
  };
  for (const o of own) {
    for (let i = 0; i < o.idx.length; i += 3) {
      const p = P(o, o.idx[i]), q = P(o, o.idx[i + 1]), r = P(o, o.idx[i + 2]);
      if (Math.max(p[1], q[1], r[1]) > b.y0 + 0.9) continue; // (steps, sills, footings; the walls are below)
      if (idx.length < 9000) tri(p, q, r);
    }
    o.mesh.dispose(false, false);       // (its material is the city's)
  }
  // what's left standing: broken ends of wall, ragged along the top
  const tall = clamp(h * 0.16, 1.2, 5), n0 = b.pts.length;
  b.pts.forEach((p, e) => {
    const q = b.pts[(e + 1) % n0], len = Math.hypot(q[0] - p[0], q[1] - p[1]), n = clamp(Math.round(len / 0.8), 2, 70);
    const top = (i) => {
      const f = i / n, corner = Math.max(0, 1 - Math.min(f, 1 - f) * len / 2.2), run = hash(e * 5 + Math.floor(i / 4), 7.7);
      return b.y0 + 0.25 + tall * clamp((run > 0.62 ? 0.35 : 0.05) + corner * 0.75 * hash(e + (f > 0.5 ? 1 : 0), 2.2) + (hash(i, e * 3 + 1) - 0.5) * 0.25, 0, 1);
    };
    const on = (i) => [p[0] + ((q[0] - p[0]) * i) / n, p[1] + ((q[1] - p[1]) * i) / n];
    // (0.25 m thick, so its broken top shows)
    const tx = ((b.cx - (p[0] + q[0]) / 2)), tz = (b.cz - (p[1] + q[1]) / 2), tl = Math.hypot(tx, tz) || 1, ix = (tx / tl) * 0.25, iz = (tz / tl) * 0.25;
    for (let i = 0; i < n; i++) {
      const [x, z] = on(i), [u, v] = on(i + 1), yb = b.y0 - 0.3, a = top(i), c = top(i + 1);
      const f = [x, yb, z], g = [u, yb, v], k = [x, a, z], l = [u, c, v], k2 = [x + ix, a - 0.05, z + iz], l2 = [u + ix, c - 0.05, v + iz], f2 = [x + ix, yb, z + iz], g2 = [u + ix, yb, v + iz];
      tri(f, g, k); tri(g, l, k); tri(k, l, k2); tri(l, l2, k2); tri(f2, k2, g2); tri(g2, k2, l2);
    }
  });
  // the heap: lumps all over the floor of it
  const W = b.box[2] - b.box[0], D = b.box[3] - b.box[1], nx = clamp(Math.round(W / 1.8), 3, 16), nz = clamp(Math.round(D / 1.8), 3, 16), high = heapH(h);
  const at = (i, k) => {
    const x = b.box[0] + ((i + (hash(i, k) - 0.5) * 0.7) / nx) * W, z = b.box[1] + ((k + (hash(k, i + 9) - 0.5) * 0.7) / nz) * D, d = -outside(b, x, z);
    return { d, p: [x, b.y0 + (d > 0 ? Math.min(1, d / 2.5) * high * (0.35 + 0.9 * hash(i + 3, k + 5)) : -0.1), z] };
  };
  for (let i = 0; i < nx; i++) for (let k = 0; k < nz; k++) {
    const q = [at(i, k), at(i + 1, k), at(i, k + 1), at(i + 1, k + 1)];
    if (q[0].d > -0.6 && q[1].d > -0.6 && q[2].d > -0.6) tri(q[0].p, q[2].p, q[1].p);
    if (q[1].d > -0.6 && q[2].d > -0.6 && q[3].d > -0.6) tri(q[1].p, q[2].p, q[3].p);
  }
  // and the ends of beams sticking out of it
  for (let i = 0, n = clamp(Math.round((W * D) / 22), 5, 18); i < n; i++) {
    const x = rnd(b.box[0], b.box[2]), z = rnd(b.box[1], b.box[3]);
    if (outside(b, x, z) > -0.6) continue;
    const a = R() * 6.28, up = rnd(0.15, 0.9), l = rnd(1.5, 4), t = 0.1, d = [Math.cos(a) * Math.cos(up), Math.sin(up), Math.sin(a) * Math.cos(up)], s = [-Math.sin(a) * t, 0, Math.cos(a) * t], y = b.y0 + high * 0.3;
    const e = [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([j, m]) => [[x + s[0] * j, y + t * m, z + s[2] * j], [x + d[0] * l + s[0] * j, y + d[1] * l + t * m, z + d[2] * l + s[2] * j]]);
    for (let j = 0; j < 4; j++) { const [p, q] = e[j], [r, u] = e[(j + 1) % 4]; tri(p, q, r); tri(q, u, r); }
  }
  const vd = new B.VertexData(), nrm = [];
  B.VertexData.ComputeNormals(pos, idx, nrm);
  for (let i = 0; i < nrm.length; i += 3) if (Math.abs(nrm[i + 1]) > 0.3 && nrm[i + 1] < 0) { nrm[i] *= -1; nrm[i + 1] *= -1; nrm[i + 2] *= -1; }
  Object.assign(vd, { positions: pos, indices: idx, normals: nrm, colors: col });
  const m = new B.Mesh("burnt", scene);
  vd.applyToMesh(m);
  m.hasVertexAlpha = false;
  m.material = ashMat();
  m.isPickable = false;
  m.freezeWorldMatrix();
}

// ---------------------------------------------------------------- catching
function add(i) {
  start();
  i.t = 0;
  items.push(i);
  return i;
}
const room = () => items.length < MAX_ITEMS;
// Fire jumping from (x, y, z) to something within r: at most one thing at a
// time, with this chance. gen: how many jumps from the dragon it is already.
function spread(x, y, z, r, gen, chance) {
  if (gen >= 2 || R() > chance || !room()) return;
  let to = null;
  treesIn(x, y, z, r, (id, o) => { if (!to || R() < 0.5) to = () => burnTree(id, o, gen + 1); });
  for (const v of H.vehicles(x, z, r)) if (!alight.has(v)) to = () => burnVehicle(v);
  if (to) to();
  for (const p of H.people(x, y, z, r * 0.6)) burnPerson(p);
}
const heat = new Map();                 // thing → how hot (s in the flames)
let coolT = 0, lickT = 0, crimeT = 0;
function hot(id, dt, need, go) {
  const h = (heat.get(id) || 0) + dt;
  heat.set(id, h);
  coolT = 2;
  if (h < need || !room()) return;
  heat.delete(id);
  go();
  if (!(crimeT > 0)) { crimeT = 1.2; H.crime(); }
}
// The jet: { x, y, z, dx, dy, dz }. Ten times a second, what's in it heats up.
// → where the flames end up ({ x, z })
export function breathOn(j, dt) {
  const end = { x: j.x + j.dx * 25, z: j.z + j.dz * 25 };
  if ((lickT += dt) < 0.1) return end;
  dt = Math.min(0.3, lickT);
  lickT = 0;
  // how far it gets: to the ground, or the first thing in its way
  let far = REACH, stop = null;
  for (let t = 2; t < REACH && !stop; t += 1.2) {
    const x = j.x + j.dx * t, y = j.y + j.dy * t, z = j.z + j.dz * t, g = H.ground(x, z);
    if (y <= g.y + 0.2) { stop = g.water ? "sea" : "ground"; far = t; }
    else for (const s of query(x - 0.6, x + 0.6, z - 0.6, z + 0.6)) {
      if (s.vehicle || s.minY > y + 0.6 || s.maxY < y - 0.6 || s.maxY - s.minY < 0.6) continue;
      if (pointIn(s, x, y, z, 0.6)) { stop = "wall"; far = t; break; }
    }
  }
  // along it, a widening cone
  for (let t = 5; t <= far + 1.5; t += 4) {
    const x = j.x + j.dx * t, y = j.y + j.dy * t, z = j.z + j.dz * t, r = 0.9 + t * 0.065;
    treesIn(x, y, z, r, (id, o) => hot(id, dt, 0.15, () => burnTree(id, o, 0)));
    for (const v of H.vehicles(x, z, r + 1.2, y)) if (!alight.has(v)) hot(v, dt, 0.15, () => burnVehicle(v));
    for (const p of H.people(x, y, z, r + 0.4)) { burnPerson(p); if (!(crimeT > 0)) { crimeT = 1.2; H.crime(); } }
    for (const m of H.targets()) {
      const b = m.box, mx = b.x ?? (b.minX + b.maxX) / 2, mz = b.z ?? (b.minZ + b.maxZ) / 2;
      if (!alight.has(m) && Math.hypot(mx - x, mz - z) < r + 1 && y + r > b.minY && y - r < b.maxY) hot(m, dt, 0.2, () => burnTarget(m));
    }
  }
  const x = j.x + j.dx * far, y = j.y + j.dy * far, z = j.z + j.dz * far;
  if (stop === "wall" || stop === "ground") {
    const b = buildingAt(x, z, stop === "wall" ? 2 : 1);
    if (b) hot(b, dt, 0.25, () => burnBuilding(b, { x, y, z }, 0));
    if (room()) burnGround(x, stop === "ground" ? H.ground(x, z).y : y, z, stop === "ground");
  }
  return end;
}

// ---------------------------------------------------------------- per frame
let hurtT = 0;
// at: where the camera is; bright: how light the day is, 0.2 to 1
export function updateFire(dt, at, bright = 1) {
  if (crimeT > 0) crimeT -= dt;
  if (coolT > 0 && (coolT -= dt) <= 0) heat.clear();
  if (!flames) { if (pending.length) start(); else return; }
  eye = at;
  light = bright;
  from.f.length = from.s.length = 0;
  sumF = sumS = 0;
  let near = 0;
  if (pending.length) settlePending(dt);
  for (let k = items.length - 1; k >= 0; k--) {
    const i = items[k];
    i.t += dt;
    if (i.tick) i.tick(dt);
    if (i.t >= i.life) { items.splice(k, 1); if (i.end) i.end(); continue; }
    i.src(i.t);
    const big = i.kind === "building" ? 1.6 : 1;
    near += big / (1 + (Math.hypot(i.x - at.x, i.y - at.y, i.z - at.z) / 14) ** 2);
  }
  sfx.burning(Math.min(1, near));
  // so many flames a second for each fire (all of them together: what the
  // systems hold)
  const F = flames.ps, S = smoke.ps;
  flameN = sumF ? Math.min(flameN + Math.min(sumF * 46, F.getCapacity() / 0.8) * dt, 120) : 0;
  smokeN = sumS ? Math.min(smokeN + Math.min(sumS * 9, S.getCapacity() / 3.4) * dt, 40) : 0;
  F.manualEmitCount = flameN | 0;
  S.manualEmitCount = smokeN | 0;
  flameN -= flameN | 0;
  smokeN -= smokeN | 0;
  // and it burns you, if you stand in it
  if ((hurtT -= dt) < 0) {
    hurtT = 0.35;
    const p = H.you();
    if (p) for (const i of items) {
      const r = i.kind === "building" ? -outside(i.b, p.x, p.z) + 1 : i.kind === "vehicle" ? 2.2 - Math.hypot(i.x - p.x, i.z - p.z) : 1.3 - Math.hypot(i.x - p.x, i.z - p.z);
      if (r > 0 && Math.abs(p.y + 0.9 - i.y) < (i.kind === "building" ? 40 : 2.5) && i.t > 1 && i.t < i.life * 0.7) { H.hurt(5); break; }
    }
  }
}
