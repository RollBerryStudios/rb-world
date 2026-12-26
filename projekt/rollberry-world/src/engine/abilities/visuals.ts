import * as THREE from 'three';
import { ParticleSystem } from '../fx/particles';

/**
 * Eigene Effekte der Fähigkeiten (ergänzt CombatFx): Lichtkugel (PointLight aus einem kleinen Pool),
 * Lichtkuppel, Rauchschleier, Flimmern, Staubspur, Notenpartikel, Wurfgeschosse (Stein, Köder),
 * Leuchtspur der Fährtensicht und Klangwellen des Echos. Feste Pufferpools, keine Allokation je Bild.
 */

const _v0 = new THREE.Vector3();
const _v1 = new THREE.Vector3();
const _c0 = new THREE.Color();
const _c1 = new THREE.Color();

type Ground = (x: number, z: number) => number;

interface Note {
  sprite: THREE.Sprite;
  life: number;
  max: number;
  vx: number;
  vy: number;
  vz: number;
  sway: number;
}

interface Thrown {
  obj: THREE.Object3D;
  from: THREE.Vector3;
  to: THREE.Vector3;
  t: number;
  dur: number;
  arc: number;
  spin: number;
  land: () => void;
  keep: number;
}

interface Prop {
  obj: THREE.Object3D;
  life: number;
  max: number;
}

interface Ring {
  x: number;
  y: number;
  z: number;
  r0: number;
  r1: number;
  t: number;
  dur: number;
  color: THREE.Color;
  acc: number;
}

function radialTexture(inner: string, outer: string): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, inner);
  gr.addColorStop(0.35, outer);
  gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function noteTexture(glyph: string): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  g.font = 'bold 50px Georgia, serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.shadowColor = 'rgba(255,240,200,0.9)';
  g.shadowBlur = 8;
  g.fillStyle = '#fff6e0';
  g.fillText(glyph, 32, 34);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const DOME_VERT = /* glsl */ `
varying vec3 vN;
varying vec3 vV;
varying float vY;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vN = normalize(normalMatrix * normal);
  vV = normalize(-mv.xyz);
  vY = position.y;
  gl_Position = projectionMatrix * mv;
}
`;
const DOME_FRAG = /* glsl */ `
uniform vec3 uColor;
uniform float uOpacity;
uniform float uTime;
varying vec3 vN;
varying vec3 vV;
varying float vY;
void main() {
  float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.0);
  float band = smoothstep(0.82, 1.0, sin(vY * 9.0 - uTime * 2.6));
  float a = (0.05 + f * 0.75 + band * 0.12) * uOpacity;
  gl_FragColor = vec4(uColor * (0.6 + f * 1.2 + band * 0.4) * a, a);
}
`;

export class AbilityVisuals {
  readonly group = new THREE.Group();
  private glow: ParticleSystem;
  private smoke: ParticleSystem;
  private notes: Note[] = [];
  private noteMats: THREE.SpriteMaterial[];
  private noteNext = 0;
  private thrown: Thrown[] = [];
  private props: Prop[] = [];
  private rings: Ring[] = [];
  private time = 0;
  private q: number;
  // Lichtkugel
  private orb: THREE.Group;
  /** Licht der Kugel (Stärke/Reichweite) – gezeichnet über einen Platz des Punktlicht-Pools (`orbLightState`) */
  private orbIntensity = 0;
  private orbRadius = 10;
  private orbHalo: THREE.Sprite;
  private orbOn = false;
  private orbFade = 0;
  private orbPos = new THREE.Vector3();
  private orbInit = false;
  // Lichtkuppel
  private dome: THREE.Mesh;
  private domeMat: THREE.ShaderMaterial;
  private domeOn = false;
  private domeFade = 0;
  // Dauerwirkungen an der Spielfigur
  private veil = false;
  private shimmer = false;
  private dust = false;
  private sparkle = false;
  private accVeil = 0;
  private accShimmer = 0;
  private accDust = 0;
  private accSparkle = 0;
  // Fährtensicht
  private trail: THREE.Vector3[] | null = null;
  private trailLen: number[] = [];
  private trailHead = 0;
  private trailAcc = 0;
  private hidden: { x: number; z: number }[] = [];
  private hiddenAcc = 0;
  private echoAcc = 0;
  private stoneGeo = new THREE.IcosahedronGeometry(0.07, 0);
  private stoneMat = new THREE.MeshStandardMaterial({ color: '#8a8478', roughness: 0.95, flatShading: true });
  private meatGeo = new THREE.SphereGeometry(0.12, 8, 6);
  private meatMat = new THREE.MeshStandardMaterial({ color: '#8a2e26', roughness: 0.7, emissive: new THREE.Color('#200606') });
  private lastMove = new THREE.Vector3();

  constructor(scene: THREE.Scene, quality: 'low' | 'medium' | 'high' | 'ultra' = 'medium') {
    this.q = quality === 'low' ? 0.5 : quality === 'medium' ? 0.75 : 1;
    this.group.name = 'ability-fx';
    this.glow = new ParticleSystem(Math.round(700 * this.q) + 120, true);
    this.smoke = new ParticleSystem(Math.round(420 * this.q) + 80, false);
    this.group.add(this.glow.points, this.smoke.points);
    // Noten
    this.noteMats = ['♪', '♫'].map((g) => {
      const m = new THREE.SpriteMaterial({ map: noteTexture(g), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: true });
      m.name = 'ability-note';
      return m;
    });
    for (let i = 0; i < 18; i++) {
      const s = new THREE.Sprite(this.noteMats[i % 2].clone());
      s.visible = false;
      s.renderOrder = 13;
      this.group.add(s);
      this.notes.push({ sprite: s, life: 0, max: 1, vx: 0, vy: 0, vz: 0, sway: 0 });
    }
    // Lichtkugel: Kern und Halo; ihr Punktlicht ist ein Platz im Licht-Pool der Welt (feste Lichterzahl im Shader)
    this.orb = new THREE.Group();
    this.orb.name = 'light-orb';
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.09, 14, 10), new THREE.MeshBasicMaterial({ color: '#fff4cc' }));
    this.orbHalo = new THREE.Sprite(new THREE.SpriteMaterial({ map: radialTexture('rgba(255,248,220,1)', 'rgba(255,200,110,0.45)'), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.orbHalo.scale.setScalar(0.9);
    this.orb.add(core, this.orbHalo);
    this.orb.visible = false;
    this.group.add(this.orb);
    // Lichtkuppel
    this.domeMat = new THREE.ShaderMaterial({
      uniforms: { uColor: { value: new THREE.Color('#ffe7a0') }, uOpacity: { value: 0 }, uTime: { value: 0 } },
      vertexShader: DOME_VERT,
      fragmentShader: DOME_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.domeMat.name = 'sanctuary-dome';
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), this.domeMat);
    this.dome.visible = false;
    this.dome.renderOrder = 14;
    this.group.add(this.dome);
    scene.add(this.group);
  }

  setViewport(heightPx: number, fovDeg: number): void {
    this.glow.setViewport(heightPx, fovDeg);
    this.smoke.setViewport(heightPx, fovDeg);
  }

  private n(k: number): number {
    return Math.max(1, Math.round(k * this.q));
  }

  // ───────────── Dauerwirkungen ─────────────

  setOrb(on: boolean, lightRadius = 10): void {
    this.orbOn = on;
    this.orbRadius = lightRadius;
  }

  /** Punktlicht der Lichtkugel für den Licht-Pool (Intensität 0 = aus) */
  orbLightState(): { pos: THREE.Vector3; intensity: number; distance: number } {
    return { pos: this.orbPos, intensity: this.orb.visible ? this.orbIntensity : 0, distance: this.orbRadius };
  }

  setDome(on: boolean, radius = 1.8): void {
    this.domeOn = on;
    this.dome.scale.setScalar(radius);
  }

  /** Rauchschleier (Schatten), Flimmern (Tarnmantel), Staubspur (Unaufhaltsam), Funkeln (Inspiration) */
  setPlayerEffects(e: { veil: boolean; shimmer: boolean; dust: boolean; sparkle: boolean }): void {
    this.veil = e.veil;
    this.shimmer = e.shimmer;
    this.dust = e.dust;
    this.sparkle = e.sparkle;
  }

  setTrail(points: THREE.Vector3[] | null): void {
    const fresh = !this.trail;
    this.trail = points && points.length >= 2 ? points : null;
    if (fresh && this.trail) this.trailAcc = 40;
    this.trailLen = [];
    if (!this.trail) return;
    let acc = 0;
    this.trailLen.push(0);
    for (let i = 1; i < this.trail.length; i++) {
      acc += this.trail[i].distanceTo(this.trail[i - 1]);
      this.trailLen.push(acc);
    }
  }

  setHiddenSpots(spots: { x: number; z: number }[]): void {
    this.hidden = spots;
  }

  get orbPosition(): THREE.Vector3 {
    return this.orbPos;
  }

  // ───────────── Einmalige Effekte ─────────────

  /** Wachsender Partikelring am Boden (Besänftigen, Melodie, Echo) */
  ring(center: THREE.Vector3, r0: number, r1: number, dur: number, color: THREE.ColorRepresentation): void {
    this.rings.push({ x: center.x, y: center.y, z: center.z, r0, r1, t: 0, dur, color: new THREE.Color(color), acc: 0 });
  }

  /** Noten steigen um einen Punkt auf */
  notesAt(center: THREE.Vector3, count: number, color: THREE.ColorRepresentation, spread = 0.8): void {
    _c0.set(color);
    for (let i = 0; i < count; i++) {
      const n = this.notes[this.noteNext];
      this.noteNext = (this.noteNext + 1) % this.notes.length;
      const a = Math.random() * Math.PI * 2;
      const r = spread * (0.3 + Math.random() * 0.7);
      n.sprite.position.set(center.x + Math.cos(a) * r, center.y + 0.6 + Math.random() * 0.8, center.z + Math.sin(a) * r);
      (n.sprite.material as THREE.SpriteMaterial).color.copy(_c0);
      n.sprite.visible = true;
      n.max = n.life = 1.4 + Math.random() * 0.8;
      n.vx = Math.cos(a) * 0.25;
      n.vz = Math.sin(a) * 0.25;
      n.vy = 0.55 + Math.random() * 0.35;
      n.sway = Math.random() * 6;
    }
  }

  /** Dichte Rauchwolke (Rauchbombe/Rauchkugel) */
  smokeCloud(center: THREE.Vector3, radius: number): void {
    for (let i = 0; i < this.n(70); i++) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.random() * radius * 0.35;
      _v0.set(center.x + Math.cos(a) * r, center.y + 0.2 + Math.random() * 1.2, center.z + Math.sin(a) * r);
      _v1.set(Math.cos(a) * (1 + Math.random() * radius * 0.35), 0.3 + Math.random() * 0.6, Math.sin(a) * (1 + Math.random() * radius * 0.35));
      const g = 0.32 + Math.random() * 0.12;
      this.smoke.emit(_v0.x, _v0.y, _v0.z, _v1.x, _v1.y, _v1.z, { life: 3.5 + Math.random() * 2.5, size0: 0.8, size1: 2.6 + radius * 0.15, color: _c0.setRGB(g, g, g * 1.04), color1: _c1.setRGB(g * 0.8, g * 0.8, g * 0.85), alpha: 0.55, drag: 1.1, fadeIn: 0.12 });
    }
    for (let i = 0; i < this.n(16); i++) this.glow.emit(center.x, center.y + 0.3, center.z, (Math.random() - 0.5) * 3, Math.random() * 2, (Math.random() - 0.5) * 3, { life: 0.3, size0: 0.12, size1: 0, color: _c0.set('#ffcf80'), drag: 2 });
  }

  /** Funkeln an einem Punkt (Treffer, Verstecke) */
  sparkleAt(p: THREE.Vector3, color: THREE.ColorRepresentation, count = 8, spread = 0.4): void {
    _c0.set(color);
    for (let i = 0; i < count; i++) {
      this.glow.emit(p.x + (Math.random() - 0.5) * spread, p.y + Math.random() * spread, p.z + (Math.random() - 0.5) * spread, (Math.random() - 0.5) * 0.4, 0.3 + Math.random() * 0.5, (Math.random() - 0.5) * 0.4, { life: 0.9 + Math.random() * 0.5, size0: 0.11, size1: 0, color: _c0, alpha: 0.9, fadeIn: 0.2 });
    }
  }

  /** Staubwolke beim Aufschlag */
  dustPuff(p: THREE.Vector3, size = 1): void {
    for (let i = 0; i < this.n(10); i++) {
      this.smoke.emit(p.x, p.y + 0.05, p.z, (Math.random() - 0.5) * 1.2 * size, 0.2 + Math.random() * 0.4, (Math.random() - 0.5) * 1.2 * size, { life: 0.9, size0: 0.12 * size, size1: 0.45 * size, color: _c0.set('#8a7e6a'), alpha: 0.4, drag: 2.2 });
    }
  }

  /** Wurf (Stein, Köder) in einem Bogen; `land` beim Aufschlag. keep > 0: liegt danach so lange (s) am Boden */
  throwObject(kind: 'stone' | 'meat', from: THREE.Vector3, to: THREE.Vector3, land: () => void, keep = 0): void {
    const obj = new THREE.Mesh(kind === 'stone' ? this.stoneGeo : this.meatGeo, kind === 'stone' ? this.stoneMat : this.meatMat);
    if (kind === 'meat') obj.scale.set(1.3, 0.7, 1);
    obj.castShadow = true;
    obj.position.copy(from);
    this.group.add(obj);
    const d = from.distanceTo(to);
    this.thrown.push({ obj, from: from.clone(), to: to.clone(), t: 0, dur: Math.max(0.35, Math.min(1.1, d / 14)), arc: Math.min(3.2, 0.6 + d * 0.18), spin: 8 + Math.random() * 6, land, keep });
  }

  /** Wellen um den wandernden Klang des Echos */
  echoPulse(points: readonly { x: number; z: number }[], groundAt: Ground, dt: number): void {
    if (!points.length) {
      this.echoAcc = 0;
      return;
    }
    this.echoAcc -= dt;
    if (this.echoAcc > 0) return;
    this.echoAcc = 0.45;
    for (const p of points) {
      _v0.set(p.x, groundAt(p.x, p.z) + 0.6, p.z);
      this.ring(_v0, 0.2, 2.2, 0.7, '#c8a8ff');
      if (Math.random() < 0.6) this.notesAt(_v0, 1, '#d8c0ff', 0.5);
    }
  }

  // ───────────── Bild ─────────────

  update(dt: number, player: THREE.Vector3, groundAt: Ground): void {
    this.time += dt;
    const t = this.time;
    // Lichtkugel
    this.orbFade = Math.max(0, Math.min(1, this.orbFade + (this.orbOn ? dt * 2 : -dt * 1.5)));
    this.orb.visible = this.orbFade > 0.001;
    if (this.orb.visible) {
      const tx = player.x + Math.sin(t * 0.7) * 0.55, tz = player.z + Math.cos(t * 0.7) * 0.55, ty = player.y + 2.05 + Math.sin(t * 1.9) * 0.08;
      if (!this.orbInit) {
        this.orbPos.set(tx, ty, tz);
        this.orbInit = true;
      }
      const k = 1 - Math.exp(-dt * 4);
      this.orbPos.x += (tx - this.orbPos.x) * k;
      this.orbPos.y += (ty - this.orbPos.y) * k;
      this.orbPos.z += (tz - this.orbPos.z) * k;
      this.orb.position.copy(this.orbPos);
      const flick = 0.94 + 0.06 * Math.sin(t * 7.3) * Math.sin(t * 3.1);
      this.orbIntensity = 7 * this.orbFade * flick;
      this.orbHalo.scale.setScalar((0.7 + 0.12 * Math.sin(t * 2.3)) * (0.4 + 0.6 * this.orbFade));
      if (Math.random() < dt * 10) this.glow.emit(this.orbPos.x, this.orbPos.y, this.orbPos.z, (Math.random() - 0.5) * 0.2, -0.15, (Math.random() - 0.5) * 0.2, { life: 0.8, size0: 0.05, size1: 0, color: _c0.set('#ffe6a8'), alpha: 0.8 });
    } else {
      this.orbInit = false;
      this.orbIntensity = 0;
    }
    // Lichtkuppel
    this.domeFade = Math.max(0, Math.min(1, this.domeFade + (this.domeOn ? dt * 3 : -dt * 2)));
    this.dome.visible = this.domeFade > 0.001;
    if (this.dome.visible) {
      this.dome.position.set(player.x, groundAt(player.x, player.z) - 0.05, player.z);
      this.domeMat.uniforms.uOpacity.value = this.domeFade * (0.85 + 0.15 * Math.sin(t * 4));
      this.domeMat.uniforms.uTime.value = t;
    }
    // Dauerwirkungen
    const gy = groundAt(player.x, player.z);
    const moving = this.lastMove.distanceToSquared(player) > 0.0004;
    const speed = this.lastMove.distanceTo(player) / Math.max(dt, 1e-3);
    this.lastMove.copy(player);
    if (this.veil) {
      this.accVeil += dt * this.n(16);
      while (this.accVeil >= 1) {
        this.accVeil--;
        const a = Math.random() * Math.PI * 2, r = 0.25 + Math.random() * 0.4;
        this.smoke.emit(player.x + Math.cos(a) * r, gy + 0.2 + Math.random() * 1.4, player.z + Math.sin(a) * r, Math.cos(a) * 0.15, 0.25, Math.sin(a) * 0.15, { life: 1.4, size0: 0.25, size1: 0.7, color: _c0.set('#2c2a3a'), alpha: 0.32, drag: 1, fadeIn: 0.3 });
      }
    }
    if (this.shimmer) {
      this.accShimmer += dt * this.n(26);
      while (this.accShimmer >= 1) {
        this.accShimmer--;
        const a = Math.random() * Math.PI * 2, r = 0.3 + Math.random() * 0.15;
        this.glow.emit(player.x + Math.cos(a) * r, gy + 0.1 + Math.random() * 1.7, player.z + Math.sin(a) * r, 0, 0.12, 0, { life: 0.5 + Math.random() * 0.4, size0: 0.06, size1: 0, color: _c0.set(Math.random() < 0.5 ? '#c8f0b8' : '#e8f8ff'), alpha: 0.6, fadeIn: 0.4 });
      }
    }
    if (this.dust && moving && speed > 1.5) {
      this.accDust += dt * this.n(22);
      while (this.accDust >= 1) {
        this.accDust--;
        this.smoke.emit(player.x + (Math.random() - 0.5) * 0.5, gy + 0.08, player.z + (Math.random() - 0.5) * 0.5, (Math.random() - 0.5) * 0.6, 0.35 + Math.random() * 0.3, (Math.random() - 0.5) * 0.6, { life: 1.1, size0: 0.2, size1: 0.75, color: _c0.set('#9a8668'), alpha: 0.38, drag: 1.6 });
      }
    }
    if (this.sparkle) {
      this.accSparkle += dt * this.n(12);
      while (this.accSparkle >= 1) {
        this.accSparkle--;
        const a = Math.random() * Math.PI * 2;
        this.glow.emit(player.x + Math.cos(a) * 0.35, gy + 0.1, player.z + Math.sin(a) * 0.35, Math.cos(a) * 0.1, 0.9 + Math.random() * 0.6, Math.sin(a) * 0.1, { life: 0.8, size0: 0.08, size1: 0, color: _c0.set('#ffd860'), alpha: 0.9 });
      }
    }
    // Leuchtspur
    if (this.trail) this.updateTrail(dt, player);
    if (this.hidden.length) {
      this.hiddenAcc -= dt;
      if (this.hiddenAcc <= 0) {
        this.hiddenAcc = 0.35;
        for (const h of this.hidden) {
          if (Math.hypot(h.x - player.x, h.z - player.z) > 30) continue;
          this.sparkleAt(_v0.set(h.x, groundAt(h.x, h.z) + 0.15, h.z), '#b8ffa0', 3, 0.6);
        }
      }
    }
    // Ringe
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.t += dt;
      const k = Math.min(1, r.t / r.dur);
      const rad = r.r0 + (r.r1 - r.r0) * (1 - (1 - k) * (1 - k));
      r.acc += dt * this.n(90 + r.r1 * 12);
      while (r.acc >= 1) {
        r.acc--;
        const a = Math.random() * Math.PI * 2;
        this.glow.emit(r.x + Math.cos(a) * rad, r.y + 0.05 + Math.random() * 0.25, r.z + Math.sin(a) * rad, Math.cos(a) * 0.6, 0.3 + Math.random() * 0.3, Math.sin(a) * 0.6, { life: 0.6, size0: 0.12, size1: 0, color: r.color, alpha: 0.85 * (1 - k * 0.5) });
      }
      if (r.t >= r.dur) this.rings.splice(i, 1);
    }
    // Noten
    for (const n of this.notes) {
      if (!n.sprite.visible) continue;
      n.life -= dt;
      if (n.life <= 0) {
        n.sprite.visible = false;
        continue;
      }
      const k = n.life / n.max;
      n.sprite.position.x += (n.vx + Math.sin(t * 3 + n.sway) * 0.25) * dt;
      n.sprite.position.y += n.vy * dt;
      n.sprite.position.z += n.vz * dt;
      const s = 0.26 * (k > 0.85 ? (1 - k) / 0.15 : 1);
      n.sprite.scale.setScalar(Math.max(0.01, s));
      (n.sprite.material as THREE.SpriteMaterial).opacity = Math.min(1, k * 1.6);
    }
    // Würfe
    for (let i = this.thrown.length - 1; i >= 0; i--) {
      const w = this.thrown[i];
      if (w.t < w.dur) {
        w.t += dt;
        const k = Math.min(1, w.t / w.dur);
        w.obj.position.lerpVectors(w.from, w.to, k);
        w.obj.position.y += w.arc * 4 * k * (1 - k);
        w.obj.rotation.x += w.spin * dt;
        w.obj.rotation.z += w.spin * 0.6 * dt;
        if (k >= 1) {
          w.obj.position.copy(w.to);
          w.obj.rotation.set(0, Math.random() * 6, 0);
          this.dustPuff(w.to, 0.8);
          try {
            w.land();
          } catch (e) {
            console.error('Fähigkeit: Fehler beim Aufschlag', e);
          }
          if (w.keep > 0) this.props.push({ obj: w.obj, life: w.keep, max: w.keep });
          else this.group.remove(w.obj);
          this.thrown.splice(i, 1);
        }
      }
    }
    for (let i = this.props.length - 1; i >= 0; i--) {
      const p = this.props[i];
      p.life -= dt;
      if (p.life < 1) p.obj.scale.multiplyScalar(Math.max(0.0001, 1 - dt * 2.5));
      if (p.life <= 0) {
        this.group.remove(p.obj);
        this.props.splice(i, 1);
      }
    }
    this.glow.update(dt);
    this.smoke.update(dt);
  }

  private updateTrail(dt: number, player: THREE.Vector3): void {
    const pts = this.trail!;
    const total = this.trailLen[this.trailLen.length - 1];
    if (total < 0.5) return;
    const at = (s: number, out: THREE.Vector3): THREE.Vector3 => {
      const L = this.trailLen;
      let i = 1;
      while (i < L.length - 1 && L[i] < s) i++;
      const seg = Math.max(1e-6, L[i] - L[i - 1]);
      return out.lerpVectors(pts[i - 1], pts[i], Math.max(0, Math.min(1, (s - L[i - 1]) / seg)));
    };
    // ruhige Spur
    this.trailAcc += dt * Math.min(this.n(150), 24 + total * 3);
    while (this.trailAcc >= 1) {
      this.trailAcc--;
      const s = 0.8 + Math.random() * (total - 0.8);
      at(s, _v0);
      if (_v0.distanceToSquared(player) > 2600) continue;
      this.glow.emit(_v0.x + (Math.random() - 0.5) * 0.25, _v0.y + 0.15 + Math.random() * 0.2, _v0.z + (Math.random() - 0.5) * 0.25, 0, 0.18, 0, { life: 1.5, size0: 0.15, size1: 0.03, color: _c0.set('#a8ff84'), color1: _c1.set('#3aa860'), alpha: 0.9, fadeIn: 0.3 });
    }
    // wandernder Lichtpunkt
    this.trailHead += dt * 7;
    if (this.trailHead > total + 6) this.trailHead = 0;
    if (this.trailHead <= total) {
      at(this.trailHead, _v0);
      for (let i = 0; i < 3; i++) this.glow.emit(_v0.x, _v0.y + 0.3, _v0.z, (Math.random() - 0.5) * 0.3, 0.2, (Math.random() - 0.5) * 0.3, { life: 0.8, size0: 0.32, size1: 0, color: _c0.set('#e8ffd0'), color1: _c1.set('#7ad860'), alpha: 0.95 });
    }
    // Ziel funkelt
    if (Math.random() < dt * 6) this.sparkleAt(at(total, _v1), '#d8ffb0', 3, 0.7);
  }

  /** Alles Laufende beenden (Bereichswechsel, Neustart) */
  clear(): void {
    this.setOrb(false);
    this.orbFade = 0;
    this.setDome(false);
    this.domeFade = 0;
    this.setPlayerEffects({ veil: false, shimmer: false, dust: false, sparkle: false });
    this.setTrail(null);
    this.hidden = [];
    for (const w of this.thrown) this.group.remove(w.obj);
    for (const p of this.props) this.group.remove(p.obj);
    this.thrown = [];
    this.props = [];
    this.rings = [];
    for (const n of this.notes) n.sprite.visible = false;
    this.glow.clear();
    this.smoke.clear();
  }

  dispose(): void {
    this.clear();
    this.group.parent?.remove(this.group);
    this.glow.dispose();
    this.smoke.dispose();
    this.stoneGeo.dispose();
    this.meatGeo.dispose();
    this.stoneMat.dispose();
    this.meatMat.dispose();
    this.domeMat.dispose();
    this.dome.geometry.dispose();
    for (const n of this.notes) (n.sprite.material as THREE.SpriteMaterial).dispose();
    for (const m of this.noteMats) {
      m.map?.dispose();
      m.dispose();
    }
  }
}
