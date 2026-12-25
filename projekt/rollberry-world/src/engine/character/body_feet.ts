import * as THREE from 'three';
import { G_METAL, MeshBuilder, SURF, lerp, mix, rgb, scaleRGB, skin1, skin2, smoothstep, v3, type RGB, type Ring, type SkinW } from './meshBuilder';
import type { BodyBuildCtx } from './body';
import type { BodySpec } from './proportions';
import { accentGroup, buckle, skinSurf, stud, tierOf, withSurf } from './body_detail';
import { B } from './rig';

const PI = Math.PI;

// ───────────────────────────── Füße & Schuhe ─────────────────────────────

/** Oberkante des Stiefelschafts (Höhe) für Stiefel bzw. Eisenstiefel, sonst −∞ */
export function bootTopY(bs: BodySpec, kind: string | undefined): number {
  if (kind !== 'boots' && kind !== 'iron_boots') return -Infinity;
  return bs.ankleY + (bs.kneeY - bs.ankleY) * (kind === 'iron_boots' ? 0.62 : 0.68);
}

/** Radius des Stiefelschafts in Höhe y (Beinkleid darunter: legsOff) – Hosen bleiben darin (body.ts buildLegs) */
export function bootShaftR(bs: BodySpec, legsOff: number, y: number): number {
  const legR = y > bs.kneeY - 0.32 * bs.shin ? bs.rCalf : lerp(bs.rAnkle, bs.rCalf, smoothstep(bs.ankleY, bs.kneeY - 0.32 * bs.shin, y));
  return Math.max(legR * 1.1, bs.rAnkle * 1.35) + legsOff + 0.008 * bs.s;
}

/**
 * Füße und Schuhwerk je Detailstufe:
 *  Fern  – Fußblock bzw. Schuh mit Schaft, ohne Zehen, Schnürung und Beschläge
 *  Mittel – bisheriger Stand (Zehen, Lasche, Stulpe, Eisenplatten)
 *  Fein  – abgesetzte Sohle mit Absatz und Rahmennaht, Schnürung über Kreuz, Riemen mit Schnallen, Rückennaht,
 *          Zehen mit Nägeln, Eisenschuhe mit Zehenschienen und Nieten
 */
export function buildFeet(mb: MeshBuilder, c: BodyBuildCtx): void {
  const { bs, o } = c;
  const s = bs.s;
  const d = mb.detail;
  const fl = bs.footLen;
  const fw = bs.footW;
  const feet = c.barefoot ? null : o.feet;
  const kind = feet ? feet.kind : 'bare';
  const id = feet?.id ?? '';
  const shoe = kind === 'boots' || kind === 'shoes' || kind === 'iron_boots';
  const seg = tierOf(mb, 6, 10, 11);
  const elven = id === 'boots_elven';
  for (const side of [1, -1]) {
    const FB = side === 1 ? B.L_FOOT : B.R_FOOT;
    const SH = side === 1 ? B.L_SHIN : B.R_SHIN;
    const sk = skin1(FB);
    const x = side * bs.hipX;
    const z0 = -0.004 * s;
    const ankleTop = Math.max(bs.ankleY + 0.015 * s, 0.075 * s);
    const sc = shoe ? 1.08 : 1;
    // Stationen: z (rel. Knöchel), Höhe, halbe Breite
    let st: [number, number, number][] = [
      [-0.25 * fl, 0.045 * s, 0],
      [-0.235 * fl, 0.05 * s, fw * 0.3],
      [-0.18 * fl, 0.065 * s, fw * 0.38],
      [-0.06 * fl, ankleTop, fw * 0.42],
      [0.12 * fl, ankleTop * 0.82, fw * 0.47],
      [0.36 * fl, 0.052 * s * (bs.bigFeet ? 1.2 : 1), fw * 0.52],
      [0.58 * fl, 0.04 * s * (bs.bigFeet ? 1.15 : 1), fw * 0.5],
      [0.7 * fl, 0.032 * s, fw * 0.4],
      [0.75 * fl, 0.022 * s, fw * 0.18],
      [0.765 * fl, 0.016 * s, 0],
    ];
    if (d === 0) st = [0, 2, 3, 5, 7, 9].map((i) => st[i]);
    else if (d === 2) {
      // rundere Ferse und Spitze
      const mid = (a: number, b: number, k = 0.5): [number, number, number] => [lerp(st[a][0], st[b][0], k), lerp(st[a][1], st[b][1], k), lerp(st[a][2], st[b][2], k) * 1.02];
      st = [st[0], st[1], mid(1, 2), st[2], st[3], st[4], mid(4, 5), st[5], mid(5, 6), st[6], mid(6, 7), st[7], mid(7, 8, 0.55), st[8], st[9]];
      if (elven) {
        // Elfenstiefel: schlanke, leicht spitze Kappe
        st[st.length - 2][2] *= 0.75;
        st[st.length - 1][0] += 0.03 * fl;
      }
    }
    const lean = side * 0.06; // leichte Auswärtsdrehung
    const rings: Ring[] = st.map(([z, h, w]) => {
      const hh = (h * sc) / 2;
      return { c: v3(x + z * lean, hh, z0 + z), u: v3(1, 0, 0), v: v3(0, 1, 0), ru: w * sc, rv: hh, rvn: hh, n: 2.6 };
    });
    /** Fußoberfläche (Höhe der Oberkante) an der Stelle z */
    const topAt = (z: number) => {
      for (let q = 0; q < st.length - 1; q++) {
        if (z >= st[q][0] && z <= st[q + 1][0]) return lerp(st[q][1], st[q + 1][1], (z - st[q][0]) / (st[q + 1][0] - st[q][0])) * sc;
      }
      return 0.03 * s;
    };
    const widthAt = (z: number) => {
      for (let q = 0; q < st.length - 1; q++) {
        if (z >= st[q][0] && z <= st[q + 1][0]) return lerp(st[q][2], st[q + 1][2], (z - st[q][0]) / (st[q + 1][0] - st[q][0])) * sc;
      }
      return 0;
    };
    const soleCol = feet ? feet.c2 : bs.skin;
    if (kind === 'bare' || kind === 'sandals') {
      withSurf(mb, skinSurf(c), () => {
        mb.tube(rings, seg, {
          group: c.skinGroup,
          uvTile: c.skinTile,
          skin: sk,
          color: (_i, _j, _x, y, _z, out) => {
            const col = y < 0.006 * s ? scaleRGB(bs.skin, 0.85) : bs.skin;
            out[0] = col[0];
            out[1] = col[1];
            out[2] = col[2];
          },
          shadeBottom: 0.1,
        });
        // Zehen (Fern ohne)
        if (d > 0) {
          for (let q = 0; q < 5; q++) {
            const tz = z0 + 0.7 * fl - q * q * 0.006 * fl;
            const r = (q === 0 ? 0.013 : 0.0095 - q * 0.0008) * s * (bs.bigFeet ? 1.35 : 1);
            const xx = x + (q - 2) * -side * fw * 0.18 + 0.75 * fl * lean;
            if (d === 2) {
              // Zeh als kurzer Schlauch mit Kuppe, Nagel obenauf
              const p0 = v3(xx, r * 0.95, tz - r * 1.2), p1 = v3(xx, r * 0.9, tz + r * 0.3), p2 = v3(xx, r * 0.75, tz + r * 1.1);
              mb.sweep([p0, p1, p2], [[r * 0.95, r * 0.85], [r, r * 0.88], [r * 0.6, r * 0.5]], 7, { group: c.skinGroup, uvTile: c.skinTile, color: bs.skin, skin: sk, capEnd: true, up: v3(1, 0, 0) });
              if (!bs.scaled) {
                withSurf(mb, SURF.horn, () =>
                  mb.ellipsoid(v3(xx, r * 1.55, tz + r * 0.55), r * 0.55, r * 0.12, r * 0.5, 2, 6, { color: mix(bs.skin, rgb('#f0d4cc'), 0.35), skin: sk }),
                );
              }
            } else {
              mb.ellipsoid(v3(xx, r * 0.9, tz), r, r * 0.85, r * 1.15, 3, 5, { group: c.skinGroup, uvTile: c.skinTile, color: bs.skin, skin: sk });
            }
          }
        }
      });
      if (bs.bigFeet && d > 0) {
        // Haarbüschel auf dem Fuß (Fein: mehr, feinere Büschel)
        withSurf(mb, SURF.hair, () => {
          const n = d === 2 ? 7 : 4;
          for (let q = 0; q < n; q++) {
            const t = q / (n - 1);
            const zz = z0 + (0.02 + t * 0.26) * fl;
            const xx = x + (((q * 7) % 3) - 1) * fw * 0.16;
            const yy = topAt(zz - z0) * (0.92 - t * 0.12);
            mb.ellipsoid(v3(xx, yy, zz), fw * (d === 2 ? 0.13 : 0.18), 0.009 * s, fw * (d === 2 ? 0.12 : 0.16), 2, d === 2 ? 6 : 5, { color: bs.hair, skin: sk, jitter: 0.1 });
          }
        });
      }
      if (bs.scaled && d > 0) {
        withSurf(mb, SURF.horn, () => {
          for (let q = 0; q < 3; q++) {
            const tip = v3(x + (q - 1) * side * fw * 0.3, 0.012 * s, z0 + 0.74 * fl);
            mb.sweep([tip, tip.clone().add(v3(0, -0.006 * s, 0.018 * s))], [[0.006 * s, 0.006 * s], [0.0008 * s, 0.0008 * s]], 5, { color: rgb('#2a2420'), skin: sk, capStart: true });
          }
        });
      }
      if (kind === 'sandals' && feet) {
        withSurf(mb, SURF.leather, () => {
          mb.tube(rings.map((r) => ({ ...r, c: r.c.clone().setY(0.004 * s), ru: r.ru * 1.12, rv: 0.005 * s, rvn: 0.005 * s })), seg, { color: feet.c1, skin: sk });
          for (const zz of [0.0, 0.3]) {
            const zc = z0 + zz * fl;
            const pts = [v3(x - fw * 0.5, 0.008 * s, zc), v3(x - fw * 0.35, ankleTop * 0.9, zc), v3(x + fw * 0.35, ankleTop * 0.9, zc), v3(x + fw * 0.5, 0.008 * s, zc)];
            mb.sweep(pts, [[0.004 * s, 0.003 * s]], 4, { color: feet.c2, skin: sk });
          }
        });
      }
      continue;
    }
    const f = feet!;
    const fineSole = d === 2;
    withSurf(mb, SURF.leather, () => {
      // Oberleder (Fein: Sohle separat, Spitze leicht abgewetzt)
      mb.tube(rings, seg, {
        skin: sk,
        uvTile: 0.03,
        color: (_i, _j, _x, y, z, out) => {
          let col: RGB = y < 0.012 * s ? soleCol : f.c1;
          if (fineSole && y >= 0.012 * s) {
            const toe = smoothstep(0.45 * fl, 0.72 * fl, z - z0);
            col = mix(f.c1, scaleRGB(f.c1, 0.78), toe * 0.6);
          }
          out[0] = col[0];
          out[1] = col[1];
          out[2] = col[2];
        },
        shadeBottom: 0.08,
      });
      if (fineSole) {
        // Sohle: flache, etwas breitere Platte; Absatz unter der Ferse; Rahmennaht
        const soleH = 0.011 * s;
        const sole = rings.map((r) => ({ ...r, c: r.c.clone().setY(soleH * 0.5 - 0.001 * s), ru: r.ru * 1.06 + 0.002 * s, rv: soleH * 0.5, rvn: soleH * 0.5, n: 3 }));
        mb.tube(sole.filter((_, q) => q % 2 === 0 || q === sole.length - 1), 10, { color: scaleRGB(soleCol, 0.7), skin: sk });
        if (kind !== 'shoes') {
          const hz = z0 - 0.17 * fl;
          mb.box(v3(x - 0.17 * fl * lean, soleH * 0.9, hz), fw * 0.62, soleH * 1.8, 0.16 * fl, { color: scaleRGB(soleCol, 0.55), skin: sk });
        }
        const welt: THREE.Vector3[] = [];
        const n = 14;
        for (let q = 0; q <= n; q++) {
          const a = (q / n) * PI * 2;
          // Umriss: Ellipse über die Stationen (z entlang Fußlänge, x nach Breite)
          const zz = lerp(st[0][0], st[st.length - 1][0], 0.5 - 0.5 * Math.cos(a));
          const w = widthAt(zz) * 1.02 + 0.0015 * s;
          welt.push(v3(x + zz * lean + Math.sin(a) * w * (side > 0 ? 1 : -1), soleH + 0.0025 * s, z0 + zz));
        }
        mb.sweep(welt, [[0.0016 * s, 0.0012 * s]], 3, { color: mix(f.c1, rgb('#d8c8a0'), 0.35), skin: sk });
      }
    });
    // Schnürung/Lasche
    if (kind === 'shoes' && d > 0) {
      withSurf(mb, SURF.leather, () => {
        const p0 = v3(x, ankleTop * 1.05, z0 + 0.0 * fl);
        mb.sweep([p0, p0.clone().add(v3(0, -ankleTop * 0.25, 0.22 * fl))], [[fw * 0.2, 0.004 * s]], 4, { color: scaleRGB(f.c1, 0.8), skin: sk, up: v3(1, 0, 0) });
        // Knöchelrand
        mb.tube(
          [0, 1].map((q) => ({ c: v3(x, ankleTop * (1.05 + q * 0.12), z0 - 0.04 * fl), u: v3(1, 0, 0), v: v3(0, 0, 1), ru: bs.rAnkle * 1.25 + 0.006 * s, rv: bs.rAnkle * 1.35 + 0.006 * s })),
          seg,
          { color: f.c1, skin: sk },
        );
        if (d === 2) lacing(mb, x, z0, 0.0, 0.2 * fl, topAt, fw * 0.17, 4, scaleRGB(f.c2, 0.6), sk, s, 0.003 * s);
      });
    }
    if (kind === 'boots' || kind === 'iron_boots') {
      // Schaft am Schienbein
      const yTop = bootTopY(bs, kind);
      const yBot = 0.04 * s;
      const N = tierOf(mb, 2, 4, 6);
      const shaft: Ring[] = [];
      const shaftR = (y: number) => bootShaftR(bs, c.legs.off, y);
      for (let q = 0; q <= N; q++) {
        const t = q / N;
        const y = lerp(yBot, yTop, t);
        const r = shaftR(y);
        // Fein: Knautschfalten über dem Knöchel
        const crease = d === 2 && kind === 'boots' && !elven ? 1 + 0.03 * Math.sin(t * PI * 3.5) * (1 - t) : 1;
        shaft.push({ c: v3(x, y, -0.006 * s), u: v3(1, 0, 0), v: v3(0, 0, 1), ru: r * crease, rv: r * 1.05 * crease, rvn: r * 1.1 * crease, skin: y > bs.ankleY + 0.02 * s ? skin1(SH) : sk, col: f.c1 });
      }
      // Stulpe (Fern: nur Rand)
      const last = shaft[shaft.length - 1];
      const cuffCol = kind === 'iron_boots' ? scaleRGB(f.c1, 0.8) : f.c2;
      if (d > 0) {
        shaft.push({ ...last, c: last.c.clone().add(v3(0, 0.002 * s, 0)), ru: last.ru * 1.08, rv: last.rv * 1.08, rvn: last.rvn! * 1.08, col: cuffCol });
        if (d === 2) shaft.push({ ...last, c: last.c.clone().add(v3(0, 0.016 * s, 0)), ru: last.ru * 1.1, rv: last.rv * 1.1, rvn: last.rvn! * 1.11, col: cuffCol });
        shaft.push({ ...last, c: last.c.clone().add(v3(0, 0.028 * s, 0)), ru: last.ru * 1.1, rv: last.rv * 1.1, rvn: last.rvn! * 1.1, col: cuffCol });
      }
      shaft.push({ ...last, c: last.c.clone().add(v3(0, 0.03 * s, 0)), ru: last.ru * 0.85, rv: last.rv * 0.85, rvn: last.rvn! * 0.85, col: scaleRGB(cuffCol, 0.6) });
      withSurf(mb, SURF.leather, () => mb.tube(shaft, tierOf(mb, 6, 9, 11), { uvTile: 0.03 }));
      if (d === 2) bootDetails(mb, c, side, x, f.id, f.c1, f.c2, yBot, yTop, shaftR, sk, SH);
      if (kind === 'iron_boots') {
        // Schienbeinplatte + Zehenkappe (Fern grob – die graue Fläche bleibt, kein Farbsprung beim Stufenwechsel)
        const plate: Ring[] = [];
        const PN = tierOf(mb, 1, 4, 6);
        for (let q = 0; q <= PN; q++) {
          const y = lerp(bs.ankleY + 0.01 * s, yTop - 0.01 * s, q / PN);
          const r = shaftR(y) + 0.006 * s;
          plate.push({ c: v3(x, y, -0.006 * s), u: v3(1, 0, 0), v: v3(0, 0, 1), ru: r, rv: r * 1.06, a0: -0.95 + PI / 2, a1: 0.95 + PI / 2 } as Ring);
        }
        withSurf(mb, SURF.metal, () => {
          mb.tube(plate, tierOf(mb, 5, 8, 12), { group: G_METAL, color: f.c2, skin: skin1(SH) });
          const toeFrom = tierOf(mb, 3, 5, 8);
          const toe = rings.slice(toeFrom).map((r) => ({ ...r, ru: r.ru * 1.06, rv: r.rv * 1.12, rvn: r.rvn! * 1.0, c: r.c.clone().add(v3(0, 0.002 * s, 0.002 * s)) }));
          mb.tube(toe, tierOf(mb, 6, 8, 12), { group: G_METAL, color: f.c2, skin: sk });
          if (d === 2) {
            // Zehenschienen (geschobene Platten) und Nieten an der Schienbeinplatte
            for (let k = 0; k < 3; k++) {
              const zz = (0.2 + k * 0.1) * fl;
              const hh = topAt(zz) + 0.004 * s;
              const w = widthAt(zz) * 1.08 + 0.003 * s;
              const band: THREE.Vector3[] = [];
              for (let q = 0; q <= 8; q++) {
                const a = -PI / 2 + (q / 8) * PI;
                band.push(v3(x + zz * lean + Math.sin(a) * w, hh * (0.55 + 0.45 * Math.cos(a)) + 0.004 * s, z0 + zz));
              }
              mb.sweep(band, [[0.0025 * s, 0.014 * s]], 3, { group: G_METAL, color: scaleRGB(f.c2, 0.92 - k * 0.04), skin: sk, up: v3(0, 0, 1) });
            }
            for (let q = 1; q < PN; q += 2) {
              const y = lerp(bs.ankleY + 0.01 * s, yTop - 0.01 * s, q / PN);
              const r = shaftR(y) + 0.0075 * s;
              for (const a of [-0.75, 0.75]) {
                const n = v3(Math.sin(a), 0, Math.cos(a) * 1.06).normalize();
                stud(mb, v3(x + Math.sin(a) * r, y, -0.006 * s + Math.cos(a) * r * 1.06), n, 0.0035 * s, 0.002 * s, mix(f.c2, [1, 1, 1], 0.15), skin1(SH));
              }
            }
          }
        });
      }
    }
  }
}

/** Schnürung über Kreuz entlang des Fußrückens (z0…z1), Ösenabstand ±w */
function lacing(mb: MeshBuilder, x: number, zb: number, z0: number, z1: number, topAt: (z: number) => number, w: number, n: number, col: RGB, sk: SkinW, s: number, lift: number): void {
  const pts: THREE.Vector3[] = [];
  for (let q = 0; q <= n * 2; q++) {
    const t = q / (n * 2);
    const z = lerp(z0, z1, t);
    const sd = q % 2 ? 1 : -1;
    pts.push(v3(x + sd * w, topAt(z) + lift, zb + z));
  }
  mb.sweep(pts, [[0.0014 * s, 0.0014 * s]], 3, { color: col, skin: sk });
}

/** Stiefelzierde (Fein): Rückennaht, Riemen mit Schnalle (Reitstiefel), Wickelriemen (Elfen), Schnürung (Leder) */
function bootDetails(
  mb: MeshBuilder,
  c: BodyBuildCtx,
  side: number,
  x: number,
  id: string,
  c1: RGB,
  c2: RGB,
  yBot: number,
  yTop: number,
  shaftR: (y: number) => number,
  footSk: SkinW,
  SH: number,
): void {
  const { bs } = c;
  const s = bs.s;
  const skAt = (y: number): SkinW => (y > bs.ankleY + 0.02 * s ? skin1(SH) : footSk);
  const ringAt = (y: number, extra: number, a0: number, a1: number, n: number) => {
    const pts: THREE.Vector3[] = [];
    for (let q = 0; q <= n; q++) {
      const a = lerp(a0, a1, q / n);
      const r = shaftR(y) + extra;
      pts.push(v3(x + Math.sin(a) * r, y, -0.006 * s + Math.cos(a) * r * (Math.cos(a) > 0 ? 1.05 : 1.1)));
    }
    return pts;
  };
  withSurf(mb, SURF.leather, () => {
    // Rückennaht
    const seam: THREE.Vector3[] = [];
    for (let q = 0; q <= 5; q++) {
      const y = lerp(yBot + 0.01 * s, yTop - 0.005 * s, q / 5);
      seam.push(v3(x, y, -0.006 * s - (shaftR(y) + 0.0008 * s) * 1.1));
    }
    mb.sweep(seam, [[0.0015 * s, 0.0012 * s]], 3, { color: scaleRGB(c1, 0.7), skins: seam.map((p) => skAt(p.y)) });
    if (id === 'boots_riding' || id === 'boots_leather') {
      // Riemen um den Knöchel mit Schnalle
      const y = bs.ankleY + 0.035 * s;
      const strap = ringAt(y, 0.0025 * s, 0, PI * 2, 12);
      mb.sweep(strap, [[0.0022 * s, 0.009 * s]], 3, { color: scaleRGB(c1, 0.75), skin: skin1(SH), up: v3(0, 1, 0) });
      const a = side * 1.25;
      const r = shaftR(y) + 0.005 * s;
      const P = v3(x + Math.sin(a) * r, y, -0.006 * s + Math.cos(a) * r * 1.05);
      buckle(mb, P, v3(Math.sin(a), 0, Math.cos(a)).normalize(), 0.012 * s, id === 'boots_riding' ? c2 : rgb('#a89878'), skin1(SH), s, accentGroup(mb));
    }
    if (id === 'boots_leather') {
      // Schnürung vorn am Schaft
      const pts: THREE.Vector3[] = [];
      const n = 6;
      for (let q = 0; q <= n * 2; q++) {
        const y = lerp(bs.ankleY + 0.05 * s, yTop - 0.02 * s, q / (n * 2));
        const a = (q % 2 ? 1 : -1) * 0.22;
        const r = shaftR(y) + 0.0018 * s;
        pts.push(v3(x + Math.sin(a) * r, y, -0.006 * s + Math.cos(a) * r * 1.05));
      }
      mb.sweep(pts, [[0.0013 * s, 0.0013 * s]], 3, { color: rgb('#2a1a10'), skins: pts.map((p) => skAt(p.y)) });
    }
    if (id === 'boots_elven') {
      // Wickelriemen in Spirale den Schaft hinauf
      const pts: THREE.Vector3[] = [];
      const n = 22;
      for (let q = 0; q <= n; q++) {
        const t = q / n;
        const y = lerp(bs.ankleY + 0.02 * s, yTop - 0.015 * s, t);
        const a = t * PI * 2 * 2.5 * side;
        const r = shaftR(y) + 0.0022 * s;
        pts.push(v3(x + Math.sin(a) * r, y, -0.006 * s + Math.cos(a) * r * (Math.cos(a) > 0 ? 1.05 : 1.1)));
      }
      mb.sweep(pts, [[0.002 * s, 0.006 * s]], 3, { color: c2, skins: pts.map((p) => skAt(p.y)) });
    }
  });
  void skin2;
}
