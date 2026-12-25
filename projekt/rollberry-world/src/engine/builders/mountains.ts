import * as THREE from 'three';
import { clamp, lerp, mulberry32, smoothstep } from '../../core/math';
import { SimplexNoise } from '../../core/noise';
import type { RegionDef } from '../../data/types';
import { natureUniforms } from '../nature/uniforms';

/**
 * Gebirge um das Tal: zwei hintereinanderliegende Ketten mit Graten, Tälern und Schnee, nahtlos an den Rand des
 * Geländes angesetzt. Gefaltetes, verzerrtes Rauschen gibt die Grate vor; auf einem Höhenraster rutschen zu steile Hänge nach
 * und fließendes Wasser gräbt Rinnen. Das Netz tastet das Raster grob ab, die Normalen liest der Shader je Bildpunkt. Wald, Matten, Fels und Schnee mischt der Shader nach Höhe, Steilheit
 * und Rauschen; die Ferne verblasst mit eigener Luftperspektive (langsamer als der Nebel im Tal, aber an ihn
 * gekoppelt – bei Nebelwetter verschwinden die Berge).
 */

export interface MountainShape {
  /** Höhe an einer Stelle außerhalb des Geländes */
  height(x: number, z: number): number;
}

/** Talöffnung (Fluss verlässt die Karte): Richtung und Lage */
interface Gap {
  x: number;
  z: number;
  dx: number;
  dz: number;
}

/** gefaltetes Rauschen: scharfe Grate, sanfte Mulden (0..1) */
function ridged(n: SimplexNoise, x: number, z: number, oct: number): number {
  let sum = 0, amp = 0.55, w = 1, f = 1;
  for (let o = 0; o < oct; o++) {
    let r = 1 - Math.abs(n.noise2(x * f + o * 17.3, z * f - o * 9.1));
    r *= r;
    sum += r * amp * w;
    w = clamp(r * 1.6, 0, 1);
    f *= 2.07;
    amp *= 0.5;
  }
  return sum;
}

export function mountainShape(region: RegionDef, edgeHeight: (x: number, z: number) => number, castle: { x: number; z: number } | null, scale = 1): MountainShape {
  const n = new SimplexNoise(5150);
  const half = region.terrain.size / 2;
  const gaps: Gap[] = [];
  const pts = region.terrain.river.points;
  for (const [x, z] of [pts[0], pts[pts.length - 1]]) {
    const m = Math.max(Math.abs(x), Math.abs(z)) || 1;
    if (m < half * 0.9) continue;
    const ax = Math.abs(x) > Math.abs(z);
    gaps.push({ x, z, dx: ax ? Math.sign(x) : 0, dz: ax ? 0 : Math.sign(z) });
  }
  return {
    height(x, z) {
      const q = Math.max(Math.abs(x), Math.abs(z));
      const s = q - half;
      // Punkt auf dem Geländerand: dort muss die Höhe übereinstimmen
      const k = half / Math.max(q, 1e-3);
      const h0 = edgeHeight(clamp(x * k, -half, half), clamp(z * k, -half, half));
      if (s <= 0) return h0;
      const wx = x + 40 * n.noise2(x * 0.0042 + 3, z * 0.0042), wz = z + 40 * n.noise2(x * 0.0042, z * 0.0042 - 7);
      const big = 0.5 + 0.5 * n.noise2(x * 0.0021 + 40, z * 0.0021);
      const front = smoothstep(-10, 170, s) * (1 - 0.45 * smoothstep(190, 290, s));
      const back = smoothstep(170, 350, s);
      const r1 = front > 0 ? ridged(n, wx * 0.0034, wz * 0.0034, 5) : 0;
      const r2 = back > 0 ? ridged(n, wx * 0.0021 + 31, wz * 0.0021 - 12, 5) : 0;
      const r = Math.max(r1, r2);
      let h = 20 + front * (22 + 118 * r1 * (0.55 + 0.7 * big)) + back * (30 + 185 * r2 * (0.65 + 0.7 * big));
      // Taleinschnitte: Fluss, dahinter gestaffelte Talschultern
      for (const g of gaps) {
        const along = (x - g.x) * g.dx + (z - g.z) * g.dz;
        const side = Math.abs((x - g.x) * g.dz - (z - g.z) * g.dx);
        if (along < -40) continue;
        const bend = 34 * Math.sin(along * 0.012) * smoothstep(0, 160, along);
        const w = 30 + Math.max(0, along) * 0.1;
        const cut = 1 - smoothstep(w * 0.4, w * 5.2, Math.abs(side - bend));
        h = lerp(h, 8 + Math.max(0, along) * 0.16 + 26 * r, cut * (1 - 0.75 * smoothstep(210, 360, along)));
      }
      // vor der Burg bleibt der Blick frei
      if (castle) {
        const d = Math.hypot(x - castle.x, z - castle.z);
        h = lerp(h, Math.min(h, 34 + 18 * r), 1 - smoothstep(150, 300, d));
      }
      const join = smoothstep(0, 46, s);
      return lerp(h0 + s * 0.12, h * scale, join);
    },
  };
}

const SECTORS = 12;
/** Kantenlänge des Höhenrasters (Zellen) */
const GRID = 320;
/** steilster haltbarer Hang (Höhe je Meter) */
const TALUS = 1.18;

export interface MountainField {
  /** halbe Kantenlänge des Rasters (m) */
  readonly half: number;
  readonly n: number;
  readonly h: Float32Array;
  heightAt(x: number, z: number): number;
}

/**
 * Höhenraster über das ganze Umland: Form aus `shape`, dann Hangrutsch (begrenzt die Steilheit) und Regentropfen, die
 * bergab laufen, abtragen und in Mulden ablagern. Am Geländerand (`free` = 0) bleibt die Höhe unverändert.
 */
export function erodedField(shape: MountainShape, half: number, reach: number, seed = 77): MountainField {
  const n = GRID, cell = (reach * 2) / (n - 1);
  const h = new Float32Array(n * n), free = new Float32Array(n * n);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const x = -reach + i * cell, z = -reach + j * cell;
      h[j * n + i] = shape.height(x, z);
      free[j * n + i] = smoothstep(cell, 50, Math.max(Math.abs(x), Math.abs(z)) - half);
    }
  }
  // Hangrutsch: überschüssiges Material wandert zum tiefsten Nachbarn
  const NB = [1, -1, n, -n, n + 1, n - 1, -n + 1, -n - 1];
  const DN = [1, 1, 1, 1, Math.SQRT2, Math.SQRT2, Math.SQRT2, Math.SQRT2].map((d) => d * cell * TALUS);
  const slide = (times: number) => {
    for (let t = 0; t < times; t++) {
      for (let j = 1; j < n - 1; j++) {
        for (let i = 1; i < n - 1; i++) {
          const k = j * n + i;
          if (free[k] <= 0) continue;
          let over = 0, to = -1;
          for (let q = 0; q < 8; q++) {
            const o = h[k] - h[k + NB[q]] - DN[q];
            if (o > over) {
              over = o;
              to = k + NB[q];
            }
          }
          if (to >= 0) {
            const m = over * 0.5 * free[k];
            h[k] -= m;
            h[to] += m * free[to];
          }
        }
      }
    }
  };
  slide(26);
  // Wasser: Tropfen mit Trägheit (Rasterkoordinaten)
  const rnd = mulberry32(seed);
  const drops = 42000, life = 44;
  for (let d = 0; d < drops; d++) {
    let x = 2 + rnd() * (n - 5), y = 2 + rnd() * (n - 5);
    let dx = 0, dy = 0, speed = 1, water = 1, load = 0;
    for (let l = 0; l < life; l++) {
      const i = Math.floor(x), j = Math.floor(y), k = j * n + i;
      const u = x - i, v = y - j;
      const a = h[k], b = h[k + 1], c = h[k + n], e = h[k + n + 1];
      const gx = (b - a) * (1 - v) + (e - c) * v, gy = (c - a) * (1 - u) + (e - b) * u;
      const h0 = a * (1 - u) * (1 - v) + b * u * (1 - v) + c * (1 - u) * v + e * u * v;
      dx = dx * 0.18 - gx * 0.82;
      dy = dy * 0.18 - gy * 0.82;
      const len = Math.hypot(dx, dy);
      if (len < 1e-5) break;
      dx /= len;
      dy /= len;
      const x1 = x + dx, y1 = y + dy;
      if (x1 < 2 || y1 < 2 || x1 > n - 4 || y1 > n - 4) break;
      const i1 = Math.floor(x1), j1 = Math.floor(y1), k1 = j1 * n + i1, u1 = x1 - i1, v1 = y1 - j1;
      const h1 = h[k1] * (1 - u1) * (1 - v1) + h[k1 + 1] * u1 * (1 - v1) + h[k1 + n] * (1 - u1) * v1 + h[k1 + n + 1] * u1 * v1;
      const dh = h1 - h0;
      const cap = Math.max(-dh, 0.05) * speed * water * 1.9;
      const f = free[k];
      let m: number;
      if (load > cap || dh > 0) m = dh > 0 ? Math.min(dh, load) : (load - cap) * 0.25;
      else m = -Math.min((cap - load) * 0.28, -dh * 0.8);
      load -= m;
      m *= f;
      h[k] += m * (1 - u) * (1 - v);
      h[k + 1] += m * u * (1 - v);
      h[k + n] += m * (1 - u) * v;
      h[k + n + 1] += m * u * v;
      speed = Math.min(4, Math.sqrt(Math.max(0.05, speed * speed - dh * 0.5)));
      water *= 0.975;
      x = x1;
      y = y1;
    }
  }
  slide(4);
  const heightAt = (x: number, z: number) => {
    const fx = clamp((x + reach) / cell, 0, n - 1.001), fz = clamp((z + reach) / cell, 0, n - 1.001);
    const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, k = j * n + i;
    return (h[k] * (1 - u) + h[k + 1] * u) * (1 - v) + (h[k + n] * (1 - u) + h[k + n + 1] * u) * v;
  };
  return { half: reach, n, h, heightAt };
}

/** Relieftextur: RG = Normale (x, z), B = Wölbung (dunkle Rinnen, helle Grate) */
function reliefTexture(f: MountainField): THREE.DataTexture {
  const { n, h } = f, cell = (f.half * 2) / (n - 1);
  const d = new Uint8Array(n * n * 4);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const at = (a: number, b: number) => h[clamp(b, 0, n - 1) * n + clamp(a, 0, n - 1)];
      const nx = at(i - 1, j) - at(i + 1, j), nz = at(i, j - 1) - at(i, j + 1);
      const l = Math.hypot(nx, 2 * cell, nz), k = (j * n + i) * 4;
      const mean = (at(i - 2, j) + at(i + 2, j) + at(i, j - 2) + at(i, j + 2)) / 4;
      d[k] = (nx / l) * 127.5 + 127.5;
      d[k + 1] = (nz / l) * 127.5 + 127.5;
      d[k + 2] = clamp(0.5 + (at(i, j) - mean) * 0.055, 0, 1) * 255;
      d[k + 3] = 255;
    }
  }
  const t = new THREE.DataTexture(d, n, n, THREE.RGBAFormat);
  t.name = 'backdrop.relief';
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

/** Ring aus `SECTORS` Netzen (einzeln ausblendbar), Reihen vom Geländerand nach außen */
export function buildMountains(region: RegionDef, edgeHeight: (x: number, z: number) => number, castle: { x: number; z: number } | null, scale = 1): THREE.Group {
  const shape = mountainShape(region, edgeHeight, castle, scale);
  const half = region.terrain.size / 2;
  const group = new THREE.Group();
  group.name = 'backdrop.mountains';
  const reach = half * 1.12 + 405;
  const field = erodedField(shape, half, reach);
  const mat = mountainMaterial({ relief: { map: reliefTexture(field), half: reach } });
  const cols = 34;
  // Abstand der Reihen vom Rand (m): vorn dicht, hinten weiter
  const rows: number[] = [-1.5, 3];
  for (let s = 3, d = 6; s < 392; ) {
    s += d;
    d = Math.min(12, d * 1.07);
    rows.push(s);
  }
  const e = 4;
  const N = new THREE.Vector3();
  for (let q = 0; q < SECTORS; q++) {
    const pos: number[] = [], nor: number[] = [], idx: number[] = [];
    for (let i = 0; i <= cols; i++) {
      const th = ((q + i / cols) / SECTORS) * Math.PI * 2;
      const sx = Math.sin(th), cz = Math.cos(th);
      const m = Math.max(Math.abs(sx), Math.abs(cz));
      for (const s of rows) {
        // außen runder als am quadratischen Geländerand
        const r = lerp((half + s) / m, half * 1.12 + s, smoothstep(30, 300, s) * 0.8);
        const x = sx * r, z = cz * r;
        // am Rand exakt die Geländehöhe, außen das Raster
        const y = lerp(shape.height(x, z), field.heightAt(x, z), smoothstep(0, 12, s));
        pos.push(x, s < 0 ? y - 0.4 : y, z);
        const hx = field.heightAt(x + e, z) - field.heightAt(x - e, z), hz = field.heightAt(x, z + e) - field.heightAt(x, z - e);
        N.set(-hx, 2 * e, -hz).normalize();
        nor.push(N.x, N.y, N.z);
      }
    }
    const R = rows.length;
    for (let i = 0; i < cols; i++) {
      for (let j = 0; j < R - 1; j++) {
        const a = i * R + j, b = a + 1, c = a + R, d = c + 1;
        idx.push(a, b, c, c, b, d);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setIndex(idx);
    g.computeBoundingSphere();
    const mesh = new THREE.Mesh(g, mat);
    mesh.name = `backdrop.mountains.${q}`;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.matrixAutoUpdate = false;
    group.add(mesh);
  }
  return group;
}

/**
 * Felsmaterial der Fernkulisse: Lambert-Beleuchtung, Farbe aus Höhe, Steilheit und Rauschen. Mit `relief` kommen
 * Normale und Wölbung je Bildpunkt aus dem Höhenraster.
 */
export function mountainMaterial(opts: { snow?: number; forest?: number; relief?: { map: THREE.Texture; half: number } } = {}): THREE.MeshLambertMaterial {
  const m = new THREE.MeshLambertMaterial({ name: 'backdrop.mountain' });
  const snow = opts.snow ?? 158, forest = opts.forest ?? 96;
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uMtnSun = natureUniforms.uSunDir;
    if (opts.relief) {
      sh.uniforms.tRelief = { value: opts.relief.map };
      sh.uniforms.uReliefHalf = { value: opts.relief.half };
    }
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vMtnPos;\nvarying vec3 vMtnNor;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvMtnPos = (modelMatrix * vec4(position, 1.0)).xyz;\nvMtnNor = normalize(mat3(modelMatrix) * normal);');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vMtnPos;
        varying vec3 vMtnNor;
        uniform vec3 uMtnSun;
        ${opts.relief ? 'uniform sampler2D tRelief;\nuniform float uReliefHalf;' : ''}
        vec3 mtnN;
        float mtnHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
        float mtnNoise(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(mix(mtnHash(i), mtnHash(i + vec2(1.0, 0.0)), u.x), mix(mtnHash(i + vec2(0.0, 1.0)), mtnHash(i + vec2(1.0, 1.0)), u.x), u.y);
        }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          vec3 p = vMtnPos;
          float curve = 0.0;
          mtnN = normalize(vMtnNor);
          ${opts.relief ? `vec3 rt = texture2D(tRelief, p.xz / (uReliefHalf * 2.0) + 0.5).rgb;
          mtnN.xz = rt.rg * 2.0 - 1.0;
          mtnN.y = sqrt(max(1.0 - dot(mtnN.xz, mtnN.xz), 0.02));
          mtnN = normalize(mtnN);
          curve = rt.b * 2.0 - 1.0;` : ''}
          float steep = 1.0 - mtnN.y;
          float n1 = mtnNoise(p.xz * 0.028);
          float n2 = mtnNoise(p.xz * 0.11 + 7.0);
          float n3 = mtnNoise(p.xz * 0.42 + p.y * 0.3);
          float n = n1 * 0.5 + n2 * 0.32 + n3 * 0.18;
          // Fels: geneigte Schichten, Schattenbänder
          float strata = mtnNoise(vec2(p.y * 0.16 + n1 * 3.0 + (p.x + p.z) * 0.012, (p.x - p.z) * 0.02));
          vec3 rock = mix(vec3(0.09, 0.082, 0.08), vec3(0.235, 0.215, 0.195), strata * 0.65 + n2 * 0.35);
          rock *= 0.8 + 0.4 * n3;
          vec3 meadow = mix(vec3(0.075, 0.125, 0.032), vec3(0.17, 0.2, 0.065), n2);
          // Wald: dunkle Kronen mit hellen Spitzen
          float crowns = smoothstep(0.25, 0.8, mtnNoise(p.xz * 0.34 + vec2(p.y * 0.42, 0.0)));
          vec3 wood = mix(vec3(0.014, 0.036, 0.02), vec3(0.05, 0.1, 0.036), crowns * 0.8 + n1 * 0.2);
          float high = p.y + (n - 0.5) * 46.0;
          float woodMask = (1.0 - smoothstep(${(forest * 0.8).toFixed(1)}, ${(forest * 1.2).toFixed(1)}, high)) * (1.0 - smoothstep(0.34, 0.5, steep + (n2 - 0.5) * 0.16)) * smoothstep(0.3, 0.5, n1 * 0.8 + n2 * 0.3);
          float rockMask = smoothstep(0.24, 0.38, steep + (n - 0.5) * 0.26 + smoothstep(${(forest * 0.95).toFixed(1)}, ${(forest * 1.75).toFixed(1)}, high) * 0.24);
          // Relief: Unterschied des Rauschens in Richtung Sonne
          vec2 L = normalize(uMtnSun.xz + 1e-4);
          float rel = (mtnNoise((p.xz + L * 5.0) * 0.07 + p.y * 0.05) - mtnNoise((p.xz - L * 5.0) * 0.07 + p.y * 0.05)) * 0.9
                    + (mtnNoise((p.xz + L * 1.6) * 0.23 + p.y * 0.12) - mtnNoise((p.xz - L * 1.6) * 0.23 + p.y * 0.12)) * 0.6;
          rock *= clamp(1.0 - rel * 0.9, 0.45, 1.7);
          meadow *= clamp(1.0 - rel * 0.25, 0.7, 1.3);
          vec3 c = mix(meadow, rock, rockMask);
          c = mix(c, wood, woodMask);
          float snowMask = smoothstep(${(snow * 0.88).toFixed(1)}, ${(snow * 1.12).toFixed(1)}, high) * (1.0 - smoothstep(0.32, 0.5, steep + (n2 - 0.5) * 0.26 + curve * 0.22));
          c = mix(c, vec3(0.78, 0.83, 0.9) * clamp(1.0 - rel * 0.3, 0.75, 1.15), snowMask);
          c *= clamp(1.0 + curve * 0.75, 0.5, 1.35);
          diffuseColor.rgb = c;
        }`)
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize((viewMatrix * vec4(mtnN, 0.0)).xyz);')
      .replace('#include <fog_fragment>', `
        #ifdef USE_FOG
        {
          // Luftperspektive: exponentiell, an Nebelbeginn und -ende gekoppelt; im Talgrund liegt Dunst
          float span = max(fogFar - fogNear, 1.0);
          // klares Wetter: weite Sicht; Nebel: mindestens so dicht wie über den Vorbergen
          float clear = smoothstep(210.0, 480.0, fogFar);
          float air = 1.0 - exp(-max(vFogDepth - fogNear, 0.0) / (span * mix(0.28, 1.5, clear)));
          float mist = exp(-max(vMtnPos.y - 6.0, 0.0) / 30.0) * 0.4 * smoothstep(fogNear, fogFar * 0.8, vFogDepth);
          gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, clamp(air + mist * (1.0 - air), 0.0, 1.0));
        }
        #endif`);
  };
  m.customProgramCacheKey = () => `backdrop-mountain-${snow}-${forest}-${opts.relief ? 1 : 0}`;
  return m;
}
