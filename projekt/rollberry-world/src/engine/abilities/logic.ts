import { ABILITY_MAP, ITEM_ABILITY_MAP, isAbilityId, isItemAbilityId } from '../../data/hero/abilities';
import { ITEM_MAP } from '../../data/items';
import type { AbilityEffectId, AbilityId, ItemAbilityId } from '../../data/types';
import { abilityStats, itemAbilitySlots, levelOf, maxHpOf, unlockedAbilities, type AbilityStats } from '../../rules/hero';
import type { GameState } from '../../systems/state';
import type { AbilitySlotUI } from '../../ui/api';
import type { CreatureEffect, SimPoint } from '../creatures/sim';

/**
 * Fähigkeiten – reine Logik (docs/SPEC_WELT.md §3): Abklingzeiten (nicht gespeichert), laufende Wirkungen,
 * Leiste (AbilitySlotUI), Prüfung vor dem Einsatz und die Wirkung auf Kreaturen. Werte (Magie, Stufe 2/4)
 * kommen aus `abilityStats` (src/rules/hero.ts). Darstellung/Effekte: src/engine/abilities/system.ts.
 */

/** Tasten der Leiste: 1–4 Fähigkeiten, 5–8 Gegenstände (in der Reihenfolge der Gegenstandsliste) */
export const ABILITY_KEYS = ['1', '2', '3', '4'] as const;
export const ITEM_KEYS = ['5', '6', '7', '8'] as const;

/** Kurze Sperre nach einem Gegenstand (verhindert versehentliches Doppelt-Werfen) */
export const ITEM_LOCKOUT = 1.5;

/** Wirkungen, die auf der Spielfigur liegen (Leiste: Wirkungsbalken, HUD: laufende Wirkungen) */
export type BuffId = 'stalwart' | 'unstoppable' | 'light' | 'shadow' | 'sanctuary' | 'track_sight' | 'camouflage' | 'inspiration';

export const BUFF_IDS: readonly BuffId[] = ['stalwart', 'unstoppable', 'light', 'shadow', 'sanctuary', 'track_sight', 'camouflage', 'inspiration'];

export const BUFF_LABEL: Record<BuffId, string> = {
  stalwart: 'Standhaft',
  unstoppable: 'Unaufhaltsam',
  light: 'Licht',
  shadow: 'Schatten',
  sanctuary: 'Schutzsegen',
  track_sight: 'Fährtensicht',
  camouflage: 'Tarnmantel',
  inspiration: 'Inspiration',
};

export function isBuff(effect: AbilityEffectId | string): effect is BuffId {
  return (BUFF_IDS as readonly string[]).includes(effect);
}

// ───────────────────────────── Abklingzeiten ─────────────────────────────

export class Cooldowns {
  private now = 0;
  private map = new Map<string, { end: number; total: number }>();

  tick(dt: number): void {
    if (dt > 0 && Number.isFinite(dt)) this.now += dt;
  }

  start(id: string, seconds: number): void {
    if (!(seconds > 0)) {
      this.map.delete(id);
      return;
    }
    this.map.set(id, { end: this.now + seconds, total: seconds });
  }

  /** Restzeit in Sekunden (0 = bereit) */
  remaining(id: string): number {
    const e = this.map.get(id);
    if (!e) return 0;
    const r = e.end - this.now;
    if (r <= 0) {
      this.map.delete(id);
      return 0;
    }
    return r;
  }

  /** 1 = gerade benutzt, 0 = bereit */
  fraction(id: string): number {
    const e = this.map.get(id);
    if (!e) return 0;
    return Math.max(0, Math.min(1, this.remaining(id) / e.total));
  }

  ready(id: string): boolean {
    return this.remaining(id) <= 0;
  }

  clear(): void {
    this.map.clear();
  }
}

// ───────────────────────────── Laufende Wirkungen ─────────────────────────────

export class ActiveEffects {
  private map = new Map<BuffId, { remaining: number; total: number }>();

  add(id: BuffId, duration: number): void {
    if (!(duration > 0)) return;
    this.map.set(id, { remaining: duration, total: duration });
  }

  end(id: BuffId): boolean {
    return this.map.delete(id);
  }

  /** Zeit voranschreiten lassen → beendete Wirkungen */
  tick(dt: number): BuffId[] {
    const ended: BuffId[] = [];
    for (const [id, e] of this.map) {
      e.remaining -= dt;
      if (e.remaining <= 0) {
        this.map.delete(id);
        ended.push(id);
      }
    }
    return ended;
  }

  has(id: BuffId): boolean {
    return this.map.has(id);
  }

  remaining(id: BuffId): number {
    return this.map.get(id)?.remaining ?? 0;
  }

  /** Rest der Dauer 0..1 */
  fraction(id: BuffId): number {
    const e = this.map.get(id);
    return e ? Math.max(0, Math.min(1, e.remaining / e.total)) : 0;
  }

  /** Für HudData.effects */
  list(): { id: string; label: string; remaining: number }[] {
    return [...this.map].map(([id, e]) => ({ id, label: BUFF_LABEL[id], remaining: Math.max(0, Math.ceil(e.remaining)) }));
  }

  clear(): void {
    this.map.clear();
  }
}

/** Wirkungen auf der Spielfigur aus Sicht der Kreaturen und des Spiels */
export interface PlayerBuffs {
  /** Schatten: Bemerk-Radius × power */
  shadow: boolean;
  /** Tarnmantel (unsichtbar, solange nicht gerannt wird) */
  camouflage: boolean;
  /** Standhaft: Schaden × 0,5, kein Zurückstoßen */
  stalwart: boolean;
  /** Unaufhaltsam: Rennen ohne Ausdauer, Kreaturen weichen aus */
  unstoppable: boolean;
  /** Schutzsegen: keine Berührung */
  sanctuary: boolean;
  /** Licht-Kugel aktiv */
  light: boolean;
  /** Meidradius für lichtscheue Kreaturen (m) */
  lightAvoid: number;
  /** Inspiration: Tempo-Faktor (1 = keiner) */
  speedMul: number;
  trackSight: boolean;
}

export function buffsOf(active: ActiveEffects, lightAvoid: number, inspirationPower = 0.2): PlayerBuffs {
  return {
    shadow: active.has('shadow'),
    camouflage: active.has('camouflage'),
    stalwart: active.has('stalwart'),
    unstoppable: active.has('unstoppable'),
    sanctuary: active.has('sanctuary'),
    light: active.has('light'),
    lightAvoid: active.has('light') ? lightAvoid : 0,
    speedMul: active.has('inspiration') ? 1 + inspirationPower : 1,
    trackSight: active.has('track_sight'),
  };
}

// ───────────────────────────── Auflösen & Prüfen ─────────────────────────────

/** Fähigkeit oder Gegenstandswirkung zu einer Kennung (Fähigkeits-ID, Gegenstandswirkungs-ID oder Gegenstands-ID) */
export function resolveAbilityId(id: string): { kind: 'ability'; id: AbilityId } | { kind: 'item'; id: ItemAbilityId; item: string } | null {
  if (isAbilityId(id)) return { kind: 'ability', id };
  if (isItemAbilityId(id)) return { kind: 'item', id, item: ITEM_ABILITY_MAP[id].item };
  const ia = Object.values(ITEM_ABILITY_MAP).find((a) => a.item === id);
  if (ia) return { kind: 'item', id: ia.id, item: ia.item };
  const use = ITEM_MAP[id]?.use?.ability;
  if (use) return resolveAbilityId(use);
  return null;
}

/** Kennung der Leiste zu einer Taste ('1'–'8') */
export function idForKey(state: GameState, key: string): string | null {
  const ai = (ABILITY_KEYS as readonly string[]).indexOf(key);
  if (ai >= 0) return unlockedAbilities(state)[ai] ?? null;
  const ii = (ITEM_KEYS as readonly string[]).indexOf(key);
  if (ii >= 0) return itemAbilitySlots(state)[ii]?.ability ?? null;
  return null;
}

export type UsePlan =
  | { ok: true; kind: 'ability' | 'item'; id: AbilityId | ItemAbilityId; item?: string; stats: AbilityStats; name: string }
  | { ok: false; reason: string };

export interface UseContext {
  /** Grund, warum gerade nichts geht (Dialog, Sturz, Menü) */
  blocked?: string | null;
  /** Fährtensicht hat ein Ziel */
  hasTrackTarget?: boolean;
  /** Gegenstand bereits vom Inventar verbraucht (Mengenprüfung entfällt) */
  consumed?: boolean;
}

/** Prüft den Einsatz (Freischaltung, Abklingzeit, Menge, Sonderfälle) – mutiert nichts */
export function planUse(state: GameState, id: string, cds: Cooldowns, ctx: UseContext = {}): UsePlan {
  const r = resolveAbilityId(id);
  if (!r) return { ok: false, reason: 'Diese Fähigkeit kennst du nicht.' };
  if (ctx.blocked) return { ok: false, reason: ctx.blocked };
  const stats = abilityStats(state, r.id);
  if (!stats) return { ok: false, reason: 'Diese Fähigkeit kennst du nicht.' };
  if (r.kind === 'ability') {
    const def = ABILITY_MAP[r.id];
    if (!unlockedAbilities(state).includes(r.id)) {
      const mine = def.unlock.class === state.character.hero?.classId || (def.unlock.race && def.unlock.race === state.character.appearance.race);
      if (mine && def.unlock.level > levelOf(state)) return { ok: false, reason: `${def.name} lernst du auf Stufe ${def.unlock.level}.` };
      return { ok: false, reason: `${def.name} gehört nicht zu deinen Fähigkeiten.` };
    }
    const rem = cds.remaining(r.id);
    if (rem > 0) return { ok: false, reason: `${def.name} ist erst in ${Math.ceil(rem)} s wieder bereit.` };
    if (stats.effect === 'healing_light' && state.player.hp >= maxHpOf(state)) return { ok: false, reason: 'Du bist unverletzt – das Licht wartet auf einen besseren Moment.' };
    if (stats.effect === 'track_sight' && ctx.hasTrackTarget === false) return { ok: false, reason: 'Hier findest du keine Fährte, der du folgen könntest.' };
    return { ok: true, kind: 'ability', id: r.id, stats, name: def.name };
  }
  const ia = ITEM_ABILITY_MAP[r.id];
  if (!ctx.consumed) {
    const qty = state.inventory.stacks.filter((s) => s.id === ia.item).reduce((n, s) => n + s.qty, 0);
    if (qty < 1) return { ok: false, reason: `${ia.name}: nichts mehr im Rucksack.` };
    const rem = cds.remaining(r.id);
    if (rem > 0) return { ok: false, reason: `Einen Atemzug noch …` };
  }
  return { ok: true, kind: 'item', id: r.id, item: ia.item, stats, name: ia.name };
}

// ───────────────────────────── Leiste ─────────────────────────────

/** Fähigkeitenleiste: Tasten 1–4 Fähigkeiten, 5–8 Gegenstände mit Wirkung */
export function abilitySlots(state: GameState, cds: Cooldowns, active: ActiveEffects, blocked: string | null = null): AbilitySlotUI[] {
  const out: AbilitySlotUI[] = [];
  unlockedAbilities(state).forEach((id, i) => {
    const def = ABILITY_MAP[id];
    if (!def) return;
    const remaining = cds.remaining(id);
    const effect = def.effect;
    const fullHp = effect === 'healing_light' && state.player.hp >= maxHpOf(state);
    const reason = blocked ?? (remaining > 0 ? `Wieder bereit in ${Math.ceil(remaining)} s` : fullHp ? 'Du bist unverletzt.' : undefined);
    out.push({
      id,
      name: def.name,
      key: ABILITY_KEYS[i] ?? String(i + 1),
      icon: def.icon,
      kind: 'ability',
      cooldown: cds.fraction(id),
      remaining: Math.round(remaining * 10) / 10,
      active: isBuff(effect) ? active.fraction(effect) : 0,
      enabled: !blocked && remaining <= 0 && !fullHp,
      reason,
      description: def.description,
    });
  });
  itemAbilitySlots(state)
    .slice(0, ITEM_KEYS.length)
    .forEach((s, j) => {
      const def = ITEM_ABILITY_MAP[s.ability];
      const remaining = cds.remaining(s.ability);
      out.push({
        id: s.ability,
        name: s.name,
        key: ITEM_KEYS[j],
        icon: def.icon,
        kind: 'item',
        cooldown: cds.fraction(s.ability),
        remaining: Math.round(remaining * 10) / 10,
        active: 0,
        enabled: !blocked && remaining <= 0 && s.qty > 0,
        reason: blocked ?? undefined,
        qty: s.qty,
        description: s.description,
      });
    });
  return out;
}

// ───────────────────────────── Wirkung auf Kreaturen ─────────────────────────────

/**
 * Wirkung einer Fähigkeit/Gegenstandswirkung auf Kreaturen (null = wirkt nur auf die Spielfigur).
 * origin = Spielfigur, dir = Blickrichtung (XZ), point = Zielpunkt (Wurf/Köder/Echo).
 */
export function creatureEffectFor(stats: AbilityStats, origin: SimPoint, dir: SimPoint, point?: SimPoint): CreatureEffect | null {
  const o = { x: origin.x, z: origin.z };
  const resolves = stats.resolves;
  switch (stats.effect) {
    case 'battle_cry':
      return { kind: 'scare', origin: o, radius: stats.radius || 10, duration: stats.duration || 12, affects: stats.affects ?? ['beast', 'humanoid'], exceptBoss: true, resolves: resolves ?? 'scare' };
    case 'sparks':
      return { kind: 'fire', origin: o, radius: stats.range || stats.radius || 8, duration: stats.duration || 15, dir: { x: dir.x, z: dir.z }, angle: 1.05, affects: stats.affects ?? ['beast', 'humanoid'], resolves: resolves ?? 'scare' };
    case 'smoke_bomb':
      return { kind: 'smoke', origin: o, radius: stats.radius || 8, duration: 6 };
    case 'distraction':
      return { kind: 'distract', origin: o, point: point ?? o, radius: stats.radius || 15, duration: stats.duration || 10 };
    case 'echo':
      return { kind: 'distract', origin: o, point: point ?? o, radius: stats.radius || 15, duration: stats.duration || 15, follow: true };
    case 'turn_undead':
      return { kind: 'ward', origin: o, radius: stats.radius || 12, duration: stats.duration || 20, affects: stats.affects ?? ['undead'], resolves: resolves ?? 'ward' };
    case 'soothe_beasts':
      return { kind: 'calm', origin: o, radius: stats.radius || 12, duration: stats.duration || 30, affects: stats.affects ?? ['beast'], resolves: resolves ?? 'calm' };
    case 'calming_song':
      return { kind: 'calm', origin: o, radius: stats.radius || 10, duration: stats.duration || 20, affects: stats.affects ?? ['beast', 'humanoid'], resolves: resolves ?? 'calm' };
    case 'bait':
      return { kind: 'bait', origin: o, point: point ?? o, radius: stats.radius || 15, duration: stats.duration || 40, affects: stats.affects ?? ['beast'], resolves: resolves ?? 'calm' };
    case 'sanctuary':
      return { kind: 'sanctuary', origin: o, radius: 1.9, duration: stats.duration || 12 };
    default:
      return null;
  }
}

/** Wurfweite/Zielabstand einer Wirkung (Ablenkung 15, Echo 15, Köder 4) */
export function throwRange(stats: AbilityStats): number {
  switch (stats.effect) {
    case 'distraction':
    case 'echo':
      return stats.range || 15;
    case 'bait':
      return stats.range || 4;
    default:
      return 0;
  }
}

/** Buff-Kennung einer Wirkung (Wirkungen auf die Spielfigur) */
export function buffOf(effect: AbilityEffectId): BuffId | null {
  return isBuff(effect) ? effect : null;
}
