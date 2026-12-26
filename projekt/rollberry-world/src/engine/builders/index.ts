import type { RegionDef } from '../../data/types';
import type { Heightfield } from '../../world/heightfield';
import type { BuiltArea } from '../types';
import { buildBackdrop } from './backdrop';
import { buildAdventureProps } from './adventure';
import { buildDecks } from './bridge';
import { buildBuildings, buildBuildingsSteps } from './buildings';
import { buildDungeonArea } from './dungeon';
import { buildInteriorArea } from './interior';
import { createMaterialLibrary, type MaterialLibrary } from './materials';
import { buildOutdoorProps } from './props';
import { buildRuin } from './ruin';
import { createBuildContext, finalizeBuildContext } from './sink';
import { buildWorldObjects } from './worldObjects';

export { createMaterialLibrary, type MaterialLibrary } from './materials';
export { createItemModel, updateItemMaterials } from './itemModel';

/**
 * Alles Menschengemachte des Außenbereichs einer Region (Gebäude, Brücken, Ruine, Requisiten, Weltobjekte).
 * `cell`: Zellgröße (m) der Detailstufen; fein (16 m) bei Mehrfach-Zeichnen, sonst gröber (siehe `World`).
 */
export function buildSettlement(region: RegionDef, hf: Heightfield, mats: MaterialLibrary, exteriorAreaId: string, cell = 16): BuiltArea {
  const ctx = createBuildContext(mats, hf);
  ctx.groundAt = (x, z) => hf.walkHeightAt(x, z);
  buildBuildings(region, ctx);
  buildDecks(region, ctx);
  buildRuin(region, ctx);
  buildBackdrop(region, ctx);
  buildAdventureProps(region, ctx);
  buildOutdoorProps(region, ctx);
  buildWorldObjects(region, exteriorAreaId, ctx);
  return finalizeBuildContext(ctx, cell);
}

/**
 * Wie `buildSettlement`, aber in Zeitscheiben: Nach höchstens `sliceMs` Arbeit gibt `yieldTo` den Hauptthread frei
 * (Ladeanzeige zeichnen, Eingaben, Hintergrund-Worker). `progress` meldet den Anteil (0 … 1). Gängige Praxis für
 * Ladebildschirme: die Seite bleibt bedienbar, der Fortschritt sichtbar.
 */
export async function buildSettlementSliced(
  region: RegionDef,
  hf: Heightfield,
  mats: MaterialLibrary,
  exteriorAreaId: string,
  cell: number,
  yieldTo: () => Promise<void>,
  progress?: (f: number) => void,
  sliceMs = 200,
): Promise<BuiltArea> {
  const ctx = createBuildContext(mats, hf);
  ctx.groundAt = (x, z) => hf.walkHeightAt(x, z);
  let t = performance.now();
  const slice = async (f: number) => {
    if (performance.now() - t < sliceMs) return;
    progress?.(f);
    await yieldTo();
    t = performance.now();
  };
  // Gebäude ≈ 60 % der Arbeit, der Rest je ein Schritt
  for (const f of buildBuildingsSteps(region, ctx)) await slice(0.6 * f);
  const rest: ((r: RegionDef, c: typeof ctx) => void)[] = [buildDecks, buildRuin, buildBackdrop, buildAdventureProps, buildOutdoorProps];
  for (let i = 0; i < rest.length; i++) {
    rest[i](region, ctx);
    await slice(0.6 + (0.3 * (i + 1)) / rest.length);
  }
  buildWorldObjects(region, exteriorAreaId, ctx);
  await slice(0.92);
  return finalizeBuildContext(ctx, cell);
}

/** Innenraum: Rechteckraum (interior.ts) oder Dungeon aus ASCII-Karte (dungeon.ts); `cell` wie bei buildSettlement */
export function buildInterior(region: RegionDef, areaId: string, mats: MaterialLibrary, cell = 16, quality: 'low' | 'medium' | 'high' | 'ultra' = 'high'): BuiltArea {
  const def = region.areas.find((a) => a.id === areaId)?.interior;
  if (def?.dungeon) return buildDungeonArea(region, areaId, mats, cell);
  return buildInteriorArea(region, areaId, mats, cell, quality);
}

export { createMaterialLibrary as getMaterials };
