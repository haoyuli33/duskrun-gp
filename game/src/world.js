// The race itself: the grid, the laps, the positions, the clock and the car-to-car bumps.
// The world owns no input and no drawing; the loop feeds it drive commands and reads back
// events (scrape, lap, finish) to announce and to play sounds for.

import { LAPS, RACERS, STEP } from './config.js';
import { TRACK } from './track.js';
import { createCar, stepCar } from './car.js';
import { createDriver, driveCar, paceFor } from './ai.js';

export const EVENT_SCRAPE = 1;
export const EVENT_LAP = 2;
export const EVENT_FINISH = 4;
export const EVENT_BUMP = 8;

/** Grid slots: samples behind the start line, alternating sides of the road. */
const GRID = [
  { back: 26, side: -13 },
  { back: 52, side: 13 },
  { back: 78, side: -13 },
];

export function createWorld(random) {
  const world = {
    cars: [],
    drivers: [],
    /** Seconds since the green light; -1 while the lights are still up. */
    time: -1,
    /** True once every car has finished or the race is over for the player. */
    finished: false,
    /** Best lap of the player, in seconds; null until a lap is done. */
    bestLap: null,
    results: null,
    random,
  };
  resetWorld(world);
  return world;
}

export function resetWorld(world) {
  world.cars = RACERS.map((spec, i) => {
    const slot = GRID[i];
    const sample = (TRACK.count - slot.back + TRACK.count) % TRACK.count;
    const car = createCar(spec, sample, slot.side);
    // Travelled is zero at the start line, negative on the grid behind it, so a lap is
    // exactly one loop and the finish is exactly on the line.
    car.travelled = TRACK.samples[sample].dist - TRACK.length;
    return car;
  });
  world.drivers = world.cars.map((car, i) => {
    const pace = i === 0 ? 1 : i === 1 ? 0.985 : 0.955;
    const skill = i === 0 ? 1 : i === 1 ? 0.9 : 0.8;
    return createDriver(car, pace, skill, world.random);
  });
  world.time = -1;
  world.finished = false;
  world.bestLap = null;
  world.results = null;
  for (const car of world.cars) {
    car.lap = 1;
    car.travelled = 0;
    car.lapStart = 0;
    car.lastLap = null;
    car.bestLap = null;
    car.totalTime = null;
    car.done = false;
  }
}

/** Positions, best first: by laps done, then distance along the current lap. */
export function standings(world) {
  return [...world.cars].sort((a, b) => {
    const la = a.done ? 1000 : a.lap;
    const lb = b.done ? 1000 : b.lap;
    if (la !== lb) return lb - la;
    const ta = a.done ? -a.totalTime : a.travelled;
    const tb = b.done ? -b.totalTime : b.travelled;
    return tb - ta;
  });
}

export function playerCar(world) {
  return world.cars[0];
}

export function playerPosition(world) {
  return standings(world).indexOf(world.cars[0]) + 1;
}

/** One fixed step. `playerDrive` is the player's { throttle, steer }; rivals drive themselves. */
export function stepWorld(world, playerDrive, dt = STEP) {
  let events = 0;
  const order = standings(world);
  const leader = order[0];
  const last = order[order.length - 1];

  for (let i = 0; i < world.cars.length; i += 1) {
    const car = world.cars[i];
    if (car.done) {
      // A finished car cruises on so the others can still pass it.
      stepCar(car, driveCar(world.drivers[i], 0.4), dt);
      continue;
    }
    let drive;
    if (i === 0) drive = playerDrive;
    else {
      const gapLeader = leader.travelled - car.travelled + (leader.lap - car.lap) * TRACK.length;
      const gapLast = car.travelled - last.travelled + (car.lap - last.lap) * TRACK.length;
      drive = driveCar(world.drivers[i], paceFor(gapLeader, gapLast));
    }
    if (stepCar(car, drive, dt) && i === 0) events |= EVENT_SCRAPE;
    // Lap counting: a full loop of travel past the start line is a lap. Travelled is
    // negative behind the line, so lap 1 holds until the first full loop is done.
    const lap = car.travelled < 0 ? 1 : Math.floor(car.travelled / TRACK.length) + 1;
    if (lap > car.lap) {
      const lapTime = world.time - car.lapStart;
      car.lastLap = lapTime;
      if (car.bestLap === null || lapTime < car.bestLap) car.bestLap = lapTime;
      if (i === 0) {
        if (world.bestLap === null || lapTime < world.bestLap) world.bestLap = lapTime;
        events |= EVENT_LAP;
      }
      car.lap = lap;
      car.lapStart = world.time;
      if (lap > LAPS) {
        car.done = true;
        car.totalTime = world.time;
        if (i === 0) events |= EVENT_FINISH;
      }
    }
  }

  // Car-to-car bumps: overlapping bodies push apart and trade a little speed.
  for (let i = 0; i < world.cars.length; i += 1) {
    for (let j = i + 1; j < world.cars.length; j += 1) {
      const a = world.cars[i];
      const b = world.cars[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.hypot(dx, dy);
      const min = 30;
      if (d > 0.01 && d < min) {
        const push = (min - d) / 2;
        const nx = dx / d;
        const ny = dy / d;
        a.x -= nx * push;
        a.y -= ny * push;
        b.x += nx * push;
        b.y += ny * push;
        const avg = (a.speed + b.speed) / 2;
        a.speed = avg;
        b.speed = avg;
        if (i === 0 || j === 0) events |= EVENT_BUMP;
      }
    }
  }

  if (world.time >= 0) world.time += dt;
  if (world.cars.every((car) => car.done)) {
    world.finished = true;
    if (!world.results) world.results = standings(world);
  }
  return events;
}

/** Start the clock at the green light. */
export function startRace(world) {
  world.time = 0;
  for (const car of world.cars) car.lapStart = 0;
}
