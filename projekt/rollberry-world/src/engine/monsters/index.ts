import type { MonsterModelKind } from '../../data/types';
import { goblinSetup } from './goblin';
import { HumanoidCreature } from './humanoid';
import { Quadruped } from './quadruped';
import { skeletonSetup } from './skeleton';
import { Spider } from './spider';
import type { CreatureModel } from './types';

export type { CreatureAction, CreatureModel, CreatureStatus, CreatureUpdateInput, CreatureStats } from './types';
export { cachedGeometryCount } from './rig';
export { creatureDetailTier, CREATURE_FAR_DISTANCE, type DetailTier } from './detail';

/**
 * Kreaturenmodell erzeugen (docs/SPEC_WELT.md).
 * seed variiert Tönung, Größe und kleine Details zwischen Exemplaren derselben Art.
 */
export function createCreatureModel(kind: MonsterModelKind, opts: { seed?: number; shadowProxy?: boolean } = {}): CreatureModel {
  const m = buildModel(kind, opts.seed ?? 0.37);
  // Schatten-Stellvertreter (Spielwelt): ein Schatten-Drawcall statt einem je Materialgruppe
  if (opts.shadowProxy) m.useShadowProxy?.();
  return m;
}

function buildModel(kind: MonsterModelKind, seed: number): CreatureModel {
  switch (kind) {
    case 'wolf':
    case 'dire_wolf':
    case 'worg':
    case 'rat':
      return new Quadruped(kind, seed);
    case 'spider':
    case 'spider_small':
      return new Spider(kind, seed);
    case 'goblin':
    case 'goblin_archer':
    case 'goblin_boss':
      return new HumanoidCreature(goblinSetup(kind, seed));
    case 'skeleton':
    case 'skeleton_archer':
    case 'skeleton_captain':
      return new HumanoidCreature(skeletonSetup(kind, seed));
  }
}
