import type { MonsterModelKind } from '../../data/types';

/**
 * Detailstufen der Kreaturen (LOOK, Rolle K) – wie bei den Figuren:
 *  0 = Fern (ab ≈ 35 m, ≤ 2 k Dreiecke), 1 = Mittel (bisheriger Stand), 2 = Fein (nah bis
 *  `qualityProfile(q).characterDetailDistance`, im Gespräch immer; Fell-Strähnen, Krallen, Zähne, Augenglanz …).
 *
 * Alle Stufen teilen Skelett, Materialien und Silhouette; nur die Geometrie wird getauscht (je Art und Stufe
 * einmal gebaut und geteilt). Reine Logik ohne three.js (testbar).
 */

export type DetailTier = 0 | 1 | 2;

/** Fern-Stufe ab (m) */
export const CREATURE_FAR_DISTANCE = 35;
/** Hysterese beim Verlassen einer Stufe (m) – kein Flackern an der Grenze */
export const CREATURE_TIER_HYSTERESIS = 2;

/**
 * Detailstufe einer Kreatur nach Entfernung (zur Kamera) mit Hysterese.
 * @param dist Entfernung (m)
 * @param current bisherige Stufe
 * @param nearDistance `characterDetailDistance` des Qualitätsprofils (0 = Fein nie, außer im Gespräch)
 * @param engaged im Gespräch / in der Unterhandlung (Dialogkamera) → immer Fein
 */
export function creatureDetailTier(dist: number, current: DetailTier, nearDistance: number, engaged = false): DetailTier {
  if (engaged) return 2;
  const h = CREATURE_TIER_HYSTERESIS;
  if (nearDistance > 0 && dist < (current === 2 ? nearDistance + h : nearDistance)) return 2;
  if (dist >= (current === 0 ? CREATURE_FAR_DISTANCE - h : CREATURE_FAR_DISTANCE)) return 0;
  return 1;
}

/**
 * Dreiecksbudget je Art und Stufe [Fern, Mittel, Fein] (Mittel ≈ bisheriger Stand + Spielraum).
 * Fein: Tiere 12 k, Anführer (Krummzahn, Varn) 18 k, einfache Goblins/Skelette 16 k (Figuren: 25 k).
 */
export const CREATURE_TRI_BUDGET: Record<MonsterModelKind, [number, number, number]> = {
  wolf: [2000, 4600, 12000],
  dire_wolf: [2000, 4600, 12000],
  worg: [2000, 4800, 12000],
  rat: [2000, 3600, 12000],
  spider_small: [2000, 4000, 12000],
  spider: [2000, 4000, 12000],
  goblin: [2000, 8200, 16000],
  goblin_archer: [2000, 8200, 16000],
  goblin_boss: [2000, 9200, 18000],
  skeleton: [2000, 8000, 16000],
  skeleton_archer: [2000, 8000, 16000],
  skeleton_captain: [2000, 9400, 18000],
};

/** Drawcalls (Materialgruppen) je Art vor der Überarbeitung – Obergrenze für alle Stufen */
export const CREATURE_GROUP_LIMIT: Record<MonsterModelKind, number> = {
  wolf: 4, dire_wolf: 4, worg: 4, rat: 4, spider_small: 4, spider: 4,
  goblin: 3, goblin_archer: 3, goblin_boss: 3,
  skeleton: 4, skeleton_archer: 4, skeleton_captain: 4,
};
