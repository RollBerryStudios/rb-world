import { mulberry32 } from '../core/math';
import type { TerrainLayout, Vec2 } from '../data/types';
import type { Heightfield } from '../world/heightfield';

/**
 * Kartenbild im Stil einer gezeichneten Karte (OBERFLÄCHE 1, Version 2.5): Tinte und Aquarell auf Pergament statt
 * eines hochskalierten Geländerasters.
 *
 * Aufbau: Pergament → weiches Relief und Flächenfarben (aus einem groben Raster, weich vergrößert – wirkt wie
 * lavierte Farbe) → Felder mit Schraffur → Wälder mit Baumzeichen → Fluss, Wege, Plätze, Brücken als scharfe
 * Linienzüge aus den Geländedaten → Berghaken auf Fels → Rahmen. Einmalig beim ersten Öffnen der Karte
 * (einige zehn Millisekunden), danach zwischengespeichert.
 */

const INK = '#3a2a1a';

function inPolygon(p: readonly Vec2[], x: number, z: number): boolean {
  let inside = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const [xi, zi] = p[i];
    const [xj, zj] = p[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

/** Geglätteter Linienzug durch die Punkte (Mittelpunkt-Bögen), als aktueller Pfad des Kontexts */
function smoothPath(g: CanvasRenderingContext2D, pts: readonly (readonly [number, number])[]): void {
  if (pts.length < 2) return;
  g.beginPath();
  g.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length - 1; i++) {
    const mx = (pts[i][0] + pts[i + 1][0]) / 2;
    const my = (pts[i][1] + pts[i + 1][1]) / 2;
    g.quadraticCurveTo(pts[i][0], pts[i][1], mx, my);
  }
  const l = pts[pts.length - 1];
  g.lineTo(l[0], l[1]);
}

export function paintMap(hf: Heightfield, terrain: TerrainLayout, extent: number, size = 1400): HTMLCanvasElement {
  const N = size;
  const c = document.createElement('canvas');
  c.width = c.height = N;
  const g = c.getContext('2d')!;
  const k = N / extent;
  const X = (x: number) => (x + extent / 2) * k;
  const Z = (z: number) => (z + extent / 2) * k;
  const P = (p: Vec2): [number, number] => [X(p[0]), Z(p[1])];
  const rnd = mulberry32(90417);

  // ── Pergament ──
  g.fillStyle = '#dcc9a0';
  g.fillRect(0, 0, N, N);
  for (let i = 0; i < 260; i++) {
    const r = 30 + rnd() * 150;
    const x = rnd() * N, y = rnd() * N;
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    const dark = rnd() < 0.5;
    gr.addColorStop(0, dark ? 'rgba(150,116,66,0.07)' : 'rgba(255,246,220,0.08)');
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }

  // ── Flächenfarben und Relief aus grobem Raster, weich vergrößert ──
  const G = 220;
  const wash = document.createElement('canvas');
  wash.width = wash.height = G;
  const wg = wash.getContext('2d')!;
  const img = wg.createImageData(G, G);
  const tint: Record<string, [number, number, number, number]> = {
    grass: [150, 168, 96, 120], meadow: [176, 186, 104, 120], forest: [98, 128, 70, 170], rock: [150, 136, 112, 150], sand: [214, 196, 150, 130],
    water: [112, 150, 172, 235], road: [150, 168, 96, 90], path: [150, 168, 96, 100], cobble: [186, 172, 146, 150], field: [206, 180, 104, 150], farm: [186, 160, 110, 140],
  };
  const kinds: string[] = new Array(G * G);
  const heights = new Float32Array(G * G);
  const cell = extent / G;
  for (let j = 0; j < G; j++) {
    for (let i = 0; i < G; i++) {
      const x = -extent / 2 + (i + 0.5) * cell;
      const z = -extent / 2 + (j + 0.5) * cell;
      kinds[j * G + i] = hf.groundAt(x, z);
      heights[j * G + i] = hf.heightAt(x, z);
    }
  }
  for (let j = 0; j < G; j++) {
    for (let i = 0; i < G; i++) {
      const t = tint[kinds[j * G + i]] ?? tint.grass;
      // Relief: Licht von Nordwesten
      const hl = heights[j * G + Math.max(0, i - 1)], hr = heights[j * G + Math.min(G - 1, i + 1)];
      const hu = heights[Math.max(0, j - 1) * G + i], hd = heights[Math.min(G - 1, j + 1) * G + i];
      const shade = Math.max(0.72, Math.min(1.16, 1 + ((hl - hr) + (hu - hd)) * (0.09 / cell)));
      const o = (j * G + i) * 4;
      img.data[o] = Math.min(255, t[0] * shade);
      img.data[o + 1] = Math.min(255, t[1] * shade);
      img.data[o + 2] = Math.min(255, t[2] * shade);
      img.data[o + 3] = t[3];
    }
  }
  wg.putImageData(img, 0, 0);
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = 'high';
  // weich zeichnen (lavierte Farbe ohne Rasterkanten); ohne `filter` (ältere Safari) bleibt es beim Glätten
  g.filter = 'blur(5px)';
  g.drawImage(wash, 0, 0, N, N);
  g.filter = 'none';

  // ── Felder: Lasur, Schraffur, Tintenrand ──
  terrain.fields.forEach((f, fi) => {
    if (f.polygon.length < 3) return;
    g.save();
    g.beginPath();
    f.polygon.forEach((p, i) => (i ? g.lineTo(X(p[0]), Z(p[1])) : g.moveTo(X(p[0]), Z(p[1]))));
    g.closePath();
    g.fillStyle = f.crop === 'pasture' ? 'rgba(170,186,110,0.4)' : f.crop === 'wheat' ? 'rgba(226,196,104,0.6)' : 'rgba(176,150,100,0.5)';
    g.fill();
    g.clip();
    if (f.crop !== 'pasture') {
      g.strokeStyle = 'rgba(92,66,30,0.38)';
      g.lineWidth = 1;
      const ang = 0.5 + fi * 0.9;
      const dx = Math.cos(ang), dz = Math.sin(ang);
      g.beginPath();
      for (let o = -N; o < N; o += 7) {
        g.moveTo(N / 2 + -dz * o - dx * N, N / 2 + dx * o - dz * N);
        g.lineTo(N / 2 + -dz * o + dx * N, N / 2 + dx * o + dz * N);
      }
      g.stroke();
    }
    g.restore();
    g.beginPath();
    f.polygon.forEach((p, i) => (i ? g.lineTo(X(p[0]), Z(p[1])) : g.moveTo(X(p[0]), Z(p[1]))));
    g.closePath();
    g.strokeStyle = 'rgba(70,50,26,0.55)';
    g.lineWidth = 1.2;
    g.stroke();
  });

  // ── Wälder: Baumzeichen auf versetztem Raster (nur wo tatsächlich Wald steht) ──
  const tree = (x: number, y: number, s: number, fir: boolean) => {
    if (fir) {
      g.beginPath();
      g.moveTo(x, y - s * 1.5);
      g.lineTo(x + s * 0.85, y + s * 0.6);
      g.lineTo(x - s * 0.85, y + s * 0.6);
      g.closePath();
      g.fillStyle = '#4f6b3c';
      g.fill();
      g.strokeStyle = 'rgba(40,52,26,0.8)';
      g.lineWidth = 0.9;
      g.stroke();
    } else {
      g.beginPath();
      g.arc(x, y, s, 0, Math.PI * 2);
      g.fillStyle = '#6f8f4a';
      g.fill();
      g.strokeStyle = 'rgba(44,58,28,0.8)';
      g.lineWidth = 0.9;
      g.stroke();
      g.beginPath();
      g.arc(x - s * 0.3, y - s * 0.3, s * 0.45, 0, Math.PI * 2);
      g.fillStyle = 'rgba(190,206,130,0.55)';
      g.fill();
    }
    // Schatten nach Südosten
    g.beginPath();
    g.ellipse(x + s * 0.5, y + s * 0.9, s * 0.8, s * 0.3, 0, 0, Math.PI * 2);
    g.fillStyle = 'rgba(50,40,20,0.14)';
    g.fill();
  };
  const step = 8.5;
  const half = extent / 2;
  for (let z = -half + step / 2; z < half; z += step) {
    for (let x = -half + step / 2; x < half; x += step) {
      const jx = x + (rnd() - 0.5) * step * 0.8;
      const jz = z + (rnd() - 0.5) * step * 0.8;
      const r1 = rnd(), r2 = rnd();
      if (hf.groundAt(jx, jz) !== 'forest') continue;
      const forest = terrain.forests.find((f) => inPolygon(f.polygon, jx, jz));
      if (forest && r1 > 0.35 + forest.density * 0.65) continue;
      const firs = forest ? forest.kinds.filter((q) => q === 'fir').length / Math.max(1, forest.kinds.length) : 0.3;
      tree(X(jx), Z(jz), (2.6 + r2 * 1.5) * (k / 2.2), r1 * 0.999 < firs * 0.9);
    }
  }

  // ── Fluss ──
  const river = terrain.river.points.map(P);
  const rw = terrain.river.width * k;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  smoothPath(g, river);
  g.strokeStyle = 'rgba(54,78,98,0.9)';
  g.lineWidth = rw + 3;
  g.stroke();
  smoothPath(g, river);
  g.strokeStyle = '#8fb4c8';
  g.lineWidth = rw;
  g.stroke();
  smoothPath(g, river);
  g.strokeStyle = 'rgba(230,242,248,0.55)';
  g.lineWidth = Math.max(1, rw * 0.14);
  g.setLineDash([14, 22]);
  g.stroke();
  g.setLineDash([]);

  // ── Plätze und Wege ──
  for (const p of terrain.plazas) {
    g.beginPath();
    g.arc(X(p.pos[0]), Z(p.pos[1]), p.radius * k, 0, Math.PI * 2);
    g.fillStyle = '#d2c2a0';
    g.fill();
    g.strokeStyle = 'rgba(70,50,26,0.6)';
    g.lineWidth = 1.2;
    g.stroke();
  }
  for (const pass of [0, 1]) {
    for (const r of terrain.roads) {
      const pts = r.points.map(P);
      const w = Math.max(1.6, r.width * k * (r.kind === 'road' ? 1 : 0.8));
      smoothPath(g, pts);
      if (pass === 0) {
        if (r.kind !== 'road') continue;
        g.strokeStyle = 'rgba(70,50,26,0.75)';
        g.lineWidth = w + 2.4;
        g.stroke();
      } else {
        g.strokeStyle = r.kind === 'road' ? '#d8c296' : 'rgba(110,80,44,0.85)';
        g.lineWidth = r.kind === 'road' ? w : Math.max(1.4, w * 0.4);
        g.setLineDash(r.kind === 'road' ? [] : r.kind === 'path' ? [7, 5] : [2, 6]);
        g.stroke();
        g.setLineDash([]);
      }
    }
  }

  // ── Brücken und Stege ──
  for (const d of terrain.decks) {
    const [ax, ay] = P(d.a);
    const [bx, by] = P(d.b);
    g.beginPath();
    g.moveTo(ax, ay);
    g.lineTo(bx, by);
    g.lineCap = 'butt';
    g.strokeStyle = INK;
    g.lineWidth = d.width * k + 3;
    g.stroke();
    g.strokeStyle = d.kind === 'stone_bridge' ? '#cfc4ae' : '#b89a6a';
    g.lineWidth = d.width * k;
    g.stroke();
    g.lineCap = 'round';
  }

  // ── Berghaken auf Fels ──
  g.strokeStyle = 'rgba(70,52,30,0.7)';
  g.lineWidth = 1.3;
  const ms = 15;
  for (let z = -half + ms / 2; z < half; z += ms) {
    for (let x = -half + ms / 2; x < half; x += ms) {
      const jx = x + (rnd() - 0.5) * ms * 0.7;
      const jz = z + (rnd() - 0.5) * ms * 0.7;
      const sc = 0.8 + rnd() * 0.7;
      if (hf.groundAt(jx, jz) !== 'rock') continue;
      const px = X(jx), py = Z(jz), s = 5 * sc * (k / 2.2);
      g.beginPath();
      g.moveTo(px - s, py + s * 0.6);
      g.lineTo(px, py - s * 0.8);
      g.lineTo(px + s, py + s * 0.6);
      g.stroke();
      g.beginPath();
      g.moveTo(px, py - s * 0.8);
      g.lineTo(px + s * 0.35, py + s * 0.5);
      g.strokeStyle = 'rgba(70,52,30,0.35)';
      g.stroke();
      g.strokeStyle = 'rgba(70,52,30,0.7)';
    }
  }

  // ── Rand: dunkler Verlauf und doppelter Tintenrahmen ──
  const edge = g.createRadialGradient(N / 2, N / 2, N * 0.45, N / 2, N / 2, N * 0.74);
  edge.addColorStop(0, 'rgba(90,60,24,0)');
  edge.addColorStop(1, 'rgba(90,60,24,0.32)');
  g.fillStyle = edge;
  g.fillRect(0, 0, N, N);
  g.strokeStyle = INK;
  g.lineWidth = 3;
  g.strokeRect(6, 6, N - 12, N - 12);
  g.lineWidth = 1;
  g.strokeRect(13, 13, N - 26, N - 26);
  return c;
}
