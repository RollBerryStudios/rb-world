import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { defaultAppearance } from '../src/data/races';
import { buildArms, buildCloak, makeCtx } from '../src/engine/character/body';
import { drapeSkin } from '../src/engine/character/body_section';
import { MeshBuilder } from '../src/engine/character/meshBuilder';
import { resolveOutfit } from '../src/engine/character/outfit';
import { computeBody, type BodySpec } from '../src/engine/character/proportions';
import { B } from '../src/engine/character/rig';
import type { RaceId } from '../src/data/types';

/** Umhang (3.0): Der Ärmel sticht beim Bewegen des Arms nicht durch den Schulterkragen */

const RACES: RaceId[] = ['human', 'high_elf', 'dwarf', 'gnome', 'orc', 'dragonborn'];
/** Drehung des Oberarms (x = vor/zurück, z = seitlich) */
const REST: [number, number][] = [[0, 0.1], [0, 0.3], [0.45, 0.12], [-0.45, 0.12], [0, 0.7]];
const GESTURE: [number, number][] = [[-0.8, 0.3]];

/** Wie weit (m) der linke Ärmel in dieser Armhaltung über den Kragen hinausragt */
function pierce(bs: BodySpec, sleeve: MeshBuilder, cloak: MeshBuilder, cap: { v: [number, number]; t: [number, number] }, rx: number, rz: number): number {
  const j = bs.bones[B.L_UARM];
  const turn = new THREE.Matrix4().makeTranslation(j.x, j.y, j.z)
    .multiply(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, 0, rz)))
    .multiply(new THREE.Matrix4().makeTranslation(-j.x, -j.y, -j.z));
  const posed = (mb: MeshBuilder, i: number): THREE.Vector3 => {
    const p = new THREE.Vector3(mb.pos[i * 3], mb.pos[i * 3 + 1], mb.pos[i * 3 + 2]);
    let w = 0;
    for (let k = 0; k < 4; k++) if (mb.si[i * 4 + k] === B.L_UARM || mb.si[i * 4 + k] === B.L_FARM) w += mb.sw[i * 4 + k];
    return p.clone().lerp(p.applyMatrix4(turn), w);
  };
  const verts: THREE.Vector3[] = [];
  for (let i = cap.v[0]; i < cap.v[1]; i++) verts.push(posed(cloak, i));
  const inner = new THREE.Vector3(j.x - 0.05 * bs.s, j.y - 0.09 * bs.s, j.z);
  const ray = new THREE.Ray(inner.clone(), new THREE.Vector3());
  const hit = new THREE.Vector3();
  let worst = 0;
  for (let i = 0; i < sleeve.pos.length / 3; i++) {
    if (sleeve.pos[i * 3] < 0 || sleeve.pos[i * 3 + 1] < bs.shoulderY - 0.2 * bs.s) continue;
    const p = posed(sleeve, i);
    ray.direction.copy(p).sub(inner).normalize();
    for (let t = cap.t[0]; t < cap.t[1]; t += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => verts[cloak.idx[0][t + k] - cap.v[0]]);
      if (!ray.intersectTriangle(a, b, c, false, hit)) continue;
      worst = Math.max(worst, p.distanceTo(inner) - hit.distanceTo(inner));
      break;
    }
  }
  return worst;
}

describe('Umhang: Kragen und Ärmel', () => {
  it('Der Ärmel bleibt in Ruhe, beim Gehen und beim Abspreizen unter dem Kragen, auch in der mittleren Stufe', () => {
    for (const race of RACES) for (const wear of ['tunic_traveler', 'chainmail', 'robe_scholar']) for (const detail of [2, 1] as const) {
      const bs = computeBody(defaultAppearance(race, 'm'));
      const ctx = makeCtx(bs, resolveOutfit({ body: wear, legs: 'trousers_wool', feet: 'boots_leather', cloak: 'cloak_travel' }));
      const sleeve = new MeshBuilder(), cloak = new MeshBuilder();
      sleeve.detail = cloak.detail = detail;
      buildArms(sleeve, ctx);
      // drittes Gitter des Umhangs = Schulterkragen (davor Rückenbahn und Futter)
      const grids: { v: [number, number]; t: [number, number] }[] = [];
      const grid = cloak.grid.bind(cloak);
      cloak.grid = (...a) => {
        const v = cloak.pos.length / 3, t = cloak.idx[0].length;
        grid(...a);
        grids.push({ v: [v, cloak.pos.length / 3], t: [t, cloak.idx[0].length] });
      };
      buildCloak(cloak, ctx);
      const at = `${race}/${wear}/Stufe ${detail}`;
      for (const [x, z] of REST) expect(pierce(bs, sleeve, cloak, grids[2], x, z), `${at} ${x}/${z}`).toBeLessThan(0.002);
      for (const [x, z] of GESTURE) expect(pierce(bs, sleeve, cloak, grids[2], x, z), `${at} Geste`).toBeLessThan(0.01);
    }
  });

  it('Über dem Arm folgt der Stoff dem Oberarm, über Brust und Rücken bleibt er am Rumpf', () => {
    const bs = computeBody(defaultAppearance('human', 'm'));
    const y = bs.shoulderY - 0.1 * bs.s;
    expect(drapeSkin(bs, 0, y)).toMatchObject({ b0: B.CHEST, w1: 0 });
    expect(drapeSkin(bs, bs.shoulderX, y)).toMatchObject({ b1: B.L_UARM });
    expect(drapeSkin(bs, -bs.shoulderX, y)).toMatchObject({ b1: B.R_UARM });
    expect(drapeSkin(bs, bs.shoulderX, y).w1).toBeGreaterThan(0.95);
  });
});
