// reduce.js — turns a full-detail Mixamo character into a light one for the
// crowd (used by convert.html's NPC mode): everything merged into one mesh with
// one material, cut down to a few thousand triangles. All its textures go side
// by side into one picture (an "atlas"); this only works out where each goes
// (cells) and moves the UVs there, convert.html draws it.
import * as THREE from "three";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import { mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";
import { MeshoptSimplifier } from "meshoptimizer";

// Left out: eyelashes, and clear shells (over the eyes).
const skipped = (m) => /lash/i.test(m.name) || (!m.map && m.transparent && m.opacity < 0.5);
const cutOut = (m) => !!(m.map && (m.alphaTest > 0 || m.transparent || m.alphaMap || /hair|brow|beard/i.test(m.name)));
export const CELL_EDGE = 4 / 512; // how much of each cell's edge is spare (stops neighbours bleeding in)

// Returns { root, mesh, cells: [{ map, color, cutOut }], cols, rows, before, after }
// (triangle counts). The character passed in isn't changed.
export async function reduceCharacter(source, target) {
  await MeshoptSimplifier.ready;
  const root = clone(source);
  root.updateMatrixWorld(true);

  // ---- what there is to merge
  const pieces = [], cells = [], cellOf = new Map(), remove = [];
  root.traverse((o) => {
    if (o.isLight || o.isCamera) remove.push(o);
    if (!o.isMesh) return;
    remove.push(o);
    const g = o.geometry, total = g.index ? g.index.count : g.attributes.position.count;
    const groups = Array.isArray(o.material) && g.groups.length ? g.groups : [{ start: 0, count: total, materialIndex: 0 }];
    for (const { start, count, materialIndex } of groups) {
      const m = Array.isArray(o.material) ? o.material[materialIndex] : o.material;
      if (!m || skipped(m)) continue;
      const cut = cutOut(m), key = (m.map ? m.map.uuid : "#" + m.color.getHexString()) + cut;
      if (!cellOf.has(key)) {
        cellOf.set(key, cells.length);
        cells.push({ map: m.map || null, color: m.map ? null : m.color, cutOut: cut });
      }
      pieces.push({ o, start, count: Math.min(count, total - start), cell: cellOf.get(key) });
    }
  });
  const cols = Math.ceil(Math.sqrt(cells.length)), rows = Math.ceil(cells.length / cols);

  // ---- one list of corners, all in the bind pose, on one list of bones
  const bones = [], inverses = [], boneAt = new Map();
  const boneIndex = (bone, inverse) => {
    if (!boneAt.has(bone)) {
      boneAt.set(bone, bones.length);
      bones.push(bone);
      inverses.push(inverse ? inverse.clone() : bone.matrixWorld.clone().invert());
    }
    return boneAt.get(bone);
  };
  const pos = [], nor = [], uv = [], si = [], sw = [];
  const v = new THREE.Vector3(), normalM = new THREE.Matrix3();
  const clamp01 = (x) => Math.max(0, Math.min(1, x));
  for (const { o, start, count, cell } of pieces) {
    const g = o.geometry, at = g.attributes;
    let holder = null; // a plain part (e.g. glasses) moves with the bone it hangs from
    if (!o.isSkinnedMesh) {
      for (holder = o.parent; holder && !holder.isBone; ) holder = holder.parent;
      if (!holder) continue;
    }
    const place = o.isSkinnedMesh ? o.bindMatrix : o.matrixWorld;
    normalM.getNormalMatrix(place);
    const cx = cell % cols, cy = Math.floor(cell / cols);
    for (let t = start; t + 2 < start + count; t += 3) {
      const tri = [0, 1, 2].map((k) => (g.index ? g.index.getX(t + k) : t + k));
      // textures repeat every 1: bring the whole triangle into 0..1
      const us = tri.map((i) => (at.uv ? at.uv.getX(i) : 0.5)), vs = tri.map((i) => (at.uv ? at.uv.getY(i) : 0.5));
      const du = Math.floor((us[0] + us[1] + us[2]) / 3), dv = Math.floor((vs[0] + vs[1] + vs[2]) / 3);
      tri.forEach((i, k) => {
        v.fromBufferAttribute(at.position, i).applyMatrix4(place);
        pos.push(v.x, v.y, v.z);
        if (at.normal) v.fromBufferAttribute(at.normal, i).applyMatrix3(normalM).normalize();
        else v.set(0, 1, 0);
        nor.push(v.x, v.y, v.z);
        const inU = CELL_EDGE + clamp01(us[k] - du) * (1 - 2 * CELL_EDGE), inV = CELL_EDGE + clamp01(vs[k] - dv) * (1 - 2 * CELL_EDGE);
        uv.push((cx + inU) / cols, 1 - (cy + 1 - inV) / rows); // (v runs up; the rows run down)
        if (holder) {
          si.push(boneIndex(holder), 0, 0, 0);
          sw.push(1, 0, 0, 0);
        } else
          for (let j = 0; j < 4; j++) {
            const w = at.skinWeight.getComponent(i, j), b = at.skinIndex.getComponent(i, j);
            si.push(w > 0 ? boneIndex(o.skeleton.bones[b], o.skeleton.boneInverses[b]) : 0);
            sw.push(w);
          }
      });
    }
  }
  if (!pos.length) throw new Error("There's nothing to draw in this character");
  let geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(si, 4));
  geo.setAttribute("skinWeight", new THREE.Float32BufferAttribute(sw, 4));
  geo = mergeVertices(geo, 1e-4);
  const before = geo.index.count / 3;

  // ---- fewer triangles: as close to the target as it gets without going more
  // than a few centimetres out of shape (it keeps the edges between textures)
  let index = Uint32Array.from(geo.index.array);
  const full = index, points = geo.attributes.position.array;
  for (const error of [0.01, 0.02, 0.04]) {
    if (index.length <= target * 3 * 1.1) break;
    [index] = MeshoptSimplifier.simplify(full, points, 3, target * 3, error);
  }
  // keep only the corners still used
  const newAt = new Map(), used = [];
  const compact = Array.from(index, (i) => {
    if (!newAt.has(i)) {
      newAt.set(i, used.length);
      used.push(i);
    }
    return newAt.get(i);
  });
  const light = new THREE.BufferGeometry();
  for (const [name, a] of Object.entries(geo.attributes)) {
    const out = new a.array.constructor(used.length * a.itemSize);
    used.forEach((from, to) => {
      for (let k = 0; k < a.itemSize; k++) out[to * a.itemSize + k] = a.array[from * a.itemSize + k];
    });
    light.setAttribute(name, new THREE.BufferAttribute(out, a.itemSize));
  }
  light.setIndex(compact);

  for (const o of remove) {
    // (a bone can hang from a mesh: keep anything below it)
    for (const c of [...o.children]) if (!remove.includes(c)) o.parent.attach(c);
    o.removeFromParent();
  }
  const mesh = new THREE.SkinnedMesh(light, new THREE.MeshStandardMaterial());
  mesh.name = "Body";
  mesh.bind(new THREE.Skeleton(bones, inverses), new THREE.Matrix4());
  root.add(mesh);
  return { root, mesh, cells, cols, rows, before, after: compact.length / 3 };
}
