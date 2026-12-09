// academy/npcs.js — the people in a room (its npcSpawns): placeholder
// figures in robes, tinted per person, made the way isleFolk.js makes the
// villagers — a handful of shared source meshes, one instance of each per
// person with an instance colour — so a room full of students is a few
// draw calls. They stand where they're put, breathe, turn to look at you
// when you come close, and say something when you talk to them (E).
//
// A spawn: { id, name, role, order, at: [x, z], facing, lines: [...], scale,
//   model } — role: student (in their Order's or house's colours), faculty, healer,
//   archivist, porter; model: reserved for a GLB character to replace the
//   figure (not wired up yet: the city's crowd.js does that for Mixamo models).
import { scene, hex } from "../engine.js";
import { ORDERS, colorsOf } from "./state.js";

const ROLES = {
  student: (o) => ({ robe: (colorsOf(o) || ORDERS.galecrest).primary, trim: (colorsOf(o) || ORDERS.galecrest).secondary }),
  faculty: () => ({ robe: "#25212b", trim: "#b9b7c2" }),
  healer: () => ({ robe: "#d6d0bf", trim: "#4f7a4a" }),
  archivist: () => ({ robe: "#4a3a2a", trim: "#c4a03c" }),
  porter: () => ({ robe: "#3a3d40", trim: "#8a8a8a" }),
};
const SKIN = ["#e3bc98", "#c99772", "#a8724f", "#7a5038", "#f0cfb2"];
const HAIR = ["#2a1c12", "#5a3a22", "#b8863a", "#1a1a1a", "#8a8a8a", "#d8c8a0", "#6b2a1a"];
const hash = (s) => {
  let h = 2166136261;
  for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return h >>> 0;
};
const c4 = (h) => {
  const c = hex(h);
  return new BABYLON.Color4(c.r, c.g, c.b, 1);
};

function sources(k) {
  if (k._npcSrc) return k._npcSrc;
  const MB = BABYLON.MeshBuilder;
  const mat = new BABYLON.StandardMaterial(`${k.tag}_npc`, scene);
  mat.diffuseColor = new BABYLON.Color3(1, 1, 1);
  mat.specularColor = new BABYLON.Color3(0.04, 0.04, 0.04);
  const S = {};
  const src = (name, m, x, y, z) => {
    m.position.set(x, y, z);
    m.bakeCurrentTransformIntoVertices();
    m.name = `${k.tag}_npc_${name}`;
    m.material = mat;
    m.isPickable = false;
    m.registerInstancedBuffer("color", 4);
    m.instancedBuffers.color = new BABYLON.Color4(1, 1, 1, 1);
    m.setEnabled(false);
    S[name] = m;
  };
  src("robe", MB.CreateCylinder("r", { height: 1.32, diameterTop: 0.36, diameterBottom: 0.72, tessellation: 10 }, scene), 0, 0.66, 0);
  src("mantle", MB.CreateCylinder("m", { height: 0.3, diameterTop: 0.3, diameterBottom: 0.56, tessellation: 10 }, scene), 0, 1.36, 0);
  src("sash", MB.CreateCylinder("s", { height: 0.07, diameter: 0.5, tessellation: 10 }, scene), 0, 0.98, 0);
  src("head", MB.CreateSphere("h", { diameter: 0.25, segments: 6 }, scene), 0, 1.66, 0);
  src("nose", MB.CreateBox("n", { width: 0.04, height: 0.06, depth: 0.05 }, scene), 0, 1.65, 0.125);
  src("hair", MB.CreateSphere("hr", { diameter: 0.27, segments: 6, slice: 0.55 }, scene), 0, 1.69, -0.015);
  src("hood", MB.CreateCylinder("hd", { height: 0.22, diameterTop: 0.1, diameterBottom: 0.42, tessellation: 8 }, scene), 0, 1.5, -0.16);
  src("hand", MB.CreateSphere("ha", { diameter: 0.1, segments: 4 }, scene), 0, 0, 0);
  return (k._npcSrc = S);
}

export function spawnNpcs(k, list, inter) {
  if (!list || !list.length) return [];
  const S = sources(k);
  const people = [];
  for (const sp of list) {
    const h = hash(sp.id || sp.name);
    const look = (ROLES[sp.role] || ROLES.student)(sp.order);
    const skin = c4(SKIN[h % SKIN.length]),
      hair = c4(HAIR[(h >>> 4) % HAIR.length]);
    const root = new BABYLON.TransformNode(`${k.tag}_npc_${sp.id}`, scene);
    const [x, z] = sp.at;
    root.position.set(x * k.S, sp.y || 0, z * k.S); // (the room's spread: see kit.js)
    root.rotation.y = sp.facing || 0;
    const s = sp.scale || 0.92 + ((h >>> 8) % 13) / 100;
    root.scaling.setAll(s);
    const part = (name, col, px = 0, py = 0, pz = 0) => {
      const m = S[name].createInstance(name);
      m.parent = root;
      m.isPickable = false;
      m.instancedBuffers.color = col;
      m.position.set(px, py, pz);
      return m;
    };
    part("robe", c4(look.robe));
    part("mantle", c4(look.trim));
    part("sash", c4(look.trim));
    part("head", skin);
    part("nose", skin);
    part(sp.role === "student" && h % 3 === 0 ? "hood" : "hair", sp.role === "student" && h % 3 === 0 ? c4(look.robe) : hair);
    part("hand", skin, -0.3, 0.98, 0.12);
    part("hand", skin, 0.3, 0.98, 0.12);
    k.at(x, z, 0, () => k.unscaled(() => k.solid(-0.32, sp.y || 0, -0.32, 0.32, (sp.y || 0) + 1.8, 0.32)));
    const p = { sp, x, z, root, base: sp.facing || 0, yaw: sp.facing || 0, ph: (h % 100) / 16, line: 0, s };
    people.push(p);
    if (sp.lines && sp.lines.length)
      inter.add({
        id: "npc:" + sp.id,
        kind: "talk",
        at: [x, (sp.y || 0) + 1.2, z],
        r: 2.3,
        label: `Talk to ${sp.name}`,
        use(ctx) {
          const line = sp.lines[p.line++ % sp.lines.length];
          ctx.say(sp.name, line);
          p.talkT = 4;
        },
      });
  }
  // breathe, and look at the player when they're near (or talking)
  k.onUpdate((dt, t) => {
    const pl = k.player;
    for (const p of people) {
      p.root.scaling.y = p.s * (1 + Math.sin(t * 1.6 + p.ph) * 0.008);
      let want = p.base;
      if (pl) {
        const dx = pl.x - p.x,
          dz = pl.z - p.z;
        const d = Math.hypot(dx, dz);
        if (d < 3.2 || (p.talkT > 0 && d < 6)) want = Math.atan2(dx, dz);
      }
      if (p.talkT > 0) p.talkT -= dt;
      const da = Math.atan2(Math.sin(want - p.yaw), Math.cos(want - p.yaw));
      p.yaw += da * Math.min(1, dt * 3);
      p.root.rotation.y = p.yaw;
    }
  });
  return people;
}
