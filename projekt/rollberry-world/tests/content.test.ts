import { atWork } from './helpers/scene';
import { describe, expect, it } from 'vitest';
import type { Condition, DialogDef, DialogOption, Effect, QuestDef, RaceId } from '../src/data/types';
import { ABILITY_IDS } from '../src/data/hero/abilities';
import { BACKGROUND_IDS } from '../src/data/hero/backgrounds';
import { CLASS_IDS } from '../src/data/hero/classes';
import { STAT_IDS } from '../src/data/types';
import { TALENT_IDS } from '../src/data/hero/talents';
import { ITEM_MAP } from '../src/data/items';
import { MERCHANTS, MERCHANT_MAP } from '../src/data/merchants';
import { NPCS, NPC_MAP } from '../src/data/npcs';
import { RACES, defaultAppearance } from '../src/data/races';
import { QUESTS, QUEST_MAP, START_QUEST } from '../src/data/quests';
import { REGIONS } from '../src/data/world';
import { GROUP_OUTCOME_EFFECTS } from '../src/data/world/eichenfurt/encounters';

/**
 * Referenzielle Prüfung ALLER Inhalte: Quests (src/data/quests.ts) und Dialoge (src/data/dialogs/*.ts).
 * Heldensystem (docs/SPEC_WELT.md §5): Bedingungen ({talent}, {stat}, {class}, {background}, {level}, {hasAbility},
 * {check}, {encounterDone} …) und Effekte (giveXp, heal, damage, resolveGroup, alertEncounter) werden mitgeprüft;
 * Würfel- und Kampfreste (Proben, Gesinnung, Inspiration, Kampfstart) gelten als Fehler. Unterhandlungen
 * (z. B. dlg.krummzahn) gehören zu keinem NPC, sondern zu einer Gruppe (EncounterDef.parley).
 * Weitere Prüfungen des Heldensystems und das Durchspielen der neuen Quests: tests/content_hero.test.ts.
 *
 * Dialogdateien werden per import.meta.glob geladen (ohne index.ts), damit fehlende Dateien des
 * parallel arbeitenden Inhaltsteils D2 (rosa, brakka, tilda, wendel, pip, jasper) den Test nicht
 * sprengen: Für diese sechs NPCs werden fehlende Dialoge mit Warnung übersprungen. Alle anderen
 * Dialoge sind Pflicht. index.ts und die Durchspiel-Tests laufen nur, wenn alle 15 Dateien existieren.
 */

// ───────────────────────────── Laden ─────────────────────────────

const D2_NPCS = ['rosa', 'brakka', 'tilda', 'wendel', 'pip', 'jasper'];
const DIALOG_NPCS = NPCS.map((n) => n.id);
/** Begegnungen der Regionen (W) – Unterhandlungs-Dialoge sind über `parley.dialog` an sie gebunden */
const ENCOUNTERS = REGIONS.flatMap((r) => r.encounters ?? []);
const ENCOUNTER_IDS = new Set(ENCOUNTERS.map((e) => e.id));
const PARLEY_DIALOGS = new Set(ENCOUNTERS.flatMap((e) => (e.parley ? [e.parley.dialog] : [])));

const modules = import.meta.glob<{ dialog?: DialogDef }>(['../src/data/dialogs/*.ts', '!../src/data/dialogs/index.ts'], {
  eager: true,
});
const FILES: Record<string, DialogDef> = {};
for (const [path, mod] of Object.entries(modules)) {
  const name = path.replace(/^.*\/([^/]+)\.ts$/, '$1');
  if (mod.dialog) FILES[name] = mod.dialog;
}
const MISSING = DIALOG_NPCS.filter((n) => !FILES[n]);
const MISSING_D2 = MISSING.filter((n) => D2_NPCS.includes(n));
const COMPLETE = MISSING.length === 0;
if (MISSING_D2.length) console.warn(`[content] Dialoge von D2 fehlen noch und werden übersprungen: ${MISSING_D2.join(', ')}`);

const LOADED: DialogDef[] = Object.values(FILES);
const BY_ID: Record<string, DialogDef> = Object.fromEntries(LOADED.map((d) => [d.id, d]));
/** Dialoge ohne NPC (Unterhandlungen) */
const PARLEY_FILES = LOADED.filter((d) => !NPC_MAP[d.npc]);

// ───────────────────────────── Bekannte Werte ─────────────────────────────

/** Weltflags, die laut Spezifikation (Abschnitt 5) vom Spiel selbst gesetzt werden */
const GAME_FLAGS = new Set([
  'ruin.tablet_read',
  'ruin.seal_open',
  'ruin.amulet_taken',
  'ruin.brambles_cut',
  'rumor.ruin_lights',
  'rumor.moonwort',
  'tavern.room_rented',
  'vex.departed',
  // Annähern an die Zellen setzt till.found (Integrator über loc.mine_cells)
  'till.found',
]);
/** Tagesflags (`daily.*`) setzen Dialoge, das Spiel löscht sie beim Tageswechsel */
const isDailyFlag = (f: string) => f.startsWith('daily.');
const SFX = new Set(
  ('ui_click ui_open ui_close ui_error coin pickup equip drink eat door_open door_close door_locked chest_open chest_close page ' +
    'quest_start quest_update quest_complete heal sleep rune rune_fail seal_open curse cut splash jump land discover bell faint save').split(' '),
);
const RACE_IDS = new Set<string>(RACES.map((r) => r.id));
const STATUSES = new Set(['notStarted', 'active', 'completed', 'failed']);
const SERVICES = new Set(['rest', 'heal', 'cure']);
const PLACEHOLDERS = new Set(['player', 'race', 'npc', 'gold']);
const MAX_OPTION_LEN = 80;

const LOCATION_IDS = new Set(REGIONS.flatMap((r) => r.locations.map((l) => l.id)));
const READABLES = REGIONS.flatMap((r) => r.readables);
const SPECIALS = REGIONS.flatMap((r) => r.specials);
const TRAPS = REGIONS.flatMap((r) => r.traps ?? []);
const ENCOUNTER_MAP = Object.fromEntries(ENCOUNTERS.map((e) => [e.id, e]));
/** Effekte der Welt: Sonderobjekte (Welt-Aktionen), Gruppen (onResolve, je Lösungsart), Fallen */
const WORLD_EFFECTS: Effect[] = [
  // gemeinsame Effekte einer Welt-Aktion und die Effekte ihrer einzelnen Wege (z. B. Sternenherz: Ende-Flags)
  ...SPECIALS.flatMap((sp) => [...(sp.effects ?? []), ...(sp.action?.effects ?? []), ...(sp.action?.ways ?? []).flatMap((w) => w.effects ?? [])]),
  ...ENCOUNTERS.flatMap((e) => e.onResolve ?? []),
  ...Object.values(GROUP_OUTCOME_EFFECTS).flatMap((m) => Object.values(m).flat()),
  ...TRAPS.flatMap((t) => t.onTrigger ?? []),
];

// ───────────────────────────── Hilfsfunktionen ─────────────────────────────

type OptRef = { d: DialogDef; nodeId: string; index: number; opt: DialogOption; where: string };

function optionsOf(d: DialogDef): OptRef[] {
  const out: OptRef[] = [];
  for (const [nodeId, node] of Object.entries(d.nodes)) {
    (node.options ?? []).forEach((opt, index) => out.push({ d, nodeId, index, opt, where: `${d.id}.${nodeId}#${index}` }));
  }
  return out;
}

/** Sprungziel einer Option */
function gotosOf(o: DialogOption): string[] {
  return o.goto && o.goto !== 'end' ? [o.goto] : [];
}

/** Effekte einer Option */
function optionEffects(o: OptRef): { where: string; e: Effect }[] {
  return (o.opt.effects ?? []).map((e) => ({ where: o.where, e }));
}

/** IDs der Welt-Aktionen (Ergebnisse in world.checks, Bedingung {check}) */
const CHECK_IDS = new Set<string>(SPECIALS.flatMap((sp) => (sp.action ? [sp.action.id] : [])));

function walkCondition(c: Condition, fn: (c: Condition) => void): void {
  fn(c);
  if (c && typeof c === 'object') {
    if ('not' in c && c.not) walkCondition(c.not, fn);
    if ('any' in c && Array.isArray(c.any)) c.any.forEach((x) => walkCondition(x, fn));
    if ('all' in c && Array.isArray(c.all)) c.all.forEach((x) => walkCondition(x, fn));
  }
}

/** Alle Bedingungen eines Dialogs (Wurzeln, mit Fundstelle) */
function conditionsOf(d: DialogDef): { where: string; c: Condition }[] {
  const out: { where: string; c: Condition }[] = [];
  d.entries.forEach((e, i) => e.when?.forEach((c) => out.push({ where: `${d.id} Einstieg ${i}`, c })));
  for (const [nodeId, node] of Object.entries(d.nodes)) {
    if (Array.isArray(node.text)) node.text.forEach((v, i) => v.when?.forEach((c) => out.push({ where: `${d.id}.${nodeId} Text ${i}`, c })));
  }
  for (const o of optionsOf(d)) {
    o.opt.conditions?.forEach((c) => out.push({ where: o.where, c }));
    o.opt.requires?.forEach((r) => out.push({ where: `${o.where} requires`, c: r.cond }));
  }
  return out;
}

/** Alle Effekte eines Dialogs (Knoten- und Optionseffekte) */
function effectsOf(d: DialogDef): { where: string; e: Effect; onNode: boolean }[] {
  const out: { where: string; e: Effect; onNode: boolean }[] = [];
  for (const [nodeId, node] of Object.entries(d.nodes)) node.effects?.forEach((e) => out.push({ where: `${d.id}.${nodeId}`, e, onNode: true }));
  for (const o of optionsOf(d)) for (const x of optionEffects(o)) out.push({ where: x.where, e: x.e, onNode: false });
  return out;
}

const ALL_EFFECTS = () => LOADED.flatMap(effectsOf);

/** Flags, die irgendwo gesetzt werden: Dialoge, Lesbares, Quest-Belohnungen */
const SET_FLAGS = new Set<string>([
  ...ALL_EFFECTS().flatMap(({ e }) => (e.type === 'setFlag' ? [e.flag] : [])),
  ...READABLES.flatMap((r) => (r.effects ?? []).flatMap((e) => (e.type === 'setFlag' ? [e.flag] : []))),
  ...QUESTS.flatMap((q) => Object.values(q.endings).flatMap((end) => end.reward?.flags ?? [])),
  ...WORLD_EFFECTS.flatMap((e) => (e.type === 'setFlag' ? [e.flag] : [])),
]);

function isKnownFlag(f: string): boolean {
  if (GAME_FLAGS.has(f) || SET_FLAGS.has(f)) return true;
  if (isDailyFlag(f)) return SET_FLAGS.has(f);
  if (f.startsWith('met.')) return !!NPC_MAP[f.slice(4)];
  if (f.startsWith('loc.')) return LOCATION_IDS.has(f) || LOCATION_IDS.has(f.slice(4));
  // Hintergrund-/Klassenflags setzt das Spiel beim Spielstart (src/rules/hero.ts setIdentityFlags)
  if (f.startsWith('bg.')) return BACKGROUND_IDS.includes(f.slice(3));
  if (f.startsWith('class.')) return (CLASS_IDS as string[]).includes(f.slice(6));
  return false;
}

/** Besuchsschlüssel `<dialogId>.<nodeId>` auflösen (null = Dialog fehlt, weil D2-Datei fehlt) */
function visitedKeyProblem(key: string): string | null {
  const d = LOADED.find((x) => key.startsWith(`${x.id}.`));
  if (!d) {
    const npc = key.split('.')[1];
    if (key.startsWith('dlg.') && MISSING_D2.includes(npc)) return null;
    return `Besuchsschlüssel „${key}“ verweist auf keinen Dialog`;
  }
  const node = key.slice(d.id.length + 1);
  return d.nodes[node] ? null : `Besuchsschlüssel „${key}“: Knoten ${node} fehlt`;
}

const NAV_NODE_IDS: string[] = REGIONS.flatMap((r) => r.navNodes.map((n) => n.id));

function checkCondition(c: Condition, where: string, out: string[]): void {
  if (!c || typeof c !== 'object') {
    out.push(`${where}: ungültige Bedingung`);
    return;
  }
  if ('flag' in c) {
    if (typeof c.flag !== 'string' || !c.flag) out.push(`${where}: leeres Flag`);
    else if (!isKnownFlag(c.flag)) out.push(`${where}: Flag „${c.flag}“ wird nirgends gesetzt`);
  } else if ('notFlag' in c) {
    if (typeof c.notFlag !== 'string' || !c.notFlag) out.push(`${where}: leeres Flag`);
    else if (!isKnownFlag(c.notFlag)) out.push(`${where}: Flag „${c.notFlag}“ wird nirgends gesetzt`);
  } else if ('quest' in c) {
    const q = QUEST_MAP[c.quest];
    if (!q) out.push(`${where}: unbekannte Quest ${c.quest}`);
    else if ('status' in c) {
      for (const s of [c.status].flat()) if (!STATUSES.has(s)) out.push(`${where}: unbekannter Status ${s}`);
    } else if ('stage' in c) {
      for (const s of [c.stage].flat()) if (!q.stages.some((st) => st.id === s)) out.push(`${where}: unbekannte Stufe ${c.quest}.${s}`);
    } else out.push(`${where}: Quest-Bedingung ohne status/stage`);
  } else if ('hasItem' in c) {
    if (!ITEM_MAP[c.hasItem]) out.push(`${where}: unbekannter Gegenstand ${c.hasItem}`);
    if (c.count !== undefined && !(Number.isInteger(c.count) && c.count > 0)) out.push(`${where}: ungültige Anzahl ${c.count}`);
  } else if ('notItem' in c) {
    if (!ITEM_MAP[c.notItem]) out.push(`${where}: unbekannter Gegenstand ${c.notItem}`);
  } else if ('gold' in c) {
    if (!(typeof c.gold === 'number' && c.gold >= 0)) out.push(`${where}: ungültiger Goldwert`);
  } else if ('race' in c) {
    for (const r of [c.race].flat()) if (!RACE_IDS.has(r)) out.push(`${where}: unbekannte Rasse ${r}`);
  } else if ('hour' in c) {
    const h = c.hour;
    if (!Array.isArray(h) || h.length !== 2 || h.some((x) => typeof x !== 'number' || x < 0 || x > 24)) out.push(`${where}: ungültige Stunden ${JSON.stringify(h)}`);
  } else if ('npcAt' in c) {
    // Ort des Gesprächspartners: vorhandener Navigationsknoten oder Präfix („camp.f*“), zu dem es Knoten gibt
    for (const p of [c.npcAt].flat()) {
      const ok = p.endsWith('*') ? NAV_NODE_IDS.some((id) => id.startsWith(p.slice(0, -1))) : NAV_NODE_IDS.includes(p);
      if (!ok) out.push(`${where}: unbekannter Ort ${p}`);
    }
  } else if ('withNpcs' in c) {
    for (const id of c.withNpcs) if (!NPC_MAP[id]) out.push(`${where}: unbekannte Figur ${id}`);
  } else if ('visited' in c || 'notVisited' in c) {
    const key = 'visited' in c ? c.visited : c.notVisited;
    const p = typeof key === 'string' ? visitedKeyProblem(key) : 'leerer Besuchsschlüssel';
    if (p) out.push(`${where}: ${p}`);
  } else if ('hpBelowMax' in c) {
    if (c.hpBelowMax !== true) out.push(`${where}: hpBelowMax muss true sein`);
  } else if ('cursed' in c) {
    if (typeof c.cursed !== 'boolean') out.push(`${where}: cursed muss boolean sein`);
  } else if ('class' in c) {
    for (const k of [c.class].flat()) if (!(CLASS_IDS as string[]).includes(k)) out.push(`${where}: unbekannte Klasse ${k}`);
  } else if ('level' in c) {
    if (!(Number.isInteger(c.level) && c.level >= 2 && c.level <= 5)) out.push(`${where}: ungültige Stufe ${c.level}`);
  } else if ('background' in c) {
    for (const b of [c.background].flat()) if (!BACKGROUND_IDS.includes(b)) out.push(`${where}: unbekannter Hintergrund ${b}`);
  } else if ('talent' in c) {
    if (!(TALENT_IDS as string[]).includes(c.talent)) out.push(`${where}: unbekanntes Talent ${c.talent}`);
  } else if ('stat' in c) {
    if (!(STAT_IDS as string[]).includes(c.stat) || !(Number.isInteger(c.min) && c.min >= 1 && c.min <= 6)) out.push(`${where}: ungültige Wertbedingung`);
  } else if ('hasAbility' in c) {
    if (!(ABILITY_IDS as string[]).includes(c.hasAbility)) out.push(`${where}: unbekannte Fähigkeit ${c.hasAbility}`);
  } else if ('encounterDone' in c) {
    if (!ENCOUNTER_IDS.has(c.encounterDone)) out.push(`${where}: unbekannte Gruppe ${c.encounterDone}`);
  } else if ('check' in c) {
    if (!CHECK_IDS.has(c.check)) out.push(`${where}: unbekannte Welt-Aktion ${c.check}`);
    if (c.result !== undefined && c.result !== 'success') out.push(`${where}: Talent-Aktionen kennen nur Erfolg`);
  } else if ('alignment' in c || 'proficient' in c || 'ability' in c || 'inCombat' in c) {
    out.push(`${where}: veraltete Würfel-/Kampfbedingung ${JSON.stringify(c)}`);
  } else if ('not' in c) {
    checkCondition(c.not, where, out);
  } else if ('any' in c || 'all' in c) {
    const list = 'any' in c ? c.any : (c as { all: Condition[] }).all;
    if (!Array.isArray(list) || list.length === 0) out.push(`${where}: leere any/all-Liste`);
    else list.forEach((x) => checkCondition(x, where, out));
  } else out.push(`${where}: unbekannte Bedingung ${JSON.stringify(c)}`);
}

function checkEffect(e: Effect, where: string, npc: string, out: string[]): void {
  switch (e.type) {
    case 'setFlag':
    case 'clearFlag':
      if (typeof e.flag !== 'string' || !e.flag) out.push(`${where}: leeres Flag`);
      break;
    case 'startQuest':
      if (!QUEST_MAP[e.quest]) out.push(`${where}: unbekannte Quest ${e.quest}`);
      break;
    case 'setStage':
      if (!QUEST_MAP[e.quest]) out.push(`${where}: unbekannte Quest ${e.quest}`);
      else if (!QUEST_MAP[e.quest].stages.some((s) => s.id === e.stage)) out.push(`${where}: unbekannte Stufe ${e.quest}.${e.stage}`);
      break;
    case 'completeQuest':
      if (!QUEST_MAP[e.quest]) out.push(`${where}: unbekannte Quest ${e.quest}`);
      else if (!QUEST_MAP[e.quest].endings[e.ending ?? 'default']) out.push(`${where}: unbekanntes Ende ${e.quest}/${e.ending ?? 'default'}`);
      break;
    case 'giveItem':
    case 'takeItem':
      if (!ITEM_MAP[e.item]) out.push(`${where}: unbekannter Gegenstand ${e.item}`);
      if (e.qty !== undefined && !(Number.isInteger(e.qty) && e.qty > 0)) out.push(`${where}: ungültige Menge ${e.qty}`);
      break;
    case 'giveGold':
    case 'takeGold':
      if (!(Number.isInteger(e.amount) && e.amount > 0)) out.push(`${where}: ungültiger Betrag ${e.amount}`);
      break;
    case 'openTrade': {
      const m = MERCHANT_MAP[e.merchant];
      if (!m) out.push(`${where}: unbekannter Händler ${e.merchant}`);
      else if (m.npc !== npc) out.push(`${where}: Händler ${e.merchant} gehört ${m.npc}, nicht ${npc}`);
      break;
    }
    case 'service':
      if (!SERVICES.has(e.service)) out.push(`${where}: unbekannte Dienstleistung ${e.service}`);
      if (!(Number.isInteger(e.cost) && e.cost >= 0)) out.push(`${where}: ungültige Kosten ${e.cost}`);
      break;
    case 'notify':
      if (typeof e.text !== 'string' || !e.text.trim()) out.push(`${where}: leere Meldung`);
      break;
    case 'sound':
      if (!SFX.has(e.id)) out.push(`${where}: unbekannter Klang ${e.id}`);
      break;
    case 'setCurse':
      if (typeof e.value !== 'boolean') out.push(`${where}: setCurse braucht boolean`);
      break;
    case 'giveXp':
      if (!(Number.isInteger(e.amount) && e.amount > 0 && e.amount <= 500)) out.push(`${where}: ungültige EP ${e.amount}`);
      break;
    case 'heal':
      if ('dice' in e || !(e.amount === 'full' || (Number.isInteger(e.amount) && (e.amount as number) > 0))) out.push(`${where}: Heilung braucht amount (Zahl oder 'full')`);
      break;
    case 'damage':
      if ('dice' in e || !(Number.isInteger(e.amount) && (e.amount as number) > 0)) out.push(`${where}: Schaden braucht amount (Zahl)`);
      break;
    case 'resolveGroup': {
      const g = ENCOUNTER_MAP[e.encounter];
      if (!g) out.push(`${where}: unbekannte Gruppe ${e.encounter}`);
      else if (!g.resolvedBy?.includes(e.how)) out.push(`${where}: ${e.encounter} lässt sich nicht per „${e.how}“ lösen`);
      break;
    }
    case 'alertEncounter':
      if (!ENCOUNTER_IDS.has(e.encounter)) out.push(`${where}: unbekannte Gruppe ${e.encounter}`);
      break;
    default:
      out.push(`${where}: unbekannter Effekt ${JSON.stringify(e)}`);
  }
}

function textsOf(d: DialogDef): { where: string; text: string }[] {
  const out: { where: string; text: string }[] = [];
  for (const [nodeId, node] of Object.entries(d.nodes)) {
    if (typeof node.text === 'string') out.push({ where: `${d.id}.${nodeId}`, text: node.text });
    else if (Array.isArray(node.text)) node.text.forEach((v, i) => out.push({ where: `${d.id}.${nodeId} Text ${i}`, text: v.text }));
    else out.push({ where: `${d.id}.${nodeId}`, text: '' });
    node.effects?.forEach((e) => e.type === 'notify' && out.push({ where: `${d.id}.${nodeId} notify`, text: e.text }));
  }
  for (const o of optionsOf(d)) {
    out.push({ where: o.where, text: o.opt.text });
    o.opt.requires?.forEach((r) => out.push({ where: `${o.where} reason`, text: r.reason }));
    o.opt.effects?.forEach((e) => e.type === 'notify' && out.push({ where: `${o.where} notify`, text: e.text }));
  }
  return out;
}

const topConds = (o: DialogOption) => o.conditions ?? [];
const reqConds = (o: DialogOption) => (o.requires ?? []).map((r) => r.cond);

function goldGuard(conds: Condition[]): number {
  return Math.max(0, ...conds.flatMap((c) => ('gold' in c ? [c.gold] : [])));
}

function itemGuard(conds: Condition[], item: string): number {
  return Math.max(0, ...conds.flatMap((c) => ('hasItem' in c && c.hasItem === item ? [c.count ?? 1] : [])));
}

/** Kann diese Option eine Belohnung (giveItem/giveGold/giveXp) mehrfach auslösen? */
function rewardGuarded(o: DialogOption, dialogId = ''): boolean {
  const effs = o.effects ?? [];
  const conds = topConds(o);
  if (o.once) return true;
  // Option verschwindet, sobald ihr Zielknoten besucht ist
  if (o.goto && conds.some((c) => 'notVisited' in c && c.notVisited === `${dialogId}.${o.goto}`)) return true;
  if (!effs.some((e) => e.type === 'giveItem' || e.type === 'giveGold')) {
    // Nur EP/Inspiration: wie Belohnungen behandeln (once oder Flag-Sperre nötig)
    if (effs.some((e) => e.type === 'setFlag' && conds.some((c) => 'notFlag' in c && c.notFlag === e.flag))) return true;
  }
  if (effs.some((e) => e.type === 'takeItem' || e.type === 'takeGold')) return true; // Tausch/Kauf
  for (const e of effs) {
    if (e.type === 'setFlag' && conds.some((c) => 'notFlag' in c && c.notFlag === e.flag)) return true;
    if (
      e.type === 'startQuest' &&
      conds.some((c) => 'quest' in c && c.quest === e.quest && 'status' in c && [c.status].flat().every((s) => s === 'notStarted'))
    )
      return true;
    if (
      e.type === 'completeQuest' &&
      conds.some((c) => 'quest' in c && c.quest === e.quest && ('stage' in c || ('status' in c && [c.status].flat().every((s) => s === 'active'))))
    )
      return true;
    if (e.type === 'setStage' && conds.some((c) => 'quest' in c && c.quest === e.quest && 'stage' in c && ![c.stage].flat().includes(e.stage)))
      return true;
  }
  // Effekte erfüllen ein Ziel der (in den Bedingungen geforderten) Stufe → Stufe wechselt automatisch
  for (const c of conds) {
    if (!('quest' in c) || !('stage' in c)) continue;
    const q = QUEST_MAP[c.quest];
    const stages = [c.stage].flat().map((s) => q?.stages.find((st) => st.id === s));
    const advances = stages.every(
      (st) =>
        !!st?.next &&
        st.objectives.some((ob) =>
          effs.some(
            (e) =>
              (ob.type === 'flag' && e.type === 'setFlag' && e.flag === ob.flag) ||
              (ob.type === 'item' && e.type === 'giveItem' && e.item === ob.item && (e.qty ?? 1) >= ob.count),
          ),
        ),
    );
    if (stages.length && advances) return true;
  }
  return false;
}

function unreachableNodes(d: DialogDef): string[] {
  const seen = new Set<string>();
  const stack = d.entries.map((e) => e.node);
  while (stack.length) {
    const id = stack.pop()!;
    if (seen.has(id) || !d.nodes[id]) continue;
    seen.add(id);
    for (const o of d.nodes[id].options ?? []) stack.push(...gotosOf(o));
  }
  return Object.keys(d.nodes).filter((n) => !seen.has(n));
}

const isPlainExit = (o: DialogOption) => (!o.goto || o.goto === 'end') && !o.conditions?.length && !o.requires?.length && !o.effects?.length;

// ───────────────────────────── Dialoge: Vollständigkeit ─────────────────────────────

describe('Dialogdateien', () => {
  it('jeder NPC hat eine Dialogdatei (fehlende D2-Dateien werden nur gewarnt)', () => {
    const missingRequired = MISSING.filter((n) => !D2_NPCS.includes(n));
    expect(missingRequired).toEqual([]);
  });

  it('Dateiname, NPC und Dialog-ID passen zusammen; NPC verweist auf den Dialog', () => {
    const problems: string[] = [];
    for (const [file, d] of Object.entries(FILES)) {
      if (d.npc !== file) problems.push(`${file}.ts: npc ist „${d.npc}“`);
      if (d.id !== `dlg.${d.npc}`) problems.push(`${file}.ts: id „${d.id}“ statt dlg.${d.npc}`);
      // Dialoge ohne NPC sind nur als Unterhandlung einer Begegnung zulässig
      if (!NPC_MAP[d.npc] && !PARLEY_DIALOGS.has(d.id)) problems.push(`${file}.ts: unbekannter NPC ${d.npc} (und keine Unterhandlung)`);
    }
    for (const id of PARLEY_DIALOGS) if (!BY_ID[id]) problems.push(`Unterhandlung ${id}: Dialog fehlt`);
    for (const n of NPCS) {
      if (n.dialog !== `dlg.${n.id}`) problems.push(`NPC ${n.id}: dialog „${n.dialog}“ statt dlg.${n.id}`);
      if (!BY_ID[n.dialog] && !MISSING_D2.includes(n.id)) problems.push(`NPC ${n.id}: Dialog ${n.dialog} fehlt`);
    }
    expect(problems).toEqual([]);
  });

  it.skipIf(!COMPLETE)('index.ts: DIALOGS enthält alle Dialoge (NPCs + Unterhandlungen) genau einmal, DIALOG_MAP ist konsistent', async () => {
    const { DIALOGS, DIALOG_MAP, PARLEY_DIALOG_IDS } = await import('../src/data/dialogs/index');
    const real = DIALOGS.filter((d) => !d.id.startsWith('test_'));
    expect(real.map((d) => d.npc).sort()).toEqual([...DIALOG_NPCS, ...PARLEY_FILES.map((d) => d.npc)].sort());
    expect([...PARLEY_DIALOG_IDS].sort()).toEqual(PARLEY_FILES.map((d) => d.id).sort());
    expect(new Set(real.map((d) => d.id)).size).toBe(real.length);
    for (const d of real) {
      expect(DIALOG_MAP[d.id], d.id).toBe(d);
      expect(FILES[d.npc], d.id).toBe(d);
    }
    for (const n of NPCS) expect(DIALOG_MAP[n.dialog], n.id).toBeDefined();
  });
});

// ───────────────────────────── Dialoge: Struktur ─────────────────────────────

describe.each(LOADED.map((d) => [d.id, d] as const))('Dialog %s', (_id, d) => {
  it('Einstiege und Knoten sind vollständig', () => {
    const problems: string[] = [];
    if (!d.entries?.length) problems.push('keine Einstiege');
    if (!Object.keys(d.nodes ?? {}).length) problems.push('keine Knoten');
    for (const e of d.entries ?? []) if (!d.nodes[e.node]) problems.push(`Einstieg → fehlender Knoten ${e.node}`);
    if (!(d.entries ?? []).some((e) => !e.when || e.when.length === 0)) problems.push('kein bedingungsloser Rückfall-Einstieg');
    for (const [nodeId, node] of Object.entries(d.nodes)) {
      if (!node.options?.length) problems.push(`${nodeId}: keine Optionen`);
      if (Array.isArray(node.text) && node.text.length === 0) problems.push(`${nodeId}: leere Textvarianten`);
      node.options?.forEach((o, i) => {
        if (o.goto && o.goto !== 'end' && !d.nodes[o.goto]) problems.push(`${nodeId}#${i}: goto ${o.goto} existiert nicht`);
      });
    }
    expect(problems).toEqual([]);
  });

  it('jeder Knoten ist erreichbar', () => {
    expect(unreachableNodes(d)).toEqual([]);
  });

  it('Einstiegsknoten bieten eine Verabschiedung', () => {
    const problems = [...new Set(d.entries.map((e) => e.node))].filter((n) => d.nodes[n] && !d.nodes[n].options.some(isPlainExit));
    expect(problems).toEqual([]);
  });

  it('Texte sind nicht leer, Platzhalter gültig, Optionen kurz', () => {
    const problems: string[] = [];
    for (const { where, text } of textsOf(d)) {
      if (typeof text !== 'string' || !text.trim()) problems.push(`${where}: leerer Text`);
      for (const m of (text ?? '').matchAll(/\{([^}]*)\}/g)) if (!PLACEHOLDERS.has(m[1]) && !m[1].includes('|')) problems.push(`${where}: unbekannter Platzhalter {${m[1]}}`);
    }
    for (const o of optionsOf(d)) if (o.opt.text.length > MAX_OPTION_LEN) problems.push(`${o.where}: Option zu lang (${o.opt.text.length})`);
    expect(problems).toEqual([]);
  });

  it('alle Bedingungen verweisen auf Existierendes (Quests, Stufen, Gegenstände, Rassen, Knoten, Flags)', () => {
    const problems: string[] = [];
    for (const { where, c } of conditionsOf(d)) checkCondition(c, where, problems);
    expect(problems).toEqual([]);
  });

  it('alle Effekte verweisen auf Existierendes (Quests, Stufen, Enden, Gegenstände, Händler)', () => {
    const problems: string[] = [];
    for (const { where, e } of effectsOf(d)) checkEffect(e, where, d.npc, problems);
    expect(problems).toEqual([]);
  });

  it('Kosten und Abgaben sind abgesichert (service → requires gold, takeItem/takeGold → hasItem/gold)', () => {
    const problems: string[] = [];
    for (const o of optionsOf(d)) {
      for (const effs of [o.opt.effects ?? []]) {
        const serviceCost = effs.reduce((s, e) => s + (e.type === 'service' ? e.cost : 0), 0);
        const goldCost = serviceCost + effs.reduce((s, e) => s + (e.type === 'takeGold' ? e.amount : 0), 0);
        if (serviceCost > 0 && goldGuard(reqConds(o.opt)) < goldCost) problems.push(`${o.where}: Kosten ${goldCost} ohne requires {gold:${goldCost}}`);
        if (goldCost > 0 && goldGuard([...reqConds(o.opt), ...topConds(o.opt)]) < goldCost) problems.push(`${o.where}: takeGold ${goldCost} ohne Goldprüfung`);
        const taken: Record<string, number> = {};
        for (const e of effs) if (e.type === 'takeItem') taken[e.item] = (taken[e.item] ?? 0) + (e.qty ?? 1);
        for (const [item, qty] of Object.entries(taken)) {
          if (itemGuard([...reqConds(o.opt), ...topConds(o.opt)], item) < qty) problems.push(`${o.where}: takeItem ${qty}× ${item} ohne hasItem-Prüfung`);
        }
      }
    }
    expect(problems).toEqual([]);
  });

  it('Belohnungen können nicht mehrfach abgeholt werden', () => {
    const problems: string[] = [];
    for (const [nodeId, node] of Object.entries(d.nodes)) {
      for (const e of node.effects ?? []) {
        if (['giveItem', 'giveGold', 'takeItem', 'takeGold', 'service'].includes(e.type)) problems.push(`${nodeId}: ${e.type} als Knoteneffekt (wiederholt sich bei jedem Besuch)`);
      }
    }
    for (const o of optionsOf(d)) {
      const gives = (o.opt.effects ?? []).some((e) => e.type === 'giveItem' || e.type === 'giveGold' || e.type === 'giveXp');
      if (gives && !rewardGuarded(o.opt, d.id)) problems.push(`${o.where}: Belohnung ohne Schutz vor Wiederholung („${o.opt.text}“)`);
      // Tageslohn (daily.*): nur kleine Beträge, keine EP (sonst wird der Auftritt zur EP-Quelle)
      const daily = (o.opt.effects ?? []).some((e) => e.type === 'setFlag' && isDailyFlag(e.flag));
      if (daily) {
        if ((o.opt.effects ?? []).some((e) => e.type === 'giveXp')) problems.push(`${o.where}: Tageslohn mit EP`);
        if ((o.opt.effects ?? []).some((e) => e.type === 'giveGold' && e.amount > 10)) problems.push(`${o.where}: Tageslohn über 10 Gold`);
      }
    }
    expect(problems).toEqual([]);
  });
});

// ───────────────────────────── Quests ─────────────────────────────

describe('Quests', () => {
  it('IDs eindeutig, Auftraggeber existiert, Texte vorhanden', () => {
    const problems: string[] = [];
    const ids = QUESTS.map((q) => q.id);
    if (new Set(ids).size !== ids.length) problems.push('doppelte Quest-IDs');
    for (const q of QUESTS) {
      if (QUEST_MAP[q.id] !== q) problems.push(`${q.id}: nicht in QUEST_MAP`);
      if (!NPC_MAP[q.giver]) problems.push(`${q.id}: unbekannter Auftraggeber ${q.giver}`);
      if (!q.title?.trim() || !q.summary?.trim()) problems.push(`${q.id}: Titel/Zusammenfassung fehlt`);
      if (!q.stages.length) problems.push(`${q.id}: keine Stufen`);
      if (!Object.keys(q.endings).length) problems.push(`${q.id}: keine Enden`);
    }
    expect(problems).toEqual([]);
  });

  it.each(QUESTS.map((q) => [q.id, q] as const))('%s: Stufen, Ziele und Enden sind gültig', (_id, q: QuestDef) => {
    const problems: string[] = [];
    const stageIds = q.stages.map((s) => s.id);
    if (new Set(stageIds).size !== stageIds.length) problems.push('doppelte Stufen-IDs');
    for (const st of q.stages) {
      if (!st.journal?.trim()) problems.push(`${st.id}: Tagebuchtext fehlt`);
      if (!st.objectives.length) problems.push(`${st.id}: keine Ziele`);
      if (st.next && !stageIds.includes(st.next)) problems.push(`${st.id}: next ${st.next} existiert nicht`);
      const objIds = st.objectives.map((o) => o.id);
      if (new Set(objIds).size !== objIds.length) problems.push(`${st.id}: doppelte Ziel-IDs`);
      for (const o of st.objectives) {
        if (!o.text?.trim()) problems.push(`${st.id}.${o.id}: Zieltext fehlt`);
        if (o.type === 'item' && !ITEM_MAP[o.item]) problems.push(`${st.id}.${o.id}: unbekannter Gegenstand ${o.item}`);
        if (o.type === 'item' && !(Number.isInteger(o.count) && o.count > 0)) problems.push(`${st.id}.${o.id}: ungültige Anzahl`);
        if (o.type === 'location' && !LOCATION_IDS.has(o.location) && !LOCATION_IDS.has(`loc.${o.location}`)) problems.push(`${st.id}.${o.id}: unbekannter Ort ${o.location}`);
        if (o.type === 'flag' && !isKnownFlag(o.flag)) problems.push(`${st.id}.${o.id}: Ziel-Flag „${o.flag}“ wird nirgends gesetzt`);
      }
    }
    // keine Zyklen, Endstufe vorhanden
    for (const st of q.stages) {
      let cur: string | undefined = st.id;
      let steps = 0;
      while (cur && steps <= q.stages.length) {
        cur = q.stages.find((s) => s.id === cur)?.next;
        steps++;
      }
      if (cur) problems.push(`${st.id}: Zyklus in next`);
    }
    if (!q.stages.some((s) => !s.next)) problems.push('keine Endstufe ohne next');
    // jede Stufe erreichbar (Kette ab erster Stufe oder per setStage)
    const reach = new Set<string>();
    const setStageTargets = ALL_EFFECTS().flatMap(({ e }) => (e.type === 'setStage' && e.quest === q.id ? [e.stage] : []));
    for (let cur: string | undefined = q.stages[0]?.id; cur && !reach.has(cur); cur = q.stages.find((s) => s.id === cur)?.next) reach.add(cur);
    for (const t of setStageTargets) {
      for (let cur: string | undefined = t; cur && !reach.has(cur); cur = q.stages.find((s) => s.id === cur)?.next) reach.add(cur);
    }
    for (const id of stageIds) if (!reach.has(id)) problems.push(`${id}: Stufe nicht erreichbar`);
    // Enden
    for (const [key, end] of Object.entries(q.endings)) {
      if (!end.title?.trim() || !end.journal?.trim()) problems.push(`Ende ${key}: Titel/Text fehlt`);
      if (end.status !== 'completed' && end.status !== 'failed') problems.push(`Ende ${key}: ungültiger Status`);
      if (end.reward?.gold !== undefined && !(Number.isInteger(end.reward.gold) && end.reward.gold >= 0)) problems.push(`Ende ${key}: ungültiges Gold`);
      for (const it of end.reward?.items ?? []) {
        if (!ITEM_MAP[it.id]) problems.push(`Ende ${key}: unbekannter Gegenstand ${it.id}`);
        if (!(Number.isInteger(it.qty) && it.qty > 0)) problems.push(`Ende ${key}: ungültige Menge`);
      }
    }
    expect(problems).toEqual([]);
  });

  it('jede Quest kann gestartet und jedes Ende erreicht werden (über Dialogeffekte)', () => {
    const problems: string[] = [];
    const effs = ALL_EFFECTS().map((x) => x.e);
    for (const q of QUESTS) {
      // Einstieg: startet das Spiel selbst (neues Spiel)
      if (q.id !== START_QUEST && !effs.some((e) => (e.type === 'startQuest' || e.type === 'setStage') && e.quest === q.id)) problems.push(`${q.id}: wird nirgends gestartet`);
      for (const key of Object.keys(q.endings)) {
        // selbsttätiges Ende (autoEnding) braucht keinen Dialogeffekt
        if (q.autoEnding === key) continue;
        if (!effs.some((e) => e.type === 'completeQuest' && e.quest === q.id && (e.ending ?? 'default') === key)) problems.push(`${q.id}: Ende ${key} wird nirgends ausgelöst`);
      }
    }
    expect(problems).toEqual([]);
  });

  it('Spezifikation: Stufen- und Ende-IDs wie in Abschnitt 5 (SPEC_INTERN) und §6 (SPEC_WELT)', () => {
    const shape = Object.fromEntries(QUESTS.map((q) => [q.id, { stages: q.stages.map((s) => s.id), endings: Object.keys(q.endings).sort() }]));
    expect(shape).toEqual({
      q_arrival: { stages: ['find_tavern'], endings: ['arrived'] },
      q_mead: { stages: ['ask_ida', 'get_fitting', 'bring_fitting', 'deliver_barrel'], endings: ['delivered', 'sold'] },
      q_moonwort: { stages: ['collect', 'return'], endings: ['cloak', 'gold'] },
      q_ruin: { stages: ['investigate', 'read_tablet', 'open_seal', 'find_source', 'decide', 'report'], endings: ['kept', 'temple', 'vex'] },
      q_letter: { stages: ['deliver'], endings: ['default'] },
      q_coal: { stages: ['gather', 'light', 'report'], endings: ['default'] },
      q_circle: { stages: ['find', 'rub', 'read'], endings: ['archive', 'oath'] },
      q_oath: { stages: ['gather', 'renew'], endings: ['renewed', 'yielded'] },
      q_salt: { stages: ['ask', 'report'], endings: ['default'] },
      q_reply: { stages: ['deliver', 'tell'], endings: ['default'] },
      q_wool: { stages: ['bell', 'alma', 'weave'], endings: ['default'] },
      q_company: { stages: ['meet', 'fire'], endings: ['default'] },
      q_council: { stages: ['seat', 'council'], endings: ['default'] },
      q_shaft: { stages: ['find', 'rope', 'anchor', 'tell'], endings: ['default'] },
      q_tracks: { stages: ['read', 'tell', 'aldric', 'back'], endings: ['default'] },
      q_year: { stages: ['sources', 'answer'], endings: ['default'] },
      q_thorwall: { stages: ['joint', 'show'], endings: ['default'] },
      q_milo: { stages: ['hilde', 'brakk', 'second'], endings: ['advance', 'fence'] },
      q_pelaios: { stages: ['pegs', 'report'], endings: ['default'] },
      q_tibba: { stages: ['see', 'tell', 'mark', 'answer'], endings: ['default'] },
      q_yaevis: { stages: ['track', 'snare', 'return'], endings: ['default'] },
      q_lionora: { stages: ['sources', 'answer'], endings: ['default'] },
      q_allanon: { stages: ['watch', 'talk'], endings: ['default'] },
      q_delivery: { stages: ['deliver'], endings: ['default'] },
      q_wolves: { stages: ['find_den', 'deal', 'return'], endings: ['calmed', 'driven'] },
      q_goblins: { stages: ['find_camp', 'camp', 'mine', 'report'], endings: ['paid', 'parley'] },
      q_prisoner: { stages: ['search', 'free', 'return'], endings: ['default'] },
      q_undead: { stages: ['slay', 'rite', 'return'], endings: ['default'] },
      // Hauptgeschichte (2.3)
      q_main: { stages: ['omen', 'descend', 'prepare', 'rest', 'report'], endings: ['dawn', 'keeper', 'sealed', 'sold', 'vigil'] },
    });
    expect(QUEST_MAP.q_mead.endings.sold.status).toBe('failed');
    // EP-Werte der alten Quests bleiben (SPEC_WELT §6)
    expect(QUEST_MAP.q_mead.endings.delivered.reward).toEqual({ gold: 35, xp: 150, flags: ['tavern.regular'] });
    expect(QUEST_MAP.q_mead.endings.sold.reward).toEqual({ gold: 70, xp: 150, flags: ['berthold.angry'] });
    for (const k of ['gold', 'cloak']) expect(QUEST_MAP.q_moonwort.endings[k].reward?.xp).toBe(100);
    for (const k of ['temple', 'vex', 'kept']) expect(QUEST_MAP.q_ruin.endings[k].reward).toEqual({ gold: 50, xp: 300 });
    expect(QUEST_MAP.q_letter.endings.default.reward).toEqual({ gold: 10, xp: 50 });
  });
});

// ───────────────────────────── Welt-, NPC- und Händlerbezüge ─────────────────────────────

describe('Bezüge zwischen Inhalten', () => {
  it('Flags aus NPC-Anwesenheit, Händlern, Betten und Portalen werden irgendwo gesetzt', () => {
    const problems: string[] = [];
    for (const n of NPCS) for (const c of n.presentWhen ?? []) checkCondition(c, `NPC ${n.id} presentWhen`, problems);
    for (const m of MERCHANTS) {
      for (const s of m.stock) if (s.requiresFlag && !isKnownFlag(s.requiresFlag)) problems.push(`${m.id}: requiresFlag ${s.requiresFlag} wird nirgends gesetzt`);
      for (const f of m.flagModifiers ?? []) if (!isKnownFlag(f.flag)) problems.push(`${m.id}: flagModifier ${f.flag} wird nirgends gesetzt`);
    }
    for (const r of REGIONS) {
      for (const b of r.beds) if (b.requiresFlag && b.requiresFlag !== '__never__' && !isKnownFlag(b.requiresFlag)) problems.push(`Bett ${b.id}: ${b.requiresFlag}`);
      for (const p of r.portals) if (p.requiresFlag && !isKnownFlag(p.requiresFlag)) problems.push(`Portal ${p.id}: ${p.requiresFlag}`);
    }
    expect(problems).toEqual([]);
  });

  it('jeder Händler ist über den Dialog seines NPCs erreichbar', () => {
    const problems: string[] = [];
    for (const m of MERCHANTS) {
      const npc = NPC_MAP[m.npc];
      if (!npc) {
        problems.push(`${m.id}: unbekannter NPC ${m.npc}`);
        continue;
      }
      if (npc.merchant !== m.id) problems.push(`${m.id}: NPC ${m.npc} verweist auf ${npc.merchant}`);
      const d = BY_ID[npc.dialog];
      if (!d) {
        if (!MISSING_D2.includes(m.npc)) problems.push(`${m.id}: Dialog ${npc.dialog} fehlt`);
        continue;
      }
      if (!effectsOf(d).some(({ e }) => e.type === 'openTrade' && e.merchant === m.id)) problems.push(`${m.id}: kein openTrade in ${d.id}`);
    }
    expect(problems).toEqual([]);
  });

  it('Effekte von Lesbarem sind gültig', () => {
    const problems: string[] = [];
    for (const r of READABLES) for (const e of r.effects ?? []) checkEffect(e, `Lesbares ${r.id}`, '', problems);
    expect(problems.filter((p) => !p.includes('Händler'))).toEqual([]);
  });
});

// ───────────────────────────── Spezifikation der Dienste ─────────────────────────────

describe('Dienstleistungen laut Spezifikation', () => {
  const find = (npc: string) => FILES[npc];
  /** Optionen eines Dialogs, je Objekt nur einmal (Hub-Optionen werden oft von mehreren Knoten geteilt) */
  const uniqueOptions = (d: DialogDef): OptRef[] => {
    const seen = new Set<DialogOption>();
    return optionsOf(d).filter((o) => !seen.has(o.opt) && !!seen.add(o.opt));
  };
  it('Berthold: Zimmer für 10 / 8 (Stammgast) / 15 (verärgert); nach Feilschen 5 / 4 (Rabatt wird verbraucht)', () => {
    const d = find('berthold');
    const rests = uniqueOptions(d).flatMap((o) => (o.opt.effects ?? []).flatMap((e) => (e.type === 'service' && e.service === 'rest' ? [{ cost: e.cost, o: o.opt }] : [])));
    expect(rests.map((r) => r.cost).sort((a, b) => a - b)).toEqual([4, 5, 8, 10, 15]);
    const flagsOf = (o: DialogOption) => JSON.stringify(o.conditions ?? []);
    expect(flagsOf(rests.find((r) => r.cost === 8)!.o)).toContain('"flag":"tavern.regular"');
    expect(flagsOf(rests.find((r) => r.cost === 15)!.o)).toContain('"flag":"berthold.angry"');
    for (const cost of [4, 5]) {
      const o = rests.find((r) => r.cost === cost)!.o;
      expect(flagsOf(o)).toContain('"flag":"berthold.room_discount"');
      expect(o.effects).toContainEqual({ type: 'clearFlag', flag: 'berthold.room_discount' });
    }
  });

  it('Elinor: Heilung 15 / frei (Tempel, Akolyth), Fluchbann 25 / frei – Fluchbann nur bei Fluch', () => {
    const d = find('elinor');
    const svc = uniqueOptions(d).flatMap((o) => (o.opt.effects ?? []).flatMap((e) => (e.type === 'service' ? [{ kind: e.service, cost: e.cost, o: o.opt }] : [])));
    // Heilung: 15 Gold, frei nach amulet.temple, frei für Akolythen (Obdach der Gläubigen, SPEC_WELT §2.3)
    expect(svc.filter((s) => s.kind === 'heal').map((s) => s.cost).sort((a, b) => a - b)).toEqual([0, 0, 15]);
    expect(svc.filter((s) => s.kind === 'cure').map((s) => s.cost).sort((a, b) => a - b)).toEqual([0, 25]);
    for (const s of svc.filter((x) => x.kind === 'cure')) expect(s.o.conditions).toContainEqual({ cursed: true });
    for (const s of svc.filter((x) => x.cost === 0)) {
      const conds = JSON.stringify(s.o.conditions ?? []);
      expect(conds.includes('"flag":"amulet.temple"') || conds.includes('"background":"acolyte"'), conds).toBe(true);
    }
  });

  it('Thorgrim: Radbeschlag für 20 Gold, 2 Eisenbarren + 5 Gold oder (Zwerge) umsonst mit thorgrim.friend', () => {
    const d = find('thorgrim');
    const fittings = uniqueOptions(d).filter((o) => (o.opt.effects ?? []).some((e) => e.type === 'giveItem' && e.item === 'wheel_fitting'));
    expect(fittings).toHaveLength(3);
    const sig = fittings.map((o) =>
      (o.opt.effects ?? [])
        .filter((e) => e.type !== 'giveItem')
        .map((e) => (e.type === 'takeGold' ? `gold:${e.amount}` : e.type === 'takeItem' ? `${e.item}:${e.qty ?? 1}` : e.type === 'setFlag' ? e.flag : e.type))
        .sort()
        .join(','),
    );
    expect(sig.sort()).toEqual(['gold:20', 'gold:5,iron_ingot:2', 'thorgrim.friend']);
  });
});

// ───────────────────────────── Durchspielen (nur mit allen Dialogen) ─────────────────────────────

describe.skipIf(!COMPLETE)('Durchspielen der Quests über die echten Dialoge', async () => {
  if (!COMPLETE) {
    // Die Spiellogik importiert dialogs/index.ts – das geht erst, wenn alle 15 Dialogdateien existieren.
    it.skip(`übersprungen – fehlende Dialoge: ${MISSING.join(', ')}`, () => {});
    return;
  }
  const { startDialog, chooseOption } = await import('../src/systems/dialog');
  const { updateQuests } = await import('../src/systems/quests');
  const { createNewGame } = await import('../src/systems/newgame');
  const { addItem, ownedCount } = await import('../src/systems/inventory');
  type State = ReturnType<typeof createNewGame>;
  type View = ReturnType<typeof startDialog>;

  const services: { kind: string; cost: number }[] = [];
  const trades: string[] = [];
  const svc = {
    openTrade: (m: string) => trades.push(m),
    service: (kind: string, cost: number) => services.push({ kind, cost }),
    notify: () => {},
    sound: () => {},
    questEvents: () => {},
    itemsGained: () => {},
  };
  const game = (race: RaceId = 'human'): State => {
    services.length = 0;
    trades.length = 0;
    const s = createNewGame({ name: 'Alrik', appearance: defaultAppearance(race, 'm'), outfitId: 'traveler', id: 't', now: '2026-01-01T00:00:00.000Z' });
    s.inventory.gold = 200;
    return s;
  };
  const talk = (s: State, npc: string): View => (atWork(npc), startDialog(s, `dlg.${npc}`, svc));
  const texts = (v: View) => v.options.map((o) => `${o.enabled ? '' : '[x] '}${o.text}`);
  const has = (v: View, part: string) => v.options.some((o) => o.text.includes(part));
  const pick = (s: State, v: View, part: string): View => {
    const o = v.options.find((x) => x.enabled && x.text.includes(part));
    if (!o) throw new Error(`Option „${part}“ fehlt in ${v.dialogId}.${v.nodeId}: ${JSON.stringify(texts(v))}`);
    return chooseOption(s, v, o.index, svc);
  };
  const say = (s: State, npc: string, ...parts: string[]): View => {
    let v = talk(s, npc);
    for (const p of parts) v = pick(s, v, p);
    return v;
  };
  const stage = (s: State, q: string) => `${s.quests[q]?.status ?? 'notStarted'}:${s.quests[q]?.stage ?? ''}`;
  const give = (s: State, item: string, qty = 1) => addItem(s.inventory, item, qty, Infinity, { force: true });

  it('q_mead über Berthold → Ida → Thorgrim (20 Gold) → Ida → Berthold; danach Stammgast-Zimmer für 8', () => {
    const s = game();
    say(s, 'berthold', 'Wie laufen die Geschäfte', 'Ich sehe auf dem Hof nach');
    expect(stage(s, 'q_mead')).toBe('active:ask_ida');
    say(s, 'ida', 'Berthold schickt mich', 'Ich besorge dir einen neuen Beschlag');
    expect(stage(s, 'q_mead')).toBe('active:get_fitting');
    say(s, 'thorgrim', 'Radbeschlag', 'zwanzig Gold');
    expect(s.inventory.gold).toBe(180);
    expect(stage(s, 'q_mead')).toBe('active:bring_fitting');
    say(s, 'ida', 'neuer Radbeschlag');
    expect(stage(s, 'q_mead')).toBe('active:deliver_barrel');
    expect(ownedCount(s.inventory, 'mead_barrel')).toBe(1);
    say(s, 'berthold', 'Fass Honigmet');
    expect(stage(s, 'q_mead')).toBe('completed:deliver_barrel');
    expect(s.quests.q_mead.ending).toBe('delivered');
    expect(s.inventory.gold).toBe(215);
    expect(s.world.flags['tavern.regular']).toBe(true);
    say(s, 'berthold', 'Zimmer', 'Abgemacht. (8 Gold)');
    expect(services).toEqual([{ kind: 'rest', cost: 8 }]);
    expect(s.inventory.gold).toBe(207);
    // Idas Dankesgeschenk genau einmal
    say(s, 'ida', 'Met ist angekommen');
    expect(ownedCount(s.inventory, 'honey_cake')).toBe(2);
    expect(has(talk(s, 'ida'), 'Met ist angekommen')).toBe(false);
  });

  it('q_mead über Ida gestartet, Zwerg bekommt den Beschlag umsonst, Verkauf an Oswin → Berthold verärgert', () => {
    const s = game('dwarf');
    say(s, 'ida', 'Auf dem Hofweg steht ein Karren', 'Ich kümmere mich darum');
    expect(stage(s, 'q_mead')).toBe('active:get_fitting');
    expect(has(talk(s, 'berthold'), 'Wie laufen die Geschäfte')).toBe(false);
    say(s, 'thorgrim', 'Radbeschlag', 'Ich schulde dir was');
    expect(s.inventory.gold).toBe(200);
    expect(s.world.flags['thorgrim.friend']).toBe(true);
    say(s, 'ida', 'neuer Radbeschlag');
    expect(has(talk(s, 'oswin'), 'Was ist mit dem Fass?')).toBe(true);
    say(s, 'oswin', 'Was ist mit dem Fass?', 'Abgemacht');
    expect(stage(s, 'q_mead')).toBe('failed:deliver_barrel');
    expect(s.inventory.gold).toBe(270);
    expect(s.world.flags['berthold.angry']).toBe(true);
    expect(has(talk(s, 'berthold'), 'Fass Honigmet')).toBe(false);
    say(s, 'berthold', 'Zimmer', 'Na schön. (15 Gold)');
    expect(services).toEqual([{ kind: 'rest', cost: 15 }]);
    expect(talk(s, 'ida').text).toContain('vertraut');
  });

  it('Thorgrim: Radbeschlag gegen 2 Eisenbarren + 5 Gold; ohne Barren gesperrt', () => {
    const s = game();
    say(s, 'berthold', 'Wie laufen die Geschäfte', 'Ich sehe auf dem Hof nach');
    say(s, 'ida', 'Berthold schickt mich', 'Ich besorge dir einen neuen Beschlag');
    const v = say(s, 'thorgrim', 'Radbeschlag');
    expect(v.options.find((o) => o.text.includes('Eisenbarren.'))?.enabled).toBe(false);
    give(s, 'iron_ingot', 2);
    say(s, 'thorgrim', 'Radbeschlag', 'zwei Eisenbarren');
    expect(ownedCount(s.inventory, 'iron_ingot')).toBe(0);
    expect(s.inventory.gold).toBe(195);
    expect(stage(s, 'q_mead')).toBe('active:bring_fitting');
  });

  it('q_moonwort mit bereits gesammeltem Kraut → Umhang', () => {
    const s = game();
    give(s, 'herb_moonwort', 5);
    const v = say(s, 'mirella', 'Kann ich dir irgendwie helfen', 'Ich bringe dir fünf Pflanzen');
    expect(stage(s, 'q_moonwort')).toBe('active:return');
    expect(v.text).toContain('schon genug');
    pick(s, pick(s, v, 'Hier, nimm es'), 'Umhang');
    expect(stage(s, 'q_moonwort')).toBe('completed:return');
    expect(ownedCount(s.inventory, 'cloak_elven')).toBe(1);
    expect(ownedCount(s.inventory, 'herb_moonwort')).toBe(0);
    expect(s.world.flags['mirella.cleanse_unlocked']).toBe(true);
  });

  it('q_moonwort regulär → Gold und Heiltränke', () => {
    const s = game();
    s.world.flags['rumor.moonwort'] = true;
    say(s, 'mirella', 'Aushang', 'Ich bringe dir fünf Pflanzen');
    expect(stage(s, 'q_moonwort')).toBe('active:collect');
    expect(talk(s, 'mirella').options.some((o) => o.text.includes('Hier ist dein Mondkraut'))).toBe(false);
    give(s, 'herb_moonwort', 6);
    updateQuests(s);
    say(s, 'mirella', 'Hier ist dein Mondkraut', 'Gold und Heiltränke');
    expect(s.quests.q_moonwort.ending).toBe('gold');
    expect(s.inventory.gold).toBe(230);
    expect(ownedCount(s.inventory, 'potion_heal')).toBe(2);
    expect(ownedCount(s.inventory, 'herb_moonwort')).toBe(1);
  });

  it('q_ruin über Aldric → Tempel (Elinor) → Bericht; danach Heilung umsonst', () => {
    const s = game();
    say(s, 'aldric', 'Was beschäftigt den Vorsteher', 'Ich sehe mir die Warte an');
    expect(stage(s, 'q_ruin')).toBe('active:investigate');
    for (const f of ['loc.ruin', 'ruin.tablet_read', 'ruin.seal_open', 'ruin.amulet_taken']) s.world.flags[f] = true;
    give(s, 'amulet_star');
    s.player.cursed = true;
    updateQuests(s);
    expect(stage(s, 'q_ruin')).toBe('active:decide');
    say(s, 'elinor', 'Sternenamulett', 'in den Tempel');
    expect(stage(s, 'q_ruin')).toBe('active:report');
    expect(s.player.cursed).toBe(false);
    expect(s.inventory.gold).toBe(240);
    expect(s.world.flags['amulet.temple'] && s.world.flags['blessing.elinor']).toBe(true);
    say(s, 'aldric', 'Tempel');
    expect(s.quests.q_ruin.ending).toBe('temple');
    expect(s.inventory.gold).toBe(290);
    s.player.hp = 10;
    say(s, 'elinor', 'Wunden heilen');
    expect(services).toEqual([{ kind: 'heal', cost: 0 }]);
  });

  it('q_ruin: Amulett vorab gefunden (Tafel nie gelesen) → Vex startet, kauft für 90; Fluch bleibt', () => {
    const s = game('tiefling');
    for (const f of ['loc.ruin', 'ruin.seal_open', 'ruin.amulet_taken']) s.world.flags[f] = true;
    give(s, 'amulet_star');
    s.player.cursed = true;
    expect(has(talk(s, 'vex'), 'Wie lebt es sich hier als Tiefling')).toBe(true);
    say(s, 'vex', 'Ich war in der Warte', 'Sieh ihn dir an', 'Neunzig Gold');
    expect(stage(s, 'q_ruin')).toBe('active:report');
    expect(s.inventory.gold).toBe(290);
    expect(s.world.flags['amulet.vex'] && s.world.flags['vex.leaving']).toBe(true);
    expect(s.player.cursed).toBe(true);
    expect(has(talk(s, 'elinor'), 'Fluch')).toBe(true);
    say(s, 'elinor', 'Fluch');
    expect(services).toEqual([{ kind: 'cure', cost: 25 }]);
    say(s, 'aldric', 'an Vex verkauft');
    expect(s.quests.q_ruin.ending).toBe('vex');
  });

  it('q_ruin: vorab gefunden → Aldric startet → Elinor bindet das Amulett → Bericht „kept“', () => {
    const s = game();
    for (const f of ['loc.ruin', 'ruin.tablet_read', 'ruin.seal_open']) s.world.flags[f] = true;
    give(s, 'amulet_star');
    say(s, 'aldric', 'habe das hier gefunden', 'Steinsarg');
    expect(stage(s, 'q_ruin')).toBe('active:decide');
    expect(s.quests.q_ruin.journal.filter((j) => j.stage === 'decide')).toHaveLength(1);
    say(s, 'elinor', 'Sternenamulett', 'behalte ihn');
    expect(ownedCount(s.inventory, 'amulet_star')).toBe(0);
    expect(ownedCount(s.inventory, 'amulet_star_bound')).toBe(1);
    say(s, 'aldric', 'trage das Amulett');
    expect(s.quests.q_ruin.ending).toBe('kept');
  });

  it('q_letter: Aldric → Rhogar; danach erzählt Rhogar vom Westpass', () => {
    const s = game();
    expect(say(s, 'rhogar', 'Wege aus dem Tal').text).toContain('Frag den Vorsteher');
    say(s, 'aldric', 'sonst irgendwie helfen', 'Gib her');
    expect(ownedCount(s.inventory, 'letter_elder')).toBe(1);
    expect(has(talk(s, 'aldric'), 'sonst irgendwie helfen')).toBe(false);
    const v = say(s, 'rhogar', 'Brief von Aldric');
    expect(stage(s, 'q_letter')).toBe('completed:deliver');
    expect(s.inventory.gold).toBe(210);
    expect(pick(s, v, 'Westpass').text).toContain('Grauen Joch');
  });

  it('Gerüchte bei Berthold wechseln und verweisen auf Ruine, Mondkraut, Vex und Westpass', () => {
    const s = game();
    const seen: string[] = [];
    for (let i = 0; i < 5; i++) seen.push(say(s, 'berthold', 'Was gibt es Neues').text);
    expect(new Set(seen).size).toBe(5);
    expect(seen.join(' ')).toMatch(/Warte[\s\S]*Mondkraut[\s\S]*Vex[\s\S]*Pass/);
    expect(s.world.flags['rumor.ruin_lights'] && s.world.flags['rumor.moonwort']).toBe(true);
  });
});
