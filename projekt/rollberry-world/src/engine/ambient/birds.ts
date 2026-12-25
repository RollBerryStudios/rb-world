import * as THREE from 'three';
import type { Heightfield } from '../../world/heightfield';
import type { CritterSfxId } from '../audio';
import type { Habitat, Perch, Zone } from './habitat';
import { createFlapMaterial } from './materials';
import { clamp01 } from './random';

/**
 * Vögel als ein InstancedMesh (ein Drawcall): Singvogel-Schwärme (Boids, landen auf Firsten/Zäunen/Feldern,
 * fliegen bei Annäherung auf), kreisende Greifvögel, Krähen an der Alten Warte, Fledermäuse in der Dämmerung.
 */

/** Tierlaute (= AudioEngine.critter) */
export type BirdSound = CritterSfxId;

export interface FaunaCtx {
  dt: number;
  time: number;
  minute: number;
  nightFactor: number;
  rain: number;
  wind: number;
  windDir: number;
  player: THREE.Vector3;
  /** Spieler rennt (scheucht Vögel früher auf) */
  playerRunning: boolean;
  camera: THREE.Vector3;
  /** Tierlaut auslösen (Position für Lautstärke/Panorama) */
  sound(id: BirdSound, x: number, y: number, z: number, volume?: number): void;
}

function birdGeometry(): THREE.BufferGeometry {
  // Spannweite 1 (x), Länge ~0,6 (z, vorne = +z)
  const P: number[] = [];
  const W: number[] = [];
  const tri = (a: number[], b: number[], c: number[], wing: number) => {
    P.push(...a, ...b, ...c);
    W.push(wing, wing, wing);
  };
  const nose = [0, 0.01, 0.3], tailL = [-0.06, 0, -0.32], tailR = [0.06, 0, -0.32], top = [0, 0.06, 0.02], bot = [0, -0.05, 0.02];
  const sideL = [-0.06, 0, 0.04], sideR = [0.06, 0, 0.04];
  tri(nose, sideL, top, 0);
  tri(nose, top, sideR, 0);
  tri(nose, bot, sideL, 0);
  tri(nose, sideR, bot, 0);
  tri(sideL, tailL, top, 0);
  tri(top, tailR, sideR, 0);
  tri(sideL, bot, tailL, 0);
  tri(bot, sideR, tailR, 0);
  // Schwanzfächer
  tri([0, 0.01, -0.22], [-0.11, 0.01, -0.42], [0.11, 0.01, -0.42], 0);
  // Flügel (Wurzel bleibt am Rumpf: aWing nur für äußere Punkte wirksam über |x|)
  for (const s of [-1, 1]) {
    const r0 = [0.05 * s, 0.02, 0.12], r1 = [0.05 * s, 0.02, -0.1];
    const m0 = [0.28 * s, 0.03, 0.1], m1 = [0.28 * s, 0.03, -0.12];
    const tip = [0.5 * s, 0.02, -0.08];
    tri(r0, m0, r1, 1);
    tri(r1, m0, m1, 1);
    tri(m0, tip, m1, 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('aWing', new THREE.Float32BufferAttribute(W, 1));
  g.computeVertexNormals();
  return g;
}

type BirdKind = 'song' | 'crow' | 'raptor' | 'bat';

interface Bird {
  kind: BirdKind;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  /** Flügelschlagphase */
  phase: number;
  flapRate: number;
  /** 0 = fliegt, 1 = sitzt */
  sit: number;
  perch: Perch | null;
  hopT: number;
  yaw: number;
  scale: number;
  color: THREE.Color;
  delay: number;
  visible: boolean;
}

type FlockState = 'fly' | 'landing' | 'perched' | 'roost';

interface Flock {
  kind: 'song' | 'crow';
  zone: Zone;
  birds: Bird[];
  state: FlockState;
  timer: number;
  center: THREE.Vector3;
  target: THREE.Vector3;
  perchSet: Perch[];
  alt: number;
  speed: number;
  active: boolean;
}

interface Raptor {
  bird: Bird;
  cx: number;
  cz: number;
  r: number;
  alt: number;
  ang: number;
  dir: number;
  cryT: number;
}

interface Bat {
  bird: Bird;
  ax: number;
  az: number;
  ay: number;
  t: number;
  seed: number;
}

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler(0, 0, 0, 'YXZ');
const _s = new THREE.Vector3();
const _v = new THREE.Vector3();
const _a = new THREE.Vector3();

export interface BirdCounts {
  flocks: number;
  perFlock: number;
  crows: number;
  raptors: number;
  bats: number;
}

export class BirdLife {
  readonly mesh: THREE.InstancedMesh;
  private flapAttr: THREE.InstancedBufferAttribute;
  private flocks: Flock[] = [];
  private raptors: Raptor[] = [];
  private bats: Bat[] = [];
  private all: Bird[] = [];
  private hf: Heightfield;
  private habitat: Habitat;

  constructor(hf: Heightfield, habitat: Habitat, counts: BirdCounts) {
    this.hf = hf;
    this.habitat = habitat;
    const capacity = counts.flocks * counts.perFlock + counts.crows + counts.raptors + counts.bats;
    const geo = birdGeometry();
    this.flapAttr = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, capacity) * 2), 2).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aFlap', this.flapAttr);
    const mat = createFlapMaterial(0xffffff, 'birds');
    this.mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, capacity));
    this.mesh.name = 'ambient.birds';
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.count = 0;

    const mk = (kind: BirdKind, scale: number, color: THREE.Color): Bird => {
      const b: Bird = { kind, pos: new THREE.Vector3(0, -1000, 0), vel: new THREE.Vector3(), phase: Math.random() * 10, flapRate: 12, sit: 0, perch: null, hopT: Math.random() * 3, yaw: 0, scale, color, delay: 0, visible: false };
      this.all.push(b);
      return b;
    };
    const songColors = ['#5a4a3a', '#6b5a44', '#4a4038', '#7a6650', '#3e3a36'].map((c) => new THREE.Color(c));
    const zones = [habitat.zones.village, habitat.zones.fields, habitat.zones.farm, habitat.zones.mill];
    for (let f = 0; f < counts.flocks; f++) {
      const zone = zones[f % zones.length];
      const birds: Bird[] = [];
      for (let i = 0; i < counts.perFlock; i++) birds.push(mk('song', 0.3 + Math.random() * 0.06, songColors[(i + f) % songColors.length]));
      this.flocks.push(this.makeFlock('song', zone, birds, 10 + f * 3, 7.5));
    }
    if (counts.crows > 0) {
      const crowC = new THREE.Color('#1c1a1e');
      const birds: Bird[] = [];
      for (let i = 0; i < counts.crows; i++) birds.push(mk('crow', 0.85 + Math.random() * 0.12, crowC));
      this.flocks.push(this.makeFlock('crow', habitat.zones.ruin, birds, 14, 6));
    }
    const raptorC = new THREE.Color('#6e5238');
    const rz = [habitat.zones.fields, habitat.zones.farm, habitat.zones.village];
    for (let i = 0; i < counts.raptors; i++) {
      const z = rz[i % rz.length];
      this.raptors.push({ bird: mk('raptor', 1.25, raptorC), cx: z.x + 20, cz: z.z - 10, r: 28 + i * 9, alt: 38 + i * 9, ang: i * 2, dir: i % 2 ? 1 : -1, cryT: 10 + Math.random() * 20 });
    }
    const batC = new THREE.Color('#231d1c');
    const batAnchors = [habitat.zones.village, habitat.zones.mill, habitat.zones.ruin, habitat.zones.farm];
    for (let i = 0; i < counts.bats; i++) {
      const z = batAnchors[i % batAnchors.length];
      const a = (i * 2.4) % (Math.PI * 2);
      const ax = z.x + Math.cos(a) * z.r * 0.4, az = z.z + Math.sin(a) * z.r * 0.4;
      this.bats.push({ bird: mk('bat', 0.34, batC), ax, az, ay: hf.heightAt(ax, az) + 5 + (i % 3) * 1.5, t: Math.random() * 100, seed: i * 1.7 });
    }
    for (const b of this.all) b.flapRate = b.kind === 'bat' ? 15 : b.kind === 'raptor' ? 3.2 : b.kind === 'crow' ? 6 : 13;
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, capacity) * 3), 3);
    this.all.forEach((b, i) => this.mesh.setColorAt(i, b.color));
    this.mesh.instanceColor.needsUpdate = true;
  }

  private makeFlock(kind: 'song' | 'crow', zone: Zone, birds: Bird[], alt: number, speed: number): Flock {
    const c = new THREE.Vector3(zone.x, this.hf.heightAt(zone.x, zone.z) + alt, zone.z);
    for (const b of birds) b.pos.copy(c).add(_v.set(Math.random() * 6 - 3, Math.random() * 2, Math.random() * 6 - 3));
    return { kind, zone, birds, state: 'fly', timer: 5 + Math.random() * 10, center: c.clone(), target: c.clone(), perchSet: [], alt, speed, active: false };
  }

  /** Dachfirste etc. nachträglich (aus der Höhenabtastung) ergänzen */
  addPerches(zoneId: keyof Habitat['zones'], perches: Perch[]): void {
    this.habitat.zones[zoneId].perches.push(...perches);
  }

  get instances(): number {
    return this.mesh.count;
  }

  /** Zustand der Schwärme (Prüfstand/Tests) */
  debug(): { kind: string; zone: string; state: string; x: number; y: number; z: number }[] {
    return this.flocks.map((f) => ({ kind: f.kind, zone: f.zone.id, state: f.state, x: +f.center.x.toFixed(1), y: +f.center.y.toFixed(1), z: +f.center.z.toFixed(1) }));
  }

  update(c: FaunaCtx): void {
    const day = 1 - c.nightFactor;
    const dusk = c.nightFactor > 0.25 && c.nightFactor < 0.97 ? 1 : 0;
    const h = c.minute / 60;
    const batTime = (h > 19 && h < 23.5) || (h > 3.5 && h < 6);
    for (const f of this.flocks) this.updateFlock(f, c, day);
    for (const r of this.raptors) this.updateRaptor(r, c, day);
    for (const b of this.bats) this.updateBat(b, c, batTime && dusk > 0 && c.rain < 0.4);
    this.write(c);
  }

  private pickPerches(f: Flock): void {
    const z = f.zone;
    const usePerch = z.perches.length > 0 && (f.kind === 'crow' || Math.random() < 0.6);
    const pool = usePerch ? z.perches : z.ground;
    if (!pool.length) {
      f.perchSet = [];
      return;
    }
    // zusammenhängender Abschnitt: Startpunkt + nächste Nachbarn
    const start = pool[Math.floor(Math.random() * pool.length)];
    const sorted = [...pool].sort((a, b) => Math.hypot(a.x - start.x, a.z - start.z) - Math.hypot(b.x - start.x, b.z - start.z));
    const set = sorted.slice(0, f.birds.length);
    // Bodenstellen um den Startpunkt streuen
    f.perchSet = usePerch
      ? set
      : f.birds.map((_, i) => {
          const a = i * 2.39996, d = 0.4 + Math.sqrt(i) * 0.55;
          const x = start.x + Math.cos(a) * d, zz = start.z + Math.sin(a) * d;
          return { x, z: zz, y: this.hf.heightAt(x, zz), yaw: Math.random() * Math.PI * 2 };
        });
  }

  private updateFlock(f: Flock, c: FaunaCtx, day: number): void {
    const dt = c.dt;
    const dCam = Math.hypot(c.camera.x - f.zone.x, c.camera.z - f.zone.z);
    const isCrow = f.kind === 'crow';
    // aktiv nur nahe der Kamera
    f.active = dCam < f.zone.r + 140;
    if (!f.active) {
      for (const b of f.birds) b.visible = false;
      return;
    }
    const sleepy = isCrow ? c.nightFactor > 0.85 : day < 0.35 || c.rain > 0.6;
    f.timer -= dt;
    const playerNear = (p: { x: number; z: number }) => Math.hypot(c.player.x - p.x, c.player.z - p.z) < (c.playerRunning ? 13 : 8.5);
    switch (f.state) {
      case 'fly': {
        // Ziel wandert über die Zone
        if (f.center.distanceTo(f.target) < 6 || f.timer < 0) {
          const a = Math.random() * Math.PI * 2, d = Math.random() * f.zone.r * 0.8;
          const tx = f.zone.x + Math.cos(a) * d, tz = f.zone.z + Math.sin(a) * d;
          f.target.set(tx, this.hf.heightAt(tx, tz) + f.alt * (0.7 + Math.random() * 0.6), tz);
          if (f.timer < 0) {
            f.timer = 6 + Math.random() * 8;
            if (Math.random() < 0.55 || sleepy) {
              this.pickPerches(f);
              if (f.perchSet.length >= f.birds.length && !f.perchSet.some(playerNear)) {
                f.state = 'landing';
                f.timer = 14;
                f.birds.forEach((b, i) => {
                  b.perch = f.perchSet[i];
                  b.delay = Math.random() * 1.2;
                });
              }
            }
          }
        }
        break;
      }
      case 'landing':
        if (f.birds.every((b) => b.sit > 0.99)) {
          f.state = sleepy && !isCrow ? 'roost' : 'perched';
          f.timer = 15 + Math.random() * 30;
        } else if (f.timer < 0 || f.perchSet.some(playerNear)) this.takeOff(f, c);
        break;
      case 'perched':
        if (f.perchSet.some(playerNear) || (f.timer < 0 && !sleepy)) this.takeOff(f, c);
        break;
      case 'roost':
        // Singvögel schlafen (unsichtbar weit weg ist zu aufwendig – sie bleiben sitzen, nachts kaum sichtbar)
        if (!sleepy || f.perchSet.some(playerNear)) this.takeOff(f, c);
        break;
    }
    // Schwarm-Zentrum
    f.center.set(0, 0, 0);
    for (const b of f.birds) f.center.add(b.pos);
    f.center.multiplyScalar(1 / f.birds.length);
    const sitting = f.state !== 'fly';
    for (let i = 0; i < f.birds.length; i++) {
      const b = f.birds[i];
      b.visible = true;
      if (sitting && b.perch) {
        if (b.delay > 0) {
          b.delay -= dt;
          this.flyBoid(b, f, f.target, dt, i);
          continue;
        }
        const p = b.perch;
        _v.set(p.x - b.pos.x, p.y - b.pos.y, p.z - b.pos.z);
        const d = _v.length();
        if (b.sit < 1 && d > 0.08) {
          // Anflug: Geschwindigkeit nimmt zum Ziel hin ab
          const sp = Math.min(f.speed, 0.6 + d * 1.6);
          _v.multiplyScalar(sp / Math.max(d, 1e-3));
          b.vel.lerp(_v, 1 - Math.exp(-6 * dt));
          b.pos.addScaledVector(b.vel, dt);
          b.sit = d < 0.5 ? Math.max(b.sit, 1 - d / 0.5) * 0.98 : 0;
        } else {
          b.sit = 1;
          b.pos.set(p.x, p.y, p.z);
          b.vel.set(0, 0, 0);
          // Hüpfen/Picken am Boden bzw. Umdrehen auf dem First
          b.hopT -= dt;
          if (b.hopT < 0) {
            b.hopT = 1.5 + Math.random() * 4;
            b.yaw = p.yaw + (Math.random() < 0.5 ? 0 : Math.PI) + (Math.random() - 0.5) * 0.8;
          }
        }
        continue;
      }
      this.flyBoid(b, f, f.target, dt, i);
    }
    // Rufe
    if (!sleepy && Math.random() < dt * (isCrow ? 0.12 : 0.05)) {
      const b = f.birds[Math.floor(Math.random() * f.birds.length)];
      c.sound(isCrow ? 'crow' : 'songbird', b.pos.x, b.pos.y, b.pos.z, isCrow ? 1 : 0.7);
    }
  }

  private takeOff(f: Flock, c: FaunaCtx): void {
    f.state = 'fly';
    f.timer = 8 + Math.random() * 10;
    const away = _a.set(f.center.x - c.player.x, 0, f.center.z - c.player.z);
    if (away.lengthSq() < 1) away.set(1, 0, 0);
    away.normalize();
    f.target.set(f.center.x + away.x * 30, f.center.y + f.alt, f.center.z + away.z * 30);
    for (const b of f.birds) {
      if (b.sit > 0.5) {
        b.vel.set(away.x * 2 + (Math.random() - 0.5) * 3, 3 + Math.random() * 2.5, away.z * 2 + (Math.random() - 0.5) * 3);
        b.delay = 0;
      }
      b.sit = 0;
      b.perch = null;
    }
    c.sound(f.kind === 'crow' ? 'crow' : 'flock', f.center.x, f.center.y, f.center.z, 1);
  }

  private flyBoid(b: Bird, f: Flock, target: THREE.Vector3, dt: number, idx: number): void {
    b.sit = 0;
    const acc = _a.set(0, 0, 0);
    // Ziel + Zusammenhalt
    acc.addScaledVector(_v.subVectors(target, b.pos), 0.25);
    acc.addScaledVector(_v.subVectors(f.center, b.pos), 0.9);
    // Abstand + Ausrichtung
    let ax = 0, ay = 0, az = 0;
    for (let j = 0; j < f.birds.length; j++) {
      if (j === idx) continue;
      const o = f.birds[j];
      const dx = b.pos.x - o.pos.x, dy = b.pos.y - o.pos.y, dz = b.pos.z - o.pos.z;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 < 1.2 && d2 > 1e-6) {
        const k = (1.2 - d2) * 6;
        ax += dx * k;
        ay += dy * k;
        az += dz * k;
      }
      acc.x += (o.vel.x - b.vel.x) * 0.05;
      acc.y += (o.vel.y - b.vel.y) * 0.05;
      acc.z += (o.vel.z - b.vel.z) * 0.05;
    }
    acc.x += ax;
    acc.y += ay;
    acc.z += az;
    // Boden meiden
    const g = this.hf.heightAt(b.pos.x, b.pos.z);
    if (b.pos.y < g + 3) acc.y += (g + 3 - b.pos.y) * 4;
    // leichtes Flattern
    acc.x += Math.sin(b.phase * 0.37 + idx) * 1.5;
    acc.y += Math.sin(b.phase * 0.23 + idx * 2.1) * 0.8;
    b.vel.addScaledVector(acc, dt);
    const sp = b.vel.length();
    const max = f.speed * (1 + (idx % 5) * 0.04);
    const min = f.speed * 0.55;
    if (sp > max) b.vel.multiplyScalar(max / sp);
    else if (sp < min && sp > 1e-4) b.vel.multiplyScalar(min / sp);
    b.pos.addScaledVector(b.vel, dt);
  }

  private updateRaptor(r: Raptor, c: FaunaCtx, day: number): void {
    const b = r.bird;
    const dCam = Math.hypot(c.camera.x - r.cx, c.camera.z - r.cz);
    b.visible = day > 0.5 && c.rain < 0.35 && dCam < 260;
    if (!b.visible) return;
    // Thermik wandert langsam
    r.ang += (c.dt * r.dir * 7) / r.r;
    r.cx += Math.sin(c.time * 0.013 + r.r) * c.dt * 0.4;
    r.cz += Math.cos(c.time * 0.011 + r.alt) * c.dt * 0.4;
    const x = r.cx + Math.cos(r.ang) * r.r, z = r.cz + Math.sin(r.ang) * r.r;
    const y = this.hf.heightAt(r.cx, r.cz) + r.alt + Math.sin(c.time * 0.07 + r.r) * 4;
    b.vel.set(x - b.pos.x, y - b.pos.y, z - b.pos.z).multiplyScalar(1 / Math.max(c.dt, 1e-3));
    if (b.pos.y < -500) b.vel.set(0, 0, 0);
    b.pos.set(x, y, z);
    r.cryT -= c.dt;
    if (r.cryT < 0) {
      r.cryT = 18 + Math.random() * 30;
      c.sound('raptor', x, y, z, 1);
    }
  }

  private updateBat(bt: Bat, c: FaunaCtx, on: boolean): void {
    const b = bt.bird;
    const dCam = Math.hypot(c.camera.x - bt.ax, c.camera.z - bt.az);
    b.visible = on && dCam < 90;
    if (!b.visible) return;
    bt.t += c.dt;
    const t = bt.t, s = bt.seed;
    // zickzack-Schleifen
    const x = bt.ax + Math.sin(t * 0.9 + s) * 7 + Math.sin(t * 2.7 + s * 3) * 2.2;
    const z = bt.az + Math.cos(t * 0.7 + s * 2) * 7 + Math.cos(t * 3.1 + s) * 2.2;
    const y = bt.ay + Math.sin(t * 1.9 + s) * 1.6 + Math.sin(t * 5.3) * 0.4;
    const inv = 1 / Math.max(c.dt, 1e-3);
    b.vel.set((x - b.pos.x) * inv, (y - b.pos.y) * inv, (z - b.pos.z) * inv);
    if (b.vel.lengthSq() > 400) b.vel.setLength(8);
    b.pos.set(x, y, z);
    if (Math.random() < c.dt * 0.08) c.sound('bat', x, y, z, 1);
  }

  private write(c: FaunaCtx): void {
    let n = 0;
    const fl = this.flapAttr.array as Float32Array;
    for (const b of this.all) {
      if (!b.visible) continue;
      // Ausrichtung nach Flugrichtung (sitzend: Perch-Richtung)
      const sp = b.vel.length();
      let yaw = b.yaw, pitch = 0, roll = 0;
      if (b.sit < 0.5 && sp > 0.2) {
        const ty = Math.atan2(b.vel.x, b.vel.z);
        let d = ty - b.yaw;
        d = Math.atan2(Math.sin(d), Math.cos(d));
        b.yaw += d * (1 - Math.exp(-8 * c.dt));
        yaw = b.yaw;
        pitch = -Math.atan2(b.vel.y, Math.hypot(b.vel.x, b.vel.z)) * 0.6;
        roll = -d * 0.8;
      }
      _e.set(pitch, yaw, roll, 'YXZ');
      _q.setFromEuler(_e);
      _s.setScalar(b.scale);
      _m.compose(b.pos, _q, _s);
      this.mesh.setMatrixAt(n, _m);
      if (this.mesh.instanceColor) this.mesh.setColorAt(n, b.color);
      // Flügel: Raubvogel gleitet meist, Singvögel schlagen + gleiten in Phasen
      let lift = 0, fold = clamp01(b.sit);
      if (fold < 1) {
        b.phase += c.dt * b.flapRate;
        let flapping = 1;
        if (b.kind === 'raptor') flapping = Math.sin(c.time * 0.21 + b.scale) > 0.85 ? 1 : 0;
        else if (b.kind === 'song') flapping = Math.sin(b.phase * 0.09) > -0.3 || b.vel.y > 0.5 ? 1 : 0.15;
        const glide = b.kind === 'raptor' ? 0.12 + 0.05 * Math.sin(c.time) : 0.05;
        lift = flapping * Math.sin(b.phase) * (b.kind === 'bat' ? 1.1 : b.kind === 'raptor' ? 0.5 : 0.9) + (1 - flapping) * glide;
        lift *= 1 - fold;
      } else {
        lift = -0.15;
        fold = 1;
      }
      fl[n * 2] = lift;
      fl[n * 2 + 1] = fold;
      n++;
    }
    this.mesh.count = n;
    this.mesh.visible = n > 0;
    if (n > 0) {
      this.mesh.instanceMatrix.clearUpdateRanges();
      this.mesh.instanceMatrix.addUpdateRange(0, n * 16);
      this.mesh.instanceMatrix.needsUpdate = true;
      if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
      this.flapAttr.clearUpdateRanges();
      this.flapAttr.addUpdateRange(0, n * 2);
      this.flapAttr.needsUpdate = true;
    }
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.mesh.removeFromParent();
  }
}
