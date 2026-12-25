import { atWork } from './helpers/scene';
import { describe, expect, it } from 'vitest';
import type { ClassId, Condition, DialogDef, DialogOption, Effect, EncounterDef, RaceId, ResolveHow, TalentId } from '../src/data/types';
import { DIALOGS, DIALOG_MAP, PARLEY_DIALOG_IDS } from '../src/data/dialogs';
import { clearDailyFlags } from '../src/data/dialogs/hurdles';
import { ITEM_ABILITIES } from '../src/data/hero/abilities';
import { BACKGROUND_IDS } from '../src/data/hero/backgrounds';
import { CLASS_IDS } from '../src/data/hero/classes';
import { ITEM_MAP } from '../src/data/items';
import { MERCHANTS, MERCHANT_MAP } from '../src/data/merchants';
import { NPC_MAP } from '../src/data/npcs';
import { QUEST_MARKERS, resolveQuestMarker } from '../src/data/questMarkers';
import { QUESTS, QUEST_MAP } from '../src/data/quests';
import { defaultAppearance } from '../src/data/races';
import { REGIONS } from '../src/data/world';
import { GROUP_OUTCOME_EFFECTS, groupOutcomeEffects } from '../src/data/world/eichenfurt/encounters';
import { groupActive, resolveGroup } from '../src/rules/groups';
import { tagOf, completeWorldAction, lockOptions, openLock, worldAction } from '../src/rules/requirements';
import { evalAll } from '../src/systems/conditions';
import { applyEffects, chooseOption, startDialog, type DialogServices, type DialogView } from '../src/systems/dialog';
import { addItem, ownedCount } from '../src/systems/inventory';
import { createNewGame } from '../src/systems/newgame';
import { updateQuests } from '../src/systems/quests';
import type { GameState } from '../src/systems/state';
import { effectiveMarkup } from '../src/systems/trade';

/**
 * Inhalte der Erweiterung „Helden & Gefahren“ (docs/SPEC_WELT.md §4–§6): keine Würfel, kein Kampf. Talent-/Wert-/
 * Klassen-/Volks-/Hintergrund-Optionen, Welt-Aktionen, Schlösser, Fallen, Verstecke, Gruppen und die vier Quests
 * q_wolves, q_goblins, q_prisoner, q_undead. Durchgespielt wird über die echte Dialog-, Quest- und Regel-Logik
 * (src/systems/dialog.ts, src/rules/{groups,requirements}.ts) mit verschiedenen Figuren – auch mit Figuren ohne
 * passendes Talent, die trotzdem einen Weg finden. Gruppen werden wie im Spiel über resolveGroup gelöst
 * (plus groupOutcomeEffects für die Art der Lösung).
 */

// ───────────────────────────── Daten ─────────────────────────────

const ENCOUNTERS: EncounterDef[] = REGIONS.flatMap((r) => r.encounters ?? []);
const ENCOUNTER_MAP = Object.fromEntries(ENCOUNTERS.map((e) => [e.id, e]));
const SPECIALS = REGIONS.flatMap((r) => r.specials);
const SPECIAL_MAP = Object.fromEntries(SPECIALS.map((sp) => [sp.id, sp]));
const CHESTS = REGIONS.flatMap((r) => r.chests);
const CHEST_MAP = Object.fromEntries(CHESTS.map((c) => [c.id, c]));
const PICKUPS = REGIONS.flatMap((r) => r.pickups);
const PORTALS = REGIONS.flatMap((r) => r.portals);
const TRAPS = REGIONS.flatMap((r) => r.traps ?? []);
const READABLES = REGIONS.flatMap((r) => r.readables);
const LOCATION_IDS = new Set(REGIONS.flatMap((r) => r.locations.map((l) => l.id)));
const NEW_QUESTS = ['q_wolves', 'q_goblins', 'q_prisoner', 'q_undead'];
const HERO_KEYS = ['talent', 'stat', 'class', 'race', 'background', 'hasAbility'] as const;

type OptRef = { d: DialogDef; nodeId: string; index: number; opt: DialogOption };
const OPTIONS: OptRef[] = DIALOGS.flatMap((d) => Object.entries(d.nodes).flatMap(([nodeId, node]) => node.options.map((opt, index) => ({ d, nodeId, index, opt }))));

function walk(c: Condition, fn: (c: Condition) => void): void {
  fn(c);
  if ('not' in c) walk(c.not, fn);
  if ('any' in c) c.any.forEach((x) => walk(x, fn));
  if ('all' in c) c.all.forEach((x) => walk(x, fn));
}
/** Enthält eine Hürde durch die Figur (Verneinungen wie „kein Zwerg“ zählen nicht als Hürde) */
const heroIn = (cs: Condition[]): boolean =>
  cs.some((c) => {
    if ('not' in c) return false;
    if ('any' in c) return heroIn(c.any);
    if ('all' in c) return heroIn(c.all);
    return HERO_KEYS.some((k) => k in c);
  });
/** Option mit Hürde durch die Figur (Talent, Wert, Klasse, Volk, Hintergrund, Fähigkeit) */
const gated = (o: DialogOption) => heroIn([...(o.conditions ?? []), ...(o.requires ?? []).map((r) => r.cond)]);

/** Alle Bedingungen (rekursiv) und Effekte aller Dialoge */
const ALL_CONDITIONS: Condition[] = [];
const ALL_EFFECTS: { d: DialogDef; e: Effect; opt?: DialogOption }[] = [];
for (const d of DIALOGS) {
  const push = (cs?: Condition[]) => cs?.forEach((c) => walk(c, (x) => ALL_CONDITIONS.push(x)));
  d.entries.forEach((e) => push(e.when));
  for (const node of Object.values(d.nodes)) {
    if (Array.isArray(node.text)) node.text.forEach((v) => push(v.when));
    node.effects?.forEach((e) => ALL_EFFECTS.push({ d, e }));
    for (const o of node.options) {
      push(o.conditions);
      o.requires?.forEach((r) => push([r.cond]));
      for (const e of o.effects ?? []) ALL_EFFECTS.push({ d, e, opt: o });
    }
  }
}
const WORLD_EFFECTS: Effect[] = [
  ...SPECIALS.flatMap((sp) => [...(sp.effects ?? []), ...(sp.action?.effects ?? [])]),
  ...ENCOUNTERS.flatMap((e) => e.onResolve ?? []),
  ...Object.values(GROUP_OUTCOME_EFFECTS).flatMap((m) => Object.values(m).flat()),
  ...TRAPS.flatMap((t) => t.onTrigger ?? []),
];

// ───────────────────────────── Integrität ─────────────────────────────

describe('Helden & Gefahren: keine Würfel, kein Kampf', () => {
  it('Dialoge: keine Proben, keine Gesinnung, keine Inspiration, kein Kampfstart', () => {
    const problems: string[] = [];
    for (const o of OPTIONS) if ('check' in o.opt) problems.push(`${o.d.id}.${o.nodeId}: „${o.opt.text}“ ist eine Probe`);
    for (const c of ALL_CONDITIONS) for (const k of ['alignment', 'proficient', 'ability', 'inCombat']) if (k in c) problems.push(`Bedingung ${k}: ${JSON.stringify(c)}`);
    for (const { d, e } of ALL_EFFECTS) if (['giveInspiration', 'startCombat', 'resolveEncounter', 'addStatus'].includes(e.type)) problems.push(`${d.id}: Effekt ${e.type}`);
    for (const e of WORLD_EFFECTS) if (['giveInspiration', 'startCombat', 'resolveEncounter', 'addStatus'].includes(e.type)) problems.push(`Welt: Effekt ${e.type}`);
    for (const { d, e } of ALL_EFFECTS) if ((e.type === 'heal' || e.type === 'damage') && 'dice' in e) problems.push(`${d.id}: Würfelausdruck in ${e.type}`);
    expect(problems).toEqual([]);
  });

  it('Welt: Aktionen statt Proben, Verstecke ohne SG, Schlösser/Fallen ohne SG, Gruppen ohne Kampffelder', () => {
    const problems: string[] = [];
    for (const sp of SPECIALS) {
      if (sp.check) problems.push(`${sp.id}: SpecialDef.check (veraltet)`);
      if (sp.kind === 'check' && !sp.action) problems.push(`${sp.id}: kind 'check' ohne action`);
    }
    for (const p of PICKUPS) if (p.hiddenDc !== undefined) problems.push(`${p.id}: hiddenDc statt hidden`);
    for (const c of CHESTS) if (c.hiddenDc !== undefined) problems.push(`${c.id}: hiddenDc statt hidden`);
    const locks = [...CHESTS.flatMap((c) => (c.lock ? [[c.id, c.lock] as const] : [])), ...PORTALS.flatMap((p) => (p.lock ? [[p.id, p.lock] as const] : [])), ...SPECIALS.flatMap((s) => (s.lock ? [[s.id, s.lock] as const] : []))];
    for (const [id, l] of locks) if (l.dc !== undefined || l.breakDc !== undefined) problems.push(`${id}: Schloss mit SG`);
    for (const t of TRAPS) {
      if (t.detectDc !== undefined || t.disarmDc !== undefined || t.save !== undefined || t.damageType !== undefined) problems.push(`${t.id}: Falle mit SG/Rettungswurf`);
      if (typeof t.damage !== 'number' || t.damage < 0 || t.damage > 8) problems.push(`${t.id}: Schaden ${t.damage} (feste Zahl 0–8)`);
    }
    for (const e of ENCOUNTERS) if (e.aggroRadius !== undefined || e.onDefeat !== undefined || e.music !== undefined) problems.push(`${e.id}: Kampffelder`);
    expect(problems).toEqual([]);
  });

  it('Talent-Optionen: Begründung „Benötigt …“, Etikett entsteht aus den Bedingungen, kein „[…]“ im Text', () => {
    const problems: string[] = [];
    for (const o of OPTIONS) {
      if (/^\s*\[/.test(o.opt.text)) problems.push(`${o.d.id}.${o.nodeId}: „${o.opt.text}“ beginnt mit einem Etikett`);
      for (const r of o.opt.requires ?? []) {
        if (heroIn([r.cond]) && !/^Benötigt( Talent| Klasse| Volk| Hintergrund)?: /.test(r.reason)) problems.push(`${o.d.id}.${o.nodeId}: Begründung „${r.reason}“`);
      }
      if (gated(o.opt) && !tagOf([...(o.opt.requires ?? []), ...(o.opt.conditions ?? [])])) problems.push(`${o.d.id}.${o.nodeId}: „${o.opt.text}“ ohne Etikett`);
    }
    expect(problems).toEqual([]);
    // Es gibt reichlich Talent-Optionen (sichtbar, ggf. deaktiviert) …
    const talents = new Set(OPTIONS.flatMap((o) => (o.opt.requires ?? []).flatMap((r) => ('talent' in r.cond ? [r.cond.talent] : []))));
    expect(talents.size).toBeGreaterThanOrEqual(9);
    // … mit EP für den ersten Einsatz
    expect(OPTIONS.filter((o) => (o.opt.requires ?? []).some((r) => 'talent' in r.cond) && (o.opt.effects ?? []).some((e) => e.type === 'giveXp')).length).toBeGreaterThanOrEqual(10);
  });

  /**
   * Jede Hürde hat einen Weg für alle (SPEC_WELT Leitsätze): Was eine Option bzw. ein Weg mit Talent-/Wert-/Klassen-/
   * Volks-/Hintergrund-Hürde bewirkt (Flags, Gegenstände, Quest-Fortschritt, gelöste Gruppen), ist auch ohne diese
   * Hürde erreichbar – über eine andere Option, einen Weg ohne Hürde, Gold, einen Gegenstand, eine Fähigkeit oder
   * einen Gegenstand für alle (Funkenpulver, Köder, Weihwasser), Händler, Funde oder Questbelohnungen.
   */
  it('jede Hürde hat einen Weg ohne Talent (nur reine Vorteile sind ausgenommen)', () => {
    /** Reine Vorteile (Rabatt, Lohn, Lore-EP) – kein Fortschritt hängt daran */
    const PERKS = new Set([
      'flag:berthold.room_discount', 'flag:berthold.haggled', 'flag:oswin.haggled', 'flag:aldric.bonus_granted',
      'flag:brakka.armwrestle_won', 'flag:wendel.millstone', 'flag:mirella.shoptalk', 'flag:thorgrim.friend',
      // Abkürzung über den Abgrund – der lange Weg über die Wachstube bleibt
      'flag:mine.beam_crossed',
      // Unterhandlung: wer nicht drohen, täuschen, drücken, spotten oder beeindrucken kann, zahlt Tribut (goblins.parley_paid)
      'flag:goblins.parley_fled',
    ]);
    const keys = (effs: Effect[]): string[] =>
      effs.flatMap((e) => {
        if (e.type === 'setFlag') return [`flag:${e.flag}`];
        if (e.type === 'giveItem') return [`item:${e.item}`];
        if (e.type === 'setStage') return [`stage:${e.quest}.${e.stage}`];
        if (e.type === 'completeQuest') return [`end:${e.quest}.${e.ending ?? 'default'}`];
        if (e.type === 'startQuest') return [`start:${e.quest}`];
        if (e.type === 'resolveGroup') return [`group:${e.encounter}`];
        return [];
      });
    const needed = new Map<string, string>();
    const free = new Set<string>();
    for (const o of OPTIONS) {
      const ks = keys(o.opt.effects ?? []);
      for (const k of ks) (gated(o.opt) ? needed.set(k, `${o.d.id}.${o.nodeId} „${o.opt.text}“`) : free.add(k));
    }
    for (const d of DIALOGS) for (const n of Object.values(d.nodes)) keys(n.effects ?? []).forEach((k) => free.add(k));
    for (const sp of SPECIALS) {
      const a = sp.action;
      if (!a) {
        keys(sp.effects ?? []).forEach((k) => free.add(k));
        continue;
      }
      const ks = keys(a.effects ?? []);
      const openWay = !a.ways.length || a.ways.some((w) => !heroIn(w.requires));
      for (const k of ks) (openWay ? free.add(k) : needed.set(k, `Welt-Aktion ${a.id}`));
    }
    // Schlösser: Schlüssel ist ein Weg für alle; Käfig-Effekte gelten dann als frei
    for (const sp of SPECIALS) if (sp.lock?.key) keys(sp.effects ?? []).forEach((k) => free.add(k));
    // Gruppen: lösbar durch einen Gegenstand für alle (Funkenpulver = scare, Köder = calm, Weihwasser = ward) bzw. Ritus/Unterhandlung über Daten
    const itemHows = new Set(ITEM_ABILITIES.flatMap((a) => (a.resolves ? [a.resolves] : [])));
    for (const e of ENCOUNTERS) {
      for (const how of e.resolvedBy ?? []) {
        const viaItem = itemHows.has(how);
        const outcome = [...(e.onResolve ?? []), ...groupOutcomeEffects(e.id, how)];
        if (viaItem) keys(outcome).forEach((k) => free.add(k));
        if (viaItem) free.add(`group:${e.id}`);
      }
    }
    for (const q of QUESTS) for (const end of Object.values(q.endings)) {
      end.reward?.items?.forEach((i) => free.add(`item:${i.id}`));
      end.reward?.flags?.forEach((f) => free.add(`flag:${f}`));
    }
    READABLES.forEach((r) => keys(r.effects ?? []).forEach((k) => free.add(k)));
    MERCHANTS.forEach((m) => m.stock.forEach((st) => free.add(`item:${st.item}`)));
    [...CHESTS.flatMap((c) => c.contents), ...PICKUPS.map((p) => ({ id: p.item }))].forEach((i) => free.add(`item:${i.id}`));
    const missing = [...needed].filter(([k]) => !free.has(k) && !PERKS.has(k)).map(([k, where]) => `${k} (nur über ${where})`);
    expect(missing).toEqual([]);
    // Welt-Aktionen mit Hürden nennen im blockedText, wie es sonst geht
    for (const sp of SPECIALS) {
      const a = sp.action;
      if (a && a.ways.length) expect(a.blockedText.length, a.id).toBeGreaterThan(60);
    }
  });

  it('besondere Optionen für jede Klasse, jeden Hintergrund und viele Völker (Zwerg bei Thorgrim, Kleriker bei Elinor, Schurke bei Vex)', () => {
    const kinds = (k: string) => ALL_CONDITIONS.filter((c) => k in c);
    const classes = new Set(kinds('class').flatMap((c) => ('class' in c ? [c.class].flat() : [])));
    for (const c of CLASS_IDS) expect(classes.has(c), c).toBe(true);
    const bgs = new Set(kinds('background').flatMap((c) => ('background' in c ? [c.background].flat() : [])));
    for (const b of BACKGROUND_IDS) expect(bgs.has(b), b).toBe(true);
    const races = new Set(kinds('race').flatMap((c) => ('race' in c ? [c.race].flat() : [])));
    expect(races.size).toBeGreaterThanOrEqual(8);
    const inDialog = (id: string, key: string, value: string) =>
      Object.values(DIALOG_MAP[id].nodes).some((n) =>
        n.options.some((o) => [...(o.conditions ?? []), ...(o.requires ?? []).map((r) => r.cond)].some((c) => key in c && [(c as Record<string, unknown>)[key]].flat().includes(value))),
      );
    expect(inDialog('dlg.thorgrim', 'race', 'dwarf')).toBe(true);
    expect(inDialog('dlg.elinor', 'class', 'cleric')).toBe(true);
    expect(inDialog('dlg.vex', 'class', 'rogue')).toBe(true);
    // Stufe ist weiterhin ein Thema (Ruf im Dorf)
    expect(kinds('level').length).toBeGreaterThanOrEqual(2);
  });
});

describe('Helden & Gefahren: Gruppen, Welt-Aktionen, Schlösser, Fallen, Verstecke', () => {
  it('Gruppen laut SPEC_WELT §4.2 (Lösungen, EP 50–150, Unterhandlung, Gruft, Wiederkehr)', () => {
    const g = (id: string) => ENCOUNTER_MAP[id];
    const shape = Object.fromEntries(ENCOUNTERS.map((e) => [e.id, [...(e.resolvedBy ?? [])].sort()]));
    expect(shape).toEqual({
      'enc.wolves_den': ['calm', 'scare'],
      'enc.night_wolves': [],
      'enc.goblin_camp': ['scare'],
      'enc.crypt_guardians': [],
      'enc.ruin_night': ['rite'],
      'enc.mine_rats': [],
      'enc.mine_spiders': [],
      'enc.mine_guards': [],
      'enc.mine_warren': [],
      'enc.mine_boss': ['parley'],
    });
    for (const e of ENCOUNTERS) {
      if (e.resolvedBy?.length) {
        expect(e.xp, e.id).toBeGreaterThanOrEqual(50);
        expect(e.xp, e.id).toBeLessThanOrEqual(150);
      } else expect(e.xp, e.id).toBeUndefined();
    }
    expect(g('enc.mine_boss').parley?.dialog).toBe('dlg.krummzahn');
    expect([...PARLEY_DIALOG_IDS]).toEqual(['dlg.krummzahn']);
    expect(g('enc.crypt_guardians').ambushFlag).toBe('ruin.amulet_taken');
    expect(g('enc.crypt_guardians').when).toEqual([{ notFlag: 'undead.rite_done' }]);
    expect(g('enc.night_wolves').respawnDays).toBe(3);
    expect(g('enc.ruin_night').onResolve).toContainEqual({ type: 'setFlag', flag: 'undead.ruin_cleared' });
    expect(groupOutcomeEffects('enc.wolves_den', 'scare')).toEqual([{ type: 'setFlag', flag: 'wolves.driven_off' }]);
    expect(groupOutcomeEffects('enc.wolves_den', 'calm')).toEqual([{ type: 'setFlag', flag: 'wolves.calmed' }]);
    expect(groupOutcomeEffects('enc.mine_rats', 'scare')).toEqual([]);
    for (const [id, m] of Object.entries(GROUP_OUTCOME_EFFECTS)) for (const how of Object.keys(m)) expect(g(id)?.resolvedBy, `${id}/${how}`).toContain(how as ResolveHow);
  });

  it('Welt-Aktionen laut SPEC_WELT §5.3 (Wege, Flags, neue Netzsperre mine.webs)', () => {
    const a = (id: string) => SPECIAL_MAP[id]?.action;
    const labels = (id: string) => a(id)!.ways.map((w) => w.label);
    const effects = (id: string) => a(id)!.effects ?? [];
    expect(labels('chk.farm_tracks')).toEqual(['[Fährtenlesen]', '[Tierkunde]', '[Naturkunde]']);
    expect(effects('chk.farm_tracks')).toEqual([{ type: 'setFlag', flag: 'wolves.tracked' }]);
    expect(labels('chk.cart_tracks')).toEqual(['[Fährtenlesen]', '[Spürsinn]']);
    expect(effects('chk.cart_tracks')).toEqual([{ type: 'setFlag', flag: 'goblins.tracked' }]);
    // Wolfsbau: nur beobachten (ohne Hürde, wiederholbar) – gelöst wird am Bau über Fähigkeiten/Köder
    expect(a('chk.wolves_drive')).toMatchObject({ ways: [], repeatable: true });
    expect(effects('chk.wolves_drive')).toEqual([]);
    expect(a('chk.wolves_drive')!.successText).toMatch(/Fleischköder/);
    expect(labels('chk.mine_beam')).toEqual(['[Geschick 3]', '[Nebelschritt]']);
    expect(labels('chk.mine_boulder').slice(0, 2)).toEqual(['[Kraft 4]', '[Steinkunde]']);
    expect(effects('chk.mine_boulder')).toEqual([{ type: 'setFlag', flag: 'mine.boulder_moved' }]);
    expect(labels('chk.mine_loose_stones').slice(0, 3)).toEqual(['[Steinkunde]', '[Spürsinn]', '[Geschichte]']);
    expect(effects('chk.mine_loose_stones')).toEqual([{ type: 'setFlag', flag: 'mine.vault_found' }]);
    const webs = SPECIAL_MAP['mine.webs'];
    expect(webs).toMatchObject({ kind: 'check', area: 'eichenfurt.mine', model: 'webs' });
    expect(webs.action!.ways.map((w) => w.requires)).toEqual([[{ hasAbility: 'sparks' }], [{ race: 'tiefling' }], [{ hasItem: 'torch' }], [{ hasItem: 'spark_powder' }]]);
    expect(webs.action!.effects).toEqual([{ type: 'setFlag', flag: 'mine.webs_burned' }]);
    // Ritus: jede Figur mit dem geweihten Öl, nachts
    const rite = a('ruin.bones')!;
    expect(rite.ways).toEqual([{ requires: [{ hasItem: 'sacred_oil' }, { hour: [20, 5] }], label: '[Geweihtes Öl]' }]);
    expect(rite.effects).toEqual(expect.arrayContaining([{ type: 'setFlag', flag: 'undead.rite_done' }, { type: 'resolveGroup', encounter: 'enc.ruin_night', how: 'rite' }]));
    for (const sp of SPECIALS) if (sp.action) for (const w of sp.action.ways) expect(w.label, sp.id).toMatch(/^\[.+\]$/);
  });

  it('Schlösser (§5.4), Fallen (§5.5) und Verstecke (§5.6)', () => {
    const portal = PORTALS.find((p) => p.id === 'portal.mine')!;
    expect(portal.lock).toEqual({ key: 'mine_key', breakKraft: 4 });
    expect(SPECIAL_MAP['mine.cage'].lock).toEqual({ key: 'cage_key', breakKraft: 5 });
    expect(SPECIAL_MAP['mine.cage'].effects).toContainEqual({ type: 'setFlag', flag: 'till.freed' });
    expect(CHEST_MAP['chest.mine_warren'].lock).toEqual({ breakKraft: 3 });
    expect(CHEST_MAP['chest.mine_vault'].lock).toEqual({ breakKraft: 5, tinker: true });
    expect(Object.fromEntries(TRAPS.map((t) => [t.id, t.damage]))).toEqual({ 'trap.mine_darts': 4, 'trap.mine_bell': 0, 'trap.mine_rockfall': 6, 'trap.mine_pit': 5 });
    expect(TRAPS.find((t) => t.id === 'trap.mine_bell')!.onTrigger).toEqual([{ type: 'alertEncounter', encounter: 'enc.mine_guards' }]);
    const hidden = PICKUPS.filter((p) => p.hidden).map((p) => p.id).sort();
    expect(hidden).toEqual(['pk.mine_spider_hidden', 'pk.mine_spider_hidden_coins']);
    // Truheninhalte und Händler verweisen nur auf existierende Gegenstände (keine Schriftrollen mehr im Handel)
    for (const c of CHESTS) for (const it of c.contents) expect(ITEM_MAP[it.id], `${c.id}: ${it.id}`).toBeDefined();
  });
});

describe('Helden & Gefahren: Quests, Dialoge, Händler, Marker', () => {
  it('Quests laut SPEC_WELT §6: Stufen, Ziele, Enden, Belohnungen', () => {
    const obj = (q: string, st: string) => QUEST_MAP[q].stages.find((s) => s.id === st)!.objectives[0];
    expect(QUEST_MAP.q_wolves.giver).toBe('ida');
    expect(QUEST_MAP.q_goblins.giver).toBe('rhogar');
    expect(QUEST_MAP.q_prisoner.giver).toBe('oswin');
    expect(QUEST_MAP.q_undead.giver).toBe('elinor');
    expect(obj('q_wolves', 'find_den')).toMatchObject({ type: 'location', location: 'loc.wolfden' });
    expect(obj('q_wolves', 'deal')).toMatchObject({ type: 'encounter', encounter: 'enc.wolves_den' });
    expect(obj('q_goblins', 'camp')).toMatchObject({ type: 'item', item: 'goblin_orders', count: 1 });
    expect(obj('q_goblins', 'mine')).toMatchObject({ type: 'encounter', encounter: 'enc.mine_boss' });
    expect(obj('q_prisoner', 'free')).toMatchObject({ type: 'flag', flag: 'till.freed' });
    expect(obj('q_undead', 'slay')).toMatchObject({ type: 'location', location: 'loc.ruin' });
    expect(obj('q_undead', 'rite')).toMatchObject({ type: 'flag', flag: 'undead.rite_done' });
    const r = (q: string, e: string) => QUEST_MAP[q].endings[e]?.reward;
    expect(r('q_wolves', 'driven')).toEqual({ gold: 40, xp: 200 });
    expect(r('q_wolves', 'calmed')).toEqual({ gold: 30, xp: 250, items: [{ id: 'honey_cake', qty: 3 }] });
    expect(r('q_goblins', 'parley')).toEqual({ gold: 80, xp: 450 });
    expect(r('q_goblins', 'paid')).toEqual({ gold: 60, xp: 400 });
    expect(r('q_prisoner', 'default')).toEqual({ gold: 50, xp: 150, flags: ['oswin.grateful'] });
    expect(r('q_undead', 'default')).toEqual({ gold: 30, xp: 250, items: [{ id: 'amulet_dawn', qty: 1 }] });
    for (const q of NEW_QUESTS) for (const end of Object.values(QUEST_MAP[q].endings)) expect(end.status, q).toBe('completed');
    // Tagebuch deutet die friedlichen Wege an; die Gruft wird zur Flucht
    const journal = (q: string, st: string) => QUEST_MAP[q].stages.find((s) => s.id === st)!.journal;
    expect(journal('q_wolves', 'deal')).toMatch(/verscheuchen[\s\S]*besänftigen[\s\S]*Fleischköder/);
    expect(journal('q_goblins', 'camp')).toMatch(/schleichen|ablenken|verscheuchen/);
    expect(journal('q_goblins', 'mine')).toMatch(/Angst, Gold oder Ehre/);
    expect(journal('q_undead', 'rite')).toMatch(/Licht, Weihwasser/);
    expect(journal('q_ruin', 'decide')).toMatch(/geflohen/);
    // keine Spur vom Töten
    const all = JSON.stringify(QUESTS);
    expect(all).not.toMatch(/erschlag|Bezwinge|Töte das|Kampf gegen/);
  });

  it('jede neue Quest wird im Dialog ihres Gebers gestartet und dort abgeschlossen', () => {
    const where = (pred: (e: Effect) => boolean) => [...new Set(ALL_EFFECTS.filter(({ e }) => pred(e)).map(({ d }) => d.npc))];
    for (const q of NEW_QUESTS) {
      expect(where((e) => e.type === 'startQuest' && e.quest === q), q).toContain(QUEST_MAP[q].giver);
      for (const end of Object.keys(QUEST_MAP[q].endings)) {
        expect(where((e) => e.type === 'completeQuest' && e.quest === q && (e.ending ?? 'default') === end), `${q}/${end}`).toContain(QUEST_MAP[q].giver);
      }
    }
  });

  it('Krummzahn: alle Wege laut §6, keine Misserfolge, Rückzug in jedem Knoten', () => {
    const d = DIALOG_MAP['dlg.krummzahn'];
    expect(d.npc).toBe('krummzahn');
    expect(NPC_MAP[d.npc]).toBeUndefined();
    expect(JSON.stringify(d)).not.toContain('{npc}');
    for (const [nodeId, node] of Object.entries(d.nodes)) {
      expect(node.options.some((o) => o.text === '(Langsam zurückweichen)' || (!o.goto && !o.conditions && !o.requires)), nodeId).toBe(true);
      for (const o of node.options) for (const e of o.effects ?? []) expect(['alertEncounter', 'damage']).not.toContain(e.type);
    }
    const reqs = Object.values(d.nodes).flatMap((n) => n.options.flatMap((o) => (o.requires ?? []).map((r) => JSON.stringify(r.cond))));
    for (const c of [{ talent: 'einschuechtern' }, { talent: 'ueberreden' }, { talent: 'taeuschen' }, { gold: 30 }, { gold: 60 }, { stat: 'kraft', min: 5 }, { class: 'bard' }, { race: ['orc', 'dragonborn'] }]) {
      expect(reqs, JSON.stringify(c)).toContain(JSON.stringify(c));
    }
    // Jeder friedliche Ausgang: Gruppe per Unterhandlung gelöst, Käfigschlüssel, Flag
    // Sieben Wege: Einschüchtern, Täuschen, Überreden + 30 Gold, 60 Gold, Kraft 5, Barde, Ork/Drachengeborene
    const wins = [...new Set(Object.values(d.nodes).flatMap((n) => n.options.filter((o) => (o.effects ?? []).some((e) => e.type === 'resolveGroup'))))];
    expect(wins.length).toBe(7);
    for (const o of wins) {
      expect(o.effects).toContainEqual({ type: 'resolveGroup', encounter: 'enc.mine_boss', how: 'parley' });
      expect(o.effects).toContainEqual({ type: 'giveItem', item: 'cage_key' });
      expect((o.effects ?? []).some((e) => e.type === 'setFlag' && (e.flag === 'goblins.parley_fled' || e.flag === 'goblins.parley_paid'))).toBe(true);
    }
  });

  it('Händler: Weihwasser, Funkenpulver, Rauchkugel, Fackel, Fleischköder; keine Schriftrollen; Modifikatoren', () => {
    const stock = (m: string) => MERCHANT_MAP[m].stock.map((s) => s.item);
    expect(stock('merchant.herbalist')).toContain('holy_water');
    expect(stock('merchant.general')).toEqual(expect.arrayContaining(['spark_powder', 'smoke_ball', 'torch', 'thieves_tools']));
    expect(stock('merchant.farm')).toContain('bait_meat');
    expect(stock('merchant.tavern')).toContain('bait_meat');
    for (const m of MERCHANTS) {
      for (const s of m.stock) {
        expect(ITEM_MAP[s.item], `${m.id}: ${s.item}`).toBeDefined();
        expect(s.item.startsWith('scroll_'), `${m.id}: ${s.item}`).toBe(false);
      }
    }
    const mods = (m: string) => Object.fromEntries((MERCHANT_MAP[m].flagModifiers ?? []).map((f) => [f.flag, f.markup]));
    expect(mods('merchant.general')).toEqual({ 'oswin.haggled': 0.9, 'oswin.grateful': 0.85 });
    expect(mods('merchant.smith')['bg.soldier']).toBe(0.9);
    expect(mods('merchant.farm')['bg.folk_hero']).toBe(0.9);
  });

  it('Questmarker für jede Stufe; Ziele und Varianten gültig', () => {
    const problems: string[] = [];
    for (const q of QUESTS) {
      for (const st of q.stages) {
        const key = `${q.id}.${st.id}`;
        const m = QUEST_MARKERS[key];
        if (!m) {
          problems.push(`${key}: kein Marker`);
          continue;
        }
        for (const v of [m, ...(m.variants ?? [])]) {
          if (!v.npc && !v.location && !v.pos) problems.push(`${key}: Marker ohne Ziel`);
          if (v.npc && !NPC_MAP[v.npc]) problems.push(`${key}: unbekannter NPC ${v.npc}`);
          if (v.location && !LOCATION_IDS.has(v.location)) problems.push(`${key}: unbekannter Ort ${v.location}`);
          if (!v.label?.trim()) problems.push(`${key}: ohne Beschriftung`);
        }
        for (const v of m.variants ?? []) {
          if (!v.when.length) problems.push(`${key}: Variante ohne Bedingung`);
          for (const c of v.when) walk(c, (x) => {
            if ('visited' in x || 'notVisited' in x) {
              const k = 'visited' in x ? x.visited : x.notVisited;
              const d = DIALOGS.find((dd) => k.startsWith(`${dd.id}.`));
              if (!d || !d.nodes[k.slice(d.id.length + 1)]) problems.push(`${key}: Besuchsschlüssel ${k} ungültig`);
            }
            if ('hasItem' in x && !ITEM_MAP[x.hasItem]) problems.push(`${key}: Gegenstand ${x.hasItem}`);
            if ('notItem' in x && !ITEM_MAP[x.notItem]) problems.push(`${key}: Gegenstand ${x.notItem}`);
          });
        }
      }
    }
    for (const key of Object.keys(QUEST_MARKERS)) {
      const [q, st] = key.split('.');
      if (!QUEST_MAP[q]?.stages.some((s) => s.id === st)) problems.push(`Marker ${key}: Quest/Stufe unbekannt`);
    }
    expect(problems).toEqual([]);
  });
});

// ───────────────────────────── Durchspielen ─────────────────────────────

describe('Helden & Gefahren: Durchspielen mit verschiedenen Figuren', () => {
  const log = { notes: [] as string[], xp: 0, alerts: [] as string[], groups: [] as string[] };
  const svc: DialogServices = {
    openTrade: () => {},
    service: () => {},
    notify: (t) => log.notes.push(t),
    sound: () => {},
    questEvents: () => {},
    itemsGained: () => {},
    xpGained: (n) => {
      log.xp += n;
    },
    groupResolved: (id, how) => log.groups.push(`${id}:${how}`),
    alertEncounter: (id) => log.alerts.push(id),
  };

  interface Who {
    race: RaceId;
    cls: ClassId;
    background: string;
    bonusTalent?: TalentId;
  }
  /** Barde (Halbelf, Unterhalter) */
  const BARD: Who = { race: 'half_elf', cls: 'bard', background: 'entertainer' };
  /** Kämpfer (Ork, Soldat) – Kraft 4 */
  const ORC_FIGHTER: Who = { race: 'orc', cls: 'fighter', background: 'soldier' };
  /** Magier (Hochelf, Gelehrter) – Kraft 1, kaum soziale Talente */
  const ELF_WIZARD: Who = { race: 'high_elf', cls: 'wizard', background: 'sage' };
  /** Schurke (Halbling, Krimineller) – Diebeswerkzeug im Gepäck */
  const HALFLING_ROGUE: Who = { race: 'halfling', cls: 'rogue', background: 'criminal' };
  /** Kleriker (Zwerg, Akolyth) */
  const DWARF_CLERIC: Who = { race: 'dwarf', cls: 'cleric', background: 'acolyte' };
  /** Waldläufer (Waldelf, Volksheld) */
  const ELF_RANGER: Who = { race: 'wood_elf', cls: 'ranger', background: 'folk_hero' };

  const game = (who: Who): GameState => {
    log.notes.length = 0;
    log.alerts.length = 0;
    log.groups.length = 0;
    log.xp = 0;
    const s = createNewGame({
      name: 'Alrik',
      appearance: defaultAppearance(who.race, 'm'),
      outfitId: 'traveler',
      id: 't',
      now: '2026-01-01T00:00:00.000Z',
      hero: { classId: who.cls, background: who.background, ...(who.bonusTalent ? { bonusTalent: who.bonusTalent } : {}) },
    });
    s.inventory.gold = 200;
    s.world.minute = 12 * 60;
    return s;
  };

  const texts = (v: DialogView) => v.options.map((o) => `${o.enabled ? '' : '[x] '}${o.tag ? `[${o.tag.label}] ` : ''}${o.text}`);
  const opt = (v: DialogView, part: string) => v.options.find((x) => x.text.includes(part));
  const has = (v: DialogView, part: string) => !!opt(v, part);
  const talk = (s: GameState, npc: string): DialogView => (atWork(npc), startDialog(s, npc.startsWith('dlg.') ? npc : `dlg.${npc}`, svc));
  const pick = (s: GameState, v: DialogView, part: string): DialogView => {
    const o = v.options.find((x) => x.enabled && x.text.includes(part));
    if (!o) throw new Error(`Option „${part}“ fehlt/gesperrt in ${v.dialogId}.${v.nodeId}: ${JSON.stringify(texts(v))}`);
    return chooseOption(s, v, o.index, svc);
  };
  const say = (s: GameState, npc: string, ...parts: string[]): DialogView => {
    let v = talk(s, npc);
    for (const p of parts) v = pick(s, v, p);
    return v;
  };
  const stage = (s: GameState, q: string) => `${s.quests[q]?.status ?? 'notStarted'}:${s.quests[q]?.stage ?? ''}`;
  const give = (s: GameState, item: string, qty = 1) => addItem(s.inventory, item, qty, Infinity, { force: true });
  const visit = (s: GameState, loc: string) => {
    s.world.flags[loc] = true;
    updateQuests(s);
  };
  const atHour = (s: GameState, h: number) => {
    s.world.minute = h * 60;
  };
  /** Welt-Aktion an einem Sonderobjekt (wie im Spiel: completeWorldAction + applyEffects) */
  const act = (s: GameState, special: string, wayIndex?: number) => {
    const def = SPECIAL_MAP[special].action!;
    const r = completeWorldAction(s, def, wayIndex);
    if (r.ok) applyEffects(s, r.effects, svc);
    return r;
  };
  /** Gruppe in der Welt gelöst (A meldet → resolveGroup → onResolve + Art der Lösung) */
  const resolve = (s: GameState, id: string, how: ResolveHow) => {
    const r = resolveGroup(s, id, how);
    expect(r.ok, `${id}: ${!r.ok ? r.reason : ''}`).toBe(true);
    if (r.ok) applyEffects(s, [...r.effects, ...groupOutcomeEffects(id, how)], svc);
  };
  const marker = (s: GameState, q: string) => resolveQuestMarker(q, s.quests[q].stage, (cs) => evalAll(s, cs));
  const xp = (s: GameState) => s.character.hero.xp;

  // ── Heulen am Waldrand ──

  it('q_wolves „calmed“ – Waldläuferin: Köder von Ida, [Tierkunde] bei den Schafen, Spuren lesen, Rudel beruhigen', () => {
    const s = game(ELF_RANGER);
    say(s, 'ida', 'Wie steht es um deinen Hof', 'Ich kümmere mich um die Wölfe');
    expect(stage(s, 'q_wolves')).toBe('active:find_den');
    expect(ownedCount(s.inventory, 'bait_meat')).toBe(2);
    expect(marker(s, 'q_wolves')).toMatchObject({ pos: [-76, 132] });
    const v = talk(s, 'ida');
    const w = pick(s, v, 'Wegen der Wölfe');
    expect(opt(w, 'Schafe beruhigen')).toMatchObject({ enabled: true, tag: { label: 'Tierkunde', kind: 'talent' } });
    const before = xp(s);
    pick(s, w, 'Schafe beruhigen');
    expect(s.world.flags['wolves.tracked']).toBe(true);
    expect(xp(s) - before).toBe(15);
    expect(marker(s, 'q_wolves')).toMatchObject({ location: 'loc.wolfden' });
    // Spuren am Zaun: Fährtenlesen genügt (Erfolg ist sicher)
    expect(act(s, 'chk.farm_tracks').ok).toBe(true);
    visit(s, 'loc.wolfden');
    expect(stage(s, 'q_wolves')).toBe('active:deal');
    // Wolfsbau beobachten: Hinweise, wiederholbar
    expect(act(s, 'chk.wolves_drive').ok).toBe(true);
    expect(act(s, 'chk.wolves_drive').ok).toBe(true);
    // Köder vor den Bau → beruhigt (A meldet 'calm')
    resolve(s, 'enc.wolves_den', 'calm');
    expect(s.world.encounters['enc.wolves_den']).toMatchObject({ done: true, outcome: 'calm' });
    expect(s.world.flags['wolves.calmed']).toBe(true);
    expect(stage(s, 'q_wolves')).toBe('active:return');
    expect(has(talk(s, 'ida'), 'vertrieben, nicht getötet')).toBe(false);
    const gold = s.inventory.gold;
    const before2 = xp(s);
    say(s, 'ida', 'satt und friedlich');
    expect(s.quests.q_wolves.ending).toBe('calmed');
    expect(s.inventory.gold).toBe(gold + 30);
    expect(ownedCount(s.inventory, 'honey_cake')).toBe(3);
    expect(xp(s) - before2).toBe(250);
    expect(groupActive(s, ENCOUNTER_MAP['enc.wolves_den'])).toBe(false);
  });

  it('q_wolves „driven“ – Ork-Kämpfer ohne Tierkunde: Vaters Geschichte statt Spurenlesen, Kampfschrei am Bau', () => {
    const s = game(ORC_FIGHTER);
    say(s, 'ida', 'Wie steht es um deinen Hof', 'Ich kümmere mich um die Wölfe');
    const w = say(s, 'ida', 'Wegen der Wölfe');
    expect(opt(w, 'Schafe beruhigen')).toMatchObject({ enabled: false, reason: 'Benötigt Talent: Tierkunde' });
    // Spurenlesen geht nicht – der Text sagt, was sonst hilft
    const r = act(s, 'chk.farm_tracks');
    expect(r.ok).toBe(false);
    expect(worldAction(s, SPECIAL_MAP['chk.farm_tracks'].action!).blockedText).toMatch(/Ida/);
    pick(s, w, 'Was hat dein Vater');
    expect(s.world.flags['wolves.tracked']).toBe(true);
    visit(s, 'loc.wolfden');
    resolve(s, 'enc.wolves_den', 'scare');
    expect(s.world.flags['wolves.driven_off']).toBe(true);
    const gold = s.inventory.gold;
    say(s, 'ida', 'vertrieben, nicht getötet');
    expect(s.quests.q_wolves.ending).toBe('driven');
    expect(s.inventory.gold).toBe(gold + 40);
  });

  it('q_wolves: Rudel ohne Questbeginn gelöst, und ohne Art-Flag (Rückfall) – Ida glaubt der Erzählung', () => {
    const s = game(ELF_WIZARD);
    visit(s, 'loc.wolfden');
    const r = resolveGroup(s, 'enc.wolves_den', 'scare');
    expect(r.ok).toBe(true);
    // (Integration vergessen: keine groupOutcomeEffects) → Quest annehmen kaskadiert bis zum Bericht
    say(s, 'ida', 'Wie steht es um deinen Hof', 'Ich kümmere mich um die Wölfe');
    expect(stage(s, 'q_wolves')).toBe('active:return');
    say(s, 'ida', 'Lärm und Feuer');
    expect(s.quests.q_wolves.ending).toBe('driven');
  });

  // ── Krummzahn-Bande & Verschollen im Stollen ──

  it('q_goblins „parley“ + q_prisoner – Halbling-Schurke: Pip statt Spurenlesen, Dietrich am Tor, [Täuschen] bei Krummzahn', () => {
    const s = game(HALFLING_ROGUE);
    expect(ownedCount(s.inventory, 'thieves_tools')).toBeGreaterThanOrEqual(1);
    say(s, 'rhogar', 'Gibt es Ärger', 'Ich kümmere mich um die Bande');
    say(s, 'oswin', 'wie geht es dir selbst', 'Ich suche nach ihm');
    expect(stage(s, 'q_goblins')).toBe('active:find_camp');
    // Karren: weder Fährtenlesen noch Spürsinn
    expect(act(s, 'chk.cart_tracks').ok).toBe(false);
    // Pip: kein Überreden, aber ein Apfel (den er selbst verschenkt)
    say(s, 'pip', 'Was machst du den ganzen Tag', 'Bekommen die drei auch Äpfel');
    const roads = say(s, 'pip', 'Was hört man so');
    expect(opt(roads, 'Was hast du wirklich gehört')).toMatchObject({ enabled: false, tag: { label: 'Überreden' } });
    pick(s, roads, 'ein Apfel für deine Pferde');
    expect(s.world.flags['goblins.tracked']).toBe(true);
    expect(marker(s, 'q_goblins')).toMatchObject({ location: 'loc.goblin_camp' });
    visit(s, 'loc.goblin_camp');
    // Befehl aus der Lagerkiste (geschlichen)
    give(s, 'goblin_orders');
    updateQuests(s);
    expect(stage(s, 'q_goblins')).toBe('active:mine');
    // Gittertor: Schlösser knacken + Diebeswerkzeug
    const portal = PORTALS.find((p) => p.id === 'portal.mine')!;
    const ways = lockOptions(s, portal.lock!).ways;
    expect(ways.find((w) => w.id === 'pick')?.open).toBe(true);
    expect(ways.find((w) => w.id === 'break')?.open).toBe(false);
    expect(openLock(s, 'portal.mine', portal.lock!, 'pick').ok).toBe(true);
    // Till im Käfig
    const t = talk(s, 'till_captive');
    expect(s.world.flags['till.found']).toBe(true);
    expect(has(t, 'Das Schloss? Gib mir einen Augenblick')).toBe(true);
    expect(stage(s, 'q_prisoner')).toBe('active:free');
    // Krummzahn: Täuschen
    const k = talk(s, 'krummzahn');
    expect(opt(k, 'Armee des Grafen')).toMatchObject({ enabled: true, tag: { label: 'Täuschen' } });
    expect(opt(k, 'Pack deine Bande')).toMatchObject({ enabled: false, reason: 'Benötigt Talent: Einschüchtern' });
    const before = xp(s);
    pick(s, k, 'Armee des Grafen');
    expect(s.world.encounters['enc.mine_boss']).toMatchObject({ done: true, outcome: 'parley' });
    expect(xp(s) - before).toBe(150);
    expect(s.world.flags['goblins.parley_fled']).toBe(true);
    expect(ownedCount(s.inventory, 'cage_key')).toBe(1);
    for (const id of ['enc.goblin_camp', 'enc.mine_guards', 'enc.mine_warren', 'enc.mine_boss']) expect(groupActive(s, ENCOUNTER_MAP[id]), id).toBe(false);
    expect(stage(s, 'q_goblins')).toBe('active:report');
    // Käfig mit dem Schlüssel
    const cage = SPECIAL_MAP['mine.cage'];
    expect(openLock(s, 'mine.cage', cage.lock!, 'key').ok).toBe(true);
    applyEffects(s, cage.effects ?? [], svc);
    expect(stage(s, 'q_prisoner')).toBe('active:return');
    // Berichte
    const g0 = s.inventory.gold;
    say(s, 'rhogar', 'über die Berge abgezogen');
    expect(s.quests.q_goblins.ending).toBe('parley');
    expect(s.inventory.gold).toBe(g0 + 80);
    say(s, 'oswin', 'Till ist frei');
    expect(s.quests.q_prisoner.status).toBe('completed');
    expect(effectiveMarkup(s, 'merchant.general')).toBeCloseTo(1.25 * 0.85, 5);
  });

  it('q_goblins „paid“ – Hochelf-Magier ohne soziale Talente: Münze für Thorgrim, Pfand für den Schlüssel, 60 Gold Tribut', () => {
    const s = game(ELF_WIZARD);
    say(s, 'rhogar', 'Gibt es Ärger', 'Ich kümmere mich um die Bande');
    visit(s, 'loc.goblin_camp');
    give(s, 'goblin_orders');
    updateQuests(s);
    // Thorgrim: Geschichte (Gelehrter) öffnet die Lore; Schlüssel nur gegen Pfand (weder Freund noch Soldat)
    const m = say(s, 'thorgrim', 'alten Silberstollen');
    expect(opt(m, 'Wer hat den Stollen ursprünglich gegraben')).toMatchObject({ enabled: true, tag: { label: 'Geschichte / Steinkunde' } });
    expect(opt(m, 'Ich bringe die Goblins aus dem Stollen')).toMatchObject({ enabled: false, reason: 'Benötigt Talent: Überreden' });
    pick(s, m, 'zwanzig Gold als Pfand');
    expect(ownedCount(s.inventory, 'mine_key')).toBe(1);
    expect(s.inventory.gold).toBe(180);
    // Krummzahn: nur Gold oder Rückzug
    const k = talk(s, 'krummzahn');
    const enabled = k.options.filter((o) => o.enabled).map((o) => o.text);
    expect(enabled).toContain('(Langsam zurückweichen)');
    expect(enabled.some((t) => t.includes('Sechzig Gold'))).toBe(true);
    for (const p of ['Pack deine Bande', 'Armee des Grafen', 'Dreißig Gold', 'Armdrücken', 'Spottlied', 'Willst du das wirklich']) {
      expect(opt(k, p)?.enabled, p).toBe(false);
      expect(opt(k, p)?.reason, p).toMatch(/^Benötigt/);
    }
    // Rückzug und Rückkehr: Krummzahn erinnert sich
    chooseOption(s, k, k.options.find((o) => o.text === '(Langsam zurückweichen)')!.index, svc);
    expect(talk(s, 'krummzahn').nodeId).toBe('again');
    say(s, 'krummzahn', 'Sechzig Gold');
    expect(s.inventory.gold).toBe(120);
    expect(s.world.flags['goblins.parley_paid']).toBe(true);
    say(s, 'rhogar', 'bezahlt');
    expect(s.quests.q_goblins.ending).toBe('paid');
    expect(s.inventory.gold).toBe(180);
  });

  it('Krummzahn: Spottlied (Barde), Einschüchtern und Respekt (Ork), Armdrücken mit Kraft 5, Überreden mit 30 Gold', () => {
    const cases: [Who, string[], string, Partial<Record<'kraft', number>>?][] = [
      [BARD, ['Spottlied', 'zweite Strophe'], 'goblins.parley_fled'],
      [ORC_FIGHTER, ['Pack deine Bande'], 'goblins.parley_fled'],
      [ORC_FIGHTER, ['Willst du das wirklich', 'Dann geh'], 'goblins.parley_fled'],
      [{ race: 'dragonborn', cls: 'fighter', background: 'soldier' }, ['Armdrücken', 'Ellbogen'], 'goblins.parley_fled', { kraft: 1 }],
      [BARD, ['Dreißig Gold'], 'goblins.parley_paid'],
    ];
    for (const [who, steps, flag, ups] of cases) {
      const s = game(who);
      if (ups) s.character.hero.statUps = ups;
      const v = say(s, 'krummzahn', ...steps);
      expect(s.world.flags[flag], `${who.cls}: ${steps.join(' → ')}`).toBe(true);
      expect(s.world.encounters['enc.mine_boss']?.done).toBe(true);
      expect(ownedCount(s.inventory, 'cage_key')).toBe(1);
      expect(v.options.some((o) => o.text.startsWith('(Sie '))).toBe(true);
    }
    // Etiketten: Klasse, Volk, Wert
    const k = talk(game(BARD), 'krummzahn');
    expect(opt(k, 'Spottlied')?.tag).toEqual({ label: 'Barde', kind: 'class' });
    expect(opt(k, 'Armdrücken')?.tag).toEqual({ label: 'Kraft 5', kind: 'stat' });
    expect(opt(k, 'Willst du das wirklich')?.tag?.kind).toBe('race');
  });

  it('Gefangener ohne Schlüssel: Kraft 5 bricht den Käfig auf; Diebeswerkzeug ohne Talent hilft nicht', () => {
    const s = game({ race: 'dragonborn', cls: 'fighter', background: 'soldier' });
    const cage = SPECIAL_MAP['mine.cage'];
    expect(lockOptions(s, cage.lock!).open).toBe(false);
    give(s, 'thieves_tools');
    expect(lockOptions(s, cage.lock!).ways.find((w) => w.id === 'pick')?.reason).toBe('Benötigt Talent: Schlösser knacken');
    s.character.hero.statUps = { kraft: 1 };
    expect(openLock(s, 'mine.cage', cage.lock!, 'break').ok).toBe(true);
    applyEffects(s, cage.effects ?? [], svc);
    expect(s.world.flags['till.freed']).toBe(true);
    // Oswin schließt die Quest direkt ab, wenn Till schon frei ist
    say(s, 'oswin', 'aus dem alten Silberstollen befreit');
    expect(s.quests.q_prisoner.status).toBe('completed');
  });

  // ── Ruhelose Gebeine ──

  it('q_undead – Zwerg-Kleriker: Angebot mit [Glaube], Öl und Weihwasser, Ritus nur nachts, alle Toten ruhen', () => {
    const s = game(DWARF_CLERIC);
    for (const f of ['loc.ruin', 'ruin.amulet_taken']) s.world.flags[f] = true;
    expect(groupActive(s, ENCOUNTER_MAP['enc.crypt_guardians'])).toBe(true);
    const v = say(s, 'elinor', 'wieder Ruhe eingekehrt');
    expect(opt(v, 'Die Toten verdienen ihren Frieden')?.tag).toEqual({ label: 'Glaube', kind: 'talent' });
    const water = ownedCount(s.inventory, 'holy_water');
    pick(s, v, 'Die Toten verdienen ihren Frieden');
    expect(stage(s, 'q_undead')).toBe('active:rite');
    expect(ownedCount(s.inventory, 'sacred_oil')).toBe(1);
    expect(ownedCount(s.inventory, 'holy_water')).toBe(water + 1);
    // Tagsüber: der Ritus wartet auf die Nacht
    atHour(s, 14);
    expect(act(s, 'ruin.bones').ok).toBe(false);
    atHour(s, 22);
    expect(groupActive(s, ENCOUNTER_MAP['enc.ruin_night'])).toBe(true);
    const before = xp(s);
    expect(act(s, 'ruin.bones').ok).toBe(true);
    expect(xp(s) - before).toBe(150);
    expect(s.world.encounters['enc.ruin_night']).toMatchObject({ done: true, outcome: 'rite' });
    expect(s.world.flags['undead.rite_done'] && s.world.flags['undead.ruin_cleared']).toBe(true);
    expect(ownedCount(s.inventory, 'sacred_oil')).toBe(0);
    expect(groupActive(s, ENCOUNTER_MAP['enc.ruin_night'])).toBe(false);
    expect(groupActive(s, ENCOUNTER_MAP['enc.crypt_guardians'])).toBe(false);
    expect(stage(s, 'q_undead')).toBe('active:return');
    say(s, 'elinor', 'Der Ritus ist vollzogen');
    expect(s.quests.q_undead.status).toBe('completed');
    expect(ownedCount(s.inventory, 'amulet_dawn')).toBe(1);
  });

  it('q_undead – Magier ohne Glauben: normale Annahme, Riten über die Chronik, Ritus gelingt jeder Figur', () => {
    const s = game(ELF_WIZARD);
    for (const f of ['loc.ruin', 'ruin.amulet_taken']) s.world.flags[f] = true;
    const v = say(s, 'elinor', 'wieder Ruhe eingekehrt');
    expect(has(v, 'Die Toten verdienen ihren Frieden')).toBe(false);
    pick(s, v, 'Ich bringe sie zur Ruhe');
    // Bestattungsriten: Geschichte (Gelehrter) genügt; ohne Talent führt die Chronik dorthin
    const lore = say(s, 'elinor', 'Wer war Valdrun?');
    expect(opt(lore, 'Man salbte Valdruns Getreue')).toMatchObject({ enabled: true, tag: { label: 'Glaube / Geschichte' } });
    const plain = say(game(ORC_FIGHTER), 'elinor', 'Wer war Valdrun?', 'Wie wurden Valdruns Getreue bestattet', 'Sanfter');
    expect(plain.nodeId).toBe('valdrun_rites');
    atHour(s, 23);
    expect(act(s, 'ruin.bones').ok).toBe(true);
    say(s, 'elinor', 'Der Ritus ist vollzogen');
    expect(s.quests.q_undead.status).toBe('completed');
  });

  it('Elinors letztes Geheimnis: [Menschenkenntnis], [Kleriker] oder wer Valdruns Münzen kennt', () => {
    const path = ['Wer war Valdrun?', 'Was fiel denn aus den Sternen', 'Du weißt mehr', 'Was hat er gesagt'];
    const bard = game(BARD);
    pick(bard, say(bard, 'elinor', ...path), 'Da ist noch etwas');
    expect(bard.world.flags['lore.valdrun_guardians']).toBe(true);
    const orc = game(ORC_FIGHTER);
    expect(has(say(orc, 'elinor', ...path), 'Silbermünzen tragen einen Eid')).toBe(false);
    // Berthold erzählt gegen eine Runde von Vex' Münzen
    say(orc, 'berthold', 'Was gibt es Neues', 'Weißt du noch mehr', 'Weißt du noch mehr', 'Ich geb eine Runde aus');
    expect(orc.world.flags['rumor.vex_coins']).toBe(true);
    pick(orc, say(orc, 'elinor', ...path), 'Silbermünzen tragen einen Eid');
    expect(orc.world.flags['lore.valdrun_guardians']).toBe(true);
  });

  // ── Stollen: Welt-Aktionen, Schlösser ──

  it('Stollen: Netze (Fackel, Tiefling, Funken), Felsbrocken (Kraft 4, Steinkunde, Thorgrims Rat), Mauer, Balken, Truhen', () => {
    const wizard = game(ELF_WIZARD);
    expect(act(wizard, 'mine.webs').ok).toBe(false);
    give(wizard, 'torch');
    expect(act(wizard, 'mine.webs').ok).toBe(true);
    expect(wizard.world.flags['mine.webs_burned']).toBe(true);
    expect(worldAction(wizard, SPECIAL_MAP['mine.webs'].action!).visible).toBe(false);
    const tief = game({ race: 'tiefling', cls: 'bard', background: 'entertainer' });
    expect(worldAction(tief, SPECIAL_MAP['mine.webs'].action!).ways.find((w) => w.label === '[Tiefling]')?.open).toBe(true);
    const dragon = game({ race: 'dragonborn', cls: 'cleric', background: 'acolyte' });
    expect(worldAction(dragon, SPECIAL_MAP['mine.webs'].action!).ways[0].open).toBe(true);
    // Felsbrocken: Magier hat weder Kraft 4 noch Steinkunde – aber Thorgrims Rat
    expect(act(wizard, 'chk.mine_boulder').ok).toBe(false);
    give(wizard, 'old_coin');
    say(wizard, 'thorgrim', 'alten Silberstollen', 'Prägung auf dieser alten Silbermünze', 'zugemauerte Schatzkammer');
    expect(act(wizard, 'chk.mine_boulder').ok).toBe(true);
    expect(wizard.world.flags['mine.boulder_moved']).toBe(true);
    // Mauer: Geschichte (Gelehrter)
    expect(act(wizard, 'chk.mine_loose_stones').ok).toBe(true);
    expect(wizard.world.flags['mine.vault_found']).toBe(true);
    // Balken: Geschick 3 fehlt (Magier 2) – Abkürzung bleibt zu; Halbling-Schurke schafft es
    expect(act(wizard, 'chk.mine_beam').ok).toBe(false);
    const rogue = game(HALFLING_ROGUE);
    expect(act(rogue, 'chk.mine_beam').ok).toBe(true);
    expect(act(rogue, 'chk.mine_beam').ok).toBe(true);
    // Zwerg: Steinkunde am Brocken, Kraft 3 an der Goblintruhe
    const dwarf = game(DWARF_CLERIC);
    expect(act(dwarf, 'chk.mine_boulder', 1).ok).toBe(true);
    expect(openLock(dwarf, 'chest.mine_warren', CHEST_MAP['chest.mine_warren'].lock!, 'break').ok).toBe(true);
    // Zwergentruhe: Gnom mit Diebeswerkzeug (Tüftler) oder Kraft 5
    const gnome = game({ race: 'gnome', cls: 'wizard', background: 'sage' });
    give(gnome, 'thieves_tools');
    expect(openLock(gnome, 'chest.mine_vault', CHEST_MAP['chest.mine_vault'].lock!, 'tinker').ok).toBe(true);
  });

  // ── Bertholds Bühne, kleine Talent-Optionen ──

  it('Berthold: einmal pro Abend auftreten, Lohn nach Talent; Tagesflag wird beim Tageswechsel bzw. tagsüber frei', () => {
    const bard = game(BARD);
    atHour(bard, 20);
    say(bard, 'berthold', 'Darf ich heute Abend', 'neues Lied');
    expect(bard.inventory.gold).toBe(210);
    const again = talk(bard, 'berthold');
    expect(has(again, 'Darf ich heute Abend')).toBe(false);
    expect(pick(bard, again, 'Noch ein Lied').nodeId).toBe('stage_done');
    clearDailyFlags(bard.world.flags);
    say(bard, 'berthold', 'Darf ich heute Abend', 'Trinklied');
    expect(bard.inventory.gold).toBe(215);
    // Rückfallebene: tagsüber angesprochen → Bühne wieder frei
    atHour(bard, 10);
    talk(bard, 'berthold');
    expect(bard.world.flags['daily.berthold_show']).toBeUndefined();
    // Ohne Auftreten: nur das Mitleidsgold
    const wizard = game(ELF_WIZARD);
    atHour(wizard, 19);
    const st = say(wizard, 'berthold', 'Darf ich heute Abend');
    expect(opt(st, 'Trinklied')).toMatchObject({ enabled: false, reason: 'Benötigt Talent: Auftreten' });
    pick(wizard, st, 'so gut ich kann');
    expect(wizard.inventory.gold).toBe(201);
    // Unterhalter ohne Barde: Trinklied ja, neues Lied nein
    const ent = game({ race: 'human', cls: 'fighter', background: 'entertainer', bonusTalent: 'natur' });
    atHour(ent, 21);
    expect(opt(say(ent, 'berthold', 'Darf ich heute Abend'), 'neues Lied')).toMatchObject({ enabled: false, reason: 'Benötigt Klasse: Barde' });
  });

  it('Berthold: Zimmer handeln mit [Überreden] oder [Kraft 3] – nur einmal, halber Preis für eine Nacht', () => {
    const orc = game(ORC_FIGHTER);
    const room = say(orc, 'berthold', 'Zimmer');
    expect(opt(room, 'fensterlose Kammer')).toMatchObject({ enabled: false });
    expect(opt(room, 'Fässer in den Keller')?.tag).toEqual({ label: 'Kraft 3', kind: 'stat' });
    pick(orc, room, 'Fässer in den Keller');
    expect(orc.world.flags['berthold.room_discount']).toBe(true);
    const r2 = say(orc, 'berthold', 'Zimmer');
    pick(orc, r2, 'Abgemacht. (5 Gold)');
    expect(orc.inventory.gold).toBe(195);
    const r3 = say(orc, 'berthold', 'Zimmer');
    expect(has(r3, 'Fässer in den Keller') || has(r3, 'fensterlose Kammer')).toBe(false);
  });

  it('kleine Hürden mit Alternativen: Rosa, Tilda, Jasper, Vex, Oswin, Rhogar, Wendel, Brakka, Aldric', () => {
    // Rosa: Überreden (Barde) oder Salbei (Magier)
    const bard = game(BARD);
    say(bard, 'rosa', 'Was kochst du', 'Darf ich mal probieren');
    say(bard, 'rosa', 'Was kochst du', 'Kessel schrubben');
    expect(ownedCount(bard.inventory, 'stew')).toBe(2);
    const wiz = game(ELF_WIZARD);
    say(wiz, 'rosa', 'Was kochst du', 'Darf ich mal probieren');
    give(wiz, 'herb_sage');
    say(wiz, 'rosa', 'Was kochst du', 'Salbei');
    expect(ownedCount(wiz.inventory, 'stew')).toBe(2);
    // Tilda: Heilkunde (Kleriker) oder Ringelblumen
    const cleric = game(DWARF_CLERIC);
    say(cleric, 'tilda', 'macht dein Rücken das alles mit', 'wo es klemmt');
    expect(ownedCount(cleric.inventory, 'rations')).toBe(2);
    give(wiz, 'flower_marigold');
    say(wiz, 'tilda', 'macht dein Rücken das alles mit', 'Ringelblumen');
    expect(ownedCount(wiz.inventory, 'rations')).toBe(2);
    expect(has(talk(wiz, 'tilda'), 'macht dein Rücken das alles mit')).toBe(false);
    // Jasper: Menschenkenntnis sofort, sonst nach drei Geschichten
    say(bard, 'jasper', 'Erzähl mir eine deiner Geschichten', 'Stimmt das wirklich', 'Lass mich raten');
    expect(ownedCount(bard.inventory, 'river_pearl')).toBe(1);
    const orc = game(ORC_FIGHTER);
    const story = say(orc, 'jasper', 'Erzähl mir eine deiner Geschichten', 'Stimmt das wirklich');
    expect(has(story, 'kommt ein Fisch vor')).toBe(false);
    say(orc, 'jasper', 'noch eine Geschichte');
    say(orc, 'jasper', 'noch eine Geschichte auf Lager', 'Stimmt das wirklich', 'kommt ein Fisch vor');
    expect(ownedCount(orc.inventory, 'river_pearl')).toBe(1);
    // Vex: vier Talente, ein Weg für alle zum Motiv
    say(orc, 'vex', 'Ich habe Fragen', 'Rede – oder Rhogar');
    expect(orc.dialog.visited).toContain('dlg.vex.reveal_threat');
    expect(has(say(orc, 'vex', 'Ich habe Fragen'), 'Valdruns Tagebuch')).toBe(false);
    say(orc, 'vex', 'Woher kommst du', 'Was für ein Buch');
    say(orc, 'vex', 'Ich habe Fragen', 'Valdruns Tagebuch');
    expect(orc.dialog.visited).toContain('dlg.vex.reveal_motive');
    const rogue = game(HALFLING_ROGUE);
    expect(say(rogue, 'vex', 'doppeltes Futter').text).toMatch(/links, dann rechts/i);
    // Oswin: Täuschen (Schurke), Gnome, sonst kein Nachlass
    say(rogue, 'oswin', 'über deine Preise', 'Steuerprüfung');
    expect(effectiveMarkup(rogue, 'merchant.general')).toBeCloseTo(1.25 * 0.9, 5);
    const gnome = game({ race: 'gnome', cls: 'wizard', background: 'sage' });
    say(gnome, 'oswin', 'über deine Preise', 'Unter Gnomen');
    expect(gnome.world.flags['oswin.haggled']).toBe(true);
    say(wiz, 'oswin', 'über deine Preise', 'Einfach zu hoch');
    expect(wiz.world.flags['oswin.haggled']).toBeUndefined();
    // Rhogar: Soldat erkennt die Lanzenkerben; sonst erst, wenn der Ostweg frei ist
    const army = say(orc, 'rhogar', 'schon immer Brückenwache');
    expect(opt(army, 'Reiterlanze')?.tag).toEqual({ label: 'Soldat', kind: 'background' });
    pick(orc, army, 'Reiterlanze');
    expect(has(say(orc, 'rhogar', 'schon immer Brückenwache'), 'Krähenfurt')).toBe(false);
    // Wendel: Steinkunde (Zwerg) statt Kraft; Brakka: Kraft 4 (Ork)
    say(cleric, 'wendel', 'Mühle', 'kantet man');
    expect(cleric.inventory.gold).toBe(206);
    say(orc, 'brakka', 'Armdrücken', 'Ellbogen');
    expect(orc.world.flags['brakka.armwrestle_won']).toBe(true);
    const lost = say(wiz, 'brakka', 'Armdrücken', 'trotzdem');
    expect(lost.nodeId).toBe('armwrestle_lost');
    expect(wiz.inventory.gold).toBeGreaterThanOrEqual(190);
    // Aldric: Bonus mit Überreden oder Verzicht für alle
    for (const [who, choice, flag] of [[BARD, 'Rhogars Sold', 'aldric.bonus_granted'], [ORC_FIGHTER, 'Ich will nichts weiter', 'aldric.bonus_declined']] as const) {
      const s = game(who);
      s.quests.q_goblins = { status: 'completed', stage: 'report', journal: [], rewardGranted: true, startedDay: 1 };
      say(s, 'aldric', 'Goblinplage', choice);
      expect(s.world.flags[flag]).toBe(true);
      expect(has(talk(s, 'aldric'), 'Goblinplage')).toBe(false);
    }
  });
});
