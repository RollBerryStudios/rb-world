import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { FreezeState, gateSkeleton, installFreeze } from '../src/engine/character/freeze';
import { FACE_DISTANCE, FULL_DETAIL_DISTANCE, figureBudget, figureLod, lodDue, type FigureLod } from '../src/engine/character/lod';
import { attachShadowProxy } from '../src/engine/character/shadowProxy';
import { ParticleSystem } from '../src/engine/fx/particles';
import { SHADOW_PROXY_LAYER } from '../src/engine/nature/cull';
import { qualityProfile } from '../src/engine/quality';

const lod = (): FigureLod => ({ visible: false, interval: 0, castShadow: false, face: false });
const budget = { animDistance: 45, hideDistance: 140, shadowDistance: 45 };

describe('Figuren-LOD (character/lod.ts)', () => {
  it('nah und im Gespräch immer volle Qualität', () => {
    for (const d of [0, 3, FULL_DETAIL_DISTANCE - 0.01]) {
      for (const inView of [true, false]) {
        const l = figureLod(d, inView, false, budget, lod());
        expect(l).toEqual({ visible: true, interval: 1, castShadow: true, face: true });
      }
    }
    // im Gespräch auch fern und außerhalb des Bildes
    expect(figureLod(500, false, true, budget, lod())).toEqual({ visible: true, interval: 1, castShadow: true, face: true });
  });

  it('im Bild: Rate sinkt stufenweise mit der Entfernung, jenseits der Sichtweite ausgeblendet', () => {
    const at = (d: number) => figureLod(d, true, false, budget, lod());
    expect(at(15).interval).toBe(2);
    expect(at(30).interval).toBe(3);
    expect(at(60).interval).toBe(4);
    expect(at(120).interval).toBe(6);
    expect(at(120).visible).toBe(true);
    expect(at(140).visible).toBe(false);
    expect(at(140).interval).toBe(0);
    // Schatten nur bis zur Schattengrenze, Gesicht nur nah
    expect(at(44).castShadow).toBe(true);
    expect(at(46).castShadow).toBe(false);
    expect(at(FACE_DISTANCE - 0.1).face).toBe(true);
    expect(at(FACE_DISTANCE + 0.1).face).toBe(false);
  });

  it('außerhalb des Bildes: mit Schatten selten, ohne Schatten eingefroren', () => {
    expect(figureLod(20, false, false, budget, lod()).interval).toBe(4);
    expect(figureLod(40, false, false, budget, lod()).interval).toBe(8);
    const far = figureLod(60, false, false, budget, lod());
    expect(far.interval).toBe(0);
    expect(far.visible).toBe(true);
  });

  it('Budget aus dem Qualitätsprofil: Schatten höchstens bis zur Animationsgrenze', () => {
    for (const q of ['high', 'medium', 'low'] as const) {
      const p = qualityProfile(q);
      const b = figureBudget(p);
      expect(b.animDistance).toBe(p.characterAnimDistance);
      expect(b.hideDistance).toBe(p.characterHideDistance);
      expect(b.shadowDistance).toBe(Math.min(p.shadowDistance, p.characterAnimDistance));
    }
  });

  it('lodDue verteilt die Last über die Bilder; Intervall 0 nie fällig', () => {
    let hits = 0;
    for (let f = 0; f < 120; f++) if (lodDue(f, 3, 4)) hits++;
    expect(hits).toBe(30);
    for (let f = 0; f < 20; f++) expect(lodDue(f, 1, 0)).toBe(false);
    // verschiedene Plätze → verschiedene Bilder
    const first = (slot: number) => [0, 1, 2, 3].find((f) => lodDue(f, slot, 4));
    expect(new Set([0, 1, 2, 3].map(first)).size).toBe(4);
  });
});

/** Kleines Skelettmodell: Wurzel → SkinnedMesh → Knochenkette */
function makeModel(): { root: THREE.Group; mesh: THREE.SkinnedMesh; bones: THREE.Bone[] } {
  const root = new THREE.Group();
  const bones: THREE.Bone[] = [];
  for (let i = 0; i < 4; i++) {
    const b = new THREE.Bone();
    b.position.set(0, i === 0 ? 0 : 0.5, 0);
    if (i > 0) bones[i - 1].add(b);
    bones.push(b);
  }
  const geo = new THREE.BoxGeometry(0.2, 2, 0.2);
  const n = geo.attributes.position.count;
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(new Uint16Array(n * 4), 4));
  const w = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) w[i * 4] = 1;
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(w, 4));
  geo.addGroup(0, geo.index!.count / 2, 0);
  geo.addGroup(geo.index!.count / 2, geo.index!.count / 2, 1);
  const mesh = new THREE.SkinnedMesh(geo, [new THREE.MeshStandardMaterial(), new THREE.MeshStandardMaterial()]);
  mesh.add(bones[0]);
  mesh.bind(new THREE.Skeleton(bones), new THREE.Matrix4());
  mesh.castShadow = true;
  root.add(mesh);
  return { root, mesh, bones };
}

describe('Einfrieren ruhender Skelettmodelle (character/freeze.ts)', () => {
  it('überspringt unveränderte Bilder und rechnet bei Pose, Bewegung oder bewegtem Elternteil neu – mit identischem Ergebnis', () => {
    const scene = new THREE.Scene();
    const parent = new THREE.Group();
    scene.add(parent);
    const a = makeModel();
    const ref = makeModel();
    parent.add(a.root);
    scene.add(ref.root);
    const state = new FreezeState();
    installFreeze(a.root, state);
    let skelUpdates = 0;
    const base = a.mesh.skeleton.update.bind(a.mesh.skeleton);
    a.mesh.skeleton.update = () => {
      skelUpdates++;
      base();
    };
    gateSkeleton(a.mesh.skeleton, state);
    const same = () => {
      for (let i = 0; i < a.bones.length; i++) expect(a.bones[i].matrixWorld.equals(ref.bones[i].matrixWorld)).toBe(true);
    };
    const frame = () => {
      scene.updateMatrixWorld();
      a.mesh.skeleton.update();
    };

    frame();
    same();
    expect(state.updates).toBe(1);
    expect(skelUpdates).toBe(1);
    // nichts geändert → übersprungen (trotz force ab der Szenenwurzel)
    frame();
    frame();
    expect(state.updates).toBe(1);
    expect(state.skipped).toBe(2);
    expect(skelUpdates).toBe(1);
    // Pose geändert (Animationsschritt) → neu
    a.bones[2].rotation.z = 0.4;
    ref.bones[2].rotation.z = 0.4;
    state.dirty = true;
    frame();
    same();
    expect(state.updates).toBe(2);
    expect(skelUpdates).toBe(2);
    // Wurzel bewegt → neu
    a.root.position.set(3, 0, 1);
    a.root.rotation.y = 1;
    ref.root.position.set(3, 0, 1);
    ref.root.rotation.y = 1;
    frame();
    same();
    expect(state.updates).toBe(3);
    // Elternteil bewegt → neu
    parent.position.x = 2;
    ref.root.position.x = 5;
    frame();
    same();
    expect(state.updates).toBe(4);
    frame();
    expect(state.updates).toBe(4);
    expect(skelUpdates).toBe(4);
  });
});

describe('Schatten-Stellvertreter (character/shadowProxy.ts)', () => {
  it('teilt Geometrie und Skelett, liegt auf der Schattenebene und übernimmt den Schattenwurf', () => {
    const { root, mesh } = makeModel();
    const proxy = attachShadowProxy(mesh, true);
    expect(proxy.parent).toBe(root);
    expect(proxy.geometry).toBe(mesh.geometry);
    expect(proxy.skeleton).toBe(mesh.skeleton);
    expect(Array.isArray(proxy.material)).toBe(false);
    expect(proxy.layers.isEnabled(SHADOW_PROXY_LAYER)).toBe(true);
    expect(proxy.layers.isEnabled(0)).toBe(false);
    expect(proxy.castShadow).toBe(true);
    expect(mesh.castShadow).toBe(false);
    expect(proxy.bindMatrix.equals(mesh.bindMatrix)).toBe(true);
    // gleiche Weltlage wie das Hauptnetz
    root.position.set(1, 2, 3);
    root.updateMatrixWorld(true);
    expect(proxy.matrixWorld.equals(mesh.matrixWorld)).toBe(true);
  });
});

describe('Partikelsystem (fx/particles.ts)', () => {
  it('ruhend: unsichtbar und ohne Upload; aktiv: nur der belegte Bereich wird übertragen', () => {
    const ps = new ParticleSystem(256, true);
    const pos = ps.points.geometry.getAttribute('position') as THREE.BufferAttribute;
    expect(ps.points.visible).toBe(false);
    const v0 = pos.version;
    for (let i = 0; i < 5; i++) ps.update(1 / 60);
    expect(pos.version).toBe(v0);
    expect(ps.points.visible).toBe(false);
    const c = new THREE.Color(1, 0.5, 0.2);
    for (let i = 0; i < 3; i++) ps.emit(0, 1, 0, 0, 1, 0, { life: 0.1, size0: 0.1, size1: 0, color: c });
    expect(ps.points.visible).toBe(true);
    ps.update(1 / 60);
    expect(pos.version).toBe(v0 + 1);
    expect(pos.updateRanges).toEqual([{ start: 0, count: 9 }]);
    // auslaufen lassen: ein letzter Upload, danach Ruhe
    for (let i = 0; i < 20; i++) ps.update(1 / 60);
    expect(ps.points.visible).toBe(false);
    const v1 = pos.version;
    for (let i = 0; i < 5; i++) ps.update(1 / 60);
    expect(pos.version).toBe(v1);
    ps.dispose();
  });
});
