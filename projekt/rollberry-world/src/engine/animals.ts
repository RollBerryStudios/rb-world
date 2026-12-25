import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry32 } from '../core/math';
import type { Vec2 } from '../data/types';
import { pointInPolygon, type Heightfield } from '../world/heightfield';

/**
 * Nutztiere für ein lebendiges Dorfleben: Pferde auf der Koppel, Schafe auf der Weide, Hühner auf dem Hof.
 * Einfache, gemeinsam genutzte Materialien; jedes Tier besteht aus wenigen Teilen (Rumpf, Kopf, Schweif).
 */
type Kind = 'horse' | 'sheep' | 'chicken' | 'fox';

interface Animal {
  kind: Kind;
  root: THREE.Group;
  head: THREE.Object3D;
  tail: THREE.Object3D | null;
  x: number;
  z: number;
  yaw: number;
  tx: number;
  tz: number;
  state: 'walk' | 'graze' | 'idle';
  timer: number;
  phase: number;
  speed: number;
  area: Vec2[];
}

const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 });

function colored(geo: THREE.BufferGeometry, color: string, m?: THREE.Matrix4): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo;
  if (m) g.applyMatrix4(m);
  const c = new THREE.Color(color);
  const n = g.getAttribute('position').count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) arr.set([c.r, c.g, c.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  g.deleteAttribute('uv');
  return g;
}

const M = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) =>
  new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));

function mesh(parts: THREE.BufferGeometry[]): THREE.Mesh {
  const m = new THREE.Mesh(mergeGeometries(parts, false)!, mat);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

function horse(coat: string, mane: string): { root: THREE.Group; head: THREE.Object3D; tail: THREE.Object3D } {
  const root = new THREE.Group();
  const legs: THREE.BufferGeometry[] = [];
  const leg = new THREE.CylinderGeometry(0.07, 0.055, 0.95, 7);
  for (const [x, z] of [[0.22, 0.62], [-0.22, 0.62], [0.22, -0.62], [-0.22, -0.62]]) {
    legs.push(colored(leg.clone(), coat, M(x, 0.48, z)));
    legs.push(colored(new THREE.CylinderGeometry(0.075, 0.08, 0.1, 7), '#2a2018', M(x, 0.05, z)));
  }
  const body = colored(new THREE.CapsuleGeometry(0.36, 1.05, 6, 12), coat, M(0, 1.22, 0, Math.PI / 2, 0, 0, 1, 1, 1));
  root.add(mesh([body, ...legs]));
  const head = new THREE.Group();
  head.position.set(0, 1.45, 0.75);
  const neck = colored(new THREE.CylinderGeometry(0.16, 0.25, 0.8, 9), coat, M(0, 0.32, 0.12, 0.6, 0, 0));
  const skull = colored(new THREE.BoxGeometry(0.24, 0.26, 0.55), coat, M(0, 0.62, 0.48, 0.5, 0, 0));
  const nose = colored(new THREE.BoxGeometry(0.2, 0.2, 0.2), '#3a2a20', M(0, 0.48, 0.72, 0.5, 0, 0));
  const maneG = colored(new THREE.BoxGeometry(0.08, 0.7, 0.18), mane, M(0, 0.42, -0.02, 0.6, 0, 0));
  const ears = [0.08, -0.08].map((x) => colored(new THREE.ConeGeometry(0.04, 0.13, 5), coat, M(x, 0.82, 0.32, 0.3, 0, 0)));
  const eyes = [0.125, -0.125].map((x) => colored(new THREE.SphereGeometry(0.03, 6, 5), '#101010', M(x, 0.68, 0.55)));
  head.add(mesh([neck, skull, nose, maneG, ...ears, ...eyes]));
  root.add(head);
  const tail = new THREE.Group();
  tail.position.set(0, 1.3, -0.82);
  tail.add(mesh([colored(new THREE.ConeGeometry(0.1, 0.75, 7), mane, M(0, -0.35, -0.08, Math.PI + 0.25, 0, 0))]));
  root.add(tail);
  return { root, head, tail };
}

function sheep(wool: string): { root: THREE.Group; head: THREE.Object3D; tail: THREE.Object3D | null } {
  const root = new THREE.Group();
  const parts: THREE.BufferGeometry[] = [];
  const blob = new THREE.IcosahedronGeometry(0.22, 1);
  const rnd = mulberry32(7);
  for (let i = 0; i < 9; i++) {
    parts.push(colored(blob.clone(), wool, M((rnd() - 0.5) * 0.35, 0.58 + (rnd() - 0.5) * 0.12, (rnd() - 0.5) * 0.6, 0, 0, 0, 1 + rnd() * 0.3)));
  }
  const leg = new THREE.CylinderGeometry(0.035, 0.03, 0.42, 6);
  for (const [x, z] of [[0.12, 0.22], [-0.12, 0.22], [0.12, -0.22], [-0.12, -0.22]]) parts.push(colored(leg.clone(), '#2a2420', M(x, 0.21, z)));
  root.add(mesh(parts));
  const head = new THREE.Group();
  head.position.set(0, 0.66, 0.36);
  head.add(
    mesh([
      colored(new THREE.BoxGeometry(0.15, 0.17, 0.24), '#2a2420', M(0, 0, 0.1, 0.25, 0, 0)),
      colored(new THREE.IcosahedronGeometry(0.1, 1), wool, M(0, 0.08, 0.02)),
      ...[0.1, -0.1].map((x) => colored(new THREE.BoxGeometry(0.1, 0.03, 0.05), '#2a2420', M(x, 0.03, 0.02, 0, 0, x > 0 ? -0.4 : 0.4))),
    ]),
  );
  root.add(head);
  return { root, head, tail: null };
}

/** Rotfuchs – Fyra im Lager der Gefährten (Version 2.19): schlanker Rumpf, weiße Brust, dunkle Läufe, buschiger Schweif mit weißer Spitze */
function fox(): { root: THREE.Group; head: THREE.Object3D; tail: THREE.Object3D } {
  const coat = '#c8632a', dark = '#2a1c14', white = '#f0e8dc';
  const root = new THREE.Group();
  const parts: THREE.BufferGeometry[] = [
    colored(new THREE.SphereGeometry(0.13, 10, 8), coat, M(0, 0.3, -0.02, 0, 0, 0, 0.95, 0.95, 2.1)),
    colored(new THREE.SphereGeometry(0.1, 8, 6), white, M(0, 0.26, 0.2, 0, 0, 0, 0.85, 0.9, 1.0)),
    colored(new THREE.SphereGeometry(0.1, 8, 6), coat, M(0, 0.37, 0.22, -0.5, 0, 0, 0.9, 0.9, 1.3)),
  ];
  const leg = new THREE.CylinderGeometry(0.026, 0.02, 0.24, 6);
  for (const [x, z] of [[0.075, 0.17], [-0.075, 0.17], [0.075, -0.2], [-0.075, -0.2]]) parts.push(colored(leg.clone(), dark, M(x, 0.12, z)));
  root.add(mesh(parts));
  const head = new THREE.Group();
  head.position.set(0, 0.45, 0.31);
  head.add(
    mesh([
      colored(new THREE.SphereGeometry(0.095, 10, 8), coat, M(0, 0, 0, 0, 0, 0, 1.1, 0.95, 1.0)),
      colored(new THREE.ConeGeometry(0.055, 0.15, 7), coat, M(0, -0.025, 0.12, Math.PI / 2, 0, 0)),
      colored(new THREE.SphereGeometry(0.06, 8, 6), white, M(0, -0.045, 0.06, 0, 0, 0, 1.25, 0.7, 1.1)),
      colored(new THREE.SphereGeometry(0.017, 6, 5), dark, M(0, -0.022, 0.195)),
      ...[1, -1].flatMap((sx) => [
        colored(new THREE.ConeGeometry(0.04, 0.11, 4), coat, M(sx * 0.06, 0.11, -0.01, 0, 0, -sx * 0.22)),
        colored(new THREE.ConeGeometry(0.022, 0.07, 4), dark, M(sx * 0.06, 0.12, 0.004, 0, 0, -sx * 0.22)),
        colored(new THREE.SphereGeometry(0.013, 6, 5), dark, M(sx * 0.045, 0.02, 0.085)),
      ]),
    ]),
  );
  root.add(head);
  const tail = new THREE.Group();
  tail.position.set(0, 0.32, -0.27);
  tail.add(
    mesh([
      colored(new THREE.SphereGeometry(0.085, 8, 7), coat, M(0, 0.02, -0.17, 0.25, 0, 0, 1, 1, 2.3)),
      colored(new THREE.SphereGeometry(0.06, 7, 6), white, M(0, 0.065, -0.34, 0.25, 0, 0, 1, 1, 1.3)),
    ]),
  );
  root.add(tail);
  return { root, head, tail };
}

function chicken(color: string): { root: THREE.Group; head: THREE.Object3D; tail: THREE.Object3D | null } {
  const root = new THREE.Group();
  const body = colored(new THREE.SphereGeometry(0.11, 9, 7), color, M(0, 0.2, 0, 0, 0, 0, 1, 0.9, 1.25));
  const tail = colored(new THREE.ConeGeometry(0.06, 0.14, 5), color, M(0, 0.28, -0.13, -0.8, 0, 0));
  const legs = [0.04, -0.04].map((x) => colored(new THREE.CylinderGeometry(0.008, 0.008, 0.12, 4), '#d8a030', M(x, 0.06, 0)));
  root.add(mesh([body, tail, ...legs]));
  const head = new THREE.Group();
  head.position.set(0, 0.3, 0.1);
  head.add(
    mesh([
      colored(new THREE.SphereGeometry(0.05, 8, 6), color, M(0, 0.02, 0)),
      colored(new THREE.ConeGeometry(0.02, 0.05, 5), '#e0a020', M(0, 0.01, 0.06, Math.PI / 2, 0, 0)),
      colored(new THREE.BoxGeometry(0.015, 0.04, 0.05), '#c02020', M(0, 0.07, 0.0)),
      colored(new THREE.BoxGeometry(0.012, 0.03, 0.02), '#c02020', M(0, -0.03, 0.05)),
    ]),
  );
  root.add(head);
  return { root, head, tail: null };
}

export class AnimalSystem {
  readonly group = new THREE.Group();
  private list: Animal[] = [];
  private rnd = mulberry32(2024);
  /** Tierarten, die gerade nicht da sind (z. B. die Füchsin Fyra, solange sie gesucht wird) */
  private hidden = new Set<Kind>();

  /** Tierart aus- oder einblenden (nach Spielstand) */
  setHidden(kind: Kind, hidden: boolean): void {
    if (hidden) this.hidden.add(kind);
    else this.hidden.delete(kind);
  }

  constructor(private hf: Heightfield, herds: { kind: Kind; area: Vec2[]; count: number }[]) {
    this.group.name = 'animals';
    const coats: [string, string][] = [['#6a4228', '#2a1a10'], ['#d8d0c4', '#8a8478'], ['#2a2420', '#1a1410'], ['#9a5a30', '#e8e0d0']];
    const hens = ['#f0ece0', '#b0703a', '#8a4a2a', '#f0ece0', '#d8b080', '#3a2a20'];
    for (const h of herds) {
      for (let i = 0; i < h.count; i++) {
        if (h.kind === 'horse') this.add('horse', horse(...coats[i % coats.length]), h.area, 0.9);
        else if (h.kind === 'sheep') this.add('sheep', sheep(i % 5 === 3 ? '#4a4038' : '#ece6d8'), h.area, 0.45);
        else if (h.kind === 'fox') this.add('fox', fox(), h.area, 1.25);
        else this.add('chicken', chicken(hens[i % hens.length]), h.area, 0.7);
      }
    }
  }

  private add(kind: Kind, parts: { root: THREE.Group; head: THREE.Object3D; tail: THREE.Object3D | null }, area: Vec2[], speed: number): void {
    const p = this.randomPoint(area);
    const a: Animal = {
      kind,
      root: parts.root,
      head: parts.head,
      tail: parts.tail,
      x: p[0],
      z: p[1],
      yaw: this.rnd() * Math.PI * 2,
      tx: p[0],
      tz: p[1],
      state: 'graze',
      timer: this.rnd() * 6,
      phase: this.rnd() * 10,
      speed,
      area,
    };
    // Hühner sind zu klein für sichtbare Schatten in der Schattenkarte – spart Schatten-Drawcalls
    if (kind === 'chicken') parts.root.traverse((o) => (o.castShadow = false));
    this.group.add(parts.root);
    this.list.push(a);
  }

  /** Wurzelobjekte aller Tiere (für die Schattenplanung) */
  roots(): THREE.Object3D[] {
    return this.list.map((a) => a.root);
  }

  private randomPoint(area: Vec2[]): Vec2 {
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const [x, z] of area) {
      minX = Math.min(minX, x); maxX = Math.max(maxX, x);
      minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z);
    }
    for (let i = 0; i < 30; i++) {
      const x = minX + 0.8 + this.rnd() * (maxX - minX - 1.6);
      const z = minZ + 0.8 + this.rnd() * (maxZ - minZ - 1.6);
      if (pointInPolygon(x, z, area)) return [x, z];
    }
    return area[0];
  }

  /** Positionen für die Kollision der Spielfigur */
  obstacles(): { x: number; z: number; r: number }[] {
    return this.list.filter((a) => !this.hidden.has(a.kind)).map((a) => ({ x: a.x, z: a.z, r: a.kind === 'horse' ? 0.55 : a.kind === 'sheep' ? 0.35 : 0.12 }));
  }

  /** größere Tiere im Umkreis als Hindernis der Gesprächskamera: Mitte, Kopfhöhe (Welt) und Radius samt Rumpflänge */
  bulky(x: number, z: number, radius: number): { x: number; y: number; z: number; r: number }[] {
    const out: { x: number; y: number; z: number; r: number }[] = [];
    for (const a of this.list) {
      if (this.hidden.has(a.kind) || (a.kind !== 'horse' && a.kind !== 'sheep')) continue;
      if (Math.hypot(a.x - x, a.z - z) > radius) continue;
      out.push({ x: a.x, y: this.hf.heightAt(a.x, a.z) + (a.kind === 'horse' ? 1.7 : 0.8), z: a.z, r: a.kind === 'horse' ? 0.95 : 0.45 });
    }
    return out;
  }

  update(dt: number, time: number, focus: THREE.Vector3): void {
    for (const a of this.list) {
      const near = Math.hypot(a.x - focus.x, a.z - focus.z) < 110 && !this.hidden.has(a.kind);
      a.root.visible = near;
      if (!near) continue;
      a.timer -= dt;
      a.phase += dt;
      if (a.timer <= 0) {
        if (a.state === 'walk') {
          a.state = this.rnd() < 0.7 ? 'graze' : 'idle';
          a.timer = 4 + this.rnd() * (a.kind === 'chicken' ? 4 : 10);
        } else {
          const p = this.randomPoint(a.area);
          a.tx = p[0];
          a.tz = p[1];
          a.state = 'walk';
          a.timer = 20;
        }
      }
      let bob = 0;
      if (a.state === 'walk') {
        const dx = a.tx - a.x, dz = a.tz - a.z;
        const d = Math.hypot(dx, dz);
        if (d < 0.2) a.timer = 0;
        else {
          const want = Math.atan2(dx, dz);
          let dy = want - a.yaw;
          dy = Math.atan2(Math.sin(dy), Math.cos(dy));
          a.yaw += dy * Math.min(1, dt * 3);
          const step = a.speed * dt * Math.max(0, Math.cos(dy));
          a.x += Math.sin(a.yaw) * step;
          a.z += Math.cos(a.yaw) * step;
          bob = Math.abs(Math.sin(a.phase * (a.kind === 'chicken' ? 16 : 7))) * (a.kind === 'horse' ? 0.04 : 0.025);
        }
      }
      a.root.position.set(a.x, this.hf.heightAt(a.x, a.z) + bob, a.z);
      a.root.rotation.y = a.yaw;
      // Kopf: grasen (gesenkt), umsehen, Hühner picken
      let pitch = 0;
      if (a.state === 'graze') {
        pitch = a.kind === 'chicken' ? (Math.sin(a.phase * 9) > 0.6 ? 0.9 : 0.1) : a.kind === 'horse' ? 1.0 + Math.sin(a.phase * 1.3) * 0.05 : a.kind === 'fox' ? 0.55 + Math.sin(a.phase * 2.2) * 0.12 : 0.7;
      }
      a.head.rotation.x += (pitch - a.head.rotation.x) * Math.min(1, dt * (a.kind === 'chicken' ? 18 : 3));
      a.head.rotation.y = a.state === 'idle' ? Math.sin(a.phase * 0.7) * 0.4 : 0;
      if (a.tail) a.tail.rotation.y = Math.sin(time * 2.1 + a.phase) * 0.35;
    }
  }
}
