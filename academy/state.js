// academy/state.js — Hogwarts Academy's lasting state: the four Orders, their
// points, and the flags rooms set (a puzzle solved, a fire doused). Kept in
// localStorage so a solved seal stays solved; plain data, no Babylon.

export const ORDERS = {
  emberhold: {
    id: "emberhold",
    name: "Emberhold",
    element: "fire",
    sigil: "flame",
    primary: "#8e1a1a",
    secondary: "#d6a73a",
    glow: "#ff6a2a",
    motto: "Kindle, and keep kindling",
  },
  tidewatch: {
    id: "tidewatch",
    name: "Tidewatch",
    element: "water",
    sigil: "wave",
    primary: "#176b6e",
    secondary: "#c3cbd0",
    glow: "#3fe0d0",
    motto: "Patience wears the mountain",
  },
  galecrest: {
    id: "galecrest",
    name: "Galecrest",
    element: "air",
    sigil: "wind",
    primary: "#e9eae4",
    secondary: "#79b4e3",
    glow: "#a8dcff",
    motto: "Rise on what pushes against you",
  },
  stonereach: {
    id: "stonereach",
    name: "Stonereach",
    element: "earth",
    sigil: "mountain",
    primary: "#4b6a2c",
    secondary: "#6e4a2a",
    glow: "#9be05a",
    motto: "Roots before branches",
  },
};
export const ORDER_IDS = Object.keys(ORDERS);

// The four houses of the Dormitory Wing — where students live (the Orders
// are what they study). Each has its common room (rooms/*Common.js) and its
// own way in from the wing's corridor (rooms/dormitoryWing.js).
//   primary: the banner's field · secondary: its emblem and border ·
//   accent: trim · glow: the house's light
export const HOUSES = {
  cindermarch: {
    id: "cindermarch",
    name: "Gryffinmarch",
    emblem: "hound",
    virtues: "courage and action",
    primary: "#2b2724",
    secondary: "#c0703a",
    accent: "#ff7a1f",
    glow: "#ff7a2a",
    motto: "Forward, and first",
  },
  hollowmere: {
    id: "hollowmere",
    name: "Hufflemere",
    emblem: "otter",
    virtues: "loyalty and care",
    primary: "#4f6b33",
    secondary: "#efe3c2",
    accent: "#8a6238",
    glow: "#d8eaa0",
    motto: "No one walks alone",
  },
  skyglass: {
    id: "skyglass",
    name: "Ravenglass",
    emblem: "heron",
    virtues: "curiosity and knowledge",
    primary: "#3a2160",
    secondary: "#c19a45",
    accent: "#f0dc96",
    glow: "#b9a0ff",
    motto: "Look further",
  },
  duskledger: {
    id: "duskledger",
    name: "Slytheger",
    emblem: "fox",
    virtues: "ambition and cunning",
    primary: "#232a5c",
    secondary: "#e8e0cc",
    accent: "#b9c1cc",
    glow: "#8fa6ff",
    motto: "Count twice, move once",
  },
};
export const HOUSE_IDS = Object.keys(HOUSES);
// an Order or a house, by id (banners, students' robes)
export const colorsOf = (id) => ORDERS[id] || HOUSES[id] || null;

const KEY = "Hogwarts.academy.v1";
const DEFAULTS = () => ({
  points: { emberhold: 412, tidewatch: 398, galecrest: 431, stonereach: 377 },
  flags: {},
});
function load() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    if (s && s.points && s.flags) return { ...DEFAULTS(), ...s };
  } catch (e) {
    /* private mode / bad JSON: start fresh */
  }
  return DEFAULTS();
}
const S = load();
let saveT = 0;
function save() {
  clearTimeout(saveT);
  saveT = setTimeout(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(S));
    } catch (e) {
      /* storage full / blocked: the session still works */
    }
  }, 250);
}

// ---- points (the crystal pillars in the Gatehouse Atrium show these)
const pointWatchers = new Set();
export const points = (id) => S.points[id] || 0;
export const maxPoints = () => Math.max(500, ...ORDER_IDS.map(points));
export function addPoints(id, n) {
  if (!(id in S.points)) return;
  S.points[id] = Math.max(0, S.points[id] + n);
  save();
  for (const f of pointWatchers) f(id, S.points[id]);
}
// → an unsubscribe function (rooms hand it to their kit, which calls it on unload)
export function onPoints(fn) {
  pointWatchers.add(fn);
  return () => pointWatchers.delete(fn);
}

// ---- flags
export const flag = (k) => !!S.flags[k];
export function setFlag(k, v = true) {
  if (!!S.flags[k] === !!v) return;
  if (v) S.flags[k] = true;
  else delete S.flags[k];
  save();
}
// (for testing: ?academyReset in the address, or academy.reset() in the console)
export function resetAcademyState() {
  const d = DEFAULTS();
  S.points = d.points;
  S.flags = d.flags;
  save();
}
