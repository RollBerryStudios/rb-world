/// <reference lib="webworker" />
/**
 * Textur-Worker: erzeugt die Bautexturen der Materialbibliothek und die Pixel des Bau-Atlas im Hintergrund,
 * während der Hauptthread Gelände und Gebäude baut (zwei Kerne statt einem: auf einem Haswell-Laptop ≈ 2 s
 * Ladezeit gespart). Ergebnis: je Textur ein ImageBitmap (bereits vertikal gespiegelt – ImageBitmaps lädt WebGL
 * ohne `flipY`) und die Atlas-Felder als übertragbare Puffer.
 *
 * Gleiche Erzeuger wie im Hauptthread (libraryTextures.ts) – Leinwände sind hier OffscreenCanvas (texgen.makeCanvas).
 */
import { extractAtlasData } from './atlasData';
import { groundData, type GroundData } from './groundData';
import { detailData } from './surfaceData';
import { ATLAS_TEXTURE_KEYS, LIBRARY_TEXTURE_KEYS, generateLibraryTexture, type LibraryTextureKey } from './libraryTextures';
import { setTextureUploadScale, type TexturePair } from './textures';

export interface TexWorkerRequest {
  scale: number;
  /** Atlas-Pixel mit erzeugen */
  atlas: boolean;
}

export interface TexWorkerResult {
  ok: true;
  keys: LibraryTextureKey[];
  maps: ImageBitmap[];
  bumps: ImageBitmap[];
  atlas: { size: number; layers: number; map: Uint8Array; bump: Uint8Array } | null;
  /** Feinstruktur (nur bei voller Texturgröße, sonst null) */
  detail: Uint8Array | null;
  /** Pflaster und Nahstruktur des Bodens */
  ground: GroundData;
  ms: number;
}

type Src = CanvasImageSource & { width: number; height: number };

/**
 * Leinwand gespiegelt als ImageBitmap (entspricht `flipY` beim Hochladen einer Leinwand).
 *
 * `willReadFrequently` hält die Leinwand im Hauptspeicher: Liegt sie auf der Grafikkarte, gehört das Bild dem
 * Worker – in Chromium 147 und 151 war es nach `worker.terminate()` leer, bevor WebGL es hochgeladen hatte
 * (schwarze Runensteine, schwarze Türen und Glas; Chrome 159 und Firefox waren nicht betroffen).
 */
function flipped(src: Src): ImageBitmap {
  const c = new OffscreenCanvas(src.width, src.height);
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.translate(0, src.height);
  ctx.scale(1, -1);
  ctx.drawImage(src, 0, 0);
  return c.transferToImageBitmap();
}

const scope = self as unknown as DedicatedWorkerGlobalScope;

scope.onmessage = (e: MessageEvent<TexWorkerRequest>) => {
  try {
    const t0 = performance.now();
    setTextureUploadScale(e.data.scale);
    const pairs = new Map<LibraryTextureKey, TexturePair>();
    for (const k of LIBRARY_TEXTURE_KEYS) pairs.set(k, generateLibraryTexture(k));
    const img = (k: LibraryTextureKey, which: 'map' | 'bump') => pairs.get(k)![which].image as Src;
    const atlas = e.data.atlas ? extractAtlasData(ATLAS_TEXTURE_KEYS.map((k) => ({ map: img(k, 'map'), bump: img(k, 'bump') }))) : null;
    const detail = atlas && e.data.scale >= 1 ? detailData() : null;
    const ground = groundData(e.data.scale);
    const keys = [...LIBRARY_TEXTURE_KEYS];
    const maps = keys.map((k) => flipped(img(k, 'map')));
    const bumps = keys.map((k) => flipped(img(k, 'bump')));
    const res: TexWorkerResult = { ok: true, keys, maps, bumps, atlas, detail, ground, ms: Math.round(performance.now() - t0) };
    const transfer: Transferable[] = [...maps, ...bumps];
    if (atlas) transfer.push(atlas.map.buffer, atlas.bump.buffer);
    if (detail) transfer.push(detail.buffer);
    transfer.push(ground.plaza.map.buffer, ground.plaza.surf.buffer);
    if (ground.detail) transfer.push(ground.detail.data.buffer);
    scope.postMessage(res, transfer);
  } catch (err) {
    scope.postMessage({ ok: false, error: String((err as Error)?.message ?? err) });
  }
};
