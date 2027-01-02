// gfx.js — the graphics level: LOW, MEDIUM or HIGH, picked on the first screen
// or in the pause menu (Esc: pause.js; loading.js keeps the choice, in window.__gfx).
//
// LOW is the game as it always was, tuned to run on a laptop's own graphics:
// every number below is 1, 0 or what it was, and nothing new is switched on.
// MEDIUM and HIGH draw the full models the light ones were made from, keep them
// whole much further off, and make everything sharper, rounder and better lit.
// On HIGH nothing is ever turned down to hold the frame rate (perf.js).
//
// Most of it is built into the models and textures as they're made, so another
// level means loading the page again. Phones are always LOW (memory).
// This file imports nothing: everything else can read it as it starts.
const LEVELS = {
  low: {
    tex: 1, aniso: 8, surf: 512,           // painted textures ×, sharpness at a slant, surface maps (px)
    pixels: 0,                             // canvas pixels per CSS pixel, at least (0: one, as it was)
    tess: 1,                               // sides of round things ×
    vehNear: 25, vehMid: 80, vehFar: 230,  // vehicles: full model / light / plain, up to (m)
    folk: null,                            // the city's people: uncut / near models, up to (m)
    crowd: 1, rig: [30, 36, 36],           // crowd.js's level (F4), people.js's rigs: from, until (m), most
    isleFolk: 1,                           // the isles' villagers with full models ×
    detailPx: 2.5, detailMin: 200,         // smaller than this on screen isn't drawn, past this far (m)
    view: 1,                               // how far you see ×
    shadow: { size: 2048, half: 100, min: 0.5 }, taps: null,
    ao: 8, grass: null, trees: 0, land: 1, // land: the isles' ground keeps its detail this much further
    rooms: null,                           // rooms behind the windows (rooms.js): furnished up to, fading from, gone at (m)
    pbr: false,                            // photographed surfaces, light from all round (env.js), roughness and metalness
    rich: false,                           // the sky, glass, cloth, water and light of the two below
    sharpen: 0,
    grade: 0, vignette: 0,                 // color grading (grade.js): how strong, and how dark the corners go
  },
  medium: {
    tex: 1.5, aniso: 16, surf: 512, pixels: 1.25, tess: 1.5,
    vehNear: 60, vehMid: 170, vehFar: 420,
    folk: [14, 45], crowd: 2, rig: [45, 52, 60], isleFolk: 1.6,
    detailPx: 1.7, detailMin: 300, view: 1.15,
    shadow: { size: 3072, half: 110, min: 0.35 }, taps: null,
    ao: 10, grass: { span: 48, tufts: 160, side: 9, ahead: 16, blades: 4, thin: 0.028 }, trees: 1, land: 1.4,
    rooms: [32, 70, 110], rich: true, sharpen: 0.25, grade: 0.8, vignette: 0,
  },
  high: {
    tex: 2, aniso: 16, surf: 1024, pixels: 1.5, tess: 2,
    vehNear: 130, vehMid: 380, vehFar: 850,
    folk: [45, 120], crowd: 4, rig: [60, 70, 120], isleFolk: 2.5,
    detailPx: 1, detailMin: 600, view: 1.5,
    shadow: { size: 4096, half: 130, min: 0.2 }, taps: [24, 48],
    ao: 16, grass: { span: 64, tufts: 224, side: 11, ahead: 22, blades: 5, thin: 0.02 }, trees: 2, land: 2.2,
    rooms: [60, 120, 190], rich: true, pbr: true, sharpen: 0.3, grade: 1, vignette: 0.16,
  },
};
export const LEVEL = LEVELS[window.__gfx] ? window.__gfx : "low";
export const GFX = LEVELS[LEVEL];
export const RICH = GFX.rich;
// where a setting of the player's own (F2, F6) is kept: each level has its own,
// so HIGH starts with everything on whatever was switched off on LOW
export const keep = (k) => (LEVEL === "low" ? k : k + "." + LEVEL);
// How many canvas pixels to a CSS pixel: the screen's own, or more on HIGH,
// shrunk by the browser (every edge, leaf and far-off line comes out smoother).
export const pixelRatio = () => (GFX.pixels ? Math.min(3, Math.max(GFX.pixels, window.devicePixelRatio || 1)) : 1);

// Round things are made rounder as they're built, whoever builds them. (Not
// those with so few sides that it's their shape: a pyramid, a tent, a spire.)
// The far-off versions of models are made with it off (coarse).
let off = 0;
export function coarse(fn) { off++; try { return fn(); } finally { off--; } }
if (GFX.tess > 1) {
  const MB = BABYLON.MeshBuilder, up = (n, most) => (off || n < 5 || n >= most ? n : Math.min(most, Math.round(n * GFX.tess)));
  const wrap = (name, key, most, usual) => {
    const was = MB[name];
    MB[name] = (n, o = {}, ...rest) => was.call(MB, n, { ...o, [key]: up(o[key] ?? usual, most) }, ...rest);
  };
  wrap("CreateCylinder", "tessellation", 48, 24);
  wrap("CreateTorus", "tessellation", 48, 16);
  wrap("CreateSphere", "segments", 32, 32);
  wrap("CreateCapsule", "tessellation", 32, 16);
  BABYLON.Texture.DEFAULT_ANISOTROPIC_FILTERING_LEVEL = GFX.aniso; // (the models' own pictures)
}

// What's far off fades into the sky behind it: paler low down, bluer higher up
// (sky.js), not into one flat colour that leaves a mountain looking cut out of
// paper. Only where main.js says (scene.fogDensity, which its kind of fog has
// no use for): the other worlds have skies of their own.
if (RICH) {
  const S = BABYLON.Effect.ShadersStore;
  S.defaultPixelShader = S.defaultPixelShader.replace("#include<fogFragment>", `#ifdef FOG
{
  float gxFog = CalcFogFactor();
  vec3 gxAir = vFogColor;
  if (vFogInfos.w > 0.5) gxAir *= mix(vec3(1.0), vec3(0.27, 0.50, 0.75), smoothstep(0.15, 0.7, dot(vFogColor, vec3(0.333))) * (1.0 - exp(-3.4 * max(normalize(vPositionW - vEyePosition.xyz).y, 0.0))));
  color.rgb = mix(gxAir, color.rgb, gxFog);
}
#endif`);
}
