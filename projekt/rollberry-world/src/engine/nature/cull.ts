import * as THREE from 'three';

const _s = new THREE.Sphere();
const _m = new THREE.Matrix4();
const _p = new THREE.Vector3();
const _d = new THREE.Vector3();

/**
 * Sicht-Prüfung für Streuschichten und Gras (Rolle P).
 *
 * Hält einen um einen Winkelrand erweiterten Kamerakegel. Die Auswahl der Instanzen wird nur neu berechnet,
 * wenn sich die Kamera merklich bewegt oder gedreht hat (`version` steigt) – dazwischen deckt der Rand
 * kleine Drehungen ohne „Aufploppen“ ab. Nahe Objekte gelten immer als sichtbar.
 */
export class ViewCull {
  readonly frustum = new THREE.Frustum();
  readonly pos = new THREE.Vector3(Infinity, 0, 0);
  /** steigt bei jeder Neuberechnung */
  version = 0;
  /** aus = alles sichtbar (z. B. für Messungen) */
  enabled = true;
  private fwd = new THREE.Vector3(0, 0, -1);
  private lastProj = new Float32Array(16);
  /** sin(Winkelrand): ~13° zusätzlich zum Bildwinkel */
  private marginSin = Math.sin(0.23);
  /** Neuberechnung ab dieser Drehung (cos ~6°) bzw. Bewegung (m) */
  private turnCos = Math.cos(0.105);
  private moveDist = 1.5;
  /** Radius, in dem alles als sichtbar gilt (m) */
  near = 5;

  /** Kamera übernehmen; Rückgabe true, wenn sich die Auswahl geändert haben kann */
  update(camera: THREE.Camera): boolean {
    camera.updateMatrixWorld();
    camera.getWorldPosition(_p);
    camera.getWorldDirection(_d);
    const pm = camera.projectionMatrix.elements;
    let projChanged = false;
    for (let i = 0; i < 16; i++) {
      if (Math.abs(pm[i] - this.lastProj[i]) > 1e-4) {
        projChanged = true;
        break;
      }
    }
    if (!projChanged && _p.distanceToSquared(this.pos) < this.moveDist * this.moveDist && _d.dot(this.fwd) > this.turnCos) return false;
    this.pos.copy(_p);
    this.fwd.copy(_d);
    for (let i = 0; i < 16; i++) this.lastProj[i] = pm[i];
    this.frustum.setFromProjectionMatrix(_m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    this.version++;
    return true;
  }

  /** Erzwingt die Neuberechnung beim nächsten `update` */
  invalidate(): void {
    this.pos.set(Infinity, 0, 0);
  }

  /** Kugel im erweiterten Sichtkegel? */
  sphere(x: number, y: number, z: number, r: number): boolean {
    if (!this.enabled || !isFinite(this.pos.x)) return true;
    const dx = x - this.pos.x, dy = y - this.pos.y, dz = z - this.pos.z;
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (d < r + this.near) return true;
    _s.center.set(x, y, z);
    _s.radius = r + d * this.marginSin + 1;
    return this.frustum.intersectsSphere(_s);
  }
}

/**
 * Schattenbereich der Sonne für Schatten-Stellvertreter: Frustum der Schattenkamera, neu berechnet,
 * wenn sich die Schattenkamera um mehr als `moveDist` verschoben oder die Lichtrichtung gedreht hat.
 */
export class ShadowCull {
  readonly frustum = new THREE.Frustum();
  version = 0;
  active = false;
  private center = new THREE.Vector3(Infinity, 0, 0);
  private dir = new THREE.Vector3();
  private moveDist = 4;
  /** Rand (m), der die Bewegung bis zur nächsten Neuberechnung abdeckt */
  readonly margin = 5;

  update(light: THREE.DirectionalLight | null): boolean {
    const on = !!light && light.castShadow && light.visible;
    if (!on) {
      if (this.active) {
        this.active = false;
        this.version++;
        return true;
      }
      return false;
    }
    const l = light!;
    const t = l.target.position;
    _d.subVectors(l.position, t).normalize();
    if (this.active && t.distanceToSquared(this.center) < this.moveDist * this.moveDist && _d.dot(this.dir) > 0.9995) return false;
    this.active = true;
    this.center.copy(t);
    this.dir.copy(_d);
    const cam = l.shadow.camera;
    cam.position.copy(l.position);
    cam.lookAt(t);
    cam.updateMatrixWorld();
    cam.updateProjectionMatrix();
    this.frustum.setFromProjectionMatrix(_m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    this.version++;
    return true;
  }

  sphere(x: number, y: number, z: number, r: number): boolean {
    if (!this.active) return false;
    _s.center.set(x, y, z);
    _s.radius = r + this.margin;
    return this.frustum.intersectsSphere(_s);
  }
}

/** Ebene, auf der Schatten-Stellvertreter liegen: nur die Schattenkamera rendert sie, die Hauptkamera nicht */
export const SHADOW_PROXY_LAYER = 1;
