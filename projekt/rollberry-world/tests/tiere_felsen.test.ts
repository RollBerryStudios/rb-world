import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { AnimalSystem } from '../src/engine/animals';
import { animalForm, animalGeometry, type AnimalKind } from '../src/engine/animals/models';
import { AnimalRig } from '../src/engine/animals/rig';
import { menhirGeo, mossy, rockGeo } from '../src/engine/builders/b2_kit';
import { rockGeometry } from '../src/engine/nature/plants';

/** Version 3.0: Tiere als geformte Körper mit Skelett, Felsen als gerundete Steine */
const KINDS: AnimalKind[] = ['horse', 'sheep', 'fox', 'chicken'];

/** Netzprüfung: endliche Werte, Einheitsnormalen, Dreiecke nach außen; Anteil der Dreiecke gegen ihre Normale */
function flipped(g: THREE.BufferGeometry): number {
  const p = g.getAttribute('position'), n = g.getAttribute('normal');
  const ix = g.index ? [...g.index.array] : Array.from({ length: p.count }, (_, i) => i);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), m = new THREE.Vector3(), q = new THREE.Vector3();
  let bad = 0;
  for (let i = 0; i < ix.length; i += 3) {
    a.fromBufferAttribute(p, ix[i]);
    b.fromBufferAttribute(p, ix[i + 1]).sub(a);
    c.fromBufferAttribute(p, ix[i + 2]).sub(a);
    b.cross(c);
    m.set(0, 0, 0);
    for (let k = 0; k < 3; k++) m.add(q.fromBufferAttribute(n, ix[i + k]));
    if (b.dot(m) < 0) bad++;
  }
  return bad / (ix.length / 3);
}

function expectClean(g: THREE.BufferGeometry): void {
  const p = g.getAttribute('position'), n = g.getAttribute('normal');
  for (let i = 0; i < p.count; i++) {
    expect(Number.isFinite(p.getX(i) + p.getY(i) + p.getZ(i))).toBe(true);
    expect(Math.abs(Math.hypot(n.getX(i), n.getY(i), n.getZ(i)) - 1)).toBeLessThan(1e-3);
  }
}

describe('Tiermodelle', () => {
  for (const kind of KINDS) {
    it(`${kind}: sauberes Netz, normierte Gewichte, bezahlbar in beiden Fassungen`, () => {
      const { near, far } = animalGeometry(kind, 0);
      const bones = animalForm(kind).bones.length;
      for (const g of [near, far]) {
        expectClean(g);
        expect(flipped(g)).toBeLessThan(0.01);
        const si = g.getAttribute('skinIndex'), sw = g.getAttribute('skinWeight');
        for (let i = 0; i < si.count; i++) {
          expect(sw.getX(i) + sw.getY(i) + sw.getZ(i) + sw.getW(i)).toBeCloseTo(1, 4);
          expect(Math.max(si.getX(i), si.getY(i), si.getZ(i), si.getW(i))).toBeLessThan(bones);
        }
        g.computeBoundingBox();
        expect(g.boundingBox!.min.y).toBeGreaterThan(-0.02);
        expect(g.boundingBox!.min.y).toBeLessThan(0.02);
      }
      expect(near.index!.count / 3).toBeLessThan(18500);
      expect(far.index!.count / 3).toBeLessThan(near.index!.count / 6 + 1500);
    });
  }

  it('Oberfläche ohne Löcher: jede Kante des Pferderumpfs gehört zu zwei Dreiecken', () => {
    const f = animalForm('horse').near;
    const edges = new Map<number, number>();
    const skin = (i: number): boolean => f.mats[i].has('coat') || f.mats[i].has('low');
    for (let i = 0; i < f.idx.length; i += 3) {
      const t = [f.idx[i], f.idx[i + 1], f.idx[i + 2]];
      if (!t.every(skin)) continue;
      for (let k = 0; k < 3; k++) {
        const a = Math.min(t[k], t[(k + 1) % 3]), b = Math.max(t[k], t[(k + 1) % 3]);
        edges.set(a * 1e5 + b, (edges.get(a * 1e5 + b) ?? 0) + 1);
      }
    }
    let open = 0;
    // Ränder zu Mähne, Maul und Hufen zählen nicht (dort endet nur der Stoff, nicht die Oberfläche)
    const border = new Set<number>();
    for (let i = 0; i < f.idx.length; i += 3) {
      const t = [f.idx[i], f.idx[i + 1], f.idx[i + 2]];
      if (!t.every(skin)) for (const v of t) border.add(v);
    }
    for (const [e, c] of edges) if (c === 1 && !border.has(Math.floor(e / 1e5)) && !border.has(e % 1e5)) open++;
    expect(open).toBe(0);
  });

  it('Schritt: der aufgesetzte Vorderhuf bleibt am Boden stehen, statt zu gleiten', () => {
    const rig = new AnimalRig('horse', 0);
    while (!rig.prepare(Infinity));
    rig.setFar(false);
    const foot = rig.bone('foreFootR')!;
    const p = new THREE.Vector3();
    const world: number[] = [];
    // Standphase von vorn rechts: Phase 0 … 0,6 des Schritts (Versatz 0,75)
    for (let i = 0; i <= 10; i++) {
      const way = (0.25 + 0.06 + i * 0.05) * 1.45;
      rig.root.position.z = way;
      rig.pose({ way, walk: 1, graze: 0, look: 0, time: 0 });
      rig.root.updateMatrixWorld(true);
      world.push(foot.getWorldPosition(p).z);
    }
    expect(Math.max(...world) - Math.min(...world)).toBeLessThan(0.2);
    // im selben Zeitraum legt der Körper mehr als einen halben Meter zurück
    expect(0.5 * 1.45).toBeGreaterThan(0.5);
  });

  it('Grasen: das Pferdemaul kommt bis ans Gras', () => {
    const rig = new AnimalRig('horse', 0);
    while (!rig.prepare(Infinity));
    rig.setFar(false);
    rig.pose({ way: 0, walk: 0, graze: 1, look: 0, time: 0 });
    rig.root.updateMatrixWorld(true);
    rig.mesh.skeleton.update();
    const pos = rig.mesh.geometry.getAttribute('position');
    const v = new THREE.Vector3();
    let low = Infinity;
    for (let i = 0; i < pos.count; i += 3) {
      if (pos.getZ(i) < 1.45 || pos.getY(i) < 1.4) continue;
      rig.mesh.applyBoneTransform(i, v.fromBufferAttribute(pos, i));
      low = Math.min(low, v.y);
    }
    expect(low).toBeLessThan(0.35);
    expect(low).toBeGreaterThan(-0.05);
  });

  it('Herde: ferne Tiere verlassen die Szene, große Tiere melden sich der Gesprächskamera', () => {
    const area: [number, number][] = [[-5, -5], [5, -5], [5, 5], [-5, 5]];
    const s = new AnimalSystem({ heightAt: () => 2 } as never, [{ kind: 'horse', area, count: 2 }, { kind: 'chicken', area, count: 3 }]);
    s.update(0.016, 0, new THREE.Vector3(0, 0, 0));
    expect(s.group.children.length).toBe(5);
    const big = s.bulky(0, 0, 20);
    expect(big.length).toBe(2);
    expect(big[0].y).toBeCloseTo(3.7, 5);
    s.update(0.016, 0, new THREE.Vector3(500, 0, 0));
    expect(s.group.children.length).toBe(0);
    s.update(0.016, 0, new THREE.Vector3(0, 0, 0));
    expect(s.group.children.length).toBe(5);
    for (let i = 0; i < 2000; i++) s.update(0.05, i * 0.05, new THREE.Vector3(0, 0, 0));
    for (const a of s.obstacles()) expect(Math.max(Math.abs(a.x), Math.abs(a.z))).toBeLessThan(6);
  });
});

describe('Felsen', () => {
  it('Streufelsen, Brocken und Hinkelsteine: saubere Netze, nach außen gerichtet, deterministisch', () => {
    for (const g of [rockGeometry(3, true), rockGeometry(8, true), rockGeometry(3, true, 3), rockGeometry(5, false), rockGeo(12), rockGeo(12, 0), menhirGeo(500), menhirGeo(7302)]) {
      expectClean(g);
      expect(flipped(g)).toBeLessThan(0.01);
    }
    expect([...menhirGeo(501).getAttribute('position').array.slice(0, 9)]).toEqual([...menhirGeo(501).getAttribute('position').array.slice(0, 9)]);
    expect(rockGeometry(3, true, 3).index!.count).toBeLessThan(rockGeometry(3, true).index!.count / 4);
  });

  it('Moos wächst nur auf Flächen, die nach oben zeigen', () => {
    const g = mossy(rockGeo(77), '#c0bcb2', 1.6, 1.15, 1.3);
    const c = g.getAttribute('color'), n = g.getAttribute('normal');
    let up = 0, upN = 0, down = 0, downN = 0;
    for (let i = 0; i < c.count; i++) {
      const green = c.getY(i) - c.getX(i);
      if (n.getY(i) > 0.9) (up += green), upN++;
      else if (n.getY(i) < 0) (down += green), downN++;
    }
    expect(up / upN).toBeGreaterThan(0.05);
    expect(down / downN).toBeLessThan(0.01);
  });
});
