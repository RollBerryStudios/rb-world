import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { Acc, type V3 } from '../src/engine/builders/arch/mesh';
import { archPoints, hewn, hewnBeam, roundOpening, stoneBox, wallPanel, Patch, type Opening } from '../src/engine/builders/arch/near';
import { buildRoof, type RoofInfo, type RoofSpec } from '../src/engine/builders/arch/roofs';
import type { RoofNear } from '../src/engine/builders/arch/roofs_near';
import { CLS_FAR, CLS_MID, classVisible, indexArrays, lodRanges, weld } from '../src/engine/builders/staticlod';

/** LOOK 3.1: Nahfassungen der Gebäude – Öffnungen, geschlossene Dächer, Wechsel zwischen Fern- und Nahform */

const mat = new THREE.MeshStandardMaterial();

/** Dreiecke [Eckpunkte] aller Teile, die `fn` erzeugt */
function collect(fn: (acc: Acc) => void): Float32Array {
  const acc = new Acc(null);
  fn(acc);
  const g = acc.toGroup('t');
  const out: number[] = [];
  g.updateMatrixWorld(true);
  g.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const geo = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry;
    const p = geo.getAttribute('position');
    for (let i = 0; i < p.count; i++) out.push(p.getX(i), p.getY(i), p.getZ(i));
  });
  return new Float32Array(out);
}

/** kleinster Strahlparameter eines Treffers auf eine VORDERSEITE (Rückseiten zählen nicht, wie beim Zeichnen) */
function hitFront(t: Float32Array, o: V3, d: V3): number {
  let best = Infinity;
  for (let i = 0; i < t.length; i += 9) {
    const ax = t[i], ay = t[i + 1], az = t[i + 2];
    const ux = t[i + 3] - ax, uy = t[i + 4] - ay, uz = t[i + 5] - az, vx = t[i + 6] - ax, vy = t[i + 7] - ay, vz = t[i + 8] - az;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const dn = nx * d[0] + ny * d[1] + nz * d[2];
    if (dn >= -1e-12) continue;
    const s = (nx * (ax - o[0]) + ny * (ay - o[1]) + nz * (az - o[2])) / dn;
    if (s <= 0 || s >= best) continue;
    const px = o[0] + d[0] * s - ax, py = o[1] + d[1] * s - ay, pz = o[2] + d[2] * s - az;
    const uu = ux * ux + uy * uy + uz * uz, vv = vx * vx + vy * vy + vz * vz, uv = ux * vx + uy * vy + uz * vz;
    const pu = px * ux + py * uy + pz * uz, pv = px * vx + py * vy + pz * vz;
    const det = uu * vv - uv * uv;
    const a = (vv * pu - uv * pv) / det, b = (uu * pv - uv * pu) / det;
    if (a >= -1e-5 && b >= -1e-5 && a + b <= 1 + 1e-5) best = s;
  }
  return best;
}

const near = (kind: RoofNear['kind']): RoofNear => ({ kind, mat, color: '#ffffff', s: kind === 'thatch' ? 2.4 : 1.6, seed: 7, sag: kind === 'thatch' ? 0 : 0.06, wood: { mat, planks: mat, color: '#ffffff' } });

describe('LOOK 3.1 – Stufen', () => {
  it("'far' ist nur in der Ferne sichtbar, wirft aber immer den Schatten; 'mid' nie", () => {
    for (const level of [0, 1]) expect(classVisible(CLS_FAR, level, 3, false)).toBe(true);
    for (const level of [2, 3]) expect(classVisible(CLS_FAR, level, 3, false)).toBe(false);
    for (const level of [0, 1, 2, 3]) {
      expect(classVisible(CLS_FAR, level, 1, true)).toBe(true);
      expect(classVisible(CLS_FAR, level, 0, true)).toBe(false);
    }
    expect([0, 1, 2, 3].map((l) => classVisible(CLS_MID, l, 3, false))).toEqual([false, true, false, false]);
    for (const level of [0, 1, 2, 3]) expect(classVisible(CLS_MID, level, 3, true)).toBe(false);
  });
});

describe('LOOK 3.1 – Eckpunkte zusammenlegen', () => {
  it('stückweise mit Versatz ergibt dieselben Dreiecke wie am Stück', () => {
    const n = 600;
    const p = new Float32Array(n * 3), u = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) { const k = (i * 7) % 90; p.set([k, k * 0.5, -k], i * 3); u.set([k % 5, 1], i * 2); }
    const whole = indexArrays([p, u], [3, 2], n);
    expect(whole.vertexCount).toBe(90);
    const idx = new Uint32Array(n);
    const a = weld([p.subarray(0, 900), u.subarray(0, 600)], [3, 2], 300, idx, 0, 0);
    const b = weld([p.subarray(900), u.subarray(600)], [3, 2], 300, idx, 300, a.length);
    for (let i = 0; i < n; i++) {
      const src = i < 300 ? a[idx[i]] : 300 + b[idx[i] - a.length];
      for (let k = 0; k < 3; k++) expect(p[src * 3 + k]).toBe(p[i * 3 + k]);
      for (let k = 0; k < 3; k++) expect(whole.attrs[0][whole.index[i] * 3 + k]).toBe(p[i * 3 + k]);
    }
  });
  it('Nahform der Gebäude beginnt auf Mittel und Niedrig später als auf Hoch, aber vor der einfachen Form', () => {
    const h = lodRanges('high'), m = lodRanges('medium'), l = lodRanges('low');
    expect(h.detail).toBeGreaterThan(m.detail);
    expect(m.detail).toBeGreaterThan(l.detail);
    for (const r of [h, m, l]) { expect(r.near).toBeGreaterThan(r.detail); expect(r.detail).toBeGreaterThan(r.fine); }
  });
});

describe('LOOK 3.1 – Wände', () => {
  const ops: Opening[] = [
    { x0: -1.5, x1: -0.5, y0: 1, y1: 2, depth: 0.2 },
    { x0: 0.5, x1: 1.3, y0: 0.8, y1: 1.8, depth: 0.3, arch: { kind: 'lancet', rise: 0.69 } },
    roundOpening(2.4, 1.6, 0.4, 0.3),
  ];
  const t = collect((acc) => wallPanel(acc, mat, { x0: -3, x1: 3, y0: 0, y1: 3, s: 2, color: '#ffffff', openings: ops, wave: 0.05, seed: 3 }));

  it('Wand ist außerhalb der Öffnungen geschlossen', () => {
    for (let x = -2.95; x < 3; x += 0.093) for (let y = 0.05; y < 3; y += 0.11) {
      const inRect = ops.some((o) => x > o.x0 - 0.01 && x < o.x1 + 0.01 && y > o.y0 - 0.01 && y < o.y1 + (o.arch?.rise ?? 0) + 0.01);
      if (!inRect) expect(hitFront(t, [x, y, 5], [0, 0, -1]), `${x.toFixed(2)}/${y.toFixed(2)}`).toBeCloseTo(5, 3);
    }
  });
  it('Öffnungen sind frei, Laibungen zeigen nach innen', () => {
    for (const [x, y] of [[-1, 1.5], [0.9, 1.3], [0.9, 2.2], [2.4, 1.6], [2.4, 1.3]]) expect(hitFront(t, [x, y, 5], [0, 0, -1])).toBe(Infinity);
    // schräger Blick trifft die Laibung zwischen Wandfläche und Tiefe
    for (const o of ops) {
      const cx = (o.x0 + o.x1) / 2, cy = o.y0 + 0.4;
      const w = (o.x1 - o.x0) / 2;
      const s = hitFront(t, [cx - w, cy, w], [0.95, 0, -0.5]);
      expect(s).toBeLessThan(Infinity);
    }
  });
  it('Bogenpunkte: von Kämpfer zu Kämpfer, Scheitel in der Mitte', () => {
    for (const o of ops) {
      const p = archPoints(o);
      expect(p[0][0]).toBeCloseTo(o.x0, 6);
      expect(p[p.length - 1][0]).toBeCloseTo(o.x1, 6);
      if (o.arch) expect(Math.max(...p.map((q) => q[1]))).toBeCloseTo(o.y1 + o.arch.rise, 3);
    }
  });
});

describe('LOOK 3.1 – Dächer ohne Löcher', () => {
  const W = 7, D = 5;
  const specs: [string, RoofSpec, RoofNear['kind']][] = [
    ['Ziegel, Satteldach', { kind: 'gable', W, D, y0: 3, pitch: 0.9, ovE: 0.5, ovG: 0.35, t: 0.13, s: 1.6 }, 'tile'],
    ['Schiefer, Walmdach', { kind: 'hip', W, D, y0: 3, pitch: 0.7, ovE: 0.5, ovG: 0.5, t: 0.13, s: 1.9 }, 'slate'],
    ['Reet, Krüppelwalm', { kind: 'halfhip', W, D, y0: 3, pitch: 0.92, ovE: 0.5, ovG: 0.4, t: 0.34, hipFrac: 0.4, s: 2.4 }, 'thatch'],
    ['Reet, Satteldach', { kind: 'gable', W, D, y0: 3, pitch: 0.95, ovE: 0.5, ovG: 0.4, t: 0.34, s: 2.4 }, 'thatch'],
  ];
  for (const [name, spec, kind] of specs) {
    // nur die Nahfassung: einfache Dachplatte ('far') ausblenden
    let info: RoofInfo | null = null;
    const t = collect((acc) => {
      const tris = acc.tris.bind(acc);
      acc.tris = (m, p, n, uv, mx, o) => { if (o?.detail !== 'far') tris(m, p, n, uv, mx, o); };
      info = buildRoof(acc, mat, spec, { near: near(kind) });
    });
    it(`${name}: von oben, schräg und von unten geschlossen`, () => {
      expect(t.length).toBeGreaterThan(9 * 200);
      const X = W / 2, Z = D / 2;
      for (let x = -X; x <= X; x += 0.31) for (let z = -Z; z <= Z; z += 0.27) {
        // von oben
        expect(hitFront(t, [x, 20, z + 0.003], [0, -1, 0]), `oben ${x.toFixed(2)}/${z.toFixed(2)}`).toBeLessThan(Infinity);
        // flach von vorn auf die Fläche: durch die Stufen der Reihen darf man nicht hindurchsehen
        // (am Walm nur dort, wo die Vorderfläche die Außenfläche ist)
        const xv = x * 0.6;
        if (z > 0.3 && (spec.kind !== 'hip' || X - Math.abs(xv) > Z - z + 0.1)) {
          const y = 3 + (Z - z) * Math.tan(spec.pitch) * 0.95;
          expect(hitFront(t, [xv, y - 1.2, z + 6], [0, 0.2, -1]), `vorn ${x.toFixed(2)}/${z.toFixed(2)}`).toBeLessThan(Infinity);
        }
      }
      // flach hangaufwärts über die Fläche: der Blick endet an der nächsten Stufe, statt unter ihr hindurchzugehen
      const cp = Math.cos(spec.pitch), sp = Math.sin(spec.pitch), a = 0.09;
      const dir: V3 = [0, sp * Math.cos(a) - cp * Math.sin(a), -(cp * Math.cos(a) + sp * Math.sin(a))];
      for (let x = -1; x <= 1; x += 0.037) for (const z of [Z - 0.2, Z - 0.6]) {
        const y = info!.top(x, z);
        const s = hitFront(t, [x, y + 0.1 * cp, z + 0.1 * sp], dir);
        expect(s, `Stufe ${x.toFixed(2)}/${z}`).toBeLessThan(kind === 'thatch' ? 2.6 : 1.9);
      }
      // Reetrand: von der Seite trifft man die Schnittkante, nicht die Innenseite gegenüber (am Krüppelwalm endet der
      // gerundete Rand rund 15 cm über der Unterkante der einfachen Dachplatte)
      if (kind === 'thatch') for (let z = -Z; z <= Z; z += 0.083) for (const sx of [-1, 1]) for (const dy of [0.3, 0.6, spec.kind === 'halfhip' ? 0.65 : 0.85]) {
        const xe = X + spec.ovG, y = info!.top(xe - 0.02, z) - dy * (spec.t / cp);
        const s = hitFront(t, [sx * (xe + 2), y - 0.6, z], [-sx, 0.3, 0]);
        expect(s, `Rand ${z.toFixed(2)}/${dy}`).toBeLessThan(2.5);
      }
      // Überstand von unten: rund ums Haus kein Himmel zwischen Wand und Dachkante
      for (let x = -X - spec.ovG + 0.2; x <= X + spec.ovG - 0.2; x += 0.23) for (const z of [Z + 0.12, Z + 0.3]) for (const s of [-1, 1]) {
        expect(hitFront(t, [x, 0, s * z], [0, 1, 0]), `unten ${x.toFixed(2)}/${(s * z).toFixed(2)}`).toBeLessThan(Infinity);
      }
      if (kind === 'thatch') for (let z = -Z; z <= Z; z += 0.17) for (const s of [-1, 1]) {
        expect(hitFront(t, [s * (X + 0.12), 0, z], [0, 1, 0]), `Ortgang ${z.toFixed(2)}`).toBeLessThan(Infinity);
        // schräg von außen unten zwischen Wand und Ortgang hinein
        const yu = info!.under(X + 0.12, z);
        expect(hitFront(t, [s * (X + 0.12 + 1), yu - 1.7, z], [-s * 0.5, 0.85, 0]), `Ortgang schräg ${z.toFixed(2)}`).toBeLessThan(Infinity);
      }
    });
  }
});

describe('LOOK 3.1 – Balken und Steine', () => {
  it('Körper sind nach außen gerichtet und bleiben in ihrem Maß', () => {
    const box = collect((acc) => stoneBox(acc, mat, 1, 0, 2, 3, 0.8, 0.6, { color: '#ffffff', bottom: true }));
    for (const d of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]] as V3[]) {
      const o: V3 = [1 - d[0] * 5 + 0.02, 1 - d[1] * 5, 3 - d[2] * 5 + 0.02];
      expect(hitFront(box, o, d)).toBeLessThan(5);
    }
    for (let i = 0; i < box.length; i += 3) {
      expect(Math.abs(box[i] - 1)).toBeLessThanOrEqual(0.4 + 1e-5);
      expect(Math.abs(box[i + 2] - 3)).toBeLessThanOrEqual(0.3 + 1e-5);
    }
    const beam = collect((acc) => hewnBeam(acc, mat, [0, 0, 0], [2, 1, 0], 0.2, 0.2, { color: '#ffffff' }));
    expect(hitFront(beam, [1, 5, 0], [0, -1, 0])).toBeLessThan(5);
    expect(hitFront(beam, [1, -5, 0], [0, 1, 0])).toBeLessThan(6);
    const h = collect((acc) => hewn(acc, mat, -1, 0, 1, 0, 0.2, { color: '#ffffff', bend: 0.1 }));
    expect(hitFront(h, [0, 0.1, 5], [0, 0, -1])).toBeLessThan(5);
  });
  it('Umlaufsinn folgt der angegebenen Außenrichtung, nicht der Lichtnormale', () => {
    const pa = new Patch();
    pa.tri([[0, 0, 0], [1, 0, 0], [0, 1, 0]], [[0.1, 0, -1], [0, 0, 1], [0, 0, 1]], [[0, 0], [0, 0], [0, 0]], [1, 1, 1], [0, 0, 1]);
    const [, , , bx, by, , cx, cy] = pa.p;
    expect(bx * cy - by * cx).toBeGreaterThan(0);
  });
});
