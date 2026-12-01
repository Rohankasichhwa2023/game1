// heroClips.js — the animation clips the player model (hero.js) can use. Shared
// with tools/convert.html, which builds models/player.glb from Mixamo files.
//
//   id       the clip's name inside player.glb
//   need     part of the basic set (the rest are extras)
//   mixamo   what to search for on mixamo.com
//   inPlace  tick Mixamo's "In Place" box, if it has one (the game moves the
//            player itself; any travel left in the clip is taken out on load)
//   use      when the game plays it
//   also     other names it's recognised by (lower case, letters only)
//
// Any of them can be missing: hero.js falls back to a similar clip, or to the
// game's own coded pose.
export const CLIPS = [
  { id: "idle", need: true, mixamo: "Breathing Idle", inPlace: false, use: "Standing still", also: ["breathingidle", "standingidle", "happyidle", "neutralidle"] },
  { id: "jog", need: true, mixamo: "Jogging", inPlace: true, use: "Normal movement (WASD)", also: ["jogging", "jogforward", "slowrun", "slowjog", "mediumrun"] },
  { id: "run", need: true, mixamo: "Fast Run", inPlace: true, use: "Sprinting (Shift)", also: ["fastrun", "running", "runforward", "sprint", "sprinting"] },
  { id: "jump", need: true, mixamo: "Jump", inPlace: true, use: "Jumping (Space)", also: ["jumping", "jumpingup", "jumpup", "runningjump", "standingjump"] },
  { id: "fall", need: true, mixamo: "Falling Idle", inPlace: false, use: "Falling, and flying after a swing", also: ["fallingidle", "falling"] },
  { id: "swing", need: true, mixamo: "Swinging", inPlace: false, use: "On a web, and letting go of it (one-handed; mirrored for the other arm)", also: ["swinging", "ropeswing", "ropeswinging"] },
  { id: "land", need: true, mixamo: "Swing To Land", inPlace: false, use: "Landing after a swing: backflip, then a crouch", also: ["swingtoland", "swingingtoland", "swingland"] },
  { id: "swim", need: true, mixamo: "Swimming", inPlace: true, use: "Swimming", also: ["swimming", "swimforward", "swimmingforward"] },
  { id: "tread", need: true, mixamo: "Treading Water", inPlace: false, use: "Staying still in water", also: ["treadingwater", "treadwater"] },
  { id: "walk", need: false, mixamo: "Walking", inPlace: true, use: "Walking forward while aiming / blocking", also: ["walking", "standardwalk", "walkforward"] },
  { id: "back", need: false, mixamo: "Walking Backwards", inPlace: true, use: "Walking backward while aiming / blocking", also: ["walkingbackwards", "walkingbackward", "walkbackward", "walkbackwards", "standingwalkback"] },
  { id: "left", need: false, mixamo: "Left Strafe Walking", inPlace: true, use: "Stepping left while aiming / blocking", also: ["leftstrafewalking", "leftstrafewalk", "leftstrafe", "strafeleft", "walkstrafeleft"] },
  { id: "right", need: false, mixamo: "Right Strafe Walking", inPlace: true, use: "Stepping right while aiming / blocking", also: ["rightstrafewalking", "rightstrafewalk", "rightstrafe", "straferight", "walkstraferight"] },
];

// The people in the street (crowd.js): each is models/<name>.glb, made by the
// converter's NPC mode. Add names here for more kinds of people.
export const NPCS = ["npc1", "npc2", "npc3"];
// ... and the clips they use. They need idle and walk; with both jog and run,
// the two are blended to match how fast someone is running.
export const NPC_CLIPS = ["idle", "walk", "jog", "run"];

// Which clip a file / animation name stands for ("Ch24@Fast Run (1).fbx" → "run"), or null.
export function clipFor(name) {
  const n = name
    .replace(/^.*@/, "")
    .replace(/\.(fbx|glb|gltf)$/i, "")
    .toLowerCase()
    .replace(/[^a-z]/g, "")
    .replace(/inplace$/, "");
  const c = CLIPS.find((k) => k.id === n || k.also.includes(n));
  return c ? c.id : null;
}

// A bone's plain name, whatever the exporter called it:
// "mixamorig:LeftArm", "mixamorigLeftArm", "mixamorig9:LeftArm" → "LeftArm".
export const boneName = (name) => name.replace(/^.*[:|]/, "").replace(/^mixamorig\d*_?/i, "");
