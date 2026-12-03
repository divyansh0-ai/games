import {
  AdditiveBlending,
  BoxGeometry,
  CanvasTexture,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DirectionalLight,
  DodecahedronGeometry,
  DoubleSide,
  ExtrudeGeometry,
  Group,
  HalfFloatType,
  HemisphereLight,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  NeutralToneMapping,
  Object3D,
  OctahedronGeometry,
  PerspectiveCamera,
  Plane,
  PlaneGeometry,
  PointLight,
  Points,
  PointsMaterial,
  BufferGeometry,
  Float32BufferAttribute,
  Quaternion,
  Raycaster,
  RingGeometry,
  Scene,
  ShaderMaterial,
  Shape,
  ShapeGeometry,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  Vector2,
  Vector3,
  WebGLRenderTarget,
  WebGLRenderer,
} from 'three';
import type { Material } from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import type { Board, Dir, Mirror, Mirrors, TileKind } from '../../shared/coast.ts';
import { STEP } from '../../shared/coast.ts';
import type { Trace } from '../../shared/beam.ts';

// The coast, drawn in 3D. Board column x is world X and row y is world Z, so
// north (up the screen) is -Z. Everything is built from code: no assets.

export type SceneState = {
  board: Board;
  trace: Trace;
  mirrors: Mirrors;
  heat: Readonly<Record<string, number>> | null;
  // A cell to point at for first-time players.
  guide: number | null;
};

export type SceneEvents = {
  // The beam has just reached this ship.
  onShipLit: ((cell: number) => void) | null;
  // The beam has reached every ship.
  onAllLit: (() => void) | null;
};

export type Pick = { object: number | null; water: number | null };

const BEAM_Y = 0.32;
const LAMP_Y = 1.02;
// Seconds for the beam to cross half a tile.
const HALF_TIME = 0.018;
const MAX_HALVES = 640;
const ELEVATION = (57 * Math.PI) / 180;
const FOV = 30;
const UP = new Vector3(0, 1, 0);

const BACKGROUND = '#050c18';

// Colours above 1 glow through the bloom pass.
const hdr = (hex: string, boost: number) => new Color(hex).multiplyScalar(boost);

const clamp01 = (k: number) => Math.min(1, Math.max(0, k));
const easeOutBack = (k: number) => {
  const c = 1.9;
  return 1 + (c + 1) * Math.pow(k - 1, 3) + c * Math.pow(k - 1, 2);
};
const easeOutCubic = (k: number) => 1 - Math.pow(1 - k, 3);

// Small seeded random numbers, so each rock and ship keeps its own look.
const seeded = (seed: number) => {
  let s = (seed * 2654435761) >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

const glowTexture = () => {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const g = canvas.getContext('2d');
  if (g) {
    const gradient = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gradient.addColorStop(0, 'rgba(255,255,255,1)');
    gradient.addColorStop(0.25, 'rgba(255,255,255,0.55)');
    gradient.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gradient;
    g.fillRect(0, 0, 64, 64);
  }
  return new CanvasTexture(canvas);
};

const labelTexture = (text: string) => {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 64;
  const g = canvas.getContext('2d');
  if (g) {
    g.font = '600 40px system-ui, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = 'rgba(10,20,36,0.75)';
    g.beginPath();
    g.roundRect(24, 8, 80, 48, 24);
    g.fill();
    g.fillStyle = '#ffe2c2';
    g.fillText(text, 64, 34);
  }
  return new CanvasTexture(canvas);
};

const WATER_VERTEX = /* glsl */ `
  uniform float uTime;
  varying vec3 vPos;
  varying float vWave;
  void main() {
    vec3 p = position;
    float w = sin(p.x * 1.3 + uTime * 0.9) * 0.02
      + sin(p.z * 1.7 - uTime * 1.1) * 0.018
      + sin((p.x + p.z) * 2.3 + uTime * 1.6) * 0.008;
    p.y += w;
    vPos = p;
    vWave = w;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }
`;

const WATER_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uHalf;
  uniform float uGlow;
  uniform float uHoverOn;
  uniform vec2 uHover;
  uniform vec3 uDeep;
  uniform vec3 uSea;
  uniform vec3 uLine;
  uniform vec3 uRipple;
  uniform vec3 uFar;
  uniform vec3 uGlint;
  uniform vec3 uGold;
  varying vec3 vPos;
  varying float vWave;

  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
               mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
  }

  void main() {
    vec2 p = vPos.xz;
    float d = max(abs(p.x), abs(p.y));
    float inBoard = 1.0 - smoothstep(uHalf, uHalf + 0.4, d);
    vec3 col = mix(uDeep, uSea, inBoard);

    float n1 = noise(p * 1.7 + vec2(uTime * 0.22, uTime * 0.15));
    float n2 = noise(p * 3.3 - vec2(uTime * 0.18, -uTime * 0.24));
    float rip = n1 * n2;
    col += uRipple * rip * (0.35 + 0.65 * inBoard);
    col += uRipple * (vWave + 0.045) * 2.0;

    float g = noise(p * 7.0 + vec2(uTime * 0.5, -uTime * 0.35));
    col += uGlint * pow(g, 60.0) * 0.45 * inBoard;

    vec2 f = fract(p + uHalf);
    vec2 e = min(f, 1.0 - f);
    float edge = min(e.x, e.y);
    float line = 1.0 - smoothstep(0.012, 0.045, edge);
    col = mix(col, uLine, line * 0.75 * step(d, uHalf));
    float rim = 1.0 - smoothstep(0.0, 0.06, abs(d - uHalf));
    col = mix(col, uLine * 1.5, rim * 0.8);

    vec2 cell = floor(p + uHalf);
    float hov = uHoverOn * (1.0 - step(0.5, distance(cell, uHover))) * step(d, uHalf);
    col += vec3(0.05, 0.07, 0.1) * hov;

    col += uGold * uGlow * inBoard * (0.3 + 0.7 * rip);

    float far = smoothstep(4.5, 13.0, length(p));
    col = mix(col, uFar, far);
    gl_FragColor = vec4(max(col, vec3(0.0)), 1.0);
  }
`;

type ShipParts = {
  group: Group;
  bob: Group;
  sail: MeshStandardMaterial;
  lantern: MeshStandardMaterial;
  halo: Sprite;
  phase: number;
  lit: boolean;
  litAt: number;
};

type CrystalParts = { group: Group; gem: Mesh; material: MeshStandardMaterial; halo: Sprite; phase: number };

type MirrorParts = {
  group: Group;
  pivot: Group;
  glint: Sprite;
  mirror: Mirror;
  born: number;
  angleFrom: number;
  angleTo: number;
  turnedAt: number;
  dying: number | null;
};

type Segment = { key: string; cell: number; a: Vector3; b: Vector3 };

type Effect = (t: number) => boolean;

const mirrorAngle = (mirror: Mirror) => (mirror === '/' ? Math.PI / 4 : -Math.PI / 4);

export class CoastWorld {
  private readonly host: HTMLElement;
  private readonly renderer: WebGLRenderer;
  private readonly composer: EffectComposer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(FOV, 1, 0.1, 80);
  private readonly target = new Vector3(0, 0, 0);
  private readonly uniforms = {
    uTime: { value: 0 },
    uHalf: { value: 3.5 },
    uGlow: { value: 0 },
    uHoverOn: { value: 0 },
    uHover: { value: new Vector2(-9, -9) },
    uDeep: { value: new Color('#06111f') },
    uSea: { value: new Color('#0d2643') },
    uLine: { value: new Color('#1c4069') },
    uRipple: { value: new Color('#1a4a7a') },
    uFar: { value: new Color(BACKGROUND) },
    uGlint: { value: new Color('#bcd8ff') },
    uGold: { value: new Color('#7a5a14') },
  };
  private readonly cameraHome = new Vector3();
  private readonly lampLight = new PointLight('#ffcf7a', 2.2, 4.2, 1.1);
  private readonly glow = glowTexture();
  private frame = 0;
  private last = performance.now() / 1000;

  // Shared parts.
  private readonly materials = {
    rock: new MeshStandardMaterial({ color: '#7a8596', roughness: 0.9, flatShading: true }),
    rockDark: new MeshStandardMaterial({ color: '#566173', roughness: 0.9, flatShading: true }),
    tower: new MeshStandardMaterial({ color: '#ece6d8', roughness: 0.6 }),
    red: new MeshStandardMaterial({ color: '#c2453b', roughness: 0.55 }),
    iron: new MeshStandardMaterial({ color: '#27313f', roughness: 0.5, metalness: 0.6 }),
    lamp: new MeshStandardMaterial({ color: '#fff3c4', emissive: '#ffd66e', emissiveIntensity: 2.6 }),
    hull: new MeshStandardMaterial({ color: '#8a5f3f', roughness: 0.75 }),
    mast: new MeshStandardMaterial({ color: '#3a2a1e', roughness: 0.8 }),
    buoy: new MeshStandardMaterial({ color: '#2b3a4f', roughness: 0.4, metalness: 0.5 }),
    panel: new MeshStandardMaterial({
      color: '#dfe9f6',
      roughness: 0.18,
      metalness: 0.35,
      emissive: '#6f93c2',
      emissiveIntensity: 0.45,
    }),
    foam: new MeshBasicMaterial({ color: '#cfe3ff', transparent: true, opacity: 0.16, depthWrite: false }),
  };

  private readonly geometries = {
    rock: new DodecahedronGeometry(1, 0),
    gem: new OctahedronGeometry(0.2, 0),
    buoy: new CylinderGeometry(0.11, 0.14, 0.1, 10),
    panel: new BoxGeometry(0.8, 0.42, 0.035),
    foam: new RingGeometry(0.4, 0.47, 20),
    ring: new RingGeometry(0.42, 0.5, 40),
    square: new RingGeometry(0.6, 0.68, 4, 1, Math.PI / 4),
    beam: new CylinderGeometry(1, 1, 1, 8, 1, true),
    lantern: new SphereGeometry(0.045, 10, 8),
    heat: new PlaneGeometry(0.9, 0.9),
  };

  private board: Board | null = null;
  private boardKey = '';
  private readonly tiles = new Map<number, { key: string; group: Group }>();
  private readonly owners = new Map<Object3D, number>();
  private readonly ships = new Map<number, ShipParts>();
  private readonly crystals = new Map<number, CrystalParts>();
  private lighthouse: { group: Group; cell: number; halo: Sprite } | null = null;

  private mirrorsState: Mirrors | null = null;
  private readonly mirrorParts = new Map<number, MirrorParts>();

  private trace: Trace | null = null;
  private segments: Segment[] = [];
  private readonly core: InstancedMesh;
  private readonly halo: InstancedMesh;
  private revealFrom = 0;
  private revealStart = 0;
  private revealed = 0;
  private drawnUpTo = -1;
  private readonly reached = new Set<number>();
  private shipFirst = new Map<number, number>();
  private readonly litShown = new Set<number>();
  private solved = false;
  private celebrated = false;
  private celebratedAt = -10;

  private heatState: Readonly<Record<string, number>> | null = null;
  private readonly heatGroup = new Group();
  private readonly guideGroup = new Group();
  private readonly guideArrow: Mesh;
  private guideCell: number | null = null;

  private readonly effects: Effect[] = [];
  private events: SceneEvents = { onShipLit: null, onAllLit: null };

  constructor(host: HTMLElement) {
    this.host = host;
    const renderer = new WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.toneMapping = NeutralToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.setAttribute('aria-hidden', 'true');
    host.appendChild(renderer.domElement);
    this.renderer = renderer;

    const target = new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples: 4 });
    this.composer = new EffectComposer(renderer, target);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.composer.addPass(new UnrealBloomPass(new Vector2(256, 256), 0.7, 0.45, 0.92));
    this.composer.addPass(new OutputPass());

    this.scene.background = new Color(BACKGROUND);

    this.scene.add(new HemisphereLight('#9fbcff', '#16263d', 2.4));
    const moon = new DirectionalLight('#c4d6ff', 3);
    moon.position.set(-5, 9, -4);
    this.scene.add(moon);
    this.scene.add(this.lampLight);

    const water = new ShaderMaterial({
      vertexShader: WATER_VERTEX,
      fragmentShader: WATER_FRAGMENT,
      uniforms: this.uniforms,
    });
    const waterGeometry = new PlaneGeometry(36, 36, 144, 144);
    waterGeometry.rotateX(-Math.PI / 2);
    this.scene.add(new Mesh(waterGeometry, water));

    const beamCore = new MeshBasicMaterial({ color: hdr('#fff1c1', 3.2), toneMapped: false });
    const beamGlow = new MeshBasicMaterial({
      color: hdr('#ffc95e', 1.1),
      transparent: true,
      opacity: 0.2,
      blending: AdditiveBlending,
      depthWrite: false,
    });
    this.core = new InstancedMesh(this.geometries.beam, beamCore, MAX_HALVES);
    this.halo = new InstancedMesh(this.geometries.beam, beamGlow, MAX_HALVES);
    this.core.count = 0;
    this.halo.count = 0;
    this.core.frustumCulled = false;
    this.halo.frustumCulled = false;
    this.scene.add(this.core, this.halo);

    this.scene.add(this.heatGroup);

    const guideMaterial = new MeshBasicMaterial({
      color: hdr('#ffd66e', 2.2),
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
      side: DoubleSide,
    });
    const square = new Mesh(this.geometries.square, guideMaterial);
    square.rotation.x = -Math.PI / 2;
    square.position.y = 0.04;
    this.guideArrow = new Mesh(new ConeGeometry(0.12, 0.26, 4), guideMaterial);
    this.guideArrow.rotation.x = Math.PI;
    this.guideGroup.add(square, this.guideArrow);
    this.guideGroup.visible = false;
    this.scene.add(this.guideGroup);

    this.resize();
    this.loop();
  }

  setEvents(events: SceneEvents) {
    this.events = events;
  }

  resize() {
    const width = Math.max(1, this.host.clientWidth);
    const height = Math.max(1, this.host.clientHeight);
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(width, height, false);
    this.composer.setPixelRatio(ratio);
    this.composer.setSize(width, height);
    this.camera.aspect = width / height;
    this.fit(width, height);
  }

  // Moves the camera back until the whole board (and anything standing on
  // its far row) fits, then shifts the view so the board sits in the middle.
  private fit(width: number, height: number) {
    const half = (this.board?.size ?? 7) / 2;
    const points = [
      new Vector3(-half, 0, -half),
      new Vector3(half, 0, -half),
      new Vector3(-half, 0, half),
      new Vector3(half, 0, half),
      new Vector3(-half, 1.4, -half),
      new Vector3(half, 1.4, -half),
    ];
    const direction = new Vector3(0, Math.sin(ELEVATION), Math.cos(ELEVATION));
    const margin = 0.93;
    const bounds = (distance: number) => {
      this.camera.clearViewOffset();
      this.camera.position.copy(this.target).addScaledVector(direction, distance);
      this.camera.lookAt(this.target);
      this.camera.updateMatrixWorld();
      this.camera.updateProjectionMatrix();
      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      for (const point of points) {
        const p = point.clone().project(this.camera);
        minX = Math.min(minX, p.x);
        maxX = Math.max(maxX, p.x);
        minY = Math.min(minY, p.y);
        maxY = Math.max(maxY, p.y);
      }
      return { minX, maxX, minY, maxY };
    };
    let low = 4;
    let high = 80;
    for (let i = 0; i < 30; i++) {
      const mid = (low + high) / 2;
      const b = bounds(mid);
      if (b.maxX - b.minX <= 2 * margin && b.maxY - b.minY <= 2 * margin) high = mid;
      else low = mid;
    }
    const b = bounds(high);
    const cx = (b.minX + b.maxX) / 2;
    const cy = (b.minY + b.maxY) / 2;
    this.camera.setViewOffset(width, height, (cx * width) / 2, (-cy * height) / 2, width, height);
    this.camera.updateProjectionMatrix();
    this.cameraHome.copy(this.camera.position);
  }

  update(state: SceneState) {
    if (state.board !== this.board) this.setBoard(state.board);
    if (state.mirrors !== this.mirrorsState) this.setMirrors(state.mirrors);
    if (state.trace !== this.trace) this.setTrace(state.trace);
    if (state.heat !== this.heatState) this.setHeat(state.heat);
    this.setGuide(state.guide);
  }

  setHover(cell: number | null) {
    const size = this.board?.size ?? 7;
    this.uniforms.uHoverOn.value = cell === null ? 0 : 1;
    if (cell !== null) this.uniforms.uHover.value.set(cell % size, Math.floor(cell / size));
  }

  pick(clientX: number, clientY: number): Pick {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndc = new Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1
    );
    const raycaster = new Raycaster();
    raycaster.setFromCamera(ndc, this.camera);

    let object: number | null = null;
    const hits = raycaster.intersectObjects([...this.owners.keys()], true);
    for (const hit of hits) {
      let node: Object3D | null = hit.object;
      while (node && !this.owners.has(node)) node = node.parent;
      const cell = node ? this.owners.get(node) : undefined;
      if (cell !== undefined) {
        object = cell;
        break;
      }
    }

    let water: number | null = null;
    const point = new Vector3();
    if (raycaster.ray.intersectPlane(new Plane(UP, 0), point)) {
      const size = this.board?.size ?? 7;
      const x = Math.floor(point.x + size / 2);
      const y = Math.floor(point.z + size / 2);
      if (x >= 0 && y >= 0 && x < size && y < size) water = y * size + x;
    }
    return { object, water };
  }

  dispose() {
    cancelAnimationFrame(this.frame);
    const geometries = new Set<{ dispose: () => void }>();
    const materials = new Set<Material>();
    this.scene.traverse((node) => {
      if (node instanceof Mesh || node instanceof Sprite || node instanceof Points) {
        geometries.add(node.geometry);
        const material: Material | Material[] = node.material;
        for (const m of Array.isArray(material) ? material : [material]) materials.add(m);
      }
    });
    for (const g of geometries) g.dispose();
    for (const m of materials) {
      if (m instanceof SpriteMaterial || m instanceof MeshBasicMaterial || m instanceof PointsMaterial) {
        if (m.map && m.map !== this.glow) m.map.dispose();
      }
      m.dispose();
    }
    this.glow.dispose();
    this.composer.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }

  // ---- Coordinates ----

  private at(cell: number, y = 0) {
    const size = this.board?.size ?? 7;
    const half = (size - 1) / 2;
    return new Vector3((cell % size) - half, y, Math.floor(cell / size) - half);
  }

  private sprite(color: Color, scale: number, opacity = 1) {
    const sprite = new Sprite(
      new SpriteMaterial({
        map: this.glow,
        color,
        transparent: true,
        opacity,
        blending: AdditiveBlending,
        depthWrite: false,
      })
    );
    sprite.scale.setScalar(scale);
    return sprite;
  }

  // ---- Tiles ----

  private setBoard(board: Board) {
    const resized = board.size !== this.board?.size;
    this.board = board;
    const key = board.tiles.join(',') + `|${board.lighthouse.cell}${board.lighthouse.facing}`;
    if (key === this.boardKey) return;
    this.boardKey = key;
    this.uniforms.uHalf.value = board.size / 2;

    board.tiles.forEach((kind, cell) => {
      const facing = cell === board.lighthouse.cell ? board.lighthouse.facing : '';
      const tileKey = `${kind}${facing}`;
      const current = this.tiles.get(cell);
      if (current?.key === tileKey) return;
      if (current) this.removeTile(cell);
      if (kind === 'water') return;
      const group = this.makeTile(kind, cell, board.lighthouse.facing);
      group.position.copy(this.at(cell));
      this.scene.add(group);
      this.tiles.set(cell, { key: tileKey, group });
      this.owners.set(group, cell);
      this.pop(group);
    });
    for (const cell of [...this.tiles.keys()]) {
      if (cell >= board.tiles.length) this.removeTile(cell);
    }
    if (resized) this.resize();
  }

  private removeTile(cell: number) {
    const tile = this.tiles.get(cell);
    if (!tile) return;
    this.scene.remove(tile.group);
    this.owners.delete(tile.group);
    this.tiles.delete(cell);
    this.ships.delete(cell);
    this.crystals.delete(cell);
    this.litShown.delete(cell);
    if (this.lighthouse?.cell === cell) this.lighthouse = null;
  }

  private pop(group: Group) {
    const start = this.now();
    group.scale.setScalar(0.001);
    this.effects.push((t) => {
      const k = clamp01((t - start) / 0.3);
      group.scale.setScalar(Math.max(0.001, easeOutBack(k)));
      return k < 1;
    });
  }

  private makeTile(kind: TileKind, cell: number, facing: Dir): Group {
    const rand = seeded(cell + 17);
    const group = new Group();
    if (kind === 'rock') {
      const main = new Mesh(this.geometries.rock, this.materials.rock);
      main.scale.set(0.38 + rand() * 0.06, 0.34 + rand() * 0.12, 0.36 + rand() * 0.06);
      main.rotation.set(rand() * 3, rand() * 3, rand() * 3);
      main.position.y = 0.1;
      const side = new Mesh(this.geometries.rock, this.materials.rockDark);
      side.scale.setScalar(0.17 + rand() * 0.05);
      side.position.set(rand() > 0.5 ? 0.3 : -0.3, 0.04, (rand() - 0.5) * 0.3);
      side.rotation.set(rand() * 3, rand() * 3, 0);
      const foam = new Mesh(this.geometries.foam, this.materials.foam);
      foam.rotation.x = -Math.PI / 2;
      foam.position.y = 0.03;
      group.add(main, side, foam);
    } else if (kind === 'crystal') {
      const material = new MeshStandardMaterial({
        color: '#8fe9ff',
        emissive: '#36c7f0',
        emissiveIntensity: 0.7,
        roughness: 0.15,
        metalness: 0.1,
        flatShading: true,
        transparent: true,
        opacity: 0.92,
      });
      const gem = new Mesh(this.geometries.gem, material);
      gem.scale.set(1, 1.6, 1);
      gem.position.y = 0.45;
      const base = new Mesh(this.geometries.rock, this.materials.rockDark);
      base.scale.set(0.2, 0.09, 0.2);
      base.position.y = 0.02;
      const halo = this.sprite(hdr('#5fdcff', 1.2), 0.9, 0.35);
      halo.position.y = 0.45;
      group.add(gem, base, halo);
      this.crystals.set(cell, { group, gem, material, halo, phase: rand() * 6 });
    } else if (kind === 'ship') {
      this.makeShip(group, cell, rand);
    } else if (kind === 'lighthouse') {
      this.makeLighthouse(group, cell, facing);
    }
    return group;
  }

  private makeShip(group: Group, cell: number, rand: () => number) {
    const bob = new Group();
    const hullShape = new Shape();
    hullShape.moveTo(-0.28, 0);
    hullShape.lineTo(0.18, 0);
    hullShape.quadraticCurveTo(0.33, 0.02, 0.4, 0.16);
    hullShape.lineTo(-0.32, 0.16);
    hullShape.lineTo(-0.28, 0);
    const hullGeometry = new ExtrudeGeometry(hullShape, {
      depth: 0.2,
      bevelEnabled: true,
      bevelThickness: 0.02,
      bevelSize: 0.02,
      bevelSegments: 1,
    });
    hullGeometry.translate(0, 0, -0.1);
    const hull = new Mesh(hullGeometry, this.materials.hull);
    hull.position.y = -0.04;

    const mast = new Mesh(new CylinderGeometry(0.016, 0.02, 0.62, 6), this.materials.mast);
    mast.position.set(0.02, 0.42, 0);

    const sail = new MeshStandardMaterial({
      color: '#f1f4f8',
      emissive: '#ffd66e',
      emissiveIntensity: 0,
      roughness: 0.9,
      side: DoubleSide,
    });
    const mainShape = new Shape();
    mainShape.moveTo(0, 0);
    mainShape.lineTo(0, 0.44);
    mainShape.lineTo(-0.25, 0.02);
    mainShape.lineTo(0, 0);
    const main = new Mesh(new ShapeGeometry(mainShape), sail);
    main.position.set(0, 0.18, 0);
    const jibShape = new Shape();
    jibShape.moveTo(0, 0);
    jibShape.lineTo(0, 0.36);
    jibShape.lineTo(0.24, 0);
    jibShape.lineTo(0, 0);
    const jib = new Mesh(new ShapeGeometry(jibShape), sail);
    jib.position.set(0.05, 0.18, 0);

    const lantern = new MeshStandardMaterial({
      color: '#4a3a22',
      emissive: '#ffcf6b',
      emissiveIntensity: 0,
    });
    const lamp = new Mesh(this.geometries.lantern, lantern);
    lamp.position.set(0.36, 0.2, 0);
    const halo = this.sprite(hdr('#ffd66e', 1.6), 0.8, 0);
    halo.position.set(0.1, 0.3, 0);

    bob.add(hull, mast, main, jib, lamp, halo);
    bob.rotation.y = rand() * Math.PI * 2;
    bob.scale.setScalar(1.3);
    group.add(bob);
    this.ships.set(cell, { group, bob, sail, lantern, halo, phase: rand() * 6, lit: false, litAt: 0 });
  }

  private makeLighthouse(group: Group, cell: number, facing: Dir) {
    const island = new Mesh(new CylinderGeometry(0.4, 0.48, 0.16, 9), this.materials.rock);
    island.position.y = 0.04;
    const tower = new Mesh(new CylinderGeometry(0.15, 0.24, 0.78, 16), this.materials.tower);
    tower.position.y = 0.51;
    const bandLow = new Mesh(new CylinderGeometry(0.21, 0.226, 0.12, 16), this.materials.red);
    bandLow.position.y = 0.34;
    const bandHigh = new Mesh(new CylinderGeometry(0.17, 0.188, 0.1, 16), this.materials.red);
    bandHigh.position.y = 0.68;
    const gallery = new Mesh(new CylinderGeometry(0.21, 0.21, 0.04, 16), this.materials.iron);
    gallery.position.y = 0.92;
    const lamp = new Mesh(new CylinderGeometry(0.115, 0.115, 0.16, 12), this.materials.lamp);
    lamp.position.y = LAMP_Y;
    const roof = new Mesh(new ConeGeometry(0.18, 0.18, 12), this.materials.red);
    roof.position.y = 1.19;
    const halo = this.sprite(hdr('#ffd66e', 1.8), 1.2, 0.9);
    halo.position.y = LAMP_Y;
    // A short pointer at the base shows which way the lamp faces.
    const [dx, dz] = STEP[facing];
    const pointer = new Mesh(new ConeGeometry(0.07, 0.16, 3), this.materials.iron);
    pointer.position.set(dx * 0.42, 0.08, dz * 0.42);
    pointer.rotation.set(dz * (Math.PI / 2), 0, -dx * (Math.PI / 2));
    group.add(island, tower, bandLow, bandHigh, gallery, lamp, roof, halo, pointer);
    this.lighthouse = { group, cell, halo };
  }

  // ---- Mirrors ----

  private setMirrors(mirrors: Mirrors) {
    this.mirrorsState = mirrors;
    const t = this.now();
    for (const [cell, mirror] of mirrors) {
      const parts = this.mirrorParts.get(cell);
      if (!parts) {
        this.mirrorParts.set(cell, this.makeMirror(cell, mirror, t));
        continue;
      }
      if (parts.dying !== null) {
        parts.dying = null;
        parts.born = t;
      }
      if (parts.mirror !== mirror) {
        parts.mirror = mirror;
        parts.angleFrom = parts.pivot.rotation.y;
        // A full spin and a quarter turn: the panel looks the same after π.
        parts.angleTo = parts.angleFrom - Math.PI * 1.5;
        parts.turnedAt = t;
      }
    }
    for (const [cell, parts] of this.mirrorParts) {
      if (!mirrors.has(cell) && parts.dying === null) parts.dying = t;
    }
  }

  private makeMirror(cell: number, mirror: Mirror, t: number): MirrorParts {
    const group = new Group();
    group.position.copy(this.at(cell));
    const buoy = new Mesh(this.geometries.buoy, this.materials.buoy);
    buoy.position.y = 0.03;
    const pivot = new Group();
    pivot.rotation.y = mirrorAngle(mirror);
    const panel = new Mesh(this.geometries.panel, this.materials.panel);
    panel.position.y = BEAM_Y;
    pivot.add(panel);
    const glint = this.sprite(hdr('#fff1c1', 2.4), 0.7, 0);
    glint.position.y = BEAM_Y;
    group.add(buoy, pivot, glint);
    group.scale.setScalar(0.001);
    this.scene.add(group);
    this.owners.set(group, cell);
    return { group, pivot, glint, mirror, born: t, angleFrom: pivot.rotation.y, angleTo: pivot.rotation.y, turnedAt: -10, dying: null };
  }

  // ---- Beam ----

  private setTrace(trace: Trace) {
    const t = this.now();
    const previous = this.segments;
    const unique = [...new Map(trace.halves.map((h) => [`${h.cell}${h.dir}${h.part}`, h])).values()];
    const lighthouse = this.board?.lighthouse.cell ?? -1;
    this.segments = unique.slice(0, MAX_HALVES).map((h) => {
      const centre = this.at(h.cell, BEAM_Y);
      const [dx, dz] = STEP[h.dir];
      const step = new Vector3(dx * 0.5, 0, dz * 0.5);
      const a = h.part === 'in' ? centre.clone().sub(step) : centre.clone();
      const b = h.part === 'in' ? centre.clone() : centre.clone().add(step);
      if (h.cell === lighthouse && h.part === 'out') a.y = LAMP_Y;
      return { key: `${h.cell}${h.dir}${h.part}`, cell: h.cell, a, b };
    });

    let prefix = 0;
    while (
      prefix < previous.length &&
      prefix < this.segments.length &&
      previous[prefix]?.key === this.segments[prefix]?.key
    ) {
      prefix++;
    }
    this.revealFrom = Math.min(prefix, Math.floor(this.revealed));
    this.revealStart = t;
    this.revealed = this.revealFrom;
    this.drawnUpTo = -1;

    this.reached.clear();
    for (let i = 0; i < this.revealFrom; i++) {
      const segment = this.segments[i];
      if (segment) this.reached.add(segment.cell);
    }

    this.shipFirst = new Map();
    this.segments.forEach((segment, i) => {
      if (trace.litShips.has(segment.cell) && !this.shipFirst.has(segment.cell)) {
        this.shipFirst.set(segment.cell, i);
      }
    });
    for (const cell of [...this.litShown]) {
      const first = this.shipFirst.get(cell);
      if (first === undefined || first >= this.revealFrom) {
        this.litShown.delete(cell);
        this.setShipLit(cell, false, t);
      }
    }

    this.trace = trace;
    this.solved = trace.solved;
    this.celebrated = false;
  }

  private readonly matrix = new Matrix4();
  private readonly quaternion = new Quaternion();
  private readonly scaleCore = new Vector3();
  private readonly mid = new Vector3();
  private readonly direction = new Vector3();

  private placeSegment(i: number, a: Vector3, b: Vector3) {
    this.direction.subVectors(b, a);
    const length = this.direction.length();
    if (length < 1e-4) {
      this.matrix.makeScale(0, 0, 0);
      this.core.setMatrixAt(i, this.matrix);
      this.halo.setMatrixAt(i, this.matrix);
      return;
    }
    this.direction.divideScalar(length);
    this.quaternion.setFromUnitVectors(UP, this.direction);
    this.mid.addVectors(a, b).multiplyScalar(0.5);
    this.scaleCore.set(0.032, length + 0.03, 0.032);
    this.matrix.compose(this.mid, this.quaternion, this.scaleCore);
    this.core.setMatrixAt(i, this.matrix);
    this.scaleCore.set(0.075, length + 0.06, 0.075);
    this.matrix.compose(this.mid, this.quaternion, this.scaleCore);
    this.halo.setMatrixAt(i, this.matrix);
  }

  private stepBeam(t: number) {
    const total = this.segments.length;
    const progress = Math.min(total, this.revealFrom + (t - this.revealStart) / HALF_TIME);
    const before = Math.floor(this.revealed);
    this.revealed = progress;
    const full = Math.floor(progress);

    for (let i = before; i < full; i++) {
      const segment = this.segments[i];
      if (!segment) continue;
      this.reached.add(segment.cell);
    }

    if (full !== this.drawnUpTo || full < total) {
      for (let i = Math.max(0, this.drawnUpTo); i < full; i++) {
        const segment = this.segments[i];
        if (segment) this.placeSegment(i, segment.a, segment.b);
      }
      let count = full;
      const partial = this.segments[full];
      if (partial && full < total) {
        const end = partial.a.clone().lerp(partial.b, progress - full);
        this.placeSegment(full, partial.a, end);
        count = full + 1;
      }
      this.drawnUpTo = full;
      this.core.count = count;
      this.halo.count = count;
      this.core.instanceMatrix.needsUpdate = true;
      this.halo.instanceMatrix.needsUpdate = true;
    }

    for (const [cell, first] of this.shipFirst) {
      if (first < full && !this.litShown.has(cell)) {
        this.litShown.add(cell);
        this.setShipLit(cell, true, t);
        this.ripple(cell, '#ffd66e', 1);
        this.events.onShipLit?.(cell);
      }
    }

    if (!this.celebrated && this.solved && full >= total) {
      this.celebrated = true;
      this.celebrate(t);
      this.events.onAllLit?.();
    }
  }

  private setShipLit(cell: number, lit: boolean, t: number) {
    const ship = this.ships.get(cell);
    if (!ship) return;
    ship.lit = lit;
    ship.litAt = t;
  }

  // ---- Effects ----

  private ripple(cell: number, color: string, strength: number) {
    const material = new MeshBasicMaterial({
      color: hdr(color, 1.8 * strength),
      transparent: true,
      opacity: 0.9,
      blending: AdditiveBlending,
      depthWrite: false,
      side: DoubleSide,
    });
    const ring = new Mesh(this.geometries.ring, material);
    ring.rotation.x = -Math.PI / 2;
    ring.position.copy(this.at(cell, 0.05));
    this.scene.add(ring);
    const start = this.now();
    this.effects.push((t) => {
      const k = clamp01((t - start) / 1.1);
      ring.scale.setScalar(0.5 + easeOutCubic(k) * 2.4);
      material.opacity = 0.9 * (1 - k);
      if (k >= 1) {
        this.scene.remove(ring);
        material.dispose();
        return false;
      }
      return true;
    });
  }

  private celebrate(t: number) {
    this.celebratedAt = t;
    const ships = [...this.ships.keys()];
    ships.forEach((cell, i) => {
      const start = t + i * 0.08;
      this.effects.push((now) => {
        if (now < start) return true;
        this.ripple(cell, '#ffe9a3', 1.4);
        return false;
      });
    });
    if (this.lighthouse) this.ripple(this.lighthouse.cell, '#fff3c4', 1.2);

    // Lanterns float up from every ship.
    const count = Math.max(24, ships.length * 14);
    const positions = new Float32Array(count * 3);
    const velocity: number[] = [];
    const rand = seeded(Math.floor(t * 1000));
    for (let i = 0; i < count; i++) {
      const from = ships[i % Math.max(1, ships.length)];
      const base = from === undefined ? new Vector3() : this.at(from, 0.3);
      positions[i * 3] = base.x + (rand() - 0.5) * 0.5;
      positions[i * 3 + 1] = base.y + rand() * 0.2;
      positions[i * 3 + 2] = base.z + (rand() - 0.5) * 0.5;
      velocity.push((rand() - 0.5) * 0.25, 0.5 + rand() * 0.7, (rand() - 0.5) * 0.25);
    }
    const geometry = new BufferGeometry();
    const attribute = new Float32BufferAttribute(positions, 3);
    geometry.setAttribute('position', attribute);
    const material = new PointsMaterial({
      map: this.glow,
      color: hdr('#ffcf6b', 2.2),
      size: 0.16,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
    });
    const points = new Points(geometry, material);
    points.frustumCulled = false;
    this.scene.add(points);
    let last = t;
    this.effects.push((now) => {
      const dt = now - last;
      last = now;
      const k = clamp01((now - t) / 2.8);
      for (let i = 0; i < count; i++) {
        attribute.setXYZ(
          i,
          attribute.getX(i) + (velocity[i * 3] ?? 0) * dt,
          attribute.getY(i) + (velocity[i * 3 + 1] ?? 0) * dt,
          attribute.getZ(i) + (velocity[i * 3 + 2] ?? 0) * dt
        );
      }
      attribute.needsUpdate = true;
      material.opacity = k < 0.15 ? k / 0.15 : 1 - (k - 0.15) / 0.85;
      if (k >= 1) {
        this.scene.remove(points);
        geometry.dispose();
        material.dispose();
        return false;
      }
      return true;
    });
  }

  // ---- Heat map ----

  private setHeat(heat: Readonly<Record<string, number>> | null) {
    this.heatState = heat;
    for (const child of [...this.heatGroup.children]) {
      this.heatGroup.remove(child);
      if (child instanceof Mesh && child.material instanceof MeshBasicMaterial) child.material.dispose();
      if (child instanceof Sprite) {
        child.material.map?.dispose();
        child.material.dispose();
      }
    }
    if (!heat) return;
    const hottest = Math.max(1, ...Object.values(heat));
    for (const [key, count] of Object.entries(heat)) {
      const cell = Number(key);
      if (!Number.isInteger(cell) || count <= 0) continue;
      const tile = new Mesh(
        this.geometries.heat,
        new MeshBasicMaterial({
          color: '#ff9f43',
          transparent: true,
          opacity: 0.12 + (0.5 * count) / hottest,
          depthWrite: false,
        })
      );
      tile.rotation.x = -Math.PI / 2;
      tile.position.copy(this.at(cell, 0.06));
      const label = new Sprite(new SpriteMaterial({ map: labelTexture(String(count)), depthTest: false }));
      label.scale.set(0.74, 0.37, 1);
      label.position.copy(this.at(cell, 0.75));
      label.renderOrder = 10;
      this.heatGroup.add(tile, label);
    }
  }

  private setGuide(cell: number | null) {
    this.guideCell = cell;
    this.guideGroup.visible = cell !== null;
    if (cell !== null) this.guideGroup.position.copy(this.at(cell));
  }

  // ---- Loop ----

  private now() {
    return performance.now() / 1000;
  }

  private loop = () => {
    this.frame = requestAnimationFrame(this.loop);
    const t = this.now();
    const dt = Math.min(0.1, t - this.last);
    this.last = t;
    this.tick(t, dt);
    this.composer.render(dt);
  };

  private tick(t: number, dt: number) {
    this.uniforms.uTime.value = t % 1000;

    // Gold wash on the water: a burst on solving, a faint glow after.
    const sinceSolve = t - this.celebratedAt;
    const glow = this.celebrated ? 0.18 + 0.82 * Math.exp(-sinceSolve * 1.3) : 0;
    const current = this.uniforms.uGlow.value;
    this.uniforms.uGlow.value = current + (glow - current) * Math.min(1, dt * 6);

    const lighthouse = this.lighthouse;
    if (lighthouse) {
      const lamp = this.at(lighthouse.cell, LAMP_Y);
      this.lampLight.position.copy(lamp);
      this.lampLight.intensity = 2.2;
      const flash = this.celebrated ? Math.exp(-sinceSolve * 2) : 0;
      lighthouse.halo.material.opacity = 0.75 + 0.1 * Math.sin(t * 2.3) + flash * 0.25;
      lighthouse.halo.scale.setScalar(1.2 + flash * 1.6);
      this.materials.lamp.emissiveIntensity = 2.6 + flash * 4;
    } else {
      this.lampLight.intensity = 0;
    }

    for (const ship of this.ships.values()) {
      ship.bob.position.y = Math.sin(t * 1.6 + ship.phase) * 0.025;
      ship.bob.rotation.z = Math.sin(t * 1.2 + ship.phase) * 0.06;
      ship.bob.rotation.x = Math.sin(t * 0.9 + ship.phase * 2) * 0.04;
      const k = ship.lit ? clamp01((t - ship.litAt) / 0.4) : 1 - clamp01((t - ship.litAt) / 0.25);
      ship.sail.emissiveIntensity = 0.85 * k;
      ship.lantern.emissiveIntensity = 3.2 * k;
      ship.halo.material.opacity = 0.65 * k;
      // A happy hop when the light arrives.
      const hop = ship.lit ? Math.max(0, Math.sin(clamp01((t - ship.litAt) / 0.45) * Math.PI)) : 0;
      ship.group.position.y = hop * 0.12;
    }

    for (const [cell, crystal] of this.crystals) {
      crystal.gem.rotation.y = t * 0.6 + crystal.phase;
      crystal.gem.position.y = 0.45 + Math.sin(t * 1.4 + crystal.phase) * 0.04;
      const hit = this.reached.has(cell);
      const target = hit ? 2.6 : 0.7;
      crystal.material.emissiveIntensity += (target - crystal.material.emissiveIntensity) * Math.min(1, dt * 8);
      crystal.halo.material.opacity = hit ? 0.8 : 0.3;
      crystal.halo.position.y = crystal.gem.position.y;
    }

    for (const [cell, parts] of this.mirrorParts) {
      let scale = easeOutBack(clamp01((t - parts.born) / 0.28));
      if (parts.dying !== null) {
        const k = clamp01((t - parts.dying) / 0.18);
        scale = 1 - k;
        if (k >= 1) {
          this.scene.remove(parts.group);
          this.owners.delete(parts.group);
          this.mirrorParts.delete(cell);
          continue;
        }
      }
      parts.group.scale.setScalar(Math.max(0.001, scale));
      parts.group.position.y = Math.sin(t * 1.5 + cell) * 0.015;
      const turn = easeOutCubic(clamp01((t - parts.turnedAt) / 0.32));
      parts.pivot.rotation.y = parts.angleFrom + (parts.angleTo - parts.angleFrom) * turn;
      const lit = this.reached.has(cell) && parts.dying === null;
      const pulse = 0.75 + 0.25 * Math.sin(t * 5 + cell);
      parts.glint.material.opacity = lit ? pulse : 0;
      parts.glint.scale.setScalar(lit ? 0.55 + 0.15 * pulse : 0.4);
    }

    if (this.guideCell !== null) {
      const pulse = 0.5 + 0.5 * Math.sin(t * 4);
      this.guideArrow.position.y = 0.75 + pulse * 0.18;
      this.guideArrow.rotation.y = t * 1.5;
      const square = this.guideGroup.children[0];
      if (square) square.scale.setScalar(0.92 + pulse * 0.1);
    }

    this.stepBeam(t);

    for (let i = this.effects.length - 1; i >= 0; i--) {
      const effect = this.effects[i];
      if (effect && !effect(t)) this.effects.splice(i, 1);
    }

    // A slow swing of the camera to show off the lit coast.
    const swing = t - this.celebratedAt;
    if (swing >= 0 && swing < 2.6) {
      const angle = Math.sin((swing / 2.6) * Math.PI) * 0.12;
      const offset = this.cameraHome.clone().sub(this.target).applyAxisAngle(UP, angle);
      this.camera.position.copy(this.target).add(offset);
      this.camera.lookAt(this.target);
    } else if (!this.camera.position.equals(this.cameraHome)) {
      this.camera.position.copy(this.cameraHome);
      this.camera.lookAt(this.target);
    }
  }
}
