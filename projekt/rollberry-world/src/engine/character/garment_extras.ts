import * as THREE from 'three';
import { G_GLOW, G_MATTE, G_METAL, MeshBuilder, SURF, lerp, mix, rgb, scaleRGB, skin1, skin2, smoothstep, v3, type RGB, type Ring, type SkinW } from './meshBuilder';
import type { BodyBuildCtx } from './body';
import { legEnvelope, sectionAt, sectionPoint, skirtSection, skirtSkin, torsoSkin, type Section } from './body_section';
import { accentGroup, buckle, clothPoint, garmentSurf, ribbon, stud, tierOf, torsoLine, withSurf } from './body_detail';
import { armGeom, armPoint, armRadius, armSkin } from './body_arms';
import { topOff } from './cloth';
import { B } from './rig';

const PI = Math.PI;

/**
 * Zubehör an der Kleidung je Detailstufe: Gürtel, Kragen, Knopfleisten, Schnürungen, Schürzen, Stola, Schulterstücke,
 * Armschienen, Nieten. Fein zusätzlich: Schnallen mit Dorn, Gürtelende und Gürteltasche, Schulter- und Seitennähte,
 * Paspeln, Steppnähte, Ösen, Schürzentasche, Nietenreihen, Plattenränder. Fern: nur Teile, die die Silhouette oder
 * große Farbflächen prägen (Gürtel, Schürze, Stola, Schulterstücke).
 */

// ───────────────────────────── Gürtel und Kragen ─────────────────────────────

interface BeltOpts {
  /** Gürteltasche an der rechten Hüfte (Fein) */
  pouch?: RGB;
  /** Oberfläche des Gürtels */
  surf?: number;
  /** Kordel statt Riemen (rund, mit Quasten) */
  cord?: boolean;
}

function beltAt(mb: MeshBuilder, c: BodyBuildCtx, y: number, h: number, col: RGB, buckleCol: RGB | null, extraOff = 0, o: BeltOpts = {}): void {
  const { bs, st, g } = c;
  const s = bs.s;
  const d = mb.detail;
  const sec = sectionAt(st, y);
  const off = g.off + 0.005 * s + extraOff;
  const sk = torsoSkin(bs, y);
  const surf = o.surf ?? SURF.leather;
  withSurf(mb, surf, () => {
    if (o.cord && d === 2) {
      // Kordel: runder Strang rundum, vorn geknotet mit zwei Quasten
      const pts: THREE.Vector3[] = [];
      for (let q = 0; q <= 28; q++) {
        const p = sectionPoint(sec, (q / 28) * PI * 2, off, new THREE.Vector3());
        p.z -= 0.004 * s;
        pts.push(p);
      }
      mb.sweep(pts, [[h * 0.5, h * 0.5]], 5, { color: col, cols: pts.map((_, q) => (q % 2 ? scaleRGB(col, 0.82) : col)), skin: sk });
      const K = sectionPoint(sec, 0.12, off + h * 0.3, new THREE.Vector3());
      K.z -= 0.004 * s;
      mb.ellipsoid(K, h * 0.9, h * 0.8, h * 0.8, 3, 7, { color: col, skin: sk });
      for (const k of [-1, 1]) {
        const a = K.clone().add(v3(k * 0.008 * s, -h * 0.5, 0.002 * s));
        const b = a.clone().add(v3(k * 0.006 * s, -0.12 * s, 0.01 * s));
        const skH = (p: THREE.Vector3) => (p.y > bs.hipY ? torsoSkin(bs, p.y) : skirtSkin(c, p.x, p.y, g.skirt?.hem ?? bs.kneeY));
        mb.sweep([a, a.clone().lerp(b, 0.5).add(v3(0, 0, 0.004 * s)), b], [[h * 0.35, h * 0.35]], 4, { color: col, skins: [a, a.clone().lerp(b, 0.5), b].map(skH) });
        mb.sweep([b, b.clone().add(v3(0, -0.035 * s, 0.002 * s))], [[h * 0.7, h * 0.7], [h * 1.1, h * 1.1]], 6, { color: scaleRGB(col, 0.9), skin: skH(b), capEnd: true, jitter: 0.12 });
      }
      return;
    }
    const cols = tierOf(mb, 8, 18, 26);
    const rows = d === 0 ? [y + h / 2, y - h / 2] : d === 1 ? [y + h / 2, y + h / 2, y - h / 2, y - h / 2] : [y + h / 2, y + h / 2, y + h * 0.42, y - h * 0.42, y - h / 2, y - h / 2];
    const inset = d === 2 ? [0.003, 0.001, 0, 0, 0.001, 0.003] : [0.003, 0, 0, 0.003];
    mb.grid(
      rows.length,
      cols,
      true,
      (i, j, out) => {
        const a = (j / cols) * PI * 2;
        const o2 = d === 0 ? off : off - inset[i] * s;
        sectionPoint(sec, a, o2, out);
        out.y = rows[i];
        out.z -= 0.004 * s;
      },
      { color: col, skin: sk, uvTile: 0.03 },
    );
    if (d === 2 && !o.cord) {
      // Steppnaht entlang beider Kanten
      for (const e of [h * 0.36, -h * 0.36]) {
        const pts: THREE.Vector3[] = [];
        for (let q = 0; q <= 22; q++) {
          const p = sectionPoint(sec, (q / 22) * PI * 2, off + 0.0006 * s, new THREE.Vector3());
          p.y = y + e;
          p.z -= 0.004 * s;
          pts.push(p);
        }
        mb.sweep(pts, [[0.0007 * s, 0.0007 * s]], 3, { color: mix(col, rgb('#e0d0a8'), 0.35), skin: sk });
      }
    }
  });
  if (buckleCol && d > 0) {
    const P = sectionPoint(sec, 0, off + 0.003 * s, new THREE.Vector3());
    P.z -= 0.004 * s;
    const n = v3(0, 0, 1);
    buckle(mb, P, n, h, buckleCol, sk, s);
    if (d === 2) {
      // Gürtelende hängt neben der Schnalle herab
      withSurf(mb, surf, () => {
        const a0 = sectionPoint(sec, -0.16, off + 0.004 * s, new THREE.Vector3());
        a0.z -= 0.004 * s;
        const a1 = a0.clone().add(v3(-0.004 * s, -h * 1.8, 0.004 * s));
        const skE = (p: THREE.Vector3) => (p.y > bs.hipY ? torsoSkin(bs, p.y) : skin1(B.HIPS));
        mb.sweep([a0, a0.clone().lerp(a1, 0.5).add(v3(0, 0, 0.002 * s)), a1], [[0.0022 * s, h * 0.42]], 3, { color: scaleRGB(col, 0.92), skins: [a0, a0, a1].map(skE), up: v3(0, 0, 1), capEnd: true });
      });
    }
  }
  if (o.pouch && d === 2) pouch(mb, c, y - h * 0.5, -1.05, o.pouch);
}

/** Gürteltasche: Beutel mit Klappe und Knopf an der Hüfte (Winkel a am Rumpf) */
function pouch(mb: MeshBuilder, c: BodyBuildCtx, yTop: number, a: number, col: RGB): void {
  const { bs, st, g } = c;
  const s = bs.s;
  const P = sectionPoint(sectionAt(st, yTop), a, topOff(c, yTop) + 0.02 * s, new THREE.Vector3());
  P.z -= 0.004 * s;
  const n = v3(Math.sin(a), 0, Math.cos(a)).normalize();
  const q = new THREE.Quaternion().setFromUnitVectors(v3(0, 0, 1), n);
  const sk = skin1(B.HIPS);
  const w = 0.075 * s, h = 0.085 * s, dd = 0.028 * s;
  const off = (x: number, y: number, z: number) => v3(x, y, z).applyQuaternion(q).add(P);
  withSurf(mb, SURF.leather, () => {
    // Beutel (gerundeter Körper)
    mb.ellipsoid(off(0, -h * 0.5, 0), w * 0.5, h * 0.52, dd * 0.6, 5, 9, { color: col, skin: sk }, q);
    // Klappe
    mb.box(off(0, -h * 0.18, dd * 0.42), w * 0.94, h * 0.42, 0.004 * s, { color: scaleRGB(col, 0.82), skin: sk, q });
    // Schlaufe am Gürtel
    mb.box(off(0, 0.004 * s, dd * 0.1), w * 0.3, 0.03 * s, 0.005 * s, { color: scaleRGB(col, 0.7), skin: sk, q });
  });
  withSurf(mb, SURF.metal, () => stud(mb, off(0, -h * 0.36, dd * 0.47), n, 0.0055 * s, 0.003 * s, rgb('#b8a070'), sk));
}

function collarRing(mb: MeshBuilder, c: BodyBuildCtx, y: number, col: RGB, thick: number, offExtra = 0, group = G_MATTE, surf: number = SURF.cloth): void {
  const { bs, st, g } = c;
  const s = bs.s;
  const d = mb.detail;
  if (d === 0 && thick < 0.01 * s) return;
  const sec = sectionAt(st, y);
  const n = tierOf(mb, 10, 16, 24);
  const pts: THREE.Vector3[] = [];
  for (let q = 0; q <= n; q++) {
    const a = (q / n) * PI * 2;
    const p = sectionPoint(sec, a, g.off + offExtra, new THREE.Vector3());
    p.z -= 0.004 * s;
    pts.push(p);
  }
  withSurf(mb, group === G_METAL ? SURF.metal : surf, () =>
    mb.sweep(pts, [[thick * 0.8, thick * 0.55]], tierOf(mb, 3, 4, 5), { group, uvTile: group === G_METAL ? 0.012 : 0, color: col, skin: skin2(B.CHEST, B.NECK, 0.15), up: v3(0, 1, 0) }),
  );
}

/** Knopfleiste vorn (n Knöpfe von y0 bis y1) */
function buttons(mb: MeshBuilder, c: BodyBuildCtx, y0: number, y1: number, n: number, col: RGB, r: number): void {
  const { bs, st, g } = c;
  const s = bs.s;
  if (mb.detail === 0) return;
  withSurf(mb, SURF.metal, () => {
    for (let q = 0; q < n; q++) {
      const y = lerp(y0, y1, n > 1 ? q / (n - 1) : 0);
      const P = sectionPoint(sectionAt(st, y), 0, topOff(c, y) + 0.002 * s, new THREE.Vector3());
      P.z -= 0.003 * s;
      if (mb.detail === 2) stud(mb, P, v3(0, 0, 1), r, r * 0.6, col, torsoSkin(bs, y));
      else mb.ellipsoid(P, r, r, r * 0.65, 3, 6, { group: G_METAL, color: col, skin: torsoSkin(bs, y) });
    }
  });
}

/** Schnürung über Kreuz vorn (Fein mit Ösen) */
function frontLacing(mb: MeshBuilder, c: BodyBuildCtx, y0: number, y1: number, n: number, w: number, col: RGB, eyelet: RGB | null): void {
  const { bs, st, g } = c;
  const s = bs.s;
  if (mb.detail === 0) return;
  const pts: THREE.Vector3[] = [];
  const N = n * 2;
  for (let q = 0; q <= N; q++) {
    const y = lerp(y0, y1, q / N);
    const a = (q % 2 ? 1 : -1) * w;
    const p = sectionPoint(sectionAt(st, y), a, topOff(c, y) + 0.002 * s, new THREE.Vector3());
    p.z -= 0.003 * s;
    pts.push(p);
  }
  withSurf(mb, SURF.cloth, () => mb.sweep(pts, [[0.002 * s, 0.002 * s]], mb.detail === 2 ? 4 : 3, { color: col, skins: pts.map((p) => torsoSkin(bs, p.y)) }));
  if (mb.detail === 2 && eyelet) {
    const grp = accentGroup(mb);
    withSurf(mb, SURF.metal, () => {
      for (let q = 0; q <= N; q++) {
        const y = lerp(y0, y1, q / N);
        for (const sd of [-1, 1]) {
          const a = sd * w * 1.12;
          const P = sectionPoint(sectionAt(st, y), a, topOff(c, y) + 0.0015 * s, new THREE.Vector3());
          P.z -= 0.003 * s;
          stud(mb, P, v3(Math.sin(a), 0, Math.cos(a)), 0.0028 * s, 0.0012 * s, eyelet, torsoSkin(bs, y), grp);
        }
      }
    });
  }
}

/**
 * Nähte (Fein): Schulternähte vom Hals zur Schulter und Seitennähte von der Achsel bis zum Saum des Oberteils.
 * Die Saumlinie (hemY) erhält eine umlaufende Naht.
 */
function seams(mb: MeshBuilder, c: BodyBuildCtx, col: RGB, opts: { side?: boolean; shoulder?: boolean; hem?: boolean } = {}): void {
  const { bs, g } = c;
  const s = bs.s;
  if (mb.detail !== 2) return;
  const r: [number, number] = [0.0011 * s, 0.0009 * s];
  const skF = (p: THREE.Vector3) => torsoSkin(bs, p.y);
  withSurf(mb, garmentSurf(c.o.body), () => {
    if (opts.shoulder !== false) {
      for (const sd of [1, -1]) {
        const pts: [number, number][] = [];
        for (let q = 0; q <= 4; q++) pts.push([lerp(g.neckY - 0.012 * s, bs.shoulderY - 0.004 * s, q / 4), sd * lerp(1.15, 1.52, q / 4)]);
        torsoLine(mb, c, pts, 0.0004 * s, r, col, skF);
      }
    }
    if (opts.side !== false) {
      for (const sd of [1, -1]) {
        const pts: [number, number][] = [];
        const y1 = bs.chestY - 0.01 * s;
        const y0 = Math.max(g.hemY + 0.01 * s, bs.hipY);
        for (let q = 0; q <= 6; q++) pts.push([lerp(y1, y0, q / 6), sd * (PI / 2)]);
        torsoLine(mb, c, pts, 0.0004 * s, r, col, skF);
      }
    }
  });
}

// ───────────────────────────── Zubehör je Kleidungsart ─────────────────────────────

export function buildGarmentExtras(mb: MeshBuilder, c: BodyBuildCtx): void {
  const { bs, o, g, st } = c;
  const s = bs.s;
  const d = mb.detail;
  const b = o.body;
  const T = bs.shoulderY - bs.hipY;
  if (!b) {
    collarRing(mb, c, g.neckY - 0.002 * s, scaleRGB(g.col, 0.9), 0.004 * s, 0.001 * s);
    // Bund der Unterhose
    beltAt(mb, c, bs.hipY + 0.05 * T, 0.018 * s, scaleRGB(c.legs.col, 0.85), null, -g.off + c.legs.off - 0.003 * s, { surf: SURF.cloth });
    return;
  }
  const beltY = bs.hipY + 0.2 * T;
  const seamCol = scaleRGB(b.c1, 0.72);
  switch (b.kind) {
    case 'shirt':
      collarRing(mb, c, g.neckY - 0.004 * s, b.c2, 0.005 * s);
      // Fein: Schnürung im offenen Ausschnitt
      if (d === 2) frontLacing(mb, c, g.neckY - g.vNeck * 0.85, g.neckY - 0.012 * s, 3, 0.07, scaleRGB(b.c2, 0.7), null);
      seams(mb, c, seamCol);
      beltAt(mb, c, bs.hipY + 0.14 * T, 0.024 * s, b.c3, rgb('#9a8a6a'), 0, { pouch: scaleRGB(b.c3, 1.1) });
      break;
    case 'tunic':
      collarRing(mb, c, g.neckY - 0.004 * s, b.c2, 0.006 * s);
      if (d === 2) {
        // Zierborte am Ausschnitt (zweite Linie) und Ärmelnaht
        collarRing(mb, c, g.neckY - 0.016 * s, scaleRGB(b.c2, 0.85), 0.0025 * s, 0.0006 * s);
      }
      seams(mb, c, seamCol);
      beltAt(mb, c, beltY, 0.03 * s, b.c3, rgb('#b8a070'), 0, { pouch: scaleRGB(b.c3, 1.15) });
      break;
    case 'robe':
    case 'vestment': {
      const elder = b.id === 'robe_elder';
      if (elder) {
        // Pelzkragen
        const n = tierOf(mb, 12, 22, 34);
        const pts: THREE.Vector3[] = [];
        const sec = sectionAt(st, bs.shoulderY + 0.01 * s);
        for (let q = 0; q <= n; q++) {
          const a = (q / n) * PI * 2;
          const p = sectionPoint(sec, a, g.off + 0.012 * s, new THREE.Vector3());
          p.y += 0.006 * s * Math.sin(a * 7);
          pts.push(p);
        }
        withSurf(mb, SURF.fur, () => {
          mb.sweep(pts, [[0.035 * s, 0.022 * s]], tierOf(mb, 4, 8, 12), { color: b.c2, skin: skin2(B.CHEST, B.NECK, 0.1), jitter: 0.12, up: v3(0, 1, 0) });
          if (d === 2) {
            // Pelzbüschel
            for (let q = 0; q < 26; q++) {
              const a = (q / 26) * PI * 2 + 0.1;
              const p = sectionPoint(sec, a, g.off + 0.03 * s, new THREE.Vector3());
              p.y += 0.012 * s * Math.sin(q * 2.1);
              mb.ellipsoid(p, 0.012 * s, 0.011 * s, 0.012 * s, 3, 5, { color: scaleRGB(b.c2, 0.92 + 0.12 * Math.sin(q * 1.7)), skin: skin2(B.CHEST, B.NECK, 0.1), jitter: 0.15 });
            }
          }
        });
        // Goldkette
        if (d > 0) {
          const chain: THREE.Vector3[] = [];
          for (let q = 0; q <= 12; q++) {
            const a = -1.1 + (q / 12) * 2.2;
            const y = bs.chestY + 0.02 * s - Math.cos(a * 1.4) * 0.03 * s;
            chain.push(sectionPoint(sectionAt(st, y), a, topOff(c, y) + 0.008 * s, new THREE.Vector3()));
          }
          withSurf(mb, SURF.metal, () => {
            mb.sweep(chain, [[0.005 * s, 0.005 * s]], d === 2 ? 6 : 5, { group: G_METAL, color: b.c3, cols: d === 2 ? chain.map((_, q) => (q % 2 ? scaleRGB(b.c3, 0.8) : b.c3)) : undefined, skin: skin1(B.CHEST) });
            if (d === 2) {
              // Medaillon an der Kette
              const P = chain[6].clone().add(v3(0, -0.012 * s, 0.004 * s));
              mb.ellipsoid(P, 0.016 * s, 0.016 * s, 0.005 * s, 3, 12, { group: G_METAL, color: b.c3, skin: skin1(B.CHEST) });
              mb.ellipsoid(P.clone().add(v3(0, 0, 0.004 * s)), 0.007 * s, 0.007 * s, 0.004 * s, 3, 8, { group: G_GLOW, color: [0.7, 0.16, 0.2], skin: skin1(B.CHEST) });
            }
          });
        }
        // Vorderkante: Borte von der Brust bis zum Saum (Fein)
        if (d === 2) robeFront(mb, c, b.c2, 0.012 * s, SURF.fur);
        beltAt(mb, c, beltY, 0.03 * s, scaleRGB(b.c1, 0.6), b.c3, 0, { surf: SURF.cloth });
      } else if (b.kind === 'vestment') {
        collarRing(mb, c, g.neckY - 0.004 * s, b.c3, 0.005 * s);
        // Stola
        withSurf(mb, SURF.cloth, () => {
          const stole = b.c2;
          const yE = lerp(bs.kneeY, bs.hipY, 0.3);
          const skS = (p: THREE.Vector3) => (p.y > g.beltY ? torsoSkin(bs, p.y) : skirtSkin(c, p.x, p.y, g.skirt!.hem));
          for (const side of [1, -1]) {
            // vom Nacken über die Schulter nach vorn, dann lotrecht vor dem Rock
            const path: [number, number][] = [];
            const nB = tierOf(mb, 2, 4, 7), nF = tierOf(mb, 5, 9, 22);
            for (let q = 0; q < nB; q++) path.push([lerp(bs.shoulderY - 0.02 * s, g.neckY - 0.012 * s, Math.sin((q / nB) * PI * 0.5)), side * lerp(PI - 0.35, 1.75, q / nB)]);
            for (let q = 0; q <= nF; q++) {
              const t = q / nF;
              path.push([lerp(g.neckY - 0.012 * s, yE, Math.pow(t, 1.15)), side * lerp(1.45, 0.36, smoothstep(0, 0.22, t))]);
            }
            if (d === 2) {
              const yAt = (f: number) => lerp(g.neckY - 0.012 * s, yE, f);
              for (const f of [0.84, 0.87, 0.93]) for (const e of [1e-4, -1e-4]) path.push([yAt(f) + e * s, side * 0.36]);
              path.sort((p, q) => (p[1] * side > 1.46 && q[1] * side > 1.46 ? 0 : p[1] * side > 1.46 ? -1 : q[1] * side > 1.46 ? 1 : q[0] - p[0]));
            }
            const yBand = [0.84, 0.87, 0.93].map((f) => lerp(g.neckY - 0.012 * s, yE, f));
            const gold = (y: number) => (y < yBand[0] && y > yBand[1]) || y < yBand[2];
            const n = path.length;
            // [Zeile, Spalte] → Farbe: Goldkante, Goldende mit Querstreifen
            const paint = (i: number, j: number): RGB => (d === 2 && (j < 2 || j > 6) ? b.c3 : (d === 2 ? gold(path[i][0]) : i >= n - 1) ? b.c3 : stole);
            const mid = ribbon(mb, c, path, (i) => lerp(0.02, 0.031, smoothstep(0, n * 0.8, i)) * s, 0.0028 * s, 0.0035 * s, paint, skS, { cols: d === 2 ? 9 : 4 });
            if (d === 2) {
              // Fransen am Ende
              const end = mid[n - 1];
              for (let k = -4; k <= 4; k++) {
                const f0 = end.clone().add(v3(k * 0.0068 * s, 0.002 * s, 0.002 * s));
                mb.sweep([f0, f0.clone().add(v3(0, -0.03 * s, 0.002 * s))], [[0.0014 * s, 0.0014 * s]], 3, { color: b.c3, skin: skS(end) });
              }
            }
          }
        });
        // Sonnensymbol
        withSurf(mb, SURF.metal, () => {
          const P = sectionPoint(sectionAt(st, bs.chestY + 0.01 * s), 0, topOff(c, bs.chestY + 0.01 * s) + 0.006 * s, new THREE.Vector3());
          P.z += bs.bust * 0.5;
          mb.ellipsoid(P, 0.018 * s, 0.018 * s, 0.004 * s, 3, tierOf(mb, 6, 12, 18), { group: G_METAL, color: b.c3, skin: skin1(B.CHEST) });
          if (d > 0) {
            for (let r = 0; r < (d === 2 ? 12 : 8); r++) {
              const a = (r / (d === 2 ? 12 : 8)) * PI * 2;
              const dir = v3(Math.cos(a), Math.sin(a), 0);
              const L = d === 2 && r % 2 ? 0.026 : 0.03;
              mb.sweep([P.clone().addScaledVector(dir, 0.018 * s), P.clone().addScaledVector(dir, L * s)], [[0.004 * s, 0.002 * s], [0.0008 * s, 0.001 * s]], 4, { group: G_METAL, color: b.c3, skin: skin1(B.CHEST) });
            }
          }
          if (d === 2) mb.ellipsoid(P.clone().add(v3(0, 0, 0.003 * s)), 0.008 * s, 0.008 * s, 0.003 * s, 3, 10, { group: G_GLOW, color: [1.1, 0.85, 0.4], skin: skin1(B.CHEST) });
        });
        // Kordel
        beltAt(mb, c, beltY, 0.012 * s, b.c3, null, 0, { surf: SURF.cloth, cord: true });
      } else {
        collarRing(mb, c, g.neckY - 0.004 * s, b.c2, 0.006 * s);
        // Knopfleiste (Fein: Leiste als Stoffstreifen)
        if (d === 2) robeFront(mb, c, scaleRGB(b.c1, 0.85), 0.007 * s, SURF.cloth, bs.waistY - 0.02 * s);
        buttons(mb, c, bs.shoulderY - 0.04 * s, bs.waistY + 0.03 * s, 6, b.c2, 0.0065 * s);
        seams(mb, c, seamCol, { side: false });
        beltAt(mb, c, beltY, 0.026 * s, b.c3, b.c2);
      }
      break;
    }
    case 'jerkin': {
      beltAt(mb, c, beltY, 0.03 * s, b.c3, rgb('#a89878'), 0, { pouch: scaleRGB(b.c1, 0.9) });
      // Einsatz aus Stoff hinter der Schnürung, von zwei Lederkanten gefasst
      if (d > 0) {
        const path: [number, number][] = [];
        const nI = d === 2 ? 14 : 5;
        for (let q = 0; q <= nI; q++) path.push([lerp(g.neckY - g.vNeck * 0.9, g.beltY + 0.012 * s, q / nI), 0]);
        const wI = (i: number) => lerp(0.03, 0.012, i / nI) * s;
        withSurf(mb, SURF.cloth, () => ribbon(mb, c, path, wI, 0.0006 * s, 0.0002 * s, b.c2, (p) => torsoSkin(bs, p.y), { cols: d === 2 ? 6 : 4 }));
        if (d === 2) {
          for (const sd of [1, -1]) {
            const pts = path.map(([y], i) => [y, (sd * wI(i)) / Math.max(0.05, sectionAt(st, y).rx * 1.02)] as [number, number]);
            torsoLine(mb, c, pts, 0.0008 * s, [0.0028 * s, 0.0018 * s], scaleRGB(b.c1, 0.8), (p) => torsoSkin(bs, p.y), { seg: 5 });
          }
        }
      }
      // Schnürung
      frontLacing(mb, c, bs.waistY + 0.03 * s, g.neckY - 0.06 * s, 4, 0.1, b.c3, rgb('#a89878'));
      // Kragen des Hemds
      collarRing(mb, c, g.neckY - 0.002 * s, b.c2, 0.005 * s);
      seams(mb, c, scaleRGB(b.c1, 0.65));
      if (d === 2) {
        // abgesteppte Kante am Ausschnitt (V)
        for (const sd of [1, -1]) {
          const pts: [number, number][] = [];
          for (let q = 0; q <= 5; q++) {
            const t = q / 5;
            pts.push([lerp(g.neckY - g.vNeck - 0.002 * s, g.neckY - 0.004 * s, t), sd * lerp(0.03, 0.42, t)]);
          }
          torsoLine(mb, c, pts, 0.0005 * s, [0.0018 * s, 0.0012 * s], scaleRGB(b.c1, 0.75), (p) => torsoSkin(bs, p.y));
        }
      }
      break;
    }
    case 'apron':
      collarRing(mb, c, g.neckY - 0.004 * s, scaleRGB(b.c1, 0.9), 0.005 * s);
      seams(mb, c, seamCol, { side: false });
      apron(mb, c, b.c2, b.c3);
      break;
    case 'doublet': {
      collarRing(mb, c, g.neckY - 0.008 * s, b.c2, 0.008 * s);
      if (d === 2) {
        // Paspel entlang der Vorderkante und an den Schultern
        robeFront(mb, c, b.c2, 0.004 * s, SURF.cloth, bs.hipY + 0.06 * T);
      }
      buttons(mb, c, bs.shoulderY - 0.02 * s, bs.hipY + 0.16 * T, 7, b.c2, 0.006 * s);
      seams(mb, c, scaleRGB(b.c1, 0.7));
      beltAt(mb, c, bs.hipY + 0.14 * T, 0.02 * s, b.c3, b.c2);
      break;
    }
    case 'gambeson':
      collarRing(mb, c, g.neckY - 0.008 * s, b.c1, 0.012 * s);
      if (d === 2) {
        // Steppnähte senkrecht (vorn und hinten)
        for (let k = -4; k <= 4; k++) {
          for (const back of [0, PI]) {
            const a = back + k * 0.3;
            const pts: [number, number][] = [];
            for (let q = 0; q <= 6; q++) pts.push([lerp(g.hemY + 0.01 * s, bs.chestY + 0.03 * s, q / 6), a]);
            torsoLine(mb, c, pts, -0.0012 * s, [0.0012 * s, 0.001 * s], scaleRGB(b.c2, 0.85), (p) => torsoSkin(bs, p.y));
          }
        }
      }
      beltAt(mb, c, beltY, 0.03 * s, b.c3, rgb('#9a9a9a'), 0, { pouch: scaleRGB(b.c3, 1.2) });
      break;
    case 'leather_armor': {
      collarRing(mb, c, g.neckY - 0.006 * s, b.c2, 0.007 * s, 0, G_MATTE, SURF.leather);
      beltAt(mb, c, beltY, 0.034 * s, b.c2, b.c3, 0, { pouch: scaleRGB(b.c2, 1.1) });
      // Nieten (Fein: mehr Reihen) und abgesteppte Brustplatte
      const rowsN = d === 2 ? 3 : 2;
      withSurf(mb, SURF.metal, () => {
        if (d === 0) return;
        for (let r = 0; r < rowsN; r++) {
          for (let q = -2; q <= 2; q += 1) {
            const y = bs.chestY - 0.02 * s - r * (d === 2 ? 0.045 : 0.06) * s;
            const a = q * 0.32;
            const P = sectionPoint(sectionAt(st, y), a, topOff(c, y) + 0.001 * s, new THREE.Vector3());
            P.z -= 0.004 * s;
            if (d === 2) stud(mb, P, v3(Math.sin(a), 0, Math.cos(a)), 0.0042 * s, 0.0028 * s, b.c3, torsoSkin(bs, y));
            else mb.ellipsoid(P, 0.0045 * s, 0.0045 * s, 0.003 * s, 2, 5, { group: G_METAL, color: b.c3, skin: torsoSkin(bs, y) });
          }
        }
      });
      if (d === 2) leatherPanels(mb, c, scaleRGB(b.c1, 0.7));
      break;
    }
    case 'chainmail':
      collarRing(mb, c, g.neckY - 0.008 * s, b.c2, 0.011 * s);
      beltAt(mb, c, beltY, 0.032 * s, b.c3, rgb('#a8a8a8'), 0, { pouch: scaleRGB(b.c3, 1.2) });
      break;
    case 'chain_mail_heavy':
      // dicker Kettenkragen über gepolstertem Kragen
      collarRing(mb, c, g.neckY - 0.012 * s, b.c2, 0.012 * s);
      collarRing(mb, c, g.neckY - 0.028 * s, b.c1, 0.017 * s, 0.006 * s, G_METAL);
      beltAt(mb, c, beltY, 0.036 * s, b.c3, rgb('#b8b8b8'), 0, { pouch: scaleRGB(b.c3, 1.2) });
      break;
    case 'scale_mail':
      collarRing(mb, c, g.neckY - 0.008 * s, b.c2, 0.012 * s);
      if (d === 2) {
        // Lederkante am Rand der Schuppen (Saum des Oberteils)
        collarRing(mb, c, g.hemY + 0.006 * s, scaleRGB(b.c2, 0.8), 0.006 * s, 0.002 * s, G_MATTE, SURF.leather);
      }
      beltAt(mb, c, beltY, 0.036 * s, b.c3, rgb('#c8a860'));
      break;
    case 'studded_leather': {
      collarRing(mb, c, g.neckY - 0.006 * s, b.c2, 0.008 * s, 0, G_MATTE, SURF.leather);
      beltAt(mb, c, beltY, 0.034 * s, b.c2, b.c3, 0, { pouch: scaleRGB(b.c2, 1.1) });
      // Nietenraster vorn und hinten (Fern ohne)
      if (d > 0) {
        withSurf(mb, SURF.metal, () => {
          const rows = 5;
          for (let r = 0; r < rows; r++) {
            const y = lerp(bs.waistY + 0.03 * s, bs.chestY + 0.03 * s, r / (rows - 1));
            for (const back of [false, true]) {
              if (back && r === rows - 1) continue;
              const nq = back ? 2 : 3;
              for (let q = -nq; q <= nq; q++) {
                const a = (back ? PI : 0) + q * 0.3 + (r % 2 ? 0.15 : 0);
                const P = sectionPoint(sectionAt(st, y), a, topOff(c, y) + 0.001 * s, new THREE.Vector3());
                P.z -= 0.004 * s;
                if (d === 2) stud(mb, P, v3(Math.sin(a), 0, Math.cos(a)), 0.0045 * s, 0.0038 * s, b.c3, torsoSkin(bs, y));
                else mb.ellipsoid(P, 0.005 * s, 0.005 * s, 0.005 * s, 2, 4, { group: G_METAL, color: b.c3, skin: torsoSkin(bs, y) });
              }
            }
          }
        });
      }
      if (d === 2) leatherPanels(mb, c, scaleRGB(b.c1, 0.7));
      break;
    }
    case 'dress': {
      // Mieder-Schnürung (Fein mit Ösen)
      frontLacing(mb, c, bs.waistY + 0.01 * s, bs.chestY + 0.01 * s, 4, 0.13, b.c3, rgb('#c8c0a8'));
      collarRing(mb, c, g.neckY + 0.002 * s, b.c2, 0.004 * s, -0.002 * s);
      if (d === 2) {
        // Paspel am Miederrand
        collarRing(mb, c, bs.shoulderY - 0.035 * s, scaleRGB(b.c1, 0.8), 0.003 * s, 0.001 * s);
      }
      beltAt(mb, c, bs.waistY, 0.016 * s, b.c3, null, 0.002 * s, { surf: SURF.cloth });
      dressApron(mb, c, b.c2);
      break;
    }
  }
  // Schulterstücke (Lederrüstung, beschlagenes Leder; Kettenpanzer: Schulterplatten aus Metall)
  if (b.kind === 'leather_armor' || b.kind === 'studded_leather' || b.kind === 'chain_mail_heavy') shoulderPieces(mb, c);
}

/** Vorderkante langer Gewänder: senkrechte Borte/Leiste von der Brust bis yEnd (Standard: Saum) */
function robeFront(mb: MeshBuilder, c: BodyBuildCtx, col: RGB, w: number, surf: number, yEnd?: number): void {
  const { bs, g, st } = c;
  const s = bs.s;
  const y0 = g.neckY - 0.01 * s;
  const y1 = yEnd ?? (g.skirt ? g.skirt.hem + 0.002 * s : bs.hipY);
  const N = 26;
  const path: [number, number][] = [];
  for (let q = 0; q <= N; q++) path.push([lerp(y0, y1, q / N), 0]);
  // am Gürtel unterbrechungsfrei: Zeilen knapp über und unter der Naht
  path.push([g.beltY + 0.001 * s, 0], [g.beltY - 0.001 * s, 0]);
  path.sort((p, q) => q[0] - p[0]);
  const skinOf = (p: THREE.Vector3) => (p.y > g.beltY ? torsoSkin(bs, p.y) : skirtSkin(c, p.x, p.y, g.skirt?.hem ?? bs.kneeY));
  withSurf(mb, surf, () => {
    if (surf === SURF.fur) {
      const mid = path.filter(([y]) => y >= y1).map(([y]) => clothPoint(c, y, 0, 0.002 * s, new THREE.Vector3()));
      mb.sweep(mid, [[w, 0.0062 * s]], 7, { color: col, skins: mid.map(skinOf), up: v3(1, 0, 0), jitter: 0.1, capStart: true });
    } else ribbon(mb, c, path.filter(([y]) => y >= y1), w, 0.0022 * s, 0.0008 * s, col, skinOf, { cols: 6 });
  });
}

/** Leder: abgesteppte Platten (Brustplatte, Rücken) als Ziernähte (Fein) */
function leatherPanels(mb: MeshBuilder, c: BodyBuildCtx, col: RGB): void {
  const { bs, g } = c;
  const s = bs.s;
  const skF = (p: THREE.Vector3) => torsoSkin(bs, p.y);
  const r: [number, number] = [0.0012 * s, 0.001 * s];
  withSurf(mb, SURF.leather, () => {
    for (const back of [0, PI]) {
      // Rahmen der Platte: oben unter dem Kragen, seitlich, unten über dem Gürtel
      const yT = g.neckY - 0.045 * s, yB = bs.waistY + 0.02 * s;
      const w = 0.95;
      const loop: [number, number][] = [];
      for (let q = 0; q <= 4; q++) loop.push([yT, back - w + (2 * w * q) / 4]);
      for (let q = 1; q <= 4; q++) loop.push([lerp(yT, yB, q / 4), back + w]);
      for (let q = 1; q <= 4; q++) loop.push([yB, back + w - (2 * w * q) / 4]);
      for (let q = 1; q <= 4; q++) loop.push([lerp(yB, yT, q / 4), back - w]);
      torsoLine(mb, c, loop, 0.0005 * s, r, col, skF);
    }
    // Riemen über den Schultern mit Schnalle vorn
    for (const sd of [1, -1]) {
      const pts: [number, number][] = [];
      for (let q = 0; q <= 6; q++) pts.push([lerp(bs.chestY + 0.02 * s, bs.shoulderY + 0.005 * s, q / 6), sd * lerp(0.55, 1.4, q / 6)]);
      for (let q = 1; q <= 5; q++) pts.push([lerp(bs.shoulderY + 0.005 * s, bs.chestY - 0.01 * s, q / 5), sd * lerp(1.4, PI - 0.55, q / 5)]);
      torsoLine(mb, c, pts, 0.002 * s, [0.0022 * s, 0.009 * s], scaleRGB(col, 0.9), skF, { seg: 3 });
      const P = sectionPoint(sectionAt(c.st, bs.chestY + 0.02 * s), sd * 0.55, topOff(c, bs.chestY + 0.02 * s) + 0.0045 * s, new THREE.Vector3());
      P.z -= 0.004 * s;
      buckle(mb, P, v3(Math.sin(sd * 0.55), 0, Math.cos(sd * 0.55)), 0.014 * s, rgb('#a89878'), torsoSkin(bs, P.y), s);
    }
  });
}

/** Latzschürze der Handwerker (Leder): Latz am Rumpf, Rockteil vor den Beinen, Nackenband, Tasche (Fein) */
function apron(mb: MeshBuilder, c: BodyBuildCtx, col: RGB, col3: RGB): void {
  const { bs, g, st } = c;
  const s = bs.s;
  const d = mb.detail;
  const rows: number[] = [];
  const yTopA = bs.chestY + 0.04 * s;
  const yBot = bs.kneeY + 0.06 * s;
  const N = tierOf(mb, 5, 10, 16);
  for (let q = 0; q <= N; q++) rows.push(lerp(yTopA, yBot, q / N));
  const cols = tierOf(mb, 5, 9, 15);
  const aw = (y: number) => (y > bs.waistY ? 0.58 : 0.95);
  const sk = (_i: number, _j: number, x: number, y: number): SkinW => {
    if (y > bs.hipY) return torsoSkin(bs, y);
    return skirtSkin(c, x, y, yBot);
  };
  const sec: Section = { y: 0, rx: 0, zf: 0, zb: 0, n: 2, bust: 0 };
  const apronPoint = (y: number, a: number, off: number, out: THREE.Vector3) => {
    // Oberhalb des Rocks am Rumpf, darunter vor dem Rock
    sectionAt(st, Math.max(y, bs.crotchY + 0.005 * s), sec);
    sectionPoint(sec, a, topOff(c, y) + off, out);
    if (g.skirt && y < g.skirt.top) {
      const r = skirtSection(c, y);
      const low = smoothstep(bs.crotchY, bs.kneeY, y);
      const f = 1.045 + 0.03 * low;
      const ex = 2 / 2.3;
      const px = Math.sign(Math.sin(a)) * Math.pow(Math.abs(Math.sin(a)), ex);
      const pz = Math.pow(Math.abs(Math.cos(a)), ex);
      const zz = pz * (r.zf * f + off * 1.5 + 0.012 * s * low);
      out.set(px * (r.rx * f + off), y, Math.max(zz, out.z));
    }
    // Abstand zum Hemd: dessen Ecken liegen zwischen denen der Schürze und stachen sonst als helle Rauten durch
    out.z += (d === 2 ? 0.001 : 0.004) * s;
    out.y = y;
    return out;
  };
  withSurf(mb, SURF.leather, () => {
    mb.grid(rows.length, cols, false, (i, j, out) => apronPoint(rows[i], ((j / (cols - 1)) * 2 - 1) * aw(rows[i]), 0.008 * s, out), {
      color: d === 2
        ? (i, j, _x, _y, _z, out) => {
            // Abnutzung: Mitte heller, Ränder dunkler
            const u = Math.abs((j / (cols - 1)) * 2 - 1);
            const k = 1.04 - 0.12 * u * u - 0.05 * Math.sin(i * 1.7 + j * 2.3);
            out[0] = col[0] * k;
            out[1] = col[1] * k;
            out[2] = col[2] * k;
          }
        : col,
      skin: sk,
      jitter: 0.04,
      uvTile: 0.03,
    });
    // Rückseite der Schürze (dunkler; Fern ohne)
    if (d > 0) {
      mb.grid(rows.length, d === 2 ? 9 : cols, false, (i, j, out) => apronPoint(rows[i], ((j / ((d === 2 ? 9 : cols) - 1)) * 2 - 1) * aw(rows[i]), 0.005 * s, out), {
        color: scaleRGB(col, 0.55),
        skin: sk,
        orient: -1,
      });
    }
    // Träger: von den Ecken des Latzes über die Schultern in den Nacken
    for (const side of [1, -1]) {
      const path: [number, number][] = [];
      const n = tierOf(mb, 3, 5, 9);
      const yS = bs.shoulderY + 0.024 * s;
      for (let q = 0; q <= n; q++) path.push([lerp(yTopA - 0.012 * s, yS, Math.sin((q / n) * PI * 0.5)), side * lerp(aw(yTopA) * 0.88, 1.32, Math.pow(q / n, 1.5))]);
      for (let q = 1; q <= n; q++) path.push([lerp(yS, bs.shoulderY - 0.03 * s, Math.pow(q / n, 1.4)), side * lerp(1.32, PI, Math.pow(q / n, 0.8))]);
      ribbon(mb, c, path, 0.0105 * s, 0.0026 * s, 0.0085 * s, scaleRGB(col, 0.92), (p) => torsoSkin(bs, p.y), { cols: d === 2 ? 7 : 4 });
    }
    if (d === 2) {
      // Saumnaht rundum und aufgesetzte Tasche mit Naht
      const edge: THREE.Vector3[] = [];
      const lift = 0.0094 * s;
      for (let i = 0; i < rows.length; i++) edge.push(apronPoint(rows[i], -aw(rows[i]) * 0.94, lift, new THREE.Vector3()));
      for (let j = 1; j < cols - 1; j++) edge.push(apronPoint(yBot + 0.012 * s, (((j / (cols - 1)) * 2 - 1) * 0.94) * aw(yBot), lift, new THREE.Vector3()));
      for (let i = rows.length - 1; i >= 0; i--) edge.push(apronPoint(rows[i], aw(rows[i]) * 0.94, lift, new THREE.Vector3()));
      mb.sweep(edge, [[0.0011 * s, 0.0009 * s]], 3, { color: mix(col, rgb('#e0d0a8'), 0.3), skins: edge.map((p) => (p.y > bs.hipY ? torsoSkin(bs, p.y) : skirtSkin(c, p.x, p.y, yBot))) });
      // Tasche (rechteckig, vorn unterhalb der Taille)
      const yT = bs.hipY - 0.02 * s, yB2 = bs.hipY - 0.13 * s;
      const pk: THREE.Vector3[][] = [];
      for (let i = 0; i <= 3; i++) {
        const y = lerp(yT, yB2, i / 3);
        const row: THREE.Vector3[] = [];
        for (let j = 0; j <= 4; j++) row.push(apronPoint(y, lerp(-0.42, 0.18, j / 4) * aw(y), 0.0115 * s, new THREE.Vector3()));
        pk.push(row);
      }
      mb.grid(4, 5, false, (i, j, out) => out.copy(pk[i][j]), { color: scaleRGB(col, 0.88), skin: (_i, _j, x, y) => skirtSkin(c, x, y, yBot) });
      const top = pk[0];
      mb.sweep(top, [[0.0016 * s, 0.0016 * s]], 3, { color: scaleRGB(col, 0.7), skins: top.map((p) => skirtSkin(c, p.x, p.y, yBot)) });
      // Werkzeugstiel in der Tasche
      const h0 = pk[1][1].clone().add(v3(0, 0.02 * s, 0.004 * s));
      withSurf(mb, SURF.wood, () => mb.sweep([h0.clone().add(v3(0, -0.04 * s, -0.002 * s)), h0.clone().add(v3(0.004 * s, 0.03 * s, 0.002 * s))], [[0.005 * s, 0.005 * s]], 5, { color: rgb('#8a6a42'), skin: skirtSkin(c, h0.x, h0.y, yBot), capEnd: true }));
    }
  });
  beltAt(mb, c, bs.waistY, 0.016 * s, col3, null, 0.009 * s, { surf: SURF.leather });
}

/** Schürze auf dem Kleid (Stoff), Fein mit Saumnaht und Bindebändern */
function dressApron(mb: MeshBuilder, c: BodyBuildCtx, col: RGB): void {
  const { bs, g } = c;
  const s = bs.s;
  const d = mb.detail;
  const sk = g.skirt!;
  const rows: number[] = [];
  const yTop = bs.waistY - 0.01 * s;
  const yBot = lerp(sk.hem, bs.kneeY, 0.35);
  const N = tierOf(mb, 4, 8, 12);
  for (let q = 0; q <= N; q++) rows.push(lerp(yTop, yBot, q / N));
  const cols = tierOf(mb, 5, 9, 17);
  const skirtR = (y: number, a: number) => {
    const r = skirtSection(c, y);
    const ex = 2 / 2.3;
    const px = Math.sign(Math.sin(a)) * Math.pow(Math.abs(Math.sin(a)), ex);
    const pz = Math.pow(Math.abs(Math.cos(a)), ex);
    return { x: px * r.rx * 1.045, z: pz * r.zf * 1.045 };
  };
  const skinFn = (_i: number, _j: number, x: number, y: number): SkinW => skirtSkin(c, x, y, sk.hem);
  const pos = (y: number, u: number, pass: number, out: THREE.Vector3) => {
    const a = u * 0.62;
    const p = skirtR(y, a);
    const famp = d === 2 ? 0.045 : 0.035;
    const fold = d === 0 ? 1 : 1 + famp * Math.max(0, Math.sin(a * (d === 2 ? 11 : 9))) * smoothstep(yTop, yBot, y);
    return out.set(p.x * fold, y, p.z * fold + (pass ? 0.005 : 0.008) * s - 0.004 * s);
  };
  withSurf(mb, SURF.cloth, () => {
    for (const pass of d === 0 ? [0] : [0, 1]) {
      mb.grid(rows.length, cols, false, (i, j, out) => pos(rows[i], (j / (cols - 1)) * 2 - 1, pass, out), {
        color: pass ? scaleRGB(col, 0.6) : col,
        skin: skinFn,
        orient: pass ? -1 : 1,
        jitter: 0.03,
        uvTile: 0.03,
      });
    }
    if (d === 2) {
      // Saumnaht unten und an den Seiten
      const edge: THREE.Vector3[] = [];
      for (let i = 0; i < rows.length; i++) edge.push(pos(rows[i], -0.96, -1, new THREE.Vector3()));
      for (let j = 1; j < cols - 1; j++) edge.push(pos(yBot + 0.012 * s, ((j / (cols - 1)) * 2 - 1) * 0.96, -1, new THREE.Vector3()));
      for (let i = rows.length - 1; i >= 0; i--) edge.push(pos(rows[i], 0.96, -1, new THREE.Vector3()));
      for (const p of edge) p.z += 0.0035 * s;
      mb.sweep(edge, [[0.001 * s, 0.001 * s]], 3, { color: scaleRGB(col, 0.82), skins: edge.map((p) => skirtSkin(c, p.x, p.y, sk.hem)) });
      // Schleife der Bindebänder am Rücken
      const P = sectionPoint(sectionAt(c.st, bs.waistY), PI, topOff(c, bs.waistY) + 0.012 * s, new THREE.Vector3());
      P.z -= 0.004 * s;
      const skB = torsoSkin(bs, bs.waistY);
      for (const sd of [1, -1]) mb.ellipsoid(P.clone().add(v3(sd * 0.022 * s, 0.004 * s, -0.004 * s)), 0.022 * s, 0.012 * s, 0.006 * s, 3, 7, { color: col, skin: skB });
      for (const sd of [1, -1]) {
        const a = P.clone().add(v3(sd * 0.006 * s, -0.006 * s, 0));
        mb.sweep([a, a.clone().add(v3(sd * 0.012 * s, -0.09 * s, -0.008 * s))], [[0.0016 * s, 0.009 * s]], 3, { color: col, skins: [skB, skin1(B.HIPS)], up: v3(0, 0, 1) });
      }
    }
  });
}

/** Schulterstücke und Armschienen (Lederrüstungen) bzw. Schulterplatten (schwerer Kettenpanzer) */
function shoulderPieces(mb: MeshBuilder, c: BodyBuildCtx): void {
  const { bs, g } = c;
  const s = bs.s;
  const d = mb.detail;
  const b = c.o.body!;
  const plate = b.kind === 'chain_mail_heavy';
  const pg = plate ? G_METAL : G_MATTE;
  const pc0 = plate ? mix(b.c1, [1, 1, 1], 0.12) : b.c1;
  const pc1 = plate ? scaleRGB(b.c1, 0.85) : b.c2;
  const rowsN = tierOf(mb, 3, 4, 7);
  const colsN = tierOf(mb, 6, 9, 17);
  const layers = tierOf(mb, 2, 3, plate ? 4 : 3);
  withSurf(mb, plate ? SURF.metal : SURF.leather, () => {
    for (const side of [1, -1]) {
      const x = side * bs.shoulderX;
      const y0 = bs.shoulderY;
      const G = armGeom(bs, side);
      // Geschübe: überlappende Schienen, die dem Schulterbogen folgen; die oberste liegt außen
      const dA = -0.55 * G.rD, dB = G.dBend * 1.25;
      const step = (dB - dA) / (layers + 0.6);
      // unter Umhang oder Gugel ist nur die unterste Schiene zu sehen
      const covered = !!c.o.cloak || c.o.head?.kind === 'hood';
      for (let layer = layers - 1; layer >= (covered ? layers - 1 : 0); layer--) {
        const d0 = dA + layer * step, d1 = d0 + step * 1.6;
        const lift = g.sleeveOff + (0.0075 + 0.0034 * (layers - 1 - layer)) * s;
        const P = (i: number, j: number, inset: number, out: THREE.Vector3) => {
          const t = i / (rowsN - 1);
          const u = (j / (colsN - 1)) * 2 - 1;
          // Unterkante leicht ausgestellt und in der Mitte tiefer gezogen
          const dd = lerp(d0, d1 + 0.012 * s * (1 - u * u), t);
          const r = armRadius(G, dd) + lift - inset + 0.0055 * s * t * t;
          return armPoint(G, dd, u * lerp(1.12, 1.42, layer / Math.max(1, layers - 1)), r, out);
        };
        const skinP = (i: number): SkinW => armSkin(G, lerp(d0, d1, i / (rowsN - 1)));
        const col = layer % 2 ? pc1 : pc0;
        mb.grid(rowsN, colsN, false, (i, j, out) => P(i, j, 0, out), { group: pg, color: col, skin: skinP, uvTile: plate ? 0 : 0.03 });
        if (d > 0) mb.grid(3, 7, false, (i, j, out) => P((i / 2) * (rowsN - 1), (j / 6) * (colsN - 1), 0.003 * s, out), { color: scaleRGB(pc1, 0.5), skin: (i) => skinP((i / 2) * (rowsN - 1)), orient: -1 });
        if (d === 2) {
          // umlaufender Wulst und Nieten an den Enden
          const rim: THREE.Vector3[] = [];
          for (let i = 0; i < rowsN; i++) rim.push(P(i, 0, -0.0006 * s, new THREE.Vector3()));
          for (let j = 1; j < colsN; j++) rim.push(P(rowsN - 1, j, -0.0006 * s, new THREE.Vector3()));
          for (let i = rowsN - 2; i >= 0; i--) rim.push(P(i, colsN - 1, -0.0006 * s, new THREE.Vector3()));
          mb.sweep(rim, [[0.0023 * s, 0.0023 * s]], 5, { group: pg, color: plate ? mix(col, [1, 1, 1], 0.14) : scaleRGB(col, 0.78), skin: skinP(rowsN - 1) });
          for (const j of [1, (colsN - 1) / 2, colsN - 2]) {
            const p = P(rowsN - 2.4, j, -0.0006 * s, new THREE.Vector3());
            const q = P(rowsN - 2.4, j, -0.012 * s, new THREE.Vector3());
            stud(mb, p, q.sub(p).normalize(), 0.0042 * s, 0.0026 * s, plate ? mix(pc0, [1, 1, 1], 0.3) : rgb('#b8a070'), skinP(rowsN - 2));
          }
        }
      }
      if (plate) continue;
      // Armschiene (Fein: mit Schnürung und Kantenwulst)
      const FA = side === 1 ? B.L_FARM : B.R_FARM;
      const yE = y0 - bs.uArm;
      const n = d === 2 ? 6 : 4;
      const rings: Ring[] = [];
      for (let q = 0; q < n; q++) {
        const t = 0.3 + (q / (n - 1)) * 0.6;
        const y = yE - bs.fArm * t;
        const r = lerp(bs.rFArm, bs.rWrist, (t - 0.3) / 0.6) + 0.012 * s;
        rings.push({ c: v3(x, y, -0.012 * s), u: v3(1, 0, 0), v: v3(0, 0, 1), ru: r, rv: r * 1.08 });
      }
      mb.tube(rings, tierOf(mb, 6, 10, 16), { color: b.c2, skin: skin1(FA), uvTile: 0.03 });
      if (d === 2) {
        for (const q of [0, n - 1]) {
          const rr = rings[q];
          mb.tube([0, 1, 2].map((k) => ({ ...rr, c: rr.c.clone().add(v3(0, (k - 1) * 0.003 * s, 0)), ru: rr.ru + (k === 1 ? 0.0025 : 0.0005) * s, rv: rr.rv + (k === 1 ? 0.0025 : 0.0005) * s })), 16, { color: scaleRGB(b.c2, 0.8), skin: skin1(FA) });
        }
        // Schnürung an der Innenseite
        const lace: THREE.Vector3[] = [];
        for (let k = 0; k <= 8; k++) {
          const t = 0.34 + (k / 8) * 0.52;
          const y = yE - bs.fArm * t;
          const r = lerp(bs.rFArm, bs.rWrist, (t - 0.3) / 0.6) + 0.0135 * s;
          const a = (side > 0 ? PI : 0) + (k % 2 ? 0.2 : -0.2);
          lace.push(v3(x + Math.cos(a) * r, y, -0.012 * s + Math.sin(a) * r * 1.08));
        }
        mb.sweep(lace, [[0.0012 * s, 0.0012 * s]], 3, { color: rgb('#2a1a10'), skin: skin1(FA) });
      }
    }
  });
}
