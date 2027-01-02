// foliage.js — what trees are made of, close to: leaves, needles and bark, on
// the shapes fractalTree.js grows. One material for the whole tree (its colours
// are in its vertices), so a tree costs the draw call it always did.
//
//   treeMaterial(name)   nature.js, isles.js
//
// The shapes are only balls and cones. The pictures (surfaceMaps.js: leaves,
// needles, bark) are laid on them from whichever side they face, so nothing
// needs unwrapping, and toward a ball's outline (or a cone's hem) the gaps
// between the leaves are cut right through: the outline is leaves, not a
// polygon. Leaves glow a little with the sun behind them, sway in the wind, and
// each tree is a slightly different green.
//
// Every vertex says what it is in uv and uv2: which way its ball (cone, branch)
// faces there, and its kind: 0 bark, 1 leaves, 2 needles, plus how ragged, 0 to
// 0.9. Phones get the pictures without the cut edges. ?nosurface: plain colours.
import { scene, LITE } from "./engine.js";
import { surfaceOn, bindSurface } from "./surface.js";
import { LAYERS, SIZES } from "./surfaceMaps.js";
import { RICH } from "./gfx.js";
import { ENV } from "./env.js";

const at = (k) => LAYERS.indexOf(k).toFixed(1), size = (k) => SIZES[LAYERS.indexOf(k)].toFixed(2);
const strip = (s) => s.replace(/\/\/.*$/gm, "");
const UBO = `
layout(std140) uniform SurfU {
  vec4 sfSun;
  vec4 sfCol;
  vec4 sfSky;   // (its w: the time)
${ENV ? "  vec4 sfTop;" : ""}
};
`;
const VARY = (io) => `
${io} vec3 vLfAt;     // where on the tree (m)
${io} vec4 vLfOut;    // which way its ball faces there, and its kind
${io} vec4 vLfWay;    // the same way in the world, and which tree this is (0 to 1)
`;
const VERTEX = `
{
  vec3 lfBig = vec3(length(finalWorld[0].xyz), length(finalWorld[1].xyz), length(finalWorld[2].xyz));
  vec3 lfOut = vec3(uv.x, uv2.x, uv.y);
  vLfAt = position * lfBig;
  vLfOut = vec4(lfOut, uv2.y);
  float lfId = fract(sin(dot(floor(finalWorld[3].xz * 4.0), vec2(0.129898, 0.78233))) * 43758.5453);
  vLfWay = vec4(normalize(mat3(finalWorld) * lfOut), lfId);
  // the wind: whole boughs together, and a flutter on top
  float lfT = sfSky.w, lfK = step(0.5, uv2.y);
  float lfA = lfT * 1.1 + lfId * 6.0 + worldPos.y * 0.35, lfB = lfT * 3.7 + dot(worldPos.xyz, vec3(1.9, 1.3, 2.3));
  worldPos.xz += lfK * (vec2(0.05, 0.03) * sin(lfA) + vec2(0.014, 0.018) * sin(lfB));
}
`;
const DEFS = `
uniform highp sampler2DArray sfColour;
vec3 sfN0 = vec3(0.0, 1.0, 0.0);
float lfLeaf = 0.0;
`;
const DIFFUSE = `
sfN0 = normalW;
{
  float lfKind = floor(vLfOut.w + 0.02), lfRag = max(vLfOut.w - lfKind, 0.0);
  lfLeaf = step(0.5, lfKind);
  float lfFar = length(vEyePosition.xyz - vPositionW);
  // (further off than this the pictures have blurred to one plain tone)
  if (lfFar < 150.0) {
  vec3 lfN = abs(vLfOut.xyz), lfX = dFdx(vLfAt), lfY = dFdy(vLfAt);
  float lfS = lfKind < 0.5 ? ${size("bark")} : lfKind < 1.5 ? ${size("leaves")} : ${size("needles")};
  float lfL = lfKind < 0.5 ? ${at("bark")} : lfKind < 1.5 ? ${at("leaves")} : ${at("needles")};
  vec2 lfU, lfGx, lfGy;
  if (lfN.y > max(lfN.x, lfN.z)) { lfU = vLfAt.xz; lfGx = lfX.xz; lfGy = lfY.xz; }
  else if (lfN.x > lfN.z) { lfU = vLfAt.zy; lfGx = lfX.zy; lfGy = lfY.zy; }
  else { lfU = vLfAt.xy; lfGx = lfX.xy; lfGy = lfY.xy; }
  vec4 lfC = textureGrad(sfColour, vec3(lfU / lfS, lfL), lfGx / lfS, lfGy / lfS);
#ifdef LEAF_CUT
  // the further toward the outline, the more of the lower leaves are left out
  // (not far off, where the leaves are too small to see)
  if (lfLeaf > 0.5) {
    float lfFace = abs(dot(normalize(vLfWay.xyz), normalize(vEyePosition.xyz - vPositionW)));
    float lfCut = max(lfKind < 1.5 ? (1.0 - smoothstep(0.24, 0.78, lfFace)) * 1.08 : (1.0 - smoothstep(0.08, 0.5, lfFace)) * 0.6, lfRag * lfRag);
    if (lfC.a < lfCut * (1.0 - smoothstep(70.0, 140.0, lfFar))) discard;
  }
#endif
  baseColor.rgb *= mix(lfC.rgb * 2.0, vec3(1.0), smoothstep(90.0, 150.0, lfFar));
  }
  baseColor.rgb *= mix(vec3(1.0), mix(vec3(0.86, 0.95, 0.92), vec3(1.16, 1.05, 0.88), vLfWay.w), lfLeaf);
${RICH ? `// (the greens of real leaves: duller, some a little yellow)
  if (lfLeaf > 0.5) baseColor.rgb = mix(vec3(dot(baseColor.rgb, vec3(0.3, 0.59, 0.11))), baseColor.rgb, 0.72) * vec3(0.94, 0.86, 0.84);` : ""}
}
`;
// sun coming through the leaves, seen from their shady side
const GLOW = `
if (lfLeaf > 0.5) {
#ifdef PCSS_LIT
  float lfLit = 1.0 - pcShade * 0.8;
#else
  float lfLit = 1.0;
#endif
  float lfThru = pow(max(dot(-viewDirectionW, sfSun.xyz), 0.0), 3.0) * 0.45 + max(-dot(sfN0, sfSun.xyz), 0.0) * 0.16;
  color.rgb += baseColor.rgb * vec3(1.1, 1.15, 0.5) * sfCol.rgb * lfThru * lfLit;
}
`;
let Leaf = null;
function makePlugin() {
  return class extends BABYLON.MaterialPluginBase {
    constructor(m) { super(m, "Leaf", 350, { LEAF: false, LEAF_CUT: false }); this._enable(true); }
    getClassName() { return "Leaf"; }
    prepareDefines(d) { d.LEAF = true; d.LEAF_CUT = !LITE; }
    getAttributes(a) { a.push("uv", "uv2"); }
    getSamplers(s) { s.push("sfColour"); }
    getUniformBuffersNames(u) { u.push("SurfU"); }
    bindForSubMesh(_u, _s, _e, subMesh) { if (subMesh.effect) bindSurface(subMesh.effect, true); }
    getCustomCode(type) {
      if (type === "vertex")
        return { CUSTOM_VERTEX_DEFINITIONS: "attribute vec2 uv;\nattribute vec2 uv2;\n" + strip(UBO + VARY("varying")), CUSTOM_VERTEX_UPDATE_WORLDPOS: strip(VERTEX) };
      return {
        CUSTOM_FRAGMENT_DEFINITIONS: strip("#ifndef ENVSEEN\n" + UBO + "\n#endif\n" + VARY("varying") + DEFS),
        CUSTOM_FRAGMENT_UPDATE_DIFFUSE: strip(DIFFUSE),
        CUSTOM_FRAGMENT_BEFORE_FOG: strip(GLOW),
      };
    }
  };
}
export function treeMaterial(name) {
  const m = new BABYLON.StandardMaterial(name, scene);
  m.diffuseColor = new BABYLON.Color3(1, 1, 1);
  m.specularColor = new BABYLON.Color3(0.03, 0.03, 0.03);
  m.__noMerge = true;
  if (surfaceOn()) { Leaf ??= makePlugin(); new Leaf(m); }
  return m;
}
