import * as THREE from 'three';
import type { MaterialLibrary } from './materials';
import { GEO, Kit, b2mats, lp, rockGeo, shade, WOOD, type B2Mats } from './b2_kit';

/**
 * Gemeinsame Bauteile der D&D-Orte (Stollen, Lager, Bau): Lore, Fackel, Geröll, Knochen, Schlaffelle,
 * Spinnweben, Standarten, Totems, Gleise. Alles wird über ein Kit in eine GeometrySink gelegt
 * (statisch, pro Material zusammengeführt). Konvention wie bei den übrigen Buildern: lokales +Z = vorne.
 */

export interface PartEnv {
  mats: MaterialLibrary;
  b2: B2Mats;
  /** Holz mit Vertex-Farben */
  W: THREE.Material;
  /** einfarbig mit Vertex-Farben */
  VC: THREE.Material;
}

export function partEnv(mats: MaterialLibrary): PartEnv {
  return { mats, b2: b2mats(mats), W: mats.vertexColorWood, VC: mats.vertexColor };
}

const IRON = '#3a3836';
const BONE = '#d8ccb0';

/**
 * Grubenlore (Hunt): Holzkasten mit Eisenbändern auf vier kleinen Rädern, lange Achse lokal Z.
 * variant 0 = leer, 1 = umgestürzt (auf der Seite, Erz verstreut), 2 = mit Erz beladen.
 */
export function mineCart(k: Kit, e: PartEnv, variant: number, rnd: () => number): void {
  const L = 1.25;
  const Wd = 0.82;
  const H = 0.55;
  const y0 = 0.28;
  const tipped = variant === 1;
  const kk = tipped ? k.at(0.15, Wd / 2 + 0.02, 0, 0, 1, 0, Math.PI / 2 - 0.12).at(0, -Wd / 2, 0) : k;
  const wood = '#7a5a3c';
  // Kasten (leicht nach oben ausgestellt)
  kk.boxB(e.W, Wd - 0.08, 0.06, L - 0.08, 0, y0, 0, { color: shade(wood, 0.85) });
  for (const sx of [-1, 1]) kk.boxB(e.W, 0.05, H, L, sx * (Wd / 2 - 0.025), y0, 0, { color: wood, rz: sx * -0.06 });
  for (const sz of [-1, 1]) kk.boxB(e.W, Wd, H, 0.05, 0, y0, sz * (L / 2 - 0.025), { color: shade(wood, 0.92), rx: sz * 0.06 });
  // Eisenbänder und Ecken
  for (const z of [-0.42, 0.42]) {
    for (const sx of [-1, 1]) kk.boxB(e.b2.metal, 0.012, H + 0.01, 0.07, sx * (Wd / 2 + 0.003), y0, z, { color: IRON, rz: sx * -0.06 });
  }
  kk.boxB(e.b2.metal, Wd + 0.03, 0.04, L + 0.03, 0, y0 + H - 0.04, 0, { color: IRON });
  // LOOK: Nieten auf den Eisenbändern (Feinteile)
  const rk = kk.withDetail('fine');
  for (const z of [-0.42, 0.42]) for (const sx of [-1, 1]) for (const yy of [0.12, 0.3, 0.46]) rk.sphere(e.b2.metal, 0.014, 0.014, 0.008, sx * (Wd / 2 + 0.014 + yy * 0.06), y0 + yy, z, { color: '#5a5650', cast: false, w: 5, h: 3 });
  // Fahrgestell, Achsen, Räder
  kk.boxB(e.W, 0.12, 0.1, L - 0.1, -0.22, y0 - 0.1, 0, { color: WOOD.dark });
  kk.boxB(e.W, 0.12, 0.1, L - 0.1, 0.22, y0 - 0.1, 0, { color: WOOD.dark });
  for (const z of [-0.38, 0.38]) {
    kk.cyl(e.b2.metal, 0.03, Wd + 0.1, 0, 0.18, z, { rz: Math.PI / 2, seg: 6, color: IRON });
    for (const sx of [-1, 1]) {
      const missing = tipped && sx > 0 && z > 0;
      if (missing) continue;
      kk.cyl(e.b2.metal, 0.18, 0.06, sx * (Wd / 2 + 0.04), 0.18, z, { rz: Math.PI / 2, seg: 12, color: '#4a4846' });
      kk.cyl(e.b2.metal, 0.07, 0.08, sx * (Wd / 2 + 0.05), 0.18, z, { rz: Math.PI / 2, seg: 8, color: IRON });
    }
  }
  // Griff/Kupplung
  kk.boxB(e.b2.metal, 0.08, 0.06, 0.2, 0, y0 + 0.05, L / 2 + 0.08, { color: IRON });
  kk.part(GEO.torus(0.2, 4, 10), e.b2.metal, 0, y0 + 0.08, L / 2 + 0.2, 0.06, 0.06, 0.06, { rx: Math.PI / 2, color: IRON });
  if (variant === 2) {
    // Erzladung (graue Brocken mit Silberadern)
    for (let i = 0; i < 9; i++) {
      const x = (rnd() - 0.5) * (Wd - 0.25);
      const z = (rnd() - 0.5) * (L - 0.3);
      const s = 0.12 + rnd() * 0.1;
      kk.geo(rockGeo(900 + i, 0, 0.35), e.b2.rockVC, x, y0 + H - 0.08 + rnd() * 0.08, z, s * 1.3, s, s * 1.2, { color: i % 3 === 0 ? '#c8ccd0' : shade('#7a7570', 0.85 + rnd() * 0.3) });
    }
    kk.boxB(e.b2.rockVC, Wd - 0.12, 0.02, L - 0.12, 0, y0 + H - 0.14, 0, { color: '#5a5650' });
  }
  if (tipped) {
    // verschüttetes Erz und Geröll vor der Öffnung
    for (let i = 0; i < 10; i++) {
      const a = -0.6 + rnd() * 1.2;
      const d = 0.6 + rnd() * 0.9;
      const s = 0.08 + rnd() * 0.1;
      k.geo(rockGeo(920 + i, 0, 0.35), e.b2.rockVC, -Math.cos(a) * d * 0.6 - 0.5, s * 0.5, Math.sin(a) * d, s * 1.2, s * 0.8, s, { color: i % 4 === 0 ? '#c0c4c8' : shade('#7a7570', 0.8 + rnd() * 0.3) });
    }
  }
}

/** Wandfackel mit Eisenhalter. Rahmen: Wand bei lokal z = 0, Raum in +Z. Rückgabe: Flammenpunkt (lokal) */
export function wallTorch(k: Kit, e: PartEnv): THREE.Vector3 {
  const M = e.b2.metal;
  k.boxB(M, 0.12, 0.2, 0.03, 0, 1.5, 0.015, { color: IRON });
  k.rod(M, 0, 1.6, 0.02, 0, 1.68, 0.2, 0.025, { color: IRON });
  k.part(GEO.torus(0.25, 4, 10), M, 0, 1.68, 0.22, 0.06, 0.06, 0.06, { rx: Math.PI / 2, color: IRON });
  k.rod(e.W, 0, 1.45, 0.25, 0, 1.92, 0.19, 0.032, { seg: 6, color: '#5a3e26' });
  k.cyl(e.b2.fabricVC, 0.045, 0.12, 0, 1.92, 0.19, { seg: 6, color: '#3a2a1a', rx: -0.12 });
  k.part(GEO.hemi(8, 3), e.b2.ember('#ff8a3a', 2.4), 0, 1.97, 0.19, 0.04, 0.03, 0.04, {});
  return new THREE.Vector3(0, 1.98, 0.19);
}

/** Niedriger Geröllhaufen (begehbar, ohne Kollider) – Mittelpunkt im Rahmen-Ursprung */
export function rubbleCluster(k: Kit, e: PartEnv, rnd: () => number, n: number, spread: number, color = '#7d776e', maxSize = 0.28): void {
  for (let i = 0; i < n; i++) {
    const a = rnd() * Math.PI * 2;
    const d = Math.sqrt(rnd()) * spread;
    const s = (0.06 + rnd() * rnd() * maxSize) * (1 - (d / (spread + 0.01)) * 0.4);
    k.geo(rockGeo(950 + (i % 11), 0, 0.32), e.b2.rockVC, Math.cos(a) * d, s * 0.35, Math.sin(a) * d, s * 1.3, s * 0.75, s, { color: shade(color, 0.8 + rnd() * 0.35), ry: rnd() * 6 });
  }
}

/** Verstreute kleine Knochen und ein Schädel */
export function bonesScatter(k: Kit, e: PartEnv, rnd: () => number, n: number, spread: number, skull = true): void {
  for (let i = 0; i < n; i++) {
    const a = rnd() * Math.PI * 2;
    const d = rnd() * spread;
    const kk = k.at(Math.cos(a) * d, 0.02, Math.sin(a) * d, rnd() * 6);
    const len = 0.14 + rnd() * 0.24;
    kk.cyl(e.VC, 0.016, len, 0, 0, 0, { rz: Math.PI / 2, seg: 5, color: shade(BONE, 0.85 + rnd() * 0.2) });
    for (const sx of [-1, 1]) kk.sphere(e.VC, 0.028, 0.024, 0.028, (sx * len) / 2, 0.004, 0, { color: BONE, w: 6, h: 4 });
  }
  if (skull) {
    const sk = k.at((rnd() - 0.5) * spread, 0, (rnd() - 0.5) * spread, rnd() * 6, 0.85 + rnd() * 0.3);
    sk.sphere(e.VC, 0.1, 0.085, 0.12, 0, 0.085, 0, { color: BONE });
    sk.sphere(e.VC, 0.065, 0.045, 0.06, 0, 0.035, 0.08, { color: shade(BONE, 0.93) });
    for (const sx of [-1, 1]) sk.sphere(e.b2.void, 0.024, 0.024, 0.014, sx * 0.04, 0.095, 0.1, {});
  }
}

/** Schlaflager aus Fellen und Stroh (flach, ohne Kollider). variant: Fellfarbe */
export function sleepingFur(k: Kit, e: PartEnv, rnd: () => number, variant: number): void {
  const furs = ['#6a5a48', '#4e4640', '#7a6650', '#3e3a36'];
  k.part(GEO.hemi(10, 3), e.b2.strawVC, 0, 0, 0, 0.95, 0.06, 0.7, { color: '#b8a070', uvScale: 1.2 });
  const c = furs[variant % furs.length];
  k.part(GEO.sphere(10, 5), e.b2.fabricVC, 0.05, 0.05, 0, 0.8, 0.07, 0.55, { color: c, ry: rnd() * 0.5 });
  k.part(GEO.sphere(8, 4), e.b2.fabricVC, -0.45, 0.07, 0.25, 0.32, 0.08, 0.22, { color: shade(c, 1.15), ry: 0.6 });
  // eingerollte Decke als Kopfkissen
  k.cyl(e.b2.fabricVC, 0.1, 0.55, 0.55, 0.1, 0, { rx: Math.PI / 2, seg: 8, color: shade(c, 0.8) });
}

/** Spinnennetz als Dreieck (Weltpunkte im Kit-Rahmen) */
export function webTriangle(k: Kit, e: PartEnv, a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3): void {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 1, 1, 1, 0, 0], 2));
  g.computeVertexNormals();
  k.geo(g, e.b2.cobweb, 0, 0, 0, 1, 1, 1, { uv: 'keep', cast: false });
}

/** Spinnenkokon (eingesponnenes Opfer), liegend oder hängend */
export function webCocoon(k: Kit, e: PartEnv, rnd: () => number, hanging: boolean, ceiling = 3.2): void {
  const kk = hanging ? k.at(0, 0.9, 0, rnd() * 3, 1, 0.1, 0) : k.at(0, 0.18, 0, rnd() * 3, 1, Math.PI / 2, 0);
  kk.geo(GEO.lathe('cocoon', lp(0, -0.55, 0.12, -0.45, 0.2, -0.2, 0.22, 0.1, 0.17, 0.4, 0.08, 0.55, 0, 0.62), 10), e.b2.fabricVC, 0, 0, 0, 1, 1, 1, { color: '#d8d4c8' });
  for (let i = 0; i < 5; i++) kk.part(GEO.torus(0.04, 3, 10), e.b2.fabricVC, 0, -0.4 + i * 0.22, 0, 0.2 - Math.abs(i - 2) * 0.03, 0.2 - Math.abs(i - 2) * 0.03, 0.2, { rx: Math.PI / 2 + (rnd() - 0.5) * 0.4, color: '#e8e4d8' });
  if (hanging) k.rod(e.VC, 0, 1.55, 0, 0, ceiling + 0.2, 0, 0.01, { seg: 3, color: '#e0dcd0' });
}

/** Goblin-Standarte: krummer Pfahl mit zerfetztem Fellbanner und rotem Zahnsymbol */
export function goblinBanner(k: Kit, e: PartEnv, rnd: () => number, variant: number): void {
  k.rod(e.W, 0, 0, 0, 0.06, 2.6, 0.02, 0.06, { seg: 6, color: '#5a4630' });
  k.rod(e.W, -0.45, 2.3, 0.04, 0.5, 2.38, 0.04, 0.035, { seg: 5, color: '#5a4630' });
  const cloth = variant ? '#5a3a2a' : '#4a3e34';
  const n = 5;
  for (let i = 0; i < n; i++) {
    const x = -0.4 + (i + 0.5) * (0.85 / n);
    const len = 1.0 + rnd() * 0.35 - (i === 2 ? 0 : 0.1);
    k.box(e.b2.fabricVC, 0.85 / n + 0.005, len, 0.015, x, 2.32 - len / 2, 0.05 + (i % 2) * 0.008, { color: shade(cloth, 0.9 + rnd() * 0.2), rz: (rnd() - 0.5) * 0.05 });
  }
  // Zahnsymbol (rote Farbe)
  k.box(e.VC, 0.42, 0.06, 0.005, 0, 1.95, 0.07, { color: '#8a1e14' });
  for (let i = 0; i < 4; i++) k.cone(e.VC, 0.04, 0.12, -0.15 + i * 0.1, 1.88, 0.07, { seg: 3, rx: Math.PI, color: '#d8ccb0' });
  // Schädel oben auf dem Pfahl
  k.sphere(e.VC, 0.1, 0.09, 0.11, 0.06, 2.72, 0.02, { color: BONE });
  for (const sx of [-1, 1]) k.sphere(e.b2.void, 0.022, 0.022, 0.012, 0.06 + sx * 0.04, 2.74, 0.12, {});
}

/** Totem aus Pfahl, Schädeln, Federn und Knochenschnüren */
export function skullTotem(k: Kit, e: PartEnv, rnd: () => number, height = 2.1): void {
  k.rod(e.W, 0, -0.1, 0, 0.04, height, 0, 0.07, { seg: 7, color: '#4e3e2c' });
  for (let i = 0; i < 3; i++) {
    const y = height - 0.25 - i * 0.42;
    const s = 0.9 - i * 0.1;
    const kk = k.at(0.02, y, 0.07, (rnd() - 0.5) * 0.5, s);
    kk.sphere(e.VC, 0.1, 0.09, 0.11, 0, 0, 0, { color: shade(BONE, 0.95 - i * 0.06) });
    kk.sphere(e.VC, 0.06, 0.04, 0.05, 0, -0.06, 0.07, { color: shade(BONE, 0.9) });
    for (const sx of [-1, 1]) kk.sphere(e.b2.void, 0.022, 0.022, 0.012, sx * 0.04, 0.01, 0.1, {});
  }
  // Federn und Knochenschnur
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + rnd();
    k.box(e.b2.fabricVC, 0.03, 0.26, 0.008, Math.cos(a) * 0.08, height - 0.05, Math.sin(a) * 0.08, { color: i % 2 ? '#2a2420' : '#8a2a1a', rz: Math.cos(a) * 0.6, rx: Math.sin(a) * 0.6 });
  }
  for (let i = 0; i < 6; i++) k.cyl(e.VC, 0.012, 0.09, 0.12, height - 0.75 - i * 0.08, 0.02, { seg: 4, color: BONE, rz: 0.3 });
}

/**
 * Gleis entlang einer Punktfolge (lokale Koordinaten des Kits, y = Bodenhöhe je Punkt).
 * Schwellen alle `sleeperGap` Meter, zwei Schienen im Abstand `gauge`.
 */
export function railTrack(k: Kit, e: PartEnv, pts: THREE.Vector3[], rnd: () => number, opts: { gauge?: number; sleeperGap?: number; broken?: number } = {}): void {
  if (pts.length < 2) return;
  const gauge = opts.gauge ?? 0.76;
  const gap = opts.sleeperGap ?? 0.62;
  const up = new THREE.Vector3(0, 1, 0);
  const side = new THREE.Vector3();
  const dir = new THREE.Vector3();
  let carry = gap * 0.5;
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    dir.subVectors(b, a);
    const len = dir.length();
    if (len < 1e-4) continue;
    dir.divideScalar(len);
    side.crossVectors(up, dir).normalize();
    // Schienen (zwei Profile)
    for (const s of [-1, 1]) {
      if (opts.broken && rnd() < opts.broken) continue;
      const o = side.clone().multiplyScalar((s * gauge) / 2);
      k.rod(e.b2.metal, a.x + o.x, a.y + 0.1, a.z + o.z, b.x + o.x, b.y + 0.1, b.z + o.z, 0.05, { d: 0.07, color: '#5a5450' });
      // LOOK: Schienenkopf blank gefahren, Fuß breiter (Detailstufe)
      k.rod(e.b2.metal, a.x + o.x, a.y + 0.137, a.z + o.z, b.x + o.x, b.y + 0.137, b.z + o.z, 0.012, { d: 0.062, color: '#a4a29e', detail: 'detail', cast: false });
      k.rod(e.b2.metal, a.x + o.x, a.y + 0.075, a.z + o.z, b.x + o.x, b.y + 0.075, b.z + o.z, 0.012, { d: 0.11, color: '#4a4440', detail: 'detail', cast: false });
    }
    // Schwellen
    const yaw = Math.atan2(dir.x, dir.z);
    for (let t = carry; t < len; t += gap) {
      const p = a.clone().addScaledVector(dir, t);
      p.y = a.y + (b.y - a.y) * (t / len);
      const ry = yaw + (rnd() - 0.5) * 0.06;
      k.boxB(e.W, gauge + 0.36, 0.07, 0.16, p.x, p.y + 0.0, p.z, { color: shade('#5a4632', 0.85 + rnd() * 0.3), ry });
      carry = t + gap - len;
    }
    if (carry < 0) carry = 0;
  }
}

/** Knochenhaufen (größer, mit Rippen, Schädeln und Fellresten) */
export function bonePile(k: Kit, e: PartEnv, rnd: () => number, scale = 1): void {
  const kk = k.at(0, 0, 0, 0, scale);
  kk.part(GEO.hemi(10, 3), e.b2.rockVC, 0, -0.02, 0, 0.55, 0.06, 0.45, { color: '#5a5040' });
  bonesScatter(kk, e, rnd, 12, 0.5, true);
  for (let i = 0; i < 3; i++) kk.part(GEO.torus(0.05, 3, 10, Math.PI), e.VC, -0.2 + i * 0.08, 0.05, 0.15, 0.14, 0.14, 0.14, { rx: Math.PI / 2, rz: 0.3 + i * 0.1, color: BONE });
  // Rippenbogen eines größeren Tieres
  for (let i = 0; i < 4; i++) kk.part(GEO.torus(0.04, 3, 12, Math.PI * 0.9), e.VC, 0.25, 0.02, -0.1 + i * 0.09, 0.22, 0.2, 0.22, { ry: Math.PI / 2, color: shade(BONE, 0.92) });
  kk.sphere(e.b2.fabricVC, 0.12, 0.03, 0.09, -0.3, 0.02, -0.2, { color: '#6a5e50' });
}

/** Pfotenabdruck (Ballen + vier Zehen), dunkle Erde; (x, y, z) im Kit-Rahmen */
export function pawPrint(k: Kit, e: PartEnv, x: number, y: number, z: number, yaw: number, s: number): void {
  const kk = k.at(x, y + 0.025, z, yaw, s);
  const c = '#3e3226';
  kk.part(GEO.circle(8), e.VC, 0, 0, 0, 0.055, 0.045, 1, { rx: -Math.PI / 2, color: c, cast: false });
  for (const [dx, dz] of [[-0.05, 0.06], [-0.018, 0.085], [0.018, 0.085], [0.05, 0.06]]) {
    kk.part(GEO.circle(6), e.VC, dx, 0.001, dz, 0.018, 0.022, 1, { rx: -Math.PI / 2, color: c, cast: false });
  }
}
