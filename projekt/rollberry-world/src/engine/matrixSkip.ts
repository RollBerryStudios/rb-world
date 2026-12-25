import * as THREE from 'three';

/**
 * Matrizen ausgeblendeter Teilbäume nicht jedes Bild neu berechnen.
 *
 * three.js geht in `updateMatrixWorld` (zu Beginn jedes `render`) alle Objekte der Szene durch – auch unsichtbare.
 * Die Welt-Szene enthält stets alle Bewohner (≈ 800 Knochen), Kreaturen und alle Bereiche (Dorf, Innenräume,
 * Stollen); im Innenraum ist das ganze Dorf ausgeblendet. Messung (Onboard-Grafik, Haswell): `updateMatrixWorld`
 * ≈ 15 % der Render-CPU-Zeit.
 *
 * Für die direkten Kinder der markierten Gruppe gilt: unsichtbar → übersprungen und als „veraltet“ markiert; beim
 * Wiedereinblenden wird der ganze Teilbaum im selben Bild vollständig neu berechnet (nichts zeigt alte Matrizen).
 * `updateWorldMatrix`/`getWorldPosition` bleiben unverändert (rechnen auf Anfrage).
 */
export function skipHiddenChildMatrices(group: THREE.Object3D): void {
  group.updateMatrixWorld = function (this: THREE.Object3D, force?: boolean): void {
    if (this.matrixAutoUpdate) this.updateMatrix();
    if (this.matrixWorldNeedsUpdate || force) {
      if (this.matrixWorldAutoUpdate) {
        if (this.parent === null) this.matrixWorld.copy(this.matrix);
        else this.matrixWorld.multiplyMatrices(this.parent.matrixWorld, this.matrix);
      }
      this.matrixWorldNeedsUpdate = false;
      force = true;
    }
    const ch = this.children;
    for (let i = 0, n = ch.length; i < n; i++) {
      const c = ch[i];
      if (!c.visible) {
        c.matrixWorldNeedsUpdate = true;
        continue;
      }
      c.updateMatrixWorld(force);
    }
  };
}
