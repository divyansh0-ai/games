import {
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  Group,
  Line,
  LineBasicMaterial,
  LineSegments,
  ShaderMaterial,
  Sprite,
  SpriteMaterial,
} from 'three';
import type { Texture } from 'three';

// Weather over the coast: rain, lightning and birds. Each is cheap: the rain
// is one set of lines moved by the GPU, a bolt is a few lines, birds are
// sprites.

export type Rain = {
  lines: LineSegments;
  material: ShaderMaterial;
  dispose: () => void;
};

// Streaks of rain falling at a slant over a box around the board.
export const makeRain = (count: number, random: () => number): Rain => {
  const positions: number[] = [];
  const ends: number[] = [];
  for (let i = 0; i < count; i++) {
    const x = -9 + random() * 18;
    const y = random() * 10;
    const z = -11 + random() * 18;
    positions.push(x, y, z, x, y, z);
    ends.push(0, 1);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('aEnd', new Float32BufferAttribute(ends, 1));
  const material = new ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new Color(0.62, 0.7, 0.78) },
      uOpacity: { value: 0.32 },
    },
    vertexShader: /* glsl */ `
      attribute float aEnd;
      uniform float uTime;
      void main() {
        float y = mod(position.y - uTime * 9.0, 10.0);
        vec3 p = vec3(position.x + y * 0.14 + aEnd * 0.05, y + aEnd * 0.34, position.z);
        gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      void main() {
        gl_FragColor = vec4(uColor, uOpacity);
      }
    `,
    transparent: true,
    depthWrite: false,
  });
  const lines = new LineSegments(geometry, material);
  lines.frustumCulled = false;
  lines.renderOrder = 9;
  lines.raycast = () => {};
  return {
    lines,
    material,
    dispose: () => {
      geometry.dispose();
      material.dispose();
    },
  };
};

export type Bolt = {
  group: Group;
  // Draws a new jagged bolt down to (x, z).
  strike: (x: number, z: number, random: () => number) => void;
  setOpacity: (opacity: number) => void;
  dispose: () => void;
};

// A lightning bolt: a jagged line from high above down to the sea, drawn
// three times side by side so it reads as more than a hairline, bright enough
// to bloom.
export const makeBolt = (): Bolt => {
  const group = new Group();
  const material = new LineBasicMaterial({
    color: new Color(3.2, 3.4, 4.2),
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  const geometries: BufferGeometry[] = [];
  const lines = [-0.025, 0, 0.025].map(() => {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(new Array(16 * 3).fill(0), 3));
    geometries.push(geometry);
    const line = new Line(geometry, material);
    line.frustumCulled = false;
    line.renderOrder = 9;
    line.raycast = () => {};
    group.add(line);
    return line;
  });
  group.visible = false;
  return {
    group,
    strike: (x, z, random) => {
      const points: number[] = [];
      let px = x + (random() - 0.5) * 2;
      let pz = z - 1 - random() * 2;
      for (let i = 0; i < 16; i++) {
        const t = i / 15;
        // Starts high and wanders, landing exactly on its target.
        px = i === 15 ? x : px + (random() - 0.5) * 0.7 + (x - px) * 0.18;
        pz = i === 15 ? z : pz + (random() - 0.5) * 0.4 + (z - pz) * 0.18;
        points.push(px, 9 * (1 - t), pz);
      }
      lines.forEach((line, k) => {
        const offset = (k - 1) * 0.025;
        const position = line.geometry.getAttribute('position');
        for (let i = 0; i < 16; i++) {
          position.setXYZ(i, (points[i * 3] ?? 0) + offset, points[i * 3 + 1] ?? 0, points[i * 3 + 2] ?? 0);
        }
        position.needsUpdate = true;
      });
    },
    setOpacity: (opacity) => {
      material.opacity = opacity;
      group.visible = opacity > 0.01;
    },
    dispose: () => {
      geometries.forEach((geometry) => geometry.dispose());
      material.dispose();
    },
  };
};

export type Flock = {
  group: Group;
  tick: (seconds: number) => void;
  dispose: () => void;
};

// A few birds gliding across the coast now and then, wings flapping.
export const makeFlock = (count: number, map: Texture, color: string, random: () => number): Flock => {
  const group = new Group();
  const material = new SpriteMaterial({ map, color: new Color(color), transparent: true, depthWrite: false, fog: false });
  const birds = Array.from({ length: count }, (_, i) => {
    const sprite = new Sprite(material);
    sprite.raycast = () => {};
    sprite.renderOrder = 7;
    group.add(sprite);
    return { sprite, lag: i * 0.9 + random() * 0.6, side: (i % 2 === 0 ? 1 : -1) * (0.35 + i * 0.3), flap: 5 + random() * 2, phase: random() * 6 };
  });
  // One crossing every `period` seconds, along a gentle curve high over the coast.
  const period = 16;
  return {
    group,
    tick: (seconds) => {
      for (const bird of birds) {
        const t = ((seconds + bird.lag) % period) / period;
        const x = -11 + t * 22;
        bird.sprite.position.set(x, 3.6 + Math.sin(t * Math.PI) * 0.6, -2.5 + bird.side + Math.sin(t * 6.2) * 0.4);
        const beat = Math.sin(seconds * bird.flap + bird.phase);
        bird.sprite.scale.set(0.42, 0.42 * (0.55 + 0.45 * Math.abs(beat)), 1);
      }
    },
    dispose: () => material.dispose(),
  };
};
