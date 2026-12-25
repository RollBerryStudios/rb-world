import * as THREE from 'three';

/**
 * „Einfrieren“ ruhender Skelettmodelle (Leistungs-Überarbeitung PERF2, Rolle C).
 *
 * three.js berechnet in jedem Bild für JEDES Objekt der Szene `updateMatrix` + `matrixWorld` (auch für
 * ausgeblendete) und für jedes gezeichnete SkinnedMesh `skeleton.update()` samt Hochladen der Knochentextur.
 * Eine Figur besteht aus ~40 Objekten (Wurzel, Netz, 37 Knochen, Requisitenhalter). Wird ihre Pose in einem Bild
 * nicht verändert (Animations-LOD überspringt das Bild, Figur steht still oder ist ausgeblendet), ist all das
 * überflüssig.
 *
 * `installFreeze` ersetzt dafür `updateMatrixWorld` der Modellwurzel: Der Teilbaum wird nur neu berechnet, wenn
 * - die Pose als geändert markiert wurde (`state.dirty`, z. B. nach einem Animationsschritt),
 * - sich Position/Drehung/Skalierung oder Elternteil der Wurzel geändert haben, oder
 * - sich die Weltmatrix des Elternteils geändert hat.
 * Das `force` des Elternteils allein reicht nicht: three.js erzwingt es in jedem Bild ab der Szenenwurzel
 * (`updateMatrix` setzt immer `matrixWorldNeedsUpdate`), auch wenn sich nichts bewegt hat.
 * `gateSkeleton` lässt `skeleton.update()` (Knochenmatrizen + Textur-Upload) nur nach einer solchen
 * Neuberechnung laufen. Das Ergebnis ist bitgenau dasselbe wie ohne Einfrieren.
 */

const baseUpdateMatrixWorld = THREE.Object3D.prototype.updateMatrixWorld;

export class FreezeState {
  /** Pose seit der letzten Matrixberechnung geändert → nächster Durchlauf rechnet den Teilbaum neu */
  dirty = true;
  /** Knochen-Weltmatrizen neu berechnet, Knochentextur noch nicht aufgefrischt */
  skeletonDirty = true;
  /** Zähler (Diagnose/Tests): neu berechnete bzw. übersprungene Durchläufe */
  updates = 0;
  skipped = 0;
  /** Position (3), Drehung (4), Skalierung (3), Weltmatrix des Elternteils (16) beim letzten Durchlauf */
  private readonly last = new Float64Array(26).fill(NaN);
  private lastParent: THREE.Object3D | null = null;

  /** Hat sich die Wurzel seit dem letzten Durchlauf bewegt (oder den Elternteil gewechselt)? */
  moved(o: THREE.Object3D): boolean {
    const l = this.last;
    const p = o.position, q = o.quaternion, s = o.scale;
    if (
      o.parent !== this.lastParent ||
      l[0] !== p.x || l[1] !== p.y || l[2] !== p.z ||
      l[3] !== q.x || l[4] !== q.y || l[5] !== q.z || l[6] !== q.w ||
      l[7] !== s.x || l[8] !== s.y || l[9] !== s.z
    ) return true;
    if (o.parent) {
      const e = o.parent.matrixWorld.elements;
      for (let i = 0; i < 16; i++) if (l[10 + i] !== e[i]) return true;
    }
    return false;
  }

  remember(o: THREE.Object3D): void {
    const l = this.last;
    const p = o.position, q = o.quaternion, s = o.scale;
    l[0] = p.x;
    l[1] = p.y;
    l[2] = p.z;
    l[3] = q.x;
    l[4] = q.y;
    l[5] = q.z;
    l[6] = q.w;
    l[7] = s.x;
    l[8] = s.y;
    l[9] = s.z;
    if (o.parent) {
      const e = o.parent.matrixWorld.elements;
      for (let i = 0; i < 16; i++) l[10 + i] = e[i];
    }
    this.lastParent = o.parent;
  }
}

/** Ersetzt `updateMatrixWorld` der Modellwurzel durch die einfrierende Fassung (siehe oben). */
export function installFreeze(root: THREE.Object3D, state: FreezeState): void {
  root.updateMatrixWorld = function (this: THREE.Object3D, force?: boolean): void {
    // Die Weltmatrix des Elternteils ist hier bereits aktuell (three.js rechnet von oben nach unten)
    if (!state.dirty && !state.moved(this)) {
      state.skipped++;
      return;
    }
    baseUpdateMatrixWorld.call(this, force);
    state.dirty = false;
    state.skeletonDirty = true;
    state.updates++;
    state.remember(this);
  };
}

/** `skeleton.update()` nur nach einer Neuberechnung der Knochen (sonst sind Matrizen und Textur aktuell). */
export function gateSkeleton(skeleton: THREE.Skeleton, state: FreezeState): void {
  const base = skeleton.update;
  skeleton.update = function (this: THREE.Skeleton): void {
    if (!state.skeletonDirty) return;
    state.skeletonDirty = false;
    base.call(this);
  };
}
