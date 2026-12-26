import type * as THREE from 'three';

/**
 * Regen, Spritzer, Funken: dünn und schnell. In der Kantenglättung über mehrere Bilder („Ultra“) mittelten sie sich
 * weg – diese Objekte zeichnet die Nachbearbeitung dort erst danach. Auf allen anderen Stufen ohne Bedeutung.
 */
export const lateObjects = new Set<THREE.Object3D>();

/** sichtbar und Teil von `scene`? */
export function inScene(o: THREE.Object3D, scene: THREE.Object3D): boolean {
  let p: THREE.Object3D | null = o;
  for (; p && p.visible; p = p.parent) if (p === scene) return true;
  return false;
}
