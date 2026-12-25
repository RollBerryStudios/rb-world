import { describe, expect, it } from 'vitest';
import { FINGER_SHAPE, handMesh, handShape, type HandRatios } from '../src/engine/character/hand_shape';

/** Handform 3.2: eine geschlossene Fläche, Finger an den richtigen Knochen, Ring passt auf den Unterarm */
const RATIOS: HandRatios = { hw: 0.45, th: 0.075, fr: 0.047, mcp: 0.48, pip: 0.69, z0: 0.011, rw: 0.16, rz: 0.163, thumb: [0.019, -0.12, 0.153], claws: false };

describe('Handform (3.2)', () => {
  it('Netz: endliche Punkte, Einheitsnormalen, gültige Dreiecke, Gewichte in Summe ≤ 1', () => {
    for (const [fine, cols] of [[true, 24], [true, 18], [false, 9]] as const) {
      const m = handMesh(RATIOS, fine, cols), n = m.pos.length / 3;
      expect(m.pos.every(Number.isFinite)).toBe(true);
      expect(m.nor.length).toBe(n * 3);
      expect(m.w.length).toBe(n * 3);
      expect(m.tint.length).toBe(n * 4);
      for (let i = 0; i < n; i++) {
        expect(Math.hypot(m.nor[i * 3], m.nor[i * 3 + 1], m.nor[i * 3 + 2])).toBeCloseTo(1, 4);
        const s = m.w[i * 3] + m.w[i * 3 + 1] + m.w[i * 3 + 2];
        expect(s).toBeGreaterThanOrEqual(0);
        expect(s).toBeLessThanOrEqual(1 + 1e-9);
      }
      for (const i of m.idx) expect(i).toBeLessThan(n);
      expect(m.idx.length / 3, fine ? 'Fein' : 'Mittel').toBeLessThanOrEqual(fine ? 2100 : 400);
    }
  });

  it('Handgelenkring liegt genau auf dem Ring des Unterarms und hängt nur am Arm', () => {
    const m = handMesh(RATIOS, true, 24);
    for (let j = 0; j < 24; j++) {
      const x = m.pos[j * 3], y = m.pos[j * 3 + 1], z = m.pos[j * 3 + 2] + RATIOS.z0;
      expect(y).toBeCloseTo(0, 9);
      expect((x / RATIOS.rw) ** 2 + (z / RATIOS.rz) ** 2).toBeCloseTo(1, 6);
      expect(m.w.slice(j * 3, j * 3 + 3)).toEqual([0, 0, 0]);
    }
  });

  it('vier Finger und Daumen: Spitzen auf der Hautfläche, Mittelfinger am längsten, Krallenhand ohne Nägel', () => {
    const S = handShape(RATIOS);
    expect(S.fingers.length).toBe(FINGER_SHAPE.length);
    for (const d of [...S.fingers, S.thumb]) {
      const c = d.at(d.L * 0.8), out = d.at(d.L + d.r);
      expect(S.full(c[0], c[1], c[2])).toBeLessThan(0);
      expect(S.full(out[0], out[1], out[2])).toBeGreaterThan(0);
    }
    const tips = S.fingers.map((d) => d.at(d.L)[1]);
    expect(Math.min(...tips)).toBe(tips[1]);
    const nails = handMesh(RATIOS, true, 24), claws = handMesh({ ...RATIOS, claws: true }, true, 24);
    expect(nails.nailFrom).toBeLessThan(nails.pos.length / 3);
    expect(claws.nailFrom).toBe(claws.pos.length / 3);
  });

  it('gleiche Verhältnisse liefern dasselbe Netz (nur einmal berechnet)', () => {
    expect(handMesh({ ...RATIOS }, true, 24)).toBe(handMesh(RATIOS, true, 24));
  });
});
