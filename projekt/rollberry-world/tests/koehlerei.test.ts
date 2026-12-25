import { describe, expect, it } from 'vitest';
import { DIALOGS } from '../src/data/dialogs';
import { ITEM_MAP } from '../src/data/items';
import { MERCHANTS } from '../src/data/merchants';
import { NPCS } from '../src/data/npcs';
import { QUEST_MAP } from '../src/data/quests';
import { EICHENFURT } from '../src/data/world/eichenfurt';
import { SHOW_FLAGS } from '../src/engine/world';

/** Köhlerei am Südforst (Version 2.10): neuer Ort, begehbare Hütte, Bewohner Ruprecht, Auftrag q_coal */

describe('Köhlerei am Südforst', () => {
  const region = EICHENFURT;

  it('Ort liegt im Spielfeld, steht auf der Karte und ist über einen Pfad an die Hohensteiner Straße angebunden', () => {
    const loc = region.locations.find((l) => l.id === 'loc.koehlerei')!;
    expect(loc).toBeTruthy();
    expect(loc.mapLabel).toBe(true);
    const ext = region.terrain.playExtent;
    expect(Math.abs(loc.pos[0])).toBeLessThan(ext);
    expect(Math.abs(loc.pos[1])).toBeLessThan(ext);
    const path = region.terrain.roads.find((r) => r.id === 'koehler_path')!;
    const road = region.terrain.roads.find((r) => r.id === 'se_road')!;
    // der Pfad beginnt auf einem Punkt der Straße und endet am Ort
    expect(road.points.some((p) => p[0] === path.points[0][0] && p[1] === path.points[0][1])).toBe(true);
    const end = path.points[path.points.length - 1];
    expect(Math.hypot(end[0] - loc.pos[0], end[1] - loc.pos[1])).toBeLessThan(loc.radius);
  });

  it('Köhlerhütte ist begehbar: Gebäude mit Innenraum gleicher ID, Schlafplatz und Tisch als Wegpunkte', () => {
    const b = region.buildings.find((x) => x.id === 'koehler_hut')!;
    expect(b.door.interior).toBe('koehler_hut');
    expect(region.areas.some((a) => a.id.endsWith('koehler_hut'))).toBe(true);
    const ids = new Set(region.navNodes.map((n) => n.id));
    for (const id of ['koehler.bed', 'koehler.table', 'koehler.hearth', 'koehler.kiln', 'koehler.yard', 'koehler.p0']) expect(ids.has(id), id).toBe(true);
  });

  it('Ruprecht: Tagesablauf nur über vorhandene Wegpunkte, Gespräch angemeldet', () => {
    const npc = NPCS.find((n) => n.id === 'ruprecht')!;
    const ids = new Set(region.navNodes.map((n) => n.id));
    for (const s of npc.schedule) expect(ids.has(s.node), s.node).toBe(true);
    expect(npc.schedule[0].at).toBe(0);
    expect(Object.values(DIALOGS as unknown as Record<string, { id: string }>).some((d) => d.id === npc.dialog)).toBe(true);
  });

  it('Auftrag q_coal: genug Fundorte, Meiler setzt das Ziel-Flag und nimmt den Zunder, Belohnung einmalig am Ende', () => {
    const q = QUEST_MAP.q_coal;
    expect(q.stages.map((s) => s.id)).toEqual(['gather', 'light', 'report']);
    const need = (q.stages[0].objectives[0] as { count?: number }).count ?? 0;
    const found = region.pickups.filter((p) => p.item === 'tinder').reduce((a, p) => a + p.qty, 0);
    expect(need).toBe(3);
    expect(found).toBeGreaterThanOrEqual(need + 2);
    expect(ITEM_MAP.tinder.category).toBe('material');
    const kiln = region.specials.find((s) => s.id === 'chk.kiln')!;
    expect(kiln.action?.effects).toEqual([{ type: 'takeItem', item: 'tinder', qty: 3 }, { type: 'setFlag', flag: 'q_coal.lit' }]);
    // jeder Weg setzt die Stufe „Entzünden“ voraus – vorher lässt sich der Meiler nicht anstecken
    for (const w of kiln.action!.ways) expect(w.requires).toContainEqual({ quest: 'q_coal', stage: ['light'] });
    expect(q.endings.default.reward).toMatchObject({ gold: 35, xp: 130 });
    // Fundorte liegen im Südforst, südlich der Hütte
    for (const p of region.pickups.filter((x) => x.item === 'tinder')) expect(p.pos[1]).toBeGreaterThan(84);
  });
});

/** Steinkreis, Altes Zollhaus und Kohlelieferung (Version 2.11) */
describe('Steinkreis, Zollhaus, Kohlelieferung', () => {
  const region = EICHENFURT;
  const navIds = new Set(region.navNodes.map((n) => n.id));

  it('zwei neue Orte auf der Karte; Steinkreis liegt auf einer Lichtung im Südforst, Zollhaus an der Hohensteiner Straße', () => {
    const circle = region.locations.find((l) => l.id === 'loc.stonecircle')!;
    const toll = region.locations.find((l) => l.id === 'loc.tollhouse')!;
    expect(circle.mapLabel && toll.mapLabel).toBe(true);
    expect(region.terrain.clearings.some((c) => Math.hypot(c.pos[0] - circle.pos[0], c.pos[1] - circle.pos[1]) < 2 && c.radius >= 8)).toBe(true);
    const trail = region.terrain.roads.find((r) => r.id === 'circle_trail')!;
    const end = trail.points[trail.points.length - 1];
    expect(Math.hypot(end[0] - circle.pos[0], end[1] - circle.pos[1])).toBeLessThan(circle.radius);
    const b = region.buildings.find((x) => x.id === 'tollhouse')!;
    expect(b.door.interior).toBe('tollhouse');
    expect(Math.hypot(b.pos[0] - toll.pos[0], b.pos[1] - toll.pos[1])).toBeLessThan(toll.radius);
  });

  it('Gundula: Tagesablauf über vorhandene Wegpunkte; Wegenetz reicht von der Straße bis zum Kreis', () => {
    const npc = NPCS.find((n) => n.id === 'gundula')!;
    for (const s of npc.schedule) expect(navIds.has(s.node), s.node).toBe(true);
    for (const id of ['toll.r1', 'toll.r2', 'toll.yard', 'toll.gate', 'circle.t1', 'circle.t2', 'circle.edge']) expect(navIds.has(id), id).toBe(true);
    // Abstände entlang der Kette bleiben unter der Verbindungsweite des Wegenetzes (26 m)
    const pos = (id: string): [number, number] => region.navNodes.find((n) => n.id === id)!.pos as [number, number];
    for (const [a, b] of [['koehler.p0', 'toll.r1'], ['toll.r1', 'toll.r2'], ['toll.r2', 'toll.yard'], ['koehler.yard', 'circle.t1'], ['circle.t1', 'circle.t2'], ['circle.t2', 'circle.edge']]) {
      expect(Math.hypot(pos(a)[0] - pos(b)[0], pos(a)[1] - pos(b)[1]), `${a}–${b}`).toBeLessThan(26);
    }
  });

  it('q_circle: Abreiben braucht den Kohlestift und gibt die Abreibung; zwei Enden mit eigener Belohnung', () => {
    const q = QUEST_MAP.q_circle;
    expect(q.stages.map((s) => s.id)).toEqual(['find', 'rub', 'read']);
    expect(Object.keys(q.endings).sort()).toEqual(['archive', 'oath']);
    const stone = region.specials.find((s) => s.id === 'chk.circle_stone')!;
    for (const w of stone.action!.ways) expect(w.requires).toContainEqual({ hasItem: 'charcoal_stick' });
    expect(stone.action!.effects).toContainEqual({ type: 'giveItem', item: 'stone_rubbing' });
    expect(stone.action!.effects).toContainEqual({ type: 'setFlag', flag: 'q_circle.rubbed' });
    for (const id of ['charcoal_stick', 'stone_rubbing', 'charcoal_sack']) expect(ITEM_MAP[id].category, id).toBe('quest');
    expect(q.endings.archive.reward?.gold).toBeGreaterThan(q.endings.oath.reward?.gold ?? 0);
    expect(q.endings.oath.reward?.xp).toBeGreaterThan(q.endings.archive.reward?.xp ?? 0);
  });

  it('q_delivery: eine Stufe, Abschluss bei Thorgrim', () => {
    const q = QUEST_MAP.q_delivery;
    expect(q.giver).toBe('ruprecht');
    expect(q.stages).toHaveLength(1);
    expect(q.stages[0].objectives[0]).toMatchObject({ type: 'flag', flag: 'thorgrim.coal_delivered' });
    expect(q.endings.default.reward).toMatchObject({ gold: 30, xp: 110 });
  });
});

/** „Was Hadmar versprach“ (Version 2.12): Ilvara am Steinkreis, drei Pfänder von drei Bewohnern, zwei Enden */
describe('Was Hadmar versprach', () => {
  const region = EICHENFURT;

  it('Ilvara erscheint erst, wenn der Vertrag gelesen ist, und steht im Steinkreis', () => {
    const npc = NPCS.find((n) => n.id === 'ilvara')!;
    expect(npc.presentWhen).toEqual([{ flag: 'gundula.translated' }]);
    const node = region.navNodes.find((n) => n.id === npc.schedule[0].node)!;
    const circle = region.locations.find((l) => l.id === 'loc.stonecircle')!;
    const d = Math.hypot(node.pos[0] - circle.pos[0], node.pos[1] - circle.pos[1]);
    // im Kreis (Radius 4,6 m), aber nicht im Mittelstein
    expect(d).toBeLessThan(4.2);
    expect(d).toBeGreaterThan(1.2);
  });

  it('q_oath: drei Pfänder als Ziele der ersten Stufe, zwei Enden; das großzügigere Ende gibt weniger Gold, mehr Erfahrung und das Blatt', () => {
    const q = QUEST_MAP.q_oath;
    expect(q.stages.map((s) => s.id)).toEqual(['gather', 'renew']);
    expect(q.stages[0].objectives.map((o) => (o as { item?: string }).item)).toEqual(['ember_pot', 'council_seal', 'oath_copy']);
    for (const id of ['ember_pot', 'council_seal', 'oath_copy']) expect(ITEM_MAP[id].category, id).toBe('quest');
    const { renewed, yielded } = q.endings;
    expect(renewed.reward?.gold).toBeGreaterThan(yielded.reward?.gold ?? 0);
    expect(yielded.reward?.xp).toBeGreaterThan(renewed.reward?.xp ?? 0);
    expect(yielded.reward?.items).toEqual([{ id: 'amulet_leaf', qty: 1 }]);
    expect(ITEM_MAP.amulet_leaf.slot).toBe('amulet');
  });

  it('Lesestoff: Zollbuch im Zollhaus und Kerbholz in der Köhlerhütte erzählen die Vorgeschichte', () => {
    const ledger = region.readables.find((r) => r.id === 'read.toll_ledger')!;
    const tally = region.readables.find((r) => r.id === 'read.kiln_tally')!;
    expect(ledger.area.endsWith('tollhouse')).toBe(true);
    expect(tally.area.endsWith('koehler_hut')).toBe(true);
    expect(ledger.text).toContain('Erdrutsch am Pass');
    expect(tally.text).toContain('Frühjahr – Steine');
  });
});

/** Folgen des erneuerten Vertrags (Version 2.13): Salzfuhrmann am Zollhaus, tägliche Pflege des Kreises */
describe('Nach dem Vertrag', () => {
  const region = EICHENFURT;

  it('Marek kommt erst nach erneuertem Vertrag, steht am Zollhaus und handelt mit vorhandener Ware', () => {
    const npc = NPCS.find((n) => n.id === 'marek')!;
    expect(npc.presentWhen).toEqual([{ quest: 'q_oath', status: 'completed' }]);
    const ids = new Set(region.navNodes.map((n) => n.id));
    for (const s of npc.schedule) expect(ids.has(s.node), s.node).toBe(true);
    const m = MERCHANTS.find((x) => x.id === npc.merchant)!;
    expect(m.npc).toBe('marek');
    for (const st of m.stock) expect(ITEM_MAP[st.item], st.item).toBeTruthy();
    for (const id of ['rock_salt', 'salt_pretzel', 'smoked_sausage']) {
      expect(ITEM_MAP[id].category, id).toBe('consumable');
      expect(m.stock.some((st) => st.item === id), id).toBe(true);
    }
  });

  it('Kreis halten: wiederholbar, aber nur einmal am Tag und erst nach dem Vertrag', () => {
    const tend = region.specials.find((s) => s.id === 'chk.circle_tend')!;
    expect(tend.action?.repeatable).toBe(true);
    const way = tend.action!.ways[0];
    expect(way.requires).toContainEqual({ quest: 'q_oath', status: 'completed' });
    expect(way.requires).toContainEqual({ notFlag: 'daily.circle_tended' });
    expect(way.effects).toEqual([{ type: 'setFlag', flag: 'daily.circle_tended' }]);
    // liegt innerhalb des Kreises, aber nicht auf dem Mittelstein
    const d = Math.hypot(tend.pos[0] - 140, tend.pos[1] - 108);
    expect(d).toBeGreaterThan(2);
    expect(d).toBeLessThan(4.2);
  });
});

/** Weltobjekte, die erst mit dem Spielstand erscheinen (Version 2.14) */
describe('Salzwagen am Zollhaus', () => {
  it('erscheint mit dem erneuerten Vertrag: gleiches Flag für Sichtbarkeit und Benutzbarkeit; „Kreis halten“ erst danach', () => {
    const region = EICHENFURT;
    const wagon = region.specials.find((s) => s.id === 'obj.salt_wagon')!;
    expect(SHOW_FLAGS['obj.salt_wagon']).toBe('ilvara.oath_done');
    expect(wagon.when).toEqual([{ flag: 'ilvara.oath_done' }]);
    expect(wagon.action?.repeatable).toBe(true);
    const toll = region.locations.find((l) => l.id === 'loc.tollhouse')!;
    expect(Math.hypot(wagon.pos[0] - toll.pos[0], wagon.pos[1] - toll.pos[1])).toBeLessThan(toll.radius + 2);
    const tend = region.specials.find((s) => s.id === 'chk.circle_tend')!;
    expect(tend.when).toEqual([{ quest: 'q_oath', status: 'completed' }]);
  });
});

/** „Salz für das Tal“ (Version 2.15): drei Bestellungen aus dem Dorf, danach Fuhrmannspreise */
describe('Salz für das Tal', () => {
  it('drei Bestellungen als Ziele, Abschluss bei Marek, dauerhaft bessere Preise', () => {
    const q = QUEST_MAP.q_salt;
    expect(q.giver).toBe('marek');
    expect(q.stages.map((s) => s.id)).toEqual(['ask', 'report']);
    expect(q.stages[0].objectives.map((o) => (o as { flag?: string }).flag)).toEqual(['thorgrim.salt_order', 'mirella.salt_order', 'elinor.salt_order']);
    expect(q.endings.default.reward?.items).toEqual([{ id: 'rock_salt', qty: 2 }]);
    const m = MERCHANTS.find((x) => x.id === 'merchant.salt')!;
    expect(m.flagModifiers).toEqual([{ flag: 'marek.grateful', markup: 0.85, label: 'Fuhrmannspreis' }]);
  });
});

/** „Antwort aus dem Archiv“ (Version 2.16): Brief von Marek zu Gundula, Nachricht an Ilvara */
describe('Antwort aus dem Archiv', () => {
  it('folgt auf „Salz für das Tal“: Brief zustellen, dann Ilvara vom zweiten Kreis berichten', () => {
    const q = QUEST_MAP.q_reply;
    expect(q.giver).toBe('marek');
    expect(q.stages.map((s) => s.id)).toEqual(['deliver', 'tell']);
    expect(q.stages.map((s) => (s.objectives[0] as { flag?: string }).flag)).toEqual(['gundula.read_reply', 'ilvara.knows_second']);
    expect(ITEM_MAP.archive_letter.category).toBe('quest');
    expect(q.endings.default.reward).toMatchObject({ gold: 15, xp: 180 });
  });
});

/** Weiler Lindenbruch (Version 2.18): zwei begehbare Häuser, zwei Bewohnerinnen, Herde und Hühner, Auftrag q_wool */
describe('Weiler Lindenbruch', () => {
  const region = EICHENFURT;
  const ids = new Set(region.navNodes.map((n) => n.id));

  it('Ort an der Weststraße mit zwei begehbaren Häusern, Schafen und Hühnern', () => {
    const loc = region.locations.find((l) => l.id === 'loc.hamlet')!;
    expect(loc.mapLabel).toBe(true);
    for (const id of ['weaver_house', 'shepherd_hut']) {
      const b = region.buildings.find((x) => x.id === id)!;
      expect(b.door.interior).toBe(id);
      expect(Math.hypot(b.pos[0] - loc.pos[0], b.pos[1] - loc.pos[1])).toBeLessThan(loc.radius);
    }
    const near = (h: { area: [number, number][] }): boolean => h.area.some((p) => Math.hypot(p[0] - loc.pos[0], p[1] - loc.pos[1]) < 30);
    expect((region.herds ?? []).filter((h) => h.kind === 'sheep' && near(h as never)).length).toBe(1);
    expect((region.herds ?? []).filter((h) => h.kind === 'chicken' && near(h as never)).length).toBe(1);
  });

  it('Hilde geht vormittags zum Markt von Eichenfurt, Alma steht tagsüber bei der Herde', () => {
    const hilde = NPCS.find((n) => n.id === 'hilde')!;
    const alma = NPCS.find((n) => n.id === 'alma')!;
    for (const s of [...hilde.schedule, ...alma.schedule]) expect(ids.has(s.node), s.node).toBe(true);
    expect(hilde.schedule.some((s) => s.node.startsWith('market.'))).toBe(true);
    expect(alma.schedule.filter((s) => s.node === 'hamlet.meadow').length).toBe(2);
  });

  it('q_wool: Glocke finden, Wolle holen, Umhang als Belohnung', () => {
    const q = QUEST_MAP.q_wool;
    expect(q.stages.map((s) => s.id)).toEqual(['bell', 'alma', 'weave']);
    expect(region.pickups.some((p) => p.item === 'sheep_bell')).toBe(true);
    expect(ITEM_MAP.cloak_wool.slot).toBe('cloak');
    expect(ITEM_MAP.fleece.category).toBe('material');
    expect(ITEM_MAP.sheep_bell.icon.shape).toBe('bell');
    expect(region.props.some((p) => p.type === 'linden_tree')).toBe(true);
    expect(q.endings.default.reward?.items).toEqual([{ id: 'cloak_wool', qty: 1 }]);
  });
});

/** Hausierer Brakk (Version 2.18): zieht jeden Tag durchs Tal, handelt aus der Kiepe, erzählt Gerüchte */
describe('Hausierer Brakk', () => {
  const brakk = NPCS.find((n) => n.id === 'brakk')!;
  const ids = new Set(EICHENFURT.navNodes.map((n) => n.id));

  it('Tageslauf führt über Lindenbruch, Markt und Wegkreuz in den Goldenen Krug', () => {
    for (const s of brakk.schedule) {
      expect(ids.has(s.node) || s.node.startsWith('home.'), s.node).toBe(true);
      for (const w of s.wander ?? []) expect(ids.has(w), w).toBe(true);
    }
    const nodes = brakk.schedule.map((s) => s.node);
    expect(nodes).toEqual(expect.arrayContaining(['hamlet.bench', 'market.s', 'road.fork', 'tavern.seat8']));
  });

  it('handelt aus der Kiepe und kennt Gerüchte zu Weststraße, Südforst und Hohensteiner Straße', () => {
    const m = MERCHANTS.find((x) => x.id === 'merchant.pedlar')!;
    expect(m.npc).toBe('brakk');
    expect(m.stock.length).toBeGreaterThanOrEqual(6);
    const d = DIALOGS.find((x) => x.id === 'dlg.brakk')!;
    for (const n of ['news_west', 'news_south', 'news_east']) {
      const texts = d.nodes[n].text as { when?: unknown[] }[];
      expect(texts.length).toBeGreaterThanOrEqual(3);
      // letzte Variante ohne Bedingung: Es gibt immer eine Antwort
      expect(texts[texts.length - 1].when).toBeUndefined();
    }
  });
});

