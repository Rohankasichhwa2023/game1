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
  // ---- climbing the steep faces of mountains and hills (the clips are wall
  // climbs: the game lays the body along the slope, and moves you itself)
  { id: "climbup", need: false, mixamo: "Climbing Up Wall", inPlace: false, use: "Climbing up a steep slope", also: ["climbingupwall", "climbingup", "climbup", "climbing"] },
  { id: "climbdown", need: false, mixamo: "Climbing Down Wall", inPlace: false, use: "Climbing down a steep slope (facing it)", also: ["climbingdownwall", "climbingdown", "climbdown"] },
  // ---- the sword (the player's, with F; and the Gatekeeper's). Download them
  // WITHOUT "In Place": the lunge and the leap carry you forward, and the game
  // follows them. (Their first frame is also the sword-ready stance.)
  { id: "guard", need: false, mixamo: "Standing Block Idle", inPlace: false, use: "Sword: blocking", also: ["standingblockidle", "blockidle", "swordblock", "swordblockidle"] },
  { id: "slash", need: false, mixamo: "Standing Melee Attack Horizontal", inPlace: false, use: "Sword: side slash", also: ["standingmeleeattackhorizontal", "meleeattackhorizontal"] },
  { id: "chop", need: false, mixamo: "Standing Melee Attack Downward", inPlace: false, use: "Sword: overhead chop (also the counter)", also: ["standingmeleeattackdownward", "meleeattackdownward"] },
  { id: "backhand", need: false, mixamo: "Standing Melee Attack Backhand", inPlace: false, use: "Sword: backhand", also: ["standingmeleeattackbackhand", "meleeattackbackhand"] },
  { id: "spin", need: false, mixamo: "Standing Melee Attack 360 Low", inPlace: false, use: "Sword: low spinning sweep", also: ["standingmeleeattacklow", "meleeattacklow"] },
  { id: "lunge", need: false, mixamo: "Great Sword Slash", inPlace: false, use: "Sword: advancing combo (the combo takedown)", also: ["greatswordslash", "greatswordslashes"] },
  { id: "leap", need: false, mixamo: "Standing Melee Run Jump Attack", inPlace: false, use: "Sword: running leap at someone further off", also: ["standingmeleerunjumpattack", "meleerunjumpattack", "runjumpattack"] },
];
// The sword clips (all optional: with none, the player has no sword).
export const SWORD_CLIPS = ["guard", "slash", "chop", "backhand", "spin", "lunge", "leap"];

// The Gatekeeper (villain.js): models/villain.glb, made by the converter's
// Villain mode from her character (with the sword in her hand) and these clips.
export const VILLAIN_CLIPS = ["idle", "walk", "jog", "run", ...SWORD_CLIPS];

// The people in the street (crowd.js): each is models/<name>.glb, made by the
// converter's NPC mode. Add names here for more kinds of people.
export const NPCS = ["npc1", "npc2", "npc3"];
// ... and the clips they use. They need idle and walk; with both jog and run,
// the two are blended to match how fast someone is running.
export const NPC_CLIPS = ["idle", "walk", "jog", "run"];

// Which clip a file / animation name stands for ("Ch24@Fast Run (1).fbx" → "run"), or null.
// (digits are dropped: "Standing Melee Attack 360 Low" → "standingmeleeattacklow")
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
