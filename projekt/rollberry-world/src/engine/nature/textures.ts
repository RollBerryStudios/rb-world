import * as THREE from 'three';
import { mulberry32 } from '../../core/math';

/**
 * Prozedurale Texturen des Natur-Moduls (Canvas/DataTexture, nahtlos kachelbar).
 * Alle Funktionen sind gecacht – mehrfacher Aufruf liefert dieselbe Textur.
 */

const cache = new Map<string, THREE.Texture>();

function cached<T extends THREE.Texture>(key: string, make: () => T): T {
  let t = cache.get(key) as T | undefined;
  if (!t) {
    t = make();
    cache.set(key, t);
  }
  return t;
}

function makeCanvas(w: number, h = w): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d', { willReadFrequently: true })!];
}

/** Nahtlos kachelndes fBm-Wertrauschen (0..1), Größe S×S, Grundperiode `period` Zellen */
export function tileNoise(S: number, period: number, octaves: number, seed: number): Float32Array {
  const out = new Float32Array(S * S);
  const rnd = mulberry32(seed);
  let amp = 1;
  let norm = 0;
  let p = period;
  for (let o = 0; o < octaves; o++) {
    const grid = new Float32Array(p * p);
    for (let i = 0; i < grid.length; i++) grid[i] = rnd();
    for (let y = 0; y < S; y++) {
      const fy = (y / S) * p;
      const y0 = Math.floor(fy);
      const ty = fy - y0;
      const sy = ty * ty * (3 - 2 * ty);
      const ya = y0 % p, yb = (y0 + 1) % p;
      for (let x = 0; x < S; x++) {
        const fx = (x / S) * p;
        const x0 = Math.floor(fx);
        const tx = fx - x0;
        const sx = tx * tx * (3 - 2 * tx);
        const xa = x0 % p, xb = (x0 + 1) % p;
        const a = grid[ya * p + xa], b = grid[ya * p + xb], c = grid[yb * p + xa], d = grid[yb * p + xb];
        out[y * S + x] += amp * (a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy);
      }
    }
    norm += amp;
    amp *= 0.5;
    p *= 2;
  }
  for (let i = 0; i < out.length; i++) out[i] /= norm;
  return out;
}

function dataTex(data: Uint8Array, S: number, srgb: boolean): THREE.DataTexture {
  const t = new THREE.DataTexture(data, S, S, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

function canvasTex(c: HTMLCanvasElement, srgb = true, repeat = true): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

/** Zeichnet mit Wrap-Around (für kachelbare Canvas-Texturen) */
function wrapDraw(S: number, x: number, y: number, r: number, f: (ox: number, oy: number) => void) {
  for (const ox of [-S, 0, S]) {
    if (x + ox < -r || x + ox > S + r) continue;
    for (const oy of [-S, 0, S]) {
      if (y + oy < -r || y + oy > S + r) continue;
      f(x + ox, y + oy);
    }
  }
}

/**
 * Gelände-Detailtextur (Daten, linear): R = Grashalm-Muster, G = Erde/Kiesel-Muster,
 * B = weiches Makro-Rauschen, A = feines Rauschen. Werte um 0.5 zentriert.
 */
export function terrainDetailTexture(): THREE.DataTexture {
  return cached('terrainDetail', () => {
    const S = 256;
    const rnd = mulberry32(501);
    // Gras: viele kurze Halmstriche
    const [gc, g] = makeCanvas(S);
    g.fillStyle = 'rgb(128,128,128)';
    g.fillRect(0, 0, S, S);
    for (let i = 0; i < 5200; i++) {
      const x = rnd() * S, y = rnd() * S;
      const len = 3 + rnd() * 7;
      const ang = -Math.PI / 2 + (rnd() - 0.5) * 1.3;
      const v = rnd() < 0.5 ? 60 + rnd() * 50 : 170 + rnd() * 70;
      g.strokeStyle = `rgba(${v | 0},${v | 0},${v | 0},${0.35 + rnd() * 0.45})`;
      g.lineWidth = 0.8 + rnd() * 0.9;
      wrapDraw(S, x, y, len, (px, py) => {
        g.beginPath();
        g.moveTo(px, py);
        g.lineTo(px + Math.cos(ang) * len, py + Math.sin(ang) * len);
        g.stroke();
      });
    }
    // Erde: Klumpen und Kiesel
    const [sc, s] = makeCanvas(S);
    s.fillStyle = 'rgb(128,128,128)';
    s.fillRect(0, 0, S, S);
    for (let i = 0; i < 1400; i++) {
      const x = rnd() * S, y = rnd() * S;
      const r = 0.8 + rnd() * rnd() * 5;
      const v = rnd() < 0.55 ? 70 + rnd() * 50 : 160 + rnd() * 80;
      s.fillStyle = `rgba(${v | 0},${v | 0},${v | 0},${0.5 + rnd() * 0.4})`;
      const rot = rnd() * Math.PI;
      wrapDraw(S, x, y, r, (px, py) => {
        s.beginPath();
        s.ellipse(px, py, r, r * (0.6 + rnd() * 0.4), rot, 0, Math.PI * 2);
        s.fill();
      });
    }
    const gd = g.getImageData(0, 0, S, S).data;
    const sd = s.getImageData(0, 0, S, S).data;
    const macro = tileNoise(S, 4, 4, 77);
    const fine = tileNoise(S, 32, 2, 78);
    const data = new Uint8Array(S * S * 4);
    for (let i = 0; i < S * S; i++) {
      data[i * 4] = gd[i * 4];
      data[i * 4 + 1] = sd[i * 4];
      data[i * 4 + 2] = Math.max(0, Math.min(255, (macro[i] - 0.5) * 2.2 * 127 + 128));
      data[i * 4 + 3] = Math.max(0, Math.min(255, fine[i] * 255));
    }
    return dataTex(data, S, false);
  });
}

/**
 * Erde/Kies für Wege (sRGB, neutral hell, Alpha = Rauschen 0.5..1 für unregelmäßige Ränder).
 * LOOK N2: feiner Sand, kleine Kiesel mit Licht-/Schattenkante (plastisch statt dunkler Tupfen), vereinzelte
 * größere Steine, Trittspuren und feine Risse.
 */
export function dirtTexture(): THREE.CanvasTexture {
  return cached('dirt', () => {
    const S = 256;
    const rnd = mulberry32(602);
    const [c, x] = makeCanvas(S);
    x.fillStyle = '#d4c8b2';
    x.fillRect(0, 0, S, S);
    const blot = tileNoise(S, 6, 4, 603);
    const grain = tileNoise(S, 64, 2, 605);
    const img = x.getImageData(0, 0, S, S);
    for (let i = 0; i < S * S; i++) {
      const f = (0.84 + blot[i] * 0.26) * (0.94 + grain[i] * 0.12);
      img.data[i * 4] *= f;
      img.data[i * 4 + 1] *= f * 0.995;
      img.data[i * 4 + 2] *= f * 0.97;
    }
    x.putImageData(img, 0, 0);
    // Kiesel: Schatten unten rechts, Körper, Glanzlicht oben links
    const pebble = (px: number, py: number, r: number, tone: number, rot: number, sq: number) => {
      wrapDraw(S, px, py, r + 2, (qx, qy) => {
        x.fillStyle = `rgba(70,58,44,${0.28 + rnd() * 0.12})`;
        x.beginPath();
        x.ellipse(qx + r * 0.25, qy + r * 0.3, r, r * sq, rot, 0, Math.PI * 2);
        x.fill();
        const v = tone;
        x.fillStyle = `rgb(${(v * 1.0) | 0},${(v * 0.97) | 0},${(v * 0.92) | 0})`;
        x.beginPath();
        x.ellipse(qx, qy, r, r * sq, rot, 0, Math.PI * 2);
        x.fill();
        x.fillStyle = `rgba(255,250,240,${0.18 + rnd() * 0.15})`;
        x.beginPath();
        x.ellipse(qx - r * 0.3, qy - r * 0.3, r * 0.45, r * sq * 0.4, rot, 0, Math.PI * 2);
        x.fill();
      });
    };
    for (let i = 0; i < 1100; i++) {
      const r = 0.5 + rnd() * rnd() * 2.2;
      pebble(rnd() * S, rnd() * S, r, 150 + rnd() * 85, rnd() * 3, 0.6 + rnd() * 0.35);
    }
    for (let i = 0; i < 26; i++) {
      const r = 2.6 + rnd() * 2.6;
      pebble(rnd() * S, rnd() * S, r, 140 + rnd() * 70, rnd() * 3, 0.55 + rnd() * 0.35);
    }
    // feine Risse/Spuren
    for (let i = 0; i < 60; i++) {
      x.strokeStyle = `rgba(90,78,62,${0.1 + rnd() * 0.12})`;
      x.lineWidth = 0.6 + rnd();
      const px = rnd() * S, py = rnd() * S;
      wrapDraw(S, px, py, 20, (qx, qy) => {
        x.beginPath();
        x.moveTo(qx, qy);
        x.quadraticCurveTo(qx + (rnd() - 0.5) * 16, qy + (rnd() - 0.5) * 16, qx + (rnd() - 0.5) * 26, qy + (rnd() - 0.5) * 26);
        x.stroke();
      });
    }
    const a = tileNoise(S, 8, 3, 604);
    const im2 = x.getImageData(0, 0, S, S);
    for (let i = 0; i < S * S; i++) im2.data[i * 4 + 3] = Math.round((0.45 + a[i] * 0.55) * 255);
    x.putImageData(im2, 0, 0);
    return canvasTex(c);
  });
}

/** Kopfsteinpflaster für den Marktplatz (Alpha: Steine 1, Fugen ~0.55 → Steine „zerfallen“ am Rand) */
export function plazaCobbleTexture(): THREE.CanvasTexture {
  return cached('plazaCobble', () => {
    const S = 512;
    const rnd = mulberry32(705);
    const [c, x] = makeCanvas(S);
    const [mc, m] = makeCanvas(S);
    x.fillStyle = '#5d564c';
    x.fillRect(0, 0, S, S);
    m.fillStyle = '#000';
    m.fillRect(0, 0, S, S);
    const cell = 32;
    const n = S / cell;
    const palette = ['#a59d90', '#9c9384', '#b1a898', '#8f887c', '#a89a86', '#9a958c', '#b8ad9a'];
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const cx = (i + 0.5 + (j % 2) * 0.5) * cell + (rnd() - 0.5) * 6;
        const cy = (j + 0.5) * cell + (rnd() - 0.5) * 6;
        const w = cell * (0.40 + rnd() * 0.06);
        const h = cell * (0.38 + rnd() * 0.07);
        const rot = (rnd() - 0.5) * 0.4;
        const col = palette[Math.floor(rnd() * palette.length)];
        wrapDraw(S, cx, cy, cell, (px, py) => {
          // Stein mit leicht gerundeten Kanten und Licht von oben
          x.save();
          x.translate(px, py);
          x.rotate(rot);
          const grd = x.createRadialGradient(-w * 0.25, -h * 0.3, 1, 0, 0, w * 1.2);
          grd.addColorStop(0, col);
          grd.addColorStop(1, shadeHex(col, 0.72));
          x.fillStyle = grd;
          roundRect(x, -w, -h, w * 2, h * 2, Math.min(w, h) * 0.55);
          x.fill();
          x.restore();
          m.save();
          m.translate(px, py);
          m.rotate(rot);
          m.fillStyle = '#fff';
          roundRect(m, -w, -h, w * 2, h * 2, Math.min(w, h) * 0.55);
          m.fill();
          m.restore();
        });
      }
    }
    // Schmutz/Moos in den Fugen + Flecken
    const blot = tileNoise(S, 8, 4, 706);
    const img = x.getImageData(0, 0, S, S);
    const mask = m.getImageData(0, 0, S, S).data;
    for (let i = 0; i < S * S; i++) {
      const f = 0.86 + blot[i] * 0.26;
      const stone = mask[i * 4] / 255;
      img.data[i * 4] *= f;
      img.data[i * 4 + 1] *= f * (stone > 0.5 ? 1 : 1.04);
      img.data[i * 4 + 2] *= f * 0.96;
      img.data[i * 4 + 3] = Math.round((0.5 + 0.5 * stone) * 255);
    }
    x.putImageData(img, 0, 0);
    return canvasTex(c);
  });
}

/** Ackerfurchen (u quer zu den Furchen, 4 Furchen pro Kachel), neutral – Farbe kommt aus Vertexfarben */
export function furrowTexture(): THREE.CanvasTexture {
  return cached('furrow', () => {
    const S = 256;
    const rnd = mulberry32(808);
    const [c, x] = makeCanvas(S);
    const img = x.createImageData(S, S);
    const n = tileNoise(S, 8, 4, 809);
    const fine = tileNoise(S, 64, 2, 810);
    for (let py = 0; py < S; py++) {
      for (let px = 0; px < S; px++) {
        const i = py * S + px;
        const wob = (n[i] - 0.5) * 0.12;
        const ph = ((px / S) * 4 + wob) % 1;
        const ridge = 0.5 - 0.5 * Math.cos(ph * Math.PI * 2); // 0 in der Rinne, 1 auf dem Kamm
        const lit = Math.sin(ph * Math.PI * 2) * 0.12; // eine Flanke heller
        const v = (0.62 + ridge * 0.38 + lit) * (0.85 + fine[i] * 0.3);
        img.data[i * 4] = Math.min(255, v * 205);
        img.data[i * 4 + 1] = Math.min(255, v * 196);
        img.data[i * 4 + 2] = Math.min(255, v * 184);
        img.data[i * 4 + 3] = 255;
      }
    }
    x.putImageData(img, 0, 0);
    // Erdklumpen
    for (let i = 0; i < 500; i++) {
      const px = rnd() * S, py = rnd() * S, r = 0.8 + rnd() * 2.2;
      x.fillStyle = rnd() < 0.5 ? 'rgba(70,56,44,0.45)' : 'rgba(230,220,200,0.35)';
      wrapDraw(S, px, py, r, (qx, qy) => {
        x.beginPath();
        x.arc(qx, qy, r, 0, Math.PI * 2);
        x.fill();
      });
    }
    return canvasTex(c);
  });
}

/** Weizen-Karte (Halme, Blätter, nickende Ähren mit Grannen; Alpha). Hinten dunkle, vorn helle Halme */
export function wheatTexture(): THREE.DataTexture {
  return cached('wheat', () => {
    const W = 512, H = 512;
    const rnd = mulberry32(909);
    const [c, x] = makeCanvas(W, H);
    x.clearRect(0, 0, W, H);
    x.lineCap = 'round';
    const N = 30;
    for (let i = 0; i < N; i++) {
      const depth = i / (N - 1);
      const tone = 0.58 + depth * 0.42 + (rnd() - 0.5) * 0.1;
      const rgb = (r: number, g: number, b: number, a = 1) => `rgba(${Math.min(255, r * tone) | 0},${Math.min(255, g * tone) | 0},${Math.min(255, b * tone) | 0},${a})`;
      const bx = 26 + rnd() * (W - 52);
      const top = 44 + rnd() * 120 + (1 - depth) * 20;
      const lean = (rnd() - 0.5) * 60;
      const tx = Math.max(22, Math.min(W - 22, bx + lean));
      // Halm
      x.strokeStyle = rgb(206, 168, 88);
      x.lineWidth = 3.6;
      x.beginPath();
      x.moveTo(bx, H + 4);
      x.quadraticCurveTo(bx + lean * 0.15, (H + top) / 2, tx, top + 62);
      x.stroke();
      // schmales, abknickendes Blatt
      if (rnd() < 0.75) {
        const ly = H * (0.5 + rnd() * 0.3), s = rnd() < 0.5 ? -1 : 1, l = 34 + rnd() * 40;
        const lx = bx + (tx - bx) * 0.25;
        x.fillStyle = rgb(186, 158, 78);
        x.beginPath();
        x.moveTo(lx, ly + 5);
        x.quadraticCurveTo(lx + s * l * 0.4, ly - 44, lx + s * l, ly - 14);
        x.quadraticCurveTo(lx + s * l * 0.4, ly - 32, lx, ly - 5);
        x.fill();
      }
      // Ähre: Körner in zwei Reihen, jedes mit Lichtkante
      x.save();
      x.translate(tx, top + 64);
      x.rotate(Math.atan2(lean, H - top) * 0.9 + (rnd() - 0.5) * 0.25);
      x.strokeStyle = rgb(246, 220, 148, 0.95);
      x.lineWidth = 1.5;
      for (let k = 0; k < 9; k++) {
        const s = k % 2 ? 1 : -1;
        x.beginPath();
        x.moveTo(s * 4, -k * 7);
        x.lineTo(s * (9 + rnd() * 9), -k * 7 - 34 - rnd() * 12);
        x.stroke();
      }
      for (let k = 0; k < 9; k++) {
        const yy = -k * 7, w = 5.6 * (1 - Math.abs(k - 3.4) * 0.07);
        for (const s of [-1, 1]) {
          x.fillStyle = rgb(170, 124, 52);
          x.beginPath();
          x.ellipse(s * 4.6, yy + (s > 0 ? -3 : 0), w, 8.4, s * 0.38, 0, Math.PI * 2);
          x.fill();
          x.fillStyle = rgb(238, 196, 104);
          x.beginPath();
          x.ellipse(s * 4.4 - 0.8, yy + (s > 0 ? -4 : -1), w * 0.72, 6.8, s * 0.38, 0, Math.PI * 2);
          x.fill();
        }
      }
      x.restore();
    }
    // dunklere, grünlich-braune Basis
    const g = x.createLinearGradient(0, H * 0.4, 0, H);
    g.addColorStop(0, 'rgba(70,54,20,0)');
    g.addColorStop(1, 'rgba(58,46,18,0.72)');
    x.globalCompositeOperation = 'source-atop';
    x.fillStyle = g;
    x.fillRect(0, 0, W, H);
    // als Datentextur: durchsichtige Bildpunkte behalten Strohfarbe (eine Leinwand verlöre sie und gäbe Säume)
    const d = x.getImageData(0, 0, W, H).data;
    const out = new Uint8Array(W * H * 4);
    for (let j = 0; j < H; j++) {
      const v = j / H;
      const bg = [196 - 96 * v, 156 - 78 * v, 78 - 44 * v];
      for (let i = 0; i < W; i++) {
        const a = (j * W + i) * 4, b = ((H - 1 - j) * W + i) * 4;
        const f = Math.min(1, d[a + 3] / 128);
        for (let k = 0; k < 3; k++) out[b + k] = bg[k] + (d[a + k] - bg[k]) * f;
        out[b + 3] = d[a + 3];
      }
    }
    const t = new THREE.DataTexture(out, W, H, THREE.RGBAFormat);
    t.colorSpace = THREE.SRGBColorSpace;
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.needsUpdate = true;
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    t.anisotropy = 4;
    return t;
  });
}

/** Farnwedel (doppelt gefiedert, Alpha); Basis unten, Spitze oben. Fiederblättchen mit Lappen, zur Spitze heller */
export function fernTexture(): THREE.CanvasTexture {
  return cached('fern', () => {
    const W = 128, H = 256;
    const [c, x] = makeCanvas(W, H);
    x.clearRect(0, 0, W, H);
    const cx = W / 2;
    const n = 17;
    for (let i = 0; i < n; i++) {
      const t = i / n;
      const y = H - 16 - t * (H - 26);
      const len = (Math.sin((1 - t) * Math.PI * 0.85 + 0.25) * 0.9 + 0.1) * (W * 0.47);
      for (const side of [-1, 1]) {
        const tone = (0.86 + ((i * 7 + (side > 0 ? 3 : 0)) % 5) * 0.045) * (0.9 + t * 0.22);
        const r = (88 * tone) | 0, g = (138 * tone) | 0, b = (56 * tone) | 0;
        // Fieder: Reihe kleiner Lappen entlang einer leicht gebogenen Achse
        const lobes = Math.max(3, Math.round(len / 4.2));
        for (let k = 0; k < lobes; k++) {
          const u = (k + 0.5) / lobes;
          const lx = cx + side * len * u;
          const ly = y - 3 - u * (8 + len * 0.12) + u * u * 4;
          const lr = (1 - u * 0.6) * 3.4 + 0.8;
          x.fillStyle = `rgb(${(r * (0.92 + u * 0.12)) | 0},${(g * (0.92 + u * 0.12)) | 0},${(b * (0.95 + u * 0.1)) | 0})`;
          x.beginPath();
          x.ellipse(lx, ly - lr * 0.3, lr * 0.85, lr * 1.25, side * 0.6, 0, Math.PI * 2);
          x.fill();
        }
        // Fiederachse
        x.strokeStyle = `rgba(52,80,30,0.75)`;
        x.lineWidth = 0.9;
        x.beginPath();
        x.moveTo(cx, y + 2);
        x.quadraticCurveTo(cx + side * len * 0.5, y - 6, cx + side * len * 0.98, y - 9 - len * 0.12);
        x.stroke();
      }
    }
    // Mittelrippe
    x.strokeStyle = '#4a6528';
    x.lineWidth = 2.2;
    x.beginPath();
    x.moveTo(cx, H);
    x.lineTo(cx, 8);
    x.stroke();
    const t = canvasTex(c, true, false);
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    return t;
  });
}

/** Weicher Rauchball (Graustufen + Alpha) */
export function smokeTexture(): THREE.CanvasTexture {
  return cached('smoke', () => {
    const S = 128;
    const rnd = mulberry32(1111);
    const [c, x] = makeCanvas(S);
    x.clearRect(0, 0, S, S);
    for (let i = 0; i < 16; i++) {
      const a = rnd() * Math.PI * 2;
      const d = rnd() * S * 0.17;
      const px = S / 2 + Math.cos(a) * d, py = S / 2 + Math.sin(a) * d;
      const r = S * (0.16 + rnd() * 0.16);
      const g = x.createRadialGradient(px, py, 0, px, py, r);
      const v = 200 + rnd() * 55;
      g.addColorStop(0, `rgba(${v | 0},${v | 0},${v | 0},0.32)`);
      g.addColorStop(0.6, `rgba(${v | 0},${v | 0},${v | 0},0.12)`);
      g.addColorStop(1, `rgba(${v | 0},${v | 0},${v | 0},0)`);
      x.fillStyle = g;
      x.fillRect(0, 0, S, S);
    }
    const t = canvasTex(c, true, false);
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    return t;
  });
}

/** Wasser: kachelbare Normalenkarte (RGB, linear) + Höhe im Alpha-Kanal */
export function waterNormalTexture(): THREE.DataTexture {
  return cached('waterNormal', () => {
    const S = 128;
    const rnd = mulberry32(1212);
    const h = new Float32Array(S * S);
    const waves: [number, number, number, number][] = [];
    for (let i = 0; i < 14; i++) {
      const kx = Math.round((rnd() - 0.5) * 10);
      const ky = Math.round(1 + rnd() * 7) * (rnd() < 0.5 ? 1 : -1);
      waves.push([kx, ky, rnd() * Math.PI * 2, 1 / Math.hypot(kx, ky)]);
    }
    const n = tileNoise(S, 8, 3, 1213);
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        let v = 0;
        for (const [kx, ky, ph, a] of waves) v += Math.sin(((kx * x + ky * y) / S) * Math.PI * 2 + ph) * a;
        h[y * S + x] = v * 0.35 + (n[y * S + x] - 0.5) * 1.6;
      }
    }
    let mn = Infinity, mx = -Infinity;
    for (const v of h) { mn = Math.min(mn, v); mx = Math.max(mx, v); }
    const data = new Uint8Array(S * S * 4);
    const H = (x: number, y: number) => h[((y + S) % S) * S + ((x + S) % S)];
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const dx = (H(x + 1, y) - H(x - 1, y)) * 2.2;
        const dy = (H(x, y + 1) - H(x, y - 1)) * 2.2;
        const l = Math.hypot(dx, dy, 1);
        const i = (y * S + x) * 4;
        data[i] = ((-dx / l) * 0.5 + 0.5) * 255;
        data[i + 1] = ((-dy / l) * 0.5 + 0.5) * 255;
        data[i + 2] = ((1 / l) * 0.5 + 0.5) * 255;
        data[i + 3] = ((H(x, y) - mn) / (mx - mn)) * 255;
      }
    }
    return dataTex(data, S, false);
  });
}

function roundRect(x: CanvasRenderingContext2D, px: number, py: number, w: number, h: number, r: number) {
  x.beginPath();
  x.moveTo(px + r, py);
  x.lineTo(px + w - r, py);
  x.quadraticCurveTo(px + w, py, px + w, py + r);
  x.lineTo(px + w, py + h - r);
  x.quadraticCurveTo(px + w, py + h, px + w - r, py + h);
  x.lineTo(px + r, py + h);
  x.quadraticCurveTo(px, py + h, px, py + h - r);
  x.lineTo(px, py + r);
  x.quadraticCurveTo(px, py, px + r, py);
  x.closePath();
}

function shadeHex(hex: string, f: number): string {
  const c = new THREE.Color(hex);
  c.multiplyScalar(f);
  return `#${c.getHexString()}`;
}

export function disposeNatureTextures(): void {
  for (const t of cache.values()) t.dispose();
  cache.clear();
}
