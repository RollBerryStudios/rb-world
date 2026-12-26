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

/** Geschliffener Bernstein als Zielmarke: sechseckige Doppelspitze mit Gürtel, Licht je Schlifffläche eingerechnet */
function gemMarkerGeo(): THREE.BufferGeometry {
  const pos: number[] = [], col: number[] = [], N = 6, R = 0.062, rings: [number, number][] = [[0, 0.125], [R, 0.022], [R, -0.012], [0, -0.13]];
  const L = new THREE.Vector3(-0.45, 0.8, 0.5).normalize(), lo = new THREE.Color('#b8641a'), hi = new THREE.Color('#fff2c4'), mid = new THREE.Color('#ffc24e'), c = new THREE.Color();
  const p = (i: number, k: number): THREE.Vector3 => { const a = (i / N) * Math.PI * 2; return new THREE.Vector3(Math.cos(a) * rings[k][0], rings[k][1], Math.sin(a) * rings[k][0]); };
  const tri = (a: THREE.Vector3, b: THREE.Vector3, d: THREE.Vector3, spark: number): void => {
    const t = Math.max(0, Math.min(1, 0.45 + 0.5 * new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(d, a)).normalize().dot(L) + spark));
    if (t < 0.5) c.copy(lo).lerp(mid, t * 2); else c.copy(mid).lerp(hi, t * 2 - 1);
    for (const v of [a, b, d]) { pos.push(v.x, v.y, v.z); col.push(c.r, c.g, c.b); }
  };
  for (let i = 0; i < N; i++) {
    const s = i % 2 ? 0.1 : -0.08;
    tri(p(i, 0), p(i + 1, 1), p(i, 1), s);
    tri(p(i, 1), p(i + 1, 1), p(i + 1, 2), 0.3); tri(p(i, 1), p(i + 1, 2), p(i, 2), 0.3);
    tri(p(i, 2), p(i + 1, 2), p(i, 3), -s);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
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
    this.marker = new THREE.Mesh(gemMarkerGeo(), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.08, 1.02, 0.9), vertexColors: true, transparent: true, depthTest: false, depthWrite: false }));
    // dunkle Fassung dahinter: hebt den Stein von hellem Putz ebenso ab wie von dunklem Fels
    const rim = new THREE.Mesh(this.marker.geometry, new THREE.MeshBasicMaterial({ color: 0x2a1606, side: THREE.BackSide, transparent: true, opacity: 0.85, depthTest: false, depthWrite: false }));
    rim.scale.set(1.32, 1.2, 1.32);
    rim.renderOrder = 998;
    this.marker.add(rim);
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
      // nah an der Kamera verkleinern: bleibt auf dem Bild höchstens so groß wie aus 4 m Abstand
      this.marker.scale.setScalar(Math.min(1, Math.max(0.15, this.marker.position.distanceTo(camera.position) / 4)));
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
