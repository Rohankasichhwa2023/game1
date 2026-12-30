// rings.js — the two places you can go and fight for money: the Iron Corner's
// boxing (boxing.js) and the illegal fights at Cellar Nine (pit.js). They work
// the same way from outside, so main.js talks to this and it passes it on to
// whichever you're in (or at the door of).
import * as box from "./boxing.js";
import * as pit from "./pit.js";
import { PIT } from "./pitHall.js";

const now = () => (pit.inPit() ? pit : box);
export function initRings(hooks, busy) {
  box.initBoxing(hooks, busy);
  const c = box.boxingClub();
  pit.initPit(hooks, (x, z) => busy(x, z) || (c.door && Math.hypot(c.door.x - x, c.door.z - z) < 45));
}
// { door, name, loc, light, hello } of each; the one you're in or going into
const CLUB = { key: "boxing", get door() { return box.boxingClub().door; }, name: "Iron Corner", loc: "Iron Corner · Midtown", hello: "IRON CORNER<small>The ring is straight ahead: up the steps to fight whoever's next</small>" };
const CELLAR = { key: "pit", get door() { return PIT.door; }, name: "Cellar Nine", loc: "Cellar Nine · under Midtown", dark: true, hello: "CELLAR NINE<small>No names, no rules. Walk into the circle to fight whoever's next</small>" };
export const rings = [CLUB, CELLAR];
export const ringAt = () => (pit.inPit() ? CELLAR : CLUB);
export const boxingDoorPrompt = (p) => box.boxingDoorPrompt(p) || pit.boxingDoorPrompt(p);
export function boxingDoor(p) {
  const a = box.boxingDoor(p);
  if (a) return Object.assign(a, { ring: CLUB });
  const b = pit.boxingDoor(p);
  return b && Object.assign(b, { ring: CELLAR });
}
export const enterRing = (r) => (r === CELLAR ? pit : box).enterBoxing();
export const leaveRing = () => now().leaveBoxing();
export function boxingFrame(dt) { box.boxingFrame(dt); pit.pitFrame(dt); }
export const boxLive = () => box.boxLive() || pit.boxLive();
export const boxingPrompt = (p) => now().boxingPrompt(p);
export const boxingInteract = (p) => now().boxingInteract(p);
export const boxKey = (c, r) => now().boxKey(c, r);
export const boxButtons = (l, r) => now().boxButtons(l, r);
export const stepBoxing = (dt) => now().stepBoxing(dt);
export const updateBoxing = (dt, c) => now().updateBoxing(dt, c);
export const boxingAudio = () => now().boxingAudio();
export const boxingCrowd = () => now().boxingCrowd();
export const boxTimeScale = (dt) => now().boxTimeScale(dt);
export const boxPlayer = (dt) => now().boxPlayer(dt);
export const boxFist = () => now().boxFist();
export const boxCamera = (dt, t) => now().boxCamera(dt, t);
export const boxMode = () => now().boxMode();
export const boxTest = box.boxTest, pitTest = pit.pitTest;
