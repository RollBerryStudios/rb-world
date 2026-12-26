import * as THREE from 'three';
import type { RegionDef, Vec2 } from '../../data/types';
import type { Heightfield } from '../../world/heightfield';
import { StaticBatch, type StaticLod } from '../builders/staticlod';
import { rng } from './random';

/**
 * Lebensräume der Fauna, abgeleitet aus den Regionsdaten (Felder, Wiesen, Blumen, Fluss, Zäune, Orte)
 * und optional aus einer Höhenabtastung der Siedlung (Dachfirste, Mauerkronen) per GPU.
 */

export interface Perch {
  x: number;
  y: number;
  z: number;
  /** Blickrichtung (Bogenmaß um Y) entlang First/Zaun */
  yaw: number;
}

export interface Zone {
  id: string;
  x: number;
  z: number;
  r: number;
  perches: Perch[];
  /** Bodenstellen zum Picken (Felder, Platz) */
  ground: Perch[];
}

export interface HeightProbe {
  minX: number;
  minZ: number;
  size: number;
  res: number;
  /** Weltschhöhe je Zelle (NaN = nichts gebaut) */
  h: Float32Array;
}

export interface Habitat {
  zones: { village: Zone; farm: Zone; fields: Zone; ruin: Zone; mill: Zone };
  /** Blumen-/Wiesenpunkte (Schmetterlinge) */
  flowers: THREE.Vector3[];
  /** Ufer- und Wasserpunkte (Libellen, Fische, Regenringe) */
  river: { x: number; z: number; w: number }[];
  waterLevel: number;
  /** Waldränder, Lichtung, Wiesen (Glühwürmchen) */
  glow: THREE.Vector3[];
  /** Laternen (Motten) – vom Spiel aus den Lichtankern gesetzt */
  lanterns: THREE.Vector3[];
  /** Hühner-Gehege (Gegacker) */
  chickens: Vec2[];
  /** Höhenkarte des Dorfes (Regen unter Dächern ausblenden) */
  villageProbe: HeightProbe | null;
}

function locPos(region: RegionDef, id: string, fallback: Vec2): Vec2 {
  return region.locations.find((l) => l.id === id)?.pos ?? fallback;
}
function locR(region: RegionDef, id: string, fallback: number): number {
  return region.locations.find((l) => l.id === id)?.radius ?? fallback;
}

function polyCentroid(p: Vec2[]): Vec2 {
  let x = 0, z = 0;
  for (const q of p) {
    x += q[0];
    z += q[1];
  }
  return [x / p.length, z / p.length];
}

function inPoly(x: number, z: number, p: Vec2[]): boolean {
  let inside = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const [xi, zi] = p[i], [xj, zj] = p[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

/** Zaun-/Mauerpfosten wie im Requisiten-Builder (Pfosten alle 2,0 bzw. 2,4 m, Oberkante ≈ +1,05 m) */
function linePerches(region: RegionDef, hf: Heightfield): Perch[] {
  const out: Perch[] = [];
  for (const p of region.props) {
    if ((p.type !== 'fence' && p.type !== 'stone_wall') || !p.points || p.points.length < 2) continue;
    let total = 0;
    for (let i = 0; i + 1 < p.points.length; i++) total += Math.hypot(p.points[i + 1][0] - p.points[i][0], p.points[i + 1][1] - p.points[i][1]);
    const rail = p.type === 'fence' && total > 45;
    const spacing = p.type === 'stone_wall' ? 1.6 : rail ? 2.4 : 2.0;
    const top = p.type === 'stone_wall' ? 1.12 * (p.scale ?? 1) : rail ? 1.1 : 1.05;
    for (let i = 0; i + 1 < p.points.length; i++) {
      const [ax, az] = p.points[i];
      const [bx, bz] = p.points[i + 1];
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 0.05) continue;
      const n = Math.max(1, Math.round(len / spacing));
      const yaw = Math.atan2(bx - ax, bz - az);
      for (let j = 0; j <= n; j++) {
        const t = j / n;
        const x = ax + (bx - ax) * t, z = az + (bz - az) * t;
        out.push({ x, z, y: hf.heightAt(x, z) + top + 0.02, yaw });
      }
    }
  }
  return out;
}

function groundSpots(hf: Heightfield, cx: number, cz: number, r: number, accept: (x: number, z: number) => boolean, n: number, seed: number): Perch[] {
  const rnd = rng(seed);
  const out: Perch[] = [];
  for (let k = 0; k < n * 8 && out.length < n; k++) {
    const a = rnd() * Math.PI * 2, d = Math.sqrt(rnd()) * r;
    const x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d;
    if (!accept(x, z) || hf.waterDepthAt(x, z) > 0.01) continue;
    out.push({ x, z, y: hf.heightAt(x, z), yaw: rnd() * Math.PI * 2 });
  }
  return out;
}

export function buildHabitat(region: RegionDef, hf: Heightfield): Habitat {
  const t = region.terrain;
  const fences = linePerches(region, hf);
  const near = (x: number, z: number, r: number) => fences.filter((p) => Math.hypot(p.x - x, p.z - z) < r);

  const vp = locPos(region, 'loc.village', [0, -5]);
  const vr = locR(region, 'loc.village', 55);
  const fp = locPos(region, 'loc.farm', [-104, 102]);
  const fr = locR(region, 'loc.farm', 28);
  const rp = locPos(region, 'loc.ruin', [128, -129]);
  const mp = locPos(region, 'loc.mill', [29, -40]);
  const fieldsC = locPos(region, 'loc.fields', [-30, 70]);

  const isField = (x: number, z: number) => !!hf.inField(x, z);
  const isOpen = (x: number, z: number) => {
    const g = hf.groundAt(x, z);
    return g === 'cobble' || g === 'road' || g === 'path' || g === 'grass' || g === 'meadow';
  };
  const zones: Habitat['zones'] = {
    village: { id: 'village', x: vp[0], z: vp[1], r: vr, perches: near(vp[0], vp[1], vr), ground: groundSpots(hf, vp[0], vp[1] + 4, 26, isOpen, 40, 11) },
    farm: { id: 'farm', x: fp[0], z: fp[1], r: fr + 20, perches: near(fp[0], fp[1], fr + 25), ground: groundSpots(hf, fp[0], fp[1], fr + 20, (x, z) => isField(x, z) || isOpen(x, z), 40, 12) },
    fields: { id: 'fields', x: fieldsC[0], z: fieldsC[1], r: 40, perches: near(fieldsC[0], fieldsC[1], 45), ground: groundSpots(hf, fieldsC[0], fieldsC[1], 40, isField, 50, 13) },
    ruin: { id: 'ruin', x: rp[0], z: rp[1], r: 22, perches: [], ground: groundSpots(hf, rp[0], rp[1], 16, () => true, 20, 14) },
    mill: { id: 'mill', x: mp[0], z: mp[1], r: 20, perches: near(mp[0], mp[1], 25), ground: groundSpots(hf, mp[0], mp[1], 18, isOpen, 16, 15) },
  };

  // Blumen: Blumenbeete, Kräuter-/Gemüsefelder, Wiesenpunkte, Lichtung
  const flowers: THREE.Vector3[] = [];
  for (const p of region.props) if (p.type === 'flower_bed' || p.type === 'beehive' || p.type === 'apple_tree') flowers.push(new THREE.Vector3(p.pos[0], hf.heightAt(p.pos[0], p.pos[1]), p.pos[1]));
  for (const f of t.fields) if (f.crop === 'herbs' || f.crop === 'vegetables' || f.crop === 'pasture') {
    const c = polyCentroid(f.polygon);
    flowers.push(new THREE.Vector3(c[0], hf.heightAt(c[0], c[1]), c[1]));
  }
  {
    const rnd = rng(77);
    const ext = t.playExtent;
    for (let k = 0; k < 3000 && flowers.length < 140; k++) {
      const x = (rnd() * 2 - 1) * ext, z = (rnd() * 2 - 1) * ext;
      if (hf.groundAt(x, z) !== 'meadow' || hf.waterDepthAt(x, z) > 0) continue;
      flowers.push(new THREE.Vector3(x, hf.heightAt(x, z), z));
    }
  }

  // Fluss: Mittellinie alle ~5 m
  const river: Habitat['river'] = [];
  const rpts = t.river.points;
  for (let i = 0; i + 1 < rpts.length; i++) {
    const [ax, az] = rpts[i], [bx, bz] = rpts[i + 1];
    const len = Math.hypot(bx - ax, bz - az);
    const n = Math.max(1, Math.round(len / 5));
    for (let j = 0; j < n; j++) river.push({ x: ax + ((bx - ax) * j) / n, z: az + ((bz - az) * j) / n, w: t.river.width });
  }

  // Glühwürmchen: Waldränder (Punkte am Polygonrand), Lichtungen, Flussufer
  const glow: THREE.Vector3[] = [];
  for (const f of t.forests) {
    const p = f.polygon;
    for (let i = 0; i < p.length; i++) {
      const [ax, az] = p[i], [bx, bz] = p[(i + 1) % p.length];
      const len = Math.hypot(bx - ax, bz - az);
      const n = Math.max(1, Math.round(len / 14));
      for (let j = 0; j < n; j++) {
        const x = ax + ((bx - ax) * j) / n, z = az + ((bz - az) * j) / n;
        if (hf.waterDepthAt(x, z) > 0) continue;
        glow.push(new THREE.Vector3(x, hf.heightAt(x, z), z));
      }
    }
  }
  for (const c of t.clearings) glow.push(new THREE.Vector3(c.pos[0], hf.heightAt(c.pos[0], c.pos[1]), c.pos[1]));
  for (let i = 0; i < river.length; i += 3) {
    const r = river[i];
    const side = i % 2 ? 1 : -1;
    const x = r.x + side * (r.w * 0.5 + 3), z = r.z;
    glow.push(new THREE.Vector3(x, hf.heightAt(x, z), z));
  }

  const chickens: Vec2[] = [];
  for (const h of region.herds ?? []) if (h.kind === 'chicken') chickens.push(polyCentroid(h.area));

  return { zones, flowers, river, waterLevel: t.waterLevel, glow, lanterns: [], chickens, villageProbe: null };
}

// ───────────────────────────── Höhenabtastung per GPU ─────────────────────────────

const PROBE_RANGE = 96;

const probeMaterial = (y0: number) =>
  new THREE.ShaderMaterial({
    uniforms: { uY0: { value: y0 }, uRange: { value: PROBE_RANGE } },
    vertexShader: /* glsl */ `
      varying float vH;
      void main() {
        vec4 wp = vec4(position, 1.0);
        #ifdef USE_INSTANCING
          wp = instanceMatrix * wp;
        #endif
        wp = modelMatrix * wp;
        vH = wp.y;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: /* glsl */ `
      varying float vH;
      uniform float uY0;
      uniform float uRange;
      void main() {
        float h = clamp((vH - uY0) / uRange, 0.0, 1.0) * 65535.0;
        float hi = floor(h / 256.0);
        float lo = h - hi * 256.0;
        gl_FragColor = vec4(hi / 255.0, lo / 255.0, 1.0, 1.0);
      }`,
    side: THREE.DoubleSide,
  });

/**
 * Rendert `root` (z. B. `world.settlement.root`) einmalig senkrecht von oben und liest die Höhe je Zelle zurück.
 * Kosten: ein Render-Durchgang + asynchrones Zurücklesen (einmalig beim Laden).
 */
export async function probeHeights(renderer: THREE.WebGLRenderer, root: THREE.Object3D, cx: number, cz: number, size: number, res: number, y0: number): Promise<HeightProbe> {
  const rt = new THREE.WebGLRenderTarget(res, res, { type: THREE.UnsignedByteType, depthBuffer: true });
  const cam = new THREE.OrthographicCamera(-size / 2, size / 2, size / 2, -size / 2, 1, 400);
  cam.position.set(cx, y0 + 300, cz);
  cam.up.set(0, 0, -1);
  cam.lookAt(cx, y0, cz);
  cam.updateMatrixWorld();
  const tmp = new THREE.Scene();
  const mat = probeMaterial(y0);
  tmp.overrideMaterial = mat;
  const parent = root.parent;
  const prevRT = renderer.getRenderTarget();
  const prevClear = renderer.getClearColor(new THREE.Color());
  const prevAlpha = renderer.getClearAlpha();
  const prevShadowAuto = renderer.shadowMap.autoUpdate;
  const buf = new Uint8Array(res * res * 4);
  try {
    tmp.add(root);
    renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(rt);
    renderer.setClearColor(0x000000, 0);
    renderer.clear(true, true, false);
    let lod: StaticLod | null = null;
    root.traverse((o) => {
      if (o instanceof StaticBatch) lod = o.lod;
    });
    const draw = (): void => renderer.render(tmp, cam);
    if (lod) (lod as StaticLod).withoutFine(draw);
    else draw();
  } finally {
    if (parent) parent.add(root);
    else tmp.remove(root);
    renderer.setRenderTarget(prevRT);
    renderer.setClearColor(prevClear, prevAlpha);
    renderer.shadowMap.autoUpdate = prevShadowAuto;
    mat.dispose();
  }
  try {
    // asynchron zurücklesen (kein Anhalten der Grafikkarte), Rückfall: synchron
    const r = renderer as THREE.WebGLRenderer & { readRenderTargetPixelsAsync?: (rt: THREE.WebGLRenderTarget, x: number, y: number, w: number, h: number, b: Uint8Array) => Promise<unknown> };
    if (r.readRenderTargetPixelsAsync) await r.readRenderTargetPixelsAsync(rt, 0, 0, res, res, buf);
    else renderer.readRenderTargetPixels(rt, 0, 0, res, res, buf);
  } finally {
    rt.dispose();
  }
  const h = new Float32Array(res * res);
  for (let j = 0; j < res; j++) {
    for (let i = 0; i < res; i++) {
      const k = (j * res + i) * 4;
      // Zeile 0 = unten im Bild = +Z-Rand
      const row = res - 1 - j;
      h[row * res + i] = buf[k + 2] > 127 ? y0 + ((buf[k] * 256 + buf[k + 1]) / 65535) * PROBE_RANGE : NaN;
    }
  }
  return { minX: cx - size / 2, minZ: cz - size / 2, size, res, h };
}

/** Höhe aus der Abtastung (NaN außerhalb/ungebaut) */
export function probeAt(p: HeightProbe, x: number, z: number): number {
  const i = Math.floor(((x - p.minX) / p.size) * p.res);
  const j = Math.floor(((z - p.minZ) / p.size) * p.res);
  if (i < 0 || j < 0 || i >= p.res || j >= p.res) return NaN;
  return p.h[j * p.res + i];
}

/** Dachfirste: je Gebäude die höchsten zusammenhängenden Zellen (Schornsteine ausgenommen) */
export function roofPerches(region: RegionDef, hf: Heightfield, probe: HeightProbe, maxPerBuilding = 6): Perch[] {
  const out: Perch[] = [];
  const cell = probe.size / probe.res;
  for (const b of region.buildings) {
    const [bx, bz] = b.pos;
    if (bx < probe.minX || bz < probe.minZ || bx > probe.minX + probe.size || bz > probe.minZ + probe.size) continue;
    const r = b.rot ?? 0;
    const ux = Math.cos(r), uz = -Math.sin(r); // lokale X-Achse
    const vx = Math.sin(r), vz = Math.cos(r); // lokale Z-Achse
    const hw = b.size[0] / 2 + 0.6, hd = b.size[1] / 2 + 0.6;
    const pts: { x: number; z: number; h: number }[] = [];
    const ext = Math.hypot(hw, hd);
    for (let z = bz - ext; z <= bz + ext; z += cell) {
      for (let x = bx - ext; x <= bx + ext; x += cell) {
        const lx = (x - bx) * ux + (z - bz) * uz;
        const lz = (x - bx) * vx + (z - bz) * vz;
        if (Math.abs(lx) > hw || Math.abs(lz) > hd) continue;
        const h = probeAt(probe, x, z);
        if (Number.isFinite(h)) pts.push({ x, z, h });
      }
    }
    if (pts.length < 20) continue;
    pts.sort((a, b2) => b2.h - a.h);
    const k = Math.min(pts.length - 1, Math.max(3, Math.floor(pts.length * 0.02)));
    const ridge = pts[k].h;
    const ground = hf.heightAt(bx, bz);
    if (ridge - ground < 2.5) continue;
    const cand = pts.filter((p) => p.h <= ridge + 0.06 && p.h >= ridge - 0.1);
    if (cand.length < 3) continue;
    // Hauptachse der Firstzellen
    let mx = 0, mz = 0;
    for (const c of cand) {
      mx += c.x;
      mz += c.z;
    }
    mx /= cand.length;
    mz /= cand.length;
    let sxx = 0, szz = 0, sxz = 0;
    for (const c of cand) {
      sxx += (c.x - mx) ** 2;
      szz += (c.z - mz) ** 2;
      sxz += (c.x - mx) * (c.z - mz);
    }
    const ang = 0.5 * Math.atan2(2 * sxz, sxx - szz);
    const ax = Math.cos(ang), az = Math.sin(ang);
    cand.sort((a, b2) => (a.x - mx) * ax + (a.z - mz) * az - ((b2.x - mx) * ax + (b2.z - mz) * az));
    const n = Math.min(maxPerBuilding, Math.max(2, Math.floor(cand.length / 6)));
    const yaw = Math.atan2(ax, az);
    for (let i = 0; i < n; i++) {
      const c = cand[Math.floor(((i + 0.5) / n) * cand.length)];
      out.push({ x: c.x, y: c.h + 0.03, z: c.z, yaw });
    }
  }
  return out;
}

/** Mauerkronen/Säulen der Ruine: erhöhte, ebene Zellen */
export function wallPerches(hf: Heightfield, probe: HeightProbe, max = 24, seed = 5): Perch[] {
  const cand: Perch[] = [];
  const { res } = probe;
  const cell = probe.size / res;
  for (let j = 1; j < res - 1; j += 2) {
    for (let i = 1; i < res - 1; i += 2) {
      const h = probe.h[j * res + i];
      if (!Number.isFinite(h)) continue;
      const x = probe.minX + (i + 0.5) * cell, z = probe.minZ + (j + 0.5) * cell;
      if (h - hf.heightAt(x, z) < 1.6) continue;
      let flat = true;
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const n = probe.h[(j + dj) * res + i + di];
        if (!Number.isFinite(n) || Math.abs(n - h) > 0.12) flat = false;
      }
      if (flat) cand.push({ x, y: h + 0.02, z, yaw: 0 });
    }
  }
  const rnd = rng(seed);
  for (let i = cand.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [cand[i], cand[j]] = [cand[j], cand[i]];
  }
  const out: Perch[] = [];
  for (const c of cand) {
    if (out.length >= max) break;
    if (out.some((o) => Math.hypot(o.x - c.x, o.z - c.z) < 1.2)) continue;
    c.yaw = rnd() * Math.PI * 2;
    out.push(c);
  }
  return out;
}

export { inPoly };
