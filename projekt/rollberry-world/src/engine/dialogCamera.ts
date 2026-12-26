import * as THREE from 'three';
import type { DialogDef, DialogMood, Effect } from '../data/types';
import type { CollisionWorld } from '../world/collision';
import type { CharacterModel } from './character';
import { inferMood, moodForNode } from './character/mood';

/**
 * Filmische Dialogkamera und Gesprächsregie.
 *
 * DialogCamera: Schuss/Gegenschuss über die Schulter (NPC spricht → Blick auf das NPC-Gesicht über die Schulter
 * des Spielers; Spieler antwortet → Gegenschuss), Halbtotale beider bei der Antwortwahl. Einstellungen werden
 * als Bogen um die Gesprächsachse weich ineinander überführt (180°-Regel: die Kamera bleibt auf einer Seite),
 * leicht engere Brennweite, Atem-/Handkamera, kollisionsfrei per CollisionWorld-Raycast (Wände, Decke, Boden,
 * Raumgrenzen) und mit sanfter Ein-/Ausblendung zur Spielkamera.
 *
 * DialogDirector: verbindet die Phasen des Dialogfensters (src/ui/dialog.ts → onDialogPhase) mit Kamera,
 * Mimik, Lippenbewegung, Gesten und Blickkontakt der beiden Figuren.
 */

export type DialogSpeaker = 'npc' | 'player' | 'both';

/** Figur im Gespräch (CharacterModel erfüllt diese Form) */
export interface DialogSubject {
  readonly root: THREE.Object3D;
  getHeadWorldPos(out: THREE.Vector3): THREE.Vector3;
  dims: { height: number; eyeHeight: number; radius?: number };
}

/** Umgebung für Kollision (AreaRuntime erfüllt collision/groundAt; Decke/Grenzen wie ThirdPersonCamera) */
export interface DialogCameraArea {
  collision: CollisionWorld | null;
  groundAt?: (x: number, z: number) => number;
  /** Innenraum: Deckenhöhe (Welt-y) */
  ceiling?: number | null;
  /** Innenraum: Kamera bleibt innerhalb dieser Grenzen */
  bounds?: { minX: number; maxX: number; minZ: number; maxZ: number } | null;
  /**
   * Kopfpositionen umstehender Figuren (Version 2.19): Die Kamera stellt sich nicht in sie hinein und filmt nicht
   * durch sie hindurch – wichtig, wenn mehrere beisammenstehen (Lagerfeuer, Schankraum). Seit Version 3.0 auch Tiere
   * mit eigenem Radius `r` (Pferd auf der Koppel: Die Kamera stand mitten darin, das Bild war schwarz).
   */
  readonly bystanders?: readonly { x: number; y: number; z: number; r?: number }[] | null;
}

export interface DialogCameraOptions {
  /** Einblenden von der Spielkamera (s) */
  blendIn?: number;
  /** Ausblenden zurück zur Spielkamera (s) */
  blendOut?: number;
  /** Brennweite: Faktor auf das Sichtfeld der Spielkamera (über die Schulter / Halbtotale) */
  fovOts?: number;
  fovWide?: number;
  /** Stärke der Hand-/Atembewegung (0 = ruhig) */
  handheld?: number;
  /** Mindestdauer einer Einstellung, bevor auf eine andere gewechselt wird (s) */
  minShot?: number;
  /**
   * Bildverschiebung (Objektiv-Shift) als Anteil der Bildhöhe: Köpfe rücken ins obere Bilddrittel, damit das
   * Dialogfenster unten sie nicht verdeckt (0 = Bildmitte)
   */
  frameShift?: number;
}

/** Parameter einer Einstellung im Gesprächsrahmen (Mitte M, Achse A Spieler→NPC, Seite s) */
interface ShotParams {
  /** Winkel um M: 0 = hinter dem NPC (Blick auf Spieler), π = hinter dem Spieler */
  th: number;
  /** Abstand von M (horizontal) */
  rho: number;
  /** Höhe über der mittleren Kopfhöhe */
  y: number;
  /** Blickziel: 0 = Spielerkopf … 1 = NPC-Kopf */
  lt: number;
  /** seitliche Verschiebung des Blickziels (× Seite) */
  lat: number;
  /** Höhenversatz des Blickziels */
  ly: number;
  /** Sichtfeld-Faktor */
  fov: number;
}

const KEYS: (keyof ShotParams)[] = ['th', 'rho', 'y', 'lt', 'lat', 'ly', 'fov'];

/** Kritisch gedämpfte Feder (weiches Anfahren und Abbremsen) */
class Spring {
  x = 0;
  v = 0;
  constructor(public omega = 4) {}
  step(target: number, dt: number): number {
    const w = this.omega;
    const a = w * w * (target - this.x) - 2 * w * this.v;
    this.v += a * dt;
    this.x += this.v * dt;
    return this.x;
  }
  snap(x: number): void {
    this.x = x;
    this.v = 0;
  }
}

function smooth01(t: number): number {
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return t * t * (3 - 2 * t);
}

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Vector3();
const _d = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _e = new THREE.Euler();
const UP = new THREE.Vector3(0, 1, 0);

/** Höchste Nummer der Einstellungsvarianten (0 Grundeinstellung … 4 nah und hoch, 5 und 6 Ausweg von der Seite) */
const LAST_VARIANT = 6;

export class DialogCamera {
  readonly opts: Required<DialogCameraOptions>;
  private player: DialogSubject | null = null;
  private npc: DialogSubject | null = null;
  private area: DialogCameraArea = { collision: null };
  private side = 1;
  private cur: DialogSpeaker = 'npc';
  private queued: DialogSpeaker | null = null;
  private shotAge = 0;
  private springs: Record<keyof ShotParams, Spring>;
  private target: ShotParams = { th: 2.8, rho: 1.5, y: 0, lt: 1, lat: 0, ly: 0, fov: 0.75 };
  /** Variante je Einstellung (0 = Standard, 1 = näher, 2 = höher, 3 = steiler zur Seite) */
  private variant: Record<DialogSpeaker, number> = { npc: 0, player: 0, both: 0 };
  private variantTimer = 0;
  private weight = 0;
  private blendDir: 0 | 1 | -1 = 0;
  private baseFov = 60;
  private fovKnown = false;
  private time = 0;
  private endResolve: (() => void)[] = [];
  private endTimer: ReturnType<typeof setTimeout> | null = null;
  private first = true;
  private shifted = false;
  private lastCamera: THREE.PerspectiveCamera | null = null;
  /** Letzte Kamerapose der Einstellung (Welt), für Prüfungen */
  readonly shotPos = new THREE.Vector3();
  readonly shotLook = new THREE.Vector3();
  // Rahmen
  private P = new THREE.Vector3();
  private N = new THREE.Vector3();
  private M = new THREE.Vector3();
  private A = new THREE.Vector3(0, 0, 1);
  private R = new THREE.Vector3(1, 0, 0);
  private dist = 1.4;

  constructor(opts: DialogCameraOptions = {}) {
    this.opts = {
      blendIn: opts.blendIn ?? 0.9,
      blendOut: opts.blendOut ?? 0.75,
      // enger als früher (0,74): das Gegenüber steht größer im Bild, sein Gesicht ist besser zu lesen (Version 2.6)
      fovOts: opts.fovOts ?? 0.47,
      fovWide: opts.fovWide ?? 0.86,
      handheld: opts.handheld ?? 1,
      minShot: opts.minShot ?? 1.4,
      frameShift: opts.frameShift ?? 0.17,
    };
    this.springs = { th: new Spring(3.6), rho: new Spring(3.6), y: new Spring(3.6), lt: new Spring(4.2), lat: new Spring(4.2), ly: new Spring(4.2), fov: new Spring(3.2) };
  }

  /** Läuft (inkl. Ein-/Ausblendung)? */
  get active(): boolean {
    return this.weight > 0 || this.blendDir === 1;
  }

  /** Überblendung 0 (Spielkamera) … 1 (Dialogkamera) */
  get blend(): number {
    return smooth01(this.weight);
  }

  get speaker(): DialogSpeaker {
    return this.cur;
  }

  /** Gespräch beginnen. Die Einstellung startet mit `speaker` (Standard: NPC spricht). */
  begin(player: DialogSubject, npc: DialogSubject, area: DialogCameraArea, opts: { speaker?: DialogSpeaker } = {}): void {
    this.player = player;
    this.npc = npc;
    this.area = area;
    this.cur = opts.speaker ?? 'npc';
    this.queued = null;
    this.shotAge = 0;
    this.blendDir = 1;
    this.first = true;
    this.variant = { npc: 0, player: 0, both: 0 };
    this.variantTimer = 0;
    if (this.endTimer) clearTimeout(this.endTimer);
    this.endTimer = null;
    this.frame();
    this.side = this.chooseSide();
    this.pickVariants();
    this.target = this.shot(this.cur, this.variant[this.cur]);
    for (const k of KEYS) this.springs[k].snap(this.target[k]);
  }

  /** Wer spricht: 'npc' (über die Schulter des Spielers), 'player' (Gegenschuss), 'both' (Halbtotale) */
  setSpeaker(s: DialogSpeaker, opts: { cut?: boolean; force?: boolean } = {}): void {
    if (!this.player) return;
    if (s === this.cur && !opts.cut) {
      this.queued = null;
      return;
    }
    if (!opts.cut && !opts.force && this.shotAge < this.opts.minShot) {
      this.queued = s;
      return;
    }
    this.applySpeaker(s, !!opts.cut);
  }

  private applySpeaker(s: DialogSpeaker, cut: boolean): void {
    this.cur = s;
    this.queued = null;
    this.shotAge = 0;
    this.target = this.shot(s, this.variant[s]);
    if (cut) for (const k of KEYS) this.springs[k].snap(this.target[k]);
  }

  /** Zurück zur Spielkamera; das Versprechen erfüllt sich nach der Ausblendung */
  end(): Promise<void> {
    if (!this.active) return Promise.resolve();
    this.blendDir = -1;
    return new Promise<void>((resolve) => {
      this.endResolve.push(resolve);
      // Falls update nicht mehr aufgerufen wird (Pause), trotzdem auflösen
      if (this.endTimer) clearTimeout(this.endTimer);
      this.endTimer = setTimeout(() => this.finish(null), (this.opts.blendOut + 1.5) * 1000);
    });
  }

  /** Sofort beenden (z. B. Bereichswechsel); stellt das Sichtfeld wieder her */
  cancel(camera?: THREE.PerspectiveCamera): void {
    this.finish(camera ?? null);
  }

  private finish(camera: THREE.PerspectiveCamera | null): void {
    const cam = camera ?? this.lastCamera;
    if (cam && this.shifted) {
      cam.clearViewOffset();
      this.shifted = false;
    }
    // Sichtfeld immer zurückstellen – auch wenn das Ende über den Zeitgeber kommt (ohne Kamera im Aufruf). Sonst blieb
    // bei sehr niedriger Bildrate das enge Gesprächs-Sichtfeld stehen und wurde beim nächsten Gespräch noch enger.
    if (cam && this.fovKnown) {
      cam.fov = this.baseFov;
      cam.updateProjectionMatrix();
    }
    this.lastCamera = null;
    this.weight = 0;
    this.blendDir = 0;
    this.fovKnown = false;
    this.player = this.npc = null;
    if (this.endTimer) clearTimeout(this.endTimer);
    this.endTimer = null;
    const list = this.endResolve;
    this.endResolve = [];
    for (const r of list) r();
  }

  /**
   * Jedes Bild NACH der Spielkamera aufrufen: liest deren Pose aus `camera`, überblendet zur Dialogeinstellung
   * und schreibt Position, Ausrichtung und Sichtfeld zurück.
   */
  update(dt: number, camera: THREE.PerspectiveCamera): void {
    if (!this.player || !this.npc || (!this.active && this.blendDir === 0)) return;
    dt = Math.min(Math.max(dt, 0), 0.1);
    this.time += dt;
    this.lastCamera = camera;
    if (!this.fovKnown) {
      this.baseFov = camera.fov;
      this.fovKnown = true;
    }
    // Überblendung
    if (this.blendDir === 1) this.weight = Math.min(1, this.weight + dt / this.opts.blendIn);
    else if (this.blendDir === -1) this.weight = Math.max(0, this.weight - dt / this.opts.blendOut);
    if (this.blendDir === -1 && this.weight <= 0) {
      camera.fov = this.baseFov;
      if (this.shifted) camera.clearViewOffset();
      this.shifted = false;
      camera.updateProjectionMatrix();
      this.finish(null);
      return;
    }
    this.frame();
    this.shotAge += dt;
    if (this.queued && this.shotAge >= this.opts.minShot) this.applySpeaker(this.queued, false);
    // Hindernisse regelmäßig neu bewerten (Figuren bewegen sich leicht)
    this.variantTimer -= dt;
    if (this.variantTimer <= 0) {
      this.variantTimer = 0.5;
      const before = this.variant[this.cur];
      this.pickVariants();
      if (this.variant[this.cur] !== before || this.first) this.target = this.shot(this.cur, this.variant[this.cur]);
      else this.target = this.shot(this.cur, before);
    } else this.target = this.shot(this.cur, this.variant[this.cur]);
    this.first = false;
    const p: ShotParams = { th: 0, rho: 0, y: 0, lt: 0, lat: 0, ly: 0, fov: 0 };
    for (const k of KEYS) p[k] = this.springs[k].step(this.target[k], dt);
    // Kamerapose der Einstellung
    const pos = this.place(p, this.shotPos);
    this.safeguard(pos);
    const look = this.lookPoint(p, this.shotLook);
    // Handkamera / Atmen
    const hh = this.opts.handheld;
    const t = this.time;
    pos.x += (Math.sin(t * 0.61) * 0.6 + Math.sin(t * 1.37 + 1) * 0.4) * 0.006 * hh;
    pos.y += (Math.sin(t * (Math.PI * 2) / 4.2) * 0.005 + Math.sin(t * 1.9 + 2) * 0.0015) * hh;
    pos.z += (Math.sin(t * 0.47 + 2) * 0.6 + Math.sin(t * 1.13) * 0.4) * 0.006 * hh;
    _m.lookAt(pos, look, UP);
    _q.setFromRotationMatrix(_m);
    _e.set(
      (Math.sin(t * 0.83 + 0.5) * 0.6 + Math.sin(t * 2.1) * 0.25) * 0.0035 * hh,
      (Math.sin(t * 0.57 + 1.7) * 0.6 + Math.sin(t * 1.7 + 0.3) * 0.25) * 0.0045 * hh,
      Math.sin(t * 0.39 + 2.2) * 0.003 * hh,
      'YXZ',
    );
    _q.multiply(_q2.setFromEuler(_e));
    // Mit der Spielkamera mischen
    const w = smooth01(this.weight);
    camera.position.lerp(pos, w);
    camera.quaternion.slerp(_q, w);
    if (w < 1) this.safeguard(camera.position);
    const fov = this.baseFov + (this.baseFov * p.fov - this.baseFov) * w;
    // Objektiv-Shift: Blickziel ins obere Bilddrittel (das Dialogfenster liegt unten)
    const shift = this.opts.frameShift * w;
    const v = camera.view;
    // setViewOffset setzt das Seitenverhältnis der Kamera auf Breite/Höhe seiner Angaben. Mit (1, 1) stand es in jedem
    // Gespräch auf 1:1 und das Bild war um das 1,8-Fache in die Breite gezogen (behoben in Version 3.0).
    const aspect = camera.aspect;
    const shiftChanged = shift > 1e-4 ? !v || !v.enabled || Math.abs(v.offsetY - shift) > 1e-4 || v.fullWidth !== aspect : this.shifted;
    if (Math.abs(camera.fov - fov) > 1e-3 || shiftChanged) {
      camera.fov = fov;
      if (shift > 1e-4) {
        camera.setViewOffset(aspect, 1, 0, shift, aspect, 1);
        this.shifted = true;
      } else if (this.shifted) {
        camera.clearViewOffset();
        this.shifted = false;
      }
      camera.updateProjectionMatrix();
    }
    camera.updateMatrixWorld();
  }

  // ───────────────────────────── Geometrie ─────────────────────────────

  /** Gesprächsrahmen aus den Kopfpositionen */
  private frame(): void {
    if (!this.player || !this.npc) return;
    this.player.getHeadWorldPos(this.P);
    this.npc.getHeadWorldPos(this.N);
    _a.subVectors(this.N, this.P);
    _a.y = 0;
    let d = _a.length();
    if (d < 0.2) {
      // Figuren (fast) übereinander: Blickrichtung des Spielers als Achse
      _a.set(0, 0, 1).applyQuaternion(this.player.root.getWorldQuaternion(_q2));
      _a.y = 0;
      d = 0.8;
    }
    this.A.copy(_a.normalize());
    this.R.set(this.A.z, 0, -this.A.x);
    this.dist = d;
    this.M.addVectors(this.P, this.N).multiplyScalar(0.5);
  }

  /** Zieleinstellung je Sprecher und Variante */
  private shot(s: DialogSpeaker, variant: number): ShotParams {
    const d = this.dist;
    const dh = this.N.y - this.P.y; // Höhenunterschied der Köpfe
    // weiter zur Seite als früher (0,42): der eigene Kopf rahmt das Bild nur noch am Rand, statt ein Viertel davon zu
    // verdecken; dafür engere Brennweite, das Gesicht des Gegenübers steht groß im Bild (Version 3.0)
    const back = 0.7 + 0.08 * Math.min(1, d / 2);
    // Kleines Gegenüber (Gnom, Halbling, Zwerg): Die Schulter der Spielfigur verdeckte das Gesicht. Die Kamera rückt
    // deshalb weiter zur Seite und tiefer, je größer der Höhenunterschied der Köpfe ist (Version 2.19).
    const small = s === 'npc' ? THREE.MathUtils.clamp((-dh - 0.25) / 0.45, 0, 1) : 0;
    const lat = 0.66 + 0.3 * small;
    let p: ShotParams;
    if (s === 'npc' || s === 'player') {
      const along = d / 2 + back;
      const th = s === 'npc' ? Math.PI - Math.atan2(lat, along) : Math.atan2(lat, along);
      // Kamera auf Schulterhöhe des Vordergrund-Kopfes, leicht zum Gegenüber geneigt
      const fgY = s === 'npc' ? -dh / 2 : dh / 2;
      p = { th, rho: Math.hypot(along, lat), y: fgY + (s === 'npc' ? 1 : -1) * dh * 0.3 + 0.03 + dh * 0.22 * small, lt: s === 'npc' ? 1 : 0, lat: -0.13, ly: -0.02, fov: this.opts.fovOts };
      // Weit entfernter Sprecher (Szenen mit mehreren, etwa der Rat am Feuer): Über die Schulter der Spielfigur wäre
      // er nur eine kleine Gestalt im Hintergrund. Die Kamera rückt deshalb bis auf 2,3 m an ihn heran (Version 2.23).
      if (s === 'npc' && d > 3.2) {
        const near = 2.3 - d / 2;
        const side = 0.4;
        p = { th: Math.PI - Math.atan2(side, near), rho: Math.hypot(near, side), y: dh / 2 + 0.04, lt: 1, lat: -0.05, ly: -0.04, fov: this.opts.fovOts };
      }
    } else {
      const fov = (this.baseFov * this.opts.fovWide * Math.PI) / 180;
      const aspect = 16 / 9;
      const hfov = 2 * Math.atan(Math.tan(fov / 2) * aspect);
      const need = d / 2 + 0.8;
      const D = THREE.MathUtils.clamp(need / Math.tan(hfov / 2) + 0.5, 2.1, 4.4);
      const th = Math.PI / 2 + 0.22;
      p = { th, rho: D / Math.sin(th), y: -0.05, lt: 0.5, lat: 0, ly: -0.12, fov: this.opts.fovWide };
    }
    switch (variant) {
      case 1: // näher heran
        p.rho *= 0.78;
        break;
      case 2: // höher (Kran)
        p.y += 0.4;
        p.ly -= 0.05;
        break;
      case 3: // stärker zur Seite
        p.th = p.th > Math.PI / 2 ? p.th - 0.45 : p.th + 0.45;
        p.rho *= 0.92;
        break;
      case 4: // nah und hoch
        p.rho *= 0.7;
        p.y += 0.3;
        break;
      case 5: // Ausweg, wenn hinter der Schulter kein Platz ist (Wand, Baum, Feuer im Rücken): von der Seite, Dreiviertelansicht
      case 6: // … oder fast im Profil
        if (s !== 'both') {
          const off = variant === 5 ? 0.5 : 0.16;
          p.th = s === 'npc' ? Math.PI / 2 + off : Math.PI / 2 - off;
          p.rho = Math.max(variant === 5 ? 1.15 : 1.3, d / 2 + 0.55);
          p.y = (s === 'npc' ? dh : -dh) * 0.4 + 0.02;
        }
        break;
    }
    return p;
  }

  /** Kameraposition aus Parametern */
  private place(p: ShotParams, out: THREE.Vector3): THREE.Vector3 {
    const s = this.side;
    out.copy(this.M)
      .addScaledVector(this.A, Math.cos(p.th) * p.rho)
      .addScaledVector(this.R, s * Math.sin(p.th) * p.rho);
    out.y = this.M.y + p.y;
    return out;
  }

  private lookPoint(p: ShotParams, out: THREE.Vector3): THREE.Vector3 {
    out.lerpVectors(this.P, this.N, p.lt).addScaledVector(this.R, this.side * p.lat);
    out.y += p.ly;
    return out;
  }

  /**
   * Kollisionsschutz: Strahl von der Gesprächsmitte zur Kamera (Wände/Möbel), Decke, Boden, Raumgrenzen,
   * Mindestabstand zu beiden Köpfen. Verändert `pos`; liefert den Anteil, um den herangezogen werden musste (0..1).
   */
  private safeguard(pos: THREE.Vector3): number {
    const a = this.area;
    let pulled = 0;
    const o = _b.copy(this.M);
    _c.subVectors(pos, o);
    const len = _c.length();
    if (a.collision && len > 1e-3) {
      _c.divideScalar(len);
      const hit = a.collision.raycast([o.x, o.y, o.z], [_c.x, _c.y, _c.z], len + 0.3);
      if (hit < len + 0.3) {
        const allowed = Math.max(0.15, hit - 0.3);
        if (allowed < len) {
          pulled = 1 - allowed / len;
          pos.copy(o).addScaledVector(_c, allowed);
        }
      }
    }
    if (a.ceiling != null) pos.y = Math.min(pos.y, a.ceiling - 0.25);
    if (a.groundAt) pos.y = Math.max(pos.y, a.groundAt(pos.x, pos.z) + 0.3);
    if (a.bounds) {
      const b = a.bounds;
      pos.x = THREE.MathUtils.clamp(pos.x, b.minX, b.maxX);
      pos.z = THREE.MathUtils.clamp(pos.z, b.minZ, b.maxZ);
    }
    // nicht in einen Kopf hinein
    for (const h of [this.P, this.N]) {
      _d.subVectors(pos, h);
      const dd = _d.length();
      const min = 0.34;
      if (dd < min) {
        if (dd < 1e-4) _d.copy(this.R).multiplyScalar(this.side);
        else _d.divideScalar(dd);
        pos.copy(h).addScaledVector(_d, min);
      }
    }
    return pulled;
  }

  /** Güte einer Einstellung: Heranziehen durch Hindernisse + verdecktes Gesicht (kleiner = besser) */
  private score(s: DialogSpeaker, variant: number, side: number): number {
    const keep = this.side;
    this.side = side;
    const p = this.shot(s, variant);
    const pos = this.place(p, new THREE.Vector3());
    const want = pos.clone();
    const pulled = this.safeguard(pos);
    let cost = pulled * 3 + want.distanceTo(pos) * 0.5;
    // Sichtlinie zum Gesicht des Sprechers (bzw. zur Mitte)
    const col = this.area.collision;
    if (col) {
      const look = this.lookPoint(p, new THREE.Vector3());
      const dir = new THREE.Vector3().subVectors(pos, look);
      const l = dir.length();
      if (l > 1e-3) {
        dir.divideScalar(l);
        const hit = col.raycast([look.x, look.y, look.z], [dir.x, dir.y, dir.z], l);
        if (hit < l - 0.15) cost += 4;
      }
    }
    // Umstehende: Kamera nicht in einer Figur, Blick nicht durch eine Figur
    const by = this.area.bystanders;
    if (by && by.length) {
      const look = this.lookPoint(p, new THREE.Vector3());
      const vx = look.x - pos.x;
      const vz = look.z - pos.z;
      const l2 = vx * vx + vz * vz;
      for (const b of by) {
        const r = b.r ?? 0.2;
        if (Math.hypot(pos.x - b.x, pos.z - b.z) < r + 0.4 && pos.y < b.y + 0.35) cost += 5;
        if (l2 > 1e-6) {
          const tt = ((b.x - pos.x) * vx + (b.z - pos.z) * vz) / l2;
          if (tt > 0.04 && tt < 0.96) {
            const dist = Math.hypot(b.x - (pos.x + vx * tt), b.z - (pos.z + vz * tt));
            if (dist < r + 0.2 && pos.y + (look.y - pos.y) * tt < b.y + 0.3) cost += 4;
          }
        }
      }
    }
    cost += variant * 0.15;
    this.side = keep;
    return cost;
  }

  private pickVariants(): void {
    for (const s of ['npc', 'player', 'both'] as DialogSpeaker[]) {
      let best = 0;
      let bestCost = Infinity;
      for (let v = 0; v <= LAST_VARIANT; v++) {
        const c = this.score(s, v, this.side) - (v === this.variant[s] ? 0.2 : 0);
        if (c < bestCost - 1e-6) {
          bestCost = c;
          best = v;
        }
      }
      this.variant[s] = best;
    }
  }

  /** Seite der Gesprächsachse wählen (180°-Regel): weniger Hindernisse, bei Gleichstand die Seite der Spielkamera */
  private chooseSide(): number {
    let best = 1;
    let bestCost = Infinity;
    for (const side of [1, -1]) {
      let c = 0;
      for (const s of ['npc', 'player', 'both'] as DialogSpeaker[]) {
        let m = Infinity;
        for (let v = 0; v <= LAST_VARIANT; v++) m = Math.min(m, this.score(s, v, side));
        c += m;
      }
      // Spieler wird von rechts über die Schulter gefilmt, wenn alles frei ist (vertrauter Blick)
      c += side === 1 ? 0 : 0.05;
      if (c < bestCost) {
        bestCost = c;
        best = side;
      }
    }
    return best;
  }

  /** Diagnose (dev/dialog.ts) */
  get debugInfo(): { side: number; speaker: DialogSpeaker; variant: number; weight: number } {
    return { side: this.side, speaker: this.cur, variant: this.variant[this.cur], weight: this.weight };
  }
}

// ───────────────────────────── Gesprächsregie ─────────────────────────────

/** Phasen des Dialogfensters (src/ui/dialog.ts sendet sie über onDialogPhase) */
export type DialogPhase =
  /** Fenster geöffnet */
  | { kind: 'open'; npcId: string; mood: DialogMood }
  /** NPC spricht (Text baut sich auf): Dauer und Pausen (s, relativ zum Beginn) aus dem Schreibtempo */
  | { kind: 'speak'; npcId: string; mood: DialogMood; text: string; duration: number; pauses: [number, number][] }
  /** Text vollständig, Antwortwahl */
  | { kind: 'listen'; npcId: string; mood: DialogMood }
  /** Spieler hat gewählt und „spricht“ seine Antwort (Gegenschuss) */
  | { kind: 'reply'; npcId: string; text: string; duration: number; tag?: { label: string; kind: string } }
  /** Fenster geschlossen */
  | { kind: 'close'; npcId: string };

/** Mitgefühl des Zuhörers: Stimmung des Spielers, während der NPC spricht */
const LISTENER: Record<DialogMood, [DialogMood, number]> = {
  neutral: ['neutral', 1],
  happy: ['happy', 0.6],
  sad: ['sad', 0.6],
  angry: ['worried', 0.55],
  surprised: ['surprised', 0.5],
  thinking: ['thinking', 0.45],
  worried: ['worried', 0.55],
  smug: ['thinking', 0.4],
};

/** Stimmung einer Spielerantwort nach Etikett (Talente/Werte) bzw. aus dem Text */
function replyMood(text: string, tag?: { label: string; kind: string }): DialogMood {
  const l = tag?.label.toLowerCase() ?? '';
  if (l.includes('einschüchtern')) return 'angry';
  if (l.includes('täuschen')) return 'smug';
  if (l.includes('überreden') || l.includes('auftreten')) return 'happy';
  if (l.includes('menschenkenntnis') || l.includes('wissen') || l.includes('geschichte') || l.includes('kunde')) return 'thinking';
  if (tag?.kind === 'stat' && l.startsWith('kraft')) return 'smug';
  return inferMood(text);
}

/**
 * Gesprächspartner der Regie: CharacterModel oder jede andere Figur mit Kopfposition (z. B. ein Kreaturmodell
 * wie Krummzahn) – Mimik, Sprechen und Blick werden nur genutzt, wenn vorhanden.
 */
export type DialogActor = DialogSubject &
  Partial<Pick<CharacterModel, 'setConversation' | 'setExpression' | 'speak' | 'stopSpeaking' | 'setLookTarget'>>;

export interface DirectorOptions {
  /** Filmische Kamera verwenden (Einstellung cinematicDialog); false = nur Mimik/Gesten */
  cinematic?: boolean;
  camera?: DialogCameraOptions;
}

/**
 * Gesprächsregie: steuert Kamera, Mimik, Sprechen, Gesten und Blickkontakt aus den Phasen des Dialogfensters.
 * Ablauf im Spiel: begin() beim Gesprächsbeginn → onPhase() für jede Phase → update() jedes Bild nach der
 * Spielkamera → end() beim Gesprächsende.
 */
export class DialogDirector {
  readonly camera: DialogCamera;
  private player: CharacterModel | null = null;
  private npc: DialogActor | null = null;
  private cinematic = true;
  private headP = new THREE.Vector3();
  private headN = new THREE.Vector3();
  private listenTimer = 0;
  private npcMood: DialogMood = 'neutral';
  /** Gesichtslicht: Stärke 0…1 (weich ein- und ausgeblendet) und letzte Position */
  private keyW = 0;
  private keyPos = new THREE.Vector3();
  /**
   * Schärfe-Ebene der Kamera (m entlang der Blickrichtung): Entfernung des Gesichts in der Bildmitte, weich
   * nachgeführt (Schärfentiefe im Gespräch, siehe post/dof.ts). Gültig, solange `keyLight` > 0 liefert.
   */
  focusDistance = 2;

  constructor(opts: DirectorOptions = {}) {
    this.camera = new DialogCamera(opts.camera);
    this.cinematic = opts.cinematic ?? true;
  }

  get active(): boolean {
    return !!this.npc || this.camera.active;
  }

  /** Gespräch beginnen (Figuren und Raum) */
  begin(player: CharacterModel, npc: DialogActor, area: DialogCameraArea, opts: { cinematic?: boolean } = {}): void {
    if (this.player && this.player !== player) this.release(this.player);
    if (this.npc && this.npc !== npc) this.release(this.npc);
    this.player = player;
    this.npc = npc;
    this.cinematic = opts.cinematic ?? this.cinematic;
    player.setConversation(true);
    npc.setConversation?.(true);
    this.lookAtEachOther();
    if (this.cinematic) this.camera.begin(player, npc, area, { speaker: 'npc' });
  }

  /** Phase aus dem Dialogfenster */
  onPhase(p: DialogPhase): void {
    const npc = this.npc;
    const player = this.player;
    if (!npc || !player) return;
    switch (p.kind) {
      case 'open':
        this.npcMood = p.mood;
        npc.setExpression?.(p.mood);
        break;
      case 'speak': {
        this.npcMood = p.mood;
        npc.setExpression?.(p.mood);
        npc.speak?.(p.duration, p.pauses);
        player.stopSpeaking();
        const [m, k] = LISTENER[p.mood] ?? LISTENER.neutral;
        player.setExpression(m, k);
        if (this.cinematic) this.camera.setSpeaker('npc');
        this.listenTimer = 0;
        break;
      }
      case 'listen':
        npc.stopSpeaking?.();
        npc.setExpression?.(this.npcMood, 0.75);
        player.setExpression('thinking', 0.35);
        // kurz nachwirken lassen, dann Halbtotale
        this.listenTimer = 0.45;
        break;
      case 'reply': {
        const mood = replyMood(p.text, p.tag);
        player.setExpression(mood, 0.85);
        player.speak(p.duration);
        npc.stopSpeaking?.();
        npc.setExpression?.(this.npcMood === 'angry' ? 'angry' : 'neutral', 0.6);
        if (this.cinematic) this.camera.setSpeaker('player', { force: true });
        this.listenTimer = 0;
        break;
      }
      case 'close':
        void this.end();
        break;
    }
  }

  /** Jedes Bild nach der Spielkamera aufrufen */
  update(dt: number, camera: THREE.PerspectiveCamera): void {
    if (this.listenTimer > 0) {
      this.listenTimer -= dt;
      if (this.listenTimer <= 0 && this.cinematic) this.camera.setSpeaker('both');
    }
    if (this.npc && this.player) this.lookAtEachOther();
    this.camera.update(dt, camera);
  }

  /**
   * Gesichtslicht wie beim Film (Aufhelllicht): weiches Licht von der Kameraseite, leicht von oben und seitlich, auf
   * das Gesicht, das in der Einstellung der Kamera zugewandt in der Bildmitte steht. Rückgabe: Stärke 0…1 (weich
   * ein- und ausgeblendet), Position in `out`. Das Spiel setzt es auf einen Platz des vorhandenen Punktlicht-Pools.
   * Mit `side` (Stufe „Ultra“, dort wirft es Schatten): 45° seitlich und höher, auf der helleren Seite des Raums.
   */
  keyLight(dt: number, camera: THREE.Camera, out: THREE.Vector3, side?: (head: THREE.Vector3, sx: number, sz: number) => 1 | -1): number {
    const on = !!this.npc && !!this.player && this.cinematic && this.camera.active;
    this.keyW = on ? Math.min(1, this.keyW + dt * 2.5) : Math.max(0, this.keyW - dt * 3);
    if (this.keyW <= 0) return 0;
    if (on) {
      camera.getWorldPosition(_a);
      camera.getWorldDirection(_b);
      // Kopf in Bildmitte, mindestens 1 m vor der Kamera (nicht die Schulter im Vordergrund)
      let head = this.headN;
      let best = -2;
      for (const h of [this.headN, this.headP]) {
        _c.copy(h).sub(_a);
        const d = _c.length();
        const score = d > 1 ? _c.dot(_b) / d : -1;
        if (score > best) {
          best = score;
          head = h;
        }
      }
      // Schärfe-Ebene: Tiefe dieses Kopfes entlang der Blickrichtung (weich nachgeführt, kein Sprung beim Umschnitt)
      const fd = Math.max(0.6, _c.copy(head).sub(_a).dot(_b));
      this.focusDistance += (fd - this.focusDistance) * Math.min(1, dt * 6);
      _c.copy(_a).sub(head);
      _c.y = 0;
      if (_c.lengthSq() < 1e-6) _c.set(0, 0, 1);
      _c.normalize();
      if (this.keyHead.distanceToSquared(head) > 0.25 || !this.keySide) this.keySide = side?.(head, -_c.z, _c.x) ?? 1;
      this.keyHead.copy(head);
      if (side) {
        this.keyPos.copy(head).addScaledVector(_c, 0.85);
        this.keyPos.x += -_c.z * 0.85 * this.keySide;
        this.keyPos.z += _c.x * 0.85 * this.keySide;
        this.keyPos.y += 0.6;
        return this.keyOut(out);
      }
      // vor dem Gesicht Richtung Kamera, 35 cm zur Seite, 40 cm höher (weiches Modellierlicht)
      this.keyPos.copy(head).addScaledVector(_c, 1.05);
      this.keyPos.x += -_c.z * 0.35;
      this.keyPos.z += _c.x * 0.35;
      this.keyPos.y += 0.4;
    }
    return this.keyOut(out);
  }
  private keyOut(out: THREE.Vector3): number {
    out.copy(this.keyPos);
    const k = this.keyW;
    return k * k * (3 - 2 * k);
  }
  /** Kopf, dem das Gesichtslicht gilt */
  readonly keyHead = new THREE.Vector3(0, -1000, 0);
  private keySide: 0 | 1 | -1 = 0;

  /** Gespräch beenden: Figuren lösen, Kamera blendet zurück */
  end(): Promise<void> {
    if (this.player) this.release(this.player);
    if (this.npc) this.release(this.npc);
    this.player = this.npc = null;
    return this.camera.end();
  }

  /** Sofort beenden (Bereichswechsel, Laden) */
  cancel(camera?: THREE.PerspectiveCamera): void {
    if (this.player) this.release(this.player);
    if (this.npc) this.release(this.npc);
    this.player = this.npc = null;
    this.camera.cancel(camera);
  }

  private release(m: DialogActor): void {
    m.setConversation?.(false);
    m.setLookTarget?.(null);
    m.stopSpeaking?.();
    m.setExpression?.('neutral');
  }

  private lookAtEachOther(): void {
    const p = this.player!;
    const n = this.npc!;
    p.getHeadWorldPos(this.headP);
    n.getHeadWorldPos(this.headN);
    p.setLookTarget(this.headN);
    n.setLookTarget?.(this.headP);
  }
}

// ───────────────────────────── Zusatzangaben fürs Dialogfenster ─────────────────────────────

/** Symbol einer Antwort im Dialogfenster */
export type DialogOptionIcon = 'trade' | 'quest' | 'quest_done' | 'service' | 'give' | 'farewell';

function iconOf(effects: Effect[] | undefined, goto: string | undefined): DialogOptionIcon | undefined {
  const ef = effects ?? [];
  if (ef.some((e) => e.type === 'completeQuest')) return 'quest_done';
  if (ef.some((e) => e.type === 'openTrade')) return 'trade';
  if (ef.some((e) => e.type === 'startQuest' || e.type === 'setStage')) return 'quest';
  if (ef.some((e) => e.type === 'service' || e.type === 'heal')) return 'service';
  if (ef.some((e) => e.type === 'takeItem' || e.type === 'takeGold')) return 'give';
  if (!goto || goto === 'end') return 'farewell';
  return undefined;
}

/**
 * Zusatzangaben für DialogViewUI (optional, siehe src/ui/dialog.ts DialogViewCine):
 * Stimmung des gezeigten Knotens (Annotation → Heuristik) und je Antwort ein Symbol (Handel, Auftrag, Abschluss,
 * Dienst, Übergabe, Abschied) sowie `seen` (Ziel bereits besucht und kein Menüknoten → abgedunkelt).
 * `options` sind die Antworten der Ansicht (index = Index im Knoten; −1 = synthetisches „Gespräch beenden“),
 * `visited` = state.dialog.visited (Schlüssel `${dialogId}.${nodeId}`).
 */
export function dialogViewHints(
  def: DialogDef | undefined,
  nodeId: string,
  shownText: string,
  options: readonly { index: number }[],
  visited: readonly string[],
): { mood: DialogMood; options: { icon?: DialogOptionIcon; seen?: boolean }[] } {
  const node = def?.nodes[nodeId];
  const mood = moodForNode(node, shownText, def?.plainMood ? 'neutral' : undefined);
  const here = node?.options?.length ?? 0;
  const out = options.map((o) => {
    if (o.index < 0) return { icon: 'farewell' as DialogOptionIcon };
    const opt = node?.options?.[o.index];
    if (!opt || !def) return {};
    const r: { icon?: DialogOptionIcon; seen?: boolean } = {};
    const icon = iconOf(opt.effects, opt.goto);
    if (icon) r.icon = icon;
    const target = opt.goto && opt.goto !== 'end' ? def.nodes[opt.goto] : undefined;
    if (target && opt.goto !== nodeId && !opt.effects?.length && visited.includes(`${def.id}.${opt.goto}`) && (target.options?.length ?? 0) <= here) r.seen = true;
    return r;
  });
  return { mood, options: out };
}
