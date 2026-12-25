import { describe, expect, it } from 'vitest';
import { NPCS } from '../src/data/npcs';
import type { NavNodeDef, NpcDef, ScheduleEntry } from '../src/data/types';
import { EICHENFURT } from '../src/data/world/eichenfurt';
import { CollisionWorld } from '../src/world/collision';
import { buildingColliders, deckColliders, interiorColliders, propColliders } from '../src/world/footprints';
import { buildRegionNavGraph } from '../src/world/navigation';

/**
 * Tagespläne ALLER Figuren gegen die wirklichen Wege geprüft (Version 2.24, globale Nachprüfung).
 *
 * Anlass: Die Uhr läuft sechzigmal so schnell wie die Beine (eine Spielminute je Sekunde, Gehen 1,35 m/s). Ein Weg
 * quer durchs Dorf dauert eine Spielstunde, nach Lindenbruch fast zwei. Pläne, die das nicht einrechnen, versprechen
 * Dinge, die nie zu sehen sind: Wendel kam mittags nie zu Hause an, Brakka stand acht Minuten an der Koppel, Rosa
 * stand auf dem Markt IN Tilda, und Texte nannten Zeiten, zu denen die Figur noch unterwegs war.
 *
 * Regeln:
 *  T1  Jeder Weg im Plan existiert.
 *  T2  Wer irgendwo hingeht, kommt an und bleibt mindestens 20 Spielminuten.
 *  T3  Zwei Figuren stehen nie zur selben Zeit auf demselben Fleck (auch nicht eine feste auf dem Punkt einer Runde).
 *  T4  Tätigkeit und Platz passen zusammen (sitzen nur auf Sitzen, auf Sitzen nicht herumstehen).
 *  T5  Was Texte über Aufenthaltsorte sagen, stimmt mit dem Plan überein (Tabelle unten).
 */
const EXT = 'eichenfurt.exterior';
const WALK_SPEED = 1.35;
const DAY = 1440;
const H = (h: number) => h * 60;
const hm = (m: number) => `${Math.floor((((m % DAY) + DAY) % DAY) / 60)}:${String(Math.floor((((m % DAY) + DAY) % DAY) % 60)).padStart(2, '0')}`;

const worlds = new Map<string, CollisionWorld>();
worlds.set(EXT, new CollisionWorld([...buildingColliders(EICHENFURT), ...propColliders(EICHENFURT), ...deckColliders(EICHENFURT)]));
for (const a of EICHENFURT.areas) if (a.interior) worlds.set(a.id, new CollisionWorld(interiorColliders(a.interior)));
const graph = buildRegionNavGraph(EICHENFURT, (a) => worlds.get(a) ?? null);
const NODE = new Map<string, NavNodeDef>(EICHENFURT.navNodes.map((n) => [n.id, n]));
const offstage = (id: string) => NODE.get(id)?.area === 'offstage';

function walkMinutes(from: string, to: string): number {
  if (from === to) return 0;
  const path = graph.findPath(from, to);
  if (!path) return NaN;
  let m = 0;
  for (let i = 0; i + 1 < path.length; i++) {
    const a = NODE.get(path[i])!;
    const b = NODE.get(path[i + 1])!;
    if (a.area === 'offstage' || b.area === 'offstage') continue; // im Haus verschwinden kostet keine Zeit
    m += a.area === b.area ? Math.hypot(a.pos[0] - b.pos[0], a.pos[1] - b.pos[1]) / WALK_SPEED : 2;
  }
  return m;
}

interface Stay {
  npc: string;
  /** Knoten des Eintrags (bei Runden der erste Punkt) */
  node: string;
  /** alle Punkte, an denen die Figur in dieser Zeit stehen kann */
  nodes: string[];
  round: boolean;
  activity: string;
  /** Ankunft und Aufbruch in Minuten; `to` kann über 1440 liegen */
  from: number;
  to: number;
  walk: number;
}

/** Aufenthalte eines Tages: Einträge nach Zeit, gleiche Orte verschmolzen, Ankunft = Aufbruch + Wegzeit */
function stays(def: NpcDef, withStory = false): Stay[] {
  let list: ScheduleEntry[] = def.schedule.filter((e) => withStory || !e.when);
  if (withStory) {
    // bei gleicher Zeit gewinnt der spätere Eintrag (wie `activeEntry`)
    list = list.filter((e, i) => !list.some((o, j) => j > i && o.at === e.at));
  }
  const sorted = [...list].sort((a, b) => a.at - b.at);
  const same = (a: ScheduleEntry, b: ScheduleEntry) => a.node === b.node && (a.wander ?? []).join() === (b.wander ?? []).join();
  // zyklisch verschmelzen: Der Tag beginnt beim ersten Ortswechsel
  const start = sorted.findIndex((e, i) => !same(e, sorted[(i + sorted.length - 1) % sorted.length]));
  if (start < 0) return [{ npc: def.id, node: sorted[0].node, nodes: sorted[0].wander ?? [sorted[0].node], round: !!sorted[0].wander?.length, activity: sorted[0].activity, from: 0, to: DAY, walk: 0 }];
  const merged: ScheduleEntry[] = [];
  for (let k = 0; k < sorted.length; k++) {
    const e = sorted[(start + k) % sorted.length];
    if (merged.length && same(merged[merged.length - 1], e)) continue;
    merged.push(e);
  }
  return merged.map((e, i) => {
    const prev = merged[(i + merged.length - 1) % merged.length];
    const next = merged[(i + 1) % merged.length];
    // von einer Runde aus zählt der ungünstigste Punkt
    const walk = Math.max(...(prev.wander?.length ? prev.wander : [prev.node]).map((p) => walkMinutes(p, e.node)));
    let to = next.at;
    while (to <= e.at) to += DAY;
    return { npc: def.id, node: e.node, nodes: e.wander?.length ? e.wander : [e.node], round: !!e.wander?.length, activity: e.activity, from: e.at + walk, to, walk };
  });
}

const ALL = NPCS.map((n) => ({ def: n, base: stays(n), story: n.schedule.some((e) => e.when) ? stays(n, true) : null }));

/** Überlappung zweier Aufenthalte in Minuten (Tageskreis) */
function overlap(a: Stay, b: Stay): number {
  let best = 0;
  for (const shift of [-DAY, 0, DAY]) best = Math.max(best, Math.min(a.to, b.to + shift) - Math.max(a.from, b.from + shift));
  return best;
}

describe('Tagespläne: Wege, Ankunft und Aufenthalt', () => {
  it('T1/T2: jeder Weg existiert, jede Figur kommt an und bleibt mindestens 20 Minuten', () => {
    const bad: string[] = [];
    for (const { def, base, story } of ALL) {
      for (const [label, list] of [['', base], [' (Geschichte)', story]] as const) {
        if (!list || list.length < 2) continue;
        for (const s of list) {
          if (Number.isNaN(s.walk)) bad.push(`${def.id}${label}: kein Weg nach ${s.node}`);
          else if (s.to - s.from < 20) bad.push(`${def.id}${label}: ${s.node} – an ${hm(s.from)}, weiter ${hm(s.to)} (Weg ${s.walk.toFixed(0)} min)`);
        }
      }
    }
    expect(bad).toEqual([]);
  });

  it('T2: niemand ist länger als gut zwei Stunden am Stück unterwegs', () => {
    const bad: string[] = [];
    for (const { def, base } of ALL) for (const s of base) if (s.walk > 135) bad.push(`${def.id} → ${s.node}: ${s.walk.toFixed(0)} min`);
    expect(bad).toEqual([]);
  });
});

describe('Tagespläne: Plätze', () => {
  it('T3: zwei Figuren stehen nie gleichzeitig auf demselben Fleck', () => {
    const bad: string[] = [];
    const lists = ALL.flatMap(({ def, base, story }) => [{ id: def.id, list: base }, ...(story ? [{ id: def.id, list: story }] : [])]);
    for (let i = 0; i < lists.length; i++) {
      for (let j = i + 1; j < lists.length; j++) {
        if (lists[i].id === lists[j].id) continue;
        for (const a of lists[i].list) {
          for (const b of lists[j].list) {
            if (a.round && b.round) continue; // Runden weichen einander aus (NpcSystem.occupied)
            if (a.activity === 'sleep' && b.activity === 'sleep') continue; // Ehebett der Mahlsteins: zwei Hälften, 80 cm
            const o = overlap(a, b);
            if (o <= 0) continue;
            for (const na of a.nodes) {
              for (const nb of b.nodes) {
                if (offstage(na) || offstage(nb)) continue;
                const pa = NODE.get(na)!;
                const pb = NODE.get(nb)!;
                if (pa.area !== pb.area) continue;
                const d = Math.hypot(pa.pos[0] - pb.pos[0], pa.pos[1] - pb.pos[1]);
                if (d < 0.9) bad.push(`${a.npc} (${na}) und ${b.npc} (${nb}): ${o.toFixed(0)} min gleichzeitig, Abstand ${d.toFixed(2)} m`);
              }
            }
          }
        }
      }
    }
    expect([...new Set(bad)]).toEqual([]);
  });

  it('T4: gesessen wird nur auf Sitzen – und auf Sitzen steht niemand herum', () => {
    const bad: string[] = [];
    // Oswin steht als Gnom hinter dem Tresen auf einem Schemel (so gebaut und gewollt)
    const STANDS_ON_SEAT = new Set(['oswin@store.counter']);
    for (const { def } of ALL) {
      for (const e of def.schedule) {
        const y = NODE.get(e.node)?.y ?? 0;
        if ((e.activity === 'sit' || e.activity === 'drink') && y < 0.2) bad.push(`${def.id} ${e.activity} auf ${e.node} (kein Sitz)`);
        if (y >= 0.2 && !['sit', 'drink', 'read', 'sleep'].includes(e.activity) && !STANDS_ON_SEAT.has(`${def.id}@${e.node}`)) bad.push(`${def.id} ${e.activity} auf dem Sitz ${e.node}`);
      }
    }
    expect(bad).toEqual([]);
  });
});

/**
 * T5: Aussagen aus Tagebuch, Hinweisen, Gesprächen und Kurzbeschreibungen – jede Zeile steht irgendwo als Text im
 * Spiel („vormittags Markt“). Geprüft wird ein Kernzeitraum, in dem die Figur wirklich dort steht (nicht unterwegs ist).
 */
const CLAIMS: [npc: string, place: string | RegExp, from: number, to: number, source: string][] = [
  ['hilde', 'market.stall2', 10, 12, 'Hinweis q_wool/Milo: „vormittags Markt“'],
  ['hilde', 'weaver.wheel', 15, 19, '„sonst am Webstuhl in Lindenbruch“'],
  ['tibba', 'market.nw', 10, 12, 'q_company: „vormittags Markt“'],
  ['tibba', 'cemetery.path', 16, 17, 'q_company: „nachmittags Friedhof“'],
  ['pelaios', 'camp.store', 9, 11, 'q_company: „vormittags im Lager“'],
  ['pelaios', 'market.se', 12.5, 15, 'q_company: „ab Mittag am Markt“'],
  ['milo', /^(market\.stall2_front|smithy\.yard|road\.e1)$/, 10, 13, 'q_company: „vormittags Markt und Schmiede“'],
  ['milo', 'bridge.joint_m', 16.5, 17.25, 'Thorwall: „nachmittags stehen Milo und ich selbst dort“'],
  ['thorwall', 'bridge.joint_t', 15.5, 17.25, 'Thorwall: „nachmittags stehen Milo und ich selbst dort“'],
  ['thorwall', 'temple.aisle', 8, 11, 'Kurzbeschreibung: „betet morgens im Tempel“'],
  ['thorwall', 'smithy.floor', 12, 15, 'Kurzbeschreibung: „mittags bei Thorgrim in der Schmiede“'],
  ['lionora', 'temple.side', 12.25, 14.5, 'Thorwall: „mittags im Tempel“'],
  ['allanon', 'road.branch', 9.25, 10.5, 'q_company: „morgens an der Weststraße“'],
  ['allanon', 'hamlet.linden', 11.75, 13.25, 'q_company: „mittags in Lindenbruch“'],
  ['yaevis', 'camp.bank', 5.25, 8.5, 'Thorwall: „morgens am Ufer“'],
  ['yaevis', /^forest\./, 10, 18, 'q_company: „tagsüber im Dämmerwald“'],
  ['brakk', 'hamlet.bench', 9, 10.25, 'Brakk: „morgens Lindenbruch“'],
  ['brakk', /^(market\.|smithy\.front)/, 12, 13.5, 'Brakk: „mittags der Markt“ (und ein Blick in die Schmiede)'],
  ['brakk', 'road.fork', 15, 17.25, 'Brakk: „nachmittags das Wegkreuz“'],
  ['brakk', 'tavern.seat8', 19, 22, 'Brakk: „abends der Krug“'],
  ['tilda', 'market.stall1', 7.5, 12, 'Rosa/Ida: „vormittags am Markt, am roten Stand“'],
  ['tilda', /^fields\./, 13.5, 18, 'Rosa: „danach hackt sie auf den Feldern“'],
  ['tilda', 'mahlstein.table', 19, 21, 'Rosa: „abends sitzt sie zu Hause“'],
  ['wendel', /^mill\./, 7.25, 19, 'Tilda: „den ganzen Tag an der Mühle“'],
  ['wendel', 'tavern.seat2', 20, 21.5, 'Tilda: „abends mit Thorgrim und Jasper im Krug“'],
  ['thorgrim', 'tavern.seat1', 20, 21.5, '„abends im Krug“'],
  ['thorgrim', 'smithy.anvil', 7, 19, 'Thorwall: „mittags bei Thorgrim in der Schmiede“ – und der Radbeschlag wird am Amboss geschmiedet'],
  ['jasper', 'tavern.seat3', 20, 21.5, '„abends im Krug“'],
  ['jasper', 'fisher.pier', 13.25, 18.5, 'Brakka: „tagsüber auf seinem Steg“'],
  ['vex', 'bridge.e', 12.25, 14, 'Rosa/Pip: „mittags an der Brücke“'],
  ['vex', 'temple.pew2', 15.25, 16.5, 'Rosa/Pip: „nachmittags im Tempel“'],
  ['rhogar', 'bridge.guard', 6.25, 12, 'Aldric/Pip: „tagsüber an der Brücke“'],
  ['rhogar', 'bridge.guard', 15, 20, 'Aldric/Pip: „tagsüber an der Brücke“'],
  ['pip', 'stable.front', 6, 9, 'Rosa: „morgens fegt er vor dem Stall“'],
  ['pip', 'stable.paddock', 9.5, 13, 'Rosa: „dann hängt er am Pferch“'],
  ['pip', /^(market\.|village\.s)/, 17, 19.5, 'Rosa: „nachmittags streunt er über den Markt“'],
  ['pip', 'tavern.seat6', 20.25, 22, 'Rosa: „abends sitzt er hier“'],
  ['alma', /^hamlet\.meadow/, 13.5, 19.5, 'q_bell: „tagsüber bei ihrer Herde auf der Weide“'],
  ['aldric', 'tavern.seat7', 19, 21.5, 'Aldric: „braucht abends einen Krug“'],
  ['mirella', /^(herbal\.cauldron|herb_garden)$/, 6.5, 22, 'Mirella ist im Dorf zu finden (Stube oder Garten)'],
];

describe('Tagespläne: Texte über Aufenthaltsorte stimmen', () => {
  it('T5: jede Aussage hat ein Zeitfenster, in dem die Figur wirklich dort ist', () => {
    const bad: string[] = [];
    for (const [id, place, a, b, source] of CLAIMS) {
      const entry = ALL.find((x) => x.def.id === id)!;
      const match = (s: Stay) => (typeof place === 'string' ? s.nodes.includes(place) : s.nodes.every((n) => place.test(n)));
      // zusammenhängende passende Aufenthalte bilden ein Fenster (z. B. zwei Felder nacheinander)
      const windows = entry.base.filter(match).map((s) => [s.from, s.to] as [number, number]);
      const covered = (t: number) => windows.some(([f, to]) => (t >= f && t <= to) || (t + DAY >= f && t + DAY <= to));
      // Wechsel zwischen zwei passenden Orten (kurzer Weg) zählt mit, wenn beide Enden gedeckt sind
      const ok = covered(H(a) + 1) && covered(H(b) - 1) && covered((H(a) + H(b)) / 2);
      if (!ok) bad.push(`${id} @ ${place} ${a}–${b} Uhr [${source}] – dort: ${windows.map(([f, t]) => `${hm(f)}–${hm(t)}`).join(', ') || 'nie'}`);
    }
    expect(bad).toEqual([]);
  });
});
