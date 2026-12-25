import { CONFIG } from '../config';
import { RACE_MAP } from '../data/races';
import type { RaceDef } from '../data/types';
import { equipmentTotals, maxHpOf, maxStaminaOf, protectionOf } from '../rules/hero';
import type { DerivedStats, GameState } from './state';

/** Rassendefinition des Spielers (unbekannte Rasse → Mensch) */
export function raceOf(state: GameState): RaceDef {
  return RACE_MAP[state.character.appearance.race] ?? RACE_MAP.human;
}

/** Rucksackplätze (Basis + Rassenbonus, mindestens 1) */
export function capacityOf(state: GameState): number {
  return Math.max(1, CONFIG.inventory.baseSlots + (raceOf(state).bonus.slots ?? 0));
}

/** Summe der Werte aller ausgerüsteten Gegenstände (light/stealth = Maximum) */
export function equipmentStats(state: GameState) {
  return equipmentTotals(state.inventory.equipment);
}

/**
 * Abgeleitete Werte (docs/SPEC_WELT.md §2.1, §4.1):
 * - Leben = 20 + Klassenbonus + 2 × Kraft + 4 × (Stufe − 1) (+4 Zwerge, +5 Segen Elinors, + Gegenstände) – src/rules/hero.ts
 * - Schutz = Summe `stats.armor` der Ausrüstung (0–6)
 * - Ausdauer, Gehtempo, Ausdauerregeneration und Rucksackplätze aus Volk und Ausrüstung.
 * Licht nur aus Gegenständen (Laterne, Fackel); die Fähigkeit „Licht“ verwaltet die Laufzeit.
 * Der Fluch (CONFIG.curse.staminaRegenFactor) wird hier NICHT eingerechnet.
 */
export function computeStats(state: GameState): DerivedStats {
  const race = raceOf(state);
  const eq = equipmentTotals(state.inventory.equipment);
  const speedMul = (race.bonus.speed ?? 1) * (1 + eq.speed);
  return {
    maxHp: maxHpOf(state),
    maxStamina: maxStaminaOf(state),
    protection: protectionOf(state),
    speedMul: Math.max(0.1, speedMul),
    staminaRegen: Math.max(0, CONFIG.player.staminaRegen + (race.bonus.staminaRegen ?? 0) + eq.staminaRegen),
    capacity: capacityOf(state),
    light: Math.max(0, eq.light),
    stealth: Math.max(0, Math.min(0.9, eq.stealth)),
  };
}

/** Lebenspunkte/Ausdauer auf die aktuellen Maxima begrenzen (z. B. nach Ausrüstungswechsel) */
export function clampVitals(state: GameState): void {
  const s = computeStats(state);
  if (state.player.hp > s.maxHp) state.player.hp = s.maxHp;
  if (state.player.stamina > s.maxStamina) state.player.stamina = s.maxStamina;
}
