import * as THREE from 'three';

/**
 * Geometrie-Baukasten für prozedurale Figuren.
 * Alle Teile landen in EINEM Vertexpuffer (Position, Normale, Vertexfarbe, UV, Skin-Index/-Gewicht);
 * Materialgruppen werden über getrennte Indexlisten gebildet.
 */

export const G_MATTE = 0;
export const G_METAL = 1;
export const G_GLOW = 2;
export const G_SCALES = 3;
export const GROUP_COUNT = 4;

export type RGB = [number, number, number];

/** Skin-Bindung mit bis zu 4 Knochen. w0 = 1 − w1 − w2 − w3 */
export interface SkinW {
  b0: number;
  b1: number;
  w1: number;
  b2: number;
  w2: number;
  b3: number;
  w3: number;
}

export function skin1(b: number): SkinW {
  return { b0: b, b1: 0, w1: 0, b2: 0, w2: 0, b3: 0, w3: 0 };
}
export function skin2(b0: number, b1: number, w1: number): SkinW {
  return { b0, b1, w1, b2: 0, w2: 0, b3: 0, w3: 0 };
}

const _col = new THREE.Color();
/** Hex (sRGB) → lineares RGB-Tupel */
export function rgb(hex: string | number): RGB {
  _col.set(hex as THREE.ColorRepresentation);
  return [_col.r, _col.g, _col.b];
}
export function mix(a: RGB, b: RGB, t: number): RGB {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}
export function scaleRGB(a: RGB, k: number): RGB {
  return [a[0] * k, a[1] * k, a[2] * k];
}
export function lum(a: RGB): number {
  return a[0] * 0.2126 + a[1] * 0.7152 + a[2] * 0.0722;
}

/** deterministischer Hash → 0..1 */
export function hash3(x: number, y: number, z: number): number {
  let h = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return h - Math.floor(h);
}

export type ColorFn = (i: number, j: number, x: number, y: number, z: number, out: RGB) => void;
export type SkinFn = (i: number, j: number, x: number, y: number, z: number) => SkinW;
export type PosFn = (i: number, j: number, out: THREE.Vector3) => void;

export interface GridOpts {
  group?: number;
  color?: RGB | ColorFn;
  skin?: SkinW | SkinFn;
  /** 1 = automatische Außenorientierung, −1 = umgekehrt */
  orient?: 1 | -1;
  /** zufällige Helligkeitsvariation (0..0.2) */
  jitter?: number;
  /** UVs in Metern / tile erzeugen (für Schuppen-/Kettenstruktur) */
  uvTile?: number;
  /** eigene Texturkoordinaten je Punkt (ersetzt uvTile) */
  uv?: (i: number, j: number) => [number, number];
  /** Vorderseite zeigt im Mittel in diese Richtung (für fast ebene Flächen; ersetzt die Außenorientierung) */
  facing?: THREE.Vector3;
  /** eigene Normalen (Einheitsvektor nach außen) statt der aus dem Netz gemittelten – glatte Skulpturen auch grob */
  normal?: PosFn;
  /** Abdunklung nach unten (0..0.3) – billige Umgebungsverdeckung */
  shadeBottom?: number;
}

export interface Ring {
  /** Mittelpunkt */
  c: THREE.Vector3;
  /** Querschnittsachsen (Einheitsvektoren) */
  u: THREE.Vector3;
  v: THREE.Vector3;
  /** Radius entlang u (beide Seiten) */
  ru: number;
  /** Radius entlang +v */
  rv: number;
  /** Radius entlang −v (optional, sonst rv) */
  rvn?: number;
  /** Superellipsen-Exponent (2 = Ellipse) */
  n?: number;
  col?: RGB;
  skin?: SkinW;
  /** Bogenbereich für offene Ringe (Bleche) */
  a0?: number;
  a1?: number;
}

const tmpV = new THREE.Vector3();
const tmpA = new THREE.Vector3();
const tmpB = new THREE.Vector3();

/**
 * Oberflächenkanal je Vertex (Attribut `surface`): erlaubt unterschiedliche Feinstruktur (Haut, Stoff, Leder, Haar …)
 * in EINEM Material bzw. Drawcall. Die Auswertung im Shader liegt in materials.ts.
 */
export const SURF = {
  cloth: 0,
  skin: 1,
  hair: 2,
  leather: 3,
  metal: 4,
  wood: 5,
  eye: 6,
  lip: 7,
  horn: 8,
  fur: 9,
  scales: 10,
  stone: 11,
  bone: 12,
  /**
   * Gemaltes Glanzlicht im Auge (Leuchtgruppe): wird mit dem Umgebungslicht abgedunkelt, damit es in dunklen
   * Räumen nicht leuchtet (character/materials.ts, `setCharacterGlintLight`). Nur in G_GLOW verwenden.
   */
  glint: 13,
  /**
   * Gestickte Borte: Muster (Rauten zwischen zwei Randlinien) aus eigenen UV – u entlang in Bortenbreiten, v quer 0…1
   * (`GridOpts.uv`). Nur in G_MATTE verwenden.
   */
  trim: 14,
} as const;
export type SurfaceKind = (typeof SURF)[keyof typeof SURF];

export class MeshBuilder {
  /**
   * Detailstufe der gerade gebauten Geometrie: 0 = Fern, 1 = Mittel (bisheriger Stand), 2 = Fein (nah, Gespräch,
   * Charaktererstellung). Builder lesen sie und wählen Auflösung/Zusatzteile; CharacterModel setzt sie je Stufe.
   */
  detail: 0 | 1 | 2 = 1;
  /** aktueller Oberflächenkanal (siehe SURF); wird von `vertex()` je Vertex festgehalten */
  surface: number = SURF.cloth;
  surf: number[] = [];
  pos: number[] = [];
  nrm: number[] = [];
  col: number[] = [];
  uv: number[] = [];
  si: number[] = [];
  sw: number[] = [];
  idx: number[][] = [[], [], [], []];
  vcount = 0;

  private P = new Float32Array(4096 * 3);
  private N = new Float32Array(4096 * 3);

  private ensure(n: number): void {
    if (this.P.length < n * 3) {
      this.P = new Float32Array(n * 3 * 2);
      this.N = new Float32Array(n * 3 * 2);
    }
  }

  vertex(x: number, y: number, z: number, nx: number, ny: number, nz: number, c: RGB, u: number, v: number, s: SkinW): number {
    this.pos.push(x, y, z);
    // entartete Normale (Kappenmitte, zusammenfallende Ringe): nach oben statt Nullvektor (→ NaN im Shader)
    if (nx * nx + ny * ny + nz * nz < 1e-8) this.nrm.push(0, 1, 0);
    else this.nrm.push(nx, ny, nz);
    this.col.push(c[0], c[1], c[2]);
    this.uv.push(u, v);
    this.surf.push(this.surface);
    const w0 = 1 - s.w1 - s.w2 - s.w3;
    this.si.push(s.b0, s.b1, s.b2, s.b3);
    this.sw.push(w0, s.w1, s.w2, s.w3);
    return this.vcount++;
  }

  tri(group: number, a: number, b: number, c: number): void {
    this.idx[group].push(a, b, c);
  }

  triangleCount(): number {
    return (this.idx[0].length + this.idx[1].length + this.idx[2].length + this.idx[3].length) / 3;
  }

  /**
   * Allgemeine Parameterfläche: rows × cols Punkte. wrap → Spalten geschlossen (Naht wird dupliziert).
   * Normalen per finiten Differenzen, Orientierung automatisch nach außen (relativ zum Zeilenschwerpunkt).
   */
  grid(rows: number, cols: number, wrap: boolean, fill: PosFn, o: GridOpts = {}): void {
    const C = wrap ? cols + 1 : cols;
    const n = rows * C;
    this.ensure(n);
    const P = this.P;
    const N = this.N;
    for (let i = 0; i < rows; i++) {
      for (let j = 0; j < cols; j++) {
        fill(i, j, tmpV);
        const k = (i * C + j) * 3;
        P[k] = tmpV.x;
        P[k + 1] = tmpV.y;
        P[k + 2] = tmpV.z;
      }
      if (wrap) {
        const k0 = i * C * 3;
        const k = (i * C + cols) * 3;
        P[k] = P[k0];
        P[k + 1] = P[k0 + 1];
        P[k + 2] = P[k0 + 2];
      }
    }
    // Normalen
    const eps = 1e-9;
    let outward = 0;
    for (let i = 0; i < rows; i++) {
      // Zeilenschwerpunkt
      let cx = 0, cy = 0, cz = 0;
      for (let j = 0; j < cols; j++) {
        const k = (i * C + j) * 3;
        cx += P[k];
        cy += P[k + 1];
        cz += P[k + 2];
      }
      cx /= cols;
      cy /= cols;
      cz /= cols;
      for (let j = 0; j < C; j++) {
        const k = (i * C + j) * 3;
        // d/dj
        let jl = j - 1, jr = j + 1;
        if (wrap) {
          if (jl < 0) jl = cols - 1;
          if (jr > cols) jr = 1;
        } else {
          if (jl < 0) jl = 0;
          if (jr >= C) jr = C - 1;
        }
        const kl = (i * C + jl) * 3, kr = (i * C + jr) * 3;
        const ax = P[kr] - P[kl], ay = P[kr + 1] - P[kl + 1], az = P[kr + 2] - P[kl + 2];
        // d/di (Duplikate überspringen)
        let iu = i - 1, id = i + 1;
        if (iu < 0) iu = 0;
        if (id >= rows) id = rows - 1;
        let bx = 0, by = 0, bz = 0;
        for (let tries = 0; tries < 4; tries++) {
          const ku = (iu * C + j) * 3, kd = (id * C + j) * 3;
          bx = P[kd] - P[ku];
          by = P[kd + 1] - P[ku + 1];
          bz = P[kd + 2] - P[ku + 2];
          if (bx * bx + by * by + bz * bz > 1e-10) break;
          if (iu > 0) iu--;
          if (id < rows - 1) id++;
        }
        let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
        const l = Math.sqrt(nx * nx + ny * ny + nz * nz);
        if (l > eps) {
          nx /= l;
          ny /= l;
          nz /= l;
          const dx = P[k] - cx, dy = P[k + 1] - cy, dz = P[k + 2] - cz;
          outward += nx * dx + ny * dy + nz * dz > 0 ? 1 : -1;
        } else {
          nx = ny = nz = 0;
        }
        N[k] = nx;
        N[k + 1] = ny;
        N[k + 2] = nz;
      }
    }
    // degenerierte Normalen (Pole) aus Nachbarzeile mitteln
    for (let i = 0; i < rows; i++) {
      let degenerate = 0;
      for (let j = 0; j < C; j++) {
        const k = (i * C + j) * 3;
        if (N[k] === 0 && N[k + 1] === 0 && N[k + 2] === 0) degenerate++;
      }
      if (!degenerate) continue;
      const ni = i === 0 ? 1 : i === rows - 1 ? rows - 2 : i + 1;
      if (ni < 0 || ni >= rows) continue;
      let sx = 0, sy = 0, sz = 0;
      for (let j = 0; j < cols; j++) {
        const k = (ni * C + j) * 3;
        sx += N[k];
        sy += N[k + 1];
        sz += N[k + 2];
      }
      const l = Math.sqrt(sx * sx + sy * sy + sz * sz) || 1;
      for (let j = 0; j < C; j++) {
        const k = (i * C + j) * 3;
        if (N[k] === 0 && N[k + 1] === 0 && N[k + 2] === 0) {
          if (degenerate === C) {
            N[k] = sx / l;
            N[k + 1] = sy / l;
            N[k + 2] = sz / l;
          } else {
            const kk = (ni * C + j) * 3;
            N[k] = N[kk];
            N[k + 1] = N[kk + 1];
            N[k + 2] = N[kk + 2];
          }
        }
      }
    }
    if (o.facing) {
      outward = 0;
      for (let q = 0; q < n; q++) outward += N[q * 3] * o.facing.x + N[q * 3 + 1] * o.facing.y + N[q * 3 + 2] * o.facing.z;
    }
    let flip = outward < 0;
    if (o.orient === -1) flip = !flip;
    let sgn = flip ? -1 : 1;
    if (o.normal) {
      sgn = 1;
      for (let i = 0; i < rows; i++) {
        for (let j = 0; j < C; j++) {
          o.normal(i, wrap && j === cols ? 0 : j, tmpV);
          const k = (i * C + j) * 3;
          N[k] = tmpV.x;
          N[k + 1] = tmpV.y;
          N[k + 2] = tmpV.z;
        }
      }
    }

    // UV (Meter / tile)
    const tile = o.uvTile ?? 0;
    let avgRow = 0;
    const rowV: number[] = [];
    if (tile > 0) {
      for (let i = 0; i < rows; i++) {
        let len = 0;
        for (let j = 1; j < C; j++) {
          const k = (i * C + j) * 3, kp = (i * C + j - 1) * 3;
          len += Math.hypot(P[k] - P[kp], P[k + 1] - P[kp + 1], P[k + 2] - P[kp + 2]);
        }
        avgRow += len;
      }
      avgRow /= rows;
      let acc = 0;
      rowV.push(0);
      for (let i = 1; i < rows; i++) {
        let d = 0;
        for (let j = 0; j < cols; j++) {
          const k = (i * C + j) * 3, kp = ((i - 1) * C + j) * 3;
          d += Math.hypot(P[k] - P[kp], P[k + 1] - P[kp + 1], P[k + 2] - P[kp + 2]);
        }
        acc += d / cols;
        rowV.push(acc);
      }
    }

    const group = o.group ?? G_MATTE;
    const colorConst = Array.isArray(o.color) ? (o.color as RGB) : null;
    const colorFn = typeof o.color === 'function' ? (o.color as ColorFn) : null;
    const skinConst = o.skin && typeof o.skin !== 'function' ? (o.skin as SkinW) : null;
    const skinFn = typeof o.skin === 'function' ? (o.skin as SkinFn) : null;
    const jitter = o.jitter ?? 0;
    const shade = o.shadeBottom ?? 0;
    const c: RGB = [1, 1, 1];
    const base = this.vcount;
    let minY = Infinity, maxY = -Infinity;
    if (shade > 0) {
      for (let q = 0; q < n; q++) {
        const y = P[q * 3 + 1];
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
    const defSkin = skin1(0);
    for (let i = 0; i < rows; i++) {
      for (let j = 0; j < C; j++) {
        const k = (i * C + j) * 3;
        const x = P[k], y = P[k + 1], z = P[k + 2];
        const jj = j === cols && wrap ? 0 : j;
        if (colorFn) colorFn(i, jj, x, y, z, c);
        else if (colorConst) {
          c[0] = colorConst[0];
          c[1] = colorConst[1];
          c[2] = colorConst[2];
        }
        let f = 1;
        if (jitter > 0) f *= 1 - jitter + 2 * jitter * hash3(x * 91.3, y * 57.1, z * 33.7);
        if (shade > 0 && maxY > minY) f *= 1 - shade * (1 - (y - minY) / (maxY - minY));
        const cc: RGB = f === 1 ? c : [c[0] * f, c[1] * f, c[2] * f];
        const s = skinFn ? skinFn(i, jj, x, y, z) : skinConst ?? defSkin;
        let u = 0, v = 0;
        if (tile > 0) {
          u = ((j / (C - 1)) * avgRow) / tile;
          v = rowV[i] / tile;
        }
        if (o.uv) [u, v] = o.uv(i, j);
        this.vertex(x, y, z, N[k] * sgn, N[k + 1] * sgn, N[k + 2] * sgn, cc, u, v, s);
      }
    }
    const I = this.idx[group];
    for (let i = 0; i < rows - 1; i++) {
      for (let j = 0; j < C - 1; j++) {
        const a = base + i * C + j;
        const b = a + 1;
        const d = a + C;
        const cc = d + 1;
        if (flip) {
          I.push(a, cc, b, a, d, cc);
        } else {
          I.push(a, b, cc, a, cc, d);
        }
      }
    }
  }

  /** Röhre aus Ringen (Querschnitt = Superellipse) */
  tube(rings: Ring[], seg: number, o: GridOpts & { closed?: boolean } = {}): void {
    const closed = o.closed !== false && rings[0].a0 === undefined;
    const cols = closed ? seg : seg + 1;
    const ringCol = rings.some((r) => r.col) && o.color === undefined;
    const ringSkin = rings.some((r) => r.skin) && o.skin === undefined;
    const fill: PosFn = (i, j, out) => {
      const r = rings[i];
      let t: number;
      if (closed) t = (j / seg) * Math.PI * 2;
      else t = (r.a0 ?? 0) + ((r.a1 ?? Math.PI * 2) - (r.a0 ?? 0)) * (j / seg);
      const ct = Math.cos(t), st = Math.sin(t);
      const ex = r.n && r.n !== 2 ? 2 / r.n : 1;
      const cu = ex === 1 ? ct : Math.sign(ct) * Math.pow(Math.abs(ct), ex);
      const sv = ex === 1 ? st : Math.sign(st) * Math.pow(Math.abs(st), ex);
      const rv = sv >= 0 ? r.rv : r.rvn ?? r.rv;
      out.copy(r.c).addScaledVector(r.u, cu * r.ru).addScaledVector(r.v, sv * rv);
    };
    const opts: GridOpts = { ...o };
    if (ringCol) {
      const user = o.color;
      opts.color = (i, _j, _x, _y, _z, out) => {
        const cc = rings[i].col ?? (Array.isArray(user) ? user : [0.8, 0.8, 0.8]);
        out[0] = cc[0];
        out[1] = cc[1];
        out[2] = cc[2];
      };
    }
    if (ringSkin) {
      const def = skin1(0);
      opts.skin = (i) => rings[i].skin ?? def;
    }
    this.grid(rings.length, cols, closed, fill, opts);
  }

  /** Ellipsoid (Lat-Long), optional rotiert */
  ellipsoid(c: THREE.Vector3, rx: number, ry: number, rz: number, rows: number, cols: number, o: GridOpts = {}, q?: THREE.Quaternion): void {
    this.grid(
      rows + 1,
      cols,
      true,
      (i, j, out) => {
        const ph = (i / rows) * Math.PI;
        const th = (j / cols) * Math.PI * 2;
        out.set(Math.sin(ph) * Math.sin(th) * rx, Math.cos(ph) * ry, Math.sin(ph) * Math.cos(th) * rz);
        if (q) out.applyQuaternion(q);
        out.add(c);
      },
      o,
    );
  }

  /** Quader mit flachen Normalen */
  box(c: THREE.Vector3, sx: number, sy: number, sz: number, o: { group?: number; color: RGB; skin: SkinW; q?: THREE.Quaternion }): void {
    const hx = sx / 2, hy = sy / 2, hz = sz / 2;
    const faces: [number, number, number, number[][]][] = [
      [1, 0, 0, [[hx, -hy, -hz], [hx, hy, -hz], [hx, hy, hz], [hx, -hy, hz]]],
      [-1, 0, 0, [[-hx, -hy, hz], [-hx, hy, hz], [-hx, hy, -hz], [-hx, -hy, -hz]]],
      [0, 1, 0, [[-hx, hy, -hz], [-hx, hy, hz], [hx, hy, hz], [hx, hy, -hz]]],
      [0, -1, 0, [[-hx, -hy, hz], [-hx, -hy, -hz], [hx, -hy, -hz], [hx, -hy, hz]]],
      [0, 0, 1, [[-hx, -hy, hz], [hx, -hy, hz], [hx, hy, hz], [-hx, hy, hz]]],
      [0, 0, -1, [[hx, -hy, -hz], [-hx, -hy, -hz], [-hx, hy, -hz], [hx, hy, -hz]]],
    ];
    const g = o.group ?? G_MATTE;
    for (const [nx, ny, nz, vs] of faces) {
      tmpA.set(nx, ny, nz);
      if (o.q) tmpA.applyQuaternion(o.q);
      const ids: number[] = [];
      for (const p of vs) {
        tmpB.set(p[0], p[1], p[2]);
        if (o.q) tmpB.applyQuaternion(o.q);
        tmpB.add(c);
        ids.push(this.vertex(tmpB.x, tmpB.y, tmpB.z, tmpA.x, tmpA.y, tmpA.z, o.color, 0, 0, o.skin));
      }
      // Windung prüfen
      const a = ids[0], b = ids[1], cc = ids[2];
      const P = this.pos;
      const e1x = P[b * 3] - P[a * 3], e1y = P[b * 3 + 1] - P[a * 3 + 1], e1z = P[b * 3 + 2] - P[a * 3 + 2];
      const e2x = P[cc * 3] - P[a * 3], e2y = P[cc * 3 + 1] - P[a * 3 + 1], e2z = P[cc * 3 + 2] - P[a * 3 + 2];
      const fx = e1y * e2z - e1z * e2y, fy = e1z * e2x - e1x * e2z, fz = e1x * e2y - e1y * e2x;
      if (fx * tmpA.x + fy * tmpA.y + fz * tmpA.z >= 0) {
        this.idx[g].push(ids[0], ids[1], ids[2], ids[0], ids[2], ids[3]);
      } else {
        this.idx[g].push(ids[0], ids[2], ids[1], ids[0], ids[3], ids[2]);
      }
    }
  }

  /**
   * Schlauch entlang eines Pfades (Parallel-Transport-Rahmen).
   * radii: [ru, rv] je Punkt. up: Startausrichtung der u-Achse (optional).
   */
  sweep(
    path: THREE.Vector3[],
    radii: [number, number][],
    seg: number,
    o: GridOpts & { up?: THREE.Vector3; cols?: RGB[]; skins?: SkinW[]; n?: number; capStart?: boolean; capEnd?: boolean } = {},
  ): void {
    const rings = pathRings(path, radii, o.up, o.n);
    if (o.cols) rings.forEach((r, i) => (r.col = o.cols![Math.min(i, o.cols!.length - 1)]));
    if (o.skins) rings.forEach((r, i) => (r.skin = o.skins![Math.min(i, o.skins!.length - 1)]));
    if (o.capStart) {
      const r0 = rings[0];
      rings.unshift({ ...r0, ru: 0, rv: 0, rvn: 0 });
    }
    if (o.capEnd) {
      const r1 = rings[rings.length - 1];
      rings.push({ ...r1, ru: 0, rv: 0, rvn: 0 });
    }
    this.tube(rings, seg, o);
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nrm, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('surface', new THREE.Float32BufferAttribute(this.surf, 1));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.si, 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(this.sw, 4));
    const all: number[] = [];
    let start = 0;
    for (let k = 0; k < GROUP_COUNT; k++) {
      const I = this.idx[k];
      if (!I.length) continue;
      for (let q = 0; q < I.length; q++) all.push(I[q]);
      g.addGroup(start, I.length, k);
      start += I.length;
    }
    const IndexArray = this.vcount > 65535 ? Uint32Array : Uint16Array;
    g.setIndex(new THREE.BufferAttribute(new IndexArray(all), 1));
    return g;
  }
}

/** Ringe entlang eines Pfades mit Parallel-Transport; endet der Pfad an seinem Anfang (Krempe, Helmrand), schließt er ohne Spalt */
export function pathRings(path: THREE.Vector3[], radii: [number, number][], up?: THREE.Vector3, n?: number): Ring[] {
  const rings: Ring[] = [];
  const T = new THREE.Vector3();
  let U = new THREE.Vector3();
  const prevT = new THREE.Vector3();
  const last = path.length - 1;
  const closed = last > 2 && path[0].distanceToSquared(path[last]) < 1e-10;
  for (let i = 0; i < path.length; i++) {
    if (closed && (i === 0 || i === last)) T.subVectors(path[1], path[last - 1]);
    else if (i === 0) T.subVectors(path[1], path[0]);
    else if (i === last) T.subVectors(path[i], path[i - 1]);
    else T.subVectors(path[i + 1], path[i - 1]);
    T.normalize();
    if (i === 0) {
      if (up) U.copy(up);
      else U.set(0, 1, 0);
      U.addScaledVector(T, -U.dot(T));
      if (U.lengthSq() < 1e-6) {
        U.set(1, 0, 0).addScaledVector(T, -T.x);
      }
      U.normalize();
    } else {
      // Rahmen transportieren
      const q = new THREE.Quaternion().setFromUnitVectors(prevT, T);
      U = U.clone().applyQuaternion(q);
      U.addScaledVector(T, -U.dot(T)).normalize();
    }
    if (closed && i === last) U.copy(rings[0].u);
    prevT.copy(T);
    const V = new THREE.Vector3().crossVectors(T, U).normalize();
    const r = radii[Math.min(i, radii.length - 1)];
    rings.push({ c: path[i].clone(), u: U.clone(), v: V, ru: r[0], rv: r[1], n });
  }
  return rings;
}

export function v3(x: number, y: number, z: number): THREE.Vector3 {
  return new THREE.Vector3(x, y, z);
}

export const AX = new THREE.Vector3(1, 0, 0);
export const AY = new THREE.Vector3(0, 1, 0);
export const AZ = new THREE.Vector3(0, 0, 1);

/** Quadratische Bézierkurve als Punktliste */
export function bezier(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, n: number): THREE.Vector3[] {
  const out: THREE.Vector3[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, it = 1 - t;
    out.push(
      new THREE.Vector3(
        it * it * a.x + 2 * it * t * b.x + t * t * c.x,
        it * it * a.y + 2 * it * t * b.y + t * t * c.y,
        it * it * a.z + 2 * it * t * b.z + t * t * c.z,
      ),
    );
  }
  return out;
}

/** Kubische Bézierkurve */
export function bezier3(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3, n: number): THREE.Vector3[] {
  const out: THREE.Vector3[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, it = 1 - t;
    const w0 = it * it * it, w1 = 3 * it * it * t, w2 = 3 * it * t * t, w3 = t * t * t;
    out.push(
      new THREE.Vector3(
        w0 * a.x + w1 * b.x + w2 * c.x + w3 * d.x,
        w0 * a.y + w1 * b.y + w2 * c.y + w3 * d.y,
        w0 * a.z + w1 * b.z + w2 * c.z + w3 * d.z,
      ),
    );
  }
  return out;
}

export function smoothstep(e0: number, e1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}
export function clamp(x: number, a: number, b: number): number {
  return x < a ? a : x > b ? b : x;
}
export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}
