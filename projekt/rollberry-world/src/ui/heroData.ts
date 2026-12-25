/**
 * Kleine Hilfen der Oberfläche rund um die Heldendaten (src/data/hero): vorhandene Talente,
 * Startwerte für Klassenkarten, Fähigkeiten einer Klasse. Verbindlich bleiben die Werte aus
 * `api.heroPreview` / `api.heroSheet` – diese Hilfen dienen nur der Vorschau im Generator.
 */
import { ABILITIES, ABILITY_MAP, BACKGROUND_MAP, CLASS_MAP, ITEM_ABILITIES, RACE_HERO } from '../data/hero';
import type { AbilityDef, ClassId, RaceId, StatId, TalentId } from '../data/types';
import type { NewCharacterHero } from './api';

/** Fähigkeits-ID zu einem Anzeigenamen (z. B. aus `LevelUpUI.newAbility`) */
export function abilityIdByName(name: string): string | null {
  const n = name.trim().toLowerCase();
  const a = ABILITIES.find((x) => x.name.toLowerCase() === n);
  if (a) return a.id;
  const i = ITEM_ABILITIES.find((x) => x.name.toLowerCase() === n);
  return i ? i.id : null;
}

/** Werte zu Spielbeginn: Klasse + Volk */
export function startStats(classId: ClassId, race: RaceId): { id: StatId; base: number; race: number; total: number }[] {
  const cls = CLASS_MAP[classId];
  const rh = RACE_HERO[race];
  return (['kraft', 'geschick', 'magie'] as StatId[]).map((id) => {
    const base = cls?.stats[id] ?? 1;
    const bonus = rh?.statBonus[id] ?? 0;
    return { id, base, race: bonus, total: Math.min(6, base + bonus) };
  });
}

/** Talente, die Klasse, Hintergrund und Volk schon mitbringen (ohne Bonustalent) */
export function ownedTalents(hero: Pick<NewCharacterHero, 'classId' | 'background'>, race: RaceId): Set<TalentId> {
  return new Set<TalentId>([...(CLASS_MAP[hero.classId]?.talents ?? []), ...(BACKGROUND_MAP[hero.background]?.talents ?? []), ...(RACE_HERO[race]?.talents ?? [])]);
}

/** Fähigkeiten einer Klasse in Freischaltreihenfolge (+ Volksfähigkeit vorne) */
export function classAbilities(classId: ClassId, race?: RaceId): AbilityDef[] {
  const list = (CLASS_MAP[classId]?.abilities ?? []).map((id) => ABILITY_MAP[id]).filter((a): a is AbilityDef => !!a);
  const extra = race ? RACE_HERO[race]?.ability : undefined;
  if (extra && ABILITY_MAP[extra]) list.unshift(ABILITY_MAP[extra]);
  return list;
}

/** Passender Hintergrund je Klasse (Vorschlag, solange keiner gewählt wurde) */
export const SUGGESTED_BACKGROUND: Record<ClassId, string> = {
  fighter: 'soldier',
  wizard: 'sage',
  rogue: 'criminal',
  cleric: 'acolyte',
  ranger: 'folk_hero',
  bard: 'entertainer',
};

/** Abklingzeit lesbar („40 s“, „1½ min“) */
export function fmtCooldown(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return '–';
  if (sec < 90) return `${Math.round(sec)} s`;
  const m = sec / 60;
  const whole = Math.floor(m);
  const half = m - whole >= 0.25 && m - whole < 0.75;
  return `${half ? `${whole}½` : Math.round(m)} min`;
}
