import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { Acc, P } from '../src/engine/builders/arch/mesh';
import { GeometrySink, type BuildContext } from '../src/engine/builders/sink';
import {
  CLS_CORE, CLS_CORE_NOCAST, CLS_DETAIL, CLS_DETAIL_CAST, CLS_FINE, CLS_NEAR, CLS_NEAR_CAST, FINE_MAX_SIZE, NEAR_MAX_SIZE,
  StaticBatch, StaticLod, autoDetail, cellLevel, cellShadow, classVisible, detailClass, indexArrays, indexGeometry, lodRanges, morton2,
  type LodRanges,
} from '../src/engine/builders/staticlod';

/** PERF2 Rolle B: Indizieren, Detailstufen, Zellen und Abschnittsauswahl der statischen Chargen */

const R: LodRanges = { near: 140, detail: 90, fine: 40, form: 26, best: 2, shadow: 70, detailShadow: 35 };

function cameraAt(x: number, y: number, z: number, lookX: number, lookZ: number): THREE.PerspectiveCamera {
  const cam = new THREE.PerspectiveCamera(62, 16 / 9, 0.1, 1000);
  cam.position.set(x, y, z);
  cam.lookAt(lookX, y, lookZ);
  cam.updateMatrixWorld();
  return cam;
}

describe('Indizieren', () => {
  it('legt bitgleiche Vertices zusammen und erhält die Dreiecksreihenfolge', () => {
    const box = new THREE.BoxGeometry(1, 2, 3).toNonIndexed();
    const n = box.getAttribute('position').count;
    const ig = indexGeometry(box);
    expect(n).toBe(36);
    expect(ig.getAttribute('position').count).toBe(24);
    expect(ig.index!.count).toBe(36);
    // Positionen je Index-Ecke unverändert
    const a = box.getAttribute('position');
    const b = ig.getAttribute('position');
    for (let i = 0; i < 36; i++) {
      const j = ig.index!.getX(i);
      expect(b.getX(j)).toBe(a.getX(i));
      expect(b.getY(j)).toBe(a.getY(i));
      expect(b.getZ(j)).toBe(a.getZ(i));
    }
  });

  it('unterscheidet Vertices mit abweichendem Attribut (Normale/UV/Farbe)', () => {
    const pos = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 1, 0]);
    const nor = new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 0, 1, 0, 0, 1]);
    const r = indexArrays([pos, nor], [3, 3], 6);
    expect(r.vertexCount).toBe(4);
    expect(Array.from(r.index)).toEqual([0, 1, 2, 3, 1, 2]);
    expect(r.index).toBeInstanceOf(Uint16Array);
  });

  it('Uint32-Index ab mehr als 65535 eindeutigen Vertices', () => {
    const count = 70002;
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count * 3; i++) pos[i] = i;
    const r = indexArrays([pos], [3], count);
    expect(r.vertexCount).toBe(count);
    expect(r.index).toBeInstanceOf(Uint32Array);
  });
});

describe('Detailstufen', () => {
  it('Klassen aus Stufe und Schattenwurf; Feinteile werfen nie Schatten', () => {
    expect(detailClass('core', true)).toBe(CLS_CORE);
    expect(detailClass('core', false)).toBe(CLS_CORE_NOCAST);
    expect(detailClass('near', true)).toBe(CLS_NEAR_CAST);
    expect(detailClass('near', false)).toBe(CLS_NEAR);
    expect(detailClass('detail', true)).toBe(CLS_DETAIL_CAST);
    expect(detailClass('detail', false)).toBe(CLS_DETAIL);
    expect(detailClass('fine', true)).toBe(CLS_FINE);
  });

  it('automatische Einstufung nach Größe', () => {
    expect(autoDetail('core', FINE_MAX_SIZE * 0.9)).toBe('fine');
    expect(autoDetail('detail', FINE_MAX_SIZE * 0.9)).toBe('fine');
    expect(autoDetail('core', NEAR_MAX_SIZE * 0.9)).toBe('near');
    expect(autoDetail('detail', NEAR_MAX_SIZE * 0.9)).toBe('detail');
    expect(autoDetail('core', 5)).toBe('core');
  });

  it('Zellstufe nach Abstand mit Hysterese', () => {
    const h = 4;
    expect(cellLevel(10, 0, R, h)).toBe(3);
    expect(cellLevel(60, 0, R, h)).toBe(2);
    expect(cellLevel(100, 0, R, h)).toBe(1);
    expect(cellLevel(200, 0, R, h)).toBe(0);
    // knapp jenseits der Grenze: bleibt, solange innerhalb der Hysterese
    expect(cellLevel(R.fine + 2, 3, R, h)).toBe(3);
    expect(cellLevel(R.fine + 2, 2, R, h)).toBe(2);
    expect(cellLevel(R.fine + h + 1, 3, R, h)).toBe(2);
    expect(cellLevel(R.detail - 1, 1, R, h)).toBe(2);
    expect(cellLevel(R.near + 1, 1, R, h)).toBe(1);
    expect(cellLevel(R.near + 1, 0, R, h)).toBe(0);
  });

  it('Schatten-Bits: Kern bis shadow, Details bis detailShadow', () => {
    const h = 4;
    expect(cellShadow(10, 0, R, h)).toBe(3);
    expect(cellShadow(50, 0, R, h)).toBe(1);
    expect(cellShadow(100, 3, R, h)).toBe(0);
    expect(cellShadow(R.shadow + 1, 1, R, h)).toBe(1);
    expect(cellShadow(R.shadow + h + 1, 1, R, h)).toBe(0);
  });

  it('Sichtbarkeit je Klasse, Stufe und Durchgang', () => {
    // Hauptbild: Präfix je Stufe
    for (let level = 0; level <= 3; level++) {
      expect(classVisible(CLS_CORE_NOCAST, level, 0, false)).toBe(true);
      expect(classVisible(CLS_CORE, level, 0, false)).toBe(true);
      expect(classVisible(CLS_NEAR_CAST, level, 0, false)).toBe(level >= 1);
      expect(classVisible(CLS_NEAR, level, 0, false)).toBe(level >= 1);
      expect(classVisible(CLS_DETAIL_CAST, level, 0, false)).toBe(level >= 2);
      expect(classVisible(CLS_DETAIL, level, 0, false)).toBe(level >= 2);
      expect(classVisible(CLS_FINE, level, 0, false)).toBe(level >= 3);
    }
    // Schatten: nur werfende Klassen, Feinteile nie
    expect(classVisible(CLS_CORE, 3, 1, true)).toBe(true);
    expect(classVisible(CLS_CORE, 3, 0, true)).toBe(false);
    expect(classVisible(CLS_CORE_NOCAST, 3, 3, true)).toBe(false);
    expect(classVisible(CLS_NEAR_CAST, 1, 1, true)).toBe(true);
    expect(classVisible(CLS_NEAR_CAST, 0, 1, true)).toBe(false);
    expect(classVisible(CLS_DETAIL_CAST, 3, 1, true)).toBe(false);
    expect(classVisible(CLS_DETAIL_CAST, 3, 3, true)).toBe(true);
    expect(classVisible(CLS_DETAIL, 3, 3, true)).toBe(false);
    expect(classVisible(CLS_FINE, 3, 3, true)).toBe(false);
  });

  it('Reichweiten folgen der Qualitätsstufe (Hoch ≥ Mittel ≥ Niedrig)', () => {
    const hi = lodRanges('high'), me = lodRanges('medium'), lo = lodRanges('low');
    for (const k of ['near', 'detail', 'fine', 'shadow', 'detailShadow'] as const) {
      expect(hi[k]).toBeGreaterThanOrEqual(me[k]);
      expect(me[k]).toBeGreaterThanOrEqual(lo[k]);
    }
    expect(hi.fine).toBeLessThan(hi.detail);
    expect(hi.detail).toBeLessThanOrEqual(hi.near);
    expect(hi.detailShadow).toBeLessThanOrEqual(hi.shadow);
  });

  it('Z-Ordnung: Nachbarzellen haben nahe Codes', () => {
    expect(morton2(0, 0)).toBe(0);
    expect(morton2(1, 0)).toBe(1);
    expect(morton2(0, 1)).toBe(2);
    expect(morton2(1, 1)).toBe(3);
    expect(morton2(2, 0)).toBe(4);
  });
});

/** Minimaler BuildContext ohne Materialbibliothek (Texturen brauchen ein Canvas) */
function fakeCtx(sink: GeometrySink): BuildContext {
  return { sink } as unknown as BuildContext;
}

describe('Statische Chargen', () => {
  const matA = new THREE.MeshStandardMaterial({ vertexColors: true });
  const matB = new THREE.MeshStandardMaterial({ color: '#808080' });
  const glow = new THREE.MeshStandardMaterial({ color: '#202020', emissive: new THREE.Color('#ffb060') });

  function scene(): { lod: StaticLod; group: THREE.Group } {
    const sink = new GeometrySink();
    const box = new THREE.BoxGeometry(1, 1, 1);
    // Zelle bei x≈0 und x≈100: je ein großes Kernteil, ein Detail, ein winziges Teil, ein kleines Teil
    for (const x of [0, 100]) {
      const a = { x, z: 0 };
      sink.add(box, matA, new THREE.Matrix4().makeScale(4, 3, 4).setPosition(x, 1.5, 0), { color: '#ff0000', anchor: a });
      sink.add(box, matA, new THREE.Matrix4().makeScale(0.1, 2, 0.1).setPosition(x + 2, 1, 2), { detail: 'detail', anchor: a });
      sink.add(box, matA, new THREE.Matrix4().makeScale(0.1, 0.1, 0.1).setPosition(x - 2, 0.5, 2), { anchor: a });
      sink.add(box, matB, new THREE.Matrix4().makeScale(0.6, 0.6, 0.6).setPosition(x + 1, 0.3, -2), { anchor: a });
      sink.add(box, glow, new THREE.Matrix4().makeScale(0.2, 0.2, 0.2).setPosition(x, 3.2, 0), { anchor: a });
    }
    const { group, lod } = sink.buildStatic(16);
    return { group, lod };
  }

  it('je Material eine indizierte Charge, Zellen nach Bezugspunkt', () => {
    const { group, lod } = scene();
    expect(group.children.length).toBe(3);
    expect(lod.count).toBe(2);
    for (const c of group.children) {
      const b = c as StaticBatch;
      expect(b).toBeInstanceOf(StaticBatch);
      expect(b.geometry.index).not.toBeNull();
      expect(b.matrixAutoUpdate).toBe(false);
      // Quellmaterial bleibt unangetastet, die Charge nutzt eine Kopie
      expect(b.material).not.toBe(b.source);
    }
    const a = group.children.find((c) => (c as StaticBatch).source === matA) as StaticBatch;
    // Klassen: Kern, Detail, Fein je Zelle (in Zeichenreihenfolge sortiert)
    const cls = Array.from(a.entries.cls);
    expect(cls.filter((k) => k === CLS_CORE).length).toBe(2);
    expect(cls.filter((k) => k === CLS_DETAIL_CAST).length).toBe(2);
    expect(cls.filter((k) => k === CLS_FINE).length).toBe(2);
    const b = group.children.find((c) => (c as StaticBatch).source === matB) as StaticBatch;
    expect(Array.from(b.entries.cls)).toEqual([CLS_NEAR_CAST, CLS_NEAR_CAST]);
    // leuchtendes Kleinteil bleibt Kern (Laternenglas, Fenster)
    const g = group.children.find((c) => (c as StaticBatch).source === glow) as StaticBatch;
    expect(Array.from(g.entries.cls)).toEqual([CLS_CORE, CLS_CORE]);
    // Abschnitte zusammenhängend und lückenlos
    let pos = 0;
    for (let i = 0; i < a.entries.start.length; i++) {
      expect(a.entries.start[i]).toBe(pos);
      pos += a.entries.count[i];
    }
    expect(pos).toBe(a.geometry.index!.count);
  });

  it('Auswahl je Durchgang: Abstand, Sichtkegel, Schatten', () => {
    const { group, lod } = scene();
    const a = group.children.find((c) => (c as StaticBatch).source === matA) as StaticBatch;
    lod.setQuality('high');
    const r = lod.currentRanges;
    const cam = cameraAt(0, 2, 12, 0, 0); // Blick auf Zelle 0 (nah), Zelle 100 außerhalb des Sichtkegels
    lod.update(cam.position);
    a.select(cam, false);
    const near = a.lastMainTris;
    expect(near).toBe(12 * 3 - 0); // Kern + Detail + Fein der nahen Zelle (je 12 Dreiecke)
    // von weit her (Zelle 0 jenseits fine, diesseits detail) – beide Zellen im Bild
    const far = cameraAt(50, 2, r.fine + 30, 50, 0);
    far.far = 2000;
    far.updateProjectionMatrix();
    lod.update(far.position);
    expect(lod.level[0]).toBe(2);
    a.select(far, false);
    expect(a.lastMainTris).toBe(2 * 24); // je Zelle Kern + Detail
    // Schatten: Detail nur nah, Feinteile nie
    lod.update(cam.position);
    const sun = new THREE.OrthographicCamera(-200, 200, 200, -200, 0.1, 500);
    sun.position.set(50, 200, 0);
    sun.lookAt(50, 0, 0);
    sun.updateMatrixWorld();
    a.select(sun, true);
    // Zelle 0: Kern + Detail (nah) ; Zelle 100: außerhalb shadowDistance → nichts
    expect(a.lastShadowTris).toBe(24);
  });

  it('Detailwechsel meldet geänderte Schattenwerfer nur bei Bedarf', () => {
    const { lod } = scene();
    lod.setQuality('high');
    let calls = 0;
    lod.onShadowCastersChanged = () => calls++;
    lod.update(new THREE.Vector3(0, 2, 5));
    const after1 = calls;
    lod.update(new THREE.Vector3(0.3, 2, 5)); // < 1 m bewegt → keine Neuberechnung
    expect(calls).toBe(after1);
    lod.update(new THREE.Vector3(300, 2, 5)); // alles außer Reichweite
    expect(calls).toBe(after1 + 1);
    expect(Array.from(lod.shadow)).toEqual([0, 0]);
    expect(Array.from(lod.level)).toEqual([0, 0]);
  });

  it('Mehrfach-Zeichenliste: je Zelle ein Abschnitt, Hauptbild vorn → hinten', () => {
    const { group } = scene();
    const a = group.children.find((c) => (c as StaticBatch).source === matA) as StaticBatch;
    // ohne Aktualisierung ist alles sichtbar → je Zelle genau EIN (verschmolzener) Abschnitt
    const cam = cameraAt(140, 3, 8, -20, 0); // nahe Zelle 100 → sie kommt zuerst
    cam.far = 2000;
    cam.updateProjectionMatrix();
    a.select(cam, false);
    expect(a.lastMainRanges).toBe(2);
    expect(a.lastMainTris).toBe(a.geometry.index!.count / 3);
    const starts = (a as unknown as { _multiDrawStarts: Int32Array })._multiDrawStarts;
    const bpe = (a.geometry.index!.array as Uint16Array).BYTES_PER_ELEMENT;
    const c100 = Array.from(a.entries.cell).findIndex((c, i) => i > 0 && c !== a.entries.cell[0]);
    // erster Abschnitt = Zelle bei x = 100 (näher an der Kamera)
    const firstCell = starts[0] / bpe === a.entries.start[c100] ? a.entries.cell[c100] : a.entries.cell[0];
    const box = (c: number) => a.lod.boxes[c * 6];
    expect(box(firstCell)).toBeGreaterThan(50);
  });
});

describe('Sammler (Acc): Stufen und Bezugspunkt', () => {
  it('lvl() setzt Stufe und Schattenwurf, nur feiner; winzige Teile werden fein', () => {
    const sink = new GeometrySink();
    const acc = new Acc(fakeCtx(sink));
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true });
    acc.anchor = new THREE.Vector3(5, 0, 5);
    acc.boxAt(mat, 0, 1.5, 0, 6, 3, 6, { color: '#ffffff' }); // Kern
    acc.lvl('detail', () => {
      acc.boxAt(mat, 0, 1, 3.05, 0.2, 2.5, 0.1, { color: '#553311' }); // Fachwerkbalken: Detail ohne Schatten
      acc.lvl('core', () => acc.boxAt(mat, 1, 1, 3.05, 0.2, 2.5, 0.1, { color: '#553311' })); // nie gröber
      acc.boxAt(mat, 2, 1, 3.1, 0.1, 0.1, 0.1, { color: '#ff0000' }); // winzig → fein
    }, false);
    acc.boxAt(mat, -2, 0.4, 3.5, 0.8, 0.8, 0.8, { color: '#888888' }); // klein → nah
    acc.flush();
    const { group, lod } = sink.buildStatic(16);
    expect(lod.count).toBe(1);
    const b = group.children[0] as StaticBatch;
    const cls = Array.from(b.entries.cls);
    // Zeichenfolge seit 3.2.0: Aufgesetztes zuerst, Kern zuletzt (Verdecktes fällt durch die Tiefenprüfung)
    expect(cls).toEqual([CLS_FINE, CLS_DETAIL, CLS_NEAR_CAST, CLS_CORE]);
    expect(b.entries.count[1] / 3).toBe(24);
    expect(b.castShadow).toBe(true);
    void P;
  });
});
