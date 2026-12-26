import * as THREE from 'three';
import type { RegionDef } from '../../data/types';
import type { Heightfield } from '../../world/heightfield';
import type { CritterSfxId } from '../audio';
import { qualityProfile } from '../quality';
import type { LightAnchor } from '../types';
import { BirdLife, type BirdCounts, type FaunaCtx } from './birds';
import { StepFx } from './fx';
import { buildHabitat, probeHeights, roofPerches, wallPerches, type Habitat } from './habitat';
import { InsectLife, type InsectCounts } from './insects';
import { ParticlePool } from './particles';
import { Precipitation } from './precipitation';
import { clamp01, smoothstep } from './random';
import { WaterLife } from './water';
import type { WeatherState } from './weather';

export { BarkSystem, barkTime, type BarkContext, type BarkEvent, type BarkNpc } from './barks';
export { WeatherLook, WetSurfaces, type WeatherPostHints } from './look';
export { WEATHER_KINDS, WEATHER_LABEL, WeatherSystem, weatherAt, weatherSeed, type WeatherEvent, type WeatherKind, type WeatherSave, type WeatherState } from './weather';
export { StepFx } from './fx';

export type AmbientQuality = 'low' | 'medium' | 'high' | 'ultra';

/** Was AmbientLife zum Abspielen von Tierlauten braucht (AudioEngine erfüllt das) */
export interface AmbientAudio {
  critter(id: CritterSfxId, opts?: { volume?: number; pan?: number; distance?: number }): void;
}

export interface AmbientUpdate {
  /** Echtzeit-Sekunden seit dem letzten Bild */
  dt: number;
  /** Echtzeit-Sekunden (fortlaufend) */
  time: number;
  day: number;
  /** Minute des Tages */
  minute: number;
  nightFactor: number;
  playerPos: THREE.Vector3;
  playerRunning?: boolean;
  camera: THREE.Camera;
  /** Innenraum oder Stollen: Fauna/Regen aus (Schrittstaub bleibt) */
  isInterior: boolean;
  weather: WeatherState;
}

export interface Counts {
  birds: BirdCounts;
  insects: InsectCounts;
  rain: number;
  splash: number;
  fx: number;
  ripples: number;
}

/** „Ultra“ ändert nur Licht und Schatten: gleiche Fauna wie „Hoch“ */
const COUNTS: Record<AmbientQuality, Counts> = {
  low: { birds: { flocks: 1, perFlock: 10, crows: 4, raptors: 1, bats: 4 }, insects: { butterflies: 8, dragonflies: 3, fireflies: 30, mothsPerLantern: 2, lanterns: 4 }, rain: 700, splash: 60, fx: 64, ripples: 16 },
  medium: { birds: { flocks: 2, perFlock: 14, crows: 6, raptors: 1, bats: 7 }, insects: { butterflies: 16, dragonflies: 6, fireflies: 70, mothsPerLantern: 3, lanterns: 6 }, rain: 1500, splash: 120, fx: 96, ripples: 28 },
  high: { birds: { flocks: 3, perFlock: 18, crows: 7, raptors: 2, bats: 10 }, insects: { butterflies: 28, dragonflies: 10, fireflies: 120, mothsPerLantern: 4, lanterns: 10 }, rain: 2800, splash: 200, fx: 128, ripples: 40 },
  ultra: { birds: { flocks: 3, perFlock: 18, crows: 7, raptors: 2, bats: 10 }, insects: { butterflies: 28, dragonflies: 10, fireflies: 120, mothsPerLantern: 4, lanterns: 10 }, rain: 2800, splash: 200, fx: 128, ripples: 40 },
};

/** Partikelfaktor, auf den die Tabelle abgestimmt ist (= Profilwerte bei Einführung der Profile) */
const TABLE_PARTICLES: Record<AmbientQuality, number> = { ultra: 1, high: 1, medium: 0.6, low: 0.35 };

/**
 * Budgets je Qualität (PERF2): Fauna aus der Tabelle; Teilchen (Regen, Spritzer, Staub/Atem, Ringe,
 * Glühwürmchen, Motten) folgen zusätzlich dem Partikelbudget `particles` des zentralen Profils.
 */
export function ambientCounts(q: AmbientQuality): Counts {
  const base = COUNTS[q];
  const f = qualityProfile(q).particles / TABLE_PARTICLES[q];
  const s = (n: number, min = 0) => Math.max(min, Math.round(n * f));
  return {
    birds: base.birds,
    insects: { ...base.insects, fireflies: s(base.insects.fireflies), mothsPerLantern: s(base.insects.mothsPerLantern, 1) },
    rain: s(base.rain, 100),
    splash: s(base.splash, 16),
    fx: s(base.fx, 32),
    ripples: s(base.ripples, 8),
  };
}

/** Kühle für Atemwölkchen: Nacht/früher Morgen + feuchtes Wetter */
export function breathChill(w: WeatherState, nightFactor: number, minute: number): number {
  const h = minute / 60;
  const early = smoothstep(3.5, 5, h) * (1 - smoothstep(7.5, 9.5, h));
  return clamp01(smoothstep(0.45, 0.9, nightFactor) * 0.8 + early * 0.6 + w.chill * 0.45 - (1 - nightFactor) * 0.35);
}

const _right = new THREE.Vector3();
const _cam = new THREE.Vector3();

/**
 * Lebendige Welt im Außenbereich: Vögel, Insekten, Fische, Regen, Spritzer, Schrittstaub, Atem, Dorfgeräusche.
 * Höchstens 8 Drawcalls (Vögel, Insekten, Glühwürmchen, Motten, Fische, Ringe, Regen, 2 Teilchen-Pools),
 * nur nahe der Kamera aktiv.
 */
export class AmbientLife {
  readonly object = new THREE.Group();
  readonly habitat: Habitat;
  /** Schrittstaub/Atem (auch in Innenräumen nutzbar) */
  readonly steps: StepFx;
  private hf: Heightfield;
  private region: RegionDef;
  private audio: AmbientAudio | null;
  private quality: AmbientQuality;
  private fxPool!: ParticlePool;
  private splashPool!: ParticlePool;
  private birds!: BirdLife;
  private insects!: InsectLife;
  private water!: WaterLife;
  private rain!: Precipitation;
  private soundT: Record<string, number> = { dog: 8, hen: 3, rooster: 2 };
  private enabled = true;
  private lastCost = 0;

  constructor(scene: THREE.Scene, region: RegionDef, hf: Heightfield, quality: AmbientQuality = 'high', opts: { audio?: AmbientAudio | null } = {}) {
    this.hf = hf;
    this.region = region;
    this.quality = quality;
    this.audio = opts.audio ?? null;
    this.habitat = buildHabitat(region, hf);
    this.object.name = 'ambient';
    scene.add(this.object);
    this.build();
    this.steps = new StepFx(this.fxPool);
  }

  private build(): void {
    const c = ambientCounts(this.quality);
    this.fxPool = new ParticlePool(c.fx, { name: 'ambient.fx', soft: 1 });
    this.splashPool = new ParticlePool(c.splash, { name: 'ambient.splash', soft: 0, renderOrder: 7 });
    this.birds = new BirdLife(this.hf, this.habitat, c.birds);
    this.insects = new InsectLife(this.hf, this.habitat, c.insects);
    this.water = new WaterLife(this.hf, this.habitat, this.splashPool, c.ripples);
    this.rain = new Precipitation(this.hf, this.splashPool, c.rain);
    if (this.habitat.villageProbe) this.rain.setRoofProbe(this.habitat.villageProbe);
    this.object.add(this.birds.mesh, this.insects.mesh, this.insects.glow.points, this.insects.moths.points, this.water.fish, this.water.ripples, this.rain.lines, this.fxPool.points, this.splashPool.points);
  }

  private teardown(): void {
    this.birds.dispose();
    this.insects.dispose();
    this.water.dispose();
    this.rain.dispose();
    this.fxPool.dispose();
    this.splashPool.dispose();
  }

  /** Qualitätsstufe ändern (baut die Pools neu; Lebensraum/Abtastung bleibt) */
  setQuality(q: AmbientQuality): void {
    if (q === this.quality) return;
    this.quality = q;
    const stepsOn = this.steps.enabled;
    this.teardown();
    this.build();
    this.steps.setPool(this.fxPool);
    this.steps.enabled = stepsOn;
  }

  /** Alles an/aus (z. B. Einstellungen „Tierleben“) – Wetter-Regen bleibt Sache des Aufrufers */
  setEnabled(on: boolean): void {
    this.enabled = on;
    if (!on) for (const o of this.object.children) o.visible = false;
  }

  setAudio(audio: AmbientAudio | null): void {
    this.audio = audio;
  }

  /** Laternen für Motten (z. B. `world.settlement.lights.filter(a => a.nightOnly)`) */
  setLanterns(anchors: (LightAnchor | THREE.Vector3)[]): void {
    this.habitat.lanterns = anchors.map((a) => ((a as LightAnchor).pos ? (a as LightAnchor).pos.clone() : (a as THREE.Vector3).clone()));
  }

  /**
   * Einmalig nach dem Bau der Siedlung: tastet Dächer/Mauern von oben ab (drei kleine Render-Durchgänge,
   * asynchron zurückgelesen – blockiert nicht). Danach landen Vögel auf Firsten, Krähen auf der Ruine,
   * und unter Dächern regnet es nicht. Muss nicht abgewartet werden.
   */
  async probeSettlement(renderer: THREE.WebGLRenderer, settlementRoot: THREE.Object3D): Promise<{ roofPerches: number; ruinPerches: number }> {
    const z = this.habitat.zones;
    const y0 = this.region.terrain.baseHeight - 20;
    let roofs = 0, ruin = 0;
    try {
      const vSize = z.village.r * 2 + 20;
      const fSize = z.farm.r * 2 + 10;
      const [vp, fp, rp] = await Promise.all([
        probeHeights(renderer, settlementRoot, z.village.x, z.village.z, vSize, Math.min(640, Math.round(vSize / 0.25)), y0),
        probeHeights(renderer, settlementRoot, z.farm.x, z.farm.z, fSize, Math.min(400, Math.round(fSize / 0.25)), y0),
        probeHeights(renderer, settlementRoot, z.ruin.x, z.ruin.z, 50, 200, y0),
      ]);
      this.habitat.villageProbe = vp;
      this.rain.setRoofProbe(vp);
      const vr = roofPerches(this.region, this.hf, vp);
      z.village.perches.push(...vr);
      // Mühle liegt am Rand der Dorfabtastung
      z.mill.perches.push(...vr.filter((p) => Math.hypot(p.x - z.mill.x, p.z - z.mill.z) < z.mill.r + 8));
      const fr = roofPerches(this.region, this.hf, fp);
      z.farm.perches.push(...fr);
      roofs = vr.length + fr.length;
      const wr = wallPerches(this.hf, rp, 24);
      z.ruin.perches.push(...wr);
      ruin = wr.length;
    } catch (e) {
      console.warn('[ambient] Höhenabtastung fehlgeschlagen – Vögel landen nur auf Zäunen/Boden', e);
    }
    return { roofPerches: roofs, ruinPerches: ruin };
  }

  /** Schwarmzustände (Prüfstand) */
  debugFlocks(): ReturnType<BirdLife['debug']> {
    return this.birds.debug();
  }

  /** Ungefähre Kosten des letzten Bildes (ms CPU) und sichtbare Objekte */
  stats(): { cpuMs: number; drawObjects: number; birds: number; insects: number; water: number; rainDrops: number; particles: number } {
    let draw = 0;
    for (const o of this.object.children) if (o.visible) draw++;
    return { cpuMs: this.lastCost, drawObjects: draw, birds: this.birds.instances, insects: this.insects.instances, water: this.water.instances, rainDrops: this.rain.drawnDrops, particles: this.fxPool.active + this.splashPool.active };
  }

  update(u: AmbientUpdate): void {
    const t0 = performance.now();
    const cam = u.camera.getWorldPosition(_cam);
    _right.setFromMatrixColumn(u.camera.matrixWorld, 0);
    const audio = this.audio;
    const sound = (id: CritterSfxId, x: number, y: number, z: number, volume = 1) => {
      if (!audio) return;
      const dx = x - cam.x, dy = y - cam.y, dz = z - cam.z;
      const dist = Math.hypot(dx, dy, dz);
      if (dist > 140) return;
      const pan = dist > 0.01 ? (dx * _right.x + dy * _right.y + dz * _right.z) / dist : 0;
      audio.critter(id, { volume, pan: pan * 0.8, distance: dist });
    };
    const w = u.weather;
    const ctx: FaunaCtx = {
      dt: Math.min(0.1, u.dt),
      time: u.time,
      minute: u.minute,
      nightFactor: u.nightFactor,
      rain: w.rain,
      wind: w.windStrength,
      windDir: w.windDir,
      player: u.playerPos,
      playerRunning: !!u.playerRunning,
      camera: cam,
      sound,
    };
    const inside = u.isInterior;
    const on = this.enabled && !inside;
    // Wind treibt Staub/Atem
    const ws = 0.4 + 2.2 * w.windStrength;
    this.fxPool.windX = Math.sin(w.windDir) * ws;
    this.fxPool.windZ = Math.cos(w.windDir) * ws;
    if (on) {
      this.birds.update(ctx);
      this.insects.update(ctx, false);
      this.water.update(ctx, false);
      this.villageSounds(ctx);
    } else {
      this.birds.mesh.visible = false;
      this.insects.mesh.visible = false;
      this.insects.glow.points.visible = false;
      this.insects.moths.points.visible = false;
      this.water.fish.visible = false;
      this.water.ripples.visible = false;
    }
    this.rain.update(ctx.dt, cam, this.enabled ? w.rain : 0, w.windStrength, w.windDir, w.storm, inside, u.nightFactor);
    this.splashPool.update(ctx.dt);
    this.fxPool.update(ctx.dt);
    this.lastCost = performance.now() - t0;
  }

  private villageSounds(c: FaunaCtx): void {
    const z = this.habitat.zones;
    const h = c.minute / 60;
    const day = 1 - c.nightFactor;
    const dt = c.dt;
    const T = this.soundT;
    const dist = (x: number, zz: number) => Math.hypot(c.camera.x - x, c.camera.z - zz);
    const rainDamp = 1 - 0.6 * c.rain;
    const near = (zone: { x: number; z: number; r: number }, extra: number) => dist(zone.x, zone.z) < zone.r + extra;
    // Hunde im Dorf und auf dem Hof (nachts seltener, dann eher fern)
    T.dog -= dt;
    if (T.dog <= 0) {
      T.dog = (day > 0.5 ? 18 : 40) * (0.6 + Math.random() * 0.8);
      const zone = near(z.farm, 60) && Math.random() < 0.5 ? z.farm : z.village;
      if (near(zone, 90) && Math.random() < rainDamp) {
        const a = Math.random() * Math.PI * 2, r = zone.r * (0.3 + Math.random() * 0.6);
        c.sound('dog', zone.x + Math.cos(a) * r, this.hf.heightAt(zone.x, zone.z) + 0.5, zone.z + Math.sin(a) * r, 0.9);
      }
    }
    // Hühner (Gehege), tagsüber
    T.hen -= dt;
    if (T.hen <= 0) {
      T.hen = 4 + Math.random() * 7;
      if (day > 0.5) {
        for (const p of this.habitat.chickens) {
          if (dist(p[0], p[1]) < 45 && Math.random() < rainDamp) {
            c.sound('hen', p[0] + (Math.random() - 0.5) * 4, this.hf.heightAt(p[0], p[1]) + 0.3, p[1] + (Math.random() - 0.5) * 4, 0.8);
            break;
          }
        }
      }
    }
    // Hahn im Morgengrauen
    T.rooster -= dt;
    if (T.rooster <= 0) {
      T.rooster = 25 + Math.random() * 30;
      if (h > 4.8 && h < 7.5) {
        const p = this.habitat.chickens[0] ?? [z.farm.x, z.farm.z];
        if (dist(p[0], p[1]) < 160) c.sound('rooster', p[0], this.hf.heightAt(p[0], p[1]) + 1.5, p[1], 1);
      }
    }
  }

  dispose(): void {
    this.teardown();
    this.object.removeFromParent();
  }
}
