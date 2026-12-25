import { describe, expect, it } from 'vitest';
import type { Collider, ColliderBox, ColliderCircle } from '../src/engine/types';
import { CollisionWorld, circleOverlapsCollider, colliderDistance } from '../src/world/collision';
import { areaColliders, buildingColliders, interiorColliders, propColliders, segmentBox, worldObjectColliders } from '../src/world/footprints';
import { EICHENFURT } from '../src/data/world/eichenfurt';
import { mulberry32 } from '../src/core/math';

const box = (x: number, z: number, hw: number, hd: number, rot = 0, extra: Partial<ColliderBox> = {}): ColliderBox => ({
  kind: 'box', x, z, hw, hd, rot, y0: 0, y1: 3, ...extra,
});
const circ = (x: number, z: number, r: number, extra: Partial<ColliderCircle> = {}): ColliderCircle => ({
  kind: 'circle', x, z, r, y0: 0, y1: 3, ...extra,
});

/** Lokale Box-Koordinaten → Welt (Konvention wie Object3D.rotation.y) */
function local(b: ColliderBox, lx: number, lz: number): [number, number] {
  const c = Math.cos(b.rot);
  const s = Math.sin(b.rot);
  return [b.x + lx * c + lz * s, b.z - lx * s + lz * c];
}

function overlapsAny(w: CollisionWorld, x: number, z: number, r: number): boolean {
  return w.colliders.some((c) => circleOverlapsCollider(c, x, z, r - 1e-4));
}

describe('Drehkonvention', () => {
  it('rot = π/2: lokale +X zeigt nach Welt −Z, lokale +Z nach Welt +X', () => {
    const b = box(0, 0, 2, 0.5, Math.PI / 2);
    // Breite (hw = 2) liegt entlang Welt-Z, Tiefe (hd = 0.5) entlang Welt-X
    expect(colliderDistance(b, 0, 1.9)).toBe(0);
    expect(colliderDistance(b, 0, -1.9)).toBe(0);
    expect(colliderDistance(b, 1.0, 0)).toBeCloseTo(0.5, 9);
    const [wx, wz] = local(b, 1, 0);
    expect(wx).toBeCloseTo(0, 9);
    expect(wz).toBeCloseTo(-1, 9);
  });

  it('segmentBox liegt entlang der Strecke', () => {
    const c = segmentBox([1, 1], [5, 4], 0.2, 0, 1)!;
    expect(c.hw).toBeCloseTo(2.5, 9);
    expect(colliderDistance(c, 3, 2.5)).toBe(0);
    expect(colliderDistance(c, 1, 1)).toBe(0);
    expect(colliderDistance(c, 5, 4)).toBe(0);
    expect(colliderDistance(c, 3, 3.5)).toBeGreaterThan(0.5);
  });
});

describe('CollisionWorld.resolveCircle', () => {
  it('schiebt aus einer achsparallelen Box an der Seite heraus', () => {
    const w = new CollisionWorld([box(0, 0, 2, 1)]);
    const res = w.resolveCircle(2.2, 0.3, 0.5);
    expect(res.hit).toBe(true);
    expect(res.x).toBeCloseTo(2.5, 5);
    expect(res.z).toBeCloseTo(0.3, 9);
    // keine Überlappung → unverändert
    const free = w.resolveCircle(3, 0, 0.5);
    expect(free).toEqual({ x: 3, z: 0, hit: false });
  });

  it('schiebt aus gedrehten Boxen entlang der Flächennormale', () => {
    for (const rot of [0.3, Math.PI / 4, 1.2, 2.5, -0.9, Math.PI]) {
      const b = box(5, -3, 1.5, 0.8, rot);
      const w = new CollisionWorld([b]);
      // Punkt knapp vor der lokalen +Z-Fläche (0.2 m Eindringen bei r = 0.4)
      const [px, pz] = local(b, 0.4, 0.8 + 0.2);
      const res = w.resolveCircle(px, pz, 0.4);
      expect(res.hit).toBe(true);
      const [ex, ez] = local(b, 0.4, 0.8 + 0.4);
      expect(res.x).toBeCloseTo(ex, 5);
      expect(res.z).toBeCloseTo(ez, 5);
      expect(colliderDistance(b, res.x, res.z)).toBeCloseTo(0.4, 5);
    }
  });

  it('schiebt an einer Außenecke radial weg', () => {
    const b = box(0, 0, 1, 1, 0.6);
    const w = new CollisionWorld([b]);
    const [cx, cz] = local(b, 1, 1);
    const [px, pz] = local(b, 1.1, 1.1);
    const res = w.resolveCircle(px, pz, 0.5);
    expect(colliderDistance(b, res.x, res.z)).toBeCloseTo(0.5, 5);
    // Richtung bleibt diagonal (lokal (1,1)/√2)
    const d = Math.hypot(res.x - cx, res.z - cz);
    expect(d).toBeCloseTo(0.5, 5);
  });

  it('schiebt aus Kreisen entlang der Verbindungslinie', () => {
    const w = new CollisionWorld([circ(0, 0, 1)]);
    const res = w.resolveCircle(1.0, 0.5, 0.4);
    const len = Math.hypot(1, 0.5);
    expect(res.x).toBeCloseTo((1.0 / len) * 1.4, 5);
    expect(res.z).toBeCloseTo((0.5 / len) * 1.4, 5);
    // exakt im Mittelpunkt → irgendeine Richtung, aber frei
    const c = w.resolveCircle(0, 0, 0.4);
    expect(Math.hypot(c.x, c.z)).toBeCloseTo(1.4, 5);
  });

  it('ist robust in Innenecken (L aus zwei Wänden)', () => {
    // Wand entlang x (z ∈ [−0.2, 0]) und Wand entlang z (x ∈ [−0.2, 0])
    const w = new CollisionWorld([box(5, -0.1, 5, 0.1), box(-0.1, 5, 0.1, 5)]);
    const res = w.resolveCircle(0.1, 0.15, 0.4);
    expect(res.hit).toBe(true);
    expect(res.x).toBeCloseTo(0.4, 4);
    expect(res.z).toBeCloseTo(0.4, 4);
    expect(overlapsAny(w, res.x, res.z, 0.4)).toBe(false);
  });

  it('ist robust in spitzen Ecken (gedrehte Wände)', () => {
    const a = segmentBox([0, 0], [10, 0], 0.2, 0, 3)!;
    const b = segmentBox([0, 0], [10, 4], 0.2, 0, 3)!;
    const w = new CollisionWorld([a, b]);
    // in den Keil hineindrücken – Ergebnis darf nichts überlappen
    for (const [x, z] of [[2, 0.4], [1, 0.3], [3, 0.8], [0.5, 0.1]] as const) {
      const res = w.resolveCircle(x, z, 0.35);
      expect(overlapsAny(w, res.x, res.z, 0.35)).toBe(false);
    }
  });

  it('dünne Wand: Mittelpunkt knapp hinter der Mittellinie → zurück auf die nähere Seite', () => {
    const w = new CollisionWorld([box(0, 0, 5, 0.05)]);
    const res = w.resolveCircle(1, 0.02, 0.35);
    expect(res.z).toBeCloseTo(0.4, 5);
    const res2 = w.resolveCircle(1, -0.01, 0.35);
    expect(res2.z).toBeCloseTo(-0.4, 5);
  });

  it('dünne Wand: schnelle Bewegung mit fromX/fromZ tunnelt nicht', () => {
    const w = new CollisionWorld([box(0, 0, 5, 0.05)]);
    // Sprung von z = −1 auf z = +1 (ohne Teilschritte würde man auf der anderen Seite landen)
    const naive = w.resolveCircle(0.5, 1, 0.35);
    expect(naive.hit).toBe(false);
    const res = w.resolveCircle(0.5, 1, 0.35, { fromX: 0.5, fromZ: -1 });
    expect(res.hit).toBe(true);
    expect(res.z).toBeCloseTo(-0.4, 4);
    // schräg: gleitet an der Wand entlang, bleibt aber auf der Ausgangsseite
    const slide = w.resolveCircle(2, 2, 0.35, { fromX: 0, fromZ: -0.5 });
    expect(slide.z).toBeLessThan(-0.39);
    expect(slide.x).toBeGreaterThan(1.9);
  });

  it('Mittelpunkt tief in einer Box → über die nächste Seite hinaus', () => {
    const b = box(10, 10, 3, 1.5, 0.4);
    const w = new CollisionWorld([b]);
    const [px, pz] = local(b, 2.6, -0.2); // nächste Seite: lokal +X (0.4 entfernt)
    const res = w.resolveCircle(px, pz, 0.3);
    expect(res.hit).toBe(true);
    const [ex, ez] = local(b, 3.3, -0.2);
    expect(res.x).toBeCloseTo(ex, 5);
    expect(res.z).toBeCloseTo(ez, 5);
    const [qx, qz] = local(b, -0.5, -1.2); // nächste Seite: lokal −Z
    const res2 = w.resolveCircle(qx, qz, 0.3);
    const [fx, fz] = local(b, -0.5, -1.8);
    expect(res2.x).toBeCloseTo(fx, 5);
    expect(res2.z).toBeCloseTo(fz, 5);
  });

  it('enger Spalt (< 2r) mit Teilschritten: bleibt davor stehen', () => {
    // Spalt zwischen zwei Boxen ist 0.5 breit, Kreis hat Durchmesser 0.7
    const w = new CollisionWorld([box(-1.25, 0, 1, 0.5), box(1.25, 0, 1, 0.5)]);
    const res = w.resolveCircle(0, 2, 0.35, { fromX: 0, fromZ: -2 });
    expect(res.z).toBeLessThan(-0.5);
    expect(overlapsAny(w, res.x, res.z, 0.35)).toBe(false);
  });

  it('ignoreId und footY', () => {
    const w = new CollisionWorld([box(0, 0, 1, 1, 0, { id: 'door' }), box(5, 0, 1, 1, 0, { y0: 0, y1: 0.25 }), box(10, 0, 1, 1, 0, { y0: 2.5, y1: 4 })]);
    expect(w.resolveCircle(0.9, 0, 0.3, { ignoreId: 'door' }).hit).toBe(false);
    expect(w.resolveCircle(0.9, 0, 0.3).hit).toBe(true);
    // niedrige Kante wird mit footY übersprungen, ohne footY nicht
    expect(w.resolveCircle(5.9, 0, 0.3).hit).toBe(true);
    expect(w.resolveCircle(5.9, 0, 0.3, { footY: 0 }).hit).toBe(false);
    // hoch hängendes Hindernis (Unterkante 2.5 m) behindert nicht
    expect(w.resolveCircle(10.5, 0, 0.3, { footY: 0 }).hit).toBe(false);
    expect(w.resolveCircle(10.5, 0, 0.3, { footY: 1 }).hit).toBe(true);
  });

  it('Zufallstest: Ergebnis überlappt keinen Collider', () => {
    const rnd = mulberry32(1234);
    const cols: Collider[] = [];
    for (let i = 0; i < 60; i++) {
      const x = rnd() * 80 - 40;
      const z = rnd() * 80 - 40;
      if (rnd() < 0.6) cols.push(box(x, z, 0.1 + rnd() * 3, 0.05 + rnd() * 2, rnd() * 6.3));
      else cols.push(circ(x, z, 0.2 + rnd() * 2));
    }
    const w = new CollisionWorld(cols);
    for (let i = 0; i < 2000; i++) {
      const x = rnd() * 90 - 45;
      const z = rnd() * 90 - 45;
      const r = 0.25 + rnd() * 0.3;
      const res = w.resolveCircle(x, z, r);
      // auch in dicht gedrängten Bereichen (Rückfall: Ringsuche nach der nächsten freien Stelle)
      expect(overlapsAny(w, res.x, res.z, r)).toBe(false);
      if (!res.hit) expect(res).toEqual({ x, z, hit: false });
      // Verschiebung ist plausibel klein
      expect(Math.hypot(res.x - x, res.z - z)).toBeLessThan(6);
    }
  });

  it('ist schnell (Mikrosekunden) auf den echten Außen-Collidern', () => {
    const w = new CollisionWorld([...buildingColliders(EICHENFURT), ...propColliders(EICHENFURT)]);
    const rnd = mulberry32(7);
    const pts: [number, number][] = [];
    for (let i = 0; i < 20000; i++) pts.push([rnd() * 140 - 70, rnd() * 140 - 70]);
    const t0 = performance.now();
    let hits = 0;
    for (const [x, z] of pts) if (w.resolveCircle(x, z, 0.35).hit) hits++;
    const us = ((performance.now() - t0) * 1000) / pts.length;
    expect(hits).toBeGreaterThan(0);
    expect(us).toBeLessThan(20);
  });
});

describe('CollisionWorld.raycast', () => {
  it('trifft eine Box im richtigen Abstand (Richtung wird normiert)', () => {
    const w = new CollisionWorld([box(10, 0, 1, 1)]);
    expect(w.raycast([0, 1, 0], [1, 0, 0], 50)).toBeCloseTo(9, 9);
    expect(w.raycast([0, 1, 0], [5, 0, 0], 50)).toBeCloseTo(9, 9);
    // maxDist zu kurz
    expect(w.raycast([0, 1, 0], [1, 0, 0], 8.5)).toBe(Infinity);
    // daneben
    expect(w.raycast([0, 1, 2], [1, 0, 0], 50)).toBe(Infinity);
    // entgegengesetzte Richtung
    expect(w.raycast([0, 1, 0], [-1, 0, 0], 50)).toBe(Infinity);
  });

  it('beachtet den Höhenbereich [y0, y1]', () => {
    const w = new CollisionWorld([box(10, 0, 1, 1, 0, { y0: 0, y1: 2 })]);
    expect(w.raycast([0, 2.5, 0], [1, 0, 0], 50)).toBe(Infinity); // über die Box hinweg
    expect(w.raycast([0, -1, 0], [1, 0, 0], 50)).toBe(Infinity); // darunter
    // schräg von oben: trifft die Oberseite bei y = 2
    const t = w.raycast([0, 6, 0], [10, -5, 0], 50);
    const dir = Math.hypot(10, 5);
    // Eintritt in X bei x = 9 (y = 1.5 → in Bereich) …
    expect(t).toBeCloseTo((9 / 10) * dir, 6);
    // steiler: trifft die Deckfläche y = 2 bei x = 9.6
    const t2 = w.raycast([0, 6, 0], [9.6, -4, 0], 50);
    expect(t2).toBeCloseTo(Math.hypot(9.6, 4), 6);
    // senkrecht nach unten auf die Box
    expect(w.raycast([10, 5, 0], [0, -1, 0], 50)).toBeCloseTo(3, 9);
  });

  it('ignoriert blocksView:false und ignoreIds', () => {
    const w = new CollisionWorld([box(5, 0, 0.1, 2, 0, { blocksView: false, tag: 'fence' }), box(10, 0, 1, 1, 0, { id: 'chest' }), circ(20, 0, 1)]);
    expect(w.raycast([0, 1, 0], [1, 0, 0], 50)).toBeCloseTo(9, 9);
    expect(w.raycast([0, 1, 0], [1, 0, 0], 50, { ignoreIds: ['chest'] })).toBeCloseTo(19, 9);
    // ...aber blocksView:false blockiert weiterhin die Bewegung
    expect(w.resolveCircle(5, 0, 0.3).hit).toBe(true);
  });

  it('trifft gedrehte Boxen und Zylinder', () => {
    const b = box(0, 10, 2, 0.5, Math.PI / 4);
    const w = new CollisionWorld([b]);
    // Strahl entlang +Z durch den Mittelpunkt: Eintritt auf der Fläche lokal −Z … Abstand = 10 − hd/cos(45°)
    const t = w.raycast([0, 1, 0], [0, 0, 1], 50);
    expect(t).toBeCloseTo(10 - 0.5 / Math.cos(Math.PI / 4), 6);
    const wc = new CollisionWorld([circ(3, 4, 1)]);
    expect(wc.raycast([0, 1, 0], [3, 0, 4], 50)).toBeCloseTo(4, 9);
    expect(wc.raycast([0, 5, 0], [3, 0, 4], 50)).toBe(Infinity); // über y1 = 3
  });

  it('Ursprung in einem Collider: dieser wird ignoriert', () => {
    const w = new CollisionWorld([box(0, 0, 1, 1), box(5, 0, 1, 1)]);
    expect(w.raycast([0, 1, 0], [1, 0, 0], 50)).toBeCloseTo(4, 9);
  });

  it('stimmt über viele Zellen mit einer Brute-Force-Referenz überein', () => {
    const rnd = mulberry32(99);
    const cols: Collider[] = [];
    for (let i = 0; i < 120; i++) {
      const x = rnd() * 200 - 100;
      const z = rnd() * 200 - 100;
      const y0 = rnd() * 2 - 1;
      const extra = { y0, y1: y0 + 0.5 + rnd() * 6, blocksView: rnd() < 0.85 };
      if (rnd() < 0.5) cols.push(box(x, z, 0.2 + rnd() * 4, 0.1 + rnd() * 2, rnd() * 6.3, extra));
      else cols.push(circ(x, z, 0.2 + rnd() * 2.5, extra));
    }
    const w = new CollisionWorld(cols, 8);
    const singles = cols.map((c) => new CollisionWorld([c]));
    let hits = 0;
    for (let i = 0; i < 400; i++) {
      const o: [number, number, number] = [rnd() * 200 - 100, rnd() * 4 - 0.5, rnd() * 200 - 100];
      const a = rnd() * Math.PI * 2;
      const d: [number, number, number] = [Math.cos(a), (rnd() - 0.5) * 0.2, Math.sin(a)];
      const max = 20 + rnd() * 120;
      const got = w.raycast(o, d, max);
      let ref = Infinity;
      for (const s of singles) ref = Math.min(ref, s.raycast(o, d, max));
      if (ref === Infinity) expect(got).toBe(Infinity);
      else {
        hits++;
        expect(got).toBeCloseTo(ref, 9);
      }
    }
    expect(hits).toBeGreaterThan(20);
  });
});

describe('CollisionWorld.segmentClear', () => {
  it('erkennt Blockaden abhängig vom Radius', () => {
    const w = new CollisionWorld([box(5, 0, 0.5, 0.5)]);
    expect(w.segmentClear(0, 0, 10, 0, 0.3)).toBe(false);
    expect(w.segmentClear(0, 1, 10, 1, 0.3)).toBe(true); // 0.5 Abstand
    expect(w.segmentClear(0, 1, 10, 1, 0.6)).toBe(false);
    expect(w.segmentClear(0, 1, 10, 1, 0.5)).toBe(true); // Berührung zählt als frei
    // Strecke endet vor der Box
    expect(w.segmentClear(0, 0, 4.2, 0, 0.3)).toBe(true);
    expect(w.segmentClear(0, 0, 4.4, 0, 0.3)).toBe(false);
  });

  it('gedrehte Box: Ecke ragt in die Strecke', () => {
    const w = new CollisionWorld([box(5, 1, 1, 0.2, Math.PI / 4)]);
    // tiefste Ecke (lokal (1, −0.2)) liegt bei z = 1 − (1 + 0.2)·√2/2 ≈ 0.151
    expect(w.segmentClear(0, 0, 10, 0, 0.1)).toBe(true);
    expect(w.segmentClear(0, 0.3, 10, 0.3, 0.1)).toBe(false);
  });

  it('Kreise und ignore-Optionen', () => {
    const c = circ(5, 0, 1, { id: 'bush' });
    const w = new CollisionWorld([c]);
    expect(w.segmentClear(0, 1.3, 10, 1.3, 0.35)).toBe(false);
    expect(w.segmentClear(0, 1.4, 10, 1.4, 0.35)).toBe(true);
    expect(w.segmentClear(0, 0, 10, 0, 0.35, { ignore: new Set([c]) })).toBe(true);
    expect(w.segmentClear(0, 0, 10, 0, 0.35, { ignoreIds: ['bush'] })).toBe(true);
  });

  it('Tür in einer Wand: nur mittig passierbar', () => {
    const walls = [box(-3, 0, 2.3, 0.1), box(3, 0, 2.3, 0.1)]; // Öffnung x ∈ [−0.7, 0.7]
    const w = new CollisionWorld(walls);
    expect(w.segmentClear(0, -3, 0, 3, 0.35)).toBe(true);
    expect(w.segmentClear(0.3, -3, 0.3, 3, 0.35)).toBe(true);
    expect(w.segmentClear(0.4, -3, 0.4, 3, 0.35)).toBe(false);
    // schräg (45°) durch die Mitte: Abstand zu den Türkanten = 0.6/√2 ≈ 0.424
    expect(w.segmentClear(-3, -3, 3, 3, 0.35)).toBe(true);
    expect(w.segmentClear(-3, -3, 3, 3, 0.45)).toBe(false);
  });

  it('stimmt mit dichter Abtastung überein', () => {
    const rnd = mulberry32(5);
    const cols: Collider[] = [];
    for (let i = 0; i < 40; i++) {
      const x = rnd() * 60 - 30;
      const z = rnd() * 60 - 30;
      if (rnd() < 0.6) cols.push(box(x, z, 0.1 + rnd() * 2, 0.05 + rnd() * 1.5, rnd() * 6.3));
      else cols.push(circ(x, z, 0.2 + rnd() * 1.5));
    }
    const w = new CollisionWorld(cols);
    let mismatches = 0;
    for (let i = 0; i < 300; i++) {
      const ax = rnd() * 60 - 30, az = rnd() * 60 - 30;
      const bx = ax + (rnd() - 0.5) * 30, bz = az + (rnd() - 0.5) * 30;
      const r = 0.3;
      const clear = w.segmentClear(ax, az, bx, bz, r);
      const len = Math.hypot(bx - ax, bz - az);
      const n = Math.ceil(len / 0.01);
      let sampledBlocked = false;
      for (let k = 0; k <= n && !sampledBlocked; k++) {
        const t = k / n;
        if (w.circleOverlaps(ax + (bx - ax) * t, az + (bz - az) * t, r - 0.02)) sampledBlocked = true;
      }
      // Abtastung mit etwas kleinerem Radius: „blockiert“ laut Abtastung ⇒ segmentClear muss false liefern
      if (sampledBlocked && clear) mismatches++;
      if (!clear) {
        // umgekehrt: mit etwas größerem Radius muss die Abtastung eine Überlappung finden
        let found = false;
        for (let k = 0; k <= n && !found; k++) {
          const t = k / n;
          if (w.circleOverlaps(ax + (bx - ax) * t, az + (bz - az) * t, r + 0.02)) found = true;
        }
        if (!found) mismatches++;
      }
    }
    expect(mismatches).toBe(0);
  });
});

describe('CollisionWorld: add / remove / query', () => {
  it('remove(id) entfernt alle Collider dieser ID', () => {
    const w = new CollisionWorld([
      box(0, 0, 1, 1, 0, { id: 'ruin.brambles' }),
      circ(1.5, 0, 0.5, { id: 'ruin.brambles' }),
      box(30, 30, 1, 1, 0, { id: 'other' }),
      box(-60000, 0, 50000, 1, 0, { id: 'ruin.brambles' }), // sehr groß → Sonderliste
    ]);
    expect(w.size).toBe(4);
    expect(w.circleOverlaps(0, 0, 0.3)).toBe(true);
    w.remove('ruin.brambles');
    expect(w.size).toBe(1);
    expect(w.circleOverlaps(0, 0, 0.3)).toBe(false);
    expect(w.circleOverlaps(1.5, 0, 0.3)).toBe(false);
    expect(w.resolveCircle(0, 0, 0.3).hit).toBe(false);
    expect(w.segmentClear(-5, 0, 5, 0, 0.3)).toBe(true);
    expect(w.raycast([-5, 1, 0], [1, 0, 0], 20)).toBe(Infinity);
    expect(w.circleOverlaps(30, 30, 0.3)).toBe(true);
    w.remove('gibt-es-nicht');
    expect(w.size).toBe(1);
    w.add(circ(0, 0, 1, { id: 'again' }));
    expect(w.resolveCircle(0.5, 0, 0.3).hit).toBe(true);
  });

  it('query liefert genau die Collider im Radius (auch über Zellgrenzen)', () => {
    const cols = [box(7.9, 0, 0.2, 0.2), circ(8.5, 0, 0.3), box(20, 20, 1, 1), circ(-0.5, -0.5, 0.2)];
    const w = new CollisionWorld(cols, 8);
    const q = w.query(8.0, 0, 0.5);
    expect(q).toContain(cols[0]);
    expect(q).toContain(cols[1]);
    expect(q).not.toContain(cols[2]);
    expect(q).not.toContain(cols[3]);
    expect(w.query(0, 0, 0.6)).toEqual([cols[3]]);
    expect(w.query(0, 0, 0.4)).toEqual([]);
    expect(w.query(20, 20, 0)).toEqual([cols[2]]);
  });
});

describe('footprints', () => {
  it('interiorColliders: Tür in der Südwand bei x = 0 ist frei, Wände geschlossen', () => {
    for (const area of EICHENFURT.areas) {
      if (!area.interior || area.interior.dungeon) continue; // Dungeons: siehe tests/dungeon_layout.test.ts
      const w = new CollisionWorld(interiorColliders(area.interior));
      const d = area.interior.size[1] / 2;
      const W = area.interior.size[0] / 2;
      // durch die Tür nach draußen
      expect(w.segmentClear(0, d - 0.9, 0, d + 1.5, 0.35), area.id).toBe(true);
      // durch Nord-/Ost-/Westwand nicht
      expect(w.segmentClear(0, -d + 0.5, 0, -d - 1.5, 0.1), area.id).toBe(false);
      expect(w.segmentClear(W - 0.5, 0, W + 1.5, 0, 0.1), area.id).toBe(false);
      expect(w.segmentClear(-W + 0.5, 0, -W - 1.5, 0, 0.1), area.id).toBe(false);
      // Südwand neben der Tür
      expect(w.segmentClear(W / 2 + 0.5, d - 0.5, W / 2 + 0.5, d + 1.5, 0.1), area.id).toBe(false);
    }
  });

  it('interiorColliders: Trennwand mit Durchgang (Taverne → Gästezimmer)', () => {
    const tavern = EICHENFURT.areas.find((a) => a.id === 'eichenfurt.tavern')!.interior!;
    const w = new CollisionWorld(interiorColliders(tavern));
    // Durchgang bei z = −3.6 (doorAt 0.5 auf [3.2,−6]→[3.2,−1.2]), 1.1 m breit
    expect(w.segmentClear(2.2, -3.6, 4.2, -3.6, 0.35)).toBe(true);
    expect(w.segmentClear(2.2, -2.2, 4.2, -2.2, 0.1)).toBe(false);
    expect(w.segmentClear(2.2, -5.2, 4.2, -5.2, 0.1)).toBe(false);
    // zweite Trennwand ohne Durchgang
    expect(w.segmentClear(6, -2, 6, -0.4, 0.1)).toBe(false);
  });

  it('buildingColliders: je Gebäude eine Box (+ Anbauten) mit tag building und id', () => {
    const cols = buildingColliders(EICHENFURT);
    const annexes = EICHENFURT.buildings.reduce((s, b) => s + (b.annexes?.length ?? 0), 0);
    expect(cols.length).toBe(EICHENFURT.buildings.length + annexes);
    for (const c of cols) {
      expect(c.tag).toBe('building');
      expect(EICHENFURT.buildings.some((b) => b.id === c.id)).toBe(true);
    }
    // Tür-Navigationsknoten liegen außerhalb der Gebäude
    const w = new CollisionWorld(cols);
    for (const n of EICHENFURT.navNodes) if (n.id.startsWith('door.') && n.id.endsWith('.out')) expect(w.circleOverlaps(n.pos[0], n.pos[1], 0.3), n.id).toBe(false);
  });

  it('worldObjectColliders / areaColliders: Truhen, Runensteine, Podest je Bereich', () => {
    const ext = worldObjectColliders(EICHENFURT, 'eichenfurt.exterior');
    expect(ext.some((c) => c.id === 'chest.ruin_cache')).toBe(true);
    expect(ext.filter((c) => c.id?.startsWith('rune.')).length).toBe(3);
    expect(ext.some((c) => c.id === 'chest.tavern_guest')).toBe(false);
    const temple = areaColliders(EICHENFURT, 'eichenfurt.temple');
    expect(temple.some((c) => c.id === 'temple.pedestal')).toBe(true);
    const crypt = new CollisionWorld(areaColliders(EICHENFURT, 'eichenfurt.crypt'));
    // Sarkophag steht im Weg, Eingang/Treppe bleibt frei
    expect(crypt.circleOverlaps(0, -2.8, 0.3)).toBe(true);
    expect(crypt.segmentClear(0, 2.6, 0, 5.5, 0.35)).toBe(true);
    const all = areaColliders(EICHENFURT, 'eichenfurt.exterior');
    expect(all.length).toBeGreaterThan(buildingColliders(EICHENFURT).length + propColliders(EICHENFURT).length);
    expect(areaColliders(EICHENFURT, 'gibt-es-nicht')).toEqual([]);
  });

  it('propColliders: Brunnen r≈2.6, Zäune ohne Sichtblockade, Dornen mit ID', () => {
    const cols = propColliders(EICHENFURT);
    const fountain = cols.find((c) => c.id === 'market.fountain');
    expect(fountain?.kind).toBe('circle');
    expect((fountain as ColliderCircle).r).toBeCloseTo(2.6, 5);
    const fences = cols.filter((c) => c.tag === 'fence');
    expect(fences.length).toBeGreaterThan(10);
    expect(fences.every((c) => c.blocksView === false)).toBe(true);
    expect(cols.some((c) => c.id === 'ruin.brambles')).toBe(true);
    const w = new CollisionWorld(cols);
    // Brunnen blockiert die Platzmitte, Weg drumherum ist frei
    expect(w.segmentClear(-9.5, 0, 9.5, 0, 0.35)).toBe(false);
    expect(w.segmentClear(0, -9, 9.5, 0, 0.35)).toBe(true);
  });
});
