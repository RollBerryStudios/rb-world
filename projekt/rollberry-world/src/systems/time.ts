import { CONFIG } from '../config';
import { smoothstep } from '../core/math';
import { isFlagSet, setFlag } from './conditions';
import type { GameState } from './state';
import { restockMerchants } from './trade';

export const MINUTES_PER_DAY = 1440;

/** Dämmerung: ± so viele Minuten um Sonnenauf-/-untergang (5–7 Uhr, 19–21 Uhr) */
const TWILIGHT_HALF = 60;

/**
 * Lässt Spielzeit vergehen. Bei Tageswechsel: Händler auffüllen (restockMerchants) und
 * ggf. `vex.departed` setzen (wenn `vex.leaving` gesetzt ist).
 */
export function advanceTime(state: GameState, minutes: number): { daysPassed: number } {
  if (typeof minutes !== 'number' || !Number.isFinite(minutes) || minutes <= 0) return { daysPassed: 0 };
  const w = state.world;
  const total = w.minute + minutes;
  const daysPassed = Math.floor(total / MINUTES_PER_DAY);
  let minute = total - daysPassed * MINUTES_PER_DAY;
  if (minute < 0) minute = 0;
  if (minute >= MINUTES_PER_DAY) minute = MINUTES_PER_DAY - 1e-6;
  w.minute = minute;
  if (daysPassed > 0) {
    w.day += daysPassed;
    restockMerchants(state);
    if (isFlagSet(state, 'vex.leaving')) setFlag(state, 'vex.departed', true);
  }
  return { daysPassed };
}

/** Minuten bis zum nächsten Zeitpunkt dieser Uhrzeit (mindestens 60) */
export function minutesUntil(currentMinute: number, minuteOfDay: number): number {
  const target = ((minuteOfDay % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
  let delta = (((target - currentMinute) % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
  if (delta < 60) delta += MINUTES_PER_DAY;
  return delta;
}

/** Schläft bis zum nächsten Zeitpunkt der Uhrzeit (mind. +1 h); Uhrzeit danach exakt minuteOfDay */
export function sleepUntil(state: GameState, minuteOfDay: number): { daysPassed: number } {
  const target = ((minuteOfDay % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
  const res = advanceTime(state, minutesUntil(state.world.minute, target));
  state.world.minute = target;
  return res;
}

/** Nachtanteil 0..1: 0 am Tag, 1 in der Nacht, weiche Dämmerung um Sonnenauf-/-untergang (CONFIG.time) */
export function nightFactorAt(minute: number): number {
  const m = ((minute % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
  const rise = CONFIG.time.sunrise;
  const set = CONFIG.time.sunset;
  const dawn = smoothstep(rise - TWILIGHT_HALF, rise + TWILIGHT_HALF, m); // 0 → 1 am Morgen
  const dusk = smoothstep(set - TWILIGHT_HALF, set + TWILIGHT_HALF, m); // 0 → 1 am Abend
  return Math.min(1, Math.max(0, 1 - dawn + dusk));
}

/** „07:05“ */
export function formatClock(minute: number): string {
  const m = ((Math.floor(minute) % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
  const h = Math.floor(m / 60);
  const mm = m % 60;
  return `${String(h).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}
