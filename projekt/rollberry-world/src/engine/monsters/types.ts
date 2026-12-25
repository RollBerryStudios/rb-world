import type * as THREE from 'three';
import type { MonsterModelKind } from '../../data/types';
import type { DetailTier } from './detail';

/** Einmalanimationen der Kreaturen (docs/SPEC_WELT.md) */
export type CreatureAction = 'attack' | 'attack2' | 'shoot' | 'cast' | 'hit' | 'dodge' | 'death' | 'roar' | 'web';

/** Zustandsposen */
export type CreatureStatus = 'none' | 'asleep' | 'prone' | 'paralyzed' | 'frightened' | 'restrained';

export interface CreatureUpdateInput {
  /** horizontale Geschwindigkeit in m/s */
  speed: number;
  running: boolean;
  /** Kampfhaltung */
  combat: boolean;
  /** Kopf blickt (gedämpft) auf diesen Weltpunkt */
  lookAt?: THREE.Vector3 | null;
}

export interface CreatureModel {
  /** Ursprung = Boden unter der Körpermitte; das Spiel setzt position & rotation.y (lokal +Z = vorn) */
  readonly root: THREE.Group;
  readonly kind: MonsterModelKind;
  readonly dims: { height: number; radius: number; eyeHeight: number };
  update(dt: number, input: CreatureUpdateInput): void;
  /** Einmalanimation; Rückgabe = Dauer (s); onImpact zum Trefferzeitpunkt (genau einmal, auch bei Abbruch) */
  play(action: CreatureAction, opts?: { onImpact?: () => void }): number;
  /** liegend/tot, ohne Animation (geladener Zustand); false = wieder stehend */
  setDead(dead: boolean): void;
  setStatus(status: CreatureStatus): void;
  setHighlight(on: boolean): void;
  /** Detailstufe: Schattenwurf ein/aus (optional; ferne Kreaturen werfen keinen Schatten) */
  setShadow?(on: boolean): void;
  /** Schatten über einen Stellvertreter (ein Drawcall) – nur wenn die Schattenkamera dessen Ebene sieht */
  useShadowProxy?(): void;
  /**
   * Detailstufe der Geometrie (0 Fern, 1 Mittel = Standard, 2 Fein; siehe detail.ts). Tauscht nur die geteilte
   * Geometrie – Skelett, Pose, Materialien und Schatten bleiben. Wahl nach Abstand: `creatureDetailTier`.
   * Eine noch nicht geformte Stufe entsteht über mehrere Aufrufe (`now` = sofort).
   */
  setDetailTier?(tier: DetailTier, now?: boolean): void;
  /** aktuelle Detailstufe */
  readonly detailTier?: DetailTier;
  /** Mittelpunkt des Kopfes in Weltkoordinaten */
  getHeadWorldPos(out: THREE.Vector3): THREE.Vector3;
  /** Ursprung für Geschosse (Bogen/Hand/Maul/Spinnwarzen) */
  getMuzzleWorldPos(out: THREE.Vector3): THREE.Vector3;
  dispose(): void;
}

/** Diagnose (Testbühne): Dreiecke, Materialgruppen, Aufbauzeit */
export interface CreatureStats {
  triangles: number;
  groups: number;
  buildMs: number;
}
