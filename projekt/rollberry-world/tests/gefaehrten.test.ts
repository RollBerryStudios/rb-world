import { describe, expect, it } from 'vitest';
import { DIALOGS } from '../src/data/dialogs';
import { ITEM_MAP } from '../src/data/items';
import { NPCS } from '../src/data/npcs';
import { QUEST_MAP } from '../src/data/quests';
import { EICHENFURT } from '../src/data/world/eichenfurt';

/**
 * Die sieben Gefährten (Version 2.19): vorgegebene Figuren – Name, Volk, Klasse und Geschlecht sind verbindlich
 * (Vorgabe aus den Dateinamen der Porträts), das Aussehen folgt den Bildern.
 */
const COMPANY: { id: string; name: string; race: string; body: string; title: string }[] = [
  { id: 'yaevis', name: 'Yaevis', race: 'wood_elf', body: 'f', title: 'Waldläuferin' },
  { id: 'tibba', name: 'Tibba', race: 'gnome', body: 'f', title: 'Hexenmeisterin' },
  { id: 'thorwall', name: 'Thorwall', race: 'dwarf', body: 'm', title: 'Kleriker' },
  { id: 'pelaios', name: 'Pelaios', race: 'tiefling', body: 'm', title: 'Schurke' },
  { id: 'milo', name: 'Milo', race: 'halfling', body: 'm', title: 'Schurke' },
  { id: 'lionora', name: 'Lionora', race: 'high_elf', body: 'f', title: 'Magierin' },
  { id: 'allanon', name: 'Allanon', race: 'human', body: 'm', title: 'Druide' },
];

describe('Die sieben Gefährten', () => {
  const region = EICHENFURT;
  const ids = new Set(region.navNodes.map((n) => n.id));
  const npc = (id: string) => NPCS.find((n) => n.id === id)!;

  it.each(COMPANY)('$name: Name, Volk, Klasse und Geschlecht wie vorgegeben', (c) => {
    const n = npc(c.id);
    expect(n, c.id).toBeTruthy();
    expect(n.name).toBe(c.name);
    expect(n.title).toBe(c.title);
    expect(n.appearance.race).toBe(c.race);
    expect(String(n.appearance.bodyType)).toMatch(new RegExp(`^${c.body}`));
    expect(DIALOGS.some((d) => d.id === n.dialog && d.npc === c.id)).toBe(true);
  });

  it('Aussehen folgt den Porträts', () => {
    const a = (id: string) => npc(id).appearance;
    const eq = (id: string) => npc(id).equipment ?? {};
    expect(a('yaevis').hairStyle).toBe('long');
    expect(eq('yaevis').head).toBe('circlet_gold');
    expect(a('tibba').hairStyle).toBe('ponytail');
    expect(a('tibba').eyeColor).toBe('#8a5ad8');
    expect(eq('tibba').body).toBe('coat_ember');
    expect(a('thorwall').beardStyle).toBe('braided');
    expect(eq('thorwall').mainHand).toBe('warhammer');
    expect(a('pelaios').raceOptions.hornStyle).toBe('ram');
    expect(a('pelaios').raceOptions.eyeGlow).toBe('glow');
    expect(eq('pelaios').head).toBe('hood_shadow');
    expect(a('milo').hairStyle).toBe('wild');
    expect(a('milo').hairColor).toBe('#1c1410');
    expect(a('lionora').skin).toBe('#8fa6cc');
    expect(eq('lionora').mainHand).toBe('staff_rune');
    expect(a('allanon').hairStyle).toBe('curly');
    expect(a('allanon').beardStyle).toBe('stubble');
    for (const id of ['circlet_gold', 'coat_ember', 'hood_shadow', 'staff_rune', 'amulet_company']) expect(ITEM_MAP[id], id).toBeTruthy();
  });

  it('Lager am Ostufer: Ort auf der Karte, Feuer, drei Zelte, sieben Schlafrollen, Fuchs', () => {
    const loc = region.locations.find((l) => l.id === 'loc.camp')!;
    expect(loc.mapLabel).toBe(true);
    const near = (p: [number, number]): boolean => Math.hypot(p[0] - loc.pos[0], p[1] - loc.pos[1]) < loc.radius;
    const count = (type: string): number => region.props.filter((p) => p.type === type && near(p.pos)).length;
    expect(count('campfire_lit')).toBe(1);
    expect(count('camp_tent')).toBe(3);
    expect(count('bedroll')).toBe(7);
    expect((region.herds ?? []).filter((h) => h.kind === 'fox').length).toBe(1);
    expect(region.readables.some((r) => r.id === 'read.company_log')).toBe(true);
  });

  it('Tagesläufe: jeder schläft auf einer eigenen Schlafrolle, hat abends einen eigenen Platz am Feuer und ist tagsüber im Tal unterwegs', () => {
    const beds = new Set<string>();
    const seats = new Set<string>();
    for (const c of COMPANY) {
      const n = npc(c.id);
      for (const s of n.schedule) {
        expect(ids.has(s.node), `${c.id}: ${s.node}`).toBe(true);
        for (const w of s.wander ?? []) expect(ids.has(w), `${c.id}: ${w}`).toBe(true);
      }
      const bed = n.schedule.find((s) => s.activity === 'sleep')!;
      expect(bed.node).toMatch(/^camp\.b[1-7]$/);
      beds.add(bed.node);
      const seat = n.schedule.find((s) => /^camp\.f[1-7]$/.test(s.node))!;
      expect(seat, c.id).toBeTruthy();
      seats.add(seat.node);
      expect(n.schedule.some((s) => !s.node.startsWith('camp.'))).toBe(true);
    }
    expect(beds.size).toBe(7);
    expect(seats.size).toBe(7);
  });

  it('gleichzeitig steht nie mehr als eine Figur der Gefährten auf demselben Wegpunkt', () => {
    const at = (id: string, minute: number): string => {
      const sch = npc(id).schedule;
      let cur = sch[sch.length - 1];
      for (const s of sch) if (s.at <= minute) cur = s;
      return cur.node;
    };
    for (let m = 0; m < 1440; m += 15) {
      const seen = new Map<string, string>();
      for (const c of COMPANY) {
        const node = at(c.id, m);
        expect(seen.has(node), `${m}: ${c.id} und ${seen.get(node)} auf ${node}`).toBe(false);
        seen.set(node, c.id);
      }
    }
  });

  it('„Sieben am Feuer“: sieben Bekanntschaften, dann der Platz am Feuer; Lohn ist die Münze der Gefährten', () => {
    const q = QUEST_MAP.q_company;
    expect(q.giver).toBe('thorwall');
    const meet = q.stages.find((s) => s.id === 'meet')!;
    expect(meet.objectives.map((o) => (o.type === 'flag' ? o.flag : '')).sort()).toEqual(COMPANY.map((c) => `met.${c.id}`).sort());
    expect(q.endings.default.reward?.items).toEqual([{ id: 'amulet_company', qty: 1 }]);
    expect(ITEM_MAP.amulet_company.slot).toBe('amulet');
    // Abschluss nur abends am Feuer; tagsüber vertröstet Thorwall
    const hub = DIALOGS.find((d) => d.id === 'dlg.thorwall')!.nodes.start.options;
    const done = hub.filter((o) => o.text === 'Ich kenne jetzt alle sieben.');
    expect(done.length).toBe(2);
    expect(done.filter((o) => (o.effects ?? []).some((e) => e.type === 'completeQuest')).length).toBe(1);
  });

  /** Spielleitfaden (docs/GEFAEHRTEN.md): Jede Figur hat eine erkennbare erste Reaktion – der erste Satz beim ersten Ansprechen. */
  const FIRST: [string, RegExp, string][] = [
    ['milo', /zum Weg, dann zum Ufer.*wo es wieder hinausgeht/, 'schaut nach einem zweiten Ausgang'],
    ['pelaios', /was du zahlst und wann wir quitt sind/, 'prüft, wer den Preis zahlt'],
    ['tibba', /Blick bleibt einen Atemzug lang .* hängen.*Noch einmal von vorn/, 'die Unterbrechung durch das Zeichen'],
    ['thorwall', /für Fremde zuständig ist\. Weißt du, wer das ist\?/, 'fragt, wer zuständig ist'],
    ['allanon', /zieht einen heruntergebrochenen Ast.*Wo es etwas anzupacken gibt/, 'macht sich an die Arbeit'],
    ['yaevis', /Der Häher .* nur achtet im Dorf niemand auf ihn/, 'beobachtet, was andere übersehen'],
    ['lionora', /es fragt sonst niemand.*wer hat eigentlich gesehen/, 'stellt die Frage, die keiner gestellt hat'],
  ];
  const introText = (id: string): string => {
    const node = DIALOGS.find((d) => d.id === `dlg.${id}`)!.nodes.intro;
    return (node.text as { text: string }[]).map((t) => t.text).join(' ');
  };

  it.each(FIRST)('erste Reaktion von %s', (id, re, what) => {
    expect(introText(id), what).toMatch(re);
  });

  it('Eigennamen aus der Runde: Fyra ist die Füchsin, Sylthari wird nur genannt, die Königin erst nach dem Platz am Feuer', () => {
    const all = (id: string): string => JSON.stringify(DIALOGS.find((d) => d.id === `dlg.${id}`)!.nodes);
    expect(all('yaevis')).toContain('Lass Fyra zu dir kommen');
    expect(all('yaevis')).toContain('Sylthari');
    for (const c of COMPANY) expect(all(c.id), c.id).not.toMatch(/Funke|Lauscher|Shar\b/);
    // Tibbas Geheimnis: nur über die Vertrauensfrage, und die verlangt den abgeschlossenen Auftrag
    const tibba = DIALOGS.find((d) => d.id === 'dlg.tibba')!;
    const withQueen = Object.entries(tibba.nodes).filter(([, n]) => JSON.stringify(n.text).includes('Königin')).map(([k]) => k);
    expect(withQueen).toEqual(['queen']);
    const gate = tibba.nodes.pause.options.find((o) => o.goto === 'queen')!;
    expect(JSON.stringify(gate.conditions)).toContain('"quest":"q_company","status":"completed"');
    // Milos Geschenk und Pelaios’ Grenze
    expect(all('milo')).toContain('Nimm du’s. Ich wollte es eben noch.');
    expect(ITEM_MAP.glass_bead).toBeTruthy();
    const boy = DIALOGS.find((d) => d.id === 'dlg.pelaios')!.nodes.start.options.find((o) => o.goto === 'boy')!;
    expect(JSON.stringify(boy.conditions)).toContain('q_prisoner');
  });
});
