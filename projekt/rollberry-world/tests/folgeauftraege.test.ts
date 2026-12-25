import { describe, expect, it } from 'vitest';
import { DIALOGS } from '../src/data/dialogs';
import { QUEST_MAP } from '../src/data/quests';
import { QUEST_MARKERS } from '../src/data/questMarkers';
import { defaultAppearance } from '../src/data/races';
import { EICHENFURT } from '../src/data/world/eichenfurt';
import { MINE_AREA } from '../src/data/world/eichenfurt/mine';
import type { WorldActionDef } from '../src/data/types';
import { AFTER_FLAGS, SHOW_FLAGS } from '../src/engine/world';
import { completeWorldAction, worldAction } from '../src/rules/requirements';
import { chronicleText } from '../src/systems/chronicle';
import { isFlagSet, locationFlag, setDialogScene, setFlag } from '../src/systems/conditions';
import { applyEffects, chooseOption, startDialog, type DialogServices, type DialogView } from '../src/systems/dialog';
import { addItem, countItem } from '../src/systems/inventory';
import { createNewGame } from '../src/systems/newgame';
import { completeQuest, questStatus, startQuest, updateQuests } from '../src/systems/quests';
import type { GameState } from '../src/systems/state';

/**
 * Folgeaufträge aus dem Rat am Feuer (Version 2.22): „Wo die Luft zieht“ (Milo, Seil von Pelaios), „Wer vor uns da
 * war“ (Yaevis, Aldric), „Das Jahr dazwischen“ (Lionora, Thorwall, Tibba) – und der fünfte Weg der Hauptgeschichte,
 * die Wache der Sieben am Sternenherz. Gespielt über die echten Dialoge und Welt-Aktionen.
 */

const svc: DialogServices = {
  openTrade: () => undefined,
  service: () => undefined,
  notify: () => undefined,
  sound: () => undefined,
  questEvents: () => undefined,
  itemsGained: () => undefined,
};
const COMPANY = ['yaevis', 'tibba', 'thorwall', 'pelaios', 'milo', 'lionora', 'allanon'];
/** Thorwall am Feuer, die anderen sechs sitzen bei ihm – Voraussetzung für die Szenen mit allen sieben */
const atFire = (): void => setDialogScene({ place: 'camp.f1', near: COMPANY.filter((c) => c !== 'thorwall') });
/** die Wachen-Szene bis zur Zusage durchgehen (acht Knoten) */
function vigilScene(s: GameState): void {
  atFire();
  let v = pick(s, startDialog(s, 'dlg.thorwall', svc), 'Wir wissen jetzt');
  expect(v.nodeId).toBe('vigil1');
  for (let i = 0; i < 7; i++) v = pick(s, v, 'Weiter zuhören');
  pick(s, v, 'Dann halten wir Wache');
  setDialogScene(null);
}

function pick(s: GameState, v: DialogView, part: string): DialogView {
  const o = v.options.find((x) => x.text.includes(part));
  expect(o, `Option „${part}“ in ${v.nodeId}: ${v.options.map((x) => x.text).join(' | ')}`).toBeTruthy();
  expect(o!.enabled, `Option „${part}“ gesperrt`).toBe(true);
  return chooseOption(s, v, o!.index, svc);
}
const has = (v: DialogView, part: string) => v.options.some((x) => x.text.includes(part));
const special = (id: string) => EICHENFURT.specials.find((x) => x.id === id)!;
const action = (id: string): WorldActionDef => special(id).action!;

/** Welt-Aktion ausführen (optional über den Weg mit diesem Etikett) und ihre Effekte anwenden */
function act(s: GameState, id: string, label?: string): void {
  const def = action(id);
  const view = worldAction(s, def);
  const way = label ? view.ways.find((w) => w.label.includes(label)) : undefined;
  if (label) expect(way?.open, `${id} ${label}: ${way?.reason}`).toBe(true);
  const r = completeWorldAction(s, def, way?.index);
  expect(r.ok, id).toBe(true);
  if (r.ok) applyEffects(s, r.effects, svc, '');
  updateQuests(s);
}

/** Spielstand nach der Alten Warte und nach dem Rat am Feuer */
function afterCouncil(): GameState {
  const s = createNewGame({ name: 'Alrik', appearance: defaultAppearance('human', 'm'), outfitId: 'traveler', id: 'follow', now: '2026-01-01T00:00:00.000Z' });
  for (const npc of ['aldric', 'elinor', 'thorgrim', 'vex', 'mirella', ...COMPANY]) setFlag(s, `met.${npc}`);
  startQuest(s, 'q_ruin');
  setFlag(s, 'amulet.temple');
  completeQuest(s, 'q_ruin', 'temple');
  startQuest(s, 'q_council');
  completeQuest(s, 'q_council', 'default');
  return s;
}

function playShaft(s: GameState): void {
  let v = startDialog(s, 'dlg.milo', svc);
  v = pick(s, v, 'Wetterschacht suchen');
  pick(s, v, 'Worauf achte ich');
  expect(s.quests.q_shaft.stage).toBe('find');
  addItem(s.inventory, 'torch', 1, 999);
  act(s, 'chk.air_shaft', 'Fackel');
  expect(s.quests.q_shaft.stage).toBe('rope');
  // Pelaios fragt, wer oben hält – erst die Antwort bringt das Seil
  v = pick(s, startDialog(s, 'dlg.pelaios', svc), 'Milo braucht ein Seil');
  expect(countItem(s.inventory, 'rope_knotted')).toBe(0);
  pick(s, v, 'Eichenpflock');
  updateQuests(s);
  expect(countItem(s.inventory, 'rope_knotted')).toBe(1);
  expect(has(startDialog(s, 'dlg.pelaios', svc), 'Milo braucht ein Seil')).toBe(false);
  expect(s.quests.q_shaft.stage).toBe('anchor');
  act(s, 'chk.shaft_rope', 'Knotenseil');
  expect(countItem(s.inventory, 'rope_knotted')).toBe(0);
  expect(isFlagSet(s, 'q_shaft.roped')).toBe(true);
  expect(s.quests.q_shaft.stage).toBe('tell');
  pick(s, startDialog(s, 'dlg.milo', svc), 'Das Seil hängt');
  expect(questStatus(s, 'q_shaft')).toBe('completed');
}

function playTracks(s: GameState): void {
  let v = startDialog(s, 'dlg.yaevis', svc);
  v = pick(s, v, 'Mundloch lesen');
  pick(s, v, 'Zeig mir, wie man eine Spur liest');
  expect(s.quests.q_tracks.stage).toBe('read');
  for (const id of ['chk.mouth_tracks_in', 'chk.mouth_tracks_out', 'chk.mouth_tracks_boots']) act(s, id);
  expect(s.quests.q_tracks.stage).toBe('tell');
  pick(s, startDialog(s, 'dlg.yaevis', svc), 'drei Spuren am Mundloch');
  updateQuests(s);
  expect(s.quests.q_tracks.stage).toBe('aldric');
  pick(s, startDialog(s, 'dlg.aldric', svc), 'nachts am Stollentor');
  updateQuests(s);
  expect(s.quests.q_tracks.stage).toBe('back');
  pick(s, startDialog(s, 'dlg.yaevis', svc), 'gehören Aldric');
  expect(questStatus(s, 'q_tracks')).toBe('completed');
}

function playYear(s: GameState): void {
  let v = startDialog(s, 'dlg.lionora', svc);
  v = pick(s, v, 'Jahr dazwischen');
  pick(s, v, 'Sag mir, wo ich suchen soll');
  expect(s.quests.q_year.stage).toBe('sources');
  // Tibba und Thorwall erst, wenn man selbst vor den Kerben gestanden hat
  expect(has(startDialog(s, 'dlg.tibba', svc), 'vor der Kammer gestanden')).toBe(false);
  expect(has(startDialog(s, 'dlg.thorwall', svc), 'Zwergenrunen')).toBe(false);
  act(s, 'chk.shift_marks');
  expect(isFlagSet(s, 'q_year.marks')).toBe(true);
  pick(s, startDialog(s, 'dlg.thorwall', svc), 'Zwergenrunen');
  const ledger = EICHENFURT.readables.find((r) => r.id === 'read.council_ledger')!;
  expect(ledger.text).toContain('Zwei an einem Ort halten einander wach');
  applyEffects(s, ledger.effects ?? [], svc, '');
  v = pick(s, startDialog(s, 'dlg.tibba', svc), 'vor der Kammer gestanden');
  pick(s, v, 'Durch die Sohlen');
  updateQuests(s);
  expect(s.quests.q_year.stage).toBe('answer');
  pick(s, startDialog(s, 'dlg.lionora', svc), 'drei Antworten');
  expect(questStatus(s, 'q_year')).toBe('completed');
}

/** Hauptgeschichte bis zur Stufe „prepare“ (Auftrag, Chronik, Kammer gefunden) */
function toPrepare(s: GameState): void {
  let v = startDialog(s, 'dlg.aldric', svc);
  v = pick(s, v, 'Die Warte ist dunkel');
  pick(s, v, 'Dann finden wir heraus');
  applyEffects(s, EICHENFURT.readables.find((r) => r.id === 'read.chronicle')!.effects ?? [], svc, '');
  updateQuests(s);
  setFlag(s, locationFlag('loc.mine_vault'));
  updateQuests(s);
  expect(s.quests.q_main.stage).toBe('prepare');
}

describe('Folgeaufträge aus dem Rat am Feuer', () => {
  it('drei Aufträge, vergeben von Milo, Yaevis und Lionora – erst nach dem Rat, mit Wegweiser für jede Stufe', () => {
    for (const [id, giver] of [['q_shaft', 'milo'], ['q_tracks', 'yaevis'], ['q_year', 'lionora']] as const) {
      const q = QUEST_MAP[id];
      expect(q.giver).toBe(giver);
      for (const st of q.stages) expect(QUEST_MARKERS[`${id}.${st.id}`], `${id}.${st.id}`).toBeTruthy();
    }
    const before = createNewGame({ name: 'Alrik', appearance: defaultAppearance('human', 'm'), outfitId: 'traveler', id: 'pre', now: '2026-01-01T00:00:00.000Z' });
    for (const npc of COMPANY) setFlag(before, `met.${npc}`);
    expect(has(startDialog(before, 'dlg.milo', svc), 'Wetterschacht suchen')).toBe(false);
    expect(has(startDialog(before, 'dlg.yaevis', svc), 'Mundloch lesen')).toBe(false);
    expect(has(startDialog(before, 'dlg.lionora', svc), 'Jahr dazwischen')).toBe(false);
  });

  it('„Wo die Luft zieht“: Schacht finden (Fackel, Naturkunde oder Spürsinn), Seil von Pelaios, am Pflock festmachen', () => {
    const s = afterCouncil();
    const find = action('chk.air_shaft');
    expect(find.ways.map((w) => w.label)).toEqual(['[Fackel]', '[Naturkunde]', '[Spürsinn]']);
    // ohne Auftrag gibt es die Stelle nicht, ohne Knotenseil hält der Pflock nichts
    expect(JSON.stringify(special('chk.air_shaft').when)).toContain('"quest":"q_shaft"');
    expect(worldAction(s, action('chk.shaft_rope')).open).toBe(false);
    playShaft(s);
    expect(countItem(s.inventory, 'gem_amber')).toBe(1);
  });

  it('der Wetterschacht ist danach ein zweiter Zugang: Kletterübergang in die Vorkammer, auf beiden Seiten erst mit Seil', () => {
    const portal = EICHENFURT.portals.find((p) => p.id === 'portal.mine_shaft')!;
    expect(portal.requiresFlag).toBe('q_shaft.roped');
    expect(portal.climb?.a).toContain('hinabsteigen');
    expect(portal.climb?.b).toContain('hinaufklettern');
    expect(portal.b.area).toBe(MINE_AREA);
    for (const side of [portal.a, portal.b]) expect(EICHENFURT.spawns.some((sp) => sp.id === side.spawn && sp.area === side.area)).toBe(true);
    // Fuß des Schachts liegt bei der Aktion „Nach oben sehen“; das Seil dort hängt am selben Flag
    const bottom = special('obj.shaft_bottom');
    expect(Math.hypot(bottom.pos[0] - portal.b.pos[0], bottom.pos[1] - portal.b.pos[1])).toBeLessThan(0.5);
    expect(AFTER_FLAGS['obj.shaft_bottom']).toBe('q_shaft.roped');
    expect(SHOW_FLAGS['chk.shaft_rope']).toBe('q_shaft.found');
    // die vermauerte Kammer lässt sich auch öffnen, wenn man von oben kommt
    expect(JSON.stringify(action('chk.mine_loose_stones').when)).toContain('q_shaft.roped');
    // oben liegt der Schacht am Hang hinter dem Mundloch, abseits des Tors
    const gate = EICHENFURT.portals.find((p) => p.id === 'portal.mine')!;
    const d = Math.hypot(portal.a.pos[0] - gate.a.pos[0], portal.a.pos[1] - gate.a.pos[1]);
    expect(d).toBeGreaterThan(15);
    expect(d).toBeLessThan(40);
  });

  it('„Wer vor uns da war“: drei Spuren ohne Hürde, die dritte führt zu Aldric', () => {
    const s = afterCouncil();
    for (const id of ['chk.mouth_tracks_in', 'chk.mouth_tracks_out', 'chk.mouth_tracks_boots']) expect(action(id).ways).toEqual([]);
    expect(action('chk.mouth_tracks_boots').successText).toContain('Hier hat jemand angehalten und zurückgeschaut.');
    expect(has(startDialog(s, 'dlg.aldric', svc), 'nachts am Stollentor')).toBe(false);
    playTracks(s);
    expect(isFlagSet(s, 'aldric.night_admitted')).toBe(true);
  });

  it('„Das Jahr dazwischen“: Kerben, Runenzeile bei Thorwall, Ratsbuch, Tibbas Satz – Antwort bei Lionora', () => {
    const s = afterCouncil();
    playYear(s);
    expect(QUEST_MAP.q_year.endings.default.journal).toContain('Zwei an einem Ort halten einander wach');
  });
});

describe('Hauptgeschichte: Wache der Sieben (fünfter Weg)', () => {
  it('Thorwall verteilt die Wachen erst, wenn alle drei Folgeaufträge erledigt sind und das Sternenherz gefunden ist', () => {
    const s = afterCouncil();
    toPrepare(s);
    let v = startDialog(s, 'dlg.thorwall', svc);
    expect(has(v, 'Wir wissen jetzt')).toBe(false);
    expect(has(v, 'Was fehlt noch')).toBe(true);
    playShaft(s);
    playTracks(s);
    expect(has(startDialog(s, 'dlg.thorwall', svc), 'Wir wissen jetzt')).toBe(false);
    playYear(s);
    v = startDialog(s, 'dlg.thorwall', svc);
    expect(has(v, 'Was fehlt noch')).toBe(false);
    // Thorwall allein (etwa im Tempel): Er vertröstet auf das Feuer, die Szene beginnt nicht
    v = pick(s, v, 'Wir wissen jetzt');
    expect(v.nodeId).toBe('vigil_later');
    expect(isFlagSet(s, 'thorwall.vigil_ready')).toBe(false);
    vigilScene(s);
    expect(isFlagSet(s, 'thorwall.vigil_ready')).toBe(true);
    updateQuests(s);
    expect(s.quests.q_main.stage).toBe('rest');
  });

  it('am Sternenherz: Weg „Wache“ nur mit Thorwalls Zusage; Bericht bei Aldric, eigener Schluss in der Chronik', () => {
    const s = afterCouncil();
    toPrepare(s);
    const heart = action('main.star_heart');
    const way = () => worldAction(s, heart).ways.find((w) => w.label.includes('Wache'))!;
    expect(way().open).toBe(false);
    playShaft(s);
    playTracks(s);
    playYear(s);
    vigilScene(s);
    updateQuests(s);
    expect(way().open).toBe(true);
    act(s, 'main.star_heart', 'Wache');
    expect(isFlagSet(s, 'main.end.vigil')).toBe(true);
    expect(isFlagSet(s, 'main.heart_resting')).toBe(true);
    expect(s.quests.q_main.stage).toBe('report');
    pick(s, startDialog(s, 'dlg.aldric', svc), 'Acht Nächte');
    expect(questStatus(s, 'q_main')).toBe('completed');
    expect(s.quests.q_main.ending).toBe('vigil');
    const text = chronicleText(s);
    expect(text).toContain('saßen acht Nächte bei ihm');
    expect(text).toContain('Wetterschacht');
  });

  it('die Szene gibt jeder der sieben Figuren eine eigene Nacht – und die achte der Spielfigur', () => {
    const nodes = DIALOGS.find((d) => d.id === 'dlg.thorwall')!.nodes;
    const chain = ['vigil1', 'vigil2', 'vigil3', 'vigil4', 'vigil5', 'vigil6', 'vigil7', 'vigil8'];
    // jede Figur sagt ihre Nacht selbst: ein Knoten je Sprecher, das Namensschild wechselt mit
    expect(chain.map((id) => nodes[id].speaker ?? 'thorwall')).toEqual(['thorwall', 'allanon', 'pelaios', 'milo', 'yaevis', 'lionora', 'tibba', 'thorwall']);
    const scene = chain.map((id) => JSON.stringify(nodes[id].text)).join(' ');
    for (const night of ['zuerst', 'zweite', 'dritte', 'vierte', 'fünfte', 'sechste', 'siebte', 'achte']) expect(scene, night).toContain(night);
    // die Entscheidung bleibt bei der Spielfigur: andere vorbereitete Wege stehen am Sternenherz weiter offen
    expect(JSON.stringify(nodes.vigil9.text)).toContain('dann entscheidest du dort');
  });
});
