import { describe, expect, it } from 'vitest';
import type { NavNodeDef } from '../src/data/types';
import type { ColliderBox } from '../src/engine/types';
import { EICHENFURT } from '../src/data/world/eichenfurt';
import { NPCS } from '../src/data/npcs';
import { mulberry32 } from '../src/core/math';
import { CollisionWorld } from '../src/world/collision';
import { buildingColliders, deckColliders, interiorColliders, propColliders } from '../src/world/footprints';
import { NavGraph, buildRegionNavGraph } from '../src/world/navigation';
import { scheduleNodeIds } from '../src/systems/schedule';

const EXT = 'eichenfurt.exterior';
const OFFSTAGE = 'offstage';
const REF = 'market.n';

// ───────────── Collider je Bereich: außen Gebäude + Requisiten (+ Brückenbrüstungen), innen interiorColliders ─────────────
// Die Brüstungen verhindern Kanten, die neben der Brücke durch den Fluss führen (z. B. bridge.guard → bridge.e).
const worlds = new Map<string, CollisionWorld>();
worlds.set(EXT, new CollisionWorld([...buildingColliders(EICHENFURT), ...propColliders(EICHENFURT), ...deckColliders(EICHENFURT)]));
for (const a of EICHENFURT.areas) if (a.interior) worlds.set(a.id, new CollisionWorld(interiorColliders(a.interior)));
const collisionByArea = (area: string) => worlds.get(area) ?? null;
const buildingWorld = new CollisionWorld(buildingColliders(EICHENFURT));

/**
 * BEKANNTE DATENPROBLEME der Navigationsknoten in src/data/world/eichenfurt/*.ts (vom Integrator zu beheben).
 * Schlüssel = Knoten, der mit den aktuellen Daten NICHT vom Marktplatz erreichbar ist; Wert = Ursache → Lösung.
 * Alle Lösungen sind unten mit PROPOSED_NAV_NODES verifiziert. Erledigte Einträge meldet der Test (console.warn).
 */
const KNOWN_NAV_DATA_ISSUES: Record<string, string> = {
  'crypt.entry': 'Gruft hat bewusst keinen Navigationslink nach außen (Portal versiegelt; NPCs betreten sie nie).',
};

/** Verifizierte Zusatzknoten (zum Übernehmen in exterior.ts / interiors.ts). Knoten gleicher ID aus den Daten haben Vorrang. */
const PROPOSED_NAV_NODES: NavNodeDef[] = [
  { id: 'road.se1b', area: EXT, pos: [117, 22] },
  { id: 'farm.r2b', area: EXT, pos: [-35, 50] },
  { id: 'farm.cart', area: EXT, pos: [-58.8, 69.6] },
  { id: 'fields.veg_gate', area: EXT, pos: [-9, 38.2] },
  { id: 'stable.paddock_gate', area: EXT, pos: [-55, 19.3] },
  { id: 'stable.back', area: EXT, pos: [-42, 22] },
  { id: 'cemetery.gate', area: EXT, pos: [-14.2, -41.6] },
  { id: 'cemetery.path', area: EXT, pos: [-12.4, -47.2] },
  { id: 'tavern.guestdoor', area: 'eichenfurt.tavern', pos: [3.2, -3.6] },
  { id: 'temple.side', area: 'eichenfurt.temple', pos: [2.0, -6.7] },
  { id: 'townhall.desk_side', area: 'eichenfurt.townhall', pos: [1.6, -3.4] },
];

/** Bleiben auch mit PROPOSED_NAV_NODES isoliert (Lösung braucht Zaun-/Link-Änderung, siehe oben). */
const ACCEPTED_ISOLATED = new Set(['crypt.entry']);

const graph = buildRegionNavGraph(EICHENFURT, collisionByArea);
const fixedGraph = new NavGraph([...EICHENFURT.navNodes, ...PROPOSED_NAV_NODES], EICHENFURT.navLinks ?? [], collisionByArea);

const npcNodes = NPCS.map((n) => ({ npc: n.id, nodes: scheduleNodeIds(n) }));
const allScheduleNodes = [...new Set(npcNodes.flatMap((n) => n.nodes))];

/** Wege, die NPCs tatsächlich laufen: aufeinanderfolgende Einträge (zyklisch) und wander-Runden. */
function scheduleTransitions(): { npc: string; from: string; to: string }[] {
  const out: { npc: string; from: string; to: string }[] = [];
  for (const npc of NPCS) {
    const s = [...npc.schedule].sort((a, b) => a.at - b.at);
    for (let i = 0; i < s.length; i++) {
      const a = s[i];
      const b = s[(i + 1) % s.length];
      if (a.node !== b.node) out.push({ npc: npc.id, from: a.node, to: b.node });
      const w = a.wander ?? [];
      for (let k = 0; k < w.length; k++) {
        if (k === 0 && w[0] !== a.node) out.push({ npc: npc.id, from: a.node, to: w[0] });
        const nxt = w[(k + 1) % w.length];
        if (nxt !== w[k]) out.push({ npc: npc.id, from: w[k], to: nxt });
      }
    }
  }
  return out;
}

function unreachableFrom(g: NavGraph, ref: string): string[] {
  return g.nodes.filter((n) => !g.isConnected(n.id, ref)).map((n) => n.id);
}

/** Prüft Pfadsegmente im Außenbereich gegen die Gebäude-Grundflächen (r = 0.3), per segmentClear UND Abtastung. */
function buildingCrossings(g: NavGraph, path: string[]): string[] {
  const bad: string[] = [];
  for (let k = 0; k + 1 < path.length; k++) {
    const a = g.node(path[k])!;
    const b = g.node(path[k + 1])!;
    if (a.area !== EXT || b.area !== EXT) continue;
    const len = Math.hypot(b.pos[0] - a.pos[0], b.pos[1] - a.pos[1]);
    const n = Math.max(1, Math.ceil(len / 0.2));
    let hit = !buildingWorld.segmentClear(a.pos[0], a.pos[1], b.pos[0], b.pos[1], 0.3);
    for (let i = 0; i <= n && !hit; i++) {
      const t = i / n;
      if (buildingWorld.circleOverlaps(a.pos[0] + (b.pos[0] - a.pos[0]) * t, a.pos[1] + (b.pos[1] - a.pos[1]) * t, 0.3)) hit = true;
    }
    if (hit) bad.push(`${a.id}→${b.id}`);
  }
  return bad;
}

describe('Navigation Eichenfurt – Datenkonsistenz', () => {
  it('jeder Tagesplan-Knoten (inkl. wander) existiert; home.* liegen offstage', () => {
    const missing: string[] = [];
    for (const { npc, nodes } of npcNodes) {
      for (const id of nodes) {
        const n = graph.node(id);
        if (!n) missing.push(`${npc}: ${id}`);
        else if (id.startsWith('home.')) expect(n.area, id).toBe(OFFSTAGE);
      }
    }
    expect(missing).toEqual([]);
  });

  it('Außenknoten liegen nicht in Gebäude-Grundflächen (r = 0.3)', () => {
    const inside = graph.nodesInArea(EXT).filter((n) => buildingWorld.circleOverlaps(n.pos[0], n.pos[1], 0.3)).map((n) => n.id);
    expect(inside).toEqual([]);
  });

  it('Offstage-Knoten haben nur explizite Verbindungen', () => {
    for (const n of graph.nodesInArea(OFFSTAGE)) {
      const nb = graph.neighbors(n.id);
      expect(nb.length, n.id).toBeGreaterThan(0);
      expect(nb.every((e) => e.explicit), n.id).toBe(true);
    }
  });

  it('jede Tür verbindet Außenbereich und Innenraum (explizit, Kosten 1)', () => {
    for (const [a, b] of EICHENFURT.navLinks ?? []) {
      expect(graph.node(a), a).toBeDefined();
      expect(graph.node(b), b).toBeDefined();
      expect(graph.pathCost([a, b])).toBe(1);
    }
  });

  it('aktuelle Daten: Unerreichbares ist vollständig in KNOWN_NAV_DATA_ISSUES erfasst', () => {
    const unreachable = unreachableFrom(graph, REF);
    const unexpected = unreachable.filter((id) => !(id in KNOWN_NAV_DATA_ISSUES));
    expect(unexpected, 'neue unerreichbare Knoten').toEqual([]);
    const fixed = Object.keys(KNOWN_NAV_DATA_ISSUES).filter((id) => !unreachable.includes(id));
    if (fixed.length) console.warn(`[navigation] in den Daten behoben – bitte aus KNOWN_NAV_DATA_ISSUES entfernen: ${fixed.join(', ')}`);
    const brokenSchedule = allScheduleNodes.filter((id) => unreachable.includes(id));
    if (brokenSchedule.length) {
      console.warn(
        `[navigation] ${brokenSchedule.length} Tagesplan-Knoten sind mit den aktuellen Daten unerreichbar:\n` +
          brokenSchedule.map((id) => `  - ${id}: ${KNOWN_NAV_DATA_ISSUES[id]}`).join('\n'),
      );
    }
  });

  it('aktuelle Daten: alle übrigen Tagesplan-Knoten sind von den Knoten aller anderen NPCs erreichbar', () => {
    const fails: string[] = [];
    for (let i = 0; i < npcNodes.length; i++) {
      for (let j = 0; j < npcNodes.length; j++) {
        if (i === j) continue;
        for (const a of npcNodes[i].nodes) {
          for (const b of npcNodes[j].nodes) {
            if (a in KNOWN_NAV_DATA_ISSUES || b in KNOWN_NAV_DATA_ISSUES) continue;
            if (!graph.findPath(a, b)) fails.push(`${npcNodes[i].npc}:${a} → ${npcNodes[j].npc}:${b}`);
          }
        }
      }
    }
    expect(fails).toEqual([]);
  });

  it('aktuelle Daten: Innenraum-Knoten sind vom Außenbereich erreichbar (bis auf bekannte Probleme)', () => {
    const bad = graph.nodes
      .filter((n) => n.area !== EXT && n.area !== OFFSTAGE && !graph.isConnected(n.id, REF) && !(n.id in KNOWN_NAV_DATA_ISSUES))
      .map((n) => n.id);
    expect(bad).toEqual([]);
  });

  it('aktuelle Daten: keine Kante im Außenbereich schneidet ein Gebäude', () => {
    const bad: string[] = [];
    for (const e of graph.edges()) bad.push(...buildingCrossings(graph, [e.a, e.b]));
    expect(bad).toEqual([]);
  });
});

describe('Navigation Eichenfurt – mit vorgeschlagenen Zusatzknoten (PROPOSED_NAV_NODES)', () => {
  it('alles verbunden bis auf ACCEPTED_ISOLATED', () => {
    expect(unreachableFrom(fixedGraph, REF).sort()).toEqual([...ACCEPTED_ISOLATED].sort());
  });

  it('jeder Tagesplan-Knoten ist von jedem Knoten jedes anderen NPCs erreichbar', () => {
    const fails: string[] = [];
    for (let i = 0; i < npcNodes.length; i++) {
      for (let j = 0; j < npcNodes.length; j++) {
        if (i === j) continue;
        for (const a of npcNodes[i].nodes) for (const b of npcNodes[j].nodes) if (!fixedGraph.findPath(a, b)) fails.push(`${a} → ${b}`);
      }
    }
    expect(fails).toEqual([]);
  });

  it('jeder Innenraum-Knoten ist vom Außenbereich erreichbar (Gruft: bewusst ohne Link)', () => {
    const bad = fixedGraph.nodes
      .filter((n) => n.area !== EXT && n.area !== OFFSTAGE && !ACCEPTED_ISOLATED.has(n.id) && !fixedGraph.findPath(n.id, REF))
      .map((n) => n.id);
    expect(bad).toEqual([]);
  });

  it('Tagesplan-Wege verlaufen nie durch Gebäude-Grundflächen; längster Weg wird ausgegeben', () => {
    const transitions = scheduleTransitions();
    expect(transitions.length).toBeGreaterThan(40);
    const bad: string[] = [];
    let longest = { cost: -1, npc: '', path: [] as string[] };
    for (const t of transitions) {
      const p = fixedGraph.findPath(t.from, t.to);
      expect(p, `${t.npc}: ${t.from} → ${t.to}`).not.toBeNull();
      if (!p) continue;
      expect(p[0]).toBe(t.from);
      expect(p[p.length - 1]).toBe(t.to);
      const cost = fixedGraph.pathCost(p);
      expect(Number.isFinite(cost)).toBe(true);
      bad.push(...buildingCrossings(fixedGraph, p).map((s) => `${t.npc}: ${s}`));
      if (cost > longest.cost) longest = { cost, npc: t.npc, path: p };
    }
    expect(bad).toEqual([]);
    // längster Weg über alle Paare von Tagesplan-Knoten
    let longestPair = { cost: -1, path: [] as string[] };
    for (const a of allScheduleNodes) {
      for (const b of allScheduleNodes) {
        if (a >= b) continue;
        const p = fixedGraph.findPath(a, b);
        if (!p) continue;
        expect(buildingCrossings(fixedGraph, p)).toEqual([]);
        const c = fixedGraph.pathCost(p);
        if (c > longestPair.cost) longestPair = { cost: c, path: p };
      }
    }
    console.log(
      `[navigation] längster Tagesplan-Weg (${longest.npc}): ${longest.cost.toFixed(1)} m, ${longest.path.length} Knoten\n  ${longest.path.join(' → ')}\n` +
        `[navigation] längster Weg zwischen zwei Tagesplan-Knoten: ${longestPair.cost.toFixed(1)} m, ${longestPair.path.length} Knoten\n  ${longestPair.path.join(' → ')}`,
    );
    expect(longest.cost).toBeGreaterThan(50);
  });

  it('findPath ist schnell (< 1 ms) und nearestNode findet sichtbare Knoten', () => {
    const ids = fixedGraph.nodes.map((n) => n.id);
    const rnd = mulberry32(3);
    const N = 3000;
    const pairs: [string, string][] = [];
    for (let i = 0; i < N; i++) pairs.push([ids[Math.floor(rnd() * ids.length)], ids[Math.floor(rnd() * ids.length)]]);
    const t0 = performance.now();
    let found = 0;
    for (const [a, b] of pairs) if (fixedGraph.findPath(a, b)) found++;
    const ms = (performance.now() - t0) / N;
    console.log(`[navigation] ${fixedGraph.nodes.length} Knoten, ${fixedGraph.edges().length} Kanten, findPath ⌀ ${(ms * 1000).toFixed(1)} µs`);
    expect(found).toBeGreaterThan(N * 0.9);
    expect(ms).toBeLessThan(1);
    // Spieler steht vor der Taverne → nächster Knoten mit freier Linie
    const n = fixedGraph.nearestNode(EXT, -9, -14);
    expect(n).not.toBeNull();
    const w = worlds.get(EXT)!;
    expect(w.segmentClear(-9, -14, n!.pos[0], n!.pos[1], 0.35)).toBe(true);
  });
});

// ───────────────────────────── Semantik von NavGraph (synthetisch) ─────────────────────────────

const wbox = (x: number, z: number, hw: number, hd: number): ColliderBox => ({ kind: 'box', x, z, hw, hd, rot: 0, y0: 0, y1: 3, tag: 'wall' });

describe('NavGraph (synthetisch)', () => {
  // Wand bei x = 5 mit Durchgang z ∈ [4, 6]
  const wall = new CollisionWorld([wbox(5, -3, 0.1, 7), wbox(5, 8, 0.1, 2)]);
  const nodes: NavNodeDef[] = [
    { id: 'a1', area: 'a', pos: [-6, 0] },
    { id: 'a2', area: 'a', pos: [10, 0] },
    { id: 'a3', area: 'a', pos: [5, 5] },
    { id: 'far', area: 'a', pos: [60, 0] },
    { id: 'b1', area: 'b', pos: [0, 0] },
    { id: 'off1', area: OFFSTAGE, pos: [0, 0] },
    { id: 'off2', area: OFFSTAGE, pos: [0, 0] },
  ];
  const links: [string, string][] = [['a2', 'b1'], ['b1', 'off1'], ['a2', 'far']];
  const byArea = (area: string) => (area === 'a' ? wall : null);
  const g = new NavGraph(nodes, links, byArea);

  it('automatische Kanten nur bei freier Linie und ≤ maxLink', () => {
    expect(g.neighbors('a1').map((e) => e.to)).toEqual(['a3']);
    expect(g.neighbors('a3').map((e) => e.to).sort()).toEqual(['a1', 'a2']);
    expect(g.findPath('a1', 'a2')).toEqual(['a1', 'a3', 'a2']);
    const short = new NavGraph(nodes, links, byArea, { maxLink: 10 });
    expect(short.isConnected('a1', 'a2')).toBe(false);
    // größerer Radius passt nicht mehr durch den 2-m-Durchgang (Endpunkt a3 liegt mittig)
    const fat = new NavGraph(nodes, links, byArea, { radius: 1.2 });
    expect(fat.isConnected('a1', 'a2')).toBe(false);
  });

  it('explizite Links: bereichsübergreifend Kosten 1, im selben Bereich Länge', () => {
    expect(g.pathCost(['a2', 'b1'])).toBe(1);
    expect(g.pathCost(['a2', 'far'])).toBeCloseTo(50, 9);
    expect(g.neighbors('far')).toEqual([{ to: 'a2', cost: 50, explicit: true }]);
    expect(g.findPath('a1', 'off1')).toEqual(['a1', 'a3', 'a2', 'b1', 'off1']);
  });

  it('Offstage-Knoten werden nie automatisch verbunden', () => {
    expect(g.neighbors('off2')).toEqual([]);
    expect(g.isConnected('off1', 'off2')).toBe(false);
    expect(g.findPath('a1', 'off2')).toBeNull();
  });

  it('Sonderfälle von findPath/node/isConnected', () => {
    expect(g.findPath('a1', 'a1')).toEqual(['a1']);
    expect(g.findPath('a1', 'nope')).toBeNull();
    expect(g.node('nope')).toBeUndefined();
    expect(g.node('a3')?.pos).toEqual([5, 5]);
    expect(g.isConnected('nope', 'a1')).toBe(false);
    expect(g.pathCost(['a1', 'a2'])).toBe(Infinity);
  });

  it('nearestNode bevorzugt Knoten mit freier Linie', () => {
    // a2 ist am nächsten, aber hinter der Wand; a3 nur schräg durch die Wand → a1
    expect(g.nearestNode('a', 4.5, -1)?.id).toBe('a1');
    expect(g.nearestNode('a', 9, 1)?.id).toBe('a2');
    expect(g.nearestNode('b', 3, 3)?.id).toBe('b1');
    expect(g.nearestNode('gibt-es-nicht', 0, 0)).toBeNull();
    // komplett eingeschlossen → Rückfall auf den nächstgelegenen
    const box = new CollisionWorld([wbox(0, -1.5, 2, 0.1), wbox(0, 1.5, 2, 0.1), wbox(-1.5, 0, 0.1, 2), wbox(1.5, 0, 0.1, 2)]);
    const g2 = new NavGraph([{ id: 'x', area: 'q', pos: [5, 0] }, { id: 'y', area: 'q', pos: [-9, 0] }], [], () => box);
    expect(g2.nearestNode('q', 0, 0)?.id).toBe('x');
  });

  it('Knoten auf Möbeln (Bett, Sitz) ignorieren den eigenen Collider, nicht aber Wände', () => {
    const bed: ColliderBox = { kind: 'box', x: 0, z: 0, hw: 0.5, hd: 1, rot: 0, y0: 0, y1: 0.6, tag: 'furniture' };
    const world = new CollisionWorld([bed, wbox(3, 0, 0.1, 3)]);
    const g3 = new NavGraph(
      [{ id: 'bed', area: 'r', pos: [0, 0] }, { id: 'floor', area: 'r', pos: [1.5, 2] }, { id: 'behind', area: 'r', pos: [5, 0] }],
      [],
      () => world,
    );
    expect(g3.neighbors('bed').map((e) => e.to)).toEqual(['floor']);
    expect(g3.isConnected('bed', 'behind')).toBe(false);
  });

  it('zwei Knoten am selben Möbel werden nicht quer durch das Möbel verbunden', () => {
    const table: ColliderBox = { kind: 'box', x: 0, z: 0, hw: 1, hd: 0.5, rot: 0, y0: 0, y1: 0.8, tag: 'furniture' };
    const world = new CollisionWorld([table]);
    const g4 = new NavGraph(
      [{ id: 'seatN', area: 'r', pos: [0, -0.7] }, { id: 'seatS', area: 'r', pos: [0, 0.7] }, { id: 'floor', area: 'r', pos: [3, 0] }],
      [],
      () => world,
    );
    expect(g4.neighbors('seatN').map((e) => e.to)).toEqual(['floor']);
    expect(g4.neighbors('seatS').map((e) => e.to)).toEqual(['floor']);
    expect(g4.findPath('seatN', 'seatS')).toEqual(['seatN', 'floor', 'seatS']);
  });

  it('A* liefert dieselben Kosten wie Dijkstra (Zufallsgraphen)', () => {
    const rnd = mulberry32(42);
    for (let rep = 0; rep < 5; rep++) {
      const ns: NavNodeDef[] = [];
      for (let i = 0; i < 120; i++) ns.push({ id: `n${i}`, area: 'r', pos: [rnd() * 100, rnd() * 100] });
      const walls = new CollisionWorld(Array.from({ length: 25 }, () => wbox(rnd() * 100, rnd() * 100, 0.2 + rnd() * 8, 0.2 + rnd() * 2)));
      const gr = new NavGraph(ns, [], () => walls, { maxLink: 18 });
      // Dijkstra-Referenz
      const adj = new Map(ns.map((n) => [n.id, gr.neighbors(n.id)]));
      const dijkstra = (s: string, t: string): number => {
        const dist = new Map<string, number>([[s, 0]]);
        const done = new Set<string>();
        for (;;) {
          let u: string | null = null;
          let best = Infinity;
          for (const [k, v] of dist) if (!done.has(k) && v < best) { best = v; u = k; }
          if (u === null) return Infinity;
          if (u === t) return best;
          done.add(u);
          for (const e of adj.get(u)!) {
            const nd = best + e.cost;
            if (nd < (dist.get(e.to) ?? Infinity)) dist.set(e.to, nd);
          }
        }
      };
      for (let k = 0; k < 40; k++) {
        const s = ns[Math.floor(rnd() * ns.length)].id;
        const t = ns[Math.floor(rnd() * ns.length)].id;
        const ref = dijkstra(s, t);
        const p = gr.findPath(s, t);
        if (ref === Infinity) expect(p).toBeNull();
        else expect(gr.pathCost(p!)).toBeCloseTo(ref, 9);
      }
    }
  });
});
