import * as THREE from 'three';
import { mulberry32 } from '../../core/math';
import type { Vec2 } from '../../data/types';
import { pointInPolygon, type Heightfield } from '../../world/heightfield';
import type { AnimalKind as Kind } from './models';
import { AnimalRig } from './rig';

/**
 * Nutztiere für ein lebendiges Dorfleben: Pferde auf der Koppel, Schafe auf der Weide, Hühner auf dem Hof, Fyra im
 * Lager. Seit Version 3.0 geformte Körper mit Skelett (`models.ts`, `rig.ts`) – ein Zeichenaufruf je Tier statt drei.
 */
interface Animal {
  kind: Kind;
  rig: AnimalRig;
  root: THREE.Group;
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
  way: number;
  walk: number;
  graze: number;
  look: number;
}

/** ab dieser Entfernung (m) die einfache Fassung */
const FAR: Record<Kind, number> = { horse: 24, sheep: 16, fox: 14, chicken: 9 };

/** Rechenzeit je Bild (ms) für das Nachreichen der feinen Fassungen */
const PREPARE_MS = 3;

export class AnimalSystem {
  readonly group = new THREE.Group();
  private list: Animal[] = [];
  /** Tiere, deren feine Fassung noch entsteht */
  private waiting: AnimalRig[] = [];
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
    for (const h of herds) {
      for (let i = 0; i < h.count; i++) {
        // Schafe: meist weiß, jedes fünfte braun, einzelne mit hellem Gesicht
        const coat = h.kind === 'sheep' ? (i % 5 === 3 ? 1 : i % 5 === 1 ? 2 : 0) : i;
        this.add(h.kind, new AnimalRig(h.kind, coat), h.area, { horse: 0.9, sheep: 0.45, fox: 1.05, chicken: 0.45 }[h.kind]);
      }
    }
  }

  private add(kind: Kind, rig: AnimalRig, area: Vec2[], speed: number): void {
    const p = this.randomPoint(area);
    const a: Animal = {
      kind,
      rig,
      root: rig.root,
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
      way: 0,
      walk: 0,
      graze: 0,
      look: 0,
    };
    rig.root.scale.setScalar(kind === 'horse' ? 1 : 0.92 + this.rnd() * 0.16);
    // Hühner sind zu klein für sichtbare Schatten in der Schattenkarte – spart Schatten-Drawcalls
    if (kind === 'chicken') rig.mesh.castShadow = false;
    this.group.add(rig.root);
    this.list.push(a);
    this.waiting.push(rig);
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

  /** feine Fassungen aller Tiere vollständig bauen (Prüfstand, Tests) */
  prepareAll(): void {
    for (const a of this.list) while (!a.rig.prepare(Infinity));
    this.waiting.length = 0;
  }

  update(dt: number, _time: number, focus: THREE.Vector3): void {
    // feine Fassungen nach dem Laden nebenbei fertigstellen (Hauptmenü, Heldenerschaffung); bis dahin die einfache
    if (this.waiting.length && this.waiting[0].prepare(PREPARE_MS)) this.waiting.shift();
    for (const a of this.list) {
      const dist = Math.hypot(a.x - focus.x, a.z - focus.z);
      const near = dist < 110 && !this.hidden.has(a.kind);
      if (a.root.visible !== near) {
        a.root.visible = near;
        // ferne Tiere samt Knochen aus der Szene: kein Matrizenaufwand
        if (near) this.group.add(a.root);
        else this.group.remove(a.root);
      }
      if (!near) continue;
      a.rig.setFar(dist > FAR[a.kind]);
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
      let moving = 0;
      if (a.state === 'walk') {
        const dx = a.tx - a.x, dz = a.tz - a.z;
        const d = Math.hypot(dx, dz);
        if (d < 0.2) a.timer = 0;
        else {
          let dy = Math.atan2(dx, dz) - a.yaw;
          dy = Math.atan2(Math.sin(dy), Math.cos(dy));
          a.yaw += dy * Math.min(1, dt * 3);
          moving = Math.max(0, Math.cos(dy));
          // erst den Kopf heben, dann losgehen
          const step = a.speed * dt * moving * (1 - Math.min(1, a.graze * 1.5));
          a.x += Math.sin(a.yaw) * step;
          a.z += Math.cos(a.yaw) * step;
          a.way += step / a.root.scale.x;
        }
      }
      const ease = (r: number): number => 1 - Math.exp(-dt * r);
      a.walk += ((moving > 0.2 ? 1 : 0) - a.walk) * ease(5);
      // Kopf: grasen (gesenkt), umsehen, Hühner picken
      const down = a.state !== 'graze' ? 0 : a.kind === 'chicken' ? (Math.sin(a.phase * 7) + Math.sin(a.phase * 2.3) > 0.7 ? 1 : 0.12) : a.kind === 'fox' ? 0.8 + Math.sin(a.phase * 2.2) * 0.12 : 1;
      a.graze += (down - a.graze) * ease(a.kind === 'chicken' ? 16 : a.kind === 'horse' ? 1.8 : 2.6);
      const look = a.state === 'idle' ? Math.sin(a.phase * 0.7) * 0.9 : a.state === 'graze' ? Math.sin(a.phase * 0.23) * 0.35 : 0;
      a.look += (look - a.look) * ease(a.kind === 'chicken' ? 9 : 2);
      const y = this.hf.heightAt(a.x, a.z);
      a.root.position.set(a.x, y, a.z);
      a.root.rotation.y = a.yaw;
      // Rumpf folgt dem Hang, damit die Hufe aufstehen
      if (a.kind !== 'chicken') {
        const l = a.kind === 'horse' ? 0.62 : 0.28;
        const sx = Math.sin(a.yaw) * l, sz = Math.cos(a.yaw) * l;
        const slope = Math.atan2(this.hf.heightAt(a.x - sx, a.z - sz) - this.hf.heightAt(a.x + sx, a.z + sz), l * 2);
        a.root.rotation.x += (slope - a.root.rotation.x) * ease(6);
      }
      a.rig.pose({ way: a.way, walk: a.walk, graze: a.graze, look: a.look, time: a.phase });
    }
  }
}
