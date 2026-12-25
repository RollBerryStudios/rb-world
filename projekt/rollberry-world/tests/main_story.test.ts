import { describe, expect, it } from 'vitest';
import { QUEST_MAP } from '../src/data/quests';
import { QUEST_MARKERS } from '../src/data/questMarkers';
import { defaultAppearance } from '../src/data/races';
import { EICHENFURT } from '../src/data/world/eichenfurt';
import type { WorldActionDef } from '../src/data/types';
import { completeWorldAction, worldAction } from '../src/rules/requirements';
import { CHRONICLE_READABLE, chronicleText, chronicleWritten } from '../src/systems/chronicle';
import { isFlagSet, locationFlag, setFlag } from '../src/systems/conditions';
import { applyEffects, chooseOption, startDialog, type DialogServices, type DialogView } from '../src/systems/dialog';
import { countItem } from '../src/systems/inventory';
import { createNewGame } from '../src/systems/newgame';
import { completeQuest, questStatus, startQuest, updateQuests } from '../src/systems/quests';
import type { GameState } from '../src/systems/state';

/**
 * Hauptgeschichte „Was aus den Sternen fällt“ (q_main): Ablauf über die echten Dialoge und die Welt-Aktion am
 * Sternenherz, alle vier Ausgänge, und der Epilog in der Chronik.
 */

const svc: DialogServices = {
  openTrade: () => undefined,
  service: () => undefined,
  notify: () => undefined,
  sound: () => undefined,
  questEvents: () => undefined,
  itemsGained: () => undefined,
};

const newGame = (race: Parameters<typeof defaultAppearance>[0] = 'human'): GameState =>
  createNewGame({ name: 'Alrik', appearance: defaultAppearance(race, 'm'), outfitId: 'traveler', id: 'main', now: '2026-01-01T00:00:00.000Z' });

const HEART = EICHENFURT.specials.find((s) => s.id === 'main.star_heart')!;
const ACTION: WorldActionDef = HEART.action!;

/** Im Gespräch die Option wählen, deren Text den Teil enthält (muss wählbar sein) */
function pick(s: GameState, v: DialogView, part: string): DialogView {
  const o = v.options.find((x) => x.text.includes(part));
  expect(o, `Option „${part}“ in ${v.nodeId}: ${v.options.map((x) => x.text).join(' | ')}`).toBeTruthy();
  expect(o!.enabled, `Option „${part}“ gesperrt`).toBe(true);
  return chooseOption(s, v, o!.index, svc);
}
const has = (v: DialogView, part: string) => v.options.some((x) => x.text.includes(part));

/** Spielstand nach „Das Flüstern der Alten Warte“ mit gewähltem Schicksal des Amuletts */
function afterRuin(ending: 'temple' | 'vex' | 'kept', race: Parameters<typeof defaultAppearance>[0] = 'human'): GameState {
  const s = newGame(race);
  for (const npc of ['aldric', 'elinor', 'thorgrim', 'vex', 'mirella']) setFlag(s, `met.${npc}`);
  startQuest(s, 'q_ruin');
  setFlag(s, `amulet.${ending}`);
  if (ending === 'vex') setFlag(s, 'vex.departed');
  completeQuest(s, 'q_ruin', ending);
  s.inventory.gold = 200;
  return s;
}

/** Auftrag annehmen, Chronik lesen, Kammer finden → Stufe „prepare“ */
function toPrepare(s: GameState): void {
  let v = startDialog(s, 'dlg.aldric', svc);
  v = pick(s, v, 'Die Warte ist dunkel');
  pick(s, v, 'Dann finden wir heraus');
  expect(questStatus(s, 'q_main')).toBe('active');
  expect(s.quests.q_main.stage).toBe('omen');
  const chronicle = EICHENFURT.readables.find((r) => r.id === CHRONICLE_READABLE)!;
  expect(chronicle.text).toContain('Der andere schläft unter dem Silber');
  applyEffects(s, chronicle.effects ?? [], svc, '');
  updateQuests(s);
  expect(s.quests.q_main.stage).toBe('descend');
  setFlag(s, locationFlag('loc.mine_vault'));
  updateQuests(s);
  expect(s.quests.q_main.stage).toBe('prepare');
}

/** Am Sternenherz den Weg mit diesem Etikett gehen */
function rest(s: GameState, label: string): void {
  const view = worldAction(s, ACTION);
  const way = view.ways.find((w) => w.label.includes(label));
  expect(way?.open, `Weg ${label}: ${way?.reason}`).toBe(true);
  const r = completeWorldAction(s, ACTION, way!.index);
  expect(r.ok).toBe(true);
  if (r.ok) applyEffects(s, r.effects, svc, '');
  updateQuests(s);
}

function report(s: GameState, part: string): void {
  expect(s.quests.q_main.stage).toBe('report');
  const v = startDialog(s, 'dlg.aldric', svc);
  pick(s, v, part);
  expect(questStatus(s, 'q_main')).toBe('completed');
}

describe('Hauptgeschichte: Aufbau', () => {
  it('Auftrag, Markierungen und Sternenherz sind vollständig', () => {
    const q = QUEST_MAP.q_main;
    expect(q.stages.map((x) => x.id)).toEqual(['omen', 'descend', 'prepare', 'rest', 'report']);
    for (const st of q.stages) expect(QUEST_MARKERS[`q_main.${st.id}`], st.id).toBeTruthy();
    expect(Object.keys(q.endings).sort()).toEqual(['dawn', 'keeper', 'sealed', 'sold', 'vigil']);
    expect(EICHENFURT.locations.some((l) => l.id === 'loc.mine_vault')).toBe(true);
    expect(HEART.model).toBe('star_heart');
    // jeder Weg setzt genau sein Ende-Flag
    expect(ACTION.ways.map((w) => (w.effects ?? []).flatMap((e) => (e.type === 'setFlag' ? [e.flag] : [])))).toEqual([
      ['main.end.dawn'], ['main.end.sealed'], ['main.end.sold'], ['main.end.vigil'], ['main.end.keeper'],
    ]);
  });

  it('beginnt erst nach der Alten Warte', () => {
    const s = newGame();
    setFlag(s, 'met.aldric');
    expect(has(startDialog(s, 'dlg.aldric', svc), 'Die Warte ist dunkel')).toBe(false);
    expect(has(startDialog(afterRuin('temple'), 'dlg.aldric', svc), 'Die Warte ist dunkel')).toBe(true);
  });

  it('ohne Vorbereitung bleibt das Sternenherz verschlossen und nennt die Wege', () => {
    const s = afterRuin('temple');
    toPrepare(s);
    const view = worldAction(s, ACTION);
    expect(view.open).toBe(false);
    expect(view.ways).toHaveLength(5);
    expect(completeWorldAction(s, ACTION).ok).toBe(false);
    expect(isFlagSet(s, 'main.heart_resting')).toBe(false);
  });
});

describe('Hauptgeschichte: vier Ausgänge', () => {
  it('Morgenlicht: Amulett im Tempel → Kerze ohne Kosten → Ritus', () => {
    const s = afterRuin('temple');
    toPrepare(s);
    let v = startDialog(s, 'dlg.elinor', svc);
    v = pick(s, v, 'zweiter Stern');
    pick(s, v, 'Der erste Stern ruht in deinem Tempel');
    expect(countItem(s.inventory, 'dawn_candle')).toBe(1);
    expect(s.inventory.gold).toBe(200);
    expect(s.quests.q_main.stage).toBe('rest');
    // die Kerze gibt es nur einmal
    expect(has(startDialog(s, 'dlg.elinor', svc), 'zweiter Stern')).toBe(false);
    rest(s, 'Morgenlicht');
    expect(countItem(s.inventory, 'dawn_candle')).toBe(0);
    report(s, 'Kerze des ersten Morgens');
    expect(s.quests.q_main.ending).toBe('dawn');
    expect(chronicleText(s)).toContain('Kerze des ersten Morgens');
  });

  it('Mauer: jede Figur kann Thorgrims Keile kaufen; Zwerge bekommen sie so', () => {
    const s = afterRuin('temple');
    toPrepare(s);
    let v = startDialog(s, 'dlg.thorgrim', svc);
    v = pick(s, v, 'singt das Silber');
    expect(v.options.find((o) => o.text.includes('Ein Zwerg weiß'))?.enabled).toBe(false);
    pick(s, v, 'vierzig Gold');
    expect(s.inventory.gold).toBe(160);
    rest(s, 'Mauer');
    report(s, 'eingemauert');
    expect(s.quests.q_main.ending).toBe('sealed');

    const d = afterRuin('kept', 'dwarf');
    toPrepare(d);
    v = startDialog(d, 'dlg.thorgrim', svc);
    v = pick(d, v, 'singt das Silber');
    pick(d, v, 'Ein Zwerg weiß');
    expect(d.inventory.gold).toBe(200);
    expect(countItem(d.inventory, 'dwarf_wedges')).toBe(1);
  });

  it('Handel: Vex bietet die Kassette an – außer sie ist mit dem ersten Stern fortgezogen', () => {
    const gone = afterRuin('vex');
    toPrepare(gone);
    // Aldrics Rat nennt Vex dann nicht mehr als Anlaufstelle
    const hint = pick(gone, startDialog(gone, 'dlg.aldric', svc), 'Ich habe die Kammer gefunden');
    expect(hint.text).toContain('über alle Berge');

    const s = afterRuin('temple');
    toPrepare(s);
    let v = startDialog(s, 'dlg.vex', svc);
    v = pick(s, v, 'Du sammelst gefallene Sterne');
    pick(s, v, 'Abgemacht');
    expect(countItem(s.inventory, 'lead_casket')).toBe(1);
    const goldBefore = s.inventory.gold;
    rest(s, 'Handel');
    report(s, 'Vex hat es mitgenommen');
    expect(s.quests.q_main.ending).toBe('sold');
    expect(s.inventory.gold).toBe(goldBefore + 280);
    expect(chronicleText(s)).toContain('zweihundert Gold');
  });

  it('Hüter: nur wer das Amulett behalten hat, kann den zweiten Stern an sich binden', () => {
    const other = afterRuin('temple');
    toPrepare(other);
    expect(has(startDialog(other, 'dlg.mirella', svc), 'Ich trage Valdruns Stern')).toBe(false);

    const s = afterRuin('kept');
    toPrepare(s);
    let v = startDialog(s, 'dlg.mirella', svc);
    v = pick(s, v, 'Ich trage Valdruns Stern');
    pick(s, v, 'Versprochen');
    expect(s.quests.q_main.stage).toBe('rest');
    rest(s, 'Hüter');
    report(s, 'beide Sterne');
    expect(s.quests.q_main.ending).toBe('keeper');
  });

  it('mehrere vorbereitete Wege: die Wahl fällt am Sternenherz und ist endgültig', () => {
    const s = afterRuin('temple');
    toPrepare(s);
    let v = startDialog(s, 'dlg.elinor', svc);
    v = pick(s, v, 'zweiter Stern');
    pick(s, v, 'dreißig Gold');
    v = startDialog(s, 'dlg.thorgrim', svc);
    v = pick(s, v, 'singt das Silber');
    pick(s, v, 'vierzig Gold');
    expect(worldAction(s, ACTION).ways.filter((w) => w.open)).toHaveLength(2);
    rest(s, 'Mauer');
    expect(isFlagSet(s, 'main.end.sealed')).toBe(true);
    expect(isFlagSet(s, 'main.end.dawn')).toBe(false);
    // einmalig: ein zweiter Versuch ändert nichts
    expect(completeWorldAction(s, ACTION).ok).toBe(false);
    const a = startDialog(s, 'dlg.aldric', svc);
    expect(has(a, 'eingemauert')).toBe(true);
    expect(has(a, 'Kerze des ersten Morgens')).toBe(false);
  });
});

describe('Epilog: Chronik von Eichenfurt', () => {
  it('ist erst nach dem Bericht geschrieben und nennt Held, Taten und Ausgang', () => {
    const s = afterRuin('temple');
    expect(chronicleWritten(s)).toBe(false);
    toPrepare(s);
    // weitere Taten: Wölfe besänftigt, eine Gefahr gebannt
    startQuest(s, 'q_wolves');
    completeQuest(s, 'q_wolves', 'calmed');
    s.world.encounters['enc.wolves_den'] = { done: true, outcome: 'calm', day: 2 };
    s.world.encounters['enc.x'] = { done: true, outcome: 'ward', day: 3 };
    let v = startDialog(s, 'dlg.elinor', svc);
    v = pick(s, v, 'zweiter Stern');
    pick(s, v, 'Der erste Stern ruht');
    rest(s, 'Morgenlicht');
    expect(chronicleWritten(s)).toBe(false);
    report(s, 'Kerze des ersten Morgens');
    expect(chronicleWritten(s)).toBe(true);
    const t = chronicleText(s);
    expect(t).toContain('DAS JAHR DES STERNS');
    expect(t).toContain('Alrik (Mensch, ');
    expect(t).toContain('Tempel des Morgenlichts');
    expect(t).toContain('besänftigt');
    expect(t).toContain('eine besänftigt, eine gebannt');
    expect(t).toContain('keine Klinge');
    expect(t).toContain('Offen blieb');
    expect(t).not.toMatch(/undefined|null|NaN/);
    // Absätze wie in den übrigen Lesetexten
    expect(t.split('\n\n').length).toBeGreaterThanOrEqual(6);
  });

  it('jeder Ausgang hat einen eigenen Schluss', () => {
    const texts = new Set<string>();
    for (const end of ['dawn', 'sealed', 'sold', 'keeper', 'vigil']) {
      const s = afterRuin('kept');
      startQuest(s, 'q_main');
      completeQuest(s, 'q_main', end);
      texts.add(chronicleText(s));
    }
    expect(texts.size).toBe(5);
  });
});
