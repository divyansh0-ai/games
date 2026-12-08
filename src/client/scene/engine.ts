import {
  ACESFilmicToneMapping,
  AdditiveBlending,
  BackSide,
  Color,
  DirectionalLight,
  Float32BufferAttribute,
  Fog,
  Group,
  HalfFloatType,
  HemisphereLight,
  MathUtils,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  Plane,
  PMREMGenerator,
  PointLight,
  Raycaster,
  Scene,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
  UnsignedByteType,
  Vector2,
  Vector3,
  WebGLRenderTarget,
  WebGLRenderer,
} from 'three';
import type { CanvasTexture, Object3D, Texture } from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import type { Board, Dir, Mirror, Mirrors } from '../../shared/coast.ts';
import { STEP, cellXY } from '../../shared/coast.ts';
import type { Trace } from '../../shared/beam.ts';
import type { Sky } from '../../shared/sky.ts';
import { BeamLayer, buildSegments, lampPoint, tileCentre } from './beam.ts';
import { Ripples, Sparkles } from './effects.ts';
import type { Crystal, Kit, Lighthouse, MirrorRig, Pirate, Pointer, Rock, Ship } from './models.ts';
import {
  BEAM_Y,
  CRYSTAL_DIM,
  CRYSTAL_LIT,
  LIGHT,
  createKit,
  makeCrystal,
  makeLighthouse,
  makeMirror,
  makePirate,
  makePointer,
  makeRock,
  makeShip,
  paintPirate,
  paintShip,
  seeded,
  shipDesign,
} from './models.ts';
import type { Scenery } from './scenery.ts';
import { makeScenery } from './scenery.ts';
import type { SkyStyle } from '../../shared/skies.ts';
import { SKY_STYLES, liveStyle } from '../../shared/skies.ts';
import type { Bolt, Flock, Rain } from './weather.ts';
import { makeBolt, makeFlock, makeRain } from './weather.ts';
import {
  alertTexture,
  arrowTexture,
  birdTexture,
  numberTexture,
  radialTexture,
  skullTexture,
  starTexture,
} from './textures.ts';
import type { Water } from './water.ts';
import { createWater, paintSea, tint } from './water.ts';

// Everything the coast shows. The engine compares each update with the last
// one and animates what changed.
export type SceneState = {
  board: Board;
  trace: Trace;
  mirrors: Mirrors;
  // Other players' mirror counts per cell, or null to hide them.
  heat: Readonly<Record<string, number>> | null;
  // In the editor every tile can be tapped, not just water.
  editing: boolean;
  // A tile to point at for a first-time player.
  guide: number | null;
  // The time of day and weather.
  sky: Sky;
  // Whether the sky follows the player's clock (today's coast) or keeps the
  // coast's own sky.
  clock: boolean;
};

export type SceneEvents = {
  // The beam has just reached a ship.
  onShipLit: (cell: number) => void;
  // The beam has reached every ship.
  onAllLit: () => void;
  // The beam has just reached a pirate ship.
  onPirateSpotted: (cell: number) => void;
  // Lightning has struck; thunder follows.
  onLightning: () => void;
  // The solve's celebration (ships sailing home) has finished.
  onCelebrationEnd: () => void;
  // WebGL stopped working (for example the GPU was reset).
  onLost: () => void;
};

// The page's background (#0a1424): the coast fades into it at the edges.
const PAGE = new Color('#0a1424');
const PAGE_SRGB = new Vector3(10 / 255, 20 / 255, 36 / 255);
const ELEVATION = MathUtils.degToRad(56);
const FOV = 34;
// Room left around the board, in normalised screen units (2 across).
const MARGIN = 0.05;
const MOON = new Vector3(-0.45, 0.78, -0.55).normalize();
const WHITE_SPLASH = new Color(0.55, 0.75, 1.0);
const GOLD_RING = new Color(1.6, 1.1, 0.35);
const SPARK = new Color(2.6, 1.8, 0.7);
const ALARM_RING = new Color(1.7, 0.28, 0.16);
const SMOKE = new Color(0.5, 0.5, 0.56);

const INTRO_MS = 380;

// The same coast always gets the same islands.
const seedOf = (board: Board) => {
  let hash = 7;
  board.tiles.forEach((kind, cell) => {
    if (kind !== 'water') hash = (Math.imul(hash, 31) + cell * 7 + kind.length) >>> 0;
  });
  return hash;
};

// A CSS hex colour as sRGB numbers from 0 to 1, for the edge pass.
const srgbOf = (hex: string): [number, number, number] => {
  const value = Number.parseInt(hex.slice(1, 7), 16);
  return [((value >> 16) & 255) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255];
};

const easeOutBack = (t: number) => {
  const c = 1.9;
  return 1 + (c + 1) * (t - 1) ** 3 + c * (t - 1) ** 2;
};
const easeInBack = (t: number) => 2.7 * t ** 3 - 1.7 * t ** 2;
const easeOutCubic = (t: number) => 1 - (1 - t) ** 3;
const clamp01 = (t: number) => Math.min(1, Math.max(0, t));
// Moves `value` towards `target` at a rate that does not depend on frame rate.
const approach = (value: number, target: number, rate: number, dt: number) =>
  value + (target - value) * (1 - Math.exp(-rate * dt));

const mirrorAngle = (mirror: Mirror) => (mirror === '/' ? Math.PI / 4 : -Math.PI / 4);

const facingAngle = (facing: Dir) => {
  const [dx, dz] = STEP[facing];
  return Math.atan2(-dz, dx);
};

type Tile =
  | { kind: 'lighthouse'; facing: Dir; model: Lighthouse }
  | { kind: 'rock'; model: Rock }
  | { kind: 'crystal'; model: Crystal }
  | { kind: 'ship'; model: Ship }
  | { kind: 'pirate'; model: Pirate };

type Pop = {
  start: number;
  duration: number;
  from: number;
  to: number;
  ease: (t: number) => number;
  done?: () => void;
};

type Turn = { start: number; duration: number; from: number; to: number };

type PlacedMirror = {
  model: MirrorRig;
  mirror: Mirror;
  angle: number;
  turn: Turn | null;
  // Bright for a moment when the beam first strikes it.
  flash: number;
};

const EDGE_SHADER = {
  uniforms: {
    tDiffuse: { value: null },
    uPage: { value: PAGE_SRGB },
    uFade: { value: 0.028 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  // Runs after tone mapping, so the edges match the page colour exactly.
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform vec3 uPage;
    uniform float uFade;
    varying vec2 vUv;
    void main() {
      vec4 color = texture2D(tDiffuse, vUv);
      vec2 edge = min(vUv, 1.0 - vUv);
      float fade = smoothstep(0.0, uFade, min(edge.x, edge.y));
      vec3 col = mix(uPage, color.rgb, fade);
      float n = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
      gl_FragColor = vec4(col + (n - 0.5) / 255.0, 1.0);
    }
  `,
};

// A small sky for the mirrors and crystals to reflect: night blue with the
// moon on one side and the lamp's warmth on the other.
const nightEnvironment = (renderer: WebGLRenderer): Texture => {
  const scene = new Scene();
  const geometry = new SphereGeometry(10, 32, 16);
  const position = geometry.getAttribute('position');
  const colors: number[] = [];
  const low = new Color(0.01, 0.016, 0.035);
  const high = new Color(0.16, 0.24, 0.42);
  const color = new Color();
  for (let i = 0; i < position.count; i++) {
    const t = clamp01((position.getY(i) / 10 + 0.15) / 1.15);
    color.copy(low).lerp(high, t ** 0.7);
    colors.push(color.r, color.g, color.b);
  }
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  const skyMaterial = new MeshBasicMaterial({ side: BackSide, vertexColors: true });
  scene.add(new Mesh(geometry, skyMaterial));

  const glowGeometry = new SphereGeometry(1, 16, 8);
  const moonMaterial = new MeshBasicMaterial({ color: new Color(5, 5.6, 7) });
  const moon = new Mesh(glowGeometry, moonMaterial);
  moon.position.copy(MOON).multiplyScalar(8.5);
  scene.add(moon);
  const lampMaterial = new MeshBasicMaterial({ color: new Color(6, 3.4, 1.1) });
  const lamp = new Mesh(glowGeometry, lampMaterial);
  lamp.position.set(5, 3, 6);
  lamp.scale.setScalar(1.6);
  scene.add(lamp);

  const pmrem = new PMREMGenerator(renderer);
  const texture = pmrem.fromScene(scene, 0.03).texture;
  pmrem.dispose();
  geometry.dispose();
  glowGeometry.dispose();
  skyMaterial.dispose();
  moonMaterial.dispose();
  lampMaterial.dispose();
  return texture;
};

// Asking for WebGL 2 without keeping the context, to choose the flat board
// before trying to build the scene.
export const webglAvailable = (): boolean => {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2');
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    return gl !== null;
  } catch {
    return false;
  }
};

export class CoastEngine {
  private readonly host: HTMLElement;
  private readonly events: SceneEvents;
  private readonly canvas: HTMLCanvasElement;
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(FOV, 1, 0.1, 200);
  private readonly composer: EffectComposer;
  private readonly bloom: UnrealBloomPass;
  private readonly edge: ShaderPass;
  private readonly keyLight: DirectionalLight;
  private readonly fillLight: DirectionalLight;
  private readonly skyLight: HemisphereLight;
  private readonly kit: Kit;
  private readonly radial: CanvasTexture;
  private readonly star: CanvasTexture;
  private readonly arrow: CanvasTexture;
  private readonly skull: CanvasTexture;
  private readonly alert: CanvasTexture;
  private readonly bird: CanvasTexture;
  private readonly environment: Texture;
  private readonly beam: BeamLayer;
  private readonly ripples: Ripples;
  private readonly sparkles: Sparkles;
  private readonly lamp: PointLight;
  private readonly objects = new Group();
  private readonly heatGroup = new Group();
  private readonly sparks = new Group();
  private readonly raycaster = new Raycaster();
  private readonly waterPlane = new Plane(new Vector3(0, 1, 0), 0);
  private readonly resizeObserver: ResizeObserver;
  private readonly reducedMotion: boolean;
  private water: Water;
  private boardSize = 7;

  private state: SceneState | null = null;
  private readonly tiles = new Map<number, Tile>();
  private readonly mirrors = new Map<number, PlacedMirror>();
  private readonly pickable = new Map<Object3D, number>();
  private readonly pops = new Map<Object3D, Pop>();
  private lighthouse: Lighthouse | null = null;
  private lighthouseTurn: Turn | null = null;
  private pointer: Pointer | null = null;
  private readonly numberTextures = new Map<number, CanvasTexture>();
  private readonly heatMaterials: Array<MeshBasicMaterial | SpriteMaterial> = [];
  private readonly sparkSprites: Sprite[] = [];
  private readonly sparkMaterial: SpriteMaterial;

  // Ships the player has seen lit (and heard the horn for) that are still lit.
  private readonly litShips = new Set<number>();
  // Pirate ships the player has seen the light reach that still see it.
  private readonly spotted = new Set<number>();
  private readonly crystalsHit = new Set<number>();
  private readonly mirrorsHit = new Set<number>();
  // Mirror count of the last celebrated solve, or null if not solved.
  private celebrated: number | null = null;
  private celebrationAt = -Infinity;
  private celebrationEnd: number | null = null;
  private swinging = false;
  // After a solve, the lit ships sail home to the lighthouse and the camera
  // follows the first of them.
  private voyage: {
    start: number;
    ships: Array<{ cell: number; ship: Ship; from: Vector3; to: Vector3; turn: number }>;
  } | null = null;
  // Screen space taken by bars over the canvas (CSS pixels), so the board
  // fits between them.
  private insets = { top: 0, bottom: 0 };
  private solveGlow = 0;

  // The sky and the weather and scenery that go with it.
  private style: SkyStyle = SKY_STYLES.night;
  private sky: Sky = 'night';
  private clock = true;
  private clockAt = 0;
  private scenery: Scenery | null = null;
  private scenerySeed = 1;
  private rain: Rain | null = null;
  private bolt: Bolt | null = null;
  private flock: Flock | null = null;
  private readonly weatherRandom = seeded(97);
  private nextStrike = 0;
  private strikeAt = -Infinity;
  // A shooting star, in the reflected sky's coordinates (see water.ts).
  private meteor: { x: number; y: number; dx: number; dy: number; start: number } | null = null;
  private nextMeteor = 0;

  private hoverCell: number | null = null;
  private hoverAmount = 0;
  private guideAmount = 0;

  private size = { width: 1, height: 1 };
  private distance = 20;
  private offset = { x: 0, y: 0 };
  private pixelRatio: number;
  private frame = 0;
  private last = 0;
  private running = false;
  private disposed = false;
  private readonly frameTimes: number[] = [];
  private adaptive: boolean;

  constructor(host: HTMLElement, events: SceneEvents) {
    this.host = host;
    this.events = events;
    this.canvas = document.createElement('canvas');
    this.canvas.style.display = 'block';
    this.canvas.style.width = '100%';
    this.canvas.style.height = '100%';
    this.canvas.setAttribute('aria-hidden', 'true');

    this.renderer = new WebGLRenderer({
      canvas: this.canvas,
      antialias: false,
      alpha: false,
      stencil: false,
      powerPreference: 'high-performance',
    });
    this.pixelRatio = Math.min(2, window.devicePixelRatio || 1);
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.outputColorSpace = SRGBColorSpace;
    host.appendChild(this.canvas);

    this.reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    this.adaptive = readQualityOverride() !== 'high';

    // Bloom needs colours brighter than white, so render in half floats when
    // the device can, with MSAA for smooth edges.
    const extensions = this.renderer.extensions;
    const halfFloat =
      extensions.has('EXT_color_buffer_half_float') || extensions.has('EXT_color_buffer_float');
    const target = new WebGLRenderTarget(1, 1, {
      type: halfFloat ? HalfFloatType : UnsignedByteType,
      samples: Math.min(4, this.renderer.capabilities.maxSamples),
    });
    this.composer = new EffectComposer(this.renderer, target);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new Vector2(1, 1), 0.6, 0.1, 0.9);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
    this.edge = new ShaderPass(EDGE_SHADER);
    this.composer.addPass(this.edge);

    this.scene.background = PAGE.clone();
    this.radial = radialTexture();
    this.star = starTexture();
    this.arrow = arrowTexture();
    this.skull = skullTexture();
    this.alert = alertTexture();
    this.bird = birdTexture();
    this.environment = nightEnvironment(this.renderer);
    this.kit = createKit(this.radial, this.environment, this.skull);

    // The moon, behind the coast, rims things in cool light; a softer light
    // from the player's side shows their fronts.
    // (Each sky sets their colours: see applySky.)
    this.keyLight = new DirectionalLight(new Color('#b9cdfb'), 1.7);
    this.keyLight.position.copy(MOON).multiplyScalar(10);
    this.fillLight = new DirectionalLight(new Color('#c9d6f2'), 1.8);
    this.fillLight.position.set(-3, 7, 8);
    this.skyLight = new HemisphereLight(new Color('#45679c'), new Color('#0a1222'), 1.0);
    this.lamp = new PointLight(new Color('#ffc46b'), 0, 10, 1.2);
    this.scene.add(this.keyLight, this.fillLight, this.skyLight, this.lamp);

    this.water = createWater(7, this.style);
    this.scene.add(this.water.mesh);
    this.beam = new BeamLayer(16 * 7 * 7);
    this.ripples = new Ripples(this.kit.geo.ring);
    this.sparkles = new Sparkles(this.star);
    this.sparkMaterial = new SpriteMaterial({
      map: this.radial,
      color: new Color(2.4, 1.5, 0.6),
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
    });
    this.scene.add(
      this.objects,
      this.heatGroup,
      this.beam.group,
      this.ripples.group,
      this.sparkles.points,
      this.sparks
    );

    this.canvas.addEventListener('webglcontextlost', this.onContextLost);
    document.addEventListener('visibilitychange', this.onVisibility);
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(host);
    this.resize();
    this.start();
  }

  // ---- Public API -------------------------------------------------------

  update(state: SceneState) {
    if (this.disposed) return;
    const now = performance.now();
    const previous = this.state;
    this.state = state;
    const first = previous === null;

    if (state.board.size !== this.boardSize) this.resetBoard(state.board.size);
    if (first) this.scenerySeed = seedOf(state.board);
    if (first || previous.sky !== state.sky || previous.clock !== state.clock) {
      this.applySky(state.sky, state.clock);
    }
    if (first || previous.board !== state.board) this.syncTiles(state.board, now, first);
    if (first || previous.mirrors !== state.mirrors) this.syncMirrors(state.mirrors, now);
    if (
      first ||
      previous.trace !== state.trace ||
      previous.board !== state.board ||
      previous.mirrors !== state.mirrors
    ) {
      this.syncBeam(state, now, first);
    }
    if (first || previous.heat !== state.heat || previous.board !== state.board) {
      this.syncHeat(state.heat, state.board);
    }
    if (first || previous.guide !== state.guide) this.syncGuide(state.guide, state.board);
    if (this.hoverCell !== null && !this.canTap(this.hoverCell)) this.hoverCell = null;
    this.start();
  }

  // The tile under a point on the screen, if it can be tapped. Things on the
  // coast are tested first, since a mirror or a mast can stand in front of
  // the tile behind it; if that thing's tile can't be tapped, the water
  // under the point decides.
  cellAt(clientX: number, clientY: number): number | null {
    if (!this.state) return null;
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;
    const ndc = new Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1
    );
    this.raycaster.setFromCamera(ndc, this.camera);
    const [hit] = this.raycaster.intersectObjects([...this.pickable.keys()], true);
    if (hit) {
      const cell = this.cellOf(hit.object);
      if (cell !== null && this.canTap(cell)) return cell;
    }
    const point = this.raycaster.ray.intersectPlane(this.waterPlane, new Vector3());
    if (!point) return null;
    const cell = this.cellFromWorld(point.x, point.z);
    return cell !== null && this.canTap(cell) ? cell : null;
  }

  // Bars drawn over the top and bottom of the canvas; the board fits between.
  setInsets(top: number, bottom: number) {
    if (top === this.insets.top && bottom === this.insets.bottom) return;
    this.insets = { top, bottom };
    this.fit();
    if (!this.running && this.state) this.composer.render(0);
  }

  // Highlights a tile (for a mouse hover or keyboard focus), or none.
  setHover(cell: number | null) {
    this.hoverCell = cell !== null && this.canTap(cell) ? cell : null;
    if (this.hoverCell !== null) {
      const { x, z } = tileCentre(this.boardSize, this.hoverCell);
      this.water.uniforms.uHover.value.x = x;
      this.water.uniforms.uHover.value.y = z;
    }
    this.start();
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.stop();
    this.resizeObserver.disconnect();
    document.removeEventListener('visibilitychange', this.onVisibility);
    this.canvas.removeEventListener('webglcontextlost', this.onContextLost);

    for (const tile of this.tiles.values()) tile.model.dispose();
    for (const placed of this.mirrors.values()) placed.model.dispose();
    this.pointer?.dispose();
    this.clearHeat();
    for (const texture of this.numberTextures.values()) texture.dispose();
    this.sparkMaterial.dispose();
    this.water.dispose();
    this.beam.dispose();
    this.ripples.dispose();
    this.sparkles.dispose();
    this.kit.dispose();
    this.radial.dispose();
    this.star.dispose();
    this.arrow.dispose();
    this.skull.dispose();
    this.alert.dispose();
    this.bird.dispose();
    this.clearWeather();
    this.scenery?.dispose();
    this.environment.dispose();
    for (const pass of this.composer.passes) pass.dispose();
    this.composer.dispose();
    this.renderer.dispose();
    // Frees the GPU context now rather than whenever the page lets it go.
    if (!this.renderer.getContext().isContextLost()) this.renderer.forceContextLoss();
    this.canvas.remove();
  }

  // ---- Loop ------------------------------------------------------------

  private start() {
    if (this.running || this.disposed || document.hidden) return;
    this.running = true;
    this.last = performance.now();
    this.frame = requestAnimationFrame(this.loop);
  }

  private stop() {
    this.running = false;
    cancelAnimationFrame(this.frame);
  }

  private readonly loop = (time: number) => {
    if (!this.running) return;
    const dt = Math.min(0.1, Math.max(0, (time - this.last) / 1000));
    this.last = time;
    this.tick(performance.now(), dt);
    this.composer.render(dt);
    this.measure(dt);
    this.frame = requestAnimationFrame(this.loop);
  };

  private readonly onVisibility = () => {
    if (document.hidden) this.stop();
    else this.start();
  };

  private readonly onContextLost = (event: Event) => {
    event.preventDefault();
    if (this.disposed) return;
    this.stop();
    this.events.onLost();
  };

  // Lowers the resolution, then turns off bloom, on devices that can't keep
  // up. Set localStorage "lightkeeper.quality" to "high" to keep full quality.
  private measure(dt: number) {
    if (!this.adaptive) return;
    this.frameTimes.push(dt);
    if (this.frameTimes.length < 90) return;
    const sorted = this.frameTimes.slice(20).sort((a, b) => a - b);
    this.frameTimes.length = 0;
    const median = sorted[Math.floor(sorted.length / 2)] ?? 0;
    if (median < 0.028) {
      this.adaptive = false;
      return;
    }
    if (this.pixelRatio > 1.25) {
      this.pixelRatio = Math.max(1, this.pixelRatio * 0.7);
      this.resize();
    } else if (this.bloom.enabled) {
      this.bloom.enabled = false;
    } else {
      this.adaptive = false;
    }
  }

  private resize() {
    if (this.disposed) return;
    const rect = this.host.getBoundingClientRect();
    const width = Math.max(1, Math.round(rect.width));
    const height = Math.max(1, Math.round(rect.height));
    this.size = { width, height };
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.setSize(width, height, false);
    this.composer.setPixelRatio(this.pixelRatio);
    this.composer.setSize(width, height);
    this.fit();
    if (!this.running && this.state) this.composer.render(0);
  }

  // ---- Camera ----------------------------------------------------------

  private direction(azimuth: number, elevation: number) {
    return new Vector3(
      Math.sin(azimuth) * Math.cos(elevation),
      Math.sin(elevation),
      Math.cos(azimuth) * Math.cos(elevation)
    );
  }

  // The camera looks down at about 56°. Binary search for the distance at
  // which the board (and room above its back row for tall things) just fits,
  // then shift the view so it sits in the middle.
  private fit() {
    const { width, height } = this.size;
    const half = Math.max(this.boardSize, 3) / 2;
    const points = [
      new Vector3(-half, 0, -half),
      new Vector3(half, 0, -half),
      new Vector3(-half, 0, half),
      new Vector3(half, 0, half),
      new Vector3(-half + 0.5, 1.1, -half + 0.5),
      new Vector3(half - 0.5, 1.1, -half + 0.5),
    ];
    const camera = this.camera;
    camera.aspect = width / height;
    camera.clearViewOffset();
    const direction = this.direction(0, ELEVATION);
    const box = (distance: number) => {
      camera.position.copy(direction).multiplyScalar(distance);
      camera.lookAt(0, 0, 0);
      camera.updateMatrixWorld();
      camera.updateProjectionMatrix();
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      const v = new Vector3();
      for (const point of points) {
        v.copy(point).project(camera);
        minX = Math.min(minX, v.x);
        maxX = Math.max(maxX, v.x);
        minY = Math.min(minY, v.y);
        maxY = Math.max(maxY, v.y);
      }
      return { minX, minY, maxX, maxY };
    };
    const room = 2 * (1 - MARGIN);
    // Between the bars: the board's height must fit there, centred on it.
    const top = Math.min(this.insets.top, height * 0.4);
    const bottom = Math.min(this.insets.bottom, height * 0.4);
    const roomY = room * ((height - top - bottom) / height);
    const centreY = (bottom - top) / height;
    let near = 2;
    let far = 200;
    for (let i = 0; i < 32; i++) {
      const mid = (near + far) / 2;
      const b = box(mid);
      if (b.maxX - b.minX <= room && b.maxY - b.minY <= roomY) far = mid;
      else near = mid;
    }
    this.distance = far;
    if (this.scene.fog instanceof Fog) {
      this.scene.fog.near = far + this.style.fogNear;
      this.scene.fog.far = far + this.style.fogFar;
    }
    const b = box(far);
    this.offset = {
      x: ((b.minX + b.maxX) / 2) * (width / 2),
      y: -((b.minY + b.maxY) / 2 - centreY) * (height / 2),
    };
    this.placeCamera(0, 0);
  }

  private placeCamera(azimuth: number, dip: number) {
    const { width, height } = this.size;
    this.camera.position.copy(this.direction(azimuth, ELEVATION + dip)).multiplyScalar(this.distance);
    this.camera.lookAt(0, 0, 0);
    this.camera.setViewOffset(width, height, this.offset.x, this.offset.y, width, height);
    this.camera.updateMatrixWorld();
  }

  // ---- Board -----------------------------------------------------------

  private resetBoard(size: number) {
    for (const [cell] of this.tiles) this.removeTile(cell, performance.now(), false);
    this.scene.remove(this.water.mesh);
    this.water.dispose();
    this.water = createWater(size, this.style);
    this.scene.add(this.water.mesh);
    this.boardSize = size;
    if (this.scenery) this.buildScenery();
    this.fit();
  }

  // ---- Skies and weather ----------------------------------------------

  private applySky(sky: Sky, clock: boolean) {
    this.sky = sky;
    this.clock = clock;
    this.paintSky(liveStyle(sky, new Date(), clock));
    this.buildScenery();
    this.buildWeather();
  }

  // Which weather a sky brings; when it changes as the day goes by, the
  // weather is rebuilt (birds come out in the morning, shooting stars at night).
  private static weatherOf(style: SkyStyle) {
    return `${style.rain > 0}${style.lightning}${style.meteors}${style.birds}`;
  }

  // Follows the clock: called every couple of seconds.
  private followClock(now: number) {
    if (this.sky === 'storm' || !this.clock || now - this.clockAt < 2000) return;
    this.clockAt = now;
    const next = liveStyle(this.sky, new Date());
    const weatherChanged = CoastEngine.weatherOf(next) !== CoastEngine.weatherOf(this.style);
    this.paintSky(next);
    if (weatherChanged) this.buildWeather();
  }

  private paintSky(style: SkyStyle) {
    this.style = style;
    paintSea(this.water.uniforms, style);
    this.keyLight.color.set(style.key);
    this.keyLight.intensity = style.keyIntensity;
    this.keyLight.position.set(...style.keyDir).normalize().multiplyScalar(10);
    this.fillLight.color.set(style.fill);
    this.fillLight.intensity = style.fillIntensity;
    this.skyLight.color.set(style.above);
    this.skyLight.groundColor.set(style.below);
    this.skyLight.intensity = style.ambient;
    this.renderer.toneMappingExposure = style.exposure;
    this.bloom.strength = style.bloom;
    this.scene.background = new Color(style.page);
    if (this.scene.fog instanceof Fog) {
      this.scene.fog.color.copy(tint(style.haze));
      this.scene.fog.near = this.distance + style.fogNear;
      this.scene.fog.far = this.distance + style.fogFar;
    } else {
      this.scene.fog = new Fog(tint(style.haze), this.distance + style.fogNear, this.distance + style.fogFar);
    }
    const page = this.edge.uniforms.uPage;
    if (page) page.value = new Vector3(...srgbOf(style.page));
  }

  private buildScenery() {
    if (this.scenery) {
      this.scene.remove(this.scenery.group);
      this.scenery.dispose();
    }
    this.scenery = makeScenery(this.boardSize, this.scenerySeed, this.clock ? this.sky !== 'storm' : this.style.snow, this.radial);
    this.scene.add(this.scenery.group);
  }

  private clearWeather() {
    for (const object of [this.rain?.lines, this.bolt?.group, this.flock?.group]) {
      if (object) this.scene.remove(object);
    }
    this.rain?.dispose();
    this.bolt?.dispose();
    this.flock?.dispose();
    this.rain = null;
    this.bolt = null;
    this.flock = null;
  }

  private buildWeather() {
    this.clearWeather();
    const style = this.style;
    const now = performance.now();
    if (style.rain > 0) {
      this.rain = makeRain(this.reducedMotion ? 250 : 650, this.weatherRandom);
      this.scene.add(this.rain.lines);
    }
    // No lightning for players who ask for less motion: it flashes.
    if (style.lightning && !this.reducedMotion) {
      this.bolt = makeBolt();
      this.scene.add(this.bolt.group);
      this.nextStrike = now + 2200 + this.weatherRandom() * 2500;
    }
    if (style.birds > 0) {
      this.flock = makeFlock(style.birds, this.bird, style.birdColor, this.weatherRandom);
      this.scene.add(this.flock.group);
    }
    this.meteor = null;
    this.nextMeteor = now + 2500;
    this.water.uniforms.uMeteorFade.value = 0;
    this.water.uniforms.uFlash.value = 0;
  }

  // Rain, lightning, shooting stars and birds, each frame.
  private tickWeather(now: number, seconds: number) {
    this.followClock(now);
    const style = this.style;
    this.scenery?.tick(seconds);
    this.flock?.tick(seconds);
    const rainTime = this.rain?.material.uniforms.uTime;
    if (rainTime) rainTime.value = seconds;

    // Lightning: a flash and a flicker, the bolt, and (from the page) thunder.
    let flash = 0;
    if (this.bolt) {
      if (now >= this.nextStrike) {
        this.strikeAt = now;
        this.nextStrike = now + 5500 + this.weatherRandom() * 7000;
        const half = this.boardSize / 2;
        this.bolt.strike((this.weatherRandom() - 0.5) * 9, -(half + 1.4 + this.weatherRandom() * 2.4), this.weatherRandom);
        this.events.onLightning();
      }
      const since = (now - this.strikeAt) / 1000;
      const pulse = (at: number, amount: number) => (since >= at ? amount * Math.exp(-(since - at) * 11) : 0);
      flash = since < 2 ? pulse(0, 1) + pulse(0.17, 0.7) : 0;
      this.bolt.setOpacity(Math.min(1, flash * 1.3));
    }
    this.water.uniforms.uFlash.value = flash * 0.4;
    this.skyLight.intensity = style.ambient + flash * 1.1;
    this.keyLight.intensity = style.keyIntensity + flash * 0.7;

    // Now and then a shooting star crosses the sky, seen in the water.
    if (style.meteors && !this.reducedMotion) {
      const random = this.weatherRandom;
      if (!this.meteor && now >= this.nextMeteor) {
        const flip = random() < 0.5 ? -1 : 1;
        // Across the open sea in front of the board, where there is most of it.
        this.meteor = {
          x: flip * (-0.36 + random() * 0.08),
          y: -0.34 + random() * 0.1,
          dx: flip * (0.42 + random() * 0.15),
          dy: 0.02 + random() * 0.05,
          start: now,
        };
        this.nextMeteor = now + 3500 + random() * 6500;
      }
      const meteor = this.meteor;
      if (meteor) {
        const t = (now - meteor.start) / 950;
        if (t >= 1) {
          this.meteor = null;
          this.water.uniforms.uMeteorFade.value = 0;
        } else {
          const length = Math.hypot(meteor.dx, meteor.dy);
          const tail = Math.min(0.2, length * t);
          this.water.uniforms.uMeteor.value.set(
            meteor.x + meteor.dx * t,
            meteor.y + meteor.dy * t,
            (meteor.dx / length) * tail,
            (meteor.dy / length) * tail
          );
          this.water.uniforms.uMeteorFade.value = Math.sin(Math.PI * t);
        }
      }
    }
  }

  private place(object: Object3D, cell: number) {
    const { x, z } = tileCentre(this.boardSize, cell);
    object.position.set(x, 0, z);
  }

  private popIn(root: Object3D, now: number, delay: number, duration: number) {
    root.scale.setScalar(0.0001);
    this.pops.set(root, { start: now + delay, duration, from: 0.0001, to: 1, ease: easeOutBack });
  }

  private popOut(root: Object3D, now: number, done: () => void) {
    const from = root.scale.x;
    this.pops.set(root, { start: now, duration: 200, from, to: 0.0001, ease: easeInBack, done });
  }

  private syncTiles(board: Board, now: number, intro: boolean) {
    const origin = board.lighthouse.cell >= 0 ? board.lighthouse.cell : Math.floor(board.tiles.length / 2);
    const [ox, oy] = cellXY(board.size, origin);

    board.tiles.forEach((kind, cell) => {
      const existing = this.tiles.get(cell);
      const facing = board.lighthouse.facing;
      if (existing && existing.kind === kind) {
        if (existing.kind === 'lighthouse' && existing.facing !== facing) {
          const from = existing.model.head.rotation.y;
          let to = facingAngle(facing);
          // Turn the short way round (always a quarter turn in the editor).
          while (to - from > Math.PI) to -= Math.PI * 2;
          while (from - to > Math.PI) to += Math.PI * 2;
          this.lighthouseTurn = { start: now, duration: 320, from, to };
          existing.facing = facing;
        }
        return;
      }
      if (existing) this.removeTile(cell, now, true);
      if (kind === 'water') return;

      const [x, y] = cellXY(board.size, cell);
      const delay = intro ? 60 + (Math.abs(x - ox) + Math.abs(y - oy)) * 26 : 0;
      const seed = cell * 7 + board.size;
      let tile: Tile;
      if (kind === 'lighthouse') {
        const model = makeLighthouse(this.kit);
        model.head.rotation.y = facingAngle(facing);
        this.lighthouse = model;
        this.lighthouseTurn = null;
        tile = { kind, facing, model };
      } else if (kind === 'rock') {
        tile = { kind, model: makeRock(this.kit, seed) };
      } else if (kind === 'crystal') {
        tile = { kind, model: makeCrystal(this.kit, seed) };
      } else if (kind === 'pirate') {
        tile = { kind, model: makePirate(this.kit, seed, this.alert) };
      } else {
        const order = board.ships.indexOf(cell) + Math.max(0, board.lighthouse.cell);
        tile = { kind, model: makeShip(this.kit, seed, shipDesign(order)) };
      }
      const root = tile.model.root;
      this.place(root, cell);
      this.objects.add(root);
      this.pickable.set(root, cell);
      this.tiles.set(cell, tile);
      this.popIn(root, now, delay, intro ? 460 : 280);
      if (!intro) {
        const { x: wx, z: wz } = tileCentre(board.size, cell);
        this.ripples.spawn(wx, wz, now, WHITE_SPLASH, 0.7, 700, 0.5);
      }
    });
  }

  private removeTile(cell: number, now: number, animate: boolean) {
    const tile = this.tiles.get(cell);
    if (!tile) return;
    this.tiles.delete(cell);
    this.pickable.delete(tile.model.root);
    if (tile.kind === 'lighthouse' && this.lighthouse === tile.model) this.lighthouse = null;
    if (tile.kind === 'ship') this.litShips.delete(cell);
    if (tile.kind === 'pirate') this.spotted.delete(cell);
    const done = () => {
      this.objects.remove(tile.model.root);
      tile.model.dispose();
    };
    if (animate) this.popOut(tile.model.root, now, done);
    else done();
  }

  private syncMirrors(mirrors: Mirrors, now: number) {
    for (const [cell, mirror] of mirrors) {
      const placed = this.mirrors.get(cell);
      if (!placed) {
        const model = makeMirror(this.kit, cell);
        this.place(model.root, cell);
        model.rig.rotation.y = mirrorAngle(mirror);
        this.objects.add(model.root);
        this.pickable.set(model.root, cell);
        this.popIn(model.root, now, 0, 300);
        this.mirrors.set(cell, { model, mirror, angle: mirrorAngle(mirror), turn: null, flash: 0 });
        const { x, z } = tileCentre(this.boardSize, cell);
        this.ripples.spawn(x, z, now, WHITE_SPLASH, 0.75, 650, 0.7);
      } else if (placed.mirror !== mirror) {
        // A three-quarter spin lands on the other diagonal.
        const from = placed.angle;
        const to = from + (mirror === '\\' ? -1.5 : 1.5) * Math.PI;
        placed.turn = { start: now, duration: 380, from, to };
        placed.angle = to;
        placed.mirror = mirror;
      }
    }
    for (const [cell, placed] of this.mirrors) {
      if (mirrors.has(cell)) continue;
      this.mirrors.delete(cell);
      this.pickable.delete(placed.model.root);
      this.mirrorsHit.delete(cell);
      this.popOut(placed.model.root, now, () => {
        this.objects.remove(placed.model.root);
        placed.model.dispose();
      });
      const { x, z } = tileCentre(this.boardSize, cell);
      this.ripples.spawn(x, z, now, WHITE_SPLASH, 0.55, 500, 0.45);
    }
  }

  private syncBeam(state: SceneState, now: number, intro: boolean) {
    const { board, trace, mirrors } = state;
    const segments = board.lighthouse.cell >= 0 ? buildSegments(board, trace, mirrors) : [];
    this.beam.set(segments, now, intro ? INTRO_MS : 0);
    for (const cell of this.litShips) {
      if (!trace.litShips.has(cell)) this.litShips.delete(cell);
    }
    for (const cell of this.spotted) {
      if (!trace.spotted.has(cell)) this.spotted.delete(cell);
    }
    if (!trace.solved) {
      this.celebrated = null;
      this.endVoyage(false);
    }
    this.refreshReach();
  }

  // Works out what the revealed part of the beam touches: the light on the
  // water, crystals, mirrors and the rocks it stops at.
  private refreshReach() {
    const size = this.boardSize;
    const arms = this.water.arms;
    arms.fill(0);
    this.crystalsHit.clear();
    this.mirrorsHit.clear();
    const impacts: Vector3[] = [];
    for (const segment of this.beam.lit()) {
      if (segment.cell >= 0 && segment.arm >= 0) {
        const [x, y] = cellXY(size, segment.cell);
        arms[(y * size + x) * 4 + segment.arm] = 255;
      }
      if (segment.reach === 'crystal') this.crystalsHit.add(segment.cell);
      if (segment.reach === 'mirror') this.mirrorsHit.add(segment.cell);
      if (segment.reach === 'rock') impacts.push(segment.to);
    }
    this.water.updateArms();

    while (this.sparkSprites.length < impacts.length) {
      const sprite = new Sprite(this.sparkMaterial);
      sprite.raycast = () => {};
      sprite.renderOrder = 8;
      this.sparkSprites.push(sprite);
      this.sparks.add(sprite);
    }
    this.sparkSprites.forEach((sprite, i) => {
      const at = impacts[i];
      sprite.visible = at !== undefined;
      if (at) sprite.position.copy(at);
    });
  }

  private clearHeat() {
    for (const child of [...this.heatGroup.children]) this.heatGroup.remove(child);
    for (const material of this.heatMaterials) material.dispose();
    this.heatMaterials.length = 0;
  }

  // Other players' mirrors: brighter tiles held more of them, with a count.
  private syncHeat(heat: Readonly<Record<string, number>> | null, board: Board) {
    this.clearHeat();
    if (!heat) return;
    const counts = Object.entries(heat).filter(([, count]) => count > 0);
    const hottest = Math.max(1, ...counts.map(([, count]) => count));
    for (const [key, count] of counts) {
      const cell = Number(key);
      if (!Number.isInteger(cell) || cell < 0 || cell >= board.tiles.length) continue;
      const { x, z } = tileCentre(board.size, cell);
      const material = new MeshBasicMaterial({
        color: new Color(1.0, 0.55, 0.18),
        map: this.radial,
        transparent: true,
        opacity: 0.25 + (0.75 * count) / hottest,
        blending: AdditiveBlending,
        depthWrite: false,
      });
      this.heatMaterials.push(material);
      const tile = new Mesh(this.kit.geo.disc, material);
      tile.scale.set(1.25, 1, 1.25);
      tile.position.set(x, 0.012, z);
      tile.raycast = () => {};
      tile.renderOrder = 2;
      this.heatGroup.add(tile);

      let texture = this.numberTextures.get(count);
      if (!texture) {
        texture = numberTexture(count);
        texture.colorSpace = SRGBColorSpace;
        this.numberTextures.set(count, texture);
      }
      const label = new SpriteMaterial({ map: texture, transparent: true, depthWrite: false });
      this.heatMaterials.push(label);
      const sprite = new Sprite(label);
      sprite.scale.setScalar(0.42);
      sprite.position.set(x + 0.27, 0.16, z + 0.27);
      sprite.raycast = () => {};
      sprite.renderOrder = 9;
      this.heatGroup.add(sprite);
    }
  }

  private syncGuide(cell: number | null, board: Board) {
    if (cell === null || cell < 0 || cell >= board.tiles.length) {
      if (this.pointer) {
        const pointer = this.pointer;
        this.pointer = null;
        this.popOut(pointer.root, performance.now(), () => {
          this.scene.remove(pointer.root);
          pointer.dispose();
        });
      }
      return;
    }
    if (!this.pointer) {
      this.pointer = makePointer(this.kit, this.arrow);
      this.scene.add(this.pointer.root);
      this.popIn(this.pointer.root, performance.now(), INTRO_MS + 500, 420);
    }
    const { x, z } = tileCentre(board.size, cell);
    this.pointer.root.position.set(x, 0, z);
    this.water.uniforms.uGuide.value.x = x;
    this.water.uniforms.uGuide.value.y = z;
  }

  // ---- Picking ---------------------------------------------------------

  private cellOf(object: Object3D | null): number | null {
    for (let node = object; node; node = node.parent) {
      const cell = this.pickable.get(node);
      if (cell !== undefined) return cell;
    }
    return null;
  }

  private cellFromWorld(x: number, z: number): number | null {
    const half = (this.boardSize - 1) / 2;
    const col = Math.round(x + half);
    const row = Math.round(z + half);
    if (col < 0 || row < 0 || col >= this.boardSize || row >= this.boardSize) return null;
    return row * this.boardSize + col;
  }

  private canTap(cell: number) {
    const state = this.state;
    if (!state || cell < 0 || cell >= state.board.tiles.length) return false;
    return state.editing || state.board.tiles[cell] === 'water';
  }

  // ---- Every frame -----------------------------------------------------

  private tick(now: number, dt: number) {
    const state = this.state;
    const seconds = now / 1000;
    const motion = this.reducedMotion ? 0.35 : 1;

    // The beam travels; things light up as it arrives.
    const { reached, changed } = this.beam.tick(now);
    for (const segment of reached) {
      if (segment.reach === 'ship') this.shipReached(segment.cell, now);
      if (segment.reach === 'pirate') this.pirateReached(segment.cell, now);
      if (segment.reach === 'mirror') {
        const placed = this.mirrors.get(segment.cell);
        if (placed) placed.flash = 1;
      }
    }
    if (changed) this.refreshReach();
    this.beam.shimmer(seconds);
    this.checkAllLit(now);

    // Pops in and out.
    for (const [root, pop] of this.pops) {
      const t = clamp01((now - pop.start) / pop.duration);
      root.scale.setScalar(Math.max(0.0001, pop.from + (pop.to - pop.from) * pop.ease(t)));
      if (t >= 1) {
        this.pops.delete(root);
        pop.done?.();
      }
    }

    // The lighthouse: a gently breathing lamp that flares on a solve.
    const flare = Math.max(0, 1 - (now - this.celebrationAt) / 1300);
    const lighthouse = this.lighthouse;
    if (lighthouse) {
      if (this.lighthouseTurn) {
        const turn = this.lighthouseTurn;
        const t = clamp01((now - turn.start) / turn.duration);
        lighthouse.head.rotation.y = turn.from + (turn.to - turn.from) * easeOutBack(t);
        if (t >= 1) this.lighthouseTurn = null;
      }
      const breathe = 1 + 0.08 * Math.sin(seconds * 2.1);
      const glow = breathe + flare * 2.2;
      lighthouse.lampMaterial.color.copy(LIGHT.lampHot).multiplyScalar(glow);
      lighthouse.halo.opacity = 0.32 + 0.06 * Math.sin(seconds * 2.1) + flare * 0.4;
      lighthouse.haloSprite.scale.setScalar(1.25 + flare * 1.6);
      const lampAt = lighthouse.root.position;
      this.lamp.position.set(lampAt.x, 0.95, lampAt.z);
      this.lamp.intensity = 2.6 * glow;
      this.water.uniforms.uLamp.value.set(lampAt.x, lampAt.z, 1 + flare * 1.5);
    } else {
      this.lamp.intensity = 0;
      this.water.uniforms.uLamp.value.z = 0;
    }

    // Ships bob, and glow while the beam is on them.
    for (const [cell, tile] of this.tiles) {
      if (tile.kind === 'ship') {
        const ship = tile.model;
        const bob = seconds * 1.4 + ship.phase;
        ship.boat.position.y = Math.sin(bob) * 0.022 * motion;
        ship.boat.rotation.x = Math.sin(bob * 0.8) * 0.05 * motion;
        ship.boat.rotation.z = Math.cos(bob * 0.9) * 0.045 * motion;
        ship.on = this.litShips.has(cell);
        ship.lit = approach(ship.lit, ship.on ? 1 : 0, ship.on ? 9 : 5, dt);
        paintShip(ship, ship.lit * (1 + flare * 0.6));
      } else if (tile.kind === 'pirate') {
        // Pirates lurk with a smouldering lantern, and sound the alarm (and
        // jolt from a cannon shot) when the light finds them.
        const pirate = tile.model;
        const bob = seconds * 1.15 + pirate.phase;
        pirate.kick = Math.max(0, pirate.kick - dt * 2.2);
        const jolt = Math.sin(pirate.kick * 14) * pirate.kick * 0.16;
        pirate.boat.position.y = Math.sin(bob) * 0.022 * motion;
        pirate.boat.rotation.x = Math.sin(bob * 0.8) * 0.05 * motion + jolt;
        pirate.boat.rotation.z = Math.cos(bob * 0.9) * 0.045 * motion;
        pirate.flag.rotation.x = Math.sin(seconds * 4.2 + pirate.phase) * 0.25 * motion;
        const on = this.spotted.has(cell);
        pirate.alarm = approach(pirate.alarm, on ? 1 : 0, on ? 12 : 4, dt);
        paintPirate(pirate, pirate.alarm, seconds);
      } else if (tile.kind === 'crystal') {
        const crystal = tile.model;
        crystal.gem.rotation.y += dt * (0.6 + crystal.glow * 1.4) * motion;
        crystal.gem.position.y = BEAM_Y + 0.08 + Math.sin(seconds * 1.7 + crystal.phase) * 0.03 * motion;
        crystal.glow = approach(crystal.glow, this.crystalsHit.has(cell) ? 1 : 0, 7, dt);
        crystal.material.emissive.copy(CRYSTAL_DIM).lerp(CRYSTAL_LIT, crystal.glow);
        crystal.halo.opacity = 0.15 + crystal.glow * 0.18;
      } else if (tile.kind === 'rock') {
        const rock = tile.model;
        const swell = 0.5 + 0.5 * Math.sin(seconds * 1.3 + rock.phase);
        rock.foam.scale.set(0.44 + swell * 0.05, 1, 0.4 + swell * 0.05);
        rock.foamMaterial.opacity = 0.16 + swell * 0.14;
      }
    }

    // Mirrors bob, spin when flipped, and catch the light.
    for (const [cell, placed] of this.mirrors) {
      const { rig, glint, glintSprite } = placed.model;
      const bob = seconds * 1.6 + placed.model.phase;
      let hop = 0;
      if (placed.turn) {
        const turn = placed.turn;
        const t = clamp01((now - turn.start) / turn.duration);
        rig.rotation.y = turn.from + (turn.to - turn.from) * easeOutCubic(t);
        hop = Math.sin(Math.PI * t) * 0.12;
        if (t >= 1) placed.turn = null;
      }
      rig.position.y = Math.sin(bob) * 0.012 * motion + hop;
      rig.rotation.z = Math.sin(bob * 0.7) * 0.03 * motion;
      placed.flash = Math.max(0, placed.flash - dt * 2.4);
      const hit = this.mirrorsHit.has(cell);
      glint.opacity = approach(glint.opacity, hit ? 0.3 + placed.flash * 0.6 : 0, 10, dt);
      glintSprite.scale.setScalar(0.8 + placed.flash * 0.6);
    }

    // Where the beam strikes rock it sparks.
    this.sparkSprites.forEach((sprite, i) => {
      sprite.scale.setScalar(0.32 + 0.08 * Math.sin(seconds * 23 + i * 1.7));
    });

    // The first-tap pointer bobs over its tile.
    if (this.pointer) {
      this.pointer.arrow.position.y = 0.34 + Math.abs(Math.sin(seconds * 3.2)) * 0.22 * motion;
    }
    const guiding = state !== null && state.guide !== null;
    this.guideAmount = approach(this.guideAmount, guiding ? 1 : 0, 4, dt);
    this.water.uniforms.uGuide.value.z = this.guideAmount;

    this.hoverAmount = approach(this.hoverAmount, this.hoverCell !== null ? 1 : 0, 14, dt);
    this.water.uniforms.uHover.value.z = this.hoverAmount;

    // Gold on the water after a solve: a wave out from the lamp, then a sheen.
    const sinceSolve = Math.min(60, (now - this.celebrationAt) / 1000);
    this.solveGlow = approach(this.solveGlow, this.celebrated !== null ? 1 : 0, 2.5, dt);
    this.water.uniforms.uSolve.value = this.solveGlow;
    this.water.uniforms.uWave.value.set(sinceSolve * 6.5, Math.max(0, 1 - sinceSolve / 1.4));
    this.water.uniforms.uTime.value = seconds;

    this.tickVoyage(now);
    if (this.celebrationEnd !== null && now >= this.celebrationEnd) {
      this.celebrationEnd = null;
      this.events.onCelebrationEnd();
    }

    // A small swing of the camera to celebrate.
    if (this.swinging) {
      const swing = clamp01((now - this.celebrationAt) / 1900);
      const arc = Math.sin(Math.PI * swing) * (1 - swing * 0.35);
      this.placeCamera(0.075 * arc, -0.035 * arc);
      if (swing >= 1) this.swinging = false;
    }

    this.tickWeather(now, seconds);
    this.ripples.tick(now);
    this.sparkles.tick(dt);
  }

  private shipReached(cell: number, now: number) {
    const state = this.state;
    if (!state || !state.trace.litShips.has(cell) || this.litShips.has(cell)) return;
    this.litShips.add(cell);
    const { x, z } = tileCentre(this.boardSize, cell);
    this.ripples.spawn(x, z, now, GOLD_RING, 1.0, 1000, 0.9);
    this.sparkles.burst(x, 0.45, z, this.reducedMotion ? 4 : 10, SPARK, 0.3);
    this.events.onShipLit(cell);
  }

  private pirateReached(cell: number, now: number) {
    const state = this.state;
    if (!state || !state.trace.spotted.has(cell) || this.spotted.has(cell)) return;
    this.spotted.add(cell);
    const tile = this.tiles.get(cell);
    if (tile?.kind === 'pirate') tile.model.kick = 1;
    const { x, z } = tileCentre(this.boardSize, cell);
    this.ripples.spawn(x, z, now, ALARM_RING, 1.1, 800, 1);
    this.sparkles.burst(x, 0.35, z, this.reducedMotion ? 4 : 12, SMOKE, 0.35);
    this.events.onPirateSpotted(cell);
  }

  private checkAllLit(now: number) {
    const state = this.state;
    if (!state || state.editing || !state.trace.solved) return;
    if (!state.board.ships.every((ship) => this.litShips.has(ship))) return;
    if (this.celebrated !== null && state.mirrors.size >= this.celebrated) return;
    this.celebrated = state.mirrors.size;
    this.celebrate(state, now);
  }

  // ---- Ships sailing home ---------------------------------------------

  private startVoyage(state: SceneState, now: number) {
    this.endVoyage(false);
    const home = tileCentre(this.boardSize, state.board.lighthouse.cell);
    const ships: NonNullable<CoastEngine['voyage']>['ships'] = [];
    const count = state.board.ships.length;
    state.board.ships.forEach((cell, i) => {
      const tile = this.tiles.get(cell);
      if (tile?.kind !== 'ship') return;
      const at = tileCentre(this.boardSize, cell);
      // Each ship moors on its own side of the lighthouse, fanned out.
      const angle = Math.atan2(at.z - home.z, at.x - home.x) + (i - (count - 1) / 2) * 0.35;
      ships.push({
        cell,
        ship: tile.model,
        from: new Vector3(at.x, 0, at.z),
        to: new Vector3(home.x + Math.cos(angle) * 0.85, 0, home.z + Math.sin(angle) * 0.85),
        turn: tile.model.boat.rotation.y,
      });
    });
    if (ships.length === 0) return;
    // The camera follows the ship with the longest way home.
    ships.sort((a, b) => b.from.distanceTo(b.to) - a.from.distanceTo(a.to));
    this.voyage = { start: now, ships };
  }

  private static readonly SAIL_DELAY = 500;
  private static readonly SAIL_MS = 2600;
  private static readonly VOYAGE_MS = 3900;

  private tickVoyage(now: number) {
    const voyage = this.voyage;
    if (!voyage) return;
    const since = now - voyage.start;
    const t = clamp01((since - CoastEngine.SAIL_DELAY) / CoastEngine.SAIL_MS);
    const along = t * t * (3 - 2 * t);
    for (const { ship, from, to, turn } of voyage.ships) {
      const heading = Math.atan2(-(to.z - from.z), to.x - from.x);
      let delta = heading - turn;
      while (delta > Math.PI) delta -= Math.PI * 2;
      while (delta < -Math.PI) delta += Math.PI * 2;
      ship.boat.rotation.y = turn + delta * clamp01(t * 5);
      ship.root.position.set(from.x + (to.x - from.x) * along, 0, from.z + (to.z - from.z) * along);
    }

    // The camera comes down behind the first ship and follows it home.
    const lead = voyage.ships[0];
    if (lead) {
      const inAmount = easeOutCubic(clamp01(since / 800));
      const outAmount = easeOutCubic(clamp01((since - (CoastEngine.VOYAGE_MS - 800)) / 800));
      const k = inAmount * (1 - outAmount);
      const direction = new Vector3().subVectors(lead.to, lead.from).setY(0).normalize();
      const at = lead.ship.root.position;
      // Just behind and above the ship, looking past it to the lighthouse.
      const chase = at.clone().addScaledVector(direction, -1.7).add(new Vector3(0, 1.5, 0));
      const look = at.clone().addScaledVector(direction, 0.9).add(new Vector3(0, 0.2, 0));
      const normal = this.direction(0, ELEVATION).multiplyScalar(this.distance);
      const { width, height } = this.size;
      this.camera.fov = FOV + (52 - FOV) * k;
      this.camera.position.copy(normal.lerp(chase, k));
      this.camera.lookAt(new Vector3().lerp(look, k));
      this.camera.setViewOffset(width, height, this.offset.x * (1 - k), this.offset.y * (1 - k), width, height);
      this.camera.updateProjectionMatrix();
      this.camera.updateMatrixWorld();
    }
    if (since >= CoastEngine.VOYAGE_MS) this.endVoyage(true);
  }

  // Puts the ships back on their tiles (popping in) and the camera back.
  private endVoyage(animate: boolean) {
    const voyage = this.voyage;
    if (!voyage) return;
    this.voyage = null;
    const now = performance.now();
    for (const { cell, ship, turn } of voyage.ships) {
      ship.boat.rotation.y = turn;
      this.place(ship.root, cell);
      if (animate && this.tiles.get(cell)?.model === ship) this.popIn(ship.root, now, 0, 360);
    }
    this.camera.fov = FOV;
    this.camera.updateProjectionMatrix();
    this.placeCamera(0, 0);
  }

  private celebrate(state: SceneState, now: number) {
    this.celebrationAt = now;
    // Ships sail home, unless the player asked for less motion: then a short
    // camera-free celebration.
    this.swinging = false;
    if (this.reducedMotion) {
      this.celebrationEnd = now + 900;
    } else {
      this.startVoyage(state, now);
      this.celebrationEnd = now + CoastEngine.VOYAGE_MS + 100;
    }
    const many = this.reducedMotion ? 0.3 : 1;
    state.board.ships.forEach((ship, i) => {
      const { x, z } = tileCentre(this.boardSize, ship);
      this.ripples.spawn(x, z, now + i * 70, GOLD_RING, 1.5, 1300, 1);
      this.ripples.spawn(x, z, now + 220 + i * 70, GOLD_RING, 1.1, 1100, 0.7);
      this.sparkles.burst(x, 0.5, z, Math.round(18 * many), SPARK, 0.5);
    });
    const lamp = lampPoint(state.board);
    this.sparkles.burst(lamp.x, lamp.y + 0.1, lamp.z, Math.round(26 * many), SPARK, 0.7);
    this.events.onAllLit();
  }
}

const readQualityOverride = (): string | null => {
  try {
    return localStorage.getItem('lightkeeper.quality');
  } catch {
    return null;
  }
};
