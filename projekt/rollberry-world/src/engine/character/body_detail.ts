import * as THREE from 'three';
import { G_MATTE, G_METAL, MeshBuilder, SURF, mix, scaleRGB, type RGB, type SkinW } from './meshBuilder';
import type { BodyBuildCtx } from './body';
import { sectionAt, sectionPoint, skirtSection, torsoSkin, type Section } from './body_section';
import type { VisualPart } from './outfit';
import { topOff } from './cloth';

/**
 * Hilfen für Körper und Kleidung je Detailstufe (mb.detail: 0 Fern, 1 Mittel, 2 Fein) und kleine Bauteile
 * (Nähte, Paspeln, Säume, Nieten, Knöpfe, Schnallen). Alle Teile tragen ihren Oberflächenkanal (SURF).
 */

/** Wert je Stufe */
export function tierOf<T>(mb: MeshBuilder, far: T, mid: T, fine: T): T {
  return mb.detail === 0 ? far : mb.detail === 1 ? mid : fine;
}

/**
 * Radiusausgleich für grobe Querschnitte: ein n-Eck mit diesem Faktor hat dieselbe Fläche wie der Kreis
 * (Silhouette über die Stufen gleich).
 */
export function polyK(n: number): number {
  const a = (2 * Math.PI) / n;
  return Math.sqrt(a / Math.sin(a));
}

/** Teil mit Oberflächenkanal bauen (danach wird der vorige Kanal wiederhergestellt) */
export function withSurf(mb: MeshBuilder, surf: number, fn: () => void): void {
  const prev = mb.surface;
  mb.surface = surf;
  fn();
  mb.surface = prev;
}

/** Oberflächenkanal eines Kleidungsstücks (nach Art und Kennung) */
export function garmentSurf(p: VisualPart | null | undefined): number {
  if (!p) return SURF.cloth;
  switch (p.kind) {
    case 'leather_armor':
    case 'studded_leather':
    case 'jerkin':
    case 'boots':
    case 'shoes':
    case 'iron_boots':
      return SURF.leather;
    case 'chainmail':
    case 'chain_mail_heavy':
      return SURF.metal;
    case 'scale_mail':
      return SURF.scales;
    case 'trousers':
      return p.id.includes('leather') ? SURF.leather : SURF.cloth;
    default:
      return SURF.cloth;
  }
}

/** Haut bzw. Schuppenhaut */
export function skinSurf(c: BodyBuildCtx): number {
  return c.bs.scaled ? SURF.scales : SURF.skin;
}

const _sec: Section = { y: 0, rx: 0, zf: 0, zb: 0, n: 2, bust: 0 };

/**
 * Linie auf der Rumpfoberfläche (Naht, Paspel, Saum, Riemen): Punkte als [Höhe, Winkel] (Winkel 0 = vorn, π/2 = links),
 * Abstand über der Kleidung `lift`; Querschnitt [quer, Höhe über der Fläche].
 */
export function torsoLine(
  mb: MeshBuilder,
  c: BodyBuildCtx,
  pts: [number, number][],
  lift: number,
  r: [number, number],
  col: RGB,
  skin: SkinW | ((p: THREE.Vector3) => SkinW),
  o: { group?: number; seg?: number; capStart?: boolean; capEnd?: boolean; cols?: RGB[] } = {},
): void {
  const { st, g } = c;
  const path = pts.map(([y, a]) => {
    const p = sectionPoint(sectionAt(st, y, _sec), a, topOff(c, y) + lift, new THREE.Vector3());
    p.z -= 0.004 * c.bs.s;
    return p;
  });
  const skins = typeof skin === 'function' ? path.map(skin) : undefined;
  mb.sweep(path, [r], o.seg ?? 3, {
    group: o.group ?? G_MATTE,
    color: col,
    cols: o.cols,
    skin: typeof skin === 'function' ? undefined : skin,
    skins,
    up: undefined,
    capStart: o.capStart,
    capEnd: o.capEnd,
  });
}

/**
 * Tragriemen als flaches Band rund um den Rumpf: über die linke Schulter, quer über die Brust zur rechten Hüfte und
 * über den Rücken zurück. Folgt der Kleidung (topOff), steckt also in keinem Hemd und keiner Rüstung.
 */
export function shoulderStrap(mb: MeshBuilder, c: BodyBuildCtx, col: RGB): void {
  const { bs, st } = c, s = bs.s, T = bs.shoulderY - bs.hipY, yS = bs.shoulderY + 0.022 * s, PI = Math.PI;
  // [Höhe, Winkel]; 0 = vorn, π/2 = links, −π/2 = rechts, danach hinten herum
  const key: [number, number][] = [
    [bs.waistY - 0.02 * T, -PI / 2], [bs.hipY + 0.5 * T, -0.72], [bs.chestY - 0.02 * T, -0.12], [bs.hipY + 0.9 * T, 0.62], [bs.shoulderY - 0.004 * s, 0.98],
    [yS, PI / 2], [bs.shoulderY - 0.004 * s, PI - 0.98], [bs.hipY + 0.86 * T, PI - 0.55], [bs.chestY - 0.06 * T, PI + 0.1], [bs.hipY + 0.45 * T, PI + 0.75], [bs.waistY - 0.02 * T, PI * 1.5],
  ];
  const curve = new THREE.CatmullRomCurve3(key.map(([y, a]) => new THREE.Vector3(a, y, 0))), n = mb.detail === 2 ? 44 : mb.detail === 1 ? 20 : 12;
  const at = (a: number, y: number, h: number, o: THREE.Vector3): THREE.Vector3 => { sectionPoint(sectionAt(st, y, _sec), a, topOff(c, y) + h, o); o.z -= 0.004 * s; return o; };
  const w = 0.017 * s, lift = 0.0055 * s, th = 0.0028 * s, e = 0.004 * s;
  const rows = Array.from({ length: n + 1 }, (_, i) => {
    const q = curve.getPoint(i / n), q1 = curve.getPoint(Math.min(1, i / n + 0.004)), q0 = curve.getPoint(Math.max(0, i / n - 0.004));
    const P = at(q.x, q.y, lift, new THREE.Vector3()), t = at(q1.x, q1.y, lift, new THREE.Vector3()).sub(at(q0.x, q0.y, lift, new THREE.Vector3())).normalize();
    const du = at(q.x + 0.05, q.y, lift, new THREE.Vector3()).sub(at(q.x - 0.05, q.y, lift, new THREE.Vector3())), dy = at(q.x, q.y + e, lift, new THREE.Vector3()).sub(at(q.x, q.y - e, lift, new THREE.Vector3()));
    const N = du.cross(dy).normalize();
    if (N.dot(new THREE.Vector3(Math.sin(q.x), 0.2, Math.cos(q.x))) < 0) N.negate();
    return { P, N, S: N.clone().cross(t).normalize(), skin: torsoSkin(bs, q.y) };
  });
  const edge = scaleRGB(col, 0.62), prev = mb.surface;
  mb.surface = SURF.leather;
  const cs: [number, number][] = mb.detail === 0 ? [[-1, -0.6], [0, 1], [1, -0.6]] : [[-1, -1], [-1, 0.6], [-0.86, 1], [0.86, 1], [1, 0.6], [1, -1]];
  mb.grid(n + 1, cs.length, true, (i, j, o) => { const r = rows[i]; o.copy(r.P).addScaledVector(r.S, cs[j][0] * w).addScaledVector(r.N, cs[j][1] * th); }, { color: (_i, j, _x, _y, _z, o) => { const k = Math.abs(cs[j % cs.length][0]) > 0.9 ? edge : col; o[0] = k[0]; o[1] = k[1]; o[2] = k[2]; }, skin: (i) => rows[i].skin });
  mb.surface = prev;
}

/**
 * Materialgruppe für kleine Metallteile, die es nur in Fein gibt (Ösen, Stiefelschnallen): Metall nur, wenn die
 * Figur ohnehin schon Metall trägt – sonst bekäme Fein einen Drawcall mehr als Mittel. Ohne Metall bleiben sie im
 * matten Material (Oberflächenkanal weiter SURF.metal).
 */
export function accentGroup(mb: MeshBuilder): number {
  return mb.idx[G_METAL].length > 0 ? G_METAL : G_MATTE;
}

/** Niete / Knopf: flache Halbkugel auf der Fläche (Mittelpunkt P, Normale n) */
export function stud(mb: MeshBuilder, P: THREE.Vector3, n: THREE.Vector3, r: number, h: number, col: RGB, skin: SkinW, group = G_METAL): void {
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), n);
  mb.ellipsoid(P, r, h, r, 2, mb.detail === 2 ? 6 : 5, { group, color: col, skin }, q);
}

/**
 * Gürtelschnalle: rechteckiger Rahmen mit Dorn (Fein) bzw. Platte (Mittel). P = Mitte, n = Normale (nach außen),
 * h = Gürtelhöhe.
 */
export function buckle(mb: MeshBuilder, P: THREE.Vector3, n: THREE.Vector3, h: number, col: RGB, skin: SkinW, s: number, group = G_METAL): void {
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), n);
  withSurf(mb, SURF.metal, () => {
    if (mb.detail < 2) {
      mb.box(P, h * 1.15, h * 1.05, 0.006 * s, { group, color: col, skin, q });
      return;
    }
    const w = h * 1.25, hh = h * 1.12, t = 0.0045 * s, d = 0.006 * s;
    const off = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).applyQuaternion(q).add(P);
    // Rahmen
    mb.box(off(0, (hh - t) / 2, 0), w, t, d, { group, color: col, skin, q });
    mb.box(off(0, -(hh - t) / 2, 0), w, t, d, { group, color: col, skin, q });
    mb.box(off((w - t) / 2, 0, 0), t, hh, d, { group, color: col, skin, q });
    mb.box(off(-(w - t) / 2, 0, 0), t, hh, d, { group, color: scaleRGB(col, 0.9), skin, q });
    // Dorn
    mb.box(off(-w * 0.12, 0, d * 0.35), w * 0.62, t * 0.6, t * 0.6, { group, color: mix(col, [1, 1, 1], 0.2), skin, q });
  });
}

const _rp = new THREE.Vector3(), _rq = new THREE.Vector3(), _rn = new THREE.Vector3(), _rt = new THREE.Vector3(), _rs = new THREE.Vector3();

/** Punkt auf der Kleidung: am Rumpf über dem Oberteil, unter dem Gürtel auf dem Rock (Grundfläche ohne Falten) */
export function clothPoint(c: BodyBuildCtx, y: number, a: number, lift: number, out: THREE.Vector3): THREE.Vector3 {
  const { g, st, bs } = c;
  if (g.skirt && y < g.skirt.top) {
    const r = skirtSection(c, y);
    const ex = 2 / 2.3;
    const sa = Math.sin(a), ca = Math.cos(a);
    out.set(Math.sign(sa) * Math.pow(Math.abs(sa), ex) * (r.rx + lift), y, Math.sign(ca) * Math.pow(Math.abs(ca), ex) * ((ca >= 0 ? r.zf : r.zb) + lift));
  } else sectionPoint(sectionAt(st, y, _sec), a, topOff(c, y) + lift, out);
  out.z -= 0.004 * bs.s;
  return out;
}

/**
 * Band auf der Kleidung (Borte, Träger, Stola): Mittellinie als [Höhe, Winkel], halbe Breite w (je Punkt), Dicke t.
 * Der Querschnitt ist leicht gewölbt, die Kanten liegen auf der Fläche; endet in sauberer Kante.
 */
export function ribbon(
  mb: MeshBuilder,
  c: BodyBuildCtx,
  path: [number, number][],
  w: number | ((i: number) => number),
  t: number,
  lift: number,
  color: RGB | ((i: number, j: number) => RGB),
  skin: (p: THREE.Vector3) => SkinW,
  o: { cols?: number; uvTile?: number } = {},
): THREE.Vector3[] {
  const mid = path.map(([y, a]) => clothPoint(c, y, a, lift, new THREE.Vector3()));
  const n = mid.length;
  const J = o.cols ?? (mb.detail === 2 ? 7 : 4);
  const side: THREE.Vector3[] = [], nor: THREE.Vector3[] = [];
  for (let i = 0; i < n; i++) {
    const [y, a] = path[i];
    clothPoint(c, y, a + 0.03, lift, _rp).sub(clothPoint(c, y, a - 0.03, lift, _rq));
    _rt.copy(mid[Math.min(i + 1, n - 1)]).sub(mid[Math.max(0, i - 1)]).normalize();
    // Normale: waagrechte Tangente × Laufrichtung (bzw. nach außen, wenn beide zusammenfallen)
    _rs.set(mid[i].x, 0, mid[i].z);
    _rn.copy(_rp).cross(_rq.set(0, 1, 0)).normalize();
    if (_rn.dot(_rs) < 0) _rn.negate();
    _rn.addScaledVector(_rt, -_rn.dot(_rt));
    if (_rn.lengthSq() < 0.05) _rn.set(0, 1, 0).addScaledVector(_rt, -_rt.y);
    _rn.normalize();
    nor.push(_rn.clone());
    side.push(_rt.clone().cross(_rn).normalize());
  }
  mb.grid(
    n,
    J,
    false,
    (i, j, out) => {
      const u = (j / (J - 1)) * 2 - 1;
      const ww = typeof w === 'number' ? w : w(i);
      // äußere Reihen klappen auf die Fläche herunter (sichtbare Dicke)
      const edge = J > 4 && (j === 0 || j === J - 1);
      const uu = J > 4 ? clamp1(((j - 1) / (J - 3)) * 2 - 1) : u;
      out.copy(mid[i]).addScaledVector(side[i], uu * ww).addScaledVector(nor[i], edge ? -t * 0.8 : t * (1 - 0.25 * uu * uu));
    },
    {
      color: typeof color === 'function' ? (i, j, _x, _y, _z, out) => {
        const k = color(i, j);
        out[0] = k[0];
        out[1] = k[1];
        out[2] = k[2];
      } : color,
      skin: (i) => skin(mid[i]),
      uvTile: o.uvTile ?? 0.03,
      facing: nor.reduce((v, q) => v.add(q), new THREE.Vector3()),
    },
  );
  return mid;
}

function clamp1(x: number): number {
  return x < -1 ? -1 : x > 1 ? 1 : x;
}
