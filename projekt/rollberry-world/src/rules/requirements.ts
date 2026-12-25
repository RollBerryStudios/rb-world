import { CONFIG } from '../config';
import { ABILITY_MAP } from '../data/hero/abilities';
import { BACKGROUND_MAP } from '../data/hero/backgrounds';
import { CLASS_MAP } from '../data/hero/classes';
import { STAT_MAP, talentName } from '../data/hero/talents';
import { ITEM_MAP } from '../data/items';
import { RACE_MAP, raceLabel } from '../data/races';
import { findArea } from '../data/world';
import type { ChestDef, ClassId, Condition, Effect, LockDef, RaceId, Requirement, TalentId, TrapDef, WorldActionDef } from '../data/types';
import { evalAll, evalCondition } from '../systems/conditions';
import { hasTool, ownedCount } from '../systems/inventory';
import type { ActionResult, GameState } from '../systems/state';
import { grantXp, hasPassive, hasTalent, levelOf, statOf, type XpGrant } from './hero';

/**
 * Hürden ohne Würfel (docs/SPEC_WELT.md §5): Etiketten für Dialogoptionen, Begründungen, Welt-Aktionen,
 * Schlösser, Fallen, Verstecke. Rein und testbar.
 */

const asArray = <T>(v: T | T[]): T[] => (Array.isArray(v) ? v : [v]);
const H = CONFIG.hero;

// ───────────────────────────── Etiketten & Begründungen ─────────────────────────────

export type TagKind = 'talent' | 'stat' | 'class' | 'race' | 'background';

export interface ConditionTag {
  /** „Überreden“, „Kraft 3“, „Schurke“, „Zwerg“, „Soldat“ (ohne Klammern) */
  label: string;
  kind: TagKind;
}

const className = (id: ClassId, f = false) => (f ? CLASS_MAP[id]?.nameF : CLASS_MAP[id]?.name) ?? id;
const raceName = (id: RaceId, f = false) => raceLabel(id, f ? 'f' : 'm');
const racePlural = (id: RaceId) => RACE_MAP[id]?.plural ?? id;
const bgName = (id: string, f = false) => (f ? BACKGROUND_MAP[id]?.nameF : BACKGROUND_MAP[id]?.name) ?? id;

/** Etikett einer einzelnen Bedingung (oder undefined, wenn sie kein Etikett erzeugt) */
function tagOne(c: Condition, f = false): ConditionTag | undefined {
  if (!c || typeof c !== 'object') return undefined;
  if ('talent' in c) return { label: talentName(c.talent), kind: 'talent' };
  if ('stat' in c) return { label: `${STAT_MAP[c.stat]?.name ?? c.stat} ${c.min}`, kind: 'stat' };
  if ('class' in c) return { label: asArray(c.class).map((x) => className(x, f)).join(' / '), kind: 'class' };
  if ('race' in c) return { label: asArray(c.race).map((x) => raceName(x, f)).join(' / '), kind: 'race' };
  if ('background' in c) return { label: asArray(c.background).map((x) => bgName(x, f)).join(' / '), kind: 'background' };
  if ('hasAbility' in c) return { label: ABILITY_MAP[c.hasAbility]?.name ?? String(c.hasAbility), kind: 'class' };
  if ('any' in c) {
    const tags = c.any.map((x) => tagOne(x, f)).filter((t): t is ConditionTag => !!t);
    if (!tags.length) return undefined;
    return { label: tags.map((t) => t.label).join(' / '), kind: tags[0].kind };
  }
  if ('all' in c) {
    for (const x of c.all) {
      const t = tagOne(x, f);
      if (t) return t;
    }
  }
  return undefined;
}

/**
 * Etikett einer Dialogoption bzw. eines Weges: aus der ersten Talent-/Wert-/Klassen-/Volks-/Hintergrund-Bedingung
 * (zuerst `requires`, dann `conditions`). `{ any: [...] }` ergibt „Überreden / Täuschen“.
 */
export function tagOf(conds: (Condition | Requirement)[] | undefined, female = false): ConditionTag | undefined {
  for (const x of conds ?? []) {
    const c = x && typeof x === 'object' && 'cond' in x && 'reason' in x ? (x as Requirement).cond : (x as Condition);
    const t = tagOne(c, female);
    if (t) return t;
  }
  return undefined;
}

/** Etikett in eckigen Klammern („[Kraft 4]“) */
export function bracketLabel(conds: Condition[]): string {
  const t = tagOf(conds);
  return t ? `[${t.label}]` : '';
}

/** Verständliche Begründung, warum eine Bedingung nicht erfüllt ist (für deaktivierte Optionen und Wege) */
export function reasonFor(state: GameState, c: Condition): string {
  if (!c || typeof c !== 'object') return 'Nicht möglich.';
  if ('talent' in c) return `Benötigt Talent: ${talentName(c.talent)}`;
  if ('stat' in c) return `Benötigt ${STAT_MAP[c.stat]?.name ?? c.stat} ${c.min} (du hast ${statOf(state, c.stat)})`;
  if ('class' in c) return `Nur für ${asArray(c.class).map((x) => className(x)).join(' oder ')}`;
  if ('race' in c) return `Nur für ${asArray(c.race).map(racePlural).join(' oder ')}`;
  if ('background' in c) return `Nur mit Hintergrund ${asArray(c.background).map((x) => bgName(x)).join(' oder ')}`;
  if ('level' in c) return `Ab Stufe ${c.level} (du bist Stufe ${levelOf(state)})`;
  if ('hasAbility' in c) return `Benötigt Fähigkeit: ${ABILITY_MAP[c.hasAbility]?.name ?? c.hasAbility}`;
  if ('hasItem' in c) {
    const n = c.count ?? 1;
    return `Benötigt ${n > 1 ? `${n}× ` : ''}${ITEM_MAP[c.hasItem]?.name ?? c.hasItem}`;
  }
  if ('gold' in c) return `Benötigt ${c.gold} Gold`;
  if ('hour' in c) return `Nur zwischen ${c.hour[0]} und ${c.hour[1]} Uhr`;
  if ('any' in c) {
    const parts = c.any.map((x) => tagOne(x)?.label).filter(Boolean);
    return parts.length ? `Benötigt eines davon: ${parts.join(', ')}` : 'Nicht möglich.';
  }
  if ('all' in c) {
    const miss = c.all.find((x) => !evalCondition(state, x));
    return miss ? reasonFor(state, miss) : 'Nicht möglich.';
  }
  return 'Noch nicht möglich.';
}

/** Erste nicht erfüllte Bedingung einer Liste → Begründung (oder undefined, wenn alle erfüllt) */
export function firstUnmet(state: GameState, conds: Condition[] | undefined): string | undefined {
  for (const c of conds ?? []) if (!evalCondition(state, c)) return reasonFor(state, c);
  return undefined;
}

// ───────────────────────────── Welt-Aktionen ─────────────────────────────

export interface WorldActionWayView {
  index: number;
  /** „[Kraft 4]“ – aus WorldActionWay.label (fehlt: aus den Bedingungen) */
  label: string;
  open: boolean;
  reason?: string;
  text?: string;
}

export interface WorldActionView {
  id: string;
  prompt: string;
  /** Vorhanden (when erfüllt, nicht nach Erfolg ausgeblendet) */
  visible: boolean;
  /** Bereits gelungen (nicht wiederholbar) */
  done: boolean;
  ways: WorldActionWayView[];
  /** Mindestens ein Weg offen (oder keine Hürde) */
  open: boolean;
  blockedText: string;
}

/** Zustand einer Welt-Aktion mit ihren Wegen (offen/geschlossen + Grund) */
export function worldAction(state: GameState, def: WorldActionDef): WorldActionView {
  const rec = state.world.checks[def.id];
  const done = rec?.result === 'success' && !def.repeatable;
  const visible = evalAll(state, def.when) && !(done && def.hideAfterSuccess);
  const ways: WorldActionWayView[] = (def.ways ?? []).map((w, index) => {
    const reason = firstUnmet(state, w.requires);
    const v: WorldActionWayView = { index, label: w.label || bracketLabel(w.requires) || 'Weg', open: reason === undefined };
    if (reason !== undefined) v.reason = reason;
    if (w.text) v.text = w.text;
    return v;
  });
  return { id: def.id, prompt: def.prompt, visible, done, ways, open: !done && (ways.length === 0 || ways.some((w) => w.open)), blockedText: def.blockedText };
}

export type WorldActionResult =
  | { ok: true; text: string; way: number | null; xp: XpGrant | null; effects: Effect[] }
  | { ok: false; reason: string };

/**
 * Führt eine Welt-Aktion aus (über einen offenen Weg; `wayIndex` wählt, sonst der erste offene).
 * Speichert `world.checks[id] = success`, vergibt EP (beim ersten Erfolg) und liefert die Effekte zurück –
 * das Spiel führt sie mit applyEffects (src/systems/dialog.ts) aus.
 */
export function completeWorldAction(state: GameState, def: WorldActionDef, wayIndex?: number): WorldActionResult {
  const view = worldAction(state, def);
  if (!view.visible) return { ok: false, reason: 'Hier gibt es nichts mehr zu tun.' };
  if (view.done) return { ok: false, reason: 'Das hast du bereits geschafft.' };
  let way: WorldActionWayView | undefined;
  if (view.ways.length) {
    way = wayIndex !== undefined ? view.ways.find((w) => w.index === wayIndex && w.open) : view.ways.find((w) => w.open);
    if (!way) {
      const chosen = wayIndex !== undefined ? view.ways.find((w) => w.index === wayIndex) : undefined;
      return { ok: false, reason: chosen?.reason ?? def.blockedText };
    }
  }
  const first = state.world.checks[def.id]?.result !== 'success';
  state.world.checks[def.id] = { result: 'success', day: state.world.day };
  const xpAmount = def.xp ?? H.xp.check;
  const xp = first && xpAmount > 0 ? grantXp(state, xpAmount, def.prompt) : null;
  const wayEffects = way ? (def.ways[way.index]?.effects ?? []) : [];
  return { ok: true, text: way?.text ?? def.successText, way: way ? way.index : null, xp, effects: [...(def.effects ?? []), ...wayEffects] };
}

// ───────────────────────────── Schlösser ─────────────────────────────

export type LockWayId = 'key' | 'pick' | 'tinker' | 'break';

export interface LockWay {
  id: LockWayId;
  /** „Schlüssel: Grubenschlüssel“, „[Schlösser knacken]“, „[Tüftler]“, „[Kraft 4]“ */
  label: string;
  open: boolean;
  reason?: string;
  /** EP bei Erfolg */
  xp: number;
}

/** Diebeswerkzeug im Rucksack (oder ausgerüstet) */
export function hasThievesTools(state: GameState): boolean {
  return hasTool(state, 'thieves_tools');
}

/** Schloss einer Truhe (lock oder einfacher Schlüssel `key`) */
export function chestLock(chest: Pick<ChestDef, 'lock' | 'key'>): LockDef | undefined {
  return chest.lock ?? (chest.key ? { key: chest.key } : undefined);
}

/** Alle Wege, ein Schloss zu öffnen: Schlüssel, Talent + Werkzeug, Tüftler (Gnome), Kraft */
export function lockOptions(state: GameState, lock: LockDef): { ways: LockWay[]; open: boolean } {
  const ways: LockWay[] = [];
  if (lock.key) {
    const name = ITEM_MAP[lock.key]?.name ?? lock.key;
    const has = ownedCount(state.inventory, lock.key) > 0;
    ways.push({ id: 'key', label: `Schlüssel: ${name}`, open: has, ...(has ? {} : { reason: `Dir fehlt: ${name}` }), xp: 0 });
  }
  const talent: TalentId = lock.talent ?? 'schloesser';
  const tools = hasThievesTools(state);
  const tal = hasTalent(state, talent);
  const pickReason = !tal ? `Benötigt Talent: ${talentName(talent)}` : !tools ? 'Benötigt Diebeswerkzeug im Rucksack' : undefined;
  ways.push({ id: 'pick', label: `[${talentName(talent)}]`, open: !pickReason, ...(pickReason ? { reason: pickReason } : {}), xp: H.xp.lock });
  if (lock.tinker) {
    const gnome = hasPassive(state, 'tinker');
    const r = !gnome ? 'Nur für Gnome (Tüftler)' : !tools ? 'Benötigt Diebeswerkzeug im Rucksack' : undefined;
    ways.push({ id: 'tinker', label: '[Tüftler]', open: !r, ...(r ? { reason: r } : {}), xp: H.xp.lock });
  }
  const bk = lock.breakKraft;
  if (bk !== undefined) {
    const k = statOf(state, 'kraft');
    const ok = k >= bk;
    ways.push({ id: 'break', label: `[Kraft ${bk}]`, open: ok, ...(ok ? {} : { reason: `Benötigt Kraft ${bk} (du hast ${k})` }), xp: H.xp.lock });
  }
  return { ways, open: ways.some((w) => w.open) };
}

const LOCK_TEXT: Record<LockWayId, string> = {
  key: 'Der Schlüssel dreht sich knirschend im Schloss.',
  pick: 'Mit geübten Griffen tastest du die Stifte ab – klick, das Schloss springt auf.',
  tinker: 'Du ertastest Feder und Riegel des Mechanismus – ein Handgriff, und er gibt nach.',
  break: 'Du stemmst dich mit aller Kraft dagegen – mit einem Krachen gibt das Schloss nach.',
};

export type LockResult = { ok: true; way: LockWayId; message: string; xp: XpGrant | null } | { ok: false; reason: string };

/**
 * Öffnet ein Schloss (Truhen-/Portal-/Käfig-ID) über `wayId` oder den ersten offenen Weg (Schlüssel vor Talent vor Kraft).
 * Merkt die ID in `world.unlocked` und vergibt EP (Talent/Tüftler/Kraft: 15).
 */
export function openLock(state: GameState, targetId: string, lock: LockDef, wayId?: LockWayId): LockResult {
  if (state.world.unlocked.includes(targetId)) return { ok: false, reason: 'Das ist bereits offen.' };
  const { ways } = lockOptions(state, lock);
  const way = wayId ? ways.find((w) => w.id === wayId) : ways.find((w) => w.open);
  if (!way) return { ok: false, reason: wayId ? 'Dieser Weg steht hier nicht offen.' : (ways[0]?.reason ?? 'Verschlossen.') };
  if (!way.open) return { ok: false, reason: way.reason ?? 'Verschlossen.' };
  state.world.unlocked.push(targetId);
  const xp = way.xp > 0 ? grantXp(state, way.xp, 'Schloss geöffnet') : null;
  return { ok: true, way: way.id, message: LOCK_TEXT[way.id], xp };
}

export function isUnlocked(state: GameState, targetId: string): boolean {
  return state.world.unlocked.includes(targetId);
}

// ───────────────────────────── Bereiche ─────────────────────────────

export type AreaKind = 'exterior' | 'interior' | 'mine';

/** Art eines Bereichs: Stollen (Dungeon/Mine) zählt für Zwerge (Steinkunde) besonders */
export function areaKindOf(areaId: string): AreaKind {
  const a = findArea(areaId)?.area;
  if (!a) return areaId.includes('mine') ? 'mine' : 'exterior';
  if (a.kind === 'exterior') return 'exterior';
  return a.interior?.ambient === 'mine' || a.interior?.dungeon ? 'mine' : 'interior';
}

// ───────────────────────────── Fallen ─────────────────────────────

/** Grundschaden einer Falle (≥ 0) */
function damageBase(d: number): number {
  return Number.isFinite(d) ? Math.max(0, d) : 0;
}

/**
 * Erkennt die Figur diese Falle automatisch (in CONFIG.hero.trapDetectRadius)? Talent Fallenkunde oder Spürsinn,
 * Gnome (Tüftler), im Stollen auch Steinkunde (Zwerge).
 */
export function trapDetects(state: GameState, _trap: TrapDef, areaKind: AreaKind): boolean {
  if (hasTalent(state, 'fallen') || hasTalent(state, 'spuersinn') || hasPassive(state, 'tinker')) return true;
  return areaKind === 'mine' && hasTalent(state, 'steinkunde');
}

/** Schaden einer ausgelösten Falle: Glückspilz oder Geschick ≥ 4 halbiert; Schwierigkeit optional */
export function trapDamage(state: GameState, trap: TrapDef, difficulty: keyof typeof H.difficulty = 'normal'): number {
  const base = damageBase(trap.damage);
  if (base <= 0) return 0;
  let d = base * (H.difficulty[difficulty]?.damage ?? 1);
  if (trapHalved(state)) d /= 2;
  return Math.max(1, Math.round(d));
}

/** Weicht die Figur Fallen geschickt aus (halber Schaden)? */
export function trapHalved(state: GameState): boolean {
  return hasPassive(state, 'lucky') || statOf(state, 'geschick') >= H.trapDodgeGeschick;
}

/** Kann die Figur Fallen entschärfen (Talent Fallenkunde + Diebeswerkzeug)? */
export function canDisarmTrap(state: GameState): ActionResult {
  if (!hasTalent(state, 'fallen')) return { ok: false, reason: 'Benötigt Talent: Fallenkunde' };
  if (!hasThievesTools(state)) return { ok: false, reason: 'Benötigt Diebeswerkzeug im Rucksack' };
  return { ok: true };
}

/** Falle als entdeckt markieren (true, wenn neu) */
export function spotTrap(state: GameState, trapId: string): boolean {
  if (state.world.traps[trapId]) return false;
  state.world.traps[trapId] = 'spotted';
  return true;
}

/** Entdeckte (oder noch unberührte) Falle entschärfen: +20 EP */
export function disarmTrap(state: GameState, trap: TrapDef): { ok: true; message: string; xp: XpGrant } | { ok: false; reason: string } {
  const st = state.world.traps[trap.id];
  if (st === 'disarmed') return { ok: false, reason: 'Diese Falle ist bereits entschärft.' };
  if (st === 'triggered') return { ok: false, reason: 'Diese Falle hat schon ausgelöst.' };
  const can = canDisarmTrap(state);
  if (!can.ok) return can;
  state.world.traps[trap.id] = 'disarmed';
  return { ok: true, message: `${trap.name} entschärft.`, xp: grantXp(state, H.xp.trapDisarm, 'Falle entschärft') };
}

/**
 * Falle löst aus: Zustand 'triggered', Schaden (noch NICHT abgezogen – das Spiel zieht ihn ab, damit Ohnmacht/Anzeige
 * zusammenpassen) und Folge-Effekte (z. B. Glocke → alertEncounter). Bereits entschärfte/ausgelöste Fallen: null.
 */
export function triggerTrap(state: GameState, trap: TrapDef, difficulty: keyof typeof H.difficulty = 'normal'): { damage: number; halved: boolean; effects: Effect[] } | null {
  const st = state.world.traps[trap.id];
  if (st === 'disarmed' || st === 'triggered') return null;
  state.world.traps[trap.id] = 'triggered';
  return { damage: trapDamage(state, trap, difficulty), halved: damageBase(trap.damage) > 0 && trapHalved(state), effects: [...(trap.onTrigger ?? [])] };
}

// ───────────────────────────── Verstecke ─────────────────────────────

/** Versteckt? */
export function isHiddenDef(def: { hidden?: boolean }): boolean {
  return !!def.hidden;
}

/** Findet die Figur Verstecke (in CONFIG.hero.hiddenFindRadius)? Spürsinn, Waldelfen, im Stollen Zwerge (Steinkunde). */
export function canFindHidden(state: GameState, areaKind: AreaKind): boolean {
  if (hasTalent(state, 'spuersinn')) return true;
  if (state.character.appearance.race === 'wood_elf') return true;
  return areaKind === 'mine' && hasTalent(state, 'steinkunde');
}

/** Versteck als gefunden merken (+10 EP beim ersten Mal); null, wenn schon gefunden */
export function markFound(state: GameState, id: string): XpGrant | null {
  if (state.world.found.includes(id)) return null;
  state.world.found.push(id);
  return grantXp(state, H.xp.hiddenFind, 'Versteck gefunden');
}

/** Sichtbar/benutzbar? Nicht versteckt oder bereits gefunden */
export function hiddenRevealed(state: GameState, def: { id: string; hidden?: boolean }): boolean {
  return !isHiddenDef(def) || state.world.found.includes(def.id);
}
