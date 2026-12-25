import * as THREE from 'three';
import { CONFIG } from '../config';
import { clamp, damp } from '../core/math';
import type { CollisionWorld } from '../world/collision';

/**
 * Third-Person-Kamera mit Orbit (Maus), einstellbarem Abstand (Mausrad),
 * Kollisionsschutz (Collider-Strahl + Bodenabtastung + Innenraumdecke) und Dialog-Framing.
 */
export class ThirdPersonCamera {
  yaw = Math.PI; // Blickrichtung der Kamera (0 = +Z)
  pitch = 0.32;
  targetDistance: number = CONFIG.camera.defaultDistance;
  /** vom Spieler gewählter Abstand (Mausrad); Innenräume begrenzen ihn nur vorübergehend */
  private preferredDistance: number = CONFIG.camera.defaultDistance;
  private distance: number = CONFIG.camera.defaultDistance;
  private pivot = new THREE.Vector3();
  private smoothedPivot = new THREE.Vector3();
  private initialized = false;
  sensitivity = 1;
  invertY = false;
  maxDistance: number = CONFIG.camera.maxDistance;
  ceiling: number | null = null;
  /** Innenraum: Kamera bleibt innerhalb dieser Grenzen (verhindert Blick durch Türöffnungen nach draußen) */
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number } | null = null;
  /** Dialog-Framing: Zielpunkt (NPC-Kopf) oder null */
  private focusTarget: THREE.Vector3 | null = null;
  private focusBlend = 0;
  private tmp = new THREE.Vector3();
  private tmp2 = new THREE.Vector3();
  private tmp3 = new THREE.Vector3();
  private tmp4 = new THREE.Vector3();
  private tmp5 = new THREE.Vector3();
  /**
   * Kamera-Kollision nur bei Bewegung: Ergebnis der Abtastung (Strahl + Boden) für unveränderten Drehpunkt,
   * Richtung und Wunschabstand wiederverwenden (Stand ohne Drehen kostet so keine Strahltests). Spätestens alle
   * 0,25 s wird neu abgetastet (bewegliche Hindernisse wie Türen).
   */
  private probe = { x: NaN, y: NaN, z: NaN, dx: NaN, dy: NaN, dz: NaN, want: NaN, ceil: NaN, coll: null as CollisionWorld | null, allowed: 0, age: 0 };
  private desired = new THREE.Vector3();
  /** aktueller tatsächlicher Kamerabstand (für Ausblenden der Spielfigur) */
  currentDistance = 4;
  /** Kamera steht näher als gewünscht (Wand, Decke, Raumgrenze) */
  constrained = false;

  // ── Spielgefühl (L) ──
  /** FOV-Erweiterung beim Rennen, minimale Laufbewegung, Nachziehen – alles abschaltbar */
  readonly feel = { fovKick: true, bob: true, shake: true, /** Nachzieh-Härte (größer = straffer) */ follow: 14 };
  private motion: CameraMotion = { speed: 0, running: false, grounded: true };
  private baseFov: number | null = null;
  private writtenFov = -1;
  private fovKick = 0;
  private bobPhase = 0;
  private bobAmp = 0;
  private dip = 0;
  private dipVel = 0;
  private shakeT = 0;
  private shakeDur = 0;
  private shakeAmp = 0;
  private clock = 0;
  private bobOffset = new THREE.Vector3();

  constructor(private camera: THREE.PerspectiveCamera) {}

  /** Optionen fürs Spielgefühl setzen (z. B. aus den Einstellungen: „Kamerabewegung“ aus) */
  setFeel(f: Partial<{ fovKick: boolean; bob: boolean; shake: boolean; follow: number }>): void {
    Object.assign(this.feel, f);
  }

  /** Bewegungszustand der Spielfigur (jedes Bild vor `update`) */
  setMotion(m: CameraMotion): void {
    this.motion = m;
  }

  /** Federnder Ruck nach unten (Landung): Stärke in m/s, z. B. 1.5 */
  bump(strength: number): void {
    this.dipVel -= Math.min(4, Math.max(0, strength));
  }

  /** Kurzes Beben (naher Donner …): amp in m, Dauer in s */
  shake(amp: number, duration = 0.6): void {
    if (!this.feel.shake) return;
    this.shakeAmp = Math.max(this.shakeAmp * (1 - this.shakeT / Math.max(0.01, this.shakeDur)), Math.min(0.25, amp));
    this.shakeDur = duration;
    this.shakeT = 0;
  }

  /** Nach außen gesetzte FOV (Einstellungen) übernehmen – sonst wird sie beim nächsten Bild erkannt */
  setBaseFov(fov: number): void {
    this.baseFov = fov;
  }

  private applyFeel(dt: number, dialog: boolean): void {
    this.clock += dt;
    const cam = this.camera;
    // FOV: Fremde Änderungen (Einstellungen) werden als neue Basis übernommen
    if (this.baseFov === null || Math.abs(cam.fov - this.writtenFov) > 1e-3) this.baseFov = cam.fov;
    const m = this.motion;
    const kickTarget = this.feel.fovKick && m.running && m.grounded && !dialog ? clamp((m.speed - 3) / 3.5, 0, 1) * 6 : 0;
    this.fovKick = damp(this.fovKick, kickTarget, kickTarget > this.fovKick ? 2.2 : 3.5, dt);
    const fov = this.baseFov + this.fovKick;
    if (Math.abs(fov - cam.fov) > 1e-3) {
      cam.fov = fov;
      cam.updateProjectionMatrix();
    }
    this.writtenFov = cam.fov;
    // Laufbewegung: sehr dezent, nur am Boden
    const moving = this.feel.bob && m.grounded && m.speed > 0.4 && !dialog;
    const ampTarget = moving ? (m.running ? 0.04 : 0.022) * clamp(m.speed / 4, 0.4, 1.2) : 0;
    this.bobAmp = damp(this.bobAmp, ampTarget, 6, dt);
    this.bobPhase += dt * Math.max(0.5, m.speed) * 1.25;
    // Feder für Landungs-Ruck
    this.dipVel += (-this.dip * 90 - this.dipVel * 11) * dt;
    this.dip += this.dipVel * dt;
    this.dip = clamp(this.dip, -0.3, 0.15);
    const b = this.bobOffset.set(0, 0, 0);
    if (this.bobAmp > 1e-4) {
      const p = this.bobPhase * Math.PI;
      b.y = Math.abs(Math.sin(p)) * this.bobAmp - this.bobAmp * 0.5;
      const side = Math.sin(p) * this.bobAmp * 0.45;
      b.x = Math.cos(this.yaw) * side;
      b.z = -Math.sin(this.yaw) * side;
    }
    b.y += this.dip;
    if (this.shakeT < this.shakeDur) {
      this.shakeT += dt;
      const k = this.shakeAmp * (1 - this.shakeT / this.shakeDur);
      const t = this.clock * 31;
      b.x += k * Math.sin(t * 1.3);
      b.y += k * Math.sin(t * 1.7 + 1.1) * 0.7;
      b.z += k * Math.sin(t * 1.1 + 2.3);
    }
  }

  rotate(dx: number, dy: number): void {
    const s = CONFIG.camera.sensitivity * this.sensitivity;
    this.yaw -= dx * s;
    this.pitch = clamp(this.pitch + dy * s * (this.invertY ? -1 : 1), -0.35, 1.25);
  }

  zoom(steps: number): void {
    this.targetDistance = clamp(this.targetDistance * (1 + steps * 0.12), CONFIG.camera.minDistance, this.maxDistance);
    this.preferredDistance = this.targetDistance;
  }

  /**
   * Größter Abstand (Innenräume sind enger). Der selbst gewählte Abstand bleibt erhalten: Nach einem Innenraum fährt
   * die Kamera draußen wieder auf ihn zurück (bis 2.19 blieb sie auf dem engeren Innenraum-Abstand stehen).
   */
  setMaxDistance(d: number): void {
    this.maxDistance = d;
    this.targetDistance = Math.min(this.preferredDistance, d);
  }

  /** Sofort hinter die Figur setzen (nach Teleport/Bereichswechsel) */
  snapBehind(facingYaw: number): void {
    this.yaw = facingYaw;
    this.initialized = false;
    this.distance = this.targetDistance;
  }

  setFocus(target: THREE.Vector3 | null): void {
    if (target) this.focusTarget = (this.focusTarget ?? new THREE.Vector3()).copy(target);
    else this.focusTarget = null;
  }

  /** Vorwärtsrichtung der Kamera in der XZ-Ebene */
  forward(out: THREE.Vector3): THREE.Vector3 {
    return out.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
  }

  update(
    dt: number,
    playerPos: THREE.Vector3,
    eyeHeight: number,
    collision: CollisionWorld | null,
    groundAt: (x: number, z: number) => number,
  ): void {
    this.pivot.set(playerPos.x, playerPos.y + eyeHeight * 0.92, playerPos.z);
    if (!this.initialized) {
      this.smoothedPivot.copy(this.pivot);
      this.initialized = true;
    } else {
      // weiches Nachziehen; bei großem Rückstand (Teleport/Rennen) straffer, damit die Figur nie davonläuft
      const lag = Math.hypot(this.pivot.x - this.smoothedPivot.x, this.pivot.z - this.smoothedPivot.z);
      const k = this.feel.follow * (1 + Math.max(0, lag - 0.6) * 2);
      this.smoothedPivot.x = damp(this.smoothedPivot.x, this.pivot.x, k, dt);
      this.smoothedPivot.z = damp(this.smoothedPivot.z, this.pivot.z, k, dt);
      this.smoothedPivot.y = damp(this.smoothedPivot.y, this.pivot.y, 10, dt);
    }
    this.applyFeel(dt, this.focusTarget !== null || this.focusBlend > 0.05);
    const p = this.smoothedPivot;

    // Orbit-Position
    const cp = Math.cos(this.pitch);
    const dir = this.tmp.set(-Math.sin(this.yaw) * cp, Math.sin(this.pitch), -Math.cos(this.yaw) * cp).normalize();
    const want = this.targetDistance;
    let allowed = want;
    const pr = this.probe;
    const ceil = this.ceiling ?? NaN;
    pr.age += dt;
    if (
      pr.age < 0.25 &&
      pr.coll === collision && pr.x === p.x && pr.y === p.y && pr.z === p.z && pr.dx === dir.x && pr.dy === dir.y && pr.dz === dir.z &&
      pr.want === want && (pr.ceil === ceil || (pr.ceil !== pr.ceil && ceil !== ceil))
    ) {
      allowed = pr.allowed;
    } else {
      if (collision) {
        const hit = collision.raycast([p.x, p.y, p.z], [dir.x, dir.y, dir.z], want + 0.3);
        if (hit < Infinity) allowed = Math.min(allowed, hit - 0.3);
      }
      // Boden abtasten
      for (let s = 0.5; s <= want; s += 0.4) {
        const x = p.x + dir.x * s, y = p.y + dir.y * s, z = p.z + dir.z * s;
        if (y < groundAt(x, z) + 0.25) {
          allowed = Math.min(allowed, s - 0.35);
          break;
        }
      }
      if (this.ceiling !== null && dir.y > 0.01) {
        const maxS = (this.ceiling - 0.3 - p.y) / dir.y;
        if (maxS > 0) allowed = Math.min(allowed, maxS);
      }
      pr.coll = collision;
      pr.x = p.x;
      pr.y = p.y;
      pr.z = p.z;
      pr.dx = dir.x;
      pr.dy = dir.y;
      pr.dz = dir.z;
      pr.want = want;
      pr.ceil = ceil;
      pr.allowed = allowed;
      pr.age = 0;
    }
    if (this.bounds) {
      const b = this.bounds;
      allowed = Math.min(allowed, boundLimit(p.x, dir.x, b.minX, b.maxX), boundLimit(p.z, dir.z, b.minZ, b.maxZ));
    }
    allowed = Math.max(0.35, allowed);
    // sofort heranziehen, langsam wieder herausfahren
    this.distance = allowed < this.distance ? allowed : damp(this.distance, allowed, 3, dt);
    this.currentDistance = this.distance;
    // von Wand/Decke herangezogen (nicht selbst herangezoomt) → Spielfigur darf früher durchscheinen
    this.constrained = this.distance < want - 0.25;
    this.desired.copy(p).addScaledVector(dir, this.distance);

    // Dialog-Framing (Über-die-Schulter)
    const blendTarget = this.focusTarget ? 1 : 0;
    this.focusBlend = damp(this.focusBlend, blendTarget, 4, dt);
    if (this.focusBlend > 0.001 && this.focusTarget) {
      // wiederverwendete Hilfsvektoren (keine Allokation pro Bild)
      const head = this.tmp2.copy(this.pivot);
      const toNpc = this.tmp3.subVectors(this.focusTarget, head);
      toNpc.y = 0;
      const len = toNpc.length() || 1;
      toNpc.divideScalar(len);
      const rx = -toNpc.z, rz = toNpc.x;
      const framePos = this.tmp4.copy(head).addScaledVector(toNpc, -1.6);
      framePos.x += rx * 0.75;
      framePos.z += rz * 0.75;
      framePos.y = Math.max(head.y + 0.25, this.focusTarget.y + 0.1);
      if (collision) {
        const d = this.tmp5.copy(framePos).sub(head);
        const l = d.length();
        d.divideScalar(l);
        const hit = collision.raycast([head.x, head.y, head.z], [d.x, d.y, d.z], l + 0.2);
        if (hit < l + 0.2) framePos.copy(head).addScaledVector(d, Math.max(0.4, hit - 0.25));
      }
      if (this.bounds) {
        framePos.x = clamp(framePos.x, this.bounds.minX, this.bounds.maxX);
        framePos.z = clamp(framePos.z, this.bounds.minZ, this.bounds.maxZ);
      }
      this.desired.lerp(framePos, this.focusBlend);
      const lookAtFocus = this.tmp3.lerpVectors(head, this.focusTarget, 0.6);
      const lookAt = this.tmp5.copy(p).lerp(lookAtFocus, this.focusBlend);
      this.camera.position.copy(this.desired);
      this.camera.lookAt(lookAt);
      return;
    }
    this.camera.position.copy(this.desired);
    this.camera.lookAt(p);
    // Laufbewegung/Ruck/Beben nur auf die Kameraposition (Blickziel bleibt ruhig → kein Schwanken des Horizonts)
    if (this.bobOffset.lengthSq() > 1e-8) {
      const o = this.bobOffset;
      // nicht unter den Boden / durch die Decke drücken
      const y = this.camera.position.y + o.y;
      const g = groundAt(this.camera.position.x, this.camera.position.z) + 0.2;
      this.camera.position.x += o.x;
      this.camera.position.z += o.z;
      this.camera.position.y = Math.max(g, this.ceiling !== null ? Math.min(this.ceiling - 0.2, y) : y);
    }
  }
}

/** Bewegungszustand für das Spielgefühl der Kamera */
export interface CameraMotion {
  /** horizontale Geschwindigkeit in m/s */
  speed: number;
  running: boolean;
  /** am Boden (nicht springend/fallend) */
  grounded: boolean;
}

/** Abstand entlang einer Achse bis zur Bereichsgrenze (für die Kamerabegrenzung) */
function boundLimit(pos: number, d: number, lo: number, hi: number): number {
  return d > 1e-4 ? (hi - pos) / d : d < -1e-4 ? (lo - pos) / d : Infinity;
}
