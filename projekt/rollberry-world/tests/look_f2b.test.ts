import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { defaultAppearance, RACES } from '../src/data/races';
import { ITEMS } from '../src/data/items';
import { NPCS } from '../src/data/npcs';
import type { Appearance, EquipmentMap, RaceId } from '../src/data/types';
import {
  buildAmulet, buildArms, buildCloak, buildFeet, buildGarmentExtras, buildHands, buildLegs, buildNeck, buildSkirt, buildTail, buildTorso,
  makeCtx, tailPath,
} from '../src/engine/character/body';
import { buildHead } from '../src/engine/character/head';
import { MeshBuilder, SURF, skin1 } from '../src/engine/character/meshBuilder';
import { resolveOutfit } from '../src/engine/character/outfit';
import { computeBody, GRIP_Y } from '../src/engine/character/proportions';
import { buildMainItem, buildOffItem } from '../src/engine/character/props';
import { B, BONE_COUNT, BONE_NAMES, PARENT, fingerBone } from '../src/engine/character/rig';
import {
  FINGER_BONES, HAND_POSE_KINDS, handPreset, handQuats, itemHandPose, itemHasHandle, type HandPoseKind,
} from '../src/engine/character/hands_pose';
import { CharacterModel } from '../src/engine/character';

/**
 * Rolle F2b (LOOK): Körper, Hände, Kleidung und gehaltene Gegenstände je Detailstufe (mb.detail 0 Fern, 1 Mittel,
 * 2 Fein). Geprüft werden die Budgets, die gleiche Silhouette über die Stufen, die Hände (Fäustling / Finger an den
 * Fingerknochen), Handposen und die Oberflächenkanäle.
 */

type Tier = 0 | 1 | 2;

function app(race: RaceId, bt: 'm' | 'f', over: Partial<Appearance> = {}): Appearance {
  const base = defaultAppearance(race, bt);
  return { ...base, ...over, raceOptions: { ...base.raceOptions, ...(over.raceOptions ?? {}) } };
}

interface Built {
  /** Dreiecke Figur inkl. Kopf (ohne Gegenstände) bzw. der Gegenstände */
  body: number;
  items: number;
  groups: number;
  /** Achsenbox des Körpers (ohne Kopf und Gegenstände) und der Gegenstände */
  box: THREE.Box3;
  itemBox: THREE.Box3;
  geo: THREE.BufferGeometry;
  /** Silhouette des Körpers: je Höhenscheibe max |x| und Tiefe (z max − z min) */
  sil: { w: number[]; d: number[] };
  H: number;
}

const SLICES = 24;

/** Wie CharacterModel.buildTier: Kopf, Körper, Gegenstände in Stufe d in einem MeshBuilder */
function build(a: Appearance, eq: EquipmentMap, d: Tier): Built {
  const bs = computeBody(a);
  const o = resolveOutfit(eq);
  const tp = tailPath(bs);
  if (tp) {
    const n = tp.length - 1;
    bs.bones[B.TAIL1].copy(tp[Math.round(n * 0.12)]);
    bs.bones[B.TAIL2].copy(tp[Math.round(n * 0.42)]);
    bs.bones[B.TAIL3].copy(tp[Math.round(n * 0.75)]);
  }
  const mb = new MeshBuilder();
  mb.detail = d;
  const ctx = makeCtx(bs, o);
  buildHead(mb, bs, o.head ? { kind: o.head.kind, c1: o.head.c1, c2: o.head.c2, c3: o.head.c3 } : null);
  // Kopf (Rolle F1) zählt zum Budget, die Silhouettenprüfung gilt dem Körper (ab hier)
  const nh = mb.pos.length / 3;
  buildNeck(mb, ctx);
  buildTorso(mb, ctx);
  buildArms(mb, ctx);
  buildHands(mb, ctx);
  buildLegs(mb, ctx);
  buildFeet(mb, ctx);
  buildSkirt(mb, ctx);
  buildGarmentExtras(mb, ctx);
  buildAmulet(mb, ctx);
  buildCloak(mb, ctx);
  buildTail(mb, ctx, tp);
  const body = mb.triangleCount();
  const nv = mb.pos.length / 3;
  if (o.main) buildMainItem(mb, o.main, bs, bs.bones[B.PROP_R].clone(), skin1(B.PROP_R));
  if (o.off) buildOffItem(mb, o.off, bs, bs.bones[B.PROP_L].clone(), skin1(B.PROP_L), skin1(B.LANTERN));
  const items = mb.triangleCount() - body;
  const box = new THREE.Box3(), itemBox = new THREE.Box3();
  const p = new THREE.Vector3();
  for (let i = nh; i < mb.pos.length / 3; i++) (i < nv ? box : itemBox).expandByPoint(p.fromArray(mb.pos, i * 3));
  const geo = mb.build();
  // Silhouette: Schnitt jedes Dreiecks der Figur mit der Mittelebene jeder Höhenscheibe (Breite |x|, Tiefe z)
  const w = new Array(SLICES).fill(0), zmin = new Array(SLICES).fill(Infinity), zmax = new Array(SLICES).fill(-Infinity);
  const P = mb.pos, I = geo.index!.array;
  const cut = (a: number, b: number, yk: number) => {
    const ya = P[a * 3 + 1], yb = P[b * 3 + 1];
    if ((ya - yk) * (yb - yk) > 0 || ya === yb) return null;
    const t = (yk - ya) / (yb - ya);
    return [P[a * 3] + (P[b * 3] - P[a * 3]) * t, P[a * 3 + 2] + (P[b * 3 + 2] - P[a * 3 + 2]) * t];
  };
  for (let f = 0; f < I.length; f += 3) {
    const a = I[f], b = I[f + 1], c = I[f + 2];
    if (a >= nv || b >= nv || c >= nv || a < nh || b < nh || c < nh) continue;
    const y0 = Math.min(P[a * 3 + 1], P[b * 3 + 1], P[c * 3 + 1]), y1 = Math.max(P[a * 3 + 1], P[b * 3 + 1], P[c * 3 + 1]);
    for (let k = Math.max(0, Math.ceil((y0 / bs.H) * SLICES - 0.5)); k < SLICES && ((k + 0.5) / SLICES) * bs.H <= y1; k++) {
      const yk = ((k + 0.5) / SLICES) * bs.H;
      for (const e of [cut(a, b, yk), cut(b, c, yk), cut(c, a, yk)]) {
        if (!e) continue;
        w[k] = Math.max(w[k], Math.abs(e[0]));
        zmin[k] = Math.min(zmin[k], e[1]);
        zmax[k] = Math.max(zmax[k], e[1]);
      }
    }
  }
  return { body, items, groups: geo.groups.length, box, itemBox, geo, sil: { w, d: zmax.map((z, k) => (z > zmin[k] ? z - zmin[k] : 0)) }, H: bs.H };
}

/** Kleidungsstücke je Platz (mit Aussehen) */
const SLOT = (slot: string) => ITEMS.filter((it) => it.slot === slot && it.visual).map((it) => it.id);
const BODIES = SLOT('body');
const MAINS = SLOT('mainHand');
const OFFS = SLOT('offHand');

/** Schwere Ausstattung: jedes Oberteil mit Umhang, Helm/Haube, Stiefeln, Amulett (je Rasse wechselnd) */
function heavySets(): { a: Appearance; eq: EquipmentMap; label: string }[] {
  const out: { a: Appearance; eq: EquipmentMap; label: string }[] = [];
  const races: [RaceId, 'm' | 'f', Partial<Appearance>][] = [
    ['human', 'm', { beardStyle: 'full', hairStyle: 'long' }],
    ['dwarf', 'm', { beardStyle: 'braided', hairStyle: 'braid' }],
    ['dragonborn', 'm', { raceOptions: { crest: 'spikes' } }],
    ['tiefling', 'f', { hairStyle: 'long', raceOptions: { hornStyle: 'ram' } }],
    ['orc', 'm', { hairStyle: 'mohawk' }],
    ['halfling', 'f', { hairStyle: 'curly' }],
  ];
  BODIES.forEach((body, i) => {
    const [race, bt, over] = races[i % races.length];
    out.push({
      a: app(race, bt, over),
      eq: { body, legs: i % 2 ? 'trousers_leather' : 'trousers_wool', feet: i % 3 ? 'boots_iron' : 'boots_riding', cloak: i % 2 ? 'cloak_red' : 'cloak_travel', head: i % 2 ? 'helm_iron' : 'hood_green', amulet: 'amulet_star_bound' },
      label: `${race}/${bt} ${body}`,
    });
  });
  return out;
}

describe('Budgets je Stufe (Figur inkl. Kopf, ohne Gegenstände)', () => {
  it('alle Rassen, alle Oberteile, alle Bewohner: Fern ≤ 3 k, Mittel ≤ 12 k, Fein ≤ 56 k; höchstens 4 Drawcalls', { timeout: 60000 }, () => {
    const worst = [0, 0, 0];
    const sets = [
      ...heavySets(),
      ...RACES.flatMap((r) => (['m', 'f'] as const).map((bt) => ({ a: app(r.id, bt), eq: { body: 'tunic_traveler', legs: 'trousers_wool', feet: 'boots_leather' } as EquipmentMap, label: `${r.id}/${bt}` }))),
      ...NPCS.map((n) => ({ a: n.appearance, eq: n.equipment, label: n.id })),
    ];
    for (const s of sets) {
      const t = ([0, 1, 2] as const).map((d) => build(s.a, s.eq, d));
      for (const d of [0, 1, 2] as const) {
        worst[d] = Math.max(worst[d], t[d].body);
        expect(t[d].groups, `${s.label} Stufe ${d} Drawcalls`).toBeLessThanOrEqual(4);
        // Drawcalls steigen nicht mit der Stufe
        expect(t[d].groups, `${s.label} Stufe ${d}`).toBeLessThanOrEqual(t[1].groups);
      }
      expect(t[0].body, `${s.label} Fern`).toBeLessThanOrEqual(3000);
      expect(t[1].body, `${s.label} Mittel`).toBeLessThanOrEqual(12000);
      expect(t[2].body, `${s.label} Fein`).toBeLessThanOrEqual(56000);
      // Fein deutlich reicher, Fern deutlich sparsamer
      expect(t[2].body, s.label).toBeGreaterThan(t[1].body * 2);
      expect(t[0].body, s.label).toBeLessThan(t[1].body * 0.45);
    }
    expect(worst[2]).toBeGreaterThan(14000);
  });
});

describe('gleiche Silhouette über die Stufen (kein sichtbarer Sprung beim Wechsel)', () => {
  it('Achsenbox und Breite/Tiefe je Höhenscheibe weichen nur wenig ab', { timeout: 60000 }, () => {
    const sets = heavySets().filter((_, i) => i % 3 === 0);
    sets.push({ a: app('human', 'f'), eq: { body: 'dress_green', feet: 'shoes_simple' }, label: 'dress_green' });
    sets.push({ a: app('gnome', 'm'), eq: { body: 'robe_scholar' }, label: 'gnome robe' });
    for (const s of sets) {
      const t = ([0, 1, 2] as const).map((d) => build(s.a, s.eq, d));
      const H = t[1].H;
      for (const d of [0, 2] as const) {
        const a = t[d].box, m = t[1].box;
        for (const k of ['x', 'y', 'z'] as const) {
          expect(Math.abs(a.min[k] - m.min[k]), `${s.label} Stufe ${d} min.${k}`).toBeLessThan(0.02 * H);
          expect(Math.abs(a.max[k] - m.max[k]), `${s.label} Stufe ${d} max.${k}`).toBeLessThan(0.02 * H);
        }
        // Silhouette: mittlere Abweichung der Breite und Tiefe je Scheibe
        let dw = 0, dd = 0, n = 0;
        for (let k = 0; k < SLICES; k++) {
          if (!t[1].sil.w[k]) continue;
          dw += Math.abs(t[d].sil.w[k] - t[1].sil.w[k]);
          dd += Math.abs(t[d].sil.d[k] - t[1].sil.d[k]);
          n++;
        }
        expect(dw / n / H, `${s.label} Stufe ${d} Breite`).toBeLessThan(0.009);
        expect(dd / n / H, `${s.label} Stufe ${d} Tiefe`).toBeLessThan(0.011);
      }
    }
  });

  it('gehaltene Gegenstände: Fein reicher, Lage und Größe in allen Stufen gleich', { timeout: 60000 }, () => {
    const a = app('human', 'm');
    let fineMax = 0;
    for (const id of [...MAINS, ...OFFS]) {
      const eq: EquipmentMap = MAINS.includes(id) ? { mainHand: id } : { offHand: id };
      const t = ([0, 1, 2] as const).map((d) => build(a, eq, d));
      expect(t[2].items, `${id} Fein ≥ Mittel`).toBeGreaterThanOrEqual(t[1].items);
      expect(t[1].items, `${id} Mittel ≥ Fern`).toBeGreaterThanOrEqual(t[0].items);
      expect(t[2].items, `${id} Fein`).toBeLessThanOrEqual(3500);
      fineMax = Math.max(fineMax, t[2].items - t[1].items);
      if (t[1].itemBox.isEmpty()) continue;
      const size = t[1].itemBox.getSize(new THREE.Vector3()).length();
      for (const d of [0, 2] as const) {
        const ib = t[d].itemBox;
        expect(ib.min.distanceTo(t[1].itemBox.min), `${id} Stufe ${d} min`).toBeLessThan(0.08 * size + 0.01);
        expect(ib.max.distanceTo(t[1].itemBox.max), `${id} Stufe ${d} max`).toBeLessThan(0.08 * size + 0.01);
      }
    }
    // mindestens ein Gegenstand bekommt in Fein deutlich mehr Feinheiten (Wicklungen, Nieten, Maserung)
    expect(fineMax).toBeGreaterThan(500);
  });
});

/** Summe der Skin-Gewichte auf den Fingerknochen und Anzahl Oberflächen je Kanal */
function weightsAndSurf(geo: THREE.BufferGeometry): { finger: number; surf: Map<number, number> } {
  const si = geo.getAttribute('skinIndex'), sw = geo.getAttribute('skinWeight'), sf = geo.getAttribute('surface');
  let finger = 0;
  const fb = new Set(FINGER_BONES);
  for (let i = 0; i < si.count; i++) {
    for (let k = 0; k < 4; k++) if (fb.has(si.getComponent(i, k))) finger += sw.getComponent(i, k);
  }
  const surf = new Map<number, number>();
  for (let i = 0; i < sf.count; i++) surf.set(sf.getX(i), (surf.get(sf.getX(i)) ?? 0) + 1);
  return { finger, surf };
}

describe('Hände', () => {
  it('Fingerknochen: je Finger drei Glieder, Daumen zwei – Eltern stimmen, Skelett unabhängig von der Stufe', () => {
    expect(BONE_COUNT).toBe(BONE_NAMES.length);
    expect(PARENT.length).toBe(BONE_COUNT);
    expect(PARENT[B.L_FING]).toBe(B.L_HAND);
    expect(PARENT[B.L_FING2]).toBe(B.L_FING);
    expect(PARENT[B.L_THUMB]).toBe(B.L_HAND);
    expect(PARENT[B.R_FING]).toBe(B.R_HAND);
    expect(PARENT[B.R_FING2]).toBe(B.R_FING);
    expect(PARENT[B.R_THUMB]).toBe(B.R_HAND);
    // je Hand 4 × 3 Fingerglieder + 2 Daumenglieder, jedes am vorigen
    expect(FINGER_BONES.length).toBe(28);
    for (const side of [1, -1]) for (let f = 0; f < 5; f++) for (let j = 0; j < (f === 4 ? 2 : 3); j++) {
      expect(FINGER_BONES).toContain(fingerBone(side, f, j));
      expect(PARENT[fingerBone(side, f, j)]).toBe(j === 0 ? (side > 0 ? B.L_HAND : B.R_HAND) : fingerBone(side, f, j - 1));
    }
    // das feste Skelett passt samt Haar- und Umhangknochen (swing.ts) in kleine Knochentexturen
    expect(BONE_COUNT).toBeLessThanOrEqual(64);
    const bs = computeBody(app('human', 'm'));
    for (const side of [1, -1]) {
      const HA = side > 0 ? B.L_HAND : B.R_HAND;
      const FI = side > 0 ? B.L_FING : B.R_FING;
      const F2 = side > 0 ? B.L_FING2 : B.R_FING2;
      // Knöchel unter dem Handgelenk, Mittelgelenke darunter; Griffpunkt in der geschlossenen Faust
      expect(bs.bones[FI].y).toBeLessThan(bs.bones[HA].y);
      expect(bs.bones[F2].y).toBeLessThan(bs.bones[FI].y);
      const PR = side > 0 ? B.PROP_L : B.PROP_R;
      expect(bs.bones[HA].y - bs.bones[PR].y).toBeCloseTo(bs.handLen * GRIP_Y, 5);
    }
  });

  it('Fern: Fäustling starr an der Hand; Mittel/Fein: Finger an den Fingerknochen; Fein mit Nägeln', { timeout: 60000 }, () => {
    const eq: EquipmentMap = { body: 'tunic_traveler' };
    for (const race of ['human', 'dragonborn', 'gnome'] as RaceId[]) {
      const t = ([0, 1, 2] as const).map((d) => build(app(race, 'm'), eq, d));
      const w = t.map((b) => weightsAndSurf(b.geo));
      expect(w[0].finger, `${race} Fern`).toBe(0);
      expect(w[1].finger, `${race} Mittel`).toBeGreaterThan(20);
      expect(w[2].finger, `${race} Fein`).toBeGreaterThan(w[1].finger);
      // Nägel bzw. Krallen (Horn) nur in Fein
      expect(w[2].surf.get(SURF.horn) ?? 0, `${race} Fein Nägel`).toBeGreaterThan(0);
      if (race !== 'dragonborn') {
        expect(w[0].surf.get(SURF.horn) ?? 0).toBe(0);
        expect(w[1].surf.get(SURF.horn) ?? 0).toBe(0);
      }
    }
  });

  it('Handposen: Beugen schließt die Finger zur Handfläche, Griff ist geschlossener als entspannt', () => {
    const tip = new THREE.Vector3();
    const q = new THREE.Quaternion();
    const hand = computeBody(app('human', 'm')).hand;
    const curlX = (side: number, kind: HandPoseKind) => {
      const b = side > 0 ? B.L_FING : B.R_FING;
      q.fromArray(handQuats(side, handPreset(kind, hand)), b * 4);
      expect(Math.abs(q.length() - 1)).toBeLessThan(1e-5);
      // Fingerspitze (hängt in Ruhe nach −Y) um das Grundgelenk drehen; Handfläche zeigt zur Körpermitte (−side·X)
      tip.set(0, -1, 0).applyQuaternion(q);
      return -side * tip.x;
    };
    for (const side of [1, -1]) {
      expect(curlX(side, 'straight')).toBeCloseTo(0, 6);
      expect(curlX(side, 'relaxed')).toBeGreaterThan(0.1);
      expect(curlX(side, 'grip')).toBeGreaterThan(curlX(side, 'relaxed'));
      expect(curlX(side, 'fist')).toBeGreaterThan(0.9);
    }
    // alle Haltungen: gültige Drehungen für jeden Fingerknochen, links das Spiegelbild von rechts
    for (const k of HAND_POSE_KINDS) {
      const p = handPreset(k, hand), L = handQuats(1, p), R = handQuats(-1, p);
      expect(handPreset(k, hand)).toBe(p);
      for (let i = 0; i < 14; i++) {
        const l = (B.L_FING + i) * 4, r = (B.R_FING + i) * 4;
        expect(Math.hypot(R[r], R[r + 1], R[r + 2], R[r + 3])).toBeCloseTo(1, 5);
        expect(L[l]).toBeCloseTo(R[r], 6);
        expect(L[l + 1]).toBeCloseTo(-R[r + 1], 6);
        expect(L[l + 2]).toBeCloseTo(-R[r + 2], 6);
        expect(L[l + 3]).toBeCloseTo(R[r + 3], 6);
      }
    }
  });

  it('Gegenstände: passende Griffpose (Stiel → Griff, Krug, Pinzettgriff, Schild → Faust, Laute → keine)', () => {
    expect(itemHandPose('sword')).toBe('grip');
    expect(itemHandPose('mug')).toBe('mug');
    expect(itemHandPose('vial')).toBe('pinch');
    expect(itemHandPose('shield_round')).toBe('fist');
    expect(itemHandPose('lute')).toBeNull();
    expect(itemHandPose(null)).toBeNull();
    expect(itemHasHandle('sword')).toBe(true);
    expect(itemHasHandle('shield_heater')).toBe(false);
    for (const id of MAINS) expect(itemHandPose(ITEMS.find((i) => i.id === id)!.visual!.kind), id).not.toBeNull();
  });
});

describe('Oberflächenkanäle (SURF) an Körper und Kleidung', () => {
  it('Haut, Stoff, Leder und Metall werden je Kleidungsstück getaggt – in allen Stufen', { timeout: 60000 }, () => {
    const cases: [EquipmentMap, number[]][] = [
      [{ body: 'chainmail', legs: 'trousers_leather', feet: 'boots_iron' }, [SURF.skin, SURF.metal, SURF.leather]],
      [{ body: 'leather_armor', legs: 'trousers_wool', feet: 'boots_leather' }, [SURF.skin, SURF.leather, SURF.cloth]],
      [{ body: 'tunic_traveler', legs: 'trousers_wool', feet: 'shoes_simple' }, [SURF.skin, SURF.cloth, SURF.leather]],
    ];
    for (const [eq, want] of cases) {
      for (const d of [0, 1, 2] as const) {
        const { surf } = weightsAndSurf(build(app('human', 'm'), eq, d).geo);
        for (const k of want) expect(surf.get(k) ?? 0, `${eq.body} Stufe ${d} Kanal ${k}`).toBeGreaterThan(0);
      }
    }
    // Drachenblütige: Schuppenhaut statt Haut am Körper
    const { surf } = weightsAndSurf(build(app('dragonborn', 'm'), { body: 'tunic_peasant' }, 2).geo);
    expect(surf.get(SURF.scales) ?? 0).toBeGreaterThan(0);
  });
});

/** Minimaler Canvas-Ersatz für Node (Charaktermaterialien zeichnen Canvas-Texturen) */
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

describe('Animator: Griff um gehaltene Gegenstände', () => {
  it('Schwert rechts: Finger geschlossen; freie linke Hand entspannt; ohne Gegenstand beide entspannt', { timeout: 60000 }, () => {
    installCanvasStub();
    const bend = (m: CharacterModel, b: number) => {
      let mesh: THREE.SkinnedMesh | null = null;
      m.root.traverse((o) => {
        if (!mesh && o instanceof THREE.SkinnedMesh && o.name === 'character-mesh') mesh = o;
      });
      return 2 * Math.acos(Math.min(1, Math.abs(mesh!.skeleton.bones[b].quaternion.w)));
    };
    const input = { speed: 0, running: false, airborne: false, activity: 'idle' as const };
    const armed = new CharacterModel(app('human', 'm'), { body: 'tunic_traveler', mainHand: 'sword_long' });
    const bare = new CharacterModel(app('human', 'm'), { body: 'tunic_traveler' });
    for (let i = 0; i < 30; i++) {
      armed.update(1 / 30, input);
      bare.update(1 / 30, input);
    }
    expect(bend(armed, B.R_FING)).toBeGreaterThan(1.0);
    // Mittel- und Endgelenk zusammen (seit 3.3 zwei Knochen)
    expect(bend(armed, B.R_FING2) + bend(armed, B.R_FING3)).toBeGreaterThan(1.5);
    expect(bend(armed, B.L_FING)).toBeLessThan(0.7);
    expect(bend(bare, B.R_FING)).toBeLessThan(0.7);
    expect(bend(bare, B.L_FING)).toBeLessThan(0.7);
    armed.dispose();
    bare.dispose();
  });
});
