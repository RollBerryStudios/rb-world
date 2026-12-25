import * as THREE from 'three';
import { clamp, mulberry32, smoothstep } from '../../core/math';
import { GeoAcc, blade, blob, col, tube, v3, vnoise3, type V3 } from './plantgeo';

export { GeoAcc, vnoise3 } from './plantgeo';
export { birchTree, bushGeometry, firTree, oakTree, type TreeGeo } from './trees';

/**
 * Bodenpflanzen, Feldfrüchte, Pilze und Felsen (Vertexfarben, Attribut `aVeg` für Wind/Tönung). Bäume und Büsche
 * stehen in `trees.ts`. Ursprung am Fuß (y = 0), für InstancedMesh gedacht.
 */

export function fernGeometry(seed: number): THREE.BufferGeometry {
  const rnd = mulberry32(seed * 41 + 3);
  const acc = new GeoAcc();
  acc.hasUv = true;
  const fronds = 9;
  for (let i = 0; i < fronds; i++) {
    const a = (i / fronds) * Math.PI * 2 + rnd() * 0.5;
    const len = 0.75 + rnd() * 0.35;
    const out = v3(Math.cos(a), 0, Math.sin(a));
    const side = v3(-out.z, 0, out.x);
    const w = 0.34;
    const segs = 4;
    const lift = 0.55 + rnd() * 0.25;
    const ids: [number, number][] = [];
    for (let s = 0; s <= segs; s++) {
      const t = s / segs;
      // Bogen: steigt auf, neigt sich nach außen und unten
      const p = out.clone().multiplyScalar(len * t).add(v3(0, Math.sin(t * Math.PI * 0.85) * lift * len * 0.75 - t * t * 0.1, 0));
      const twist = (rnd() - 0.5) * 0.15;
      const sd = side.clone().add(v3(0, twist, 0)).normalize();
      const nrm = v3(0, 1, 0).lerp(out, 0.2).normalize();
      const c = new THREE.Color(0.75 + t * 0.35, 0.78 + t * 0.32, 0.72 + t * 0.3);
      const sw = Math.pow(t, 1.3) * 0.9;
      const ia = acc.vert(p.clone().addScaledVector(sd, -w / 2), nrm, c, sw, 1, 0, t);
      const ib = acc.vert(p.clone().addScaledVector(sd, w / 2), nrm, c, sw, 1, 1, t);
      ids.push([ia, ib]);
    }
    for (let s = 0; s < segs; s++) {
      const [a0, b0] = ids[s], [a1, b1] = ids[s + 1];
      acc.idx.push(a0, b0, a1, b0, b1, a1);
    }
  }
  return acc.build();
}

/**
 * Felsen: unterteilte Kugel, von Bruchebenen gekappt, mit Bänken und Buckeln. Seit Version 3.0 fein genug für gerundete
 * Kanten (`detail` Unterteilungen je Kante); Körnung, Risse und Moos kommen aus dem Material (`stone.ts`).
 */
export function rockGeometry(seed: number, big: boolean, detail = big ? 8 : 2): THREE.BufferGeometry {
  const rnd = mulberry32(seed * 19 + 1);
  const s = seed * 3.7;
  const stretch = v3(1.15 + rnd() * 0.35, big ? 0.62 + rnd() * 0.2 : 0.55 + rnd() * 0.2, 0.85 + rnd() * 0.3);
  // Schnittebenen für kantige Bruchflächen
  const planes: { n: V3; o: number }[] = [];
  for (let k = 0; k < 9; k++) {
    const a = rnd() * Math.PI * 2;
    const el = k === 0 ? 1.35 : (rnd() - 0.25) * 1.1;
    planes.push({ n: v3(Math.cos(a) * Math.cos(el), Math.sin(el), Math.sin(a) * Math.cos(el)).normalize(), o: k === 0 ? 0.62 : 0.66 + rnd() * 0.2 });
  }
  const at = (d: V3): V3 => {
    const p = d.clone().multiplyScalar(1 + 0.2 * vnoise3(d.x * 1.4 + s, d.y * 1.4, d.z * 1.4 - s) + 0.06 * vnoise3(d.x * 4 - s, d.y * 4 + s, d.z * 4));
    for (const pl of planes) {
      const k = p.dot(pl.n) - pl.o;
      // weiche Kante: der Schnitt setzt über 6 cm ein
      if (k > -0.06) p.addScaledVector(pl.n, -(k > 0.06 ? k : ((k + 0.06) * (k + 0.06)) / 0.24) * 0.94);
    }
    // Bankung: waagerechte Absätze, dazu kleine Buckel
    const ledge = Math.sin(p.y * 9 + vnoise3(p.x * 1.3, s, p.z * 1.3) * 3.5);
    p.multiplyScalar(1 + 0.022 * ledge + 0.03 * vnoise3(p.x * 5.5 + s, p.y * 5.5, p.z * 5.5));
    return p.multiply(stretch);
  };
  const ico = new THREE.IcosahedronGeometry(1, detail).getAttribute('position');
  const ids = new Map<string, number>();
  const dirs: V3[] = [];
  const idx: number[] = [];
  for (let i = 0; i < ico.count; i++) {
    const d = v3(ico.getX(i), ico.getY(i), ico.getZ(i)).normalize();
    const key = `${d.x.toFixed(4)},${d.y.toFixed(4)},${d.z.toFixed(4)}`;
    let q = ids.get(key);
    if (q === undefined) {
      ids.set(key, (q = dirs.length));
      dirs.push(d);
    }
    idx.push(q);
  }
  const pos = dirs.map(at);
  let minY = Infinity;
  for (const p of pos) minY = Math.min(minY, p.y);
  const sink = minY + (big ? 0.28 : 0.22) * stretch.y;
  const acc = new GeoAcc();
  const gray = col(big ? '#96918a' : '#98928a');
  const warm = col('#a08f78');
  const dark = col('#6a645c');
  const t1 = v3(0, 0, 0), t2 = v3(0, 0, 0);
  dirs.forEach((d, i) => {
    // Normale aus der Form selbst (Nachbarpunkte), nicht aus den Dreiecken: beide Stufen schattieren gleich
    t1.set(d.y, -d.x, 0);
    if (t1.lengthSq() < 0.05) t1.set(0, d.z, -d.y);
    t1.normalize();
    t2.crossVectors(d, t1);
    const e = 0.05;
    const a = at(d.clone().addScaledVector(t1, e).normalize()).sub(at(d.clone().addScaledVector(t1, -e).normalize()));
    const b = at(d.clone().addScaledVector(t2, e).normalize()).sub(at(d.clone().addScaledVector(t2, -e).normalize()));
    const n = a.cross(b).normalize();
    if (n.dot(d) < 0) n.negate();
    const p = pos[i].clone().setY(pos[i].y - sink);
    const fc = gray.clone().lerp(warm, 0.5 + 0.5 * vnoise3(p.x * 1.1 + s, p.y * 1.1, p.z * 1.1));
    // am Boden und an Unterseiten dunkler (Schmutz, wenig Himmel)
    fc.lerp(dark, Math.min(1, smoothstep(0.25, -0.5, n.y) * 0.5 + smoothstep(0.3, 0, p.y) * 0.5));
    acc.vert(p, n, fc, 0, 0);
  });
  for (let i = 0; i < idx.length; i += 3) acc.idx.push(idx[i], idx[i + 1], idx[i + 2]);
  return acc.build();
}

/** Grasbüschel; `segs` = Abschnitte je Halm (Fernstufe: 1 → ein Dreieck je Halm) */
export function grassTuftGeometry(seed: number, blades = 7, segs = 2): THREE.BufferGeometry {
  const rnd = mulberry32(seed * 11 + 2);
  const acc = new GeoAcc();
  for (let i = 0; i < blades; i++) {
    // Halme über die Fläche des Büschels verteilt (nicht aus einem Punkt): benachbarte Büschel wachsen zur Wiese zusammen
    const a = (i / blades) * Math.PI * 2 + rnd() * 0.9;
    const r = Math.sqrt((i + 0.4) / blades) * 0.4;
    const root = v3(Math.cos(a) * r, -0.04, Math.sin(a) * r);
    const da = a + (rnd() - 0.5) * 2.2;
    const dir = v3(Math.cos(da), 0, Math.sin(da));
    const h = (0.5 + rnd() * 0.55) * (1.1 - r * 0.6);
    const w = (0.075 + rnd() * 0.035) * (segs < 2 ? 1.75 : 1);
    const warm = rnd() * 0.12;
    // Halmgrund in Bodenfarbe, Spitzen heller und wärmer
    blade(acc, root, dir, h, w, 0.22 + rnd() * 0.5, segs, (t) => new THREE.Color(0.92 + t * (0.3 + warm), 0.94 + t * 0.28, 0.88 + t * 0.06), 1, 1);
  }
  return acc.build();
}

/** Blüte als Stern aus `petals` Drachenform-Blättern (leicht gewölbt), Mitte gelb, Blätter getönt (aVeg.y = 1) */
function flowerHead(acc: GeoAcc, top: V3, pr: number, petals: number, cup: number, center: THREE.Color, sw: number, phase: number) {
  const up = v3(0, 1, 0);
  const ic = acc.vert(top.clone().add(v3(0, 0.01, 0)), up, center, sw, 0);
  const w = Math.PI / petals;
  for (let k = 0; k < petals; k++) {
    const pa = (k / petals) * Math.PI * 2 + phase;
    const L = acc.vert(top.clone().add(v3(Math.cos(pa - w * 0.75) * pr * 0.55, cup * 0.4, Math.sin(pa - w * 0.75) * pr * 0.55)), up, new THREE.Color(0.92, 0.92, 0.92), sw, 1);
    const T = acc.vert(top.clone().add(v3(Math.cos(pa) * pr, cup, Math.sin(pa) * pr)), up, new THREE.Color(1.04, 1.04, 1.04), sw, 1);
    const R = acc.vert(top.clone().add(v3(Math.cos(pa + w * 0.75) * pr * 0.55, cup * 0.4, Math.sin(pa + w * 0.75) * pr * 0.55)), up, new THREE.Color(0.92, 0.92, 0.92), sw, 1);
    acc.tri(ic, L, T, up);
    acc.tri(ic, T, R, up);
  }
}

/** Wiesenblumen-Büschel: Blattrosette, mehrere Stängel mit fünfzähligen Sternblüten */
export function flowerGeometry(seed: number): THREE.BufferGeometry {
  const rnd = mulberry32(seed * 23 + 9);
  const acc = new GeoAcc();
  const stemC = col('#4f7a2e');
  const center = col('#e8c040');
  // Blätter
  for (let i = 0; i < 4; i++) {
    const a = rnd() * Math.PI * 2;
    blade(acc, v3(0, 0, 0), v3(Math.cos(a), 0, Math.sin(a)), 0.16 + rnd() * 0.08, 0.05, 0.5, 2, (t) => stemC.clone().multiplyScalar(0.7 + t * 0.4), 0.6, 0);
  }
  const heads = 5;
  for (let i = 0; i < heads; i++) {
    const a = (i / heads) * Math.PI * 2 + rnd() * 0.8;
    const r = 0.03 + rnd() * 0.14;
    const h = 0.22 + rnd() * 0.24;
    const top = v3(Math.cos(a) * r, h, Math.sin(a) * r);
    // Stängel (schmaler Streifen)
    blade(acc, v3(Math.cos(a) * r * 0.4, 0, Math.sin(a) * r * 0.4), v3(Math.cos(a), 0, Math.sin(a)), h, 0.018, 0.15, 1, () => stemC, 0.9, 0);
    flowerHead(acc, top, 0.06 + rnd() * 0.03, 5, 0.012 + rnd() * 0.012, center, 0.9, rnd() * 6.3);
  }
  return acc.build();
}

/** Blütenkerze (Lupine/Fingerhut-artig): zwei Ähren aus Quirlen kleiner Blüten über einer Blattrosette */
export function flowerSpikeGeometry(seed: number): THREE.BufferGeometry {
  const rnd = mulberry32(seed * 31 + 17);
  const acc = new GeoAcc();
  const stemC = col('#4a7230');
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + rnd() * 0.5;
    blade(acc, v3(0, 0, 0), v3(Math.cos(a), 0, Math.sin(a)), 0.2 + rnd() * 0.08, 0.06, 0.6, 2, (t) => stemC.clone().multiplyScalar(0.65 + t * 0.45), 0.5, 0);
  }
  for (let sIdx = 0; sIdx < 2; sIdx++) {
    const a = rnd() * Math.PI * 2;
    const base = v3(Math.cos(a) * 0.05 * sIdx, 0, Math.sin(a) * 0.05 * sIdx);
    const h = 0.5 + rnd() * 0.25 - sIdx * 0.1;
    const dir = v3(Math.cos(a), 0, Math.sin(a));
    blade(acc, base, dir, h, 0.022, 0.08, 1, () => stemC, 0.9, 0);
    const whorls = 4;
    for (let w = 0; w < whorls; w++) {
      const t = 0.45 + (w / whorls) * 0.5;
      const c = base.clone().add(v3(0, h * t, 0)).addScaledVector(dir, 0.08 * h * t * t);
      const pr = 0.055 * (1 - t * 0.55);
      const sw = Math.pow(t, 1.5) * 0.95;
      const up = v3(0, 1, 0);
      const ic = acc.vert(c, up, new THREE.Color(0.8, 0.8, 0.8), sw, 1);
      for (let k = 0; k < 3; k++) {
        const pa = (k / 3) * Math.PI * 2 + w * 1.1;
        const ox = Math.cos(pa), oz = Math.sin(pa);
        const L = acc.vert(c.clone().add(v3(ox * pr * 0.5 - oz * pr * 0.45, -pr * 0.3, oz * pr * 0.5 + ox * pr * 0.45)), up, new THREE.Color(0.95, 0.95, 0.95), sw, 1);
        const T = acc.vert(c.clone().add(v3(ox * pr, pr * 0.7, oz * pr)), up, new THREE.Color(1.05, 1.05, 1.05), sw, 1);
        const R = acc.vert(c.clone().add(v3(ox * pr * 0.5 + oz * pr * 0.45, -pr * 0.3, oz * pr * 0.5 - ox * pr * 0.45)), up, new THREE.Color(0.95, 0.95, 0.95), sw, 1);
        acc.tri(ic, L, T, up);
        acc.tri(ic, T, R, up);
      }
    }
  }
  return acc.build();
}

export function mushroomGeometry(seed: number): THREE.BufferGeometry {
  const rnd = mulberry32(seed * 29 + 4);
  const acc = new GeoAcc();
  const stemC = col('#e8e0cc');
  const n = 2 + Math.floor(rnd() * 3);
  for (let i = 0; i < n; i++) {
    const a = rnd() * Math.PI * 2;
    const d = i === 0 ? 0 : 0.06 + rnd() * 0.1;
    const s = (i === 0 ? 1 : 0.55 + rnd() * 0.35) * 1.45;
    const base = v3(Math.cos(a) * d, 0, Math.sin(a) * d);
    const h = 0.12 * s;
    const tilt = v3((rnd() - 0.5) * 0.04, 0, (rnd() - 0.5) * 0.04);
    tube(acc, [base.clone().add(v3(0, -0.02, 0)), base.clone().add(v3(0, h, 0)).add(tilt)], [0.018 * s, 0.014 * s], {
      radial: 6,
      color: () => stemC.clone(),
      sway: () => 0,
    });
    // Hut
    const top = base.clone().add(v3(0, h, 0)).add(tilt);
    const capR = 0.055 * s;
    const rings = 3, seg = 8;
    const ringIds: number[][] = [];
    for (let r = 0; r <= rings; r++) {
      const phi = (r / rings) * Math.PI * 0.5;
      const ids: number[] = [];
      for (let k = 0; k <= seg; k++) {
        const th = (k / seg) * Math.PI * 2;
        const dir = v3(Math.cos(th) * Math.cos(phi), Math.sin(phi), Math.sin(th) * Math.cos(phi));
        const p = top.clone().add(v3(dir.x * capR, dir.y * capR * 0.75 - capR * 0.1, dir.z * capR));
        ids.push(acc.vert(p, dir, new THREE.Color(1, 1, 1), 0, 1));
      }
      ringIds.push(ids);
    }
    for (let r = 0; r < rings; r++) {
      for (let k = 0; k < seg; k++) {
        const hint = v3(0, 1, 0);
        const a0 = ringIds[r][k], a1 = ringIds[r][k + 1], b0 = ringIds[r + 1][k], b1 = ringIds[r + 1][k + 1];
        const pa = v3(acc.p[a0 * 3], acc.p[a0 * 3 + 1], acc.p[a0 * 3 + 2]).sub(top);
        hint.copy(pa);
        acc.tri(a0, a1, b0, hint);
        if (r < rings - 1) acc.tri(a1, b1, b0, hint);
      }
    }
    // Unterseite (Lamellen)
    const gill = col('#d8ccb0');
    const ci = acc.vert(top.clone().add(v3(0, -capR * 0.05, 0)), v3(0, -1, 0), gill, 0, 0);
    for (let k = 0; k < seg; k++) {
      const pa = ringIds[0][k], pb = ringIds[0][k + 1];
      const ia = acc.vert(v3(acc.p[pa * 3], acc.p[pa * 3 + 1], acc.p[pa * 3 + 2]), v3(0, -1, 0), gill, 0, 0);
      const ib = acc.vert(v3(acc.p[pb * 3], acc.p[pb * 3 + 1], acc.p[pb * 3 + 2]), v3(0, -1, 0), gill, 0, 0);
      acc.tri(ci, ia, ib, v3(0, -1, 0));
    }
    // Tupfen
    for (let k = 0; k < 4; k++) {
      const th = rnd() * Math.PI * 2, ph = 0.35 + rnd() * 0.8;
      const dir = v3(Math.cos(th) * Math.cos(ph), Math.sin(ph), Math.sin(th) * Math.cos(ph));
      const p = top.clone().add(v3(dir.x * capR * 1.02, dir.y * capR * 0.77 - capR * 0.1, dir.z * capR * 1.02));
      const t1 = v3(-dir.z, 0, dir.x).normalize().multiplyScalar(capR * 0.13);
      const t2 = dir.clone().cross(t1).normalize().multiplyScalar(capR * 0.13);
      const white = col('#f4efe6');
      const i0 = acc.vert(p.clone().add(t1), dir, white, 0, 0);
      const i1 = acc.vert(p.clone().add(t2), dir, white, 0, 0);
      const i2 = acc.vert(p.clone().sub(t1), dir, white, 0, 0);
      const i3 = acc.vert(p.clone().sub(t2), dir, white, 0, 0);
      acc.tri(i0, i1, i2, dir);
      acc.tri(i0, i2, i3, dir);
    }
  }
  return acc.build();
}

export function reedGeometry(seed: number): THREE.BufferGeometry {
  const rnd = mulberry32(seed * 37 + 8);
  const acc = new GeoAcc();
  const g0 = col('#3f5e2a'), g1 = col('#a9a85a'), dry = col('#b8a468');
  const n = 15;
  for (let i = 0; i < n; i++) {
    const a = rnd() * Math.PI * 2;
    const r = rnd() * 0.24;
    const h = 0.85 + rnd() * 0.8;
    // Halme je Blatt leicht unterschiedlich: sattgrün, gelbgrün, vereinzelt trocken-strohig
    const tip = rnd() < 0.18 ? dry : g1;
    const shade = 0.85 + rnd() * 0.25;
    blade(acc, v3(Math.cos(a) * r, -0.05, Math.sin(a) * r), v3(Math.cos(a), 0, Math.sin(a)), h, 0.05, 0.12 + rnd() * 0.3, 3, (t) => g0.clone().lerp(tip, t * t).multiplyScalar(shade * (0.75 + 0.3 * t)), 1, 0);
  }
  // Rohrkolben
  for (let i = 0; i < 3; i++) {
    const a = rnd() * Math.PI * 2;
    const r = rnd() * 0.15;
    const h = 1.25 + rnd() * 0.45;
    const base = v3(Math.cos(a) * r, 0, Math.sin(a) * r);
    tube(acc, [base, base.clone().add(v3(0, h, 0))], [0.012, 0.009], { radial: 4, color: () => g0.clone(), sway: (p) => Math.pow(p.y / 1.7, 1.5) });
    tube(acc, [base.clone().add(v3(0, h, 0)), base.clone().add(v3(0, h + 0.2, 0))], [0.035, 0.03], {
      radial: 6,
      color: () => col('#5a3a22'),
      sway: (p) => Math.pow(p.y / 1.7, 1.5),
      cap: true,
    });
  }
  return acc.build();
}

export function wheatGeometry(): THREE.BufferGeometry {
  const acc = new GeoAcc();
  acc.hasUv = true;
  const planes = 3;
  const w = 0.7, h = 1;
  for (let i = 0; i < planes; i++) {
    const a = (i / planes) * Math.PI;
    const dx = Math.cos(a) * w * 0.5, dz = Math.sin(a) * w * 0.5;
    const ids: number[] = [];
    for (let s = 0; s <= 2; s++) {
      const t = s / 2;
      const c = new THREE.Color().setScalar(0.72 + t * 0.32);
      const n = v3(0, 1, 0);
      const sw = Math.pow(t, 1.4);
      ids.push(acc.vert(v3(-dx, t * h, -dz), n, c, sw, 1, 0, t));
      ids.push(acc.vert(v3(dx, t * h, dz), n, c, sw, 1, 1, t));
    }
    for (let s = 0; s < 2; s++) {
      const a0 = ids[s * 2], b0 = ids[s * 2 + 1], a1 = ids[s * 2 + 2], b1 = ids[s * 2 + 3];
      acc.idx.push(a0, b0, a1, b0, b1, a1);
    }
  }
  return acc.build();
}

export function cabbageGeometry(seed: number): THREE.BufferGeometry {
  const rnd = mulberry32(seed * 43 + 6);
  const acc = new GeoAcc();
  const headC = col('#a6c890');
  const leafC = col('#5f8e5a');
  const center = v3(0, 0.13, 0);
  blob(acc, center, 0.15, {
    detail: 1,
    squash: 0.85,
    seed: seed * 3,
    rough: 0.08,
    crownCenter: center,
    normalBlend: 0.7,
    color: (p, n) => headC.clone().multiplyScalar(0.75 + 0.3 * (n.y * 0.5 + 0.5)),
    sway: () => 0.05,
    tint: 1,
  });
  const leaves = 6;
  for (let i = 0; i < leaves; i++) {
    const a = (i / leaves) * Math.PI * 2 + rnd() * 0.4;
    const out = v3(Math.cos(a), 0, Math.sin(a));
    const side = v3(-out.z, 0, out.x);
    const ids: number[][] = [];
    for (let s = 0; s <= 2; s++) {
      const t = s / 2;
      const row: number[] = [];
      for (let k = -1; k <= 1; k++) {
        const width = 0.16 * Math.sin((0.3 + t * 0.7) * Math.PI) + 0.02;
        const cup = Math.abs(k) * 0.05;
        const p = out.clone().multiplyScalar(0.06 + t * 0.2).add(v3(0, 0.02 + Math.sin(t * Math.PI * 0.8) * 0.16 + cup, 0)).addScaledVector(side, k * width * 0.5);
        const n = v3(0, 1, 0).lerp(out, 0.25 + t * 0.3).normalize();
        const c = leafC.clone().lerp(col('#9cc08a'), k === 0 ? 0.4 : 0).multiplyScalar(0.75 + t * 0.35);
        row.push(acc.vert(p, n, c, 0.15 * t, 1));
      }
      ids.push(row);
    }
    for (let s = 0; s < 2; s++) {
      for (let k = 0; k < 2; k++) {
        const a0 = ids[s][k], a1 = ids[s][k + 1], b0 = ids[s + 1][k], b1 = ids[s + 1][k + 1];
        acc.idx.push(a0, b0, a1, a1, b0, b1);
        acc.idx.push(a0, a1, b0, a1, b1, b0);
      }
    }
  }
  return acc.build();
}

/** Möhren-/Lauchkraut: kleiner dunkelgrüner Blattbüschel */
export function leafyGeometry(seed: number): THREE.BufferGeometry {
  const rnd = mulberry32(seed * 61 + 1);
  const acc = new GeoAcc();
  const g = col('#3f7030');
  for (let i = 0; i < 9; i++) {
    const a = rnd() * Math.PI * 2;
    blade(acc, v3(0, 0, 0), v3(Math.cos(a), 0, Math.sin(a)), 0.28 + rnd() * 0.15, 0.06, 0.45, 2, (t) => g.clone().multiplyScalar(0.6 + t * 0.6), 0.8, 1);
  }
  return acc.build();
}

/** Kräuterpflanze: buschiger Ballen + Blütenähren (getönt) */
export function herbGeometry(seed: number): THREE.BufferGeometry {
  const rnd = mulberry32(seed * 67 + 2);
  const acc = new GeoAcc();
  const center = v3(0, 0.14, 0);
  const leafC = col('#6a8a58');
  blob(acc, center, 0.2, {
    detail: 1,
    squash: 0.75,
    seed: seed * 2 + 1,
    rough: 0.2,
    crownCenter: center,
    normalBlend: 0.7,
    color: (_p, n) => leafC.clone().multiplyScalar(0.7 + 0.35 * (n.y * 0.5 + 0.5)),
    sway: () => 0.2,
    tint: 0,
    flatBottom: 0.4,
  });
  for (let i = 0; i < 7; i++) {
    const a = rnd() * Math.PI * 2;
    const r = rnd() * 0.14;
    const h = 0.32 + rnd() * 0.16;
    const root = v3(Math.cos(a) * r, 0.1, Math.sin(a) * r);
    const dir = v3(Math.cos(a), 0, Math.sin(a));
    blade(acc, root, dir, h * 0.6, 0.02, 0.1, 1, () => leafC.clone(), 0.8, 0);
    const top = root.clone().add(v3(0, h * 0.55, 0)).addScaledVector(dir, 0.01);
    blade(acc, top, dir, h * 0.45, 0.05, 0.1, 2, (t) => new THREE.Color().setScalar(0.8 + t * 0.25), 1, 1);
  }
  return acc.build();
}

export function stumpGeometry(seed: number): THREE.BufferGeometry {
  const rnd = mulberry32(seed * 73 + 3);
  const acc = new GeoAcc();
  const base = col('#4e3e30'), moss = col('#5a7a30');
  const bark = (p: V3, n: V3, _t: number, ang: number) => {
    const c = base.clone().multiplyScalar(0.8 + 0.3 * Math.abs(vnoise3(Math.cos(ang) * 6.5 - seed, p.y * 0.9, Math.sin(ang) * 6.5)));
    if (n.z < 0.35) c.lerp(moss, 0.55 * clamp(0.35 - n.z, 0, 1));
    return c;
  };
  const h = 0.4 + rnd() * 0.25;
  tube(acc, [v3(0, -0.2, 0), v3(0, 0.1, 0), v3(0, h, 0)], [0.55, 0.42, 0.38], { radial: 9, color: bark, sway: () => 0 });
  // Schnittfläche
  const ring = new THREE.Color('#a88a62');
  const core = new THREE.Color('#c8a87a');
  const top = v3(0, h + 0.01, 0);
  const ci = acc.vert(top, v3(0, 1, 0), core, 0, 0);
  const seg = 9;
  const ids: number[] = [];
  for (let k = 0; k <= seg; k++) {
    const a = (k / seg) * Math.PI * 2;
    ids.push(acc.vert(v3(Math.cos(a) * 0.38, h - 0.02 + Math.sin(a * 3) * 0.02, Math.sin(a) * 0.38), v3(0, 1, 0), ring, 0, 0));
  }
  for (let k = 0; k < seg; k++) acc.tri(ci, ids[k], ids[k + 1], v3(0, 1, 0));
  return acc.build();
}
