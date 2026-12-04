// realm.js — where the Himalayas are, and the bits other modules need to know
// about them (kept free of imports so terrain.js / water.js / wildlife.js can
// all use it without import cycles).
//
// The range is built ~15 km out from the city (HIM), far past the camera's
// reach from anywhere in town, so the two are never drawn together: you only
// get there through the gateway on Swayambhu's north shore (himalaya.js), and
// the mountains are only built — and only switched on — while you're there.
// Coordinates inside the range are "local": u east, v north of HIM, with base
// camp at CAMP.

export const HIM = { x: -12000, z: 12000, ext: 7300, walk: 2950 };   // (walk: you can climb all the big peaks)
export const CAMP = { u: 0, v: -700, r: 75 };          // base camp (safe: nothing hunts you inside it)
export const REALM = { on: false, w: false };         // set by main.js while you're up there (w: "him" / "isle" / false)

let hFn = null;
// himalaya.js hands over its height function (local u, v → metres) once built
export function setHimHeight(fn) {
  hFn = fn;
}
// is world point (x, z) inside the range's box?
export const inHimBox = (x, z) => x > HIM.x - HIM.ext && x < HIM.x + HIM.ext && z > HIM.z - HIM.ext && z < HIM.z + HIM.ext;
// ground height there (world coordinates)
export const himH = (x, z) => (hFn ? hFn(x - HIM.x, z - HIM.z) : 0);
// world ↔ local
export const toWorld = (u, v) => [HIM.x + u, HIM.z + v];
export const toLocal = (x, z) => [x - HIM.x, z - HIM.z];

// ---------------------------------------------------------------- the Stormholm Isles
// A Nordic archipelago out in the ocean (isles.js). Like the Himalayas it's
// only built — and only switched on — while you're there, and it lies far
// out east so the two are never drawn together. But it isn't far to sail:
// a bank of sea mist rings the city's seas off the west, south and east
// coasts (MIST; north is the pass to the Himalayas), and through it, in a
// boat or a plane, you come out off the isles' matching coast (main.js).
// Local coordinates: u east, v north of (ISLE.x, ISLE.z). Sea level is the
// same as in town (y ≈ 0), so boats, swimming and the planes' ditching all
// just work out there.
export const ISLE = { x: 9600, z: 0, ext: 6400 };
ISLE.x0 = ISLE.x - ISLE.ext; // the box's western edge (east of here is the isles' land and sea)
// the mist round the city (roads.js WORLD is x -1480…1600, z -600…1880): the
// lines x = w / x = e / z = s, ~650 m off the coast; the west one only south
// of n, where the pass to the Himalayas begins
export const MIST = { w: -2130, e: 2250, s: -1250, n: 1860 };
export const inIsleBox = (x, z) => Math.abs(x - ISLE.x) < ISLE.ext && Math.abs(z - ISLE.z) < ISLE.ext;
let iFn = null;
// isleGen.js hands over its height function (local u, v → metres) once built
export function setIsleHeight(fn) {
  iFn = fn;
}
// the land's height there, sea floor included (world coordinates; deep sea before it's built)
export const isleRawH = (x, z) => (iFn && inIsleBox(x, z) ? iFn(x - ISLE.x, z - ISLE.z) : -60);
// open water there (the sea surface is at SEA_Y ≈ 0.045)
export const isleSea = (x, z) => isleRawH(x, z) < 0.04;
export const isleToWorld = (u, v) => [ISLE.x + u, ISLE.z + v];
