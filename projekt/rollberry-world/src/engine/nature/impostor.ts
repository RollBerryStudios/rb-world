import * as THREE from 'three';
import { natureUniforms } from './uniforms';

/**
 * Baum-Impostoren (PERF2): ferne Bäume als kamerazugewandte, instanzierte Billboards.
 *
 * Die Bilder entstehen beim Aufbau ohne WebGL: ein kleiner Software-Rasterisierer zeichnet jede Baumvariante
 * orthografisch von der Seite (2×2-Überabtastung, Tiefentest) in einen Atlas – Albedo (Vertexfarbe, sRGB) +
 * Deckung und Normale + Tönungsmaske. Der Shader dreht das Quad um die Hochachse zur Kamera, beleuchtet mit der
 * gespeicherten Normale wie das Lambert-Material der Bäume (Sonne/Mond, Hemisphäre, Durchleuchtung, Nebel) und
 * verwirft durchsichtige Pixel per Alpha-Test (keine Transparenz, keine Sortierung, schreibt Tiefe).
 */

export interface ImpostorAtlas {
  albedo: THREE.DataTexture;
  normal: THREE.DataTexture;
  /** Quad je Variante: Position (x seitlich, y hoch, in m wie die Baumgeometrie), UV im Atlas */
  geometries: THREE.BufferGeometry[];
  width: number;
  height: number;
}

const SS = 2;

const toSrgb8 = (v: number) => {
  const c = v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(Math.max(v, 0), 1 / 2.4) - 0.055;
  return Math.max(0, Math.min(255, Math.round(c * 255)));
};

interface Cell {
  /** Albedo linear RGB, Normale xyz, Tönungsmaske, Deckung je Atlas-Pixel der Zelle */
  rgb: Float32Array;
  nrm: Float32Array;
  mask: Float32Array;
  cov: Float32Array;
  /** Weltbereich der Zelle (m) */
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

/** Textur für den Rasterisierer: linearer Farbfaktor und Deckung je Texel (Zeile 0 = unten) */
export interface RasterTexture {
  size: number;
  rgb: Float32Array;
  a: Float32Array;
}

/**
 * Rastert eine Geometrie (Ursprung am Fuß) von +z aus in eine Zelle cw×ch (Atlas-Pixel). Mit `tex` und einem
 * `uv`-Attribut gelten Farbe und Alpha-Test der Textur (Laub-Karten).
 */
export function rasterImpostor(geo: THREE.BufferGeometry, cw: number, ch: number, tex: RasterTexture | null = null): Cell {
  const pos = geo.getAttribute('position');
  const nor = geo.getAttribute('normal').array;
  const col = geo.getAttribute('color').array, cs = geo.getAttribute('color').itemSize;
  const veg = geo.getAttribute('aVeg');
  const uv = tex && geo.getAttribute('uv') ? geo.getAttribute('uv').array : null;
  const index = geo.index;
  if (!geo.boundingBox) geo.computeBoundingBox();
  const bb = geo.boundingBox!;
  const halfW = Math.max(-bb.min.x, bb.max.x) * 1.02 + 0.05;
  const h = (bb.max.y - bb.min.y) * 1.02 + 0.1;
  const W = cw * SS, H = ch * SS;
  // gleicher Maßstab in x und y (unverzerrt), Baum mittig und unten bündig
  const scale = Math.min(W / (2 * halfW), H / h);
  const wx = W / scale, wy = H / scale;
  const x0 = -wx / 2, y0 = bb.min.y - 0.05;
  const depth = new Float32Array(W * H).fill(-Infinity);
  const sRgb = new Float32Array(W * H * 3);
  const sNrm = new Float32Array(W * H * 3);
  const sMask = new Float32Array(W * H);
  // vorderstes Dreieck je Bildpunkt (−1 = leer) mit baryzentrischen Gewichten und Texel
  const front = new Int32Array(W * H).fill(-1), texel = new Int32Array(W * H);
  const b0 = new Float32Array(W * H), b1 = new Float32Array(W * H);
  const n = index ? index.count : pos.count;
  const vi = (k: number) => (index ? index.getX(k) : k);
  const P = [0, 0, 0, 0, 0, 0, 0, 0, 0];
  const ids = [0, 0, 0];
  for (let t = 0; t < n; t += 3) {
    for (let k = 0; k < 3; k++) {
      const i = vi(t + k);
      ids[k] = i;
      P[k * 3] = (pos.getX(i) - x0) * scale;
      P[k * 3 + 1] = H - (pos.getY(i) - y0) * scale; // Bildzeilen von oben
      P[k * 3 + 2] = pos.getZ(i);
    }
    const ax = P[0], ay = P[1], bx = P[3], by = P[4], cx = P[6], cy = P[7];
    const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    if (Math.abs(area) < 1e-9) continue;
    const minX = Math.max(0, Math.floor(Math.min(ax, bx, cx))), maxX = Math.min(W - 1, Math.ceil(Math.max(ax, bx, cx)));
    const minY = Math.max(0, Math.floor(Math.min(ay, by, cy))), maxY = Math.min(H - 1, Math.ceil(Math.max(ay, by, cy)));
    // baryzentrisch, spaltenweise fortgeschrieben (beide Umlaufrichtungen: doppelseitig wie das Laub aus der Ferne)
    const d0 = (by - cy) / area, d1 = (cy - ay) / area, d2 = -d0 - d1;
    const [i0, i1, i2] = ids;
    const u0 = uv ? uv[i0 * 2] : 0, u1 = uv ? uv[i1 * 2] : 0, u2 = uv ? uv[i2 * 2] : 0;
    const v0 = uv ? uv[i0 * 2 + 1] : 0, v1 = uv ? uv[i1 * 2 + 1] : 0, v2 = uv ? uv[i2 * 2 + 1] : 0;
    const z0 = P[2], z1 = P[5], z2 = P[8];
    for (let py = minY; py <= maxY; py++) {
      const sx = minX + 0.5, sy = py + 0.5;
      const a0 = ((bx - sx) * (cy - sy) - (by - sy) * (cx - sx)) / area;
      const a1 = ((cx - sx) * (ay - sy) - (cy - sy) * (ax - sx)) / area;
      const a2 = 1 - a0 - a1;
      // Spaltenbereich, in dem alle drei Gewichte ≥ 0 sind
      let lo = 0, hi = maxX - minX;
      if (d0 > 0) lo = Math.max(lo, -a0 / d0);
      else if (d0 < 0) hi = Math.min(hi, -a0 / d0);
      else if (a0 < 0) continue;
      if (d1 > 0) lo = Math.max(lo, -a1 / d1);
      else if (d1 < 0) hi = Math.min(hi, -a1 / d1);
      else if (a1 < 0) continue;
      if (d2 > 0) lo = Math.max(lo, -a2 / d2);
      else if (d2 < 0) hi = Math.min(hi, -a2 / d2);
      else if (a2 < 0) continue;
      for (let q = Math.ceil(lo - 1e-9); q <= hi; q++) {
        const w0 = a0 + d0 * q, w1 = a1 + d1 * q, w2 = 1 - w0 - w1;
        const z = w0 * z0 + w1 * z1 + w2 * z2;
        const p = py * W + minX + q;
        if (z <= depth[p]) continue;
        let ti = -1;
        if (tex && uv) {
          const u = u0 * w0 + u1 * w1 + u2 * w2, v = v0 * w0 + v1 * w1 + v2 * w2;
          const N = tex.size;
          ti = Math.max(0, Math.min(N - 1, Math.floor(v * N))) * N + Math.max(0, Math.min(N - 1, Math.floor(u * N)));
          if (tex.a[ti] < 0.5) continue;
        }
        // nur merken, was vorn liegt – Farbe und Normale folgen einmal je Bildpunkt
        depth[p] = z;
        front[p] = t;
        b0[p] = w0;
        b1[p] = w1;
        texel[p] = ti;
      }
    }
  }
  for (let p = 0; p < W * H; p++) {
    const t = front[p];
    if (t < 0) continue;
    const i0 = vi(t), i1 = vi(t + 1), i2 = vi(t + 2), w0 = b0[p], w1 = b1[p], w2 = 1 - w0 - w1, ti = texel[p];
    for (let k = 0; k < 3; k++) {
      sNrm[p * 3 + k] = nor[i0 * 3 + k] * w0 + nor[i1 * 3 + k] * w1 + nor[i2 * 3 + k] * w2;
      sRgb[p * 3 + k] = (col[i0 * cs + k] * w0 + col[i1 * cs + k] * w1 + col[i2 * cs + k] * w2) * (tex && ti >= 0 ? tex.rgb[ti * 3 + k] : 1);
    }
    if (veg) sMask[p] = veg.getY(i0) * w0 + veg.getY(i1) * w1 + veg.getY(i2) * w2;
    // Rückseiten aus Sicht der Kamera: Normale zur Kamera drehen (wie doppelseitige Beleuchtung)
    const nx = sNrm[p * 3], ny = sNrm[p * 3 + 1];
    let nz = sNrm[p * 3 + 2];
    if (nz < 0) nz = -nz * 0.3;
    const l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
    sNrm[p * 3] = nx / l;
    sNrm[p * 3 + 1] = ny / l;
    sNrm[p * 3 + 2] = nz / l;
  }
  // Herunterrechnen SS×SS → Zellpixel
  const rgb = new Float32Array(cw * ch * 3);
  const nrm = new Float32Array(cw * ch * 3);
  const mask = new Float32Array(cw * ch);
  const cov = new Float32Array(cw * ch);
  for (let y = 0; y < ch; y++) {
    for (let x = 0; x < cw; x++) {
      let c = 0;
      const o = y * cw + x;
      for (let j = 0; j < SS; j++) {
        for (let i = 0; i < SS; i++) {
          const p = (y * SS + j) * W + x * SS + i;
          if (front[p] < 0) continue;
          c++;
          for (let k = 0; k < 3; k++) {
            rgb[o * 3 + k] += sRgb[p * 3 + k];
            nrm[o * 3 + k] += sNrm[p * 3 + k];
          }
          mask[o] += sMask[p];
        }
      }
      if (c) {
        for (let k = 0; k < 3; k++) rgb[o * 3 + k] /= c;
        const l = Math.hypot(nrm[o * 3], nrm[o * 3 + 1], nrm[o * 3 + 2]) || 1;
        for (let k = 0; k < 3; k++) nrm[o * 3 + k] /= l;
        mask[o] /= c;
      }
      cov[o] = c / (SS * SS);
    }
  }
  dilate(rgb, nrm, mask, cov, cw, ch, 6);
  return { rgb, nrm, mask, cov, x0, x1: x0 + wx, y0, y1: y0 + wy };
}

/** Farben in leere Nachbarpixel fortsetzen (keine dunklen Säume durch Filterung/Mipmaps) */
function dilate(rgb: Float32Array, nrm: Float32Array, mask: Float32Array, cov: Float32Array, w: number, h: number, steps: number): void {
  const filled = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) filled[i] = cov[i] > 0 ? 1 : 0;
  // nur der jeweils neue Saum hat im nächsten Schritt leere Nachbarn
  const NX = [1, -1, 0, 0], NY = [0, 0, 1, -1];
  const acc = new Float64Array(7);
  let rim: number[] = [];
  for (let i = 0; i < w * h; i++) if (filled[i]) rim.push(i);
  for (let s = 0; s < steps && rim.length; s++) {
    const next: number[] = [];
    for (const f of rim) {
      const fx = f % w, fy = (f - fx) / w;
      for (let q = 0; q < 4; q++) {
        const xx = fx + NX[q], yy = fy + NY[q];
        if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
        const o = yy * w + xx;
        if (filled[o]) continue;
        filled[o] = 2; // vorgemerkt, zählt in diesem Schritt noch nicht mit
        next.push(o);
      }
    }
    for (const o of next) {
      const x = o % w, y = (o - x) / w;
      let c = 0;
      acc.fill(0);
      for (let q = 0; q < 4; q++) {
        const xx = x + NX[q], yy = y + NY[q];
        if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
        const u = yy * w + xx;
        if (filled[u] !== 1) continue;
        c++;
        for (let k = 0; k < 3; k++) {
          acc[k] += rgb[u * 3 + k];
          acc[3 + k] += nrm[u * 3 + k];
        }
        acc[6] += mask[u];
      }
      for (let k = 0; k < 3; k++) {
        rgb[o * 3 + k] = acc[k] / c;
        nrm[o * 3 + k] = acc[3 + k] / c;
      }
      mask[o] = acc[6] / c;
    }
    for (const o of next) filled[o] = 1;
    rim = next;
  }
}

/** Atlas aus mehreren Baumgeometrien (Zellen cw×ch, `cols` Spalten) */
export function buildImpostorAtlas(geos: THREE.BufferGeometry[], cw = 96, ch = 192, cols = 4, tex: RasterTexture | null = null): ImpostorAtlas {
  const rows = Math.ceil(geos.length / cols);
  const AW = cw * cols, AH = ch * rows;
  const alb = new Uint8Array(AW * AH * 4);
  const nrm = new Uint8Array(AW * AH * 4);
  const geometries: THREE.BufferGeometry[] = [];
  geos.forEach((g, gi) => {
    const cell = rasterImpostor(g, cw, ch, tex);
    const cx = (gi % cols) * cw, cy = Math.floor(gi / cols) * ch;
    for (let y = 0; y < ch; y++) {
      for (let x = 0; x < cw; x++) {
        const o = y * cw + x;
        // Texturzeile 0 = unten (flipY aus): Bildzeile y (oben) → Atlaszeile von unten gezählt
        const ay = AH - 1 - (cy + y);
        const p = (ay * AW + cx + x) * 4;
        alb[p] = toSrgb8(cell.rgb[o * 3]);
        alb[p + 1] = toSrgb8(cell.rgb[o * 3 + 1]);
        alb[p + 2] = toSrgb8(cell.rgb[o * 3 + 2]);
        alb[p + 3] = Math.round(cell.cov[o] * 255);
        nrm[p] = Math.round((cell.nrm[o * 3] * 0.5 + 0.5) * 255);
        nrm[p + 1] = Math.round((cell.nrm[o * 3 + 1] * 0.5 + 0.5) * 255);
        nrm[p + 2] = Math.round((cell.nrm[o * 3 + 2] * 0.5 + 0.5) * 255);
        nrm[p + 3] = Math.round(cell.mask[o] * 255);
      }
    }
    // Quad: unten links, unten rechts, oben links, oben rechts
    const u0 = cx / AW, u1 = (cx + cw) / AW;
    const v1 = 1 - cy / AH, v0 = 1 - (cy + ch) / AH;
    const q = new THREE.BufferGeometry();
    q.setAttribute('position', new THREE.Float32BufferAttribute([cell.x0, cell.y0, 0, cell.x1, cell.y0, 0, cell.x0, cell.y1, 0, cell.x1, cell.y1, 0], 3));
    q.setAttribute('uv', new THREE.Float32BufferAttribute([u0, v0, u1, v0, u0, v1, u1, v1], 2));
    q.setIndex([0, 1, 2, 2, 1, 3]);
    q.computeBoundingBox();
    // Hüllkugel wie der Baum (das Quad dreht sich um die Hochachse)
    const r = Math.max(Math.abs(cell.x0), Math.abs(cell.x1));
    const cyw = (cell.y0 + cell.y1) / 2;
    q.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, cyw, 0), Math.hypot(r, (cell.y1 - cell.y0) / 2));
    geometries.push(q);
  });
  const mk = (data: Uint8Array, srgb: boolean) => {
    const t = new THREE.DataTexture(data, AW, AH, THREE.RGBAFormat);
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.needsUpdate = true;
    return t;
  };
  return { albedo: mk(alb, true), normal: mk(nrm, false), geometries, width: AW, height: AH };
}

/**
 * Impostor-Material (ShaderMaterial, instanziert): zylindrisches Billboard, Alpha-Test, Lambert-Beleuchtung
 * aus `natureUniforms` (gleiche Lichtwerte wie three.js), Instanz-Tönung `aTint` über die Maske, Nebel.
 */
export function createImpostorMaterial(atlas: ImpostorAtlas, translucency = 0.3): THREE.ShaderMaterial {
  const U = natureUniforms;
  return new THREE.ShaderMaterial({
    name: 'TreeImpostor',
    fog: true,
    uniforms: {
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
      uAlbedo: { value: atlas.albedo },
      uNormalMap: { value: atlas.normal },
      uSunDir: U.uSunDir,
      uSunColor: U.uSunColor,
      uHemiSky: U.uHemiSky,
      uHemiGround: U.uHemiGround,
    },
    vertexShader: /* glsl */ `
      attribute vec3 aTint;
      varying vec2 vUv;
      varying vec3 vTint;
      varying vec3 vRight;
      varying vec3 vToCam;
      #include <common>
      #include <fog_pars_vertex>
      void main() {
        vUv = uv;
        vTint = aTint;
        #ifdef USE_INSTANCING
          mat4 m = modelMatrix * instanceMatrix;
        #else
          mat4 m = modelMatrix;
        #endif
        vec3 base = m[3].xyz;
        float sx = length(m[0].xyz);
        float sy = length(m[1].xyz);
        vec3 toCam = cameraPosition - base;
        toCam.y = 0.0;
        toCam = normalize(toCam + vec3(1e-4, 0.0, 0.0));
        vec3 right = vec3(toCam.z, 0.0, -toCam.x);
        vRight = right;
        vToCam = toCam;
        vec3 wp = base + right * (position.x * sx) + vec3(0.0, position.y * sy, 0.0);
        vec4 mvPosition = viewMatrix * vec4(wp, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uAlbedo;
      uniform sampler2D uNormalMap;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform vec3 uHemiSky;
      uniform vec3 uHemiGround;
      varying vec2 vUv;
      varying vec3 vTint;
      varying vec3 vRight;
      varying vec3 vToCam;
      #include <common>
      #include <fog_pars_fragment>
      void main() {
        vec4 a = texture2D(uAlbedo, vUv);
        if (a.a < 0.42) discard;
        vec4 nt = texture2D(uNormalMap, vUv);
        vec3 nc = nt.xyz * 2.0 - 1.0;
        vec3 N = normalize(vRight * nc.x + vec3(0.0, nc.y, 0.0) + vToCam * nc.z);
        vec3 albedo = a.rgb * mix(vec3(1.0), vTint, nt.a);
        float ndl = dot(N, uSunDir);
        vec3 irr = uSunColor * (max(ndl, 0.0) + max(-ndl, 0.0) * ${translucency.toFixed(3)})
                 + mix(uHemiGround, uHemiSky, 0.5 * N.y + 0.5);
        gl_FragColor = vec4(albedo * irr * RECIPROCAL_PI, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }
    `,
  });
}
