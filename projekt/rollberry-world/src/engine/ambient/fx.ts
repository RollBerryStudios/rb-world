import type * as THREE from 'three';
import type { Surface } from '../audio';
import type { ParticlePool } from './particles';

/**
 * Kleine Spielgefühl-Effekte an der Spielfigur (und auf Wunsch an Bewohnern):
 * Bodenstaub/Schlammspritzer/Wasserspritzer bei Schritten und Atemwölkchen in kühlen Nächten.
 */
export class StepFx {
  private pool: ParticlePool;
  private breathT = 0;
  /** an/aus (Einstellungen) */
  enabled = true;

  constructor(pool: ParticlePool) {
    this.pool = pool;
  }

  /** nach Qualitätswechsel (neuer Teilchen-Pool) */
  setPool(pool: ParticlePool): void {
    this.pool = pool;
  }

  /**
   * Bei jedem Schritt (PlayerController-Ergebnis `footstep`) aufrufen.
   * @param wetness 0..1 aus dem Wetter: nasser Boden staubt nicht, sondern spritzt
   */
  step(pos: THREE.Vector3, surface: Surface, running: boolean, wetness = 0, light = 1): void {
    if (!this.enabled) return;
    const p = this.pool;
    const k = running ? 1 : 0.55;
    if (surface === 'water') {
      const n = running ? 9 : 5;
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2, s = 0.5 + Math.random() * (running ? 1.4 : 0.8);
        p.emit({ x: pos.x + Math.cos(a) * 0.15, y: pos.y + 0.05, z: pos.z + Math.sin(a) * 0.15, vx: Math.cos(a) * s, vy: 1.2 + Math.random() * (running ? 1.8 : 1), vz: Math.sin(a) * s, life: 0.45 + Math.random() * 0.2, size0: 0.05, size1: 0.03, r: 0.8 * light, g: 0.86 * light, b: 0.92 * light, alpha: 0.8, gravity: 9.8, floor: pos.y - 0.1 });
      }
      return;
    }
    if (wetness > 0.45 && (surface === 'dirt' || surface === 'grass' || surface === 'sand')) {
      // Schlamm-/Pfützenspritzer
      const n = running ? 4 : 2;
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2, s = 0.3 + Math.random() * 0.6 * k;
        p.emit({ x: pos.x, y: pos.y + 0.03, z: pos.z, vx: Math.cos(a) * s, vy: 0.8 + Math.random() * 0.8 * k, vz: Math.sin(a) * s, life: 0.3, size0: 0.035, size1: 0.025, r: 0.32 * light, g: 0.27 * light, b: 0.2 * light, alpha: 0.75 * wetness, gravity: 9.8, floor: pos.y });
      }
      return;
    }
    let col: [number, number, number] | null = null;
    let amount = 0;
    if (surface === 'dirt') {
      col = [0.42, 0.34, 0.24];
      amount = 1;
    } else if (surface === 'sand') {
      col = [0.62, 0.55, 0.4];
      amount = 1.2;
    } else if (surface === 'grass') {
      col = [0.38, 0.36, 0.26];
      amount = 0.35;
    } else if (surface === 'stone') {
      col = [0.45, 0.43, 0.4];
      amount = 0.25;
    }
    if (!col) return;
    const dry = 1 - Math.min(1, wetness * 2);
    const n = Math.round((running ? 3 : 1.4) * amount * dry + Math.random() * 0.6);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      p.emit({ x: pos.x + Math.cos(a) * 0.12, y: pos.y + 0.06, z: pos.z + Math.sin(a) * 0.12, vx: Math.cos(a) * 0.35 * k, vy: 0.25 + Math.random() * 0.3 * k, vz: Math.sin(a) * 0.35 * k, life: 0.9 + Math.random() * 0.6, size0: 0.12, size1: 0.45 + 0.25 * k, r: col[0] * light, g: col[1] * light, b: col[2] * light, alpha: 0.32 * amount, gravity: -0.05, drag: 2.2 });
    }
  }

  /**
   * Atemwölkchen: jedes Bild mit Kopfposition + Blickrichtung aufrufen. `chill` 0..1
   * (z. B. Nacht × Wetterkühle – siehe AmbientLife.breathChill).
   */
  breathe(dt: number, head: THREE.Vector3, forwardX: number, forwardZ: number, chill: number, running: boolean, light = 1): void {
    if (!this.enabled || chill < 0.15) return;
    this.breathT -= dt;
    if (this.breathT > 0) return;
    this.breathT = (running ? 1.4 : 3.2) * (0.85 + Math.random() * 0.3);
    const v = running ? 0.9 : 0.55;
    const l = 0.75 * light + 0.1;
    for (let i = 0; i < 3; i++) {
      this.pool.emit({
        x: head.x + forwardX * 0.18,
        y: head.y - 0.08,
        z: head.z + forwardZ * 0.18,
        vx: forwardX * v * (0.8 + i * 0.15),
        vy: 0.06,
        vz: forwardZ * v * (0.8 + i * 0.15),
        life: 1.1 + i * 0.15,
        size0: 0.05,
        size1: 0.32,
        r: l,
        g: l,
        b: l * 1.04,
        alpha: 0.22 * Math.min(1, chill),
        gravity: -0.04,
        drag: 2.5,
      });
    }
  }
}
