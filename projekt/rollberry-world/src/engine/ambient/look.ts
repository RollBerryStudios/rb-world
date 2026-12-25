import * as THREE from 'three';
import { gradeInput } from '../post/grade';
import { clamp01, smoothstep } from './random';
import type { WeatherState } from './weather';

/**
 * Wetteroptik auf den bestehenden Himmel anwenden – NACH `world.update()` (SkySystem setzt Licht, Nebel und
 * Himmelsfarben jedes Bild absolut; hier wird nur multiplikativ/mischend nachgeführt, nichts akkumuliert).
 * Greift ausschließlich über öffentliche Objekte zu (sun, hemi, scene.fog, renderer, Szenengraph-Namen
 * 'sky.dome'/'sky.clouds', gemeinsame Natur-Uniforms) und lässt die Dateien von P unberührt.
 */

export interface SkyLike {
  readonly object: THREE.Object3D;
  readonly sun: THREE.DirectionalLight;
  readonly hemi: THREE.HemisphereLight;
}

/** Gemeinsame Natur-Uniforms (src/engine/nature/uniforms.ts) – optional */
export interface NatureUniformsLike {
  uSkyColor: { value: THREE.Color };
  uHorizonColor: { value: THREE.Color };
  uSunColor: { value: THREE.Color };
  uAmbient?: { value: THREE.Color };
}

/** Empfehlungen für die Nachbearbeitung (P: PostPipeline), alle multiplikativ/additiv um den Normalwert */
export interface WeatherPostHints {
  /** Sättigung × (1 = unverändert) */
  saturation: number;
  /** Kontrast × */
  contrast: number;
  /** Vignette + (0 = unverändert) */
  vignette: number;
  /** Belichtung × (zusätzlich zur bereits angewandten Anpassung) */
  exposure: number;
  /** Blitz 0..1 (kurzer Weißblitz) */
  flash: number;
}

const _grey = new THREE.Color();
const _tmp = new THREE.Color();
const WHITE = new THREE.Color(1, 1, 1);

function toGrey(c: THREE.Color, out: THREE.Color, darken: number, tint = 0.04): THREE.Color {
  const l = c.r * 0.2126 + c.g * 0.7152 + c.b * 0.0722;
  return out.setRGB(l * (1 - tint), l, l * (1 + tint)).multiplyScalar(darken);
}

export class WeatherLook {
  private sky: SkyLike;
  private scene: THREE.Scene;
  private renderer: THREE.WebGLRenderer;
  private nu: NatureUniformsLike | null;
  private domeU: Record<string, THREE.IUniform> | null = null;
  private cloudU: Record<string, THREE.IUniform> | null = null;
  /** zuletzt berechnete Empfehlungen für P */
  readonly post: WeatherPostHints = { saturation: 1, contrast: 1, vignette: 0, exposure: 1, flash: 0 };

  constructor(sky: SkyLike, scene: THREE.Scene, renderer: THREE.WebGLRenderer, natureUniforms?: NatureUniformsLike) {
    this.sky = sky;
    this.scene = scene;
    this.renderer = renderer;
    this.nu = natureUniforms ?? null;
    const find = (name: string) => {
      const o = sky.object.getObjectByName(name) as THREE.Mesh | undefined;
      const m = o?.material as THREE.ShaderMaterial | undefined;
      return m?.uniforms ?? null;
    };
    this.domeU = find('sky.dome');
    this.cloudU = find('sky.clouds');
  }

  /**
   * Pro Bild nach `world.update()` aufrufen. In Innenräumen nichts tun (SkySystem ist dann im Innenmodus).
   */
  apply(w: WeatherState, nightFactor: number, interior: boolean): void {
    const post = this.post;
    if (interior) {
      post.saturation = 1;
      post.contrast = 1;
      post.vignette = 0;
      post.exposure = 1;
      post.flash = 0;
      this.toGrade(0);
      return;
    }
    const cloud = clamp01(w.cloudiness);
    const rain = clamp01(w.rain);
    const fogAmt = clamp01(Math.max(w.fog, rain * 0.5, w.storm * 0.6));
    const flash = clamp01(w.lightningFlash);
    const overcast = clamp01(cloud * 0.85 + rain * 0.25);
    const day = 1 - nightFactor;

    // Licht: Sonne gedämpft, Himmelslicht etwas diffuser
    this.sky.sun.intensity *= 1 - 0.78 * overcast;
    this.sky.hemi.intensity *= 1 - 0.12 * overcast + flash * 3.5 * (0.4 + nightFactor);
    if (overcast > 0.01) {
      toGrey(this.sky.hemi.color, _grey, 1, 0.06);
      this.sky.hemi.color.lerp(_grey, overcast * 0.6);
    }

    // Nebel: kürzer und grauer
    const fog = this.scene.fog as THREE.Fog | null;
    if (fog && (fog as THREE.Fog).isFog) {
      const darken = 1 - 0.3 * rain - 0.15 * w.storm;
      toGrey(fog.color, _grey, darken * (1 + 0.15 * w.fog * day), 0.05);
      // Morgen-/Abendnebel: tief stehende Sonne färbt den Dunst warm (nicht bei geschlossener Wolkendecke)
      const lowSun = clamp01((this.sky.sun.position.y - this.sky.sun.target.position.y) / 150);
      const warm = clamp01(w.fog * 1.5) * (1 - overcast) * day * (1 - smoothstep(0.25, 0.6, lowSun));
      if (warm > 0.01) _grey.lerp(_tmp.copy(this.sky.sun.color).multiplyScalar(_grey.r * 0.2126 + _grey.g * 0.7152 + _grey.b * 0.0722), warm * 0.35);
      fog.color.lerp(_grey, clamp01(overcast * 0.75 + fogAmt * 0.5));
      if (flash > 0) fog.color.lerp(_tmp.setRGB(0.85, 0.88, 1), flash * 0.5);
      const nearK = 1 - 0.95 * fogAmt;
      const farK = 1 - 0.8 * Math.pow(fogAmt, 0.8) - 0.1 * overcast;
      fog.near *= Math.max(0.04, nearK);
      fog.far = Math.max(fog.near + 25, fog.far * Math.max(0.12, farK));
    }

    // Himmelskuppel und Wolken
    const d = this.domeU;
    if (d) {
      const k = clamp01(overcast * 0.9 + fogAmt * 0.3);
      const dk = 1 - 0.35 * rain - 0.1 * w.storm;
      for (const key of ['uZenith', 'uHorizon', 'uGround']) {
        const c = d[key]?.value as THREE.Color | undefined;
        if (!c) continue;
        toGrey(c, _grey, dk * (key === 'uZenith' ? 0.95 : 1.02), 0.05);
        c.lerp(_grey, k);
        if (flash > 0) c.lerp(WHITE, flash * 0.6);
      }
      // Bedeckt/Nebel: Himmel geht in die Dunstfarbe über (ferne Berge im Nebel sonst heller als der Himmel)
      if (fog && (fog as THREE.Fog).isFog) {
        const kf = clamp01(overcast * 0.55 + fogAmt * 0.75);
        (d.uHorizon?.value as THREE.Color | undefined)?.lerp(fog.color, kf);
        (d.uGround?.value as THREE.Color | undefined)?.lerp(fog.color, kf);
        (d.uZenith?.value as THREE.Color | undefined)?.lerp(_tmp.copy(fog.color).multiplyScalar(0.94), kf * 0.85);
      }
      if (d.uSunDisc) d.uSunDisc.value *= 1 - smoothstep(0.35, 0.8, cloud);
      if (d.uGlowStrength) d.uGlowStrength.value *= 1 - 0.75 * overcast;
      if (d.uStars) d.uStars.value *= 1 - smoothstep(0.25, 0.7, cloud);
      if (d.uMoon) d.uMoon.value *= 1 - 0.85 * smoothstep(0.4, 0.9, cloud);
    }
    const cu = this.cloudU;
    if (cu) {
      if (cu.uCover) cu.uCover.value = 0.3 + 0.7 * Math.max(cloud, overcast);
      if (cu.uOpacity) cu.uOpacity.value = Math.min(1, cu.uOpacity.value + overcast * 0.35);
      const lit = cu.uLit?.value as THREE.Color | undefined;
      const shade = cu.uShade?.value as THREE.Color | undefined;
      if (lit) {
        toGrey(lit, _grey, 1 - 0.3 * rain, 0.03);
        lit.lerp(_grey, overcast * 0.8);
        if (flash > 0) lit.lerp(WHITE, flash);
      }
      if (shade) {
        toGrey(shade, _grey, 0.85 - 0.3 * rain - 0.15 * w.storm, 0.06);
        shade.lerp(_grey, overcast);
      }
    }

    // Natur-Shader (Wasserspiegelung, Rauch)
    if (this.nu) {
      const k = clamp01(overcast * 0.8);
      for (const u of [this.nu.uSkyColor, this.nu.uHorizonColor]) {
        toGrey(u.value, _grey, 1 - 0.25 * rain, 0.05);
        u.value.lerp(_grey, k);
      }
      this.nu.uSunColor.value.multiplyScalar(1 - 0.75 * overcast);
    }

    // Belichtung: bedeckt etwas aufhellen, damit es nicht trüb-dunkel wirkt
    this.renderer.toneMappingExposure *= 1 + 0.12 * overcast * day;

    post.saturation = 1 - 0.28 * overcast - 0.12 * fogAmt;
    post.contrast = 1 - 0.12 * fogAmt - 0.06 * overcast;
    post.vignette = 0.08 * rain + 0.1 * w.storm;
    post.exposure = 1;
    post.flash = flash;
    this.toGrade(overcast);
  }

  /** Empfehlungen an die Farbabstimmung der Nachbearbeitung weitergeben (post/grade.ts) */
  private toGrade(overcast: number): void {
    gradeInput.weatherSat = this.post.saturation;
    gradeInput.weatherContrast = this.post.contrast;
    gradeInput.weatherVignette = this.post.vignette;
    gradeInput.flash = this.post.flash;
    gradeInput.overcast = overcast;
  }
}

/**
 * Nasse Oberflächen: senkt Rauheit und dunkelt Grundfarben von MeshStandardMaterial leicht ab.
 * Wird nur bei merklicher Änderung neu geschrieben (keine Kosten pro Bild). Laub/transparente Materialien
 * werden ausgelassen.
 */
export class WetSurfaces {
  private entries: { m: THREE.MeshStandardMaterial; rough: number; color: THREE.Color }[] = [];
  private last = 0;

  constructor(roots: THREE.Object3D[]) {
    const seen = new Set<THREE.Material>();
    for (const root of roots) {
      root.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh || !mesh.material) return;
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const m of mats) {
          if (seen.has(m)) continue;
          seen.add(m);
          const s = m as THREE.MeshStandardMaterial;
          if (!s.isMeshStandardMaterial || s.transparent || s.alphaTest > 0 || s.metalness > 0.5 || s.roughness < 0.45) continue;
          if (s.name?.startsWith('ambient')) continue;
          this.entries.push({ m: s, rough: s.roughness, color: s.color.clone() });
        }
      });
    }
  }

  get materials(): number {
    return this.entries.length;
  }

  apply(wetness: number): void {
    const w = clamp01(wetness);
    if (Math.abs(w - this.last) < 0.025 && !(w === 0 && this.last !== 0)) return;
    this.last = w;
    for (const e of this.entries) {
      e.m.roughness = e.rough * (1 - 0.42 * w);
      e.m.color.copy(e.color).multiplyScalar(1 - 0.2 * w);
    }
  }

  /** Ursprungswerte wiederherstellen */
  reset(): void {
    this.apply(0);
  }
}
