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
const BG_LOW = new THREE.Color(0x1c2531);
const BG_GLOW = new THREE.Color(0x46556a);
const BG_TOP = new THREE.Color(0x0e141c);

/**
 * Hintergrund: große Innenkugel mit weichem Farbverlauf (Vertexfarben, unbeleuchtet) – oben dunkel, Lichthof hinter
 * der Figur, Farben wie die Oberfläche (Schiefer). Kein Boden und damit keine Horizontkante.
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
export function portraitCamera(shot: 'body' | 'face', height: number, eyeHeight: number): { fov: number; targetY: number; extent: number; distance: number } {
  // Gesicht (Völkerwahl): formatfüllend, mit Platz für Hörner und Ohren
  if (shot === 'face') {
    const extent = 0.235 + 0.06 * height;
    return { fov: 22, targetY: eyeHeight + 0.005, extent, distance: extent / 2 / Math.tan((22 * Math.PI) / 360) };
  }
  const fov = 26;
  // ganze Figur mit Rand oben und unten
  const targetY = height * 0.5;
  const extent = height * 1.13 + 0.1;
  return { fov, targetY, extent, distance: extent / 2 / Math.tan((fov * Math.PI) / 360) };
}

/** Mittlerer Ausschnitt in voller Höhe des Bildes mit dem Seitenverhältnis des Ziels: [x, y, Breite, Höhe] */
export function portraitCrop(srcW: number, srcH: number, outW: number, outH: number): [number, number, number, number] {
  const sw = Math.min(srcW, (srcH * outW) / outH);
  return [(srcW - sw) / 2, 0, sw, srcH];
}

/**
 * Deckkraft aus zwei Aufnahmen (RGBA) derselben Figur vor Schwarz (`dark`) und vor Grau (`light`): schreibt Farbe und
 * Deckkraft nach `dark`. Bezug ist die linke obere Ecke, dort steht nur Hintergrund.
 */
export function applyMatte(dark: Uint8ClampedArray, light: Uint8ClampedArray): void {
  const ref = Math.max(1, light[1] - dark[1]);
  for (let i = 0; i < dark.length; i += 4) {
    const a = clamp(1 - (light[i + 1] - dark[i + 1]) / ref, 0, 1);
    if (a < 0.02) {
      dark[i + 3] = 0;
      continue;
    }
    // vor Schwarz steht die Farbe schon mit der Deckkraft malgenommen da
    dark[i] = Math.min(255, dark[i] / a);
    dark[i + 1] = Math.min(255, dark[i + 1] / a);
    dark[i + 2] = Math.min(255, dark[i + 2] / a);
    dark[i + 3] = a * 255;
  }
}

/** Kameraabstand für die ganze Figur (füllt rund zwei Drittel der Höhe) */
const BODY_DIST = 2.5;

export class CreatorStudio {
  readonly scene = new THREE.Scene();
  private char: CharacterModel | null = null;
  private turntable = new THREE.Group();
  private yaw = -0.35;
  private targetYaw = -0.35;
  private dist = BODY_DIST;
  private targetDist = BODY_DIST;
  private focusFace = false;
  private anim: 'idle' | 'walk' | 'run' | 'talk' = 'idle';
  private lastKey = '';
  private camTarget = new THREE.Vector3(0, 1, 0);
  /** Lichter, die der Kamera folgen (Augenlicht) */
  private eyeLight: THREE.PointLight;
  /** Hintergrund und Standfläche: fehlen beim freigestellten Standbild */
  private back: THREE.Mesh;
  private ped: THREE.Mesh;

  constructor() {
    this.scene.background = BG_TOP.clone();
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

    // Standfläche: schlichte, flache Steinscheibe
    const stone = new THREE.MeshStandardMaterial({ color: 0x4d5560, roughness: 0.95 });
    const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.72, 0.05, 96), stone);
    ped.position.y = -0.025;
    ped.receiveShadow = true;
    this.scene.add(ped);
    this.ped = ped;
    this.back = backdrop();
    this.scene.add(this.back);
    this.scene.add(this.turntable);
  }

  private shotCam = new THREE.PerspectiveCamera(28, 16 / 9, 0.1, 40);
  /** Figur, für die die Ruhepose der Standbilder schon eingenommen ist */
  private posedKey = '';

  /**
   * Standbild der Figur für die Oberfläche (Heldenvorschau in Inventar und Held; Version 2.6): zeichnet die
   * Bühne mit eigener Kamera in den Bildpuffer und kopiert den mittleren Ausschnitt nach `out`. Der Aufrufer zeichnet
   * im selben Bild die Welt darüber – der Puffer ist nur bis dahin gültig.
   * @param src Canvas des Renderers
   * @param draw zeichnet Szene und Kamera bildfüllend in `src`
   * @param out Ziel; sein Seitenverhältnis bestimmt den Ausschnitt
   */
  snapshot(shot: 'body' | 'face', src: HTMLCanvasElement, draw: (scene: THREE.Scene, camera: THREE.PerspectiveCamera) => void, out: HTMLCanvasElement): boolean {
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
    // mittlerer Ausschnitt in voller Höhe
    const [sx, sy, sw, sh] = portraitCrop(src.width, src.height, out.width, out.height);
    const shoot = (): void => {
      draw(this.scene, cam);
      g.imageSmoothingEnabled = true;
      g.imageSmoothingQuality = 'high';
      g.clearRect(0, 0, out.width, out.height);
      g.drawImage(src, sx, sy, sw, sh, 0, 0, out.width, out.height);
    };
    if (shot === 'body') this.cutout(g, (H * 0.5) / portraitCamera(shot, H, m.dims.eyeHeight).extent - 0.02, shoot);
    else shoot();
    this.turntable.rotation.y = this.yaw;
    return true;
  }

  /**
   * Ganze Figur ohne Hintergrund: Der Zeichenpuffer hat keine Deckkraft, deshalb entstehen zwei Aufnahmen, eine vor
   * Schwarz und eine vor Grau. Ihr Unterschied ergibt je Bildpunkt, wie viel vom Hintergrund durchscheint.
   */
  private cutout(g: CanvasRenderingContext2D, footY: number, shoot: () => void): void {
    const w = g.canvas.width, h = g.canvas.height;
    const bg = this.scene.background;
    this.back.visible = this.ped.visible = false;
    try {
      this.scene.background = new THREE.Color(0x000000);
      shoot();
      const dark = g.getImageData(0, 0, w, h);
      this.scene.background = new THREE.Color(0x9a9a9a);
      shoot();
      applyMatte(dark.data, g.getImageData(0, 0, w, h).data);
      g.putImageData(dark, 0, 0);
      // weicher Schatten unter den Füßen
      const y = h * (0.5 + footY), r = w * 0.3;
      g.save();
      g.globalCompositeOperation = 'destination-over';
      g.translate(w / 2, y);
      g.scale(1, 0.16);
      const s = g.createRadialGradient(0, 0, 0, 0, 0, r);
      s.addColorStop(0, 'rgba(0, 0, 0, 0.55)');
      s.addColorStop(1, 'rgba(0, 0, 0, 0)');
      g.fillStyle = s;
      g.fillRect(-r, -r, 2 * r, 2 * r);
      g.restore();
    } finally {
      this.scene.background = bg;
      this.back.visible = this.ped.visible = true;
    }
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
    this.targetDist = this.focusFace ? 0.75 : BODY_DIST;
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
      const t = this.dist < 1.5 ? m.dims.eyeHeight - 0.05 : h * 0.41;
      this.camTarget.y = damp(this.camTarget.y, t, 8, dt);
    }
    const d = this.dist * Math.max(0.7, (m?.dims.height ?? 1.7) / 1.75);
    camera.position.set(0, this.camTarget.y + 0.12 + d * 0.08, d);
    camera.lookAt(0, this.camTarget.y, 0);
    // Augenlicht etwas über und neben der Kamera
    this.eyeLight.position.set(0.35, camera.position.y + 0.25, d * 0.9);
  }
}
