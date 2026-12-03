// One racing car: arcade physics with a forward speed, a sideways slide that grip bleeds
// away, grass that slows it down, and walls that push it back. The same step drives the
// player and the rivals; only the controls differ.

import { CAR, TRACK_HALF, OFFROAD_MARGIN } from './config.js';
import { TRACK, nearestSample, lateralOffset } from './track.js';

/** A fresh car at the grid slot: `sample` is its place along the centreline, `side` its offset. */
export function createCar(spec, sample, side) {
  const s = TRACK.samples[sample];
  const x = s.x + -s.ny * side;
  const y = s.y + s.nx * side;
  return {
    name: spec.name,
    color: spec.color,
    dark: spec.dark,
    topSpeed: spec.topSpeed,
    corner: spec.corner,
    x,
    y,
    heading: Math.atan2(s.ny, s.nx),
    /** Forward speed (negative while reversing) and sideways slide, units per second. */
    speed: 0,
    slide: 0,
    steer: 0,
    sample,
    /** Distance covered along the loop, signed; laps come from this in world.js. */
    travelled: 0,
    offroad: false,
    skidding: false,
    scraping: 0,
    /** True while the car is touching a wall (so the bump is charged only once). */
    touching: false,
    /** Distance to the finish for the results screen, updated by the world. */
    lap: 1,
  };
}

/**
 * Advance one car by `dt` seconds. `drive` is { throttle: -1..1, steer: -1..1 } where a
 * positive throttle accelerates and a negative one brakes, then reverses. Returns true when
 * the car scraped a wall this step.
 */
export function stepCar(car, drive, dt) {
  const s = TRACK.samples[car.sample];
  const off = lateralOffset(car.x, car.y, car.sample);
  car.offroad = Math.abs(off) > TRACK_HALF + OFFROAD_MARGIN;

  const grip = car.offroad ? CAR.gripGrass : CAR.gripRoad;
  const top = car.topSpeed * (car.offroad ? CAR.grassSpeedFactor : 1);
  const accel = CAR.accel * (car.offroad ? CAR.grassAccelFactor : 1);

  // Steering: full lock only at low speed; at a flat-out straight the wheel barely moves.
  const speedFactor = Math.min(1, Math.abs(car.speed) / 140);
  const steerTarget = drive.steer * (1 - 0.55 * Math.min(1, Math.abs(car.speed) / top));
  car.steer += (steerTarget - car.steer) * Math.min(1, dt * 10);
  const turn = car.steer * CAR.steerRate * car.corner * speedFactor * Math.sign(car.speed || 1);
  car.heading += turn * dt;

  // Forward speed: throttle, brake, reverse, drag, and the grass cap.
  if (drive.throttle > 0) {
    car.speed += accel * drive.throttle * dt;
  } else if (drive.throttle < 0) {
    if (car.speed > 5) car.speed += CAR.brake * drive.throttle * dt;
    else car.speed += CAR.reverseAccel * drive.throttle * dt;
  }
  car.speed -= car.speed * 0.22 * dt;
  if (car.speed > top) car.speed = top;
  if (car.speed < -CAR.topReverse) car.speed = -CAR.topReverse;

  // The sideways slide: steering at speed throws the tail out, grip pulls it back in.
  car.slide += -turn * car.speed * 0.55 * dt;
  car.slide *= Math.exp(-grip * dt);
  car.skidding = Math.abs(car.slide) > 55 && Math.abs(car.speed) > 180;

  const fx = Math.cos(car.heading);
  const fy = Math.sin(car.heading);
  const lx = -fy;
  const ly = fx;
  car.x += (fx * car.speed + lx * car.slide) * dt;
  car.y += (fy * car.speed + ly * car.slide) * dt;

  // Walls: the track edge pushes the car back and keeps some of its speed.
  car.sample = nearestSample(car.x, car.y, car.sample);
  const ns = TRACK.samples[car.sample];
  const offAfter = lateralOffset(car.x, car.y, car.sample);
  const limit = TRACK_HALF - CAR.halfWidth;
  let scraped = false;
  if (Math.abs(offAfter) > limit) {
    const push = Math.abs(offAfter) - limit;
    const sign = Math.sign(offAfter);
    // Push back toward the centreline: opposite the side the car is on.
    car.x += ns.ny * sign * push;
    car.y += -ns.nx * sign * push;
    // Take the into-the-wall part out of the velocity and keep the along-track part,
    // so a car slides along the wall instead of grinding to a halt against it.
    const vx = fx * car.speed + lx * car.slide;
    const vy = fy * car.speed + ly * car.slide;
    const outward = (vx * -ns.ny + vy * ns.nx) * sign;
    if (outward > 0) {
      const v2x = vx + ns.ny * sign * outward;
      const v2y = vy - ns.nx * sign * outward;
      car.speed = v2x * fx + v2y * fy;
      car.slide = v2x * lx + v2y * ly;
      // The bump is charged once, on first contact, not every step of the slide.
      if (!car.touching && outward > 60) {
        car.speed *= 0.88;
        scraped = true;
      }
    }
    car.touching = true;
  } else {
    car.touching = false;
  }
  car.scraping = scraped ? 0.25 : Math.max(0, car.scraping - dt);

  // Progress along the loop, from the sample index moving forward or back.
  const prev = s;
  let delta = TRACK.samples[car.sample].dist - prev.dist;
  const half = TRACK.length / 2;
  if (delta > half) delta -= TRACK.length;
  if (delta < -half) delta += TRACK.length;
  car.travelled += delta;
  return scraped;
}
