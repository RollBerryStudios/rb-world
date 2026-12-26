import type * as THREE from 'three';
import type { Activity } from '../data/types';
import type { WalkBox } from '../world/walk';

/** 2D-Kollisionskörper in der XZ-Ebene mit Höhenbereich [y0, y1] (für Kamera-/Sichtstrahlen). */
export interface ColliderBox {
  kind: 'box';
  x: number;
  z: number;
  /** halbe Breite (lokal X) */
  hw: number;
  /** halbe Tiefe (lokal Z) */
  hd: number;
  /** Drehung um Y (gleiche Konvention wie Object3D.rotation.y) */
  rot: number;
  y0: number;
  y1: number;
  /** Zugehörige Objekt-ID (Truhe, Gebäude …) – Interaktions-Sichtprüfung ignoriert den eigenen Collider */
  id?: string;
  /** 'building' | 'wall' | 'prop' | 'tree' | 'furniture' | 'fence' | 'rock' | 'water' … */
  tag?: string;
  /** false → blockiert nur die Bewegung, nicht Kamera/Sicht (z. B. niedrige Zäune) */
  blocksView?: boolean;
}

export interface ColliderCircle {
  kind: 'circle';
  x: number;
  z: number;
  r: number;
  y0: number;
  y1: number;
  id?: string;
  tag?: string;
  blocksView?: boolean;
}

export type Collider = ColliderBox | ColliderCircle;

export type LightKind = 'lantern' | 'window' | 'fire' | 'candle' | 'magic' | 'forge';

/** Mögliche Punktlichtposition. Das Spiel verteilt einen begrenzten Pool echter Lichter auf die nächstgelegenen Anker. */
export interface LightAnchor {
  pos: THREE.Vector3;
  color: number;
  intensity: number;
  distance: number;
  kind: LightKind;
  flicker?: boolean;
  /** Nur nachts aktiv (Laternen) */
  nightOnly?: boolean;
  /** Optional: Bedingung über Handle-Sichtbarkeit (z. B. Ruinenlichter) */
  handle?: string;
}

export interface SmokeAnchor {
  pos: THREE.Vector3;
  /** 0.5 … 2 */
  scale: number;
}

export interface DoorVisual {
  /** Drehpunkt der Türplatte; das Spiel animiert pivot.rotation.y von 0 bis openAngle */
  pivot: THREE.Object3D;
  openAngle: number;
}

export interface AreaUpdateContext {
  /** Sekunden seit Spielstart (Echtzeit) */
  time: number;
  /** Minute des Tages 0..1440 */
  minuteOfDay: number;
  /** 0 = Tag, 1 = tiefe Nacht (weiche Übergänge in der Dämmerung) */
  nightFactor: number;
  wind: number;
  camera: THREE.Camera;
  playerPos: THREE.Vector3;
}

/**
 * Detailstufen der statischen Geometrie eines Bereichs (PERF2, siehe builders/staticlod.ts): Reichweiten folgen
 * der Qualitätsstufe; ändert sich die Menge der Schattenwerfer, wird `onShadowCastersChanged` gerufen
 * (→ Schattenkarte neu zeichnen).
 */
export interface StaticDetailControl {
  setQuality(q: 'low' | 'medium' | 'high' | 'ultra'): void;
  onShadowCastersChanged: (() => void) | null;
  /** Bereiche mit Raster (Stollen): trägt je Zelle ein, ob ihre Hülle von (x, z) aus einsehbar ist */
  sight: ((x: number, z: number, boxes: Float32Array, seen: Uint8Array) => void) | null;
}

/** Ergebnis eines Bereichs-Builders (Außenbereich oder Innenraum). */
export interface BuiltArea {
  root: THREE.Group;
  colliders: Collider[];
  lights: LightAnchor[];
  smoke: SmokeAnchor[];
  /** Animierbare Türen, Schlüssel = Gebäude-ID (außen) bzw. 'exit' (innen) */
  doors: Record<string, DoorVisual>;
  /**
   * Benannte Objekte für Spiellogik, Schlüssel = Daten-ID:
   *  - Truhen (ChestDef.id) – Kindobjekt namens 'lid' wird beim Öffnen gedreht
   *  - Aufsammelobjekte (PickupDef.id) – werden beim Aufnehmen entfernt
   *  - Lesbares (ReadableDef.id), Sonderobjekte (SpecialDef.id), Props mit id
   *  - 'ruin.seal.closed' / 'ruin.seal.open', 'ruin.wisps', 'ruin.brambles', 'temple.amulet'
   */
  handles: Record<string, THREE.Object3D>;
  update?(dt: number, ctx: AreaUpdateContext): void;
  /** Bodenhöhe im Innenraum (Außenbereich: Heightfield) */
  groundAt?(x: number, z: number): number;
  dispose?(): void;
  /** Detailstufen der zusammengeführten statischen Geometrie (optional) */
  lod?: StaticDetailControl;
  /** begehbare Flächen (Stufen, Treppen, Podeste), fließen in die Bodenhöhe ein */
  walk?: WalkBox[];
}

// ───────────────────────────── Charaktere ─────────────────────────────

export interface CharacterDims {
  /** Gesamthöhe (Scheitel) in Metern */
  height: number;
  /** Augenhöhe über den Fußsohlen */
  eyeHeight: number;
  /** Kollisionsradius */
  radius: number;
  /** Hüftgelenkhöhe im Stand */
  hipHeight: number;
  /** Schulterhöhe */
  shoulderHeight: number;
}

export type AnimActivity = Activity | 'talk' | 'none';

export interface AnimInput {
  /** horizontale Geschwindigkeit in m/s */
  speed: number;
  running: boolean;
  airborne: boolean;
  /** Tätigkeit (bei speed > 0.1 wird automatisch gegangen) */
  activity: AnimActivity;
  /** Kopf blickt (gedämpft) auf diesen Weltpunkt, falls gesetzt */
  lookAt?: THREE.Vector3 | null;
}
