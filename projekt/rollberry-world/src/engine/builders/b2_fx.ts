import * as THREE from 'three';
import type { BuildContext } from './sink';
import { b2mats, GEO } from './b2_kit';
import * as TX from './b2_tex';
import { mulberry32 } from '../../core/math';

/**
 * Teil B2 – animierte Effekte: Flammen (ein InstancedMesh pro Bereich), pulsierende Glut,
 * bewegte Wasseroberflächen, Wassertropfen, Blasen, Dampf (Points), Bienen.
 * Sammeln während des Bauens, `flushFx(ctx)` am Ende des Builders erzeugt die Objekte + Updater.
 */

interface FlameSpec {
  p: THREE.Vector3;
  h: number;
  r: number;
  color: THREE.Color;
  phase: number;
  wild: number;
}

interface SteamSpec {
  p: THREE.Vector3;
  radius: number;
  height: number;
  count: number;
  color: THREE.Color;
}

interface BeeSpec {
  p: THREE.Vector3;
  count: number;
}

interface FxState {
  flames: FlameSpec[];
  steam: SteamSpec[];
  bees: BeeSpec[];
  usesEmbers: boolean;
  usesJets: boolean;
}

const pending = new WeakMap<BuildContext, FxState>();

function state(ctx: BuildContext): FxState {
  let s = pending.get(ctx);
  if (!s) pending.set(ctx, (s = { flames: [], steam: [], bees: [], usesEmbers: false, usesJets: false }));
  return s;
}

let flameSeed = 1;

/** Kleine Flamme (Kerze h≈0.05–0.08, Feuer h≈0.3–0.6). p = Fußpunkt im Bereichs-Koordinatensystem. */
export function addFlame(ctx: BuildContext, p: THREE.Vector3, h: number, color: THREE.ColorRepresentation = '#ff9a3a', wild = 1, r?: number): void {
  state(ctx).flames.push({ p: p.clone(), h, r: r ?? h * 0.36, color: new THREE.Color(color), phase: (flameSeed++ * 2.39996) % (Math.PI * 2), wild });
}

/** Mehrere Flammenzungen für ein Feuer (Kamin, Esse, Lagerfeuer) */
export function addFire(ctx: BuildContext, p: THREE.Vector3, size: number, color: THREE.ColorRepresentation = '#ff8a2a', spread = 1, seed = 1): void {
  const rnd = mulberry32(seed * 977 + 5);
  addFlame(ctx, p, 0.55 * size, color, 1.2, 0.2 * size);
  const n = 5;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + rnd();
    const d = (0.12 + rnd() * 0.1) * size * spread;
    const q = p.clone().add(new THREE.Vector3(Math.cos(a) * d, 0, Math.sin(a) * d));
    addFlame(ctx, q, (0.28 + rnd() * 0.2) * size, color, 1.4, (0.1 + rnd() * 0.04) * size);
  }
}

export function addSteam(ctx: BuildContext, p: THREE.Vector3, radius: number, height: number, count = 10, color: THREE.ColorRepresentation = '#ffffff'): void {
  state(ctx).steam.push({ p: p.clone(), radius, height, count, color: new THREE.Color(color) });
}

export function addBees(ctx: BuildContext, p: THREE.Vector3, count = 6): void {
  state(ctx).bees.push({ p: p.clone(), count });
}

/** Markiert, dass Glutmaterialien (b2.ember) in diesem Bereich pulsieren sollen */
export function useEmbers(ctx: BuildContext): void {
  state(ctx).usesEmbers = true;
}

export function useJets(ctx: BuildContext): void {
  state(ctx).usesJets = true;
}

function flameGeometry(): THREE.BufferGeometry {
  return GEO.custom('flame', () => {
    const pts = [
      [0, 0], [0.3, 0.06], [0.48, 0.2], [0.5, 0.36], [0.4, 0.56], [0.24, 0.78], [0.08, 0.94], [0, 1],
    ].map(([x, y]) => new THREE.Vector2(x, y));
    const g = new THREE.LatheGeometry(pts, 8);
    const pos = g.getAttribute('position');
    const col = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      const f = y < 0.1 ? 0.55 + y * 4.5 : Math.max(0.05, 1 - Math.pow((y - 0.1) / 0.9, 1.3) * 0.95);
      col[i * 3] = f;
      col[i * 3 + 1] = f;
      col[i * 3 + 2] = f;
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    return g;
  });
}

let flameMat: THREE.MeshBasicMaterial | null = null;
function getFlameMat(): THREE.MeshBasicMaterial {
  if (!flameMat) {
    flameMat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  }
  return flameMat;
}

/** Erzeugt die gesammelten Effekte als Objekte unter ctx.root und registriert Updater. */
export function flushFx(ctx: BuildContext): void {
  const s = pending.get(ctx);
  if (!s) return;
  pending.delete(ctx);
  const b2 = b2mats(ctx.mats);

  // ── Flammen
  if (s.flames.length) {
    const flames = s.flames;
    const n = flames.length;
    const mesh = new THREE.InstancedMesh(flameGeometry(), getFlameMat(), n * 2);
    mesh.name = 'flames';
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.renderOrder = 5;
    const white = new THREE.Color('#fff4d0');
    const c = new THREE.Color();
    for (let i = 0; i < n; i++) {
      mesh.setColorAt(i, flames[i].color);
      c.copy(flames[i].color).lerp(white, 0.65).multiplyScalar(0.85);
      mesh.setColorAt(n + i, c);
    }
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const sc = new THREE.Vector3();
    const pp = new THREE.Vector3();
    const apply = (t: number) => {
      for (let i = 0; i < n; i++) {
        const f = flames[i];
        const ph = f.phase;
        const a = Math.sin(t * 10.3 + ph);
        const b = Math.sin(t * 17.1 + ph * 2.3);
        const cc = Math.sin(t * 4.1 + ph * 0.7);
        const sy = f.h * (1 + 0.13 * f.wild * a + 0.08 * f.wild * b);
        const sx = f.r * 2 * (1 - 0.05 * a);
        e.set(0.07 * f.wild * Math.sin(t * 3.7 + ph), ph, 0.07 * f.wild * cc);
        q.setFromEuler(e);
        m.compose(f.p, q, sc.set(sx, sy, sx));
        mesh.setMatrixAt(i, m);
        pp.copy(f.p);
        pp.y += f.h * 0.02;
        m.compose(pp, q, sc.set(sx * 0.5, sy * 0.62, sx * 0.5));
        mesh.setMatrixAt(n + i, m);
      }
      mesh.instanceMatrix.needsUpdate = true;
    };
    apply(0);
    mesh.computeBoundingSphere();
    if (mesh.boundingSphere) mesh.boundingSphere.radius += 0.6;
    ctx.root.add(mesh);
    ctx.updaters.push((_dt, u) => apply(u.time));
  }

  // ── Glut
  if (s.usesEmbers) {
    const list = [...b2.embers.values()];
    ctx.updaters.push((_dt, u) => {
      const t = u.time;
      let k = 0;
      for (const e of list) {
        e.mat.emissiveIntensity = e.base * (0.82 + 0.12 * Math.sin(t * 2.1 + k) + 0.07 * Math.sin(t * 7.3 + k * 1.7));
        k++;
      }
    });
  }

  // ── Wasserstrahlen (Textur-Scrolling)
  if (s.usesJets) {
    const map = b2.jet.map;
    ctx.updaters.push((dt) => {
      if (map) map.offset.x = (map.offset.x - dt * 1.6) % 1;
    });
  }

  // ── Dampf (Points, additiv)
  if (s.steam.length) {
    type P = { spec: SteamSpec; age: number; life: number; ox: number; oz: number; vx: number; vz: number };
    const parts: P[] = [];
    const rnd = mulberry32(4711);
    for (const sp of s.steam) {
      for (let i = 0; i < sp.count; i++) {
        parts.push({ spec: sp, age: rnd() * 3, life: 2.4 + rnd() * 1.4, ox: (rnd() - 0.5) * sp.radius, oz: (rnd() - 0.5) * sp.radius, vx: (rnd() - 0.5) * 0.08, vz: (rnd() - 0.5) * 0.08 });
      }
    }
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(parts.length * 3);
    const col = new Float32Array(parts.length * 3);
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const mat = new THREE.PointsMaterial({ size: 0.55, map: TX.puffTexture(), vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true });
    const pts = new THREE.Points(geo, mat);
    pts.name = 'steam';
    pts.frustumCulled = false;
    ctx.root.add(pts);
    const step = (dt: number) => {
      for (let i = 0; i < parts.length; i++) {
        const p = parts[i];
        p.age += dt;
        if (p.age > p.life) {
          p.age = 0;
          p.ox = (rnd() - 0.5) * p.spec.radius;
          p.oz = (rnd() - 0.5) * p.spec.radius;
        }
        const k = p.age / p.life;
        pos[i * 3] = p.spec.p.x + p.ox + p.vx * p.age + Math.sin(p.age * 1.3 + i) * 0.05;
        pos[i * 3 + 1] = p.spec.p.y + k * p.spec.height;
        pos[i * 3 + 2] = p.spec.p.z + p.oz + p.vz * p.age;
        const a = Math.sin(Math.PI * Math.min(1, k * 1.15)) * 0.16;
        col[i * 3] = p.spec.color.r * a;
        col[i * 3 + 1] = p.spec.color.g * a;
        col[i * 3 + 2] = p.spec.color.b * a;
      }
      geo.attributes.position.needsUpdate = true;
      geo.attributes.color.needsUpdate = true;
    };
    step(0);
    ctx.updaters.push((dt) => step(Math.min(dt, 0.1)));
  }

  // ── Bienen
  if (s.bees.length) {
    const bees: { c: THREE.Vector3; r: number; sp: number; ph: number; h: number }[] = [];
    const rnd = mulberry32(99);
    for (const b of s.bees) {
      for (let i = 0; i < b.count; i++) bees.push({ c: b.p, r: 0.3 + rnd() * 0.7, sp: (0.8 + rnd() * 1.4) * (rnd() < 0.5 ? -1 : 1), ph: rnd() * 10, h: 0.1 + rnd() * 0.6 });
    }
    const geo = GEO.sphere(5, 4);
    const mat = new THREE.MeshBasicMaterial({ color: '#2a2210' });
    const mesh = new THREE.InstancedMesh(geo, mat, bees.length);
    mesh.name = 'bees';
    mesh.castShadow = false;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const sc = new THREE.Vector3(0.018, 0.014, 0.026);
    const p = new THREE.Vector3();
    const apply = (t: number) => {
      for (let i = 0; i < bees.length; i++) {
        const b = bees[i];
        const a = t * b.sp + b.ph;
        p.set(b.c.x + Math.cos(a) * b.r + Math.sin(t * 3.1 + b.ph) * 0.08, b.c.y + b.h + Math.sin(t * 5.3 + b.ph) * 0.1, b.c.z + Math.sin(a * 1.3) * b.r);
        q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, -a);
        m.compose(p, q, sc);
        mesh.setMatrixAt(i, m);
      }
      mesh.instanceMatrix.needsUpdate = true;
    };
    apply(0);
    mesh.computeBoundingSphere();
    if (mesh.boundingSphere) mesh.boundingSphere.radius += 1.5;
    ctx.root.add(mesh);
    ctx.updaters.push((_dt, u) => apply(u.time));
  }
}

// ───────────────────────────── Wasseroberflächen ─────────────────────────────

export interface WaveSource {
  x: number;
  z: number;
  amp: number;
  k?: number;
  w?: number;
}

/**
 * Animierte, runde Wasserfläche (Ring-Gitter) als eigenes Mesh. Liegt in der XZ-Ebene bei y=0 des Elternobjekts.
 */
export function waterDisc(ctx: BuildContext, outer: number, inner: number, sources: WaveSource[], mat: THREE.Material, segs = 40, rings = 8, ambient = 0.006): THREE.Mesh {
  const g = new THREE.RingGeometry(Math.max(inner, 0.01), outer, segs, rings);
  g.rotateX(-Math.PI / 2);
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  const base = Float32Array.from(pos.array as Float32Array);
  const mesh = new THREE.Mesh(g, mat);
  mesh.receiveShadow = true;
  mesh.name = 'water';
  const update = (t: number) => {
    for (let i = 0; i < pos.count; i++) {
      const x = base[i * 3];
      const z = base[i * 3 + 2];
      let y = ambient * (Math.sin(x * 3.1 + t * 1.7) + Math.sin(z * 2.7 - t * 1.3));
      for (const s of sources) {
        const d = Math.hypot(x - s.x, z - s.z);
        y += (s.amp * Math.sin(d * (s.k ?? 18) - t * (s.w ?? 9))) / (1 + d * 6);
      }
      pos.setY(i, y);
    }
    pos.needsUpdate = true;
    g.computeVertexNormals();
  };
  update(0);
  ctx.updaters.push((_dt, u) => update(u.time));
  return mesh;
}

/** Spritzende Tropfen an Aufschlagpunkten (InstancedMesh, ein Drawcall). Punkte in Koordinaten von parent. */
export function droplets(ctx: BuildContext, parent: THREE.Object3D, impacts: THREE.Vector3[], perImpact = 7): void {
  type D = { o: THREE.Vector3; v: THREE.Vector3; age: number; life: number };
  const rnd = mulberry32(31337);
  const ds: D[] = [];
  const respawn = (d: D) => {
    const a = rnd() * Math.PI * 2;
    const sp = 0.25 + rnd() * 0.55;
    d.v.set(Math.cos(a) * sp, 0.9 + rnd() * 0.9, Math.sin(a) * sp);
    d.age = 0;
    d.life = (2 * d.v.y) / 9.81;
  };
  for (const o of impacts) {
    for (let i = 0; i < perImpact; i++) {
      const d: D = { o, v: new THREE.Vector3(), age: 0, life: 0.2 };
      respawn(d);
      d.age = rnd() * d.life;
      ds.push(d);
    }
  }
  const mat = new THREE.MeshStandardMaterial({ color: '#e8f4ff', roughness: 0.1, transparent: true, opacity: 0.8 });
  const mesh = new THREE.InstancedMesh(GEO.sphere(5, 4), mat, ds.length);
  mesh.castShadow = false;
  mesh.name = 'droplets';
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const sc = new THREE.Vector3();
  const p = new THREE.Vector3();
  const step = (dt: number) => {
    for (let i = 0; i < ds.length; i++) {
      const d = ds[i];
      d.age += dt;
      if (d.age > d.life) respawn(d);
      const t = d.age;
      p.set(d.o.x + d.v.x * t, d.o.y + d.v.y * t - 4.9 * t * t, d.o.z + d.v.z * t);
      const s = 0.018 + 0.01 * Math.sin((t / d.life) * Math.PI);
      m.compose(p, q, sc.set(s, s * 1.3, s));
      mesh.setMatrixAt(i, m);
    }
    mesh.instanceMatrix.needsUpdate = true;
  };
  step(0);
  mesh.frustumCulled = false;
  parent.add(mesh);
  ctx.updaters.push((dt) => step(Math.min(dt, 0.05)));
}

/** Aufsteigende, platzende Blasen auf einer runden Flüssigkeitsoberfläche */
export function bubbles(ctx: BuildContext, parent: THREE.Object3D, radius: number, count: number, mat: THREE.Material): void {
  const rnd = mulberry32(2024);
  type B = { x: number; z: number; age: number; life: number; size: number };
  const bs: B[] = [];
  const reset = (b: B) => {
    const a = rnd() * Math.PI * 2;
    const r = Math.sqrt(rnd()) * radius * 0.85;
    b.x = Math.cos(a) * r;
    b.z = Math.sin(a) * r;
    b.age = 0;
    b.life = 0.6 + rnd() * 1.2;
    b.size = 0.02 + rnd() * 0.045;
  };
  for (let i = 0; i < count; i++) {
    const b: B = { x: 0, z: 0, age: 0, life: 1, size: 0.03 };
    reset(b);
    b.age = rnd() * b.life;
    bs.push(b);
  }
  const mesh = new THREE.InstancedMesh(GEO.hemi(8, 3), mat, count);
  mesh.castShadow = false;
  mesh.name = 'bubbles';
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const sc = new THREE.Vector3();
  const p = new THREE.Vector3();
  const step = (dt: number) => {
    for (let i = 0; i < bs.length; i++) {
      const b = bs[i];
      b.age += dt;
      if (b.age > b.life) reset(b);
      const k = b.age / b.life;
      const s = b.size * Math.min(1, k * 1.6) * (k > 0.92 ? (1 - k) / 0.08 : 1);
      p.set(b.x, 0, b.z);
      m.compose(p, q, sc.set(s, s * 0.8, s));
      mesh.setMatrixAt(i, m);
    }
    mesh.instanceMatrix.needsUpdate = true;
  };
  step(0);
  mesh.frustumCulled = false;
  parent.add(mesh);
  ctx.updaters.push((dt) => step(Math.min(dt, 0.1)));
}
