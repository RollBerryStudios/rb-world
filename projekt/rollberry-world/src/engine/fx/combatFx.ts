import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ParticleSystem, type EmitOpts } from './particles';
import { beamMaterial, decalMaterial, shellMaterial } from './shaders';

/**
 * Kampfeffekte (docs/SPEC_WELT.md): Geschosse mit Flugbahn, Strahlen, Einschläge je Schadensart,
 * Explosionen, Kegel, Auren, Heilung, Stärkung, Teleport sowie Bodenmarkierungen (Flächenvorschau,
 * Bewegungsring, Zielring, Pfadlinie). Partikel über zwei gepoolte Punktwolken (leuchtend/rauchig),
 * Netze und Materialien werden wiederverwendet; dispose() gibt alles frei.
 */

export type ProjectileKind = 'arrow' | 'bolt' | 'javelin' | 'firebolt' | 'frost' | 'dart' | 'radiant' | 'lightning' | 'web' | 'vial';
export type ImpactKind = 'hit' | 'crit' | 'miss' | 'fire' | 'frost' | 'radiant' | 'force' | 'poison' | 'thunder' | 'lightning' | 'psychic';

export interface ProjectileOpts {
  /** m/s (Standard je Art) */
  speed?: number;
  /** Bogenhöhe in m (Standard je Art) */
  arc?: number;
  /** seitliche Ausbiegung in m (Magisches Geschoss) */
  curve?: number;
  /** Farbe energetischer Geschosse */
  color?: THREE.ColorRepresentation;
  /** Einschlag beim Auftreffen automatisch anzeigen (Standard: keiner) */
  impact?: ImpactKind | false;
}

export interface AuraHandle {
  readonly active: boolean;
  setColor(c: THREE.ColorRepresentation): void;
  stop(): void;
}

export interface AoePreviewSpec {
  shape: 'sphere' | 'cone';
  center: THREE.Vector3;
  radius: number;
  /** Kegel: Richtung (XZ) */
  dir?: THREE.Vector3;
  /** Kegel: Öffnungswinkel (rad), Standard 53° (D&D-Kegel) */
  angle?: number;
  color: THREE.ColorRepresentation;
}

export interface CombatFxOptions {
  /** Bodenhöhe für Markierungen (Gelände); sonst die y-Koordinate der übergebenen Punkte */
  groundAt?: (x: number, z: number) => number;
  /** 'low' halbiert die Partikelzahlen */
  quality?: 'low' | 'medium' | 'high' | 'ultra';
}

// ───────────────────────────── Hilfen ─────────────────────────────

const _v0 = new THREE.Vector3();
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _dir = new THREE.Vector3();
const Z = new THREE.Vector3(0, 0, 1);
const Y = new THREE.Vector3(0, 1, 0);
const tmpC = new THREE.Color();
const tmpC2 = new THREE.Color();

function rnd(a = 1): number {
  return (Math.random() * 2 - 1) * a;
}
/** zufällige Einheitsrichtung */
function rdir(out: THREE.Vector3): THREE.Vector3 {
  const u = Math.random() * 2 - 1;
  const a = Math.random() * Math.PI * 2;
  const r = Math.sqrt(1 - u * u);
  return out.set(Math.cos(a) * r, u, Math.sin(a) * r);
}

function colored(geo: THREE.BufferGeometry, color: THREE.ColorRepresentation, m?: THREE.Matrix4): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo;
  if (m) g.applyMatrix4(m);
  const c = new THREE.Color(color);
  const n = g.getAttribute('position').count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) arr.set([c.r, c.g, c.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  g.deleteAttribute('uv');
  return g;
}
const M = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) =>
  new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));

/** Geschossmodelle entlang +Z (Spitze vorn) */
function missileGeometry(kind: 'arrow' | 'bolt' | 'javelin' | 'vial' | 'web'): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const shaft = (len: number, r: number, col: string) => colored(new THREE.CylinderGeometry(r, r, len, 5), col, M(0, 0, 0, Math.PI / 2));
  switch (kind) {
    case 'arrow':
      parts.push(shaft(0.72, 0.006, '#9a7448'));
      parts.push(colored(new THREE.ConeGeometry(0.014, 0.06, 4), '#8a8e94', M(0, 0, 0.39, Math.PI / 2)));
      for (let k = 0; k < 3; k++) parts.push(colored(new THREE.BoxGeometry(0.002, 0.024, 0.1), k ? '#e8e2d0' : '#b8382a', M(0, 0, -0.3, 0, 0, (k / 3) * Math.PI * 2).multiply(M(0, 0.014, 0))));
      break;
    case 'bolt':
      parts.push(shaft(0.4, 0.008, '#7a5a3a'));
      parts.push(colored(new THREE.ConeGeometry(0.016, 0.05, 4), '#7a7e84', M(0, 0, 0.22, Math.PI / 2)));
      for (let k = 0; k < 2; k++) parts.push(colored(new THREE.BoxGeometry(0.002, 0.024, 0.06), '#5a3a22', M(0, 0, -0.16, 0, 0, k * Math.PI / 2).multiply(M(0, 0.012, 0))));
      break;
    case 'javelin':
      parts.push(shaft(1.3, 0.012, '#8a6a42'));
      parts.push(colored(new THREE.ConeGeometry(0.022, 0.16, 5), '#9aa0a8', M(0, 0, 0.73, Math.PI / 2)));
      parts.push(colored(new THREE.CylinderGeometry(0.016, 0.016, 0.14, 6), '#5a3a22', M(0, 0, -0.05, Math.PI / 2)));
      break;
    case 'vial':
      parts.push(colored(new THREE.SphereGeometry(0.04, 8, 6), '#a8d8f8'));
      parts.push(colored(new THREE.CylinderGeometry(0.014, 0.016, 0.05, 6), '#d8e0e8', M(0, 0, 0.05, Math.PI / 2)));
      parts.push(colored(new THREE.CylinderGeometry(0.016, 0.016, 0.02, 6), '#8a6440', M(0, 0, 0.082, Math.PI / 2)));
      break;
    case 'web':
      parts.push(colored(new THREE.IcosahedronGeometry(0.09, 1), '#e8e8e0'));
      for (let k = 0; k < 4; k++) parts.push(colored(new THREE.ConeGeometry(0.03, 0.22, 4), '#d8d8d0', M(Math.sin(k * 1.6) * 0.04, Math.cos(k * 1.6) * 0.04, -0.12, -Math.PI / 2, 0, 0)));
      break;
  }
  const g = mergeGeometries(parts, false)!;
  for (const p of parts) p.dispose();
  return g;
}

interface Proj {
  kind: ProjectileKind;
  from: THREE.Vector3;
  to: THREE.Vector3;
  side: THREE.Vector3;
  dur: number;
  t: number;
  arc: number;
  curve: number;
  color: THREE.Color;
  mesh: THREE.Mesh | null;
  resolve: () => void;
  impact: ImpactKind | false;
  last: THREE.Vector3;
}

interface Beam {
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  t: number;
  dur: number;
  to: THREE.Vector3;
  color: THREE.Color;
  active: boolean;
  owned: boolean;
}

interface Shell {
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial | THREE.MeshBasicMaterial;
  t: number;
  dur: number;
  r0: number;
  r1: number;
  op: number;
  active: boolean;
  flat: boolean;
}

interface Task {
  t: number;
  dur: number;
  step: (dt: number, t: number, u: number) => void;
  done?: () => void;
}

/** Band entlang einer Polylinie auf dem Boden (Ringe, Ränder, Pfade) */
class StripMesh {
  readonly mesh: THREE.Mesh;
  readonly mat: THREE.ShaderMaterial;
  private max: number;
  private pos: Float32Array;
  private uv: Float32Array;

  constructor(max: number, mode: number) {
    this.max = max;
    this.pos = new Float32Array(max * 2 * 3);
    this.uv = new Float32Array(max * 2 * 2);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('uv', new THREE.BufferAttribute(this.uv, 2).setUsage(THREE.DynamicDrawUsage));
    const idx: number[] = [];
    for (let i = 0; i < max - 1; i++) {
      const a = i * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    geo.setIndex(idx);
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
    this.mat = decalMaterial();
    this.mat.uniforms.uMode.value = mode;
    this.mat.side = THREE.DoubleSide;
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 10;
    this.mesh.visible = false;
  }

  /** Punkte (y = Bodenhöhe), Breite in m */
  set(points: THREE.Vector3[], width: number, closed: boolean, lift: number): void {
    const n = Math.min(points.length + (closed ? 1 : 0), this.max);
    let len = 0;
    for (let i = 0; i < n; i++) {
      const p = points[i % points.length];
      const pp = points[Math.max(0, i - 1) % points.length];
      const pn = points[Math.min(points.length - 1 + (closed ? 1 : 0), i + 1) % points.length];
      _v0.set(pn.x - pp.x, 0, pn.z - pp.z);
      if (_v0.lengthSq() < 1e-10) _v0.set(1, 0, 0);
      _v0.normalize();
      const nx = -_v0.z, nz = _v0.x;
      if (i > 0) len += Math.hypot(p.x - pp.x, p.z - pp.z);
      const k = i * 6;
      this.pos[k] = p.x + nx * width * 0.5;
      this.pos[k + 1] = p.y + lift;
      this.pos[k + 2] = p.z + nz * width * 0.5;
      this.pos[k + 3] = p.x - nx * width * 0.5;
      this.pos[k + 4] = p.y + lift;
      this.pos[k + 5] = p.z - nz * width * 0.5;
      const u = i * 4;
      this.uv[u] = len;
      this.uv[u + 1] = 0;
      this.uv[u + 2] = len;
      this.uv[u + 3] = 1;
    }
    const geo = this.mesh.geometry;
    geo.setDrawRange(0, Math.max(0, n - 1) * 6);
    (geo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    (geo.getAttribute('uv') as THREE.BufferAttribute).needsUpdate = true;
    this.mesh.visible = n > 1;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mat.dispose();
  }
}

/** Fläche (Kreisscheibe oder Kreissektor) mit radialem Verlauf */
class FillMesh {
  readonly mesh: THREE.Mesh;
  readonly mat: THREE.ShaderMaterial;
  private seg = 40;
  private rings = 4;
  private pos: Float32Array;

  constructor() {
    const n = (this.seg + 1) * (this.rings + 1);
    this.pos = new Float32Array(n * 3);
    const uv = new Float32Array(n * 2);
    const idx: number[] = [];
    for (let r = 0; r <= this.rings; r++) {
      for (let s = 0; s <= this.seg; s++) {
        const i = r * (this.seg + 1) + s;
        uv[i * 2] = s;
        uv[i * 2 + 1] = r / this.rings;
        if (r < this.rings && s < this.seg) {
          const a = i, b = i + 1, c = i + this.seg + 1, d = c + 1;
          idx.push(a, c, b, b, c, d);
        }
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
    this.mat = decalMaterial();
    this.mat.uniforms.uMode.value = 2;
    this.mat.side = THREE.DoubleSide;
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 9;
    this.mesh.visible = false;
  }

  /** a0..a1: Winkelbereich (rad, um +Y, 0 = +Z) */
  set(c: THREE.Vector3, radius: number, a0: number, a1: number, ground: (x: number, z: number) => number, lift: number): void {
    for (let r = 0; r <= this.rings; r++) {
      const rr = (r / this.rings) * radius;
      for (let s = 0; s <= this.seg; s++) {
        const a = a0 + ((a1 - a0) * s) / this.seg;
        const x = c.x + Math.sin(a) * rr, z = c.z + Math.cos(a) * rr;
        const i = (r * (this.seg + 1) + s) * 3;
        this.pos[i] = x;
        this.pos[i + 1] = ground(x, z) + lift;
        this.pos[i + 2] = z;
      }
    }
    (this.mesh.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    this.mesh.visible = true;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mat.dispose();
  }
}

interface AuraState {
  target: THREE.Object3D;
  radius: number;
  color: THREE.Color;
  ring: StripMesh;
  fade: number;
  stopping: boolean;
  acc: number;
  handle: AuraHandle;
}

function ringPoints(c: THREE.Vector3, r: number, seg: number, ground: (x: number, z: number) => number, out: THREE.Vector3[], a0 = 0): THREE.Vector3[] {
  out.length = 0;
  for (let i = 0; i < seg; i++) {
    const a = a0 + (i / seg) * Math.PI * 2;
    const x = c.x + Math.sin(a) * r, z = c.z + Math.cos(a) * r;
    out.push(new THREE.Vector3(x, ground(x, z), z));
  }
  return out;
}

// ───────────────────────────── Effekte ─────────────────────────────

export class CombatFx {
  readonly group = new THREE.Group();
  private scene: THREE.Scene;
  private glow: ParticleSystem;
  private smoke: ParticleSystem;
  private q: number;
  private ground: ((x: number, z: number) => number) | null;
  private time = 0;
  private projs: Proj[] = [];
  private meshGeo = new Map<string, THREE.BufferGeometry>();
  private meshPool = new Map<string, THREE.Mesh[]>();
  private missileMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.1 });
  private beams: Beam[] = [];
  private beamGeo: THREE.BufferGeometry;
  private shells: Shell[] = [];
  private sphereGeo = new THREE.SphereGeometry(1, 20, 14);
  private ringGeo: THREE.BufferGeometry;
  private ringTex: THREE.Texture;
  private tasks: Task[] = [];
  private auras: AuraState[] = [];
  private aoeFill = new FillMesh();
  private aoeEdge = new StripMesh(64, 0);
  private move = new StripMesh(97, 1);
  private target = new StripMesh(49, 1);
  private targetObj: THREE.Object3D | null = null;
  private targetR = 0.6;
  private path = new StripMesh(256, 1);
  private tmpPts: THREE.Vector3[] = [];
  private disposed = false;

  constructor(scene: THREE.Scene, opts: CombatFxOptions = {}) {
    this.scene = scene;
    this.group.name = 'combat-fx';
    this.ground = opts.groundAt ?? null;
    this.q = opts.quality === 'low' ? 0.5 : opts.quality === 'medium' ? 0.75 : 1;
    this.glow = new ParticleSystem(Math.round(1600 * this.q) + 200, true);
    this.smoke = new ParticleSystem(Math.round(500 * this.q) + 100, false);
    this.group.add(this.glow.points, this.smoke.points);
    this.missileMat.name = 'fx-missile';
    const cyl = new THREE.CylinderGeometry(1, 1, 1, 12, 1, true);
    cyl.translate(0, 0.5, 0);
    this.beamGeo = cyl;
    // flacher Ring (Druckwelle, Heilkreis)
    const ring = new THREE.PlaneGeometry(2, 2);
    ring.rotateX(-Math.PI / 2);
    this.ringGeo = ring;
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const ctx = c.getContext('2d')!;
    const g = ctx.createRadialGradient(64, 64, 20, 64, 64, 63);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(0.72, 'rgba(255,255,255,0.15)');
    g.addColorStop(0.88, 'rgba(255,255,255,1)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    this.ringTex = new THREE.CanvasTexture(c);
    this.ringTex.colorSpace = THREE.SRGBColorSpace;
    for (const m of [this.aoeFill.mesh, this.aoeEdge.mesh, this.move.mesh, this.target.mesh, this.path.mesh]) this.group.add(m);
    scene.add(this.group);
  }

  /** Bodenhöhe für Markierungen setzen (z. B. bei Bereichswechsel) */
  setGround(fn: ((x: number, z: number) => number) | null): void {
    this.ground = fn;
  }

  /** Bildschirmhöhe/Blickwinkel für die Partikelgröße (bei Größenänderung aufrufen) */
  setViewport(heightPx: number, fovDeg: number): void {
    this.glow.setViewport(heightPx, fovDeg);
    this.smoke.setViewport(heightPx, fovDeg);
  }

  private groundAt(p: THREE.Vector3): (x: number, z: number) => number {
    return this.ground ?? (() => p.y);
  }

  private n(count: number): number {
    return Math.max(1, Math.round(count * this.q));
  }

  private emitG(p: THREE.Vector3, v: THREE.Vector3, o: EmitOpts): void {
    this.glow.emit(p.x, p.y, p.z, v.x, v.y, v.z, o);
  }
  private emitS(p: THREE.Vector3, v: THREE.Vector3, o: EmitOpts): void {
    this.smoke.emit(p.x, p.y, p.z, v.x, v.y, v.z, o);
  }

  // ───────────── Geschosse ─────────────

  projectile(kind: ProjectileKind, from: THREE.Vector3, to: THREE.Vector3, opts: ProjectileOpts = {}): Promise<void> {
    return new Promise<void>((resolve) => {
      if (this.disposed) {
        resolve();
        return;
      }
      const dist = from.distanceTo(to);
      const SPEED: Record<ProjectileKind, number> = { arrow: 30, bolt: 34, javelin: 19, firebolt: 17, frost: 20, dart: 13, radiant: 15, lightning: 120, web: 13, vial: 11 };
      const ARC: Record<ProjectileKind, number> = { arrow: 0.04, bolt: 0.02, javelin: 0.07, firebolt: 0.01, frost: 0, dart: 0.12, radiant: 0.03, lightning: 0, web: 0.06, vial: 0.22 };
      const COL: Record<ProjectileKind, string> = { arrow: '#ffffff', bolt: '#ffffff', javelin: '#ffffff', firebolt: '#ff7a30', frost: '#9fd8ff', dart: '#c080ff', radiant: '#fff0a0', lightning: '#a0c8ff', web: '#f0f0e8', vial: '#c8e8ff' };
      const speed = opts.speed ?? SPEED[kind];
      const p: Proj = {
        kind,
        from: from.clone(),
        to: to.clone(),
        side: _v0.subVectors(to, from).cross(Y).normalize().clone(),
        dur: Math.max(0.08, dist / speed),
        t: 0,
        arc: (opts.arc ?? ARC[kind]) * dist,
        curve: opts.curve ?? (kind === 'dart' ? rnd(0.18) * dist : 0),
        color: new THREE.Color(opts.color ?? COL[kind]),
        mesh: null,
        resolve,
        impact: opts.impact ?? false,
        last: from.clone(),
      };
      if (p.side.lengthSq() < 1e-6) p.side.set(1, 0, 0);
      if (kind === 'arrow' || kind === 'bolt' || kind === 'javelin' || kind === 'vial' || kind === 'web') {
        p.mesh = this.takeMissile(kind);
      }
      if (kind === 'lightning') {
        this.lightning(from, to, p.color);
        p.dur = 0.08;
      }
      // Abschussblitz
      if (kind === 'firebolt' || kind === 'frost' || kind === 'radiant' || kind === 'dart') {
        for (let i = 0; i < this.n(8); i++) this.emitG(from, rdir(_v1).multiplyScalar(1.2), { life: 0.25, size0: 0.12, size1: 0.02, color: p.color, alpha: 0.9 });
      }
      this.projs.push(p);
    });
  }

  private takeMissile(kind: 'arrow' | 'bolt' | 'javelin' | 'vial' | 'web'): THREE.Mesh {
    let pool = this.meshPool.get(kind);
    if (!pool) this.meshPool.set(kind, (pool = []));
    const m = pool.pop();
    if (m) {
      m.visible = true;
      return m;
    }
    let geo = this.meshGeo.get(kind);
    if (!geo) this.meshGeo.set(kind, (geo = missileGeometry(kind)));
    const mesh = new THREE.Mesh(geo, this.missileMat);
    mesh.castShadow = false;
    mesh.name = 'fx-' + kind;
    this.group.add(mesh);
    return mesh;
  }

  private releaseMissile(kind: string, m: THREE.Mesh): void {
    m.visible = false;
    this.meshPool.get(kind)?.push(m);
  }

  private projPos(p: Proj, t: number, out: THREE.Vector3): THREE.Vector3 {
    const h = 4 * t * (1 - t);
    out.lerpVectors(p.from, p.to, t);
    out.y += p.arc * h;
    out.addScaledVector(p.side, p.curve * h);
    return out;
  }

  private updateProjectiles(dt: number): void {
    for (let i = this.projs.length - 1; i >= 0; i--) {
      const p = this.projs[i];
      p.t += dt;
      const u = Math.min(1, p.t / p.dur);
      const pos = this.projPos(p, u, _v1);
      const vel = _v2.subVectors(pos, p.last);
      if (p.mesh) {
        p.mesh.position.copy(pos);
        if (vel.lengthSq() > 1e-10) p.mesh.quaternion.setFromUnitVectors(Z, _dir.copy(vel).normalize());
        if (p.kind === 'vial') p.mesh.rotateZ(p.t * 14);
        if (p.kind === 'web' && Math.random() < 0.6) this.emitS(pos, rdir(_v0).multiplyScalar(0.1), { life: 0.4, size0: 0.06, size1: 0.02, color: p.color, alpha: 0.5 });
      } else if (p.kind !== 'lightning') {
        this.trail(p, pos, vel);
      }
      p.last.copy(pos);
      if (u >= 1) {
        if (p.mesh) this.releaseMissile(p.kind, p.mesh);
        if (p.kind === 'web') this.webSplat(p.to);
        if (p.kind === 'vial') this.vialSplash(p.to);
        if (p.impact) this.impact(p.to, p.impact);
        this.projs.splice(i, 1);
        p.resolve();
      }
    }
  }

  private trail(p: Proj, pos: THREE.Vector3, vel: THREE.Vector3): void {
    const c = p.color;
    const steps = Math.max(1, Math.ceil(vel.length() / 0.12));
    for (let s = 0; s < steps; s++) {
      const q = _v0.copy(p.last).lerp(pos, (s + 1) / steps);
      this.emitG(q, _v2.set(0, 0, 0), { life: 0.07, size0: p.kind === 'dart' ? 0.24 : 0.36, size1: 0.18, color: tmpC.copy(c).lerp(tmpC2.set(1, 1, 1), 0.45), alpha: 0.9 });
    }
    const k = this.n(3);
    for (let i = 0; i < k; i++) {
      const life = 0.25 + Math.random() * 0.25;
      if (p.kind === 'firebolt') {
        this.emitG(pos, rdir(_v0).multiplyScalar(0.6).add(_v2.set(0, 0.6, 0)), { life, size0: 0.16, size1: 0.02, color: tmpC.set('#ffc060'), color1: tmpC2.set('#c02000'), drag: 2 });
        if (Math.random() < 0.3) this.emitS(pos, _v0.set(rnd(0.2), 0.5, rnd(0.2)), { life: 0.7, size0: 0.12, size1: 0.35, color: tmpC.set('#3a3430'), alpha: 0.35, drag: 1 });
      } else if (p.kind === 'frost') {
        this.emitG(pos, rdir(_v0).multiplyScalar(0.4), { life, size0: 0.08, size1: 0.02, color: tmpC.set('#e8f8ff'), color1: tmpC2.copy(c), gravity: 0.6 });
        if (Math.random() < 0.3) this.emitS(pos, rdir(_v0).multiplyScalar(0.2), { life: 0.6, size0: 0.1, size1: 0.3, color: tmpC.set('#d8f0ff'), alpha: 0.25 });
      } else if (p.kind === 'radiant') {
        this.emitG(pos, rdir(_v0).multiplyScalar(0.5), { life, size0: 0.1, size1: 0.0, color: tmpC.set('#fffbe0'), color1: tmpC2.copy(c) });
      } else {
        this.emitG(pos, rdir(_v0).multiplyScalar(0.3), { life: life * 0.8, size0: 0.1, size1: 0.0, color: c });
      }
    }
  }

  /** Zackiger Blitz von a nach b (kurzlebig) */
  private lightning(a: THREE.Vector3, b: THREE.Vector3, color: THREE.Color): void {
    const segs = 9;
    const pts: THREE.Vector3[] = [];
    const len = a.distanceTo(b);
    const side = _v0.subVectors(b, a).cross(Y).normalize();
    if (side.lengthSq() < 1e-6) side.set(1, 0, 0);
    const up = _v1.crossVectors(side, _v2.subVectors(b, a).normalize()).normalize();
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const p = a.clone().lerp(b, t);
      if (i > 0 && i < segs) p.addScaledVector(side, rnd(0.08 * len / segs * 3)).addScaledVector(up, rnd(0.06 * len / segs * 3));
      pts.push(p);
    }
    const parts: THREE.BufferGeometry[] = [];
    for (let i = 0; i < segs; i++) {
      const l = pts[i].distanceTo(pts[i + 1]);
      const g = this.beamGeo.clone();
      _q.setFromUnitVectors(Y, _v2.subVectors(pts[i + 1], pts[i]).normalize());
      g.applyMatrix4(new THREE.Matrix4().compose(pts[i], _q, new THREE.Vector3(0.035, l, 0.035)));
      parts.push(g);
    }
    const geo = mergeGeometries(parts, false)!;
    for (const p of parts) p.dispose();
    const mat = beamMaterial();
    mat.uniforms.uColor.value.copy(color).multiplyScalar(2);
    mat.uniforms.uLen.value = 1;
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    mesh.renderOrder = 13;
    this.group.add(mesh);
    const beam: Beam = { mesh, mat, t: 0, dur: 0.28, to: b.clone(), color: color.clone(), active: true, owned: true };
    this.beams.push(beam);
    for (const p of [a, b]) for (let i = 0; i < this.n(10); i++) this.emitG(p, rdir(_v0).multiplyScalar(2.5), { life: 0.2, size0: 0.08, size1: 0.0, color: tmpC.set('#e8f4ff'), drag: 3 });
    this.emitG(b, _v0.set(0, 0, 0), { life: 0.12, size0: 1.2, size1: 0.6, color, alpha: 0.9 });
  }

  // ───────────── Strahl ─────────────

  ray(from: THREE.Vector3, to: THREE.Vector3, color: THREE.ColorRepresentation, duration = 0.45): Promise<void> {
    return new Promise<void>((resolve) => {
      if (this.disposed) return resolve();
      let beam = this.beams.find((b) => !b.active && !b.owned);
      if (!beam) {
        const mat = beamMaterial();
        const mesh = new THREE.Mesh(this.beamGeo, mat);
        mesh.frustumCulled = false;
        mesh.renderOrder = 13;
        this.group.add(mesh);
        beam = { mesh, mat, t: 0, dur: duration, to: new THREE.Vector3(), color: new THREE.Color(), active: false, owned: false };
        this.beams.push(beam);
      }
      const len = from.distanceTo(to);
      beam.active = true;
      beam.t = 0;
      beam.dur = duration;
      beam.to.copy(to);
      beam.color.set(color);
      beam.mat.uniforms.uColor.value.copy(beam.color).multiplyScalar(1.8);
      beam.mat.uniforms.uLen.value = len;
      beam.mesh.visible = true;
      beam.mesh.position.copy(from);
      beam.mesh.quaternion.setFromUnitVectors(Y, _v0.subVectors(to, from).normalize());
      beam.mesh.scale.set(0.07, len, 0.07);
      for (let i = 0; i < this.n(10); i++) this.emitG(from, rdir(_v0).multiplyScalar(1), { life: 0.25, size0: 0.12, size1: 0.0, color: beam.color });
      this.tasks.push({ t: 0, dur: duration, step: () => undefined, done: resolve });
    });
  }

  private updateBeams(dt: number): void {
    for (let i = this.beams.length - 1; i >= 0; i--) {
      const b = this.beams[i];
      if (!b.active) continue;
      b.t += dt;
      const u = b.t / b.dur;
      const env = Math.min(1, b.t / 0.06) * Math.max(0, 1 - Math.max(0, u - 0.6) / 0.4);
      b.mat.uniforms.uOpacity.value = env;
      b.mat.uniforms.uTime.value = this.time;
      if (!b.owned) {
        const w = 0.05 + 0.04 * env;
        b.mesh.scale.x = b.mesh.scale.z = w;
        if (Math.random() < 0.7) this.emitG(b.to, rdir(_v0).multiplyScalar(1.4), { life: 0.3, size0: 0.12, size1: 0.0, color: b.color, drag: 2 });
      }
      if (u >= 1) {
        b.active = false;
        b.mesh.visible = false;
        if (b.owned) {
          this.group.remove(b.mesh);
          b.mesh.geometry.dispose();
          b.mat.dispose();
          this.beams.splice(i, 1);
        }
      }
    }
  }

  // ───────────── Einschläge ─────────────

  impact(at: THREE.Vector3, kind: ImpactKind): void {
    if (this.disposed) return;
    const n = (c: number) => this.n(c);
    switch (kind) {
      case 'hit':
        for (let i = 0; i < n(14); i++) this.emitG(at, rdir(_v0).multiplyScalar(2 + Math.random() * 2), { life: 0.22 + Math.random() * 0.15, size0: 0.07, size1: 0.01, color: tmpC.set('#fff4c0'), color1: tmpC2.set('#ff9a30'), gravity: 6, drag: 2 });
        this.emitG(at, _v0.set(0, 0, 0), { life: 0.1, size0: 0.5, size1: 0.3, color: tmpC.set('#fff0d0'), alpha: 0.7 });
        for (let i = 0; i < n(4); i++) this.emitS(at, rdir(_v0).multiplyScalar(0.4), { life: 0.5, size0: 0.12, size1: 0.3, color: tmpC.set('#8a7a68'), alpha: 0.35, drag: 2 });
        break;
      case 'crit':
        for (let i = 0; i < n(34); i++) this.emitG(at, rdir(_v0).multiplyScalar(3 + Math.random() * 3), { life: 0.3 + Math.random() * 0.25, size0: 0.09, size1: 0.01, color: tmpC.set('#fff8d0'), color1: tmpC2.set('#ff5a20'), gravity: 5, drag: 1.8 });
        this.emitG(at, _v0.set(0, 0, 0), { life: 0.16, size0: 1.3, size1: 0.6, color: tmpC.set('#ffe0a0'), alpha: 0.9 });
        this.ringPulse(at, 0.1, 1.2, 0.35, '#ffd080');
        this.shell(at, 0.1, 0.7, 0.25, '#ffb060', 0.7);
        break;
      case 'miss':
        for (let i = 0; i < n(8); i++) this.emitS(at, _v0.set(rnd(0.5), Math.random() * 0.6, rnd(0.5)), { life: 0.6, size0: 0.1, size1: 0.3, color: tmpC.set('#9a8e7e'), alpha: 0.3, drag: 2 });
        for (let i = 0; i < n(5); i++) this.emitG(at, rdir(_v0).multiplyScalar(1.5), { life: 0.15, size0: 0.04, size1: 0.0, color: tmpC.set('#d8d0c0'), alpha: 0.5 });
        break;
      case 'fire':
        this.emitG(at, _v0.set(0, 0, 0), { life: 0.18, size0: 1.1, size1: 0.5, color: tmpC.set('#ffb050'), alpha: 0.9 });
        for (let i = 0; i < n(26); i++) this.emitG(at, rdir(_v0).multiplyScalar(1.5 + Math.random() * 1.5).add(_v1.set(0, 1, 0)), { life: 0.45 + Math.random() * 0.4, size0: 0.2, size1: 0.02, color: tmpC.set('#ffd070'), color1: tmpC2.set('#c02000'), gravity: -0.6, drag: 2.2 });
        for (let i = 0; i < n(6); i++) this.emitS(at, _v0.set(rnd(0.4), 0.8 + Math.random() * 0.5, rnd(0.4)), { life: 1.1, size0: 0.2, size1: 0.6, color: tmpC.set('#3a3430'), alpha: 0.35, drag: 1, fadeIn: 0.25 });
        break;
      case 'frost':
        this.emitG(at, _v0.set(0, 0, 0), { life: 0.15, size0: 0.9, size1: 0.4, color: tmpC.set('#c8f0ff'), alpha: 0.8 });
        for (let i = 0; i < n(24); i++) this.emitG(at, rdir(_v0).multiplyScalar(2 + Math.random() * 2), { life: 0.4 + Math.random() * 0.3, size0: 0.09, size1: 0.02, color: tmpC.set('#ffffff'), color1: tmpC2.set('#7ac8ff'), gravity: 4, drag: 2.5 });
        for (let i = 0; i < n(8); i++) this.emitS(at, rdir(_v0).multiplyScalar(0.5), { life: 0.9, size0: 0.18, size1: 0.5, color: tmpC.set('#e0f4ff'), alpha: 0.3, drag: 2 });
        break;
      case 'radiant':
        this.emitG(at, _v0.set(0, 0, 0), { life: 0.2, size0: 1.4, size1: 0.8, color: tmpC.set('#fff4c0'), alpha: 0.9 });
        for (let i = 0; i < n(22); i++) {
          const a = Math.random() * Math.PI * 2;
          this.emitG(at, _v0.set(Math.cos(a) * 0.5, 2.5 + Math.random() * 2, Math.sin(a) * 0.5), { life: 0.5, size0: 0.12, size1: 0.0, color: tmpC.set('#fffbe8'), color1: tmpC2.set('#ffd060'), drag: 2 });
        }
        this.ringPulse(at, 0.1, 1.0, 0.45, '#ffe890');
        break;
      case 'force':
        this.emitG(at, _v0.set(0, 0, 0), { life: 0.15, size0: 0.9, size1: 0.3, color: tmpC.set('#d8b0ff'), alpha: 0.9 });
        for (let i = 0; i < n(20); i++) {
          const a = (i / n(20)) * Math.PI * 2;
          this.emitG(at, _v0.set(Math.cos(a) * 3, rnd(0.4), Math.sin(a) * 3), { life: 0.3, size0: 0.1, size1: 0.0, color: tmpC.set('#c080ff'), drag: 4 });
        }
        this.shell(at, 0.05, 0.6, 0.22, '#b070ff', 0.8);
        break;
      case 'poison':
        for (let i = 0; i < n(14); i++) this.emitS(at, _v0.set(rnd(0.5), 0.4 + Math.random() * 0.6, rnd(0.5)), { life: 0.9 + Math.random() * 0.4, size0: 0.08, size1: 0.18, color: tmpC.set('#6ac030'), alpha: 0.7, drag: 1.5 });
        for (let i = 0; i < n(10); i++) this.emitS(at, rdir(_v0).multiplyScalar(0.4), { life: 1.2, size0: 0.25, size1: 0.6, color: tmpC.set('#3a7a20'), alpha: 0.25, drag: 1.5 });
        for (let i = 0; i < n(8); i++) this.emitG(at, rdir(_v0).multiplyScalar(1.2), { life: 0.4, size0: 0.08, size1: 0.0, color: tmpC.set('#a0ff60'), drag: 2 });
        break;
      case 'thunder':
        this.shell(at, 0.2, 2.2, 0.35, '#c0d8ff', 0.6);
        this.ringPulse(at, 0.2, 2.4, 0.4, '#d0e4ff');
        for (let i = 0; i < n(12); i++) this.emitS(at, _v0.set(rnd(2), Math.random() * 0.5, rnd(2)), { life: 0.7, size0: 0.15, size1: 0.45, color: tmpC.set('#a89c88'), alpha: 0.3, drag: 3 });
        break;
      case 'lightning':
        this.emitG(at, _v0.set(0, 0, 0), { life: 0.12, size0: 1.5, size1: 0.8, color: tmpC.set('#e0f0ff'), alpha: 1 });
        for (let i = 0; i < n(20); i++) this.emitG(at, rdir(_v0).multiplyScalar(4 + Math.random() * 3), { life: 0.18, size0: 0.06, size1: 0.0, color: tmpC.set('#c8e4ff'), drag: 4 });
        for (let k = 0; k < 3; k++) this.lightning(at, at.clone().add(rdir(_v1).multiplyScalar(0.6 + Math.random() * 0.5)), tmpC.set('#a0c8ff').clone());
        break;
      case 'psychic': {
        this.emitG(at, _v0.set(0, 0, 0), { life: 0.2, size0: 0.8, size1: 0.4, color: tmpC.set('#e090ff'), alpha: 0.7 });
        const c0 = at.clone();
        this.tasks.push({
          t: 0,
          dur: 0.6,
          step: (_dt, t) => {
            for (let i = 0; i < 2; i++) {
              const a = t * 14 + i * Math.PI;
              const r = 0.6 * (1 - t / 0.6);
              this.emitG(_v0.set(c0.x + Math.cos(a) * r, c0.y + t * 0.6, c0.z + Math.sin(a) * r), _v1.set(0, 0.3, 0), { life: 0.35, size0: 0.12, size1: 0.0, color: tmpC.set(i ? '#ff90e0' : '#c080ff') });
            }
          },
        });
        break;
      }
    }
  }

  private webSplat(at: THREE.Vector3): void {
    for (let i = 0; i < this.n(18); i++) this.emitS(at, rdir(_v0).multiplyScalar(1.5), { life: 0.8, size0: 0.08, size1: 0.04, color: tmpC.set('#f0f0e8'), alpha: 0.85, gravity: 3, drag: 3 });
    this.ringPulse(at, 0.1, 0.8, 0.5, '#e8e8e0');
  }

  private vialSplash(at: THREE.Vector3): void {
    for (let i = 0; i < this.n(16); i++) this.emitG(at, rdir(_v0).multiplyScalar(2).add(_v1.set(0, 1.5, 0)), { life: 0.5, size0: 0.08, size1: 0.02, color: tmpC.set('#e8f8ff'), color1: tmpC2.set('#80c0ff'), gravity: 6 });
  }

  // ───────────── Flächen ─────────────

  /** Explosion (Feuerball, Donnerwoge …) */
  burst(at: THREE.Vector3, radius: number, color: THREE.ColorRepresentation): void {
    if (this.disposed) return;
    const c = new THREE.Color(color);
    this.emitG(at, _v0.set(0, 0, 0), { life: 0.22, size0: radius * 2.2, size1: radius * 1.4, color: tmpC.copy(c).lerp(tmpC2.set(1, 1, 1), 0.5), alpha: 0.9 });
    this.shell(at, radius * 0.15, radius, 0.36, c, 0.45);
    this.ringPulse(at, radius * 0.2, radius * 1.05, 0.5, c);
    const k = this.n(Math.min(160, 50 + radius * 16));
    for (let i = 0; i < k; i++) {
      const d = rdir(_v0);
      d.y = Math.abs(d.y) * 0.8;
      this.emitG(at, d.multiplyScalar(radius * (1.4 + Math.random() * 1.2)), { life: 0.5 + Math.random() * 0.5, size0: 0.3 + radius * 0.06, size1: 0.04, color: tmpC.copy(c).lerp(tmpC2.set(1, 1, 0.8), 0.4), color1: c, drag: 2.5, gravity: -0.5 });
    }
    // Feuerkern: große, langsam vergehende Glutballen
    for (let i = 0; i < this.n(18); i++) {
      const d = rdir(_v0);
      d.y = Math.abs(d.y);
      this.emitG(_v1.copy(at).addScaledVector(d, radius * 0.35 * Math.random()), d.multiplyScalar(radius * 0.4), { life: 0.6 + Math.random() * 0.3, size0: radius * 0.7, size1: radius * 0.2, color: tmpC.copy(c).lerp(tmpC2.set(1, 0.9, 0.6), 0.6), color1: tmpC2.copy(c).multiplyScalar(0.6), alpha: 0.55, drag: 2, fadeIn: 0.15 });
    }
    for (let i = 0; i < this.n(14); i++) {
      const p = _v1.copy(at).add(_v2.set(rnd(radius * 0.6), Math.random() * radius * 0.4, rnd(radius * 0.6)));
      this.emitS(p, _v0.set(rnd(0.5), 0.8 + Math.random(), rnd(0.5)), { life: 1.6, size0: radius * 0.3, size1: radius * 0.8, color: tmpC.set('#3a3632'), alpha: 0.3, drag: 1, fadeIn: 0.3 });
    }
  }

  /** Kegel (Brennende Hände, Drachenodem) */
  cone(from: THREE.Vector3, dir: THREE.Vector3, length: number, angleRad: number, color: THREE.ColorRepresentation): void {
    if (this.disposed) return;
    const c = new THREE.Color(color);
    const d0 = dir.clone().setY(0);
    if (d0.lengthSq() < 1e-6) d0.set(0, 0, 1);
    d0.normalize();
    const o = from.clone();
    const rate = this.n(220);
    this.tasks.push({
      t: 0,
      dur: 0.5,
      step: (dt) => {
        const k = Math.max(1, Math.round(rate * dt));
        for (let i = 0; i < k; i++) {
          const yaw = rnd(angleRad / 2);
          const pitch = rnd(angleRad / 4);
          const v = _v0.copy(d0).applyAxisAngle(Y, yaw);
          v.y += Math.sin(pitch);
          v.normalize().multiplyScalar(length * (1.4 + Math.random() * 0.6));
          this.emitG(o, v, { life: 0.5 + Math.random() * 0.15, size0: 0.12, size1: 0.45 + length * 0.04, color: tmpC.copy(c).lerp(tmpC2.set(1, 0.95, 0.7), 0.5), color1: c, drag: 2.8, gravity: -1.2 });
        }
        if (Math.random() < 0.4) this.emitS(o, _v0.copy(d0).multiplyScalar(length * 0.9).add(_v1.set(0, 1, 0)), { life: 1, size0: 0.2, size1: 0.6, color: tmpC.set('#3a3430'), alpha: 0.25, drag: 2.2 });
      },
    });
  }

  /** Dauerhafte Aura um ein Objekt (Geisterwächter); Rückgabe zum Beenden */
  aura(target: THREE.Object3D, radius: number, color: THREE.ColorRepresentation): AuraHandle {
    const ring = new StripMesh(65, 1);
    this.group.add(ring.mesh);
    const st: AuraState = {
      target,
      radius,
      color: new THREE.Color(color),
      ring,
      fade: 0,
      stopping: false,
      acc: 0,
      handle: null as unknown as AuraHandle,
    };
    ring.mat.uniforms.uColor.value.copy(st.color);
    st.handle = {
      get active() {
        return !st.stopping;
      },
      setColor: (c) => {
        st.color.set(c);
        ring.mat.uniforms.uColor.value.copy(st.color);
      },
      stop: () => {
        st.stopping = true;
      },
    };
    if (this.disposed) st.stopping = true;
    this.auras.push(st);
    return st.handle;
  }

  private updateAuras(dt: number): void {
    for (let i = this.auras.length - 1; i >= 0; i--) {
      const a = this.auras[i];
      a.fade = Math.max(0, Math.min(1, a.fade + (a.stopping ? -dt * 2.5 : dt * 3)));
      a.target.getWorldPosition(_v1);
      const g = this.groundAt(_v1);
      const pts = ringPoints(_v1, a.radius, 64, g, this.tmpPts, this.time * 0.4);
      a.ring.set(pts, 0.14, true, 0.05);
      a.ring.mat.uniforms.uTime.value = this.time;
      a.ring.mat.uniforms.uOpacity.value = 0.85 * a.fade;
      a.acc += dt;
      while (a.acc > 0.06 && !a.stopping) {
        a.acc -= 0.06;
        const ang = Math.random() * Math.PI * 2;
        const r = a.radius * (0.35 + Math.random() * 0.6);
        _v0.set(_v1.x + Math.sin(ang) * r, g(_v1.x, _v1.z) + 0.2 + Math.random() * 0.8, _v1.z + Math.cos(ang) * r);
        this.emitG(_v0, _v2.set(Math.cos(ang) * 0.6, 0.5, -Math.sin(ang) * 0.6), { life: 1.1, size0: 0.16, size1: 0.0, color: a.color, alpha: 0.85, fadeIn: 0.3 });
      }
      if (a.stopping && a.fade <= 0) {
        this.group.remove(a.ring.mesh);
        a.ring.dispose();
        this.auras.splice(i, 1);
      }
    }
  }

  /** Heilung: aufsteigende grün-goldene Funken und ein Lichtring */
  heal(at: THREE.Vector3): void {
    if (this.disposed) return;
    this.ringPulse(at, 0.2, 0.9, 0.6, '#80ff9a');
    const c0 = at.clone();
    this.tasks.push({
      t: 0,
      dur: 0.7,
      step: (dt, t) => {
        const k = Math.max(1, Math.round(this.n(70) * dt));
        for (let i = 0; i < k; i++) {
          const a = Math.random() * Math.PI * 2 + t * 6;
          const r = 0.25 + Math.random() * 0.3;
          _v0.set(c0.x + Math.cos(a) * r, c0.y + 0.05 + Math.random() * 0.4, c0.z + Math.sin(a) * r);
          this.emitG(_v0, _v1.set(-Math.sin(a) * 0.4, 1.3 + Math.random() * 0.8, Math.cos(a) * 0.4), { life: 0.9, size0: 0.13, size1: 0.0, color: tmpC.set(Math.random() < 0.5 ? '#a0ffb0' : '#fff0a0'), color1: tmpC2.set('#60ff80'), drag: 1, fadeIn: 0.2 });
        }
      },
    });
  }

  /** Stärkung: Funkenspirale um das Ziel */
  buff(target: THREE.Object3D, color: THREE.ColorRepresentation): void {
    if (this.disposed) return;
    const c = new THREE.Color(color);
    const box = new THREE.Box3().setFromObject(target);
    const h = Math.min(3, Math.max(0.4, box.isEmpty() ? 1.7 : box.max.y - box.min.y));
    target.getWorldPosition(_v1);
    this.ringPulse(_v1, 0.2, 0.9, 0.5, c);
    this.tasks.push({
      t: 0,
      dur: 1.0,
      step: (_dt, t) => {
        target.getWorldPosition(_v1);
        for (let i = 0; i < 3; i++) {
          const a = t * 9 + (i / 3) * Math.PI * 2;
          const y = (t / 1.0) * h;
          _v0.set(_v1.x + Math.cos(a) * 0.45, _v1.y + y, _v1.z + Math.sin(a) * 0.45);
          this.emitG(_v0, _v2.set(0, 0.4, 0), { life: 0.5, size0: 0.14, size1: 0.0, color: c });
        }
      },
    });
  }

  /** Teleport (Nebelschritt): Nebel am Start, Erscheinen am Ziel */
  teleport(from: THREE.Vector3, to: THREE.Vector3): void {
    if (this.disposed) return;
    const puff = (p: THREE.Vector3, inward: boolean) => {
      for (let i = 0; i < this.n(26); i++) {
        const d = rdir(_v0);
        d.y = Math.abs(d.y);
        const start = _v1.copy(p).addScaledVector(d, inward ? 0.8 : 0.1).add(_v2.set(0, 0.9, 0));
        this.emitS(start, d.multiplyScalar(inward ? -0.8 : 1.2), { life: 0.9, size0: 0.25, size1: 0.6, color: tmpC.set('#d8d0ff'), alpha: 0.45, drag: 2, fadeIn: 0.2 });
      }
      for (let i = 0; i < this.n(18); i++) this.emitG(_v1.copy(p).add(_v2.set(rnd(0.3), 0.3 + Math.random() * 1.4, rnd(0.3))), rdir(_v0).multiplyScalar(inward ? 0.5 : 1.5), { life: 0.6, size0: 0.1, size1: 0.0, color: tmpC.set('#c0b0ff') });
    };
    puff(from, true);
    const t0 = to.clone();
    this.tasks.push({ t: 0, dur: 0.18, step: () => undefined, done: () => puff(t0, false) });
  }

  // ───────────── Bodenmarkierungen ─────────────

  /** Flächenvorschau (Kugel = Kreis, Kegel = Sektor); null blendet aus */
  aoePreview(p: AoePreviewSpec | null): void {
    if (!p) {
      this.aoeFill.mesh.visible = false;
      this.aoeEdge.mesh.visible = false;
      return;
    }
    const g = this.groundAt(p.center);
    const col = new THREE.Color(p.color);
    this.aoeFill.mat.uniforms.uColor.value.copy(col);
    this.aoeEdge.mat.uniforms.uColor.value.copy(col);
    this.aoeFill.mat.uniforms.uOpacity.value = 1;
    this.aoeEdge.mat.uniforms.uOpacity.value = 1;
    const pts = this.tmpPts;
    pts.length = 0;
    if (p.shape === 'sphere') {
      this.aoeFill.set(p.center, p.radius, 0, Math.PI * 2, g, 0.04);
      ringPoints(p.center, p.radius, 63, g, pts);
      this.aoeEdge.set(pts, 0.12, true, 0.05);
    } else {
      const d = (p.dir ?? Z).clone().setY(0);
      if (d.lengthSq() < 1e-6) d.copy(Z);
      d.normalize();
      const yaw = Math.atan2(d.x, d.z);
      const half = (p.angle ?? 0.925) / 2;
      this.aoeFill.set(p.center, p.radius, yaw - half, yaw + half, g, 0.04);
      pts.push(new THREE.Vector3(p.center.x, g(p.center.x, p.center.z), p.center.z));
      for (let i = 0; i <= 24; i++) {
        const a = yaw - half + (2 * half * i) / 24;
        const x = p.center.x + Math.sin(a) * p.radius, z = p.center.z + Math.cos(a) * p.radius;
        pts.push(new THREE.Vector3(x, g(x, z), z));
      }
      this.aoeEdge.set(pts, 0.1, true, 0.05);
    }
  }

  /** Bewegungsreichweite als gestrichelter Ring; null blendet aus */
  moveRing(center: THREE.Vector3 | null, radius: number): void {
    if (!center || radius <= 0.05) {
      this.move.mesh.visible = false;
      return;
    }
    this.move.mat.uniforms.uColor.value.set('#8ec8ff');
    this.move.mat.uniforms.uOpacity.value = 0.85;
    const pts = ringPoints(center, radius, 96, this.groundAt(center), this.tmpPts);
    this.move.set(pts, 0.09, true, 0.05);
  }

  /** Zielmarkierung unter einem Objekt (folgt ihm); null blendet aus */
  targetRing(target: THREE.Object3D | null, radius: number, color: THREE.ColorRepresentation): void {
    this.targetObj = target;
    this.targetR = radius;
    this.target.mat.uniforms.uColor.value.set(color);
    if (!target) this.target.mesh.visible = false;
  }

  /** Geplanter Weg als gestrichelte Linie; null blendet aus */
  pathLine(points: THREE.Vector3[] | null): void {
    if (!points || points.length < 2) {
      this.path.mesh.visible = false;
      return;
    }
    // gleichmäßig unterteilen und an den Boden legen
    const pts = this.tmpPts;
    pts.length = 0;
    const g = this.groundAt(points[0]);
    for (let i = 0; i < points.length - 1; i++) {
      const a = points[i], b = points[i + 1];
      const n = Math.max(1, Math.ceil(a.distanceTo(b) / 0.35));
      for (let k = 0; k < n; k++) {
        const t = k / n;
        const x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t;
        pts.push(new THREE.Vector3(x, this.ground ? g(x, z) : a.y + (b.y - a.y) * t, z));
        if (pts.length >= 254) break;
      }
    }
    const last = points[points.length - 1];
    pts.push(new THREE.Vector3(last.x, this.ground ? g(last.x, last.z) : last.y, last.z));
    this.path.mat.uniforms.uColor.value.set('#f0e0a0');
    this.path.mat.uniforms.uOpacity.value = 0.9;
    this.path.set(pts, 0.1, false, 0.06);
  }

  // ───────────── Hilfseffekte ─────────────

  private shell(at: THREE.Vector3, r0: number, r1: number, dur: number, color: THREE.ColorRepresentation, op: number): void {
    let s = this.shells.find((x) => !x.active && !x.flat);
    if (!s) {
      const mat = shellMaterial();
      const mesh = new THREE.Mesh(this.sphereGeo, mat);
      mesh.frustumCulled = false;
      mesh.renderOrder = 12;
      this.group.add(mesh);
      s = { mesh, mat, t: 0, dur, r0, r1, op, active: false, flat: false };
      this.shells.push(s);
    }
    this.startShell(s, at, r0, r1, dur, op);
    (s.mat as THREE.ShaderMaterial).uniforms.uColor.value.set(color);
  }

  private ringPulse(at: THREE.Vector3, r0: number, r1: number, dur: number, color: THREE.ColorRepresentation): void {
    let s = this.shells.find((x) => !x.active && x.flat);
    if (!s) {
      const mat = new THREE.MeshBasicMaterial({ map: this.ringTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false });
      mat.name = 'fx-ring';
      const mesh = new THREE.Mesh(this.ringGeo, mat);
      mesh.frustumCulled = false;
      mesh.renderOrder = 10;
      this.group.add(mesh);
      s = { mesh, mat, t: 0, dur, r0, r1, op: 1, active: false, flat: true };
      this.shells.push(s);
    }
    const g = this.ground ? this.ground(at.x, at.z) + 0.06 : at.y + 0.04;
    this.startShell(s, _v0.set(at.x, g, at.z), r0, r1, dur, 1);
    (s.mat as THREE.MeshBasicMaterial).color.set(color);
  }

  private startShell(s: Shell, at: THREE.Vector3, r0: number, r1: number, dur: number, op: number): void {
    s.active = true;
    s.t = 0;
    s.dur = dur;
    s.r0 = r0;
    s.r1 = r1;
    s.op = op;
    s.mesh.visible = true;
    s.mesh.position.copy(at);
    s.mesh.scale.setScalar(r0);
  }

  private updateShells(dt: number): void {
    for (const s of this.shells) {
      if (!s.active) continue;
      s.t += dt;
      const u = Math.min(1, s.t / s.dur);
      const e = 1 - Math.pow(1 - u, 2.2);
      s.mesh.scale.setScalar(s.r0 + (s.r1 - s.r0) * e);
      const o = s.op * (1 - u) * Math.min(1, s.t / 0.04);
      if (s.flat) (s.mat as THREE.MeshBasicMaterial).opacity = o;
      else (s.mat as THREE.ShaderMaterial).uniforms.uOpacity.value = o;
      if (u >= 1) {
        s.active = false;
        s.mesh.visible = false;
      }
    }
  }

  // ───────────── Schleife ─────────────

  update(dt: number): void {
    if (this.disposed) return;
    dt = Math.min(Math.max(dt, 0), 0.1);
    this.time += dt;
    for (let i = this.tasks.length - 1; i >= 0; i--) {
      const k = this.tasks[i];
      k.t += dt;
      k.step(dt, k.t, Math.min(1, k.t / k.dur));
      if (k.t >= k.dur) {
        this.tasks.splice(i, 1);
        k.done?.();
      }
    }
    this.updateProjectiles(dt);
    this.updateBeams(dt);
    this.updateShells(dt);
    this.updateAuras(dt);
    // Zielring folgt dem Ziel
    if (this.targetObj) {
      this.targetObj.getWorldPosition(_v1);
      const pts = ringPoints(_v1, this.targetR * (1 + 0.05 * Math.sin(this.time * 4)), 48, this.groundAt(_v1), this.tmpPts, this.time * 0.8);
      this.target.set(pts, 0.11, true, 0.06);
      this.target.mat.uniforms.uOpacity.value = 0.95;
    }
    // feste Reihenfolge ohne Hilfsarray (keine Allokation pro Bild)
    this.aoeFill.mat.uniforms.uTime.value = this.time;
    this.aoeEdge.mat.uniforms.uTime.value = this.time;
    this.move.mat.uniforms.uTime.value = this.time;
    this.target.mat.uniforms.uTime.value = this.time;
    this.path.mat.uniforms.uTime.value = this.time;
    this.glow.update(dt);
    this.smoke.update(dt);
  }

  /** Anzahl aktiver Partikel/Elemente (Diagnose) */
  get stats(): { particles: number; projectiles: number; beams: number; auras: number; tasks: number } {
    return { particles: this.glow.active + this.smoke.active, projectiles: this.projs.length, beams: this.beams.filter((b) => b.active).length, auras: this.auras.length, tasks: this.tasks.length };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    // offene Geschosse/Strahlen auflösen, damit wartende Abläufe weiterlaufen
    for (const p of this.projs) p.resolve();
    this.projs.length = 0;
    for (const k of this.tasks) k.done?.();
    this.tasks.length = 0;
    for (const a of this.auras) a.ring.dispose();
    this.auras.length = 0;
    for (const b of this.beams) {
      if (b.owned) b.mesh.geometry.dispose();
      b.mat.dispose();
    }
    this.beams.length = 0;
    for (const s of this.shells) s.mat.dispose();
    this.shells.length = 0;
    for (const g of this.meshGeo.values()) g.dispose();
    this.meshGeo.clear();
    this.meshPool.clear();
    this.missileMat.dispose();
    this.beamGeo.dispose();
    this.sphereGeo.dispose();
    this.ringGeo.dispose();
    this.ringTex.dispose();
    for (const m of [this.aoeFill, this.aoeEdge, this.move, this.target, this.path]) m.dispose();
    this.glow.dispose();
    this.smoke.dispose();
    this.scene.remove(this.group);
    this.group.clear();
  }
}
