import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { plainForm } from '../src/engine/builders/plainform';
import { GeometrySink } from '../src/engine/builders/sink';
import {
  CLS_CORE, CLS_FINE, CLS_NEAR_CAST, FORM_FAR, FORM_FULL, FORM_NEAR, StaticBatch, classVisible, lodRanges,
} from '../src/engine/builders/staticlod';

/** Version 3.2.0: einfache Zweitformen kleiner Teile (Entfernung, Schattenbild, „Niedrig“) */

const tris = (g: THREE.BufferGeometry): number => (g.index?.count ?? g.getAttribute('position').count) / 3;
const bounds = (g: THREE.BufferGeometry): THREE.Box3 => {
  g.computeBoundingBox();
  return g.boundingBox!;
};
/** größter Abstand der Eckpunkte von `a` zur Fläche von `b` */
function deviation(a: THREE.BufferGeometry, b: THREE.BufferGeometry): number {
  const P = a.getAttribute('position'), Q = b.getAttribute('position'), t = new THREE.Triangle(), p = new THREE.Vector3(), c = new THREE.Vector3();
  let worst = 0;
  for (let i = 0; i < P.count; i++) {
    p.fromBufferAttribute(P, i);
    let best = Infinity;
    for (let k = 0; k < Q.count; k += 3) {
      t.setFromAttributeAndIndices(Q, k, k + 1, k + 2);
      best = Math.min(best, t.closestPointToPoint(p, c).distanceTo(p));
    }
    worst = Math.max(worst, best);
  }
  return worst;
}

describe('3.2.0 – Zweitformen', () => {
  it('ein runder Krug wird deutlich einfacher und bleibt nah an der alten Form', () => {
    const g = new THREE.CylinderGeometry(0.06, 0.07, 0.16, 28, 4);
    const { near, far } = plainForm(g);
    expect(near).not.toBeNull();
    expect(far).not.toBeNull();
    expect(tris(near!)).toBeLessThanOrEqual(tris(g) * 0.6);
    expect(tris(far!)).toBeLessThanOrEqual(tris(near!));
    expect(deviation(g, near!)).toBeLessThan(0.02);
    expect(deviation(g, far!)).toBeLessThan(0.03);
  });

  it('Umrisse bleiben stehen: der umgebende Quader ändert sich höchstens um die Fehlergrenze', () => {
    for (const g of [new THREE.SphereGeometry(0.3, 24, 18), new THREE.CylinderGeometry(0.2, 0.25, 0.5, 24, 3), new THREE.TorusGeometry(0.4, 0.09, 12, 36)]) {
      const { near, far } = plainForm(g);
      for (const [f, tol] of [[near, 0.03], [far, 0.06]] as const) {
        if (!f) continue;
        const a = bounds(g), b = bounds(f);
        expect(a.min.distanceTo(b.min)).toBeLessThan(tol * 1.8);
        expect(a.max.distanceTo(b.max)).toBeLessThan(tol * 1.8);
      }
    }
  });

  it('übernimmt Farbe und Texturlage unverändert von Eckpunkten der alten Form (nichts wird gemischt)', () => {
    const g = new THREE.CylinderGeometry(0.1, 0.1, 0.3, 24, 6).toNonIndexed();
    const n = g.getAttribute('position').count, col = new Float32Array(n * 3).fill(0.4);
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const known = new Set<string>(), U = g.getAttribute('uv');
    for (let i = 0; i < n; i++) known.add(`${U.getX(i)},${U.getY(i)}`);
    const f = plainForm(g).far!;
    const V = f.getAttribute('uv'), C = f.getAttribute('color');
    for (let i = 0; i < V.count; i++) {
      expect(known.has(`${V.getX(i)},${V.getY(i)}`)).toBe(true);
      expect(C.getX(i)).toBeCloseTo(0.4, 5);
    }
  });

  it('fein gemusterte Farben und Blattbüschel behalten die volle Form', () => {
    const g = new THREE.PlaneGeometry(1, 1, 16, 16).toNonIndexed(), n = g.getAttribute('position').count;
    const col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) col.fill(Math.floor(i / 6) % 2 ? 0.9 : 0.1, i * 3, i * 3 + 3);
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    expect(plainForm(g)).toEqual({ near: null, far: null });
    // Büschel aus 60 schmalen, wirr stehenden Blättern
    const pos: number[] = [];
    for (let i = 0; i < 60; i++) {
      const a = i * 2.4, r = 0.05 + (i % 7) * 0.03, x = Math.cos(a) * r, z = Math.sin(a) * r, y = (i % 11) * 0.04;
      pos.push(x, y, z, x + 0.02, y + 0.01, z, x + Math.cos(a) * 0.1, y + 0.12, z + Math.sin(a) * 0.1);
    }
    const leaf = new THREE.BufferGeometry();
    leaf.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    leaf.computeVertexNormals();
    expect(plainForm(leaf).near).toBeNull();
  });

  it('die Fehlergrenze richtet sich nach der Größe am Einsatzort', () => {
    const ball = new THREE.SphereGeometry(0.5, 32, 24);
    const small = plainForm(ball, 0.12, 0.12, 0.12), big = plainForm(ball, 3, 3, 3);
    expect(plainForm(ball, 0.12, 0.12, 0.12)).toBe(small); // Zwischenspeicher
    expect(small.near).not.toBeNull();
    // auf 3 m wären dieselben groben Flächen eine Handbreit daneben: feinere Form oder gar keine
    expect(big.near === null || tris(big.near) > tris(small.near!)).toBe(true);
  });

  it('jede Formstufe zeichnet genau eine Form, das Schattenbild immer die grobe', () => {
    const sets = [[FORM_FULL, FORM_NEAR, FORM_FAR], [FORM_FULL, FORM_NEAR | FORM_FAR], [FORM_FULL | FORM_NEAR, FORM_FAR]];
    for (const forms of sets) {
      for (const form of [0, 1, 2]) {
        expect(forms.filter((f) => classVisible(CLS_CORE | f, 3, 3, false, form)).length).toBe(1);
        const cast = forms.filter((f) => classVisible(CLS_NEAR_CAST | f, 3, 3, true, form));
        expect(cast).toHaveLength(1);
        expect(cast[0] & FORM_FAR).toBe(FORM_FAR);
      }
      // Detailstufen gelten weiter
      for (const f of forms) expect(classVisible(CLS_FINE | f, 2, 3, false, 2)).toBe(false);
    }
  });

  it('„Niedrig“ nimmt in der Nähe die einfache, „Mittel“ und „Hoch“ die volle Form', () => {
    expect(lodRanges('low').best).toBe(1);
    expect(lodRanges('medium').best).toBe(2);
    expect(lodRanges('high').best).toBe(2);
    expect(lodRanges('high').form).toBeGreaterThan(lodRanges('medium').form);
  });

  it('eine Charge zeichnet je Stufe nur eine Form; bewegliche Objekte bekommen nur die volle', () => {
    const mat = new THREE.MeshStandardMaterial(), g = new THREE.CylinderGeometry(0.3, 0.3, 0.9, 32, 5), sink = new GeometrySink();
    sink.add(g, mat, new THREE.Matrix4().makeTranslation(2, 0.45, 2));
    const { group, lod } = sink.buildStatic(16);
    const batch = group.children.find((o): o is StaticBatch => o instanceof StaticBatch)!;
    const cam = new THREE.PerspectiveCamera(60, 1, 0.1, 400);
    cam.position.set(2, 0.5, 6);
    cam.updateMatrixWorld();
    const count = (q: 'high' | 'low', z: number): number => {
      cam.position.z = z;
      cam.updateMatrixWorld();
      lod.setQuality(q);
      lod.update(cam.position);
      batch.select(cam, false);
      return batch.lastMainTris;
    };
    const full = count('high', 6), plain = count('low', 6), far = count('high', 60);
    expect(full).toBe(tris(g));
    expect(plain).toBeGreaterThan(0);
    expect(plain).toBeLessThanOrEqual(full * 0.6);
    expect(far).toBeLessThanOrEqual(plain);
    expect(count('high', 6)).toBe(full);
    // Höhenabtastung: grobe Form, danach wieder wie zuvor
    lod.withoutFine(() => batch.select(cam, false));
    expect(batch.lastMainTris).toBe(far);
    batch.select(cam, false);
    expect(batch.lastMainTris).toBe(full);
    const loose = new GeometrySink();
    loose.add(g, mat);
    const mesh = loose.build().children[0] as THREE.Mesh;
    expect(tris(mesh.geometry)).toBe(tris(g));
    lod.dispose();
  });
});
