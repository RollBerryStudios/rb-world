import { writeSurface } from './surfaceData';
import { cells, clamp01, fbm, hash01, rgb, smooth, stretch } from './texgen';

/**
 * Bodentexturen (3.4, ohne three.js – laufen im Textur-Worker): Marktpflaster mit Relief und die Feinstruktur des
 * Geländes. `map` = sRGB-Farbe, Alpha = Höhe (0 Fuge … 1 höchster Stein) für den Übergang zur Wiese; `surf` = Neigung,
 * Höhe, Rauheit wie bei den Bautexturen (surfaceData.ts).
 */
export interface GroundData {
  plaza: { size: number; map: Uint8Array; surf: Uint8Array };
  /** Nahstruktur des Bodens: R = Gras, G = Erde und Kies, B, A = Neigung der Erde; null auf Mittel und Niedrig */
  detail: { size: number; data: Uint8Array } | null;
}

/** Kachelgröße des Pflasters (m) */
export const PLAZA_REPEAT = 2.6;
const STONES = ['#b3ab9d', '#aaa090', '#beb5a4', '#9c9588', '#b6a791', '#a7a298', '#c4b9a5'].map(rgb);

/** gesetztes Kopfsteinpflaster in leicht krummen Reihen, Steine verschieden breit, hoch und gekippt */
export function plazaData(S: number, baked = false): GroundData['plaza'] {
  const n = S * S, map = new Uint8Array(n * 4), surf = new Uint8Array(n * 4), H = new Float32Array(n);
  const ROWS = 16, px = S / 512;
  const wx = fbm(S, 5, 5, 3, 7101), wy = fbm(S, 5, 5, 3, 7102), grit = stretch(fbm(S, 72, 72, 3, 7103), 1.7), blot = stretch(fbm(S, 6, 6, 4, 7104), 1.8), moss = stretch(fbm(S, 7, 7, 3, 7105), 2.2), chip = stretch(fbm(S, 22, 22, 3, 7106), 1.8);
  // Reihen: Teilungspunkte der Steine (0 … 1), je Reihe eigene Breiten
  const rows = Array.from({ length: ROWS }, (_, r) => {
    const w: number[] = [];
    let s = 0;
    while (s < ROWS - 0.45) {
      const q = 0.82 + 0.62 * hash01(w.length, r, 7110);
      w.push(q);
      s += q;
    }
    const cut = [0];
    for (const q of w) cut.push(cut[cut.length - 1] + q / s);
    return { cut, off: hash01(r, 3, 7111) };
  });
  const row = S / ROWS, base = rgb('#5d564c'), green = rgb('#5b6238');
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const i = y * S + x;
      const vy = (((y + (wy[i] - 0.5) * 20 * px) / row) % ROWS + ROWS) % ROWS, r = Math.floor(vy), R = rows[r];
      const u = ((((x + (wx[i] - 0.5) * 20 * px) / S + R.off) % 1) + 1) % 1;
      let k = 0;
      while (k < R.cut.length - 2 && u >= R.cut[k + 1]) k++;
      const id = r * 64 + k, a = R.cut[k] * S, b = R.cut[k + 1] * S, hw = (b - a) / 2, hh = row / 2;
      const lx = u * S - a - hw, ly = (vy - r) * row - hh;
      // Abstand zum Rand eines abgerundeten Rechtecks (Bildpunkte, innen positiv)
      const rad = Math.min(hw, hh) * (0.42 + 0.25 * hash01(id, 1, 7120)), gap = (0.7 + 1.1 * hash01(id, 2, 7120)) * px;
      const qx = Math.abs(lx) - (hw - gap - rad), qy = Math.abs(ly) - (hh - gap - rad);
      const d = rad - Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) - Math.min(Math.max(qx, qy), 0) + (chip[i] - 0.5) * 2.6 * px;
      const o = i * 4, g = grit[i];
      if (d <= 0) {
        // Fuge: Erde mit Grus, stellenweise Moos
        const f = 0.62 + 0.42 * g, m = smooth(0.52, 0.8, moss[i]) * 0.75;
        for (let c = 0; c < 3; c++) map[o + c] = 255 * clamp01((base[c] + (green[c] - base[c]) * m) * f);
        H[i] = 0.1 * g;
        map[o + 3] = 255 * H[i];
        continue;
      }
      const t = clamp01(d / (9 * px)), dome = Math.sqrt(1 - (1 - t) * (1 - t)), top = 0.62 + 0.38 * hash01(id, 3, 7120);
      const tilt = ((lx / hw) * (hash01(id, 4, 7120) - 0.5) + (ly / hh) * (hash01(id, 5, 7120) - 0.5)) * 0.24;
      H[i] = clamp01(0.12 + (top - 0.12) * dome + tilt * dome + (g - 0.5) * 0.07 + (chip[i] - 0.5) * 0.1);
      const p = STONES[Math.floor(hash01(id, 6, 7120) * STONES.length)], tone = 0.84 + 0.26 * hash01(id, 7, 7120);
      // Kanten dunkler (Schmutz), Kuppen blank gelaufen; feine Sprenkel
      const f = tone * (0.7 + 0.3 * smooth(0, 1, t)) * (0.88 + 0.22 * g) * (0.9 + 0.18 * blot[i]) * (0.97 + 0.05 * hash01(x, y, 7121));
      const m = smooth(0.7, 0.95, moss[i]) * (1 - t) * 0.6, w = (hash01(id, 8, 7120) - 0.5) * 0.05;
      map[o] = 255 * clamp01((p[0] + w + (green[0] - p[0]) * m) * f);
      map[o + 1] = 255 * clamp01((p[1] + (green[1] - p[1]) * m) * f);
      map[o + 2] = 255 * clamp01((p[2] - w + (green[2] - p[2]) * m) * f * 0.97);
      map[o + 3] = 255 * H[i];
    }
  }
  // Fugen rau, Kuppen glatt gelaufen
  writeSurface(surf, 0, S, (i) => H[i], 7 * px, (i, h) => 0.97 - 0.42 * smooth(0.35, 0.95, h) + (grit[i] - 0.5) * 0.12);
  // ohne Relief im Shader (Mittel, Niedrig): Licht von schräg oben gleich mit in die Farbe
  if (baked) {
    for (let i = 0; i < n * 4; i += 4) {
      const f = 1 + (surf[i] - 128 + surf[i + 1] - 128) / 300;
      for (let c = 0; c < 3; c++) map[i + c] = Math.max(0, Math.min(255, map[i + c] * f));
    }
  }
  return { size: S, map, surf };
}

export function groundDetailData(S = 512): NonNullable<GroundData['detail']> {
  const n = S * S, data = new Uint8Array(n * 4), tmp = new Uint8Array(n * 4), soil = new Float32Array(n), grass = new Float32Array(n).fill(0.32);
  // Erde: Krume, dazu Kiesel zweier Größen
  const g = stretch(fbm(S, 48, 48, 4, 7201), 1.7), l = stretch(fbm(S, 9, 9, 3, 7202), 1.6);
  for (let i = 0; i < n; i++) soil[i] = 0.32 + (g[i] - 0.5) * 0.3 + (l[i] - 0.5) * 0.26;
  const knob = fbm(S, 30, 30, 2, 7205);
  for (const [k, share, rise, seed] of [[58, 0.3, 0.2, 7203], [23, 0.16, 0.36, 7204]] as const) {
    const c = cells(S, k, k, 0.7, seed), R = S / k;
    for (let i = 0; i < n; i++) {
      if (hash01(c.id[i], 1, seed) > share) continue;
      const r = R * (0.26 + 0.2 * hash01(c.id[i], 2, seed)), t = 1 - (c.f1[i] / r) * (0.45 + 1.1 * knob[i]);
      if (t > 0) soil[i] = Math.max(soil[i], 0.34 + rise * Math.sqrt(1 - (1 - t) * (1 - t)) * (0.8 + 0.3 * hash01(c.id[i], 3, seed)) + (g[i] - 0.5) * 0.08);
    }
  }
  // Gras: kurze Halme, oben liegende heller
  for (let k = 0; k < 5200; k++) {
    let x = hash01(k, 1, 7210) * S, y = hash01(k, 2, 7210) * S;
    const len = 12 + hash01(k, 3, 7210) * 30, top = 0.3 + 0.55 * (k / 5200) + 0.12 * hash01(k, 5, 7210), bend = (hash01(k, 6, 7210) - 0.5) * 0.06;
    let an = hash01(k, 4, 7210) * Math.PI * 2;
    for (let t = 0; t < len; t++) {
      const w = 1.5 * (1 - t / len) + 0.4;
      for (let q = -1; q <= 1; q++) {
        const xi = ((Math.round(x - Math.sin(an) * q) % S) + S) % S, yi = ((Math.round(y + Math.cos(an) * q) % S) + S) % S, e = Math.max(0, 1 - Math.abs(q) / w);
        if (e > 0.2) grass[yi * S + xi] = top * (0.72 + 0.28 * e) * (0.8 + (0.2 * t) / len);
      }
      x += Math.cos(an);
      y += Math.sin(an);
      an += bend;
    }
  }
  // beide im Mittel 0,5: hellen den Boden weder auf noch dunkeln sie ihn ab
  let ms = 0, mg = 0;
  for (let i = 0; i < n; i++) {
    ms += soil[i];
    mg += grass[i];
  }
  ms = 0.5 - ms / n;
  mg = 0.5 - mg / n;
  writeSurface(tmp, 0, S, (i) => clamp01(soil[i] + ms), 6 * (S / 512), () => 0);
  for (let i = 0; i < n; i++) {
    data[i * 4] = 255 * clamp01(grass[i] + mg);
    data[i * 4 + 1] = 255 * clamp01(soil[i] + ms);
    data[i * 4 + 2] = tmp[i * 4];
    data[i * 4 + 3] = tmp[i * 4 + 1];
  }
  return { size: S, data };
}

/** beides in der Größe der Stufe (`scale` 1 = voll) */
export const groundData = (scale: number): GroundData => ({ plaza: scale >= 1 ? plazaData(1024) : plazaData(512, true), detail: scale >= 1 ? groundDetailData() : null });
