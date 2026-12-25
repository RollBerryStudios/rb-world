import { CONFIG } from '../config';
import { BACKGROUND_MAP } from '../data/hero/backgrounds';
import { ITEM_MAP, OUTFITS, START_ITEMS } from '../data/items';
import { MERCHANTS } from '../data/merchants';
import { sanitizeAppearance } from '../data/races';
import type { Appearance } from '../data/types';
import { START_REGION } from '../data/world';
import { createHeroState, setIdentityFlags, startItems, startLoadout } from '../rules/hero';
import type { NewCharacterHero } from '../ui/api';
import { addItem } from './inventory';
import type { GameState } from './state';
import { capacityOf, computeStats } from './stats';
import { ensureMerchant } from './trade';

/** Eindeutige Kennung für einen Spieldurchlauf */
export function generateId(prefix = 'run'): string {
  const c = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  if (c?.randomUUID) return `${prefix}-${c.randomUUID()}`;
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/** Maximale Länge des Charakternamens */
export const MAX_NAME_LENGTH = 24;

export function sanitizeName(name: unknown): string {
  const n = typeof name === 'string' ? name.replace(/\s+/g, ' ').trim().slice(0, MAX_NAME_LENGTH).trim() : '';
  return n || 'Namenlos';
}

/** Standardheld, wenn keine Auswahl übergeben wird (Tests, Entwicklerseiten) */
export const DEFAULT_HERO: NewCharacterHero = { classId: 'fighter', background: 'folk_hero', bonusTalent: 'ueberreden' };

/**
 * Neues Spiel (docs/SPEC_WELT.md §2, §8): Heldenstand aus der Auswahl (Stufe 1), Outfit-Kleidung mit
 * Klassen-Startausrüstung (verdrängte Kleidung in den Rucksack), START_ITEMS + Outfit-Extras + Klassen- und
 * Hintergrund-Gegenstände, Gold = CONFIG.startGold + Hintergrund, Flags `bg.<id>`/`class.<id>`,
 * Spawn START_REGION.startSpawn (y = 0), Tag/Uhrzeit aus CONFIG.time, alle Händler, volles Leben und Ausdauer.
 * Ohne `hero`: DEFAULT_HERO ohne Klassenausrüstung (nur Outfit). Die Auswahl wird hier nicht geprüft (→ validateHero).
 */
export function createNewGame(opts: { name: string; appearance: Appearance; outfitId: string; id?: string; now?: string; hero?: NewCharacterHero }): GameState {
  const outfit = OUTFITS.find((o) => o.id === opts.outfitId) ?? OUTFITS[0];
  const spawn = START_REGION.spawns.find((s) => s.id === START_REGION.startSpawn) ?? START_REGION.spawns[0];
  const appearance = sanitizeAppearance(opts.appearance);
  const hero = createHeroState(opts.hero ?? DEFAULT_HERO, appearance.race);
  const { equipment, displaced } = startLoadout(outfit.id, opts.hero ? hero.classId : null);
  const state: GameState = {
    version: CONFIG.saveVersion,
    id: opts.id ?? generateId(),
    created: opts.now ?? new Date().toISOString(),
    playTime: 0,
    character: { name: sanitizeName(opts.name), appearance, outfit: outfit.id, hero },
    player: {
      areaId: spawn.area,
      x: spawn.pos[0],
      y: 0,
      z: spawn.pos[1],
      yaw: spawn.yaw,
      hp: 1,
      stamina: 0,
      cursed: false,
    },
    inventory: { gold: CONFIG.startGold + (opts.hero ? (BACKGROUND_MAP[hero.background]?.gold ?? 0) : 0), stacks: [], equipment },
    quests: {},
    dialog: { visited: [], chosen: [] },
    merchants: {},
    world: {
      day: CONFIG.time.startDay,
      minute: CONFIG.time.startMinute,
      pickupsTaken: [],
      chests: {},
      chestsOpened: [],
      dropped: [],
      flags: {},
      encounters: {},
      traps: {},
      unlocked: [],
      found: [],
      checks: {},
    },
  };
  const cap = capacityOf(state);
  const items = [...START_ITEMS, ...(outfit.extraItems ?? [])];
  if (opts.hero) items.push(...startItems(hero.classId, hero.background), ...displaced.map((id) => ({ id, qty: 1 })));
  for (const it of items) {
    if (ITEM_MAP[it.id]) addItem(state.inventory, it.id, it.qty, cap, { force: true });
  }
  setIdentityFlags(state);
  for (const m of MERCHANTS) ensureMerchant(state, m.id);
  const stats = computeStats(state);
  state.player.hp = stats.maxHp;
  state.player.stamina = stats.maxStamina;
  return state;
}
