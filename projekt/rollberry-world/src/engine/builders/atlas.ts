import * as THREE from 'three';
import { extractAtlasData, type AtlasData } from './atlasData';
import type { TexturePair } from './textures';

/**
 * Bau-Atlas: alle Bautexturen der Materialbibliothek (Putz, Bruchstein, Quader, Ziegel, Schiefer, Stroh, Bohlen,
 * Maserung, Pflaster, Platten, Metall, Stoff) als EIN Texturfeld (`sampler2DArray`, je Textur eine Ebene) – Farbe und
 * Relief getrennt. Statische Teile mit einfachen Materialien (undurchsichtig, ohne Leuchten, nicht metallisch-glatt)
 * teilen sich damit EIN Material; Ebene, Rauheit, Reliefstärke und Metallanteil stehen je Vertex, die Materialfarbe
 * wird in die Vertex-Farben eingerechnet.
 *
 * Warum: Jeder Materialwechsel lädt beim Zeichnen alle Uniforms neu (Licht, Schatten, Nebel, Material) – Messung auf
 * Onboard-Grafik (Haswell): ≈ 0,1 ms CPU je Wechsel, am Marktplatz ≈ 30 Bau-Materialien je Bild. Mit dem Atlas
 * bleiben eine Handvoll (Atlas vorder-/beidseitig, Glas, Leuchtendes, Metall, Sonderfälle).
 *
 * Ebene 0 ist weiß und flach (Teile ohne Textur). Alle Ebenen haben die Kantenlänge der größten Bautextur (kleinere
 * werden beim Einlesen skaliert); Wiederholung und Mipmaps wie bei den Einzeltexturen.
 */
export interface BuildAtlas {
  readonly map: THREE.DataArrayTexture;
  readonly bump: THREE.DataArrayTexture;
  readonly size: number;
  readonly layers: number;
  /**
   * Werte eines Materials für den Atlas oder null, wenn es nicht passt (durchsichtig, leuchtend, Sondertextur,
   * eigene Shader, glänzend/metallisch, flach schattiert, UV-Versatz …)
   */
  eligible(mat: THREE.Material): AtlasSurface | null;
  /**
   * gemeinsames Material je Seitenmodus und Glanzgruppe: `shiny` = glatt oder metallisch (Rauheit < 0,45 bzw.
   * Metall > 0,5) – eigene Instanz, die die Nässe-Abstimmung wie bisher auslässt (ambient/look.ts)
   */
  material(side: THREE.Side, shiny?: boolean): THREE.MeshStandardMaterial;
}

export interface AtlasSurface {
  layer: number;
  roughness: number;
  bumpScale: number;
  metalness: number;
  color: THREE.Color;
  /** glatt/metallisch (eigenes Atlas-Material, siehe `material`) */
  shiny: boolean;
}

let active: BuildAtlas | null = null;

/** Atlas, den `GeometrySink.buildStatic` nutzt (null = aus, z. B. Tests ohne Leinwand) */
export function activeBuildAtlas(): BuildAtlas | null {
  return active;
}

export function setActiveBuildAtlas(a: BuildAtlas | null): void {
  active = a;
}

/**
 * Atlas aus den Texturpaaren der Bibliothek, sofort mit Pixeln (Hauptthread liest die Leinwände); null, wenn die
 * Umgebung keine Leinwand-Pixel liefert.
 */
export function createBuildAtlas(pairs: TexturePair[]): BuildAtlas | null {
  if (typeof document === 'undefined' || !pairs.length) return null;
  try {
    const data = extractAtlasData(pairs.map((p) => ({ map: p.map.image as Src, bump: p.bump.image as Src })));
    if (!data) return null;
    const atlas = createBuildAtlasShell(pairs);
    atlas.fill(data);
    return atlas;
  } catch {
    return null;
  }
}

type Src = CanvasImageSource & { width: number; height: number };

/**
 * Atlas ohne Pixel: Zuordnung Textur → Ebene und das gemeinsame Material stehen sofort (die Bauteile können damit
 * schon zusammengeführt werden); die Pixel kommen mit `fill` – z. B. vom Textur-Worker, während der Hauptthread die
 * Gebäude baut. Vor dem ersten Bild muss `fill` gelaufen sein (World.build wartet darauf).
 */
export function createBuildAtlasShell(pairs: TexturePair[]): BuildAtlas & { fill(data: AtlasData): void; readonly filled: boolean } {
  {
    const layers = pairs.length + 1;
    const mapLayer = new Map<THREE.Texture, number>();
    const bumpLayer = new Map<THREE.Texture, number>();
    pairs.forEach((p, i) => {
      mapLayer.set(p.map, i + 1);
      bumpLayer.set(p.bump, i + 1);
    });
    const map = new THREE.DataArrayTexture(null, 1, 1, layers);
    map.format = THREE.RGBAFormat;
    map.type = THREE.UnsignedByteType;
    map.colorSpace = THREE.SRGBColorSpace;
    const bump = new THREE.DataArrayTexture(null, 1, 1, layers);
    bump.format = THREE.RedFormat;
    bump.type = THREE.UnsignedByteType;
    for (const t of [map, bump]) {
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.minFilter = THREE.LinearMipmapLinearFilter;
      t.magFilter = THREE.LinearFilter;
      t.generateMipmaps = true;
      t.anisotropy = 4;
    }
    map.name = 'atlas.map';
    bump.name = 'atlas.bump';
    let size = 0;
    let filled = false;
    const mats = new Map<string, THREE.MeshStandardMaterial>();
    const atlas = {
      map,
      bump,
      get size() {
        return size;
      },
      layers,
      get filled() {
        return filled;
      },
      fill(data: AtlasData) {
        if (data.layers !== layers) throw new Error('Bau-Atlas: Ebenenzahl passt nicht');
        // noch nie hochgeladen (Version 0) – sonst erst freigeben, weil sich die Größe ändert
        if (map.version > 0) map.dispose();
        if (bump.version > 0) bump.dispose();
        size = data.size;
        map.image = { data: data.map, width: size, height: size, depth: layers };
        bump.image = { data: data.bump, width: size, height: size, depth: layers };
        map.needsUpdate = true;
        bump.needsUpdate = true;
        filled = true;
      },
      eligible(m: THREE.Material): AtlasSurface | null {
        const s = m as THREE.MeshStandardMaterial;
        if (s.type !== 'MeshStandardMaterial') return null;
        if (s.transparent || s.opacity < 1 || s.alphaTest > 0 || s.flatShading || !s.depthWrite || !s.depthTest || s.polygonOffset || s.wireframe) return null;
        if (s.normalMap || s.roughnessMap || s.metalnessMap || s.aoMap || s.alphaMap || s.envMap || s.lightMap || s.emissiveMap || s.displacementMap) return null;
        if (s.emissiveIntensity > 0 && (s.emissive.r > 0 || s.emissive.g > 0 || s.emissive.b > 0)) return null;
        if (s.side !== THREE.FrontSide && s.side !== THREE.DoubleSide) return null;
        // eigene Shader-Erweiterungen (Wind, Leuchten …) – Standardhaken hat keinen Inhalt
        if (s.onBeforeCompile !== THREE.Material.prototype.onBeforeCompile || s.customProgramCacheKey !== THREE.Material.prototype.customProgramCacheKey) return null;
        // eigene Defines (MeshStandardMaterial setzt selbst nur STANDARD)
        if (s.defines && Object.keys(s.defines).some((k) => k !== 'STANDARD')) return null;
        if (s.userData && Object.keys(s.userData).length) return null;
        let layer = 0;
        if (s.map) {
          const l = mapLayer.get(s.map);
          if (l === undefined || !plainTransform(s.map)) return null;
          layer = l;
        }
        let bumpScale = 0;
        if (s.bumpMap) {
          const l = bumpLayer.get(s.bumpMap);
          // Relief einer anderen Ebene als die Farbe (oder ohne Farbtextur): nicht abbildbar
          if (l === undefined || l !== layer || !plainTransform(s.bumpMap)) return null;
          bumpScale = s.bumpScale;
        }
        return { layer, roughness: s.roughness, bumpScale, metalness: s.metalness, color: s.color, shiny: s.roughness < 0.45 || s.metalness > 0.5 };
      },
      material(side: THREE.Side, shiny = false): THREE.MeshStandardMaterial {
        const key = `${side}|${shiny}`;
        let m = mats.get(key);
        if (!m) {
          m = createAtlasMaterial(map, bump, side, shiny);
          mats.set(key, m);
        }
        return m;
      },
    };
    return atlas;
  }
}

function plainTransform(t: THREE.Texture): boolean {
  return t.repeat.x === 1 && t.repeat.y === 1 && t.offset.x === 0 && t.offset.y === 0 && t.rotation === 0 && t.wrapS === THREE.RepeatWrapping && t.wrapT === THREE.RepeatWrapping;
}

const VERT_PARS = /* glsl */ `
attribute float atlasLayer;
attribute vec3 atlasSurf;
flat varying float vAtlasLayer;
varying vec3 vAtlasSurf;
varying vec2 vAtlasUv;
`;

const FRAG_PARS = /* glsl */ `
precision mediump sampler2DArray;
uniform sampler2DArray uAtlasMap;
uniform sampler2DArray uAtlasBump;
flat varying float vAtlasLayer;
varying vec3 vAtlasSurf;
varying vec2 vAtlasUv;
// Relief wie three.js (Mikkelsen, Vorwärtsdifferenzen), Höhe aus der Atlas-Ebene, Stärke je Vertex
vec2 atlasDHdxy() {
  vec2 dSTdx = dFdx( vAtlasUv );
  vec2 dSTdy = dFdy( vAtlasUv );
  float s = vAtlasSurf.y;
  float Hll = s * texture( uAtlasBump, vec3( vAtlasUv, vAtlasLayer ) ).x;
  float dBx = s * texture( uAtlasBump, vec3( vAtlasUv + dSTdx, vAtlasLayer ) ).x - Hll;
  float dBy = s * texture( uAtlasBump, vec3( vAtlasUv + dSTdy, vAtlasLayer ) ).x - Hll;
  return vec2( dBx, dBy );
}
vec3 atlasPerturb( vec3 surf_pos, vec3 surf_norm, vec2 dHdxy, float faceDirection ) {
  // Ableitungen können an haarfeinen Dreiecken null sein: ohne Absicherung entstünden ungültige Bildpunkte
  vec3 vSigmaX = dFdx( surf_pos.xyz );
  vec3 vSigmaY = dFdy( surf_pos.xyz );
  vSigmaX /= max( length( vSigmaX ), 1e-9 );
  vSigmaY /= max( length( vSigmaY ), 1e-9 );
  vec3 vN = surf_norm;
  vec3 R1 = cross( vSigmaY, vN );
  vec3 R2 = cross( vN, vSigmaX );
  float fDet = dot( vSigmaX, R1 ) * faceDirection;
  vec3 vGrad = sign( fDet ) * ( dHdxy.x * R1 + dHdxy.y * R2 );
  vec3 nn = abs( fDet ) * surf_norm - vGrad;
  return dot( nn, nn ) > 1e-12 ? normalize( nn ) : surf_norm;
}
`;

/** Gemeinsames Atlas-Material: Standard-Beleuchtung, Farbe = Vertex-Farbe × Atlas, Rauheit/Metall je Vertex */
function createAtlasMaterial(map: THREE.DataArrayTexture, bump: THREE.DataArrayTexture, side: THREE.Side, shiny: boolean): THREE.MeshStandardMaterial {
  // Rauheit 1 / Farbe weiß: Faktoren für die Nässe-Abstimmung (ambient/look.ts), die je Vertex-Wert multipliziert.
  // Glänzende Gruppe: Metall-Uniform 1 (im Shader ungenutzt) – die Nässe-Abstimmung lässt sie damit wie bisher aus.
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: shiny ? 1 : 0, side });
  m.name = `b1.atlas${shiny ? '·glanz' : ''}${side === THREE.DoubleSide ? '·ds' : ''}`;
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uAtlasMap = { value: map };
    sh.uniforms.uAtlasBump = { value: bump };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\n${VERT_PARS}`)
      .replace('#include <uv_vertex>', '#include <uv_vertex>\n  vAtlasUv = uv;\n  vAtlasLayer = atlasLayer;\n  vAtlasSurf = atlasSurf;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\n${FRAG_PARS}`)
      .replace('#include <map_fragment>', 'diffuseColor *= texture( uAtlasMap, vec3( vAtlasUv, vAtlasLayer ) );')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = roughness * vAtlasSurf.x;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vAtlasSurf.z;')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n  if ( vAtlasSurf.y > 0.0 ) normal = atlasPerturb( - vViewPosition, normal, atlasDHdxy(), faceDirection );');
  };
  m.customProgramCacheKey = () => 'rollberry-atlas-1';
  return m;
}
