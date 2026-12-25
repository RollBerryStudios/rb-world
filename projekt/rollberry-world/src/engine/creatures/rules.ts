import type { CreatureDef } from '../../data/types';
import { creatureDamage, noticeRadiusFor, STALWART_FACTOR, type Difficulty, type NoticeContext } from '../../rules/groups';
import { hasPassive } from '../../rules/hero';
import type { GameState } from '../../systems/state';
import { nightFactorAt } from '../../systems/time';

/**
 * Brücke zwischen Laufzeit (Kreaturen) und Heldenregeln (src/rules/groups.ts, R2) – rein, ohne three.js.
 */

export interface NoticeInputs {
  sneaking: boolean;
  running: boolean;
  /** Spielfigur steht im Wald (Waldgänger) */
  inForest?: boolean;
  /** Lichtquelle aus der Ausrüstung (Laterne/Fackel) an */
  itemLight?: boolean;
  /** Fähigkeit „Licht“ aktiv (kein Aufschlag, lichtscheue Kreaturen meiden dich) */
  lightSpell?: boolean;
  shadow?: boolean;
  camouflaged?: boolean;
  difficulty?: Difficulty;
}

/** Nacht für das Bemerken (× 0,8 außer Untote): Nachtanteil > 0,5 */
export function isNight(state: GameState): boolean {
  return nightFactorAt(state.world.minute) > 0.5;
}

export function noticeContextFor(state: GameState, inp: NoticeInputs): NoticeContext {
  return {
    sneaking: inp.sneaking,
    running: inp.running,
    night: isNight(state),
    inForest: !!inp.inForest,
    light: inp.lightSpell ? 'spell' : inp.itemLight ? 'item' : null,
    shadow: !!inp.shadow,
    camouflaged: !!inp.camouflaged,
    difficulty: inp.difficulty ?? 'normal',
  };
}

/** Bemerk-Radius einer Kreatur (Gruppenradius hat Vorrang) */
export function noticeRadius(state: GameState, def: CreatureDef, groupRadius: number | undefined, ctx: NoticeContext): number {
  return noticeRadiusFor(state, def, groupRadius !== undefined ? { ...ctx, groupRadius } : ctx);
}

/** Leben, die eine Berührung kostet (Schutz, Schwierigkeit, Standhaft, Zwerge gegen Gift) */
export function touchDamageFor(state: GameState, creatureId: string, difficulty: Difficulty, stalwart: boolean): number {
  return creatureDamage(state, creatureId, difficulty, stalwart ? STALWART_FACTOR : 1);
}

/** Feuerfest (Tiefling): Netze verbrennen bei Berührung */
export function burnsWebs(state: GameState): boolean {
  return hasPassive(state, 'fire_touched');
}
