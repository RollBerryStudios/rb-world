import * as THREE from 'three';
import { CONFIG } from '../config';
import { clamp, damp, dampAngle } from '../core/math';
import type { Appearance, EquipmentMap, GroundKind } from '../data/types';
import type { CollisionWorld } from '../world/collision';
import type { Heightfield } from '../world/heightfield';
import type { Surface } from './audio';
import { CharacterModel } from './character';
import type { AnimActivity } from './types';

export interface PlayerEnvironment {
  collision: CollisionWorld;
  groundAt(x: number, z: number): number;
  /** nur Außenbereich */
  hf: Heightfield | null;
  /** Bodenart für Schrittgeräusche im Innenraum */
  interiorFloor: 'wood' | 'stone' | 'flagstone' | 'dirt' | null;
  /** Spielfeldgrenze (halbe Kantenlänge) oder null */
  extent: number | null;
  /** dynamische Hindernisse (NPCs) */
  obstacles: { x: number; z: number; r: number }[];
}

export interface PlayerFrameInput {
  forward: number; // -1..1
  strafe: number; // -1..1 (rechts positiv)
  run: boolean;
  jump: boolean;
  cameraYaw: number;
}

export interface PlayerFrameResult {
  moved: number;
  running: boolean;
  /** Schaden durch Sturz (LP) */
  fallDamage: number;
  footstep: Surface | null;
  landed: boolean;
  jumped: boolean;
  blockedByEdge: boolean;
  blockedByWater: boolean;
}

/** Spielfigur: Bewegung, Kollision, Boden folgen, Springen, Animation. */
export class PlayerController {
  model: CharacterModel;
  readonly position = new THREE.Vector3();
  yaw = 0;
  private vy = 0;
  private grounded = true;
  private speed = 0;
  private velX = 0;
  private velZ = 0;
  private stride = 0;
  private airTime = 0;
  /** Zeit seit der letzten vollständigen Kollisionsauflösung (Stand: Abfragen sparen) */
  private collideAge = Infinity;
  private lastCollision: unknown = null;
  activity: AnimActivity = 'none';
  lookAt: THREE.Vector3 | null = null;

  /**
   * @param detail Startstufe der Geometrie (2 = gleich fein bauen, wenn die Qualitätsstufe die Spielfigur fein zeigt –
   *               spart einen zweiten Aufbau im ersten Spielbild)
   */
  constructor(appearance: Appearance, equipment: EquipmentMap, detail: 0 | 1 | 2 = 1) {
    // Schatten über einen Stellvertreter (Ebene der Sonnen-Schattenkamera der Spielwelt): ein Drawcall statt 2–4
    this.model = new CharacterModel(appearance, equipment, { castShadow: true, shadowProxy: true, detail });
  }

  get radius(): number {
    return this.model.dims.radius;
  }

  get eyeHeight(): number {
    return this.model.dims.eyeHeight;
  }

  get isGrounded(): boolean {
    return this.grounded;
  }

  rebuild(appearance: Appearance, equipment: EquipmentMap): void {
    this.model.setAppearance(appearance);
    this.model.setEquipment(equipment);
  }

  setEquipment(equipment: EquipmentMap): void {
    this.model.setEquipment(equipment);
  }

  teleport(x: number, y: number, z: number, yaw: number): void {
    this.collideAge = Infinity;
    this.position.set(x, y, z);
    this.yaw = yaw;
    this.vy = 0;
    this.grounded = true;
    this.speed = this.velX = this.velZ = 0;
    this.syncModel();
  }

  private syncModel(): void {
    this.model.root.position.copy(this.position);
    this.model.root.rotation.y = this.yaw;
  }

  update(dt: number, inp: PlayerFrameInput, env: PlayerEnvironment, opts: { speedMul: number; canRun: boolean; frozen: boolean }): PlayerFrameResult {
    const res: PlayerFrameResult = { moved: 0, running: false, fallDamage: 0, footstep: null, landed: false, jumped: false, blockedByEdge: false, blockedByWater: false };
    let mx = 0, mz = 0;
    if (!opts.frozen) {
      const fx = Math.sin(inp.cameraYaw), fz = Math.cos(inp.cameraYaw);
      const rx = -Math.cos(inp.cameraYaw), rz = Math.sin(inp.cameraYaw);
      mx = fx * inp.forward + rx * inp.strafe;
      mz = fz * inp.forward + rz * inp.strafe;
      const l = Math.hypot(mx, mz);
      if (l > 1) { mx /= l; mz /= l; }
    }
    const wantsMove = Math.hypot(mx, mz) > 0.05;
    const running = wantsMove && inp.run && opts.canRun;
    res.running = running;
    let target = wantsMove ? (running ? CONFIG.player.runSpeed : CONFIG.player.walkSpeed) * opts.speedMul : 0;

    // Wasser bremst
    let depth = 0;
    if (env.hf) {
      const deck = env.hf.deckAt(this.position.x, this.position.z);
      if (!deck) depth = env.hf.waterDepthAt(this.position.x, this.position.z);
      if (depth > 0.25) target *= 0.6;
    }

    const accel = wantsMove ? 10 : 12;
    this.speed = damp(this.speed, target, accel, dt);
    if (wantsMove) {
      const dirYaw = Math.atan2(mx, mz);
      this.yaw = dampAngle(this.yaw, dirYaw, 12, dt);
      const l = Math.hypot(mx, mz);
      this.velX = damp(this.velX, (mx / l) * this.speed, 14, dt);
      this.velZ = damp(this.velZ, (mz / l) * this.speed, 14, dt);
    } else {
      this.velX = damp(this.velX, 0, 12, dt);
      this.velZ = damp(this.velZ, 0, 12, dt);
    }

    const ox = this.position.x, oz = this.position.z;
    let nx = ox + this.velX * dt;
    let nz = oz + this.velZ * dt;

    // Spielfeldgrenze
    if (env.extent !== null) {
      const e = env.extent;
      if (Math.abs(nx) > e || Math.abs(nz) > e) res.blockedByEdge = true;
      nx = clamp(nx, -e, e);
      nz = clamp(nz, -e, e);
    }
    // Kollision (Collider) – NPCs als Kreise
    const r = this.radius;
    const footY = this.position.y;
    // Im Stand (keine nennenswerte Verschiebung, kein Hindernis drückt) ist die Lage vom letzten Bild bereits
    // aufgelöst: Kollisionsabfragen sparen, spätestens alle 0,25 s aber neu prüfen (bewegliche Collider).
    this.collideAge += dt;
    const still = Math.abs(nx - ox) + Math.abs(nz - oz) < 1e-6 && this.collideAge < 0.25 && env.collision === this.lastCollision;
    let pushed = false;
    if (still) {
      nx = ox;
      nz = oz;
      for (const o of env.obstacles) {
        const dx = nx - o.x, dz = nz - o.z;
        const d = Math.hypot(dx, dz);
        if (d < r + o.r && d > 1e-4) pushed = true;
      }
    }
    if (!still || pushed) {
      this.collideAge = 0;
      this.lastCollision = env.collision;
      let p = env.collision.resolveCircle(nx, nz, r, { fromX: ox, fromZ: oz, footY });
      nx = p.x;
      nz = p.z;
      for (const o of env.obstacles) {
        const dx = nx - o.x, dz = nz - o.z;
        const d = Math.hypot(dx, dz);
        const min = r + o.r;
        if (d < min && d > 1e-4) {
          nx = o.x + (dx / d) * min;
          nz = o.z + (dz / d) * min;
        }
      }
      if (env.obstacles.length) {
        p = env.collision.resolveCircle(nx, nz, r, { footY });
        nx = p.x;
        nz = p.z;
      }
    }

    // Steile Hänge & tiefes Wasser
    const gOld = env.groundAt(ox, oz);
    let gNew = env.groundAt(nx, nz);
    const horiz = Math.hypot(nx - ox, nz - oz);
    if (horiz > 1e-4 && this.grounded && gNew - gOld > Math.max(0.45, horiz * 1.1)) {
      // zu steil – Bewegung verwerfen
      nx = ox; nz = oz; gNew = gOld;
    } else if (horiz > 1e-4 && !this.grounded && gNew > this.position.y + 0.45) {
      // im Sprung gegen eine hohe Kante (Treppenseite, Podest): nicht hinaufteleportieren, sondern abprallen
      nx = ox; nz = oz; gNew = gOld;
    }
    if (env.hf) {
      const deck = env.hf.deckAt(nx, nz);
      if (!deck && env.hf.waterDepthAt(nx, nz) > 0.95) {
        nx = ox; nz = oz; gNew = gOld;
        res.blockedByWater = true;
      }
    }
    res.moved = Math.hypot(nx - ox, nz - oz);
    this.position.x = nx;
    this.position.z = nz;

    // Springen & Schwerkraft
    if (this.grounded && inp.jump && !opts.frozen) {
      this.vy = CONFIG.player.jumpSpeed;
      this.grounded = false;
      res.jumped = true;
    }
    if (!this.grounded) {
      this.vy -= CONFIG.player.gravity * dt;
      this.position.y += this.vy * dt;
      this.airTime += dt;
      if (this.position.y <= gNew) {
        const impact = -this.vy;
        this.position.y = gNew;
        this.grounded = true;
        res.landed = this.airTime > 0.15;
        if (impact > 10) res.fallDamage = Math.round((impact - 10) * 6);
        this.vy = 0;
        this.airTime = 0;
      }
    } else {
      // Treppenstufen/Abhänge: weich folgen; fällt der Boden stark ab → fallen
      if (gNew < this.position.y - 0.6) {
        this.grounded = false;
        this.vy = 0;
      } else {
        this.position.y = gNew > this.position.y ? damp(this.position.y, gNew, 25, dt) : damp(this.position.y, gNew, 30, dt);
        if (Math.abs(this.position.y - gNew) < 0.002) this.position.y = gNew;
      }
    }

    // Schritte
    if (this.grounded && res.moved > 0) {
      this.stride += res.moved;
      const len = running ? 1.25 : 0.8;
      if (this.stride > len) {
        this.stride = 0;
        res.footstep = this.surfaceAt(env, depth);
      }
    }

    this.syncModel();
    const horizSpeed = Math.hypot(this.velX, this.velZ) * (res.moved > 0.0005 ? 1 : 0);
    this.model.update(dt, {
      speed: horizSpeed,
      running,
      airborne: !this.grounded,
      activity: this.activity,
      lookAt: this.lookAt,
    });
    return res;
  }

  /** Nur Animation (z. B. im Dialog), ohne Bewegung */
  animateOnly(dt: number): void {
    this.syncModel();
    this.model.update(dt, { speed: 0, running: false, airborne: false, activity: this.activity, lookAt: this.lookAt });
  }

  private surfaceAt(env: PlayerEnvironment, depth: number): Surface {
    if (env.interiorFloor) return env.interiorFloor === 'wood' ? 'wood' : env.interiorFloor === 'dirt' ? 'dirt' : 'stone';
    if (!env.hf) return 'grass';
    if (depth > 0.05) return 'water';
    const deck = env.hf.deckAt(this.position.x, this.position.z);
    if (deck) return deck.id.includes('pier') ? 'wood' : 'stone';
    const g: GroundKind = env.hf.groundAt(this.position.x, this.position.z);
    switch (g) {
      case 'cobble':
      case 'rock':
        return 'stone';
      case 'road':
      case 'path':
      case 'field':
      case 'farm':
        return 'dirt';
      case 'sand':
        return 'sand';
      case 'water':
        return 'water';
      default:
        return 'grass';
    }
  }
}
