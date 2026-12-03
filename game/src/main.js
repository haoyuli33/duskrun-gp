// Boot and the one loop: input is read every frame, the world advances in fixed 1/60 s
// steps (several in a slow frame, none in a fast one), and the renderer paints what is
// there. The race moves between five screens: title, countdown lights, race, paused and
// results. ?autodrive=1 steers the player with the autopilot (for hands-free playtests).
//
// ?seed=N fixes the rival behaviour. ?shot=start|play|finish|overtake (with &seed=N)
// stages that scene instead of running the loop, paints it twice and sets
// window.__shotReady for a screenshot.

import { BEST_KEY, LAPS, LIGHTS, STEP } from './config.js';
import { createRandom } from './random.js';
import { createWorld, resetWorld, startRace, stepWorld, playerPosition, playerCar, EVENT_LAP, EVENT_FINISH, EVENT_BUMP } from './world.js';
import { createDriver, driveCar } from './ai.js';
import { ACTION_CONFIRM, ACTION_PAUSE, ACTION_MUTE, ACTION_RESTART, createInput } from './input.js';
import { createAudio } from './audio.js';
import { createRenderer, SCREEN_TITLE, SCREEN_COUNTDOWN, SCREEN_PLAY, SCREEN_PAUSED, SCREEN_RESULTS } from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const autodrive = params.get('autodrive') === '1';
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas);
const audio = createAudio();
/** The autopilot that steers the player in ?autodrive mode: created fresh with each race,
 *  because resetWorld replaces the car objects it would otherwise keep pointing at. */
let playerDriver = null;

function readBest() {
  try {
    const value = Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '', 10);
    return Number.isFinite(value) ? value : null;
  } catch {
    return null;
  }
}

function saveBest(ms) {
  try {
    window.localStorage.setItem(BEST_KEY, String(ms));
  } catch {
    // Storage can be off (private windows): the best time then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, world);
  let painted = 0;
  function paint() {
    const ui = {
      screen: scene.screen,
      position: playerPosition(world),
      bestMs: scene.bestMs ?? readBest(),
      newBest: scene.newBest || false,
      lightsOn: scene.lightsOn || 0,
      goFlash: 0,
    };
    renderer.draw(world, ui);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let bestMs = readBest();
  let newBest = false;
  let lights = 0;
  let lightTimer = 0;
  let goFlash = 0;
  let accumulator = 0;
  let last = performance.now();

  // Screen readers (and anyone watching the page's text) hear the screen changes and laps.
  function announce(message) {
    status.textContent = message;
  }

  function beginCountdown() {
    resetWorld(world);
    playerDriver = createDriver(world.cars[0], 1, 1, world.random);
    screen = SCREEN_COUNTDOWN;
    lights = 0;
    lightTimer = 0;
    goFlash = 0;
    newBest = false;
    accumulator = 0;
    announce('Lights out in a moment. Get ready.');
  }

  function endRace() {
    screen = SCREEN_RESULTS;
    const totalMs = Math.round(world.cars[0].totalTime * 1000);
    if (bestMs === null || totalMs < bestMs) {
      bestMs = totalMs;
      newBest = true;
      saveBest(totalMs);
    }
    audio.finish();
    announce(`Race complete. You finished ${playerPosition(world) === 1 ? 'first' : `in position ${playerPosition(world)}`}.`);
  }

  function handleActions() {
    const actions = input.takeActions();
    if (actions & ACTION_MUTE) {
      const muted = audio.toggleMute();
      announce(muted ? 'Sound off.' : 'Sound on.');
    }
    if (actions & ACTION_RESTART && screen !== SCREEN_TITLE) {
      beginCountdown();
      return;
    }
    if (actions & ACTION_CONFIRM) {
      audio.ensure();
      if (screen === SCREEN_TITLE || screen === SCREEN_RESULTS) beginCountdown();
      else if (screen === SCREEN_PAUSED) {
        screen = SCREEN_PLAY;
        announce('Racing.');
      }
    } else if (actions & ACTION_PAUSE) {
      if (screen === SCREEN_PLAY) {
        screen = SCREEN_PAUSED;
        announce('Paused.');
      } else if (screen === SCREEN_PAUSED) {
        screen = SCREEN_PLAY;
        announce('Racing.');
      }
    }
  }

  function step() {
    if (screen === SCREEN_COUNTDOWN) {
      lightTimer += STEP;
      const want = Math.min(LIGHTS.count, Math.floor(lightTimer / LIGHTS.step) + 1);
      if (want > lights) {
        lights = want;
        audio.light();
      }
      if (lightTimer >= LIGHTS.count * LIGHTS.step + 0.35) {
        startRace(world);
        screen = SCREEN_PLAY;
        goFlash = 1.2;
        audio.go();
        announce('Go! Three laps.');
      }
      return;
    }
    if (screen !== SCREEN_PLAY) return;
    const drive = autodrive ? driveCar(playerDriver, 1) : input.drive();
    const events = stepWorld(world, drive, STEP);
    const player = playerCar(world);
    audio.engine(player.speed, drive.throttle, true);
    audio.skid(player.skidding);
    if (events & EVENT_LAP) {
      audio.lap();
      announce(`Lap ${Math.min(player.lap, LAPS)} of ${LAPS}.`);
    }
    if (events & EVENT_BUMP) audio.bump();
    if (events & EVENT_FINISH) announce('Finished! Waiting for the other cars.');
    if (world.finished) endRace();
  }

  function frame(now) {
    requestAnimationFrame(frame);
    const dtMs = now - last;
    last = now;
    accumulator += Math.min(dtMs / 1000, MAX_FRAME);
    handleActions();
    if (screen === SCREEN_COUNTDOWN || screen === SCREEN_PLAY) {
      while (accumulator >= STEP && (screen === SCREEN_COUNTDOWN || screen === SCREEN_PLAY)) {
        step();
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
      audio.engine(0, 0, false);
      audio.skid(false);
    }
    goFlash = Math.max(0, goFlash - dtMs / 1000);
    // Playtest hook: the live race state, for automated checks in a real browser.
    const player = playerCar(world);
    window.__race = {
      screen,
      lap: player.lap,
      speed: Math.abs(player.speed),
      heading: player.heading,
      position: playerPosition(world),
      time: world.time,
      finished: world.finished,
    };
    renderer.draw(world, {
      screen,
      position: playerPosition(world),
      bestMs,
      newBest,
      lightsOn: lights,
      goFlash,
    });
  }

  // Leaving the tab pauses a running race rather than letting rivals drive off unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  announce('Duskrun GP. Press Space or click to race.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
