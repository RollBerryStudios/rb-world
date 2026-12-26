/**
 * Zeichenwerkzeug der Gegenstandssymbole: Farben, Verläufe, Pfade mit Umriss, Rahmen mit Licht, Tintenrand und Schatten.
 * Benutzt von icons.ts (Grundformen) und iconGoods.ts (eigene Bilder einzelner Gegenstände).
 */

// ───────────────────────────── Farbhilfen ─────────────────────────────

export type RGB = [number, number, number];

export function hexToRgb(hex: string): RGB {
  let h = (hex || '').trim().replace('#', '');
  if (h.length === 3) h = h.split('').map((ch) => ch + ch).join('');
  if (!/^[0-9a-fA-F]{6}$/.test(h)) return [128, 128, 128];
  const n = parseInt(h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function rgbToHex([r, g, b]: RGB): string {
  const c = (v: number): string => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  return `#${c(r)}${c(g)}${c(b)}`;
}

export function mix(a: string, b: string, t: number): string {
  const x = hexToRgb(a);
  const y = hexToRgb(b);
  return rgbToHex([x[0] + (y[0] - x[0]) * t, x[1] + (y[1] - x[1]) * t, x[2] + (y[2] - x[2]) * t]);
}

export const lighten = (c: string, t: number): string => mix(c, '#fff8ec', t);
export const darken = (c: string, t: number): string => mix(c, '#0c0604', t);

/** relative Helligkeit 0..1 */
export function lum(c: string): number {
  const [r, g, b] = hexToRgb(c);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}

export function isGoldish(c: string): boolean {
  const [r, g, b] = hexToRgb(c);
  return r > 150 && g > 110 && b < g * 0.75 && r > b + 60;
}

// ───────────────────────────── Zeichenkontext ─────────────────────────────

export interface Ctx {
  id: string;
  /** Hauptfarbe / Akzent (roh) */
  c: string;
  a: string;
  /** true, wenn `accent` angegeben wurde */
  has: boolean;
  /** hell / dunkel */
  L: string;
  D: string;
  /** Umrisslinie */
  O: string;
  /** Verläufe */
  M: string;
  A: string;
  defs: string[];
}

export const SW = 2.3;
let uid = 0;

export function grad(x: Ctx, name: string, top: string, mid: string, bottom: string, diag = true): string {
  const id = `${x.id}${name}`;
  const coords = diag ? 'x1="0.15" y1="0" x2="0.85" y2="1"' : 'x1="0" y1="0" x2="0" y2="1"';
  x.defs.push(`<linearGradient id="${id}" ${coords}><stop offset="0" stop-color="${top}"/><stop offset="0.5" stop-color="${mid}"/><stop offset="1" stop-color="${bottom}"/></linearGradient>`);
  return `url(#${id})`;
}

export function rgrad(x: Ctx, name: string, inner: string, outer: string, cx = 0.4, cy = 0.35, r = 0.75, innerOp = 1, outerOp = 1): string {
  const id = `${x.id}${name}`;
  x.defs.push(`<radialGradient id="${id}" cx="${cx}" cy="${cy}" r="${r}"><stop offset="0" stop-color="${inner}" stop-opacity="${innerOp}"/><stop offset="1" stop-color="${outer}" stop-opacity="${outerOp}"/></radialGradient>`);
  return `url(#${id})`;
}

/** Verlauf aus einer Grundfarbe */
export function tone(x: Ctx, name: string, base: string, k = 1): string {
  return grad(x, name, lighten(base, 0.38 * k), base, darken(base, 0.32 * k));
}

/** Pfad mit Umriss */
export function P(x: Ctx, d: string, fill: string, extra = ''): string {
  return `<path d="${d}" fill="${fill}" stroke="${x.O}" stroke-width="${SW}" stroke-linejoin="round" stroke-linecap="round"${extra}/>`;
}
/** Detail-Linie ohne Umriss */
export function Ln(d: string, color: string, w = 1.4, op = 1, extra = ''): string {
  return `<path d="${d}" fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" opacity="${op}"${extra}/>`;
}
/** Fläche ohne Umriss */
export function F(d: string, fill: string, op = 1): string {
  return `<path d="${d}" fill="${fill}" opacity="${op}"/>`;
}
export function Ci(x: Ctx, cx: number, cy: number, r: number, fill: string, outline = true, extra = ''): string {
  return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}"${outline ? ` stroke="${x.O}" stroke-width="${SW}"` : ''}${extra}/>`;
}
export function El(x: Ctx, cx: number, cy: number, rx: number, ry: number, fill: string, outline = true, extra = ''): string {
  return `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="${fill}"${outline ? ` stroke="${x.O}" stroke-width="${SW}"` : ''}${extra}/>`;
}
export function Rc(x: Ctx, rx0: number, ry0: number, w: number, h: number, r: number, fill: string, outline = true, extra = ''): string {
  return `<rect x="${rx0}" y="${ry0}" width="${w}" height="${h}" rx="${r}" fill="${fill}"${outline ? ` stroke="${x.O}" stroke-width="${SW}"` : ''}${extra}/>`;
}
/** Dicker Strich mit Umriss (Seile, Stiele, Henkel) */
export function S2(x: Ctx, d: string, w: number, color: string): string {
  return `<path d="${d}" fill="none" stroke="${x.O}" stroke-width="${w + SW * 1.6}" stroke-linecap="round" stroke-linejoin="round"/><path d="${d}" fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
}
/** Glanzlicht */
export function hi(d: string, w = 2, op = 0.5): string {
  return Ln(d, '#fffaf0', w, op);
}
export function g(transform: string, body: string): string {
  return `<g transform="${transform}">${body}</g>`;
}

export const IRON = '#9aa0a8';

export function makeCtx(color: string, accent: string | undefined): Ctx {
  const id = `ei${(uid++).toString(36)}_`;
  const c = rgbToHex(hexToRgb(color));
  const has = typeof accent === 'string' && /^#?[0-9a-fA-F]{3}([0-9a-fA-F]{3})?$/.test(accent.trim());
  const l = lum(c);
  const a = has ? rgbToHex(hexToRgb(accent as string)) : l > 0.62 ? darken(c, 0.38) : l < 0.18 ? lighten(c, 0.35) : darken(c, 0.32);
  const x: Ctx = { id, c, a, has, L: lighten(c, 0.4), D: darken(c, 0.45), O: mix('#120a06', c, 0.12), M: '', A: '', defs: [] };
  x.M = tone(x, 'm', c);
  x.A = tone(x, 'a', a);
  return x;
}

export function wrap(x: Ctx, body: string, size: number): string {
  const s = Math.max(8, Math.round(Number.isFinite(size) ? size : 48));
  const sh = `${x.id}sh`;
  // Version 2.15: jedes Symbol bekommt einen dunklen Tintenrand (liest sich auf Holz wie auf Pergament) und einen
  // weicheren, tieferen Schatten – ein Filter für alle Zeichnungen statt hundert einzelner Überarbeitungen
  x.defs.push(
    `<filter id="${sh}" x="-25%" y="-25%" width="150%" height="158%" color-interpolation-filters="sRGB">` +
      '<feGaussianBlur in="SourceAlpha" stdDeviation="1.7" result="b"/><feOffset in="b" dy="2.4" result="s"/>' +
      '<feFlood flood-color="#000000" flood-opacity="0.55"/><feComposite in2="s" operator="in" result="shadow"/>' +
      '<feMorphology in="SourceAlpha" operator="dilate" radius="1.15" result="d"/>' +
      '<feFlood flood-color="#1c1009" flood-opacity="0.92"/><feComposite in2="d" operator="in" result="outline"/>' +
      // Version 3.2.0: Körperlicht – Kante links oben hell, rechts unten abgedunkelt, damit die Zeichnung plastisch wirkt
      '<feGaussianBlur in="SourceAlpha" stdDeviation="2.1" result="h"/>' +
      '<feSpecularLighting in="h" surfaceScale="3.4" specularConstant="0.42" specularExponent="19" lighting-color="#fff1d6" result="sp"><feDistantLight azimuth="232" elevation="40"/></feSpecularLighting>' +
      '<feComposite in="sp" in2="SourceAlpha" operator="in" result="rim"/>' +
      '<feOffset in="h" dx="-2.6" dy="-3.2" result="ho"/><feFlood flood-color="#1a0a04" flood-opacity="0.5"/><feComposite in2="ho" operator="out"/><feComposite in2="SourceAlpha" operator="in" result="shade"/>' +
      '<feMerge><feMergeNode in="shadow"/><feMergeNode in="outline"/><feMergeNode in="SourceGraphic"/><feMergeNode in="shade"/><feMergeNode in="rim"/></feMerge></filter>',
  );
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${s}" height="${s}" viewBox="0 0 64 64" aria-hidden="true" focusable="false"><defs>${x.defs.join('')}</defs><g filter="url(#${sh})">${body}</g></svg>`;
}
