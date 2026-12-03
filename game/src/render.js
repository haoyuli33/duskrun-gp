// Everything the player sees: the dusk circuit, the cars, the skid marks, the sparks, and
// the screens (title, countdown lights, race HUD, paused, results). The renderer owns the
// canvas scaling — one fixed 1280x720 logical field, letterboxed to the window — and the
// screen shake, the speed lines and the skid-mark trail.

import { FIELD, LAPS, PALETTE, FONT, TRACK_HALF } from './config.js';
import { TRACK, lateralOffset } from './track.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_COUNTDOWN = 'countdown';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_RESULTS = 'results';

const KMH = 0.36;
const ORDINAL = ['1st', '2nd', '3rd'];

/** Deterministic decoration, placed once from the track shape: trees, tyre stacks, stands. */
function placeDecorations() {
  const trees = [];
  const tyres = [];
  let seed = 1234567;
  const rnd = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 46; i += 1) {
    const x = 30 + rnd() * (FIELD.width - 60);
    const y = 30 + rnd() * (FIELD.height - 60);
    const sample = nearestSampleOf(x, y);
    if (Math.abs(lateralOffset(x, y, sample)) < TRACK_HALF + 42) continue;
    if (y < 60 && x > 90 && x < 1190) continue; // keep the start straight clear
    trees.push({ x, y, r: 9 + rnd() * 9 });
  }
  // Tyre stacks guard the outside of the hairpin.
  for (const [x, y] of [[1128, 330], [1148, 380], [1120, 470], [1020, 545], [940, 560]]) tyres.push({ x, y });
  return { trees, tyres };
}

/** Nearest sample by brute force (decorations are placed once, at boot). */
function nearestSampleOf(x, y) {
  let best = 0;
  let bestD = Infinity;
  for (let i = 0; i < TRACK.count; i += 1) {
    const dx = TRACK.samples[i].x - x;
    const dy = TRACK.samples[i].y - y;
    const d = dx * dx + dy * dy;
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  return best;
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const decor = placeDecorations();
  let shake = 0;
  const skids = [];
  let scale = 1;
  let offsetX = 0;
  let offsetY = 0;

  function resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    scale = Math.min(canvas.width / FIELD.width, canvas.height / FIELD.height);
    offsetX = (canvas.width - FIELD.width * scale) / 2;
    offsetY = (canvas.height - FIELD.height * scale) / 2;
  }
  window.addEventListener('resize', resize);
  resize();

  function fmtTime(seconds) {
    if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) return '--:--.---';
    const m = Math.floor(seconds / 60);
    const s = Math.floor(seconds % 60);
    const ms = Math.floor((seconds % 1) * 1000);
    return `${m}:${String(s).padStart(2, '0')}.${String(ms).padStart(3, '0')}`;
  }

  function drawGround() {
    const g = ctx.createLinearGradient(0, 0, FIELD.width, FIELD.height);
    g.addColorStop(0, '#2c4630');
    g.addColorStop(0.5, PALETTE.ground);
    g.addColorStop(1, '#243626');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    // Warm dusk patches in the infield.
    ctx.fillStyle = PALETTE.groundWarm;
    ctx.globalAlpha = 0.25;
    ctx.beginPath();
    ctx.ellipse(640, 360, 260, 150, 0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(300, 620, 180, 80, -0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  function drawTrack() {
    const pts = TRACK.samples;
    const n = TRACK.count;
    // Asphalt ribbon.
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.beginPath();
    pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.closePath();
    ctx.strokeStyle = PALETTE.asphalt;
    ctx.lineWidth = TRACK_HALF * 2;
    ctx.stroke();
    // Edge lines.
    ctx.strokeStyle = PALETTE.asphaltEdge;
    ctx.lineWidth = 2.5;
    ctx.globalAlpha = 0.85;
    ctx.stroke();
    ctx.globalAlpha = 1;
    // Red-and-white curbs on the corners: short dashes just outside the edge.
    for (let i = 0; i < n; i += 6) {
      const p = pts[i];
      if (p.curve < 0.004) continue;
      const side = p.curve > 0 ? 1 : -1;
      const nx = -p.ny * side;
      const ny = p.nx * side;
      ctx.fillStyle = (Math.floor(i / 6) % 2 === 0) ? PALETTE.curbA : PALETTE.curbB;
      ctx.beginPath();
      ctx.arc(p.x + nx * (TRACK_HALF + 4), p.y + ny * (TRACK_HALF + 4), 4.5, 0, Math.PI * 2);
      ctx.fill();
    }
    // Centre dashes.
    ctx.strokeStyle = 'rgba(232, 228, 216, 0.35)';
    ctx.lineWidth = 2;
    ctx.setLineDash([18, 26]);
    ctx.beginPath();
    pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.closePath();
    ctx.stroke();
    ctx.setLineDash([]);
    // Start/finish chequers across the road at sample 0.
    const s0 = pts[0];
    const px = -s0.ny;
    const py = s0.nx;
    for (let row = -1; row <= 1; row += 1) {
      for (let col = 0; col < 8; col += 1) {
        const along = row * 8;
        const across = (col - 4) * 8;
        ctx.fillStyle = (row + col) % 2 === 0 ? '#111' : '#f2efe6';
        ctx.fillRect(s0.x + s0.nx * along + px * across - 4, s0.y + s0.ny * along + py * across - 4, 8, 8);
      }
    }
  }

  function drawDecor() {
    for (const t of decor.trees) {
      ctx.fillStyle = PALETTE.tree;
      ctx.beginPath();
      ctx.arc(t.x + 2, t.y + 3, t.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = PALETTE.treeTop;
      ctx.beginPath();
      ctx.arc(t.x, t.y, t.r, 0, Math.PI * 2);
      ctx.fill();
    }
    for (const t of decor.tyres) {
      ctx.fillStyle = PALETTE.tyre;
      ctx.beginPath();
      ctx.arc(t.x, t.y, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#3a3d46';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(t.x, t.y, 5, 0, Math.PI * 2);
      ctx.stroke();
    }
    // Grandstand along the start straight, clear of the HUD panels.
    ctx.fillStyle = PALETTE.stand;
    ctx.fillRect(700, 28, 320, 34);
    ctx.fillStyle = '#6b5a48';
    for (let i = 0; i < 8; i += 1) ctx.fillRect(712 + i * 38, 36, 26, 8);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `700 13px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText('DUSKRUN GRANDSTAND', 860, 56);
  }

  function drawSkids() {
    ctx.lineCap = 'round';
    for (const mark of skids) {
      ctx.strokeStyle = `rgba(12, 12, 14, ${mark.alpha * 0.55})`;
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(mark.x1, mark.y1);
      ctx.lineTo(mark.x2, mark.y2);
      ctx.stroke();
    }
  }

  function drawCar(car) {
    const fx = Math.cos(car.heading);
    const fy = Math.sin(car.heading);
    const lx = -fy;
    const ly = fx;
    // Shadow.
    ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
    ctx.beginPath();
    ctx.ellipse(car.x + 3, car.y + 4, 17, 10, car.heading, 0, Math.PI * 2);
    ctx.fill();
    // Wheels (front pair steers a little with the car).
    ctx.fillStyle = '#0c0d10';
    for (const [along, side, steer] of [[9, -1, car.steer * 0.4], [9, 1, car.steer * 0.4], [-9, -1, 0], [-9, 1, 0]]) {
      const wx = car.x + fx * along + lx * side * 9;
      const wy = car.y + fy * along + ly * side * 9;
      ctx.save();
      ctx.translate(wx, wy);
      ctx.rotate(car.heading + steer);
      ctx.fillRect(-4.5, -2.5, 9, 5);
      ctx.restore();
    }
    // Body.
    ctx.save();
    ctx.translate(car.x, car.y);
    ctx.rotate(car.heading);
    ctx.fillStyle = car.dark;
    ctx.beginPath();
    ctx.roundRect(-15, -8, 30, 16, 5);
    ctx.fill();
    ctx.fillStyle = car.color;
    ctx.beginPath();
    ctx.roundRect(-15, -8, 30, 16, 5);
    ctx.fill();
    // Nose stripe and cockpit.
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fillRect(6, -2, 8, 4);
    ctx.fillStyle = '#10131a';
    ctx.beginPath();
    ctx.roundRect(-4, -5.5, 10, 11, 4);
    ctx.fill();
    ctx.fillStyle = 'rgba(140, 200, 255, 0.7)';
    ctx.beginPath();
    ctx.roundRect(-2, -4, 6, 8, 3);
    ctx.fill();
    // Rear wing.
    ctx.fillStyle = car.dark;
    ctx.fillRect(-16, -9, 3.5, 18);
    ctx.restore();
    // Scrape sparks.
    if (car.scraping > 0) {
      ctx.fillStyle = '#ffd76a';
      for (let i = 0; i < 6; i += 1) {
        const a = Math.random() * Math.PI * 2;
        const r = 4 + Math.random() * 12;
        ctx.beginPath();
        ctx.arc(car.x + Math.cos(a) * r, car.y + Math.sin(a) * r, 1.6, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  function drawSpeedLines(car) {
    const speed = Math.abs(car.speed);
    if (speed < 250) return;
    const strength = Math.min(1, (speed - 250) / 90);
    ctx.strokeStyle = `rgba(255, 244, 214, ${0.35 * strength})`;
    ctx.lineWidth = 2;
    const cx = FIELD.width / 2;
    const cy = FIELD.height / 2;
    for (let i = 0; i < 14; i += 1) {
      const a = (i / 14) * Math.PI * 2 + car.heading * 0.2;
      const r1 = 300 + ((i * 53) % 90);
      const r2 = r1 + 26 + speed * 0.05;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
      ctx.lineTo(cx + Math.cos(a) * r2, cy + Math.sin(a) * r2);
      ctx.stroke();
    }
  }

  function drawMinimap(cars) {
    const w = 190;
    const h = 108;
    const x0 = FIELD.width - w - 16;
    const y0 = FIELD.height - h - 16;
    ctx.fillStyle = 'rgba(16, 19, 26, 0.78)';
    ctx.beginPath();
    ctx.roundRect(x0 - 8, y0 - 8, w + 16, h + 16, 10);
    ctx.fill();
    const sx = w / FIELD.width;
    const sy = h / FIELD.height;
    ctx.strokeStyle = '#8b93a3';
    ctx.lineWidth = 3;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    TRACK.samples.forEach((p, i) => {
      const px = x0 + p.x * sx;
      const py = y0 + p.y * sy;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.closePath();
    ctx.stroke();
    for (const car of cars) {
      ctx.fillStyle = car.color;
      ctx.beginPath();
      ctx.arc(x0 + car.x * sx, y0 + car.y * sy, car === cars[0] ? 5 : 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#10131a';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  }

  function panel(x, y, w, h) {
    ctx.fillStyle = 'rgba(16, 19, 26, 0.78)';
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 10);
    ctx.fill();
  }

  function drawHUD(state, ui) {
    const player = state.cars[0];
    // Lap.
    panel(16, 14, 168, 64);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `700 13px ${FONT}`;
    ctx.textAlign = 'left';
    ctx.fillText('LAP', 30, 36);
    ctx.fillStyle = PALETTE.text;
    ctx.font = `800 30px ${FONT}`;
    ctx.fillText(`${Math.min(player.lap, LAPS)}/${LAPS}`, 30, 66);
    // Position.
    panel(196, 14, 120, 64);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `700 13px ${FONT}`;
    ctx.fillText('POSITION', 210, 36);
    ctx.fillStyle = ui.position === 1 ? PALETTE.gold : PALETTE.text;
    ctx.font = `800 30px ${FONT}`;
    ctx.fillText(ORDINAL[ui.position - 1] || `${ui.position}th`, 210, 66);
    // Race clock.
    panel(328, 14, 168, 64);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `700 13px ${FONT}`;
    ctx.fillText('TIME', 342, 36);
    ctx.fillStyle = PALETTE.text;
    ctx.font = `800 26px ${FONT}`;
    ctx.fillText(fmtTime(Math.max(0, state.time)), 342, 64);
    // Speed.
    panel(FIELD.width - 188, 14, 172, 64);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `700 13px ${FONT}`;
    ctx.textAlign = 'right';
    ctx.fillText('SPEED', FIELD.width - 30, 36);
    ctx.fillStyle = PALETTE.text;
    ctx.font = `800 30px ${FONT}`;
    ctx.fillText(`${Math.round(Math.abs(player.speed) * KMH)}`, FIELD.width - 78, 66);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `700 15px ${FONT}`;
    ctx.fillText('km/h', FIELD.width - 30, 66);
    ctx.textAlign = 'left';
    // Best lap.
    if (state.bestLap !== null) {
      ctx.fillStyle = PALETTE.muted;
      ctx.font = `700 13px ${FONT}`;
      ctx.fillText(`BEST LAP  ${fmtTime(state.bestLap)}`, 30, 100);
    }
    if (ui.bestMs !== null && ui.bestMs !== undefined) {
      ctx.fillStyle = PALETTE.muted;
      ctx.font = `700 13px ${FONT}`;
      ctx.fillText(`BEST RACE  ${fmtTime(ui.bestMs / 1000)}`, 30, 118);
    }
    // Off-road warning.
    if (player.offroad && ui.screen === SCREEN_PLAY) {
      ctx.fillStyle = PALETTE.red;
      ctx.font = `800 20px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.fillText('OFF TRACK — SLOWING DOWN', FIELD.width / 2, FIELD.height - 24);
      ctx.textAlign = 'left';
    }
  }

  function drawLights(lightsOn) {
    const cy = 120;
    const gap = 64;
    const x0 = FIELD.width / 2 - gap;
    panel(FIELD.width / 2 - 130, cy - 42, 260, 84);
    for (let i = 0; i < 3; i += 1) {
      const lit = i < lightsOn;
      ctx.fillStyle = lit ? '#ff3b30' : '#3a1512';
      ctx.beginPath();
      ctx.arc(x0 + i * gap, cy, 24, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#10131a';
      ctx.lineWidth = 3;
      ctx.stroke();
      if (lit) {
        ctx.fillStyle = 'rgba(255, 80, 60, 0.35)';
        ctx.beginPath();
        ctx.arc(x0 + i * gap, cy, 30, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  function overlay(alpha) {
    ctx.fillStyle = `rgba(10, 12, 18, ${alpha})`;
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
  }

  function drawTitle(ui) {
    overlay(0.45);
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.gold;
    ctx.font = `900 84px ${FONT}`;
    ctx.fillText('DUSKRUN GP', FIELD.width / 2, 250);
    ctx.fillStyle = PALETTE.text;
    ctx.font = `700 26px ${FONT}`;
    ctx.fillText('Three laps. Two rivals. One sunset circuit.', FIELD.width / 2, 296);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `600 18px ${FONT}`;
    ctx.fillText('Arrows / WASD to drive  ·  hold the mouse to drive with the pointer', FIELD.width / 2, 336);
    ctx.fillText('Brake early for the hairpin  ·  P pause  ·  M mute  ·  R restart', FIELD.width / 2, 364);
    ctx.fillStyle = PALETTE.text;
    ctx.font = `800 24px ${FONT}`;
    ctx.fillText('Press SPACE or click to race', FIELD.width / 2, 440);
    if (ui.bestMs !== null && ui.bestMs !== undefined) {
      ctx.fillStyle = PALETTE.gold;
      ctx.font = `700 20px ${FONT}`;
      ctx.fillText(`Best race: ${fmtTime(ui.bestMs / 1000)}`, FIELD.width / 2, 486);
    }
    ctx.textAlign = 'left';
  }

  function drawPaused() {
    overlay(0.55);
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.text;
    ctx.font = `900 56px ${FONT}`;
    ctx.fillText('PAUSED', FIELD.width / 2, 330);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `600 20px ${FONT}`;
    ctx.fillText('Press P or click to keep racing  ·  R to restart', FIELD.width / 2, 380);
    ctx.textAlign = 'left';
  }

  function drawResults(state, ui) {
    overlay(0.62);
    const results = state.results || [];
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.gold;
    ctx.font = `900 54px ${FONT}`;
    ctx.fillText('RACE COMPLETE', FIELD.width / 2, 150);
    const playerWon = results[0] === state.cars[0];
    ctx.fillStyle = playerWon ? PALETTE.green : PALETTE.text;
    ctx.font = `800 26px ${FONT}`;
    ctx.fillText(playerWon ? 'You win the Duskrun Grand Prix!' : `${results[0] ? results[0].name : 'Vex'} takes the win — rematch?`, FIELD.width / 2, 196);
    // Results table.
    const x0 = FIELD.width / 2 - 300;
    const y0 = 250;
    panel(x0, y0, 600, 40 + results.length * 44);
    ctx.font = `700 15px ${FONT}`;
    ctx.fillStyle = PALETTE.muted;
    ctx.fillText('POS', x0 + 28, y0 + 26);
    ctx.fillText('DRIVER', x0 + 110, y0 + 26);
    ctx.fillText('BEST LAP', x0 + 330, y0 + 26);
    ctx.fillText('TOTAL', x0 + 480, y0 + 26);
    results.forEach((car, i) => {
      const y = y0 + 40 + i * 44 + 26;
      ctx.fillStyle = car.color;
      ctx.beginPath();
      ctx.arc(x0 + 32, y - 6, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = PALETTE.text;
      ctx.font = `800 20px ${FONT}`;
      ctx.textAlign = 'left';
      ctx.fillText(`${i + 1}`, x0 + 52, y);
      ctx.fillText(car.name, x0 + 110, y);
      ctx.fillText(fmtTime(car.bestLap), x0 + 330, y);
      ctx.fillText(fmtTime(car.totalTime), x0 + 480, y);
    });
    if (ui.newBest) {
      ctx.fillStyle = PALETTE.gold;
      ctx.font = `800 24px ${FONT}`;
      ctx.fillText('NEW BEST RACE TIME!', FIELD.width / 2, y0 + 96 + results.length * 44);
    }
    ctx.fillStyle = PALETTE.text;
    ctx.font = `800 22px ${FONT}`;
    ctx.fillText('Press R or click to race again', FIELD.width / 2, y0 + 140 + results.length * 44);
    ctx.textAlign = 'left';
  }

  return {
    /** Paint one frame. `ui` carries the screen and the HUD extras the world does not own. */
    draw(state, ui) {
      // Skid trail: record the rear wheels while a car slides, then fade old marks.
      for (const car of state.cars) {
        if (car.skidding) {
          const fx = Math.cos(car.heading);
          const fy = Math.sin(car.heading);
          const bx = car.x - fx * 10;
          const by = car.y - fy * 10;
          skids.push({ x1: bx - fy * 7, y1: by + fx * 7, x2: bx - fy * 7 - fx * car.slide * 0.02, y2: by + fx * 7 - fy * car.slide * 0.02, alpha: 1 });
          skids.push({ x1: bx + fy * 7, y1: by - fx * 7, x2: bx + fy * 7 - fx * car.slide * 0.02, y2: by - fx * 7 - fy * car.slide * 0.02, alpha: 1 });
          if (skids.length > 500) skids.splice(0, skids.length - 500);
        }
      }
      for (const mark of skids) mark.alpha *= 0.998;
      if (state.cars[0].scraping > 0) shake = 7;
      shake *= 0.86;

      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = '#10131a';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      const sx = (Math.random() - 0.5) * shake;
      const sy = (Math.random() - 0.5) * shake;
      ctx.setTransform(scale, 0, 0, scale, offsetX + sx * scale, offsetY + sy * scale);
      drawGround();
      drawTrack();
      drawDecor();
      drawSkids();
      // Slower cars first so the leader paints on top at the start line.
      const order = [...state.cars].sort((a, b) => a.travelled - b.travelled);
      for (const car of order) drawCar(car);
      drawSpeedLines(state.cars[0]);
      if (ui.screen === SCREEN_COUNTDOWN) drawLights(ui.lightsOn || 0);
      if (ui.screen !== SCREEN_TITLE) drawHUD(state, ui);
      drawMinimap(state.cars);
      if (ui.screen === SCREEN_TITLE) drawTitle(ui);
      else if (ui.screen === SCREEN_PAUSED) drawPaused();
      else if (ui.screen === SCREEN_RESULTS) drawResults(state, ui);
      // Green "GO!" flash.
      if (ui.goFlash > 0) {
        ctx.textAlign = 'center';
        ctx.fillStyle = `rgba(88, 201, 107, ${Math.min(1, ui.goFlash)})`;
        ctx.font = `900 72px ${FONT}`;
        ctx.fillText('GO!', FIELD.width / 2, 300);
        ctx.textAlign = 'left';
      }
    },
  };
}
