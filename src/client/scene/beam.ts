import {
  AdditiveBlending,
  Color,
  CylinderGeometry,
  DynamicDrawUsage,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  Quaternion,
  ShaderMaterial,
  Vector3,
} from 'three';
import type { Board, Dir, Mirrors, TileKind } from '../../shared/coast.ts';
import { DIRS, STEP, cellXY } from '../../shared/coast.ts';
import type { Trace } from '../../shared/beam.ts';
import { BEAM_CORE, BEAM_GLOW, BEAM_Y, LAMP_Y } from './models.ts';

// The light beam, drawn as one cylinder per half tile (see BeamHalf in
// shared/beam.ts): a thin bright core and a soft glow around it. Halves are
// revealed one after another, so the light visibly travels from the lamp.

// Time to reveal one half tile.
export const HALF_MS = 18;
const TAIL_MS = 34;

// What the light reaches at the end of a segment.
export type Reach = 'none' | 'ship' | 'pirate' | 'crystal' | 'mirror' | 'rock';

export type Segment = {
  // Stays the same while the beam keeps the same path, so a changed trace
  // only re-animates what comes after the part it shares with the old one.
  key: string;
  from: Vector3;
  to: Vector3;
  brightness: number;
  // When to start, in ms after the beam leaves the lamp.
  delay: number;
  duration: number;
  cell: number;
  // The tile's arm (0 north, 1 east, 2 south, 3 west) lit on the water, or -1.
  arm: number;
  reach: Reach;
};

const OPPOSITE: Readonly<Record<Dir, Dir>> = { N: 'S', S: 'N', E: 'W', W: 'E' };

// Tiles the light reaches as it comes into them; on water it is a mirror, if
// there is one.
const REACH: Partial<Record<TileKind, Reach>> = { ship: 'ship', pirate: 'pirate', crystal: 'crystal' };

export const tileCentre = (size: number, cell: number): { x: number; z: number } => {
  const [x, y] = cellXY(size, cell);
  const half = (size - 1) / 2;
  return { x: x - half, z: y - half };
};

// The beam leaves the lighthouse from its lamp, high above the water.
export const lampPoint = (board: Board): Vector3 => {
  const { x, z } = tileCentre(board.size, board.lighthouse.cell);
  const [dx, dz] = STEP[board.lighthouse.facing];
  return new Vector3(x + dx * 0.13, LAMP_Y, z + dz * 0.13);
};

export const buildSegments = (board: Board, trace: Trace, mirrors: Mirrors): Segment[] => {
  const { size, tiles } = board;
  const seen = new Set<string>();
  const segments: Segment[] = [];
  let slot = 0;

  for (const half of trace.halves) {
    // The same half can be crossed twice (a beam from two sides); draw it once.
    const key = `${half.cell}${half.dir}${half.part}`;
    if (seen.has(key)) continue;
    seen.add(key);

    const [x, y] = cellXY(size, half.cell);
    const { x: cx, z: cz } = tileCentre(size, half.cell);
    const [dx, dz] = STEP[half.dir];
    const centre = new Vector3(cx, BEAM_Y, cz);
    const delay = slot * HALF_MS;
    slot++;
    // Dimmer where it passes a ship or a crystal (or ends at a pirate), so
    // they show through the glare.
    const kind = tiles[half.cell];
    const brightness = kind === 'ship' ? 0.35 : kind === 'crystal' ? 0.25 : kind === 'pirate' ? 0.5 : 1;

    if (half.part === 'in') {
      const reach: Reach = (kind && REACH[kind]) ?? (mirrors.has(half.cell) ? 'mirror' : 'none');
      segments.push({
        // What the light meets is part of the key: a ship, pirate or mirror
        // newly put on the path makes the light arrive there again.
        key: `${key}:${reach}`,
        from: new Vector3(cx - dx * 0.5, BEAM_Y, cz - dz * 0.5),
        // At a pirate ship the light stops at its bow, leaving the ship clear.
        to: kind === 'pirate' ? new Vector3(cx - dx * 0.24, BEAM_Y, cz - dz * 0.24) : centre,
        brightness,
        delay,
        duration: HALF_MS,
        cell: half.cell,
        arm: DIRS.indexOf(OPPOSITE[half.dir]),
        reach,
      });
      continue;
    }

    const from = half.cell === board.lighthouse.cell ? lampPoint(board) : centre;
    const to = new Vector3(cx + dx * 0.5, BEAM_Y, cz + dz * 0.5);
    segments.push({
      key,
      from,
      to,
      brightness,
      delay,
      duration: HALF_MS,
      cell: half.cell,
      arm: DIRS.indexOf(half.dir),
      reach: 'none',
    });

    const nx = x + dx;
    const ny = y + dz;
    if (nx < 0 || ny < 0 || nx >= size || ny >= size) {
      // Off the coast: the light carries on into the night and fades.
      [0.45, 0.16, 0.04].forEach((brightness, j) => {
        segments.push({
          key: `${key}>${j}`,
          from: to.clone().add(new Vector3(dx * 0.5 * j, 0, dz * 0.5 * j)),
          to: to.clone().add(new Vector3(dx * 0.5 * (j + 1), 0, dz * 0.5 * (j + 1))),
          brightness,
          delay: delay + HALF_MS + j * TAIL_MS,
          duration: TAIL_MS,
          cell: -1,
          arm: -1,
          reach: 'none',
        });
      });
    } else {
      const next = tiles[ny * size + nx];
      if (next === 'rock' || next === 'lighthouse') {
        // Into the rock's face, where it stops.
        segments.push({
          key: `${key}|`,
          from: to,
          to: to.clone().add(new Vector3(dx * 0.15, 0, dz * 0.15)),
          brightness: 1,
          delay: delay + HALF_MS,
          duration: 8,
          cell: -1,
          arm: -1,
          reach: 'rock',
        });
      }
    }
  }
  return segments;
};

const glowVertex = /* glsl */ `
#include <color_pars_vertex>
varying vec3 vNormalView;
varying vec3 vToCamera;

void main() {
  #include <color_vertex>
  #include <beginnormal_vertex>
  #include <defaultnormal_vertex>
  #include <begin_vertex>
  #include <project_vertex>
  vNormalView = normalize(transformedNormal);
  vToCamera = normalize(-mvPosition.xyz);
}
`;

// Brightest where the tube faces the camera, clear at its edges: a soft glow
// around the core from any angle.
const glowFragment = /* glsl */ `
uniform float uOpacity;
#include <color_pars_fragment>
varying vec3 vNormalView;
varying vec3 vToCamera;

void main() {
  float facing = abs(dot(normalize(vNormalView), normalize(vToCamera)));
  float alpha = pow(facing, 2.4) * uOpacity;
  gl_FragColor = vec4(vColor.rgb * alpha, 1.0);
}
`;

const UP = new Vector3(0, 1, 0);

export type BeamTick = {
  // Segments that finished revealing this frame.
  reached: Segment[];
  // True when the set of revealed segments changed.
  changed: boolean;
};

export class BeamLayer {
  readonly group = new Group();
  private readonly coreGeometry: CylinderGeometry;
  private readonly glowGeometry: CylinderGeometry;
  private readonly coreMaterial = new MeshBasicMaterial({ color: '#ffffff' });
  private readonly glowMaterial: ShaderMaterial;
  private core: InstancedMesh;
  private glow: InstancedMesh;
  private capacity: number;

  private segments: Segment[] = [];
  private starts: number[] = [];
  private shown: number[] = [];
  private done: boolean[] = [];
  private animating = false;

  private readonly matrix = new Matrix4();
  private readonly quaternion = new Quaternion();
  private readonly scale = new Vector3();
  private readonly direction = new Vector3();
  private readonly color = new Color();

  constructor(capacity: number) {
    this.capacity = capacity;
    this.coreGeometry = new CylinderGeometry(0.017, 0.017, 1, 8, 1, true);
    this.coreGeometry.translate(0, 0.5, 0);
    this.glowGeometry = new CylinderGeometry(0.065, 0.065, 1, 12, 1, true);
    this.glowGeometry.translate(0, 0.5, 0);
    this.glowMaterial = new ShaderMaterial({
      uniforms: { uOpacity: { value: 0.6 } },
      vertexShader: glowVertex,
      fragmentShader: glowFragment,
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
    });
    this.core = this.makeMesh(this.coreGeometry, this.coreMaterial, 6);
    this.glow = this.makeMesh(this.glowGeometry, this.glowMaterial, 7);
  }

  private makeMesh(geometry: CylinderGeometry, material: MeshBasicMaterial | ShaderMaterial, order: number) {
    const mesh = new InstancedMesh(geometry, material, this.capacity);
    mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    mesh.instanceColor = new InstancedBufferAttribute(new Float32Array(this.capacity * 3), 3);
    mesh.count = 0;
    mesh.frustumCulled = false;
    mesh.renderOrder = order;
    mesh.raycast = () => {};
    this.group.add(mesh);
    return mesh;
  }

  // Makes room for more segments. Returns true when the meshes were rebuilt,
  // so every instance must be written again.
  private grow(needed: number): boolean {
    if (needed <= this.capacity) return false;
    this.capacity = Math.max(needed, this.capacity * 2);
    for (const mesh of [this.core, this.glow]) {
      this.group.remove(mesh);
      mesh.dispose();
    }
    this.core = this.makeMesh(this.coreGeometry, this.coreMaterial, 6);
    this.glow = this.makeMesh(this.glowGeometry, this.glowMaterial, 7);
    return true;
  }

  // Shows a new beam. Segments shared with the current beam stay as they are;
  // the rest are revealed in order, starting `wait` ms from now.
  set(segments: Segment[], now: number, wait = 0) {
    let shared = 0;
    while (
      shared < segments.length &&
      shared < this.segments.length &&
      segments[shared]?.key === this.segments[shared]?.key
    ) {
      shared++;
    }

    // Carry on from where the shared part's reveal is, or start now.
    const first = segments[shared];
    let origin = now + wait;
    if (first && shared > 0) {
      const last = this.segments[shared - 1];
      const lastStart = this.starts[shared - 1];
      if (last && lastStart !== undefined) {
        origin = Math.max(origin, lastStart + (first.delay - last.delay));
      }
    }

    const rebuilt = this.grow(segments.length);
    const starts = this.starts.slice(0, shared);
    const shown = rebuilt ? starts.map(() => -1) : this.shown.slice(0, shared);
    const done = this.done.slice(0, shared);
    for (let i = shared; i < segments.length; i++) {
      starts.push(origin + ((segments[i]?.delay ?? 0) - (first?.delay ?? 0)));
      shown.push(-1);
      done.push(false);
    }

    this.segments = segments;
    this.starts = starts;
    this.shown = shown;
    this.done = done;
    this.animating = true;

    for (let i = 0; i < segments.length; i++) {
      const segment = segments[i];
      if (!segment) continue;
      this.color.copy(BEAM_CORE).multiplyScalar(segment.brightness);
      this.core.setColorAt(i, this.color);
      this.color.copy(BEAM_GLOW).multiplyScalar(segment.brightness);
      this.glow.setColorAt(i, this.color);
    }
    for (const mesh of [this.core, this.glow]) {
      mesh.count = segments.length;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }

  // The segments that are fully lit right now.
  lit(): Segment[] {
    return this.segments.filter((_, i) => this.done[i]);
  }

  tick(now: number): BeamTick {
    const reached: Segment[] = [];
    if (!this.animating) return { reached, changed: false };

    let changed = false;
    let moving = false;
    let wrote = false;
    for (let i = 0; i < this.segments.length; i++) {
      const segment = this.segments[i];
      const start = this.starts[i];
      if (!segment || start === undefined) continue;
      const progress = Math.min(1, Math.max(0, (now - start) / segment.duration));
      if (progress < 1) moving = true;
      if (this.shown[i] !== progress) {
        this.shown[i] = progress;
        this.place(i, segment, progress);
        wrote = true;
      }
      if (progress >= 1 && !this.done[i]) {
        this.done[i] = true;
        reached.push(segment);
        changed = true;
      }
    }
    if (wrote) {
      this.core.instanceMatrix.needsUpdate = true;
      this.glow.instanceMatrix.needsUpdate = true;
    }
    this.animating = moving;
    return { reached, changed };
  }

  // Whether the beam is still being revealed.
  get busy() {
    return this.animating;
  }

  private place(i: number, segment: Segment, progress: number) {
    if (progress <= 0) {
      this.matrix.makeScale(0, 0, 0);
    } else {
      this.direction.subVectors(segment.to, segment.from);
      const length = this.direction.length();
      this.direction.divideScalar(length || 1);
      this.quaternion.setFromUnitVectors(UP, this.direction);
      this.scale.set(1, Math.max(1e-4, length * progress), 1);
      this.matrix.compose(segment.from, this.quaternion, this.scale);
    }
    this.core.setMatrixAt(i, this.matrix);
    this.glow.setMatrixAt(i, this.matrix);
  }

  // Gently brightens and dims the glow, like light through sea air.
  shimmer(seconds: number) {
    const opacity = this.glowMaterial.uniforms.uOpacity;
    if (opacity) opacity.value = 0.56 + 0.06 * Math.sin(seconds * 2.3) + 0.03 * Math.sin(seconds * 5.1);
  }

  dispose() {
    this.core.dispose();
    this.glow.dispose();
    this.coreGeometry.dispose();
    this.glowGeometry.dispose();
    this.coreMaterial.dispose();
    this.glowMaterial.dispose();
  }
}
