import { describe, expect, it } from 'vitest';
import { BARKS, type BarkDef } from '../src/data/barks';
import { NPCS } from '../src/data/npcs';
import { defaultAppearance } from '../src/data/races';
import { EICHENFURT } from '../src/data/world/eichenfurt';
import { BarkSystem, type BarkContext, type BarkNpc } from '../src/engine/ambient/barks';
import { hourIn, placeMatches } from '../src/systems/conditions';
import { createNewGame } from '../src/systems/newgame';
import type { GameState } from '../src/systems/state';

/**
 * Zurufe setzen nur voraus, was ihre Filter sicherstellen (Version 2.24, globale Nachprüfung).
 *
 * Anlass: Zurufe hingen an groben Tageszeiten. Hilde rief „Fass ruhig an“ auf der Landstraße, Alma „Hadmar! Nicht
 * dorthin!“ am Herd ihrer Hütte, Jasper fragte im Krug, ob man die Kreise auf dem Wasser sehe, Ruprecht warnte vor dem
 * heißen Boden eines Meilers, der kalt war, und Berthold bat Gäste herein, die schon drinnen standen.
 */
function game(): GameState {
  return createNewGame({ name: 'Test', appearance: defaultAppearance('human'), outfitId: 'traveler', id: 't', now: '2026-01-01T00:00:00.000Z', hero: { classId: 'fighter', background: 'folk_hero', bonusTalent: 'natur' } });
}
const ctx = (state: GameState, over: Partial<BarkContext> = {}): BarkContext => ({ state, playerArea: 'eichenfurt.exterior', playerPos: { x: 0, y: 0, z: 0 }, minute: 12 * 60, weather: 'clear', inside: false, danger: false, blocked: false, ...over });
const npc = (id: string, over: Partial<BarkNpc> = {}): BarkNpc => ({ id, area: 'eichenfurt.exterior', x: 20, y: 0, z: 0, activity: 'idle', talking: false, voice: 1, place: null, walking: false, ...over });
const texts = (list: BarkDef[]) => list.map((b) => b.text);

describe('Zurufe: Filter für Ort, Stunde und Unterwegssein', () => {
  const sys = new BarkSystem();
  const s = game();

  it('`at`: nur an diesem Ort – unterwegs nie', () => {
    const cry = 'Lindenbrucher Tuch! Zweimal gewalkt, hält dreißig Winter!';
    expect(texts(sys.candidates(npc('hilde', { place: 'market.stall2' }), ctx(s)))).toContain(cry);
    expect(texts(sys.candidates(npc('hilde', { place: 'weaver.wheel' }), ctx(s)))).not.toContain(cry);
    expect(texts(sys.candidates(npc('hilde', { place: null, walking: true }), ctx(s)))).not.toContain(cry);
  });

  it('`at` mit Präfix: Almas Herde gibt es nur auf der Weide', () => {
    const cry = 'Hadmar! Nicht dorthin!';
    expect(texts(sys.candidates(npc('alma', { place: 'hamlet.meadow_w' }), ctx(s)))).toContain(cry);
    expect(texts(sys.candidates(npc('alma', { place: 'shepherd.hearth' }), ctx(s, { inside: true })))).not.toContain(cry);
  });

  it('`walking`: Hilde klagt nur unterwegs über den Weg', () => {
    const cry = 'Der Weg ins Dorf ist jeden Morgen gleich lang. Leider.';
    expect(texts(sys.candidates(npc('hilde', { walking: true }), ctx(s, { minute: 8 * 60 })))).toContain(cry);
    expect(texts(sys.candidates(npc('hilde', { place: 'market.stall2' }), ctx(s, { minute: 9.8 * 60 })))).not.toContain(cry);
  });

  it('`hour`: feiner als die Tageszeit, auch über Mitternacht', () => {
    const cry = 'Sechs schlafen. Einer wacht.';
    const at = (h: number) => texts(sys.candidates(npc('pelaios', { place: 'camp.lookout', activity: 'guard' }), ctx(s, { minute: h * 60 })));
    expect(at(23.5)).toContain(cry);
    expect(at(0.5)).toContain(cry);
    expect(at(22.3)).not.toContain(cry); // Milo geht erst um halb elf schlafen
    expect(at(2)).not.toContain(cry);
    expect(hourIn(23 * 60, [22, 2])).toBe(true);
    expect(placeMatches('camp.*', 'camp.lookout')).toBe(true);
    expect(placeMatches('camp.*', null)).toBe(false);
  });

  it('Ruprechts Meiler ist kalt, bis er neu entzündet wird', () => {
    const hot = 'Bleib auf dem Weg. Der Boden um den Meiler ist heiß.';
    const at = npc('ruprecht', { place: 'koehler.kiln' });
    expect(texts(sys.candidates(at, ctx(s)))).not.toContain(hot);
    const lit = game();
    lit.world.flags['q_coal.lit'] = true;
    expect(texts(sys.candidates(at, ctx(lit)))).toContain(hot);
  });
});

describe('Zurufe: Regeln für die Texte', () => {
  const NODES = new Set(EICHENFURT.navNodes.map((n) => n.id));

  it('jeder Ort in `at` gibt es wirklich, und die Figur kommt laut Tagesplan dorthin', () => {
    const bad: string[] = [];
    for (const b of BARKS) {
      if (!b.at) continue;
      const def = NPCS.find((n) => n.id === b.npc);
      const planned = new Set(def?.schedule.flatMap((e) => [e.node, ...(e.wander ?? [])]) ?? []);
      for (const p of typeof b.at === 'string' ? [b.at] : b.at) {
        const hits = [...NODES].filter((n) => placeMatches(p, n));
        if (!hits.length) bad.push(`${b.id}: Ort ${p} gibt es nicht`);
        else if (def && !hits.some((n) => planned.has(n))) bad.push(`${b.id}: ${b.npc} ist laut Tagesplan nie in ${p}`);
      }
    }
    expect(bad).toEqual([]);
  });

  /**
   * Wörter, die einen Ort, eine Tätigkeit oder etwas Sichtbares voraussetzen. Solche Zurufe brauchen einen Filter, der
   * das sicherstellt (`at`, `activity`, `place`, `walking`) – oder eine Figur, die ihren Platz nie verlässt.
   */
  const CUES = /\bhier\b|\bherein\b|Setz dich|Fass ruhig an|Fass mal|Sieh dir|Siehst du|Hörst du|Schau dir|Tritt ein|Komm rein|\bda drüben\b|bis hierher|auf dem Wasser|am Wegkreuz|unter der Linde|Feierabend/i;
  /** Figuren mit festem Platz (verlassen ihn den ganzen Tag nicht) und der Wirt, der den Krug nie verlässt */
  const FIXED = new Set(['berthold', 'ilvara', 'till_captive', 'ida', 'ruprecht', 'gundula', 'marek']);
  /** geprüft und in Ordnung, obwohl ein Stichwort vorkommt (Begründung je Zeile) */
  const OK = new Set([
    'Hörst du den Häher? Am Waldrand bewegt sich etwas.', // Yaevis, tagsüber: Sie ist dann im Wald oder auf dem Weg dorthin
    'Wie macht ihr das hier? Zeig es mir.', // Allanon fragt überall so – „hier“ meint das Tal
    'Die Blicke hier gewöhnst du dir ab – irgendwann.', // „hier“ = im Dorf
    'Eine von uns. Die Blicke hier gewöhnst du dir ab – irgendwann.',
    'Hörst du das? Der Amboss klingt wieder, wie er soll.', // Thorgrim nach der Hauptgeschichte: der Klang trägt durchs Dorf
    'Du kennst dich mit Kräutern aus? Dann schau dir meine Salbeibeete an.', // Einladung, kein Hinweis auf etwas im Bild
    'Thorwall. Wer ist hier zuständig?', // nur vor dem ersten Gespräch; „hier“ = im Dorf
  ]);

  it('was einen Ort oder eine Tätigkeit voraussetzt, hängt an einem Filter', () => {
    const bad: string[] = [];
    for (const b of BARKS) {
      if (!CUES.test(b.text) || OK.has(b.text) || FIXED.has(b.npc)) continue;
      if (b.at || b.activity || b.place || b.walking !== undefined) continue;
      bad.push(`${b.id} (${b.npc}): ${b.text}`);
    }
    expect(bad).toEqual([]);
  });

  it('kein Zuruf redet die Spielfigur auf etwas an, das sie nicht getan hat („Halt das ins Licht“, „Zeig es mir noch einmal“)', () => {
    const bad = BARKS.filter((b) => /noch einmal\b.*\bLangsam|Halt das ins Licht|Wo wurde es gefunden/.test(b.text)).map((b) => `${b.id}: ${b.text}`);
    expect(bad).toEqual([]);
  });

  it('jede Figur hat an jedem ihrer Aufenthaltsorte noch etwas zu sagen', () => {
    const sys = new BarkSystem();
    const s = game();
    const bad: string[] = [];
    for (const def of NPCS) {
      if (def.id === 'till_captive') continue;
      for (const e of def.schedule) {
        if (e.activity === 'sleep' || e.when) continue;
        const node = EICHENFURT.navNodes.find((n) => n.id === e.node)!;
        if (node.area === 'offstage') continue;
        const next = def.schedule.filter((x) => !x.when && x.at > e.at).sort((a, b) => a.at - b.at)[0];
        const minute = (e.at + (next ? next.at : e.at + 120)) / 2;
        const list = sys.candidates(npc(def.id, { place: e.node, activity: e.activity, area: node.area }), ctx(s, { minute, inside: node.area !== 'eichenfurt.exterior' }));
        if (list.length < 2) bad.push(`${def.id} @ ${e.node} (${(minute / 60).toFixed(1)} Uhr): nur ${list.length}`);
      }
    }
    expect(bad).toEqual([]);
  });
});
