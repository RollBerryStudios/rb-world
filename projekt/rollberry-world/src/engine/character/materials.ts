import * as THREE from 'three';
import { FIGURE_SHOULDER_GLSL } from '../faceLight';

/**
 * Materialien der Figuren. Pro Figur werden Klone der Basismaterialien verwendet (für die Hervorhebung);
 * alle Klone teilen sich Shaderprogramme und Texturen.
 *
 * Oberflächen (LOOK, Rolle F2a): Jeder Vertex trägt einen Oberflächenkanal (Attribut `surface`, siehe SURF in
 * meshBuilder.ts). Die Shader der drei beleuchteten Materialien werten ihn aus – ohne zusätzliche Drawcalls und mit
 * EINEM Programm je Materialart für alle Figuren:
 * - Feinstruktur aus einem gemeinsamen 256²-Detail-Atlas (je Farbkanal ein kachelbares Höhenmuster: R Poren/Rauschen,
 *   G Gewebe, B Fasern/Maserung, A Zellen/Narbung), dreiseitig über die Ruhelage-Koordinaten projiziert (klebt beim
 *   Animieren an der Figur). Relief, leichte Farb- und Rauheitsvariation; mit der Entfernung ausgeblendet (fern kein
 *   Flimmern, keine Kosten für Details, die niemand sieht).
 * - Haut: weiches Umgreiflicht mit rötlicher Streuung am Schattenrand, feine Poren, wärmeres Umgebungslicht.
 * - Stoff/Fell: Webstruktur bzw. Fasern und sanfter Samtglanz am Rand. Leder: Narbung, halbmatter Glanz.
 * - Haar: Strähnen und anisotroper Glanz (Glanzring quer zur Wuchsrichtung, Kajiya-Kay-Näherung). Die Richtung kommt
 *   aus den UV der Locken (hair_locks.ts); Haar ohne UV fällt auf den Meridian zur Weltsenkrechten zurück.
 * - Metall gebürstet/gehämmert, Holz mit Maserung, Augen glänzend, Lippen glatter und wärmer, Horn/Knochen halbmatt,
 *   Schuppen, Stein.
 */

let texCache: { scales: THREE.Texture; chain: THREE.Texture } | null = null;

/** Kachelbare Canvas-Textur (auch für Kreaturen genutzt) */
export function canvasTex(size: number, draw: (ctx: CanvasRenderingContext2D, s: number) => void): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d')!;
  draw(ctx, size);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.NoColorSpace;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

function textures() {
  if (texCache) return texCache;
  // Schuppen (Farb- und Höhenbild): 8 × 8 je Kachel, Reihen versetzt; jede Reihe überdeckt die darunterliegende wie
  // Dachziegel (sichtbar bleibt der gerundete Unterrand). Dunkle Fugen auch seitlich – früher verschmolzen die
  // Schuppen einer Reihe zu waagrechten Streifen („Strickmuster“).
  const scales = canvasTex(128, (ctx, s) => {
    ctx.fillStyle = '#3c3c3c';
    ctx.fillRect(0, 0, s, s);
    const n = 8;
    const cw = s / n;
    const rh = s / n;
    // von unten nach oben: obere Reihen liegen auf den unteren
    for (let r = n + 1; r >= -1; r--) {
      for (let q = -1; q <= n + 1; q++) {
        const x = q * cw + (r & 1 ? cw / 2 : 0);
        const y = r * rh;
        const g = ctx.createRadialGradient(x - cw * 0.08, y + rh * 0.05, 1, x, y + rh * 0.12, cw * 0.66);
        g.addColorStop(0, '#f4f4f4');
        g.addColorStop(0.55, '#cfcfcf');
        g.addColorStop(0.85, '#9a9a9a');
        g.addColorStop(1, '#5e5e5e');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.ellipse(x, y + rh * 0.15, cw * 0.54, rh * 0.82, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.lineWidth = cw * 0.07;
        ctx.strokeStyle = '#363636';
        ctx.beginPath();
        ctx.ellipse(x, y + rh * 0.15, cw * 0.54, rh * 0.82, 0, 0.05, Math.PI - 0.05);
        ctx.stroke();
      }
    }
  });
  // Kettengeflecht (Höhenbild für bumpMap): 2 Ringe je Kachel in der Breite, 4 versetzte Reihen (ganzzahlig →
  // nahtlos; früher 10,67 Reihen je Kachel → waagrechte Naht alle 1,2 cm, die als Streifen sichtbar war). Jeder Ring
  // als runder Draht (dunkler Rand, heller First); untere Reihen überdecken die oberen wie beim echten Geflecht.
  const chain = canvasTex(128, (ctx, s) => {
    ctx.fillStyle = '#262626';
    ctx.fillRect(0, 0, s, s);
    const cols = 2;
    const rows = 4;
    const cw = s / cols;
    const rh = s / rows;
    const wire: [number, string][] = [
      [0.17, '#5c5c5c'],
      [0.11, '#a4a4a4'],
      [0.045, '#ececec'],
    ];
    for (let r = -1; r <= rows + 1; r++) {
      for (let q = -1; q <= cols + 1; q++) {
        const x = q * cw + (r & 1 ? cw / 2 : 0);
        const y = r * rh;
        for (const [w, c] of wire) {
          ctx.lineWidth = cw * w;
          ctx.strokeStyle = c;
          ctx.beginPath();
          // leicht gekippt, abwechselnd je Reihe (4-in-1-Geflecht)
          ctx.ellipse(x, y, cw * 0.5, cw * 0.36, r & 1 ? 0.18 : -0.18, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
    }
  });
  texCache = { scales, chain };
  return texCache;
}

// ───────────────────────────── Detail-Atlas ─────────────────────────────

/** ganzzahliger Hash → 0..1 (deterministisch) */
function ihash(x: number, y: number, seed: number): number {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

const wrapI = (i: number, n: number) => ((i % n) + n) % n;

/** kachelbares Wertrauschen: x, y in Zellen, Periode px × py Zellen */
function vnoise(x: number, y: number, px: number, py: number, seed: number): number {
  const xi = Math.floor(x), yi = Math.floor(y);
  const fx = x - xi, fy = y - yi;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const x0 = wrapI(xi, px), x1 = wrapI(xi + 1, px), y0 = wrapI(yi, py), y1 = wrapI(yi + 1, py);
  const a = ihash(x0, y0, seed), b = ihash(x1, y0, seed), c = ihash(x0, y1, seed), d = ihash(x1, y1, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

/** Wert auf Mittel 0,5 und Spanne ≈ 0,1…0,9 bringen */
function normalizeChannel(f: Float32Array): void {
  let mean = 0;
  for (let i = 0; i < f.length; i++) mean += f[i];
  mean /= f.length;
  let dev = 0;
  for (let i = 0; i < f.length; i++) dev += (f[i] - mean) * (f[i] - mean);
  dev = Math.sqrt(dev / f.length) || 1;
  const k = 0.17 / dev;
  for (let i = 0; i < f.length; i++) f[i] = Math.min(1, Math.max(0, 0.5 + (f[i] - mean) * k));
}

/**
 * Pixel des Detail-Atlas (RGBA, `size`², kachelbar): R Poren/Rauschen, G Gewebe (Leinwandbindung, 32 Fäden je
 * Kachel), B Fasern/Maserung (senkrecht verlaufend), A Zellen/Narbung. Jeder Kanal hat Mittelwert ≈ 0,5.
 */
export function detailAtlasPixels(size = 256): Uint8Array {
  const n = size * size;
  const R = new Float32Array(n), G = new Float32Array(n), Bc = new Float32Array(n), A = new Float32Array(n);
  const s = size;
  // R: mehrstufiges Rauschen + feine Poren
  for (let y = 0; y < s; y++) {
    for (let x = 0; x < s; x++) {
      let v = 0;
      v += 0.42 * vnoise((x / s) * 8, (y / s) * 8, 8, 8, 11);
      v += 0.28 * vnoise((x / s) * 16, (y / s) * 16, 16, 16, 12);
      v += 0.18 * vnoise((x / s) * 32, (y / s) * 32, 32, 32, 13);
      v += 0.12 * vnoise((x / s) * 64, (y / s) * 64, 64, 64, 14);
      R[y * s + x] = v;
    }
  }
  const pores = Math.round(n / 70);
  for (let i = 0; i < pores; i++) {
    const cx = ihash(i, 1, 21) * s, cy = ihash(i, 2, 21) * s;
    const r = 0.7 + ihash(i, 3, 21) * 1.1;
    const depth = 0.18 + 0.2 * ihash(i, 4, 21);
    const r2 = Math.ceil(r + 1);
    for (let dy = -r2; dy <= r2; dy++) {
      for (let dx = -r2; dx <= r2; dx++) {
        const d = Math.hypot(dx + 0.5 - (cx % 1), dy + 0.5 - (cy % 1)) / r;
        if (d >= 1) continue;
        const px = wrapI(Math.floor(cx) + dx, s), py = wrapI(Math.floor(cy) + dy, s);
        R[py * s + px] -= depth * (1 - d * d);
      }
    }
  }
  // G: Leinwandbindung – Kettfäden senkrecht, Schussfäden waagrecht, abwechselnd oben
  const threads = 32;
  const cell = s / threads;
  for (let y = 0; y < s; y++) {
    for (let x = 0; x < s; x++) {
      const i = Math.floor(x / cell), j = Math.floor(y / cell);
      const u = (x + 0.5) / cell - i, v = (y + 0.5) / cell - j;
      // Fadenstärke leicht unregelmäßig (je Faden)
      const tw = 0.82 + 0.3 * ihash(i, 0, 31);
      const tf = 0.82 + 0.3 * ihash(0, j, 32);
      const pw = Math.max(0, Math.cos((u - 0.5) * Math.PI * (1.15 / tw)));
      const pf = Math.max(0, Math.cos((v - 0.5) * Math.PI * (1.15 / tf)));
      const warpTop = (i + j) % 2 === 0;
      // Faden oben wölbt sich in Laufrichtung, der untere taucht ab
      const warp = Math.pow(pw, 0.7) * (warpTop ? 0.62 + 0.38 * Math.sin(v * Math.PI) : 0.32);
      const weft = Math.pow(pf, 0.7) * (!warpTop ? 0.62 + 0.38 * Math.sin(u * Math.PI) : 0.32);
      const fuzz = 0.08 * vnoise((x / s) * 64, (y / s) * 64, 64, 64, 33);
      G[y * s + x] = Math.max(warp, weft) + fuzz;
    }
  }
  // B: Fasern – feine senkrechte Strähnen + gewellte Maserungslinien
  for (let y = 0; y < s; y++) {
    for (let x = 0; x < s; x++) {
      const fx = x / s, fy = y / s;
      const strands = 0.5 * vnoise(fx * 48, fy * 4, 48, 4, 41) + 0.32 * vnoise(fx * 96, fy * 6, 96, 6, 42) + 0.18 * vnoise(fx * 24, fy * 2, 24, 2, 43);
      const wob = vnoise(fx * 4, fy * 4, 4, 4, 44) * 2 + vnoise(fx * 2, fy * 8, 2, 8, 45);
      const grain = 0.5 + 0.5 * Math.sin((fx * 10 + wob * 0.9) * Math.PI * 2);
      Bc[y * s + x] = strands * 0.7 + Math.pow(grain, 3) * 0.3;
    }
  }
  // A: Zellen (Worley, kachelbar) – Kuppeln mit Furchen dazwischen (Leder-Narbung, gehämmerte Mulden)
  const cn = 16;
  const cs = s / cn;
  const fx0 = new Float32Array(cn * cn), fy0 = new Float32Array(cn * cn);
  for (let j = 0; j < cn; j++) {
    for (let i = 0; i < cn; i++) {
      fx0[j * cn + i] = (i + 0.15 + 0.7 * ihash(i, j, 51)) * cs;
      fy0[j * cn + i] = (j + 0.15 + 0.7 * ihash(i, j, 52)) * cs;
    }
  }
  for (let y = 0; y < s; y++) {
    for (let x = 0; x < s; x++) {
      const ci = Math.floor(x / cs), cj = Math.floor(y / cs);
      let f1 = 1e9, f2 = 1e9;
      for (let dj = -1; dj <= 1; dj++) {
        for (let di = -1; di <= 1; di++) {
          const ii = ci + di, jj = cj + dj;
          const k = wrapI(jj, cn) * cn + wrapI(ii, cn);
          const px = fx0[k] + (ii - wrapI(ii, cn)) * cs, py = fy0[k] + (jj - wrapI(jj, cn)) * cs;
          const d = Math.hypot(x + 0.5 - px, y + 0.5 - py);
          if (d < f1) {
            f2 = f1;
            f1 = d;
          } else if (d < f2) f2 = d;
        }
      }
      const edge = Math.min(1, (f2 - f1) / (cs * 0.32));
      const dome = 1 - Math.min(1, f1 / (cs * 0.85));
      A[y * s + x] = Math.sqrt(edge) * 0.65 + dome * 0.35;
    }
  }
  normalizeChannel(R);
  normalizeChannel(G);
  normalizeChannel(Bc);
  normalizeChannel(A);
  const out = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) {
    out[i * 4] = Math.round(R[i] * 255);
    out[i * 4 + 1] = Math.round(G[i] * 255);
    out[i * 4 + 2] = Math.round(Bc[i] * 255);
    out[i * 4 + 3] = Math.round(A[i] * 255);
  }
  return out;
}

let atlas: THREE.DataTexture | null = null;

/** gemeinsamer Detail-Atlas aller Figuren (einmal erzeugt, 256 KB + Mipmaps) */
export function detailAtlas(): THREE.DataTexture {
  if (atlas) return atlas;
  const size = 256;
  const t = new THREE.DataTexture(detailAtlasPixels(size), size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.colorSpace = THREE.NoColorSpace;
  // ohne anisotrope Filterung (spart Abtastkosten; die Struktur ist ohnehin nur nah sichtbar)
  t.anisotropy = 1;
  t.name = 'char-detail-atlas';
  t.needsUpdate = true;
  atlas = t;
  return t;
}

// ───────────────────────────── Oberflächen-Shader ─────────────────────────────

/**
 * Werte je Oberflächenkanal (Reihenfolge wie SURF: cloth, skin, hair, leather, metal, wood, eye, lip, horn, fur,
 * scales, stone, bone).
 * mask: Gewichte der Atlas-Kanäle (R Poren, G Gewebe, B Fasern, A Zellen) für die Höhe.
 * geo:  Kachelgröße (m), Reliefhöhe (Anteil der Kachel), Farbvariation, Ausblendung bis (m).
 * mat:  Rauheit (< 0: Materialwert), Metallanteil (< 0: Materialwert), Rauheitsvariation, Sonderfall
 *       (0 –, 1 Haut, 2 Haar, 3 Stoff/Samtglanz, 4 Auge).
 */
const SURF_TABLE: { mask: [number, number, number, number]; geo: [number, number, number, number]; mat: [number, number, number, number] }[] = [
  /* cloth   */ { mask: [0.35, 1, 0, 0], geo: [0.06, 0.012, 0.13, 6], mat: [-1, -1, 0.06, 3] },
  /* skin    */ { mask: [1, 0, 0, 0], geo: [0.07, 0.0017, 0.05, 3.2], mat: [0.56, 0, 0.12, 1] },
  /* hair    */ { mask: [0.15, 0, 1, 0], geo: [0.06, 0.005, 0.14, 5], mat: [0.5, 0, 0.12, 2] },
  /* leather */ { mask: [0.3, 0, 0, 1], geo: [0.07, 0.008, 0.12, 6], mat: [0.62, 0, 0.14, 0] },
  /* metal   */ { mask: [0.15, 0, 0.45, 0.55], geo: [0.12, 0.004, 0.05, 7], mat: [-1, -1, 0.12, 0] },
  /* wood    */ { mask: [0.25, 0, 1, 0], geo: [0.22, 0.006, 0.28, 7], mat: [0.7, 0, 0.1, 0] },
  /* eye     */ { mask: [0, 0, 0, 0], geo: [1, 0, 0, 1], mat: [0.07, 0, 0, 4] },
  /* lip     */ { mask: [0.7, 0, 0.2, 0], geo: [0.035, 0.0015, 0.04, 3], mat: [0.4, 0, 0.06, 1] },
  /* horn    */ { mask: [0.4, 0, 0.7, 0], geo: [0.09, 0.006, 0.14, 6], mat: [0.5, 0, 0.1, 0] },
  /* fur     */ { mask: [0.2, 0, 1, 0], geo: [0.045, 0.02, 0.26, 6], mat: [0.9, 0, 0, 3] },
  /* scales  */ { mask: [0.3, 0, 0, 0.5], geo: [0.06, 0.004, 0.08, 5], mat: [-1, -1, 0.1, 0] },
  /* stone   */ { mask: [0.6, 0, 0, 0.5], geo: [0.15, 0.01, 0.18, 7], mat: [0.86, 0, 0.05, 0] },
  /* bone    */ { mask: [0.8, 0, 0.3, 0], geo: [0.08, 0.004, 0.12, 6], mat: [0.6, 0, 0.1, 0] },
  /* glint   */ { mask: [0, 0, 0, 0], geo: [1, 0, 0, 1], mat: [0.07, 0, 0, 4] }, // eigentlich nur Leuchtgruppe; wie Auge
  /* trim    */ { mask: [0.35, 1, 0, 0], geo: [0.05, 0.012, 0.13, 6], mat: [-1, -1, 0.06, 3] },
];

const f = (x: number) => (Number.isInteger(x) ? x.toFixed(1) : String(x));
const vec4Array = (name: string, rows: number[][]) =>
  `const vec4 ${name}[${rows.length}] = vec4[${rows.length}](\n  ${rows.map((r) => `vec4(${r.map(f).join(', ')})`).join(',\n  ')}\n);`;

/** Gestickte Borte (SURF.trim): Rauten mit Kern, Häkchen dazwischen, zwei Randlinien; Garn hell auf dunklem, dunkel auf hellem Grund */
const FRAG_TRIM = /* glsl */ `
void rbcTrim( inout vec3 col, vec2 uv ) {
  vec2 q = vec2( fract( uv.x * 0.8 ) - 0.5, uv.y - 0.5 );
  float aa = clamp( ( length( dFdx( uv ) ) + length( dFdy( uv ) ) ) * 0.6, 0.012, 0.3 );
  float r = abs( q.x ) + abs( q.y );
  float d1 = abs( r - 0.25 ) - 0.034;
  float d2 = r - 0.085;
  float d3 = abs( abs( abs( q.x ) - 0.5 ) * 0.9 + abs( q.y ) - 0.13 ) - 0.026;
  float d4 = abs( abs( q.y ) - 0.38 ) - 0.03;
  float d = min( min( d1, d2 ), min( d3, d4 ) );
  float m = ( 1.0 - smoothstep( -aa, aa, d ) ) * ( 1.0 - smoothstep( 0.12, 0.3, aa ) );
  float lum = dot( col, vec3( 0.3, 0.59, 0.11 ) );
  vec3 yarn = lum > 0.22 ? col * vec3( 0.34, 0.27, 0.24 ) : mix( col * 2.2, vec3( 0.62, 0.45, 0.18 ), 0.72 );
  col = mix( col, yarn, m * 0.86 );
}
`;

const VERT_PARS = /* glsl */ `
attribute float surface;
flat varying float vRbcSurf;
varying vec3 vRbcPos;
varying vec3 vRbcNrm;
varying vec2 vRbcUv;
`;

const FRAG_PARS = FRAG_TRIM + /* glsl */ `
uniform vec3 uRim;
uniform vec3 rbcFill;
uniform vec2 rbcAmb;
uniform sampler2D rbcDetail;
uniform float rbcRange;
uniform float rbcOn;
flat varying float vRbcSurf;
varying vec3 vRbcPos;
varying vec3 vRbcNrm;
varying vec2 vRbcUv;
${vec4Array('RBC_MASK', SURF_TABLE.map((r) => r.mask))}
${vec4Array('RBC_GEO', SURF_TABLE.map((r) => r.geo))}
${vec4Array('RBC_MAT', SURF_TABLE.map((r) => r.mat))}
// Sonderfall der Oberfläche und Haar-Tangente (für die Lichtschleife)
int rbcSpecial;
float rbcFade;
vec3 rbcHairT;
float rbcShift;
// Haar mit eigener Strähnenrichtung (UV in Metern: u quer, v entlang): Relief je Bildpunkt und Gültigkeit
bool rbcStrand;
vec2 rbcStrandDh;

// Höhe (0..1 je Maske) und ihr Gradient im Objektraum (je Meter) aus dem Atlas: dreiseitige Projektion in
// Ruhelage-Koordinaten (Seiten: u = z bzw. x, v = y → Fasern verlaufen senkrecht). Der Gradient kommt aus
// Nachbartexeln (nicht aus Bildschirm-Ableitungen) – kein 2×2-Pixelraster im Relief. Kosten: 3 Abtastungen je
// beteiligter Projektion (meist 1–2), fern keine.
float rbcH;
vec3 rbcGrad;
// eine Projektion: Höhe + Nachbartexel (textureGrad: Ableitungen vorab, gültig auch in Verzweigungen)
vec4 rbcPlane( vec2 uv, vec2 gx, vec2 gy, vec4 mask ) {
  const float e = 1.0 / 256.0;
  float h0 = dot( textureGrad( rbcDetail, uv, gx, gy ), mask );
  float hu = dot( textureGrad( rbcDetail, uv + vec2( e, 0.0 ), gx, gy ), mask );
  float hv = dot( textureGrad( rbcDetail, uv + vec2( 0.0, e ), gx, gy ), mask );
  return vec4( h0, hu - h0, hv - h0, 1.0 );
}
void rbcSample( vec3 p, vec3 n, float tile, vec4 mask ) {
  // scharfe Überblendung (n¹⁶, Schwelle 0,08): auf ≈ 90 % der Fläche trägt nur eine Projektion bei (spart Abtastungen)
  vec3 w = abs( n );
  w = w * w;
  w = w * w;
  w = w * w;
  w = w * w;
  w /= ( w.x + w.y + w.z + 1e-12 );
  vec3 q = p / tile;
  vec3 qdx = dFdx( q ), qdy = dFdy( q );
  rbcH = 0.5 * ( mask.x + mask.y + mask.z + mask.w );
  rbcGrad = vec3( 0.0 );
  // fern (ausgeblendet) gar nicht abtasten; schwache Projektionen auslassen
  if ( rbcFade <= 0.0 || rbcH <= 0.0 ) return;
  float h = 0.0, ws = 0.0;
  vec3 g = vec3( 0.0 );
  if ( w.x > 0.08 ) {
    vec4 r = rbcPlane( q.zy, qdx.zy, qdy.zy, mask );
    h += w.x * r.x;
    g += w.x * vec3( 0.0, r.z, r.y );
    ws += w.x;
  }
  if ( w.y > 0.08 ) {
    vec4 r = rbcPlane( q.xz + 0.37, qdx.xz, qdy.xz, mask );
    h += w.y * r.x;
    g += w.y * vec3( r.y, 0.0, r.z );
    ws += w.y;
  }
  if ( w.z > 0.08 ) {
    vec4 r = rbcPlane( q.xy + 0.61, qdx.xy, qdy.xy, mask );
    h += w.z * r.x;
    g += w.z * vec3( r.y, r.z, 0.0 );
    ws += w.z;
  }
  ws = max( ws, 1e-4 );
  rbcH = h / ws;
  rbcGrad = g / ( ws * tile / 256.0 );
}

// Relief nach Mikkelsen ohne Normierung: dHdxy in Metern → maßstabsrichtige Neigung (fern flacher statt flimmernd)
vec3 rbcPerturb( vec3 surf_pos, vec3 surf_norm, vec2 dHdxy, float faceDir ) {
  vec3 sx = dFdx( surf_pos );
  vec3 sy = dFdy( surf_pos );
  vec3 r1 = cross( sy, surf_norm );
  vec3 r2 = cross( surf_norm, sx );
  float det = dot( sx, r1 ) * faceDir;
  vec3 grad = sign( det ) * ( dHdxy.x * r1 + dHdxy.y * r2 );
  // Neigung begrenzen (keine schwarzen Pixel an Silhouetten)
  float gl = length( grad ), lim = 1.2 * abs( det );
  if ( gl > lim ) grad *= lim / gl;
  vec3 r = abs( det ) * surf_norm - grad;
  float l = length( r );
  return l > 1e-24 ? r / l : surf_norm;
}
`;

/** Lichtschleife: Standard-PBR + Hautstreuung, Haarglanz, Samtglanz (nur Direktlicht) */
const FRAG_LIGHT = /* glsl */ `
// Porträtlicht: Grundlicht auf dem Gesicht in der Bildmitte; wer davor steht (Schulter im Vordergrund), verliert nur die Hälfte
float rbcAmbHere() {
  return mix( 0.5 + 0.5 * rbcAmb.x, rbcAmb.x, smoothstep( rbcAmb.y - 0.65, rbcAmb.y - 0.35, vViewPosition.z ) );
}
void RE_Direct_Rbc( const in IncidentLight rbcLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {
  vec3 specBefore = reflectedLight.directSpecular;
  IncidentLight directLight = rbcLight;
#if NUM_DIR_LIGHT_SHADOWS > 1 && defined( USE_SHADOWMAP ) && defined( SHADOWMAP_TYPE_PCF )
  // Porträtlicht: Lampen und Führungslicht treten hinter dem Gesichtslicht zurück
  if ( ! rbKeyNow ) directLight.color *= rbcAmbHere();
  rbKeyNow = false;
#endif
  RE_Direct_Physical( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
  float nl = dot( geometryNormal, directLight.direction );
  // Haar glänzt über die Glanzbänder, nicht wie Kunststoff
  if ( rbcSpecial == 2 ) reflectedLight.directSpecular = mix( specBefore, reflectedLight.directSpecular, 0.18 );
  if ( rbcSpecial == 1 ) {
    // Haut: Licht greift weich um den Schattenrand, gestreutes Licht ist rötlich
    float wrapNL = max( ( nl + 0.45 ) / 1.45, 0.0 );
    float extra = max( wrapNL - max( nl, 0.0 ), 0.0 );
    reflectedLight.directDiffuse += extra * directLight.color * BRDF_Lambert( material.diffuseContribution ) * vec3( 0.85, 0.36, 0.26 );
  } else if ( rbcSpecial == 2 ) {
    // Haar: zwei verschobene Glanzbänder quer zur Fallrichtung (weiß und haarfarben), sanft begrenzt
    vec3 h = normalize( directLight.direction + geometryViewDir );
    float th = dot( rbcHairT, h );
    float t1 = th + rbcShift - 0.08;
    float t2 = th + rbcShift + 0.14;
    float s1 = pow( max( 1.0 - t1 * t1, 0.0 ), 70.0 );
    float s2 = pow( max( 1.0 - t2 * t2, 0.0 ), 16.0 );
    float vis = smoothstep( -0.05, 0.35, nl ) * rbcFade;
    reflectedLight.directSpecular += directLight.color * vis * ( s1 * 0.032 + s2 * 0.24 * material.diffuseColor );
  } else if ( rbcSpecial == 3 ) {
    // Stoff/Fell: Samtglanz am Rand (Fasern streuen flach einfallendes Licht zurück)
    float nv = saturate( dot( geometryNormal, geometryViewDir ) );
    float sheen = pow( 1.0 - nv, 4.0 ) * saturate( nl * 0.6 + 0.4 );
    reflectedLight.directDiffuse += directLight.color * sheen * material.diffuseColor * 0.22;
  }
}
#undef RE_Direct
#define RE_Direct RE_Direct_Rbc
`;

/** nach color_fragment: Kanal bestimmen, Atlas abtasten, Farbe leicht variieren */
const FRAG_COLOR = /* glsl */ `
  int rbcS = int( vRbcSurf + 0.5 );
#if RBC_KIND == 1
  if ( rbcS == 0 ) rbcS = 4; // Metallgruppe: ohne Kanal Metall
#elif RBC_KIND == 2
  if ( rbcS == 0 ) rbcS = 10; // Schuppengruppe: ohne Kanal Schuppen
#endif
  rbcS = clamp( rbcS, 0, 14 );
  vec4 rbcM = RBC_MASK[ rbcS ];
  vec4 rbcG = RBC_GEO[ rbcS ];
  vec4 rbcK = RBC_MAT[ rbcS ];
  rbcSpecial = int( rbcK.w + 0.5 );
  float rbcDist = length( vViewPosition );
  float rbcR = rbcRange * rbcOn; // global (Qualität) × je Figur (nur feine Stufe)
  rbcFade = rbcR > 0.0 ? 1.0 - smoothstep( rbcG.w * 0.35 * rbcR, rbcG.w * rbcR, rbcDist ) : 0.0;
  rbcStrand = false;
  rbcStrandDh = vec2( 0.0 );
  vec2 rbcUx = dFdx( vRbcUv ), rbcUy = dFdy( vRbcUv );
  if ( rbcS == 2 && dot( abs( rbcUx ) + abs( rbcUy ), vec2( 1.0 ) ) > 1e-9 ) {
    // Strähnen laufen entlang der Locke: quer dicht, längs weit gestreckt
    rbcStrand = true;
    const vec2 k = vec2( 1.0 / 0.042, 1.0 / 0.3 );
    rbcH = 0.5 * ( rbcM.x + rbcM.z );
    if ( rbcFade > 0.0 ) {
      vec4 r = rbcPlane( vRbcUv * k, rbcUx * k, rbcUy * k, rbcM );
      rbcH = r.x;
      vec2 g = r.yz * 256.0 * k * ( 0.00042 * rbcFade );
      rbcStrandDh = vec2( dot( g, rbcUx ), dot( g, rbcUy ) );
    }
  } else rbcSample( vRbcPos, vRbcNrm, rbcG.x, rbcM );
  float rbcW = rbcM.x + rbcM.y + rbcM.z + rbcM.w;
  float rbcC = rbcW > 0.0 ? ( rbcH / rbcW - 0.5 ) * rbcFade : 0.0;
  diffuseColor.rgb *= 1.0 + 2.0 * rbcG.z * rbcC;
  if ( rbcS == 14 ) rbcTrim( diffuseColor.rgb, vRbcUv );
  if ( rbcS == 7 ) diffuseColor.rgb *= vec3( 1.05, 0.96, 0.95 ); // Lippen etwas wärmer
`;

/**
 * Kettengeflecht (nur Metall mit laufender Textur): dunkle Lücken, blanke Drähte, jeder Ring etwas anders geneigt und
 * deshalb verschieden hell – daran erkennt man Ringe statt Gewebe. Mit der Entfernung mitteln sie sich zu dunklem,
 * rauem Stahl; ohne das spiegelte die glatte Fläche wie eine Blechröhre.
 */
const FRAG_MAIL = /* glsl */ `
#if RBC_KIND == 1 && defined( USE_BUMPMAP )
  {
    vec2 rbcMail = fwidth( vBumpMapUv );
    float d = max( rbcMail.x, rbcMail.y );
    if ( d > 1e-7 ) {
      float nah = 1.0 - smoothstep( 0.04, 0.3, d );
      float row = floor( vBumpMapUv.y * 4.0 + 0.5 );
      vec2 id = vec2( floor( vBumpMapUv.x * 2.0 + 0.5 - 0.5 * mod( row, 2.0 ) ), row );
      float glanz = pow( fract( sin( dot( mod( id, 97.0 ), vec2( 12.9898, 78.233 ) ) ) * 43758.5453 ), 3.0 ) * nah;
      float draht = texture2D( bumpMap, vBumpMapUv ).r;
      roughnessFactor = 0.55 - 0.2 * glanz;
      diffuseColor.rgb = mix( vec3( dot( diffuseColor.rgb, vec3( 0.3, 0.59, 0.11 ) ) ), diffuseColor.rgb, 0.4 );
      diffuseColor.rgb = min( diffuseColor.rgb * mix( 1.0, 0.3 + 1.7 * draht * draht, nah ) * ( 1.0 + 0.7 * glanz ), vec3( 1.0 ) );
    }
  }
#endif
`;

const FRAG_ROUGH = /* glsl */ `
  if ( rbcK.x >= 0.0 ) roughnessFactor = rbcK.x;
  roughnessFactor = clamp( roughnessFactor + rbcK.z * 2.0 * rbcC, 0.04, 1.0 );
` + FRAG_MAIL;

const FRAG_METAL = /* glsl */ `
  if ( rbcK.y >= 0.0 ) metalnessFactor = rbcK.y;
#if RBC_KIND == 1 && defined( USE_BUMPMAP ) && defined( USE_ENVMAP )
  // Kettengeflecht ist blankes Metall; ohne Umgebungsspiegelung („Mittel“, „Niedrig“) bliebe es damit schwarz
  if ( dot( fwidth( vBumpMapUv ), vec2( 1.0 ) ) > 1e-7 ) metalnessFactor = 0.6;
#endif
`;

const FRAG_NORMAL = /* glsl */ `
  {
    // Feinrelief: Höhe in Metern (Kachel × Reliefanteil), mit der Entfernung ausgeblendet. Kettenregel: Ableitung
    // je Bildpunkt = Gradient (Objektraum) · Positionsänderung je Bildpunkt (je Dreieck konstant → glatt)
    vec3 gm = rbcGrad * ( rbcG.x * rbcG.y * rbcFade );
    vec2 dh = rbcStrand ? rbcStrandDh : vec2( dot( gm, dFdx( vRbcPos ) ), dot( gm, dFdy( vRbcPos ) ) );
    normal = rbcPerturb( - vViewPosition, normal, dh, faceDirection );
    // Haar: Fallrichtung = Meridian zur Weltsenkrechten; Strähnenrauschen verschiebt das Glanzband
    vec3 upV = normalize( ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz );
    vec3 side = cross( upV, normal );
    float sl = length( side );
    side = sl > 1e-3 ? side / sl : vec3( 1.0, 0.0, 0.0 );
    rbcHairT = normalize( cross( normal, side ) );
    if ( rbcStrand ) {
      // Wuchsrichtung im Bildraum aus Positions- und UV-Ableitungen, zur Spitze zeigend; mit umgekehrtem Vorzeichen
      // wie der Meridian (zeigt zum Ansatz), damit die Glanzbänder gleich verschoben sind
      vec3 px = dFdx( - vViewPosition ), py = dFdy( - vViewPosition );
      vec2 ux = dFdx( vRbcUv ), uy = dFdy( vRbcUv );
      float dt = ux.x * uy.y - ux.y * uy.x;
      vec3 tv = ( py * ux.x - px * uy.x ) * sign( dt );
      tv -= normal * dot( tv, normal );
      float tl = length( tv );
      if ( tl > 1e-9 ) rbcHairT = - tv / tl;
    }
    rbcShift = rbcC * 0.5;
  }
`;

const FRAG_EMISSIVE = /* glsl */ `
{ float fr = 1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0); totalEmissiveRadiance += uRim * (0.03 + 1.3 * pow(fr, 2.6)); }
`;

const FRAG_LIGHT_END = /* glsl */ `
  // Haut: Umgebungslicht leicht wärmer (Streuung im Gewebe)
  if ( rbcSpecial == 1 ) reflectedLight.indirectDiffuse *= vec3( 1.06, 0.97, 0.94 );
  reflectedLight.indirectDiffuse *= rbcAmbHere();
  // Aufhellung der Figuren (Innenräume, Nacht): gegen schwarze Rückseiten im Gegenlicht
  reflectedLight.indirectDiffuse += material.diffuseContribution * rbcFill;
` + FIGURE_SHOULDER_GLSL;

// ───────────── vereinfachte Variante (mittlere und ferne Figuren) ─────────────
// Gleiche Rauheit/Metallik je Kanal, Lippen, Hautstreuung und Randlicht wie die volle Variante – ohne Atlas-
// Abtastung, Feinrelief, Haar- und Samtglanz. Spart je Bildpunkt Rechenarbeit, wo man die Feinheiten nicht sieht.
const VERT_PARS_SIMPLE = /* glsl */ `
attribute float surface;
flat varying float vRbcSurf;
varying vec2 vRbcUv;
`;

const FRAG_PARS_SIMPLE = FRAG_TRIM + /* glsl */ `
uniform vec3 uRim;
uniform vec3 rbcFill;
flat varying float vRbcSurf;
varying vec2 vRbcUv;
${vec4Array('RBC_MAT', SURF_TABLE.map((r) => r.mat))}
bool rbcSkin;
`;

const FRAG_LIGHT_SIMPLE = /* glsl */ `
void RE_Direct_RbcS( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {
  RE_Direct_Physical( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
  if ( rbcSkin ) {
    float nl = dot( geometryNormal, directLight.direction );
    float wrapNL = max( ( nl + 0.45 ) / 1.45, 0.0 );
    float extra = max( wrapNL - max( nl, 0.0 ), 0.0 );
    reflectedLight.directDiffuse += extra * directLight.color * BRDF_Lambert( material.diffuseContribution ) * vec3( 0.85, 0.36, 0.26 );
  }
}
#undef RE_Direct
#define RE_Direct RE_Direct_RbcS
`;

const FRAG_COLOR_SIMPLE = /* glsl */ `
  int rbcS = int( vRbcSurf + 0.5 );
#if RBC_KIND == 1
  if ( rbcS == 0 ) rbcS = 4;
#elif RBC_KIND == 2
  if ( rbcS == 0 ) rbcS = 10;
#endif
  rbcS = clamp( rbcS, 0, 14 );
  vec4 rbcK = RBC_MAT[ rbcS ];
  rbcSkin = rbcS == 1;
  if ( rbcS == 14 ) rbcTrim( diffuseColor.rgb, vRbcUv );
  if ( rbcS == 7 ) diffuseColor.rgb *= vec3( 1.05, 0.96, 0.95 );
`;

const FRAG_ROUGH_SIMPLE = /* glsl */ `
  if ( rbcK.x >= 0.0 ) roughnessFactor = rbcK.x;
` + FRAG_MAIL;

const FRAG_LIGHT_END_SIMPLE = /* glsl */ `
  if ( rbcSkin ) reflectedLight.indirectDiffuse *= vec3( 1.06, 0.97, 0.94 );
  reflectedLight.indirectDiffuse += material.diffuseContribution * rbcFill;
` + FIGURE_SHOULDER_GLSL;

/** Vereinfachte Variante in ein Standardmaterial einbauen (siehe oben) */
function addSurfaceShadingSimple(m: THREE.MeshStandardMaterial, kind: SurfKind, u: { value: THREE.Color }): void {
  m.defines = { ...(m.defines ?? {}), RBC_KIND: kind };
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uRim = u;
    sh.uniforms.rbcFill = fillUniform;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\n' + VERT_PARS_SIMPLE)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRbcSurf = surface;\nvRbcUv = uv;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\n' + FRAG_PARS_SIMPLE)
      .replace('#include <lights_physical_pars_fragment>', '#include <lights_physical_pars_fragment>\n' + FRAG_LIGHT_SIMPLE)
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + FRAG_COLOR_SIMPLE)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n' + FRAG_ROUGH_SIMPLE)
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n' + FRAG_METAL)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + FRAG_EMISSIVE)
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n' + FRAG_LIGHT_END_SIMPLE);
  };
  m.customProgramCacheKey = () => 'rollberry-char-surf-simple-4-' + kind;
}

/** Materialart → Programmschlüssel (ein Programm je Art für alle Figuren) */
type SurfKind = 0 | 1 | 2;

let detailUniform: { value: THREE.Texture } | null = null;
/** Reichweite der Feinstruktur (Faktor auf die Ausblendweiten; 0 = aus) – gemeinsam für alle Figuren */
const rangeUniform = { value: 1 };

/**
 * Reichweite der Oberflächen-Feinstruktur aller Figuren (Faktor auf die Ausblendweiten je Kanal, Standard 1;
 * 0 = keine Abtastung des Detail-Atlas, z. B. für schwache Rechner). Gilt sofort, ohne neues Shaderprogramm.
 */
export function setCharacterSurfaceDetail(range: number): void {
  rangeUniform.value = Math.max(0, range);
}

/**
 * Oberflächenkanal, Feinstruktur und Randlicht-Hervorhebung in ein Standardmaterial einbauen.
 * @param kind 0 matt (Stoff, Haut, Haar …), 1 Metall, 2 Schuppen – bestimmt den Standardkanal ohne Angabe
 */
export function addSurfaceShading(
  m: THREE.MeshStandardMaterial,
  kind: SurfKind,
  u: { value: THREE.Color } = { value: new THREE.Color(0, 0, 0) },
  on: { value: number } = { value: 1 },
): { value: THREE.Color } {
  const det = (detailUniform ??= { value: detailAtlas() });
  m.defines = { ...(m.defines ?? {}), RBC_KIND: kind };
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uRim = u;
    sh.uniforms.rbcDetail = det;
    sh.uniforms.rbcRange = rangeUniform;
    sh.uniforms.rbcOn = on;
    sh.uniforms.rbcFill = fillUniform;
    sh.uniforms.rbcAmb = ambUniform;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\n' + VERT_PARS)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRbcSurf = surface;\nvRbcPos = position;\nvRbcNrm = normal;\nvRbcUv = uv;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\n' + FRAG_PARS)
      .replace('#include <lights_physical_pars_fragment>', '#include <lights_physical_pars_fragment>\n' + FRAG_LIGHT)
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + FRAG_COLOR)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n' + FRAG_ROUGH)
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n' + FRAG_METAL)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + FRAG_NORMAL)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + FRAG_EMISSIVE)
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n' + FRAG_LIGHT_END);
  };
  m.customProgramCacheKey = () => 'rollberry-char-surf-8-' + kind;
  return u;
}

/** Aufhelllicht der Figuren (linear RGB, additiv zum Umgebungslicht) – gemeinsam, je Bild vom Spiel gesetzt */
const fillUniform = { value: new THREE.Color(0, 0, 0) };

/**
 * Aufhellung aller Figuren (Innenräume, Nacht): verhindert schwarze Rückseiten im Gegenlicht der Lampen, damit die
 * Spielfigur von hinten lesbar bleibt. Kostet nichts (ein Uniform im vorhandenen Shader).
 */
export function setCharacterFill(r: number, g: number, b: number): void {
  fillUniform.value.setRGB(r, g, b);
}

/** Anteil des Grundlichts auf nahen Figuren: im Porträtlicht („Ultra“) weniger, damit das Gesicht Form bekommt */
const ambUniform = { value: new THREE.Vector2(1, 0) };
/** `depth`: Entfernung des Gesichts von der Kamera (m) */
export function setCharacterAmbient(k: number, depth = 0): void {
  ambUniform.value.set(k, depth);
}

/** Helligkeit der gemalten Augen-Glanzlichter (Kanal glint) – gemeinsam für alle Figuren, je Bild vom Spiel gesetzt */
const glintUniform = { value: 1 };

/**
 * Umgebungshelligkeit für die Augen-Glanzlichter (1 = Tag/Studio, kleiner in Innenräumen und nachts). Die
 * Glanzlichter liegen in der unbeleuchteten Leuchtgruppe; ohne diesen Faktor leuchteten sie in dunklen Räumen.
 */
export function setCharacterGlintLight(v: number): void {
  glintUniform.value = Math.min(1, Math.max(0, v));
}

/** Leuchtmaterial: Glanzlichter (Kanal glint) folgen `setCharacterGlintLight`, alles andere leuchtet unverändert */
function addGlintDimming(m: THREE.MeshBasicMaterial): void {
  m.onBeforeCompile = (sh) => {
    sh.uniforms.rbcGlint = glintUniform;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float surface;\nvarying float vRbcGlint;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRbcGlint = surface > 12.5 && surface < 13.5 ? 1.0 : 0.0;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float rbcGlint;\nvarying float vRbcGlint;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= mix( 1.0, rbcGlint, vRbcGlint );');
  };
  m.customProgramCacheKey = () => 'rollberry-char-glow-1';
}

export interface CharacterMaterials {
  list: THREE.Material[];
  matte: THREE.MeshStandardMaterial;
  metal: THREE.MeshStandardMaterial;
  glow: THREE.MeshBasicMaterial;
  scales: THREE.MeshStandardMaterial;
  rim: { value: THREE.Color }[];
  /**
   * Feinstruktur dieser Figur an (1) oder aus (0) – gemeinsam für ihre Materialien. CharacterModel schaltet sie nur
   * in der feinen Stufe ein (Leistung: die Atlas-Abtastung kostet je Bildpunkt; mittlere Figuren brauchen sie nicht).
   */
  surfaceOn: { value: number };
}

/**
 * Randlicht-Hervorhebung (Fresnel) per Uniform für fremde Standardmaterialien ohne Oberflächenkanal
 * (gleiche Formel wie bei den Figuren).
 */
export function addRim(m: THREE.MeshStandardMaterial, u: { value: THREE.Color } = { value: new THREE.Color(0, 0, 0) }): { value: THREE.Color } {
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uRim = u;
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uRim;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + FRAG_EMISSIVE);
  };
  m.customProgramCacheKey = () => 'eichenfurt-char-rim';
  return u;
}

/**
 * Reihenfolge der Liste fest: [0] matt, [1] Metall, [2] Leuchten, [3] Schuppen (Materialgruppen G_* im MeshBuilder;
 * Kreaturen nutzen list[1] und list[2]).
 * @param rim vorhandene Randlicht-Uniforms wiederverwenden (z. B. für Requisiten derselben Figur: eigene
 *            Materialien, damit ein Material nicht abwechselnd mit und ohne Skinning gezeichnet wird – das würde in
 *            jedem Bild die Shader-Parameter neu bestimmen –, aber gemeinsame Hervorhebung)
 */
/**
 * @param simple vereinfachte Variante für mittlere und ferne Figuren (gleiche Reihenfolge und Randlicht-Uniforms)
 */
export function createCharacterMaterials(rim?: { value: THREE.Color }[], surfaceOn: { value: number } = { value: 1 }, simple = false): CharacterMaterials {
  const t = textures();
  // Relief und Struktur kommen aus dem Oberflächenkanal (Detail-Atlas); Kettenhemd und Schuppen behalten ihre
  // UV-Texturen zusätzlich
  const matte = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.84, metalness: 0 });
  const metal = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.38, metalness: 0.55, bumpMap: t.chain, bumpScale: 1.6 });
  const glow = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: true });
  addGlintDimming(glow);
  const scales = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.05, map: t.scales, bumpMap: t.scales, bumpScale: 0.7 });
  // map dunkelt ab → Farbe leicht anheben: Map-Werte liegen ~0.25..0.95
  scales.color.setScalar(1.12);
  let rimU: { value: THREE.Color }[];
  if (simple) {
    rimU = [0, 1, 2].map((i) => rim?.[i] ?? { value: new THREE.Color(0, 0, 0) });
    addSurfaceShadingSimple(matte, 0, rimU[0]);
    addSurfaceShadingSimple(metal, 1, rimU[1]);
    addSurfaceShadingSimple(scales, 2, rimU[2]);
  } else {
    rimU = [
      addSurfaceShading(matte, 0, rim?.[0], surfaceOn),
      addSurfaceShading(metal, 1, rim?.[1], surfaceOn),
      addSurfaceShading(scales, 2, rim?.[2], surfaceOn),
    ];
  }
  matte.name = 'char-matte';
  metal.name = 'char-metal';
  glow.name = 'char-glow';
  scales.name = 'char-scales';
  return { list: [matte, metal, glow, scales], matte, metal, glow, scales, rim: rimU, surfaceOn };
}

/** Materialsätze einer Figur: fein, vereinfacht und für Requisiten (fein/grob), mit gemeinsamen Randlicht-Uniforms */
export interface OwnCharacterMaterials {
  fine: CharacterMaterials;
  simple: CharacterMaterials;
  propFine: CharacterMaterials;
  propCoarse: CharacterMaterials;
  rim: { value: THREE.Color }[];
}

/** Neue Sätze mit eigenen Randlicht-Uniforms (hervorgehobene Figur) */
export function createOwnCharacterMaterials(): OwnCharacterMaterials {
  const fine = createCharacterMaterials(undefined, { value: 1 });
  const rim = fine.rim;
  return {
    fine,
    simple: createCharacterMaterials(rim, { value: 0 }, true),
    propFine: createCharacterMaterials(rim, { value: 1 }),
    propCoarse: createCharacterMaterials(rim, { value: 0 }),
    rim,
  };
}

let shared: OwnCharacterMaterials | null = null;

/**
 * Gemeinsame Sätze aller nicht hervorgehobenen Figuren (Randlicht aus). Nie freigeben – sie leben so lange wie die
 * Seite (wenige Materialien, Programme ohnehin zwischengespeichert).
 */
export function sharedCharacterMaterials(): OwnCharacterMaterials {
  return (shared ??= createOwnCharacterMaterials());
}
