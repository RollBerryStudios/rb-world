/**
 * Handgemalt wirkende SVG-Symbole für alle Gegenstandsformen (`IconShape`).
 * viewBox 0 0 64 64, dunkle Umrisslinie, Hauptfarbe aus `color`, Details aus `accent`
 * (oder einem abgeleiteten Ton), Licht/Schatten über Verläufe mit eindeutigen IDs je Aufruf.
 */
import type { IconShape, IconSpec } from '../data/types';

// ───────────────────────────── Farbhilfen ─────────────────────────────

type RGB = [number, number, number];

function hexToRgb(hex: string): RGB {
  let h = (hex || '').trim().replace('#', '');
  if (h.length === 3) h = h.split('').map((ch) => ch + ch).join('');
  if (!/^[0-9a-fA-F]{6}$/.test(h)) return [128, 128, 128];
  const n = parseInt(h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgbToHex([r, g, b]: RGB): string {
  const c = (v: number): string => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  return `#${c(r)}${c(g)}${c(b)}`;
}

function mix(a: string, b: string, t: number): string {
  const x = hexToRgb(a);
  const y = hexToRgb(b);
  return rgbToHex([x[0] + (y[0] - x[0]) * t, x[1] + (y[1] - x[1]) * t, x[2] + (y[2] - x[2]) * t]);
}

const lighten = (c: string, t: number): string => mix(c, '#fff8ec', t);
const darken = (c: string, t: number): string => mix(c, '#0c0604', t);

/** relative Helligkeit 0..1 */
function lum(c: string): number {
  const [r, g, b] = hexToRgb(c);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}

function isGoldish(c: string): boolean {
  const [r, g, b] = hexToRgb(c);
  return r > 150 && g > 110 && b < g * 0.75 && r > b + 60;
}

// ───────────────────────────── Zeichenkontext ─────────────────────────────

interface Ctx {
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

const SW = 2.3;
let uid = 0;

function grad(x: Ctx, name: string, top: string, mid: string, bottom: string, diag = true): string {
  const id = `${x.id}${name}`;
  const coords = diag ? 'x1="0.15" y1="0" x2="0.85" y2="1"' : 'x1="0" y1="0" x2="0" y2="1"';
  x.defs.push(`<linearGradient id="${id}" ${coords}><stop offset="0" stop-color="${top}"/><stop offset="0.5" stop-color="${mid}"/><stop offset="1" stop-color="${bottom}"/></linearGradient>`);
  return `url(#${id})`;
}

function rgrad(x: Ctx, name: string, inner: string, outer: string, cx = 0.4, cy = 0.35, r = 0.75, innerOp = 1, outerOp = 1): string {
  const id = `${x.id}${name}`;
  x.defs.push(`<radialGradient id="${id}" cx="${cx}" cy="${cy}" r="${r}"><stop offset="0" stop-color="${inner}" stop-opacity="${innerOp}"/><stop offset="1" stop-color="${outer}" stop-opacity="${outerOp}"/></radialGradient>`);
  return `url(#${id})`;
}

/** Verlauf aus einer Grundfarbe */
function tone(x: Ctx, name: string, base: string, k = 1): string {
  return grad(x, name, lighten(base, 0.38 * k), base, darken(base, 0.32 * k));
}

/** Pfad mit Umriss */
function P(x: Ctx, d: string, fill: string, extra = ''): string {
  return `<path d="${d}" fill="${fill}" stroke="${x.O}" stroke-width="${SW}" stroke-linejoin="round" stroke-linecap="round"${extra}/>`;
}
/** Detail-Linie ohne Umriss */
function Ln(d: string, color: string, w = 1.4, op = 1, extra = ''): string {
  return `<path d="${d}" fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" opacity="${op}"${extra}/>`;
}
/** Fläche ohne Umriss */
function F(d: string, fill: string, op = 1): string {
  return `<path d="${d}" fill="${fill}" opacity="${op}"/>`;
}
function Ci(x: Ctx, cx: number, cy: number, r: number, fill: string, outline = true, extra = ''): string {
  return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}"${outline ? ` stroke="${x.O}" stroke-width="${SW}"` : ''}${extra}/>`;
}
function El(x: Ctx, cx: number, cy: number, rx: number, ry: number, fill: string, outline = true, extra = ''): string {
  return `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="${fill}"${outline ? ` stroke="${x.O}" stroke-width="${SW}"` : ''}${extra}/>`;
}
function Rc(x: Ctx, rx0: number, ry0: number, w: number, h: number, r: number, fill: string, outline = true, extra = ''): string {
  return `<rect x="${rx0}" y="${ry0}" width="${w}" height="${h}" rx="${r}" fill="${fill}"${outline ? ` stroke="${x.O}" stroke-width="${SW}"` : ''}${extra}/>`;
}
/** Dicker Strich mit Umriss (Seile, Stiele, Henkel) */
function S2(x: Ctx, d: string, w: number, color: string): string {
  return `<path d="${d}" fill="none" stroke="${x.O}" stroke-width="${w + SW * 1.6}" stroke-linecap="round" stroke-linejoin="round"/><path d="${d}" fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
}
/** Glanzlicht */
function hi(d: string, w = 2, op = 0.5): string {
  return Ln(d, '#fffaf0', w, op);
}
function g(transform: string, body: string): string {
  return `<g transform="${transform}">${body}</g>`;
}

const IRON = '#9aa0a8';

// ───────────────────────────── Waffen & Schilde ─────────────────────────────

function hiltColors(x: Ctx): { guard: string; grip: string } {
  if (isGoldish(x.a)) return { guard: tone(x, 'gd', x.a), grip: tone(x, 'gp', '#4a2c18') };
  return { guard: tone(x, 'gd', darken(x.c, 0.3)), grip: tone(x, 'gp', x.a) };
}

function sword(x: Ctx): string {
  const { guard, grip } = hiltColors(x);
  return g('rotate(45 32 32) translate(32 32) scale(1.1) translate(-32 -32.5)',
    P(x, 'M32,5 L37.2,12 V41 H26.8 V12 Z', x.M) +
    F('M32,6.5 L28,12.4 V40 H32 Z', '#ffffff', 0.22) +
    Ln('M32,13 V38', x.D, 1.3, 0.7) +
    Rc(x, 19, 40, 26, 5, 2.4, guard) +
    Rc(x, 29, 45, 6, 12, 1.5, grip) +
    Ln('M29.5,48 L34.5,50 M29.5,51.5 L34.5,53.5', darken(x.a, 0.5), 1, 0.7) +
    Ci(x, 32, 59.3, 3.6, guard) +
    hi('M30.6,10 L29.8,36', 1.2, 0.6));
}

function longsword(x: Ctx): string {
  const { guard, grip } = hiltColors(x);
  return g('rotate(45 32 32) translate(32 32) scale(1.04) translate(-32 -31)',
    P(x, 'M32,1.5 L35.8,7 V40 H28.2 V7 Z', x.M) +
    F('M32,3 L29.4,7.4 V39 H32 Z', '#ffffff', 0.22) +
    Ln('M32,8 V37', x.D, 1.2, 0.7) +
    P(x, 'M15,39.5 Q32,43 49,39.5 L49.5,43.5 Q32,46.5 14.5,43.5 Z', guard) +
    Rc(x, 29.3, 44.5, 5.4, 13.5, 1.5, grip) +
    Ln('M29.7,47 L34.3,49 M29.7,50.5 L34.3,52.5 M29.7,54 L34.3,56', darken(x.a, 0.55), 1, 0.6) +
    Ci(x, 32, 60, 3.4, guard) +
    hi('M30.8,8 L30.4,36', 1.1, 0.6));
}

function dagger(x: Ctx): string {
  const { guard, grip } = hiltColors(x);
  return g('rotate(45 32 32) translate(32 32) scale(1.3) translate(-32 -33)',
    P(x, 'M32,10 C35.5,17 37,24 36,39 H28 C27,24 28.5,17 32,10 Z', x.M) +
    F('M32,12 C29.6,18 28.8,25 29.2,38 H32 Z', '#ffffff', 0.24) +
    Ln('M32,17 V36', x.D, 1.1, 0.6) +
    Rc(x, 23.5, 39, 17, 4.4, 2.2, guard) +
    Rc(x, 29.2, 43.4, 5.6, 10, 1.6, grip) +
    Ln('M29.6,46 L34.4,48 M29.6,49.5 L34.4,51.5', darken(x.a, 0.55), 1, 0.6) +
    Ci(x, 32, 55.8, 3.1, guard));
}

function axe(x: Ctx): string {
  const metal = x.M;
  return g('rotate(28 32 34)',
    Rc(x, 30.5, 9, 5.5, 53, 2.5, tone(x, 'hd', x.a)) +
    Ln('M32.3,14 V58', lighten(x.a, 0.35), 1.1, 0.6) +
    P(x, 'M33,12 L22,13 Q17,9 11,4.5 Q3.5,18 10,31.5 Q16.5,25 22,24 L33,24 Z', metal) +
    Rc(x, 33.5, 12.5, 7, 11, 1.6, metal) +
    hi('M11.6,7.5 Q6.2,18 10.6,28.5', 1.6, 0.65) +
    Ln('M22,15.5 Q19,18 22,21.5', x.D, 1.1, 0.6) +
    Ci(x, 34.6, 18, 1.3, x.D, false));
}

function hammer(x: Ctx): string {
  return g('rotate(32 32 34)',
    Rc(x, 29.6, 20, 5.2, 41, 2.4, tone(x, 'hd', x.a)) +
    Ln('M31.4,28 V58', lighten(x.a, 0.35), 1.1, 0.55) +
    Rc(x, 27.5, 21.5, 9, 6, 1.5, tone(x, 'cl', darken(x.c, 0.15))) +
    P(x, 'M12,8 H43 L53,12 V20 L43,24 H12 Z', x.M) +
    Rc(x, 9, 7, 6, 18, 1.5, tone(x, 'fc', lighten(x.c, 0.1))) +
    hi('M16,10.5 H42', 1.5, 0.55) +
    Ln('M43,9 V23', x.D, 1, 0.6));
}

function staff(x: Ctx): string {
  const shaft = 'M15,61 C21,46 30,30 43,13';
  const bind = lighten(x.a, 0.12);
  return S2(x, shaft, 5.5, x.c) +
    Ln('M15.8,58 C21.5,45 29.5,30 41,14.5', lighten(x.c, 0.38), 1.3, 0.7) +
    P(x, 'M40,17 C36,13 38,6 44,5 C49,3 55,6 55,11 C56,16 52,20 47,19 C45,22 41,21 40,17 Z', tone(x, 'kn', x.c)) +
    Ln('M44,9 C46,8 49,9 50,11', darken(x.c, 0.45), 1.2, 0.8) +
    Ci(x, 47.5, 12.5, 1.4, darken(x.c, 0.5), false) +
    S2(x, 'M33,25.5 L39.5,29.5', 2.2, bind) +
    S2(x, 'M35,22.5 L41.5,26.5', 2.2, bind) +
    hi('M42,7.5 C44,6 47,6 49,6.8', 1.3, 0.55);
}

function sickle(x: Ctx): string {
  return S2(x, 'M13.5,59 L24,43', 5.2, x.a) +
    Ln('M14.6,56 L22.6,44.2', lighten(x.a, 0.35), 1.1, 0.6) +
    Rc(x, 21.5, 39.5, 6.5, 4.5, 1.2, tone(x, 'fe', darken(x.c, 0.25)), true, ' transform="rotate(-56 24.7 41.7)"') +
    P(x, 'M23,41 C17,23 28,7 46,7 C54,7 59,13 58,20 C53,14 45,13 38.5,16 C30.5,20.5 27.5,31 28.5,41 Z', x.M) +
    hi('M56,18 C51,14.5 44.5,14.5 38.5,17.2 C31.5,21 28.8,30.5 29.5,39', 1.4, 0.75) +
    Ln('M23.5,36 C20.5,25 27,13 40,10', x.D, 1, 0.5);
}

function shieldRound(x: Ctx): string {
  const rim = tone(x, 'rm', x.a);
  return Ci(x, 32, 32, 26.5, rim) +
    Ci(x, 32, 32, 22.5, x.M, false) +
    `<circle cx="32" cy="32" r="22.5" fill="none" stroke="${darken(x.a, 0.55)}" stroke-width="1.2"/>` +
    Ln('M21,12.5 V51.5 M43,12.5 V51.5 M32,9.5 V54.5', darken(x.c, 0.4), 1.3, 0.55) +
    [0, 45, 90, 135, 180, 225, 270, 315].map((deg) => {
      const r = (deg * Math.PI) / 180;
      return Ci(x, +(32 + Math.cos(r) * 24.5).toFixed(2), +(32 + Math.sin(r) * 24.5).toFixed(2), 1.15, lighten(x.a, 0.45), false);
    }).join('') +
    Ci(x, 32, 32, 8, rgrad(x, 'bs', lighten(x.a, 0.6), darken(x.a, 0.25))) +
    hi('M27.5,29 C28.5,27 30,26.2 31.6,26', 1.6, 0.8) +
    hi('M13,26 C15,18 21,12 29,10', 2, 0.35);
}

function shieldHeater(x: Ctx): string {
  const em = tone(x, 'em', x.a);
  return P(x, 'M9,7 H55 V28 C55,46 45,55 32,61.5 C19,55 9,46 9,28 Z', em) +
    P(x, 'M13.8,11.6 H50.2 V28 C50.2,42.5 42,50.5 32,56 C22,50.5 13.8,42.5 13.8,28 Z', x.M, ' stroke-width="1.4"') +
    F('M13.8,11.6 H32 V56 C22,50.5 13.8,42.5 13.8,28 Z', '#ffffff', 0.1) +
    Rc(x, 30, 33, 4, 11, 1, em, true, ' stroke-width="1.4"') +
    P(x, 'M32,17.5 C36,17.5 38,20 37.6,22 C41,22 42.5,25.5 41,28.5 C42,31.5 39,34.5 35.5,33.5 C34,35.5 30,35.5 28.5,33.5 C25,34.5 22,31.5 23,28.5 C21.5,25.5 23,22 26.4,22 C26,20 28,17.5 32,17.5 Z', em, ' stroke-width="1.4"') +
    hi('M16.5,15 V28 C16.5,36 19,42 23,46.5', 1.6, 0.45);
}

function lantern(x: Ctx): string {
  const glow = rgrad(x, 'gl', x.a, x.a, 0.5, 0.5, 0.5, 0.55, 0);
  const glass = rgrad(x, 'gs', '#fffbe6', x.a, 0.5, 0.55, 0.65);
  return Ci(x, 32, 34, 27, glow, false) +
    S2(x, 'M25,14 C25,4.5 39,4.5 39,14', 2.2, x.c) +
    Rc(x, 21, 17.5, 22, 31, 2.5, glass) +
    P(x, 'M32,25 C36.5,31 37.5,36 32,42.5 C26.5,36 27.5,31 32,25 Z', '#fff6d8', ' stroke-width="0" opacity="0.95"') +
    P(x, 'M32,30 C34.2,33.5 34.4,36.5 32,39.5 C29.6,36.5 29.8,33.5 32,30 Z', '#ffe08a', ' stroke-width="0"') +
    Ln('M26.5,18.5 V47.5 M37.5,18.5 V47.5', darken(x.c, 0.35), 1.8, 0.9) +
    P(x, 'M18,19 L25,10.5 H39 L46,19 Z', x.M) +
    Ci(x, 32, 9.5, 2.3, x.M) +
    P(x, 'M17.5,47.5 H46.5 L43,54.5 H21 Z', x.M) +
    hi('M22.5,23 V42', 1.4, 0.55) +
    hi('M21.5,17 L26,12.5', 1.2, 0.5);
}

// ───────────────────────────── Kopfbedeckungen ─────────────────────────────

function helmet(x: Ctx): string {
  return P(x, 'M14,44 H50 C48.5,50 44.5,53 40,53 H24 C19.5,53 15.5,50 14,44 Z', '#1a110b') +
    P(x, 'M12.5,41 C12.5,20 21,8.5 32,8.5 C43,8.5 51.5,20 51.5,41 Z', x.M) +
    Ln('M32,9 V37', x.D, 1.2, 0.55) +
    Rc(x, 10.5, 36.5, 43, 7.5, 2.2, tone(x, 'bd', darken(x.c, 0.18))) +
    [16, 23, 41, 48].map((cx) => Ci(x, cx, 40.2, 1.3, lighten(x.c, 0.5), false)).join('') +
    Rc(x, 29.4, 39, 5.2, 18, 1.8, x.M) +
    hi('M19.5,34 C19.5,22 24,14.5 30,12', 2.4, 0.5) +
    hi('M31,42 V54', 1, 0.45);
}

function hood(x: Ctx): string {
  return P(x, 'M33,4.5 C19,6 12,20 12.5,35 C12.5,45 8,52 5,59.5 H59 C56,52 51.5,45 51.5,35 C51.5,22 46,8 33,4.5 Z', x.M) +
    P(x, 'M32,18 C40,18 44.5,26 44,36 C43.5,44 38.5,50 32,50 C25.5,50 20.5,44 20,36 C19.5,26 24,18 32,18 Z', tone(x, 'in', darken(x.c, 0.45))) +
    F('M32,22 C38,22 41,29 40.5,36 C40,43 36.5,47 32,47 C27.5,47 24,43 23.5,36 C23,29 26,22 32,22 Z', '#140c08', 0.85) +
    Ln('M8,58 C14,52 18,50 22,49.5 M56,58 C50,52 46,50 42,49.5', x.D, 1.3, 0.6) +
    Ln('M33,5 C38,9 42,12 44,16', x.D, 1.2, 0.5) +
    hi('M16,38 C15.5,26 20,14 30,9', 2.2, 0.4);
}

function hat(x: Ctx): string {
  const band = tone(x, 'bn', darken(x.c, 0.45));
  return El(x, 32, 45, 28, 8, tone(x, 'br', darken(x.c, 0.08))) +
    P(x, 'M17.5,45 C16.5,31 21,20.5 32,20.5 C43,20.5 47.5,31 46.5,45 C40,47.5 24,47.5 17.5,45 Z', x.M) +
    P(x, 'M17.6,38 C25,40 39,40 46.4,38 L46.5,44 C39,46.5 25,46.5 17.5,44 Z', band, ' stroke-width="1.6"') +
    P(x, 'M43,40 C52,31 57,17 51.5,4.5 C46.5,13 42.5,26 39.5,38 Z', x.A) +
    Ln('M41.5,38.5 C46,28 50,17 51.5,6', darken(x.a, 0.45), 1.1, 0.8) +
    Ln('M45,27 L50,26 M44,31 L48.5,31 M47,21 L52,19.5', darken(x.a, 0.35), 0.9, 0.6) +
    hi('M22,38 C21.5,30 24,24 29,22.5', 2, 0.4) +
    hi('M10,47 C14,50 22,51.5 30,51.8', 1.4, 0.3);
}

function circlet(x: Ctx): string {
  const ring = 'M6,36 a26,14 0 1,0 52,0 a26,14 0 1,0 -52,0 Z M11.5,35 a20.5,9.2 0 1,0 41,0 a20.5,9.2 0 1,0 -41,0 Z';
  const gemFill = rgrad(x, 'gm', lighten(x.a, 0.7), darken(x.a, 0.2));
  return P(x, ring, x.M, ' fill-rule="evenodd"') +
    Ln('M9,40 C16,46.5 26,48.5 32,48.6 C38,48.5 48,46.5 55,40', darken(x.c, 0.35), 1, 0.6) +
    P(x, 'M17,46.5 C18,43 18.5,40 18,36.5 C20.5,39.5 22,42.5 22.5,47.8 Z M47,46.5 C46,43 45.5,40 46,36.5 C43.5,39.5 42,42.5 41.5,47.8 Z', x.M, ' stroke-width="1.6"') +
    P(x, 'M22.5,50 C26.5,43.5 29.5,35 32,21 C34.5,35 37.5,43.5 41.5,50 C36,51.2 28,51.2 22.5,50 Z', x.M) +
    P(x, 'M32,33 L37,40.5 L32,48 L27,40.5 Z', gemFill, ' stroke-width="1.6"') +
    Ci(x, 14, 42.5, 2.2, gemFill, true, ' stroke-width="1.3"') + Ci(x, 50, 42.5, 2.2, gemFill, true, ' stroke-width="1.3"') +
    hi('M10,32 C15,25.5 24,23 31,22.6', 1.6, 0.6) +
    hi('M30.2,38 L31.6,36', 1.3, 0.9);
}

function cap(x: Ctx): string {
  return P(x, 'M33,16 C38,8.5 45,6 50,8 C46,10.5 41.5,14 38.5,18.5 Z', x.M) +
    P(x, 'M9.5,44 C9.5,26 19.5,14.5 32.5,14.5 C45.5,14.5 55,26 54.5,44 Z', x.M) +
    Rc(x, 7.5, 39.5, 49, 10.5, 5, x.A) +
    Ln('M14,41.5 V48 M20,41.5 V48 M26,41.5 V48 M32,41.5 V48 M38,41.5 V48 M44,41.5 V48 M50,41.5 V48', darken(x.a, 0.35), 1.1, 0.55) +
    Ln('M20,38 C22,28 26,22 32,19 M40,38 C40,30 39,24 36,19.5', x.D, 1.1, 0.45) +
    hi('M14.5,36 C15.5,27 21,20 28,17.5', 2.2, 0.45);
}

// ───────────────────────────── Kleidung ─────────────────────────────

const TUNIC = 'M22,7 L15,9.5 L5,22 L12,30 L18,25.5 V56 C26,58 38,58 46,56 V25.5 L52,30 L59,22 L49,9.5 L42,7 C40,11.5 36,13.5 32,13.5 C28,13.5 24,11.5 22,7 Z';

function tunic(x: Ctx): string {
  const buckle = isGoldish(x.a) ? x.A : tone(x, 'bk', '#c8b070');
  return P(x, TUNIC, x.M) +
    F('M22,7 L15,9.5 L5,22 L12,30 L18,25.5 V56 C22,57 26,57.6 30,57.8 V14 C26,13 23.5,10.5 22,7 Z', '#ffffff', 0.08) +
    Ln('M24,8.5 C26,13 29,15.5 32,15.5 C35,15.5 38,13 40,8.5', x.D, 1.3, 0.8) +
    Ln('M32,15.5 V24 M30,18 L34,19 M30,21 L34,22', x.D, 1.1, 0.7) +
    Ln('M7.5,23.5 L13.5,29 M56.5,23.5 L50.5,29 M18,52.5 C26,54.5 38,54.5 46,52.5', x.D, 1.2, 0.55) +
    Ln('M24,41 L22,54 M40,41 L42,54 M24,26 L23,33', x.D, 1, 0.35) +
    Rc(x, 17.5, 34.5, 29, 5.5, 1.5, x.A, true, ' stroke-width="1.6"') +
    Rc(x, 28.5, 33.3, 7, 8, 1.5, buckle, true, ' stroke-width="1.5"') +
    hi('M14.5,12.5 L8,21.5', 1.6, 0.4);
}

function robe(x: Ctx): string {
  const path = 'M22,5.5 L14,8.5 L5,24 L11.5,30.5 L16.5,26 L13,60 C25,62 39,62 51,60 L47.5,26 L52.5,30.5 L59,24 L50,8.5 L42,5.5 C40,10 36,12 32,12 C28,12 24,10 22,5.5 Z';
  return P(x, path, x.M) +
    F('M22,5.5 L14,8.5 L5,24 L11.5,30.5 L16.5,26 L13,60 C19,61 24,61.5 29,61.7 V12 C25.5,11 23.3,9 22,5.5 Z', '#ffffff', 0.08) +
    P(x, 'M29.3,12.2 C31,12.5 33,12.5 34.7,12.2 L35.8,61.7 H28.2 Z', x.A, ' stroke-width="1.5"') +
    P(x, 'M13.4,56.2 C25,58.3 39,58.3 50.6,56.2 L51,60 C39,62 25,62 13,60 Z', x.A, ' stroke-width="1.5"') +
    P(x, 'M5,24 L11.5,30.5 L13.8,28.4 L7.3,21.8 Z M59,24 L52.5,30.5 L50.2,28.4 L56.7,21.8 Z', x.A, ' stroke-width="1.5"') +
    Ln('M22,5.5 C24,10 28,12 32,12 C36,12 40,10 42,5.5', x.D, 1.3, 0.8) +
    Ln('M16.4,33 C26,35.5 38,35.5 47.6,33', darken(x.c, 0.5), 1.6, 0.7) +
    Ln('M21,38 L18.5,55 M43,38 L45.5,55 M25,40 L24,55', x.D, 1, 0.35) +
    [19, 25, 31].map((cy) => Ci(x, 32, cy, 1.1, lighten(x.a, 0.4), false)).join('') +
    hi('M13.5,11.5 L7.5,22.5', 1.5, 0.4);
}

function jerkin(x: Ctx): string {
  return P(x, TUNIC, x.A) +
    Ln('M7.5,23.5 L13.5,29 M56.5,23.5 L50.5,29', darken(x.a, 0.4), 1.2, 0.6) +
    P(x, 'M21,8 L17,11 L16.6,55.5 C26,58 38,58 47.4,55.5 L47,11 L43,8 C41,15 37,21 32,23.5 C27,21 23,15 21,8 Z', x.M) +
    F('M21,8 L17,11 L16.6,55.5 C21,56.8 25,57.4 29,57.7 V22 C25,19 22.5,14 21,8 Z', '#ffffff', 0.09) +
    Ln('M19.5,13 L19.2,53 M44.5,13 L44.8,53', lighten(x.c, 0.35), 0.9, 0.55, ' stroke-dasharray="2 2"') +
    Ln('M28.5,17.5 L35.5,21 M35.5,17.5 L28.5,21 M27.5,13.5 L36.5,17 M36.5,13.5 L27.5,17', '#e8dcc0', 1, 0.85) +
    Rc(x, 16.6, 40, 30.8, 5, 1.2, tone(x, 'bl', darken(x.c, 0.45)), true, ' stroke-width="1.5"') +
    Rc(x, 29, 39, 6, 7, 1.3, tone(x, 'bk', '#c8b070'), true, ' stroke-width="1.4"') +
    Ln('M32,24 V39 M32,46 V56', darken(x.c, 0.45), 1.2, 0.7);
}

function armor(x: Ctx): string {
  const pl = x.A;
  return P(x, 'M17,15 C21,11 27,11 32,13 C37,11 43,11 47,15 L48.5,45 C42,54.5 22,54.5 15.5,45 Z', x.M) +
    F('M17,15 C21,11 27,11 32,13 V53 C25,52.5 19,49.5 15.5,45 Z', '#ffffff', 0.1) +
    Ln('M16.9,23.5 C26,26.5 38,26.5 47.1,23.5 M16.5,31.5 C26,34.5 38,34.5 47.5,31.5 M16.1,39.5 C26,42.5 38,42.5 47.9,39.5', x.D, 1.3, 0.6) +
    Ln('M32,14 V52', x.D, 1.2, 0.5) +
    P(x, 'M25,12.3 C27,17 37,17 39,12.3 C36.5,11 34,11.6 32,13 C30,11.6 27.5,11 25,12.3 Z', '#1a110b') +
    P(x, 'M7,25 C5.5,16 12.5,10 21.5,12.5 C22.5,18 20.5,23.5 16,26.5 C12.5,28 9.5,27.5 7,25 Z', pl) +
    P(x, 'M57,25 C58.5,16 51.5,10 42.5,12.5 C41.5,18 43.5,23.5 48,26.5 C51.5,28 54.5,27.5 57,25 Z', pl) +
    Ci(x, 12, 19.5, 1.2, lighten(x.a, 0.5), false) + Ci(x, 52, 19.5, 1.2, lighten(x.a, 0.5), false) +
    hi('M10,21 C10.5,16.5 14,14 18,14', 1.4, 0.45) +
    hi('M20,19 C19.5,28 19.5,38 20.5,45', 1.8, 0.35);
}

function chainmail(x: Ctx): string {
  const pid = `${x.id}ring`;
  x.defs.push(`<pattern id="${pid}" width="4" height="3.6" patternUnits="userSpaceOnUse"><path d="M0.4,1.8 a1.6,1.5 0 1,0 3.2,0 a1.6,1.5 0 1,0 -3.2,0" fill="none" stroke="${darken(x.c, 0.55)}" stroke-width="0.75"/><path d="M-1.6,0 a1.6,1.5 0 0,0 3.2,0 M2.4,0 a1.6,1.5 0 0,0 3.2,0" fill="none" stroke="${darken(x.c, 0.55)}" stroke-width="0.75"/></pattern>`);
  const body = 'M22,8 L14,11 L8,26 L15,29 L18,24.5 V55 C26,57.5 38,57.5 46,55 V24.5 L49,29 L56,26 L50,11 L42,8 C40,12 36,14 32,14 C28,14 24,12 22,8 Z';
  return P(x, body, x.M) +
    F(body, `url(#${pid})`, 0.9) +
    F('M22,8 L14,11 L8,26 L15,29 L18,24.5 V55 C22,56.3 26,57 30,57.4 V14 C26,13 23.5,11 22,8 Z', '#ffffff', 0.12) +
    P(x, 'M22,8 C24,12 28,14 32,14 C36,14 40,12 42,8 L39.5,6.8 C37,10 35,11 32,11 C29,11 27,10 24.5,6.8 Z', x.A, ' stroke-width="1.5"') +
    Ln('M8.5,25 L15,28 M55.5,25 L49,28 M18,52.5 C26,55 38,55 46,52.5', darken(x.c, 0.5), 1.6, 0.8) +
    Rc(x, 17.6, 35.5, 28.8, 4.8, 1.2, x.A, true, ' stroke-width="1.5"') +
    hi('M21,18 V50', 2, 0.3);
}

function apron(x: Ctx): string {
  return P(x, TUNIC, x.A) +
    Ln('M24,8.5 C26,13 29,15.5 32,15.5 C35,15.5 38,13 40,8.5 M7.5,23.5 L13.5,29 M56.5,23.5 L50.5,29', darken(x.a, 0.4), 1.2, 0.6) +
    Ln('M23.5,17 L21,9.5 M40.5,17 L43,9.5', darken(x.c, 0.3), 2, 0.95) +
    P(x, 'M23,16 H41 V30 C45,30 48,31 48.2,33 L49.5,56.5 C40,59.5 24,59.5 14.5,56.5 L15.8,33 C16,31 19,30 23,30 Z', x.M) +
    F('M23,16 H31 V58.8 C25,58.6 19,57.8 14.5,56.5 L15.8,33 C16,31 19,30 23,30 Z', '#ffffff', 0.1) +
    Ln('M16,32.5 C12,33 9.5,36 10,40 M48,32.5 C52,33 54.5,36 54,40', darken(x.c, 0.3), 1.6, 0.9) +
    Rc(x, 25.5, 39, 13, 9.5, 1.5, tone(x, 'pk', darken(x.c, 0.12)), true, ' stroke-width="1.4"') +
    Ln('M25,18.5 H39 M17.5,54 C26,56.3 38,56.3 46.5,54', lighten(x.c, 0.35), 0.9, 0.6, ' stroke-dasharray="2 1.6"');
}

function trousers(x: Ctx): string {
  return P(x, 'M17,8 H47 L51.5,58 H37 L32,25 L27,58 H12.5 Z', x.M) +
    F('M17,8 H32 V25 L27,58 H12.5 Z', '#ffffff', 0.09) +
    Rc(x, 16.5, 7, 31, 6.5, 1.5, x.A, true, ' stroke-width="1.6"') +
    Ln('M22,8 V13.5 M42,8 V13.5', darken(x.c, 0.5), 1.4, 0.7) +
    Ln('M32,13.5 V21', x.D, 1.2, 0.7) +
    Ln('M23,17 L20,54 M41,17 L44,54', x.D, 1, 0.35) +
    Ln('M13.3,53.5 H26.6 M37.4,53.5 H50.8', x.D, 1.2, 0.55) +
    Ln('M26,13.5 C27,16 29,17 31,17', x.D, 1, 0.5) +
    hi('M18.5,16 L15.5,50', 1.6, 0.4);
}

function boots(x: Ctx): string {
  const metalToe = lum(x.a) > 0.5 && !isGoldish(x.a) && x.has;
  return P(x, 'M18.5,9 H38 V35 C38,38.5 41,40.5 47,42 C54,43.5 57.5,47.5 57.5,52.5 V55 H18.5 Z', x.M) +
    F('M18.5,9 H26 V55 H18.5 Z', '#ffffff', 0.1) +
    Rc(x, 16.5, 53, 43, 6.5, 2.4, tone(x, 'so', darken(x.c, 0.6))) +
    Rc(x, 16.5, 52.5, 10, 7, 1.5, tone(x, 'hl', darken(x.c, 0.5))) +
    (metalToe ? P(x, 'M44,41.5 C52,42.5 57.5,46.5 57.5,52.5 V54.5 H44 Z', x.A, ' stroke-width="1.6"') : '') +
    Rc(x, 16, 6, 24.5, 9.5, 2.2, metalToe ? tone(x, 'cf', darken(x.c, 0.25)) : x.A) +
    Ln('M38,30 L30,33 M38,25 L30,28', x.D, 1.2, 0.6) +
    Ln('M20.5,18 V50', lighten(x.c, 0.35), 0.9, 0.5, ' stroke-dasharray="2 2"') +
    hi('M42,44 C48,44.5 53,46.5 55,50', 1.4, 0.4);
}

function shoes(x: Ctx): string {
  return g('translate(32 38) scale(1.12) translate(-32 -42)', P(x, 'M7,41 C7,34 13,30.5 21.5,30.5 C25,35.5 33,36 38.5,33.5 C47,34.5 56.5,39.5 57.5,46.5 V49.5 H7 Z', x.M) +
    F('M7,41 C7,34 13,30.5 21.5,30.5 C23,32.5 25,33.8 27.5,34.5 L26,49.5 H7 Z', '#ffffff', 0.1) +
    Rc(x, 5.5, 47.5, 54, 6.5, 2.6, tone(x, 'so', darken(x.c, 0.6))) +
    Ln('M10.5,34.5 C14,32 19,31.5 22,33.5', darken(x.c, 0.6), 1.6, 0.9) +
    Ln('M27,35 L33,38.5 M33,34.5 L28,39 M31,34.8 L36.5,38 M36.5,34.3 L31.5,38.6', '#e8dcc0', 1, 0.9) +
    Ln('M12,44 C24,45.5 40,45.5 54,44', x.D, 1, 0.45, ' stroke-dasharray="2 1.8"') +
    hi('M42,37.5 C48,38.5 53,41 55,44', 1.4, 0.4));
}

function cloak(x: Ctx): string {
  return P(x, 'M23,8 C19,10 17,15 15.5,21 C11.5,33 8,46 5.5,58.5 C20,61 44,61 58.5,58.5 C56,46 52.5,33 48.5,21 C47,15 45,10 41,8 Z', x.M) +
    P(x, 'M27.5,15 C26.5,30 25.5,45 24.5,60 C29.5,60.4 34.5,60.4 39.5,60 C38.5,45 37.5,30 36.5,15 Z', tone(x, 'ln', darken(x.c, 0.42)), ' stroke-width="1.5"') +
    Ln('M18,28 C16,38 14,48 13,58 M23,26 C22,38 20,48 19.5,59.5 M46,28 C48,38 50,48 51,58 M41,26 C42,38 44,48 44.5,59.5', x.D, 1.1, 0.45) +
    P(x, 'M20,9.5 C23.5,16 40.5,16 44,9.5 C41,5.5 23,5.5 20,9.5 Z', tone(x, 'cl', lighten(x.c, 0.12))) +
    Ci(x, 32, 14.5, 4, rgrad(x, 'cp', lighten(x.a, 0.6), darken(x.a, 0.2))) +
    Ci(x, 32, 14.5, 1.6, darken(x.a, 0.3), false) +
    hi('M17,24 C14,35 11.5,46 9.5,56', 1.8, 0.35);
}

function amulet(x: Ctx): string {
  const cord = darken(x.a, 0.25);
  return S2(x, 'M17,4 C17,16 25,24 32,27 M47,4 C47,16 39,24 32,27', 1.8, cord) +
    Ci(x, 32, 28.5, 3, x.A, true, ' stroke-width="1.6"') +
    Ci(x, 32, 44.5, 16, x.A) +
    [0, 45, 90, 135, 180, 225, 270, 315].map((deg) => {
      const r = (deg * Math.PI) / 180;
      return Ci(x, +(32 + Math.cos(r) * 13.4).toFixed(2), +(44.5 + Math.sin(r) * 13.4).toFixed(2), 1.1, lighten(x.a, 0.55), false);
    }).join('') +
    Ci(x, 32, 44.5, 10.5, rgrad(x, 'st', lighten(x.c, 0.65), darken(x.c, 0.25), 0.38, 0.32, 0.8), true, ' stroke-width="1.8"') +
    hi('M26,41.5 C27.5,38 30,36.5 33,36.2', 2, 0.8) +
    Ci(x, 36, 48.5, 1.3, '#ffffff', false, ' opacity="0.6"');
}

// ───────────────────────────── Verbrauchsgüter ─────────────────────────────

function potion(x: Ctx): string {
  const flask = 'M27,14 H37 V26.5 C44.5,28.5 49.5,35 49.5,42.5 C49.5,52 41.5,59.5 32,59.5 C22.5,59.5 14.5,52 14.5,42.5 C14.5,35 19.5,28.5 27,26.5 Z';
  const cid = `${x.id}cl`;
  x.defs.push(`<clipPath id="${cid}"><path d="${flask}"/></clipPath>`);
  const liquid = grad(x, 'lq', lighten(x.c, 0.3), x.c, darken(x.c, 0.35), false);
  const spark = x.has ? x.a : lighten(x.c, 0.6);
  return F(flask, '#d8ecf4', 0.22) +
    `<g clip-path="url(#${cid})"><rect x="10" y="34" width="44" height="30" fill="${liquid}"/>` +
    `<ellipse cx="32" cy="34" rx="17" ry="2.6" fill="${lighten(x.c, 0.35)}"/></g>` +
    Ci(x, 26, 46, 1.6, spark, false, ' opacity="0.8"') + Ci(x, 37, 50, 1.1, spark, false, ' opacity="0.7"') + Ci(x, 33, 41, 0.9, spark, false, ' opacity="0.7"') +
    P(x, flask, 'none') +
    Rc(x, 24.5, 12.5, 15, 4, 1.6, '#cfe0e6') +
    Rc(x, 26, 5.5, 12, 8, 2, tone(x, 'ck', '#b0844e')) +
    hi('M19.5,38 C19.5,34.5 21.5,32 24,30.5', 2, 0.75) +
    hi('M18.5,44 V48', 2, 0.5);
}

function leafPath(len: number, w: number): string {
  return `M0,0 C${w},${-len * 0.3} ${w},${-len * 0.75} 0,${-len} C${-w},${-len * 0.75} ${-w},${-len * 0.3} 0,0 Z`;
}

function herb(x: Ctx): string {
  const leafCol = lighten(x.a, 0.12);
  const leaf = tone(x, 'lf', leafCol);
  const leaves: [number, number, number, number][] = [
    [29.5, 47, -62, 14], [26, 36, -52, 13], [20.5, 26, -38, 11], [34.5, 47, 62, 14], [38.5, 36, 55, 13], [43.5, 27, 42, 11], [32, 40, -18, 12], [33, 28, 22, 11],
  ];
  const vein = darken(x.a, 0.3);
  return S2(x, 'M32,58 C31,46 25,32 17,17 M32,58 C32,44 32.5,28 33,9 M32,58 C34,46 40,32 47,19', 2, darken(x.a, 0.05)) +
    leaves.map(([lx, ly, rot, len]) => `<g transform="translate(${lx} ${ly}) rotate(${rot})">${P(x, leafPath(len, 5.4), leaf, ' stroke-width="1.5"')}${Ln(`M0,-1.5 V${-len + 2.5}`, vein, 0.9, 0.7)}</g>`).join('') +
    [[17, 16], [33, 8], [47, 18], [13.5, 20], [21, 12], [37, 5.5], [29, 5.5], [44, 14], [50.5, 21.5]].map(([cx, cy], i) =>
      Ci(x, cx, cy, i < 3 ? 3.6 : 2.8, rgrad(x, `b${i}`, lighten(x.c, 0.6), x.c), true, ' stroke-width="1.4"')).join('') +
    S2(x, 'M27.5,52.5 L36.5,51.5', 2.6, '#c8a870');
}

function flower(x: Ctx): string {
  const petal = tone(x, 'pt', x.c, 0.8);
  const green = tone(x, 'lf', x.a);
  return S2(x, 'M32,60 C31,50 33,40 32,28', 2, darken(x.a, 0.1)) +
    `<g transform="translate(31.5 50) rotate(-58)">${P(x, leafPath(13, 4.5), green, ' stroke-width="1.6"')}</g>` +
    `<g transform="translate(32.5 44) rotate(52)">${P(x, leafPath(11, 4), green, ' stroke-width="1.6"')}</g>` +
    [0, 45, 90, 135, 180, 225, 270, 315].map((deg) => `<ellipse cx="32" cy="12.5" rx="4.6" ry="8.2" fill="${petal}" stroke="${x.O}" stroke-width="1.6" transform="rotate(${deg} 32 22)"/>`).join('') +
    Ci(x, 32, 22, 5.8, rgrad(x, 'ct', lighten(darken(x.c, 0.5), 0.2), darken(x.c, 0.6)), true, ' stroke-width="1.6"') +
    Ci(x, 30.3, 20.5, 1.1, lighten(x.c, 0.5), false) + Ci(x, 33.6, 23, 0.9, lighten(x.c, 0.4), false);
}

function mushroom(x: Ctx): string {
  return P(x, 'M24,33 C24,44 22,51 19.5,57.5 C27,60 37,60 44.5,57.5 C42,51 40,44 40,33 Z', tone(x, 'sm', x.a)) +
    Ln('M28,38 C28,45 27,51 25.5,56 M35,38 C35.5,45 36,51 37,56', darken(x.a, 0.25), 1, 0.5) +
    P(x, 'M6.5,33 C6.5,17 19,7 32,7 C45,7 57.5,17 57.5,33 C50,38 14,38 6.5,33 Z', x.M) +
    Ln('M10,34 C18,37 46,37 54,34', darken(x.c, 0.4), 1.2, 0.7) +
    El(x, 24, 17, 6, 3.2, '#ffffff', false, ' opacity="0.22" transform="rotate(-25 24 17)"') +
    hi('M12,28 C12,20 17,14 23,11.5', 2.2, 0.45);
}

function bread(x: Ctx): string {
  const slash = (d: string): string => Ln(d, lighten(x.c, 0.5), 3.4, 0.95) + Ln(d, darken(x.c, 0.25), 1, 0.6, ' transform="translate(0.8 1.2)"');
  return P(x, 'M7,41 C7,27 19,19 32,19 C45,19 57,27 57,41 C57,49 50,53 32,53 C14,53 7,49 7,41 Z', x.M) +
    Ln('M9,45 C13,50.5 21,52.5 32,52.5 C43,52.5 51,50.5 55,45', darken(x.c, 0.35), 2, 0.5) +
    slash('M15,34 C17,29 21,26 25,25') + slash('M25,37 C27,31 31,27.5 36,26.5') + slash('M36,38 C38,33 42,29.5 47,28.5') +
    [[18, 40], [30, 43], [42, 41], [48, 35], [22, 28]].map(([cx, cy]) => Ci(x, cx, cy, 0.8, '#fff8ec', false, ' opacity="0.6"')).join('') +
    hi('M12,36 C13,30 17,25.5 22,23', 1.8, 0.4);
}

function cheese(x: Ctx): string {
  const rind = x.has ? x.A : tone(x, 'rd', mix(x.c, '#c06a20', 0.5));
  return P(x, 'M6,34 L58,24 V42.5 L6,50.5 Z', x.M) +
    P(x, 'M6,34 L46,14.5 C51,16 55,19.5 58,24 Z', tone(x, 'tp', lighten(x.c, 0.22))) +
    P(x, 'M46,14.5 C51,16 55,19.5 58,24 L58,28 C55,24 51,20.5 46,18.5 Z', rind, ' stroke-width="1.5"') +
    [[20, 41, 2.6, 1.8], [33, 39.5, 3.4, 2.3], [46, 36, 2.4, 1.7], [27, 46, 1.6, 1.1], [51, 40, 1.6, 1.1]].map(([cx, cy, rx, ry]) =>
      El(x, cx, cy, rx, ry, darken(x.c, 0.3), false) + El(x, cx + 0.4, cy - 0.4, rx * 0.65, ry * 0.55, darken(x.c, 0.45), false)).join('') +
    El(x, 34, 24, 2, 1, darken(x.c, 0.2), false) + El(x, 24, 29, 1.5, 0.8, darken(x.c, 0.2), false) +
    hi('M9,34 L56,24.8', 1.3, 0.55);
}

function apple(x: Ctx): string {
  const leaf = tone(x, 'lf', x.has ? x.a : '#5a8a3a');
  return P(x, 'M32,19 C24,12.5 9.5,14 9.5,33 C9.5,49 20,58.5 28,58.5 C30,58.5 31,57.5 32,57.5 C33,57.5 34,58.5 36,58.5 C44,58.5 54.5,49 54.5,33 C54.5,14 40,12.5 32,19 Z', rgrad(x, 'ap', lighten(x.c, 0.35), darken(x.c, 0.35), 0.35, 0.3, 0.8)) +
    S2(x, 'M32,20 C32,15 33,11 35.5,7.5', 1.8, '#5a3a20') +
    `<g transform="translate(35 12) rotate(62)">${P(x, leafPath(14, 4.6), leaf, ' stroke-width="1.6"')}${Ln('M0,-1 V-12', darken(x.has ? x.a : '#5a8a3a', 0.35), 0.8, 0.7)}</g>` +
    El(x, 21, 29, 4, 6.5, '#ffffff', false, ' opacity="0.35" transform="rotate(25 21 29)"') +
    Ln('M28,21 C30,22 34,22 36,21', darken(x.c, 0.45), 1.2, 0.6);
}

function stew(x: Ctx): string {
  const bowl = tone(x, 'bw', x.has ? x.a : '#6a4426');
  return Ln('M22,21 C18,16 26,13 22,7 M33,19 C29,14 37,11 33,4.5 M44,21 C40,16 48,13 44,7', '#f4eee0', 2, 0.45) +
    S2(x, 'M40,31 L53,12.5', 3, '#a8844a') +
    El(x, 32, 32, 27, 8, tone(x, 'rm', darken(x.has ? x.a : '#6a4426', 0.35))) +
    El(x, 32, 32.6, 23.5, 6, x.M, false) +
    Ci(x, 23, 32, 2.6, '#d8803a', true, ' stroke-width="1.2"') + Ci(x, 36, 34, 2.4, '#e0b060', true, ' stroke-width="1.2"') +
    Ci(x, 29.5, 30, 2, '#7a9a3a', true, ' stroke-width="1.2"') + Ci(x, 43, 31, 2.1, '#c86a3a', true, ' stroke-width="1.2"') +
    Ci(x, 17, 33.5, 1.6, '#e8d8a0', true, ' stroke-width="1.1"') +
    P(x, 'M5,32 C5,47 17,56.5 32,56.5 C47,56.5 59,47 59,32 A27,8 0 0,1 5,32 Z', bowl) +
    Ln('M8,42 C14,49 22,52 32,52.5', lighten(x.has ? x.a : '#6a4426', 0.4), 1.6, 0.5) +
    Ln('M14,42.5 C22,45 42,45 50,42.5', darken(x.has ? x.a : '#6a4426', 0.4), 1, 0.5);
}

function mug(x: Ctx): string {
  const foam = x.has ? x.a : '#f0e8d8';
  return S2(x, 'M44,25 C56,25 56,47 44,47', 4.5, darken(x.c, 0.35)) +
    P(x, 'M14,18 H44 V54 C44,56 42,57.5 40,57.5 H18 C16,57.5 14,56 14,54 Z', x.M) +
    F('M14,18 H24 V57.5 H18 C16,57.5 14,56 14,54 Z', '#ffffff', 0.14) +
    Ln('M21.5,27 V48 M29,27 V48 M36.5,27 V48', darken(x.c, 0.4), 1, 0.4) +
    Rc(x, 13, 24, 32, 4, 1, tone(x, 'bd', darken(x.c, 0.5)), true, ' stroke-width="1.5"') +
    Rc(x, 13, 47.5, 32, 4, 1, tone(x, 'bd2', darken(x.c, 0.5)), true, ' stroke-width="1.5"') +
    P(x, 'M11.5,20 C10,14 15,10.5 19,12 C20,8 26,7 29,10 C31,7 37,7 39,11 C43,9.5 48,13 46,18 C47,21 44,23.5 41,22 C40,25 37,26.5 35,24 L35,29.5 C35,31.5 32,31.5 32,29.5 V23.5 C28,25 24,24 23,22 C20,23.5 17,23 16,21.5 C14,22.5 12,22 11.5,20 Z', tone(x, 'fm', foam, 0.5)) +
    Ci(x, 20, 15, 1.4, '#ffffff', false, ' opacity="0.7"') + Ci(x, 30, 12.5, 1.1, '#ffffff', false, ' opacity="0.7"') + Ci(x, 39, 15, 1.2, '#ffffff', false, ' opacity="0.6"') +
    hi('M17,31 V45', 1.8, 0.45);
}

function bottle(x: Ctx): string {
  const label = x.has ? x.a : '#e8dcc0';
  return P(x, 'M28,7 H36 V18 C36,21 46,25 46,33 V55 C46,57.5 44,59 42,59 H22 C20,59 18,57.5 18,55 V33 C18,25 28,21 28,18 Z', x.M) +
    Rc(x, 27, 2.8, 10, 6.5, 1.6, tone(x, 'ck', '#b0844e')) +
    Rc(x, 26.6, 12.5, 10.8, 3.6, 1.2, tone(x, 'wx', darken(x.c, 0.45)), true, ' stroke-width="1.5"') +
    Rc(x, 21.5, 36, 21, 13, 1.6, tone(x, 'lb', label, 0.5), true, ' stroke-width="1.5"') +
    Ln('M25,40.5 H39 M25,44 H36', darken(label, 0.5), 1.1, 0.7) +
    hi('M21.6,31 C22,28 24,26 26.5,24.5', 1.8, 0.6) +
    hi('M21.5,51 V55', 2, 0.45) +
    hi('M30,8 V17', 1.3, 0.4);
}

function fish(x: Ctx): string {
  const fin = tone(x, 'fn', darken(x.c, 0.22));
  return P(x, 'M21,23 C25,14.5 34,14 39,22.5 Z', fin) +
    P(x, 'M24,41.5 L27.5,49 L33,41.5 Z', fin) +
    P(x, 'M5.5,33 C12.5,21 30,17 44,27 L58.5,16.5 C55.5,26 55.5,40 58.5,49.5 L44,38.5 C30,48.5 12.5,45 5.5,33 Z', x.M) +
    F('M7.5,34.5 C16,41.5 30,43.5 43,37.5 C30,40.5 16,40 7.5,34.5 Z', lighten(x.c, 0.45), 0.7) +
    Ln('M16.5,25.5 C19.5,29.5 19.5,36.5 16.5,40.5', x.D, 1.3, 0.75) +
    Ln('M25,29 c2,2 2,4 0,6 M31,28.5 c2,2 2,4 0,6 M37,29 c2,2 2,4 0,6 M28,34.5 c2,2 2,4 0,6 M34,34.5 c2,2 2,4 0,6', x.D, 0.9, 0.4) +
    Ln('M48,29 L56,22 M48,33 L56,33 M48,37 L56,44', x.D, 0.9, 0.5) +
    Ci(x, 11.5, 30.5, 2.6, '#f4eedc', true, ' stroke-width="1.2"') + Ci(x, 12, 30.5, 1.2, '#1a110b', false) +
    hi('M14,24.5 C20,21 28,20 35,22', 1.5, 0.45);
}

function cake(x: Ctx): string {
  const glaze = x.has ? x.a : lighten(mix(x.c, '#f0c040', 0.5), 0.15);
  return P(x, 'M9,30 V47 C9,54.5 55,54.5 55,47 V30 Z', x.M) +
    Ln('M9.5,41 C20,45 44,45 54.5,41', lighten(x.c, 0.45), 2, 0.7) +
    F('M9,30 H20 V52.5 C13,51.5 9,49.5 9,47 Z', '#ffffff', 0.1) +
    P(x, 'M9,30 C9,25 20,21.5 32,21.5 C44,21.5 55,25 55,30 C55,33 54,35 52,36 V40 C52,42 49,42 49,40 V37.5 C45,38.5 41,39 38,39 V43 C38,45.5 35,45.5 35,43 V39.2 C30,39.2 25,38.8 21,38 V41 C21,43 18,43 18,41 V37.2 C14,36 9,33.5 9,30 Z', tone(x, 'gz', glaze, 0.6)) +
    El(x, 30, 27, 13, 3, '#ffffff', false, ' opacity="0.3"') +
    Ci(x, 26, 28, 2.2, tone(x, 'nt', '#a0602a'), true, ' stroke-width="1.2"') + Ci(x, 37, 27, 2.2, tone(x, 'nt2', '#a0602a'), true, ' stroke-width="1.2"') + Ci(x, 32, 31, 2.2, tone(x, 'nt3', '#a0602a'), true, ' stroke-width="1.2"');
}

// ───────────────────────────── Materialien & Sonstiges ─────────────────────────────

function ingot(x: Ctx): string {
  return P(x, 'M5,51 H59 L51.5,30 H12.5 Z', tone(x, 'fr', darken(x.c, 0.08))) +
    P(x, 'M12.5,30 H51.5 L45,17 H19 Z', tone(x, 'tp', lighten(x.c, 0.28))) +
    Rc(x, 25.5, 20.5, 13, 6, 1.2, darken(x.c, 0.15), false) +
    Ln('M27.5,23.5 H36.5', lighten(x.c, 0.5), 1, 0.7) +
    hi('M13.5,31.2 H50.5', 1.5, 0.65) +
    hi('M20,18.4 H44', 1.1, 0.5) +
    Ln('M8,49 L14.5,32', darken(x.c, 0.4), 1, 0.4) +
    Ln('M56,49 L49.5,32', darken(x.c, 0.5), 1, 0.4);
}

function coal(x: Ctx): string {
  const base = (n: string): string => grad(x, n, lighten(x.c, 0.32), lighten(x.c, 0.08), darken(x.c, 0.2));
  const facet = lighten(x.c, 0.38);
  return P(x, 'M19.5,31 L26,17.5 L37,15.5 L43.5,24 L37,32.5 L24.5,34.5 Z', base('k1')) +
    F('M26,17.5 L37,15.5 L33,23.5 L24,24 Z', facet, 0.55) +
    P(x, 'M27.5,41 L34,28 L46.5,25.5 L55,34 L52.5,48.5 L38,52.5 Z', base('k2')) +
    F('M34,28 L46.5,25.5 L44,35 L33.5,37 Z', facet, 0.5) +
    P(x, 'M8.5,49 L13.5,36 L24.5,32 L33,38.5 L30.5,53 L17.5,55.5 Z', base('k3')) +
    F('M13.5,36 L24.5,32 L22.5,41.5 L12,44 Z', facet, 0.5) +
    hi('M27,19 L35.5,17.5 M35,29.5 L45,27.5 M14.5,37.5 L23,34.5', 1.1, 0.55) +
    Ci(x, 44, 41, 0.9, '#c8d0e0', false, ' opacity="0.6"') + Ci(x, 20, 46, 0.8, '#c8d0e0', false, ' opacity="0.5"');
}

function leather(x: Ctx): string {
  const hide = 'M14,11 C20,14 24,9.5 32,12 C40,9.5 44,14 50,11 C52.5,17 57,20 54.5,28 C52.5,36 57,42 52.5,50.5 C46,50 42,56.5 32,54 C22,56.5 18,50 11.5,50.5 C7,42 11.5,36 9.5,28 C7,20 11.5,17 14,11 Z';
  return P(x, hide, x.M) +
    Ln('M16,16 C21,18 25,14.5 32,16.5 C39,14.5 43,18 48,16 C49.5,20 52,23 50,29 C48.5,36 52,41 49,46.5 C44,46.5 40,51 32,49.5 C24,51 20,46.5 15,46.5 C12,41 15.5,36 14,29 C12,23 14.5,20 16,16 Z', lighten(x.c, 0.4), 1, 0.7, ' stroke-dasharray="2.2 2"') +
    Ln('M22,26 C26,24 30,27 34,25 M27,36 C31,34 36,37 41,35 M20,40 C23,39 25,41 28,40', darken(x.c, 0.3), 1, 0.45) +
    P(x, 'M50,11 C52.5,17 57,20 54.5,28 C50,25 46.5,19 50,11 Z', tone(x, 'cr', lighten(x.c, 0.2)), ' stroke-width="1.6"') +
    hi('M14.5,22 C13,26 13.5,30 14.5,34', 1.6, 0.35);
}

function wool(x: Ctx): string {
  const needle = '#b08a52';
  return S2(x, 'M9,9 L42,40', 2.4, needle) + S2(x, 'M55,9 L22,40', 2.4, needle) +
    Ci(x, 8.5, 8.5, 2.6, needle) + Ci(x, 55.5, 8.5, 2.6, needle) +
    Ci(x, 31, 36, 20, rgrad(x, 'wl', lighten(x.c, 0.45), darken(x.c, 0.25), 0.38, 0.35, 0.8)) +
    Ln('M13,28 C23,32 29,44 27,55.5 M19,19 C29,25 39,37 42.5,52 M11.5,40 C22,37 36,39 47.5,47 M29,16 C36,22 45,25 50,31 M23,17.5 C33,25 41,34 49,40', darken(x.c, 0.3), 1.3, 0.55) +
    Ln('M15,30 C24,34 30,44 29,54', lighten(x.c, 0.5), 0.9, 0.6) +
    S2(x, 'M46,47 C51,53 56,52 58.5,58.5', 1.8, x.c) +
    hi('M18,26 C20,22 23,19.5 27,18', 2, 0.55);
}

function feather(x: Ctx): string {
  const vane = grad(x, 'vn', lighten(x.c, 0.5), x.c, darken(x.c, 0.22));
  return g('rotate(38 32 32)',
    P(x, 'M32,3.5 C40.5,9.5 42.5,24 40.5,38 C39,44 36,48 32,50 C28,48 25,44 23.5,38 C21.5,24 23.5,9.5 32,3.5 Z', vane) +
    F('M40.6,22 L36.5,24.5 L41,26 Z M23.4,30 L28,32 L23.4,34 Z', '#2a1a10', 0.85) +
    Ln('M32,6 V61', darken(x.c, 0.5), 1.4, 0.95) +
    Ln('M32,12 L37,9 M32,17 L39,13 M32,23 L40,19 M32,29 L40.5,26 M32,35 L40,33 M32,41 L38.5,40 M32,12 L27,9 M32,17 L25,13 M32,23 L24,19 M32,29 L23.5,26 M32,35 L24,33 M32,41 L25.5,40', darken(x.c, 0.25), 0.8, 0.55) +
    hi('M28,10 C25.5,16 25,24 25.5,31', 1.4, 0.5));
}

function pearl(x: Ctx): string {
  const shell = x.has ? x.a : '#d8c0b0';
  const sh = tone(x, 'sh', shell);
  return P(x, 'M10,37 C8,22 18,10 32,10 C46,10 56,22 54,37 Z', sh) +
    Ln('M32,36 L20,14.5 M32,36 L26,11.5 M32,36 V10.5 M32,36 L38,11.5 M32,36 L44,14.5 M32,36 L14,20 M32,36 L50,20', darken(shell, 0.3), 1, 0.5) +
    El(x, 32, 39, 22.5, 4.6, tone(x, 'nc', lighten(shell, 0.35)), false) +
    Ci(x, 32, 34.5, 10.5, rgrad(x, 'pr', '#ffffff', darken(x.c, 0.18), 0.35, 0.3, 0.85)) +
    El(x, 28.5, 30.5, 3.4, 2.4, '#ffffff', false, ' opacity="0.85" transform="rotate(-30 28.5 30.5)"') +
    P(x, 'M6,40 C9.5,54 22,58.5 32,58.5 C42,58.5 54.5,54 58,40 C48,44 16,44 6,40 Z', sh) +
    Ln('M32,58 V45 M22,57 L20,44.5 M42,57 L44,44.5 M13,52 L12,43 M51,52 L52,43', darken(shell, 0.3), 1, 0.5);
}

function coin(x: Ctx): string {
  const relief = darken(x.c, 0.28);
  return Ci(x, 32, 34.5, 22, tone(x, 'ed', darken(x.c, 0.3))) +
    Ci(x, 32, 32, 22, x.M) +
    `<circle cx="32" cy="32" r="18" fill="none" stroke="${relief}" stroke-width="1.4" opacity="0.8"/>` +
    F('M26.5,43 V26.5 H24.5 V21 H27.8 V23.2 H30.4 V21 H33.6 V23.2 H36.2 V21 H39.5 V26.5 H37.5 V43 Z', lighten(x.c, 0.4), 0.8) +
    F('M27.3,43.8 V27.3 H25.3 V21.8 H28.6 V24 H31.2 V21.8 H34.4 V24 H37 V21.8 H40.3 V27.3 H38.3 V43.8 Z', relief, 0.9) +
    F('M30.6,43.8 V37 C30.6,35 34.6,35 34.6,37 V43.8 Z', darken(x.c, 0.55), 0.9) +
    hi('M15.5,24 C18,18 23,14.5 29,13.5', 2.2, 0.6);
}

/** Viehglocke am Lederband (Version 2.18) */
function bell(x: Ctx): string {
  const strap = x.has ? x.a : '#8a3a22';
  return S2(x, 'M24.5,15 C23,3.5 41,3.5 39.5,15', 3.4, strap) +
    Ci(x, 32, 55.5, 4.2, tone(x, 'cl', darken(x.c, 0.35))) +
    P(x, 'M32,11.5 C23.5,11.5 19.5,19 19,29 C18.6,37.5 16,43 11.5,47.5 H52.5 C48,43 45.4,37.5 45,29 C44.5,19 40.5,11.5 32,11.5 Z', x.M) +
    Rc(x, 9, 46, 46, 6.5, 3.2, x.M) +
    Ln('M20.5,38.5 H43.5', darken(x.c, 0.4), 1.2, 0.5) +
    hi('M25.5,18.5 C23.5,23 23,29 22.6,35', 2.2, 0.6) +
    hi('M13,48.2 H30', 1.2, 0.5);
}

function key(x: Ctx): string {
  return g('rotate(-38 32 32)',
    P(x, 'M5.5,32 a9.5,9.5 0 1,0 19,0 a9.5,9.5 0 1,0 -19,0 Z M10.5,32 a4.5,4.5 0 1,0 9,0 a4.5,4.5 0 1,0 -9,0 Z', x.M, ' fill-rule="evenodd"') +
    Rc(x, 23, 29.5, 33, 5, 1.6, x.M) +
    Rc(x, 22, 27, 4.5, 10, 1.4, x.A) +
    P(x, 'M43.5,34 V43.5 H48 V39.5 H50.5 V34 Z M52,34 V41 H55.5 V34 Z', x.M) +
    hi('M27,30.8 H54', 1.1, 0.6) +
    hi('M9,27.5 C10.5,25 13,23.8 15.5,23.6', 1.4, 0.55));
}

function letter(x: Ctx): string {
  const seal = x.has ? x.a : '#a01a1a';
  return Rc(x, 6.5, 15, 51, 34, 2, x.M) +
    Ln('M8.5,47.5 L26,31 M55.5,47.5 L38,31', darken(x.c, 0.3), 1.2, 0.55) +
    P(x, 'M7,16 L32,37 L57,16', 'none', ' stroke-width="1.8"') +
    F('M7.5,16 L32,37 L56.5,16 Z', '#ffffff', 0.12) +
    P(x, 'M27,46 L25,53 L28.5,51 L30.5,54 L31,44 Z M37,46 L39,53 L35.5,51 L33.5,54 L33,44 Z', tone(x, 'rb', seal), ' stroke-width="1.4"') +
    P(x, 'M32,30 C35.5,29.5 38.8,32 39,35.5 C39.5,39 37,41.8 33.5,42.2 C30,42.8 25.5,41 25.3,36.5 C25,32.5 28.5,30.2 32,30 Z', rgrad(x, 'sl', lighten(seal, 0.35), darken(seal, 0.3))) +
    Ln('M32,32.5 C30,34.5 30,38 32,40 C34,38 34,34.5 32,32.5 Z M32,33 V40', lighten(seal, 0.45), 0.9, 0.8) +
    hi('M10,19 H22', 1.3, 0.5);
}

function scroll(x: Ctx): string {
  const ink = x.has ? x.a : '#3a2a1a';
  const roll = tone(x, 'rl', darken(x.c, 0.12));
  return g('rotate(-12 32 32)',
    Rc(x, 15, 13, 34, 38, 1, x.M) +
    Ln('M20,21 H44 M20,26 H41 M20,31 H44 M20,36 H38 M20,41 H43', ink, 1.5, 0.75) +
    Rc(x, 10.5, 8, 43, 8.5, 4.25, roll) +
    El(x, 10.5, 12.25, 2.4, 4.25, darken(x.c, 0.35)) +
    Rc(x, 10.5, 47.5, 43, 8.5, 4.25, roll) +
    El(x, 53.5, 51.75, 2.4, 4.25, darken(x.c, 0.35)) +
    hi('M14,10.5 H50', 1.3, 0.55) + hi('M14,50 H50', 1.3, 0.55));
}

function book(x: Ctx): string {
  const paper = '#ece0c4';
  return Rc(x, 16, 12, 35, 47, 2, tone(x, 'bc', darken(x.c, 0.3))) +
    Rc(x, 15, 11, 33.5, 45, 1, tone(x, 'pg', paper, 0.5), true, ' stroke-width="1.5"') +
    Ln('M45.5,14 V53.5 M47,15 V54.5', darken(paper, 0.3), 0.8, 0.7) +
    Rc(x, 11, 7, 35, 46, 2.2, x.M) +
    Rc(x, 11, 7, 7, 46, 2.2, tone(x, 'sp', darken(x.c, 0.25))) +
    Ln('M11.5,14 H17.5 M11.5,46 H17.5', x.A, 1.8, 0.95) +
    P(x, 'M46,7 V15 L38,7 Z M46,53 V45 L38,53 Z', x.A, ' stroke-width="1.4"') +
    P(x, 'M32,20 L38.5,30 L32,40 L25.5,30 Z', x.A, ' stroke-width="1.5"') +
    Ci(x, 32, 30, 2.6, tone(x, 'em', darken(x.c, 0.2)), true, ' stroke-width="1.2"') +
    P(x, 'M36,53 V61 L38.5,58.5 L41,61 V53', tone(x, 'bm', x.a), ' stroke-width="1.4"') +
    hi('M21,11 H40', 1.4, 0.45);
}

function gem(x: Ctx): string {
  const t = (k: number): string => (k > 0 ? lighten(x.c, k) : darken(x.c, -k));
  return F('M10,24 L20,12 L22,24 Z', t(0.35)) +
    F('M20,12 H44 L42,24 H22 Z', t(0.5)) +
    F('M44,12 L54,24 L42,24 Z', t(0.1)) +
    F('M10,24 H22 L32,56 Z', t(0.05)) +
    F('M22,24 H42 L32,56 Z', t(0.22)) +
    F('M42,24 H54 L32,56 Z', t(-0.3)) +
    Ln('M10,24 H54 M20,12 L22,24 L32,56 L42,24 L44,12', darken(x.c, 0.45), 1, 0.6) +
    P(x, 'M10,24 L20,12 H44 L54,24 L32,56 Z', 'none') +
    F('M24,13 L25.2,16.8 L29,18 L25.2,19.2 L24,23 L22.8,19.2 L19,18 L22.8,16.8 Z', '#ffffff', 0.9) +
    Ci(x, 46, 30, 1, '#ffffff', false, ' opacity="0.7"');
}

function barrel(x: Ctx): string {
  const hoop = tone(x, 'hp', x.has ? x.a : '#5a5a5a');
  return P(x, 'M15,9.5 C10,22 10,42 15,55 H49 C54,42 54,22 49,9.5 Z', x.M) +
    F('M15,9.5 C10,22 10,42 15,55 H23 C20,42 20,22 23,9.5 Z', '#ffffff', 0.1) +
    Ln('M23.5,10.5 C20.5,24 20.5,40 23.5,54.5 M32,11 V55 M40.5,10.5 C43.5,24 43.5,40 40.5,54.5', darken(x.c, 0.4), 1.1, 0.55) +
    P(x, 'M12.6,15 C24,17.5 40,17.5 51.4,15 L51.9,19.8 C40,22.3 24,22.3 12.1,19.8 Z', hoop, ' stroke-width="1.6"') +
    P(x, 'M12.1,44.5 C24,47 40,47 51.9,44.5 L51.3,49.3 C40,51.8 24,51.8 12.7,49.3 Z', hoop, ' stroke-width="1.6"') +
    El(x, 32, 9.5, 17, 4.2, tone(x, 'lid', lighten(x.c, 0.18))) +
    El(x, 32, 9.5, 13.5, 2.8, 'none', false, ` stroke="${darken(x.c, 0.35)}" stroke-width="1" opacity="0.7"`) +
    Ci(x, 32, 33, 3, tone(x, 'bg', darken(x.c, 0.25)), true, ' stroke-width="1.5"') +
    hi('M14.5,24 C14,30 14,36 14.5,41', 1.6, 0.4);
}

function fitting(x: Ctx): string {
  const rivets = [14, 23, 32, 41, 50].map((cx) => {
    const t = (cx - 32) / 24;
    const cy = 33.6 + 12 * Math.sqrt(Math.max(0, 1 - t * t));
    return Ci(x, cx, +cy.toFixed(2), 1.35, lighten(x.c, 0.5), true, ' stroke-width="1"');
  });
  return P(x, 'M12,30 A20,9.3 0 0,1 52,30 L52,37 A20,9.3 0 0,0 12,37 Z', tone(x, 'iw', darken(x.c, 0.45))) +
    P(x, 'M8,30 A24,12 0 0,0 56,30 V37 A24,12 0 0,1 8,37 Z', x.M) +
    P(x, 'M8,30 a24,12 0 1,0 48,0 a24,12 0 1,0 -48,0 Z M12,30 a20,9.3 0 1,0 40,0 a20,9.3 0 1,0 -40,0 Z', tone(x, 'rm', lighten(x.c, 0.2)), ' fill-rule="evenodd"') +
    rivets.join('') +
    hi('M10.5,26 C14,21.5 22,19 30,18.6', 1.4, 0.55) +
    S2(x, 'M16,58.5 L29,54.5', 1.5, IRON) + Ci(x, 15, 58.8, 2.1, IRON) +
    S2(x, 'M35,57 L48,59', 1.5, IRON) + Ci(x, 34, 56.8, 2.1, IRON);
}

function candle(x: Ctx): string {
  const flame = x.has ? x.a : '#ffb040';
  return Ci(x, 32, 15, 14, rgrad(x, 'gw', flame, flame, 0.5, 0.5, 0.5, 0.5, 0), false) +
    El(x, 32, 55.5, 17, 4.6, tone(x, 'ds', '#a07a3a')) +
    P(x, 'M23.5,24.5 C23.5,22.5 25.5,21.8 27.5,22.3 C29,24.3 31,24.2 32,22.6 C33.8,24.6 36,24.2 37,22.2 C38.7,21.7 40.5,22.3 40.5,24.5 V55 H23.5 Z', x.M) +
    F('M23.5,24.5 V55 H28 V24 C26,23.5 24.5,23.5 23.5,24.5 Z', '#ffffff', 0.25) +
    P(x, 'M36,23.5 C36.2,27 37.5,29 37.5,31.5 C37.5,33.5 35,33.5 35,31.5 C35,29 35.3,26 34.5,24 Z', tone(x, 'dr', lighten(x.c, 0.2)), ' stroke-width="1.2"') +
    Ln('M32,22.8 V17.5', '#2a1a10', 1.5, 1) +
    P(x, 'M32,5 C36.5,11 38,15.5 32,19.8 C26,15.5 27.5,11 32,5 Z', rgrad(x, 'fl', '#fff6d0', flame, 0.5, 0.7, 0.7), ' stroke-width="1.5"') +
    F('M32,10.5 C34,13.5 34.4,16 32,18 C29.6,16 30,13.5 32,10.5 Z', '#fffbe8', 0.95);
}

function rope(x: Ctx): string {
  const ring = (rx: number, ry: number): string => `M${32 - rx},36 a${rx},${ry} 0 1,0 ${rx * 2},0 a${rx},${ry} 0 1,0 ${-rx * 2},0`;
  const twist = (d: string): string => Ln(d, darken(x.c, 0.45), 5, 0.55, ' stroke-dasharray="1.3 2.6"');
  const r1 = ring(24, 16);
  const r2 = ring(16.5, 10.5);
  const r3 = ring(9.5, 5.5);
  return S2(x, r1, 5.5, x.c) + twist(r1) +
    S2(x, r2, 5.5, lighten(x.c, 0.06)) + twist(r2) +
    S2(x, r3, 5.5, lighten(x.c, 0.12)) + twist(r3) +
    El(x, 32, 36, 4.5, 2.2, '#1a110b', false) +
    S2(x, 'M51,45 C56,50 58.5,54 57,60', 5.5, x.c) + twist('M51,45 C56,50 58.5,54 57,60') +
    Ln('M55.5,60.5 L54.5,63 M57.5,61 V63.5 M59,60.5 L60,63', darken(x.c, 0.2), 1, 0.9) +
    hi('M12,30 C16,23 24,20 32,20', 1.3, 0.4);
}

// ───────────────────────────── D&D: Waffen ─────────────────────────────

function bow(x: Ctx): string {
  const wood = x.c;
  const grip = tone(x, 'gp', x.has ? x.a : darken(x.c, 0.4));
  const fletch = x.has ? lighten(x.a, 0.2) : '#b8402e';
  return g('rotate(-45 32 32) translate(32 32) scale(0.94) translate(-32 -32)',
    // Pfeil (unter dem Griff)
    S2(x, 'M22,32 H52', 1.6, '#c8a878') +
    P(x, 'M51,28.4 L60,32 L51,35.6 Z', tone(x, 'ah', IRON), ' stroke-width="1.5"') +
    P(x, 'M22.5,32 L17.5,27.6 H23 L27.5,32 L23,36.4 H17.5 Z', tone(x, 'fl', fletch), ' stroke-width="1.3"') +
    // Sehne
    Ln('M24.5,4.5 L24.5,59.5', '#120a06', 2.2, 0.85) +
    Ln('M24.5,4.5 L24.5,59.5', '#efe4c8', 1.05, 1) +
    // Wurfarme (Reflexbogen)
    S2(x, 'M24.5,4.5 C21,4 20.5,7.5 23,9.5 C36,14 41,24 41,32 C41,40 36,50 23,54.5 C20.5,56.5 21,60 24.5,59.5', 4.6, wood) +
    Ln('M24.5,10.5 C34.5,15 39.4,24 39.4,32', lighten(wood, 0.4), 1.1, 0.7) +
    Rc(x, 37.8, 26, 6.4, 12, 2.2, grip) +
    Ln('M38.2,29 H43.8 M38.2,32 H43.8 M38.2,35 H43.8', darken(x.has ? x.a : x.c, 0.55), 0.9, 0.7));
}

function crossbow(x: Ctx): string {
  const wood = tone(x, 'st', x.c);
  const prod = tone(x, 'pd', x.has ? x.a : IRON);
  return g('rotate(45 32 32) translate(32 33) scale(0.95) translate(-32 -33)',
    // Bolzen
    S2(x, 'M32,7 V30', 1.6, '#c8a878') +
    P(x, 'M28.8,8.5 L32,1.5 L35.2,8.5 Z', tone(x, 'bh', IRON), ' stroke-width="1.4"') +
    // Säule
    P(x, 'M28.5,12 H35.5 V44 L37.5,60 H26.5 L28.5,44 Z', wood) +
    Ln('M32,14 V43', darken(x.c, 0.45), 1, 0.6) +
    // Bogen und Sehne
    Ln('M9,20 L32,31 L55,20', '#120a06', 2.3, 0.85) +
    Ln('M9,20 L32,31 L55,20', '#efe4c8', 1.1, 1) +
    S2(x, 'M8.5,21 C15,14 24,12.5 32,12.5 C40,12.5 49,14 55.5,21', 3.4, x.has ? x.a : IRON) +
    P(x, 'M27.5,10 H36.5 V16 H27.5 Z', prod, ' stroke-width="1.6"') +
    // Nuss und Abzug
    Ci(x, 32, 31, 2.6, tone(x, 'nu', '#d8c8a0'), true, ' stroke-width="1.3"') +
    S2(x, 'M35.5,38 C40,39 41.5,43 39.5,46', 1.6, IRON) +
    hi('M30,16 V40', 1.2, 0.45));
}

function mace(x: Ctx): string {
  const handle = tone(x, 'hd', x.has ? x.a : '#6a4426');
  return g('rotate(35 32 34)',
    Rc(x, 29.4, 24, 5.2, 34, 2.2, handle) +
    Ln('M29.8,44 L34.2,46 M29.8,47.5 L34.2,49.5 M29.8,51 L34.2,53', darken(x.has ? x.a : '#6a4426', 0.5), 1, 0.7) +
    Ci(x, 32, 59.5, 3.4, x.M) +
    Rc(x, 28.3, 23, 7.4, 4.5, 1.2, tone(x, 'cl', darken(x.c, 0.2))) +
    // Flanschkopf
    P(x, 'M32,2.5 L37.5,8.5 L45,8 L43,15 L47.5,20.5 L40.5,22.5 L37,28 L32,25.5 L27,28 L23.5,22.5 L16.5,20.5 L21,15 L19,8 L26.5,8.5 Z', x.M) +
    El(x, 32, 15.5, 7.5, 8.5, tone(x, 'kn', darken(x.c, 0.12)), true, ' stroke-width="1.5"') +
    Ln('M32,4.5 V8 M24,9.5 L27,12 M40,9.5 L37,12 M19.5,19.5 L24.5,18.5 M44.5,19.5 L39.5,18.5', x.D, 1.1, 0.7) +
    hi('M28,10.5 C29,9 30.5,8.4 32,8.3', 1.6, 0.75) +
    hi('M30.6,28 V55', 1, 0.4));
}

function spear(x: Ctx): string {
  const shaft = x.has ? x.a : '#8a5a30';
  return g('rotate(45 32 32) translate(32 32) scale(1.08) translate(-32 -32)',
    S2(x, 'M32,22 V62', 3.4, shaft) +
    Ln('M31.3,26 V61', lighten(shaft, 0.4), 0.9, 0.6) +
    Rc(x, 29.3, 19.5, 5.4, 7, 1.4, tone(x, 'sk', darken(x.c, 0.25))) +
    Ln('M29.5,22 H34.5 M29.5,24.4 H34.5', darken(x.c, 0.55), 0.9, 0.7) +
    P(x, 'M32,1.5 C37.4,8 38.2,15 34.6,20.4 H29.4 C25.8,15 26.6,8 32,1.5 Z', x.M) +
    Ln('M32,4 V19', x.D, 1, 0.65) +
    F('M32,2.8 C28.5,8 27.6,14 29.8,19.6 H32 Z', '#ffffff', 0.22) +
    S2(x, 'M30,30 L34,33 M30,33 L34,36', 1.1, '#c8a060'));
}

function rapier(x: Ctx): string {
  const { guard, grip } = hiltColors(x);
  return g('rotate(45 32 32) translate(32 32) scale(1.06) translate(-32 -32)',
    P(x, 'M32,1.5 L33.9,5 V41 H30.1 V5 Z', x.M) +
    Ln('M32,6 V39', x.D, 0.8, 0.6) +
    // Korb und Parierstange
    S2(x, 'M24.5,42 C20.5,47 22,54 30,55.5', 1.7, darken(x.c, 0.15)) +
    S2(x, 'M39.5,42 C43.5,47 42,54 34,55.5', 1.7, darken(x.c, 0.15)) +
    Rc(x, 18.5, 40.5, 27, 3.6, 1.8, guard) +
    El(x, 32, 44, 6, 3, guard, true, ' stroke-width="1.6"') +
    Rc(x, 30, 46, 4, 10, 1.4, grip) +
    Ln('M30.3,48.5 L33.7,50 M30.3,51.5 L33.7,53', darken(x.a, 0.55), 0.9, 0.7) +
    Ci(x, 32, 58.6, 3, guard) +
    hi('M31.2,7 V37', 0.9, 0.6));
}

function greatsword(x: Ctx): string {
  const { guard, grip } = hiltColors(x);
  return g('rotate(45 32 32) translate(32 32) scale(1.08) translate(-32 -31.5)',
    P(x, 'M32,0.5 L37.6,6.5 V36 H26.4 V6.5 Z', x.M) +
    F('M32,2 L28,6.8 V35 H32 Z', '#ffffff', 0.2) +
    Ln('M32,7 V33', x.D, 1.4, 0.65) +
    // Fehlschärfe mit Parierhaken
    P(x, 'M27.6,29 L23.5,27.2 L24.6,31.8 L27.6,32.5 Z M36.4,29 L40.5,27.2 L39.4,31.8 L36.4,32.5 Z', x.M, ' stroke-width="1.5"') +
    P(x, 'M11,36 Q32,40 53,36 L53.8,41 Q32,45 10.2,41 Z', guard) +
    Rc(x, 29.4, 42.5, 5.2, 16, 1.6, grip) +
    Ln('M29.7,45 L34.3,47 M29.7,48.5 L34.3,50.5 M29.7,52 L34.3,54 M29.7,55.5 L34.3,57.5', darken(x.a, 0.55), 1, 0.6) +
    Ci(x, 32, 61, 3, guard) +
    hi('M30,8 L29.6,33', 1.2, 0.6));
}

function warhammer(x: Ctx): string {
  const handle = tone(x, 'hd', x.has ? x.a : '#6a4426');
  return g('rotate(32 32 34)',
    Rc(x, 29.6, 16, 5, 45, 2.2, handle) +
    Ln('M31.3,26 V58', lighten(x.has ? x.a : '#6a4426', 0.35), 1, 0.55) +
    Rc(x, 28.8, 19.5, 6.6, 10, 1.4, tone(x, 'lg', darken(x.c, 0.2))) +
    // Spitze oben
    P(x, 'M29.5,9 L32,1.5 L34.5,9 Z', x.M, ' stroke-width="1.6"') +
    // Kopf: Hammerfläche links, Schnabel rechts
    P(x, 'M20,8.5 H44 V20 H20 Z', x.M) +
    Rc(x, 11.5, 6, 9.5, 16.5, 1.6, tone(x, 'fc', lighten(x.c, 0.08))) +
    Ln('M14,9 V19.5 M17.5,9 V19.5', x.D, 0.9, 0.5) +
    P(x, 'M43.5,10 L59,15.5 L43.5,18.5 Z', x.M, ' stroke-width="1.8"') +
    Ci(x, 32, 14.3, 1.6, x.D, false) +
    hi('M21.5,10.6 H42', 1.3, 0.55));
}

function scimitar(x: Ctx): string {
  const { guard, grip } = hiltColors(x);
  return g('rotate(28 32 33) translate(32 32) scale(1.08) translate(-32 -32)',
    P(x, 'M29.6,43 C27.5,30 29.5,17 38,6.5 C40,4 42.5,2.6 45,2.4 C42.5,14 39.5,29 35.4,43 Z', x.M) +
    F('M30.6,42 C28.8,30 30.8,18 38.5,8 C35,18.5 33,30 32.6,42 Z', '#ffffff', 0.2) +
    Ln('M33.5,40 C33,30 35.5,18 41,7', x.D, 1, 0.55) +
    Rc(x, 22.5, 42.5, 19, 4, 2, guard) +
    Rc(x, 29.6, 46.5, 4.8, 10.5, 1.5, grip) +
    Ln('M29.9,49 L34.1,50.5 M29.9,52 L34.1,53.5', darken(x.a, 0.55), 0.9, 0.7) +
    P(x, 'M28.6,57 C28,60.5 31,62 35,60.5 C36.5,59.8 36.4,58 35.4,57 Z', guard, ' stroke-width="1.6"') +
    hi('M31,38 C30,28 31.5,19 37,10', 1.1, 0.6));
}

// ───────────────────────────── D&D: Ausrüstung & Werkzeug ─────────────────────────────

function lute(x: Ctx): string {
  const body = tone(x, 'bd', x.c);
  const neck = tone(x, 'nk', darken(x.c, 0.3));
  return g('rotate(-35 32 34) translate(32 34) scale(1.02) translate(-32 -34)',
    Rc(x, 29, 7, 6, 23, 1.6, neck) +
    P(x, 'M28.5,8 L26,1.5 H38 L35.5,8 Z', tone(x, 'pb', darken(x.c, 0.45)), ' stroke-width="1.6"') +
    [3.6, 5.6].map((cy) => Ci(x, 24.6, cy, 1.2, '#e8dcc0', false) + Ci(x, 39.4, cy, 1.2, '#e8dcc0', false)).join('') +
    P(x, 'M32,25 C44.5,25 51,35 51,45 C51,55 43,61.5 32,61.5 C21,61.5 13,55 13,45 C13,35 19.5,25 32,25 Z', body) +
    F('M32,25 C19.5,25 13,35 13,45 C13,55 21,61.5 32,61.5 Z', '#ffffff', 0.08) +
    Ln('M20,33 C25,29 39,29 44,33 M15.5,44 H48.5', darken(x.c, 0.4), 0.9, 0.35) +
    Ci(x, 32, 40.5, 5.6, '#1a0f08', true, ' stroke-width="1.5"') +
    `<circle cx="32" cy="40.5" r="3.6" fill="none" stroke="${x.has ? x.a : '#c8a060'}" stroke-width="1" stroke-dasharray="1.3 1.1" opacity="0.9"/>` +
    Rc(x, 25.5, 51, 13, 3, 1, tone(x, 'br', darken(x.c, 0.5)), true, ' stroke-width="1.3"') +
    Ln('M29.5,9 H34.5 M29.5,13 H34.5 M29.5,17 H34.5 M29.5,21 H34.5', '#d8c8a0', 0.8, 0.7) +
    Ln('M30.6,7.5 V52 M32,7.5 V52 M33.4,7.5 V52', '#f4ecd8', 0.55, 0.95) +
    hi('M18,40 C18.5,34 22,30 27,28.5', 1.8, 0.45));
}

function lockpicks(x: Ctx): string {
  const metal = tone(x, 'mt', x.c);
  const handle = x.has ? x.a : '#5a3a22';
  const pick = (angle: number, tip: string): string =>
    g(`rotate(${angle} 16 14)`,
      S2(x, 'M24,14 H35', 4.4, handle) +
      Ln('M25,12.9 H34.5', lighten(handle, 0.35), 0.9, 0.6) +
      S2(x, `M35,14 H55 ${tip}`, 1.4, lighten(x.c, 0.15)));
  return pick(66, 'l2.5,-3') +
    pick(44, 'm-9,0 l1.8,-2 l1.8,2 l1.8,-2 l1.8,2 l1.8,-2') +
    pick(22, 'l3,0 l0,-3.5') +
    P(x, 'M7,14 a9,9 0 1,0 18,0 a9,9 0 1,0 -18,0 Z M10.6,14 a5.4,5.4 0 1,0 10.8,0 a5.4,5.4 0 1,0 -10.8,0 Z', metal, ' fill-rule="evenodd"') +
    hi('M9.5,10.5 C11,7.5 13.5,6 16.5,5.8', 1.3, 0.6);
}

function holySymbol(x: Ctx): string {
  const disc = rgrad(x, 'ds', lighten(x.c, 0.55), darken(x.c, 0.2), 0.4, 0.35, 0.8);
  const rays = Array.from({ length: 12 }, (_, i) => {
    const a = (i * Math.PI) / 6;
    const r0 = 13.5;
    const r1 = i % 2 ? 20 : 24;
    const w = 0.2;
    const p = (r: number, da: number): string => `${(32 + Math.cos(a + da) * r).toFixed(2)},${(38 + Math.sin(a + da) * r).toFixed(2)}`;
    return `M${p(r0, -w)} L${p(r1, 0)} L${p(r0, w)} Z`;
  }).join(' ');
  return S2(x, 'M20,3 C20,10 25,14 29.5,15.5 M44,3 C44,10 39,14 34.5,15.5', 1.5, darken(x.c, 0.25)) +
    Ci(x, 32, 15.8, 2.4, x.M, true, ' stroke-width="1.4"') +
    P(x, rays, x.M, ' stroke-width="1.5"') +
    Ci(x, 32, 38, 14, disc) +
    `<circle cx="32" cy="38" r="10.4" fill="none" stroke="${darken(x.c, 0.35)}" stroke-width="1.1" opacity="0.8"/>` +
    // Gesicht der Morgensonne, angedeutet
    Ln('M27.5,36 C28.5,35 30,35 31,36 M33,36 C34,35 35.5,35 36.5,36 M28.5,41.5 C30.5,43.5 33.5,43.5 35.5,41.5', darken(x.c, 0.5), 1.1, 0.75) +
    hi('M23.5,33 C24.5,29 27.5,26.5 31,25.8', 1.8, 0.7);
}

function vial(x: Ctx): string {
  const tube = 'M26.5,13 H37.5 V49 C37.5,55 35,58.5 32,58.5 C29,58.5 26.5,55 26.5,49 Z';
  const cid = `${x.id}vc`;
  x.defs.push(`<clipPath id="${cid}"><path d="${tube}"/></clipPath>`);
  const liquid = grad(x, 'lq', lighten(x.c, 0.35), x.c, darken(x.c, 0.3), false);
  return g('rotate(16 32 36)',
    F(tube, '#d8ecf4', 0.24) +
    `<g clip-path="url(#${cid})"><rect x="22" y="30" width="20" height="32" fill="${liquid}"/><ellipse cx="32" cy="30" rx="6" ry="1.4" fill="${lighten(x.c, 0.4)}"/></g>` +
    Ci(x, 30, 44, 1.1, lighten(x.c, 0.7), false, ' opacity="0.8"') + Ci(x, 33.5, 50, 0.8, lighten(x.c, 0.7), false, ' opacity="0.7"') +
    P(x, tube, 'none') +
    Rc(x, 24.5, 11.5, 15, 3.6, 1.5, '#cfe0e6', true, ' stroke-width="1.6"') +
    Rc(x, 27.5, 4.5, 9, 8, 1.8, tone(x, 'ck', x.has ? x.a : '#b0844e'), true, ' stroke-width="1.6"') +
    Rc(x, 25.8, 22, 12.4, 6, 0.8, tone(x, 'lb', '#e8dcc0'), true, ' stroke-width="1.2"') +
    Ln('M28,25 H36', '#6a4a2a', 0.9, 0.7) +
    hi('M28.6,32 V50', 1.5, 0.7));
}

function ration(x: Ctx): string {
  const cloth = tone(x, 'cl', x.c);
  const twine = x.has ? x.a : '#c8a060';
  return P(x, 'M8,26 C8,22 10,20 14,20 H50 C54,20 56,22 56,26 V48 C56,52 54,54 50,54 H14 C10,54 8,52 8,48 Z', cloth) +
    F('M8,26 C8,22 10,20 14,20 H30 V54 H14 C10,54 8,52 8,48 Z', '#ffffff', 0.09) +
    Ln('M10,24 L22,33 M54,24 L42,33 M10,50 L22,42 M54,50 L42,42', darken(x.c, 0.35), 1.1, 0.5) +
    S2(x, 'M8.5,37 H55.5', 1.8, twine) +
    S2(x, 'M32,20.5 V53.5', 1.8, twine) +
    S2(x, 'M32,37 C27,30 22,30.5 22.5,34 C23,37 28,37.5 32,37 C36,37.5 41,37 41.5,34 C42,30.5 37,30 32,37', 1.5, twine) +
    S2(x, 'M32,37 L27,45 M32,37 L36.5,45.5', 1.4, twine) +
    // Zwieback daneben
    P(x, 'M40,7 H58 V18 H40 Z', tone(x, 'hb', '#d8b878'), ' stroke-width="1.6"') +
    [[44, 10.5], [49, 10.5], [54, 10.5], [44, 14.5], [49, 14.5], [54, 14.5]].map(([cx, cy]) => Ci(x, cx, cy, 0.8, '#7a5a2a', false)).join('') +
    hi('M12,24 H28', 1.4, 0.45);
}

// ───────────────────────────── D&D: Rüstung ─────────────────────────────

function scaleArmor(x: Ctx): string {
  const pid = `${x.id}scl`;
  const dark = darken(x.c, 0.55);
  const light = lighten(x.c, 0.45);
  x.defs.push(`<pattern id="${pid}" width="6" height="5" patternUnits="userSpaceOnUse"><path d="M0,0 C0,3.6 3,5 3,5 C3,5 6,3.6 6,0" fill="none" stroke="${dark}" stroke-width="0.85"/><path d="M-3,2.5 C-3,6 0,7.5 0,7.5 C0,7.5 3,6 3,2.5 M3,2.5 C3,6 6,7.5 6,7.5" fill="none" stroke="${dark}" stroke-width="0.85"/><path d="M1,0.8 C1.2,2.4 2.2,3.4 3,3.8" fill="none" stroke="${light}" stroke-width="0.6" opacity="0.7"/></pattern>`);
  const body = 'M22,8 L14,11 L8,26 L15,29 L18,24.5 V55 C26,57.5 38,57.5 46,55 V24.5 L49,29 L56,26 L50,11 L42,8 C40,12 36,14 32,14 C28,14 24,12 22,8 Z';
  return P(x, body, x.M) +
    F(body, `url(#${pid})`, 0.95) +
    F('M22,8 L14,11 L8,26 L15,29 L18,24.5 V55 C22,56.3 26,57 30,57.4 V14 C26,13 23.5,11 22,8 Z', '#ffffff', 0.12) +
    P(x, 'M22,8 C24,12 28,14 32,14 C36,14 40,12 42,8 L39.5,6.8 C37,10 35,11 32,11 C29,11 27,10 24.5,6.8 Z', x.A, ' stroke-width="1.5"') +
    P(x, 'M7,25.5 C6,18 10,12 17,11 L19.5,22 C16,25 11.5,27 7,25.5 Z M57,25.5 C58,18 54,12 47,11 L44.5,22 C48,25 52.5,27 57,25.5 Z', x.A, ' stroke-width="1.6"') +
    Rc(x, 17.6, 37.5, 28.8, 4.8, 1.2, tone(x, 'bl', '#6a4426'), true, ' stroke-width="1.5"') +
    Rc(x, 29, 36.6, 6, 6.6, 1.2, tone(x, 'bk', '#c8b070'), true, ' stroke-width="1.3"') +
    hi('M21,18 V50', 2, 0.3);
}

// ───────────────────────────── D&D: Materialien ─────────────────────────────

function pelt(x: Ctx): string {
  // Fell mit gezackten Rändern, vier Läufen und Rute
  const pts: string[] = [];
  const n = 34;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 - Math.PI / 2;
    const r = i % 2 ? 0.86 : 1;
    pts.push(`${(32 + Math.cos(a) * 21 * r).toFixed(2)},${(31 + Math.sin(a) * 18 * r).toFixed(2)}`);
  }
  const hide = `M${pts.join(' L')} Z`;
  const fur = tone(x, 'fr', x.c);
  const belly = x.has ? x.a : lighten(x.c, 0.35);
  const leg = (d: string): string => P(x, d, fur, ' stroke-width="1.8"');
  return leg('M14,22 L4,14 L7,12 L5,9 L17,17 Z') + leg('M50,22 L60,14 L57,12 L59,9 L47,17 Z') +
    leg('M14,42 L5,52 L8,53 L6,57 L18,46 Z') + leg('M50,42 L59,52 L56,53 L58,57 L46,46 Z') +
    S2(x, 'M32,47 C31,53 34,57 30,62', 4.2, darken(x.c, 0.1)) +
    P(x, hide, fur) +
    El(x, 32, 32, 9.5, 10.5, tone(x, 'bl', belly, 0.6), false, ' opacity="0.75"') +
    Ln('M19,22 l3,2 M24,17 l2,3 M40,17 l-2,3 M45,22 l-3,2 M17,33 l4,0 M47,33 l-4,0 M20,41 l3,-2 M44,41 l-3,-2 M28,44 l1,-3 M36,44 l-1,-3', darken(x.c, 0.4), 1.1, 0.7) +
    Ln('M27,25 l1.5,2.5 M37,25 l-1.5,2.5 M30,36 l1,2.5 M34,36 l-1,2.5', lighten(x.c, 0.5), 0.9, 0.6) +
    hi('M16,27 C17,22 21,18 26,16', 1.6, 0.4);
}

function web(x: Ctx): string {
  const cx = 32;
  const cy = 30;
  const spokes = 9;
  const ang = (i: number): number => (i / spokes) * Math.PI * 2 - Math.PI / 2 + 0.15;
  const at = (i: number, r: number): [number, number] => [cx + Math.cos(ang(i)) * r, cy + Math.sin(ang(i)) * r * 0.95];
  let spokesD = '';
  for (let i = 0; i < spokes; i++) {
    const [px, py] = at(i, 29);
    spokesD += `M${cx},${cy} L${px.toFixed(1)},${py.toFixed(1)} `;
  }
  let rings = '';
  for (const r of [6, 11.5, 17, 22.5, 27.5]) {
    for (let i = 0; i < spokes; i++) {
      const [ax, ay] = at(i, r);
      const [bx, by] = at(i + 1, r);
      const [mx, my] = at(i + 0.5, r * 0.82);
      rings += `${i === 0 ? `M${ax.toFixed(1)},${ay.toFixed(1)} ` : ''}Q${mx.toFixed(1)},${my.toFixed(1)} ${bx.toFixed(1)},${by.toFixed(1)} `;
    }
  }
  const silk = lighten(x.c, 0.15);
  return Ln(spokesD, '#120a06', 2.4, 0.75) + Ln(rings, '#120a06', 2.1, 0.7) +
    Ln(spokesD, silk, 1.05, 1) + Ln(rings, silk, 0.9, 1) +
    Ci(x, 44, 41, 1.6, '#e8f4ff', false, ' opacity="0.85"') + Ci(x, 20, 20, 1.2, '#e8f4ff', false, ' opacity="0.75"') +
    // kleine Spinne am Faden
    Ln('M50,3 V14', silk, 0.8, 0.9) +
    El(x, 50, 17, 2.8, 3.4, '#2a1a12', true, ' stroke-width="1.2"') +
    Ln('M47.5,15.5 L44.5,13.5 M47.5,17.5 L44,18 M52.5,15.5 L55.5,13.5 M52.5,17.5 L56,18', '#2a1a12', 0.9, 1);
}

function ore(x: Ctx): string {
  const rock = x.has ? x.a : '#6e655c';
  const base = (n: string): string => grad(x, n, lighten(rock, 0.3), rock, darken(rock, 0.35));
  const vein = tone(x, 'vn', x.c);
  return P(x, 'M8,44 L14,24 L28,13 L44,15 L56,28 L57,45 L44,55 L20,55 Z', base('rk')) +
    F('M14,24 L28,13 L44,15 L38,27 L22,30 Z', lighten(rock, 0.3), 0.5) +
    F('M44,55 L57,45 L56,28 L46,38 Z', darken(rock, 0.35), 0.45) +
    Ln('M22,30 L38,27 L46,38 M38,27 L44,15 M22,30 L20,55', darken(rock, 0.45), 1, 0.55) +
    // Silberadern
    P(x, 'M17,37 L24,34 L31,38 L37,33 L45,37 L50,33 L51,36 L45,40.5 L37,36.5 L31,41.5 L24,37.5 L18,40.5 Z', vein, ' stroke-width="1.3"') +
    P(x, 'M28,20 L33,18 L36,22 L31,24 Z', vein, ' stroke-width="1.2"') +
    P(x, 'M40,45 L45,43 L47,47 L42,49 Z', vein, ' stroke-width="1.2"') +
    F('M33,32.5 L34.2,35.8 L37.5,37 L34.2,38.2 L33,41.5 L31.8,38.2 L28.5,37 L31.8,35.8 Z', '#ffffff', 0.9) +
    Ci(x, 46, 36.5, 0.9, '#ffffff', false, ' opacity="0.8"') +
    hi('M15,26 L27,16', 1.4, 0.5);
}

function bones(x: Ctx): string {
  const bone = tone(x, 'bn', x.c, 0.7);
  const one = (rot: number): string => g(`rotate(${rot} 32 32)`,
    P(x, 'M12,28.5 C9,24 13.5,20 17,23 C18,19 24,19.5 23.5,24.5 L40.5,24.5 C40,19.5 46,19 47,23 C50.5,20 55,24 52,28.5 L52,35.5 C55,40 50.5,44 47,41 C46,45 40,44.5 40.5,39.5 L23.5,39.5 C24,44.5 18,45 17,41 C13.5,44 9,40 12,35.5 Z', bone) +
    Ln('M24,28 H40', darken(x.c, 0.3), 1, 0.5) +
    hi('M15,25 C16,23.5 17.5,23.5 18.5,24.5 M25,26.8 H39', 1.2, 0.6));
  return one(-38) + one(38) +
    Ci(x, 23, 50, 1.6, darken(x.c, 0.15), true, ' stroke-width="1"') + Ci(x, 42, 52, 1.2, darken(x.c, 0.15), true, ' stroke-width="1"') +
    F('M14,56 C20,53 28,54 34,56 C40,54 48,54 52,57 C44,59 22,59 14,56 Z', lighten(x.c, 0.1), 0.6);
}

// ───────────────────────────── Verteilung & Export ─────────────────────────────

function draw(shape: IconShape, x: Ctx): string {
  switch (shape) {
    case 'sword': return sword(x);
    case 'longsword': return longsword(x);
    case 'dagger': return dagger(x);
    case 'axe': return axe(x);
    case 'hammer': return hammer(x);
    case 'staff': return staff(x);
    case 'sickle': return sickle(x);
    case 'shield_round': return shieldRound(x);
    case 'shield_heater': return shieldHeater(x);
    case 'lantern': return lantern(x);
    case 'helmet': return helmet(x);
    case 'hood': return hood(x);
    case 'hat': return hat(x);
    case 'circlet': return circlet(x);
    case 'cap': return cap(x);
    case 'tunic': return tunic(x);
    case 'robe': return robe(x);
    case 'jerkin': return jerkin(x);
    case 'armor': return armor(x);
    case 'chainmail': return chainmail(x);
    case 'apron': return apron(x);
    case 'trousers': return trousers(x);
    case 'boots': return boots(x);
    case 'shoes': return shoes(x);
    case 'cloak': return cloak(x);
    case 'amulet': return amulet(x);
    case 'potion': return potion(x);
    case 'herb': return herb(x);
    case 'flower': return flower(x);
    case 'mushroom': return mushroom(x);
    case 'bread': return bread(x);
    case 'cheese': return cheese(x);
    case 'apple': return apple(x);
    case 'stew': return stew(x);
    case 'mug': return mug(x);
    case 'bottle': return bottle(x);
    case 'fish': return fish(x);
    case 'cake': return cake(x);
    case 'ingot': return ingot(x);
    case 'coal': return coal(x);
    case 'leather': return leather(x);
    case 'wool': return wool(x);
    case 'feather': return feather(x);
    case 'pearl': return pearl(x);
    case 'coin': return coin(x);
    case 'bell': return bell(x);
    case 'key': return key(x);
    case 'letter': return letter(x);
    case 'scroll': return scroll(x);
    case 'book': return book(x);
    case 'gem': return gem(x);
    case 'barrel': return barrel(x);
    case 'fitting': return fitting(x);
    case 'candle': return candle(x);
    case 'rope': return rope(x);
    case 'bow': return bow(x);
    case 'crossbow': return crossbow(x);
    case 'mace': return mace(x);
    case 'spear': return spear(x);
    case 'rapier': return rapier(x);
    case 'greatsword': return greatsword(x);
    case 'lute': return lute(x);
    case 'lockpicks': return lockpicks(x);
    case 'pelt': return pelt(x);
    case 'web': return web(x);
    case 'ore': return ore(x);
    case 'bones': return bones(x);
    case 'holy_symbol': return holySymbol(x);
    case 'vial': return vial(x);
    case 'ration': return ration(x);
    case 'scale_armor': return scaleArmor(x);
    case 'warhammer': return warhammer(x);
    case 'scimitar': return scimitar(x);
    default: {
      const missing: never = shape;
      return missing;
    }
  }
}

/** Alle Formen (für Tests/Vorschau). */
export const ICON_SHAPES: readonly IconShape[] = [
  'sword', 'longsword', 'dagger', 'axe', 'hammer', 'staff', 'sickle', 'shield_round', 'shield_heater', 'lantern',
  'helmet', 'hood', 'hat', 'circlet', 'cap', 'tunic', 'robe', 'jerkin', 'armor', 'chainmail', 'apron',
  'trousers', 'boots', 'shoes', 'cloak', 'amulet', 'potion', 'herb', 'flower', 'mushroom', 'bread', 'cheese', 'apple', 'stew', 'mug', 'bottle', 'fish', 'cake',
  'ingot', 'coal', 'leather', 'wool', 'feather', 'pearl', 'coin', 'key', 'letter', 'scroll', 'book', 'gem',
  'barrel', 'fitting', 'candle', 'rope', 'bell',
  'bow', 'crossbow', 'mace', 'spear', 'rapier', 'greatsword', 'warhammer', 'scimitar', 'lute', 'lockpicks', 'holy_symbol',
  'vial', 'ration', 'scale_armor', 'pelt', 'web', 'ore', 'bones',
];

function makeCtx(color: string, accent: string | undefined): Ctx {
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

function wrap(x: Ctx, body: string, size: number): string {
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
      '<feMerge><feMergeNode in="shadow"/><feMergeNode in="outline"/><feMergeNode in="SourceGraphic"/></feMerge></filter>',
  );
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${s}" height="${s}" viewBox="0 0 64 64" aria-hidden="true" focusable="false"><defs>${x.defs.join('')}</defs><g filter="url(#${sh})">${body}</g></svg>`;
}

/** Inline-SVG für ein Gegenstandssymbol. */
export function iconSvg(spec: IconSpec, size = 48): string {
  const x = makeCtx(spec.color, spec.accent);
  let body: string;
  try {
    body = draw(spec.shape, x);
  } catch {
    body = '';
  }
  if (!body) body = Ci(x, 32, 32, 18, x.M) + hi('M22,26 C24,21 28,18 33,17', 2, 0.5);
  return wrap(x, body, size);
}

/** Goldmünzen-Symbol für die Goldanzeige. */
export function goldCoinSvg(size = 20): string {
  const x = makeCtx('#e8b830', '#9a6a14');
  const edge = tone(x, 'eg', '#9a6a14');
  const face = grad(x, 'fc', '#fff0a8', '#e8b830', '#b07a18');
  const coinAt = (cx: number, cy: number, r: number): string =>
    Ci(x, cx, cy + 3.5, r, edge) + Ci(x, cx, cy, r, face) +
    `<circle cx="${cx}" cy="${cy}" r="${r * 0.74}" fill="none" stroke="#9a6a14" stroke-width="1.6" opacity="0.8"/>`;
  const body = coinAt(24, 38, 17) + coinAt(38, 26, 19) +
    F('M38,15.5 L40.8,22.7 L48.5,23 L42.5,27.8 L44.6,35.2 L38,30.9 L31.4,35.2 L33.5,27.8 L27.5,23 L35.2,22.7 Z', '#b07a18', 0.85) +
    F('M38,17 L40.3,23.2 L46.8,23.5 L41.7,27.5 L43.5,33.7 L38,30.1 Z', '#fff4c0', 0.45) +
    hi('M24.5,17 C27,12.5 31.5,9.5 36.5,9', 2.2, 0.75) +
    hi('M10.5,33 C12,28.5 15,25.5 19,24', 1.8, 0.5);
  return wrap(x, body, size);
}
