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
  ms: number;
}

type Src = CanvasImageSource & { width: number; height: number };

/** Leinwand gespiegelt als ImageBitmap (entspricht `flipY` beim Hochladen einer Leinwand) */
function flipped(src: Src): ImageBitmap {
  const c = new OffscreenCanvas(src.width, src.height);
  const ctx = c.getContext('2d')!;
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
    const keys = [...LIBRARY_TEXTURE_KEYS];
    const maps = keys.map((k) => flipped(img(k, 'map')));
    const bumps = keys.map((k) => flipped(img(k, 'bump')));
    const res: TexWorkerResult = { ok: true, keys, maps, bumps, atlas, ms: Math.round(performance.now() - t0) };
    const transfer: Transferable[] = [...maps, ...bumps];
    if (atlas) transfer.push(atlas.map.buffer, atlas.bump.buffer);
    scope.postMessage(res, transfer);
  } catch (err) {
    scope.postMessage({ ok: false, error: String((err as Error)?.message ?? err) });
  }
};
