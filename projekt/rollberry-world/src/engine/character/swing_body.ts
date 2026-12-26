import * as THREE from 'three';
import { makeCtx, sectionAt, skirtSection, type BodyBuildCtx } from './body';
import { bootShaftR } from './body_feet';
import type { Outfit } from './outfit';
import type { BodySpec } from './proportions';
import { B } from './rig';
import type { SwingBody, SwingLimb } from './swing';

/** Bekleideten Körper als Hindernis für Umhang und Haar vereinfachen (Rumpfquerschnitte, Schädel, Arme, Beine) */
export function swingBody(bs: BodySpec, outfit: Outfit): SwingBody {
  const c: BodyBuildCtx = makeCtx(bs, outfit);
  const { g, legs, st } = c, s = bs.s, sk = g.skirt;
  const lo = sk ? Math.min(sk.hem, bs.crotchY) : bs.crotchY + 0.002 * s, hi = bs.shoulderY + 0.055 * s, N = 18;
  const rx = new Float64Array(N), zf = new Float64Array(N), zb = new Float64Array(N);
  for (let i = 0; i < N; i++) {
    const y = lo + ((hi - lo) * i) / (N - 1), sec = sectionAt(st, Math.max(y, bs.crotchY + 0.002 * s));
    const off = (y > g.hemY ? g.off : legs.off) + 0.004 * s;
    rx[i] = sec.rx + off;
    zf[i] = sec.zf + sec.bust * 0.85 + off;
    zb[i] = sec.zb + off;
    if (sk && y < sk.top) {
      const k = skirtSection(c, y);
      rx[i] = Math.max(rx[i], k.rx);
      zf[i] = Math.max(zf[i], k.zf);
      zb[i] = Math.max(zb[i], k.zb);
    }
  }
  const so = g.sleeveOff + 0.004 * s, lo2 = legs.off + (sk ? g.off + 0.022 * s : 0), limbs: SwingLimb[] = [], tail: SwingLimb[] = [];
  // Ein langer Rock geht mit den Beinen mit und steht weiter ab als sie
  const wide = (y: number, r: number): number => (sk && y > sk.hem - 0.02 * s && y < sk.top ? Math.max(r, skirtSection(c, Math.max(y, sk.hem)).zb * 0.82) : r);
  const kneeY = bs.bones[B.L_SHIN].y;
  for (const L of [true, false]) {
    limbs.push(
      { a: L ? B.L_UARM : B.R_UARM, b: L ? B.L_FARM : B.R_FARM, ra: bs.rUArm * 1.1 + so, rb: bs.rElbow * 1.1 + so },
      { a: L ? B.L_FARM : B.R_FARM, b: L ? B.L_HAND : B.R_HAND, ra: bs.rElbow * 1.1 + so, rb: bs.rWrist * 1.3 + so + (g.wideSleeve ? 0.04 * s : 0) },
      { a: L ? B.L_THIGH : B.R_THIGH, b: L ? B.L_SHIN : B.R_SHIN, ra: bs.rThigh + lo2, rb: wide(kneeY, bs.rKnee * 1.1 + lo2) },
      { a: L ? B.L_SHIN : B.R_SHIN, b: L ? B.L_FOOT : B.R_FOOT, ra: wide(kneeY, bs.rCalf * 1.12 + lo2), rb: wide(bs.ankleY + 0.06 * s, Math.max(bs.rAnkle * 1.3, bootShaftR(bs, legs.off, bs.ankleY))) },
    );
  }
  if (bs.race.features.tail) {
    // beim Drachenblütigen samt Rückenstacheln
    const r = (bs.race.id === 'dragonborn' ? 0.086 : 0.028) * s;
    tail.push({ a: B.TAIL1, b: B.TAIL2, ra: r, rb: r * 0.8 }, { a: B.TAIL2, b: B.TAIL3, ra: r * 0.8, rb: r * 0.5 });
  }
  const h = bs.head;
  return { y0: lo, dy: (hi - lo) / (N - 1), rx, zf, zb, waist: bs.waistY, head: { c: new THREE.Vector3().copy(h.c), hw: h.hw, hh: h.hh, hd: h.hd }, limbs, tail, tent: 0.23 * s };
}
