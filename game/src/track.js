// The circuit: a closed Catmull-Rom spline through TRACK_POINTS, sampled densely so the
// cars, the AI and the renderer all share one centreline. A sample holds its position, the
// direction of travel, the distance along the loop from the start line, and the curvature
// ahead, which is what the AI brakes for.

import { TRACK_POINTS, TRACK_SUBDIV } from './config.js';

/** One centripetal Catmull-Rom point between p1 and p2, with p0 and p3 as neighbours.
 *  Centripetal parameterisation (by the square root of the chord length) keeps the curve
 *  from looping or cusping where control points bunch up, which a uniform spline does. */
function splinePoint(p0, p1, p2, p3, t) {
  const d = (a, b) => Math.sqrt(Math.hypot(b[0] - a[0], b[1] - a[1]));
  const t0 = 0;
  const t1 = t0 + d(p0, p1);
  const t2 = t1 + d(p1, p2);
  const t3 = t2 + d(p2, p3);
  const tt = t1 + (t2 - t1) * t;
  const interp = (pa, pb, ta, tb) => {
    const w = tb === ta ? 0 : (tt - ta) / (tb - ta);
    return [pa[0] + (pb[0] - pa[0]) * w, pa[1] + (pb[1] - pa[1]) * w];
  };
  const a1 = interp(p0, p1, t0, t1);
  const a2 = interp(p1, p2, t1, t2);
  const a3 = interp(p2, p3, t2, t3);
  const b1 = interp(a1, a2, t0, t2);
  const b2 = interp(a2, a3, t1, t3);
  const c = interp(b1, b2, t1, t2);
  return c;
}

function buildSamples() {
  const points = TRACK_POINTS;
  const count = points.length;
  const raw = [];
  for (let i = 0; i < count; i += 1) {
    const p0 = points[(i - 1 + count) % count];
    const p1 = points[i];
    const p2 = points[(i + 1) % count];
    const p3 = points[(i + 2) % count];
    for (let s = 0; s < TRACK_SUBDIV; s += 1) raw.push(splinePoint(p0, p1, p2, p3, s / TRACK_SUBDIV));
  }
  // Distance along the loop, then direction and curvature per sample. Sample 0 is the
  // start line: the grid sits on the long top straight, not in the corner before it.
  const startAnchor = [640, 108];
  let startIndex = 0;
  let startD = Infinity;
  for (let i = 0; i < raw.length; i += 1) {
    const d = (raw[i][0] - startAnchor[0]) ** 2 + (raw[i][1] - startAnchor[1]) ** 2;
    if (d < startD) {
      startD = d;
      startIndex = i;
    }
  }
  const rotated = [...raw.slice(startIndex), ...raw.slice(0, startIndex)];
  const n = rotated.length;
  const samples = new Array(n);
  let length = 0;
  for (let i = 0; i < n; i += 1) {
    const next = rotated[(i + 1) % n];
    const dx = next[0] - rotated[i][0];
    const dy = next[1] - rotated[i][1];
    const dist = Math.hypot(dx, dy);
    samples[i] = { x: rotated[i][0], y: rotated[i][1], dist: length, nx: 0, ny: 0, curve: 0 };
    length += dist;
  }
  for (let i = 0; i < n; i += 1) {
    const prev = samples[(i - 1 + n) % n];
    const next = samples[(i + 1) % n];
    const dx = next.x - prev.x;
    const dy = next.y - prev.y;
    const len = Math.hypot(dx, dy) || 1;
    samples[i].nx = dx / len;
    samples[i].ny = dy / len;
  }
  // Curvature in its own pass: it reads tangents twelve samples ahead, which the pass
  // above must have finished writing for every sample first.
  for (let i = 0; i < n; i += 1) {
    const ahead = samples[(i + 12) % n];
    const dHead = Math.atan2(ahead.ny, ahead.nx) - Math.atan2(samples[i].ny, samples[i].nx);
    const wrapped = Math.atan2(Math.sin(dHead), Math.cos(dHead));
    samples[i].curve = Math.abs(wrapped) / Math.max(1, ahead.dist - samples[i].dist + (ahead.dist < samples[i].dist ? length : 0));
  }
  return { samples, length, count: n };
}

const built = buildSamples();

export const TRACK = built;

/** The index of the sample nearest to (x, y); `hint` starts the search where the car was. */
export function nearestSample(x, y, hint = 0) {
  const { samples, count } = built;
  // The track is a loop: search a window around the hint first, then the whole loop if the
  // car is far from where it was (a reset, or a big off-track excursion).
  let best = hint;
  let bestD = Infinity;
  const window = 48;
  for (let k = -window; k <= window; k += 1) {
    const i = (hint + k + count) % count;
    const dx = samples[i].x - x;
    const dy = samples[i].y - y;
    const d = dx * dx + dy * dy;
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  if (bestD < 90 * 90) return best;
  for (let i = 0; i < count; i += 1) {
    const dx = samples[i].x - x;
    const dy = samples[i].y - y;
    const d = dx * dx + dy * dy;
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  return best;
}

/** Signed distance from the centreline at sample `index`: positive is left of travel. */
export function lateralOffset(x, y, index) {
  const s = built.samples[index];
  const dx = x - s.x;
  const dy = y - s.y;
  return dx * -s.ny + dy * s.nx;
}

/** Distance along the loop, in units, for sample `index` plus a lateral point's projection. */
export function sampleDistance(index) {
  return built.samples[index].dist;
}

/** The sharpest curvature in the `ahead` units after sample `index`. */
export function maxCurveAhead(index, ahead) {
  const { samples, count, length } = built;
  let max = 0;
  let walked = 0;
  let i = index;
  while (walked < ahead) {
    const next = samples[(i + 1) % count];
    walked += next.dist >= samples[i].dist ? next.dist - samples[i].dist : next.dist + length - samples[i].dist;
    if (samples[i].curve > max) max = samples[i].curve;
    i = (i + 1) % count;
  }
  return max;
}
