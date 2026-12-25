import * as THREE from 'three';
import { mulberry32 } from '../../core/math';
import { makeCanvas } from './texgen';

/**
 * Teil B2 – prozedurale Canvas-Texturen für Requisiten & Innenräume
 * (Schrift auf Papier/Holz, Landkarte, Teppiche, Buntglas, Runen, Spinnweben, Lichtbahnen, Wasserstrahlen).
 * Alle Texturen werden einmal erzeugt und gecacht.
 */

const cache = new Map<string, THREE.CanvasTexture>();

function make(key: string, w: number, h: number, draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void, srgb = true, repeat = false): THREE.CanvasTexture {
  const hit = cache.get(key);
  if (hit) return hit;
  const c = makeCanvas(w, h);
  const ctx = c.getContext('2d')!;
  draw(ctx, w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  cache.set(key, t);
  return t;
}

function scribbleLines(ctx: CanvasRenderingContext2D, rnd: () => number, x0: number, y0: number, x1: number, y1: number, lh: number, color: string, width = 1.4) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  for (let y = y0; y < y1; y += lh) {
    let x = x0 + rnd() * 4;
    const end = x1 - rnd() * (x1 - x0) * (rnd() < 0.2 ? 0.5 : 0.1);
    while (x < end) {
      const wl = 6 + rnd() * 22;
      ctx.beginPath();
      ctx.moveTo(x, y);
      const steps = Math.max(2, Math.floor(wl / 3));
      for (let i = 1; i <= steps; i++) {
        ctx.lineTo(x + (wl * i) / steps, y + (rnd() - 0.5) * lh * 0.35);
      }
      ctx.stroke();
      x += wl + 4 + rnd() * 5;
    }
  }
}

function parchment(ctx: CanvasRenderingContext2D, w: number, h: number, rnd: () => number, base = '#e8dcbc') {
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < 26; i++) {
    const g = ctx.createRadialGradient(rnd() * w, rnd() * h, 0, rnd() * w, rnd() * h, 20 + rnd() * 70);
    g.addColorStop(0, 'rgba(150,110,60,0.12)');
    g.addColorStop(1, 'rgba(150,110,60,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }
  const e = ctx.createLinearGradient(0, 0, w, 0);
  e.addColorStop(0, 'rgba(120,80,40,0.25)');
  e.addColorStop(0.08, 'rgba(120,80,40,0)');
  e.addColorStop(0.92, 'rgba(120,80,40,0)');
  e.addColorStop(1, 'rgba(120,80,40,0.25)');
  ctx.fillStyle = e;
  ctx.fillRect(0, 0, w, h);
}

/** Pergament mit handschriftlichen Zeilen */
export function writingTexture(): THREE.CanvasTexture {
  return make('writing', 256, 256, (ctx, w, h) => {
    const rnd = mulberry32(501);
    parchment(ctx, w, h, rnd);
    ctx.fillStyle = '#5a2a14';
    ctx.fillRect(22, 20, 20, 24); // Initiale
    scribbleLines(ctx, rnd, 50, 30, w - 22, 46, 12, '#3a2614', 1.6);
    scribbleLines(ctx, rnd, 22, 58, w - 22, h - 24, 13, '#3a2a1a', 1.3);
  });
}

/** Holzschild mit eingebrannter Schrift */
export function signTexture(): THREE.CanvasTexture {
  return make('sign', 256, 128, (ctx, w, h) => {
    const rnd = mulberry32(502);
    ctx.fillStyle = '#9a7650';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 60; i++) {
      ctx.strokeStyle = `rgba(70,45,25,${0.15 + rnd() * 0.2})`;
      ctx.lineWidth = 1;
      const y = rnd() * h;
      ctx.beginPath();
      ctx.moveTo(0, y);
      for (let x = 0; x <= w; x += 16) ctx.lineTo(x, y + Math.sin(x * 0.04 + i) * 2);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(50,30,15,0.7)';
    ctx.lineWidth = 6;
    ctx.strokeRect(5, 5, w - 10, h - 10);
    scribbleLines(ctx, rnd, 22, 32, w - 22, h - 20, 22, '#2a1808', 3.2);
  });
}

/** Handgezeichnete Talkarte */
export function mapTexture(): THREE.CanvasTexture {
  return make('map', 512, 352, (ctx, w, h) => {
    const rnd = mulberry32(503);
    parchment(ctx, w, h, rnd, '#e4d4ac');
    const S = (x: number, z: number): [number, number] => [w * 0.5 + x * 1.35, h * 0.5 + z * 1.15];
    // Wald
    for (let i = 0; i < 160; i++) {
      const x = 60 + rnd() * 120;
      const z = -150 + rnd() * 140;
      const [px, py] = S(x, z);
      ctx.fillStyle = `rgba(60,100,50,${0.35 + rnd() * 0.3})`;
      ctx.beginPath();
      ctx.arc(px, py, 4 + rnd() * 4, 0, Math.PI * 2);
      ctx.fill();
    }
    for (let i = 0; i < 90; i++) {
      const x = -170 + rnd() * 220;
      const z = -150 + rnd() * 40;
      const [px, py] = S(x, z);
      ctx.fillStyle = `rgba(50,90,45,${0.3 + rnd() * 0.3})`;
      ctx.beginPath();
      ctx.arc(px, py, 3 + rnd() * 4, 0, Math.PI * 2);
      ctx.fill();
    }
    // Fluss
    const river: [number, number][] = [[64, -250], [58, -150], [48, -105], [40, -70], [38, -40], [42, -10], [46, 8], [44, 30], [36, 60], [29, 95], [30, 130], [38, 170]];
    ctx.strokeStyle = '#4a7aa8';
    ctx.lineWidth = 7;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    river.forEach(([x, z], i) => {
      const [px, py] = S(x, z);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.stroke();
    // Wege
    ctx.strokeStyle = '#7a5a34';
    ctx.lineWidth = 2.5;
    ctx.setLineDash([6, 4]);
    const roads: [number, number][][] = [
      [[-175, 1], [-12, 0], [36, 6], [86, -3], [175, 47]],
      [[86, -3], [101, -61], [108, -88], [128, -129]],
      [[-7, 11], [-46, 57], [-100, 96]],
      [[7, 11], [13, 50], [17, 77]],
      [[3, -12], [4, -40]],
    ];
    for (const r of roads) {
      ctx.beginPath();
      r.forEach(([x, z], i) => {
        const [px, py] = S(x, z);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();
    }
    ctx.setLineDash([]);
    // Orte
    const dot = (x: number, z: number, r: number, col: string) => {
      const [px, py] = S(x, z);
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#3a2010';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    };
    dot(0, -5, 11, '#b04a30');
    dot(-104, 102, 7, '#c8a040');
    dot(18, 77, 5, '#c8a040');
    dot(105, -75, 6, '#8ab0d8');
    // Ruine
    {
      const [px, py] = S(128, -140);
      ctx.strokeStyle = '#3a2a20';
      ctx.lineWidth = 2;
      ctx.strokeRect(px - 8, py - 8, 16, 16);
      ctx.beginPath();
      ctx.moveTo(px - 8, py - 8);
      ctx.lineTo(px + 8, py + 8);
      ctx.stroke();
    }
    // Hügel
    ctx.strokeStyle = '#6a5034';
    ctx.lineWidth = 1.5;
    for (const [x, z] of [[-130, -40], [-60, -110], [140, 110]] as [number, number][]) {
      const [px, py] = S(x, z);
      for (let k = 0; k < 3; k++) {
        ctx.beginPath();
        ctx.moveTo(px - 14 + k * 9, py + 4);
        ctx.lineTo(px - 8 + k * 9, py - 6);
        ctx.lineTo(px - 2 + k * 9, py + 4);
        ctx.stroke();
      }
    }
    // Windrose
    ctx.save();
    ctx.translate(w - 50, h - 52);
    ctx.fillStyle = '#7a3020';
    ctx.beginPath();
    ctx.moveTo(0, -28);
    ctx.lineTo(6, 0);
    ctx.lineTo(0, 28);
    ctx.lineTo(-6, 0);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#3a2a1a';
    ctx.beginPath();
    ctx.moveTo(-28, 0);
    ctx.lineTo(0, 5);
    ctx.lineTo(28, 0);
    ctx.lineTo(0, -5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    // Kartusche
    ctx.fillStyle = 'rgba(90,50,20,0.85)';
    ctx.fillRect(22, 16, 150, 26);
    scribbleLines(ctx, rnd, 30, 30, 165, 34, 10, '#f0e0b8', 2.2);
    ctx.strokeStyle = '#5a3a1a';
    ctx.lineWidth = 8;
    ctx.strokeRect(4, 4, w - 8, h - 8);
  });
}

const RUG_PALETTES = [
  { field: '#6e2e28', field2: '#7f3a30', border: '#2e3448', accent: '#b8934e', light: '#d6c7a2', dark: '#241c20' },
  { field: '#35506e', field2: '#40607e', border: '#6a3230', accent: '#b8954e', light: '#d8cdb0', dark: '#1e2632' },
  { field: '#47583c', field2: '#546848', border: '#5c3a28', accent: '#bba064', light: '#d4cba8', dark: '#22281c' },
];

/**
 * Geknüpfter Teppich: jedes Bildpunktpaar ist ein Knoten – Bordüre mit Ranken, gestuftes Medaillon, Blütenstreu;
 * gedeckte Wolltöne, ausgetretene Mitte, sichtbare Schussreihen.
 */
export function rugTexture(v: number): THREE.CanvasTexture {
  // Läufer (Muster 1) sind schmal und lang: eigenes Seitenverhältnis, drei Medaillons hintereinander
  const long = v % 3 === 1, N = long ? 84 : 144, M = long ? 296 : 100;
  return make(`rug${v}`, N * 3, M * 3, (ctx, w) => {
    const p = RUG_PALETTES[v % RUG_PALETTES.length];
    const rnd = mulberry32(600 + v);
    const px = w / N;
    const pal = { f: p.field, g: p.field2, b: p.border, a: p.accent, l: p.light, d: p.dark };
    type C = keyof typeof pal;
    const rgbOf = Object.fromEntries(Object.entries(pal).map(([k, c]) => [k, [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16))])) as Record<C, number[]>;
    // Vierfach gespiegelt: Muster nur im ersten Viertel beschrieben (x, y = Abstand vom Rand)
    const at = (i: number, j: number): C => {
      const x = Math.min(i, N - 1 - i), y = Math.min(j, M - 1 - j), e = Math.min(x, y), along = x < y ? y : x;
      if (e < 2) return 'd';
      if (e < 4) return 'a';
      if (e < 5) return 'd';
      if (e < 17) {
        // Hauptbordüre: Ranke mit Blüten im Wechsel
        const t = along % 14, q = e - 10.5, wave = Math.round(3 * Math.sin((along / 14) * Math.PI * 2));
        const flower = Math.abs(t - 3.5) + Math.abs(q - 2.5) < 3 || Math.abs(t - 10.5) + Math.abs(q + 2.5) < 3;
        if (flower) return Math.abs(t - 3.5) + Math.abs(q - 2.5) < 1.2 || Math.abs(t - 10.5) + Math.abs(q + 2.5) < 1.2 ? 'a' : 'l';
        return Math.abs(q - wave) < 0.9 ? 'g' : 'b';
      }
      if (e < 18) return 'd';
      if (e < 21) return (along >> 1) % 2 ? 'l' : 'a';
      if (e < 22) return 'd';
      const cx = Math.abs(i - (N - 1) / 2), cy = long ? Math.abs((j % (M / 3)) - (M / 3 - 1) / 2) : Math.abs(j - (M - 1) / 2);
      // gestuftes Medaillon
      const m = Math.floor(cx / 3) * 3 * (long ? 1.5 : 0.62) + Math.floor(cy / 3) * 3;
      if (m < 5) return 'a';
      if (m < 9) return 'b';
      if (m < 12) return 'l';
      if (m < 22) return (Math.floor(cx) + Math.floor(cy)) % 6 === 0 ? 'a' : 'b';
      if (m < 25) return 'a';
      if (m < 27) return 'd';
      // Eckzwickel
      const c = Math.floor((x - 22) / 3) * 3 + Math.floor((y - 22) / 3) * 3;
      if (c < 15) return c < 3 ? 'a' : c > 11 ? 'a' : (x + y) % 5 === 0 ? 'l' : 'b';
      // Blütenstreu im Feld
      const gx = ((x + 3) % 10) - 5, gy = ((y + 3 + (Math.floor((x + 3) / 10) % 2) * 5) % 10) - 5, r = Math.abs(gx) + Math.abs(gy);
      if (r === 0) return 'l';
      if (r === 1) return 'a';
      return (x * 3 + y * 5) % 11 < 2 ? 'g' : 'f';
    };
    for (let j = 0; j < M; j++) for (let i = 0; i < N; i++) {
      const c = rgbOf[at(i, j)], cx = i / N - 0.5, cy = j / M - 0.5;
      const worn = 1 + 0.12 * Math.exp(-(cx * cx + cy * cy) * 9), row = j % 2 ? 0.94 : 1.03, k = worn * row * (0.9 + rnd() * 0.2);
      ctx.fillStyle = `rgb(${c.map((q) => Math.min(255, Math.round(q * k + (worn - 1) * 60))).join(',')})`;
      ctx.fillRect(i * px, j * px, px, px);
      // Knoten: heller Kopf, dunkler Fuß
      ctx.fillStyle = 'rgba(0,0,0,0.16)';
      ctx.fillRect(i * px, j * px + px - 0.8, px, 0.8);
      ctx.fillStyle = 'rgba(255,255,255,0.07)';
      ctx.fillRect(i * px + (j % 2 ? 0 : px / 2), j * px, px / 2, px / 2);
    }
  });
}

/** Buntglasfenster (Lanzette mit Sonne/Göttin-Motiv) */
export function stainedGlassTexture(): THREE.CanvasTexture {
  return make('stained', 256, 512, (ctx, w, h) => {
    const rnd = mulberry32(700);
    ctx.fillStyle = '#101010';
    ctx.fillRect(0, 0, w, h);
    const cols = ['#2a5ab8', '#3a7ad8', '#d8a83a', '#b83a3a', '#3a9a5a', '#7a3ab8', '#e8d070', '#5aa0e0'];
    // unregelmäßige Glasstücke
    const cell = 32;
    for (let y = 0; y < h; y += cell) {
      for (let x = 0; x < w; x += cell) {
        const c = cols[Math.floor(rnd() * cols.length)];
        ctx.fillStyle = c;
        ctx.beginPath();
        ctx.moveTo(x + 2 + rnd() * 4, y + 2 + rnd() * 4);
        ctx.lineTo(x + cell - 2 - rnd() * 4, y + 2 + rnd() * 4);
        ctx.lineTo(x + cell - 2 - rnd() * 4, y + cell - 2 - rnd() * 4);
        ctx.lineTo(x + 2 + rnd() * 4, y + cell - 2 - rnd() * 4);
        ctx.closePath();
        ctx.fill();
      }
    }
    // Mittelmotiv: Sonne
    const cx = w / 2;
    const cy = h * 0.32;
    ctx.fillStyle = '#101010';
    ctx.beginPath();
    ctx.arc(cx, cy, 78, 0, Math.PI * 2);
    ctx.fill();
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      ctx.fillStyle = i % 2 ? '#f0c040' : '#e89a30';
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a - 0.17) * 40, cy + Math.sin(a - 0.17) * 40);
      ctx.lineTo(cx + Math.cos(a) * 74, cy + Math.sin(a) * 74);
      ctx.lineTo(cx + Math.cos(a + 0.17) * 40, cy + Math.sin(a + 0.17) * 40);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = '#fff0a0';
    ctx.beginPath();
    ctx.arc(cx, cy, 36, 0, Math.PI * 2);
    ctx.fill();
    // Figur (Göttin) unten
    ctx.fillStyle = '#e8e4d8';
    ctx.beginPath();
    ctx.moveTo(cx, h * 0.52);
    ctx.lineTo(cx + 42, h * 0.92);
    ctx.lineTo(cx - 42, h * 0.92);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#f0d0a0';
    ctx.beginPath();
    ctx.arc(cx, h * 0.52, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#f0c040';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(cx, h * 0.52, 26, 0, Math.PI * 2);
    ctx.stroke();
    // Bleiruten
    ctx.strokeStyle = '#141414';
    ctx.lineWidth = 3;
    for (let y = 0; y < h; y += cell) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
    for (let x = 0; x < w; x += cell) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    ctx.lineWidth = 10;
    ctx.strokeRect(0, 0, w, h);
  });
}

/** Leuchtende Runen (additiv: schwarz = unsichtbar) */
export function runeTexture(): THREE.CanvasTexture {
  return make('runes', 512, 256, (ctx, w, h) => {
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, w, h);
    for (const [lw, blur, alpha] of [[9, 14, 0.35], [4, 4, 0.8], [2, 0, 1]] as [number, number, number][]) {
      ctx.save();
      ctx.shadowColor = '#9ad0ff';
      ctx.shadowBlur = blur;
      ctx.strokeStyle = `rgba(200,230,255,${alpha})`;
      ctx.lineWidth = lw;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      const pos = mulberry32(801);
      let k = 0;
      for (let row = 0; row < 2; row++) {
        for (let i = 0; i < 9; i++) {
          const x = 36 + i * 55 + (pos() - 0.5) * 6;
          const y = 70 + row * 110 + (pos() - 0.5) * 6;
          const s = 26 + pos() * 8;
          glyph(ctx, mulberry32(900 + k++), x, y, s);
        }
      }
      ctx.restore();
    }
    ctx.strokeStyle = 'rgba(160,210,255,0.8)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(10, 128);
    ctx.lineTo(w - 10, 128);
    ctx.stroke();
  });
}

function glyph(ctx: CanvasRenderingContext2D, rnd: () => number, x: number, y: number, s: number) {
  ctx.beginPath();
  const n = 3 + Math.floor(rnd() * 3);
  let px = x + (rnd() - 0.5) * s;
  let py = y - s;
  ctx.moveTo(px, py);
  for (let i = 0; i < n; i++) {
    px = x + (rnd() - 0.5) * s * 1.2;
    py = y - s + ((i + 1) / n) * s * 2;
    ctx.lineTo(px, py);
  }
  ctx.stroke();
  if (rnd() < 0.6) {
    ctx.beginPath();
    ctx.moveTo(x - s * 0.5, y + (rnd() - 0.5) * s);
    ctx.lineTo(x + s * 0.5, y + (rnd() - 0.5) * s);
    ctx.stroke();
  }
  if (rnd() < 0.35) {
    ctx.beginPath();
    ctx.arc(x, y, s * 0.35, 0, Math.PI * 2);
    ctx.stroke();
  }
}

/** Runenkreis (Boden) */
export function runeCircleTexture(): THREE.CanvasTexture {
  return make('runecircle', 256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, w, h);
    ctx.save();
    ctx.translate(w / 2, h / 2);
    for (const [lw, blur, a] of [[7, 10, 0.3], [2.5, 0, 0.9]] as [number, number, number][]) {
      ctx.shadowColor = '#9ad0ff';
      ctx.shadowBlur = blur;
      ctx.strokeStyle = `rgba(190,225,255,${a})`;
      ctx.lineWidth = lw;
      ctx.beginPath();
      ctx.arc(0, 0, 118, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, 92, 0, Math.PI * 2);
      ctx.stroke();
      // Stern
      ctx.beginPath();
      for (let i = 0; i <= 8; i++) {
        const ang = (i * 3 * Math.PI * 2) / 8 - Math.PI / 2;
        const x = Math.cos(ang) * 90;
        const y = Math.sin(ang) * 90;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
      const r = mulberry32(950);
      for (let i = 0; i < 16; i++) {
        const ang = (i / 16) * Math.PI * 2;
        const x = Math.cos(ang) * 105;
        const y = Math.sin(ang) * 105;
        ctx.beginPath();
        ctx.moveTo(x - 4 + r() * 2, y - 6);
        ctx.lineTo(x + 3, y);
        ctx.lineTo(x - 3 + r() * 2, y + 6);
        ctx.stroke();
      }
    }
    ctx.restore();
  });
}

/** Spinnennetz (weiß auf transparent) */
export function cobwebTexture(): THREE.CanvasTexture {
  return make('cobweb', 256, 256, (ctx, w, h) => {
    const rnd = mulberry32(1000);
    ctx.clearRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(235,235,235,0.85)';
    ctx.lineWidth = 1.2;
    // Netz in der Ecke oben links (Ursprung 0,0), fächert sich zum Rand
    const spokes = 9;
    const angs: number[] = [];
    for (let i = 0; i < spokes; i++) angs.push((i / (spokes - 1)) * (Math.PI / 2) + (rnd() - 0.5) * 0.05);
    for (const a of angs) {
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(a) * w * 1.1, Math.sin(a) * h * 1.1);
      ctx.stroke();
    }
    ctx.lineWidth = 0.9;
    for (let r = 18; r < w * 1.05; r += 14 + rnd() * 6) {
      ctx.beginPath();
      for (let i = 0; i < angs.length; i++) {
        const rr = r * (0.94 + rnd() * 0.1);
        const x = Math.cos(angs[i]) * rr;
        const y = Math.sin(angs[i]) * rr;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.quadraticCurveTo(Math.cos(angs[i] - 0.1) * rr * 0.93, Math.sin(angs[i] - 0.1) * rr * 0.93, x, y);
      }
      ctx.stroke();
    }
    // lose Fäden
    for (let i = 0; i < 6; i++) {
      ctx.beginPath();
      const x = rnd() * w * 0.8;
      ctx.moveTo(x, rnd() * h * 0.3);
      ctx.quadraticCurveTo(x + 20, h * 0.6, x + rnd() * 40, h * (0.7 + rnd() * 0.3));
      ctx.stroke();
    }
  }, true);
}

/** Verlauf für Lichtbahnen: u=0 hell → u=1 dunkel, v Ränder weich */
export function shaftTexture(): THREE.CanvasTexture {
  return make('shaft', 128, 64, (ctx, w, h) => {
    const img = ctx.createImageData(w, h);
    for (let y = 0; y < h; y++) {
      const v = y / (h - 1);
      const edge = Math.min(1, Math.min(v, 1 - v) * 5);
      for (let x = 0; x < w; x++) {
        const u = x / (w - 1);
        const f = Math.pow(1 - u, 1.6) * edge * (u < 0.06 ? u / 0.06 : 1);
        const val = Math.round(255 * f);
        const i = (y * w + x) * 4;
        img.data[i] = img.data[i + 1] = img.data[i + 2] = val;
        img.data[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  });
}

/** Wasserstrahl-Schlieren (wiederholend) */
export function jetTexture(): THREE.CanvasTexture {
  return make('jet', 128, 32, (ctx, w, h) => {
    const rnd = mulberry32(1100);
    ctx.clearRect(0, 0, w, h);
    for (let i = 0; i < 70; i++) {
      const y = rnd() * h;
      const x = rnd() * w;
      const l = 10 + rnd() * 40;
      ctx.strokeStyle = `rgba(255,255,255,${0.3 + rnd() * 0.6})`;
      ctx.lineWidth = 1 + rnd() * 2;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + l, y);
      ctx.stroke();
      if (x + l > w) {
        ctx.beginPath();
        ctx.moveTo(x - w, y);
        ctx.lineTo(x + l - w, y);
        ctx.stroke();
      }
    }
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, 'rgba(200,230,255,0.25)');
    g.addColorStop(0.5, 'rgba(220,240,255,0.55)');
    g.addColorStop(1, 'rgba(200,230,255,0.25)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }, true, true);
}

/** weicher runder Fleck (Dampf, Funkeln) */
export function puffTexture(): THREE.CanvasTexture {
  return make('puff', 64, 64, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.45, 'rgba(255,255,255,0.45)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });
}

/** Gravierter Stein (Inschrift) – neutral grau, wird über Vertex-Farbe/Material getönt */
export function engravedTexture(): THREE.CanvasTexture {
  return make('engraved', 256, 256, (ctx, w, h) => {
    const rnd = mulberry32(1200);
    ctx.fillStyle = '#9a968e';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 3000; i++) {
      ctx.fillStyle = `rgba(${rnd() < 0.5 ? '40,38,34' : '220,215,205'},${0.06 + rnd() * 0.08})`;
      ctx.fillRect(rnd() * w, rnd() * h, 2 + rnd() * 3, 2 + rnd() * 3);
    }
    ctx.strokeStyle = 'rgba(40,36,30,0.55)';
    ctx.lineWidth = 4;
    ctx.strokeRect(12, 12, w - 24, h - 24);
    scribbleLines(ctx, rnd, 30, 40, w - 30, h - 30, 22, 'rgba(36,32,26,0.85)', 3.2);
  });
}

/** Rauer Fels (Gruft/Höhle): Farbe + Relief */
export function rockTextures(): { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
  const S = 256;
  const draw = (bump: boolean) => (ctx: CanvasRenderingContext2D, w: number, h: number) => {
    const rnd = mulberry32(bump ? 1301 : 1300);
    const r2 = mulberry32(1302);
    ctx.fillStyle = bump ? '#808080' : '#b4aea4';
    ctx.fillRect(0, 0, w, h);
    // weiche Flecken (Schichten)
    for (let i = 0; i < 70; i++) {
      const x = r2() * w;
      const y = r2() * h;
      const rr = 15 + r2() * 45;
      const v = r2();
      for (const [ox, oy] of [[0, 0], [w, 0], [-w, 0], [0, h], [0, -h]]) {
        const g = ctx.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, rr);
        const c = bump ? (v < 0.5 ? 'rgba(40,40,40,0.35)' : 'rgba(210,210,210,0.35)') : v < 0.5 ? 'rgba(70,64,56,0.22)' : 'rgba(230,222,205,0.22)';
        g.addColorStop(0, c);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
      }
    }
    // Körnung
    for (let i = 0; i < 5000; i++) {
      const v = rnd();
      ctx.fillStyle = v < 0.5 ? 'rgba(0,0,0,0.12)' : 'rgba(255,255,255,0.08)';
      ctx.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 2, 1 + rnd() * 2);
    }
    // Risse
    const c3 = mulberry32(1303);
    ctx.strokeStyle = bump ? 'rgba(0,0,0,0.6)' : 'rgba(40,34,28,0.3)';
    for (let i = 0; i < 10; i++) {
      ctx.lineWidth = 0.8 + c3() * 0.8;
      let x = c3() * w;
      let y = c3() * h;
      ctx.beginPath();
      ctx.moveTo(x, y);
      const n = 4 + Math.floor(c3() * 6);
      for (let j = 0; j < n; j++) {
        x += (c3() - 0.5) * 40;
        y += (c3() - 0.3) * 30;
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  };
  const map = make('rock', S, S, draw(false), true, true);
  const bump = make('rockBump', S, S, draw(true), false, true);
  return { map, bump };
}

/** Funkelstern (additiv) */
export function sparkleTexture(): THREE.CanvasTexture {
  return make('sparkle', 64, 64, (ctx, w, h) => {
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, w, h);
    const cx = w / 2;
    const cy = h / 2;
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, w / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.15, 'rgba(255,250,220,0.6)');
    g.addColorStop(0.5, 'rgba(255,240,200,0.08)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = 'lighter';
    for (const [dx, dy, len] of [[1, 0, 30], [0, 1, 30], [0.7, 0.7, 14], [0.7, -0.7, 14]] as [number, number, number][]) {
      const lg = ctx.createLinearGradient(cx - dx * len, cy - dy * len, cx + dx * len, cy + dy * len);
      lg.addColorStop(0, 'rgba(255,255,255,0)');
      lg.addColorStop(0.5, 'rgba(255,255,240,0.9)');
      lg.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.strokeStyle = lg;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cx - dx * len, cy - dy * len);
      ctx.lineTo(cx + dx * len, cy + dy * len);
      ctx.stroke();
    }
  });
}
