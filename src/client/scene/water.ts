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
// grid on the board, moving glints, the lamp's and the beam's light on the
// water, the hover and first-tap highlights, and the gold glow on a solve.
// Away from the board it fades into the night.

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
vec2 wave(vec2 p, vec2 dir, float freq, float speed, float amp) {
  vec2 d = normalize(dir);
  return d * (amp * freq * cos(dot(d, p) * freq + uTime * speed));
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
  return shape * flash * step(0.55 - 0.5 * path, c);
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
  float onBoard = 1.0 - smoothstep(-0.04, 0.3, outside);

  // Small waves.
  vec2 g = wave(p, vec2(1.0, 0.35), 2.1, 1.25, 0.03)
    + wave(p, vec2(-0.45, 1.0), 2.9, 1.6, 0.022)
    + wave(p, vec2(0.7, -0.8), 4.4, 2.2, 0.012)
    + wave(p, vec2(-0.9, -0.25), 6.3, 2.8, 0.008);
  g += (vec2(noise(p * 3.1 + t * 0.35), noise(p * 3.1 - t * 0.3 + 7.0)) - 0.5) * 0.1;
  vec3 n = normalize(vec3(-g.x, 1.0, -g.y));
  vec3 v = normalize(cameraPosition - vWorld);

  // Tiles: each is a little lighter in the middle, with a faint line between.
  vec2 local = fract(p + halfSize) - 0.5;
  float edge = 0.5 - max(abs(local.x), abs(local.y));
  float tileShade = smoothstep(0.0, 0.24, edge);
  vec3 col = mix(uDeep, uTile, onBoard * (0.62 + 0.38 * tileShade));
  float aa = fwidth(edge) * 1.5;
  float grid = 1.0 - smoothstep(0.004, 0.016 + aa, edge);
  // On a solve the lines between tiles turn gold.
  col += mix(vec3(0.035, 0.06, 0.095), uGold * 0.3, uSolve) * grid * onBoard;

  // Moonlight and the night sky on the water.
  float facing = max(dot(n, v), 0.0);
  float fres = 0.03 + 0.97 * pow(1.0 - facing, 5.0);
  vec3 sky = mix(vec3(0.012, 0.022, 0.05), vec3(0.07, 0.12, 0.24), clamp(reflect(-v, n).y, 0.0, 1.0));
  col = mix(col, sky, fres * 0.55);
  col *= 0.8 + 0.3 * max(dot(n, uMoonDir), 0.0);
  // The moon's path: a broad soft sheen, with a few sharper highlights in it.
  float path = pow(max(dot(reflect(-uMoonDir, vec3(0.0, 1.0, 0.0)), v), 0.0), 14.0);
  float spec = pow(max(dot(reflect(-uMoonDir, n), v), 0.0), 120.0);
  col += vec3(0.3, 0.38, 0.55) * (path * 0.035 + spec * 0.08);
  col += vec3(0.8, 0.88, 1.0) * glint(p, t, path) * mix(0.32, 0.75, 1.0 - onBoard);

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

  // Away from the board, fade into the night.
  col = mix(col, uFog, smoothstep(0.15, 3.4, outside));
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
  };
  updateArms: () => void;
  dispose: () => void;
};

export const createWater = (size: number, moonDir: Vector3, fog: Color): Water => {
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
    uMoonDir: { value: moonDir.clone().normalize() },
    uDeep: { value: new Color('#0b1a30') },
    uTile: { value: new Color('#1c3d63') },
    uFog: { value: fog.clone() },
    uWarm: { value: new Color(1.0, 0.62, 0.26) },
    uGold: { value: new Color(1.0, 0.7, 0.25) },
    uHoverColor: { value: new Color(0.62, 0.85, 1.0) },
  };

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
