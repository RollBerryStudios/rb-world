import { CONFIG } from '../config';
import { ABILITY_MAP, ITEM_ABILITIES, ITEM_ABILITY_MAP, isAbilityId, isItemAbilityId } from '../data/hero/abilities';
import { BACKGROUND_MAP, isBackgroundId } from '../data/hero/backgrounds';
import { CLASS_MAP, isClassId } from '../data/hero/classes';
import { raceHeroOf } from '../data/hero/races';
import { STATS, STAT_MAP, TALENTS, TALENT_MAP, isStatId, isTalentId } from '../data/hero/talents';
import { ITEM_MAP, OUTFITS } from '../data/items';
import { RACE_MAP, raceLabel } from '../data/races';
import {
  EQUIP_SLOTS,
  STAT_IDS,
  type AbilityDef,
  type AbilityId,
  type Appearance,
  type ClassId,
  type EquipmentMap,
  type ItemAbilityId,
  type ItemStack,
  type PassiveId,
  type RaceId,
  type StatId,
  type TalentId,
} from '../data/types';
import type { ActionResult, GameState, HeroState } from '../systems/state';
import type { HeroAbilityUI, HeroSheetUI, HeroStatUI, HeroTalentUI, LevelUpChoice, LevelUpUI, NewCharacterHero } from '../ui/api';

/**
 * Heldensystem (docs/SPEC_WELT.md §2–§3, §8): Werte, Leben, Talente, Fähigkeiten, Schutz, Stufen.
 * Rein (ohne DOM/three), alle Funktionen mutieren nur bei Erfolg.
 */

const H = CONFIG.hero;
const fail = (reason: string): ActionResult => ({ ok: false, reason });
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const round1 = (v: number) => Math.round(v * 10) / 10;

/** Kleinste gemeinsame Sicht auf einen Helden: Heldenstand + Volk */
export interface HeroRef {
  hero: HeroState;
  race: RaceId;
}

function refOf(state: GameState): HeroRef {
  return { hero: state.character.hero, race: state.character.appearance.race };
}

/** Stufe des Helden (1–5, abgesichert) */
export function levelOf(state: GameState): number {
  return clamp(Math.floor(state.character.hero?.level ?? 1) || 1, 1, H.maxLevel);
}

// ───────────────────────────── Werte ─────────────────────────────

/** Aufschlüsselung eines Wertes: Klasse, Volk, Stufen → Endwert (1–6) */
export function statParts(ref: HeroRef, stat: StatId): { fromClass: number; fromRace: number; fromLevels: number; value: number } {
  const cls = CLASS_MAP[ref.hero.classId] ?? CLASS_MAP.fighter;
  const fromClass = cls.stats[stat] ?? 0;
  const fromRace = raceHeroOf(ref.race).statBonus[stat] ?? 0;
  const fromLevels = Math.max(0, Math.floor(ref.hero.statUps?.[stat] ?? 0));
  return { fromClass, fromRace, fromLevels, value: clamp(fromClass + fromRace + fromLevels, H.statMin, H.statMax) };
}

export function statsFor(ref: HeroRef): Record<StatId, number> {
  return { kraft: statParts(ref, 'kraft').value, geschick: statParts(ref, 'geschick').value, magie: statParts(ref, 'magie').value };
}

/** Endwert Kraft/Geschick/Magie der Spielfigur */
export function statOf(state: GameState, stat: StatId): number {
  return statParts(refOf(state), stat).value;
}

export function statsOf(state: GameState): Record<StatId, number> {
  return statsFor(refOf(state));
}

// ───────────────────────────── Talente ─────────────────────────────

/** Talente mit Herkunft (Klasse, Volk, Hintergrund, eigene Wahl) in der Reihenfolge der Talentliste */
export function talentSources(ref: HeroRef): Map<TalentId, string[]> {
  const src = new Map<TalentId, string[]>();
  const add = (t: TalentId, s: string) => {
    if (!isTalentId(t)) return;
    const list = src.get(t) ?? [];
    if (!list.includes(s)) list.push(s);
    src.set(t, list);
  };
  const cls = CLASS_MAP[ref.hero.classId];
  for (const t of cls?.talents ?? []) add(t, 'Klasse');
  const rh = raceHeroOf(ref.race);
  for (const t of rh.talents) add(t, 'Volk');
  if (rh.bonusTalent && ref.hero.bonusTalent) add(ref.hero.bonusTalent, 'Eigene Wahl');
  const bg = BACKGROUND_MAP[ref.hero.background];
  for (const t of bg?.talents ?? []) add(t, 'Hintergrund');
  const ordered = new Map<TalentId, string[]>();
  for (const t of TALENTS) if (src.has(t.id)) ordered.set(t.id, src.get(t.id)!);
  return ordered;
}

export function talentsFor(ref: HeroRef): TalentId[] {
  return [...talentSources(ref).keys()];
}

/** Alle Talente der Spielfigur (Klasse ∪ Volk ∪ Hintergrund ∪ Bonustalent) */
export function talentsOf(state: GameState): TalentId[] {
  return talentsFor(refOf(state));
}

export function hasTalent(state: GameState, t: TalentId): boolean {
  return talentSources(refOf(state)).has(t);
}

// ───────────────────────────── Besonderheiten ─────────────────────────────

export function passiveOf(race: RaceId | string): PassiveId {
  return raceHeroOf(race).passive.id;
}

/** Passive Besonderheit des Volkes (worldly, keen_elf, woodwalker, dwarven_tough, lucky, tinker, two_worlds, fearsome, fire_touched, dragon_breath) */
export function hasPassive(state: GameState, id: PassiveId): boolean {
  return passiveOf(state.character.appearance.race) === id;
}

/**
 * Glückspilz (Halblinge): beim ersten Öffnen eines Behälters findet man manchmal ein paar Münzen mehr.
 * Fest je Spieldurchlauf und Behälter (etwa jeder dritte, 2–6 Gold) – kein Glück durch Neuladen. Sonst 0.
 */
export function luckyCoins(state: GameState, containerId: string): number {
  if (!hasPassive(state, 'lucky')) return 0;
  let h = 2166136261;
  const key = `${state.id}:${containerId}`;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
  h >>>= 0;
  return h % 3 === 0 ? 2 + ((h >>> 8) % 5) : 0;
}

// ───────────────────────────── Fähigkeiten ─────────────────────────────

/** Alle Fähigkeiten, die die Figur je erlernen kann (Klasse 1/3/5, Volk), in Freischaltreihenfolge */
export function abilityPlan(ref: HeroRef): AbilityDef[] {
  const cls = CLASS_MAP[ref.hero.classId];
  const raceAb = raceHeroOf(ref.race).ability;
  const all = (cls?.abilities ?? []).map((id) => ABILITY_MAP[id]).filter((a): a is AbilityDef => !!a);
  if (raceAb && ABILITY_MAP[raceAb]) all.push(ABILITY_MAP[raceAb]);
  // stabile Sortierung nach Freischaltstufe: Klasse vor Volk bei gleicher Stufe
  return all
    .map((a, i) => ({ a, i }))
    .sort((x, y) => x.a.unlock.level - y.a.unlock.level || x.i - y.i)
    .map((x) => x.a);
}

/** Freigeschaltete Fähigkeiten in Tastenreihenfolge (Taste 1–4) */
export function abilitiesFor(ref: HeroRef): AbilityId[] {
  const lvl = clamp(Math.floor(ref.hero.level || 1), 1, H.maxLevel);
  return abilityPlan(ref)
    .filter((a) => a.unlock.level <= lvl)
    .map((a) => a.id)
    .slice(0, 4);
}

export function unlockedAbilities(state: GameState): AbilityId[] {
  return abilitiesFor(refOf(state));
}

/** Noch nicht freigeschaltete Fähigkeiten mit Stufe und künftiger Taste (Vorschau in der Fähigkeitenleiste) */
export function upcomingAbilities(state: GameState): { id: AbilityId; name: string; level: number; key: string }[] {
  const ref = refOf(state);
  const have = abilitiesFor(ref);
  const lvl = clamp(Math.floor(ref.hero.level || 1), 1, H.maxLevel);
  return abilityPlan(ref)
    .filter((a) => a.unlock.level > lvl)
    .slice(0, Math.max(0, 4 - have.length))
    .map((a, j) => ({ id: a.id, name: a.name, level: a.unlock.level, key: String(have.length + j + 1) }));
}

/** Taste ('1'–'4') einer freigeschalteten Fähigkeit oder null */
export function abilityKey(state: GameState, id: AbilityId): string | null {
  const i = unlockedAbilities(state).indexOf(id);
  return i >= 0 ? String(i + 1) : null;
}

/** Fähigkeit freigeschaltet – direkt oder über die gleiche Wirkung (Drachenodem zählt als 'sparks') */
export function hasAbility(state: GameState, id: AbilityId | string): boolean {
  return unlockedAbilities(state).some((a) => a === id || ABILITY_MAP[a]?.effect === id);
}

/** Werte einer Fähigkeit oder Gegenstandswirkung nach Magie und Stufe (für Laufzeit und Anzeige) */
export interface AbilityStats {
  id: AbilityId | ItemAbilityId;
  effect: AbilityDef['effect'];
  name: string;
  /** Abklingzeit in Sekunden (Gegenstände: 0) */
  cooldown: number;
  duration: number;
  radius: number;
  range: number;
  light: number;
  /** Heilung in Leben (0 = keine) */
  heal: number;
  power: number;
  /** Anzahl der Stärkungen (Stufe 2/4) */
  upgrades: number;
  affects: AbilityDef['affects'];
  resolves: AbilityDef['resolves'];
  fx: string;
}

/** Anzahl der Stärkungen einer Fähigkeit, die auf Stufe `unlockLevel` erlernt wurde, bei Heldenstufe `level` */
export function upgradeCount(unlockLevel: number, level: number): number {
  return H.abilityUpgrade.levels.filter((l) => l > unlockLevel && l <= level).length;
}

/**
 * Werte einer Fähigkeit bzw. Gegenstandswirkung für die Spielfigur:
 * Magie über 2 → Dauer/Radius +10 % je Punkt; Stufe 2/4 → Abklingzeit −20 %, Wirkung (Dauer, Heilung) +25 %;
 * Furchteinflößend (Orks): Kampfschrei-Fluchtdauer × 1,5. Gegenstände haben feste Werte.
 */
export function abilityStats(state: GameState, id: AbilityId | ItemAbilityId): AbilityStats | null {
  if (isItemAbilityId(id) && !isAbilityId(id)) {
    const d = ITEM_ABILITY_MAP[id];
    return {
      id, effect: d.effect, name: d.name, cooldown: 0, duration: d.duration ?? 0, radius: d.radius ?? 0, range: d.range ?? 0,
      light: 0, heal: 0, power: 0, upgrades: 0, affects: d.affects, resolves: d.resolves, fx: d.fx,
    };
  }
  const d = ABILITY_MAP[id as AbilityId];
  if (!d) return null;
  const magie = statOf(state, 'magie');
  const magieMul = 1 + H.abilityUpgrade.magieStep * Math.max(0, magie - H.abilityUpgrade.magieBase);
  const n = upgradeCount(d.unlock.level, levelOf(state));
  const powerMul = Math.pow(H.abilityUpgrade.power, n);
  let duration = (d.duration ?? 0) * magieMul * powerMul;
  if (d.effect === 'battle_cry' && hasPassive(state, 'fearsome')) duration *= H.fearsomeFactor;
  const heal = d.heal ? Math.round((d.heal.base + d.heal.perMagie * magie) * powerMul) : 0;
  return {
    id: d.id,
    effect: d.effect,
    name: d.name,
    cooldown: round1(d.cooldown * Math.pow(H.abilityUpgrade.cooldown, n)),
    duration: round1(duration),
    radius: round1((d.radius ?? 0) * magieMul),
    range: d.range ?? 0,
    light: d.light ?? 0,
    heal,
    power: d.power ?? 0,
    upgrades: n,
    affects: d.affects,
    resolves: d.resolves,
    fx: d.fx,
  };
}

/** Gegenstände mit Wirkung im Rucksack (für die Leiste, Tasten 5–6), in fester Reihenfolge */
export function itemAbilitySlots(state: GameState): { item: string; ability: ItemAbilityId; qty: number; name: string; description: string }[] {
  const out: { item: string; ability: ItemAbilityId; qty: number; name: string; description: string }[] = [];
  for (const ia of ITEM_ABILITIES) {
    const qty = state.inventory.stacks.filter((s) => s.id === ia.item).reduce((n, s) => n + s.qty, 0);
    if (qty > 0) out.push({ item: ia.item, ability: ia.id, qty, name: ia.name, description: ia.description });
  }
  return out;
}

// ───────────────────────────── Leben, Ausrüstung, Schutz ─────────────────────────────

export interface EquipmentTotals {
  armor: number;
  maxHp: number;
  maxStamina: number;
  speed: number;
  staminaRegen: number;
  light: number;
  stealth: number;
}

/** Summe der Werte aller ausgerüsteten Gegenstände (light = Maximum, stealth = Maximum) */
export function equipmentTotals(equipment: EquipmentMap): EquipmentTotals {
  const sum: EquipmentTotals = { armor: 0, maxHp: 0, maxStamina: 0, speed: 0, staminaRegen: 0, light: 0, stealth: 0 };
  for (const slot of EQUIP_SLOTS) {
    const id = equipment[slot];
    const s = id ? ITEM_MAP[id]?.stats : undefined;
    if (!s) continue;
    sum.armor += s.armor ?? 0;
    sum.maxHp += s.maxHp ?? 0;
    sum.maxStamina += s.maxStamina ?? 0;
    sum.speed += s.speed ?? 0;
    sum.staminaRegen += s.staminaRegen ?? 0;
    sum.light = Math.max(sum.light, s.light ?? 0);
    sum.stealth = Math.max(sum.stealth, s.stealth ?? 0);
  }
  return sum;
}

/** Leben ohne Gegenstände und Segen: 20 + Klassenbonus + 2 × Kraft + 4 × (Stufe − 1) + Volk (Zwerge +4) */
export function baseMaxHp(ref: HeroRef): number {
  const cls = CLASS_MAP[ref.hero.classId] ?? CLASS_MAP.fighter;
  const lvl = clamp(Math.floor(ref.hero.level || 1), 1, H.maxLevel);
  return H.hp.base + cls.hpBonus + H.hp.perKraft * statsFor(ref).kraft + H.hp.perLevel * (lvl - 1) + (raceHeroOf(ref.race).hpBonus ?? 0);
}

/** Maximales Leben der Spielfigur (SPEC_WELT §2.1; + Segen Elinors + Gegenstände), mindestens 1 */
export function maxHpOf(state: GameState): number {
  const blessing = state.world.flags['blessing.elinor'] ? H.hp.blessing : 0;
  return Math.max(1, baseMaxHp(refOf(state)) + blessing + equipmentTotals(state.inventory.equipment).maxHp);
}

/** Schutz 0–6: Summe `stats.armor` der Ausrüstung */
export function protectionOf(state: GameState): number {
  return protectionOfEquipment(state.inventory.equipment);
}

export function protectionOfEquipment(equipment: EquipmentMap): number {
  return clamp(Math.round(equipmentTotals(equipment).armor), 0, H.maxProtection);
}

/** Maximale Ausdauer (Grundwert + Volk + Ausrüstung) */
export function maxStaminaOf(state: GameState): number {
  const race = RACE_MAP[state.character.appearance.race] ?? RACE_MAP.human;
  return Math.max(1, CONFIG.player.baseMaxStamina + (race.bonus.maxStamina ?? 0) + equipmentTotals(state.inventory.equipment).maxStamina);
}

// ───────────────────────────── Erfahrung & Stufen ─────────────────────────────

/** EP-Schwelle der Stufe und der nächsten (null auf Höchststufe) */
export function xpBounds(level: number): { prev: number; next: number | null } {
  const l = clamp(Math.floor(level) || 1, 1, H.maxLevel);
  return { prev: H.xpTable[l - 1] ?? 0, next: l < H.maxLevel ? H.xpTable[l] : null };
}

/** Stufe, die zu diesen EP gehört (für Migrationen) */
export function levelForXp(xp: number): number {
  let l = 1;
  for (let i = 1; i < H.xpTable.length; i++) if (xp >= H.xpTable[i]) l = i + 1;
  return clamp(l, 1, H.maxLevel);
}

/** Stufenaufstieg möglich (EP reichen, Höchststufe nicht erreicht, Held eingerichtet) */
export function levelUpReady(state: GameState): boolean {
  const h = state.character.hero;
  if (!h || h.needsSetup) return false;
  const { next } = xpBounds(levelOf(state));
  return next !== null && h.xp >= next;
}

export interface XpGrant {
  /** tatsächlich vergebene EP */
  gained: number;
  /** Stufenaufstieg jetzt möglich */
  levelUpReady: boolean;
  /** … und war es vorher noch nicht */
  becameReady: boolean;
  reason: string;
}

/** Vergibt EP (ganzzahlig, ≥ 0). Der Aufstieg selbst geschieht nur über applyLevelUp (Fenster, Taste L). */
export function grantXp(state: GameState, amount: number, reason = 'Erfahrung'): XpGrant {
  const before = levelUpReady(state);
  const n = Number.isFinite(amount) ? Math.max(0, Math.floor(amount)) : 0;
  if (n > 0) state.character.hero.xp = Math.max(0, Math.floor(state.character.hero.xp || 0)) + n;
  const after = levelUpReady(state);
  return { gained: n, levelUpReady: after, becameReady: after && !before, reason };
}

/** Beschreibung der Stärkung einer Fähigkeit (Stufe 2/4) */
function upgradeText(state: GameState, id: AbilityId, toLevel: number): string {
  const d = ABILITY_MAP[id];
  const cdNow = round1(d.cooldown * Math.pow(H.abilityUpgrade.cooldown, upgradeCount(d.unlock.level, toLevel - 1)));
  const cdNew = round1(d.cooldown * Math.pow(H.abilityUpgrade.cooldown, upgradeCount(d.unlock.level, toLevel)));
  const what = d.heal ? 'Heilung' : d.duration ? 'Dauer' : 'Wirkung';
  return `${d.name}: Abklingzeit ${fmtSec(cdNew)} statt ${fmtSec(cdNow)}, ${what} +25 %`;
}

function fmtSec(s: number): string {
  return `${String(round1(s)).replace('.', ',')} s`;
}

/** Vorschau des nächsten Stufenaufstiegs (null, wenn nicht bereit) */
export function levelUpPreview(state: GameState): LevelUpUI | null {
  if (!levelUpReady(state)) return null;
  const ref = refOf(state);
  const from = levelOf(state);
  const to = from + 1;
  const cls = CLASS_MAP[ref.hero.classId];
  const stats = STAT_IDS.map((id) => ({ id, label: STAT_MAP[id].name, value: statParts(ref, id).value, max: H.statMax }));
  const out: LevelUpUI = { from, to, className: (state.character.appearance.bodyType === 'f' ? cls?.nameF : cls?.name) ?? '', hpGain: H.hp.perLevel, stats, upgrades: [] };
  const fresh = abilityPlan(ref).find((a) => a.unlock.level === to);
  if (fresh) out.newAbility = { name: fresh.name, description: fresh.description };
  if ((H.abilityUpgrade.levels as readonly number[]).includes(to)) {
    for (const id of abilitiesFor(ref)) out.upgrades.push(upgradeText(state, id, to));
  }
  return out;
}

/**
 * Stufenaufstieg: +1 Stufe, +1 auf den gewählten Wert (max. 6), Leben steigt um den Zuwachs des Maximums
 * (4 je Stufe, +2 bei Kraft). Fähigkeiten folgen aus der Stufe.
 */
export function applyLevelUp(state: GameState, choice: LevelUpChoice): ActionResult {
  if (state.character.hero?.needsSetup) return fail('Lege zuerst Klasse und Hintergrund deines Helden fest.');
  if (!levelUpReady(state)) return fail(levelOf(state) >= H.maxLevel ? 'Du hast die höchste Stufe bereits erreicht.' : 'Dir fehlt noch Erfahrung für die nächste Stufe.');
  const stat = choice?.stat;
  if (!isStatId(stat)) return fail('Wähle einen Wert, der steigen soll.');
  if (statOf(state, stat) >= H.statMax) return fail(`${STAT_MAP[stat].name} ist bereits auf dem Höchstwert ${H.statMax}.`);
  const maxBefore = maxHpOf(state);
  const h = state.character.hero;
  h.level = levelOf(state) + 1;
  h.statUps = { ...h.statUps, [stat]: Math.max(0, Math.floor(h.statUps?.[stat] ?? 0)) + 1 };
  const gain = maxHpOf(state) - maxBefore;
  state.player.hp = Math.min(maxHpOf(state), Math.max(0, state.player.hp) + Math.max(0, gain));
  const fresh = abilityPlan(refOf(state)).find((a) => a.unlock.level === h.level);
  return { ok: true, message: `Stufe ${h.level}! ${STAT_MAP[stat].name} steigt auf ${statOf(state, stat)}.${fresh ? ` Neue Fähigkeit: ${fresh.name}.` : ''}` };
}

// ───────────────────────────── Neuer Held / Nachrüstung ─────────────────────────────

/** Prüft Klasse, Hintergrund und (nur Menschen) das Bonustalent */
export function validateHero(sel: NewCharacterHero, race: RaceId): ActionResult {
  if (!sel || !isClassId(sel.classId)) return fail('Wähle eine Klasse.');
  if (!isBackgroundId(sel.background)) return fail('Wähle einen Hintergrund.');
  const rh = raceHeroOf(race);
  if (rh.bonusTalent) {
    if (!sel.bonusTalent) return fail(`${RACE_MAP[race]?.plural ?? 'Dein Volk'} wählen ein Talent frei – wähle eines aus.`);
    if (!isTalentId(sel.bonusTalent)) return fail('Unbekanntes Talent.');
    const without = talentSources({ hero: { classId: sel.classId, background: sel.background, level: 1, xp: 0, statUps: {} }, race });
    if (without.has(sel.bonusTalent)) return fail(`${TALENT_MAP[sel.bonusTalent].name} hast du schon – wähle ein anderes Talent.`);
  }
  return { ok: true };
}

/** Neuer Heldenstand (Stufe 1). Bonustalent nur für Menschen. Wirft nicht – unbekannte Werte fallen auf Kämpfer/Volksheld zurück. */
export function createHeroState(sel: NewCharacterHero, race: RaceId): HeroState {
  const h: HeroState = {
    classId: isClassId(sel?.classId) ? sel.classId : 'fighter',
    background: isBackgroundId(sel?.background) ? sel.background : 'folk_hero',
    level: 1,
    xp: 0,
    statUps: {},
  };
  if (raceHeroOf(race).bonusTalent && isTalentId(sel?.bonusTalent)) h.bonusTalent = sel.bonusTalent;
  return h;
}

/** Identitäts-Flags `bg.<id>` und `class.<id>` (Händler und Dialoge reagieren darauf) */
export function setIdentityFlags(state: GameState): void {
  const flags = state.world.flags;
  const want = new Set([`bg.${state.character.hero.background}`, `class.${state.character.hero.classId}`]);
  // idempotent: richtige Flags bleiben unangetastet (stabile Reihenfolge im Spielstand), nur Fremde werden entfernt
  for (const k of Object.keys(flags)) if ((k.startsWith('bg.') || k.startsWith('class.')) && !want.has(k)) delete flags[k];
  for (const k of want) if (flags[k] !== true) flags[k] = true;
}

/**
 * Ausrüstung eines neuen Helden: Outfit-Kleidung, die Klassenausrüstung ersetzt die Kleidung in ihren Slots
 * (Zweihänder → Nebenhand frei). `displaced` = verdrängte Outfit-Teile (kommen in den Rucksack).
 */
export function startLoadout(outfitId: string, classId: ClassId | null): { equipment: EquipmentMap; displaced: string[] } {
  const outfit = OUTFITS.find((o) => o.id === outfitId) ?? OUTFITS[0];
  const eq: EquipmentMap = { ...outfit.equipment };
  const displaced: string[] = [];
  const kit = classId ? (CLASS_MAP[classId]?.kit.equipment ?? {}) : {};
  for (const slot of EQUIP_SLOTS) {
    const id = kit[slot];
    if (!id || ITEM_MAP[id]?.slot !== slot) continue;
    if (eq[slot] && eq[slot] !== id) displaced.push(eq[slot]!);
    eq[slot] = id;
  }
  const main = eq.mainHand ? ITEM_MAP[eq.mainHand] : undefined;
  if (main?.twoHanded && eq.offHand) {
    displaced.push(eq.offHand);
    delete eq.offHand;
  }
  return { equipment: eq, displaced: displaced.filter((id) => !!ITEM_MAP[id]) };
}

/** Nur die Ausrüstung (für Vorschau/Charaktergenerator) */
export function startEquipment(outfitId: string, classId: ClassId | null): EquipmentMap {
  return startLoadout(outfitId, classId).equipment;
}

/** Gegenstände eines neuen Helden zusätzlich zur Ausrüstung: Klassen-Kit + Hintergrund (Werkzeuge nur einmal) */
export function startItems(classId: ClassId, background: string): ItemStack[] {
  const out: ItemStack[] = [];
  const add = (s: ItemStack) => {
    const def = ITEM_MAP[s.id];
    if (!def || !(s.qty > 0)) return;
    if (def.tool && out.some((o) => ITEM_MAP[o.id]?.tool === def.tool)) return;
    const ex = out.find((o) => o.id === s.id);
    if (ex && def.stackable) ex.qty += s.qty;
    else out.push({ id: s.id, qty: s.qty });
  };
  for (const s of CLASS_MAP[classId]?.kit.items ?? []) add(s);
  for (const s of BACKGROUND_MAP[background]?.items ?? []) add(s);
  return out;
}

/**
 * Alter Spielstand (needsSetup): Klasse/Hintergrund/Bonustalent festlegen. Stufe, EP und Ausrüstung bleiben;
 * Klassen- und Hintergrund-Gegenstände kommen in den Rucksack (Werkzeuge nur, wenn noch keines da ist),
 * Flags bg./class. werden gesetzt, Leben voll.
 */
export function applySetup(state: GameState, sel: NewCharacterHero, addItems?: (items: ItemStack[]) => void): ActionResult {
  const h = state.character.hero;
  if (!h?.needsSetup) return fail('Dein Held ist bereits vollständig.');
  const race = state.character.appearance.race;
  const v = validateHero(sel, race);
  if (!v.ok) return v;
  const fresh = createHeroState(sel, race);
  h.classId = fresh.classId;
  h.background = fresh.background;
  if (fresh.bonusTalent) h.bonusTalent = fresh.bonusTalent;
  else delete h.bonusTalent;
  delete h.needsSetup;
  // überzählige Werterhöhungen (z. B. durch Klassenwechsel über 6) verfallen nicht – statParts klemmt auf 6
  setIdentityFlags(state);
  const items = startItems(h.classId, h.background).filter((s) => {
    const def = ITEM_MAP[s.id];
    if (!def?.tool) return true;
    const owned = state.inventory.stacks.some((o) => ITEM_MAP[o.id]?.tool === def.tool);
    return !owned;
  });
  if (items.length) {
    if (addItems) addItems(items);
    else for (const s of items) {
      const ex = state.inventory.stacks.find((o) => o.id === s.id && ITEM_MAP[s.id]?.stackable);
      if (ex) ex.qty += s.qty;
      else state.inventory.stacks.push({ ...s });
    }
  }
  state.player.hp = maxHpOf(state);
  return { ok: true, message: `Willkommen, ${CLASS_MAP[h.classId].name}!` };
}

// ───────────────────────────── Heldenbogen ─────────────────────────────

const SOURCE_LABEL: Record<string, string> = { Klasse: 'Klasse', Volk: 'Volk', Hintergrund: 'Hintergrund', 'Eigene Wahl': 'Eigene Wahl' };

function sheetFrom(state: GameState): HeroSheetUI {
  const ref = refOf(state);
  const h = ref.hero;
  const cls = CLASS_MAP[h.classId] ?? CLASS_MAP.fighter;
  const bg = BACKGROUND_MAP[h.background];
  const race = RACE_MAP[ref.race] ?? RACE_MAP.human;
  const rh = raceHeroOf(ref.race);
  const level = clamp(Math.floor(h.level || 1), 1, H.maxLevel);
  const { prev, next } = xpBounds(level);
  const stats: HeroStatUI[] = STATS.map((s) => {
    const p = statParts(ref, s.id);
    return { id: s.id, label: s.name, value: p.value, max: H.statMax, fromClass: p.fromClass, fromRace: p.fromRace, fromLevels: p.fromLevels, description: s.description };
  });
  const talents: HeroTalentUI[] = [...talentSources(ref)].map(([id, src]) => ({
    id,
    name: TALENT_MAP[id].name,
    description: TALENT_MAP[id].description,
    sources: src.map((x) => SOURCE_LABEL[x] ?? x),
  }));
  const unlocked = abilitiesFor(ref);
  const abilities: HeroAbilityUI[] = abilityPlan(ref).map((a) => {
    const i = unlocked.indexOf(a.id);
    const st = abilityStats(state, a.id);
    return {
      id: a.id,
      name: a.name,
      description: a.description,
      key: i >= 0 ? String(i + 1) : null,
      cooldown: st?.cooldown ?? a.cooldown,
      unlocked: i >= 0,
      level: a.unlock.level,
      icon: a.icon,
    };
  });
  const passives: HeroSheetUI['passives'] = [{ name: rh.passive.name, description: rh.passive.description, source: `Volk: ${race.plural}` }];
  const female = state.character.appearance.bodyType === 'f';
  if (bg) passives.push({ name: bg.feature.name, description: bg.feature.description, source: `Hintergrund: ${female ? bg.nameF : bg.name}` });
  return {
    name: state.character.name,
    raceName: raceLabel(race.id, state.character.appearance.bodyType),
    className: female ? cls.nameF : cls.name,
    classId: cls.id,
    backgroundName: (female ? bg?.nameF : bg?.name) ?? '',
    backgroundFeature: bg ? { ...bg.feature } : { name: '', description: '' },
    level,
    xp: Math.max(0, Math.floor(h.xp || 0)),
    xpPrev: prev,
    xpNext: next,
    hp: Math.max(0, Math.round(state.player.hp)),
    maxHp: maxHpOf(state),
    stamina: Math.max(0, Math.round(state.player.stamina)),
    maxStamina: maxStaminaOf(state),
    stats,
    protection: protectionOf(state),
    talents,
    abilities,
    passives,
    levelUpReady: levelUpReady(state),
    needsSetup: !!h.needsSetup,
  };
}

/** Heldenbogen der Spielfigur (Taste C) */
export function heroSheet(state: GameState): HeroSheetUI {
  return sheetFrom(state);
}

/** Vorschau im Charaktergenerator: Stufe 1, Startausrüstung aus Outfit + Klasse, volles Leben */
export function heroPreview(sel: NewCharacterHero, appearance: Appearance, outfitId: string): HeroSheetUI {
  const race = appearance.race;
  const hero = createHeroState(sel, race);
  const equipment = startEquipment(outfitId, hero.classId);
  const tmp = {
    character: { name: '', appearance, outfit: outfitId, hero },
    inventory: { gold: 0, stacks: [], equipment },
    world: { flags: {} },
    player: { hp: 0, stamina: 0 },
  } as unknown as GameState;
  tmp.player.hp = maxHpOf(tmp);
  tmp.player.stamina = maxStaminaOf(tmp);
  return sheetFrom(tmp);
}

/** Klassenname für Anzeigen */
export function classNameOf(state: GameState): string {
  const cls = CLASS_MAP[state.character.hero?.classId];
  return (state.character.appearance.bodyType === 'f' ? cls?.nameF : cls?.name) ?? '';
}


