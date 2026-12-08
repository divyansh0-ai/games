import type { Sky } from './sky.ts';

// How each sky looks. Plain numbers and colours only (no Three.js), so the
// feed splash can use the page colours without loading the 3D code.
//
// A colour is a CSS hex (sRGB) or three numbers in linear light, which can go
// above 1 to glow.

export type Tint = string | readonly [number, number, number];
export type Vec3 = readonly [number, number, number];

export type SkyStyle = {
  // The page behind the coast; the canvas fades into it at its edges.
  page: string;
  // The splash's glow at the top of the feed card.
  glow: string;
  // The sea: open water, the board's tiles, and the haze far away.
  deep: Tint;
  tile: Tint;
  haze: Tint;
  // The sky the water reflects, low near the horizon and high overhead, and
  // how much of it shows on the open sea.
  skyLow: Tint;
  skyHigh: Tint;
  skyReflect: number;
  // The sun's or moon's path on the water, and the sparkles in it.
  pathDir: Vec3;
  path: Tint;
  pathStrength: number;
  pathWidth: number;
  glint: Tint;
  glintStrength: number;
  // Wave height and speed, 1 being a calm night.
  waves: number;
  waveSpeed: number;
  // How far past the board's edge the sea fades into the haze (tiles).
  fogStart: number;
  fogEnd: number;
  // Islands and mountains fade into the haze from this far beyond the
  // board's middle (world units, measured from the camera).
  fogNear: number;
  fogFar: number;
  // The main light (moon or sun), the light from the player's side, and the
  // sky's light from above and the sea's from below.
  keyDir: Vec3;
  key: string;
  keyIntensity: number;
  fill: string;
  fillIntensity: number;
  above: string;
  below: string;
  ambient: number;
  exposure: number;
  bloom: number;
  // Weather and sky effects.
  stars: number;
  rain: number;
  lightning: boolean;
  meteors: boolean;
  birds: number;
  birdColor: string;
  // Snow on the high peaks.
  snow: boolean;
};

const NIGHT: SkyStyle = {
  page: '#0a1424',
  glow: '#14284a',
  deep: '#0b1a30',
  tile: '#1c3d63',
  haze: '#0d1a2e',
  skyLow: [0.012, 0.022, 0.05],
  skyHigh: [0.07, 0.12, 0.24],
  skyReflect: 0.3,
  pathDir: [0.12, 0.6, -0.79],
  path: [0.3, 0.38, 0.55],
  pathStrength: 1,
  pathWidth: 14,
  glint: [0.8, 0.88, 1.0],
  glintStrength: 1,
  waves: 1,
  waveSpeed: 1,
  fogStart: 0.6,
  fogEnd: 8,
  fogNear: 2,
  fogFar: 12,
  keyDir: [-0.45, 0.78, -0.55],
  key: '#b9cdfb',
  keyIntensity: 1.7,
  fill: '#e6d8c2',
  fillIntensity: 2.1,
  above: '#45679c',
  below: '#0a1222',
  ambient: 1,
  exposure: 1,
  bloom: 0.4,
  stars: 0.35,
  rain: 0,
  lightning: false,
  meteors: false,
  birds: 0,
  birdColor: '#e8eef7',
  snow: true,
};

export const SKY_STYLES: Readonly<Record<Sky, SkyStyle>> = {
  night: NIGHT,
  dawn: {
    ...NIGHT,
    page: '#262a48',
    glow: '#7a5f86',
    deep: '#2c4a72',
    tile: '#46699a',
    haze: '#76708f',
    skyLow: '#ffc09a',
    skyHigh: '#8fa2d6',
    skyReflect: 0.55,
    pathDir: [-0.16, 0.6, -0.78],
    path: [1.0, 0.7, 0.42],
    pathStrength: 3.5,
    pathWidth: 16,
    glint: [1.0, 0.9, 0.72],
    glintStrength: 1.3,
    waves: 0.9,
    waveSpeed: 0.85,
    fogNear: 1.5,
    fogFar: 10,
    keyDir: [-0.6, 0.38, -0.7],
    key: '#ffc7a0',
    keyIntensity: 2.4,
    fill: '#b4c4ff',
    fillIntensity: 1.3,
    above: '#a7bde6',
    below: '#3a3352',
    ambient: 1.15,
    exposure: 1.05,
    bloom: 0.3,
    stars: 0,
    birds: 3,
    birdColor: '#f6f2ea',
  },
  sunset: {
    ...NIGHT,
    page: '#2a172d',
    glow: '#8a3f45',
    deep: '#35213f',
    tile: '#574173',
    haze: '#7a4256',
    skyLow: '#ff8a4c',
    skyHigh: '#5d3c86',
    skyReflect: 0.6,
    pathDir: [0.18, 0.58, -0.8],
    path: [1.0, 0.52, 0.22],
    pathStrength: 4.5,
    pathWidth: 12,
    glint: [1.0, 0.8, 0.55],
    glintStrength: 1.4,
    keyDir: [0.6, 0.3, -0.74],
    key: '#ff9a60',
    keyIntensity: 2.7,
    fill: '#9a86d8',
    fillIntensity: 1.1,
    above: '#8a5f9e',
    below: '#2a1426',
    ambient: 1,
    exposure: 1,
    bloom: 0.4,
    stars: 0,
    birds: 2,
    birdColor: '#2a1624',
    snow: false,
  },
  storm: {
    ...NIGHT,
    page: '#0e1418',
    glow: '#26343c',
    deep: '#13252c',
    tile: '#2a4d56',
    haze: '#1a2328',
    skyLow: [0.016, 0.022, 0.026],
    skyHigh: '#3a484f',
    skyReflect: 0.35,
    path: [0.25, 0.3, 0.33],
    pathStrength: 0.3,
    glint: [0.8, 0.9, 0.95],
    glintStrength: 0.4,
    waves: 2.3,
    waveSpeed: 1.7,
    fogStart: 0.4,
    fogEnd: 6,
    fogNear: 1,
    fogFar: 9,
    keyDir: [0.1, 0.95, -0.3],
    key: '#b9c6cc',
    keyIntensity: 1.4,
    fill: '#e0c9a8',
    fillIntensity: 1.8,
    above: '#6f7f88',
    below: '#1a1612',
    ambient: 1.25,
    exposure: 1.05,
    bloom: 0.4,
    stars: 0,
    rain: 1,
    lightning: true,
    snow: false,
  },
  galaxy: {
    ...NIGHT,
    page: '#09061a',
    glow: '#2a1b5c',
    deep: '#070922',
    tile: '#17204e',
    haze: '#0e0b27',
    skyLow: '#120b2e',
    skyHigh: '#2e2672',
    skyReflect: 0.4,
    pathStrength: 0,
    glint: [0.82, 0.85, 1.0],
    glintStrength: 0.7,
    waves: 0.45,
    waveSpeed: 0.7,
    keyDir: [0.3, 0.8, -0.5],
    key: '#a99bff',
    keyIntensity: 1.3,
    fill: '#d6cbe8',
    fillIntensity: 1.9,
    above: '#3d3388',
    below: '#05040f',
    ambient: 1,
    exposure: 1,
    bloom: 0.46,
    stars: 1,
    meteors: true,
  },
};

// ---- The real day ------------------------------------------------------
//
// Except in a storm, the sky follows the player's own clock: a starry sky
// after midnight, sunrise, bright day, a golden evening, then night. Between
// these moments the colours blend, so the light changes as time goes by.

// Full daylight: a clear sky over a turquoise sea.
const DAY: SkyStyle = {
  ...NIGHT,
  page: '#17304a',
  glow: '#3f7db2',
  deep: '#1d6a8a',
  tile: '#3b93b3',
  haze: '#7aaecb',
  skyLow: '#d4ebf6',
  skyHigh: '#5c9cd4',
  skyReflect: 0.45,
  pathDir: [0.05, 0.75, -0.66],
  path: [1.0, 0.95, 0.82],
  pathStrength: 2.5,
  pathWidth: 30,
  glint: [1.0, 1.0, 0.95],
  glintStrength: 0.6,
  fogNear: 2,
  fogFar: 14,
  keyDir: [0.25, 0.9, -0.35],
  key: '#fff3df',
  keyIntensity: 3.0,
  fill: '#dce9ff',
  fillIntensity: 1.6,
  above: '#a3cbff',
  below: '#2a4a5a',
  ambient: 1.45,
  exposure: 1.08,
  bloom: 0.22,
  stars: 0,
  birds: 3,
  birdColor: '#ffffff',
};

// Local hour → sky. The day wraps round at 24.
const DAY_KEYS: ReadonlyArray<readonly [number, SkyStyle]> = [
  [0, SKY_STYLES.galaxy],
  [3.5, SKY_STYLES.galaxy],
  [5, NIGHT],
  [6.2, SKY_STYLES.dawn],
  [8.5, DAY],
  [16.3, DAY],
  [18.4, SKY_STYLES.sunset],
  [20, NIGHT],
  [22.5, SKY_STYLES.galaxy],
  [24, SKY_STYLES.galaxy],
];

const linearOf = (value: Tint): [number, number, number] => {
  if (typeof value !== 'string') return [value[0], value[1], value[2]];
  const n = Number.parseInt(value.slice(1, 7), 16);
  const channel = (c: number) => {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return [channel((n >> 16) & 255), channel((n >> 8) & 255), channel(n & 255)];
};

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

const mixTint = (a: Tint, b: Tint, t: number): Tint => {
  const x = linearOf(a);
  const y = linearOf(b);
  return [lerp(x[0], y[0], t), lerp(x[1], y[1], t), lerp(x[2], y[2], t)];
};

// CSS colours blend as written (sRGB), to stay plain hex for the page.
const mixHex = (a: string, b: string, t: number): string => {
  const x = Number.parseInt(a.slice(1, 7), 16);
  const y = Number.parseInt(b.slice(1, 7), 16);
  const part = (shift: number) => Math.round(lerp((x >> shift) & 255, (y >> shift) & 255, t));
  return `#${[16, 8, 0].map((shift) => part(shift).toString(16).padStart(2, '0')).join('')}`;
};

const mixVec = (a: Vec3, b: Vec3, t: number): Vec3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

// A sky part way from a to b.
export const blendStyles = (a: SkyStyle, b: SkyStyle, t: number): SkyStyle => {
  const near = t < 0.5 ? a : b;
  return {
    page: mixHex(a.page, b.page, t),
    glow: mixHex(a.glow, b.glow, t),
    deep: mixTint(a.deep, b.deep, t),
    tile: mixTint(a.tile, b.tile, t),
    haze: mixTint(a.haze, b.haze, t),
    skyLow: mixTint(a.skyLow, b.skyLow, t),
    skyHigh: mixTint(a.skyHigh, b.skyHigh, t),
    skyReflect: lerp(a.skyReflect, b.skyReflect, t),
    pathDir: mixVec(a.pathDir, b.pathDir, t),
    path: mixTint(a.path, b.path, t),
    pathStrength: lerp(a.pathStrength, b.pathStrength, t),
    pathWidth: lerp(a.pathWidth, b.pathWidth, t),
    glint: mixTint(a.glint, b.glint, t),
    glintStrength: lerp(a.glintStrength, b.glintStrength, t),
    waves: lerp(a.waves, b.waves, t),
    waveSpeed: lerp(a.waveSpeed, b.waveSpeed, t),
    fogStart: lerp(a.fogStart, b.fogStart, t),
    fogEnd: lerp(a.fogEnd, b.fogEnd, t),
    fogNear: lerp(a.fogNear, b.fogNear, t),
    fogFar: lerp(a.fogFar, b.fogFar, t),
    keyDir: mixVec(a.keyDir, b.keyDir, t),
    key: mixHex(a.key, b.key, t),
    keyIntensity: lerp(a.keyIntensity, b.keyIntensity, t),
    fill: mixHex(a.fill, b.fill, t),
    fillIntensity: lerp(a.fillIntensity, b.fillIntensity, t),
    above: mixHex(a.above, b.above, t),
    below: mixHex(a.below, b.below, t),
    ambient: lerp(a.ambient, b.ambient, t),
    exposure: lerp(a.exposure, b.exposure, t),
    bloom: lerp(a.bloom, b.bloom, t),
    stars: lerp(a.stars, b.stars, t),
    rain: lerp(a.rain, b.rain, t),
    lightning: near.lightning,
    meteors: near.meteors,
    birds: near.birds,
    birdColor: near.birdColor,
    snow: near.snow,
  };
};

// A fixed hour to show instead of the clock, for trying a time of day (the
// client reads it from localStorage "lightkeeper.hour"; see client/clock.ts).
let fixedHour: number | null = null;
export const fixHour = (hour: number | null) => {
  fixedHour = hour !== null && Number.isFinite(hour) ? ((hour % 24) + 24) % 24 : null;
};

// The hour of the day on the player's clock, with minutes.
export const hourOf = (date: Date): number =>
  fixedHour ?? date.getHours() + date.getMinutes() / 60 + date.getSeconds() / 3600;

export const styleAtHour = (hour: number): SkyStyle => {
  for (let i = 0; i < DAY_KEYS.length - 1; i++) {
    const from = DAY_KEYS[i];
    const to = DAY_KEYS[i + 1];
    if (from && to && hour >= from[0] && hour <= to[0]) {
      const t = to[0] === from[0] ? 0 : (hour - from[0]) / (to[0] - from[0]);
      // Ease, so each time of day lingers and the changes come at dawn and dusk.
      return blendStyles(from[1], to[1], t * t * (3 - 2 * t));
    }
  }
  return SKY_STYLES.galaxy;
};

export const PERIODS = ['Night', 'Morning', 'Day', 'Evening'] as const;
export type Period = (typeof PERIODS)[number];

export const periodAtHour = (hour: number): Period =>
  hour >= 5 && hour < 10 ? 'Morning' : hour >= 10 && hour < 16.5 ? 'Day' : hour >= 16.5 && hour < 20.5 ? 'Evening' : 'Night';

// What a coast looks like now: a storm stays a storm; any other sky follows
// the clock.
// A coast that doesn't follow the clock (the extra coasts on a post, or
// practice) keeps its own sky, so each level has its own look.
export const liveStyle = (sky: Sky, date: Date, clock = true): SkyStyle =>
  sky === 'storm' || !clock ? SKY_STYLES[sky] : styleAtHour(hourOf(date));

const OWN_NAMES: Readonly<Record<Sky, string>> = {
  night: 'Moonlight',
  dawn: 'Sunrise',
  sunset: 'Sunset',
  storm: 'Storm',
  galaxy: 'Stars',
};

export const liveName = (sky: Sky, date: Date, clock = true): string =>
  sky === 'storm' || !clock ? OWN_NAMES[sky] : periodAtHour(hourOf(date));
