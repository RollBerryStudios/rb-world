import { CONFIG } from '../../config';
import { BACKGROUND_MAP } from '../hero/backgrounds';
import { CLASS_MAP } from '../hero/classes';
import { STAT_MAP, TALENT_MAP } from '../hero/talents';
import { RACE_MAP } from '../races';
import type { ClassId, Condition, Effect, RaceId, Requirement, StatId, TalentId } from '../types';

/**
 * Bausteine für Hürden ohne Würfel (docs/SPEC_WELT.md §5.2): Talent-, Wert-, Klassen-, Volks- und
 * Hintergrund-Optionen sind normale Dialogoptionen mit `requires` – sichtbar, aber deaktiviert mit Grund,
 * wenn der Figur etwas fehlt. Das Etikett („[Überreden]“) setzt das Dialogsystem selbst davor.
 * Diese Datei exportiert keinen Dialog (wird von den Inhaltstests übersprungen).
 */

/** Anzeigenamen aus den Heldendaten (src/data/hero) – für die Begründungen deaktivierter Optionen */
const talentName = (t: TalentId) => TALENT_MAP[t]?.name ?? t;
const statName = (s: StatId) => STAT_MAP[s]?.name ?? s;
const className = (c: ClassId) => CLASS_MAP[c]?.name ?? c;
const backgroundName = (b: string) => BACKGROUND_MAP[b]?.name ?? b;
/** Völker im Plural („Benötigt Volk: Orks oder Drachengeborene“) */
const raceName = (r: RaceId) => RACE_MAP[r]?.plural ?? r;

const list = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} oder ${xs[xs.length - 1]}`);

/** „Benötigt Talent: Überreden“ */
export const talent = (t: TalentId): Requirement => ({ cond: { talent: t }, reason: `Benötigt Talent: ${talentName(t)}` });

/** Eines von mehreren Talenten genügt: „Benötigt Talent: Geschichte oder Steinkunde“ (Etikett „Geschichte / Steinkunde“) */
export const anyTalent = (...ts: TalentId[]): Requirement =>
  ts.length === 1 ? talent(ts[0]) : { cond: { any: ts.map((t): Condition => ({ talent: t })) }, reason: `Benötigt Talent: ${list(ts.map(talentName))}` };

/** „Benötigt: Kraft 4“ */
export const stat = (s: StatId, min: number): Requirement => ({ cond: { stat: s, min }, reason: `Benötigt: ${statName(s)} ${min}` });

/** „Benötigt Klasse: Barde“ */
export const klass = (...cs: ClassId[]): Requirement => ({
  cond: { class: cs.length === 1 ? cs[0] : cs },
  reason: `Benötigt Klasse: ${list(cs.map(className))}`,
});

/** „Benötigt Volk: Orks oder Drachengeborene“ */
export const race = (...rs: RaceId[]): Requirement => ({
  cond: { race: rs.length === 1 ? rs[0] : rs },
  reason: `Benötigt Volk: ${list(rs.map(raceName))}`,
});

/** „Benötigt Hintergrund: Soldat“ */
export const background = (...bs: string[]): Requirement => ({
  cond: { background: bs.length === 1 ? bs[0] : bs },
  reason: `Benötigt Hintergrund: ${list(bs.map(backgroundName))}`,
});

export const gold = (n: number): Requirement => ({ cond: { gold: n }, reason: 'Nicht genug Gold' });

/** Standard-EP für eine genutzte Talent-Option (SPEC_WELT §2.6, CONFIG.hero.xp.check) */
export const TALENT_XP: number = CONFIG.hero.xp.check;

/** EP-Effekt mit Begründung */
export const xp = (reason: string, amount = TALENT_XP): Effect => ({ type: 'giveXp', amount, reason });

/**
 * Flags mit diesem Präfix gelten nur für einen Spieltag: Das Spiel löscht sie beim Tageswechsel
 * (`clearDailyFlags`, Integration in game.ts beim Tageswechsel). Inhalte haben zusätzlich eine eigene
 * Rückfallebene (z. B. Bertholds Bühne wird tagsüber wieder frei).
 */
export const DAILY_PREFIX = 'daily.';

/** Löscht alle Tagesflags (`daily.*`). Rein und ohne Spiellogik – das Spiel ruft es beim Tageswechsel auf. */
export function clearDailyFlags(flags: Record<string, unknown>): string[] {
  const cleared = Object.keys(flags).filter((f) => f.startsWith(DAILY_PREFIX));
  for (const f of cleared) delete flags[f];
  return cleared;
}
