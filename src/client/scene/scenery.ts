import {
  AdditiveBlending,
  BufferGeometry,
  CircleGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Vector3,
} from 'three';
import type { Texture } from 'three';
import { seeded } from './models.ts';

// The sea around the board: islands with beaches and pines at the sides,
// low islets in front, and mountains behind, some with snow on top. All made
// in code, all decoration: nothing stands on the board or catches taps, and
// nothing tall stands between the camera and the board.

export type Scenery = {
  group: Group;
  tick: (seconds: number) => void;
  dispose: () => void;
};

type Island = { x: number; z: number; radius: number; height: number; trees: number };

const SAND = new Color('#d6bf8a');
const GRASS = new Color('#41703c');
const FOREST = new Color('#2d5530');
const ROCK = new Color('#6d6a65');
const DARK_ROCK = new Color('#55524e');
const SNOW = new Color('#eef2f7');

// The hill's profile, from the shore (relative radius 1, height 0) to the top.
const RINGS: ReadonlyArray<{ r: number; y: number }> = [
  { r: 1.12, y: -0.05 },
  { r: 1.0, y: 0.0 },
  { r: 0.86, y: 0.08 },
  { r: 0.62, y: 0.42 },
  { r: 0.34, y: 0.78 },
  { r: 0.0, y: 1.0 },
];

// Height of the hill's surface (0 to 1) at a relative radius (1 at the shore).
const surface = (r: number) => {
  if (r >= 1) return 0;
  for (let i = 0; i < RINGS.length - 1; i++) {
    const a = RINGS[i];
    const b = RINGS[i + 1];
    if (a && b && r <= a.r && r >= b.r) return a.y + ((a.r - r) / (a.r - b.r)) * (b.y - a.y);
  }
  return 1;
};

// A low-poly hill: lumpy rings joined into faces, coloured by height: sand,
// grass and forest, rock, and snow on high peaks.
const hillGeometry = (random: () => number, radius: number, height: number, snow: boolean) => {
  const segments = 11;
  const points = RINGS.map((ring, i) =>
    Array.from({ length: segments }, (_, j) => {
      const angle = (j / segments) * Math.PI * 2 + i * 0.21;
      const wobble = ring.r === 0 ? 0 : 1 + (random() - 0.5) * 0.4;
      const lift = ring.y <= 0 ? ring.y : ring.y * height * (1 + (random() - 0.5) * 0.3);
      return new Vector3(Math.cos(angle) * ring.r * radius * wobble, lift, Math.sin(angle) * ring.r * radius * wobble);
    })
  );
  const positions: number[] = [];
  const colors: number[] = [];
  const colorAt = (y: number) => {
    const t = y / height;
    if (t < 0.05) return SAND;
    if (height > 1.6 && t < 0.62) return random() < 0.5 ? GRASS : FOREST;
    if (snow && height > 1.4 && t > 0.72) return SNOW;
    if (t < 0.48 && height < 2.6) return random() < 0.55 ? GRASS : FOREST;
    return random() < 0.5 ? ROCK : DARK_ROCK;
  };
  const tri = (a: Vector3 | undefined, b: Vector3 | undefined, c: Vector3 | undefined) => {
    if (!a || !b || !c) return;
    const color = colorAt((a.y + b.y + c.y) / 3);
    for (const p of [a, b, c]) {
      positions.push(p.x, p.y, p.z);
      colors.push(color.r, color.g, color.b);
    }
  };
  for (let i = 0; i < RINGS.length - 1; i++) {
    for (let j = 0; j < segments; j++) {
      const k = (j + 1) % segments;
      const low = points[i];
      const high = points[i + 1];
      tri(low?.[j], high?.[j], low?.[k]);
      tri(low?.[k], high?.[j], high?.[k]);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  // The shoreline, for the foam.
  const shore = (points[1] ?? []).map((point) => point.clone().setY(0));
  return { geometry, shore };
};

// A band of foam just outside a shoreline.
const foamGeometry = (shore: Vector3[]) => {
  const positions: number[] = [];
  const at = (point: Vector3 | undefined, scale: number) => [(point?.x ?? 0) * scale, 0, (point?.z ?? 0) * scale];
  for (let j = 0; j < shore.length; j++) {
    const a = shore[j];
    const b = shore[(j + 1) % shore.length];
    const quad = [at(a, 1.04), at(a, 1.2), at(b, 1.04), at(b, 1.04), at(a, 1.2), at(b, 1.2)];
    for (const point of quad) positions.push(...point);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  return geometry;
};

// Where the islands go, around a board of `size` tiles centred on the origin:
// wooded islands at the far corners with open sea between them, a sea stack
// or two, a hazy mountain range further back, hills at the sides (seen on
// wide screens) and low islets at the near corners.
const layout = (random: () => number, size: number): Island[] => {
  const half = size / 2;
  const between = (low: number, high: number) => low + random() * (high - low);
  const islands: Island[] = [];
  for (const side of [-1, 1]) {
    const radius = between(1.0, 1.35);
    islands.push({
      x: side * between(half - 0.4, half + 0.8),
      z: -(half + 0.7 + radius + between(0, 0.5)),
      radius,
      height: radius * between(0.75, 1.15),
      trees: Math.round(between(5, 9)),
    });
  }
  islands.push({
    x: between(-1.2, 1.2),
    z: -(half + 1.6 + between(0, 0.8)),
    radius: between(0.32, 0.45),
    height: between(0.45, 0.7),
    trees: 0,
  });
  [-4.2, -1.3, 1.6, 4.5].forEach((x) => {
    const radius = between(1.5, 2.1);
    islands.push({
      x: x + between(-0.5, 0.5),
      z: -(half + 3.4 + radius * 0.6 + between(0, 0.8)),
      radius,
      height: radius * between(0.5, 0.75),
      trees: random() < 0.5 ? Math.round(between(4, 8)) : 0,
    });
  });
  for (const side of [-1, 1]) {
    const radius = between(1.0, 1.5);
    islands.push({
      x: side * (half + 0.8 + radius + between(0, 1.2)),
      z: between(-half + 0.5, half - 0.5),
      radius,
      height: radius * between(0.5, 0.8),
      trees: Math.round(between(5, 9)),
    });
    const far = between(1.6, 2.4);
    islands.push({
      x: side * (half + 3.0 + far + between(0, 1.5)),
      z: between(-half - 1, half),
      radius: far,
      height: far * between(0.7, 1.1),
      trees: Math.round(between(6, 10)),
    });
    const small = between(0.45, 0.75);
    islands.push({
      x: side * (half + 0.5 + small + between(0, 0.9)),
      z: half + 0.4 + small + between(0, 0.8),
      radius: small,
      height: between(0.16, 0.32),
      trees: random() < 0.5 ? 1 : 2,
    });
  }
  return islands;
};

export const makeScenery = (size: number, seed: number, snow: boolean, radial: Texture): Scenery => {
  const random = seeded(seed * 31 + 7);
  const group = new Group();
  group.name = 'scenery';
  const land = new MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.95 });
  const shallows = new MeshBasicMaterial({
    color: new Color(0.1, 0.42, 0.45),
    map: radial,
    transparent: true,
    opacity: 0.14,
    blending: AdditiveBlending,
    depthWrite: false,
  });
  const foam = new MeshBasicMaterial({
    color: new Color(0.6, 0.74, 0.86),
    transparent: true,
    opacity: 0.25,
    blending: AdditiveBlending,
    depthWrite: false,
    side: DoubleSide,
  });
  const disc = new CircleGeometry(1, 16).rotateX(-Math.PI / 2);
  const geometries: BufferGeometry[] = [disc];

  const islands = layout(random, size);
  const trees: Array<{ x: number; y: number; z: number; scale: number }> = [];
  for (const island of islands) {
    const { geometry: hill, shore } = hillGeometry(random, island.radius, island.height, snow);
    const surfGeometry = foamGeometry(shore);
    geometries.push(hill, surfGeometry);
    const mesh = new Mesh(hill, land);
    mesh.position.set(island.x, -0.02, island.z);
    group.add(mesh);
    const glow = new Mesh(disc, shallows);
    glow.position.set(island.x, 0.01, island.z);
    glow.scale.setScalar(island.radius * 2.1);
    glow.renderOrder = 1;
    group.add(glow);
    const surf = new Mesh(surfGeometry, foam);
    surf.position.set(island.x, 0.012, island.z);
    surf.renderOrder = 2;
    group.add(surf);

    for (let i = 0; i < island.trees; i++) {
      const angle = random() * Math.PI * 2;
      const r = 0.3 + random() * 0.42;
      trees.push({
        x: island.x + Math.cos(angle) * r * island.radius,
        y: surface(r) * island.height * 0.92 - 0.02,
        z: island.z + Math.sin(angle) * r * island.radius,
        scale: (0.75 + random() * 0.5) * Math.min(1.3, 0.6 + island.radius * 0.35),
      });
    }
  }

  // Pines: a trunk and a cone, drawn as two instanced meshes.
  const trunkGeometry = new CylinderGeometry(0.018, 0.024, 0.12, 5).translate(0, 0.06, 0);
  const crownGeometry = new ConeGeometry(0.1, 0.32, 6).translate(0, 0.25, 0);
  geometries.push(trunkGeometry, crownGeometry);
  const trunkMaterial = new MeshStandardMaterial({ color: '#5a4030', roughness: 1, flatShading: true });
  const crownMaterial = new MeshStandardMaterial({ color: '#2b5032', roughness: 0.95, flatShading: true });
  const count = Math.max(1, trees.length);
  const trunks = new InstancedMesh(trunkGeometry, trunkMaterial, count);
  const crowns = new InstancedMesh(crownGeometry, crownMaterial, count);
  const matrix = new Matrix4();
  trees.forEach((tree, i) => {
    matrix.makeScale(tree.scale, tree.scale * (0.9 + random() * 0.4), tree.scale);
    matrix.setPosition(tree.x, tree.y, tree.z);
    trunks.setMatrixAt(i, matrix);
    crowns.setMatrixAt(i, matrix);
  });
  trunks.count = trees.length;
  crowns.count = trees.length;
  group.add(trunks, crowns);

  // Decoration only: never picked by a tap.
  group.traverse((object) => {
    object.raycast = () => {};
  });

  return {
    group,
    tick: (seconds: number) => {
      foam.opacity = 0.12 + 0.06 * Math.sin(seconds * 1.1);
    },
    dispose: () => {
      geometries.forEach((geometry) => geometry.dispose());
      [land, shallows, foam, trunkMaterial, crownMaterial].forEach((material) => material.dispose());
      trunks.dispose();
      crowns.dispose();
    },
  };
};
