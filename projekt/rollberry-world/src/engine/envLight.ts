import * as THREE from 'three';
import { PMREMGenerator } from 'three';

/**
 * Umgebung für Spiegelungen (3.4): außen der Himmel des Spiels samt Wolken über einer Bodenhälfte, innen der Raum
 * selbst, von seiner Mitte aus aufgenommen. Nichts wird geladen; aufgenommen wird nur, wenn sich das Licht merklich
 * ändert (Sonnenstand, Bewölkung, Raumwechsel), nicht je Bild.
 *
 * Das Ziel ist immer dieselbe Textur: Ein neues Objekt zwänge three.js, für jedes Material das Programm neu zu
 * bestimmen (spürbarer Ruckler). Dafür liefert `target()` dem Generator das vorhandene Ziel zurück.
 */
export interface EnvSky {
  readonly object: THREE.Object3D;
  readonly sun: THREE.DirectionalLight;
  readonly hemi: THREE.HemisphereLight;
  readonly nightFactor: number;
}

/** Mindestabstand zweier Aufnahmen (s) – der Himmel zieht langsam */
const MIN_GAP = 1.5;
const SIZE = 256;
/** zweite Aufnahme eines Raums (s nach dem Betreten) */
const SETTLE = 0.8;

/** Kennung des Lichts: ändert sie sich, wird neu aufgenommen (Stufen fein genug, dass kein Sprung auffällt) */
export function envKey(sunY: number, sunI: number, hemiI: number, r: number, b: number): string {
  return [sunY * 40, sunI * 8, hemiI * 12, r * 24, b * 24].map(Math.round).join('|');
}

/** Zeitsprung (Schlafen, Laden, Reisen) statt ziehender Sonne: mehr als ein paar Stufen auf einmal → sofort neu aufnehmen */
export function envJump(prev: string, next: string, steps = 3): boolean {
  const a = prev.split('|'), b = next.split('|');
  return a.length !== b.length || a.some((v, i) => v !== b[i] && !(Math.abs(Number(v) - Number(b[i])) <= steps));
}

export class EnvironmentLight {
  private readonly gen: PMREMGenerator;
  private rt: THREE.WebGLRenderTarget | null = null;
  private readonly skyScene = new THREE.Scene();
  private readonly ground: THREE.Mesh<THREE.SphereGeometry, THREE.MeshBasicMaterial>;
  private key = '';
  private area = '';
  private taken = -Infinity;
  /** Sekunden seit der letzten Aufnahme – echte Zeit: Spielzeit läuft in zähen ersten Bildern langsamer, die zweite Aufnahme käme zu spät */
  private get since(): number {
    return (performance.now() - this.taken) / 1000;
  }
  private settling = false;
  /** Zähler: Aufnahmen (Messung, Tests) */
  captures = 0;
  /** Dauer der letzten Aufnahme auf der CPU (ms) */
  lastMs = 0;

  constructor(private readonly renderer: THREE.WebGLRenderer) {
    this.gen = new PMREMGenerator(renderer);
    const g = this.gen as unknown as { _allocateTarget(): THREE.WebGLRenderTarget };
    const make = g._allocateTarget.bind(this.gen);
    g._allocateTarget = () => (this.rt ??= make());
    // Bodenhälfte: die Kuppel endet am Horizont, darunter spiegelte sich sonst Himmel
    this.ground = new THREE.Mesh(new THREE.SphereGeometry(40, 24, 8, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5), new THREE.MeshBasicMaterial({ side: THREE.BackSide, depthTest: false, depthWrite: false, fog: false, toneMapped: false }));
    this.ground.renderOrder = 10;
    this.ground.frustumCulled = false;
    this.skyScene.add(this.ground);
  }

  get texture(): THREE.Texture | null {
    return this.rt?.texture ?? null;
  }

  /**
   * Ziel anlegen, ohne aufzunehmen. Ob ein Material eine Umgebung hat, gehört zu seinem Shader: Steht sie erst nach dem
   * Übersetzen fest, wird im ersten Bild alles ein zweites Mal übersetzt (3 bis 5 s Stillstand beim Stufenwechsel).
   */
  prepare(): THREE.Texture | null {
    if (!this.rt) {
      const g = this.gen as unknown as { _setSize(n: number): void; _allocateTarget(): THREE.WebGLRenderTarget };
      g._setSize(SIZE);
      g._allocateTarget();
    }
    if (this.rt) this.renderer.initRenderTarget(this.rt);
    return this.texture;
  }

  /** nächste Aktualisierung sofort (verlorener Kontext); Bereichswechsel und Zeitsprünge erkennt sie selbst */
  invalidate(): void {
    this.key = '';
    this.taken = -Infinity;
  }

  /** außen: Himmel, Wolken und Boden; gibt an, ob neu aufgenommen wurde */
  updateSky(sky: EnvSky): boolean {
    const e = sky.sun.position.y - sky.sun.target.position.y, l = sky.sun.position.distanceTo(sky.sun.target.position) || 1;
    const key = 'himmel|' + envKey(e / l, sky.sun.intensity, sky.hemi.intensity, sky.hemi.color.r, sky.hemi.color.b);
    if (this.area === 'himmel' && (key === this.key || (this.since < MIN_GAP && !envJump(this.key, key)))) return false;
    // Wiese im Mittel: Grün-Braun unter Sonne und Himmelslicht (Streulicht = Farbe × Licht / π)
    const s = sky.sun, h = sky.hemi, up = Math.max(0, e / l) / Math.PI;
    const c = this.ground.material.color.setRGB(0.12, 0.15, 0.06);
    c.r *= s.color.r * s.intensity * up + (h.color.r * h.intensity) / Math.PI;
    c.g *= s.color.g * s.intensity * up + (h.color.g * h.intensity) / Math.PI;
    c.b *= s.color.b * s.intensity * up + (h.color.b * h.intensity) / Math.PI;
    // die Himmelsgruppe kurz ausleihen; die Sonnenscheibe bleibt weg (ihren Glanz rechnet das Sonnenlicht selbst)
    const o = sky.object, parent = o.parent, pos = o.position.clone(), vis = o.visible;
    const disc = domeUniform(o);
    const d0 = disc?.value;
    if (disc) disc.value = 0;
    this.skyScene.add(o);
    o.position.set(0, 0, 0);
    o.visible = true;
    o.updateMatrixWorld(true);
    this.capture(this.skyScene, new THREE.Vector3());
    if (disc) disc.value = d0;
    o.position.copy(pos);
    o.visible = vis;
    if (parent) parent.add(o);
    this.key = key;
    this.area = 'himmel';
    return true;
  }

  /** innen: der Raum von `at` aus, ohne Figuren (`hide`) */
  updateRoom(id: string, light: string, scene: THREE.Scene, at: THREE.Vector3, hide: (o: THREE.Object3D) => boolean): boolean {
    const key = id + '|' + light;
    // nach dem Betreten ein zweites Mal: Lampen und Feuer blenden erst über einige Zehntelsekunden ein
    const settle = this.area === id && this.settling && this.since >= SETTLE;
    const jump = this.area === id && envJump(this.key.slice(id.length + 1), light, 1);
    if (this.area === id && !settle && !jump && (key === this.key || this.since < MIN_GAP)) return false;
    this.settling = this.area !== id || jump;
    const hidden: THREE.Object3D[] = [];
    scene.traverse((o) => {
      if (o.visible && hide(o)) hidden.push(o);
    });
    for (const o of hidden) o.visible = false;
    // eigene Spiegelung aus: sonst flösse die vorige Umgebung (Himmel) in die Aufnahme ein
    const k = scene.environmentIntensity;
    scene.environmentIntensity = 0;
    this.capture(scene, at);
    scene.environmentIntensity = k;
    for (const o of hidden) o.visible = true;
    this.key = key;
    this.area = id;
    return true;
  }

  private capture(scene: THREE.Scene, at: THREE.Vector3): void {
    const t = performance.now(), r = this.renderer, prev = r.getRenderTarget(), auto = r.shadowMap.autoUpdate, need = r.shadowMap.needsUpdate;
    r.shadowMap.autoUpdate = false;
    r.shadowMap.needsUpdate = false;
    this.gen.fromScene(scene, 0, 0.1, 120, { size: SIZE, position: at });
    r.shadowMap.autoUpdate = auto;
    r.shadowMap.needsUpdate = need;
    r.setRenderTarget(prev);
    this.taken = performance.now();
    this.captures++;
    this.lastMs = performance.now() - t;
  }

  dispose(): void {
    this.gen.dispose();
    this.rt?.dispose();
    this.rt = null;
    this.ground.geometry.dispose();
    this.ground.material.dispose();
  }
}

/** Uniform der Sonnenscheibe in der Himmelskuppel */
function domeUniform(o: THREE.Object3D): THREE.IUniform | null {
  const m = (o.getObjectByName('sky.dome') as THREE.Mesh | undefined)?.material as THREE.ShaderMaterial | undefined;
  return m?.uniforms?.uSunDisc ?? null;
}
