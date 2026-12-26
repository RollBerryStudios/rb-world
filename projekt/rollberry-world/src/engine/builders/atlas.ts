import * as THREE from 'three';
import { extractAtlasData, type AtlasData } from './atlasData';
import { DETAIL_KINDS, DETAIL_OF, DETAIL_SIZE, SLOPE_RANGE, detailData } from './surfaceData';
import type { TexturePair } from './textures';

/** Kacheln der Feinstruktur je UV-Einheit (Bautextur ≈ 2 m → 0,4 m) */
const DETAIL_REPEAT = 5;

/**
 * Bau-Atlas: alle Bautexturen der Materialbibliothek (Putz, Bruchstein, Quader, Ziegel, Schiefer, Stroh, Bohlen,
 * Maserung, Pflaster, Platten, Metall, Stoff) als EIN Texturfeld (`sampler2DArray`, je Textur eine Ebene) – Farbe und
 * Oberfläche (Neigung, Höhe, Rauheit) getrennt, dazu ab „Hoch“ eine gemeinsame Feinstruktur je Stoffart (surfaceData.ts). Statische Teile mit einfachen Materialien (undurchsichtig, ohne Leuchten, nicht metallisch-glatt)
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
  /** Neigung, Höhe und Rauheit je Bautextur (surfaceData.ts) */
  readonly bump: THREE.DataArrayTexture;
  /** Feinstruktur je Stoffart */
  readonly detail: THREE.DataArrayTexture;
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
  /** Feinstruktur (ab „Hoch“) und Schärfe schräg gesehener Flächen; erzeugt die Feinstruktur bei Bedarf nach */
  setDetail(on: boolean, anisotropy: number): void;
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
export function createBuildAtlasShell(pairs: TexturePair[], keys: readonly string[] = []): BuildAtlas & { fill(data: AtlasData, detail?: Uint8Array | null): void; readonly filled: boolean } {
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
    bump.format = THREE.RGBAFormat;
    bump.type = THREE.UnsignedByteType;
    // Feinstruktur: bis zum Füllen ein flacher Bildpunkt je Stoffart
    const kinds = DETAIL_KINDS.length;
    const detail = new THREE.DataArrayTexture(new Uint8Array(4 * kinds).fill(128), 1, 1, kinds);
    detail.format = THREE.RGBAFormat;
    detail.type = THREE.UnsignedByteType;
    detail.needsUpdate = true;
    detail.name = 'atlas.detail';
    const table = Array.from({ length: layers }, (_, i) => new THREE.Vector4(...((i ? DETAIL_OF[keys[i - 1]] : null) ?? DETAIL_OF.leer)));
    let detailOn = false;
    /** übersetzte Materialien samt Kopien (staticlod.ts klont sie fürs Bündeln) */
    const live = new Set<THREE.Material>();
    const fillDetail = (d: Uint8Array): void => {
      detail.dispose();
      detail.image = { data: d, width: DETAIL_SIZE, height: DETAIL_SIZE, depth: kinds };
      detail.needsUpdate = true;
    };
    for (const t of [map, bump, detail]) {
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
      detail,
      get size() {
        return size;
      },
      layers,
      get filled() {
        return filled;
      },
      setDetail(on: boolean, anisotropy: number) {
        if (on && filled && detail.image.width === 1) fillDetail(detailData());
        for (const t of [map, bump, detail]) {
          if (t.anisotropy === anisotropy) continue;
          t.anisotropy = anisotropy;
          if (t.version > 0) t.needsUpdate = true;
        }
        if (on === detailOn) return;
        detailOn = on;
        for (const m of live) m.needsUpdate = true;
      },
      fill(data: AtlasData, det: Uint8Array | null = null) {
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
        if (det) fillDetail(det);
        else if (detailOn) fillDetail(detailData());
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
          m = createAtlasMaterial(map, bump, detail, table, () => detailOn, live, side, shiny);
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
#if ATLAS_DETAIL > 0
uniform vec4 uAtlasDet[ ATLAS_LAYERS ];
flat varying vec4 vAtlasDet;
#endif
`;

const FRAG_PARS = /* glsl */ `
precision mediump sampler2DArray;
uniform sampler2DArray uAtlasMap;
uniform sampler2DArray uAtlasBump;
flat varying float vAtlasLayer;
varying vec3 vAtlasSurf;
varying vec2 vAtlasUv;
vec4 atlasS = vec4( 0.50196 );
#if ATLAS_DETAIL > 0
uniform sampler2DArray uAtlasDetail;
flat varying vec4 vAtlasDet;
vec4 atlasD = vec4( 0.50196 );
#endif
// Neigung aus Bautextur und Feinstruktur in die Fläche gelegt (Achsen aus den Ableitungen von Lage und UV)
vec3 atlasNormal( vec3 pos, vec3 n, vec2 sl ) {
  vec3 q0 = dFdx( pos ), q1 = dFdy( pos );
  vec2 s0 = dFdx( vAtlasUv ), s1 = dFdy( vAtlasUv );
  vec3 a = cross( q1, n ), b = cross( n, q0 );
  vec3 t = a * s0.x + b * s1.x, u = a * s0.y + b * s1.y;
  float d = max( dot( t, t ), dot( u, u ) );
  if ( d < 1e-20 ) return n;
  vec3 r = n - ( t * sl.x + u * sl.y ) * inversesqrt( d );
  return dot( r, r ) > 1e-12 ? normalize( r ) : n;
}
`;

/** Gemeinsames Atlas-Material: Standard-Beleuchtung, Farbe = Vertex-Farbe × Atlas, Rauheit/Metall je Vertex */
function createAtlasMaterial(map: THREE.DataArrayTexture, bump: THREE.DataArrayTexture, detail: THREE.DataArrayTexture, table: THREE.Vector4[], detailOn: () => boolean, live: Set<THREE.Material>, side: THREE.Side, shiny: boolean): THREE.MeshStandardMaterial {
  // Rauheit 1 / Farbe weiß: Faktoren für die Nässe-Abstimmung (ambient/look.ts), die je Vertex-Wert multipliziert.
  // Glänzende Gruppe: Metall-Uniform 1 (im Shader ungenutzt) – die Nässe-Abstimmung lässt sie damit wie bisher aus.
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: shiny ? 1 : 0, side });
  m.name = `b1.atlas${shiny ? '·glanz' : ''}${side === THREE.DoubleSide ? '·ds' : ''}`;
  m.onBeforeCompile = function (this: THREE.Material, sh) {
    live.add(this);
    const defs = `#define ATLAS_DETAIL ${detailOn() ? 1 : 0}\n#define ATLAS_LAYERS ${table.length}\n`;
    sh.uniforms.uAtlasMap = { value: map };
    sh.uniforms.uAtlasBump = { value: bump };
    sh.uniforms.uAtlasDetail = { value: detail };
    sh.uniforms.uAtlasDet = { value: table };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\n${defs}${VERT_PARS}`)
      .replace('#include <uv_vertex>', `#include <uv_vertex>
  vAtlasUv = uv;
  vAtlasLayer = atlasLayer;
  vAtlasSurf = atlasSurf;
  #if ATLAS_DETAIL > 0
  vAtlasDet = uAtlasDet[ int( atlasLayer + 0.5 ) ];
  #endif`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\n${defs}${FRAG_PARS}`)
      .replace('#include <map_fragment>', `diffuseColor *= texture( uAtlasMap, vec3( vAtlasUv, vAtlasLayer ) );
  atlasS = texture( uAtlasBump, vec3( vAtlasUv, vAtlasLayer ) );
  #if ATLAS_DETAIL > 0
  atlasD = texture( uAtlasDetail, vec3( vAtlasUv * ${DETAIL_REPEAT.toFixed(1)}, vAtlasDet.x ) );
  diffuseColor.rgb *= 1.0 + ( atlasD.b - 0.5 ) * 2.0 * vAtlasDet.z;
  #endif`)
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor = roughness * vAtlasSurf.x;
  #if ATLAS_DETAIL > 0
  roughnessFactor = roughness * clamp( vAtlasSurf.x + vAtlasDet.w + ( atlasS.a - 0.502 ) * 0.45 * vAtlasSurf.y + ( atlasD.a - 0.502 ) * 0.6 * vAtlasDet.y, 0.1, 1.0 );
  #endif`)
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vAtlasSurf.z;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
  vec2 atlasSl = ( atlasS.xy - 0.50196 ) * ${(2.00787 * SLOPE_RANGE).toFixed(4)} * vAtlasSurf.y;
  #if ATLAS_DETAIL > 0
  atlasSl += ( atlasD.xy - 0.50196 ) * ${(2.00787 * SLOPE_RANGE).toFixed(4)} * vAtlasDet.y;
  #endif
  normal = atlasNormal( - vViewPosition, normal, atlasSl );`);
  };
  m.customProgramCacheKey = () => `rollberry-atlas-2-${detailOn() ? 1 : 0}`;
  return m;
}
