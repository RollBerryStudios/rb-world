import * as THREE from 'three';

/**
 * Tiefen-Vorlauf für die durchscheinende Spielfigur (Version 3.2.0).
 *
 * Zieht eine Wand die Kamera dicht an die Figur, wird sie ausgeblendet. Einfache Transparenz zeigte dabei das Innere
 * des Modells (Arme durch den Umhang, Rückseite des Kopfes); das frühere Punktraster rauschte sichtbar. Der Vorlauf
 * teilt Geometrie und Skelett der Figur und schreibt nur Tiefe. Danach besteht beim Farbdurchgang je Bildpunkt
 * genau die vorderste Fläche den Tiefentest: Die Figur wirkt wie aus einem Guss durchscheinend.
 */

/** Zeichenreihenfolge der Figur beim Ausblenden: nach Scheiben und Lichtbahnen (0), vor den Partikeln (ab 3) */
export const FADE_ORDER = 2;

let depthMaterial: THREE.MeshBasicMaterial | null = null;

/** Gemeinsames Material: keine Farbe, nur Tiefe; minimal zurückgesetzt, damit die Figur selbst den Test besteht */
export function fadeDepthMaterial(): THREE.MeshBasicMaterial {
  if (!depthMaterial) {
    depthMaterial = new THREE.MeshBasicMaterial({ colorWrite: false, transparent: true, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
    depthMaterial.name = 'character-fade-depth';
  }
  return depthMaterial;
}

/** Legt den Vorlauf als Geschwister von `mesh` an (gleiche Lage, gleiche Bindung), zunächst unsichtbar */
export function attachFadeDepth(mesh: THREE.SkinnedMesh): THREE.SkinnedMesh {
  const d = new THREE.SkinnedMesh(mesh.geometry, fadeDepthMaterial());
  d.name = `${mesh.name}-fade-depth`;
  d.bind(mesh.skeleton, mesh.bindMatrix);
  d.position.copy(mesh.position);
  d.quaternion.copy(mesh.quaternion);
  d.scale.copy(mesh.scale);
  d.renderOrder = FADE_ORDER - 1;
  d.castShadow = false;
  d.receiveShadow = false;
  if (mesh.boundingSphere) d.boundingSphere = mesh.boundingSphere;
  if (mesh.boundingBox) d.boundingBox = mesh.boundingBox;
  d.visible = false;
  mesh.parent?.add(d);
  return d;
}
