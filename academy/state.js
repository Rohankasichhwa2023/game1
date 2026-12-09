// academy/state.js — Valdrath Academy's lasting state: the four Orders, their
// points, and the flags rooms set (a puzzle solved, a fire doused). Kept in
// localStorage so a solved seal stays solved; plain data, no Babylon.

export const ORDERS = {
  emberhold: {
    id: "emberhold", name: "Emberhold", element: "fire", sigil: "flame",
    primary: "#8e1a1a", secondary: "#d6a73a", glow: "#ff6a2a",
    motto: "Kindle, and keep kindling",
  },
  tidewatch: {
    id: "tidewatch", name: "Tidewatch", element: "water", sigil: "wave",
    primary: "#176b6e", secondary: "#c3cbd0", glow: "#3fe0d0",
    motto: "Patience wears the mountain",
  },
  galecrest: {
    id: "galecrest", name: "Galecrest", element: "air", sigil: "wind",
    primary: "#e9eae4", secondary: "#79b4e3", glow: "#a8dcff",
    motto: "Rise on what pushes against you",
  },
  stonereach: {
    id: "stonereach", name: "Stonereach", element: "earth", sigil: "mountain",
    primary: "#4b6a2c", secondary: "#6e4a2a", glow: "#9be05a",
    motto: "Roots before branches",
  },
};
export const ORDER_IDS = Object.keys(ORDERS);

const KEY = "valdrath.academy.v1";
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
