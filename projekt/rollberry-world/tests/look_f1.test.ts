import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { MeshBuilder, SURF } from '../src/engine/character/meshBuilder';
import { buildHead, type HeadBuildResult, type HeadwearSpec } from '../src/engine/character/head';
import { computeBody } from '../src/engine/character/proportions';
import { defaultAppearance, RACES } from '../src/data/races';
import { BONE_COUNT } from '../src/engine/character/rig';
import { warpedSamples } from '../src/engine/character/head_shape';
import { coverLimit, hairVolume, hairline } from '../src/engine/character/hair';
import { headwearPad } from '../src/engine/character/head_wear';
import { LID_CLOSE, eyeLidAngles } from '../src/engine/character/head_eyes';
import type { Appearance, RaceId } from '../src/data/types';

/**
 * Rolle F1 (Köpfe & Gesichter): Dreiecksbudget je Detailstufe, gleiche Gesichtsknoten in allen Stufen, gültige
 * Geometrie/Hautgewichte/Oberflächenkanäle, Lidschluss und reine Hilfsfunktionen.
 */

/**
 * Budgets seit Version 3.0: Haare und Bärte bestehen aus einzelnen Strähnen (Fein), Köpfe aus einer Skulptur. Fein
 * bauen nur die nächsten `characterDetailMax` Figuren, deshalb trägt die Grafikkarte die höhere Zahl.
 */
const BUDGET = [870, 6600, 29500] as const;
const WEAR = ['helm', 'hood', 'hat_feather', 'cap', 'kerchief', 'circlet'];

function wear(kind: string | null): HeadwearSpec | null {
  return kind ? { kind, c1: [0.5, 0.4, 0.3], c2: [0.4, 0.3, 0.2], c3: [0.3, 0.2, 0.1] } : null;
}

function app(race: RaceId, bt: 'm' | 'f', over: Partial<Appearance> = {}): Appearance {
  const base = defaultAppearance(race, bt);
  return { ...base, ...over, raceOptions: { ...base.raceOptions, ...(over.raceOptions ?? {}) } };
}

function build(a: Appearance, d: 0 | 1 | 2, hw: string | null = null): { mb: MeshBuilder; res: HeadBuildResult; bones: number } {
  const mb = new MeshBuilder();
  mb.detail = d;
  const bs = computeBody(a), res = buildHead(mb, bs, wear(hw));
  // festes Skelett und die Knochen der beweglichen Haare und Bärte (seit 3.3)
  return { mb, res, bones: BONE_COUNT + bs.swing.count };
}

/** viele Zusatzteile auf einmal (schwerste Fälle) */
const HEAVY = { freckles: 1, scar: 'cheek', goggles: 'brass', hornStyle: 'ram', beardRings: 'gold', beardLength: 1.6, facepaint: 'leaves', warpaint: 'jaw', circlet: 'dot', crest: 'frill', tuskLength: 1.6 };

describe('Köpfe: Dreiecksbudget je Detailstufe', () => {
  it('alle Völker, Frisuren und Bärte bleiben unter Fern 0,87 k / Mittel 6,6 k / Fein 29,5 k', () => {
    const worst = [0, 0, 0];
    for (const r of RACES) {
      for (const bt of ['m', 'f'] as const) {
        for (const hairStyle of r.hair.styles) {
          for (const beardStyle of r.beard.styles) {
            const a = app(r.id, bt, { hairStyle, beardStyle, raceOptions: HEAVY });
            for (const d of [0, 1, 2] as const) {
              const t = build(a, d).mb.triangleCount();
              worst[d] = Math.max(worst[d], t);
              expect(t, `${r.id} ${bt} ${hairStyle} ${beardStyle} Stufe ${d}`).toBeLessThanOrEqual(BUDGET[d]);
            }
          }
        }
      }
    }
    // die feine Stufe ist deutlich detailreicher als die mittlere
    expect(worst[2]).toBeGreaterThan(worst[1] * 1.8);
    expect(worst[1]).toBeGreaterThan(worst[0] * 2.5);
  }, 120000);

  it('mit Kopfbedeckungen (schwerste Frisur/Bart je Volk)', () => {
    for (const r of RACES) {
      const hairStyle = r.hair.styles.includes('long') ? 'long' : r.hair.styles[0];
      const beardStyle = r.beard.styles.includes('braided') ? 'braided' : r.beard.styles.includes('full') ? 'full' : r.beard.styles[0];
      for (const bt of ['m', 'f'] as const) {
        const a = app(r.id, bt, { hairStyle, beardStyle, raceOptions: HEAVY });
        for (const hw of WEAR) {
          for (const d of [0, 1, 2] as const) {
            expect(build(a, d, hw).mb.triangleCount(), `${r.id} ${bt} ${hw} Stufe ${d}`).toBeLessThanOrEqual(BUDGET[d]);
          }
        }
      }
    }
  }, 120000);
});

describe('Köpfe: Gesichtsknoten', () => {
  it('sind in allen Detailstufen gleich (ein Skelett für alle Stufen)', () => {
    for (const r of RACES) {
      for (const bt of ['m', 'f'] as const) {
        for (const fp of r.facePresets) {
          const a = app(r.id, bt, { facePreset: fp.id, beardStyle: r.beard.styles.includes('full') ? 'full' : 'none' });
          const ref = build(a, 1).res;
          for (const d of [0, 2] as const) {
            const res = build(a, d).res;
            const f0 = ref.face, f1 = res.face;
            for (const key of ['browL', 'browR', 'mouthL', 'mouthR', 'eyeL', 'eyeR', 'eyeDirL', 'eyeDirR'] as const) {
              expect(f1[key].distanceTo(f0[key]), `${r.id} ${fp.id} ${key} Stufe ${d}`).toBeLessThan(1e-9);
            }
            expect(f1.hasBrows).toBe(f0.hasBrows);
            expect(f1.hasLips).toBe(f0.hasLips);
            expect(res.eyeCenter.distanceTo(ref.eyeCenter)).toBeLessThan(1e-9);
            expect(res.mouth.distanceTo(ref.mouth)).toBeLessThan(1e-9);
          }
          // Augen liegen symmetrisch, Mundwinkel unter den Augen, Brauen über den Augen
          expect(ref.face.eyeL.x).toBeGreaterThan(0);
          expect(ref.face.eyeL.x + ref.face.eyeR.x).toBeCloseTo(0, 9);
          expect(ref.face.mouthL.y).toBeLessThan(ref.face.eyeL.y);
          expect(ref.face.browL.y).toBeGreaterThan(ref.face.eyeL.y);
          expect(ref.face.hasBrows && ref.face.hasLips).toBe(true);
        }
      }
    }
  }, 120000);
});

describe('Köpfe: Geometrie', () => {
  const VALID_SURF = new Set<number>(Object.values(SURF));
  const check = ({ mb, bones }: { mb: MeshBuilder; bones: number }, label: string) => {
    const bad: string[] = [];
    if (!mb.pos.every(Number.isFinite)) bad.push('Position');
    if (!mb.nrm.every(Number.isFinite)) bad.push('Normale');
    for (let i = 0; i < mb.vcount && bad.length < 3; i++) {
      let sum = 0;
      for (let q = 0; q < 4; q++) {
        const w = mb.sw[i * 4 + q];
        const b = mb.si[i * 4 + q];
        if (w < -1e-6 || w > 1 + 1e-6) bad.push(`Gewicht ${w} @${i}`);
        if (!(b >= 0 && b < bones)) bad.push(`Knochen ${b} @${i}`);
        sum += w;
      }
      if (Math.abs(sum - 1) > 1e-5) bad.push(`Summe ${sum} @${i}`);
      if (!VALID_SURF.has(mb.surf[i])) bad.push(`SURF ${mb.surf[i]} @${i}`);
    }
    for (const I of mb.idx) if (I.some((v) => v >= mb.vcount)) bad.push('Index');
    expect(bad, label).toEqual([]);
  };

  it('endliche Positionen/Normalen, gültige Hautgewichte, Knochen und Oberflächenkanäle', () => {
    for (const r of RACES) {
      for (const bt of ['m', 'f'] as const) {
        const a = app(r.id, bt, { hairStyle: r.hair.styles[0], beardStyle: r.beard.styles[r.beard.styles.length > 2 ? 2 : 0], raceOptions: HEAVY });
        for (const d of [0, 1, 2] as const) check(build(a, d, d === 2 ? 'hat_feather' : null), `${r.id} ${bt} ${d}`);
      }
    }
  }, 60000);

  it('feine Stufe taggt Haut, Augen, Lippen, Haare (Drachengeborene: Schuppen, Hörner)', () => {
    const has = (mb: MeshBuilder, s: number) => mb.surf.includes(s);
    const h = build(app('human', 'f', { hairStyle: 'long' }), 2).mb;
    for (const s of [SURF.skin, SURF.eye, SURF.lip, SURF.hair, SURF.bone]) expect(has(h, s), `SURF ${s}`).toBe(true);
    const t = build(app('tiefling', 'm', { hairStyle: 'short', raceOptions: { hornStyle: 'ram' } }), 2).mb;
    expect(has(t, SURF.horn)).toBe(true);
    const db = build(app('dragonborn', 'm'), 2).mb;
    expect(has(db, SURF.scales) && has(db, SURF.eye) && has(db, SURF.horn)).toBe(true);
    expect(has(db, SURF.skin)).toBe(false);
    const dw = build(app('dwarf', 'm', { beardStyle: 'braided', raceOptions: { beardRings: 'gold' } }), 2).mb;
    expect(has(dw, SURF.metal) && has(dw, SURF.hair)).toBe(true);
    // der Oberflächenkanal wird nach dem Kopf zurückgesetzt
    const mb = new MeshBuilder();
    mb.detail = 2;
    mb.surface = SURF.leather;
    buildHead(mb, computeBody(app('gnome', 'm', { raceOptions: { goggles: 'brass' } })), wear('hat_feather'));
    expect(mb.surface).toBe(SURF.leather);
  });

  it('Mundschlitz: in der feinen Stufe ist die Haut hinter den Lippen offen, Kinn folgt dem Kiefer', () => {
    const a = app('human', 'm', { beardStyle: 'none' });
    const fine = build(a, 2);
    const mid = build(a, 1);
    // feine Kopfhaut bindet das Kinn (deutlich unter dem Mund) an den Kiefer (Knochen 6), mittlere nicht
    const chinOnJaw = (r: { mb: MeshBuilder; res: HeadBuildResult }) => {
      const { mb, res } = r;
      const yMax = res.mouth.y - 0.02 * res.face.k;
      for (let i = 0; i < mb.vcount; i++) {
        if (mb.surf[i] !== SURF.skin || mb.pos[i * 3 + 1] > yMax || mb.pos[i * 3 + 2] < res.mouth.z - 0.03) continue;
        for (let q = 0; q < 4; q++) if (mb.si[i * 4 + q] === 6 && mb.sw[i * 4 + q] > 0.5) return true;
      }
      return false;
    };
    expect(chinOnJaw(fine)).toBe(true);
    expect(chinOnJaw(mid)).toBe(false);
  });
});

describe('Köpfe: Lider und Hilfsfunktionen', () => {
  it('Ober- und Unterlid schließen beim Blinzeln (Öffnung < Lidschluss)', () => {
    for (const r of RACES) {
      for (const bt of ['m', 'f'] as const) {
        for (const fp of r.facePresets) {
          const L = eyeLidAngles(computeBody(app(r.id, bt, { facePreset: fp.id })));
          expect(L.up).toBeGreaterThan(0.25);
          expect(L.low).toBeLessThan(-0.25);
          expect(L.up - L.low, `${r.id} ${fp.id}`).toBeLessThanOrEqual(LID_CLOSE - 0.015);
          // Iris zum Teil vom Oberlid bedeckt, aber Pupille frei
          expect(L.iris).toBeGreaterThan(L.up * 0.8);
        }
      }
    }
  });

  it('warpedSamples: monoton, Endpunkte exakt, dichter im Schwerpunkt', () => {
    const s = warpedSamples(20, 0, Math.PI, (a) => 1 + 3 * Math.exp(-Math.pow((a - 1.9) / 0.4, 2)));
    expect(s.length).toBe(21);
    expect(s[0]).toBe(0);
    expect(s[20]).toBe(Math.PI);
    for (let i = 1; i < s.length; i++) expect(s[i]).toBeGreaterThan(s[i - 1]);
    const gap = (a: number) => {
      let best = Infinity;
      for (let i = 1; i < s.length; i++) if (s[i - 1] <= a && s[i] >= a) best = s[i] - s[i - 1];
      return best;
    };
    expect(gap(1.9)).toBeLessThan(gap(0.3) * 0.6);
  });

  it('Haaransatz, Bedeckungsgrenze und Haarvolumen; Kopfbedeckungen sitzen über dem Haar', () => {
    const def = { front: 0.8, temple: 1.12, side: 1.5, back: 2.25 };
    expect(hairline(def, 0)).toBeCloseTo(0.8, 6);
    expect(hairline(def, Math.PI)).toBeCloseTo(2.25, 6);
    expect(hairline(def, 1)).toBeGreaterThan(hairline(def, 0.2));
    expect(coverLimit('')).toBe(0);
    expect(coverLimit('hood')).toBeGreaterThan(Math.PI);
    expect(coverLimit('helm')).toBeGreaterThan(coverLimit('hat_feather'));
    const bs = computeBody(app('human', 'm'));
    expect(hairVolume('bald', bs, 1)).toBe(0);
    expect(hairVolume('none', bs, 1)).toBe(0);
    expect(hairVolume('wild', bs, 1)).toBeGreaterThan(hairVolume('cropped', bs, 1));
    for (const st of ['short', 'long', 'curly', 'wild', 'bun', 'cropped', 'mohawk']) {
      expect(headwearPad(bs, 1, st)).toBeGreaterThanOrEqual(hairVolume(st, bs, 1) * 0.6);
      expect(headwearPad(bs, 1, st)).toBeGreaterThanOrEqual(0.008);
    }
  });

  it('Kopfbedeckung verdrängt Haar: unter dem Helm weniger Haar-Dreiecke als ohne', () => {
    const count = (mb: MeshBuilder) => {
      let n = 0;
      for (const I of mb.idx) for (let q = 0; q < I.length; q += 3) if (mb.surf[I[q]] === SURF.hair) n++;
      return n;
    };
    const a = app('human', 'f', { hairStyle: 'curly' });
    expect(count(build(a, 2, 'helm').mb)).toBeLessThan(count(build(a, 2).mb) * 0.6);
    // unter der Kapuze bleiben von Locken nur die Brauen (gleiche Zahl wie kahl)
    expect(count(build(a, 2, 'hood').mb)).toBe(count(build(app('human', 'f', { hairStyle: 'bald' }), 2).mb));
  });
});

describe('Köpfe: Zeit', () => {
  it('Aufbau der feinen Stufe bleibt im Rahmen (Bestwert nach Aufwärmen, großzügig wegen Last)', () => {
    const a = app('dwarf', 'm', { hairStyle: 'long', beardStyle: 'braided', raceOptions: HEAVY });
    let best = Infinity;
    for (let q = 0; q < 8; q++) {
      const t0 = performance.now();
      build(a, 2);
      if (q >= 3) best = Math.min(best, performance.now() - t0);
    }
    expect(best).toBeLessThan(200);
    void THREE;
  }, 60000);
});
