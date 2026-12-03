import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  Group,
  Mesh,
  MeshBasicMaterial,
  Points,
  PointsMaterial,
} from 'three';
import type { Texture } from 'three';

// Rings that spread on the water, and sparkles that rise when the coast is lit.

type Ripple = {
  mesh: Mesh;
  material: MeshBasicMaterial;
  start: number;
  duration: number;
  radius: number;
  strength: number;
  busy: boolean;
};

export class Ripples {
  readonly group = new Group();
  private readonly pool: Ripple[] = [];
  private readonly ring: BufferGeometry;

  constructor(ring: BufferGeometry) {
    this.ring = ring;
  }

  // Starts a ring at (x, z) that grows to `radius` over `duration` ms.
  spawn(x: number, z: number, now: number, color: Color, radius = 0.9, duration = 900, strength = 1) {
    let ripple = this.pool.find((r) => !r.busy);
    if (!ripple) {
      const material = new MeshBasicMaterial({
        color: color.clone(),
        transparent: true,
        opacity: 0,
        blending: AdditiveBlending,
        depthWrite: false,
      });
      const mesh = new Mesh(this.ring, material);
      mesh.raycast = () => {};
      mesh.renderOrder = 4;
      this.group.add(mesh);
      ripple = { mesh, material, start: 0, duration: 0, radius: 0, strength: 0, busy: false };
      this.pool.push(ripple);
    }
    ripple.material.color.copy(color);
    ripple.mesh.position.set(x, 0.015, z);
    ripple.start = now;
    ripple.duration = duration;
    ripple.radius = radius;
    ripple.strength = strength;
    ripple.busy = true;
    ripple.mesh.visible = false;
  }

  tick(now: number) {
    for (const ripple of this.pool) {
      if (!ripple.busy) continue;
      const t = (now - ripple.start) / ripple.duration;
      if (t < 0) continue;
      if (t >= 1) {
        ripple.busy = false;
        ripple.mesh.visible = false;
        continue;
      }
      const eased = 1 - (1 - t) ** 3;
      const size = 0.08 + eased * ripple.radius;
      ripple.mesh.visible = true;
      ripple.mesh.scale.set(size, 1, size);
      ripple.material.opacity = ripple.strength * (1 - t) ** 1.5;
    }
  }

  dispose() {
    for (const ripple of this.pool) ripple.material.dispose();
  }
}

const CAPACITY = 220;

export class Sparkles {
  readonly points: Points;
  private readonly geometry = new BufferGeometry();
  private readonly material: PointsMaterial;
  private readonly positions = new Float32Array(CAPACITY * 3);
  private readonly colors = new Float32Array(CAPACITY * 3);
  private readonly velocity = new Float32Array(CAPACITY * 3);
  private readonly life = new Float32Array(CAPACITY);
  private readonly maxLife = new Float32Array(CAPACITY);
  private readonly tint = new Float32Array(CAPACITY * 3);
  private next = 0;
  private alive = 0;

  constructor(texture: Texture) {
    this.geometry.setAttribute('position', new BufferAttribute(this.positions, 3));
    this.geometry.setAttribute('color', new BufferAttribute(this.colors, 3));
    this.material = new PointsMaterial({
      size: 0.16,
      map: texture,
      vertexColors: true,
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
    });
    this.points = new Points(this.geometry, this.material);
    this.points.frustumCulled = false;
    this.points.raycast = () => {};
    this.points.renderOrder = 5;
  }

  // Sends `count` sparkles up from (x, y, z).
  burst(x: number, y: number, z: number, count: number, color: Color, spread = 0.35) {
    for (let n = 0; n < count; n++) {
      const i = this.next;
      this.next = (this.next + 1) % CAPACITY;
      const angle = Math.random() * Math.PI * 2;
      const out = Math.random() * spread;
      this.positions.set([x + Math.cos(angle) * out * 0.4, y, z + Math.sin(angle) * out * 0.4], i * 3);
      this.velocity.set(
        [Math.cos(angle) * out, 0.55 + Math.random() * 0.9, Math.sin(angle) * out],
        i * 3
      );
      const warm = 0.75 + Math.random() * 0.5;
      this.tint.set([color.r * warm, color.g * warm, color.b * warm], i * 3);
      this.maxLife[i] = 0.9 + Math.random() * 1.1;
      this.life[i] = this.maxLife[i] ?? 1;
    }
    this.alive = CAPACITY;
  }

  tick(dt: number) {
    if (this.alive === 0) return;
    let alive = 0;
    for (let i = 0; i < CAPACITY; i++) {
      const life = this.life[i] ?? 0;
      if (life <= 0) {
        this.colors.fill(0, i * 3, i * 3 + 3);
        continue;
      }
      alive++;
      const left = Math.max(0, life - dt);
      this.life[i] = left;
      const p = i * 3;
      const vx = this.velocity[p] ?? 0;
      const vy = this.velocity[p + 1] ?? 0;
      const vz = this.velocity[p + 2] ?? 0;
      this.positions[p] = (this.positions[p] ?? 0) + vx * dt;
      this.positions[p + 1] = (this.positions[p + 1] ?? 0) + vy * dt;
      this.positions[p + 2] = (this.positions[p + 2] ?? 0) + vz * dt;
      // Slow down, drift up, twinkle and fade.
      this.velocity[p] = vx * (1 - 1.6 * dt);
      this.velocity[p + 1] = vy * (1 - 1.1 * dt) + 0.12 * dt;
      this.velocity[p + 2] = vz * (1 - 1.6 * dt);
      const fade = left / (this.maxLife[i] ?? 1);
      const twinkle = 0.65 + 0.35 * Math.sin(left * 23 + i);
      const k = fade * fade * twinkle;
      this.colors[p] = (this.tint[p] ?? 0) * k;
      this.colors[p + 1] = (this.tint[p + 1] ?? 0) * k;
      this.colors[p + 2] = (this.tint[p + 2] ?? 0) * k;
    }
    this.alive = alive;
    const position = this.geometry.getAttribute('position');
    const color = this.geometry.getAttribute('color');
    position.needsUpdate = true;
    color.needsUpdate = true;
  }

  dispose() {
    this.geometry.dispose();
    this.material.dispose();
  }
}
