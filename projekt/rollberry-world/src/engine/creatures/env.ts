import type { NoticeContext } from '../../rules/groups';
import type { GameState } from '../../systems/state';
import type { CollisionWorld } from '../../world/collision';
import { noticeRadius } from './rules';
import type { SimEnv } from './sim';

/**
 * Umgebung des Verhaltensautomaten aus einem Bereich (Kollision, Boden, Wegsuche, Dungeonraster) – ohne three.js,
 * damit sie mit echten Bereichsdaten testbar ist (tests/creatures_world.test.ts).
 */

/** Bereich aus Sicht der Kreaturen (AreaRuntime aus src/engine/world.ts passt strukturell) */
export interface CreatureAreaLike {
  readonly id?: string;
  readonly kind?: 'exterior' | 'interior';
  readonly collision: CollisionWorld;
  groundAt(x: number, z: number): number;
  /** Wegsuche (Dungeon/Innenraum bevorzugt, außen bei Festfahren) – Punkte ohne Start, letzter = Ziel */
  findPath?(from: { x: number; z: number }, to: { x: number; z: number }, radius: number): readonly { x: number; z: number }[] | null;
  readonly dungeon?: { walkableAt(x: number, z: number): boolean };
  /** Zusätzliche Begehbarkeit (außen: kein tiefes Wasser, innerhalb des Spielfelds) */
  walkable?(x: number, z: number, radius: number): boolean;
}

export interface SimEnvOptions {
  getState(): GameState | null;
  /** Bemerk-Kontext des aktuellen Bildes (Schleichen, Licht, Schatten …) */
  context(): NoticeContext;
  random(): number;
}

export function createSimEnv(area: CreatureAreaLike, o: SimEnvOptions): SimEnv {
  const col = area.collision;
  const ground = (x: number, z: number) => area.groundAt(x, z);
  const walkable = (x: number, z: number, r: number): boolean => {
    if (!Number.isFinite(x) || !Number.isFinite(z)) return false;
    if (area.dungeon && !area.dungeon.walkableAt(x, z)) return false;
    if (area.walkable && !area.walkable(x, z, r)) return false;
    return !col.circleOverlaps(x, z, r * 0.85, { footY: ground(x, z) });
  };
  const findPath = area.findPath;
  return {
    noticeRadius: (def, groupRadius) => {
      const s = o.getState();
      return s ? noticeRadius(s, def, groupRadius, o.context()) : def.noticeRadius;
    },
    lineOfSight: (ax, az, bx, bz) => {
      const ay = ground(ax, az) + 1.05;
      const by = ground(bx, bz) + 1.25;
      const dx = bx - ax, dy = by - ay, dz = bz - az;
      const len = Math.hypot(dx, dy, dz);
      if (len < 0.6) return true;
      const t = col.raycast([ax, ay, az], [dx, dy, dz], len);
      return !(t < len - 0.4);
    },
    slide: (fx, fz, tx, tz, r) => {
      const res = col.resolveCircle(tx, tz, r, { fromX: fx, fromZ: fz, footY: ground(tx, tz) });
      return { x: res.x, z: res.z };
    },
    findPath: findPath
      ? (fx, fz, tx, tz, r) => {
          const p = findPath.call(area, { x: fx, z: fz }, { x: tx, z: tz }, r);
          return p ? p.map((v) => ({ x: v.x, z: v.z })) : null;
        }
      : undefined,
    preferPaths: area.kind === 'interior' || !!area.dungeon,
    walkable,
    random: () => o.random(),
  };
}
