import * as THREE from 'three';
import { G_METAL, SURF, bezier, bezier3, clamp, hash3, lerp, mix, rgb, scaleRGB, smoothstep, v3, type MeshBuilder, type RGB, type SkinW } from './meshBuilder';
import type { BodySpec } from './proportions';
import { HeadShape, PI, SKIN_HEAD, lod, setRGB } from './head_shape';
import { strandAt, swingSkin, swingSkinAt, type SwingDef, type SwingPatch } from './swing';
import { HairBody, drawLock, hairTones, liftStrand, lockBundle, lockColor, lockTaper, resampleStrand, type LockOpts, type Strand } from './hair_locks';

/**
 * Frisuren aus gewachsenen Strähnen: Eine dunkle Kappe gibt das Volumen, darauf liegen viele schmale, gewölbte Locken,
 * die einem Strömungsfeld über den Kopf folgen (Wirbel, Scheitel, zum Zopf gekämmt …) und am Haaransatz spitz
 * auslaufen. Langes Haar wächst vom Scheitel über den Kopf, fällt dann frei und legt sich um Hals und Schultern.
 * Mittlere Stufe: dieselben Strähnen, weniger und breiter. Fern: nur Kappe und Vorhang (gleiche Silhouette).
 */

export interface HairlineDef {
  front: number;
  temple: number;
  side: number;
  back: number;
}

export function hairline(def: HairlineDef, th: number): number {
  const a = Math.abs(th);
  let p = def.front + (def.temple - def.front) * smoothstep(0, 0.75, a);
  p += (def.side - def.temple) * smoothstep(0.75, 1.55, a);
  p += (def.back - def.side) * smoothstep(1.75, PI, a);
  return p;
}

/** Polarwinkel, bis zu dem die Kopfbedeckung das Haar verdeckt */
export function coverLimit(cover: string): number {
  switch (cover) {
    case 'helm':
      return 1.5;
    case 'cap':
      return 1.38;
    case 'hat_feather':
      return 1.22;
    case 'kerchief':
      return 1.3;
    case 'hood':
      return 9;
    default:
      return 0;
  }
}

interface StyleParams {
  thick: number;
  hl: HairlineDef;
  bump: number;
  drape: number;
  fringe: number;
}

export function hairStyleParams(style: string, bs: BodySpec, k: number): StyleParams {
  const race = bs.race.id;
  let thick = 0.014 * k;
  let hl: HairlineDef = { front: 0.93, temple: 1.12, side: 1.5, back: 2.2 };
  let bump = 0.22;
  let drape = 0;
  let fringe = 0;
  switch (style) {
    case 'cropped':
      thick = 0.006 * k;
      hl = { front: 0.9, temple: 1.08, side: 1.45, back: 2.1 };
      bump = 0.1;
      break;
    case 'short':
      thick = 0.017 * k;
      fringe = 0.12;
      break;
    case 'long':
      thick = 0.02 * k;
      hl = { front: 0.88, temple: 1.14, side: 1.62, back: 2.3 };
      drape = (bs.female ? 0.32 : 0.24) * k * (race === 'high_elf' ? 1.2 : 1);
      fringe = bs.female ? 0.02 : 0.08;
      break;
    case 'ponytail':
    case 'bun':
    case 'braid':
      thick = 0.013 * k;
      hl = { front: 0.88, temple: 1.12, side: 1.55, back: 2.2 };
      bump = 0.14;
      break;
    case 'curly':
      thick = 0.024 * k;
      hl = { front: 0.88, temple: 1.14, side: 1.55, back: 2.25 };
      bump = 0.5;
      fringe = 0.08;
      break;
    case 'wild':
      thick = 0.026 * k;
      hl = { front: 0.9, temple: 1.12, side: 1.58, back: 2.3 };
      bump = 0.55;
      fringe = 0.1;
      break;
    case 'mohawk':
      thick = 0.004 * k;
      break;
    case 'topknot':
      thick = 0.005 * k;
      // Seiten und Nacken ausrasiert (Schädelhaut trägt dort Stoppeln)
      hl = { front: 0.84, temple: 0.96, side: 1.02, back: 1.3 };
      break;
  }
  if (bs.female && (style === 'short' || style === 'cropped')) hl.side += 0.1;
  return { thick, hl, bump, drape, fringe };
}

/** Rand des Kopftuchs (Polarwinkel): vorn hinter dem Haaransatz, seitlich über den Ohren, hinten im Nacken */
export const KERCHIEF_EDGE: HairlineDef = { front: 0.74, temple: 1.02, side: 1.34, back: 2.02 };

/** Größter Haarabstand über der Kopfhaut (für Kopfbedeckungen) */
export function hairVolume(style: string, bs: BodySpec, k: number): number {
  if (style === 'none' || style === 'bald') return 0;
  const p = hairStyleParams(style, bs, k);
  return p.thick * (1 + p.bump * 0.6) + 0.002 * k;
}

// ───────────────────────────── Wachstum ─────────────────────────────

const _f = new THREE.Vector3();
const _n = new THREE.Vector3();
const X = new THREE.Vector3(1, 0, 0);

/** Einheitsrichtung → Winkel */
function angOf(d: THREE.Vector3): { th: number; ph: number } {
  return { th: Math.atan2(d.x, d.z), ph: Math.acos(clamp(d.y, -1, 1)) };
}

export function dirOf(th: number, ph: number, out = new THREE.Vector3()): THREE.Vector3 {
  return HeadShape.dir(th, ph, out);
}

/** Tangentiale Komponente von v an der Kugelstelle d (normiert) */
function tangent(d: THREE.Vector3, v: THREE.Vector3, out: THREE.Vector3): THREE.Vector3 {
  const k = v.dot(d);
  out.copy(v).addScaledVector(d, -k);
  if (out.lengthSq() < 1e-10) out.copy(X).addScaledVector(d, -d.x);
  return out.normalize();
}

/** Kämmrichtung an einer Kopfstelle (Einheitsrichtung ab Kopfmitte) */
type Flow = (d: THREE.Vector3, out: THREE.Vector3) => void;

/** Punkte gleichmäßig auf der Kugel (Fibonacci), gefiltert, höchstens n */
function fibRoots(n: number, filter: (th: number, ph: number) => boolean, seed: number): THREE.Vector3[] {
  const ga = PI * (3 - Math.sqrt(5));
  // Dichte so wählen, dass der gefilterte Bereich etwa n Punkte enthält – gleichmäßig verteilt, ohne Ausdünnen
  let N = 256;
  for (let pass = 0; pass < 2; pass++) {
    let hit = 0;
    for (let i = 0; i < N; i++) {
      const y = 1 - ((i + 0.5) / N) * 2;
      const a = i * ga + seed;
      const r = Math.sqrt(1 - y * y);
      if (filter(Math.atan2(Math.sin(a) * r, Math.cos(a) * r), Math.acos(y))) hit++;
    }
    if (!hit) return [];
    N = Math.max(8, Math.round((N * n) / hit));
  }
  const all: THREE.Vector3[] = [];
  for (let i = 0; i < N; i++) {
    const y = 1 - ((i + 0.5) / N) * 2;
    const r = Math.sqrt(1 - y * y);
    const a = i * ga + seed;
    const d = new THREE.Vector3(Math.sin(a) * r, y, Math.cos(a) * r);
    const g = angOf(d);
    if (filter(g.th, g.ph)) all.push(d);
  }
  return all;
}

/** stabile Spielart je Figur (Scheitelseite, Kämmrichtung): hängt nur an Volk, Geschlecht und Gesicht */
function variantOf(bs: BodySpec): number {
  const s = `${bs.race.id}|${bs.female ? 'f' : 'm'}|${bs.app.facePreset}|${bs.app.hairStyle}`;
  let h = 7;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 9973;
  return h;
}

// ───────────────────────────── Frisur ─────────────────────────────

export function buildHair(mb: MeshBuilder, bs: BodySpec, hs: HeadShape, style: string, cover: string): void {
  const prevSurf = mb.surface;
  mb.surface = SURF.hair;
  new HairBuilder(mb, bs, hs, style, cover).build();
  mb.surface = prevSurf;
}

interface GrowOpts {
  /** Länge (m) am Kopf; bei freiem Fall zusätzlich bis yEnd */
  len: number;
  /** Überstand über den Haaransatz (rad) */
  past: number;
  /** freier Fall bis zu dieser Höhe */
  yEnd?: number;
  /** vor (true) oder hinter die Schulter */
  front?: boolean;
  /** Abstand der freien Strähne von Hals und Kopf */
  gap?: number;
  /** ab diesem Polarwinkel frei */
  dropPh?: number;
  /** Schwung nach außen beim Verlassen des Kopfes */
  out?: number;
  /** Bindepunkt: dort endet die Strähne */
  tie?: THREE.Vector3;
}

class HairBuilder {
  private readonly k: number;
  private readonly tones: { hair: RGB; dark: RGB; light: RGB };
  private readonly limit: number;
  private readonly fine: boolean;
  private readonly P: StyleParams;
  private readonly body: HairBody;
  private readonly v: number;
  /** weniger Strähnen, wenn ein großer Bart dazukommt (Dreiecksbudget) */
  private readonly dens: number;
  private readonly short: boolean;

  constructor(
    private mb: MeshBuilder,
    private bs: BodySpec,
    private hs: HeadShape,
    private style: string,
    private cover: string,
  ) {
    this.k = hs.k;
    this.tones = hairTones(bs.hair);
    this.limit = coverLimit(cover);
    this.fine = mb.detail === 2;
    this.P = hairStyleParams(style, bs, hs.k);
    this.body = new HairBody(bs, hs);
    this.v = variantOf(bs);
    this.short = style === 'short' || style === 'cropped';
    this.dens = bs.app.beardStyle === 'braided' ? 0.71 : ['full', 'long', 'forked'].includes(bs.app.beardStyle) ? 0.85 : 1;
  }

  build(): void {
    const { style, limit } = this;
    if (limit > 5) {
      this.underHood();
      return;
    }
    if (style !== 'mohawk') this.cap();
    switch (style) {
      case 'cropped':
      case 'short':
        this.shortHair();
        break;
      case 'wild':
        this.wildHair();
        break;
      case 'curly':
        this.curls();
        break;
      case 'long':
        this.longHair();
        break;
      case 'mohawk':
        if (limit < 0.5) this.mohawk();
        break;
      default:
        this.tiedHair();
    }
  }

  // ── Grundlagen

  private edge(th: number): number {
    return hairline(this.P.hl, th);
  }

  /** Rand der Kopfbedeckung an dieser Stelle; das Kopftuch lässt vorn den Haaransatz frei */
  private limitAt(th: number): number {
    if (this.cover !== 'kerchief') return this.limit;
    return lerp(KERCHIEF_EDGE.front, this.limit, smoothstep(0.25, 1.2, Math.abs(th)));
  }

  /** Anteil der Haarfläche, der unter der Kopfbedeckung hervorschaut (Strähnenzahl) */
  private share(): number {
    if (this.limit === 0) return 1;
    const eb = Math.cos(2.05);
    return clamp((Math.cos(this.limit) - eb) / (1 - eb), 0.15, 1);
  }

  private visible(th: number, ph: number): boolean {
    return this.limit === 0 || ph > this.limitAt(th) - 0.02;
  }

  /** Höhe der Kappe über der Haut */
  private capOff(th: number, ph: number): number {
    const e = this.edge(th);
    const t = clamp(ph / Math.max(0.2, e), 0, 1);
    const lim = this.limitAt(th);
    const brim = lim > 0 ? lerp(0.35, 1, smoothstep(lim, lim + 0.4, ph)) : 1;
    // Kurzhaar: Seiten und Nacken flacher geschnitten, sonst wirkt es wie ein Helm
    const fade = this.short ? 1 - (this.bs.female ? 0.35 : 0.62) * smoothstep(0.85, 1.7, ph) : 1;
    return 0.0012 * this.k + this.P.thick * 0.82 * fade * (1 - smoothstep(0.62, 1, t) * 0.96) * brim;
  }

  /** dunkle Kappe unter den Strähnen: Volumen und geschlossene Fläche in Haarfarbe */
  private cap(): void {
    const { mb, hs, limit } = this;
    const det = mb.detail;
    const rows = lod(mb, 5, 9, 14);
    const cols = lod(mb, 12, 22, 36);
    const bumpy = this.style === 'curly' || this.style === 'wild';
    // fern trägt die Kappe allein die Frisur: volle Farbe, volle Höhe
    const c0 = det === 2 ? mix(this.tones.dark, this.tones.hair, 0.35) : det === 1 ? mix(this.tones.dark, this.tones.hair, 0.6) : this.tones.hair;
    mb.grid(rows, cols, true, (i, j, out) => {
      const th = (j / cols) * PI * 2 - PI;
      const e = this.edge(th) + (det === 0 ? 0.03 : this.P.bump < 0.15 ? -0.04 : 0);
      const ph0 = limit > 0 ? Math.max(0, Math.min(this.limitAt(th) - 0.05, e - 0.15)) : 0;
      const ph = ph0 + (e - ph0) * Math.pow(i / (rows - 1), 0.85);
      let off = this.capOff(th, ph);
      if (det === 0) off *= 1.25;
      if (bumpy) off *= 1 + 0.22 * Math.sin(th * 7 + ph * 5) * Math.sin(ph * 6 + 1.3) * smoothstep(0, 0.4, ph);
      if (i === rows - 1) off = 0.0004 * this.k;
      hs.surf(th, ph, off, out);
    }, {
      skin: SKIN_HEAD,
      color: (i, j, _x, _y, _z, out) => {
        const t = i / (rows - 1);
        const s = det === 2 ? 1 : 1 + 0.1 * Math.sin((j / cols) * PI * 2 * 9);
        setRGB(out, scaleRGB(c0, (1 - 0.14 * t) * s));
      },
      jitter: det === 2 ? 0 : 0.05,
      uvTile: 1,
    });
  }

  /**
   * Strähne wachsen lassen: am Kopf entlang des Strömungsfeldes (Höhe der Kappe), danach frei fallend mit
   * Schwerkraft und Kollision. Gibt null zurück, wenn unter der Kopfbedeckung nichts sichtbar bleibt.
   */
  private grow(d0: THREE.Vector3, flow: Flow, o: GrowOpts): Strand | null {
    const { hs, k } = this;
    const ds = 0.0065 * k;
    const s: Strand = { pts: [], ups: [], free: [] };
    const d = d0.clone().normalize();
    let len = 0;
    let a = angOf(d);
    const add = () => {
      if (!this.visible(a.th, a.ph)) return;
      s.pts.push(hs.surf(a.th, a.ph, this.capOff(a.th, a.ph), new THREE.Vector3()));
      s.ups.push(hs.normal(a.th, a.ph, new THREE.Vector3()));
      s.free.push(0);
    };
    add();
    const drop = o.dropPh ?? 9;
    for (let q = 0; q < 70 && len < o.len; q++) {
      flow(d, _f);
      tangent(d, _f, _f);
      d.addScaledVector(_f, ds / (0.098 * k)).normalize();
      a = angOf(d);
      len += ds;
      add();
      if (a.ph > this.edge(a.th) + o.past || a.ph > drop || (o.tie && d.dot(o.tie) > 0.985)) break;
    }
    if (o.yEnd !== undefined && s.pts.length > 1) this.fall(s, o);
    return s.pts.length > 2 ? s : null;
  }

  private fall(s: Strand, o: GrowOpts): void {
    const { hs, k } = this;
    const ds = 0.009 * k;
    const n0 = s.pts.length;
    const vel = s.pts[n0 - 1].clone().sub(s.pts[n0 - 2]).normalize();
    const p = s.pts[n0 - 1].clone();
    const front = o.front ?? p.z > hs.c.z;
    const gap = o.gap ?? 0.004 * k;
    const outw = o.out ?? 0;
    const rel = new THREE.Vector3();
    for (let q = 0; q < 90 && p.y > o.yEnd!; q++) {
      const f = Math.min(1, (q + 1) / 8);
      // Schwerkraft, etwas nach außen und je nach Lage vor oder hinter die Schulter
      _n.set(p.x - hs.c.x, 0, p.z - hs.c.z).normalize();
      const over = smoothstep(this.body.top + 0.09 * k, this.body.top - 0.01 * k, p.y);
      _f.set(_n.x * outw * (1 - f), -1, _n.z * outw * (1 - f) + (front ? 0.35 : -0.35) * over * (Math.abs(p.z) < 0.09 * k ? 1 : 0));
      vel.lerp(_f.normalize(), 0.3).normalize();
      p.addScaledVector(vel, ds);
      // Kopf
      rel.set((p.x - hs.c.x) / hs.hw, (p.y - hs.c.y) / hs.hh, (p.z - hs.c.z) / hs.hd);
      const rl = rel.length();
      if (rl > 1e-4) {
        rel.multiplyScalar(1 / rl);
        const ga = angOf(rel);
        hs.point(ga.th, ga.ph, _f);
        const rs = Math.hypot(_f.x - hs.c.x, _f.z - hs.c.z), rp = Math.hypot(p.x - hs.c.x, p.z - hs.c.z);
        if (p.y > hs.c.y - hs.hh * 1.02 && rp < rs + gap) {
          const m = (rs + gap) / Math.max(1e-4, rp);
          p.x = hs.c.x + (p.x - hs.c.x) * m;
          p.z = hs.c.z + (p.z - hs.c.z) * m;
        }
      }
      this.body.push(p, front, gap);
      s.pts.push(p.clone());
      const last = s.ups[s.ups.length - 1];
      const want = _n.set(p.x, 0, p.z - hs.c.z * 0.5);
      if (p.y < this.body.top) want.set(p.x * 0.35, 0.1, front ? 1 : -1).normalize().multiplyScalar(0.5);
      s.ups.push(last.clone().lerp(want.normalize(), 0.18).normalize());
      s.free.push(Math.min(1, (q + 1) / 5));
    }
  }

  // ── Bewegliche Teile (swing.ts): in jeder Detailstufe gleich angelegt

  /** Kette entlang einer Achse (Schweif, Zopf): Knoten gleichmäßig über den Parameter 0 … 1 */
  private chain(name: string, rows: number, axis: (t: number) => THREE.Vector3, o: Partial<SwingDef>): SwingPatch | null {
    return this.bs.swing.patch(name, () => {
      const rest = Array.from({ length: rows + 1 }, (_, r) => axis(r / rows));
      return { kind: 'back', cols: 1, rows, rest, follow: (r) => this.body.skin(rest[r], (r / rows) * 4), hang: 0.4, stiff: 1.5, air: 0.7, damp: 2.6, pad: 0.012 * this.k, reach: 0.8, ...o };
    });
  }

  /** Vorhang oder Strähne: je Spalte ein Linienzug, Reihen in festen Höhen von y0 bis y1 */
  private fallPatch(name: string, rows: number, strands: () => (Strand | null)[], y0: number, y1: number, o: Partial<SwingDef>): SwingPatch | null {
    return this.bs.swing.patch(name, () => {
      const cs = strands().filter((s): s is Strand => !!s), rest: THREE.Vector3[] = [];
      for (let r = 0; r <= rows; r++) for (const s of cs) rest.push(strandAt(s.pts, lerp(y0, y1, r / rows)));
      return { kind: 'back', cols: cs.length, rows, rest, follow: (r, c) => this.body.skin(rest[r * cs.length + c], 1), hang: 0.35, stiff: 1.6, air: 0.9, damp: 3.4, pad: 0.004 * this.k, reach: 0.6, ...o };
    });
  }

  private skin = (p: THREE.Vector3, t: number, s?: Strand): SkinW => {
    if (!s) return SKIN_HEAD;
    const n = s.free.length - 1;
    return this.body.skin(p, s.free[Math.min(n, Math.round(t * n))]);
  };

  /** Strähne abtasten, anheben und zeichnen */
  private lock(s: Strand | null, o: { rings: number; w: number; h: number; key: number; lift?: (t: number, free: number) => number; back?: LockOpts['back']; vary?: number; round?: number; taper?: (t: number) => number; rootDark?: number; swing?: SwingPatch | null }): void {
    if (!s) return;
    const { mb, k } = this;
    const r = resampleStrand(s, o.rings);
    if (o.lift) liftStrand(r, o.lift);
    const taper = o.taper ?? lockTaper;
    drawLock(mb, r, {
      w: (t) => o.w * taper(t),
      h: (t) => o.h * (0.45 + 0.55 * smoothstep(0, 0.3, t)) * (1 - 0.55 * smoothstep(0.55, 1, t)),
      color: lockColor(this.tones.hair, this.tones.dark, this.tones.light, o.vary ?? 0.9 + 0.2 * hash3(o.key, 4, 9), o.rootDark ?? 0.75),
      skin: (p, t) => (o.swing ? swingSkinAt(o.swing, p.x, p.y, SKIN_HEAD) : this.skin(p, t, r)),
      cells: this.fine ? (this.dens < 1 ? 3 : 4) : 2,
      wrap: 0.09 * k,
      back: o.back ?? 'none',
      round: o.round ?? 0.8,
      key: hash3(o.key, 1, 5),
    });
  }

  /**
   * Strähnen gleichmäßig über die Frisur verteilen: Verteilt werden die Mitten; von dort wächst jede Strähne gegen den
   * Strich zurück zum Ansatz und mit dem Strich zur Spitze. Am Haaransatz endet sie, die fehlende Länge kommt am
   * Ansatz dazu – so liegen auch am Rand lange, schlanke Strähnen statt kurzer Zacken.
   */
  private cover2(flow: Flow, o: { n: number; len: number; w: number; h: number; past: (th: number, key: number) => number; tip: (key: number) => number; lenVar?: number; minPh?: number; maxPh?: (th: number) => number; back?: LockOpts['back']; rings?: number; tie?: THREE.Vector3; sink?: number; round?: number; rootDark?: number; contrast?: number }): void {
    const { k, fine, mb } = this;
    if (mb.detail === 0) return;
    const n = Math.round(o.n * (fine ? 1 : 0.42) * this.dens);
    const wide = fine ? 1 : 1.55;
    const mids = fibRoots(Math.round(n * this.share()), (th, ph) => ph < (o.maxPh ? o.maxPh(th) : this.edge(th) - 0.05) && ph > (o.minPh ?? 0) && this.visible(th, ph - 0.12), 0.7 + (this.v % 7));
    const back: Flow = (d, out) => {
      flow(d, out);
      out.negate();
    };
    mids.forEach((m, q) => {
      const L = o.len * (1 + (o.lenVar ?? 0.35) * (hash3(q, 3, 5) - 0.5));
      const key = q + 1;
      // vorwärts messen, wie weit es bis zum Rand ist
      const fwd = this.walk(m, flow, L * 0.55, o.past(angOf(m).th, key), o.tie);
      const rest = L - fwd.len;
      const start = this.walk(m, back, rest, o.tie ? -0.02 : 9).end;
      const s = this.grow(start, flow, { len: L, past: o.past(angOf(m).th, key), tie: o.tie });
      const jitter = hash3(q, 8, 3);
      this.lock(s, {
        rings: o.rings ?? (fine ? 7 : 4),
        w: o.w * wide * (0.8 + 0.4 * jitter),
        h: o.h * (fine ? 1 : 1.2),
        key,
        back: o.back,
        round: o.round,
        rootDark: o.rootDark,
        lift: (t) => lerp(-(o.sink ?? o.h * 1.3 + 0.0012 * k), o.tip(key), smoothstep(0, 0.7, t)) - 0.0008 * k,
      });
    });
  }

  private walk(d0: THREE.Vector3, flow: Flow, len: number, past: number, tie?: THREE.Vector3): { end: THREE.Vector3; len: number } {
    const ds = 0.0065 * this.k;
    const d = d0.clone().normalize();
    let l = 0;
    while (l < len) {
      flow(d, _f);
      tangent(d, _f, _f);
      d.addScaledVector(_f, ds / (0.098 * this.k)).normalize();
      l += ds;
      const a = angOf(d);
      if (a.ph > this.edge(a.th) + past) break;
      if (a.ph < 0.02 || (tie && d.dot(tie) > 0.985)) break;
    }
    return { end: d, len: l };
  }

  // ── Frisuren

  /** Kämmrichtung kurzer Haare: 0 nach vorn (Pony), 1 Seitenscheitel, 2 zurückgekämmt */
  private combFlow(kind: number): Flow {
    const side = this.v % 2 ? 1 : -1;
    const whorl = dirOf(PI + 0.25 * side, 0.45);
    const radial = (d: THREE.Vector3, out: THREE.Vector3) => out.copy(d).multiplyScalar(d.dot(whorl)).sub(whorl);
    if (kind === 1) {
      const px = 0.42 * side;
      return (d, out) => {
        radial(d, out);
        tangent(d, out, out);
        // vorn und oben: vom Scheitel weg zur Seite, mit etwas Schwung nach vorn bzw. hinten
        const top = smoothstep(-0.35, 0.25, d.z) * smoothstep(-0.1, 0.35, d.y);
        const s = d.x > px ? 1 : -1;
        _n.set(s, -0.25 - 0.6 * Math.abs(d.x), s === -side ? 0.28 : -0.1);
        tangent(d, _n, _n);
        out.lerp(_n, top);
        // Schläfen nach hinten
        const temple = smoothstep(0.55, 0.85, Math.abs(d.x)) * smoothstep(-0.2, 0.3, d.z);
        out.z -= 0.75 * temple;
      };
    }
    if (kind === 2) {
      return (d, out) => {
        out.set(d.x * 0.35 + 0.12 * side * smoothstep(0.3, 0.8, d.z), -0.55 * smoothstep(-0.2, 0.9, Math.abs(d.x)) - 0.75 * smoothstep(0.1, -0.7, d.z), -1);
      };
    }
    return (d, out) => {
      radial(d, out);
      const f = smoothstep(0.15, 0.85, d.z);
      out.normalize();
      out.x += side * 0.42 * f;
      out.y -= 0.3 * f;
    };
  }

  private shortHair(): void {
    const { k, style, bs } = this;
    const crop = style === 'cropped';
    // Frauen: kurzer Schnitt mit Seitenscheitel; Männer: eine von drei Kämmrichtungen
    const kind = crop ? (this.v % 3 === 0 ? 2 : 0) : bs.female ? 1 : this.v % 3;
    const flow = this.combFlow(kind);
    const thick = this.P.thick;
    if (crop) {
      this.cover2(flow, {
        n: 150, len: 0.05 * k, w: 0.0064 * k, h: 0.0013 * k, sink: 0.0014 * k, round: 0.5, rootDark: 0.3,
        past: (_th, q) => 0.02 + 0.07 * hash3(q, 5, 5),
        tip: (q) => (0.0008 + 0.0012 * hash3(q, 6, 1)) * k,
        rings: this.fine ? 5 : 3,
      });
      return;
    }
    const fringe = kind === 0 ? 0.2 : kind === 1 ? 0.13 : 0.0;
    this.cover2(flow, {
      n: 96, len: (kind === 2 ? 0.094 : bs.female ? 0.1 : 0.084) * k, w: 0.0098 * k, h: 0.0036 * k,
      past: (th, q) => {
        const front = smoothstep(1.0, 0.4, Math.abs(th));
        const nape = smoothstep(2.2, 2.9, Math.abs(th));
        return 0.03 + fringe * front * (0.45 + 0.75 * hash3(q, 5, 5)) + (bs.female ? 0.16 : 0.09) * nape * hash3(q, 2, 5) + (bs.female ? 0.22 : 0.1) * smoothstep(0.9, 1.4, Math.abs(th)) * hash3(q, 9, 5);
      },
      tip: (q) => (0.0024 + 0.0045 * hash3(q, 6, 1)) * k,
      maxPh: (th) => this.edge(th) - 0.02,
    });
    if (this.mb.detail === 0) return;
    // Stirnpartie: ein paar kräftige Strähnen über den anderen
    if (this.limit === 0) {
      const nF = this.fine ? 9 : 5;
      const side = this.v % 2 ? 1 : -1;
      for (let q = 0; q < nF; q++) {
        const u = nF > 1 ? q / (nF - 1) : 0.5;
        const r = hash3(q, 12, this.v % 11);
        if (kind === 2) {
          // Tolle: vom Ansatz nach oben und hinten
          const s = this.grow(dirOf((u - 0.5) * 1.5, this.edge((u - 0.5) * 1.5) - 0.03), flow, { len: (0.1 + 0.02 * r) * k, past: 0.2 });
          this.lock(s, { rings: this.fine ? 8 : 5, w: 0.0125 * k * (this.fine ? 1 : 1.4), h: 0.005 * k, key: 200 + q, lift: (t) => (0.001 + 0.012 * Math.sin(Math.min(1, t * 1.25) * PI) * (1 - Math.abs(u - 0.5) * 0.9) + 0.003 * r) * k });
        } else {
          const th0 = kind === 1 ? side * (0.42 - u * 1.25) : (u - 0.5) * 1.35 - side * 0.2;
          const ph0 = kind === 1 ? 0.42 + 0.1 * r : 0.3 + 0.12 * r;
          const s = this.grow(dirOf(th0, ph0), flow, { len: (kind === 1 ? 0.1 : 0.085) * k * (0.9 + 0.25 * r), past: kind === 1 ? 0.12 + 0.16 * r : 0.16 + 0.16 * r });
          this.lock(s, { rings: this.fine ? 8 : 5, w: 0.0115 * k * (this.fine ? 1 : 1.4), h: 0.0046 * k, key: 200 + q, lift: (t) => (lerp(-0.002, 0.006 + 0.003 * r, smoothstep(0, 0.45, t)) - 0.002 * smoothstep(0.75, 1, t)) * k + thick * 0.06 });
        }
      }
    }
  }

  private wildHair(): void {
    const { k, fine } = this;
    const flow0 = this.combFlow(0);
    const flow: Flow = (d, out) => {
      flow0(d, out);
      // Wirbel und Unruhe
      out.normalize();
      out.x += 0.55 * Math.sin(d.x * 7 + d.y * 5 + this.v) + d.x * 0.5;
      out.y += 0.35 * Math.sin(d.z * 8 + d.x * 3 + this.v * 2);
    };
    this.cover2(flow, {
      n: 74, len: 0.088 * k, w: 0.0105 * k, h: 0.0044 * k, lenVar: 0.6,
      past: (th, q) => 0.04 + 0.2 * hash3(q, 5, 5) * (0.5 + 0.5 * smoothstep(0.6, 2.4, Math.abs(th))),
      tip: (q) => (0.006 + 0.014 * hash3(q, 6, 1)) * k * (this.limit > 0 ? 0.5 : 1),
      back: 'flat',
    });
    if (this.mb.detail === 0 && this.limit === 0) this.farSpikes();
    if (this.mb.detail === 0 || this.limit > 0) return;
    // abstehende Büschel obenauf
    const n = fine ? 26 : 13;
    fibRoots(n, (th, ph) => ph < this.edge(th) - 0.12, this.v % 13).forEach((d, q) => {
      const s = this.grow(d, flow, { len: (0.05 + 0.035 * hash3(q, 2, 2)) * k, past: 0.25 });
      const up = 0.018 + 0.026 * hash3(q, 7, 7);
      this.lock(s, { rings: fine ? 6 : 4, w: 0.011 * k * (fine ? 1 : 1.35), h: 0.005 * k, key: 300 + q, back: 'flat', lift: (t) => (-0.004 + (up + 0.004) * Math.pow(t, 1.5)) * k });
    });
  }

  private farSpikes(): void {
    const { mb, hs, k } = this;
    for (let q = 0; q < 7; q++) {
      const th = (q / 7) * PI * 2 + 0.3, ph = 0.5 + (q % 3) * 0.4;
      const base = hs.surf(th, ph, this.P.thick * 0.5, new THREE.Vector3());
      const tip = base.clone().addScaledVector(hs.normal(th, ph, _n), 0.03 * k).add(v3(0, -0.004 * k, -0.01 * k));
      mb.sweep([base, tip], [[0.02 * k, 0.014 * k], [0.001 * k, 0.001 * k]], 3, { color: this.tones.hair, skin: SKIN_HEAD });
    }
  }

  /** Locken: gewickelte Strähnen (Korkenzieher), die dem Fall des Haars folgen */
  private curls(): void {
    const { k, mb, fine, bs } = this;
    if (mb.detail === 0) return;
    const whorl = dirOf(PI, 0.25);
    const flow: Flow = (d, out) => {
      out.copy(d).multiplyScalar(d.dot(whorl)).sub(whorl).normalize();
      out.x += 0.4 * Math.sin(d.z * 9 + d.y * 4 + this.v);
      out.y -= 0.3;
    };
    const n = Math.round((fine ? 92 : 28) * this.dens);
    const mids = fibRoots(Math.round(n * this.share()), (th, ph) => ph < this.edge(th) + 0.02 && this.visible(th, ph - 0.05), 0.4 + (this.v % 5));
    // am Wirbel laufen die Locken auseinander: zusätzliche Locken quer darüber schließen die Lücke
    const crown = this.limit > 0 ? 0 : fine ? 16 : 6;
    const nRim = mids.length;
    for (let q = 0; q < crown; q++) {
      const a = q * 2.4, r = 0.4 * Math.sqrt((q + 0.5) / crown);
      const d = whorl.clone().add(new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r)).normalize();
      mids.push(d);
    }
    const across: Flow = (d, out) => {
      out.set(Math.cos(d.x * 40 + this.v), 0, Math.sin(d.x * 40 + this.v));
      out.addScaledVector(d, -out.dot(d)).normalize();
    };
    mids.forEach((d, q) => {
      const r = hash3(q, 2, 3), r2 = hash3(q, 5, 7);
      const L = (0.034 + 0.02 * r) * k;
      const s = this.grow(d, q < nRim ? flow : across, { len: L, past: 0.12 + 0.1 * r2 + (bs.female ? 0.12 : 0) });
      if (!s) return;
      const rings = fine ? 10 : 6;
      const c = resampleStrand(s, rings);
      const turns = fine ? 1.6 + 0.5 * r : 1.1;
      const R = (fine ? 0.0072 + 0.003 * r2 : 0.0085) * k;
      const pts: THREE.Vector3[] = [];
      const ups: THREE.Vector3[] = [];
      for (let i = 0; i <= rings; i++) {
        const t = i / rings;
        const T0 = (i < rings ? c.pts[i + 1].clone().sub(c.pts[i]) : c.pts[i].clone().sub(c.pts[i - 1])).normalize();
        const S0 = new THREE.Vector3().crossVectors(T0, c.ups[i]).normalize();
        const a = r * 6.28 + t * turns * PI * 2 * (q % 2 ? 1 : -1);
        const rr = R * (0.6 + 0.4 * Math.sin(Math.min(1, t * 1.3) * PI));
        const up = c.ups[i].clone().multiplyScalar(Math.cos(a)).addScaledVector(S0, Math.sin(a)).normalize();
        pts.push(c.pts[i].clone().addScaledVector(c.ups[i], (0.004 + 0.006 * r2) * k + rr * 0.35).addScaledVector(up, rr));
        ups.push(up);
      }
      const st: Strand = { pts, ups, free: pts.map(() => 0) };
      const col = lockColor(this.tones.hair, this.tones.dark, this.tones.light, 0.86 + 0.26 * hash3(q, 1, 9), 0.5);
      drawLock(mb, st, {
        w: (t) => (fine ? 0.0082 : 0.0105) * k * (0.55 + 0.45 * Math.sin(Math.min(1, 0.15 + t) * PI)) * (t > 0.85 ? 1 - (t - 0.85) * 4 : 1),
        h: () => 0.0032 * k,
        color: (t, e, out) => {
          col(t, e, out);
          // Innenseite der Windung dunkler
          const inner = 0.72 + 0.28 * clamp(ups[Math.round(t * rings)].dot(c.ups[Math.round(t * rings)]) * 0.5 + 0.7, 0, 1);
          out[0] *= inner;
          out[1] *= inner;
          out[2] *= inner;
        },
        skin: SKIN_HEAD,
        cells: 2,
        back: 'flat',
        round: 1,
        key: r,
      });
    });
  }

  /** Langes, offenes Haar mit Scheitel */
  private longHair(): void {
    const { k, mb, hs, bs, fine, limit } = this;
    const det = mb.detail;
    const drape = this.P.drape;
    const side0 = this.v % 2 ? 1 : -1;
    const part = bs.female ? (this.v % 3 === 0 ? 0 : 0.2 * side0) : 0.1 * side0;
    const flow: Flow = (d, out) => {
      const s = d.x >= part ? 1 : -1;
      const ax = Math.abs(d.x - part);
      out.set(s * (1 - 0.75 * smoothstep(0.2, 0.9, ax)), -0.15 - 1.1 * smoothstep(0.15, 0.85, ax), -0.32 * smoothstep(0.1, 0.8, d.z) - 0.1);
      const bk = smoothstep(0.05, -0.45, d.z);
      out.x = lerp(out.x, d.x * 0.35, bk);
      out.y = lerp(out.y, -1, bk);
      out.z = lerp(out.z, -0.55, bk);
    };
    const edgeY = hs.c.y - hs.hh * 0.08;
    const yEnd = (front: boolean, r: number) => edgeY - (front ? (bs.female ? drape * 0.86 : drape * 0.62) : drape) * (1 - 0.16 * r);
    // ── Vorhang unter den Strähnen: geschlossene Fläche von den Schläfen um den Hinterkopf
    const cc = lod(mb, 9, 17, 27);
    const rr = lod(mb, 4, 8, 11);
    const th0 = 1.2;
    const cols: Strand[] = [];
    const curtain = (u: number, r: number): Strand | null => {
      let th = th0 + (PI * 2 - 2 * th0) * u;
      if (th > PI) th -= PI * 2;
      const e = this.edge(th);
      return this.grow(dirOf(th, Math.max(limit, e - 0.16)), (d, out) => out.set(d.x * 0.25, -1, d.z * 0.2), {
        len: 0.05 * k, past: 0.0, yEnd: yEnd(false, r) + 0.012 * k, front: false, gap: 0.004 * k,
      });
    };
    for (let j = 0; j < cc; j++) {
      const s = curtain(j / (cc - 1), 0.5 + 0.35 * Math.sin(j * 2.4));
      if (s) cols.push(resampleStrand(s, rr));
    }
    // Der Vorhang schwingt als Tuch, die Strähnen vor der Schulter hängen an zwei eigenen Ketten
    const yFree = hs.c.y - hs.hh * 0.72;
    const back = this.fallPatch('haar', drape > 0.27 * k ? 3 : 2, () => [0.12, 0.5, 0.88].map((u) => curtain(u, 0.4)), yFree, yEnd(false, 0.4), {});
    const swingFront = (s: number) => this.fallPatch(s > 0 ? 'haarL' : 'haarR', 3, () => {
      const base = dirOf(0, 0.6);
      base.x = part + s * 0.16;
      return [this.grow(base.normalize(), flow, { len: 0.3 * k, past: 0.06, dropPh: 1.75, yEnd: yEnd(true, 0.4), front: true, gap: 0.01 * k, out: 0.55 })];
    }, yFree, yEnd(true, 0.4), { kind: 'front', stiff: 1.3 });
    if (cols.length > 3) {
      const paint = (f: number) => (i: number, j: number, _x: number, _y: number, _z: number, out: RGB) => {
        const t = i / rr;
        const c = det === 2 ? mix(this.tones.dark, this.tones.hair, 0.3) : mix(this.tones.dark, this.tones.hair, 0.72 - 0.25 * (j % 2));
        setRGB(out, scaleRGB(c, f * (1 - 0.12 * t)));
      };
      const at = (i: number, j: number, off: number, out: THREE.Vector3) => {
        const s = cols[j];
        const ridge = det === 1 ? (j % 2 ? 0.0028 : -0.0012) * k * Math.min(1, i / 2) : 0;
        out.copy(s.pts[i]).addScaledVector(s.ups[i], off + ridge);
      };
      const skin = (i: number, j: number, x: number, y: number, z: number): SkinW => (back ? swingSkinAt(back, x, y, SKIN_HEAD) : this.body.skin(_f.set(x, y, z), cols[j].free[i]));
      const lastJ = cols.length - 1;
      mb.grid(rr + 1, cols.length, false, (i, j, out) => at(i, j, det === 0 ? 0.004 * k : 0, out), { skin, color: paint(1), facing: v3(0, 0, -1), uvTile: 1 });
      mb.grid(rr + 1, Math.ceil(cols.length / 2), false, (i, j, out) => at(i, Math.min(lastJ, j * 2), -0.0035 * k, out), {
        skin: (i, j, x, y, z) => skin(i, Math.min(lastJ, j * 2), x, y, z), color: paint(0.6), facing: v3(0, 0, 1),
      });
    }
    if (det === 0) {
      if (bs.female && limit < 1.3) this.farFrontLocks(swingFront);
      return;
    }
    // ── Strähnen vom Scheitel (obere Lage), dahinter vom Wirbel, darunter eine Zwischenlage
    const roots: { d: THREE.Vector3; layer: number }[] = [];
    const nTop = Math.round((fine ? 11 : 5) * this.dens);
    for (const s of [1, -1]) {
      for (let q = 0; q < nTop; q++) {
        const u = q / (nTop - 1);
        // Scheitellinie: von der Stirn über den Kopf zum Hinterkopf
        const ph = lerp(0.72, -0.62, Math.pow(u, 0.95));
        const base = ph >= 0 ? dirOf(0, ph) : dirOf(PI, -ph);
        base.x = part + s * 0.03;
        roots.push({ d: base.normalize(), layer: 2 });
      }
      const nMid = Math.round((fine ? 9 : 4) * this.dens);
      for (let q = 0; q < nMid; q++) {
        const u = (q + 0.5) / nMid;
        const ph = lerp(0.78, -1.1, u);
        const base = ph >= 0 ? dirOf(0, ph) : dirOf(PI, -ph);
        base.x += part + s * 0.42;
        roots.push({ d: base.normalize(), layer: 1 });
      }
    }
    const nBack = Math.round((fine ? 11 : 5) * this.dens);
    for (let q = 0; q < nBack; q++) roots.push({ d: dirOf(PI + ((q - (nBack - 1) / 2) / nBack) * 2.6, 0.95 + 0.25 * (q % 2)), layer: 1 });
    roots.forEach((r0, q) => {
      const r = hash3(q, 3, 7);
      // vordere Strähnen fallen bei Frauen vor die Schulter
      const frontPart = r0.layer === 2 ? r0.d.z > 0.42 : r0.d.z > 0.45;
      const front = bs.female && frontPart && limit < 1.3;
      const s = this.grow(r0.d, flow, { len: 0.3 * k, past: 0.06, dropPh: 1.75, yEnd: yEnd(front, r), front, gap: (0.004 + 0.003 * r0.layer + 0.003 * r) * k, out: frontPart ? 0.55 : 0.25 });
      const wv = 0.0035 * k * (bs.female ? 1.3 : 0.8);
      if (s) {
        // leichte Welle im freien Teil
        const n = s.pts.length;
        for (let i = 1; i < n; i++) {
          if (s.free[i] <= 0) continue;
          _n.subVectors(s.pts[i], s.pts[i - 1]).normalize().cross(s.ups[i]);
          s.pts[i].addScaledVector(_n, wv * s.free[i] * Math.sin(i * 0.33 + r * 6.3));
        }
      }
      this.lock(s, {
        rings: fine ? 14 : 8,
        w: (0.0135 + 0.004 * r) * k * (fine ? 1 : 1.65),
        h: 0.0046 * k,
        key: 400 + q,
        swing: front ? swingFront(s && s.pts[s.pts.length - 1].x < 0 ? -1 : 1) : back,
        back: 'flat',
        taper: (t) => (0.25 + 0.75 * smoothstep(0, 0.16, t)) * (t < 0.66 ? 1 : Math.pow(1 - Math.pow((t - 0.66) / 0.34, 2), 0.8)),
        lift: (t) => (lerp(-0.0065, 0.0015 + r0.layer * 0.002 + 0.0025 * hash3(q, 5, 5), smoothstep(0, 0.2, t))) * k,
        rootDark: 0.45,
      });
    });
  }

  private farFrontLocks(swing: (side: number) => SwingPatch | null): void {
    const { mb, hs, k } = this;
    for (const side of [1, -1]) {
      const a = hs.surf(side * 1.15, 1.3, this.P.thick * 0.7, new THREE.Vector3());
      const b = a.clone().add(v3(side * 0.012 * k, -0.1 * k, 0.012 * k));
      const c = a.clone().add(v3(side * 0.02 * k, -0.2 * k, 0.045 * k));
      this.body.push(c, true, 0.004 * k);
      const sp = swing(side);
      const skin = (p: THREE.Vector3): SkinW => (sp ? swingSkinAt(sp, p.x, p.y, SKIN_HEAD) : this.body.skin(p, 1));
      mb.sweep([a, b, c], [[0.008 * k, 0.022 * k], [0.008 * k, 0.02 * k], [0.001 * k, 0.002 * k]], 3, {
        color: this.tones.hair, skins: [SKIN_HEAD, skin(b), skin(c)], up: v3(side, 0, 0.3),
      });
    }
  }

  /** Zurückgebundenes Haar: Strähnen laufen glatt zum Bindepunkt, dann Schweif, Zopf oder Knoten */
  private tiedHair(): void {
    const { style, bs, k, hs, mb, fine, limit } = this;
    const overShoulder = style === 'braid' && bs.female;
    const tieA: [number, number] = style === 'topknot' ? [PI, 0.42] : style === 'bun' ? [PI, 1.0] : overShoulder ? [-2.2, 1.95] : style === 'braid' ? [PI, 1.8] : [PI, 1.42];
    const tie = dirOf(tieA[0], tieA[1]);
    if (mb.detail > 0) {
      const flow: Flow = (d, out) => {
        out.copy(tie).addScaledVector(d, -tie.dot(d)).normalize();
        // vorn erst über den Kopf nach hinten, nicht quer über die Stirn
        const a = angOf(d);
        const near = smoothstep(this.edge(a.th) - 0.55, this.edge(a.th) - 0.05, a.ph) * smoothstep(-0.1, 0.5, d.z);
        if (style !== 'topknot') out.y += 0.9 * near;
        out.z -= 0.35 * near;
      };
      // Fläche: lange, flach anliegende Strähnen, alle zum Bindepunkt gekämmt
      this.cover2(flow, {
        n: style === 'topknot' ? 34 : 62, len: (style === 'topknot' ? 0.075 : 0.125) * k, w: 0.0105 * k, h: 0.0028 * k, lenVar: 0.3, tie,
        past: () => 0.4, tip: (q) => (0.0012 + 0.0016 * hash3(q, 6, 1)) * k, rings: fine ? 8 : 4, sink: 0.0026 * k, round: 0.65, rootDark: 0.25,
        maxPh: (th) => this.edge(th) - 0.12,
      });
      // Kranz am Haaransatz: feine Strähnen, die aus der Haut kommen
      const n = Math.round((fine ? 42 : 18) * this.dens);
      for (let q = 0; q < n; q++) {
        const r = hash3(q, 2, 9);
        const th = ((q + 0.5) / n) * PI * 2 - PI;
        const ph = this.edge(th) + 0.03 - 0.05 * r;
        const d0 = dirOf(th, ph);
        if (Math.acos(clamp(d0.dot(tie), -1, 1)) < 0.35 || !this.visible(th, ph)) continue;
        this.lock(this.grow(d0, flow, { len: (0.085 + 0.03 * r) * k, past: 0.4, tie }), {
          rings: fine ? 8 : 5,
          w: (0.0098 + 0.0025 * r) * k * (fine ? 1 : 1.6),
          h: 0.003 * k,
          key: 500 + q,
          taper: (t) => (0.3 + 0.7 * smoothstep(0, 0.2, t)) * Math.pow(1 - Math.pow(clamp((t - 0.5) / 0.5, 0, 1), 2), 0.6),
          lift: (t) => lerp(-0.0002, 0.0026, smoothstep(0, 0.4, t)) * k,
          round: 0.65,
          rootDark: 0.3,
        });
      }
      // lose Strähnen an den Schläfen (Frauen)
      if (bs.female && limit === 0 && style !== 'topknot') {
        for (const side of [1, -1]) {
          const temple = (q: number): Strand | null => {
            const r = hash3(q, side + 3, this.v % 9);
            return this.grow(dirOf(side * (0.62 + 0.2 * q), this.edge(0.62) - 0.12), (d, out) => out.set(side * 0.9, -0.75, 0.05 - 0.3 * d.z), {
              len: 0.06 * k, past: 0.1, yEnd: hs.c.y - (0.075 + 0.035 * r - 0.03 * q) * k, front: true, gap: 0.004 * k, out: 0.5,
            });
          };
          const swing = this.fallPatch(side > 0 ? 'schlaefeL' : 'schlaefeR', 2, () => [temple(0)], hs.c.y + 0.012 * k, hs.c.y - (0.075 + 0.035 * hash3(0, side + 3, this.v % 9)) * k, { kind: 'front', stiff: 1.8, air: 1, pad: 0.002 * k });
          for (let q = 0; q < (fine ? 2 : 1); q++) {
            this.lock(temple(q), {
              swing, rings: fine ? 10 : 6, w: (0.0062 - 0.0014 * q) * k, h: 0.0028 * k, key: 560 + q + side, back: 'flat', lift: (t) => 0.003 * k * smoothstep(0, 0.2, t) });
          }
        }
      }
    }
    if (style === 'ponytail') this.ponytail(tieA);
    else if (style === 'braid') this.braid(tieA, overShoulder);
    else if (style === 'bun') {
      if (limit === 0 || this.cover === 'kerchief') this.bun(tieA);
    } else if (style === 'topknot' && limit < 0.4) this.topknot(tieA);
  }

  private bandColor(): RGB {
    return rgb(this.v % 3 === 0 ? '#7a2f2a' : this.v % 3 === 1 ? '#5a3a22' : '#3c4a5e');
  }

  private band(p: THREE.Vector3, dir: THREE.Vector3, r: number, h: number, skin: SkinW): void {
    const { mb } = this;
    const prev = mb.surface;
    mb.surface = SURF.leather;
    const pts = [-1, -0.45, 0.45, 1].map((t) => p.clone().addScaledVector(dir, t * h));
    mb.sweep(pts, [0.86, 1.02, 1.02, 0.86].map((f) => [r * f, r * f] as [number, number]), lod(mb, 5, 7, 10), { color: this.bandColor(), skin, capStart: true, capEnd: true });
    mb.surface = prev;
  }

  private ponytail(tieA: [number, number]): void {
    const { hs, k, bs, mb, fine } = this;
    const tieP = hs.surf(tieA[0], tieA[1], 0.006 * k, new THREE.Vector3());
    const nn = hs.normal(tieA[0], tieA[1], new THREE.Vector3());
    const a = tieP.clone().addScaledVector(nn, 0.004 * k);
    const len = 0.25 * k * (bs.female ? 1.2 : 0.95);
    const n = lod(mb, 4, 8, 14);
    const path = (m: number) => {
      const pts = bezier3(a, a.clone().add(v3(0, 0.03 * k, -0.07 * k)), a.clone().add(v3(0.004 * k, -len * 0.45, -0.075 * k)), a.clone().add(v3(-0.006 * k, -len, -0.03 * k)), m);
      for (const p of pts) this.body.push(p, false, 0.022 * k);
      return pts;
    };
    const axis = path(n);
    const swing = this.chain('schweif', 4, (t) => path(4)[Math.round(t * 4)], { pad: 0.014 * k });
    const rad = (t: number) => (0.0125 + 0.0135 * Math.sin(Math.min(1, 0.05 + t * 1.5) * PI * 0.62)) * k * (1 - Math.pow(t, 3) * 0.9);
    const skin = (p: THREE.Vector3, t: number) => (swing ? swingSkin(swing, 0, t * 4, SKIN_HEAD) : this.body.skin(p, t * 4));
    if (mb.detail === 0) mb.sweep(axis, axis.map((_, q) => { const r = rad(q / n) * 1.1; return [r, r * 0.8] as [number, number]; }), 4, { color: this.tones.hair, skins: axis.map((p, q) => skin(p, q / n)), capEnd: true });
    else lockBundle(mb, axis, rad, fine ? 12 : 6, this.tones, skin, { rings: fine ? 14 : 7, cells: fine ? 3 : 2, twist: 1.1, key: this.v % 17 });
    this.band(a.clone().addScaledVector(nn, 0.004 * k), axis[1].clone().sub(axis[0]).normalize(), 0.0145 * k, 0.0065 * k, SKIN_HEAD);
  }

  private braid(tieA: [number, number], over: boolean): void {
    const { hs, k, bs, mb, fine } = this;
    const a = hs.surf(tieA[0], tieA[1], 0.006 * k, new THREE.Vector3());
    const len = 0.3 * k * (bs.female ? 1.12 : 1);
    const n = lod(mb, 5, 14, 34);
    const path = (m: number) => {
      const pts = over
        ? bezier3(a, a.clone().add(v3(-0.022 * k, -0.05 * k, 0.0)), a.clone().add(v3(-0.012 * k, -len * 0.5, 0.12 * k)), a.clone().add(v3(0.012 * k, -len, 0.16 * k)), m)
        : bezier3(a, a.clone().add(v3(0, -0.05 * k, -0.04 * k)), a.clone().add(v3(0, -len * 0.5, -0.06 * k)), a.clone().add(v3(0, -len, -0.04 * k)), m);
      for (const p of pts) this.body.push(p, over, 0.013 * k);
      return pts;
    };
    const axis = path(n);
    // geflochten: schwerer als offenes Haar, der Wind greift kaum an
    const swing = this.chain('zopf', 4, (t) => path(4)[Math.round(t * 4)], { kind: over ? 'front' : 'back', air: 0.35, damp: 2, reach: 0.65 });
    const skinAt = (t: number) => (swing ? swingSkin(swing, 0, clamp(t, 0, 1) * 4, SKIN_HEAD) : this.body.skin(axis[Math.round(clamp(t, 0, 1) * n)], t * 4));
    const radius = (t: number) => (0.0185 - 0.0075 * t) * k * (0.8 + 0.2 * smoothstep(0, 0.12, t));
    const { hair, dark, light } = this.tones;
    if (mb.detail > 0) {
      plait(mb, axis, radius, hair, dark, light, skinAt, v3(1, 0, over ? 0.4 : 0), k, fine ? 5 : 3.5, fine ? 7 : 4);
    } else {
      mb.sweep(axis, axis.map((_, q) => { const r = radius(q / n); return [r, r * 0.8] as [number, number]; }), 4, { skins: axis.map((_, q) => skinAt(q / n)), color: hair, jitter: 0.08 });
    }
    const end = axis[n];
    const dir = end.clone().sub(axis[n - 1]).normalize();
    this.band(end.clone(), dir, 0.0115 * k, 0.006 * k, skinAt(1));
    if (mb.detail > 0) {
      const tuft = [0, 0.012, 0.026, 0.042].map((x) => end.clone().addScaledVector(dir, x * k));
      lockBundle(mb, tuft, (t) => (0.0085 + 0.004 * Math.sin(t * PI)) * k * (1 - 0.8 * t * t), fine ? 6 : 4, this.tones, () => skinAt(1), { rings: fine ? 5 : 3, cells: 2, twist: 0.3 });
    }
    if (bs.race.id === 'dwarf' && bs.optS('beardRings', 'iron') !== 'none' && bs.app.beardStyle === 'none') {
      const ringCol = rgb(bs.optS('beardRings', 'iron') === 'gold' ? '#d8b04a' : '#8a8e96');
      const qi = Math.round(n * 0.7);
      metalRing(mb, axis[qi], axis[qi + 1].clone().sub(axis[qi]).normalize(), radius(0.7) * 1.1, 0.012 * k, ringCol, skinAt(0.7), mb.detail);
    }
  }

  private bun(tieA: [number, number]): void {
    const { hs, k, mb, fine } = this;
    const nn = hs.normal(tieA[0], tieA[1], new THREE.Vector3());
    const c = hs.surf(tieA[0], tieA[1], 0.024 * k, new THREE.Vector3());
    if (mb.detail > 0) wrappedKnot(mb, c, nn, 0.036 * k, this.tones, SKIN_HEAD, fine);
    else mb.ellipsoid(c, 0.038 * k, 0.035 * k, 0.032 * k, 3, 6, { color: this.tones.hair, skin: SKIN_HEAD });
    this.band(hs.surf(tieA[0], tieA[1], 0.004 * k, new THREE.Vector3()), nn, 0.024 * k, 0.005 * k, SKIN_HEAD);
  }

  private topknot(tieA: [number, number]): void {
    const { hs, k, mb, fine } = this;
    const nn = hs.normal(tieA[0], tieA[1], new THREE.Vector3());
    const c = hs.surf(tieA[0], tieA[1], 0.02 * k, new THREE.Vector3());
    if (mb.detail > 0) wrappedKnot(mb, c, nn, 0.026 * k, this.tones, SKIN_HEAD, fine);
    else mb.ellipsoid(c, 0.028 * k, 0.026 * k, 0.028 * k, 3, 5, { color: this.tones.hair, skin: SKIN_HEAD });
    this.band(hs.surf(tieA[0], tieA[1], 0.005 * k, new THREE.Vector3()), nn, 0.0185 * k, 0.005 * k, SKIN_HEAD);
    // Schweif aus dem Knoten nach hinten
    const a = c.clone().add(v3(0, 0.012 * k, -0.018 * k));
    const n = lod(mb, 3, 6, 10);
    const path = (m: number) => bezier(a, a.clone().add(v3(0, 0.03 * k, -0.065 * k)), a.clone().add(v3(0, -0.075 * k, -0.085 * k)), m);
    const axis = path(n);
    const swing = this.chain('knoten', 3, (t) => path(3)[Math.round(t * 3)], { stiff: 1.4, follow: () => SKIN_HEAD });
    const skin = (t: number) => (swing ? swingSkin(swing, 0, t * 3, SKIN_HEAD) : SKIN_HEAD);
    const rad = (t: number) => (0.009 + 0.006 * Math.sin(Math.min(1, t * 1.4) * PI * 0.7)) * k * (1 - Math.pow(t, 3) * 0.9);
    if (mb.detail === 0) mb.sweep(axis, axis.map((_, q) => { const r = rad(q / n) * 1.2; return [r, r] as [number, number]; }), 4, { color: this.tones.hair, skins: axis.map((_, q) => skin(q / n)), capEnd: true });
    else lockBundle(mb, axis, rad, fine ? 8 : 5, this.tones, (_p, t) => skin(t), { rings: fine ? 9 : 5, cells: 2, twist: 0.8 });
  }

  /** Irokese: Kamm aus schmalen, nach hinten geschwungenen Strähnen in drei Reihen */
  private mohawk(): void {
    const { hs, k, mb, fine } = this;
    const det = mb.detail;
    const N = lod(mb, 5, 11, 21);
    const rowsX = det === 0 ? [0] : det === 1 ? [0] : [-1, 0, 1];
    for (let q = 0; q < N; q++) {
      const t = q / (N - 1);
      const phm = 0.92 - t * 2.7; // von der Stirn über den Scheitel in den Nacken
      const H = (0.05 + 0.032 * Math.sin(Math.pow(t, 0.8) * PI) - 0.014 * t) * k;
      for (const m of rowsX) {
        const r = hash3(q, m + 2, 2);
        const th = phm >= 0 ? m * 0.1 / Math.max(0.35, Math.sin(phm)) : PI - (m * 0.1) / Math.max(0.35, Math.sin(-phm));
        const ph = Math.max(0.02, Math.abs(phm) + (m ? 0.03 : 0));
        const root = hs.surf(th, ph, -0.002 * k, new THREE.Vector3());
        const nn = hs.normal(0, 0.02, new THREE.Vector3()).lerp(hs.normal(th, ph, _n), 0.8).normalize();
        const h = H * (m ? 0.86 : 1) * (0.88 + 0.24 * r);
        const mid = root.clone().addScaledVector(nn, h * 0.6);
        const tip = root.clone().addScaledVector(nn, h).add(v3((m * 0.004 + 0.004 * (r - 0.5)) * k, -0.004 * k, -(0.018 + 0.014 * r) * k));
        const nR = fine ? 5 : det === 1 ? 3 : 2;
        const pts = bezier(root, mid, tip, nR);
        const up = v3(m === 0 ? (q % 2 ? 1 : -1) : m, 0, 0);
        drawLock(mb, { pts, ups: pts.map(() => up), free: pts.map(() => 0) }, {
          w: (x) => (fine ? 0.0125 : det === 1 ? 0.019 : 0.034) * k * (0.8 + 0.2 * smoothstep(0, 0.3, x)) * Math.pow(1 - x * x, 0.7),
          h: (x) => (fine ? 0.0042 : 0.008) * k * (1 - 0.75 * x),
          color: lockColor(this.tones.hair, this.tones.dark, this.tones.light, 0.88 + 0.24 * r, 0.8),
          skin: SKIN_HEAD,
          cells: fine ? 3 : 2,
          back: 'lens',
          key: r,
        });
      }
    }
  }

  /** Unter der Kapuze: nur Strähnen vorn bei langem Haar */
  private underHood(): void {
    const { style, k, hs, mb, fine } = this;
    if (style !== 'long' && style !== 'braid' && style !== 'wild') return;
    const n = lod(mb, 1, 2, 4);
    for (const side of [1, -1]) {
      const lockOf = (u: number, r: number, m: number): Strand => {
        const a = hs.surf(side * (0.86 + 0.24 * u), 1.32 + 0.12 * u, 0.005 * k, new THREE.Vector3());
        const b = a.clone().add(v3(side * 0.012 * k, -0.11 * k, 0.012 * k));
        const c = b.clone().add(v3(side * (0.002 + 0.01 * u) * k, -(0.075 + 0.03 * r) * k, 0.02 * k));
        const pts = bezier(a, b, c, m);
        for (const p of pts) this.body.push(p, true, 0.006 * k);
        return { pts, ups: pts.map(() => v3(side * 0.85, 0, 0.5).normalize()), free: pts.map((_, i) => Math.min(1, i / 2)) };
      };
      const mid = lockOf(0.5, 0.5, 11).pts;
      const swing = this.fallPatch(side > 0 ? 'kapuzeL' : 'kapuzeR', 2, () => [lockOf(0.5, 0.5, 11)], hs.c.y - 0.25 * hs.hh, mid[11].y, { kind: 'front' });
      for (let q = 0; q < n; q++) {
        const u = n > 1 ? q / (n - 1) : 0.5, m = lod(mb, 3, 6, 11);
        this.lock(lockOf(u, hash3(q, side + 2, 6), m), { swing, rings: m, w: 0.0125 * k * (fine ? 1 : 1.5), h: 0.005 * k, key: 700 + q, back: 'flat', lift: () => 0.001 * k });
      }
    }
  }
}

// ───────────────────────────── Zöpfe, Knoten, Ringe ─────────────────────────────

/**
 * Dreistrang-Flechte entlang einer Achse: jeder Strang läuft in einer liegenden Acht um die Achse
 * (seitlich sin(ωt), in der Tiefe sin(2ωt)/2) – die typische Zopfstruktur.
 */
export function plait(
  mb: MeshBuilder,
  axis: THREE.Vector3[],
  radius: (t: number) => number,
  hair: RGB,
  dark: RGB,
  light: RGB,
  skinAt: (t: number) => SkinW,
  upHint: THREE.Vector3,
  k: number,
  turns: number,
  seg = 5,
): void {
  const n = axis.length - 1;
  // Rahmen entlang der Achse
  const T: THREE.Vector3[] = [];
  const S: THREE.Vector3[] = [];
  const D: THREE.Vector3[] = [];
  let side = upHint.clone();
  for (let q = 0; q <= n; q++) {
    const t = (q === n ? axis[q].clone().sub(axis[q - 1]) : axis[q + 1].clone().sub(axis[q])).normalize();
    side = side.addScaledVector(t, -side.dot(t)).normalize();
    T.push(t);
    S.push(side.clone());
    D.push(new THREE.Vector3().crossVectors(t, side).normalize());
  }
  for (let m = 0; m < 3; m++) {
    const ph0 = (m * 2 * PI) / 3;
    const pts: THREE.Vector3[] = [];
    const radii: [number, number][] = [];
    const cols: RGB[] = [];
    const skins: SkinW[] = [];
    for (let q = 0; q <= n; q++) {
      const t = q / n;
      const a = t * turns * PI * 2 + ph0;
      const R = radius(t);
      pts.push(axis[q].clone().addScaledVector(S[q], Math.sin(a) * R * 0.62).addScaledVector(D[q], Math.sin(2 * a) * R * 0.3));
      // Strang oben (vorn) heller, hinten dunkler
      const front = 0.5 + 0.5 * Math.sin(2 * a);
      const rr = R * 0.52;
      radii.push([rr, rr * 1.15]);
      cols.push(mix(mix(dark, hair, 0.5 + 0.5 * front), light, 0.25 * front));
      skins.push(skinAt(t));
    }
    mb.sweep(pts, radii, seg, { cols, skins, up: D[0], capStart: true, capEnd: true, uvTile: 1 });
  }
}

/** Gewickelter Haarknoten: Strähnen laufen in zwei Lagen spiralig um eine Kuppel zur Mitte */
export function wrappedKnot(mb: MeshBuilder, c: THREE.Vector3, axis: THREE.Vector3, r: number, tones: { hair: RGB; dark: RGB; light: RGB }, skin: SkinW, fine: boolean): void {
  const up = axis.clone().normalize();
  const e1 = new THREE.Vector3().crossVectors(up, new THREE.Vector3(1, 0, 0.01)).normalize();
  const e2 = new THREE.Vector3().crossVectors(up, e1).normalize();
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), up);
  mb.ellipsoid(c, r * 0.9, r * 0.74, r * 0.9, fine ? 6 : 4, fine ? 12 : 8, { color: mix(tones.dark, tones.hair, 0.3), skin }, q);
  const n = fine ? 9 : 5;
  const rings = fine ? 10 : 5;
  const p = new THREE.Vector3(), u = new THREE.Vector3();
  for (let m = 0; m < n; m++) {
    const a0 = (m / n) * PI * 2;
    const pts: THREE.Vector3[] = [], ups: THREE.Vector3[] = [];
    for (let i = 0; i <= rings; i++) {
      const t = i / rings;
      const a = a0 + t * 2.5;
      const ph = lerp(2.15, 0.12, Math.pow(t, 0.85));
      const sx = Math.sin(ph), cy = Math.cos(ph);
      u.copy(e1).multiplyScalar(Math.cos(a) * sx).addScaledVector(e2, Math.sin(a) * sx).addScaledVector(up, cy).normalize();
      p.copy(c).addScaledVector(e1, Math.cos(a) * sx * r * 0.93).addScaledVector(e2, Math.sin(a) * sx * r * 0.93).addScaledVector(up, cy * r * 0.78);
      pts.push(p.clone());
      ups.push(u.clone());
    }
    drawLock(mb, { pts, ups, free: pts.map(() => 0) }, {
      w: (t) => r * (fine ? 0.42 : 0.66) * (0.35 + 0.65 * Math.sin(Math.min(1, 0.12 + t * 0.95) * PI)),
      h: (t) => r * 0.17 * (1 - 0.4 * t),
      color: lockColor(tones.hair, tones.dark, tones.light, 0.92 + 0.16 * hash3(m, 3, 3), 0.5),
      skin,
      cells: fine ? 4 : 2,
      wrap: r,
      key: m * 0.37,
    });
  }
}

/** Metallring um einen Strang (Bartringe, Zopfringe) */
export function metalRing(mb: MeshBuilder, p: THREE.Vector3, dir: THREE.Vector3, r: number, h: number, col: RGB, skin: SkinW, det: number): void {
  const prev = mb.surface;
  mb.surface = SURF.metal;
  const a = p.clone().addScaledVector(dir, -h * 0.5);
  const b = p.clone().addScaledVector(dir, h * 0.5);
  const seg = det === 0 ? 5 : det === 2 ? 8 : 6;
  if (det === 2) {
    // Ring mit Wulsträndern
    const pts = [a, a.clone().lerp(b, 0.25), a.clone().lerp(b, 0.75), b];
    const rr = [r * 0.9, r * 1.04, r * 1.04, r * 0.9];
    mb.sweep(pts, rr.map((x) => [x, x] as [number, number]), seg, { group: G_METAL, color: col, skin, capStart: true, capEnd: true });
  } else {
    mb.sweep([a, b], [[r, r], [r, r]], seg, { group: G_METAL, color: col, skin, capStart: true, capEnd: true });
  }
  mb.surface = prev;
}
