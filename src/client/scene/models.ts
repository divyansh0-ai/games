import {
  AdditiveBlending,
  BoxGeometry,
  BufferGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DodecahedronGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  OctahedronGeometry,
  PlaneGeometry,
  RingGeometry,
  Shape,
  ShapeGeometry,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
} from 'three';
import type { Material, Object3D, Texture } from 'three';

// Low-poly models for everything on the coast. One tile is one world unit;
// y is up and the water is at y = 0.

export const BEAM_Y = 0.22;
export const LAMP_Y = 0.815;

// Colours above 1 are brighter than white and make the bloom glow.
// Bright enough to glow, soft enough to look at for a while.
export const BEAM_CORE = new Color(1.35, 1.0, 0.5);
export const BEAM_GLOW = new Color(0.5, 0.3, 0.12);
const LAMP_HOT = new Color(3.4, 2.6, 1.3);
const LANTERN_LIT = new Color(5.0, 3.4, 1.3);
const LANTERN_DARK = new Color('#4a3d2a');
// A pirate's lantern smoulders red in the dark and blazes when spotted.
const PIRATE_LANTERN_DARK = new Color(0.9, 0.12, 0.06);
const PIRATE_LANTERN_LIT = new Color(6.0, 0.9, 0.45);
const GOLD = new Color(2.4, 1.7, 0.6);

// Decorations (glows, shadows) must not catch taps.
const noRaycast = (object: Object3D) => {
  object.raycast = () => {};
  return object;
};

// The same coast always looks the same: each tile seeds its own randomness.
export const seeded = (seed: number) => {
  let state = (seed * 2654435761) >>> 0 || 1;
  return () => {
    state ^= state << 13;
    state >>>= 0;
    state ^= state >>> 17;
    state ^= state << 5;
    state >>>= 0;
    return state / 4294967296;
  };
};

// A boat hull: a pointed deck outline, narrower at the keel.
const hullGeometry = () => {
  const deck: Array<[number, number]> = [
    [-0.25, -0.095],
    [0.08, -0.11],
    [0.27, 0],
    [0.08, 0.11],
    [-0.25, 0.095],
  ];
  const top = deck.map(([x, z]): [number, number, number] => [x, 0.09, z]);
  const bottom = deck.map(([x, z]): [number, number, number] => [x * 0.78, -0.05, z * 0.45]);
  const positions: number[] = [];
  const tri = (...points: Array<[number, number, number] | undefined>) => {
    for (const point of points) if (point) positions.push(...point);
  };
  for (let i = 0; i < deck.length; i++) {
    const j = (i + 1) % deck.length;
    tri(top[i], bottom[i], bottom[j]);
    tri(top[i], bottom[j], top[j]);
  }
  for (let i = 1; i < deck.length - 1; i++) {
    tri(top[0], top[i + 1], top[i]);
    tri(bottom[0], bottom[i], bottom[i + 1]);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  return geometry;
};

const triangle = (points: Array<[number, number]>) => {
  const shape = new Shape();
  points.forEach(([x, y], i) => (i === 0 ? shape.moveTo(x, y) : shape.lineTo(x, y)));
  shape.closePath();
  return new ShapeGeometry(shape);
};

const flat = (geometry: BufferGeometry) => {
  geometry.rotateX(-Math.PI / 2);
  return geometry;
};

// Shared geometry and textures, made once per scene.
export const createKit = (radial: Texture, env: Texture, emblem: Texture) => {
  const geo = {
    plinth: new CylinderGeometry(0.38, 0.44, 0.14, 9),
    tower: new CylinderGeometry(0.17, 0.25, 0.62, 10),
    bandLow: new CylinderGeometry(0.228, 0.236, 0.08, 10),
    bandHigh: new CylinderGeometry(0.2, 0.208, 0.07, 10),
    gallery: new CylinderGeometry(0.25, 0.23, 0.035, 12),
    lamp: new CylinderGeometry(0.115, 0.115, 0.14, 10),
    roof: new ConeGeometry(0.17, 0.17, 10),
    finial: new SphereGeometry(0.03, 6, 4),
    lens: new BoxGeometry(0.06, 0.1, 0.13),
    door: new BoxGeometry(0.02, 0.12, 0.08),
    rock: new DodecahedronGeometry(0.29, 0),
    crystal: new OctahedronGeometry(0.19, 0),
    hull: hullGeometry(),
    cabin: new BoxGeometry(0.12, 0.07, 0.1),
    mast: new CylinderGeometry(0.011, 0.015, 0.5, 5),
    sail: triangle([
      [-0.005, 0.11],
      [-0.005, 0.5],
      [-0.21, 0.11],
    ]),
    jib: triangle([
      [0.025, 0.45],
      [0.025, 0.13],
      [0.22, 0.12],
    ]),
    lantern: new SphereGeometry(0.034, 8, 6),
    squareSail: new PlaneGeometry(0.31, 0.27),
    topSail: new PlaneGeometry(0.22, 0.12),
    flag: new PlaneGeometry(0.13, 0.09),
    yard: new CylinderGeometry(0.009, 0.009, 0.36, 4),
    unit: new BoxGeometry(1, 1, 1),
    funnel: new CylinderGeometry(0.032, 0.037, 0.12, 10),
    funnelTop: new CylinderGeometry(0.034, 0.034, 0.03, 10),
    pontoon: new BoxGeometry(0.72, 0.05, 0.12),
    buoy: new SphereGeometry(0.075, 10, 6),
    frame: new BoxGeometry(0.76, 0.3, 0.04),
    face: new PlaneGeometry(0.7, 0.24),
    disc: flat(new PlaneGeometry(1, 1)),
    ring: flat(new RingGeometry(0.86, 1, 48)),
  };

  const mat = {
    stone: new MeshStandardMaterial({ color: '#3d4757', roughness: 0.95, flatShading: true }),
    tower: new MeshStandardMaterial({ color: '#ece4d2', roughness: 0.7, flatShading: true }),
    red: new MeshStandardMaterial({ color: '#c2453b', roughness: 0.6, flatShading: true }),
    iron: new MeshStandardMaterial({ color: '#2a3140', roughness: 0.5, metalness: 0.5, flatShading: true }),
    rock: new MeshStandardMaterial({ color: '#5d6878', roughness: 0.92, flatShading: true }),
    hull: new MeshStandardMaterial({ color: '#7a5638', roughness: 0.8, flatShading: true, side: DoubleSide }),
    cabin: new MeshStandardMaterial({ color: '#b48a5c', roughness: 0.8, flatShading: true }),
    linerHull: new MeshStandardMaterial({ color: '#1e2b3d', roughness: 0.55, metalness: 0.2, flatShading: true, side: DoubleSide }),
    white: new MeshStandardMaterial({ color: '#ebe8e0', roughness: 0.5, flatShading: true }),
    funnel: new MeshStandardMaterial({ color: '#b8352b', roughness: 0.55, flatShading: true }),
    pirateHull: new MeshStandardMaterial({ color: '#3d2b22', roughness: 0.85, flatShading: true, side: DoubleSide }),
    blackSail: new MeshStandardMaterial({ color: '#ffffff', map: emblem, roughness: 0.95, side: DoubleSide }),
    darkSail: new MeshStandardMaterial({ color: '#2a2d36', roughness: 0.95, side: DoubleSide, flatShading: true }),
    mast: new MeshStandardMaterial({ color: '#4a3726', roughness: 0.8 }),
    pontoon: new MeshStandardMaterial({ color: '#2c3646', roughness: 0.6, metalness: 0.3, flatShading: true }),
    buoy: new MeshStandardMaterial({ color: '#d8503f', roughness: 0.45, flatShading: true }),
    frame: new MeshStandardMaterial({ color: '#8d9bb0', roughness: 0.3, metalness: 0.85, envMap: env, envMapIntensity: 1.1, flatShading: true }),
    face: new MeshStandardMaterial({ color: '#eaf3ff', roughness: 0.06, metalness: 1, envMap: env, envMapIntensity: 1.6, side: DoubleSide }),
    shadow: new MeshBasicMaterial({ color: '#000000', map: radial, transparent: true, opacity: 0.55, depthWrite: false }),
    foam: new MeshBasicMaterial({ color: new Color(0.55, 0.7, 0.85), map: radial, transparent: true, opacity: 0.0, depthWrite: false, blending: AdditiveBlending }),
  };

  return {
    geo,
    mat,
    radial,
    env,
    dispose: () => {
      Object.values(geo).forEach((g) => g.dispose());
      Object.values(mat).forEach((m) => m.dispose());
    },
  };
};

export type Kit = ReturnType<typeof createKit>;

const mesh = (geometry: BufferGeometry, material: Material, y = 0) => {
  const m = new Mesh(geometry, material);
  m.position.y = y;
  return m;
};

// A soft dark patch on the water under a thing, so it sits in the sea.
const shadow = (kit: Kit, size: number) => {
  const m = mesh(kit.geo.disc, kit.mat.shadow, 0.004);
  m.scale.set(size, 1, size);
  m.renderOrder = 1;
  return noRaycast(m);
};

const glowSprite = (kit: Kit, color: Color, scale: number, opacity = 1) => {
  const material = new SpriteMaterial({
    map: kit.radial,
    color,
    transparent: true,
    opacity,
    blending: AdditiveBlending,
    depthWrite: false,
  });
  const sprite = new Sprite(material);
  sprite.scale.setScalar(scale);
  sprite.renderOrder = 3;
  noRaycast(sprite);
  return { sprite, material };
};

// A warm pool of light on the water.
const pool = (kit: Kit, color: Color, size: number) => {
  const material = new MeshBasicMaterial({
    color,
    map: kit.radial,
    transparent: true,
    opacity: 0,
    blending: AdditiveBlending,
    depthWrite: false,
  });
  const m = mesh(kit.geo.disc, material, 0.008);
  m.scale.set(size, 1, size);
  m.renderOrder = 2;
  noRaycast(m);
  return { mesh: m, material };
};

export type Lighthouse = {
  root: Group;
  // Turns to face the beam's direction.
  head: Group;
  lampMaterial: MeshBasicMaterial;
  halo: SpriteMaterial;
  haloSprite: Sprite;
  dispose: () => void;
};

export const makeLighthouse = (kit: Kit): Lighthouse => {
  const { geo, mat } = kit;
  const root = new Group();
  root.add(shadow(kit, 1.15));
  root.add(mesh(geo.plinth, mat.stone, 0.035));
  root.add(mesh(geo.tower, mat.tower, 0.41));
  root.add(mesh(geo.bandLow, mat.red, 0.3));
  root.add(mesh(geo.bandHigh, mat.red, 0.56));
  root.add(mesh(geo.gallery, mat.iron, 0.727));
  const lampMaterial = new MeshBasicMaterial({ color: LAMP_HOT.clone() });
  root.add(mesh(geo.lamp, lampMaterial, LAMP_Y));
  root.add(mesh(geo.roof, mat.red, 0.97));
  root.add(mesh(geo.finial, mat.iron, 1.07));

  // The lens and the door face the way the beam goes (+x before turning).
  const head = new Group();
  const lens = mesh(geo.lens, lampMaterial, LAMP_Y);
  lens.position.x = 0.1;
  head.add(lens);
  const door = mesh(geo.door, mat.iron, 0.17);
  door.position.x = 0.235;
  head.add(door);
  root.add(head);

  const { sprite, material } = glowSprite(kit, new Color(1.0, 0.75, 0.4), 1.3, 0.55);
  sprite.position.y = LAMP_Y;
  root.add(sprite);

  return {
    root,
    head,
    lampMaterial,
    halo: material,
    haloSprite: sprite,
    dispose: () => {
      lampMaterial.dispose();
      material.dispose();
    },
  };
};

export type Rock = {
  root: Group;
  foam: Mesh;
  foamMaterial: MeshBasicMaterial;
  phase: number;
  dispose: () => void;
};

export const makeRock = (kit: Kit, seed: number): Rock => {
  const random = seeded(seed);
  const root = new Group();
  root.add(shadow(kit, 1.05));
  const big = mesh(kit.geo.rock, kit.mat.rock, 0.07);
  big.scale.set(1.15 + random() * 0.15, 0.72 + random() * 0.25, 1.0 + random() * 0.15);
  big.rotation.set(random() * 0.5, random() * Math.PI * 2, random() * 0.4);
  root.add(big);
  const small = mesh(kit.geo.rock, kit.mat.rock, 0.02);
  small.scale.setScalar(0.42 + random() * 0.12);
  const angle = random() * Math.PI * 2;
  small.position.x = Math.cos(angle) * 0.3;
  small.position.z = Math.sin(angle) * 0.26;
  small.rotation.set(random(), random() * 3, random());
  root.add(small);

  const foamMaterial = kit.mat.foam.clone();
  const foam = mesh(kit.geo.ring, foamMaterial, 0.01);
  foam.scale.set(0.46, 1, 0.42);
  foam.renderOrder = 2;
  noRaycast(foam);
  root.add(foam);
  return {
    root,
    foam,
    foamMaterial,
    phase: random() * Math.PI * 2,
    dispose: () => foamMaterial.dispose(),
  };
};

export type Crystal = {
  root: Group;
  gem: Mesh;
  material: MeshStandardMaterial;
  halo: SpriteMaterial;
  phase: number;
  // 0 dark to 1 lit by the beam, eased each frame.
  glow: number;
  dispose: () => void;
};

export const CRYSTAL_DIM = new Color('#1f7fa8');
export const CRYSTAL_LIT = new Color(0.24, 0.82, 1.08);

export const makeCrystal = (kit: Kit, seed: number): Crystal => {
  const random = seeded(seed);
  const root = new Group();
  root.add(shadow(kit, 0.75));
  const material = new MeshStandardMaterial({
    color: '#9fe6ff',
    emissive: CRYSTAL_DIM.clone(),
    emissiveIntensity: 1,
    roughness: 0.12,
    metalness: 0.1,
    flatShading: true,
    transparent: true,
    opacity: 0.92,
    envMap: kit.env,
    envMapIntensity: 1.2,
  });
  const gem = mesh(kit.geo.crystal, material, BEAM_Y + 0.08);
  gem.scale.set(1, 1.5, 1);
  root.add(gem);
  const { sprite, material: halo } = glowSprite(kit, new Color(0.45, 0.9, 1.0), 0.95, 0.25);
  sprite.position.y = BEAM_Y + 0.08;
  root.add(sprite);
  return {
    root,
    gem,
    material,
    halo,
    phase: random() * Math.PI * 2,
    glow: 0,
    dispose: () => {
      material.dispose();
      halo.dispose();
    },
  };
};

export type Ship = {
  root: Group;
  // Bobs and rolls inside root.
  boat: Group;
  sails: MeshStandardMaterial;
  hull: MeshStandardMaterial;
  lantern: MeshBasicMaterial;
  halo: SpriteMaterial;
  pool: MeshBasicMaterial;
  phase: number;
  lit: number;
  // Lit by the beam right now (lit eases towards this).
  on: boolean;
  // How brightly the sails (or a liner's windows) glow when lit.
  glow: number;
  dispose: () => void;
};

export type ShipDesign = 'sloop' | 'galleon' | 'liner';

// A coast's ships take turns through the designs, so each coast has a mix.
const SHIP_DESIGNS: readonly ShipDesign[] = ['galleon', 'liner', 'sloop'];

export const shipDesign = (order: number): ShipDesign =>
  SHIP_DESIGNS[((order % SHIP_DESIGNS.length) + SHIP_DESIGNS.length) % SHIP_DESIGNS.length] ?? 'sloop';

// Three kinds of ship, picked by the tile: a little sloop, an old three-masted
// galleon with square sails and a high stern, and a modern ocean liner with
// funnels and rows of windows that light up when the beam reaches it.
export const makeShip = (kit: Kit, seed: number, design: ShipDesign): Ship => {
  const random = seeded(seed);
  const { geo, mat } = kit;
  const root = new Group();
  root.add(shadow(kit, 0.95));
  const light = pool(kit, new Color(1.0, 0.68, 0.3), 1.9);
  root.add(light.mesh);

  const boat = new Group();
  // Sloops and liners side-on, so their sails and windows show; galleons at
  // three-quarters, so their square sails do.
  boat.rotation.y =
    design === 'galleon'
      ? -Math.PI / 2 + (random() < 0.5 ? -0.7 : 0.7)
      : (random() - 0.5) * 1.1 + (random() < 0.5 ? 0 : Math.PI);
  boat.scale.setScalar(design === 'sloop' ? 1.45 : 1.4);
  root.add(boat);

  const hull = (design === 'liner' ? mat.linerHull : mat.hull).clone();
  hull.emissive = new Color(1.0, 0.55, 0.2);
  hull.emissiveIntensity = 0;
  const sails = new MeshStandardMaterial({
    color: design === 'liner' ? '#1b222c' : design === 'galleon' ? '#e9ddc2' : '#d9dee8',
    emissive: new Color(1.0, 0.62, 0.26),
    emissiveIntensity: 0,
    roughness: 0.9,
    side: DoubleSide,
    flatShading: true,
  });
  const lantern = new MeshBasicMaterial({ color: LANTERN_DARK.clone() });
  const { sprite, material: halo } = glowSprite(kit, new Color(1.0, 0.7, 0.32), 0.9, 0);
  const lamp = mesh(geo.lantern, lantern);
  const box = (material: Material, x: number, y: number, z: number, sx: number, sy: number, sz: number) => {
    const part = mesh(geo.unit, material, y);
    part.position.x = x;
    part.position.z = z;
    part.scale.set(sx, sy, sz);
    boat.add(part);
    return part;
  };
  let lampAt: [number, number] = [0.01, 0.63];

  if (design === 'sloop') {
    boat.add(mesh(geo.hull, hull, 0.04));
    const cabin = mesh(geo.cabin, mat.cabin, 0.16);
    cabin.position.x = -0.1;
    boat.add(cabin);
    const mast = mesh(geo.mast, mat.mast, 0.37);
    mast.position.x = 0.01;
    boat.add(mast);
    boat.add(mesh(geo.sail, sails, 0.09));
    boat.add(mesh(geo.jib, sails, 0.09));
  } else if (design === 'galleon') {
    const body = mesh(geo.hull, hull, 0.04);
    body.scale.set(1.12, 1.3, 1.15);
    boat.add(body);
    box(mat.cabin, -0.19, 0.17, 0, 0.13, 0.1, 0.18);
    box(mat.hull, 0.2, 0.15, 0, 0.06, 0.05, 0.11);
    const masts: Array<[number, number, number]> = [
      [0.13, 0.36, 0.7],
      [0.0, 0.42, 0.85],
      [-0.12, 0.38, 0.62],
    ];
    for (const [x, height, size] of masts) {
      const mast = mesh(geo.mast, mat.mast, height);
      mast.position.x = x;
      mast.scale.y = 1.05;
      boat.add(mast);
      const tiers: Array<[number, number]> = [
        [height - 0.06, size],
        [height + 0.12, size * 0.72],
      ];
      for (const [y, scale] of tiers) {
        const sail = mesh(geo.squareSail, sails, y);
        sail.rotation.y = Math.PI / 2;
        sail.position.x = x + 0.01;
        sail.scale.set(scale, scale * 0.62, 1);
        boat.add(sail);
      }
    }
    lampAt = [-0.21, 0.3];
  } else {
    const body = mesh(geo.hull, hull, 0.04);
    body.scale.set(1.4, 0.9, 0.95);
    boat.add(body);
    box(mat.white, -0.03, 0.16, 0, 0.44, 0.07, 0.13);
    box(mat.white, -0.05, 0.225, 0, 0.3, 0.06, 0.11);
    box(mat.white, 0.14, 0.235, 0, 0.06, 0.04, 0.12);
    // Rows of windows, dark until the beam lights the ship.
    box(sails, -0.03, 0.165, 0, 0.446, 0.022, 0.134);
    box(sails, -0.05, 0.228, 0, 0.304, 0.02, 0.114);
    for (const x of [0.06, -0.05, -0.16]) {
      const funnel = mesh(geo.funnel, mat.funnel, 0.31);
      funnel.position.x = x;
      funnel.rotation.z = 0.14;
      boat.add(funnel);
      const top = mesh(geo.funnelTop, mat.iron, 0.375);
      top.position.x = x - 0.01;
      top.rotation.z = 0.14;
      boat.add(top);
    }
    const mast = mesh(geo.mast, mat.mast, 0.3);
    mast.position.x = 0.22;
    mast.scale.y = 0.45;
    boat.add(mast);
    lampAt = [0.22, 0.42];
  }

  lamp.position.set(lampAt[0], lampAt[1], 0);
  boat.add(lamp);
  sprite.position.set(lampAt[0], lampAt[1], 0);
  boat.add(sprite);

  return {
    root,
    boat,
    sails,
    hull,
    lantern,
    halo,
    pool: light.material,
    phase: random() * Math.PI * 2,
    lit: 0,
    on: false,
    glow: design === 'liner' ? 1.5 : design === 'galleon' ? 0.6 : 0.9,
    dispose: () => {
      hull.dispose();
      sails.dispose();
      lantern.dispose();
      halo.dispose();
      light.material.dispose();
    },
  };
};

// Sets a ship's lantern, sails and light pool for how lit it is (0 to 1).
export const paintShip = (ship: Ship, lit: number) => {
  const shown = 0.32 + 0.68 * lit;
  ship.lantern.color.copy(LANTERN_DARK).lerp(LANTERN_LIT, shown);
  ship.sails.emissiveIntensity = ship.glow * (0.12 + 0.88 * lit);
  ship.hull.emissiveIntensity = 0.08 + 0.27 * lit;
  ship.halo.opacity = 0.75 * shown;
  ship.pool.opacity = 0.18 + 0.42 * lit;
};

export type Pirate = {
  root: Group;
  // Bobs and rolls inside root.
  boat: Group;
  flag: Mesh;
  lantern: MeshBasicMaterial;
  halo: SpriteMaterial;
  pool: MeshBasicMaterial;
  // The "!" badge over the ship while it sees the light.
  alert: Sprite;
  alertMaterial: SpriteMaterial;
  phase: number;
  // 0 in the dark to 1 spotted, eased each frame.
  alarm: number;
  // The jolt of a cannon shot, fading from 1 to 0.
  kick: number;
  dispose: () => void;
};

// A pirate ship: dark hull, black square sails with a skull, a flag at the
// masthead and a red lantern at the bow. It comes bow-on towards the player,
// so the sails face the camera.
export const makePirate = (kit: Kit, seed: number, alertMap: Texture): Pirate => {
  const random = seeded(seed);
  const { geo, mat } = kit;
  const root = new Group();
  root.add(shadow(kit, 0.95));
  const light = pool(kit, new Color(1.0, 0.16, 0.1), 1.9);
  root.add(light.mesh);

  const boat = new Group();
  boat.rotation.y = -Math.PI / 2 + (random() - 0.5) * 0.8;
  boat.scale.setScalar(1.45);
  root.add(boat);

  boat.add(mesh(geo.hull, mat.pirateHull, 0.04));
  const mast = mesh(geo.mast, mat.mast, 0.4);
  boat.add(mast);
  // The sails and flag hang across the hull.
  const across = (object: Mesh, y: number) => {
    object.rotation.y = Math.PI / 2;
    object.position.set(0.015, y, 0);
    boat.add(object);
    return object;
  };
  across(mesh(geo.squareSail, mat.blackSail), 0.33);
  across(mesh(geo.topSail, mat.darkSail), 0.55);
  for (const y of [0.465, 0.61]) {
    const yard = mesh(geo.yard, mat.mast, y);
    yard.rotation.x = Math.PI / 2;
    yard.position.x = 0.02;
    boat.add(yard);
  }
  const flag = across(mesh(geo.flag, mat.blackSail), 0.63);
  flag.position.z = -0.07;

  const lantern = new MeshBasicMaterial({ color: PIRATE_LANTERN_DARK.clone() });
  const lamp = mesh(geo.lantern, lantern, 0.17);
  lamp.position.x = 0.21;
  boat.add(lamp);
  const { sprite, material: halo } = glowSprite(kit, new Color(1.0, 0.2, 0.12), 0.8, 0.15);
  sprite.position.set(0.21, 0.17, 0);
  boat.add(sprite);

  const alertMaterial = new SpriteMaterial({
    map: alertMap,
    transparent: true,
    opacity: 0,
    depthTest: false,
    depthWrite: false,
  });
  const alert = new Sprite(alertMaterial);
  alert.position.y = 1.18;
  alert.scale.setScalar(0.5);
  alert.renderOrder = 11;
  alert.visible = false;
  noRaycast(alert);
  root.add(alert);

  return {
    root,
    boat,
    flag,
    lantern,
    halo,
    pool: light.material,
    alert,
    alertMaterial,
    phase: random() * Math.PI * 2,
    alarm: 0,
    kick: 0,
    dispose: () => {
      lantern.dispose();
      halo.dispose();
      light.material.dispose();
      alertMaterial.dispose();
    },
  };
};

// Sets a pirate ship's lantern, glow and warning badge for how alarmed it is
// (0 in the dark, 1 spotted).
export const paintPirate = (pirate: Pirate, alarm: number, seconds: number) => {
  const flicker = 0.82 + 0.18 * Math.sin(seconds * 17 + pirate.phase) * Math.sin(seconds * 7.3);
  pirate.lantern.color.copy(PIRATE_LANTERN_DARK).lerp(PIRATE_LANTERN_LIT, alarm).multiplyScalar(flicker);
  pirate.halo.opacity = (0.16 + 0.8 * alarm) * flicker;
  pirate.pool.opacity = 0.55 * alarm;
  pirate.alertMaterial.opacity = alarm;
  pirate.alert.visible = alarm > 0.02;
  pirate.alert.position.y = 1.18 + Math.sin(seconds * 6) * 0.04;
  pirate.alert.scale.setScalar(0.5 * (0.7 + 0.3 * alarm) * (1 + 0.07 * Math.sin(seconds * 9)));
};

export type MirrorRig = {
  root: Group;
  // Turns to '/' or '\'.
  rig: Group;
  glint: SpriteMaterial;
  glintSprite: Sprite;
  phase: number;
  dispose: () => void;
};

export const makeMirror = (kit: Kit, seed: number): MirrorRig => {
  const random = seeded(seed);
  const { geo, mat } = kit;
  const root = new Group();
  root.add(shadow(kit, 0.9));
  const rig = new Group();
  root.add(rig);
  rig.add(mesh(geo.pontoon, mat.pontoon, 0.03));
  for (const x of [-0.36, 0.36]) {
    const buoy = mesh(geo.buoy, mat.buoy, 0.03);
    buoy.position.x = x;
    buoy.scale.set(1, 0.85, 1);
    rig.add(buoy);
  }
  rig.add(mesh(geo.frame, mat.frame, BEAM_Y));
  for (const z of [-0.0205, 0.0205]) {
    const face = mesh(geo.face, mat.face, BEAM_Y);
    face.position.z = z;
    rig.add(face);
  }
  const { sprite, material: glint } = glowSprite(kit, new Color(1.0, 0.85, 0.55), 0.85, 0);
  sprite.position.y = BEAM_Y;
  root.add(sprite);
  return {
    root,
    rig,
    glint,
    glintSprite: sprite,
    phase: random() * Math.PI * 2,
    dispose: () => glint.dispose(),
  };
};

export type Pointer = {
  root: Group;
  arrow: Sprite;
  dispose: () => void;
};

// The first-tap guide: a gold arrow bobbing over the tile to tap.
export const makePointer = (kit: Kit, arrowMap: Texture): Pointer => {
  const root = new Group();
  const material = new SpriteMaterial({
    map: arrowMap,
    color: new Color(1.5, 1.1, 0.45),
    transparent: true,
    depthTest: false,
    depthWrite: false,
  });
  const arrow = new Sprite(material);
  // The sprite's bottom edge is the arrow's tip, so it touches down on the tile.
  arrow.center.set(0.5, 0.12);
  arrow.scale.setScalar(0.5);
  arrow.position.y = 0.3;
  arrow.renderOrder = 10;
  noRaycast(arrow);
  root.add(arrow);
  const { sprite, material: glow } = glowSprite(kit, new Color(1.0, 0.75, 0.35), 0.9, 0.35);
  sprite.position.y = 0.06;
  root.add(sprite);
  return {
    root,
    arrow,
    dispose: () => {
      material.dispose();
      glow.dispose();
    },
  };
};

export const LIGHT = { lampHot: LAMP_HOT, gold: GOLD };
