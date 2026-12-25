import type { EquipmentMap, ItemDef } from '../../data/types';
import { ITEM_MAP } from '../../data/items';
import { rgb, type RGB } from './meshBuilder';

export interface VisualPart {
  id: string;
  kind: string;
  c1: RGB;
  c2: RGB;
  c3: RGB;
  length: number;
}

export interface Outfit {
  body: VisualPart | null;
  legs: VisualPart | null;
  feet: VisualPart | null;
  head: VisualPart | null;
  cloak: VisualPart | null;
  main: VisualPart | null;
  off: VisualPart | null;
  amulet: VisualPart | null;
}

function part(item: ItemDef | undefined): VisualPart | null {
  if (!item || !item.visual) return null;
  const v = item.visual;
  const c1 = rgb(v.color);
  return {
    id: item.id,
    kind: v.kind,
    c1,
    c2: v.color2 ? rgb(v.color2) : [c1[0] * 0.7, c1[1] * 0.7, c1[2] * 0.7],
    c3: v.color3 ? rgb(v.color3) : [c1[0] * 0.5, c1[1] * 0.5, c1[2] * 0.5],
    length: v.length ?? 1,
  };
}

export function resolveOutfit(eq: EquipmentMap): Outfit {
  const get = (slot: keyof EquipmentMap) => {
    const id = eq[slot];
    if (!id) return null;
    const it = ITEM_MAP[id];
    if (!it || it.slot !== slot) return null;
    return part(it);
  };
  return {
    body: get('body'),
    legs: get('legs'),
    feet: get('feet'),
    head: get('head'),
    cloak: get('cloak'),
    main: get('mainHand'),
    off: get('offHand'),
    amulet: get('amulet'),
  };
}
