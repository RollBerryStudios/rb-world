import * as THREE from 'three';
import type { Appearance } from '../../data/types';
import { defaultAppearance } from '../../data/races';
import { G_GLOW, G_METAL, MeshBuilder, rgb, skin1, v3 } from '../character/meshBuilder';
import { computeBody, type BodySpec } from '../character/proportions';
import { buildMainItem, buildOffItem } from '../character/props';
import { buildHead } from '../character/head';

/**
 * Teile aus der Figurenwerkstatt für die Welt (Version 3.2): Waffen, Schilde und Laternen sehen im Ständer und auf
 * dem Boden genauso aus wie in der Hand einer Figur; Statuen bekommen einen modellierten Kopf.
 */

export interface ArmsGeo {
  metal: THREE.BufferGeometry | null;
  matte: THREE.BufferGeometry | null;
  glow: THREE.BufferGeometry | null;
}

let human: BodySpec | null = null;
const humanBody = (): BodySpec => (human ??= computeBody(defaultAppearance('human')));

/** Dreiecke einer Materialgruppe als eigene, schlanke Geometrie (Lage, Normale, Farbe) */
function extract(mb: MeshBuilder, groups: number[], recolor?: (c: THREE.Color) => void): THREE.BufferGeometry | null {
  const idx = groups.flatMap((g) => mb.idx[g]);
  if (!idx.length) return null;
  const map = new Map<number, number>();
  const pos: number[] = [], nor: number[] = [], col: number[] = [], out: number[] = [];
  const c = new THREE.Color();
  for (const i of idx) {
    let j = map.get(i);
    if (j === undefined) {
      j = pos.length / 3;
      map.set(i, j);
      pos.push(mb.pos[i * 3], mb.pos[i * 3 + 1], mb.pos[i * 3 + 2]);
      nor.push(mb.nrm[i * 3], mb.nrm[i * 3 + 1], mb.nrm[i * 3 + 2]);
      c.setRGB(mb.col[i * 3], mb.col[i * 3 + 1], mb.col[i * 3 + 2]);
      recolor?.(c);
      col.push(c.r, c.g, c.b);
    }
    out.push(j);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(out);
  return g;
}

const armsCache = new Map<string, ArmsGeo>();

/** Nebenhand-Gegenstände (sonst Haupthand) */
const OFFHAND = new Set(['shield_round', 'shield_heater', 'lantern', 'torch', 'book']);

/**
 * Waffe, Schild oder Werkzeug wie in der Hand einer Figur: Ursprung = Griff, Klinge nach +Y, Schneide entlang Z;
 * Schilde zeigen nach +X. `detail` wie bei Figuren (1 = Mittel, 2 = Fein).
 */
export function armsGeo(kind: string, c1: string, c2: string, c3: string, detail: 1 | 2 = 1): ArmsGeo {
  const key = `${kind}|${c1}|${c2}|${c3}|${detail}`;
  let a = armsCache.get(key);
  if (!a) {
    const mb = new MeshBuilder();
    mb.detail = detail;
    const it = { id: `welt_${kind}`, kind, c1: rgb(c1), c2: rgb(c2), c3: rgb(c3), length: 1 };
    const o = v3(0, 0, 0), sk = skin1(0);
    if (OFFHAND.has(kind)) buildOffItem(mb, it, humanBody(), o, sk, sk, 0);
    else buildMainItem(mb, it, humanBody(), o, sk);
    a = { metal: extract(mb, [G_METAL]), matte: extract(mb, [0, 3]), glow: extract(mb, [G_GLOW]) };
    armsCache.set(key, a);
  }
  return a;
}

const headCache = new Map<string, { geo: THREE.BufferGeometry; y: number; h: number }>();

/**
 * Steinerner Kopf (Haar und Bart eingeschlossen) in Lebensgröße; `y` = Höhe des Halsansatzes in der Geometrie,
 * `h` = Kopfhöhe. Farben werden auf Steintöne umgerechnet, Haar und Brauen etwas dunkler.
 */
export function stoneHead(look: Partial<Appearance> & { race: Appearance['race'] }, stone: string): { geo: THREE.BufferGeometry; y: number; h: number } {
  const key = `${JSON.stringify(look)}|${stone}`;
  let r = headCache.get(key);
  if (!r) {
    const bs = computeBody({ ...defaultAppearance(look.race, look.bodyType ?? 'f'), ...look });
    const mb = new MeshBuilder();
    mb.detail = 1;
    buildHead(mb, bs, null);
    const S = new THREE.Color(stone);
    const geo = extract(mb, [0, 1, 2, 3], (c) => {
      const l = 0.3 * c.r + 0.6 * c.g + 0.1 * c.b;
      c.copy(S).multiplyScalar(0.84 + 0.2 * Math.min(1, l * 1.6));
    })!;
    geo.computeBoundingBox();
    const b = geo.boundingBox!;
    r = { geo, y: b.min.y, h: b.max.y - b.min.y };
    headCache.set(key, r);
  }
  return r;
}
