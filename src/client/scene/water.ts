import type { SkyStyle, Tint } from '../../shared/skies.ts';
import {
  Color,
  DataTexture,
  Mesh,
  NearestFilter,
  PlaneGeometry,
  RGBAFormat,
  ShaderMaterial,
  Vector2,
  Vector3,
  Vector4,
} from 'three';

// The sea: one large plane with a shader that draws small waves, a faint tile
// grid on the board, the sky's reflection (with stars, the Milky Way and
// shooting stars on clear nights), the sun's or moon's path and its glints,
// rain on the water, lightning, the lamp's and the beam's light, the hover
// and first-tap highlights, and the gold glow on a solve. Far from the board
// it fades into the haze. The sky sets the colours (see skies.ts).

const vertexShader = /* glsl */ `
varying vec3 vWorld;

void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorld = world.xyz;
  gl_Position = projectionMatrix * viewMatrix * world;
}
`;

const fragmentShader = /* glsl */ `
uniform float uTime;
uniform float uSize;
uniform sampler2D uBeam;
uniform vec4 uHover;
uniform vec4 uGuide;
uniform float uSolve;
uniform vec2 uWave;
uniform vec3 uLamp;
uniform vec3 uMoonDir;
uniform vec3 uDeep;
uniform vec3 uTile;
uniform vec3 uFog;
uniform vec3 uWarm;
uniform vec3 uGold;
uniform vec3 uHoverColor;
uniform vec3 uSkyLow;
uniform vec3 uSkyHigh;
uniform float uSkyReflect;
uniform vec3 uPathColor;
uniform float uPathStrength;
uniform float uPathWidth;
uniform vec3 uGlintColor;
uniform float uGlintStrength;
uniform float uWaves;
uniform float uWaveSpeed;
uniform vec2 uFogRange;
uniform float uStars;
uniform float uFlash;
uniform float uRain;
uniform vec4 uMeteor;
uniform float uMeteorFade;

varying vec3 vWorld;

// A hash without sin(), which loses precision on some phone GPUs.
float hash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
    mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

// Slope of one travelling wave.
vec2 wave(vec2 p, vec2 dir, float freq, float speed, float amp, float t) {
  vec2 d = normalize(dir);
  return d * (amp * freq * cos(dot(d, p) * freq + t * speed));
}

// Stars reflected in the water: some cells of a grid on the sky hold one.
float starField(vec2 s, float t) {
  vec2 cell = floor(s);
  vec2 f = fract(s);
  float h = hash(cell);
  vec2 at = vec2(hash(cell + 3.7), hash(cell + 9.1)) * 0.8 + 0.1;
  float size = mix(0.035, 0.1, pow(hash(cell + 13.3), 5.0));
  float star = 1.0 - smoothstep(0.0, size, length(f - at));
  float twinkle = 0.55 + 0.45 * sin(t * (1.0 + 3.0 * h) + h * 60.0);
  return star * twinkle * step(0.7, h);
}

// Rain: rings spreading where drops land, from two offset grids.
float rainRings(vec2 p, float t) {
  float total = 0.0;
  for (int layer = 0; layer < 2; layer++) {
    vec2 s = p * 2.6 + float(layer) * 17.3;
    vec2 cell = floor(s);
    vec2 f = fract(s) - 0.5;
    float h = hash(cell);
    float phase = fract(t * (0.9 + 0.8 * h) + h * 13.0);
    vec2 c = (vec2(hash(cell + 1.7), hash(cell + 4.3)) - 0.5) * 0.5;
    float d = length(f - c);
    total += (1.0 - smoothstep(0.0, 0.025, abs(d - phase * 0.3))) * (1.0 - phase) * step(0.55, h);
  }
  return total;
}

// Now and then a point on the water catches the moon. Each cell of a fine
// grid holds one such point, which flashes briefly at its own pace; along the
// moon's path more of them flash, and for longer.
float glint(vec2 p, float t, float path) {
  vec2 s = p * 3.0 + vec2(t * 0.05, t * 0.03);
  vec2 cell = floor(s);
  vec2 f = fract(s);
  float a = hash(cell);
  float b = hash(cell + 19.19);
  float c = hash(cell + 47.47);
  vec2 d = (f - (0.25 + 0.5 * vec2(a, b))) * vec2(1.0, 1.8);
  float shape = exp(-dot(d, d) * 150.0);
  float flash = pow(max(sin(t * (0.6 + 1.2 * c) + c * 40.0), 0.0), mix(70.0, 16.0, path));
  return shape * flash * step(0.55 - 0.35 * path, c);
}

// How brightly a beam arm from the tile's centre towards dir lights point c.
float arm(vec2 c, vec2 dir) {
  float along = clamp(dot(c, dir), 0.0, 0.5);
  vec2 off = c - dir * along;
  return exp(-dot(off, off) / 0.016);
}

void main() {
  vec2 p = vWorld.xz;
  float t = uTime;
  float halfSize = uSize * 0.5;

  // Signed distance from the board's edge: negative on the board.
  vec2 q = abs(p) - vec2(halfSize);
  float outside = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0);
  float onBoard = 1.0 - smoothstep(-0.12, 0.45, outside);

  // Waves, higher and faster in a storm, glassy on a clear starry night.
  float tw = t * uWaveSpeed;
  vec2 g = (wave(p, vec2(1.0, 0.35), 2.1, 1.25, 0.03, tw)
    + wave(p, vec2(-0.45, 1.0), 2.9, 1.6, 0.022, tw)
    + wave(p, vec2(0.7, -0.8), 4.4, 2.2, 0.012, tw)
    + wave(p, vec2(-0.9, -0.25), 6.3, 2.8, 0.008, tw)) * uWaves;
  g += (vec2(noise(p * 3.1 + tw * 0.35), noise(p * 3.1 - tw * 0.3 + 7.0)) - 0.5) * 0.1 * uWaves;
  vec3 n = normalize(vec3(-g.x, 1.0, -g.y));
  vec3 v = normalize(cameraPosition - vWorld);

  // Tiles: each is a little lighter in the middle, with a faint line between.
  vec2 local = fract(p + halfSize) - 0.5;
  float edge = 0.5 - max(abs(local.x), abs(local.y));
  float tileShade = smoothstep(0.0, 0.24, edge);
  // The board is the same sea, only a little lighter in each tile's middle.
  vec3 col = mix(uDeep, uTile, onBoard * (0.22 + 0.33 * tileShade));
  float aa = fwidth(edge) * 1.5;
  float grid = 1.0 - smoothstep(0.004, 0.016 + aa, edge);
  // On a solve the lines between tiles turn gold.


  // The sky on the water: more of it on the open sea than on the board.
  float facing = max(dot(n, v), 0.0);
  float fres = 0.03 + 0.97 * pow(1.0 - facing, 5.0);
  vec3 r = reflect(-v, n);
  vec3 sky = mix(uSkyLow, uSkyHigh, smoothstep(0.4, 0.98, r.y));
  float open = smoothstep(0.3, 5.0, outside);
  col = mix(col, sky, clamp(fres * 0.55 + uSkyReflect * mix(0.35, 1.0, open), 0.0, 1.0));
  // The grid: lines a little darker than the water with a faint light edge,
  // so they read on a bright day and a dark night alike; gold after a solve.
  float line = grid * onBoard;
  col = col * (1.0 - 0.24 * line * (1.0 - uSolve)) + mix(uTile * 0.2 + 0.01, uGold * 0.3, uSolve) * line;
  col *= 0.8 + 0.3 * max(dot(n, uMoonDir), 0.0);

  // Stars and the Milky Way, seen in the water on clear nights.
  vec2 s = r.xz / (r.y + 0.3);
  float seen = (0.35 + fres) * mix(1.0, 0.7, onBoard);
  if (uStars > 0.0) {
    vec2 axis = normalize(vec2(0.85, -0.53));
    float across = dot(s - vec2(0.0, -0.55), vec2(-axis.y, axis.x));
    float band = exp(-across * across * 30.0);
    float dust = noise(s * 9.0 + 4.0) * 0.6 + noise(s * 23.0) * 0.4;
    vec3 milky = mix(vec3(0.32, 0.2, 0.62), vec3(0.25, 0.45, 0.9), noise(s * 5.0 + 2.0)) * band * (0.2 + 0.8 * dust);
    float stars = starField(s * 22.0, t) + starField(s * 37.0 + 5.0, t) * 0.7 + starField(s * 60.0 + 11.0, t) * band * 1.3;
    col += (vec3(0.85, 0.9, 1.0) * stars * 0.9 + milky * 0.45) * seen * uStars;
  }
  // A shooting star crossing the sky, reflected in the open sea. A calmer
  // normal keeps the streak straight rather than scribbled by the waves.
  if (uMeteorFade > 0.0) {
    vec3 rc = reflect(-v, normalize(mix(n, vec3(0.0, 1.0, 0.0), 0.95)));
    vec2 sc = rc.xz / (rc.y + 0.3);
    float len = length(uMeteor.zw);
    vec2 d = uMeteor.zw / max(len, 0.0001);
    vec2 rel = sc - uMeteor.xy;
    float along = clamp(-dot(rel, d), 0.0, len);
    vec2 off = rel + d * along;
    float streak = exp(-dot(off, off) / 0.00004) * (1.0 - along / max(len, 0.0001));
    col += vec3(0.85, 0.92, 1.0) * streak * uMeteorFade * 1.6 * open;
  }

  // The sun's or moon's path: a broad soft sheen, with sharper glints in it.
  float path = pow(max(dot(reflect(-uMoonDir, vec3(0.0, 1.0, 0.0)), v), 0.0), uPathWidth);
  float spec = pow(max(dot(reflect(-uMoonDir, n), v), 0.0), 120.0);
  col += uPathColor * (path * 0.035 + spec * 0.08) * uPathStrength * mix(1.0, 0.3, onBoard);
  col += uGlintColor * glint(p, t, path) * mix(0.32, 0.75, 1.0 - onBoard) * uGlintStrength;

  // Rain landing on the water, and the flash of lightning.
  if (uRain > 0.0) col += vec3(0.5, 0.6, 0.66) * rainRings(p, t) * uRain * 0.12;
  col += vec3(0.6, 0.68, 0.85) * uFlash * (0.25 + 0.75 * fres + 0.25 * open);

  // The lamp's warm light near the lighthouse.
  float lampDist = length(p - uLamp.xy);
  col += uWarm * uLamp.z * 0.2 / (1.0 + lampDist * lampDist * 1.8);

  // The beam's light on the water, read from the tile under this point.
  if (outside < 0.0) {
    vec2 cell = floor(p + halfSize);
    vec4 arms = texture2D(uBeam, (cell + 0.5) / uSize);
    float lit = max(max(arms.r * arm(local, vec2(0.0, -1.0)), arms.g * arm(local, vec2(1.0, 0.0))),
      max(arms.b * arm(local, vec2(0.0, 1.0)), arms.a * arm(local, vec2(-1.0, 0.0))));
    lit *= 0.8 + 0.35 * noise(p * 7.0 + vec2(t * 2.2, t * 1.7));
    col += uWarm * lit * 0.55;
  }

  // Gold after a solve: a wave out from the lighthouse, then a soft sheen.
  float waveOffset = (lampDist - uWave.x) / 0.6;
  float ring = uWave.y * exp(-waveOffset * waveOffset);
  col += uGold * (uSolve * 0.012 * onBoard * tileShade + ring * 0.42 * (1.0 - smoothstep(0.5, 3.0, outside)));

  // Hover: the tile brightens with a lighter rim.
  vec2 hd = abs(p - uHover.xy);
  float box = max(hd.x, hd.y);
  float fill = 1.0 - smoothstep(0.4, 0.47, box);
  float rim = smoothstep(0.37, 0.43, box) * (1.0 - smoothstep(0.45, 0.48, box));
  col += uHoverColor * uHover.z * (fill * 0.16 + rim * 0.55);

  // First-tap guide: the tile to tap throbs gold, with rings pulsing out.
  float gd = length(p - uGuide.xy);
  float pulse = fract(t * 0.85);
  float guideRing = (1.0 - smoothstep(0.0, 0.05, abs(gd - (0.12 + pulse * 0.36)))) * (1.0 - pulse);
  vec2 gq = abs(p - uGuide.xy);
  float gbox = max(gq.x, gq.y);
  float gfill = 1.0 - smoothstep(0.4, 0.47, gbox);
  float grim = smoothstep(0.36, 0.42, gbox) * (1.0 - smoothstep(0.45, 0.48, gbox));
  float throb = 0.5 + 0.5 * sin(t * 5.0);
  col += uGold * uGuide.z * (gfill * (0.06 + 0.1 * throb) + grim * (0.3 + 0.4 * throb) + guideRing * 0.9);

  // Far from the board, fade into the haze.
  col = mix(col, uFog, smoothstep(uFogRange.x, uFogRange.y, outside));
  gl_FragColor = vec4(col, 1.0);
}
`;

export type Water = {
  mesh: Mesh;
  // Per tile, how lit each beam arm is: north, east, south, west.
  arms: Uint8Array;
  uniforms: {
    uTime: { value: number };
    uSize: { value: number };
    uBeam: { value: DataTexture };
    uHover: { value: Vector4 };
    uGuide: { value: Vector4 };
    uSolve: { value: number };
    uWave: { value: Vector2 };
    uLamp: { value: Vector3 };
    uMoonDir: { value: Vector3 };
    uDeep: { value: Color };
    uTile: { value: Color };
    uFog: { value: Color };
    uWarm: { value: Color };
    uGold: { value: Color };
    uHoverColor: { value: Color };
    uSkyLow: { value: Color };
    uSkyHigh: { value: Color };
    uSkyReflect: { value: number };
    uPathColor: { value: Color };
    uPathStrength: { value: number };
    uPathWidth: { value: number };
    uGlintColor: { value: Color };
    uGlintStrength: { value: number };
    uWaves: { value: number };
    uWaveSpeed: { value: number };
    uFogRange: { value: Vector2 };
    uStars: { value: number };
    uFlash: { value: number };
    uRain: { value: number };
    uMeteor: { value: Vector4 };
    uMeteorFade: { value: number };
  };
  updateArms: () => void;
  dispose: () => void;
};

// A sky colour as a Three.js colour: CSS hex is sRGB, numbers are linear.
export const tint = (value: Tint): Color =>
  typeof value === 'string' ? new Color(value) : new Color(value[0], value[1], value[2]);

export const createWater = (size: number, style: SkyStyle): Water => {
  const arms = new Uint8Array(size * size * 4);
  const beam = new DataTexture(arms, size, size, RGBAFormat);
  beam.magFilter = NearestFilter;
  beam.minFilter = NearestFilter;
  beam.needsUpdate = true;

  const uniforms: Water['uniforms'] = {
    uTime: { value: 0 },
    uSize: { value: size },
    uBeam: { value: beam },
    uHover: { value: new Vector4(0, 0, 0, 0) },
    uGuide: { value: new Vector4(0, 0, 0, 0) },
    uSolve: { value: 0 },
    uWave: { value: new Vector2(-10, 0) },
    uLamp: { value: new Vector3(0, 0, 0) },
    uMoonDir: { value: new Vector3() },
    uDeep: { value: new Color() },
    uTile: { value: new Color() },
    uFog: { value: new Color() },
    uWarm: { value: new Color(1.0, 0.62, 0.26) },
    uGold: { value: new Color(1.0, 0.7, 0.25) },
    uHoverColor: { value: new Color(0.62, 0.85, 1.0) },
    uSkyLow: { value: new Color() },
    uSkyHigh: { value: new Color() },
    uSkyReflect: { value: 0 },
    uPathColor: { value: new Color() },
    uPathStrength: { value: 1 },
    uPathWidth: { value: 14 },
    uGlintColor: { value: new Color() },
    uGlintStrength: { value: 1 },
    uWaves: { value: 1 },
    uWaveSpeed: { value: 1 },
    uFogRange: { value: new Vector2(0.6, 8) },
    uStars: { value: 0 },
    uFlash: { value: 0 },
    uRain: { value: 0 },
    uMeteor: { value: new Vector4(0, 0, 0, 0) },
    uMeteorFade: { value: 0 },
  };
  paintSea(uniforms, style);

  const material = new ShaderMaterial({ uniforms, vertexShader, fragmentShader });
  const geometry = new PlaneGeometry(64, 64, 1, 1);
  geometry.rotateX(-Math.PI / 2);
  const mesh = new Mesh(geometry, material);
  mesh.name = 'water';

  return {
    mesh,
    arms,
    uniforms,
    updateArms: () => {
      beam.needsUpdate = true;
    },
    dispose: () => {
      geometry.dispose();
      material.dispose();
      beam.dispose();
    },
  };
};

// Sets the sea's colours and weather for a sky.
export const paintSea = (uniforms: Water['uniforms'], style: SkyStyle) => {
  uniforms.uMoonDir.value.set(...style.pathDir).normalize();
  uniforms.uDeep.value.copy(tint(style.deep));
  uniforms.uTile.value.copy(tint(style.tile));
  uniforms.uFog.value.copy(tint(style.haze));
  uniforms.uSkyLow.value.copy(tint(style.skyLow));
  uniforms.uSkyHigh.value.copy(tint(style.skyHigh));
  uniforms.uSkyReflect.value = style.skyReflect;
  uniforms.uPathColor.value.copy(tint(style.path));
  uniforms.uPathStrength.value = style.pathStrength;
  uniforms.uPathWidth.value = style.pathWidth;
  uniforms.uGlintColor.value.copy(tint(style.glint));
  uniforms.uGlintStrength.value = style.glintStrength;
  uniforms.uWaves.value = style.waves;
  uniforms.uWaveSpeed.value = style.waveSpeed;
  uniforms.uFogRange.value.set(style.fogStart, style.fogEnd);
  uniforms.uStars.value = style.stars;
  uniforms.uRain.value = style.rain;
};
