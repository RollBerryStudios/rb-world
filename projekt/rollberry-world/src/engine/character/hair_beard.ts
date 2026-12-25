import * as THREE from 'three';
import { SURF, bezier, bezier3, clamp, hash3, lerp, mix, rgb, scaleRGB, smoothstep, v3, type MeshBuilder, type RGB, type SkinW } from './meshBuilder';
import type { BodySpec } from './proportions';
import { B } from './rig';
import { sectionAt, torsoStations } from './body';
import { HeadShape, SKIN_HEAD, lod, setRGB } from './head_shape';
import { metalRing, plait, tailBundle } from './hair';

/**
 * Bärte: Bartfläche auf Kiefer und Kinn (mit Rillen und aufgelegten Strähnen), Schnurrbart aus Büscheln,
 * hängende Bärte aus Strähnenbändern, die auf der Brust aufliegen, Zöpfe mit Bartringen (Zwerge).
 */

export function buildBeard(mb: MeshBuilder, bs: BodySpec, hs: HeadShape, style: string): void {
  const prevSurf = mb.surface;
  mb.surface = SURF.hair;
  beardInner(mb, bs, hs, style);
  mb.surface = prevSurf;
}

function beardInner(mb: MeshBuilder, bs: BodySpec, hs: HeadShape, style: string): void {
  const k = hs.k;
  const det = mb.detail;
  const fine = det === 2;
  const mouthPh = hs.mouthPh;
  const hair = bs.hair;
  const hairDark = scaleRGB(hair, 0.74);
  const hairLight = mix(hair, [1, 0.96, 0.9], 0.12);
  const isDwarf = bs.race.id === 'dwarf';
  const bl = isDwarf ? bs.opt('beardLength', 1.1) : 1;
  const rings = isDwarf ? bs.optS('beardRings', 'iron') : 'none';
  const ringCol = rgb(rings === 'gold' ? '#d8b04a' : '#8a8e96');
  const hasPatch = style === 'short' || style === 'full' || style === 'long' || style === 'braided' || style === 'forked';
  /** Bindung auf der Gesichtshaut (fein: folgt Kiefer und Mundwinkeln) */
  const bind = (th: number, ph: number): SkinW => (fine ? hs.skinAtAngles(th, ph) : SKIN_HEAD);
  /** Kiefer → Brust für hängende Teile */
  const jawW0 = fine ? hs.jawWeight(0, 2.55) : 0;
  const hang = (t: number): SkinW => {
    const wc = clamp(t * 0.5, 0, 0.5);
    const wj = jawW0 * (1 - smoothstep(0, 0.5, t)) * (1 - wc);
    return { b0: B.HEAD, b1: B.CHEST, w1: wc, b2: B.JAW, w2: wj, b3: 0, w3: 0 };
  };
  // Brustvorderseite (Bart darf nicht in den Körper)
  const st = torsoStations(bs);
  const chestFront = (y: number) => sectionAt(st, y).zf + 0.028 * bs.s;
  const keepOut = (p: THREE.Vector3) => {
    if (p.y < bs.shoulderY + 0.06 * bs.s) {
      const zf = chestFront(p.y);
      const w = smoothstep(bs.shoulderY + 0.06 * bs.s, bs.shoulderY - 0.02 * bs.s, p.y);
      if (p.z < zf) p.z = lerp(p.z, zf, w);
    }
    return p;
  };

  // ── Bartfläche
  const thick = (style === 'short' ? 0.007 : 0.016) * k * (isDwarf ? 1.2 : 1);
  const thW = 1.75;
  const patchAng = (u: number, t: number) => {
    const au = Math.abs(u);
    const top = lerp(mouthPh + 0.17, 1.62, smoothstep(0.12, 0.7, au));
    const bot = 2.75 - au * 0.25;
    return { th: u * thW, ph: lerp(top, bot, t) };
  };
  const patchOff = (u: number, t: number) => {
    const au = Math.abs(u);
    const chinW = Math.exp(-u * u * 3);
    return 0.0014 * k + thick * smoothstep(0, 0.35, t) * (0.55 + 0.6 * chinW) * (1 - 0.35 * smoothstep(0.75, 1, au));
  };
  const patchPoint = (u: number, t: number, extra: number, out: THREE.Vector3) => {
    const a = patchAng(u, t);
    const chinW = Math.exp(-u * u * 3);
    hs.surf(a.th, a.ph, patchOff(u, t) + extra, out);
    out.y -= t * t * thick * 1.2 * chinW;
    return out;
  };
  if (hasPatch) {
    const rows = lod(mb, 4, 7, 9);
    const cols = lod(mb, 7, 15, 23);
    mb.grid(
      rows,
      cols,
      false,
      (i, j, out) => {
        const t = i / (rows - 1);
        const u = (j / (cols - 1)) * 2 - 1;
        // fein: abwechselnd erhabene/vertiefte Spalten (Strähnen in Wuchsrichtung), Unterkante ausgefranst
        const groove = fine ? (j % 2 ? 1 : -0.6) * thick * 0.16 * smoothstep(0.1, 0.45, t) : 0;
        const fray = fine && i === rows - 1 ? (j % 2 ? 0.06 : -0.02) * (1 - Math.abs(u) * 0.5) : 0;
        patchPoint(u, Math.min(1.06, t + fray), groove, out);
      },
      {
        color: (i, j, _x, y, _z, out) => {
          let c = mix(hair, hairDark, smoothstep(hs.c.y - hs.hh * 0.4, hs.c.y - hs.hh, y));
          if (fine) c = j % 2 ? mix(c, hairLight, 0.18 * smoothstep(0.1, 0.5, i / (rows - 1))) : scaleRGB(c, 0.86);
          setRGB(out, c);
        },
        skin: (i, j) => {
          const a = patchAng((j / (cols - 1)) * 2 - 1, i / (rows - 1));
          return bind(a.th, a.ph);
        },
        jitter: fine ? 0.04 : 0.07,
      },
    );
  }

  // ── Schnurrbart
  {
    const mthick = (style === 'mustache' ? 1.25 : 1) * k * (isDwarf ? 1.2 : 1);
    const droop = style === 'mustache' || style === 'goatee' ? 0.14 : 0.1;
    const gnomeCurl = style === 'mustache' && bs.race.id === 'gnome';
    for (const side of [1, -1]) {
      const a = hs.surf(side * 0.03, mouthPh - 0.15, 0.006 * k, new THREE.Vector3());
      const b = hs.surf(side * 0.2, mouthPh - 0.1, 0.008 * k * mthick, new THREE.Vector3());
      const c = hs.surf(side * 0.36, mouthPh + droop, 0.006 * k, new THREE.Vector3());
      if (gnomeCurl) c.add(v3(side * 0.012 * k, 0.008 * k, 0));
      const skinOf = (p: number) => (fine ? hs.skinAtAngles(side * lerp(0.03, 0.36, p), mouthPh - 0.12 + p * 0.2) : SKIN_HEAD);
      if (!fine) {
        const n = det === 0 ? 1 : 5;
        const pts = bezier(a, b, c, n);
        mb.sweep(
          pts,
          pts.map((_, q) => {
            const t = q / n;
            return [0.009 * mthick * (1 - t * 0.55) + 0.001 * k, 0.0055 * mthick * (1 - t * 0.5)] as [number, number];
          }),
          det === 0 ? 3 : 5,
          { color: hair, skin: SKIN_HEAD, jitter: 0.06, capStart: true, capEnd: true, up: v3(0, 1, 0) },
        );
        continue;
      }
      // fein: zwei Büschel je Seite, fächerförmig vom Nasensteg zu den Mundwinkeln
      const n = 5;
      for (let m = 0; m < 2; m++) {
        const o = (m - 0.5) * 0.6;
        const am = a.clone().add(v3(side * 0.003 * k * m, 0.002 * k * o, -0.0015 * k * Math.abs(o)));
        const bm = b.clone().add(v3(0, 0.003 * k * o, 0.001 * k * (1 - Math.abs(o))));
        const cm = c.clone().add(v3(side * 0.003 * k * o, -0.004 * k * Math.abs(o) + 0.003 * k * o, 0));
        const pts = gnomeCurl
          ? bezier3(am, bm, cm, cm.clone().add(v3(side * 0.006 * k, 0.012 * k, -0.002 * k)), n)
          : bezier(am, bm, cm, n);
        mb.sweep(
          pts,
          pts.map((_, q) => {
            const t = q / n;
            return [0.0055 * mthick * (1 - t * 0.55) + 0.0006 * k, 0.0075 * mthick * (1 - t * 0.6) * (1 - Math.abs(o) * 0.3) + 0.0006 * k] as [number, number];
          }),
          4,
          {
            cols: pts.map((_, q) => scaleRGB(mix(mix(hairDark, hair, smoothstep(0, 0.25, q / n)), hairLight, 0.25 * Math.sin((q / n) * Math.PI)), 0.95 + 0.06 * m)),
            skins: pts.map((_, q) => skinOf(q / n)),
            capStart: true,
            capEnd: true,
            up: v3(0, 1, 0),
          },
        );
      }
    }
  }

  if (style === 'goatee') {
    const a = hs.surf(0, mouthPh + 0.16, 0.004 * k, new THREE.Vector3());
    const b = hs.surf(0, mouthPh + 0.42, 0.012 * k, new THREE.Vector3());
    const c = b.clone().add(v3(0, -0.04 * k, 0.012 * k));
    const sk = fine ? hs.skinAtAngles(0, mouthPh + 0.3) : SKIN_HEAD;
    if (fine) {
      const n = 7;
      const pts = bezier(a, b, c, n);
      tailBundle(mb, pts, (t) => (t < 0.2 ? 0.01 + t * 0.03 : 0.016 * (1 - (t - 0.2) / 0.8 * 0.85)) * k, 5, hair, hairDark, hairLight, () => sk, k, det);
    } else {
      mb.sweep(bezier(a, b, c, 4), [[0.01 * k, 0.006 * k], [0.016 * k, 0.012 * k], [0.014 * k, 0.012 * k], [0.008 * k, 0.007 * k], [0.001 * k, 0.001 * k]], det === 0 ? 4 : 6, {
        color: hair,
        skin: SKIN_HEAD,
        jitter: 0.07,
        up: v3(1, 0, 0),
        capStart: true,
      });
    }
  }

  // ── Hängender Bart
  const chin = hs.surf(0, 2.55, 0.012 * k, new THREE.Vector3());
  if (style === 'full' || style === 'long' || style === 'braided') {
    const len = (style === 'full' ? 0.07 : style === 'long' ? 0.17 : 0.13) * k * bl;
    const top = chin.clone().add(v3(0, 0.035 * k, -0.025 * k));
    const w = hs.hw * hs.jawW * (style === 'full' ? 0.95 : 0.9);
    const n = lod(mb, 3, 6, 7);
    const axis = bezier3(top, top.clone().add(v3(0, -len * 0.3, 0.03 * k)), top.clone().add(v3(0, -len * 0.75, 0.03 * k)), top.clone().add(v3(0, -len, 0.008 * k)), n).map(keepOut);
    const tt = (t: number) => (style === 'full' ? Math.pow(1 - t, 0.6) : 1 - t * 0.8);
    if (!fine) {
      mb.sweep(
        axis,
        axis.map((_, q) => {
          const t = q / n;
          return [w * tt(t) + 0.002 * k, 0.03 * k * (1 - t * 0.5)] as [number, number];
        }),
        det === 0 ? 5 : 8,
        { skins: axis.map((_, q) => hang(q / n)), color: (_i, j, _x, _y, _z, out) => setRGB(out, j % 2 ? hair : hairDark), jitter: 0.06, capEnd: true, up: v3(1, 0, 0) },
      );
    } else {
      // Vorder- und Rückseite als Flächen; Spalten abwechselnd erhaben (Strähnen), Spitzen ungleich lang
      const cols = 13;
      const at = (t: number, out: THREE.Vector3) => {
        const x = Math.min(n, Math.max(0, t * n));
        const i0 = Math.min(n - 1, Math.floor(x));
        return out.copy(axis[i0]).lerp(axis[i0 + 1], x - i0);
      };
      const lenOf = (j: number, s2: number) => (style === 'full' ? 1 : 1 - 0.18 * s2 * s2) * (0.9 + 0.1 * hash3(j, 3, 7)) + (j % 2 ? 0.03 : 0);
      for (const front of [true, false]) {
        mb.grid(
          n + 1,
          cols,
          false,
          (i, j, out) => {
            const s2 = (j / (cols - 1)) * 2 - 1;
            const t = (i / n) * (i === 0 ? 1 : lenOf(j, s2));
            at(Math.min(1, t), out);
            if (t > 1) out.y -= (t - 1) * len;
            const half = w * tt(Math.min(1, t)) + 0.002 * k;
            out.x += s2 * half * (1 - 0.12 * t);
            const bulge = 0.028 * k * (1 - Math.min(1, t) * 0.5) * Math.pow(Math.max(0, 1 - s2 * s2), 0.55);
            const rid = front ? (j % 2 ? 0.0028 : -0.0012) * k * smoothstep(0, 0.25, t) : 0;
            out.z += front ? bulge + rid : -bulge * 0.4;
            keepOut(out);
          },
          {
            skin: (i) => hang(i / n),
            color: (i, j, _x, _y, _z, out) => {
              const t = i / n;
              let c = front ? mix(mix(hairDark, hair, smoothstep(0, 0.3, t)), hairLight, 0.2 * Math.sin(t * Math.PI)) : hairDark;
              if (front) c = j % 2 ? c : scaleRGB(c, 0.85);
              setRGB(out, scaleRGB(c, 0.95 + 0.1 * hash3(j, 1, 6)));
            },
          },
        );
      }
    }
    if (style === 'braided') {
      for (const side of det === 0 ? [0] : [1, -1, 0]) {
        const a = axis[Math.round(n * 0.5)].clone().add(v3(side * w * 0.45, 0, 0.015 * k));
        const blen = (side === 0 ? 0.14 : 0.1) * k * bl;
        const bn = lod(mb, 3, 5, 8);
        const bp = bezier(a, a.clone().add(v3(side * 0.005 * k, -blen * 0.5, 0.012 * k)), a.clone().add(v3(side * 0.002 * k, -blen, 0.005 * k)), bn).map(keepOut);
        const rad = (t: number) => 0.011 * k * (1 - t * 0.45) * (side === 0 ? 1.15 : 1);
        if (fine) {
          plait(mb, bp, rad, hair, hairDark, hairLight, (t) => hang(0.6 + t * 0.5), v3(1, 0, 0), k, 2.2, 3);
          const end = bp[bn];
          const dir = end.clone().sub(bp[bn - 1]).normalize();
          tailBundle(mb, [end.clone(), end.clone().addScaledVector(dir, 0.012 * k), end.clone().addScaledVector(dir, 0.026 * k)], (t) => 0.008 * k * (1 - t * 0.6) + 0.001 * k, 1, hair, hairDark, hairLight, () => hang(1), k, 1);
        } else {
          mb.sweep(bp, bp.map((_, q) => { const r = rad(q / bn) * (0.8 + 0.3 * Math.abs(Math.sin(q * 1.5 * (8 / bn)))); return [r, r] as [number, number]; }), det === 0 ? 3 : 4, {
            skins: bp.map((_, q) => hang(0.6 + q / (bn * 2))),
            color: hair,
            jitter: 0.1,
            capEnd: true,
          });
        }
        if (rings !== 'none' && det > 0) {
          const ri = Math.round(bn * 0.62);
          const dir = bp[Math.min(bn, ri + 1)].clone().sub(bp[ri]).normalize();
          metalRing(mb, bp[ri], dir, rad(0.62) * 1.25, 0.011 * k, ringCol, hang(0.9), det);
        }
      }
    } else if (rings !== 'none' && det > 0) {
      // Bartringe an zwei Zöpfchen
      for (const side of [1, -1]) {
        const a = axis[Math.round(n * 0.33)].clone().add(v3(side * w * 0.5, 0, 0.034 * k));
        const bn = lod(mb, 2, 2, 5);
        const bp = (bn === 2 ? [a, a.clone().add(v3(0, -0.04 * k * bl, 0.008 * k)), a.clone().add(v3(0, -0.075 * k * bl, 0.004 * k))] : bezier(a, a.clone().add(v3(0, -0.04 * k * bl, 0.008 * k)), a.clone().add(v3(0, -0.075 * k * bl, 0.004 * k)), bn)).map(keepOut);
        if (fine) {
          mb.sweep(bp, bp.map((_, q) => { const r = 0.0085 * k * (1 - (q / bn) * 0.6) * (0.85 + 0.2 * Math.abs(Math.sin(q * 1.6))); return [r, r] as [number, number]; }), 6, {
            cols: bp.map((_, q) => (q % 2 ? hair : hairDark)),
            skins: bp.map((_, q) => hang(0.5 + (q / bn) * 0.3)),
            capEnd: true,
          });
        } else {
          mb.sweep(bp, [[0.009 * k, 0.009 * k], [0.008 * k, 0.008 * k], [0.002 * k, 0.002 * k]], det === 0 ? 4 : 6, { skins: [hang(0.5), hang(0.7), hang(0.8)], color: hairDark });
        }
        const mid = bp[Math.floor(bp.length / 2)];
        const dir = bp[bp.length - 1].clone().sub(bp[0]).normalize();
        metalRing(mb, mid, dir, 0.0115 * k, 0.009 * k, ringCol, hang(0.7), det);
      }
    }
  }
  if (style === 'forked') {
    for (const side of [1, -1]) {
      const top = chin.clone().add(v3(side * 0.018 * k, 0.03 * k, -0.02 * k));
      const len = 0.12 * k * bl;
      const n = lod(mb, 2, 6, 9);
      const pts = bezier3(top, top.clone().add(v3(0, -len * 0.3, 0.03 * k)), top.clone().add(v3(side * 0.02 * k, -len * 0.7, 0.02 * k)), top.clone().add(v3(side * 0.035 * k, -len, 0.0)), n).map(keepOut);
      const rad = (t: number) => 0.026 * k * (1 - t * 0.9) + 0.001 * k;
      if (fine) {
        tailBundle(mb, pts, rad, 5, hair, hairDark, hairLight, (t) => hang(t), k, det);
      } else {
        mb.sweep(pts, pts.map((_, q) => { const t = q / n; return [rad(t), 0.022 * k * (1 - t * 0.7)] as [number, number]; }), det === 0 ? 4 : 7, {
          skins: pts.map((_, q) => hang(q / n)),
          color: hair,
          jitter: 0.08,
          capEnd: true,
        });
      }
      if (rings !== 'none' && det > 0) {
        const ri = Math.round(n * 0.66);
        const dir = pts[Math.min(n, ri + 1)].clone().sub(pts[ri]).normalize();
        metalRing(mb, pts[ri], dir, rad(0.66) * 1.25 + 0.002 * k, 0.012 * k, ringCol, hang(0.8), det);
      }
    }
  }
  if (style === 'mustache' && rings !== 'none') {
    for (const side of [1, -1]) {
      const P = hs.surf(side * 0.36, mouthPh + 0.14, 0.008 * k, new THREE.Vector3());
      const dir = v3(side * 0.3, -1, 0.2).normalize();
      metalRing(mb, P, dir, 0.0068 * k, 0.007 * k, ringCol, fine ? hs.skinAtAngles(side * 0.36, mouthPh + 0.1) : SKIN_HEAD, det);
    }
  }
}
