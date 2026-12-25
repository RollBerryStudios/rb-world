import * as THREE from 'three';
import type { MaterialLibrary } from './materials';
import { GEO, Kit, b2mats, rockGeo, shade, type B2Mats } from './b2_kit';
import { bedrollGeo, chainGeo, cocoonGeo, crudeStakeGeo, featherGeo, goblinClothGeo, hideGeo, hornGeo, lashingGeo, ribCageGeo, skullAt } from './dungeon_parts';
import { boneGeo, rgb, tubeGeo, turnedGeo } from './goods';
import { poleGeo, strawLitterGeo } from './outdoor_parts';
import { sweepGeo } from './rock_parts';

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

const IRON = '#3f3b38';
const KC = { keepColors: true } as const;

/** Gusseisernes Laufrad (Radius 0,18, Achse X): Spurkranz innen, Lauffläche, durchbrochene Scheibe, Nabe */
function cartWheel(k: Kit, e: PartEnv, x: number, y: number, z: number, s: number): void {
  const M = e.b2.metal, q = k.at(x, y, z, s > 0 ? -Math.PI / 2 : Math.PI / 2);
  q.geo(turnedGeo([[0.13, 0], [0.165, 0], [0.165, 0], [0.165, 0.045], [0.165, 0.045], [0.2, 0.048], [0.2, 0.062], [0.13, 0.062]], 22, '#55514d', 1), M, 0, 0, 0, 1, 1, 1, { ...KC, rx: -Math.PI / 2 });
  q.cyl(M, 0.14, 0.022, 0, 0, -0.03, { rx: Math.PI / 2, seg: 18, color: '#3b3835' });
  for (let i = 0; i < 5; i++) q.box(M, 0.034, 0.26, 0.03, 0, 0, -0.036, { rz: (i / 5) * Math.PI, color: '#4a4642', cast: false });
  q.geo(turnedGeo([[0.055, 0], [0.055, 0.03], [0.04, 0.045], [0.02, 0.05], [0, 0.05]], 12, '#6a645e', 1), M, 0, 0, -0.04, 1, 1, 1, { ...KC, rx: -Math.PI / 2 + Math.PI });
}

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
  const M = e.b2.metal, fk = kk.withDetail('fine'), fl = 0.06;
  // Kasten (leicht nach oben ausgestellt): einzelne Bohlen, Boden aus Querbrettern
  for (let i = 0; i < 5; i++) kk.boxB(e.W, Wd - 0.08, 0.05, (L - 0.08) / 5 - 0.008, 0, y0, -L / 2 + 0.04 + ((i + 0.5) * (L - 0.08)) / 5, { color: shade(wood, 0.7 + (i % 3) * 0.07) });
  for (let r = 0; r < 3; r++) {
    const h = H / 3, y = y0 + r * h, o = (r + 0.5) * h * fl, tone = (n: number): string => shade(wood, 0.82 + ((r * 5 + n * 3) % 4) * 0.09);
    for (const sx of [-1, 1]) kk.boxB(e.W, 0.045, h - 0.008, L - 0.01 + (r === 1 ? 0.02 : 0), sx * (Wd / 2 - 0.03 + o), y, 0, { color: tone(sx + 1), rz: sx * -fl });
    for (const sz of [-1, 1]) kk.boxB(e.W, Wd - 0.06 + 2 * o, h - 0.008, 0.045, 0, y, sz * (L / 2 - 0.03 + o), { color: tone(sz + 2), rx: sz * fl });
  }
  // Winkeleisen an den Ecken, Spannbänder unter dem Boden durch, Randeisen
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    kk.boxB(M, 0.012, H + 0.01, 0.09, sx * (Wd / 2 + 0.014), y0, sz * (L / 2 - 0.04), { color: IRON, rz: sx * -fl });
    kk.boxB(M, 0.09, H + 0.01, 0.012, sx * (Wd / 2 - 0.045), y0, sz * (L / 2 + 0.014), { color: IRON, rx: sz * fl });
    for (const yy of [0.08, 0.27, 0.45]) fk.sphere(M, 0.014, 0.014, 0.008, sx * (Wd / 2 - 0.045), y0 + yy, sz * (L / 2 + 0.01 + yy * fl), { color: '#6b655e', cast: false, w: 6, h: 4 });
  }
  for (const z of [-0.2, 0.2]) {
    for (const sx of [-1, 1]) {
      kk.boxB(M, 0.012, H + 0.01, 0.06, sx * (Wd / 2 + 0.014), y0, z, { color: IRON, rz: sx * -fl });
      for (const yy of [0.08, 0.27, 0.45]) fk.sphere(M, 0.008, 0.014, 0.014, sx * (Wd / 2 + 0.018 + yy * fl), y0 + yy, z, { color: '#6b655e', cast: false, w: 6, h: 4 });
    }
    kk.boxB(M, Wd, 0.012, 0.06, 0, y0 - 0.012, z, { color: IRON });
  }
  const rim = Wd / 2 + H * fl;
  for (const sx of [-1, 1]) kk.boxB(M, 0.075, 0.03, L + 0.1, sx * (rim - 0.022), y0 + H - 0.012, 0, { color: '#524d49' });
  for (const sz of [-1, 1]) kk.boxB(M, 2 * rim - 0.1, 0.03, 0.075, 0, y0 + H - 0.012, sz * (L / 2 + H * fl - 0.022), { color: '#524d49' });
  // Fahrgestell: Längsträger mit Puffern, Achslager, Achsen, Räder
  for (const sx of [-1, 1]) {
    kk.boxB(e.W, 0.11, 0.11, L + 0.18, sx * 0.24, y0 - 0.115, 0, { color: shade(wood, 0.62) });
    for (const sz of [-1, 1]) kk.boxB(M, 0.125, 0.125, 0.02, sx * 0.24, y0 - 0.12, sz * (L / 2 + 0.095), { color: IRON });
  }
  for (const z of [-0.38, 0.38]) {
    kk.cyl(M, 0.026, Wd + 0.12, 0, 0.18, z, { rz: Math.PI / 2, seg: 8, color: '#5a5550' });
    for (const sx of [-1, 1]) {
      kk.boxB(M, 0.05, 0.1, 0.12, sx * 0.3, 0.125, z, { color: IRON });
      const missing = tipped && sx > 0 && z > 0;
      if (missing) continue;
      cartWheel(kk, e, sx * (Wd / 2 + 0.035), 0.18, z, sx);
    }
  }
  // Schubstange hinten, Haken und Kettenglieder vorn
  const zb = -L / 2 - H * fl;
  kk.rod(M, -0.27, y0 + H - 0.1, zb - 0.02, -0.27, y0 + H + 0.05, zb - 0.16, 0.014, { seg: 7, color: IRON });
  kk.rod(M, 0.27, y0 + H - 0.1, zb - 0.02, 0.27, y0 + H + 0.05, zb - 0.16, 0.014, { seg: 7, color: IRON });
  kk.rod(e.W, -0.33, y0 + H + 0.05, zb - 0.16, 0.33, y0 + H + 0.05, zb - 0.16, 0.021, { seg: 9, color: '#8a6644' });
  kk.geo(tubeGeo([[0, 0, 0], [0, 0, 0.12], [0, 0.03, 0.16], [0, 0.075, 0.15], [0, 0.085, 0.115]], [0.016, 0.016, 0.015, 0.012, 0.007], 7, '#5a5550', 2), M, 0, y0 - 0.06, L / 2 + 0.09, 1, 1, 1, KC);
  if (!tipped) kk.geo(chainGeo(3), M, 0, y0 - 0.05, L / 2 + 0.24, 1, 1, 1, KC);
  if (variant === 2) {
    // Erzladung: aufgehäufte Brocken mit blanken Silberadern
    kk.geo(rockGeo(907, 1, 0.3), e.b2.rockVC, 0, y0 + H - 0.16, 0, Wd / 2 - 0.02, 0.2, L / 2 - 0.02, { color: '#57524b' });
    for (let i = 0; i < 26; i++) {
      const a = i * 2.4, q = Math.sqrt((i + 0.5) / 26), x = Math.cos(a) * q * (Wd / 2 - 0.1), z = Math.sin(a) * q * (L / 2 - 0.13), s = 0.075 + rnd() * 0.055, y = y0 + H - 0.03 + 0.12 * (1 - q * q);
      kk.geo(rockGeo(900 + (i % 9), 0, 0.42), e.b2.rockVC, x, y, z, s * 1.35, s * 1.05, s * 1.2, { color: shade('#8a847b', 0.78 + rnd() * 0.36), ry: rnd() * 6, rx: rnd() });
      if (i % 3 === 0) fk.geo(rockGeo(930 + (i % 4), 0, 0.42), e.b2.gloss, x + 0.02, y + s * 0.72, z + 0.02, s * 0.62, s * 0.3, s * 0.5, { color: '#aeb6be', ry: rnd() * 6 });
    }
  }
  if (tipped) {
    // verschüttetes Erz und Geröll vor der Öffnung
    for (let i = 0; i < 10; i++) {
      const a = -0.6 + rnd() * 1.2;
      const d = 0.6 + rnd() * 0.9;
      const s = 0.08 + rnd() * 0.1;
      k.geo(rockGeo(920 + i, 0, 0.42), e.b2.rockVC, -Math.cos(a) * d * 0.6 - 0.5, s * 0.5, Math.sin(a) * d, s * 1.2, s * 0.8, s, { color: i % 4 === 0 ? '#b4bac0' : shade('#8a847b', 0.8 + rnd() * 0.3), ry: rnd() * 6 });
    }
  }
}

/** Wandfackel mit Eisenhalter. Rahmen: Wand bei lokal z = 0, Raum in +Z. Rückgabe: Flammenpunkt (lokal) */
export function wallTorch(k: Kit, e: PartEnv): THREE.Vector3 {
  const M = e.b2.metal, fk = k.withDetail('fine');
  // Wandplatte mit Nägeln, geschmiedeter Arm mit Schnecke, Korb aus vier Spangen
  k.boxB(M, 0.1, 0.3, 0.02, 0, 1.4, 0.0, { color: IRON });
  for (const [x, y] of [[-0.03, 1.44], [0.03, 1.44], [-0.03, 1.66], [0.03, 1.66]]) fk.sphere(M, 0.011, 0.011, 0.008, x, y, 0.012, { color: '#6b655e', w: 6, h: 4, cast: false });
  k.geo(tubeGeo([[0, 1.46, 0.0], [0, 1.44, 0.1], [0, 1.5, 0.2], [0, 1.6, 0.215]], [0.017, 0.015, 0.014, 0.013], 7, IRON, 3), M, 0, 0, 0, 1, 1, 1, KC);
  k.geo(tubeGeo([[0, 1.5, 0.05], [0, 1.555, 0.075], [0, 1.565, 0.12], [0, 1.53, 0.125], [0, 1.525, 0.1]], 0.008, 6, IRON, 3), M, 0, 0, 0, 1, 1, 1, KC);
  for (const y of [1.6, 1.74]) k.part(GEO.torus(0.14, 5, 14), M, 0, y, 0.205 - (y - 1.6) * 0.08, 0.05, 0.05, 0.06, { rx: Math.PI / 2, color: IRON });
  for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI * 2 + 0.785, cx = Math.cos(a) * 0.05, cz = Math.sin(a) * 0.05; k.rod(M, cx, 1.59, 0.205 + cz, cx, 1.76, 0.193 + cz, 0.009, { d: 0.005, color: '#4a4541' }); }
  // Fackel: Astholz, mit pechgetränktem Tuch umwickelt
  k.geo(poleGeo([[0, 1.38, 0.235], [0.004, 1.62, 0.21], [0, 1.88, 0.19]], 0.021, 0.027, 3, '#6e5238', 8), e.W, 0, 0, 0, 1, 1, 1, KC);
  k.geo(turnedGeo([[0.028, 0], [0.047, 0.012], [0.043, 0.03], [0.053, 0.044], [0.049, 0.066], [0.056, 0.08], [0.05, 0.105], [0.052, 0.12], [0.036, 0.145], [0, 0.15]], 12, '#2e2118', 1), e.b2.fabricVC, 0, 1.84, 0.193, 1, 1, 1, { ...KC, rx: -0.12 });
  k.part(GEO.hemi(9, 4), e.b2.ember('#ff8a3a', 2.4), 0, 1.965, 0.187, 0.046, 0.035, 0.046, {});
  return new THREE.Vector3(0, 1.98, 0.19);
}

/** Niedriger Geröllhaufen (begehbar, ohne Kollider) – Mittelpunkt im Rahmen-Ursprung */
export function rubbleCluster(k: Kit, e: PartEnv, rnd: () => number, n: number, spread: number, color = '#7d776e', maxSize = 0.28): void {
  for (let i = 0; i < n; i++) {
    const a = rnd() * Math.PI * 2;
    const d = Math.sqrt(rnd()) * spread;
    const s = (0.06 + rnd() * rnd() * maxSize) * (1 - (d / (spread + 0.01)) * 0.4);
    k.geo(rockGeo(950 + (i % 11), s > 0.2 ? 1 : 0, 0.42), e.b2.rockVC, Math.cos(a) * d, s * 0.35, Math.sin(a) * d, s * 1.3, s * 0.75, s, { color: shade(color, 0.8 + rnd() * 0.35), ry: rnd() * 6 });
  }
}

/** Verstreute kleine Knochen und ein Schädel */
export function bonesScatter(k: Kit, e: PartEnv, rnd: () => number, n: number, spread: number, skull = true): void {
  for (let i = 0; i < n; i++) {
    const a = rnd() * Math.PI * 2, d = rnd() * spread, len = 0.14 + Math.floor(rnd() * 5) * 0.055;
    k.geo(boneGeo(len, i % 4), e.VC, Math.cos(a) * d, 0.002, Math.sin(a) * d, 1, 1, 1, { ...KC, ry: rnd() * 6 });
  }
  if (skull) skullAt(k, e, (rnd() - 0.5) * spread, -0.004, (rnd() - 0.5) * spread, rnd() * 6, 0.85 + rnd() * 0.3, false, -0.12);
}

/** Schlaflager aus Fellen und Stroh (flach, ohne Kollider). variant: Fellfarbe */
export function sleepingFur(k: Kit, e: PartEnv, rnd: () => number, variant: number): void {
  const furs = ['#7d6750', '#5c5046', '#93795c', '#4a4540'], c = furs[variant % furs.length];
  k.geo(strawLitterGeo(variant % 3), e.b2.strawVC, 0, 0, 0, 1.02, 1.1, 0.8, KC);
  k.geo(hideGeo(variant, c), e.b2.fabricVC, 0.02, 0.03, 0, 0.92, 1, 0.92, { ...KC, ry: rnd() * 0.4 - 0.2 });
  k.geo(hideGeo(variant + 4, furs[(variant + 2) % 4]), e.b2.fabricVC, -0.42, 0.068, 0.16, 0.42, 0.9, 0.5, { ...KC, ry: 0.7 + rnd() * 0.4 });
  // eingerollte Decke als Kopfkissen
  k.geo(bedrollGeo(0.58, 0.085, ['#6b4a36', '#55604a', '#70543c'][variant % 3]), e.b2.fabricVC, 0.56, 0.04, 0, 1, 1, 1, { ...KC, ry: Math.PI / 2 + 0.1 });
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
  const seed = Math.floor(rnd() * 3), kk = hanging ? k.at(0, 0.9, 0, rnd() * 3, 1, 0.08, 0) : k.at(0, 0.17, 0, rnd() * 3, 1, Math.PI / 2 - 0.04, 0);
  kk.geo(cocoonGeo(seed), e.b2.fabricVC, 0, 0, 0, 1, 1, 1, KC);
  if (hanging) {
    // Haltefaden: zwei verdrillte Stränge, oben am Fels aufgefächert
    k.geo(tubeGeo([[0, 1.5, 0], [0.015, 1.9, 0.01], [-0.01, 2.4, 0], [0, ceiling + 0.2, 0]], [0.013, 0.007, 0.007, 0.012], 5, '#e2ded2', 3), e.VC, 0, 0, 0, 1, 1, 1, { ...KC, cast: false });
    for (let i = 0; i < 5; i++) { const a = (i / 5) * 6.28 + rnd(); k.rod(e.VC, 0, ceiling - 0.45 - rnd() * 0.2, 0, Math.cos(a) * 0.3, ceiling + 0.15, Math.sin(a) * 0.3, 0.004, { seg: 3, color: '#dcd8cc', cast: false }); }
  } else for (let i = 0; i < 7; i++) { const a = rnd() * 6.28, d = 0.45 + rnd() * 0.35; k.rod(e.VC, Math.cos(a) * 0.12, 0.2, Math.sin(a) * 0.12, Math.cos(a) * d, 0.01, Math.sin(a) * d, 0.0035, { seg: 3, color: '#dcd8cc', cast: false }); }
}

/** Goblin-Standarte: krummer Pfahl mit zerfetztem Fellbanner und rotem Zahnsymbol */
export function goblinBanner(k: Kit, e: PartEnv, rnd: () => number, variant: number): void {
  k.geo(crudeStakeGeo(2.62, 0.055, variant, '#6e573f'), e.W, 0.02, 0, 0, 1, 1, 1, KC);
  k.geo(poleGeo([[-0.5, 2.28, 0.075], [0, 2.33, 0.07], [0.54, 2.38, 0.08]], 0.03, 0.026, 2 + variant, '#7a6046', 7), e.W, 0, 0, 0, 1, 1, 1, KC);
  k.geo(lashingGeo(0.058, 4), e.VC, 0.04, 2.33, 0.03, 1, 1, 1.35, KC);
  k.geo(goblinClothGeo(variant ? 1 : 0, variant), e.b2.fabricVC, 0.02, 2.31, 0.085, 1, 1, 1, { ...KC, rz: 0.05 });
  for (let i = 0; i < 6; i++) k.geo(lashingGeo(0.036, 1, '#8a6e46'), e.VC, -0.36 + i * 0.155, 2.295 + i * 0.0085, 0.076, 1, 1, 1, { ...KC, rz: Math.PI / 2 });
  // Trophäen: gehörnter Schädel auf der Spitze, Federn und Knochen an den Querenden
  skullAt(k, e, 0.02, 2.5, 0.03, 0, 1.1, true);
  for (const s of [-1, 1]) {
    for (let i = 0; i < 3; i++) k.geo(featherGeo(0.24 + i * 0.03, i % 2 ? '#7a2318' : '#2c2723', '#d8ccb0'), e.b2.fabricVC, s * 0.5 + (s > 0 ? 0.03 : 0) + (i - 1) * 0.02, 2.29, 0.1 + i * 0.006, 1, 1, 1, { ...KC, rz: Math.PI + (i - 1) * 0.28 + s * 0.05 });
    k.geo(chainGeo(4, '#6a5c48'), e.b2.metal, s * 0.44, 2.31 + s * 0.03, 0.09, 1, 1, 1, KC);
    k.geo(boneGeo(0.14, 1), e.VC, s * 0.44, 2.1 + s * 0.03, 0.085, 1, 1, 1, { ...KC, rz: 0.35 + rnd() * 0.3 });
  }
}

/** Totem aus Pfahl, Schädeln, Federn und Knochenschnüren */
export function skullTotem(k: Kit, e: PartEnv, rnd: () => number, height = 2.1): void {
  k.geo(crudeStakeGeo(height + 0.12, 0.075, 5, '#5e4a36'), e.W, 0, 0, 0, 1, 1, 1, KC);
  // drei Schädel übereinander, mit Seil festgebunden; der oberste trägt Hörner
  for (let i = 0; i < 3; i++) {
    const y = height - 0.42 - i * 0.42, s = 1.2 - i * 0.1;
    skullAt(k, e, 0.0, y, 0.085, (rnd() - 0.5) * 0.45, s, i === 0, 0.08);
    k.geo(lashingGeo(0.09, 3), e.VC, 0, y + 0.015, 0.015, 1, 1, 1.05, { ...KC, rx: 0.16 });
  }
  // Querholz mit Federn, Rückenwirbel als Kette, bemalte Ringe
  k.geo(poleGeo([[-0.34, height - 0.66, 0.0], [0, height - 0.6, 0.085], [0.36, height - 0.64, 0.0]], 0.024, 0.02, 4, '#7a6046', 7), e.W, 0, 0, 0, 1, 1, 1, KC);
  for (const s of [-1, 1]) for (let i = 0; i < 4; i++) k.geo(featherGeo(0.26 + (i % 2) * 0.05, i % 2 ? '#8a2a1a' : '#2a2420', i % 2 ? '#d8b860' : '#cfc4a8'), e.b2.fabricVC, s * (0.2 + i * 0.045), height - 0.65, 0.03, 1, 1, 1, { ...KC, rz: Math.PI + s * (0.1 + i * 0.09) });
  for (const s of [-1, 1]) for (let i = 0; i < 5; i++) k.withDetail('fine').geo(boneGeo(0.085, i % 3), e.VC, s * 0.3 + (i % 2) * 0.008, height - 0.75 - i * 0.055, 0.02, 1, 1, 1, { ...KC, rz: 0.5 * (i % 2 ? 1 : -1) });
  for (const [y, c] of [[0.42, '#8a2a1a'], [0.5, '#d2c39c'], [0.58, '#8a2a1a']] as const) k.cyl(e.VC, 0.0815, 0.05, 0, y, 0, { seg: 12, open: true, color: c });
}

/**
 * Gleis entlang einer Punktfolge (lokale Koordinaten des Kits, y = Bodenhöhe je Punkt).
 * Schwellen alle `sleeperGap` Meter, zwei Schienen im Abstand `gauge`.
 */
export function railTrack(k: Kit, e: PartEnv, pts: THREE.Vector3[], rnd: () => number, opts: { gauge?: number; sleeperGap?: number; broken?: number } = {}): void {
  if (pts.length < 2) return;
  const gauge = opts.gauge ?? 0.76;
  const gap = opts.sleeperGap ?? 0.62;
  // Schienen als durchgehendes Profil: Fuß, Steg, blank gefahrener Kopf; Bruchstellen teilen den Strang
  const foot = rgb('#4c4540'), web = rgb('#57504a'), head = rgb('#aaa8a3'), rust = rgb('#6a4a36');
  const profile: [number, number][] = [[0.05, 0.068], [0.05, 0.08], [0.012, 0.09], [0.012, 0.122], [0.027, 0.13], [0.027, 0.146], [-0.027, 0.146], [-0.027, 0.13], [-0.012, 0.122], [-0.012, 0.09], [-0.05, 0.08], [-0.05, 0.068]];
  const colors = [foot, rust, web, web, head, head, head, web, web, rust, foot];
  for (const s of [-1, 1]) {
    let run: THREE.Vector3[] = [pts[0]];
    const flush = (): void => {
      if (run.length > 1) {
        const mid = run[Math.floor(run.length / 2)], w = k.point(mid.x, mid.y, mid.z);
        new Kit(k.sink, k.m, k.detail, k.anchor ?? { x: w.x, z: w.z }).geo(sweepGeo(run, (s * gauge) / 2, profile, colors), e.b2.metal, 0, 0, 0, 1, 1, 1, KC);
      }
      run = [];
    };
    for (let i = 1; i < pts.length; i++) {
      if (opts.broken && rnd() < opts.broken) { flush(); run = [pts[i]]; continue; }
      if (!run.length) run = [pts[i - 1]];
      run.push(pts[i]);
      // Stücke von einigen Metern: jedes liegt in seiner eigenen Sichtzelle
      if (run.length > 12) { flush(); run = [pts[i]]; }
    }
    flush();
  }
  // Schwellen in gleichem Abstand über alle Teilstücke hinweg, mit Schienennägeln
  let next = gap * 0.5, done = 0;
  const fk = k.withDetail('fine');
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i], b = pts[i + 1], len = a.distanceTo(b);
    if (len < 1e-4) continue;
    const yaw = Math.atan2(b.x - a.x, b.z - a.z);
    for (; next <= done + len; next += gap) {
      const t = (next - done) / len, x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t, z = a.z + (b.z - a.z) * t, ry = yaw + (rnd() - 0.5) * 0.07;
      k.boxB(e.W, gauge + 0.34 + rnd() * 0.1, 0.09, 0.17, x, y - 0.02, z, { color: shade('#76604a', 0.78 + rnd() * 0.36), ry, rz: (rnd() - 0.5) * 0.02 });
      for (const s of [-1, 1]) for (const q of [-1, 1]) { const o = (s * gauge) / 2 + q * 0.058; fk.boxB(e.b2.metal, 0.022, 0.022, 0.022, x + Math.cos(ry) * o, y + 0.068, z - Math.sin(ry) * o, { color: '#6b625a', ry, cast: false, sharp: true }); }
    }
    done += len;
  }
}

/** Knochenhaufen (größer, mit Rippen, Schädeln und Fellresten) */
export function bonePile(k: Kit, e: PartEnv, rnd: () => number, scale = 1): void {
  const kk = k.at(0, 0, 0, 0, scale);
  kk.part(GEO.hemi(14, 3), e.b2.earthVC, 0, -0.02, 0, 0.55, 0.045, 0.45, { color: '#6a5c48', cast: false });
  bonesScatter(kk, e, rnd, 14, 0.46, true);
  kk.geo(ribCageGeo(), e.VC, -0.12, 0.02, 0.12, 0.95, 0.95, 0.95, { ...KC, ry: 0.9, rx: 0.1 });
  // großer Tierbrustkorb (halb im Boden) und ein Langschädel
  kk.geo(ribCageGeo(), e.VC, 0.24, -0.03, -0.12, 1.35, 1.25, 1.2, { ...KC, ry: 2.3 });
  skullAt(kk, e, 0.02, 0.05, -0.28, 2.4, 0.95, false, -0.4);
  kk.geo(hornGeo(), e.VC, -0.4, 0.02, -0.12, 1.2, 1.2, 1.2, { ...KC, ry: 1.2 });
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
