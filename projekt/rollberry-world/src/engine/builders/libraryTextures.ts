import { rockTextures } from './b2_tex';
import * as T from './textures';

/**
 * Bautexturen der Materialbibliothek (Reihenfolge = Ebenen des Bau-Atlas, siehe atlas.ts). Gemeinsam genutzt vom
 * Hauptthread (Rückfall) und vom Textur-Worker (texWorker.ts), damit beide dieselben Texturen in derselben
 * Reihenfolge erzeugen.
 */
export const LIBRARY_TEXTURE_KEYS = ['plaster', 'stone', 'ashlar', 'tiles', 'slate', 'thatch', 'planks', 'grain', 'cobble', 'flag', 'metal', 'fabric', 'glass', 'rock'] as const;
export type LibraryTextureKey = (typeof LIBRARY_TEXTURE_KEYS)[number];

/** Schlüssel, die in den Bau-Atlas gehören (Fensterglas leuchtet und bleibt eigenes Material) */
export const ATLAS_TEXTURE_KEYS: readonly LibraryTextureKey[] = LIBRARY_TEXTURE_KEYS.filter((k) => k !== 'glass');

export function generateLibraryTexture(key: LibraryTextureKey): T.TexturePair {
  switch (key) {
    case 'plaster':
      return T.plasterTexture();
    case 'stone':
      return T.stoneWallTexture();
    case 'ashlar':
      return T.ashlarTexture();
    case 'tiles':
      return T.roofTileTexture();
    case 'slate':
      return T.slateTexture();
    case 'thatch':
      return T.thatchTexture();
    case 'planks':
      return T.planksTexture();
    case 'grain':
      return T.grainTexture();
    case 'cobble':
      return T.cobbleTexture();
    case 'flag':
      return T.flagstoneTexture();
    case 'metal':
      return T.metalTexture();
    case 'fabric':
      return T.fabricTexture();
    case 'glass':
      return T.windowGlassTexture();
    case 'rock':
      return rockTextures();
  }
}
