import type { AreaDef, RegionDef } from '../types';
import { EICHENFURT, OFFSTAGE_AREA } from './eichenfurt';

/**
 * Registrierte Regionen. Neue Regionen hier eintragen – IDs müssen weltweit eindeutig sein.
 * Spielstände referenzieren Bereiche, Truhen, Aufsammelobjekte etc. ausschließlich über IDs,
 * daher bleiben bestehende Spielstände beim Hinzufügen neuer Regionen gültig.
 */
export const REGIONS: RegionDef[] = [EICHENFURT];

export const START_REGION = EICHENFURT;
export { OFFSTAGE_AREA };

export function findArea(areaId: string): { region: RegionDef; area: AreaDef } | null {
  for (const r of REGIONS) {
    const a = r.areas.find((x) => x.id === areaId);
    if (a) return { region: r, area: a };
  }
  return null;
}

export function regionOfArea(areaId: string): RegionDef | null {
  return findArea(areaId)?.region ?? null;
}
