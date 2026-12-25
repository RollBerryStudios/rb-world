import type { QualityProfile } from '../quality';

/**
 * Detailstufen für Figuren und Kreaturen (Leistungs-Überarbeitung PERF2, Rolle C).
 *
 * Reine Logik ohne three.js: Aus Entfernung, Sichtbarkeit im Kamerakegel und Gesprächszustand folgen
 * - ob das Modell gezeigt wird (jenseits `hideDistance` ausgeblendet – Tagesablauf/Simulation laufen weiter),
 * - wie oft Pose und Knochen aktualisiert werden (Intervall in Bildern; 0 = gar nicht, bis die Figur ins Bild kommt),
 * - ob sie Schatten wirft (nur nah) und ob Mimik/Blinzeln/Blick berechnet werden (nur nah oder im Gespräch).
 *
 * Nah (unter 10 m) und im Gespräch gibt es immer volle Qualität – kein sichtbarer Unterschied in Spielernähe.
 */

export interface FigureLodBudget {
  /** volle bzw. dichte Animation bis (m) */
  animDistance: number;
  /** Modell ausgeblendet ab (m) */
  hideDistance: number;
  /** Schatten werfen bis (m) */
  shadowDistance: number;
}

export interface FigureLod {
  visible: boolean;
  /** Aktualisierung jedes n-te Bild; 0 = eingefroren (außerhalb des Bildes, kein Schatten im Bild möglich) */
  interval: number;
  castShadow: boolean;
  /** Gesichtsdetails (Mimik, Lider, Augen, Gesten) berechnen */
  face: boolean;
}

/** Unterhalb dieser Entfernung (m) wird jede Figur in jedem Bild voll animiert */
export const FULL_DETAIL_DISTANCE = 10;
/** Gesichtsdetails bis (m) */
export const FACE_DISTANCE = 14;

/** Budget aus dem zentralen Qualitätsprofil (Schatten höchstens bis zur Animationsgrenze bzw. Schattenreichweite) */
export function figureBudget(p: Pick<QualityProfile, 'characterAnimDistance' | 'characterHideDistance' | 'shadowDistance'>): FigureLodBudget {
  return {
    animDistance: p.characterAnimDistance,
    hideDistance: p.characterHideDistance,
    shadowDistance: Math.min(p.shadowDistance, p.characterAnimDistance),
  };
}

/**
 * Detailstufe einer Figur. Schreibt in `out` (keine Allokation pro Bild).
 * @param dist Entfernung zur Spielfigur bzw. Kamera (m)
 * @param inView Figur (oder ihr Schatten) liegt im Kamerakegel
 * @param engaged im Gespräch / im Kampf mit der Spielfigur → immer volle Qualität
 */
export function figureLod(dist: number, inView: boolean, engaged: boolean, b: FigureLodBudget, out: FigureLod): FigureLod {
  const near = engaged || dist < FULL_DETAIL_DISTANCE;
  out.visible = engaged || dist < b.hideDistance;
  out.castShadow = out.visible && (engaged || dist < b.shadowDistance);
  out.face = engaged || dist < FACE_DISTANCE;
  if (near) out.interval = 1;
  else if (!out.visible) out.interval = 0;
  else if (inView) {
    const a = b.animDistance;
    out.interval = dist < a * 0.5 ? 2 : dist < a ? 3 : dist < a * 2 ? 4 : 6;
  } else if (out.castShadow) out.interval = dist < b.animDistance * 0.55 ? 4 : 8;
  else out.interval = 0;
  return out;
}

/** Soll eine Figur mit Platz `slot` in Bild `frame` aktualisiert werden? (verteilt die Last über die Bilder) */
export function lodDue(frame: number, slot: number, interval: number): boolean {
  return interval > 0 && (frame + slot) % interval === 0;
}

// ───────────── Geometrie-Detailstufen (LOOK, Rolle F2a) ─────────────

/** Detailstufe der Figurengeometrie: 0 Fern, 1 Mittel, 2 Fein (siehe CharacterModel.setDetailTier) */
export type CharacterDetailTier = 0 | 1 | 2;

/** Fern-Stufe ab (m) */
export const CHARACTER_FAR_DISTANCE = 35;
/** Hysterese beim Verlassen einer Stufe (Anteil der Grenze) – kein Flackern an der Grenze */
export const CHARACTER_TIER_HYSTERESIS = 0.1;

/**
 * Detailstufe einer Figur nach Entfernung zur Kamera, mit Hysterese (Verlassen erst 10 % jenseits der Grenze).
 * @param dist Entfernung Kamera ↔ Figur (m)
 * @param current bisherige Stufe
 * @param nearDistance Fein bis (m): `qualityProfile(q).characterDetailDistance` (0 = Fein nie, z. B. Niedrig)
 * @param forced feste Stufe (Gespräch / Charaktererstellung: 2) oder null
 * @param maxTier Obergrenze (z. B. 1 = höchstens Mittel)
 */
export function characterDetailTier(
  dist: number,
  current: CharacterDetailTier,
  nearDistance: number,
  forced: CharacterDetailTier | null = null,
  maxTier: CharacterDetailTier = 2,
): CharacterDetailTier {
  let t: CharacterDetailTier;
  if (forced !== null) t = forced;
  else {
    const h = 1 + CHARACTER_TIER_HYSTERESIS;
    if (nearDistance > 0 && dist < (current === 2 ? nearDistance * h : nearDistance)) t = 2;
    else if (dist >= (current === 0 ? CHARACTER_FAR_DISTANCE / h : CHARACTER_FAR_DISTANCE)) t = 0;
    else t = 1;
  }
  return t > maxTier ? maxTier : t;
}

/**
 * Feinstufen-Budget: Distanzgrenze, bis zu der Figuren fein sein dürfen, damit höchstens `max` gleichzeitig fein
 * sind (die nächsten zuerst). Kandidaten sind `d[0..count)`. Rückgabe: Infinity, wenn alle passen; −Infinity bei
 * `max` ≤ 0. Ohne Allokation (kleines Fenster der k kleinsten Werte).
 */
export function fineDetailCut(d: ArrayLike<number>, count: number, max: number): number {
  if (max <= 0) return -Infinity;
  if (count <= max) return Infinity;
  const k = Math.min(max, CUT_WINDOW.length);
  const w = CUT_WINDOW;
  let n = 0;
  for (let i = 0; i < count; i++) {
    const v = d[i];
    let j: number;
    if (n < k) j = n++;
    else if (v < w[k - 1]) j = k - 1;
    else continue;
    while (j > 0 && w[j - 1] > v) {
      w[j] = w[j - 1];
      j--;
    }
    w[j] = v;
  }
  return w[k - 1];
}
const CUT_WINDOW = new Float64Array(16);

/** Rangbonus für bereits feine Figuren bei der Feinstufen-Auswahl (verhindert Hin-und-her bei gleichem Abstand) */
export const FINE_RANK_BONUS = 0.85;

/**
 * Aufbau-Budget für die feine Stufe (sie wird erst bei Bedarf gebaut, ≈ 10–20 ms): Ein Wechsel auf Fein, dessen
 * Geometrie noch fehlt, verbraucht eine Einheit von `budget.left`; ist es aufgebraucht, bleibt die bisherige Stufe
 * (nächstes Bild erneut). Erzwungene Wechsel (Gesprächspartner) bauen immer.
 */
export function gateDetailTier(
  want: CharacterDetailTier,
  current: CharacterDetailTier,
  fineReady: boolean,
  forced: boolean,
  budget: { left: number },
): CharacterDetailTier {
  if (want !== 2 || current === 2 || fineReady || forced) return want;
  if (budget.left > 0) {
    budget.left--;
    return want;
  }
  return current;
}

/**
 * Detailstufe der Spielfigur (Aufruf je Bild in game.ts): fein, solange die Kamera näher als
 * `profile.characterDetailDistance` ist (Verfolgerkamera: auf Hoch/Mittel praktisch immer), im Gespräch immer fein;
 * auf Niedrig (Grenze 0) höchstens Mittel außer im Gespräch. In der Ich-Sicht (Modell unsichtbar) bleibt die Stufe
 * (kein Aufbau für eine unsichtbare Figur).
 * @param camDist Abstand Kamera ↔ Figur (m), z. B. `ThirdPersonCamera.currentDistance`
 */
export function playerDetailTier(camDist: number, current: CharacterDetailTier, profile: Pick<QualityProfile, 'characterDetailDistance'>, talking: boolean, visible = true): CharacterDetailTier {
  if (talking) return 2;
  if (!visible) return current;
  return characterDetailTier(camDist, current, profile.characterDetailDistance);
}
