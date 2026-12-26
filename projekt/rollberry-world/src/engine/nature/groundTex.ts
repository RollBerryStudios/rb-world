import * as THREE from 'three';
import { groundData, type GroundData } from '../builders/groundData';

/**
 * Bodentexturen als GPU-Texturen (3.4): Marktpflaster (Farbe + Höhe, Neigung) und die Nahstruktur von Gras und Erde.
 * Die Pixel kommen aus dem Textur-Worker (`fillGround`), bis dahin stehen einfarbige Platzhalter.
 */
const tex = (px: readonly number[], name: string, srgb = false): THREE.DataTexture => {
  const t = new THREE.DataTexture(new Uint8Array(px), 1, 1, THREE.RGBAFormat);
  t.name = name;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
};

export const groundTex = {
  plazaMap: tex([140, 132, 120, 200], 'boden.pflaster', true),
  plazaSurf: tex([128, 128, 128, 128], 'boden.pflaster.relief'),
  detail: tex([128, 128, 128, 128], 'boden.nah'),
};

/** erzeugte Fassungen: volle Größe mit Nahstruktur („Hoch“, „Ultra“) und halbe mit eingemaltem Licht („Mittel“, „Niedrig“) */
const made = new Map<boolean, GroundData>();
let full = true;
let shown: GroundData | null = null;

const put = (t: THREE.DataTexture, data: Uint8Array, size: number): void => {
  t.dispose();
  t.image = { data, width: size, height: size };
  t.needsUpdate = true;
};

/** Fassung der Stufe zeigen; fehlt sie (Stufe im Spiel gewechselt), wird sie einmal nacherzeugt */
function show(): void {
  let d = made.get(full);
  if (!d) made.set(full, (d = groundData(full ? 1 : 0.5)));
  if (d === shown) return;
  shown = d;
  put(groundTex.plazaMap, d.plaza.map, d.plaza.size);
  put(groundTex.plazaSurf, d.plaza.surf, d.plaza.size);
  if (d.detail) put(groundTex.detail, d.detail.data, d.detail.size);
}

/** Pixel aus dem Worker übernehmen */
export function fillGround(d: GroundData): void {
  made.set(d.detail !== null, d);
  show();
}

/** ohne Worker (alte Browser): im Hauptthread erzeugen */
export const ensureGround = (): void => show();

/** Nahstruktur vorhanden und auf dieser Stufe gewollt? */
export const groundDetailReady = (): boolean => full && !!shown?.detail;

/** Stufe übernehmen: volle oder halbe Fassung, Schärfe schräg gesehener Flächen */
export function setGroundQuality(high: boolean, anisotropy: number): void {
  for (const t of Object.values(groundTex)) {
    if (t.anisotropy === anisotropy) continue;
    t.anisotropy = anisotropy;
    t.needsUpdate = true;
  }
  full = high;
  if (shown) show();
}

/**
 * Nahstruktur im Fragment-Shader, für Gelände und Wege gleich: `groundNear(xz, d)` = Muster (R Gras, G Erde, BA Neigung)
 * in zwei Maßstäben, `groundTilt` legt die Neigung in die Blickraum-Normale (Weltachsen x und z).
 */
export const GROUND_NEAR = /* glsl */ `
uniform sampler2D uGroundNear;
vec4 groundNear(vec2 p) {
  return texture2D(uGroundNear, p * 0.52) * 0.66 + texture2D(uGroundNear, mat2(0.8, 0.6, -0.6, 0.8) * p * 0.23 + 0.31) * 0.34;
}
`;
export const GROUND_TILT = /* glsl */ `
vec3 groundTilt(vec3 n, vec2 sl) {
  return normalize(n - sl.x * viewMatrix[0].xyz - sl.y * viewMatrix[2].xyz);
}
`;
