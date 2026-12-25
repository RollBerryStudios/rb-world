import * as THREE from 'three';
import { SHADOW_PROXY_LAYER } from '../nature/cull';

/**
 * Schatten-Stellvertreter für Skelettmodelle (Leistungs-Überarbeitung PERF2, Rolle C).
 *
 * Figuren und Kreaturen bestehen aus einem SkinnedMesh mit 2–4 Materialgruppen. three.js zeichnet jede Gruppe
 * einzeln – auch in die Schattenkarte, obwohl dort alle Gruppen dasselbe Tiefenmaterial nutzen. Der Stellvertreter
 * teilt Geometrie und Skelett des Modells, hat aber nur EIN Material und liegt auf der Ebene
 * `SHADOW_PROXY_LAYER`, die nur die Schattenkamera der Sonne sieht: ein Schatten-Drawcall statt 2–4, gleicher
 * Schatten (alle Materialien der Figuren sind deckend und einseitig). Das Hauptnetz wirft selbst keinen Schatten
 * mehr, empfängt aber weiterhin welche.
 */

let proxyMaterial: THREE.MeshBasicMaterial | null = null;

/** Gemeinsames Material aller Stellvertreter (wird nie sichtbar gezeichnet, nur für die Schattentiefe) */
function material(): THREE.MeshBasicMaterial {
  if (!proxyMaterial) {
    proxyMaterial = new THREE.MeshBasicMaterial({ color: 0x000000 });
    proxyMaterial.name = 'shadow-proxy';
  }
  return proxyMaterial;
}

/**
 * Legt den Stellvertreter als Geschwister von `mesh` an (gleiche Lage, gleiche Bindung) und schaltet den
 * Schattenwurf des Hauptnetzes ab. Rückgabe: der Stellvertreter (castShadow steuert den Schatten der Figur).
 */
export function attachShadowProxy(mesh: THREE.SkinnedMesh, castShadow: boolean): THREE.SkinnedMesh {
  const proxy = new THREE.SkinnedMesh(mesh.geometry, material());
  proxy.name = `${mesh.name}-shadow`;
  proxy.bind(mesh.skeleton, mesh.bindMatrix);
  proxy.position.copy(mesh.position);
  proxy.quaternion.copy(mesh.quaternion);
  proxy.scale.copy(mesh.scale);
  proxy.layers.set(SHADOW_PROXY_LAYER);
  proxy.castShadow = castShadow;
  proxy.receiveShadow = false;
  // vorab bekannte Hülle (sonst berechnet three.js sie aufwendig über die Knochen)
  if (mesh.boundingSphere) proxy.boundingSphere = mesh.boundingSphere;
  if (mesh.boundingBox) proxy.boundingBox = mesh.boundingBox;
  mesh.castShadow = false;
  mesh.parent?.add(proxy);
  return proxy;
}

/** Stellt sicher, dass die Schattenkamera eines Lichts die Stellvertreter sieht (idempotent) */
export function enableShadowProxies(light: { shadow?: THREE.LightShadow } | null | undefined): void {
  light?.shadow?.camera.layers.enable(SHADOW_PROXY_LAYER);
}
