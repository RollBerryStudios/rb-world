import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { ITEMS } from '../src/data/items';
import { defaultAppearance } from '../src/data/races';
import type { RaceId } from '../src/data/types';
import { computeBody } from '../src/engine/character/proportions';
import { fingerPoint, gripCenter, gripGeo, measureGrip, solveGrip, thumbPoint } from '../src/engine/character/hands_grip';
import { handPreset, itemGripRadius, itemHasHandle } from '../src/engine/character/hands_pose';
import { MeshBuilder, skin1 } from '../src/engine/character/meshBuilder';
import { buildMainItem } from '../src/engine/character/props';
import { resolveOutfit } from '../src/engine/character/outfit';

const RACES: RaceId[] = ['human', 'dwarf', 'halfling', 'gnome', 'orc', 'dragonborn'];
const handOf = (r: RaceId, bt: 'm' | 'f' = 'm') => computeBody(defaultAppearance(r, bt)).hand;

/** kleinster Abstand der Haut eines Fingerglieds zur Stieloberfläche (Handlängen) */
function gap(h: ReturnType<typeof handOf>, R: number, f: number, seg: number, p = solveGrip(h, R * h.hl)): number {
  const g = gripGeo(h), c = gripCenter(g, R), r = g.f[f].r * [0.97, 0.88, 0.8][seg];
  let d = 1;
  for (let i = 0; i <= 12; i++) {
    const q = fingerPoint(g, p, f, seg, i / 12);
    d = Math.min(d, Math.hypot(q[0] - c[0], q[1] - c[1]) - R - r);
  }
  return d;
}

describe('Griff: Finger schließen sich bis zur Berührung', () => {
  it('jeder Finger liegt am Stiel an, keiner steckt darin – von 4,5 bis 32 mm Radius, alle Völker', () => {
    for (const race of RACES) for (const bt of ['m', 'f'] as const) {
      const h = handOf(race, bt);
      for (const r of [0.0045, 0.0075, 0.0125, 0.0165, 0.022, 0.032]) {
        const R = Math.round(r * 4000) / 4000 / h.hl;
        for (let f = 0; f < 4; f++) {
          const d = [0, 1, 2].map((s) => gap(h, R, f, s));
          // seitliche Neigung der Finger lässt höchstens Bruchteile eines Millimeters Unterschied zu
          expect(Math.min(...d) * h.hl, `${race} ${bt} r=${r} Finger ${f} steckt im Stiel`).toBeGreaterThan(-0.0012);
          // um einen dünnen Bügel reicht der Platz zwischen Handteller und Fingerbeere nicht ganz
          expect(Math.min(d[1], d[2]) * h.hl, `${race} ${bt} r=${r} Finger ${f} berührt nicht`).toBeLessThan(r < 0.006 ? 0.045 * h.hl : 0.0045);
        }
      }
    }
  });

  it('dicker Stiel: Finger offener; Faust: am engsten; Daumen liegt über den Fingern', () => {
    const h = handOf('human'), curl = (p: Float32Array): number => p[4] + p[5] + p[6];
    expect(curl(solveGrip(h, 0.03))).toBeLessThan(curl(solveGrip(h, 0.0145)));
    expect(curl(solveGrip(h, 0.0145))).toBeLessThan(curl(solveGrip(h, 0)));
    const g = gripGeo(h);
    for (const r of [0, 0.008, 0.0145, 0.02]) {
      const p = solveGrip(h, r), t = thumbPoint(g, p, 1, 1);
      let d = 1;
      for (const f of [0, 1]) for (const s of [1, 2]) for (let i = 0; i <= 8; i++) {
        const q = fingerPoint(g, p, f, s, i / 8);
        d = Math.min(d, Math.hypot(q[0] - t[0], q[1] - t[1], q[2] - t[2]) - g.f[f].r - g.rt);
      }
      // Kuppe liegt auf der Haut von Zeige- oder Mittelfinger
      expect(d * h.hl, `r=${r}`).toBeLessThan(0.006);
      expect(d * h.hl, `r=${r}`).toBeGreaterThan(-0.008);
    }
  });

  it('Zeigen: nur der Zeigefinger ist gestreckt; Pinzettengriff: Daumen trifft den Zeigefinger', () => {
    const h = handOf('human'), g = gripGeo(h), p = handPreset('point', h);
    expect(p[0] + p[1] + p[2]).toBeLessThan(0.3);
    for (const f of [1, 2, 3]) expect(p[f * 4] + p[f * 4 + 1] + p[f * 4 + 2]).toBeGreaterThan(3);
    for (const k of ['pinch', 'ring'] as const) {
      const q = handPreset(k, h), a = fingerPoint(g, q, 0, 2, 0.75), b = thumbPoint(g, q, 1, 1);
      expect(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) * h.hl, k).toBeLessThan(0.02);
    }
  });

  it('Griffstärke wird am Gegenstand gemessen: jede Haupthandwaffe hat einen greifbaren Stiel', () => {
    const bs = computeBody(defaultAppearance('human', 'm'));
    let n = 0;
    for (const it of ITEMS) {
      if (it.slot !== 'mainHand' || !it.visual || !itemHasHandle(it.visual.kind)) continue;
      const mb = new MeshBuilder();
      mb.detail = 1;
      const o = new THREE.Vector3(0.3, 0.8, 0.1), info = buildMainItem(mb, resolveOutfit({ mainHand: it.id }).main!, bs, o, skin1(0));
      expect(info.grip!, it.id).toBeGreaterThan(0.004);
      expect(info.grip!, it.id).toBeLessThan(0.036);
      expect(itemGripRadius(it.visual.kind, info.grip!, 1), it.id).toBeCloseTo(info.grip!, 6);
      n++;
    }
    expect(n).toBeGreaterThan(10);
  });

  it('measureGrip: Zylinder ergibt seinen Radius, daneben nichts', () => {
    const geo = new THREE.CylinderGeometry(0.02, 0.02, 0.4, 24), pos = geo.getAttribute('position').array, idx = [geo.index!.array];
    expect(measureGrip(pos, idx, { x: 0, y: 0, z: 0 }, 1)).toBeCloseTo(0.02, 3);
    expect(measureGrip(pos, idx, { x: 0.5, y: 0, z: 0 }, 1)).toBe(0);
  });
});
