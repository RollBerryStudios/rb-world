import * as THREE from 'three';
import * as T from './textures';
import type { AtlasData } from './atlasData';
import type { GroundData } from './groundData';
import { ATLAS_TEXTURE_KEYS, LIBRARY_TEXTURE_KEYS, generateLibraryTexture, type LibraryTextureKey } from './libraryTextures';
import type { TexWorkerResult } from './texWorker';

/**
 * Gemeinsame Materialbibliothek für Gebäude, Requisiten und Innenräume.
 * Materialien werden gecacht – gleiche Parameter ⇒ gleiche Instanz (wichtig fürs Zusammenführen).
 * Texturen werden mit Weltmaßstab-UVs (siehe sink.ts → applyBoxUV) verwendet: 1 UV-Einheit = `repeatMeters`.
 */
export interface MaterialLibrary {
  /** getönter Kalkputz (Fachwerk-Gefache) */
  plaster(color: string): THREE.MeshStandardMaterial;
  /** Bruchstein (Sockel, Mauern) */
  stoneWall: THREE.MeshStandardMaterial;
  /** dunklerer Bruchstein (Fundamente, Ruinen) */
  stoneDark: THREE.MeshStandardMaterial;
  /** behauene Quader (Tempel, Brücke, Brunnen) */
  ashlar: THREE.MeshStandardMaterial;
  /** dunkle Fachwerkbalken */
  timber: THREE.MeshStandardMaterial;
  /** mittelbraunes Holz (Möbel, Zäune) */
  wood: THREE.MeshStandardMaterial;
  /** helles Holz (Neubau, Kisten) */
  woodLight: THREE.MeshStandardMaterial;
  /** Bretter/Bohlen getönt */
  planks(tint: string): THREE.MeshStandardMaterial;
  /** Dach nach Typ */
  roof(kind: 'red' | 'brown' | 'moss' | 'slate' | 'thatch'): THREE.MeshStandardMaterial;
  cobble: THREE.MeshStandardMaterial;
  flagstone: THREE.MeshStandardMaterial;
  iron: THREE.MeshStandardMaterial;
  brass: THREE.MeshStandardMaterial;
  gold: THREE.MeshStandardMaterial;
  /** Stoff (Markisen, Banner, Teppiche) */
  fabric(color: string): THREE.MeshStandardMaterial;
  /** Fensterglas, leuchtet nachts je Variante (0..2) */
  windowGlass(variant: number): THREE.MeshStandardMaterial;
  /** helles Tageslichtfenster für Innenräume */
  daylightWindow: THREE.MeshStandardMaterial;
  /** einfache Farbe (gecacht) */
  color(hex: string, roughness?: number, metalness?: number): THREE.MeshStandardMaterial;
  /** selbstleuchtend (Flammen, Glut, Magie) */
  glow(hex: string, intensity?: number): THREE.MeshStandardMaterial;
  /** Vertex-Farben (für viele kleine, unterschiedlich gefärbte Teile in EINEM Drawcall) */
  vertexColor: THREE.MeshStandardMaterial;
  /** Vertex-Farben mit Holzmaserung */
  vertexColorWood: THREE.MeshStandardMaterial;
  /** Laternenglas: leuchtet nachts */
  lanternGlass: THREE.MeshStandardMaterial;
  /** Nacht-/Uhrzeitabhängige Materialparameter aktualisieren */
  update(nightFactor: number, minuteOfDay: number): void;
  /** Texturpaare der Bibliothek (Bau-Atlas, siehe atlas.ts) – ohne Fensterglas (leuchtet) */
  readonly texturePairs: T.TexturePair[];
  /** Fels (Gruft, Stollen; vom Bausatz B2 genutzt) */
  readonly rockPair: T.TexturePair;
  /**
   * Erfüllt, sobald alle Bautexturen Pixel haben. Im Browser entstehen sie in einem Worker parallel zum Bau der
   * Welt; vor dem ersten Bild muss darauf gewartet werden (World.build).
   */
  readonly ready: Promise<void>;
  /** Atlas-Pixel aus dem Worker (null: im Hauptthread erzeugt – dann liest der Atlas die Leinwände selbst) */
  readonly atlasData: AtlasData | null;
  /** Feinstruktur der Oberflächen aus dem Worker (surfaceData.ts), sonst null */
  readonly detailData: Uint8Array | null;
  /** Bodentexturen aus dem Worker (groundData.ts), sonst null */
  readonly groundData: GroundData | null;
  /** Dauer der Texturerzeugung im Worker (ms), sonst null */
  readonly workerMs: number | null;
}

let shared: MaterialLibrary | null = null;

/**
 * @param quality Qualitätsstufe beim ersten Aufbau: auf Mittel/Niedrig werden die Bautexturen mit halber Kantenlänge
 *                hochgeladen (¼ Grafikspeicher); die Bibliothek wird einmal je Sitzung erzeugt.
 */
export function createMaterialLibrary(quality: 'low' | 'medium' | 'high' | 'ultra' = 'high'): MaterialLibrary {
  if (shared) return shared;
  const scale = quality === 'high' || quality === 'ultra' ? 1 : 0.5;
  T.setTextureUploadScale(scale);
  // Bautexturen: im Browser im Hintergrund (Worker) – die Materialien entstehen sofort mit leeren Texturen, die
  // Pixel folgen; sonst (Tests, alte Browser, Worker-Fehler) wie bisher im Hauptthread
  const background = canGenerateInBackground();
  const tex = {} as Record<LibraryTextureKey, T.TexturePair>;
  for (const k of LIBRARY_TEXTURE_KEYS) tex[k] = background ? placeholderPair(k) : generateLibraryTexture(k);
  let atlasData: AtlasData | null = null;
  let detail: Uint8Array | null = null;
  let ground: GroundData | null = null;
  let workerMs: number | null = null;
  const ready: Promise<void> = background
    ? generateInBackground(scale, tex).then(
        (r) => {
          atlasData = r.atlas;
          detail = r.detail;
          ground = r.ground;
          workerMs = r.ms;
        },
        () => {
          // Rückfall: im Hauptthread erzeugen und in die vorhandenen Texturen übernehmen
          for (const k of LIBRARY_TEXTURE_KEYS) adoptPair(tex[k], generateLibraryTexture(k));
        },
      )
    : Promise.resolve();

  const std = (p: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial(p);
  const withTex = (pair: T.TexturePair, color: string, roughness = 0.9, bumpScale = 0.6, extra: THREE.MeshStandardMaterialParameters = {}) =>
    std({ map: pair.map, bumpMap: pair.bump, bumpScale, color, roughness, metalness: 0, ...extra });

  const plasterCache = new Map<string, THREE.MeshStandardMaterial>();
  const planksCache = new Map<string, THREE.MeshStandardMaterial>();
  const fabricCache = new Map<string, THREE.MeshStandardMaterial>();
  const colorCache = new Map<string, THREE.MeshStandardMaterial>();
  const glowCache = new Map<string, THREE.MeshStandardMaterial>();

  const roofs = {
    red: withTex(tex.tiles, '#a9654f', 0.85, 1.2),
    brown: withTex(tex.tiles, '#8a5f4c', 0.88, 1.2),
    moss: withTex(tex.tiles, '#7a6a48', 0.92, 1.2),
    slate: withTex(tex.slate, '#9aa2ac', 0.7, 1.0),
    thatch: withTex(tex.thatch, '#cdb88f', 0.95, 1.5),
  };

  const glassMats = [0, 1, 2].map(() =>
    std({ map: tex.glass.map, color: '#30383c', roughness: 0.2, metalness: 0.3, emissive: new THREE.Color('#ffb060'), emissiveMap: tex.glass.map, emissiveIntensity: 0 }),
  );
  const lanternGlass = std({ color: '#fff0c0', roughness: 0.3, emissive: new THREE.Color('#ffb850'), emissiveIntensity: 0.2 });

  // Uhrzeiten (Minuten), ab denen die Fenster je Variante erlöschen bzw. morgens aus sind
  const offAt = [22 * 60, 23.5 * 60, 25 * 60];

  const lib: MaterialLibrary = {
    plaster(color) {
      let m = plasterCache.get(color);
      if (!m) {
        m = withTex(tex.plaster, color, 0.95, 0.35);
        plasterCache.set(color, m);
      }
      return m;
    },
    stoneWall: withTex(tex.stone, '#d8d2c8', 0.92, 1.4),
    stoneDark: withTex(tex.stone, '#9a948c', 0.95, 1.6),
    ashlar: withTex(tex.ashlar, '#e0dad0', 0.88, 0.9),
    timber: withTex(tex.grain, '#76543a', 0.85, 0.5),
    wood: withTex(tex.grain, '#8a6440', 0.8, 0.4),
    woodLight: withTex(tex.grain, '#b89468', 0.8, 0.4),
    planks(tint) {
      let m = planksCache.get(tint);
      if (!m) {
        m = withTex(tex.planks, tint, 0.85, 0.6);
        planksCache.set(tint, m);
      }
      return m;
    },
    roof: (kind) => roofs[kind],
    cobble: withTex(tex.cobble, '#d0c8bc', 0.95, 1.6),
    flagstone: withTex(tex.flag, '#d8d0c4', 0.9, 1.0),
    iron: withTex(tex.metal, '#5a5c60', 0.55, 0.3, { metalness: 0.7 }),
    brass: withTex(tex.metal, '#c09040', 0.4, 0.2, { metalness: 0.85 }),
    gold: std({ color: '#e0b040', roughness: 0.3, metalness: 1 }),
    fabric(color) {
      let m = fabricCache.get(color);
      if (!m) {
        m = withTex(tex.fabric, color, 0.95, 0.3, { side: THREE.DoubleSide });
        fabricCache.set(color, m);
      }
      return m;
    },
    windowGlass: (v) => glassMats[Math.max(0, Math.min(2, v | 0))],
    daylightWindow: std({ map: tex.glass.map, color: '#dfe8f0', emissive: new THREE.Color('#cfe0ff'), emissiveMap: tex.glass.map, emissiveIntensity: 0.9, roughness: 0.3 }),
    color(hex, roughness = 0.85, metalness = 0) {
      const key = `${hex}|${roughness}|${metalness}`;
      let m = colorCache.get(key);
      if (!m) {
        m = std({ color: hex, roughness, metalness });
        colorCache.set(key, m);
      }
      return m;
    },
    glow(hex, intensity = 2) {
      const key = `${hex}|${intensity}`;
      let m = glowCache.get(key);
      if (!m) {
        m = std({ color: hex, emissive: new THREE.Color(hex), emissiveIntensity: intensity, roughness: 1 });
        glowCache.set(key, m);
      }
      return m;
    },
    vertexColor: std({ vertexColors: true, roughness: 0.85, metalness: 0 }),
    vertexColorWood: std({ vertexColors: true, map: tex.grain.map, bumpMap: tex.grain.bump, bumpScale: 0.4, roughness: 0.8 }),
    lanternGlass,
    // Reihenfolge = Ebenen des Atlas (wie im Worker); Fels kommt aus dem Bausatz B2, gehört aber ebenso hinein
    texturePairs: ATLAS_TEXTURE_KEYS.map((k) => tex[k]),
    rockPair: tex.rock,
    ready,
    get atlasData() {
      return atlasData;
    },
    get detailData() {
      return detail;
    },
    get groundData() {
      return ground;
    },
    get workerMs() {
      return workerMs;
    },
    update(nightFactor, minute) {
      const m = ((minute % 1440) + 1440) % 1440;
      for (let v = 0; v < 3; v++) {
        // abends an (ab Dämmerung), je nach Variante später aus, morgens kurz an (5:00–6:30) bei Variante 0/1
        let on = nightFactor;
        const off = offAt[v];
        const mm = m < 12 * 60 ? m + 1440 : m; // nach Mitternacht weiterzählen
        if (mm > off) on = 0;
        if (m >= 5 * 60 && m < 6.5 * 60 && v < 2) on = Math.max(on, 0.7 * nightFactor);
        glassMats[v].emissiveIntensity = on * 1.6;
      }
      lanternGlass.emissiveIntensity = 0.15 + nightFactor * 2.4;
    },
  };
  shared = lib;
  return lib;
}

/** Hintergrund-Erzeugung möglich? (Worker mit OffscreenCanvas-2D und ImageBitmap) */
function canGenerateInBackground(): boolean {
  if (typeof window === 'undefined' || typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined' || typeof createImageBitmap === 'undefined') return false;
  try {
    return !!new OffscreenCanvas(1, 1).getContext('2d');
  } catch {
    return false;
  }
}

/** leere Textur mit denselben Einstellungen wie die erzeugte (Farbraum, Wiederholung, Anisotropie) */
function placeholderPair(k: LibraryTextureKey): T.TexturePair {
  const map = new THREE.Texture();
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 4;
  const bump = new THREE.Texture();
  bump.wrapS = bump.wrapT = THREE.RepeatWrapping;
  if (k === 'rock') bump.anisotropy = 4;
  map.name = `lib.${k}`;
  bump.name = `lib.${k}.bump`;
  return { map, bump };
}

/** Bild einer erzeugten Textur in eine vorhandene übernehmen (Identität bleibt – Materialien und Atlas zeigen darauf) */
function adoptPair(dst: T.TexturePair, src: T.TexturePair): void {
  for (const w of ['map', 'bump'] as const) {
    dst[w].image = src[w].image;
    dst[w].flipY = src[w].flipY;
    dst[w].needsUpdate = true;
  }
}

/** Bautexturen im Worker erzeugen und übernehmen; Atlas-Pixel kommen mit */
async function generateInBackground(scale: number, tex: Record<LibraryTextureKey, T.TexturePair>): Promise<TexWorkerResult> {
  const { default: TexWorker } = await import('./texWorker?worker&inline');
  const worker = new TexWorker();
  try {
    const res = await new Promise<TexWorkerResult>((resolve, reject) => {
      worker.onmessage = (e: MessageEvent<TexWorkerResult | { ok: false; error: string }>) => (e.data.ok ? resolve(e.data) : reject(new Error(e.data.error)));
      worker.onerror = (e) => reject(new Error(e.message || 'Textur-Worker fehlgeschlagen'));
      worker.postMessage({ scale, atlas: true });
    });
    res.keys.forEach((k, i) => {
      const p = tex[k];
      // ImageBitmaps sind im Worker schon gespiegelt (WebGL lädt sie ohne flipY)
      p.map.image = res.maps[i];
      p.map.flipY = false;
      p.map.needsUpdate = true;
      p.bump.image = res.bumps[i];
      p.bump.flipY = false;
      p.bump.needsUpdate = true;
    });
    return res;
  } finally {
    worker.terminate();
  }
}
