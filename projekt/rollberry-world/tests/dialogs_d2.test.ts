import { describe, expect, it } from 'vitest';
import type { Condition, DialogDef, DialogOption, Effect, RaceId } from '../src/data/types';
import { ITEM_MAP } from '../src/data/items';
import { NPC_MAP } from '../src/data/npcs';
import { QUESTS } from '../src/data/quests';
import { dialog as rosa } from '../src/data/dialogs/rosa';
import { dialog as brakka } from '../src/data/dialogs/brakka';
import { dialog as tilda } from '../src/data/dialogs/tilda';
import { dialog as wendel } from '../src/data/dialogs/wendel';
import { dialog as pip } from '../src/data/dialogs/pip';
import { dialog as jasper } from '../src/data/dialogs/jasper';

/**
 * Strukturprüfung der Dialoge von Rosa, Brakka, Tilda, Wendel, Pip und Jasper (Inhaltsteil D2).
 * Heldensystem (docs/SPEC_WELT.md §5.2): Talent-/Wert-Optionen sind normale Optionen mit `requires` – es gibt keine
 * Proben mit Erfolgs-/Fehlschlagzweig mehr. Diese Dialoge starten weiterhin keine Quests und setzen nur eigene Flags.
 */

const DIALOGS: [string, DialogDef][] = [
  ['rosa', rosa],
  ['brakka', brakka],
  ['tilda', tilda],
  ['wendel', wendel],
  ['pip', pip],
  ['jasper', jasper],
];

const QUEST_STAGES: Record<string, string[]> = Object.fromEntries(QUESTS.map((q) => [q.id, q.stages.map((s) => s.id)]));
const QUEST_STATUSES = ['notStarted', 'active', 'completed', 'failed'];
const RACES: RaceId[] = ['human', 'high_elf', 'wood_elf', 'dwarf', 'halfling', 'gnome', 'half_elf', 'orc', 'tiefling', 'dragonborn'];
const PLACEHOLDERS = ['{player}', '{race}', '{npc}', '{gold}'];
const MAX_OPTION_LEN = 72;
/** Hinweis-Flags, die auch D2-Dialoge setzen dürfen (Wege ohne Talent, SPEC_WELT: jede Hürde hat einen Weg für alle) */
const SHARED_HINT_FLAGS = ['goblins.tracked'];

function walkCondition(c: Condition, fn: (c: Condition) => void): void {
  fn(c);
  if ('not' in c) walkCondition(c.not, fn);
  if ('any' in c) c.any.forEach((x) => walkCondition(x, fn));
  if ('all' in c) c.all.forEach((x) => walkCondition(x, fn));
}

function allConditions(d: DialogDef): Condition[] {
  const out: Condition[] = [];
  const push = (cs?: Condition[]) => cs?.forEach((c) => walkCondition(c, (x) => out.push(x)));
  d.entries.forEach((e) => push(e.when));
  for (const node of Object.values(d.nodes)) {
    if (Array.isArray(node.text)) node.text.forEach((v) => push(v.when));
    for (const o of node.options) {
      push(o.conditions);
      o.requires?.forEach((r) => walkCondition(r.cond, (x) => out.push(x)));
    }
  }
  return out;
}

function allEffects(d: DialogDef): Effect[] {
  const out: Effect[] = [];
  for (const node of Object.values(d.nodes)) {
    node.effects?.forEach((e) => out.push(e));
    node.options.forEach((o) => o.effects?.forEach((e) => out.push(e)));
  }
  return out;
}

/** Sprungziel einer Option */
function targetsOf(o: DialogOption): string[] {
  return [o.goto].filter((g): g is string => g !== undefined && g !== 'end');
}

function allTexts(d: DialogDef): string[] {
  const out: string[] = [];
  for (const node of Object.values(d.nodes)) {
    if (typeof node.text === 'string') out.push(node.text);
    else node.text.forEach((v) => out.push(v.text));
    node.options.forEach((o) => out.push(o.text));
  }
  return out;
}

/** Option beendet das Gespräch */
const isEnd = (o: DialogOption) => o.goto === undefined || o.goto === 'end';

describe.each(DIALOGS)('Dialog %s (D2)', (npcId, d) => {
  it('hat korrekte ID, NPC und Verknüpfung in npcs.ts', () => {
    expect(d.id).toBe(`dlg.${npcId}`);
    expect(d.npc).toBe(npcId);
    expect(NPC_MAP[npcId]?.dialog).toBe(d.id);
  });

  it('Einstiege verweisen auf existierende Knoten, letzter Einstieg ist bedingungslos', () => {
    expect(d.entries.length).toBeGreaterThan(0);
    for (const e of d.entries) expect(d.nodes[e.node], `Einstieg → ${e.node}`).toBeDefined();
    const last = d.entries[d.entries.length - 1];
    expect(last.when === undefined || last.when.length === 0).toBe(true);
  });

  it('alle goto-Ziele existieren', () => {
    for (const [nodeId, node] of Object.entries(d.nodes)) {
      for (const o of node.options) {
        for (const t of targetsOf(o)) expect(d.nodes[t], `${nodeId}: „${o.text}“ → ${t}`).toBeDefined();
      }
    }
  });

  it('jeder Knoten ist von einem Einstieg aus erreichbar', () => {
    const seen = new Set<string>();
    const queue = d.entries.map((e) => e.node);
    while (queue.length) {
      const id = queue.shift()!;
      if (seen.has(id)) continue;
      seen.add(id);
      for (const o of d.nodes[id]?.options ?? []) queue.push(...targetsOf(o));
    }
    const unreachable = Object.keys(d.nodes).filter((n) => !seen.has(n));
    expect(unreachable).toEqual([]);
  });

  it('jeder Knoten hat eine bedingungslose Abschieds-/Endoption', () => {
    for (const [nodeId, node] of Object.entries(d.nodes)) {
      const bye = node.options.some((o) => isEnd(o) && !o.conditions?.length && !o.requires?.length);
      expect(bye, `Knoten ${nodeId} ohne Abschied`).toBe(true);
    }
  });

  it('Textvarianten: letzte Variante ohne Bedingung, keine leeren Texte', () => {
    for (const [nodeId, node] of Object.entries(d.nodes)) {
      if (Array.isArray(node.text)) {
        expect(node.text.length, nodeId).toBeGreaterThan(0);
        const last = node.text[node.text.length - 1];
        expect(last.when === undefined || last.when.length === 0, `${nodeId}: letzte Variante bedingt`).toBe(true);
      }
    }
    for (const t of allTexts(d)) expect(t.trim().length).toBeGreaterThan(0);
  });

  it('Optionstexte sind kurz, Platzhalter gültig', () => {
    for (const node of Object.values(d.nodes)) {
      for (const o of node.options) expect(o.text.length, o.text).toBeLessThanOrEqual(MAX_OPTION_LEN);
    }
    for (const t of allTexts(d)) {
      for (const m of (t.match(/\{[^}]*\}/g) ?? []).filter((x) => !x.includes('|'))) expect(PLACEHOLDERS, `Platzhalter ${m} in „${t}“`).toContain(m);
    }
  });

  it('Gegenstände, Quests, Stufen, Rassen und Uhrzeiten sind gültig', () => {
    for (const c of allConditions(d)) {
      if ('hasItem' in c) expect(ITEM_MAP[c.hasItem], c.hasItem).toBeDefined();
      if ('notItem' in c) expect(ITEM_MAP[c.notItem], c.notItem).toBeDefined();
      if ('quest' in c) {
        expect(QUEST_STAGES[c.quest], c.quest).toBeDefined();
        if ('status' in c) for (const s of [c.status].flat()) expect(QUEST_STATUSES).toContain(s);
        if ('stage' in c) for (const s of [c.stage].flat()) expect(QUEST_STAGES[c.quest]).toContain(s);
      }
      if ('race' in c) for (const r of [c.race].flat()) expect(RACES).toContain(r);
      if ('hour' in c) {
        const [a, b] = c.hour;
        expect(a >= 0 && b <= 24 && a < b, `hour [${a}, ${b}]`).toBe(true);
      }
      if ('visited' in c || 'notVisited' in c) {
        const key = 'visited' in c ? c.visited : c.notVisited;
        const own = DIALOGS.find(([, dd]) => key.startsWith(`${dd.id}.`));
        if (own) expect(own[1].nodes[key.slice(own[1].id.length + 1)], `besuchter Knoten ${key}`).toBeDefined();
      }
    }
    for (const e of allEffects(d)) {
      if (e.type === 'giveItem' || e.type === 'takeItem') expect(ITEM_MAP[e.item], e.item).toBeDefined();
    }
  });

  it('keine Würfel- und Kampfreste: nur Heldenbedingungen, Talent-Optionen mit Begründung „Benötigt …“', () => {
    for (const node of Object.values(d.nodes)) {
      for (const o of node.options) {
        expect('check' in o, `„${o.text}“ hat noch eine Probe`).toBe(false);
        for (const r of o.requires ?? []) {
          const hero = ['talent', 'stat', 'class', 'race', 'background'].some((k) => k in r.cond);
          if (hero) expect(r.reason, `„${o.text}“`).toMatch(/^Benötigt( Talent| Klasse| Volk| Hintergrund)?: /);
        }
      }
    }
    for (const c of allConditions(d)) {
      for (const k of ['alignment', 'proficient', 'ability', 'inCombat']) expect(k in c, `veraltete Bedingung ${k}`).toBe(false);
    }
    for (const e of allEffects(d)) expect(['giveInspiration', 'startCombat', 'resolveEncounter', 'addStatus']).not.toContain(e.type);
  });

  it('startet/beendet keine Quests und setzt nur eigene Flags', () => {
    for (const e of allEffects(d)) {
      expect(['startQuest', 'completeQuest', 'setStage', 'openTrade', 'service', 'setCurse']).not.toContain(e.type);
      if (e.type === 'setFlag' || e.type === 'clearFlag') expect(e.flag.startsWith(`${npcId}.`) || SHARED_HINT_FLAGS.includes(e.flag), e.flag).toBe(true);
    }
  });

  it('Geschenke sind strikt einmalig, Bezahltes ist mit requires abgesichert', () => {
    for (const [nodeId, node] of Object.entries(d.nodes)) {
      expect(node.effects?.some((e) => e.type === 'giveItem' || e.type === 'takeGold') ?? false, nodeId).toBe(false);
      for (const o of node.options) {
        const effects = o.effects ?? [];
        const take = effects.find((e): e is Extract<Effect, { type: 'takeGold' }> => e.type === 'takeGold');
        const takeItem = effects.find((e): e is Extract<Effect, { type: 'takeItem' }> => e.type === 'takeItem');
        const gives = effects.some((e) => e.type === 'giveItem' || e.type === 'giveGold');
        if (take) {
          const ok = o.requires?.some((r) => 'gold' in r.cond && r.cond.gold >= take.amount);
          expect(ok, `${nodeId}: „${o.text}“ ohne Gold-Anforderung`).toBe(true);
        }
        if (takeItem) {
          const ok = o.requires?.some((r) => 'hasItem' in r.cond && r.cond.hasItem === takeItem.item);
          expect(ok, `${nodeId}: „${o.text}“ ohne Gegenstands-Anforderung`).toBe(true);
        }
        if (gives && !take) {
          expect(o.once, `${nodeId}: Geschenk „${o.text}“ nicht once`).toBe(true);
          const guard = o.conditions?.find((c): c is { notFlag: string } => 'notFlag' in c && c.notFlag.startsWith(`${npcId}.`));
          expect(guard, `${nodeId}: Geschenk „${o.text}“ ohne Flag-Sperre`).toBeDefined();
          expect(effects.some((e) => e.type === 'setFlag' && e.flag === guard!.notFlag), `${nodeId}: Sperr-Flag wird nicht gesetzt`).toBe(true);
        }
      }
    }
  });
});
