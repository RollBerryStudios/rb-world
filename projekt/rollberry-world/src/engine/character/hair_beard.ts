import * as THREE from 'three';
import { SURF, bezier, bezier3, clamp, hash3, lerp, mix, rgb, scaleRGB, smoothstep, v3, type MeshBuilder, type RGB, type SkinW } from './meshBuilder';
import type { BodySpec } from './proportions';
import { B } from './rig';
import { HeadShape, SKIN_HEAD, lod, setRGB } from './head_shape';
import { metalRing, plait } from './hair';
import { strandAt, swingSkinAt, type SwingPatch } from './swing';
import { HairBody, drawLock, hairTones, liftStrand, lockBundle, lockColor, resampleStrand, type LockOpts, type Strand } from './hair_locks';

/**
 * Bärte aus denselben gewachsenen Strähnen wie die Frisuren: Bartfläche auf Kiefer und Kinn, darüber Strähnen, die von
 * den Koteletten nach vorn unten laufen und je nach Länge vor der Brust ausfallen. Schnurrbart als Fächer vom Nasensteg
 * über die Mundwinkel, Zöpfe mit Bartringen (Zwerge).
 */
export function buildBeard(mb: MeshBuilder, bs: BodySpec, hs: HeadShape, style: string): void {
  const prevSurf = mb.surface;
  mb.surface = SURF.hair;
  new BeardBuilder(mb, bs, hs, style).build();
  mb.surface = prevSurf;
}

class BeardBuilder {
  private readonly k: number;
  private readonly fine: boolean;
  private readonly tones: { hair: RGB; dark: RGB; light: RGB };
  private readonly body: HairBody;
  private readonly dwarf: boolean;
  private readonly bl: number;
  private readonly rings: string;
  private readonly ringCol: RGB;
  private readonly thick: number;
  private swing: SwingPatch | null = null;
  /** Kinnspitze (Oberfläche) */
  private readonly chin: THREE.Vector3;

  constructor(
    private mb: MeshBuilder,
    private bs: BodySpec,
    private hs: HeadShape,
    private style: string,
  ) {
    this.k = hs.k;
    this.fine = mb.detail === 2;
    // Bart etwas dunkler und satter als das Haupthaar
    this.tones = hairTones(scaleRGB(bs.hair, 0.92));
    this.body = new HairBody(bs, hs, 0.02);
    this.dwarf = bs.race.id === 'dwarf';
    this.bl = this.dwarf ? bs.opt('beardLength', 1.1) : 1;
    this.rings = this.dwarf ? bs.optS('beardRings', 'iron') : 'none';
    this.ringCol = rgb(this.rings === 'gold' ? '#d8b04a' : '#8a8e96');
    this.thick = (style === 'short' ? 0.0045 : 0.0105) * hs.k * (this.dwarf ? 1.2 : 1);
    this.chin = hs.surf(0, 2.5, 0, new THREE.Vector3());
  }

  build(): void {
    const { style } = this;
    if (style === 'short' || style === 'full' || style === 'long' || style === 'braided' || style === 'forked') {
      this.patch();
      if (this.mb.detail > 0) this.cheekLocks();
      if (style !== 'short') this.hanging();
    }
    if (style === 'goatee') this.goatee();
    this.mustache();
  }

  // ── Bindung an die Mimik

  private onFace = (p: THREE.Vector3): SkinW => (this.fine ? this.hs.skinAtPoint(p) : SKIN_HEAD);

  /** Kiefer → Brust für hängende Teile (t: 0 am Kinn … 1 Bartspitze) */
  private hang(t: number): SkinW {
    // Das Ende liegt auf der Brust: Beim Vorbeugen des Kopfes (Schmied am Amboss) verschwand der Bart sonst im Hemd
    const wc = 0.86 * smoothstep(0, 0.75, t);
    const jw = this.fine ? 0.9 * (1 - smoothstep(0, 0.6, t)) * (1 - wc) : 0;
    return { b0: B.HEAD, b1: B.CHEST, w1: wc, b2: B.JAW, w2: jw, b3: 0, w3: 0 };
  }

  // ── Bartfläche

  /** Bartfläche: u −1…1 von Ohr zu Ohr, t 0 obere Bartlinie … 1 unter dem Kiefer */
  private ang(u: number, t: number): { th: number; ph: number } {
    const au = Math.abs(u);
    const m = this.hs.mouthPh;
    // obere Linie: dicht unter der Unterlippe, am Mundwinkel hoch zum Schnurrbart, über die Wange zur Kotelette
    let top = m + 0.092 - 0.03 * smoothstep(0, 0.12, au);
    top = lerp(top, m - 0.04, smoothstep(0.14, 0.24, au));
    top = lerp(top, 1.76, smoothstep(0.34, 0.72, au));
    top = lerp(top, 1.5, smoothstep(0.78, 1, au));
    const bot = 2.78 - 0.5 * smoothstep(0.35, 1, au);
    return { th: u * 1.62, ph: lerp(top, bot, t) };
  }

  private patchOff(u: number, t: number): number {
    const au = Math.abs(u);
    return 0.0008 * this.k + this.thick * smoothstep(0, 0.4, t) * (1 - smoothstep(0.8, 1, t) * 0.7) * (0.62 + 0.5 * Math.exp(-u * u * 4)) * (1 - 0.6 * smoothstep(0.7, 1, au));
  }

  /** Höhe der Bartfläche an einer Kopfstelle */
  private offAt(th: number, ph: number): number {
    const u = clamp(th / 1.62, -1, 1);
    const a = this.ang(u, 0).ph, b = this.ang(u, 1).ph;
    return this.patchOff(u, clamp((ph - a) / (b - a), 0, 1));
  }

  private patch(): void {
    const { mb, hs } = this;
    const rows = lod(mb, 4, 7, 10);
    const cols = lod(mb, 9, 17, 27);
    const c0 = mb.detail === 2 ? mix(this.tones.dark, this.tones.hair, 0.4) : mix(this.tones.dark, this.tones.hair, 0.65);
    const skins = (u: number, t: number) => {
      const a = this.ang(u, t);
      return this.fine ? hs.skinAtAngles(a.th, a.ph) : SKIN_HEAD;
    };
    mb.grid(rows, cols, false, (i, j, out) => {
      const t = i / (rows - 1), u = (j / (cols - 1)) * 2 - 1;
      const a = this.ang(u, t);
      hs.surf(a.th, a.ph, i === 0 || j === 0 || j === cols - 1 ? 0 : this.patchOff(u, t), out);
    }, {
      color: (i, j, _x, _y, _z, out) => setRGB(out, scaleRGB(c0, (1 - 0.18 * (i / (rows - 1))) * (mb.detail === 2 ? 1 : 0.94 + 0.12 * (j % 2)))),
      skin: (i, j) => skins((j / (cols - 1)) * 2 - 1, i / (rows - 1)),
      facing: v3(0, -0.2, 1),
      uvTile: 1,
    });
  }

  private lock(s: Strand, o: { rings: number; w: number; h: number; key: number; skin: LockOpts['skin']; back?: LockOpts['back']; taper?: (t: number) => number; lift?: (t: number) => number; rootDark?: number }): void {
    const r = resampleStrand(s, o.rings);
    if (o.lift) liftStrand(r, o.lift);
    const taper = o.taper ?? ((t) => (0.22 + 0.78 * smoothstep(0, 0.24, t)) * Math.pow(1 - Math.pow(clamp((t - 0.45) / 0.55, 0, 1), 2), 0.85));
    drawLock(this.mb, r, {
      w: (t) => o.w * taper(t),
      h: (t) => o.h * (0.5 + 0.5 * smoothstep(0, 0.3, t)) * (1 - 0.5 * smoothstep(0.6, 1, t)),
      color: lockColor(this.tones.hair, this.tones.dark, this.tones.light, 0.88 + 0.24 * hash3(o.key, 6, 2), o.rootDark ?? 0.6),
      skin: o.skin,
      cells: this.fine && o.w > 0.007 * this.k ? 3 : 2,
      back: o.back ?? 'none',
      key: hash3(o.key, 2, 8),
    });
  }

  /** kurze Strähnen auf Wange, Kiefer und Kinn, von der Kotelette nach vorn unten gekämmt */
  private cheekLocks(): void {
    const { hs, k, fine, style } = this;
    const short = style === 'short';
    const nu = fine ? (short ? 21 : 20) : short ? 11 : 9;
    const nt = fine ? (short ? 5 : 4) : 2;
    let key = 0;
    for (let b = 0; b < nt; b++) {
      for (let q = 0; q < nu; q++) {
        key++;
        const r = hash3(q, b + 1, 4), r2 = hash3(q, b + 5, 9);
        let u = ((q + 0.5 + (b % 2 ? 0.5 : 0) * 0.9 + (r - 0.5) * 0.4) / nu) * 2 - 1;
        u = clamp(u, -0.96, 0.96);
        const t0 = (b + 0.1 + 0.3 * r2) / (nt + 0.5);
        const len = (short ? 0.02 + 0.008 * r : 0.036 + 0.014 * r) * k;
        const s: Strand = { pts: [], ups: [], free: [] };
        let a = this.ang(u, t0 * 0.9);
        const steps = 6;
        for (let i = 0; i <= steps; i++) {
          const t = i / steps;
          const uu = a.th / 1.62;
          // Höhe über der Haut: aus der Bartfläche heraus, Spitze liegt obenauf
          s.pts.push(hs.surf(a.th, a.ph, this.offAt(a.th, a.ph) + lerp(-0.0014, short ? 0.0012 : 0.0032, smoothstep(0, 0.5, t)) * k, new THREE.Vector3()));
          s.ups.push(hs.normal(a.th, a.ph, new THREE.Vector3()));
          s.free.push(0);
          const da = len / steps / (0.09 * k);
          // nach unten, an der Wange schräg nach vorn
          const fwd = 0.75 * smoothstep(0.35, 0.8, Math.abs(uu)) * Math.sign(uu);
          a = { th: a.th - (fwd * da) / Math.max(0.5, Math.sin(a.ph)), ph: Math.min(2.82, a.ph + da * 0.95) };
        }
        this.lock(s, { rings: fine ? 5 : 3, w: (short ? 0.0056 : 0.0072) * k * (fine ? 1 : 1.7) * (0.85 + 0.3 * r), h: (short ? 0.0016 : 0.0034) * k, key, skin: this.onFace, rootDark: 0.5 });
      }
    }
  }

  // ── Hängender Teil

  private hanging(): void {
    const { style, k, hs, mb, fine, bs } = this;
    const det = mb.detail;
    const len = (style === 'full' ? 0.062 : style === 'long' ? 0.165 : style === 'forked' ? 0.12 : 0.115) * k * this.bl;
    const jawW = hs.hw * 0.72 * hs.sculpt!.jawW;
    const endW = jawW * (style === 'full' ? 0.62 : style === 'long' ? 0.2 : style === 'braided' ? 0.55 : 0.5);
    const bottom = this.chin.y - 0.012 * k;
    /** Strähne vom Kiefer (u quer) zur Spitze; layer 0 innen … 1 außen */
    const strand = (u: number, layer: number, r: number, n: number): Strand => {
      const au = Math.abs(u);
      // auf der Haut: von der Bartlinie über Wange und Kinn nach unten
      // (am Kinn lösen sie sich schon vorn, sonst liefen sie unter dem Kinn hindurch)
      const front = lerp(0.52, 1, smoothstep(0.05, 0.7, au));
      const ta = lerp(0.6, 0.06, layer) * front, tb = lerp(0.84, 0.6, layer) * front;
      const face: THREE.Vector3[] = [], faceN: THREE.Vector3[] = [];
      const nf = 4;
      for (let i = 0; i <= nf; i++) {
        const t = i / nf;
        const a = this.ang(u * lerp(0.86, 0.72, t), lerp(ta, tb, t));
        const lift = layer < 0.4 ? -0.0015 : lerp(-0.002, 0.0022 + 0.003 * layer, smoothstep(0, 0.5, t));
        face.push(hs.surf(a.th, a.ph, this.offAt(a.th, a.ph) + lift * k, new THREE.Vector3()));
        faceN.push(hs.normal(a.th, a.ph, new THREE.Vector3()));
      }
      const p1 = face[nf];
      const L = len * (1 - (style === 'full' ? 0.42 : 0.5) * au * au) * (0.86 + 0.2 * r);
      let ex = u * endW;
      if (style === 'forked') ex = Math.sign(u || 1) * (0.022 * k + 0.03 * k * (0.35 + au * 0.5) + 0.004 * k * r);
      const e = v3(ex, bottom - L, this.chin.z + (0.004 + 0.016 * layer * (1 - au)) * k);
      const c = v3(lerp(p1.x, ex, 0.35), lerp(p1.y, e.y, 0.42), Math.max(p1.z, this.chin.z) + (0.006 + 0.014 * layer) * k * (1 - 0.6 * au));
      const pts = [...face.slice(0, nf), ...bezier(p1, c, e, n)];
      const s: Strand = { pts: [], ups: [], free: [] };
      pts.forEach((p, i) => {
        const t = i / (pts.length - 1);
        this.body.push(p, true, 0.004 * k + 0.012 * k * layer * (1 - au * 0.5));
        s.pts.push(p);
        const up = v3(u * 0.9 * (1 - 0.3 * t), 0.05, 1).normalize();
        // am Kiefer liegt die Strähne auf der Haut, erst danach dreht sie nach vorn
        s.ups.push(i <= nf ? faceN[i] : i < nf + 4 ? faceN[nf].clone().lerp(up, (i - nf) / 4).normalize() : up);
        s.free.push(t);
      });
      return s;
    };
    const tOf = (y: number): number => clamp((bottom + 0.02 * k - y) / Math.max(0.05 * k, len), 0, 1);
    // Bart als kleines Tuch vor der Brust (swing.ts); der gegabelte hat zwei Spalten, die Zöpfe schwingen mit
    this.swing = bs.swing.patch('bart', () => {
      const us = style === 'forked' ? [-0.42, 0.42] : [-0.5, 0, 0.5];
      const deep = style === 'braided' ? len * 0.45 + 0.15 * k * this.bl : len * 0.94;
      const rows = clamp(Math.round(deep / (0.055 * k)), 1, 3), rest: THREE.Vector3[] = [];
      const cs = us.map((u) => strand(u, 0.6, 0.5, 8).pts);
      for (let r = 0; r <= rows; r++) cs.forEach((s, i) => {
        const p = strandAt(s, bottom + 0.004 * k - (deep + 0.004 * k) * (r / rows));
        if (style === 'braided') p.x = us[i] * 2 * jawW * 0.42;
        rest.push(p);
      });
      for (const p of rest) this.body.push(p, true, 0.008 * k);
      return {
        kind: 'front', cols: us.length, rows, rest, hang: 0.3, stiff: 1.8, air: 0.5, damp: 4, pad: 0.006 * k, reach: 0.5,
        follow: (r, c) => { const w = 0.86 * smoothstep(0, 0.75, tOf(rest[r * us.length + c].y)); return { b0: B.HEAD, b1: B.CHEST, w1: w, b2: 0, w2: 0, b3: 0, w3: 0 }; },
      };
    });
    const swing = this.swing;
    const skin = (p: THREE.Vector3): SkinW => (swing ? swingSkinAt(swing, p.x, p.y, this.hang(tOf(Math.max(p.y, bottom)))) : this.hang(tOf(p.y)));

    // Füllkörper: geschlossene dunkle Fläche hinter den Strähnen (vorn und hinten)
    const cols = lod(mb, 5, 9, 13);
    const rr = lod(mb, 3, 5, 7);
    const parts = style === 'forked' ? [-1, 1] : [0];
    for (const part of parts) {
      const base: Strand[] = [];
      for (let j = 0; j < cols; j++) {
        const x = (j / (cols - 1)) * 2 - 1;
        const u = part === 0 ? x * 0.92 : part * (0.46 + 0.44 * x);
        base.push(resampleStrand(strand(u, 0.35, 0.2 + 0.3 * (j % 2), 5), rr));
      }
      const inner = det === 2 ? mix(this.tones.dark, this.tones.hair, 0.45) : det === 1 ? mix(this.tones.dark, this.tones.hair, 0.65) : this.tones.hair;
      const taper = (i: number) => 1 - 0.25 * smoothstep(0.5, 1, i / rr);
      const mid = base[(cols - 1) / 2];
      const fill = (off: number) => (i: number, j: number, out: THREE.Vector3) => {
        out.copy(base[j].pts[i]);
        out.x = mid.pts[i].x + (out.x - mid.pts[i].x) * taper(i);
        out.z += off - (j === 0 || j === cols - 1 ? 0.006 * k : 0);
      };
      mb.grid(rr + 1, cols, false, fill(0), { skin: (_i, _j, x, y, z) => skin(v3(x, y, z)), color: (i, j, _x, _y, _z, out) => setRGB(out, scaleRGB(inner, det === 2 ? 1 : 0.92 + 0.14 * (j % 2))), facing: v3(0, 0, 1), uvTile: 1 });
      mb.grid(rr + 1, cols, false, fill(-0.012 * k), { skin: (_i, _j, x, y, z) => skin(v3(x, y, z)), color: scaleRGB(this.tones.dark, 0.7), facing: v3(0, 0, -1) });
    }
    if (det > 0) {
      // unter den Zöpfen genügen weniger Strähnen der inneren Lage
      const layers = fine ? [{ n: style === 'braided' ? 6 : 13, l: 0.6 }, { n: style === 'braided' ? 10 : 12, l: 1.0 }] : [{ n: 9, l: 0.9 }];
      let key = 40;
      for (const L of layers) {
        for (let q = 0; q < L.n; q++) {
          key++;
          const r = hash3(q, key, 3);
          let u = ((q + 0.5 + (r - 0.5) * 0.35) / L.n) * 2 - 1;
          u *= 1.02 - 0.12 * L.l;
          if (style === 'forked' && Math.abs(u) < 0.08) u = 0.08 * (q % 2 ? 1 : -1);
          this.lock(strand(u, L.l, r, 8), {
            rings: fine ? 8 : 5, w: (0.0105 + 0.003 * r) * k * (fine ? 1 : 1.55) * (style === 'full' ? 1 : 0.95), h: 0.0044 * k, key, skin, back: 'flat', rootDark: 0.35,
          });
        }
      }
    }
    if (style === 'braided') this.beardBraids(len, jawW, bottom, skin);
    else if (style === 'forked') {
      if (this.rings !== 'none' && det > 0) {
        for (const side of [1, -1]) {
          const s = strand(side * 0.42, 0.7, 0.5, 8);
          const m = s.pts.length;
          const i = Math.round(m * 0.72);
          metalRing(mb, s.pts[i].clone().add(v3(0, 0, -0.004 * k)), s.pts[i + 1].clone().sub(s.pts[i]).normalize(), 0.0165 * k, 0.012 * k, this.ringCol, skin(s.pts[i]), det);
        }
      }
    } else if (this.rings !== 'none' && det > 0) {
      // zwei Zöpfchen mit Ringen über dem Bart
      for (const side of [1, -1]) {
        const s = strand(side * 0.4, 1.35, 0.4, 8);
        const n = 14;
        const c = resampleStrand(s, n);
        const cut = c.pts.slice(3);
        const m = cut.length - 1;
        plait(mb, cut, (t) => 0.0082 * k * (1 - t * 0.35), this.tones.hair, this.tones.dark, this.tones.light, (t) => skin(cut[Math.round(t * m)]), v3(1, 0, 0), k, fine ? 2.6 : 2, fine ? 5 : 3);
        const i = Math.round(m * 0.72);
        metalRing(mb, cut[i], cut[i + 1].clone().sub(cut[i]).normalize(), 0.0092 * k, 0.0095 * k, this.ringCol, skin(cut[i]), det);
      }
    }
  }

  private beardBraids(len: number, jawW: number, bottom: number, skin: (p: THREE.Vector3) => SkinW): void {
    const { mb, k, fine } = this;
    const det = mb.detail;
    const n = lod(mb, 3, 7, 13);
    const { hair, dark, light } = this.tones;
    for (const side of det === 0 ? [0] : [1, -1, 0]) {
      const a = v3(side * jawW * 0.42, bottom - len * (side ? 0.32 : 0.45), this.chin.z + (side ? 0.024 : 0.034) * k);
      const L = (side === 0 ? 0.15 : 0.11) * k * this.bl;
      const axis = bezier3(a, a.clone().add(v3(side * 0.004 * k, -L * 0.3, 0.012 * k)), a.clone().add(v3(side * 0.006 * k, -L * 0.7, 0.008 * k)), a.clone().add(v3(side * 0.002 * k, -L, 0.002 * k)), n);
      for (const p of axis) this.body.push(p, true, 0.018 * k);
      const rad = (t: number) => (side === 0 ? 0.0145 : 0.0118) * k * (1 - t * 0.38);
      const sk = (t: number) => skin(axis[Math.round(t * n)]);
      if (det > 0) plait(mb, axis, rad, hair, dark, light, sk, v3(1, 0, 0), k, fine ? 3 : 2.2, fine ? 5 : 3);
      else mb.sweep(axis, axis.map((_, q) => [rad(q / n), rad(q / n)] as [number, number]), 4, { color: hair, skins: axis.map((_, q) => sk(q / n)), capEnd: true });
      const end = axis[n];
      const dir = end.clone().sub(axis[n - 1]).normalize();
      if (det > 0) {
        const tuft = [0, 0.011, 0.024, 0.036].map((x) => end.clone().addScaledVector(dir, x * k));
        lockBundle(mb, tuft, (t) => (0.0062 + 0.003 * Math.sin(t * Math.PI)) * k * (1 - 0.75 * t * t), fine ? 5 : 3, this.tones, () => sk(1), { rings: fine ? 4 : 2, cells: 2, twist: 0.2 });
        const i = Math.round(n * 0.9);
        if (this.rings !== 'none') {
          metalRing(mb, axis[i], dir, rad(0.9) * 1.12, 0.012 * k, this.ringCol, sk(0.9), det);
          if (fine) metalRing(mb, axis[Math.round(n * 0.12)], axis[3].clone().sub(axis[1]).normalize(), rad(0.12) * 1.1, 0.009 * k, this.ringCol, sk(0.1), det);
        } else {
          mb.sweep([axis[i].clone().addScaledVector(dir, -0.005 * k), axis[i].clone().addScaledVector(dir, 0.005 * k)], [[rad(0.9) * 1.05, rad(0.9) * 1.05], [rad(0.9) * 1.05, rad(0.9) * 1.05]], 7, { color: rgb('#4a2e1c'), skin: sk(0.9), capStart: true, capEnd: true });
        }
      }
    }
  }

  // ── Kinnbart

  private goatee(): void {
    const { mb, hs, k, fine } = this;
    const m = hs.mouthPh;
    const my = hs.sculpt!.mouthY;
    const ga = hs.anglesAt(0, my - 0.0165), gb = hs.anglesAt(0, my - 0.0345);
    const a = hs.surf(ga.th, ga.ph, -0.004 * k, new THREE.Vector3());
    const b = hs.surf(gb.th, gb.ph, 0.008 * k, new THREE.Vector3());
    const e = b.clone().add(v3(0, -0.04 * k, 0.004 * k));
    const n = lod(mb, 3, 5, 9);
    const axis = bezier(a, b, e, n);
    const sk = this.fine ? hs.skinAtAngles(0, m + 0.4) : SKIN_HEAD;
    const rad = (t: number) => (0.0085 + 0.0095 * Math.sin(Math.min(1, t * 1.9) * Math.PI * 0.5)) * k * (1 - Math.pow(t, 2.2) * 0.92);
    if (mb.detail === 0) mb.sweep(axis, axis.map((_, q) => [rad(q / n), rad(q / n) * 0.8] as [number, number]), 4, { color: this.tones.hair, skin: sk, capStart: true });
    else lockBundle(mb, axis, rad, fine ? 11 : 6, this.tones, () => sk, { rings: fine ? 9 : 5, cells: fine ? 3 : 2, twist: 0.25, flat: 0.72, ragged: 0.25 });
  }

  // ── Schnurrbart

  private mustache(): void {
    const { mb, hs, k, fine, style } = this;
    const s0 = hs.sculpt!;
    const det = mb.detail;
    const big = (style === 'mustache' ? 1.3 : style === 'short' || style === 'goatee' ? 0.85 : 1.12) * (this.dwarf ? 1.15 : 1);
    const curl = style === 'mustache' && this.bs.race.id === 'gnome';
    const droop = style === 'mustache' ? 0.012 : style === 'goatee' ? 0.014 : 0.01;
    const n = lod(mb, 1, 3, 6);
    for (const side of [1, -1]) {
      for (let q = 0; q < n; q++) {
        const u = n > 1 ? q / (n - 1) : 0.5;
        const r = hash3(q, side + 2, 7);
        // Fächer: vom Nasensteg (u = 0 oben) bis zur Lippenkante (u = 1 unten)
        const y0 = s0.mouthY + lerp(0.0165, 0.0078, u);
        const y1 = s0.mouthY + lerp(0.0125, 0.004, u);
        const xe = s0.mouthW * (1.18 + 0.12 * big + 0.08 * (r - 0.5) - 0.1 * u) * (curl ? 1.25 : 1);
        const ye = s0.mouthY + (curl ? 0.008 : -droop * (0.55 + 0.6 * (1 - Math.abs(u - 0.4))) * big);
        const at = (x: number, y: number, off: number) => {
          const g = hs.anglesAt(side * x, y);
          return { p: hs.surf(g.th, g.ph, off, new THREE.Vector3()), n: hs.normal(g.th, g.ph, new THREE.Vector3()) };
        };
        const A = at(0.0012 + 0.003 * u, y0, 0.0012 * k);
        const M1 = at(s0.mouthW * 0.45, y1 + 0.001, (0.0052 + 0.002 * (1 - Math.abs(u * 2 - 1))) * k * big);
        const M2 = at(s0.mouthW * 0.92, lerp(y1, ye, 0.38), 0.0048 * k * big);
        const E = at(xe, ye, 0.0022 * k);
        if (curl) {
          M2.p.add(v3(side * 0.004 * k, -0.006 * k, 0.002 * k));
          E.p.add(v3(side * 0.009 * k, 0.013 * k, 0.004 * k));
        }
        const pts = bezier3(A.p, M1.p, M2.p, E.p, 7);
        const s: Strand = { pts, ups: pts.map((_, i) => (i < 4 ? A.n.clone().lerp(M1.n, i / 4) : M1.n.clone().lerp(E.n, (i - 4) / 3)).normalize()), free: pts.map(() => 0) };
        this.lock(s, {
          rings: det === 0 ? 2 : fine ? 7 : 4,
          w: (det === 0 ? 0.0085 : det === 1 ? 0.0058 : 0.0044) * k * big,
          h: 0.0026 * k * big,
          key: 90 + q + side,
          skin: this.onFace,
          back: 'flat',
          taper: (t) => (0.55 + 0.45 * smoothstep(0, 0.3, t)) * Math.pow(1 - Math.pow(clamp((t - 0.5) / 0.5, 0, 1), 2), 0.8),
          rootDark: 0.45,
        });
      }
      if (style === 'mustache' && this.rings !== 'none' && det > 0) {
        const g = hs.anglesAt(side * s0.mouthW * 1.26, s0.mouthY - 0.011);
        metalRing(mb, hs.surf(g.th, g.ph, 0.004 * k, new THREE.Vector3()), v3(side * 0.35, -1, 0.1).normalize(), 0.0056 * k, 0.007 * k, this.ringCol, this.fine ? hs.skinAtAngles(g.th, g.ph) : SKIN_HEAD, det);
      }
    }
  }
}
