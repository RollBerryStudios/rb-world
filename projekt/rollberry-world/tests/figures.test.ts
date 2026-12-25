import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { defaultAppearance } from '../src/data/races';
import { cloakPanelHalfWidth } from '../src/engine/character/body';
import { torsoStations } from '../src/engine/character/body_section';
import { FACE_SHAPES } from '../src/engine/character/face';
import { hairStyleParams, hairVolume } from '../src/engine/character/hair';
import { lockTaper } from '../src/engine/character/hair_locks';
import { LID_CLOSE, eyeFrame, eyeLidAngles } from '../src/engine/character/head_eyes';
import { HeadShape } from '../src/engine/character/head_shape';
import { FIGURE_STYLE, computeBody } from '../src/engine/character/proportions';
import type { RaceId } from '../src/data/types';

/** Figuren (Version 2.4/2.5): Stilisierung an einer Stelle, abfallende Schulterlinie, rundere Brust */

const RACES: RaceId[] = ['human', 'high_elf', 'wood_elf', 'dwarf', 'halfling', 'gnome', 'half_elf', 'orc', 'tiefling', 'dragonborn'];

describe('Figuren: Proportionen und Rumpf', () => {
  it('Stilisierung: größerer Kopf und größere Augen, schmalere Schultern, schlankerer Hals', () => {
    expect(FIGURE_STYLE.head).toBeGreaterThan(1.05);
    expect(FIGURE_STYLE.eyes).toBeGreaterThan(1);
    expect(FIGURE_STYLE.shoulders).toBeLessThan(1);
    expect(FIGURE_STYLE.neck).toBeLessThan(1);
  });

  it('Rumpfquerschnitte aller Völker: lückenlos aufsteigend, Schulter fällt zum Hals hin ab, Brust nicht kantig', () => {
    for (const race of RACES) {
      for (const body of ['m', 'f'] as const) {
        const bs = computeBody(defaultAppearance(race, body));
        const st = torsoStations(bs);
        for (let i = 1; i < st.length; i++) expect(st[i].y, `${race}/${body} Station ${i}`).toBeGreaterThan(st[i - 1].y);
        // breiteste Schulterstelle liegt unter dem Gelenk; darüber wird der Rumpf in jedem Schritt schmaler
        const widest = st.reduce((a, b) => (b.y > bs.chestY && b.rx > a.rx ? b : a), st.find((x) => x.y > bs.chestY)!);
        expect(widest.y, `${race}/${body}`).toBeLessThan(bs.shoulderY);
        const above = st.filter((x) => x.y > widest.y);
        expect(above.length).toBeGreaterThanOrEqual(3);
        for (let i = 1; i < above.length; i++) expect(above[i].rx, `${race}/${body} oberhalb ${i}`).toBeLessThan(above[i - 1].rx);
        // am Gelenk ist der Rumpf schon schmaler als an der breitesten Stelle (keine flache Kante bis zur Schulter)
        const atJoint = st.find((x) => x.y >= bs.shoulderY - 0.01 * bs.s)!;
        expect(atJoint.rx).toBeLessThan(widest.rx * 0.92);
        for (const x of st) expect(x.n).toBeLessThanOrEqual(2.35);
      }
    }
  });

  it('Kollisionsradius und Körpergröße bleiben von der Stilisierung unberührt', () => {
    const bs = computeBody(defaultAppearance('human', 'm'));
    expect(bs.dims.height).toBeCloseTo(1.78, 1);
    // Radius aus der Schulterbreite vor der Stilisierung
    expect(bs.dims.radius).toBeCloseTo(Math.min(0.45, Math.max(0.25, (bs.shoulderW / FIGURE_STYLE.shoulders) * 1.25 + 0.04)), 6);
  });

  it('Umhang: Rückenbahn lässt die Arme frei und wird zum Saum hin weiter', () => {
    for (const race of RACES) {
      const bs = computeBody(defaultAppearance(race, 'm'));
      const atShoulder = cloakPanelHalfWidth(bs, bs.shoulderY);
      const atElbow = cloakPanelHalfWidth(bs, bs.shoulderY - 0.3 * bs.s);
      const atKnee = cloakPanelHalfWidth(bs, bs.kneeY);
      // an der Schulter innerhalb der Außenkante des Oberarms – der Arm ist von hinten zu sehen
      expect(atShoulder, race).toBeLessThan(bs.shoulderX + bs.rUArm);
      expect(atElbow, race).toBeGreaterThan(atShoulder);
      expect(atKnee, race).toBeGreaterThan(atElbow);
      // über einem Rock weiter ausgestellt
      expect(cloakPanelHalfWidth(bs, bs.kneeY, 0.3)).toBeGreaterThan(atKnee);
    }
  });

  it('Augen: Ruheblick fast geradeaus (kein Schielen beim Blickkontakt), Lider schließen vollständig', () => {
    for (const race of RACES) {
      if (race === 'dragonborn') continue;
      const bs = computeBody(defaultAppearance(race, 'm'));
      const hs = new HeadShape(bs);
      for (const side of [1, -1]) {
        const fr = eyeFrame(hs, side, bs);
        expect(Math.abs(Math.atan2(fr.F.x, fr.F.z)), race).toBeLessThan(0.12);
        expect(Math.sign(fr.F.x)).toBe(side);
      }
      const lids = eyeLidAngles(bs);
      expect(lids.up - lids.low, race).toBeLessThan(LID_CLOSE);
      // runde, offene Augen: Lidspalte mindestens 0,8 rad hoch (seit 3.0 liegt das Oberlid leicht auf der Iris)
      expect(lids.up - lids.low, race).toBeGreaterThan(0.8);
    }
  });

  it('Ausdruck: kein Gesicht kneift die Augen im Gespräch zu Schlitzen zusammen', () => {
    for (const [name, e] of Object.entries(FACE_SHAPES)) expect(e.lid, name).toBeLessThanOrEqual(0.2);
  });

  it('Haare: voller als bis 2.6; Reihenfolge der Frisuren und die Grenze für „füllig“ unter Kopfbedeckungen bleiben', () => {
    const bs = computeBody(defaultAppearance('human', 'm'));
    const k = new HeadShape(bs).k;
    expect(hairStyleParams('short', bs, k).thick).toBeGreaterThan(0.015 * k);
    const v = (style: string): number => hairVolume(style, bs, k);
    expect(v('bald')).toBe(0);
    const order = ['cropped', 'ponytail', 'short', 'long', 'curly', 'wild'].map(v);
    for (let i = 1; i < order.length; i++) expect(order[i]).toBeGreaterThan(order[i - 1]);
    // head_wear.ts: ab 0,023 k gilt eine Frisur als füllig (Hut sitzt höher) – kurz nein, lang ja, wie zuvor
    expect(v('short')).toBeLessThan(0.023 * k);
    expect(v('long')).toBeGreaterThan(0.023 * k);
  });

  it('Gesichtsform (Skulptur): Orks und Zwerge haben breitere Kiefer und Kinne als Menschen, Elfen schmalere; Frauen schmaler als Männer', () => {
    const sc = (race: RaceId, body: 'm' | 'f' = 'm') => new HeadShape(computeBody(defaultAppearance(race, body))).sculpt!;
    for (const race of ['orc', 'dwarf'] as RaceId[]) {
      expect(sc(race).jawW, race).toBeGreaterThan(sc('human').jawW);
      expect(sc(race).chinW, race).toBeGreaterThan(sc('human').chinW);
    }
    expect(sc('high_elf').chinW).toBeLessThan(sc('human').chinW);
    for (const race of ['human', 'high_elf', 'orc', 'dwarf'] as RaceId[]) expect(sc(race, 'f').jawW, race).toBeLessThan(sc(race, 'm').jawW);
    // gemessen an der Oberfläche: Kieferwinkel des Orks breiter als der des Menschen (je Kopfbreite)
    const width = (race: RaceId): number => {
      const hs = new HeadShape(computeBody(defaultAppearance(race, 'm')));
      return hs.surf(Math.PI / 2, 2.05, 0, new THREE.Vector3()).x / hs.surf(Math.PI / 2, 1.3, 0, new THREE.Vector3()).x;
    };
    expect(width('orc')).toBeGreaterThan(width('human'));
  });

  it('Strähnen: am Ansatz schmal, in der Mitte voll, zur Spitze stetig auf null auslaufend', () => {
    expect(lockTaper(0)).toBeLessThan(0.5);
    expect(lockTaper(0.35)).toBeGreaterThan(0.95);
    expect(lockTaper(1)).toBeCloseTo(0, 6);
    for (let t = 0; t < 1; t += 0.01) expect(Math.abs(lockTaper(t + 0.01) - lockTaper(t)), `t=${t}`).toBeLessThan(0.08);
    for (let t = 0.45; t < 0.99; t += 0.05) expect(lockTaper(Math.min(1, t + 0.05))).toBeLessThan(lockTaper(t));
    // läuft rund aus: kurz vor der Mitte des freien Endes noch deutlich breiter als bei geradem Zulaufen
    expect(lockTaper(0.7)).toBeGreaterThan(0.6);
  });
});
