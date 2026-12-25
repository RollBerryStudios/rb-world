import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { defaultAppearance } from '../src/data/races';
import type { RaceId } from '../src/data/types';
import { buildSkull } from '../src/engine/character/head';
import { buildMarkings, lipShape, mouthRows, mouthSlot } from '../src/engine/character/head_face';
import { HeadShape } from '../src/engine/character/head_shape';
import { MeshBuilder } from '../src/engine/character/meshBuilder';
import { computeBody } from '../src/engine/character/proportions';

/** Gesicht (Version 3.0): Zeichnungen liegen auf der gezeichneten Haut, die Mundöffnung liegt unter den Lippen */

const MARKS: [RaceId, Record<string, string | number>][] = [
  ['wood_elf', { facepaint: 'leaves' }],
  ['wood_elf', { facepaint: 'stripes' }],
  ['orc', { warpaint: 'jaw' }],
  ['orc', { scar: 'brow' }],
  ['human', { scar: 'cheek' }],
  ['human', { freckles: 1 }],
  ['high_elf', { circlet: 'line' }],
  ['high_elf', { circlet: 'dot' }],
];

const body = (race: RaceId, sex: 'm' | 'f', raceOptions: Record<string, string | number> = {}) => {
  const app = defaultAppearance(race, sex);
  return computeBody({ ...app, beardStyle: 'none', raceOptions: { ...app.raceOptions, ...raceOptions } });
};

const builder = (detail: 1 | 2): MeshBuilder => {
  const mb = new MeshBuilder();
  mb.detail = detail;
  return mb;
};

describe('Gesicht', () => {
  it('Bemalung, Narben und Sommersprossen liegen in mittlerer und feiner Stufe vollständig über der Haut und zeigen nach außen', () => {
    for (const detail of [1, 2] as const) {
      for (const [race, opt] of MARKS) {
        for (const sex of ['m', 'f'] as const) {
          const bs = body(race, sex, opt);
          const hs = new HeadShape(bs);
          const label = `${race}/${sex} ${JSON.stringify(opt)} Stufe ${detail}`;
          const skull = builder(detail);
          buildSkull(skull, bs, hs, (_th, _ph, out) => void (out[0] = out[1] = out[2] = 1));
          const skin = new THREE.Mesh(skull.build(), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
          const marks = builder(detail);
          buildMarkings(marks, bs, hs);
          const g = marks.build();
          const pos = g.getAttribute('position'), idx = g.getIndex()!;
          expect(idx.count, label).toBeGreaterThan(0);
          const ray = new THREE.Raycaster();
          const v = [0, 1, 2].map(() => new THREE.Vector3());
          const c = hs.c;
          const mid = new THREE.Vector3(), n = new THREE.Vector3(), far = new THREE.Vector3();
          let buried = 0, turned = 0, tris = 0;
          for (let i = 0; i < idx.count; i += 3) {
            for (let q = 0; q < 3; q++) v[q].fromBufferAttribute(pos, idx.getX(i + q));
            mid.copy(v[0]).add(v[1]).add(v[2]).divideScalar(3).sub(c);
            n.copy(v[1]).sub(v[0]).cross(far.copy(v[2]).sub(v[0]));
            if (n.length() < 1e-12) continue;
            tris++;
            // von außen auf die Zeichnung geschaut darf keine Haut davor liegen
            if (n.dot(mid) <= 0) turned++;
            ray.set(mid.clone().multiplyScalar(1.6).add(c), mid.clone().multiplyScalar(-1).normalize());
            const hit = ray.intersectObject(skin)[0];
            if (hit && hit.distance < mid.length() * 0.6) buried++;
          }
          expect(turned, `${label}: abgewandte Dreiecke von ${tris}`).toBe(0);
          expect(buried, `${label}: verdeckte Dreiecke von ${tris}`).toBe(0);
        }
      }
    }
  });

  it('Mundöffnung in der Haut bleibt bis zum Mundwinkel unter den Lippen', () => {
    for (const race of ['human', 'high_elf', 'dwarf', 'halfling', 'gnome', 'orc', 'tiefling'] as RaceId[]) {
      for (const sex of ['m', 'f'] as const) {
        const bs = body(race, sex);
        const hs = new HeadShape(bs);
        const slot = mouthSlot(hs), L = lipShape(bs, hs), at = mouthRows(bs, hs);
        for (let t = 0; t <= 1; t += 0.1) {
          const th = t * slot.th;
          const top = at(th, slot.ph0), bottom = at(th, slot.ph1);
          expect(top, `${race}/${sex} oben ${t}`).toBeGreaterThan(L.upper(th / L.w));
          expect(bottom, `${race}/${sex} unten ${t}`).toBeLessThan(L.lower(th / L.w));
          expect(bottom).toBeGreaterThan(top);
        }
        // die Hautzeilen bleiben geordnet (keine umgeschlagenen Dreiecke)
        for (const th of [0, slot.th, L.w * 1.1, L.w * 1.3]) {
          for (let ph = 1.6; ph < 2.6; ph += 0.01) expect(at(th, ph + 0.01), `${race}/${sex} θ ${th} φ ${ph}`).toBeGreaterThan(at(th, ph));
        }
      }
    }
  });
});
