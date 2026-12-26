import { skinShape, type SkinData } from '../animals/implicit';
import { SURF, mix, rgb, scaleRGB, v3, type MeshBuilder, type RGB } from '../character/meshBuilder';
import type { BodySpec } from '../character/proportions';
import { B, HAND_BONES } from '../character/rig';
import type { DetailTier } from './detail';
import { LimbSet, addSkin, type P4 } from './sculpt';

/**
 * Goblinhand (Version 3.1): knochige, lange Finger mit dicken Gelenken und Krallen, in einem Stück mit der Handfläche.
 * Handraum wie character/hands.ts: Ursprung Handgelenk, x in die Handfläche, −y zu den Fingerspitzen, z zum Daumen;
 * die Finger hängen an denselben Knochen und greifen deshalb wie bisher.
 */
const cache = new Map<string, SkinData>();

/** Fingermaße der Goblins (hand.digits: Knochen und Griffe richten sich danach) */
export const GOBLIN_FINGERS = [
  { z: 0.36, r: 1.02, len: 0.5, fan: 0.1, up: 0 },
  { z: 0.12, r: 1.06, len: 0.56, fan: 0.02, up: 0 },
  { z: -0.13, r: 1, len: 0.51, fan: -0.05, up: 0 },
  { z: -0.37, r: 0.9, len: 0.42, fan: -0.13, up: 0 },
] as const;

function geometryOf(bs: BodySpec): { fingers: P4[][]; thumb: P4[] } {
  const { hl, hw, mcp, pip, fr, thumb } = bs.hand;
  const r0 = fr * 1.12;
  const fingers = GOBLIN_FINGERS.map((f) => {
    const r = r0 * f.r;
    const z = (y: number): number => f.z * hw + f.fan * Math.max(0, -mcp - y);
    const yT = -mcp - hl * f.len, yD = -pip - (hl * f.len - (pip - mcp)) * 0.52;
    const at = (y: number, x: number, k: number): P4 => [x, y, z(y), r * k];
    return [at(-mcp + 0.04 * hl, 0, 1.05), at(-mcp, -0.18 * r, 1.22), at(-mcp - (pip - mcp) * 0.5, 0, 0.86), at(-pip, -0.14 * r, 1.14), at((-pip + yD) / 2, 0.12 * r, 0.8), at(yD, 0.2 * r, 0.98), at(yT + r * 0.8, 0.7 * r, 0.74)];
  });
  const rt = r0 * 1.12, tl = hl * 0.5;
  const d = v3(0.16, -0.9, 0.36).normalize();
  const T = (u: number, k: number, x = 0): P4 => [thumb[0] + d.x * tl * u + x, thumb[1] + d.y * tl * u, thumb[2] + d.z * tl * u, rt * k];
  return { fingers, thumb: [T(-0.05, 1.25), T(0.28, 1.22), T(0.45, 0.94), T(0.62, 1.16), T(0.92, 0.76, 0.1 * rt)] };
}

function handSkin(bs: BodySpec, tier: DetailTier): SkinData {
  const { hl, hw, th, mcp } = bs.hand;
  const key = [hl, hw, th, bs.rWrist, tier].map((q) => q.toFixed(4)).join('|');
  let d = cache.get(key);
  if (d) return d;
  const L = new LimbSet(1);
  const { fingers, thumb } = geometryOf(bs);
  const HB = B.L_HAND;
  const rw = bs.rWrist * 0.98;
  // Handgelenk, Handteller (flach: mehrere Stränge nebeneinander), Ballen
  L.chain([[0, 0.012 * bs.s, 0, rw], [0, -0.1 * hl, 0, rw * 0.96]], HB, 'palm', { k: 0.2 * hw });
  for (const f of GOBLIN_FINGERS) L.chain([[0, -0.08 * hl, f.z * hw * 0.5, th * 0.86], [-0.1 * th, -mcp + 0.02 * hl, f.z * hw * 0.92, th * 0.9]], HB, 'palm', { k: 0.12 * hw });
  L.chain([[th * 0.55, -0.16 * hl, 0.22 * hw, th * 0.8], [th * 0.5, -0.32 * hl, 0.3 * hw, th * 0.7]], HB, 'palm', { k: 0.12 * hw });
  L.chain([[th * 0.45, -0.18 * hl, -0.24 * hw, th * 0.62], [th * 0.35, -0.36 * hl, -0.32 * hw, th * 0.55]], HB, 'palm', { k: 0.12 * hw });
  fingers.forEach((p, i) => {
    const f = B.L_FING + i * 3;
    L.chain(p, [HB, f, f, f + 1, f + 1, f + 2], 'finger', { k: 0.045 * hw });
  });
  L.chain(thumb, [B.L_THUMB, B.L_THUMB, B.L_THUMB, B.L_THUMB2], 'finger', { k: 0.07 * hw });
  d = skinShape(L.shape(), (tier === 2 ? 0.088 : 0.15) * hw, 0.035 * hw);
  cache.set(key, d);
  return d;
}

export function buildGoblinHands(mb: MeshBuilder, bs: BodySpec, tier: DetailTier): void {
  const d = handSkin(bs, tier);
  const { fingers, thumb } = geometryOf(bs);
  const palm = mix(bs.skin, rgb('#a8764c'), 0.4), knob = mix(scaleRGB(bs.skin, 0.7), rgb('#5a4a2a'), 0.3);
  const prev = mb.surface;
  for (const side of [1, -1]) {
    const W = bs.bones[side > 0 ? B.L_HAND : B.R_HAND];
    const o = v3(W.x, W.y, W.z + bs.hand.z0);
    const bone = (b: number): number => (side > 0 ? b : b === B.L_HAND ? B.R_HAND : b >= B.L_FING && b < B.L_FING + HAND_BONES ? b + HAND_BONES : b);
    addSkin(mb, d, {
      group: 0,
      surface: () => SURF.skin,
      // Handraum: +x zeigt in die Handfläche, also bei der linken Hand nach −X
      place: { o, mirror: side > 0, bone },
      uv: (p) => [p.z / 0.05, p.y / 0.05],
      color: (p, out: RGB) => {
        let c = mix(bs.skin, palm, 0.8 * Math.max(0, Math.min(1, p.nx * 1.4)));
        // Gelenke und Fingerspitzen dunkler
        const y = -p.y / bs.hand.hl;
        const j = Math.exp(-Math.pow((y - bs.hand.pip / bs.hand.hl) / 0.035, 2)) + Math.exp(-Math.pow((y - bs.hand.mcp / bs.hand.hl) / 0.04, 2)) + Math.max(0, (y - 0.82) * 3);
        if ((p.mats.get('finger') ?? 0) > 0.4) c = mix(c, knob, Math.min(0.7, 0.55 * j) * (p.nx < 0.3 ? 1 : 0.4));
        out[0] = c[0];
        out[1] = c[1];
        out[2] = c[2];
      },
    });
    mb.surface = SURF.horn;
    const P = (x: number, y: number, z: number): THREE_V => v3(o.x - side * x, o.y + y, o.z + z);
    const cols = [rgb('#6b5a3a'), rgb('#3a2e20'), rgb('#1a1410')];
    const claw = (q: P4, prevP: P4, b: number): void => {
      const [x, y, z, r] = q;
      const dir = v3(x - prevP[0], y - prevP[1], z - prevP[2]).normalize();
      const at = (u: number, back: number): THREE_V => P(x + dir.x * r * u - back * r, y + dir.y * r * u, z + dir.z * r * u);
      mb.sweep([at(-0.2, 0.42), at(0.95, 0.35), at(2.3, -0.25)], [[r * 0.62, r * 0.5], [r * 0.52, r * 0.42], [r * 0.05, r * 0.05]], tier === 2 ? 6 : 4, { cols, skin: { b0: bone(b), b1: 0, w1: 0, b2: 0, w2: 0, b3: 0, w3: 0 }, capStart: true, up: v3(0, 0, 1) });
    };
    fingers.forEach((f, i) => claw(f[f.length - 1], f[f.length - 2], B.L_FING3 + i * 3));
    claw(thumb[thumb.length - 1], thumb[thumb.length - 2], B.L_THUMB2);
  }
  mb.surface = prev;
}

type THREE_V = ReturnType<typeof v3>;
