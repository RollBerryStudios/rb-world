import * as THREE from 'three';
import { SHADOW_PROXY_LAYER } from './cull';
import { clamp, smoothstep } from '../../core/math';
import { gradeInput } from '../post/grade';
import type { ShaftLight } from '../post/ultra';
import { qualityProfile } from '../quality';
import { tileNoise } from './textures';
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
const HEMI_GROUND: Key[] = [[-1, '#2a3246'], [-0.06, '#2e2a36'], [0.05, '#66543f'], [0.3, '#83724f'], [1, '#8a7a55']];
const HEMI_I: [number, number][] = [[-1, 1.55], [-0.2, 1.55], [-0.08, 1.55], [-0.02, 1.45], [0.04, 1.45], [0.15, 1.6], [0.35, 1.95], [1, 2.0]];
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
  /**
   * Träger der feinen Schattenkarte rund um die Figur (nur „Ultra“, sonst unsichtbar und damit für den Shader nicht
   * vorhanden). Leuchtet nicht; Farbe = (Rauschphase, Anteil des gerichteten Raumlichts, Stärke des Porträtschattens),
   * siehe lightFx.ts.
   */
  readonly near: THREE.DirectionalLight;
  /**
   * Nahaufnahme im Gespräch (vom Spiel gesetzt): Die feine Schattenkarte gilt dann nur dem Kopf. `key`: Schatten des
   * Gesichtslichts von `from` (innen, nachts), sonst Schatten der Sonne.
   */
  readonly portrait = { weight: 0, key: false, head: new THREE.Vector3(), from: new THREE.Vector3() };
  private nearMode = -1;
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
  private cloudNoise: THREE.DataTexture;
  private fog: THREE.Fog;
  private interior = false;
  private interiorAmbient = new THREE.Color(0xffd8a8);
  private interiorDaylight = 1;
  private savedBackground: THREE.Scene['background'] = null;
  private quality: Quality = 'high';
  private cloudDrift = 0;
  private time = 0;
  private shadowExt = shadowExtent('high');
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
  private static readonly C_INTERIOR = new THREE.Color('#efe4d4');
  private static readonly C_INTERIOR_KEY_DAY = new THREE.Color('#fff3e0');
  private static readonly C_INTERIOR_KEY_NIGHT = new THREE.Color('#ffd9a8');
  private static readonly INTERIOR_KEY_DIR = new THREE.Vector3(0.45, 0.8, 0.4).normalize();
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
    this.near = new THREE.DirectionalLight(0x000000, 1);
    this.near.name = 'sky.near';
    this.near.castShadow = true;
    this.near.visible = false;
    this.near.shadow.camera.near = 1;
    this.near.shadow.camera.far = 320;
    this.near.shadow.bias = -0.00012;
    this.hemi = new THREE.HemisphereLight(0xc6dcf6, 0x6e5e42, 1.5);
    this.hemi.name = 'sky.hemi';
    scene.add(this.sun, this.sun.target, this.near, this.near.target, this.hemi);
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
    this.cloudNoise = cloudNoise();
    this.cloudMat = createCloudMaterial(this.cloudNoise);
    this.clouds = new THREE.Mesh(this.dome.geometry, this.cloudMat);
    this.clouds.name = 'sky.clouds';
    this.clouds.scale.setScalar(50);
    this.clouds.frustumCulled = false;
    this.clouds.renderOrder = -900;
    this.object.add(this.clouds);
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
    const n = this.near.shadow, ns = p.nearShadowSize;
    this.near.visible = ns > 0;
    if (ns > 0) {
      this.nearMode = -1;
    }
    if (ns !== n.mapSize.x) {
      if (ns > 0) n.mapSize.set(ns, ns);
      n.map?.dispose();
      n.map = null;
    }
    // Wolken: feine Ballen und Lichtabtastung nach Partikelbudget
    const c = cloudBudget(q).detail;
    if (this.cloudMat.defines.CLOUD_DETAIL !== c) {
      this.cloudMat.defines.CLOUD_DETAIL = c;
      this.cloudMat.needsUpdate = true;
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

  /** Sonnen- oder Mondlicht für den Dunst (post/ultra.ts): morgens und abends dichter, in Räumen keiner */
  shaftLight(): ShaftLight {
    const s = this.sun, l = this.shaft;
    l.map = s.shadow.map?.depthTexture ?? null;
    l.matrix.copy(s.shadow.matrix);
    l.dir.subVectors(s.position, s.target.position).normalize();
    l.color.copy(s.color).multiplyScalar(s.intensity);
    l.density = this.interior ? 0 : 0.0035 + 0.0075 * smoothstep(0.55, 0.12, l.dir.y);
    return l;
  }
  private readonly shaft: ShaftLight = { map: null, matrix: new THREE.Matrix4(), dir: new THREE.Vector3(), color: new THREE.Color(), density: 0 };

  /** `daylight`: Tageslichtanteil des Raums (1 = Fenster, 0 = unter Tage) */
  setInterior(on: boolean, ambientColor?: number, daylight = 1): void {
    if (ambientColor !== undefined) this.interiorAmbient.set(ambientColor);
    this.interiorDaylight = daylight;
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
      this.sun.shadow.intensity = 1;
      this.scene.background = this.savedBackground;
      this.update(this.lastMinute, 0, this.sun.target.position.clone(), new THREE.PerspectiveCamera());
    }
  }

  private applyInterior() {
    this.object.visible = false;
    this.interiorLight();
    this.fog.near = 1e5;
    this.fog.far = 2e5;
    this.fog.color.set(0x0b0907);
    this.scene.background = new THREE.Color(0x0b0907);
    this.renderer.toneMappingExposure = 1.12;
  }

  /**
   * Licht der Räume (seit 3.2.0 nach Uhrzeit): Grundlicht nahe Weiß, damit Holz, Stoff und Stein ihre Farbe behalten
   * (vorher kippte Holz ins Dunkelrote), dazu die Sonne als weiches Führungslicht von schräg oben – sie zeichnet
   * Kanten und Rundungen. Ohne Schatten: Die Schattenkarte wird innen nicht neu gezeichnet. Die Lichterzahl bleibt
   * innen wie außen gleich → keine Shader-Neukompilierung beim Betreten und Verlassen.
   */
  private interiorLight(): void {
    const day = (1 - this.nightFactor) * this.interiorDaylight, roomy = this.interiorDaylight > 0;
    this.hemi.color.copy(this.interiorAmbient).lerp(SkySystem.C_INTERIOR, roomy ? 0.34 + 0.4 * day : 0.1);
    this.hemi.groundColor.copy(this.hemi.color).multiplyScalar(0.55);
    this.hemi.intensity = roomy ? 2.2 + 1 * day : 2.7;
    if (roomy) this.sun.color.copy(SkySystem.C_INTERIOR_KEY_NIGHT).lerp(SkySystem.C_INTERIOR_KEY_DAY, day);
    else this.sun.color.copy(this.interiorAmbient).multiplyScalar(2);
    this.sun.intensity = roomy ? 0.4 + 0.75 * day : 0.28;
    this.sun.position.copy(this.sun.target.position).addScaledVector(SkySystem.INTERIOR_KEY_DIR, 40);
    this.sun.shadow.intensity = 0;
    this.near.color.g = 0.6;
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
    if (this.interior) {
      this.interiorLight();
      this.placeNear(focus, null);
      return;
    }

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

    this.near.color.g = 0.5;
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
    this.fog.near = 60 - nf * 30;
    this.fog.far = 560 - nf * 230;
    this.renderer.toneMappingExposure = 1.14 + nf * 0.34;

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
    this.cloudDrift = (this.cloudDrift + dt * 0.0009 * (0.4 + natureUniforms.uWind.value)) % 1000;
    cu.uDrift.value = this.cloudDrift;
    cu.uCover.value = 0.3;

    // Schatten-Kamera folgt dem Fokus (in Blickrichtung vorgeschoben), auf Texel ausgerichtet (kein Flimmern)
    const fwd = camera.getWorldDirection(this.tFwd);
    if (fwd.x * fwd.x + fwd.z * fwd.z > 1e-6) this.sector = shadowSector(fwd.x, fwd.z, this.sector);
    const f = this.tFocus.copy(focus);
    if (this.sector >= 0) {
      const a = (this.sector / SHADOW_SECTORS) * Math.PI * 2;
      f.x += Math.cos(a) * this.shadowExt * SHADOW_AHEAD;
      f.z += Math.sin(a) * this.shadowExt * SHADOW_AHEAD;
    }
    this.placeShadowCamera(this.sun, f, lightDir, this.shadowExt, qualityProfile(this.quality).shadowSnap);
    this.placeNear(focus, lightDir);
  }

  /** Ausschnitt der feinen Schattenkarte: rund um die Spielfigur oder im Gespräch auf den Kopf in der Bildmitte */
  private placeNear(focus: THREE.Vector3, sunDir: THREE.Vector3 | null): void {
    if (!this.near.visible) return;
    const P = this.portrait, sh = this.near.shadow;
    const mode = P.weight > 0 && P.key ? 2 : P.weight > 0.3 && sunDir ? 1 : 0;
    const e = mode === 2 ? 0.8 : mode === 1 ? 1.7 : qualityProfile(this.quality).nearShadowExtent;
    if (mode !== this.nearMode) {
      this.nearMode = mode;
      const cam = sh.camera;
      Object.assign(cam, { left: -e, right: e, top: e, bottom: -e, near: mode === 2 ? 0.1 : 1, far: mode === 2 ? 4 : 320 });
      cam.updateProjectionMatrix();
      sh.bias = [-0.00012, -0.00003, -0.0006][mode];
      sh.normalBias = mode === 2 ? 0.003 : ((2 * e) / sh.mapSize.x) * (mode === 1 ? 2.4 : 0.9);
      sh.radius = [2.6, 4, 9][mode];
      // Gesichtslicht: nur Figuren werfen Schatten (Wände und Decken stünden zwischen Licht und Kopf)
      cam.layers.set(SHADOW_PROXY_LAYER);
      if (mode !== 2) cam.layers.enable(0);
    }
    this.near.color.b = mode === 2 ? P.weight : 0;
    if (mode === 2) {
      this.placeShadowCamera(this.near, P.head, this.tFwd.copy(P.from).sub(P.head).normalize(), e, 0, 2);
      return;
    }
    if (!sunDir) return;
    const g = this.tFocus.copy(mode === 1 ? P.head : focus);
    if (mode === 0 && this.sector >= 0) {
      const a = (this.sector / SHADOW_SECTORS) * Math.PI * 2;
      g.x += Math.cos(a) * e * 0.35;
      g.z += Math.sin(a) * e * 0.35;
    }
    this.placeShadowCamera(this.near, g, sunDir, e, mode === 1 ? 0 : 0.25);
  }

  private placeShadowCamera(light: THREE.DirectionalLight, focus: THREE.Vector3, dir: THREE.Vector3, ext: number, snap: number, dist = 150) {
    const eye = this.tEye.copy(dir).multiplyScalar(dist);
    const look = this.tM.lookAt(eye, SkySystem.ORIGIN, SkySystem.UP);
    const X = this.tX.setFromMatrixColumn(look, 0);
    const Y = this.tY.setFromMatrixColumn(look, 1);
    const Z = this.tZ.setFromMatrixColumn(look, 2);
    const texel = (2 * ext) / light.shadow.mapSize.x;
    // Raster je Stufe (Vielfaches der Texelgröße – kein Flimmern): seltener neue Schattenkarten beim Gehen
    const step = texel * Math.max(1, Math.round(snap / texel));
    const fx = Math.round(focus.dot(X) / step) * step;
    const fy = Math.round(focus.dot(Y) / step) * step;
    const fz = focus.dot(Z);
    const center = X.multiplyScalar(fx).add(Y.multiplyScalar(fy)).add(Z.multiplyScalar(fz));
    light.target.position.copy(center);
    light.position.copy(center).addScaledVector(dir, dist);
    light.target.updateMatrixWorld();
    light.updateMatrixWorld();
  }

  dispose(): void {
    this.near.shadow.map?.dispose();
    this.scene.remove(this.sun, this.sun.target, this.near, this.near.target, this.hemi, this.object);
    this.dome.geometry.dispose();
    this.domeMat.dispose();
    this.cloudMat.dispose();
    this.cloudNoise.dispose();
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

/** Wolkendetail je Qualität: feine Ballenschicht und Lichtabtastung (2 = beides, 1 = nur Ballen, 0 = einfach) */
export function cloudBudget(q: Quality): { detail: 0 | 1 | 2 } {
  const p = qualityProfile(q).particles;
  return { detail: p >= 0.9 ? 2 : p >= 0.5 ? 1 : 0 };
}

/** kachelbares Wolkenrauschen: R = große Formen, G = Ballen (gefaltet), B = feine Fasern */
function cloudNoise(): THREE.DataTexture {
  const S = 256;
  const a = tileNoise(S, 5, 5, 811), b = tileNoise(S, 7, 4, 812), c = tileNoise(S, 16, 4, 813);
  const d = new Uint8Array(S * S * 4);
  for (let i = 0; i < S * S; i++) {
    d[i * 4] = clamp((a[i] - 0.5) * 1.7 + 0.5, 0, 1) * 255;
    d[i * 4 + 1] = clamp(1 - Math.abs(b[i] - 0.5) * 4.2, 0, 1) * 255;
    d[i * 4 + 2] = clamp((c[i] - 0.5) * 1.5 + 0.5, 0, 1) * 255;
    d[i * 4 + 3] = 255;
  }
  const t = new THREE.DataTexture(d, S, S, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

/**
 * Wolken auf der Kuppel: Haufenwolken mit flacher Unterseite und quellenden Köpfen über den Bergen, darüber eine
 * lockere Schicht Schönwetterwolken in Perspektive. Beleuchtung aus einer zweiten Abtastung in Richtung der Sonne.
 * `uCover` (Wetter) schließt die Decke.
 */
function createCloudMaterial(noise: THREE.Texture): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    name: 'SkyClouds',
    side: THREE.BackSide,
    transparent: true,
    depthWrite: false,
    // durchsichtig, also nach den festen Flächen gezeichnet: Berge und Häuser verdecken die Wolken
    depthTest: true,
    fog: false,
    toneMapped: false,
    defines: { CLOUD_DETAIL: 2 },
    uniforms: {
      tNoise: { value: noise },
      uLit: { value: new THREE.Color(1, 1, 1) },
      uShade: { value: new THREE.Color(0.6, 0.65, 0.75) },
      uHorizon: { value: new THREE.Color() },
      uLightDir: { value: new THREE.Vector3(0, 1, 0) },
      uOpacity: { value: 0.95 },
      uCover: { value: 0.3 },
      uDrift: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = position;
        vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_Position = p.xyww;
        gl_Position.z = p.w * 0.99998;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D tNoise;
      uniform vec3 uLit;
      uniform vec3 uShade;
      uniform vec3 uHorizon;
      uniform vec3 uLightDir;
      uniform float uOpacity;
      uniform float uCover;
      uniform float uDrift;
      varying vec3 vDir;

      vec3 N(vec2 uv) { return textureLod(tNoise, uv, 0.0).rgb; }

      // Haufenwolken: a = Azimut (0..1), y = Höhe; > 0 innen
      float cumulus(float a, float y) {
        float u = a + uDrift * 0.35;
        float big = N(vec2(u * 2.0, 0.37)).r;
        float mid = N(vec2(u * 5.0, 0.71)).r;
        float tower = smoothstep(0.62 - uCover * 0.55, 0.98 - uCover * 0.35, big * 0.7 + mid * 0.38);
        float top = 0.1 + tower * 0.27;
        float base = 0.1 + 0.02 * mid;
        vec3 n = N(vec2(u * 7.0, y * 2.3));
        float d = (top - y) * 5.5 + (n.g - 0.62) * 0.62 + (n.r - 0.5) * 0.5;
        #if CLOUD_DETAIL > 0
          vec3 f = N(vec2(u * 19.0 + 0.3, y * 6.4));
          d += (f.g - 0.6) * 0.3 + (f.b - 0.5) * 0.12;
        #endif
        d *= smoothstep(0.0, 0.05, tower);
        // flache Unterseite
        return min(d, (y - base) * 26.0 + 0.35 * n.b) - 0.12 * (1.0 - tower);
      }
      // Schönwetterschicht: p = Ebene über dem Betrachter
      float sheet(vec2 p) {
        vec3 n = N(p * 0.085 + vec2(uDrift, uDrift * 0.4));
        vec3 m = N(p * 0.27 + vec2(uDrift * 1.3, 0.2));
        float d = n.r * 0.62 + m.g * 0.26 + m.r * 0.16;
        #if CLOUD_DETAIL > 0
          d += (N(p * 0.81 + 0.4).g - 0.6) * 0.09;
        #endif
        return (d - mix(0.72, 0.28, uCover)) * 3.4;
      }

      void main() {
        vec3 d = normalize(vDir);
        if (d.y < 0.01) discard;
        float az = atan(d.x, d.z) / 6.2831853;
        float laz = atan(uLightDir.x, uLightDir.z) / 6.2831853;
        float da = laz - az;
        da -= floor(da + 0.5);

        // ferne Haufenwolken
        float c = cumulus(az, d.y);
        float ca = smoothstep(0.0, 0.22, c);
        float lit = 0.5;
        if (ca > 0.0) {
          #if CLOUD_DETAIL > 1
            float c2 = cumulus(az + clamp(da, -0.1, 0.1) * 0.14, d.y + 0.03 * clamp(uLightDir.y * 2.0, -0.5, 1.0));
            lit = clamp(0.62 + (c - c2) * 0.95, 0.0, 1.0);
          #else
            lit = 0.72;
          #endif
          lit *= mix(0.55, 1.08, smoothstep(0.09, 0.26, d.y));
        }
        vec3 col = mix(uShade, uLit, clamp(lit, 0.0, 1.0));
        // Dunst: unten in die Horizontfarbe
        float hz = smoothstep(0.04, 0.3, d.y);
        col = mix(uHorizon, col, 0.38 + 0.62 * hz);
        float alpha = ca * smoothstep(0.05, 0.12, d.y);

        // lockere Schicht darüber
        vec2 p = d.xz / (d.y + 0.14);
        float s = sheet(p);
        float sa = smoothstep(0.0, 0.85, s) * smoothstep(0.12, 0.34, d.y);
        if (sa > 0.0 && alpha < 0.99) {
          #if CLOUD_DETAIL > 1
            float s2 = sheet(p + normalize(uLightDir.xz + 1e-4) * 0.22);
            float sl = clamp(0.74 + (s - s2) * 0.6 - s * 0.12, 0.0, 1.0);
          #else
            float sl = clamp(0.92 - s * 0.18, 0.0, 1.0);
          #endif
          vec3 sc = mix(uShade, uLit, sl);
          col = mix(sc, col, alpha);
          alpha = alpha + sa * 0.92 * (1.0 - alpha);
        }
        // Gegenlicht: Ränder nahe der Sonne leuchten
        float toward = pow(max(dot(d, uLightDir), 0.0), 10.0);
        col += uLit * toward * 0.35 * (1.0 - smoothstep(0.3, 1.0, alpha) * 0.7);
        gl_FragColor = vec4(col, alpha * uOpacity);
        #include <colorspace_fragment>
      }
    `,
  });
}
