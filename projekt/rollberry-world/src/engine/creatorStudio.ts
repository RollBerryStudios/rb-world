import * as THREE from 'three';
import { clamp, damp } from '../core/math';
import type { Appearance, EquipmentMap } from '../data/types';
import { CharacterModel } from './character';

/**
 * Vorschau-Studio der Charaktererstellung: eigene Szene mit Podest, Studiolicht und drehbarer,
 * zoombarer Figur. Wird anstelle der Welt gerendert, solange der Generator offen ist.
 *
 * Licht (LOOK, Rolle F2a): klassisches Dreipunktlicht relativ zur festen Kamera – warmes Hauptlicht schräg von
 * vorn oben (weiche Schatten), kühles, schwaches Fülllicht von der Gegenseite, zwei Kantenlichter von hinten (kühl
 * und warm), die die Silhouette vom Hintergrund lösen; dazu ein sanftes Augenlicht nahe der Kamera. Hintergrund:
 * weiche Hohlkehle mit Verlauf und Lichthof hinter der Figur, ohne sichtbaren Horizont. Die Figur steht immer in der
 * feinsten Detailstufe.
 */

/** Farben des Hintergrunds (sRGB): Horizont, Lichthof, oben/unten */
const BG_LOW = new THREE.Color(0x2a221b);
const BG_GLOW = new THREE.Color(0x52463a);
const BG_TOP = new THREE.Color(0x0c0a08);

/**
 * Hintergrund: große Innenkugel mit weichem Farbverlauf (Vertexfarben, unbeleuchtet) – oben dunkel, Lichthof hinter
 * der Figur, unten ein warmer Schein unter dem Podest. Kein Boden und damit keine Horizontkante.
 */
function backdrop(): THREE.Mesh {
  const geo = new THREE.SphereGeometry(16, 64, 32);
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const col = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  const dir = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    dir.set(pos.getX(i), pos.getY(i), pos.getZ(i)).normalize();
    // Grundverlauf nach Höhe: unten und oben dunkel, um den Horizont etwas heller
    const t = THREE.MathUtils.clamp((dir.y + 0.15) / 1.0, 0, 1);
    c.copy(BG_LOW).lerp(BG_TOP, Math.pow(t, 0.8));
    if (dir.y < -0.15) c.lerp(BG_TOP, THREE.MathUtils.smoothstep(-dir.y, 0.15, 0.8) * 0.6);
    // Lichthof hinter der Figur (Blickrichtung der Kamera: −z), auf Brusthöhe
    const behind = Math.max(0, -dir.z);
    const glow = Math.pow(behind, 3) * Math.exp(-Math.pow((dir.y - 0.06) / 0.3, 2));
    c.lerp(BG_GLOW, Math.min(1, glow));
    col[i * 3] = c.r;
    col[i * 3 + 1] = c.g;
    col[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }));
  m.name = 'studio-backdrop';
  m.position.y = 1.0;
  m.renderOrder = -1;
  return m;
}

/** Kameraeinstellung eines Standbilds: Öffnungswinkel (Grad), Blickhöhe, Abstand – so, dass `extent` Meter Höhe ins Bild passen */
export function portraitCamera(shot: 'body' | 'bust' | 'face', height: number, eyeHeight: number): { fov: number; targetY: number; extent: number; distance: number } {
  // Gesicht (Völkerwahl): formatfüllend, mit Platz für Hörner und Ohren
  if (shot === 'face') {
    const extent = 0.235 + 0.06 * height;
    return { fov: 22, targetY: eyeHeight + 0.005, extent, distance: extent / 2 / Math.tan((22 * Math.PI) / 360) };
  }
  const fov = shot === 'bust' ? 22 : 26;
  // Brustbild: Kopf und Schultern (kleine Völker haben im Verhältnis größere Köpfe); ganze Figur mit Rand oben und unten
  const targetY = shot === 'bust' ? eyeHeight - 0.035 : height * 0.5;
  const extent = shot === 'bust' ? 0.33 + 0.14 * height : height * 1.13 + 0.1;
  return { fov, targetY, extent, distance: extent / 2 / Math.tan((fov * Math.PI) / 360) };
}

/** Mittlerer Ausschnitt in voller Höhe des Bildes mit dem Seitenverhältnis des Ziels: [x, y, Breite, Höhe] */
export function portraitCrop(srcW: number, srcH: number, outW: number, outH: number): [number, number, number, number] {
  const sw = Math.min(srcW, (srcH * outW) / outH);
  return [(srcW - sw) / 2, 0, sw, srcH];
}

export class CreatorStudio {
  readonly scene = new THREE.Scene();
  private char: CharacterModel | null = null;
  private turntable = new THREE.Group();
  private yaw = -0.35;
  private targetYaw = -0.35;
  private dist = 3.3;
  private targetDist = 3.3;
  private focusFace = false;
  private anim: 'idle' | 'walk' | 'run' | 'talk' = 'idle';
  private lastKey = '';
  private camTarget = new THREE.Vector3(0, 1, 0);
  /** Lichter, die der Kamera folgen (Augenlicht) */
  private eyeLight: THREE.PointLight;

  constructor() {
    this.scene.background = BG_TOP.clone();
    this.scene.add(backdrop());
    // Grundlicht: warm von oben, dunkel vom Boden (Schatten bleiben weich, nicht schwarz)
    const hemi = new THREE.HemisphereLight(0xf2e2cc, 0x2a1e14, 0.55);
    this.scene.add(hemi);
    // Hauptlicht: warm, schräg von vorn links oben, weicher Schatten
    const key = new THREE.DirectionalLight(0xffe1c2, 3.0);
    key.position.set(2.6, 4.2, 3.4);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.camera.left = key.shadow.camera.bottom = -2.2;
    key.shadow.camera.right = key.shadow.camera.top = 2.2;
    key.shadow.camera.near = 0.5;
    key.shadow.camera.far = 14;
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.02;
    key.shadow.radius = 4;
    this.scene.add(key);
    // Fülllicht: kühl und schwach von der Gegenseite, etwas tiefer (hellt Schatten im Gesicht auf)
    const fill = new THREE.DirectionalLight(0xc6d6ff, 0.75);
    fill.position.set(-3.2, 1.7, 2.6);
    this.scene.add(fill);
    // Kantenlichter von hinten: kühl rechts oben, warm links – lösen die Silhouette vom Hintergrund
    const rim = new THREE.DirectionalLight(0xd2e2ff, 2.3);
    rim.position.set(-2.4, 3.2, -3.6);
    this.scene.add(rim);
    const rim2 = new THREE.DirectionalLight(0xffc488, 1.3);
    rim2.position.set(2.8, 2.0, -3.2);
    this.scene.add(rim2);
    // Augenlicht: schwaches Punktlicht nahe der Kamera (Glanz in den Augen, weiche Front)
    this.eyeLight = new THREE.PointLight(0xffefe0, 0.9, 6, 2);
    this.scene.add(this.eyeLight);

    // Podest aus Stein mit Holzrand
    // Stein etwas dunkler als früher: die Figur bleibt die hellste Fläche im Bild
    const stone = new THREE.MeshStandardMaterial({ color: 0x57524a, roughness: 0.93 });
    const wood = new THREE.MeshStandardMaterial({ color: 0x4a3220, roughness: 0.7 });
    const ped = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.25, 0.18, 64), stone);
    ped.position.y = -0.09;
    ped.receiveShadow = true;
    this.scene.add(ped);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.2, 0.04, 10, 72), wood);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0;
    ring.receiveShadow = true;
    this.scene.add(ring);
    // Sockel unter dem Podest (verschwindet nach unten im Dunkel)
    const base = new THREE.Mesh(new THREE.CylinderGeometry(1.28, 1.05, 0.5, 64, 1, true), new THREE.MeshStandardMaterial({ color: 0x3a3028, roughness: 0.95 }));
    base.position.y = -0.43;
    this.scene.add(base);
    this.scene.add(this.turntable);
  }

  private shotCam = new THREE.PerspectiveCamera(28, 16 / 9, 0.1, 40);
  /** Figur, für die die Ruhepose der Standbilder schon eingenommen ist */
  private posedKey = '';

  /**
   * Standbild der Figur für die Oberfläche (Heldenvorschau im Inventar, Porträt im HUD; Version 2.6): zeichnet die
   * Bühne mit eigener Kamera in den Bildpuffer und kopiert den mittleren Ausschnitt nach `out`. Der Aufrufer zeichnet
   * im selben Bild die Welt darüber – der Puffer ist nur bis dahin gültig.
   * @param src Canvas des Renderers
   * @param draw zeichnet Szene und Kamera bildfüllend in `src`
   * @param out Ziel; sein Seitenverhältnis bestimmt den Ausschnitt
   */
  snapshot(shot: 'body' | 'bust' | 'face', src: HTMLCanvasElement, draw: (scene: THREE.Scene, camera: THREE.PerspectiveCamera) => void, out: HTMLCanvasElement): boolean {
    const m = this.char;
    const g = out.getContext('2d');
    if (!m || !g || !src.width || !src.height) return false;
    // Ruhepose einmal je Figur einnehmen (ohne weiterlaufende Zeit kein Blinzeln im Standbild)
    if (this.posedKey !== this.lastKey) {
      for (let i = 0; i < 3; i++) m.update(1 / 30, { speed: 0, running: false, airborne: false, activity: 'idle' });
      this.posedKey = this.lastKey;
    }
    m.root.position.set(0, 0, 0);
    this.turntable.rotation.y = shot === 'body' ? -0.4 : -0.3;
    const cam = this.shotCam;
    const H = m.dims.height;
    cam.aspect = src.width / src.height;
    const { fov, targetY, distance: d } = portraitCamera(shot, H, m.dims.eyeHeight);
    cam.fov = fov;
    cam.position.set(0, targetY + (shot === 'body' ? 0.12 : 0.03), d);
    cam.lookAt(0, targetY, 0);
    cam.updateProjectionMatrix();
    this.eyeLight.position.set(0.35, cam.position.y + 0.25, Math.min(d, 3) * 0.9);
    draw(this.scene, cam);
    // mittlerer Ausschnitt in voller Höhe
    const [sx, sy, sw, sh] = portraitCrop(src.width, src.height, out.width, out.height);
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'high';
    g.clearRect(0, 0, out.width, out.height);
    g.drawImage(src, sx, sy, sw, sh, 0, 0, out.width, out.height);
    this.turntable.rotation.y = this.yaw;
    return true;
  }

  /**
   * Gesichtsbild einer beliebigen Figur (Völkerwahl der Charaktererstellung, Version 3.0): baut sie kurz auf der Bühne
   * auf, zeichnet sie und räumt sie wieder ab. Die Vorschaufigur bleibt unverändert stehen.
   */
  snapshotOther(appearance: Appearance, equipment: EquipmentMap, src: HTMLCanvasElement, draw: (scene: THREE.Scene, camera: THREE.PerspectiveCamera) => void, out: HTMLCanvasElement): boolean {
    const keep = this.char, keepPosed = this.posedKey, keepKey = this.lastKey;
    const m = new CharacterModel(appearance, equipment, { castShadow: true, detail: 2 });
    if (keep) keep.root.visible = false;
    this.turntable.add(m.root);
    this.char = m;
    this.lastKey = 'Porträt';
    this.posedKey = '';
    try {
      return this.snapshot('face', src, draw, out);
    } finally {
      this.turntable.remove(m.root);
      m.dispose();
      this.char = keep;
      this.lastKey = keepKey;
      this.posedKey = keepPosed;
      if (keep) keep.root.visible = true;
    }
  }

  /** Figur der Vorschau (immer feinste Detailstufe) */
  get model(): CharacterModel | null {
    return this.char;
  }

  setCharacter(appearance: Appearance, equipment: EquipmentMap): void {
    const key = JSON.stringify([appearance, equipment]);
    if (key === this.lastKey && this.char) return;
    this.lastKey = key;
    if (!this.char) {
      this.char = new CharacterModel(appearance, equipment, { castShadow: true, detail: 2 });
      this.turntable.add(this.char.root);
    } else {
      // ein Neuaufbau statt zwei (Aussehen und Ausrüstung zugleich)
      this.char.setLook(appearance, equipment);
    }
  }

  rotateBy(rad: number): void {
    this.targetYaw += rad;
  }

  zoomBy(delta: number): void {
    this.targetDist = clamp(this.targetDist - delta * 0.35, 0.65, 5.5);
  }

  focus(target: 'body' | 'face'): void {
    this.focusFace = target === 'face';
    // Gesicht formatfüllender als früher: die feine Stufe (Lider, Wimpern, Poren) soll man sehen
    this.targetDist = this.focusFace ? 0.75 : 3.3;
  }

  setAnimation(a: 'idle' | 'walk' | 'run' | 'talk'): void {
    this.anim = a;
  }

  update(dt: number, camera: THREE.PerspectiveCamera): void {
    this.yaw = damp(this.yaw, this.targetYaw, 10, dt);
    this.dist = damp(this.dist, this.targetDist, 8, dt);
    this.turntable.rotation.y = this.yaw;
    const m = this.char;
    if (m) {
      const speed = this.anim === 'walk' ? 1.4 : this.anim === 'run' ? 5 : 0;
      m.update(dt, { speed, running: this.anim === 'run', airborne: false, activity: this.anim === 'talk' ? 'talk' : 'idle' });
      // Figur bleibt beim Gehen auf der Stelle
      m.root.position.set(0, 0, 0);
      const h = m.dims.height;
      const t = this.dist < 2 ? m.dims.eyeHeight - 0.05 : h * 0.55;
      this.camTarget.y = damp(this.camTarget.y, t, 8, dt);
    }
    const d = this.dist * Math.max(0.7, (m?.dims.height ?? 1.7) / 1.75);
    camera.position.set(0, this.camTarget.y + 0.12 + d * 0.08, d);
    camera.lookAt(0, this.camTarget.y, 0);
    // Augenlicht etwas über und neben der Kamera
    this.eyeLight.position.set(0.35, camera.position.y + 0.25, d * 0.9);
  }
}
