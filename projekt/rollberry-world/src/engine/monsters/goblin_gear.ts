import * as THREE from 'three';
import { skinShape, type SkinData } from '../animals/implicit';
import { G_GLOW, G_MATTE, SURF, hash3, mix, rgb, scaleRGB, skin1, skin2, smoothstep, v3, type MeshBuilder, type RGB, type SkinW } from '../character/meshBuilder';
import type { BodySpec } from '../character/proportions';
import { B } from '../character/rig';
import type { DetailTier } from './detail';
import { setRGB, tuft } from './geom';
import type { GoblinHead } from './goblin_head';
import { onSkull, type HeadSurface } from './head_tools';
import { LimbSet } from './sculpt';

/** Kopfschmuck der Goblins (Version 3.1): struppiger Haarkamm, Knochenkrone des Häuptlings, Gugel der Späher */

const PI = Math.PI;
const SH = skin1(B.HEAD);

/** struppiger Haarkamm von der Stirn bis in den Nacken */
export function buildHair(mb: MeshBuilder, H: GoblinHead, tier: DetailTier): void {
  if (tier === 0) return;
  const fine = tier === 2;
  const n = fine ? 150 : 26;
  for (let q = 0; q < n; q++) {
    const t = (q + 0.5) / n; // 0 Stirn … 1 Nacken
    const h1 = hash3(q, 1, 2) - 0.5, h2 = hash3(q, 2, 3), h3 = hash3(q, 5, 1);
    // Winkel in der Mittelebene: vorn 55° vor dem Scheitel, hinten 105° dahinter
    const a = 0.75 - t * 2.55;
    const wide = 0.5 * (0.35 + 0.65 * Math.sin(Math.min(1, t * 1.2 + 0.12) * PI));
    const off = h1 * wide * (0.9 + 0.5 * h3);
    const d = v3(Math.sin(off), Math.cos(a) * Math.cos(off), Math.sin(a) * Math.cos(off));
    const ph = Math.acos(d.y), th = Math.atan2(d.x, d.z);
    const { p, n: nn } = onSkull(H, th, ph, -0.001);
    const back = v3(off * 0.9 + (h2 - 0.5) * 0.5, 0.35 - 0.75 * t, -1).normalize();
    back.addScaledVector(nn, -back.dot(nn)).normalize();
    const len = (0.026 + 0.03 * h2 + 0.014 * t) * H.k * (fine ? 1 : 1.15);
    const c = mix(rgb('#17120e'), rgb('#2e2219'), h3);
    tuft(mb, p, back, nn, len, (fine ? 0.0062 : 0.017) * H.k, { base: scaleRGB(c, 0.7), tip: mix(c, rgb('#4a3826'), 0.4), skin: SH, lift: 0.55 + 0.35 * h2, surface: SURF.hair, uvTile: 0.02 });
  }
}

// ───────────────────────────── kleiner Tierschädel ─────────────────────────────

const skulls = new Map<number, SkinData>();
/** Schädelchen (Einheit: Länge ≈ 1, Schnauze +Z): Hirnschale, Jochbögen, Schnauze, Augen- und Nasenhöhlen */
function skullSkin(cell: number): SkinData {
  let d = skulls.get(cell);
  if (d) return d;
  const L = new LimbSet(1);
  L.chain([[0, 0.05, -0.16, 0.27], [0, 0.02, 0.02, 0.2]], 0, 'bone', { sx: 1.1, k: 0.12 });
  L.chain([[0, -0.06, 0.12, 0.15], [0, -0.1, 0.42, 0.085]], 0, 'bone', { k: 0.1 });
  L.pair([[0.27, -0.02, -0.08, 0.05], [0.25, -0.06, 0.12, 0.05], [0.12, -0.1, 0.24, 0.05]], 0, 0, 'bone', { k: 0.06 });
  L.cut([[0.17, 0.03, 0.16, 0.085], [0.25, 0.05, 0.22, 0.1]], { k: 0.04, both: true });
  L.cut([[0.03, -0.04, 0.5, 0.035], [0.02, -0.02, 0.42, 0.025]], { k: 0.03, both: true });
  d = skinShape(L.shape(), cell, 0.05);
  skulls.set(cell, d);
  return d;
}

export function buildSkullTrophy(mb: MeshBuilder, at: THREE.Vector3, q: THREE.Quaternion, size: number, skin: SkinW, fine: boolean, bone: RGB): void {
  const d = skullSkin(fine ? 0.072 : 0.12);
  const base = mb.vcount;
  const p = new THREE.Vector3(), n = new THREE.Vector3();
  const prev = mb.surface;
  mb.surface = SURF.bone;
  for (let i = 0; i < d.pos.length / 3; i++) {
    const x = d.pos[i * 3], y = d.pos[i * 3 + 1], z = d.pos[i * 3 + 2];
    p.set(x, y, z).multiplyScalar(size).applyQuaternion(q).add(at);
    n.set(d.nor[i * 3], d.nor[i * 3 + 1], d.nor[i * 3 + 2]).applyQuaternion(q);
    const socket = Math.exp(-((Math.abs(x) - 0.19) ** 2 + (y - 0.035) ** 2 + (z - 0.17) ** 2) / 0.0085) + Math.exp(-((Math.abs(x) - 0.025) ** 2 + (y + 0.03) ** 2 + (z - 0.45) ** 2) / 0.0016);
    const c = mix(mix(bone, rgb('#8a7348'), 0.35 * smoothstep(0.1, -0.15, y)), rgb('#1a120c'), Math.min(0.94, socket * 1.2));
    mb.vertex(p.x, p.y, p.z, n.x, n.y, n.z, c, x * 4, y * 4, skin);
  }
  for (const i of d.idx) mb.idx[G_MATTE].push(base + i);
  // Zahnreihe
  if (fine)
    for (const sx of [-1, 1])
      for (let t = 0; t < 4; t++) {
        const a = v3(sx * (0.095 - t * 0.012), -0.17, 0.2 + t * 0.075);
        const b = a.clone().add(v3(0, -0.07 - (t === 3 ? 0.05 : 0), 0.01));
        mb.sweep([a.multiplyScalar(size).applyQuaternion(q).add(at), b.multiplyScalar(size).applyQuaternion(q).add(at)], [[0.02 * size, 0.024 * size], [0.005 * size, 0.005 * size]], 4, { color: scaleRGB(bone, 0.95), skin, capStart: true });
      }
  mb.surface = prev;
}

// ───────────────────────────── Knochenkrone ─────────────────────────────

/** Lederband mit Nieten, gebogene Hauer, vorn ein Tierschädel mit rotem Stein, hinten Federn */
export function buildCrown(mb: MeshBuilder, H: GoblinHead, tier: DetailTier): void {
  const { k } = H;
  const fine = tier === 2, far = tier === 0;
  const bone = rgb('#d8c9a4');
  const leather = rgb('#3f2b1b');
  // Band: leicht nach hinten geneigter Ring auf dem Schädel
  const ph = (th: number): number => 0.98 + 0.12 * (1 - Math.cos(th)) * 0.5;
  const rn = far ? 10 : fine ? 44 : 20;
  const band: THREE.Vector3[] = [], nor: THREE.Vector3[] = [];
  for (let q = 0; q <= rn; q++) {
    const th = (q / rn) * PI * 2 - PI;
    const s = onSkull(H, th, ph(th), 0.004);
    band.push(s.p);
    nor.push(s.n);
  }
  mb.surface = SURF.leather;
  // Querschnitt: 4 Punkte je Station (außen gewölbt)
  const rowsB = 5;
  mb.grid(rowsB, rn, true, (i, j, o) => {
    const v = (i / (rowsB - 1)) * 2 - 1;
    const p = band[j], n = nor[j];
    const flat = v3(n.x, 0, n.z).normalize();
    return o.copy(p).addScaledVector(flat, (0.0045 * (1 - v * v) + (Math.abs(v) === 1 ? -0.006 : 0)) * k).add(v3(0, -v * 0.0125 * k, 0));
  }, { color: (i, _j, _x, _y, _z, o) => setRGB(o, scaleRGB(leather, i === 2 ? 1.25 : 0.85)), skin: SH, uvTile: 0.03 });
  const spikes = far ? 6 : 13;
  mb.surface = SURF.bone;
  for (let q = 0; q < spikes; q++) {
    const th = ((q + 0.5) / spikes) * PI * 2 - PI;
    const { p, n } = onSkull(H, th, ph(th), 0.0075);
    const flat = v3(n.x, 0, n.z).normalize();
    const front = 0.5 + 0.5 * Math.cos(th);
    const h = (0.046 + 0.034 * front + 0.012 * hash3(q, 3, 1)) * k;
    // Hauer: unten hinter dem Band, erst nach außen, dann nach oben gebogen
    const p0 = p.clone().add(v3(0, -0.006 * k, 0));
    const p1 = p.clone().addScaledVector(flat, 0.014 * k).add(v3(0, h * 0.4, 0));
    const p2 = p.clone().addScaledVector(flat, 0.0125 * k).add(v3(0, h * 0.78, 0));
    const p3 = p.clone().addScaledVector(flat, 0.002 * k).add(v3((hash3(q, 5, 5) - 0.5) * 0.008 * k, h, 0));
    const w = (0.0072 + 0.0025 * front) * k;
    const c = mix(bone, rgb('#a58a58'), 0.35 * hash3(q, 9, 2));
    if (far) mb.sweep([p0, p3], [[w, w], [w * 0.1, w * 0.1]], 3, { color: c, skin: SH, capStart: true });
    else mb.sweep([p0, p1, p2, p3], [[w, w * 0.9], [w * 0.88, w * 0.8], [w * 0.55, w * 0.5], [w * 0.06, w * 0.06]], fine ? 8 : 5, { cols: [mix(c, rgb('#5e4526'), 0.6), mix(c, rgb('#8d6f42'), 0.25), c, mix(c, [1, 1, 1], 0.2)], skin: SH, capStart: true });
    // Lederwicklung um den Fuß
    if (fine) {
      mb.surface = SURF.leather;
      mb.ellipsoid(p.clone().addScaledVector(flat, 0.0035 * k), 0.0105 * k, 0.0052 * k, 0.0075 * k, 4, 8, { color: scaleRGB(leather, 1.5), skin: SH }, new THREE.Quaternion().setFromUnitVectors(v3(0, 0, 1), flat));
      mb.surface = SURF.bone;
    }
  }
  if (far) return;
  // Tierschädel an der Stirn
  const f = onSkull(H, 0, ph(0), 0.013);
  buildSkullTrophy(mb, f.p.clone().add(v3(0, 0.006 * k, 0.002 * k)), new THREE.Quaternion().setFromAxisAngle(v3(1, 0, 0), 0.5), 0.062 * k, SH, fine, bone);
  mb.surface = SURF.eye;
  mb.ellipsoid(f.p.clone().add(v3(0, 0.027 * k, 0.0105 * k)), 0.0065 * k, 0.0078 * k, 0.0045 * k, 4, 8, { group: G_GLOW, color: [0.62, 0.04, 0.03], skin: SH });
  // Federn hinten links
  if (fine)
    for (let q = 0; q < 4; q++) {
      const th = PI - 0.5 + q * 0.3;
      const b = onSkull(H, th, ph(th) - 0.05, 0.006);
      feather(mb, b.p, v3(Math.sin(th) * 0.35, 0.72 - 0.08 * q, -0.55).normalize(), v3(0.25 - 0.15 * q, 0.35, -0.9).normalize(), (0.105 - 0.012 * q) * k, 0.021 * k, q % 2 ? rgb('#5a1a12') : rgb('#1d1a1c'), SH);
    }
}

/** Feder: Kiel und gebogene, zugespitzte Fahne (beidseitig sichtbar) */
export function feather(mb: MeshBuilder, root: THREE.Vector3, dir: THREE.Vector3, nrm: THREE.Vector3, len: number, w: number, c: RGB, skin: SkinW): void {
  const side = new THREE.Vector3().crossVectors(nrm, dir).normalize();
  const N = new THREE.Vector3().crossVectors(dir, side).normalize();
  const rows = 8;
  const prev = mb.surface;
  mb.surface = SURF.hair;
  const pt = (i: number, j: number, o: THREE.Vector3): THREE.Vector3 => {
    const t = i / (rows - 1), v = j - 1;
    const ww = w * 0.5 * Math.sin(Math.min(1, t * 0.95 + 0.08) * PI * 0.86 + 0.25) * (t > 0.96 ? 0.1 : 1);
    return o.copy(root).addScaledVector(dir, len * t).addScaledVector(N, len * 0.22 * t * (1.2 - t) - Math.abs(v) * ww * 0.35).addScaledVector(side, v * ww);
  };
  const color = (i: number, j: number, _x: number, _y: number, _z: number, o: RGB): void => setRGB(o, mix(j === 1 ? scaleRGB(c, 1.6) : c, rgb('#8a7a66'), 0.18 * (i % 2)));
  mb.grid(rows, 3, false, pt, { color, skin, facing: N, uvTile: 0.02 });
  mb.grid(rows, 3, false, pt, { color, skin, facing: N.clone().negate(), uvTile: 0.02 });
  mb.surface = prev;
}

// ───────────────────────────── Gugel (Kapuze mit Schulterkragen) ─────────────────────────────

/** Überwurf vom Hals über die Schultern: gemeinsame Form für Gugel und Kettenkragen */
export interface CowlSpec {
  group: number;
  surface: number;
  uvTile: number;
  /** Halsöffnung: Radius (m) und Höhe je Umfangswinkel (0 = vorn) */
  neckR: number;
  /** Radius der Halsöffnung hinten (m), sonst wie vorn */
  neckBack?: number;
  neckY: (cos: number) => number;
  /** Unterkante: Höhe (m) je Winkel und Zacken je Spalte */
  hemY: (cos: number) => number;
  ragged: (j: number) => number;
  /** Weite an der Unterkante im Verhältnis zu Schulterbreite und Brusttiefe */
  wide: [number, number];
  folds: number;
  color: (fold: number, t: number, last: boolean, x: number, y: number, z: number) => RGB;
  inner: RGB;
  headBound: boolean;
}

export function buildCowl(mb: MeshBuilder, bs: BodySpec, tier: DetailTier, o: CowlSpec): void {
  const s = bs.s;
  const cr = tier === 0 ? 3 : tier === 2 ? 10 : 6, cc = tier === 0 ? 10 : tier === 2 ? 48 : 24;
  const pt = (i: number, j: number, inset: number, out: THREE.Vector3): THREE.Vector3 => {
    const th = (j / cc) * PI * 2, t = i / (cr - 1);
    const sx = Math.sin(th), cz = Math.cos(th);
    const y0 = o.neckY(cz), y1 = o.hemY(cz);
    // oben eng am Hals, dann glockig über die Schultern
    const e = Math.pow(t, 0.72);
    const n = cz < 0 && o.neckBack ? o.neckR + (o.neckBack - o.neckR) * cz * cz : o.neckR;
    const rx = o.neckR + (bs.shoulderW * o.wide[0] - o.neckR) * e;
    const rz = n + ((cz > 0 ? bs.dChestF : bs.dChestB) * o.wide[1] - n) * e;
    let y = y0 + (y1 - y0) * Math.pow(t, 1.5) + 0.024 * s * sx * sx * Math.sin(Math.min(1, t * 1.05) * PI * 0.6);
    const wave = Math.sin(th * o.folds + 0.8) * 0.007 * s * t;
    if (i === cr - 1) y += o.ragged(j % cc) * s;
    return out.set(sx * (rx + wave - inset), y, cz * (rz + wave - inset) - 0.012 * s);
  };
  const skin = (i: number, _j: number, x: number): SkinW => {
    const t = i / (cr - 1);
    if (t < 0.2) return o.headBound ? skin2(B.HEAD, B.NECK, 0.55) : skin2(B.NECK, B.CHEST, 0.7);
    if (t < 0.45) return skin2(B.NECK, B.CHEST, 0.6 + 0.4 * (o.headBound ? 0 : 1));
    return Math.abs(x) > bs.shoulderX * 0.75 ? skin2(B.CHEST, x > 0 ? B.L_SHO : B.R_SHO, 0.45) : skin1(B.CHEST);
  };
  mb.surface = o.surface;
  mb.grid(cr, cc, true, (i, j, out) => pt(i, j, 0, out), {
    group: o.group, uvTile: o.uvTile, skin, jitter: 0.04,
    color: (i, j, x, y, z, out) => setRGB(out, o.color(0.5 + 0.5 * Math.sin((j / cc) * PI * 2 * o.folds + 0.8), i / (cr - 1), i === cr - 1, x, y, z)),
  });
  if (tier > 0) mb.grid(cr, cc, true, (i, j, out) => pt(i, j, 0.006 * s, out), { group: o.group, color: o.inner, skin, orient: -1 });
}

export interface HoodStyle {
  group: number;
  cloth: RGB;
  worn: RGB;
  hem: RGB;
  /** ausgefranster statt gezackter Saum */
  ragged: boolean;
  stitches: boolean;
  /** Spannweite der Kapuze um das Gesicht (Bogenmaß ab Scheitel) */
  span: number;
  /** wie weit der Rand über das Gesicht reicht (Bogenmaß) */
  forward: number;
  /** Nacken: Höhe unter Kopfmitte und Weite (Kopfmaß) */
  nape: [number, number];
}
export const HOOD_SCOUT: HoodStyle = { group: G_MATTE, cloth: rgb('#39452a'), worn: rgb('#5c5a38'), hem: rgb('#2a3120'), ragged: false, stitches: true, span: 2.35, forward: 0, nape: [0.049, 0.06] };

/** Kapuze rund um das Gesicht, Zipfel hinten, Schulterkragen (Goblinohren stehen durch Schlitze heraus) */
export function buildHood(mb: MeshBuilder, bs: BodySpec, H: HeadSurface, tier: DetailTier, st: HoodStyle = HOOD_SCOUT): void {
  const { k, c } = H;
  const s = bs.s;
  const fine = tier === 2, far = tier === 0;
  const { cloth, worn, hem, group, span } = st;
  // j läuft vom rechten Kiefer über den Scheitel zum linken, i vom Gesichtsrand zum Hinterkopf
  const rows = far ? 5 : fine ? 15 : 8, cols = far ? 9 : fine ? 33 : 17;
  const pad = 0.0135;
  const point = (i: number, j: number, inset: number, o: THREE.Vector3): THREE.Vector3 => {
    const a = ((j / (cols - 1)) * 2 - 1) * span; // 0 = oben
    const t = i / (rows - 1);
    // Öffnung: oben knapp über der Stirn, seitlich vor den Ohren
    const open = 1.0 - st.forward * (0.75 + 0.25 * Math.cos(a)) - 0.12 * Math.cos(a) + 0.12 * Math.abs(Math.sin(a));
    const pol = open + (PI - open) * t;
    const d = v3(Math.sin(pol) * Math.sin(a), Math.sin(pol) * Math.cos(a), Math.cos(pol));
    const low = smoothstep(1.55, 2.35, Math.abs(a));
    const ph = Math.acos(d.y), th = Math.atan2(d.x, d.z);
    const calm = 1 - smoothstep(0.55, 0.92, t);
    const lift = pad + 0.004 * Math.sin(a * 5 + t * 4) * smoothstep(0.1, 0.4, t) * calm + (0.006 + 0.02 * st.forward) * smoothstep(0.25, 0, t) - inset;
    o.copy(onSkull(H, th, ph, lift).p);
    // Zipfel am Hinterkopf
    const tip = Math.exp(-Math.pow((1 - t) / 0.2, 2));
    o.z -= tip * 0.034 * k;
    o.y -= tip * 0.012 * k;
    // unten laufen die Seiten zum Hals hin aus
    o.y -= low * (0.012 + 0.045 * st.forward * 3 * (1 - t)) * k * (1 - smoothstep(0.8, 1, t));
    return o;
  };
  mb.surface = SURF.cloth;
  const shade = (t: number, a: number): RGB => {
    const fold = 0.5 + 0.5 * Math.sin(a * 5 + t * 4) * (1 - smoothstep(0.55, 0.92, t));
    return scaleRGB(mix(cloth, worn, 0.35 * smoothstep(0.55, 1, fold)), 0.78 + 0.3 * fold);
  };
  mb.grid(rows, cols, false, (i, j, o) => point(i, j, 0, o), {
    group, uvTile: 0.03, skin: SH,
    color: (i, j, _x, _y, _z, o) => setRGB(o, i === 0 ? hem : shade(i / (rows - 1), ((j / (cols - 1)) * 2 - 1) * span)),
    jitter: 0.04,
  });
  if (!far) mb.grid(Math.min(rows, fine ? 6 : 4), cols, false, (i, j, o) => point(i, j, 0.006, o), { group, color: scaleRGB(cloth, 0.38), skin: SH, orient: -1 });
  // wulstiger Saum um das Gesicht
  if (!far) {
    const edge: THREE.Vector3[] = [];
    for (let j = 0; j < cols; j++) edge.push(point(0, j, 0.002, new THREE.Vector3()));
    mb.sweep(edge, [[0.0058 * k, 0.0052 * k]], fine ? 7 : 4, { group, color: scaleRGB(hem, 1.15), skin: SH, capStart: true, capEnd: true, uvTile: 0.02 });
  }
  buildCowl(mb, bs, tier, {
    group, surface: SURF.cloth, uvTile: 0.03, neckR: 0.06 * k, neckBack: st.nape[1] * k, wide: [1.03, 1.4], folds: 9, inner: scaleRGB(cloth, 0.35), headBound: true,
    neckY: (cz) => c.y - (0.083 - (0.083 - st.nape[0]) * smoothstep(0.1, -0.7, cz)) * k,
    hemY: () => bs.shoulderY - (st.ragged ? 0.075 : 0.052) * s,
    ragged: st.ragged ? (j) => (hash3(j, 4, 2) - 0.45) * 0.085 : (j) => (j % 4 < 2 ? -0.02 : 0),
    color: (f, t, last) => (last ? hem : scaleRGB(mix(cloth, worn, 0.4 * f * t), 0.72 + 0.34 * f)),
  });
  if (!fine || !st.stitches) return;
  // Naht über den Scheitel und Feder an der Seite
  mb.surface = SURF.leather;
  const mid = (cols - 1) / 2;
  for (let q = 1; q < rows - 2; q++) {
    const p = point(q, mid, -0.0006, new THREE.Vector3()), p2 = point(q + 0.45, mid, -0.0006, new THREE.Vector3());
    mb.sweep([p, p2], [[0.0016 * k, 0.0012 * k]], 3, { group, color: rgb('#b7a67c'), skin: SH });
  }
  const fb = point(3, mid + 6, -0.002, new THREE.Vector3());
  feather(mb, fb, v3(0.25, 0.5, -0.85).normalize(), v3(0.9, 0.3, 0.1).normalize(), 0.095 * k, 0.02 * k, rgb('#6d5c42'), SH);
}
