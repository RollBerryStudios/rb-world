import type * as THREE from 'three';
import type { MonsterModelKind } from '../../data/types';
import type { DetailTier } from './detail';
import { goblinSetup } from './goblin';
import { quadrupedGeometry } from './quadruped';
import { skeletonSetup } from './skeleton';
import { spiderGeometry } from './spider';

/**
 * Nur die Geometrie einer Art in einer Detailstufe bauen (ohne Materialien, Skelett-Objekte oder Szene) –
 * für Tests und die Budgetprüfung der Testbühne. Der Aufrufer gibt sie mit `dispose()` frei.
 */
export function creatureGeometry(kind: MonsterModelKind, tier: DetailTier, seed = 0.37): THREE.BufferGeometry {
  switch (kind) {
    case 'wolf':
    case 'dire_wolf':
    case 'worg':
    case 'rat':
      return quadrupedGeometry(kind, tier);
    case 'spider':
    case 'spider_small':
      return spiderGeometry(kind, tier);
    case 'goblin':
    case 'goblin_archer':
    case 'goblin_boss':
      return goblinSetup(kind, seed).build(tier).geo;
    case 'skeleton':
    case 'skeleton_archer':
    case 'skeleton_captain':
      return skeletonSetup(kind, seed).build(tier).geo;
  }
}
