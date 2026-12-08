import type { Sky } from '../../shared/sky.ts';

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
  fill: '#c9d6f2',
  fillIntensity: 1.8,
  above: '#45679c',
  below: '#0a1222',
  ambient: 1,
  exposure: 1,
  bloom: 0.6,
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
    bloom: 0.45,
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
    bloom: 0.6,
    stars: 0,
    birds: 2,
    birdColor: '#2a1624',
    snow: false,
  },
  storm: {
    ...NIGHT,
    page: '#0e1418',
    glow: '#26343c',
    deep: '#0c1a1f',
    tile: '#1d3940',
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
    key: '#a9bcc6',
    keyIntensity: 1.1,
    fill: '#9fb0bd',
    fillIntensity: 1.3,
    above: '#56656f',
    below: '#0b0f12',
    ambient: 0.9,
    exposure: 0.95,
    bloom: 0.6,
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
    fill: '#93b4ff',
    fillIntensity: 1.5,
    above: '#3d3388',
    below: '#05040f',
    ambient: 1,
    exposure: 1,
    bloom: 0.7,
    stars: 1,
    meteors: true,
  },
};
