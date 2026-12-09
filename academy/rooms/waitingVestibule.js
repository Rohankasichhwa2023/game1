// The Waiting Vestibule — a small panelled room off the dais end of the
// Convocation Hall, where students wait to be called up (and staff slip
// through to their stair). Settles round the walls, one candelabrum, a
// portrait that has watched a great many nervous people.
const PI = Math.PI;
const W = 8,
  D = 9,
  H = 5;

export default {
  id: "waitingVestibule",
  name: "Waiting Vestibule",
  floor: 0,
  dimensions: { w: W, d: D, h: H },
  theme: {
    mood: "Hushed; one candelabrum; the murmur of the hall through the door",
    fill: { color: "#5a4636", ground: "#1a120c", intensity: 0.35 },
    lights: [{ at: [1.6, 1.5, -1.5], color: "#ffae5e", intensity: 1.1, range: 10, flicker: 0.14 }],
    fog: { color: "#0a0806", start: 10, end: 40 },
    clear: "#050403",
  },
  shell: { wall: "plaster", floor: "planks", ceiling: "timber", t: 0.8, skirtMat: "darkWood", corniceMat: "darkWood" },
  exits: [
    { id: "hall", to: "convocationHall", side: "w", at: 0, w: 2, h: 3.4, arch: "pointed", door: "single", spawn: [10, 0.6, 17], facing: -PI / 2 },
    { id: "staffStair", to: "facultyLounge", side: "n", at: 2, w: 1.6, h: 3, arch: "round", door: "single", label: "Up the staff stair", spawn: [-3.5, 0, -3], facing: 0 },
  ],
  props: [
    { type: "settle", at: [0, -D / 2 + 0.3], yaw: PI, len: 3.2 },
    { type: "settle", at: [W / 2 - 0.3, 0.5], yaw: PI / 2, len: 3.4 },
    { type: "settle", at: [-2.2, D / 2 - 0.3], yaw: 0, len: 2.6 },
    { type: "table", at: [1.6, -1.5], w: 0.9, d: 0.9 },
    { type: "candles", at: [1.6, 0.78, -1.5] },
    { type: "candelabra", at: [-3.3, 2.4] },
    { type: "books", at: [1.3, 0.78, -1.2] },
    { type: "rug", at: [0, 0], w: 3.4, d: 4.6, field: "#2b3d4a", border: "#a88a4a" },
    { type: "portrait", at: [0, 2.6, D / 2], seed: 21, w: 1.0, h: 1.3 },
    { type: "portrait", at: [W / 2, 2.8, -2.6], yaw: PI / 2, seed: 22, w: 0.8, h: 1.0 },
    { type: "pottedPlant", at: [-3.2, -3.7] },
    { type: "torch", at: [-W / 2, 2.6, -2.8], yaw: -PI / 2 },
  ],
  npcSpawns: [
    {
      id: "wren", name: "Wren Hollis", role: "student", order: "emberhold", at: [-1.2, -3.6], facing: 0.2,
      lines: [
        "I've been called up to the dais. I don't know why. I didn't do anything. Probably.",
        "That portrait hasn't blinked once. I've been watching.",
      ],
    },
  ],
};
