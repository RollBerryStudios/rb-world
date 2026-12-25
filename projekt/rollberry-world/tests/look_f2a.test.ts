import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { defaultAppearance, RACES } from '../src/data/races';
import type { Appearance, EquipmentMap, RaceId } from '../src/data/types';
import { CharacterModel, type CharacterDetailTier } from '../src/engine/character';
import {
  CHARACTER_FAR_DISTANCE,
  CHARACTER_TIER_HYSTERESIS,
  characterDetailTier,
  gateDetailTier,
  playerDetailTier,
} from '../src/engine/character/lod';
import { addSurfaceShading, createCharacterMaterials, detailAtlasPixels } from '../src/engine/character/materials';
import { SURF } from '../src/engine/character/meshBuilder';
import { SHADOW_PROXY_LAYER } from '../src/engine/nature/cull';
import { qualityProfile } from '../src/engine/quality';

/**
 * Rolle F2a (LOOK): Detailstufen der Figuren (Gerüst in CharacterModel, Stufenwahl), Oberflächen-Materialien.
 */

/** Minimaler Canvas-Ersatz für Node (die alten UV-Texturen der Figuren werden als Canvas gezeichnet) */
function installCanvasStub(): void {
  const g = globalThis as unknown as { document?: unknown };
  if (g.document) return;
  const ctx = new Proxy(
    {},
    {
      get: (_t, k) => {
        if (k === 'createImageData') return (w: number, h: number) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) });
        if (k === 'createRadialGradient' || k === 'createLinearGradient') return () => ({ addColorStop() {} });
        return () => undefined;
      },
      set: () => true,
    },
  );
  g.document = { createElement: () => ({ width: 0, height: 0, getContext: () => ctx }) };
}

function app(race: RaceId, bt: 'm' | 'f', over: Partial<Appearance> = {}): Appearance {
  const base = defaultAppearance(race, bt);
  return { ...base, ...over, raceOptions: { ...base.raceOptions, ...(over.raceOptions ?? {}) } };
}

const EQ: EquipmentMap = { body: 'tunic_traveler', legs: 'trousers_wool', feet: 'boots_leather', cloak: 'cloak_travel', mainHand: 'staff_oak' };
const EQ_ROD: EquipmentMap = { body: 'jerkin_ranger', legs: 'trousers_linen', feet: 'boots_leather', head: 'hat_feather', mainHand: 'fishing_rod' };
const EQ_ARMOR: EquipmentMap = { body: 'chainmail', legs: 'trousers_leather', feet: 'boots_iron', head: 'helm_iron', mainHand: 'sword_long', offHand: 'shield_heater', cloak: 'cloak_travel' };

function meshOf(m: CharacterModel): THREE.SkinnedMesh {
  let out: THREE.SkinnedMesh | null = null;
  m.root.traverse((o) => {
    if (!out && o instanceof THREE.SkinnedMesh && o.name === 'character-mesh') out = o;
  });
  return out!;
}

function proxyOf(m: CharacterModel): THREE.SkinnedMesh | null {
  let out: THREE.SkinnedMesh | null = null;
  m.root.traverse((o) => {
    if (!out && o instanceof THREE.SkinnedMesh && o.layers.isEnabled(SHADOW_PROXY_LAYER)) out = o;
  });
  return out;
}

beforeAll(() => installCanvasStub());

describe('Stufenwahl (character/lod.ts)', () => {
  const near = qualityProfile('high').characterDetailDistance;
  const h = 1 + CHARACTER_TIER_HYSTERESIS;

  it('Fein bis characterDetailDistance, Fern ab 35 m, dazwischen Mittel', () => {
    expect(characterDetailTier(2, 1, near)).toBe(2);
    expect(characterDetailTier(near - 0.01, 1, near)).toBe(2);
    expect(characterDetailTier(near + 0.01, 1, near)).toBe(1);
    expect(characterDetailTier(CHARACTER_FAR_DISTANCE - 0.01, 1, near)).toBe(1);
    expect(characterDetailTier(CHARACTER_FAR_DISTANCE, 1, near)).toBe(0);
    expect(characterDetailTier(500, 2, near)).toBe(0);
    expect(characterDetailTier(0, 0, near)).toBe(2);
  });

  it('Hysterese ≈ 10 %: Verlassen einer Stufe erst jenseits der Grenze, kein Flackern', () => {
    // Fein bleibt bis 10 % über der Grenze
    expect(characterDetailTier(near * 1.05, 2, near)).toBe(2);
    expect(characterDetailTier(near * h + 0.01, 2, near)).toBe(1);
    // Fern bleibt bis 10 % unter der Grenze
    expect(characterDetailTier(CHARACTER_FAR_DISTANCE * 0.95, 0, near)).toBe(0);
    expect(characterDetailTier(CHARACTER_FAR_DISTANCE / h - 0.01, 0, near)).toBe(1);
    // Hin- und Herpendeln um die Grenze wechselt die Stufe nur einmal
    let t: CharacterDetailTier = 1;
    let changes = 0;
    for (let i = 0; i < 200; i++) {
      const d = near + Math.sin(i * 0.7) * near * 0.04;
      const n = characterDetailTier(d, t, near);
      if (n !== t) changes++;
      t = n;
    }
    expect(changes).toBeLessThanOrEqual(1);
  });

  it('Qualität Niedrig: nie Fein (außer erzwungen); Gespräch/Charaktererstellung erzwingen Fein; Obergrenze', () => {
    const low = qualityProfile('low').characterDetailDistance;
    expect(low).toBe(0);
    expect(characterDetailTier(0.5, 1, low)).toBe(1);
    expect(characterDetailTier(0.5, 2, low)).toBe(1);
    expect(characterDetailTier(80, 0, near, 2)).toBe(2);
    expect(characterDetailTier(80, 0, low, 2)).toBe(2);
    expect(characterDetailTier(1, 1, near, null, 1)).toBe(1);
    expect(characterDetailTier(1, 1, near, 2, 1)).toBe(1);
    // Mittel: Grenze 9 m
    expect(characterDetailTier(8.9, 1, qualityProfile('medium').characterDetailDistance)).toBe(2);
    expect(characterDetailTier(9.1, 1, qualityProfile('medium').characterDetailDistance)).toBe(1);
  });

  it('höchstens ein Aufbau einer feinen Stufe je Bild; fertige Stufen und Gesprächspartner sofort', () => {
    const budget = { left: 1 };
    expect(gateDetailTier(2, 1, false, false, budget)).toBe(2);
    expect(budget.left).toBe(0);
    expect(gateDetailTier(2, 1, false, false, budget)).toBe(1);
    expect(gateDetailTier(2, 0, false, false, budget)).toBe(0);
    // bereits gebaut, schon fein, erzwungen oder kein Wechsel auf Fein → ohne Budget
    expect(gateDetailTier(2, 1, true, false, budget)).toBe(2);
    expect(gateDetailTier(2, 2, false, false, budget)).toBe(2);
    expect(gateDetailTier(2, 1, false, true, budget)).toBe(2);
    expect(gateDetailTier(0, 2, false, false, budget)).toBe(0);
    expect(gateDetailTier(1, 0, false, false, budget)).toBe(1);
    expect(budget.left).toBe(0);
  });

  it('Spielfigur: fein bei naher Kamera bzw. im Gespräch; Niedrig höchstens Mittel außer im Gespräch; Ich-Sicht ohne Wechsel', () => {
    const hi = qualityProfile('high'), med = qualityProfile('medium'), low = qualityProfile('low');
    expect(playerDetailTier(4, 1, hi, false)).toBe(2);
    expect(playerDetailTier(8, 1, med, false)).toBe(2);
    expect(playerDetailTier(4, 1, low, false)).toBe(1);
    expect(playerDetailTier(4, 2, low, false)).toBe(1);
    expect(playerDetailTier(4, 1, low, true)).toBe(2);
    expect(playerDetailTier(60, 0, med, true)).toBe(2);
    expect(playerDetailTier(20, 2, hi, false)).toBe(1);
    // Ich-Sicht: Modell unsichtbar → Stufe bleibt
    expect(playerDetailTier(0.3, 1, hi, false, false)).toBe(1);
    expect(playerDetailTier(0.3, 2, hi, false, false)).toBe(2);
  });
});

describe('Detailstufen-Gerüst (CharacterModel)', () => {
  it('Fern und Mittel beim Aufbau, Fein bei Bedarf – Umschalten tauscht nur die Geometrie am selben Skelett', () => {
    const m = new CharacterModel(app('human', 'm', { beardStyle: 'short' }), EQ, { castShadow: true, shadowProxy: true });
    expect(m.detailTier).toBe(1);
    expect(m.tierReady(0)).toBe(true);
    expect(m.tierReady(1)).toBe(true);
    expect(m.tierReady(2)).toBe(false);
    const mesh = meshOf(m);
    const proxy = proxyOf(m)!;
    expect(proxy).toBeTruthy();
    const skeleton = mesh.skeleton;
    const bones = [...skeleton.bones];
    const mats = mesh.material;
    const g1 = mesh.geometry;
    expect(proxy.geometry).toBe(g1);

    m.setDetailTier(2);
    expect(m.detailTier).toBe(2);
    expect(m.tierReady(2)).toBe(true);
    expect(meshOf(m)).toBe(mesh);
    expect(mesh.geometry).not.toBe(g1);
    expect(mesh.skeleton).toBe(skeleton);
    expect(mesh.skeleton.bones).toEqual(bones);
    // Quick Win: fein = volle Oberflächen-Materialien, mittel/fern = vereinfachte (gleiche Reihenfolge und Anzahl)
    expect(mesh.material).not.toBe(mats);
    expect((mesh.material as THREE.Material[]).map((x) => x.name)).toEqual((mats as THREE.Material[]).map((x) => x.name));
    // Schatten nie aus der feinen Geometrie
    expect(proxy.geometry).toBe(g1);
    expect(proxy.skeleton).toBe(skeleton);
    const g2 = mesh.geometry;

    // zurück auf Mittel: Fein bleibt zwischengespeichert
    m.setDetailTier(1);
    expect(mesh.geometry).toBe(g1);
    expect(m.tierReady(2)).toBe(true);
    m.setDetailTier(2);
    expect(mesh.geometry).toBe(g2);

    // Fern: ferne Geometrie, auch für den Schatten; Fein wird verworfen (Speicher)
    let disposed = false;
    g2.addEventListener('dispose', () => (disposed = true));
    m.setDetailTier(0);
    expect(mesh.geometry).toBe(proxy.geometry);
    expect(proxy.geometry).not.toBe(g1);
    expect(m.tierReady(2)).toBe(false);
    expect(disposed).toBe(true);

    // Kennzahlen je Stufe: fein ≥ mittel > fern
    const s = ([0, 1, 2] as const).map((t) => m.tierStats(t, true)!);
    expect(s[2].triangles).toBeGreaterThan(s[1].triangles);
    expect(s[1].triangles).toBeGreaterThan(s[0].triangles);
    for (const x of s) {
      expect(x.bytes).toBeGreaterThan(0);
      expect(x.buildMs).toBeGreaterThanOrEqual(0);
      expect(Object.values(x.breakdown).reduce((a, b) => a + b, 0)).toBe(x.triangles);
    }
    m.dispose();
  });

  it('alle Stufen teilen EIN Skelett: Knochen und Bindung unabhängig von der Startstufe', () => {
    for (const [a, eq] of [
      [app('human', 'm', { beardStyle: 'short' }), EQ],
      [app('half_elf', 'm', { beardStyle: 'goatee' }), EQ_ROD],
      [app('tiefling', 'f', { raceOptions: { tailLength: 1.5 } }), EQ_ARMOR],
    ] as [Appearance, EquipmentMap][]) {
      const ref = new CharacterModel(a, eq, { detail: 1 });
      for (const d of [0, 2] as const) {
        const m = new CharacterModel(a, eq, { detail: d });
        expect(m.detailTier).toBe(d);
        const A = meshOf(ref).skeleton, Bk = meshOf(m).skeleton;
        expect(Bk.bones.length).toBe(A.bones.length);
        for (let i = 0; i < A.bones.length; i++) {
          expect(Bk.bones[i].position.distanceTo(A.bones[i].position)).toBeLessThan(1e-6);
          expect(Bk.boneInverses[i].equals(A.boneInverses[i])).toBe(true);
        }
        expect(m.dims).toEqual(ref.dims);
        m.dispose();
      }
      // Geometrie jeder Stufe bindet nur an vorhandene Knochen
      for (const t of [0, 1, 2] as const) {
        ref.setDetailTier(t);
        const si = meshOf(ref).geometry.getAttribute('skinIndex');
        let max = 0;
        for (let i = 0; i < si.array.length; i++) max = Math.max(max, si.array[i] as number);
        expect(max).toBeLessThan(meshOf(ref).skeleton.bones.length);
      }
      ref.dispose();
    }
  });

  it('Drawcalls je Figur steigen in keiner Stufe; Dreiecksbudget Mittel ≤ 12 k, Fein ≤ 56 k', () => {
    const worst = [0, 0, 0];
    for (const r of RACES) {
      for (const bt of ['m', 'f'] as const) {
        const eq = r.id === 'dwarf' || r.id === 'dragonborn' ? EQ_ARMOR : r.id === 'half_elf' ? EQ_ROD : EQ;
        const m = new CharacterModel(app(r.id, bt), eq, { detail: 2 });
        for (const t of [0, 1, 2] as const) {
          const st = m.tierStats(t, true)!;
          worst[t] = Math.max(worst[t], st.triangles);
          expect(st.groups, `${r.id} ${bt} Stufe ${t}`).toBeLessThanOrEqual(4);
        }
        const s1 = m.tierStats(1)!, s2 = m.tierStats(2)!;
        expect(s1.triangles, `${r.id} ${bt} Mittel`).toBeLessThanOrEqual(12000);
        expect(s2.triangles, `${r.id} ${bt} Fein`).toBeLessThanOrEqual(56000);
        m.dispose();
      }
    }
    expect(worst[2]).toBeGreaterThan(worst[1]);
    expect(worst[1]).toBeGreaterThan(worst[0]);
  }, 30000);

  it('temporäre Requisiten (Besen, Angel) folgen der Stufe; fern nicht die feine Geometrie', () => {
    const m = new CharacterModel(app('human', 'f'), { body: 'tunic_traveler', legs: 'trousers_wool', feet: 'boots_leather' }, { castShadow: true, shadowProxy: true });
    const props = () => {
      const out: THREE.Mesh[] = [];
      m.root.traverse((o) => {
        if (o instanceof THREE.Mesh && o.name.startsWith('prop-')) out.push(o);
      });
      return out;
    };
    for (const [act, kind] of [['sweep', 'prop-broom'], ['fish', 'prop-rod']] as const) {
      m.update(0.1, { speed: 0, running: false, airborne: false, activity: act });
      const tris: number[] = [];
      for (const t of [2, 1, 0, 2] as const) {
        m.setDetailTier(t);
        const p = props();
        expect(p.length, `${act} Stufe ${t}`).toBe(1);
        expect(p[0].name).toBe(kind);
        tris.push(p[0].geometry.index!.count / 3);
      }
      expect(tris[0]).toBeGreaterThan(tris[1]);
      expect(tris[1]).toBeGreaterThanOrEqual(tris[2]);
      expect(tris[3]).toBe(tris[0]);
    }
    // Angelschnur hängt nach dem Stufenwechsel weiter am Rutenende
    const rod = props()[0];
    expect(rod.userData.line).toBeTruthy();
    expect(rod.children).toContain(rod.userData.line);
    m.dispose();
  });

  it('Neuaufbau (Ausrüstung/Aussehen) verwirft die feine Stufe bzw. baut sie für die gezeigte Stufe neu', () => {
    const m = new CharacterModel(app('dwarf', 'f'), EQ, { castShadow: true, shadowProxy: true });
    m.setDetailTier(2);
    m.setDetailTier(1);
    expect(m.tierReady(2)).toBe(true);
    m.setEquipment(EQ_ARMOR);
    expect(m.detailTier).toBe(1);
    expect(m.tierReady(2)).toBe(false);
    m.setDetailTier(2);
    const before = meshOf(m).geometry;
    m.setLook(app('dwarf', 'f', { hairStyle: 'bun' }), EQ);
    expect(m.detailTier).toBe(2);
    expect(m.tierReady(2)).toBe(true);
    expect(meshOf(m).geometry).not.toBe(before);
    // Schatten weiter aus der mittleren Geometrie
    expect(proxyOf(m)!.geometry).not.toBe(meshOf(m).geometry);
    // dispose räumt alle Stufen ab
    const geos = new Set<THREE.BufferGeometry>();
    for (const t of [0, 1, 2] as const) {
      m.setDetailTier(t === 0 ? 1 : t);
      geos.add(meshOf(m).geometry);
    }
    geos.add(proxyOf(m)!.geometry);
    let n = 0;
    for (const g of geos) g.addEventListener('dispose', () => n++);
    m.dispose();
    expect(n).toBe(geos.size);
  });
});

describe('Oberflächen-Materialien (character/materials.ts)', () => {
  it('Reihenfolge der Liste und Namen unverändert (Kreaturen nutzen list[1] Metall und list[2] Leuchten)', () => {
    const a = createCharacterMaterials();
    expect(a.list.map((m) => m.name)).toEqual(['char-matte', 'char-metal', 'char-glow', 'char-scales']);
    expect(a.list[1]).toBe(a.metal);
    expect(a.list[2]).toBe(a.glow);
    expect(a.rim.length).toBe(3);
  });

  it('ein Programm je Materialart für alle Figuren; Randlicht-Uniforms je Figur bzw. geteilt mit Requisiten', () => {
    const a = createCharacterMaterials();
    const b = createCharacterMaterials();
    const p = createCharacterMaterials(a.rim);
    for (const i of [0, 1, 3]) {
      const ka = (a.list[i] as THREE.MeshStandardMaterial).customProgramCacheKey();
      expect((b.list[i] as THREE.MeshStandardMaterial).customProgramCacheKey()).toBe(ka);
      expect(a.list[i].defines).toEqual(b.list[i].defines);
    }
    expect(a.matte.customProgramCacheKey()).not.toBe(a.metal.customProgramCacheKey());
    expect(a.rim[0]).not.toBe(b.rim[0]);
    expect(p.rim[0]).toBe(a.rim[0]);
  });

  it('Shader-Einbau: alle Ankerstellen der three.js-Shader gefunden, gemeinsame Detail-Textur', () => {
    const m = new THREE.MeshStandardMaterial({ vertexColors: true });
    addSurfaceShading(m, 0);
    const lib = THREE.ShaderLib.physical;
    const sh = { uniforms: {} as Record<string, THREE.IUniform>, vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader };
    m.onBeforeCompile(sh as unknown as THREE.WebGLProgramParametersWithUniforms, {} as THREE.WebGLRenderer);
    for (const k of ['attribute float surface', 'vRbcSurf = surface', 'vRbcPos = position']) expect(sh.vertexShader).toContain(k);
    for (const k of ['RBC_MASK', 'RE_Direct_Rbc', 'rbcSample( vRbcPos', '#define RE_Direct RE_Direct_Rbc', 'roughnessFactor = rbcK.x', 'metalnessFactor = rbcK.y', 'rbcPerturb( - vViewPosition', 'uRim *', 'reflectedLight.indirectDiffuse *=']) {
      expect(sh.fragmentShader).toContain(k);
    }
    // Tabelle deckt alle Kanäle ab
    const n = Object.keys(SURF).length;
    expect(sh.fragmentShader).toContain(`RBC_MASK[${n}]`);
    const m2 = new THREE.MeshStandardMaterial();
    addSurfaceShading(m2, 1);
    const sh2 = { uniforms: {} as Record<string, THREE.IUniform>, vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader };
    m2.onBeforeCompile(sh2 as unknown as THREE.WebGLProgramParametersWithUniforms, {} as THREE.WebGLRenderer);
    expect(sh2.uniforms.rbcDetail).toBe(sh.uniforms.rbcDetail);
  });

  it('Detail-Atlas: deterministisch, kachelbar, alle vier Kanäle mit Mittel ≈ 0,5 und Struktur', () => {
    const s = 64;
    const a = detailAtlasPixels(s);
    const b = detailAtlasPixels(s);
    expect(a).toEqual(b);
    expect(a.length).toBe(s * s * 4);
    for (let c = 0; c < 4; c++) {
      let mean = 0, dev = 0;
      for (let i = 0; i < s * s; i++) mean += a[i * 4 + c];
      mean /= s * s;
      for (let i = 0; i < s * s; i++) dev += (a[i * 4 + c] - mean) ** 2;
      dev = Math.sqrt(dev / (s * s));
      expect(mean, `Kanal ${c}`).toBeGreaterThan(105);
      expect(mean, `Kanal ${c}`).toBeLessThan(150);
      expect(dev, `Kanal ${c}`).toBeGreaterThan(20);
      // Kachelkante: Sprung über die Naht nicht größer als typische Nachbarsprünge im Inneren
      let seam = 0, inner = 0;
      for (let y = 0; y < s; y++) {
        seam += Math.abs(a[(y * s + s - 1) * 4 + c] - a[(y * s) * 4 + c]);
        inner += Math.abs(a[(y * s + s / 2) * 4 + c] - a[(y * s + s / 2 - 1) * 4 + c]);
      }
      expect(seam, `Naht Kanal ${c}`).toBeLessThan(inner * 2.5 + s * 4);
    }
  });
});
