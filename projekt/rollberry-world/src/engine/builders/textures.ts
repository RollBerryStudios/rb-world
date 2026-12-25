import * as THREE from 'three';
import { mulberry32 } from '../../core/math';
import { Img, cells, clamp01, fbm, hash01, makeCanvas, randTable, rgb, smooth, stretch } from './texgen';

/**
 * Prozedurale Canvas-Texturen (keine externen Bilddateien).
 * Jede Funktion liefert { map, bump } – Farbtextur (sRGB) und Graustufen-Relief (Rotkanal).
 *
 * LOOK (Rolle W): Pixelfelder statt Pinselstriche – kachelbares Rauschen (fBm) und Zellrauschen (Voronoi) für
 * Putz mit Flecken und Haarrissen, Bruchstein mit Mörtelfugen, Moos und Flechten, Quader mit Fase und Steinmetz-
 * spuren, Biberschwanzziegel mit Überdeckung und Schatten, Schiefer, Stroh in Lagen, gemaserte Bohlen mit Ästen und
 * Nägeln, Kopfsteinpflaster, Bodenplatten, gehämmertes Metall, Leinen und Butzenglas. Alle Texturen bleiben
 * farbneutral genug für die Tönung über Materialfarbe bzw. Vertex-Farbe (gleiche Helligkeit wie bisher).
 * Erzeugt wird einmal beim Laden (gemeinsame Materialbibliothek); keine Kosten pro Bild.
 */
export interface TexturePair {
  /** Farbtextur (sRGB); im Hintergrund erzeugt zunächst ohne Bild (siehe materials.ts) */
  map: THREE.Texture;
  bump: THREE.Texture;
}

/**
 * Kantenfaktor der Bautexturen beim Hochladen (Qualität Mittel/Niedrig: ½ → ¼ Grafikspeicher und Bandbreite).
 * Gilt für Texturen, die danach erzeugt werden – die Materialbibliothek entsteht einmal je Sitzung.
 */
let uploadScale = 1;
export function setTextureUploadScale(s: number): void {
  uploadScale = Math.min(1, Math.max(0.25, s));
}

/** Leinwand verkleinern (2×2-Mittel beim Faktor ½; kleine Texturen bleiben) */
function shrink(c: HTMLCanvasElement): HTMLCanvasElement {
  if (uploadScale >= 1 || c.width <= 128) return c;
  const w = Math.max(64, Math.round(c.width * uploadScale));
  const o = makeCanvas(w, w);
  const ctx = o.getContext('2d');
  if (!ctx) return c;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(c, 0, 0, w, w);
  return o;
}

function finish(color: HTMLCanvasElement, bump: HTMLCanvasElement): TexturePair {
  color = shrink(color);
  bump = shrink(bump);
  const map = new THREE.CanvasTexture(color);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 4;
  const b = new THREE.CanvasTexture(bump);
  b.wrapS = b.wrapT = THREE.RepeatWrapping;
  return { map, bump: b };
}

/** Linienzug kachelbar zeichnen (neun Versätze) */
function strokeWrapped(ctx: CanvasRenderingContext2D, S: number, pts: [number, number][], style: string, width: number): void {
  ctx.strokeStyle = style;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) {
    ctx.beginPath();
    pts.forEach(([x, y], i) => (i ? ctx.lineTo(x + ox, y + oy) : ctx.moveTo(x + ox, y + oy)));
    ctx.stroke();
  }
}

/** verästelter Haarriss als Zufallspfad */
function crackPath(rnd: () => number, x: number, y: number, len: number, dir: number, step = 5): [number, number][] {
  const pts: [number, number][] = [[x, y]];
  let a = dir;
  for (let i = 0; i < len; i++) {
    a += (rnd() - 0.5) * 0.9;
    x += Math.cos(a) * step * (0.6 + rnd() * 0.8);
    y += Math.sin(a) * step * (0.6 + rnd() * 0.8);
    pts.push([x, y]);
  }
  return pts;
}

/** Haarrisse in Farbe und Relief */
function cracks(c: CanvasRenderingContext2D, b: CanvasRenderingContext2D, S: number, rnd: () => number, n: number, len: number, alpha: number): void {
  for (let i = 0; i < n; i++) {
    const p = crackPath(rnd, rnd() * S, rnd() * S, len + Math.floor(rnd() * len), rnd() * Math.PI * 2);
    const w = 0.7 + rnd() * 0.6;
    strokeWrapped(c, S, p, `rgba(70,58,46,${alpha})`, w);
    strokeWrapped(b, S, p, 'rgba(20,20,20,0.7)', w + 0.4);
    // Seitenast
    if (rnd() < 0.6) {
      const k = Math.floor(p.length * (0.3 + rnd() * 0.4));
      const q = crackPath(rnd, p[k][0], p[k][1], Math.floor(len * 0.5), rnd() * Math.PI * 2, 4);
      strokeWrapped(c, S, q, `rgba(70,58,46,${alpha * 0.7})`, w * 0.7);
      strokeWrapped(b, S, q, 'rgba(30,30,30,0.6)', w * 0.8);
    }
  }
}

/** Moos-/Flechtenfarben (bleiben unter heller Tönung grün bzw. fahl) */
const MOSS: [number, number, number] = [0.36, 0.42, 0.22];
const MOSS2: [number, number, number] = [0.5, 0.55, 0.28];
const LICHEN: [number, number, number] = [0.8, 0.79, 0.62];

// ───────────────────────── Putz ─────────────────────────

/** Kalkputz: wolkige Verfärbung, Kellenschlag, Sandkorn, Poren, Haarrisse (neutral hell, Tönung im Material) */
export function plasterTexture(): TexturePair {
  const S = 512;
  const low = stretch(fbm(S, 3, 3, 4, 11), 2.4);
  const mid = stretch(fbm(S, 10, 12, 3, 12), 2.0);
  const warm = stretch(fbm(S, 2, 2, 3, 13), 2.2);
  const fine = stretch(fbm(S, 64, 64, 2, 16), 1.8);
  const rnd = mulberry32(14);
  const col = new Img(S), bump = new Img(S);
  for (let i = 0; i < S * S; i++) {
    const n = rnd();
    let v = 0.925 + (low[i] - 0.5) * 0.15 + (mid[i] - 0.5) * 0.05 + (n - 0.5) * 0.04;
    if (n > 0.9965) v -= 0.1; // Poren
    const w = (warm[i] - 0.5) * 0.05;
    col.set(i, v + w, v + w * 0.25, v - w * 0.9);
    bump.gray(i, 0.5 + (mid[i] - 0.5) * 0.3 + (fine[i] - 0.5) * 0.35 + (n - 0.5) * 0.16 - (n > 0.9965 ? 0.25 : 0));
  }
  const c = col.toCanvas(), b = bump.toCanvas();
  cracks(c.getContext('2d')!, b.getContext('2d')!, S, mulberry32(15), 4, 9, 0.32);
  return finish(c, b);
}

// ───────────────────────── Bruchstein ─────────────────────────

const RUBBLE = ['#a39a8a', '#9a9282', '#b2a894', '#8c867c', '#a8957a', '#958f86', '#b6ac98', '#9c8e78'].map(rgb);

/** Bruchsteinmauerwerk: lagerhafte, unregelmäßige Steine, Mörtelfugen, Fase, Moos in Fugen, Flechten */
export function stoneWallTexture(): TexturePair {
  const S = 512;
  const cf = cells(S, 6, 9, 0.8, 21, 1.6);
  const warp = fbm(S, 20, 20, 2, 22);
  const surf = stretch(fbm(S, 28, 28, 3, 23), 1.7);
  const moss = stretch(fbm(S, 4, 4, 4, 24), 2.6);
  const lich = stretch(fbm(S, 48, 48, 1, 25), 3);
  const rnd = mulberry32(26);
  const col = new Img(S), bump = new Img(S);
  const mortar = rgb('#7a7366');
  const MW = 2.8;
  const tPal = randTable(cf.count, 3, 21), tVal = randTable(cf.count, 5, 21);
  for (let i = 0; i < S * S; i++) {
    const id = cf.id[i];
    const e = cf.edge[i] + (warp[i] - 0.5) * 6;
    const n = rnd();
    const s = surf[i];
    if (e < MW) {
      const deep = 0.72 + 0.28 * clamp01(e / MW);
      const f = deep * (0.85 + 0.3 * s);
      col.set(i, mortar[0] * f, mortar[1] * f, mortar[2] * f);
      bump.gray(i, 0.12 + 0.12 * s);
    } else {
      const p = RUBBLE[Math.floor(tPal[id] * RUBBLE.length)];
      const v = 0.86 + 0.22 * tVal[id];
      const t = smooth(MW, MW + 10, e);
      const f = v * (0.74 + 0.26 * t) * (0.86 + 0.26 * s) * (0.97 + n * 0.06);
      col.set(i, p[0] * f, p[1] * f, p[2] * f);
      bump.gray(i, 0.32 + 0.45 * Math.sqrt(t) + (s - 0.5) * 0.3 + (n - 0.5) * 0.06);
      // Flechten (fahle Tupfen) auf der Steinfläche
      const l = smooth(0.78, 0.86, lich[i]) * smooth(0.45, 0.7, moss[i]);
      col.mix(i, LICHEN[0], LICHEN[1], LICHEN[2], l * 0.55);
    }
    // Moos: in Fugen und an Steinkanten, fleckig
    const m = smooth(0.7, 0.88, moss[i]) * (1 - smooth(MW, MW + 9, e)) + smooth(0.88, 0.98, moss[i]) * 0.25;
    if (m > 0) {
      const mc = s > 0.5 ? MOSS : MOSS2;
      col.mix(i, mc[0] * (0.8 + 0.4 * n), mc[1] * (0.8 + 0.4 * n), mc[2], clamp01(m) * 0.7);
    }
  }
  return finish(col.toCanvas(), bump.toCanvas());
}

// ───────────────────────── Quader ─────────────────────────

/** Behauene Quader (Tempel, Brücke, Laibungen): Fase, Kantenabbrüche, Scharrierung, Laufspuren, Moos in Lagerfugen */
export function ashlarTexture(): TexturePair {
  const S = 512;
  const rows = 6, cols = 4;
  const rh = S / rows, cw = S / cols;
  const warp = fbm(S, 24, 24, 2, 31);
  const surf = stretch(fbm(S, 32, 32, 3, 32), 1.6);
  const streak = stretch(fbm(S, 24, 2, 3, 33), 2.2);
  const moss = stretch(fbm(S, 4, 4, 4, 34), 2.6);
  const rnd = mulberry32(35);
  const col = new Img(S), bump = new Img(S);
  const base = rgb('#cec6b5');
  const joint = rgb('#a39c8f');
  const J = 1.8;
  const N = rows * cols;
  const tV = randTable(N, 2, 31), tW = randTable(N, 4, 31), tT = randTable(N, 6, 31);
  for (let y = 0; y < S; y++) {
    const r = Math.floor(y / rh);
    const ly = y - r * rh;
    const off = (r % 2) * (cw / 2) + (hash01(r, 1, 31) - 0.5) * 18;
    for (let x = 0; x < S; x++) {
      const i = y * S + x;
      const xs = (((x + off) % S) + S) % S;
      const c = Math.floor(xs / cw);
      const lx = xs - c * cw;
      const id = r * cols + c;
      const e = Math.min(lx, cw - lx, ly, rh - ly) + (warp[i] - 0.5) * 5;
      const n = rnd();
      const s = surf[i];
      if (e < J) {
        const f = 0.85 + 0.2 * s;
        col.set(i, joint[0] * f, joint[1] * f, joint[2] * f);
        bump.gray(i, 0.18);
      } else {
        const v = 0.86 + 0.2 * tV[id];
        const w = (tW[id] - 0.5) * 0.07;
        const t = smooth(J, J + 7, e);
        // Scharrierung: feine Schläge quer über den Stein
        const tool = Math.sin((lx * 0.9 + ly * 0.35) * 1.7 + tT[id] * 30) * 0.018;
        const f = v * (0.8 + 0.2 * t) * (0.9 + 0.2 * s) * (1 + tool) * (0.98 + n * 0.04) * (0.94 + 0.06 * streak[i]);
        col.set(i, (base[0] + w) * f, base[1] * f, (base[2] - w) * f);
        bump.gray(i, 0.42 + 0.36 * t + (s - 0.5) * 0.25 + tool * 3);
      }
      // Moos an den Lagerfugen (unten am Stein), fleckig
      const m = smooth(0.62, 0.82, moss[i]) * (1 - smooth(J, J + 8, rh - ly)) * 0.9 + smooth(0.86, 0.97, moss[i]) * 0.3;
      if (m > 0) col.mix(i, MOSS2[0], MOSS2[1], MOSS2[2], clamp01(m) * 0.7);
    }
  }
  return finish(col.toCanvas(), bump.toCanvas());
}

// ───────────────────────── Dachziegel ─────────────────────────

/**
 * Biberschwanzziegel (neutral, Tönung im Material). Canvas oben = hangaufwärts (flipY): der gerundete Fuß jeder
 * Reihe liegt über der Reihe darunter und wirft einen Schatten. Je Ziegel eigener Farbton, gewölbte Fläche,
 * Flechten/Moos in Flecken.
 */
export function roofTileTexture(): TexturePair {
  const S = 512;
  const rows = 8, cols = 8;
  const rh = S / rows, cw = S / cols;
  const tail = rh * 0.42;
  const gap = 1.6;
  const hw = cw / 2 - gap;
  const surf = stretch(fbm(S, 32, 32, 3, 41), 1.6);
  const moss = stretch(fbm(S, 3, 3, 4, 42), 2.8);
  const lich = stretch(fbm(S, 40, 40, 1, 43), 3);
  const rnd = mulberry32(44);
  const col = new Img(S), bump = new Img(S);
  const off = (r: number) => (((r % rows) + rows) % rows % 2) * (cw / 2);
  const tV = randTable(rows * cols, 1, 41), tWarm = randTable(rows * cols, 2, 41), tBurnt = randTable(rows * cols, 3, 41);
  for (let y = 0; y < S; y++) {
    const r = Math.floor(y / rh);
    const dy = y - r * rh;
    for (let x = 0; x < S; x++) {
      const i = y * S + x;
      const n = rnd();
      // Fuß der Reihe darüber?
      let tr = r, tc = 0, lx = 0, inTail = false, shadow = 1;
      {
        const xs = (x + off(r - 1)) % S;
        const c = Math.floor(xs / cw);
        const ux = xs - c * cw - cw / 2;
        if (dy < tail && Math.abs(ux) < hw) {
          const lim = tail * Math.sqrt(1 - (ux / hw) ** 2);
          if (dy < lim) {
            inTail = true; tr = r - 1; tc = c; lx = ux;
            // Kante des Fußes
            shadow = 0.78 + 0.22 * smooth(0, 3, lim - dy);
          } else shadow = 1 - 0.42 * Math.exp(-(dy - lim) / 5);
        } else if (dy < tail + 6) shadow = 1 - 0.3 * Math.exp(-Math.max(0, dy - 1) / 7);
      }
      if (!inTail) {
        const xs = (x + off(r)) % S;
        const c = Math.floor(xs / cw);
        tc = c;
        lx = xs - c * cw - cw / 2;
      }
      if (Math.abs(lx) > hw) {
        // Fuge zwischen zwei Ziegeln
        col.gray(i, 0.2);
        bump.gray(i, 0.05);
        continue;
      }
      const id = ((tr % rows) + rows) % rows * cols + tc;
      const v = 0.76 + 0.36 * tV[id];
      const warm = (tWarm[id] - 0.5) * 0.26;
      const burnt = tBurnt[id] > 0.86 ? 0.72 : 1;
      const curve = 0.84 + 0.16 * Math.cos((lx / hw) * Math.PI * 0.5);
      const f = v * burnt * curve * shadow * (0.9 + 0.2 * surf[i]) * (0.97 + 0.06 * n);
      col.set(i, Math.min(1, (0.9 + warm) * f), 0.86 * f, (0.84 - warm * 0.8) * f);
      // Flechten (fahle Tupfen) und Moos in Flecken
      // Flechten nur als feine Tupfen, Moos schwach (sonst wiederholen sich Flecken sichtbar im 1,6-m-Raster)
      const l = smooth(0.84, 0.9, lich[i]) * smooth(0.45, 0.7, moss[i]);
      col.mix(i, 0.86, 0.84, 0.74, l * 0.35);
      const m = smooth(0.78, 0.95, moss[i]) * (inTail ? 0.6 : 1);
      col.mix(i, 0.5, 0.52, 0.36, m * 0.2);
      bump.gray(i, (inTail ? 0.72 : 0.42) + 0.18 * curve + (surf[i] - 0.5) * 0.12 - (1 - shadow) * 0.5);
    }
  }
  return finish(col.toCanvas(), bump.toCanvas());
}

// ───────────────────────── Schiefer ─────────────────────────

/** Schieferdeckung: Reihen unterschiedlich breiter Platten mit gestutzten Ecken, Schichtung, Flechten */
export function slateTexture(): TexturePair {
  const S = 512;
  const rows = 10;
  const rh = S / rows;
  const tail = rh * 0.32;
  const layer = stretch(fbm(S, 4, 40, 3, 51), 1.8);
  const lich = stretch(fbm(S, 36, 36, 1, 52), 3);
  const moss = stretch(fbm(S, 3, 3, 4, 53), 2.6);
  const rnd = mulberry32(54);
  // Plattenbreiten je Reihe (Summe = S)
  const cuts: number[][] = [];
  for (let r = 0; r < rows; r++) {
    const cr = mulberry32(540 + r);
    const a: number[] = [0];
    let x = 0;
    while (x < S) {
      x += 38 + cr() * 34;
      if (S - x < 30) x = S;
      a.push(Math.min(S, x));
    }
    cuts.push(a);
  }
  const offs = Array.from({ length: rows }, (_, r) => hash01(r, 9, 51) * S);
  const find = (r: number, x: number): [number, number, number] => {
    const rr = ((r % rows) + rows) % rows;
    const a = cuts[rr];
    const xs = (((x + offs[rr]) % S) + S) % S;
    let k = 1;
    while (a[k] < xs) k++;
    return [rr * 100 + k, xs - a[k - 1], a[k] - a[k - 1]];
  };
  const col = new Img(S), bump = new Img(S);
  const tV = randTable(rows * 100, 1, 51), tCut = randTable(rows * 100, 2, 51), tHue = randTable(rows * 100, 3, 51);
  for (let y = 0; y < S; y++) {
    const r = Math.floor(y / rh);
    const dy = y - r * rh;
    for (let x = 0; x < S; x++) {
      const i = y * S + x;
      const n = rnd();
      let [id, lx, w] = find(r, x);
      let shadow = 1;
      let top = false;
      if (dy < tail) {
        // Fuß der Platte darüber, Ecken schräg gestutzt
        const [uid, ulx, uw] = find(r - 1, x);
        const clip = Math.min(ulx, uw - ulx);
        const cut = tCut[uid] < 0.5 ? 9 : 4;
        if (dy < tail - Math.max(0, cut - clip) && ulx > 1.2 && uw - ulx > 1.2) {
          id = uid; lx = ulx; w = uw; top = true;
          shadow = 0.8 + 0.2 * smooth(0, 2.5, tail - dy);
        } else shadow = 1 - 0.45 * Math.exp(-Math.max(0, dy - (tail - 6)) / 5);
      }
      if (lx < 1.2 || w - lx < 1.2) {
        col.gray(i, 0.16);
        bump.gray(i, 0.05);
        continue;
      }
      const v = 0.72 + 0.4 * tV[id];
      const hue = tHue[id];
      const rr = hue < 0.3 ? 0.06 : hue > 0.8 ? -0.03 : 0;
      const bb = hue > 0.8 ? 0.06 : 0.02;
      const f = v * shadow * (0.9 + 0.18 * layer[i]) * (0.97 + 0.06 * n);
      col.set(i, (0.46 + rr) * f, 0.475 * f, (0.51 + bb) * f);
      const l = smooth(0.86, 0.92, lich[i]);
      col.mix(i, 0.72, 0.72, 0.64, l * 0.3);
      const m = smooth(0.82, 0.96, moss[i]);
      col.mix(i, 0.44, 0.47, 0.36, m * 0.22);
      bump.gray(i, (top ? 0.72 : 0.45) + (layer[i] - 0.5) * 0.2 - (1 - shadow) * 0.5);
    }
  }
  return finish(col.toCanvas(), bump.toCanvas());
}

// ───────────────────────── Stroh ─────────────────────────

const STRAW = ['#cfb27a', '#d9c592', '#bfa065', '#a99c84', '#b49464', '#c8ae76', '#9a8a6c'];

/** Strohdach in Lagen: Halme hangabwärts, Halmenden und Schatten an jeder Lage, Verwitterung, Moosflecken */
export function thatchTexture(): TexturePair {
  const S = 512;
  const courses = 4;
  const ch = S / courses;
  const rnd = mulberry32(61);
  const c = makeCanvas(S, S);
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#7a6440';
  ctx.fillRect(0, 0, S, S);
  const weather = stretch(fbm(S, 3, 3, 3, 62), 2.4);
  // von unten nach oben: obere Lagen überdecken die unteren
  for (let k = courses - 1; k >= 0; k--) {
    const y0 = k * ch;
    // Schatten der darüberliegenden Lage auf den oberen Rand dieser Lage
    const g = ctx.createLinearGradient(0, y0, 0, y0 + 34);
    g.addColorStop(0, 'rgba(30,20,10,0.55)');
    g.addColorStop(1, 'rgba(30,20,10,0)');
    ctx.fillStyle = g;
    for (const oy of [0, S]) ctx.fillRect(0, y0 - oy, S, 34);
    ctx.lineCap = 'round';
    for (let i = 0; i < 2600; i++) {
      const x = rnd() * S;
      const ys = y0 - 16 + rnd() * (ch * 0.85);
      const len = 22 + rnd() * 46;
      const yi = Math.min(S - 1, Math.max(0, Math.floor(ys))) * S + Math.floor(x);
      const wv = weather[yi];
      const pi = Math.floor(rnd() * STRAW.length);
      const base = wv > 0.62 && rnd() < 0.7 ? STRAW[3 + (pi % 2) * 3] : STRAW[pi];
      const v = 0.75 + rnd() * 0.45;
      const [r0, g0, b0] = rgb(base);
      ctx.strokeStyle = `rgb(${Math.min(255, r0 * v * 255)},${Math.min(255, g0 * v * 255)},${Math.min(255, b0 * v * 255)})`;
      ctx.lineWidth = 0.8 + rnd() * 1.1;
      const dx = (rnd() - 0.5) * 4;
      const yEnd = Math.min(y0 + ch + 10, ys + len);
      for (const ox of [-S, 0, S]) for (const oy of [0, -S, S]) {
        if (yEnd + oy < 0 || ys + oy > S) continue;
        ctx.beginPath();
        ctx.moveTo(x + ox, ys + oy);
        ctx.lineTo(x + dx + ox, yEnd + oy);
        ctx.stroke();
      }
    }
    // Halmenden am unteren Rand der Lage (dichte, kurze, dunklere Striche)
    for (let i = 0; i < 1400; i++) {
      const x = rnd() * S;
      const y = y0 + ch - 4 + rnd() * 14;
      const v = 0.55 + rnd() * 0.35;
      ctx.strokeStyle = `rgba(${Math.round(150 * v)},${Math.round(125 * v)},${Math.round(80 * v)},0.9)`;
      ctx.lineWidth = 1 + rnd();
      for (const ox of [-S, 0, S]) for (const oy of [0, S]) {
        ctx.beginPath();
        ctx.moveTo(x + ox, y - oy);
        ctx.lineTo(x + ox + (rnd() - 0.5) * 2, y - oy + 3 + rnd() * 4);
        ctx.stroke();
      }
    }
  }
  // Verwitterung und Moos per Pixel; Relief aus der Helligkeit
  const im = ctx.getImageData(0, 0, S, S);
  const p = im.data;
  const moss = stretch(fbm(S, 4, 4, 4, 63), 2.6);
  const b = makeCanvas(S, S);
  const bctx = b.getContext('2d')!;
  const bi = bctx.createImageData(S, S);
  const q = bi.data;
  for (let i = 0; i < S * S; i++) {
    const o = i * 4;
    const w = weather[i];
    const dark = 1 - 0.18 * smooth(0.55, 0.9, w);
    let r = p[o] * dark, g = p[o + 1] * dark, bl = p[o + 2] * dark;
    const m = smooth(0.78, 0.95, moss[i]) * 0.38;
    r += (100 - r) * m; g += (108 - g) * m; bl += (62 - bl) * m;
    p[o] = r; p[o + 1] = g; p[o + 2] = bl;
    const lum = (r * 0.3 + g * 0.55 + bl * 0.15) / 255;
    const yy = Math.floor(i / S) % ch;
    const course = 0.15 * smooth(0, 30, yy);
    const h = Math.round(clamp01(0.15 + lum * 0.9 + course) * 255);
    q[o] = q[o + 1] = q[o + 2] = h;
    q[o + 3] = 255;
  }
  ctx.putImageData(im, 0, 0);
  bctx.putImageData(bi, 0, 0);
  return finish(c, b);
}

// ───────────────────────── Holz ─────────────────────────

/** Holzbohlen (Boden, Türen, Läden, Wände): Jahresringe, Fasern, Äste, Stoßfugen mit Nägeln, Abnutzung */
export function planksTexture(): TexturePair {
  const S = 512;
  const n = 6;
  const bw = S / n;
  const warp = fbm(S, 6, 2, 3, 71);
  const fiber = stretch(fbm(S, 96, 3, 2, 72), 2);
  const wear = stretch(fbm(S, 3, 3, 3, 73), 2);
  const rnd = mulberry32(74);
  const col = new Img(S), bump = new Img(S);
  // je Bohle: Tönung, Stoßfugen, Äste
  const boards = Array.from({ length: n }, (_, k) => {
    const r = mulberry32(700 + k);
    const joints = [r() * S];
    if (r() < 0.5) joints.push((joints[0] + S * (0.35 + r() * 0.3)) % S);
    const knots = r() < 0.75 ? [[bw * (0.2 + r() * 0.6), r() * S, 3 + r() * 4]] : [];
    if (r() < 0.35) knots.push([bw * (0.2 + r() * 0.6), r() * S, 2.5 + r() * 3]);
    return { tone: 0.84 + r() * 0.26, warm: (r() - 0.5) * 0.08, rings: 3 + r() * 5, phase: r() * 10, joints, knots };
  });
  const base = rgb('#dcc3a0');
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const i = y * S + x;
      const k = Math.floor(x / bw);
      const B = boards[k];
      const lx = x - k * bw;
      const nn = rnd();
      // Abschnitt (Stoßfuge teilt die Bohle in zwei Bretter)
      let seg = 0, dj = Infinity;
      for (let j = 0; j < B.joints.length; j++) {
        const d = Math.abs(y - B.joints[j]);
        dj = Math.min(dj, d, S - d);
        if (y >= B.joints[j]) seg++;
      }
      if (B.joints.length === 2 && seg === 2) seg = 0;
      const tone = B.tone * (seg ? 0.94 : 1.03);
      // Maserung: verzogene Jahresringe + Äste
      let d = lx / bw + (warp[i] - 0.5) * 0.9 + Math.sin(y * 0.012 + B.phase) * 0.06;
      let knot = 0;
      for (const [kx, ky, kr] of B.knots) {
        let dy = Math.abs(y - ky);
        dy = Math.min(dy, S - dy);
        const rr = Math.hypot(lx - kx, dy * 0.42);
        d += 0.35 * Math.exp(-rr / (kr * 3));
        if (rr < kr) knot = Math.max(knot, 1 - rr / kr);
      }
      const ring = d * B.rings * 2 + B.phase;
      const fr = ring - Math.floor(ring);
      const line = smooth(0.82, 0.97, fr) * 0.16;
      const gap = lx < 1.6 || lx > bw - 1.6;
      const edge = smooth(1.6, 5, Math.min(lx, bw - lx));
      let f = tone * (1 - line) * (0.9 + 0.18 * fiber[i]) * (0.93 + 0.12 * wear[i]) * (0.82 + 0.18 * edge) * (0.98 + 0.04 * nn);
      f *= 1 - knot * 0.55;
      // Stoßfuge + Nägel
      let nail = 0;
      if (dj < 1.3) f *= 0.35;
      else if (dj < 14) {
        for (const nx of [bw * 0.25, bw * 0.75]) {
          const dn = Math.hypot(lx - nx, dj - 8);
          if (dn < 2.4) nail = Math.max(nail, 1 - dn / 2.4);
        }
      }
      if (gap) {
        col.gray(i, 0.16);
        bump.gray(i, 0.05);
        continue;
      }
      col.set(i, (base[0] + B.warm) * f, base[1] * f, (base[2] - B.warm) * f);
      if (nail > 0) col.mix(i, 0.2, 0.19, 0.18, smooth(0, 0.4, nail));
      bump.gray(i, (dj < 1.3 ? 0.1 : 0.55) + 0.25 * edge - line * 0.4 + (fiber[i] - 0.5) * 0.12 - knot * 0.15 + nail * 0.2);
    }
  }
  return finish(col.toCanvas(), bump.toCanvas());
}

/** Holzmaserung längs (Balken, Möbel): feine Fasern, Jahresringe, Trockenrisse, Verwitterung */
export function grainTexture(): TexturePair {
  const S = 256;
  const warp = fbm(S, 4, 2, 3, 81);
  const fiber = stretch(fbm(S, 64, 3, 2, 82), 2.2);
  const age = stretch(fbm(S, 2, 3, 3, 83), 2.2);
  const rnd = mulberry32(84);
  const col = new Img(S), bump = new Img(S);
  const base = rgb('#ccb393');
  // feine Fasern: Zufallswert je Spalte, mit der Maserung leicht verzogen
  const colR = randTable(S, 1, 86);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const i = y * S + x;
      const nn = rnd();
      const cx = (((x + Math.round((warp[i] - 0.5) * 10)) % S) + S) % S;
      const fib = colR[cx] * 0.6 + colR[(cx + 1) % S] * 0.4;
      const d = (x / S) * 9 + (warp[i] - 0.5) * 0.9 + Math.sin((y / S) * Math.PI * 2 + x * 0.05) * 0.08;
      const fr = d * 2 - Math.floor(d * 2);
      const line = smooth(0.8, 0.97, fr) * 0.1;
      const a = age[i];
      let f = (1 - line) * (0.88 + 0.16 * fiber[i]) * (0.92 + 0.14 * fib) * (0.97 + 0.04 * nn) * (0.92 + 0.12 * a);
      f = Math.min(1.08, f);
      col.set(i, base[0] * f, base[1] * f, base[2] * f);
      // verwittert = grauer
      const g = smooth(0.62, 0.95, a) * 0.22;
      const lum = (base[0] + base[1] + base[2]) / 3 * f;
      col.mix(i, lum, lum, lum * 0.98, g);
      bump.gray(i, 0.55 - line * 0.6 + (fiber[i] - 0.5) * 0.2 + (fib - 0.5) * 0.25);
    }
  }
  const c = col.toCanvas(), b = bump.toCanvas();
  // Trockenrisse längs der Faser
  const cc = c.getContext('2d')!, bc = b.getContext('2d')!;
  const r = mulberry32(85);
  for (let k = 0; k < 7; k++) {
    let x = r() * S;
    let y = r() * S;
    const pts: [number, number][] = [[x, y]];
    const len = 6 + Math.floor(r() * 10);
    for (let j = 0; j < len; j++) {
      x += (r() - 0.5) * 1.6;
      y += 4 + r() * 4;
      pts.push([x, y]);
    }
    strokeWrapped(cc, S, pts, 'rgba(45,30,18,0.5)', 0.9 + r() * 0.5);
    strokeWrapped(bc, S, pts, 'rgba(10,10,10,0.75)', 1.4);
  }
  return finish(c, b);
}

// ───────────────────────── Pflaster & Platten ─────────────────────────

const COBBLES = ['#9a9488', '#8e8a84', '#a69c8a', '#857f78', '#9c8f80', '#8a8e92', '#a49686', '#7e7a74'].map(rgb);

/** Kopfsteinpflaster: gewölbte, unregelmäßige Steine, Erde und Moos in den Fugen */
export function cobbleTexture(): TexturePair {
  const S = 512;
  const cf = cells(S, 11, 11, 0.85, 91, 1.15);
  const warp = fbm(S, 24, 24, 2, 92);
  const surf = stretch(fbm(S, 40, 40, 2, 93), 1.6);
  const moss = stretch(fbm(S, 5, 5, 3, 94), 2.4);
  const rnd = mulberry32(95);
  const col = new Img(S), bump = new Img(S);
  const dirt = rgb('#4c4337');
  const J = 3.2;
  const tPal = randTable(cf.count, 1, 91), tVal = randTable(cf.count, 2, 91);
  for (let i = 0; i < S * S; i++) {
    const id = cf.id[i];
    const e = cf.edge[i] + (warp[i] - 0.5) * 5;
    const nn = rnd();
    if (e < J) {
      const f = 0.8 + 0.35 * surf[i] * (0.9 + nn * 0.2);
      col.set(i, dirt[0] * f, dirt[1] * f, dirt[2] * f);
      const m = smooth(0.62, 0.82, moss[i]);
      col.mix(i, MOSS[0], MOSS[1] + 0.05, MOSS[2], m * 0.7);
      bump.gray(i, 0.06 + 0.06 * surf[i]);
      continue;
    }
    const p = COBBLES[Math.floor(tPal[id] * COBBLES.length)];
    const t = smooth(J, J + 13, e);
    const v = 0.86 + 0.26 * tVal[id];
    const f = v * (0.66 + 0.34 * t) * (0.9 + 0.2 * surf[i]) * (0.93 + 0.14 * nn);
    col.set(i, p[0] * f, p[1] * f, p[2] * f);
    bump.gray(i, 0.25 + 0.65 * Math.sqrt(t) + (surf[i] - 0.5) * 0.15);
  }
  return finish(col.toCanvas(), bump.toCanvas());
}

/** Bodenplatten (Innenräume, Tempel, Gruft): unregelmäßige Formate, Fase, Abnutzung, Risse, Schmutz in Fugen */
export function flagstoneTexture(): TexturePair {
  const S = 512;
  const rowsH: number[] = [];
  {
    const r = mulberry32(101);
    let y = 0;
    while (y < S) {
      let h = 100 + r() * 60;
      if (S - (y + h) < 90) h = S - y;
      rowsH.push(Math.min(h, S - y));
      y += h;
    }
  }
  const rowY = [0];
  for (const h of rowsH) rowY.push(rowY[rowY.length - 1] + h);
  const rowCuts = rowsH.map((_, k) => {
    const r = mulberry32(110 + k);
    const a = [0];
    let x = 0;
    while (x < S) {
      x += 90 + r() * 110;
      if (S - x < 80) x = S;
      a.push(Math.min(S, x));
    }
    return { a, off: r() * S };
  });
  const warp = fbm(S, 20, 20, 2, 102);
  const surf = stretch(fbm(S, 24, 24, 3, 103), 1.7);
  const stain = stretch(fbm(S, 3, 3, 3, 104), 2.2);
  const rnd = mulberry32(105);
  const col = new Img(S), bump = new Img(S);
  const base = rgb('#a69e90');
  const grout = rgb('#433c34');
  const J = 2.6;
  const tV = randTable(rowsH.length * 50, 1, 101), tHue = randTable(rowsH.length * 50, 2, 101);
  for (let y = 0; y < S; y++) {
    let rI = 0;
    while (rowY[rI + 1] <= y) rI++;
    const ly = y - rowY[rI], h = rowsH[rI];
    const { a, off } = rowCuts[rI];
    for (let x = 0; x < S; x++) {
      const i = y * S + x;
      const xs = (x + off) % S;
      let k = 1;
      while (a[k] < xs) k++;
      const lx = xs - a[k - 1], w = a[k] - a[k - 1];
      const id = rI * 50 + k;
      const e = Math.min(lx, w - lx, ly, h - ly) + (warp[i] - 0.5) * 6;
      const nn = rnd();
      if (e < J) {
        const f = 0.8 + 0.4 * surf[i];
        col.set(i, grout[0] * f, grout[1] * f, grout[2] * f);
        bump.gray(i, 0.1);
        continue;
      }
      const v = 0.82 + 0.3 * tV[id];
      const hue = (tHue[id] - 0.5) * 0.08;
      const t = smooth(J, J + 8, e);
      // Abnutzung: Mitte etwas heller und glatter
      const cx = (lx / w - 0.5) * 2, cy = (ly / h - 0.5) * 2;
      const polish = (1 - Math.min(1, cx * cx + cy * cy)) * 0.06;
      const f = v * (0.8 + 0.2 * t) * (0.88 + 0.22 * surf[i]) * (0.96 + 0.08 * nn) * (0.9 + 0.1 * stain[i]) + polish;
      col.set(i, (base[0] + hue) * f, base[1] * f, (base[2] - hue) * f);
      bump.gray(i, 0.45 + 0.35 * t + (surf[i] - 0.5) * 0.2);
    }
  }
  const c = col.toCanvas(), b = bump.toCanvas();
  cracks(c.getContext('2d')!, b.getContext('2d')!, S, mulberry32(106), 5, 8, 0.45);
  return finish(c, b);
}

// ───────────────────────── Metall, Stoff, Glas ─────────────────────────

/** Metall (Eisen/Messing): Hammerschlag-Dellen, feine Kratzer, dunklere Patina-Flecken */
export function metalTexture(): TexturePair {
  const S = 256;
  const cf = cells(S, 14, 14, 0.9, 121);
  const pat = stretch(fbm(S, 3, 3, 3, 122), 2.2);
  const rnd = mulberry32(123);
  const col = new Img(S), bump = new Img(S);
  const cellR = S / 14;
  const tV = randTable(cf.count, 1, 121);
  for (let i = 0; i < S * S; i++) {
    const dent = clamp01(cf.f1[i] / (cellR * 0.75));
    const nn = rnd();
    const v = (0.74 + 0.1 * dent + 0.08 * tV[cf.id[i]]) * (0.95 + 0.1 * nn) * (1 - 0.18 * smooth(0.6, 0.95, pat[i]));
    col.set(i, v, v * 1.01, v * 1.03);
    bump.gray(i, 0.3 + 0.5 * dent * dent + (nn - 0.5) * 0.08);
  }
  const c = col.toCanvas(), b = bump.toCanvas();
  const cc = c.getContext('2d')!;
  const r = mulberry32(124);
  for (let k = 0; k < 40; k++) {
    const x = r() * S, y = r() * S, a = r() * Math.PI, l = 6 + r() * 22;
    strokeWrapped(cc, S, [[x, y], [x + Math.cos(a) * l, y + Math.sin(a) * l]], `rgba(255,255,255,${0.12 + r() * 0.12})`, 0.6);
  }
  return finish(c, b);
}

/** Grobes Leinen: Leinwandbindung mit ungleich starken Fäden, leichter Schmutz */
export function fabricTexture(): TexturePair {
  const S = 256;
  const dirt = stretch(fbm(S, 3, 3, 3, 131), 2);
  const col = new Img(S), bump = new Img(S);
  const colV = Array.from({ length: S / 2 }, (_, k) => 0.9 + 0.12 * hash01(k, 1, 131));
  const rowV = Array.from({ length: S / 2 }, (_, k) => 0.9 + 0.12 * hash01(k, 2, 131));
  const rnd = mulberry32(132);
  const base = rgb('#ebe6dd');
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const i = y * S + x;
      const cx = x >> 1, cy = y >> 1;
      const warpTop = ((cx + cy) & 1) === 0;
      const th = warpTop ? colV[cx] : rowV[cy];
      const sub = warpTop ? (x & 1) : (y & 1);
      const f = th * (sub ? 0.93 : 1.0) * (0.95 + 0.05 * rnd()) * (0.93 + 0.07 * dirt[i]);
      col.set(i, base[0] * f, base[1] * f, base[2] * f);
      bump.gray(i, (warpTop ? 0.62 : 0.5) + (sub ? -0.12 : 0.06));
    }
  }
  return finish(col.toCanvas(), bump.toCanvas());
}

/** Butzen-/Rechteckscheiben mit Bleiruten; jede Scheibe leicht anders (altes, gewelltes Glas). Auch Leuchtmaske. */
export function windowGlassTexture(): TexturePair {
  const S = 128;
  const n = 4;
  const pw = S / n;
  const col = new Img(S), bump = new Img(S);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const i = y * S + x;
      const ci = Math.floor(x / pw), cj = Math.floor(y / pw);
      const lx = x - ci * pw, ly = y - cj * pw;
      const e = Math.min(lx, pw - lx, ly, pw - ly);
      if (e < 1.6) {
        col.gray(i, 0.16);
        bump.gray(i, 0.8);
        continue;
      }
      const id = cj * n + ci;
      const v = 0.8 + 0.18 * hash01(id, 1, 141);
      // Welle + diagonaler Glanz
      const wave = Math.sin((lx + ly * 0.4) * 0.35 + hash01(id, 2, 141) * 6) * 0.04;
      const gl = (1 - Math.abs((lx - ly) / pw)) * 0.06;
      const f = clamp01(v + wave + gl - (1 - smooth(1.6, 4, e)) * 0.15);
      col.set(i, f, f, f * 0.98);
      bump.gray(i, 0.5 + wave * 2);
    }
  }
  return finish(col.toCanvas(), bump.toCanvas());
}
