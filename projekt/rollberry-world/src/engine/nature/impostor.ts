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
  const nor = geo.getAttribute('normal');
  const col = geo.getAttribute('color');
  const veg = geo.getAttribute('aVeg');
  const uv = tex ? geo.getAttribute('uv') : null;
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
  const hit = new Uint8Array(W * H);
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
    for (let py = minY; py <= maxY; py++) {
      const sy = py + 0.5;
      for (let px = minX; px <= maxX; px++) {
        const sx = px + 0.5;
        // baryzentrisch (beide Umlaufrichtungen: doppelseitig wie das Laub aus der Ferne)
        const w0 = ((bx - sx) * (cy - sy) - (by - sy) * (cx - sx)) / area;
        const w1 = ((cx - sx) * (ay - sy) - (cy - sy) * (ax - sx)) / area;
        const w2 = 1 - w0 - w1;
        if (w0 < 0 || w1 < 0 || w2 < 0) continue;
        const z = w0 * P[2] + w1 * P[5] + w2 * P[8];
        const p = py * W + px;
        if (z <= depth[p]) continue;
        let ti = -1;
        if (tex && uv) {
          const u = uv.getX(ids[0]) * w0 + uv.getX(ids[1]) * w1 + uv.getX(ids[2]) * w2;
          const v = uv.getY(ids[0]) * w0 + uv.getY(ids[1]) * w1 + uv.getY(ids[2]) * w2;
          const N = tex.size;
          ti = Math.max(0, Math.min(N - 1, Math.floor(v * N))) * N + Math.max(0, Math.min(N - 1, Math.floor(u * N)));
          if (tex.a[ti] < 0.5) continue;
        }
        depth[p] = z;
        hit[p] = 1;
        let nx = 0, ny = 0, nz = 0, r = 0, g = 0, b = 0, m = 0;
        const ws = [w0, w1, w2];
        for (let k = 0; k < 3; k++) {
          const i = ids[k], w = ws[k];
          nx += nor.getX(i) * w;
          ny += nor.getY(i) * w;
          nz += nor.getZ(i) * w;
          r += col.getX(i) * w;
          g += col.getY(i) * w;
          b += col.getZ(i) * w;
          m += (veg ? veg.getY(i) : 0) * w;
        }
        if (tex && ti >= 0) {
          r *= tex.rgb[ti * 3];
          g *= tex.rgb[ti * 3 + 1];
          b *= tex.rgb[ti * 3 + 2];
        }
        // Rückseiten aus Sicht der Kamera: Normale zur Kamera drehen (wie doppelseitige Beleuchtung)
        if (nz < 0) nz = -nz * 0.3;
        const l = Math.hypot(nx, ny, nz) || 1;
        sNrm[p * 3] = nx / l;
        sNrm[p * 3 + 1] = ny / l;
        sNrm[p * 3 + 2] = nz / l;
        sRgb[p * 3] = r;
        sRgb[p * 3 + 1] = g;
        sRgb[p * 3 + 2] = b;
        sMask[p] = m;
      }
    }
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
          if (!hit[p]) continue;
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
  for (let s = 0; s < steps; s++) {
    const next = filled.slice();
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const o = y * w + x;
        if (filled[o]) continue;
        let c = 0;
        const acc = [0, 0, 0, 0, 0, 0, 0];
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const xx = x + dx, yy = y + dy;
          if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
          const q = yy * w + xx;
          if (!filled[q]) continue;
          c++;
          for (let k = 0; k < 3; k++) {
            acc[k] += rgb[q * 3 + k];
            acc[3 + k] += nrm[q * 3 + k];
          }
          acc[6] += mask[q];
        }
        if (!c) continue;
        for (let k = 0; k < 3; k++) {
          rgb[o * 3 + k] = acc[k] / c;
          nrm[o * 3 + k] = acc[3 + k] / c;
        }
        mask[o] = acc[6] / c;
        next[o] = 1;
      }
    }
    filled.set(next);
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
