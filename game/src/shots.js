// The screenshot scenes behind ?shot=start|play|finish|overtake. Each one plays the real
// rules forward from a fresh world for a fixed amount of time, steered by the same driver
// that races the rivals, so the frame is what a real race looks like and the same seed
// always gives the same frame.

import { STEP } from './config.js';
import { resetWorld, startRace, stepWorld } from './world.js';
import { createDriver, driveCar } from './ai.js';
import { SCREEN_COUNTDOWN, SCREEN_PLAY, SCREEN_RESULTS } from './render.js';

/** Run the world forward `seconds` with every car driven by its autopilot. */
function autopilotRace(world, seconds) {
  const driver = createDriver(world.cars[0], 1, 1, world.random);
  const steps = Math.round(seconds / STEP);
  for (let i = 0; i < steps; i += 1) {
    stepWorld(world, driveCar(driver, 1), STEP);
    if (world.finished) break;
  }
}

/**
 * Set `world` to the named scene and return the screen to draw over it. The world clock
 * starts at the green light for the racing scenes, so the HUD shows a live race.
 */
export function stageShot(name, world) {
  resetWorld(world);
  startRace(world);
  if (name === 'start') {
    // The grid under the lights, before the green: the world has not moved yet.
    world.time = -1;
    return { screen: SCREEN_COUNTDOWN, lightsOn: 3, bestMs: null, newBest: false };
  }
  if (name === 'finish') {
    // A full three-lap race, autopilot against the rivals, until every car is home.
    autopilotRace(world, 400);
    return { screen: SCREEN_RESULTS, bestMs: null, newBest: false };
  }
  if (name === 'overtake') {
    // Mid-race on the main straight: the player drafted behind a rival, then pulls out.
    autopilotRace(world, 9);
    return { screen: SCREEN_PLAY, bestMs: null, newBest: false };
  }
  // play (the cover): lap 2, the field bunched through the S-curves.
  autopilotRace(world, 12);
  return { screen: SCREEN_PLAY, bestMs: null, newBest: false };
}
