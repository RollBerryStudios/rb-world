import { describe, expect, it } from 'vitest';
import { DIALOGS } from '../src/data/dialogs';
import { ITEM_MAP } from '../src/data/items';
import { MERCHANTS } from '../src/data/merchants';
import { NPCS } from '../src/data/npcs';
import { QUESTS, QUEST_MAP } from '../src/data/quests';
import type { Condition, DialogOption } from '../src/data/types';
import { EICHENFURT } from '../src/data/world/eichenfurt';
import { AnimalSystem } from '../src/engine/animals';
import { SHOW_FLAGS } from '../src/engine/world';

/**
 * Die Gefährten als Mittelpunkt (Version 2.20): Jede der sieben Figuren hat eine eigene Questlinie, ist Anlaufstelle
 * für bestehende Aufträge und kann „Sieben am Feuer“ beginnen. Dazu zwei feste Begegnungen im Tageslauf.
 */
const COMPANY = ['yaevis', 'tibba', 'thorwall', 'pelaios', 'milo', 'lionora', 'allanon'];
const LINES: Record<string, string> = { thorwall: 'q_thorwall', milo: 'q_milo', pelaios: 'q_pelaios', tibba: 'q_tibba', yaevis: 'q_yaevis', lionora: 'q_lionora', allanon: 'q_allanon' };
const dlg = (id: string) => DIALOGS.find((d) => d.id === `dlg.${id}`)!;
/** Alle Optionen eines Gesprächs, jede nur einmal (die Übersicht steht in mehreren Knoten) */
const allOptions = (id: string): DialogOption[] => {
  const seen = new Map<string, DialogOption>();
  for (const n of Object.values(dlg(id).nodes)) for (const o of n.options) seen.set(`${o.text}|${o.goto ?? ''}`, o);
  return [...seen.values()];
};
const condText = (c: Condition[] | undefined): string => JSON.stringify(c ?? []);
const nodeAt = (id: string, minute: number): string => {
  const sch = NPCS.find((n) => n.id === id)!.schedule;
  let cur = sch.filter((s) => !s.when).slice(-1)[0];
  // fester Tagesplan: Einträge, die an der Geschichte hängen (`when`), zählen hier nicht
  for (const s of sch) if (!s.when && s.at <= minute) cur = s;
  return cur.node;
};

describe('Questlinien der Gefährten', () => {
  it.each(COMPANY)('%s vergibt eine eigene Questlinie und beginnt sie im eigenen Gespräch', (id) => {
    const q = QUEST_MAP[LINES[id]];
    expect(q, LINES[id]).toBeTruthy();
    expect(q.giver).toBe(id);
    expect(q.stages.length).toBeGreaterThanOrEqual(2);
    const starts = allOptions(id).filter((o) => (o.effects ?? []).some((e) => e.type === 'startQuest' && e.quest === q.id));
    expect(starts.length).toBeGreaterThanOrEqual(1);
    for (const o of starts) expect(condText(o.conditions)).toContain(`"quest":"${q.id}","status":"notStarted"`);
    // Abschluss ebenfalls bei der Figur selbst
    const ends = allOptions(id).filter((o) => (o.effects ?? []).some((e) => e.type === 'completeQuest' && e.quest === q.id));
    expect(ends.length).toBe(Object.keys(q.endings).length);
  });

  it('die sieben sind die häufigsten Auftraggeber im Tal', () => {
    const byCompany = QUESTS.filter((q) => COMPANY.includes(q.giver)).length;
    expect(byCompany).toBe(12); // sieben Questlinien, „Sieben am Feuer“, „Rat am Feuer“ und drei Folgeaufträge
    const others = new Map<string, number>();
    for (const q of QUESTS) if (!COMPANY.includes(q.giver)) others.set(q.giver, (others.get(q.giver) ?? 0) + 1);
    expect(Math.max(...others.values())).toBeLessThan(byCompany);
  });

  it.each(COMPANY)('%s ist Anlaufstelle: Rat zu mindestens einem Auftrag anderer Auftraggeber', (id) => {
    const own = new Set([...Object.values(LINES), 'q_company']);
    const advice = dlg(id).nodes.start.options.filter((o) => {
      const m = /"quest":"(q_[a-z_]+)","status":"active"/.exec(condText(o.conditions));
      return !!m && !own.has(m[1]) && !!QUEST_MAP[m[1]];
    });
    expect(advice.length).toBeGreaterThanOrEqual(1);
    for (const o of advice) expect(dlg(id).nodes[o.goto!], o.goto).toBeTruthy();
  });

  it('„Sieben am Feuer“ kann bei jeder der sieben Figuren beginnen', () => {
    for (const id of COMPANY) {
      const starts = allOptions(id).filter((o) => (o.effects ?? []).some((e) => e.type === 'startQuest' && e.quest === 'q_company'));
      expect(starts.length, id).toBeGreaterThanOrEqual(1);
    }
  });

  it('erste Begegnung: Allanon steht beim Spielstart (9:30) auf der Weststraße in Sichtweite des Startpunkts', () => {
    const node = EICHENFURT.navNodes.find((n) => n.id === nodeAt('allanon', 9 * 60 + 30))!;
    expect(node.id).toBe('road.branch');
    const s = EICHENFURT.spawns.find((x) => x.id === EICHENFURT.startSpawn)!.pos;
    expect(Math.hypot(node.pos[0] - s[0], node.pos[1] - s[1])).toBeLessThan(12);
    expect(EICHENFURT.props.some((p) => p.type === 'log_fallen' && Math.hypot(p.pos[0] - node.pos[0], p.pos[1] - node.pos[1]) < 5)).toBe(true);
  });

  it('Begegnung an der Brücke: Thorwall und Milo stehen nachmittags gemeinsam an der Fuge', () => {
    expect(nodeAt('thorwall', 15 * 60 + 45)).toBe('bridge.joint_t');
    expect(nodeAt('milo', 15 * 60 + 45)).toBe('bridge.joint_m');
    const joint = EICHENFURT.specials.find((s) => s.id === 'chk.bridge_joint')!;
    for (const id of ['bridge.joint_t', 'bridge.joint_m']) {
      const n = EICHENFURT.navNodes.find((x) => x.id === id)!;
      expect(Math.hypot(n.pos[0] - joint.pos[0], n.pos[1] - joint.pos[1])).toBeLessThan(4);
    }
  });

  it('Thorwalls Fuge: ohne Milos Griff oder Steinkunde bleibt sie zu; Milo gibt den Griff nur während des Auftrags preis', () => {
    const a = EICHENFURT.specials.find((s) => s.id === 'chk.bridge_joint')!.action!;
    expect(a.ways.length).toBe(2);
    expect(JSON.stringify(a.ways)).toContain('milo.joint_tip');
    expect(JSON.stringify(a.ways)).toContain('steinkunde');
    const tip = allOptions('milo').find((o) => (o.effects ?? []).some((e) => e.type === 'setFlag' && e.flag === 'milo.joint_tip'))!;
    expect(condText(tip.conditions)).toContain('"quest":"q_thorwall","stage":["joint"]');
    expect(MERCHANTS.find((m) => m.id === 'merchant.smith')!.flagModifiers!.some((f) => f.flag === 'thorwall.vouched')).toBe(true);
  });

  it('Milos Handel: zwei Enden; das Salz auslegen kann nur, wer Steinsalz hat', () => {
    expect(Object.keys(QUEST_MAP.q_milo.endings).sort()).toEqual(['advance', 'fence']);
    const opts = dlg('milo').nodes.deal_stuck.options;
    const advance = opts.find((o) => (o.effects ?? []).some((e) => e.type === 'completeQuest' && e.ending === 'advance'))!;
    expect(condText(advance.conditions)).toContain('"hasItem":"rock_salt"');
    const fence = opts.find((o) => (o.effects ?? []).some((e) => e.type === 'completeQuest' && e.ending === 'fence'))!;
    expect(condText(fence.conditions)).not.toContain('hasItem');
    const pedlar = MERCHANTS.find((m) => m.id === 'merchant.pedlar')!;
    expect(pedlar.stock.some((s) => s.item === 'rock_salt')).toBe(true);
    expect(pedlar.flagModifiers!.some((f) => f.flag === 'milo.deal_done')).toBe(true);
  });

  it('Pelaios: Lohn genau wie abgemacht (zwölf Gold), drei Heringe an den drei Zelten', () => {
    expect(QUEST_MAP.q_pelaios.endings.default.reward?.gold).toBe(12);
    const pegs = EICHENFURT.specials.filter((s) => /^chk\.camp_peg[123]$/.test(s.id));
    expect(pegs.length).toBe(3);
    const tents = EICHENFURT.props.filter((p) => p.type === 'camp_tent');
    for (const peg of pegs) expect(Math.min(...tents.map((t) => Math.hypot(t.pos[0] - peg.pos[0], t.pos[1] - peg.pos[1])))).toBeLessThan(3.2);
  });

  it('Fyra: Die Füchsin verschwindet aus dem Lager, solange sie gesucht wird; die Schlinge erscheint mit dem Auftrag', () => {
    expect(SHOW_FLAGS['chk.fyra_snare']).toBe('yaevis.fyra_missing');
    const start = allOptions('yaevis').find((o) => (o.effects ?? []).some((e) => e.type === 'startQuest' && e.quest === 'q_yaevis'))!;
    expect((start.effects ?? []).some((e) => e.type === 'setFlag' && e.flag === 'yaevis.fyra_missing')).toBe(true);
    const herd = (EICHENFURT.herds ?? []).filter((h) => h.kind === 'fox');
    const animals = new AnimalSystem({ heightAt: () => 0 } as never, herd);
    expect(animals.obstacles().length).toBe(1);
    animals.setHidden('fox', true);
    expect(animals.obstacles().length).toBe(0);
    animals.setHidden('fox', false);
    expect(animals.obstacles().length).toBe(1);
    // Schlinge: ohne Hürde lösbar (wie Yaevis es gesagt hat), Naturkunde als eigener Weg
    const snare = EICHENFURT.specials.find((s) => s.id === 'chk.fyra_snare')!.action!;
    expect(snare.ways.some((w) => w.requires.length === 0)).toBe(true);
    expect(ITEM_MAP.amulet_fox.slot).toBe('amulet');
  });

  it('Rat am Feuer: Lionora beginnt nach ihrer Questlinie, Thorwall führt abends die Szene – jede der sieben Figuren kommt zu Wort', () => {
    const q = QUEST_MAP.q_council;
    expect(q.giver).toBe('lionora');
    expect(q.stages.map((s) => s.id)).toEqual(['seat', 'council']);
    const start = allOptions('lionora').find((o) => o.goto === 'second_star')!;
    expect(condText(start.conditions)).toContain('"quest":"q_lionora","status":"completed"');
    const nodes = dlg('thorwall').nodes;
    const chain = ['council1', 'council2', 'council3', 'council4', 'council5', 'council6', 'council7', 'council8'];
    for (const id of chain) expect(nodes[id], id).toBeTruthy();
    // die Szene läuft Knoten für Knoten weiter und endet mit dem Abschluss
    for (let i = 0; i < 6; i++) expect(nodes[chain[i]].options.some((o) => o.goto === chain[i + 1])).toBe(true);
    const done = nodes.council7.options.find((o) => o.goto === 'council8')!;
    expect((done.effects ?? []).some((e) => e.type === 'completeQuest' && e.quest === 'q_council')).toBe(true);
    // jede Figur spricht in ihrem eigenen Knoten – Namensschild und Kamera folgen dem Sprecher
    expect(chain.map((id) => nodes[id].speaker ?? 'thorwall')).toEqual(['thorwall', 'milo', 'pelaios', 'tibba', 'allanon', 'yaevis', 'lionora', 'thorwall']);
    // nur wenn alle sechs wirklich bei Thorwall sitzen; sonst vertröstet er auf den Abend am Feuer
    const opts = nodes.start.options.filter((o) => o.text === 'Lionora hat eine Frage, die ans Feuer gehört.');
    expect(opts.length).toBe(2);
    expect(opts.map((o) => o.goto).sort()).toEqual(['council1', 'council_later']);
    const scene = opts.find((o) => o.goto === 'council1')!;
    for (const id of ['milo', 'pelaios', 'tibba', 'allanon', 'yaevis', 'lionora']) expect(condText(scene.conditions)).toContain(`"${id}"`);
    expect(condText(scene.conditions)).not.toContain('"hour"');
    // Beiträge ändern sich mit abgeschlossenen Questlinien
    for (const id of ['council2', 'council4', 'council5', 'council6']) expect((nodes[id].text as unknown[]).length).toBe(2);
    expect(q.endings.default.reward?.items?.length).toBeGreaterThanOrEqual(5);
  });

  it('Lionora und Tibba: Die Questlinien führen zu den vorhandenen Texten und zur Alten Warte', () => {
    const flags = QUEST_MAP.q_lionora.stages[0].objectives.map((o) => (o.type === 'flag' ? o.flag : ''));
    expect(flags.sort()).toEqual(['main.chronicle_read', 'ruin.tablet_read']);
    // beide Flags setzt das Lesen der vorhandenen Texte
    const effects = JSON.stringify(EICHENFURT.readables.map((r) => r.effects ?? []));
    for (const f of flags) expect(effects).toContain(f);
    expect(QUEST_MAP.q_tibba.stages[0].objectives[0]).toMatchObject({ type: 'location', location: 'loc.ruin' });
    const mark = EICHENFURT.specials.find((s) => s.id === 'chk.tibba_mark')!;
    const ruin = EICHENFURT.locations.find((l) => l.id === 'loc.ruin')!;
    expect(Math.hypot(mark.pos[0] - ruin.pos[0], mark.pos[1] - ruin.pos[1])).toBeLessThan(ruin.radius);
  });
});
