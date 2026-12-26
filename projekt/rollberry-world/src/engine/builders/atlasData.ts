import { surfaceFromHeight } from './surfaceData';
import { makeCanvas } from './texgen';

/**
 * Pixel des Bau-Atlas aus den Leinwänden der Bautexturen (ohne three.js – läuft auch im Textur-Worker).
 * Ebene 0 ist weiß und flach; Ebene i+1 = Textur i, auf die größte Kantenlänge skaliert. Zeilen werden gespiegelt
 * abgelegt: Einzeltexturen werden mit `flipY` hochgeladen (Leinwand oben = v 1), das Texturfeld ohne – so bleiben
 * Ausrichtungen (Ziegelüberdeckung, Maserung) gleich.
 */
export interface AtlasData {
  size: number;
  layers: number;
  map: Uint8Array;
  /** Oberflächenkarten RGBA (Neigung u, v, Höhe, Rauheit), siehe surfaceData.ts */
  bump: Uint8Array;
}

type Src = CanvasImageSource & { width: number; height: number };

export function extractAtlasData(pairs: { map: Src; bump: Src }[]): AtlasData | null {
  if (!pairs.length) return null;
  let size = 0;
  for (const p of pairs) {
    if (!p.map || !p.map.width) return null;
    size = Math.max(size, p.map.width);
  }
  const layers = pairs.length + 1;
  const map = new Uint8Array(size * size * 4 * layers);
  const bump = new Uint8Array(size * size * 4 * layers);
  const height = new Uint8Array(size * size);
  map.fill(255, 0, size * size * 4);
  bump.fill(128, 0, size * size * 4);
  const canvas = makeCanvas(size, size);
  const ctx = canvas.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D | null;
  if (!ctx) return null;
  ctx.imageSmoothingEnabled = true;
  const row = size * 4;
  const read = (img: Src): Uint8ClampedArray | null => {
    ctx.clearRect(0, 0, size, size);
    ctx.drawImage(img, 0, 0, size, size);
    const d = ctx.getImageData(0, 0, size, size)?.data;
    return d && d.length === size * size * 4 ? d : null;
  };
  for (let i = 0; i < pairs.length; i++) {
    const c = read(pairs[i].map);
    if (!c) return null;
    const o = (i + 1) * size * size * 4;
    for (let y = 0; y < size; y++) map.set(c.subarray(y * row, (y + 1) * row), o + (size - 1 - y) * row);
    const b = read(pairs[i].bump);
    if (!b) return null;
    for (let y = 0; y < size; y++) {
      const src = y * row, dst = (size - 1 - y) * size;
      for (let x = 0; x < size; x++) height[dst + x] = b[src + x * 4];
    }
    surfaceFromHeight(bump, i + 1, size, height);
  }
  return { size, layers, map, bump };
}
