import type { BuildingDef, Vec2 } from '../types';

/** Lokale Gebäudekoordinaten (x entlang Breite, z entlang Tiefe; +z = Vorderseite) in Weltkoordinaten */
export function buildingLocalToWorld(b: BuildingDef, lx: number, lz: number): Vec2 {
  const c = Math.cos(b.rot);
  const s = Math.sin(b.rot);
  // Drehung um Y: lokale +Z → Welt (sin r, cos r); lokale +X → Welt (cos r, −sin r)
  return [b.pos[0] + lx * c + lz * s, b.pos[1] - lx * s + lz * c];
}

/** Punkt vor der Tür (dist Meter vor der Fassade) */
export function doorPoint(b: BuildingDef, dist: number): Vec2 {
  return buildingLocalToWorld(b, b.door.offset, b.size[1] / 2 + dist);
}

/** Blickrichtung (yaw) aus dem Gebäude heraus */
export function doorOutwardYaw(b: BuildingDef): number {
  return b.rot;
}

export function yawOf(from: Vec2, to: Vec2): number {
  return Math.atan2(to[0] - from[0], to[1] - from[1]);
}
