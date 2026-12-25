import * as THREE from 'three';
import type { CollisionWorld } from '../world/collision';

// wiederverwendete Hilfsobjekte (keine Allokationen pro Bild)
const _eye = new THREE.Vector3();
const _ndc = new THREE.Vector2();
const _sphere = new THREE.Sphere();
const _hit = new THREE.Vector3();
const _dir = new THREE.Vector3();

export interface Interactable {
  id: string;
  kind: 'npc' | 'door' | 'locked' | 'pickup' | 'dropped' | 'chest' | 'read' | 'special' | 'bed';
  /** Zielpunkt (Welt) */
  pos: THREE.Vector3;
  /** Größe des Ziels (für Mauszeiger-Treffer und Reichweite) */
  radius: number;
  /** Collider-IDs, die bei der Sichtprüfung ignoriert werden */
  ignoreIds?: string[];
  /** Prompt-Text, z. B. „Mit Berthold sprechen“ */
  label(): string;
  sub?(): string | undefined;
  /** null → möglich; Text → nicht möglich (Begründung wird angezeigt) */
  blocked?(): string | null;
  action(): void;
  /** größere Reichweite (NPCs) */
  range?: number;
}

export interface Selection {
  target: Interactable;
  inRange: boolean;
  visible: boolean;
  hovered: boolean;
}

/**
 * Wählt das passende Interaktionsziel: Mauszeiger (falls über einem Ziel), sonst das Ziel vor der
 * Spielfigur. Prüft Reichweite und Sichtverbindung (Strahl gegen Collider).
 */
/** Sichtprüfung je Ziel wiederverwenden, solange Auge und Ziel (fast) stillstehen – höchstens so alt (s) */
const LOS_MAX_AGE = 0.2;
const LOS_EPS2 = 0.03 * 0.03;

interface LosEntry {
  ex: number;
  ey: number;
  ez: number;
  tx: number;
  ty: number;
  tz: number;
  at: number;
  visible: boolean;
  coll: CollisionWorld | null;
}

export class InteractionSystem {
  private raycaster = new THREE.Raycaster();
  private marker: THREE.Mesh;
  private markerTime = 0;
  current: Selection | null = null;
  defaultRange = 2.7;
  /** Zwischenspeicher der Sichtprüfungen (Strahltests nur bei Bewegung bzw. mit niedriger Rate) */
  private los = new Map<string, LosEntry>();
  private clock = 0;

  constructor(scene: THREE.Scene) {
    const geo = new THREE.OctahedronGeometry(0.09, 0);
    geo.scale(1, 1.6, 1);
    const mat = new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.9, depthTest: false });
    this.marker = new THREE.Mesh(geo, mat);
    this.marker.renderOrder = 999;
    this.marker.visible = false;
    scene.add(this.marker);
  }

  /** Markierung in eine andere Szene (Region) verschieben */
  attach(scene: THREE.Scene): void {
    scene.add(this.marker);
  }

  update(
    dt: number,
    list: Interactable[],
    player: { pos: THREE.Vector3; eye: number; yaw: number },
    camera: THREE.Camera,
    mouse: { x: number; y: number; active: boolean },
    collision: CollisionWorld | null,
  ): Selection | null {
    const eye = _eye.set(player.pos.x, player.pos.y + player.eye * 0.9, player.pos.z);
    this.clock += dt;
    if (this.los.size > 256) this.los.clear();
    let hovered: Interactable | null = null;
    if (mouse.active) {
      const ndc = _ndc.set((mouse.x / window.innerWidth) * 2 - 1, -(mouse.y / window.innerHeight) * 2 + 1);
      this.raycaster.setFromCamera(ndc, camera);
      const ray = this.raycaster.ray;
      let best = Infinity;
      for (const it of list) {
        const d = ray.origin.distanceTo(it.pos);
        if (d > 30) continue;
        _sphere.center.copy(it.pos);
        _sphere.radius = Math.max(0.35, it.radius);
        const hit = ray.intersectSphere(_sphere, _hit);
        if (hit && d < best) {
          best = d;
          hovered = it;
        }
      }
    }

    const fx = Math.sin(player.yaw), fz = Math.cos(player.yaw);
    let bestScore = Infinity;
    let best: Interactable | null = null;
    for (const it of list) {
      const dx = it.pos.x - player.pos.x, dz = it.pos.z - player.pos.z;
      const dist = Math.hypot(dx, dz);
      const range = (it.range ?? this.defaultRange) + it.radius;
      if (dist > range) continue;
      if (Math.abs(it.pos.y - player.pos.y) > 3) continue;
      const cos = dist > 0.01 ? (dx * fx + dz * fz) / dist : 1;
      if (cos < -0.2 && dist > 1.0) continue;
      const score = dist + (1 - cos) * 1.6;
      if (score < bestScore && this.lineOfSight(eye, it, collision)) {
        bestScore = score;
        best = it;
      }
    }

    let sel: Selection | null = null;
    if (hovered) {
      const dist = Math.hypot(hovered.pos.x - player.pos.x, hovered.pos.z - player.pos.z);
      const inRange = dist <= (hovered.range ?? this.defaultRange) + hovered.radius && Math.abs(hovered.pos.y - player.pos.y) <= 3;
      const visible = inRange ? this.lineOfSight(eye, hovered, collision) : true;
      if (inRange && visible) sel = { target: hovered, inRange, visible, hovered: true };
      else if (!best || best === hovered) sel = { target: hovered, inRange, visible, hovered: true };
    }
    if (!sel && best) sel = { target: best, inRange: true, visible: true, hovered: false };
    this.current = sel;

    this.markerTime += dt;
    if (sel && sel.inRange && sel.visible && sel.target.kind !== 'npc') {
      this.marker.visible = true;
      this.marker.position.copy(sel.target.pos);
      this.marker.position.y += sel.target.radius + 0.25 + Math.sin(this.markerTime * 3) * 0.05;
      this.marker.rotation.y = this.markerTime * 1.5;
    } else this.marker.visible = false;
    return sel;
  }

  hideMarker(): void {
    this.marker.visible = false;
    this.current = null;
  }

  private lineOfSight(eye: THREE.Vector3, it: Interactable, collision: CollisionWorld | null): boolean {
    if (!collision) return true;
    const d = _dir.subVectors(it.pos, eye);
    const len = d.length();
    if (len < 0.3) return true;
    const p = it.pos;
    const e = this.los.get(it.id);
    if (
      e && e.coll === collision && this.clock - e.at < LOS_MAX_AGE &&
      (e.ex - eye.x) ** 2 + (e.ey - eye.y) ** 2 + (e.ez - eye.z) ** 2 < LOS_EPS2 &&
      (e.tx - p.x) ** 2 + (e.ty - p.y) ** 2 + (e.tz - p.z) ** 2 < LOS_EPS2
    ) return e.visible;
    d.divideScalar(len);
    const hit = collision.raycast([eye.x, eye.y, eye.z], [d.x, d.y, d.z], len, { ignoreIds: it.ignoreIds });
    const visible = !(hit < len - 0.45);
    const n = e ?? ({} as LosEntry);
    n.ex = eye.x;
    n.ey = eye.y;
    n.ez = eye.z;
    n.tx = p.x;
    n.ty = p.y;
    n.tz = p.z;
    n.at = this.clock;
    n.visible = visible;
    n.coll = collision;
    if (!e) this.los.set(it.id, n);
    return visible;
  }
}
