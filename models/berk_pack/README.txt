BERK-STYLE NORDIC PACK  (26 low-poly .glb models, procedurally generated)

- Units: metres. Y-up, forward = +Z (glTF standard). Origin at the base/centre of each model.
- Flat-shaded, vertex-coloured (COLOR_0), no textures, double-sided PBR material -> tiny files, no UV needed.
- Original designs inspired by Nordic/Viking fantasy; no copyrighted assets.

TREES      pine_a / pine_b / pine_c, birch_tree, bush
ROCKS      rock_small / rock_medium / rock_large / boulder_huge
TERRAIN    sea_stack_a / sea_stack_b (40-65 m), rock_arch (116 m wide, fly-through), mountain_peak_a / _b (130-190 m)
VILLAGE    longhouse, hut_small, great_hall, watchtower, dock_segment, barrel, crate, fence_segment, torch_brazier, banner_pole
VEHICLES   longboat (16 m)
CREATURE   dragon_nightblack (static pose, ~11 m, wings spread)

BABYLON.JS
  const r = await BABYLON.SceneLoader.ImportMeshAsync("", "/models/", "pine_a.glb", scene);
  const src = r.meshes[1];                 // r.meshes[0] is __root__
  src.setEnabled(false);
  // thin instances for forests (fast):
  const mats = new Float32Array(count * 16);
  for (let i = 0; i < count; i++) {
    const s = 0.8 + Math.random() * 0.6;
    BABYLON.Matrix.Compose(new BABYLON.Vector3(s, s, s),
      BABYLON.Quaternion.FromEulerAngles(0, Math.random() * 6.28, 0),
      new BABYLON.Vector3(x, getHeightAt(x, z), z)).copyToArray(mats, i * 16);
  }
  src.thinInstanceSetBuffer("matrix", mats, 16, true);
  src.setEnabled(true);
