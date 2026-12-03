// Every tuning number and colour in one place. The playfield is a fixed 1280x720 logical
// area; the renderer scales it to the window, so no rule below depends on the screen size.
// Duskrun GP: a top-down 3-lap circuit race at dusk, one player car against two rivals.

export const FIELD = { width: 1280, height: 720 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display rate. */
export const STEP = 1 / 60;

/** Laps that decide the race. */
export const LAPS = 3;

/** Half the drivable track width, in playfield units. */
export const TRACK_HALF = 31;

/** How far a car's centre may stray from the centreline before it is off the road. */
export const OFFROAD_MARGIN = 8;

export const CAR = {
  /** Half-length / half-width of the car body, for drawing and wall contact. */
  halfLength: 15,
  halfWidth: 8,
  /** Forward acceleration, braking and reverse, in units per second squared. */
  accel: 480,
  brake: 900,
  reverseAccel: 300,
  /** Top forward speed and top reverse speed, units per second. */
  topSpeed: 340,
  topReverse: 120,
  /** Steering: radians per second at full lock, scaled by speed in car.js. */
  steerRate: 3.1,
  /** Grip: how fast sideways velocity bleeds away (per second). Higher is grippier. */
  gripRoad: 9.5,
  gripGrass: 3.2,
  /** Grass caps speed and dulls acceleration. */
  grassSpeedFactor: 0.48,
  grassAccelFactor: 0.4,
};

/** The three cars on the grid: the player first, then the two rivals. */
export const RACERS = [
  { name: 'You', color: '#ffb02e', dark: '#c47f12', topSpeed: 340, corner: 1.0 },
  { name: 'Vex', color: '#2dd4bf', dark: '#14907f', topSpeed: 332, corner: 0.96 },
  { name: 'Mira', color: '#a78bfa', dark: '#6d4fc4', topSpeed: 322, corner: 0.92 },
];

/** Start lights: seconds each red light stays on before the green. */
export const LIGHTS = { step: 0.85, count: 3 };

/** The circuit: control points of the closed centreline, clockwise from the start straight.
 *  Long top straight, fast right kink, tight hairpin bottom-right, S-curves, bottom sweeper. */
export const TRACK_POINTS = [
  [170, 150], [470, 105], [820, 115], [1060, 150], [1150, 260], [1105, 430],
  [960, 520], [780, 505], [620, 560], [470, 545], [380, 595], [210, 560],
  [130, 400], [120, 230],
];

/** Dense samples per spline segment: sets how smooth the centreline is. */
export const TRACK_SUBDIV = 48;

export const PALETTE = {
  ground: '#263d2a',
  groundWarm: '#3d3a28',
  asphalt: '#3b3f49',
  asphaltEdge: '#e8e4d8',
  curbA: '#d8443c',
  curbB: '#f2efe6',
  startLine: '#f2efe6',
  grassLine: '#31482f',
  tree: '#1d3320',
  treeTop: '#2f5231',
  tyre: '#17181c',
  stand: '#4a3f35',
  panel: '#10131a',
  panelEdge: '#2c3340',
  text: '#f4f1e6',
  muted: '#9aa0ad',
  gold: '#ffb02e',
  red: '#e5534b',
  green: '#58c96b',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best total time is kept between visits (this browser only). */
export const BEST_KEY = 'duskrun-gp.best-ms';
