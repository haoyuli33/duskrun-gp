// The rival driver — and the autopilot behind the screenshot scenes and the ?autodrive
// playtest. It looks ahead along the centreline, steers for a point out in front, and
// brakes early for corners: the tighter the bend ahead, the slower it wants to go.

import { TRACK, maxCurveAhead, lateralOffset } from './track.js';

/** A driver for one car: `pace` scales its top speed, `skill` how cleanly it takes corners. */
export function createDriver(car, pace, skill, random) {
  return { car, pace, skill, random, wobble: 0 };
}

/** The drive command { throttle, steer } for this step. */
export function driveCar(driver, racePace = 1) {
  const { car } = driver;
  const speed = Math.abs(car.speed);
  // Look further ahead the faster the car goes, and aim a touch inside the racing line.
  const look = Math.round(26 + speed * 0.16);
  const target = TRACK.samples[(car.sample + look) % TRACK.count];
  const dx = target.x - car.x;
  const dy = target.y - car.y;
  const want = Math.atan2(dy, dx);
  let diff = want - car.heading;
  diff = Math.atan2(Math.sin(diff), Math.cos(diff));

  // Corner speed: a hairpin wants a crawl, a kink wants a lift, a straight wants
  // everything. Physics sets it: v^2 = lateral grip / curvature, and v = turn rate /
  // curvature, so the slower of the two wins; the margin keeps the car off the wall.
  const curve = maxCurveAhead(car.sample, 150 + speed * 0.5);
  const cornerSpeed = Math.min(Math.sqrt(850 / Math.max(curve, 0.0004)), 2.6 / Math.max(curve, 0.0004));
  const wantSpeed = Math.min(car.topSpeed * driver.pace * racePace, Math.max(95, cornerSpeed));
  const throttle = speed < wantSpeed ? 1 : speed > wantSpeed + 25 ? -0.9 : 0.2;

  // A little human wobble, seeded so a scene always plays the same way.
  driver.wobble += (driver.random() - 0.5) * 0.06;
  driver.wobble *= 0.94;
  // Pure pursuit alone only aims at a far point, so a car pushed off the line creeps
  // along the wall: pull it back toward the centreline in proportion to how far off it is.
  const off = lateralOffset(car.x, car.y, car.sample);
  const steer = Math.max(-1, Math.min(1, diff * 2.4 - off * 0.035 + driver.wobble * driver.skill));
  return { throttle, steer };
}

/** Rubber-banding: rivals a long way behind the leader get a nudge, ones far ahead ease off. */
export function paceFor(gapToLeader, gapToLast) {
  if (gapToLeader > 500) return 1.06;
  if (gapToLeader < -500) return 0.94;
  if (gapToLast > 600) return 0.97;
  return 1;
}
