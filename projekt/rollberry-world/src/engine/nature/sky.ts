import * as THREE from 'three';
import { clamp, mulberry32, smoothstep } from '../../core/math';
import { gradeInput } from '../post/grade';
import { qualityProfile } from '../quality';
import { natureUniforms, nightFactorAt, type Quality } from './uniforms';

/**
 * Himmel & Licht: Farbverlaufs-Kuppel (Shader) mit Sonne, Mond, Sternen, stilisierten Wolken,
 * Nebel in Horizontfarbe, Sonnen-/Mondlicht (DirectionalLight mit Schatten, folgt `focus`) und
 * Hemisphärenlicht. Schreibt Himmels-/Lichtfarben in `natureUniforms` (Wasser, Rauch, Wolken).
 */

type Key = [number, string];

function keyColor(keys: Key[], e: number, out: THREE.Color): THREE.Color {
  if (e <= keys[0][0]) return out.set(keys[0][1]);
  for (let i = 0; i < keys.length - 1; i++) {
    const [e0, c0] = keys[i];
    const [e1, c1] = keys[i + 1];
    if (e <= e1) {
      const t = (e - e0) / (e1 - e0);
      return out.set(c0).lerp(_c.set(c1), t);
    }
  }
  return out.set(keys[keys.length - 1][1]);
}
function keyNum(keys: [number, number][], e: number): number {
  if (e <= keys[0][0]) return keys[0][1];
  for (let i = 0; i < keys.length - 1; i++) {
    const [e0, v0] = keys[i];
    const [e1, v1] = keys[i + 1];
    if (e <= e1) return v0 + (v1 - v0) * ((e - e0) / (e1 - e0));
  }
  return keys[keys.length - 1][1];
}
const _c = new THREE.Color();
const _c2 = new THREE.Color();

// Schlüsselfarben über die Sonnenhöhe e = sin(Elevation) (LOOK N2: goldene Stunde, Abendrot, blaue Stunde)
const ZENITH_AM: Key[] = [[-1, '#03060f'], [-0.3, '#060c1e'], [-0.16, '#0e1a3e'], [-0.08, '#1c2d66'], [-0.02, '#36437e'], [0.03, '#4c5f9c'], [0.12, '#5079ba'], [0.3, '#4a86cc'], [1, '#3b7bcc']];
const ZENITH_PM: Key[] = [[-1, '#03060f'], [-0.3, '#060c1e'], [-0.16, '#0e1a40'], [-0.08, '#1a3072'], [-0.02, '#2e4686'], [0.03, '#4a5c98'], [0.12, '#5276b6'], [0.3, '#4a86cc'], [1, '#3b7bcc']];
const HORIZON_AM: Key[] = [[-1, '#0a1022'], [-0.3, '#0e1730'], [-0.16, '#1e2c58'], [-0.08, '#3e5492'], [-0.03, '#8a6c92'], [0.0, '#e0927a'], [0.04, '#f0ae88'], [0.1, '#f2c49c'], [0.2, '#eccfb0'], [0.3, '#d0d8dc'], [0.42, '#bcd4ea'], [1, '#b2d0ec']];
const HORIZON_PM: Key[] = [[-1, '#0a1022'], [-0.3, '#0e1730'], [-0.16, '#1e2a54'], [-0.08, '#36508e'], [-0.03, '#8a647e'], [0.0, '#ea7e4e'], [0.04, '#f4a060'], [0.1, '#f4bc7c'], [0.2, '#eec898'], [0.3, '#d2d4d0'], [0.42, '#bcd4ea'], [1, '#b2d0ec']];
const SUN_COL: Key[] = [[-0.05, '#ff5a28'], [0.0, '#ff7a3a'], [0.04, '#ff9a50'], [0.1, '#ffbc74'], [0.2, '#ffdaa8'], [0.4, '#fff0dc'], [1, '#fff6ec']];
const HEMI_SKY: Key[] = [[-1, '#5a70ae'], [-0.2, '#5a6eae'], [-0.08, '#5a72c0'], [-0.02, '#7a88bc'], [0.03, '#b49eae'], [0.15, '#c4c8d8'], [0.3, '#c4d2e8'], [1, '#c6dcf6']];
const HEMI_GROUND: Key[] = [[-1, '#2a3246'], [-0.06, '#2e2a36'], [0.05, '#5a4a3a'], [0.3, '#6a5a40'], [1, '#6e5e42']];
const HEMI_I: [number, number][] = [[-1, 1.55], [-0.2, 1.55], [-0.08, 1.55], [-0.02, 1.45], [0.04, 1.3], [0.15, 1.32], [0.35, 1.55], [1, 1.6]];
/** Gürtel der Venus: rosa Band über dem Gegenhorizont in der Dämmerung (Stärke über e) */
const BELT: [number, number][] = [[-0.12, 0], [-0.06, 0.22], [-0.02, 0.55], [0.03, 0.45], [0.09, 0]];

/**
 * Schattenkamera (PERF2): Halbkantenlänge = Anteil von `shadowDistance` (Profil), und das Quadrat ist in
 * Blickrichtung vorgeschoben – vor der Kamera reichen die Schatten so ≈ 1,4·E weit, hinter ihr ≈ 0,6·E, bei
 * gleicher Texeldichte. Die Blickrichtung wird in 16 Sektoren gerastert (mit Hysterese): Drehen der Kamera
 * verschiebt die Karte nur beim Sektorwechsel, sonst bleibt sie (und der Schattenplaner zeichnet nicht neu).
 */
const SHADOW_EXT_FACTOR = 0.6;
const SHADOW_AHEAD = 0.4;
const SHADOW_SECTORS = 16;

/** Halbkantenlänge der Schattenkamera (m) je Qualität */
export function shadowExtent(q: Quality): number {
  return qualityProfile(q).shadowDistance * SHADOW_EXT_FACTOR;
}

/**
 * Sektor der Blickrichtung (0..n-1) mit Hysterese: der alte Sektor bleibt, solange die Richtung weniger als
 * 0,7 Sektorbreiten von seiner Mitte abweicht.
 */
export function shadowSector(dirX: number, dirZ: number, prev: number, n = SHADOW_SECTORS): number {
  const a = Math.atan2(dirZ, dirX);
  const w = (Math.PI * 2) / n;
  if (prev >= 0) {
    let d = a - prev * w;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    if (Math.abs(d) < w * 0.7) return prev;
  }
  return ((Math.round(a / w) % n) + n) % n;
}

export class SkySystem {
  readonly sun: THREE.DirectionalLight;
  readonly hemi: THREE.HemisphereLight;
  nightFactor = 0;
  /** gemeinsame Uniforms (Wasser/Rauch/Wolken lesen hieraus) */
  readonly uniforms = natureUniforms;
  /** Kuppel + Wolken (folgt der Kamera) */
  readonly object = new THREE.Group();
  /** aktuelle Richtung ZUR Sonne (auch unter dem Horizont) */
  readonly sunDirection = new THREE.Vector3();
  readonly moonDirection = new THREE.Vector3();

  private dome: THREE.Mesh;
  private domeMat: THREE.ShaderMaterial;
  private clouds: THREE.Mesh;
  private cloudMat: THREE.ShaderMaterial;
  private cloudGroup = new THREE.Group();
  private fog: THREE.Fog;
  private interior = false;
  private interiorAmbient = new THREE.Color(0xffd8a8);
  private savedBackground: THREE.Scene['background'] = null;
  private quality: Quality = 'high';
  private cloudAngle = 0;
  private time = 0;
  private shadowExt = shadowExtent('high');
  private cloudSpec = CLOUDS.high;
  private sector = -1;
  private tFwd = new THREE.Vector3();
  private tFocus = new THREE.Vector3();
  private lastMinute = 12 * 60;
  // Wiederverwendete Temporärobjekte (keine Allokationen pro Frame)
  private tZen = new THREE.Color();
  private tHor = new THREE.Color();
  private tSun = new THREE.Color();
  private tLit = new THREE.Color();
  private tShade = new THREE.Color();
  private tCam = new THREE.Vector3();
  private tM = new THREE.Matrix4();
  private tX = new THREE.Vector3();
  private tY = new THREE.Vector3();
  private tZ = new THREE.Vector3();
  private tEye = new THREE.Vector3();
  private static readonly ORIGIN = new THREE.Vector3();
  private static readonly UP = new THREE.Vector3(0, 1, 0);
  private static readonly C_NIGHT = new THREE.Color('#3b4766');
  private static readonly C_SHADE_DAY = new THREE.Color('#a6b6cc');
  private static readonly C_SHADE_DUSK = new THREE.Color('#8a6a80');
  private static readonly C_SHADE_NIGHT = new THREE.Color('#121828');
  private static readonly C_MOON = new THREE.Color('#9fb4ec');
  private static readonly C_BELT = new THREE.Color('#d88c9c');

  constructor(private scene: THREE.Scene, private renderer: THREE.WebGLRenderer) {
    this.object.name = 'sky';
    // Licht
    this.sun = new THREE.DirectionalLight(0xffffff, 3);
    this.sun.name = 'sky.sun';
    this.sun.castShadow = true;
    const sh = this.sun.shadow;
    sh.mapSize.set(qualityProfile('high').shadowMapSize, qualityProfile('high').shadowMapSize);
    this.applyShadowExtent();
    sh.camera.near = 1;
    sh.camera.far = 320;
    sh.bias = -0.0004;
    sh.normalBias = 0.035;
    this.hemi = new THREE.HemisphereLight(0xc6dcf6, 0x6e5e42, 1.5);
    this.hemi.name = 'sky.hemi';
    scene.add(this.sun, this.sun.target, this.hemi);
    renderer.shadowMap.enabled = true;

    // Nebel
    if (scene.fog instanceof THREE.Fog) this.fog = scene.fog;
    else {
      this.fog = new THREE.Fog(0xb2d0ec, 40, 380);
      scene.fog = this.fog;
    }

    // Kuppel
    this.domeMat = createDomeMaterial();
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), this.domeMat);
    this.dome.name = 'sky.dome';
    this.dome.scale.setScalar(50);
    this.dome.frustumCulled = false;
    this.dome.renderOrder = -1000;
    this.object.add(this.dome);

    // Wolken
    this.cloudMat = createCloudMaterial();
    this.clouds = new THREE.Mesh(createCloudGeometry(CLOUDS.high.count, CLOUDS.high.detail), this.cloudMat);
    this.clouds.name = 'sky.clouds';
    this.clouds.frustumCulled = false;
    this.clouds.renderOrder = -900;
    this.cloudGroup.add(this.clouds);
    this.object.add(this.cloudGroup);
    scene.add(this.object);
    this.update(this.lastMinute, 0, new THREE.Vector3(), new THREE.PerspectiveCamera());
  }

  setQuality(q: Quality): void {
    this.quality = q;
    const p = qualityProfile(q);
    const size = p.shadowMapSize;
    // Niedrig bleibt ohne Sonnenschatten (wie bisher; spart Schatten-Durchgang und Abfrage je Pixel)
    this.sun.castShadow = q !== 'low' && p.shadowDistance > 0;
    this.shadowExt = shadowExtent(q);
    this.applyShadowExtent();
    if (this.sun.shadow.mapSize.x !== size) {
      this.sun.shadow.mapSize.set(size, size);
      this.sun.shadow.map?.dispose();
      this.sun.shadow.map = null;
    }
    // Normalen-Versatz mit der Texelgröße (Hoch ≈ 4 cm, Mittel ≈ 6 cm): kein Schattenakne, kein Ablösen
    this.sun.shadow.normalBias = Math.max(0.03, ((2 * this.shadowExt) / size) * 0.92);
    // Wolken: Zahl und Unterteilung nach Partikelbudget (transparent, ohne Tiefe – jede Ballenfläche kostet)
    const c = cloudBudget(q);
    if (c.count !== this.cloudSpec.count || c.detail !== this.cloudSpec.detail) {
      this.cloudSpec = c;
      this.clouds.geometry.dispose();
      this.clouds.geometry = createCloudGeometry(c.count, c.detail);
    }
  }

  private applyShadowExtent(): void {
    const c = this.sun.shadow.camera;
    const e = this.shadowExt;
    c.left = -e;
    c.right = e;
    c.top = e;
    c.bottom = -e;
    c.updateProjectionMatrix();
  }

  setInterior(on: boolean, ambientColor?: number): void {
    if (ambientColor !== undefined) this.interiorAmbient.set(ambientColor);
    if (on === this.interior) {
      if (on) this.applyInterior();
      return;
    }
    this.interior = on;
    if (on) {
      this.savedBackground = this.scene.background;
      this.applyInterior();
    } else {
      this.object.visible = true;
      this.scene.background = this.savedBackground;
      this.update(this.lastMinute, 0, this.sun.target.position.clone(), new THREE.PerspectiveCamera());
    }
  }

  private applyInterior() {
    this.object.visible = false;
    // Sonne bleibt sichtbar (Intensität 0): gleiche Lichterzahl innen wie außen → keine Shader-Neukompilierung
    // beim Betreten/Verlassen von Räumen. Die Schattenkarte wird innen nicht neu gezeichnet (ShadowScheduler).
    this.sun.intensity = 0;
    this.hemi.color.copy(this.interiorAmbient);
    this.hemi.groundColor.copy(this.interiorAmbient).multiplyScalar(0.35);
    this.hemi.intensity = 0.6;
    this.fog.near = 1e5;
    this.fog.far = 2e5;
    this.fog.color.set(0x0b0907);
    this.scene.background = new THREE.Color(0x0b0907);
    this.renderer.toneMappingExposure = 1.0;
  }

  update(minuteOfDay: number, dt: number, focus: THREE.Vector3, camera: THREE.Camera): void {
    const m = ((minuteOfDay % 1440) + 1440) % 1440;
    this.lastMinute = m;
    this.time += dt;
    this.nightFactor = nightFactorAt(m);
    const U = natureUniforms;
    U.uNight.value = this.nightFactor;

    // Sonnenbahn: Aufgang 6:00 im Osten (+x), Mittag 13:00 im Süden (+z), Untergang 20:00 im Westen
    let theta: number;
    if (m >= 360 && m <= 1200) theta = (Math.PI * (m - 360)) / 840;
    else theta = Math.PI + (Math.PI * ((m < 360 ? m + 1440 : m) - 1200)) / 600;
    const tilt = 0.52;
    this.sunDirection.set(Math.cos(theta), Math.sin(theta) * Math.cos(tilt), Math.sin(theta) * Math.sin(tilt)).normalize();
    const mt = theta - Math.PI;
    this.moonDirection.set(Math.cos(mt) * 0.97, Math.sin(mt) * Math.cos(0.42), Math.sin(mt) * Math.sin(0.42) + 0.05).normalize();
    const e = this.sunDirection.y;
    if (this.interior) return;

    const morning = m < 720 ? 1 : 0;
    const zen = keyColor(morning ? ZENITH_AM : ZENITH_PM, e, this.tZen);
    const hor = keyColor(morning ? HORIZON_AM : HORIZON_PM, e, this.tHor);

    // Licht
    // goldene Stunde: tief stehende Sonne bleibt kräftig (lange, warme Lichtkanten), dafür weniger Himmelslicht
    const sunI = 3.1 * Math.pow(smoothstep(-0.04, 0.24, e), 0.62);
    const moonUp = smoothstep(-0.02, 0.18, this.moonDirection.y);
    const moonI = 0.85 * moonUp * smoothstep(0.3, 0.9, this.nightFactor) * smoothstep(-0.035, -0.12, e);
    const sunCol = keyColor(SUN_COL, e, this.tSun);
    const useSun = e > -0.035;
    const lightDir = useSun ? this.sunDirection : this.moonDirection;
    if (useSun) {
      this.sun.color.copy(sunCol);
      this.sun.intensity = sunI;
    } else {
      this.sun.color.copy(SkySystem.C_MOON);
      this.sun.intensity = moonI;
    }
    keyColor(HEMI_SKY, e, this.hemi.color);
    keyColor(HEMI_GROUND, e, this.hemi.groundColor);
    this.hemi.intensity = keyNum(HEMI_I, e);

    U.uSunDir.value.copy(lightDir);
    U.uSunColor.value.copy(this.sun.color).multiplyScalar(this.sun.intensity);
    U.uSkyColor.value.copy(zen);
    U.uHorizonColor.value.copy(hor);
    U.uAmbient.value.copy(this.hemi.groundColor).lerp(this.hemi.color, 0.75).multiplyScalar(this.hemi.intensity);
    U.uHemiSky.value.copy(this.hemi.color).multiplyScalar(this.hemi.intensity);
    U.uHemiGround.value.copy(this.hemi.groundColor).multiplyScalar(this.hemi.intensity);

    // Nebel/Dunst: Horizontfarbe; in der Dämmerung etwas zum Zenit gezogen (weniger grelles Orange über dem Land)
    const dusk = smoothstep(-0.14, -0.02, e) * (1 - smoothstep(0.04, 0.16, e));
    this.fog.color.copy(hor).lerp(zen, dusk * 0.32);
    gradeInput.sunElev = e;
    gradeInput.morning = morning === 1;
    const nf = this.nightFactor;
    this.fog.near = 45 - nf * 20;
    this.fog.far = 400 - nf * 150;
    this.renderer.toneMappingExposure = 1.0 + nf * 0.4;

    // Kuppel-Uniforms
    const du = this.domeMat.uniforms;
    du.uZenith.value.copy(zen);
    du.uHorizon.value.copy(hor);
    du.uGround.value.copy(hor).multiplyScalar(0.92);
    du.uSunDirection.value.copy(this.sunDirection);
    du.uMoonDir.value.copy(this.moonDirection);
    const glowA = smoothstep(-0.2, -0.02, e) * (1 - smoothstep(0.08, 0.45, e));
    du.uGlow.value.copy(keyColor(morning ? HORIZON_AM : HORIZON_PM, Math.max(e, -0.06) + 0.03, _c2)).lerp(sunCol, 0.5);
    du.uGlowStrength.value = 0.25 + glowA * 1.2;
    // Sonnenscheibe hell genug, dass sie bei „Hoch“ (Bloom-Schwelle tags 3,2) einen Glanzhof bekommt
    du.uSunDiscColor.value.copy(sunCol).multiplyScalar(4.2);
    du.uBelt.value.copy(SkySystem.C_BELT).multiplyScalar(keyNum(BELT, e));
    du.uHalo.value = 0.06 + 0.1 * smoothstep(0.0, 0.3, e);
    du.uSunDisc.value = smoothstep(-0.04, 0.0, e);
    du.uStars.value = smoothstep(0.55, 0.95, nf);
    du.uMoon.value = smoothstep(0.2, 0.8, nf) * smoothstep(-0.04, 0.04, this.moonDirection.y);
    du.uTime.value = this.time;

    // Wolken
    const cu = this.cloudMat.uniforms;
    const lit = this.tLit.setRGB(1, 1, 1).lerp(sunCol, smoothstep(0.45, 0.02, e) * 0.85);
    lit.lerp(SkySystem.C_NIGHT, smoothstep(-0.02, -0.16, e));
    cu.uLit.value.copy(lit);
    const shade = this.tShade.copy(SkySystem.C_SHADE_DAY).lerp(SkySystem.C_SHADE_DUSK, glowA * 0.8).lerp(SkySystem.C_SHADE_NIGHT, smoothstep(-0.02, -0.18, e));
    cu.uShade.value.copy(shade);
    cu.uHorizon.value.copy(hor);
    cu.uLightDir.value.copy(useSun || e > -0.1 ? this.sunDirection : this.moonDirection);
    cu.uOpacity.value = 0.95 - nf * 0.3;

    // Kuppel/Wolken folgen der Kamera
    const camPos = camera.getWorldPosition(this.tCam);
    this.object.position.copy(camPos);
    const far = (camera as THREE.PerspectiveCamera).isPerspectiveCamera ? (camera as THREE.PerspectiveCamera).far : 1000;
    const dist = Math.min(far * 0.82, 620);
    this.cloudGroup.scale.setScalar(dist / 500);
    this.cloudGroup.position.y = -camPos.y * 0.2;
    this.cloudAngle += dt * 0.0035 * (0.4 + natureUniforms.uWind.value);
    this.clouds.rotation.y = this.cloudAngle;

    // Schatten-Kamera folgt dem Fokus (in Blickrichtung vorgeschoben), auf Texel ausgerichtet (kein Flimmern)
    const fwd = camera.getWorldDirection(this.tFwd);
    if (fwd.x * fwd.x + fwd.z * fwd.z > 1e-6) this.sector = shadowSector(fwd.x, fwd.z, this.sector);
    const f = this.tFocus.copy(focus);
    if (this.sector >= 0) {
      const a = (this.sector / SHADOW_SECTORS) * Math.PI * 2;
      f.x += Math.cos(a) * this.shadowExt * SHADOW_AHEAD;
      f.z += Math.sin(a) * this.shadowExt * SHADOW_AHEAD;
    }
    this.placeShadowCamera(f, lightDir);
  }

  private placeShadowCamera(focus: THREE.Vector3, dir: THREE.Vector3) {
    const dist = 150;
    const eye = this.tEye.copy(dir).multiplyScalar(dist);
    const look = this.tM.lookAt(eye, SkySystem.ORIGIN, SkySystem.UP);
    const X = this.tX.setFromMatrixColumn(look, 0);
    const Y = this.tY.setFromMatrixColumn(look, 1);
    const Z = this.tZ.setFromMatrixColumn(look, 2);
    const texel = (2 * this.shadowExt) / this.sun.shadow.mapSize.x;
    // Raster je Stufe (Vielfaches der Texelgröße – kein Flimmern): seltener neue Schattenkarten beim Gehen
    const step = texel * Math.max(1, Math.round(qualityProfile(this.quality).shadowSnap / texel));
    const fx = Math.round(focus.dot(X) / step) * step;
    const fy = Math.round(focus.dot(Y) / step) * step;
    const fz = focus.dot(Z);
    const center = X.multiplyScalar(fx).add(Y.multiplyScalar(fy)).add(Z.multiplyScalar(fz));
    this.sun.target.position.copy(center);
    this.sun.position.copy(center).addScaledVector(dir, dist);
    this.sun.target.updateMatrixWorld();
    this.sun.updateMatrixWorld();
  }

  dispose(): void {
    this.scene.remove(this.sun, this.sun.target, this.hemi, this.object);
    this.dome.geometry.dispose();
    this.domeMat.dispose();
    this.clouds.geometry.dispose();
    this.cloudMat.dispose();
    this.sun.shadow.map?.dispose();
    if (this.scene.fog === this.fog) this.scene.fog = null;
  }
}

function createDomeMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    name: 'SkyDome',
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
    fog: false,
    toneMapped: false,
    uniforms: {
      uZenith: { value: new THREE.Color() },
      uHorizon: { value: new THREE.Color() },
      uGround: { value: new THREE.Color() },
      uSunDirection: { value: new THREE.Vector3(0, 1, 0) },
      uMoonDir: { value: new THREE.Vector3(0, -1, 0) },
      uGlow: { value: new THREE.Color() },
      uGlowStrength: { value: 0 },
      uSunDiscColor: { value: new THREE.Color() },
      uSunDisc: { value: 1 },
      uBelt: { value: new THREE.Color(0, 0, 0) },
      uHalo: { value: 0.1 },
      uStars: { value: 0 },
      uMoon: { value: 0 },
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = position;
        vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_Position = p.xyww;
        gl_Position.z = p.w * 0.99999;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uZenith;
      uniform vec3 uHorizon;
      uniform vec3 uGround;
      uniform vec3 uSunDirection;
      uniform vec3 uMoonDir;
      uniform vec3 uGlow;
      uniform float uGlowStrength;
      uniform vec3 uSunDiscColor;
      uniform float uSunDisc;
      uniform vec3 uBelt;
      uniform float uHalo;
      uniform float uStars;
      uniform float uMoon;
      uniform float uTime;
      varying vec3 vDir;

      float hash13(vec3 p) {
        p = fract(p * 0.1031);
        p += dot(p, p.zyx + 31.32);
        return fract((p.x + p.y) * p.z);
      }
      float hash12(vec2 p) {
        vec3 p3 = fract(vec3(p.xyx) * 0.1031);
        p3 += dot(p3, p3.yzx + 33.33);
        return fract((p3.x + p3.y) * p3.z);
      }
      float vnoise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash12(i), hash12(i + vec2(1.0, 0.0)), u.x), mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), u.x), u.y);
      }

      void main() {
        vec3 d = normalize(vDir);
        float y = d.y;
        float t = clamp(y, 0.0, 1.0);
        vec3 col = mix(uHorizon, uZenith, pow(smoothstep(0.0, 1.0, t), 0.5));
        // leichte Aufhellung direkt am Horizont
        col += uHorizon * 0.06 * (1.0 - smoothstep(0.0, 0.12, abs(y)));
        col = mix(col, uGround, smoothstep(0.0, -0.1, y));

        float sdr = dot(d, uSunDirection);
        float sd = max(sdr, 0.0);
        float band = 1.0 - smoothstep(0.0, 0.55, abs(y - 0.02));
        col += uGlow * (pow(sd, 5.0) * 0.6 * band + pow(sd, 48.0) * 0.35) * uGlowStrength;
        // Gürtel der Venus: rosa Band über dem Gegenhorizont, darunter der Erdschatten (bläulich)
        float anti = max(-sdr, 0.0);
        float beltY = smoothstep(0.0, 0.07, y) * (1.0 - smoothstep(0.1, 0.38, y));
        col += uBelt * anti * anti * beltY;

        // Sterne
        if (uStars > 0.001 && y > -0.02) {
          vec3 p = d * 260.0;
          vec3 cell = floor(p);
          float h = hash13(cell);
          float milky = exp(-pow(dot(d, normalize(vec3(0.42, 0.38, -0.82))) * 3.2, 2.0));
          float thr = 0.982 - milky * 0.012;
          if (h > thr) {
            vec3 c = cell + 0.5 + (vec3(hash13(cell + 1.7), hash13(cell + 3.1), hash13(cell + 5.3)) - 0.5) * 0.5;
            float dist = length(p - c);
            float tw = 0.7 + 0.3 * sin(uTime * (1.3 + h * 30.0) + h * 90.0);
            float b = smoothstep(0.55, 0.0, dist) * tw * (0.35 + 0.65 * (h - thr) / (1.0 - thr));
            vec3 sc = mix(vec3(1.0, 0.86, 0.7), vec3(0.75, 0.85, 1.0), hash13(cell + 9.1));
            col += sc * b * uStars * smoothstep(-0.02, 0.2, y) * 1.6;
          }
          col += vec3(0.06, 0.07, 0.11) * milky * uStars * (0.6 + 0.4 * vnoise(d.xz * 18.0 + d.y * 7.0)) * smoothstep(0.0, 0.3, y);
        }

        // Sonne
        float disc = smoothstep(0.99955, 0.99972, sd);
        col = mix(col, uSunDiscColor, disc * uSunDisc);
        col += uSunDiscColor * (pow(sd, 1400.0) * 0.5 + pow(sd, 260.0) * 0.12) * uSunDisc;
        // weiter, weicher Lichthof um die Sonne (Dunst)
        col += uSunDiscColor * pow(sd, 14.0) * uHalo * 0.25 * uSunDisc;

        // Mond
        if (uMoon > 0.001) {
          float md = dot(d, uMoonDir);
          vec3 right = normalize(cross(uMoonDir, vec3(0.0, 1.0, 0.0)));
          vec3 up = cross(right, uMoonDir);
          vec2 uv = vec2(dot(d, right), dot(d, up)) / 0.026;
          float r = length(uv);
          if (md > 0.0 && r < 1.0) {
            vec3 n = vec3(uv, sqrt(max(0.0, 1.0 - r * r)));
            float lit = clamp(dot(n, normalize(vec3(-0.55, 0.15, 0.82))), 0.0, 1.0);
            float maria = smoothstep(0.45, 0.75, vnoise(uv * 2.2 + 3.0)) * 0.35 + smoothstep(0.55, 0.8, vnoise(uv * 5.0 - 7.0)) * 0.15;
            vec3 mc = vec3(0.98, 0.96, 0.9) * (0.08 + 0.95 * lit) * (1.0 - maria);
            col = mix(col, mc * 1.15, smoothstep(1.0, 0.94, r) * uMoon);
          }
          col += vec3(0.55, 0.65, 0.9) * (pow(max(md, 0.0), 900.0) * 0.25 + pow(max(md, 0.0), 60.0) * 0.06) * uMoon;
        }

        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }
    `,
  });
}

/** Wolken je Qualität: Anzahl (die ersten n derselben Folge) und Unterteilung der Ballen */
const CLOUDS: Record<Quality, { count: number; detail: number }> = {
  high: { count: 15, detail: 2 },
  medium: { count: 15, detail: 1 },
  low: { count: 10, detail: 1 },
};

/** Wolkenbudget aus dem Profil: volle Unterteilung nur bei vollem Partikelbudget, Anzahl ab < 0,5 reduziert */
export function cloudBudget(q: Quality): { count: number; detail: number } {
  const p = qualityProfile(q).particles;
  return { count: p >= 0.5 ? CLOUDS.high.count : CLOUDS.low.count, detail: p >= 0.9 ? 2 : 1 };
}

function createCloudGeometry(nClouds: number, detail: number): THREE.BufferGeometry {
  const rnd = mulberry32(31337);
  const pos: number[] = [];
  const nor: number[] = [];
  const shade: number[] = [];
  const ico = new THREE.IcosahedronGeometry(1, detail).getAttribute('position').array as Float32Array;
  for (let c = 0; c < nClouds; c++) {
    const ang = (c / nClouds) * Math.PI * 2 + rnd() * 0.35;
    // LOOK N2: mehr Wolken über den Bergkämmen (Höhenwinkel ≈ 0,2–0,45) statt hinter der Bergkulisse
    const overhead = c % 4 === 0;
    const dist = overhead ? 170 + rnd() * 120 : 320 + rnd() * 130;
    const elev = overhead ? 0.55 + rnd() * 0.3 : 0.17 + rnd() * 0.26;
    const cx = Math.cos(ang) * dist;
    const cz = Math.sin(ang) * dist;
    const cy = 30 + dist * Math.tan(elev);
    const size = (overhead ? 14 : 18) * (0.8 + rnd() * 0.6);
    const blobs = 5 + Math.floor(rnd() * 5);
    // Ausrichtung der länglichen Wolke: tangential
    const tx = -Math.sin(ang), tz = Math.cos(ang);
    const len = size * (1.6 + rnd() * 1.2);
    const cloudTop = cy + size * 1.0;
    for (let b = 0; b < blobs; b++) {
      const u = (b / (blobs - 1)) * 2 - 1;
      const mid = 1 - Math.abs(u);
      const r = size * (0.45 + mid * 0.55) * (0.8 + rnd() * 0.35);
      const bx = cx + tx * u * len + (rnd() - 0.5) * size * 0.6;
      const bz = cz + tz * u * len + (rnd() - 0.5) * size * 0.6;
      const by = cy + r * 0.35 + mid * size * 0.35;
      for (let i = 0; i < ico.length; i += 3) {
        const dx = ico[i], dy = ico[i + 1], dz = ico[i + 2];
        const wob = 1 + 0.08 * Math.sin(dx * 5 + b) * Math.cos(dz * 4 + c);
        let py = dy * r * 0.62 * wob;
        if (py < -r * 0.18) py = -r * 0.18 + (py + r * 0.18) * 0.1;
        pos.push(bx + dx * r * wob, by + py, bz + dz * r * wob);
        const n = new THREE.Vector3(dx, dy * 1.4 + 0.2, dz).normalize();
        nor.push(n.x, n.y, n.z);
        shade.push(clamp((by + py - (cy - size * 0.3)) / (cloudTop - cy + size * 0.3), 0, 1));
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('aShade', new THREE.Float32BufferAttribute(shade, 1));
  return g;
}

function createCloudMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    name: 'SkyClouds',
    transparent: true,
    depthWrite: false,
    fog: false,
    toneMapped: false,
    uniforms: {
      uLit: { value: new THREE.Color(1, 1, 1) },
      uShade: { value: new THREE.Color(0.6, 0.65, 0.75) },
      uHorizon: { value: new THREE.Color() },
      uLightDir: { value: new THREE.Vector3(0, 1, 0) },
      uOpacity: { value: 0.95 },
    },
    vertexShader: /* glsl */ `
      attribute float aShade;
      varying vec3 vN;
      varying float vShade;
      varying vec3 vWorld;
      void main() {
        vN = normalize(mat3(modelMatrix) * normal);
        vShade = aShade;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorld = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uLit;
      uniform vec3 uShade;
      uniform vec3 uHorizon;
      uniform vec3 uLightDir;
      uniform float uOpacity;
      varying vec3 vN;
      varying float vShade;
      varying vec3 vWorld;
      void main() {
        vec3 N = normalize(vN);
        vec3 V = normalize(cameraPosition - vWorld);
        float l = dot(N, uLightDir) * 0.5 + 0.5;
        float k = clamp(l * 0.55 + vShade * 0.6, 0.0, 1.0);
        vec3 col = mix(uShade, uLit, smoothstep(0.15, 0.95, k));
        float rim = pow(1.0 - max(dot(N, V), 0.0), 2.5);
        float toward = pow(max(dot(-V, uLightDir), 0.0), 6.0);
        col += uLit * rim * (0.12 + toward * 0.9);
        float elev = normalize(vWorld - cameraPosition).y;
        col = mix(uHorizon, col, 0.35 + 0.65 * smoothstep(0.0, 0.3, elev));
        float a = uOpacity * smoothstep(0.02, 0.4, max(dot(N, V), 0.0));
        gl_FragColor = vec4(col, a);
        #include <colorspace_fragment>
      }
    `,
  });
}
