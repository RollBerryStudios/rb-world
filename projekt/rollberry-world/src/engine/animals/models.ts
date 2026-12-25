import * as THREE from 'three';
import { fbm3, mulberry32, noise3 } from './noise';
import { addBall, addTube, Field, skinShape, skinShapeSteps, type Limb, type P3, type Shape, type SkinData } from './implicit';

/**
 * Tiermodelle (Version 3.0): Pferd, Schaf, Fuchs und Huhn als durchgehend geformte Körper mit Skelett – ein
 * Zeichenaufruf je Tier. Blickrichtung +z, Boden y = 0, Maße in Metern.
 */
export type AnimalKind = 'horse' | 'sheep' | 'chicken' | 'fox';

export interface BoneDef {
  name: string;
  parent: string | null;
  p: P3;
}

/**
 * Form einer Tierart. Die ferne Fassung entsteht sofort, die feine erst auf Abruf oder stückweise über mehrere Bilder
 * (`step`) – beim Laden kosteten alle vier Arten sonst eine knappe Sekunde.
 */
export class AnimalForm {
  private fine: SkinData | null = null;
  private job: Generator<void, SkinData, void> | null = null;

  constructor(readonly kind: AnimalKind, readonly bones: BoneDef[], readonly far: SkinData, private build: () => Generator<void, SkinData, void>) {}

  get ready(): boolean {
    return this.fine !== null;
  }

  /** feine Fassung weiterbauen, bis `budgetMs` verbraucht ist; true, sobald sie fertig ist */
  step(budgetMs: number): boolean {
    if (this.fine) return true;
    const t0 = performance.now();
    this.job ??= this.build();
    do {
      const r = this.job.next();
      if (r.done) {
        this.fine = r.value;
        this.job = null;
        return true;
      }
    } while (performance.now() - t0 < budgetMs);
    return false;
  }

  get near(): SkinData {
    while (!this.step(Infinity));
    return this.fine!;
  }
}

/** feine Fassung: Oberfläche in Teilschritten, danach die angesetzten Teile (Mähne, Augen, Federn …) */
function* fineForm(shape: Shape, cell: number, soft: number, deco: (out: SkinData, fine: boolean) => void): Generator<void, SkinData, void> {
  const d = yield* skinShapeSteps(shape, cell, soft);
  deco(d, true);
  return d;
}

const mirror = (p: P3): P3 => [-p[0], p[1], p[2]];

/** Gliederkette entlang von Punkten [x, y, z, Radius]; links wird gespiegelt, wenn `both` */
class Builder {
  readonly bones: BoneDef[] = [];
  readonly limbs: Limb[] = [];

  bone(name: string, parent: string | null, p: P3): void {
    this.bones.push({ name, parent, p });
  }

  /** Beinpaar: Knochen mit Endung R (+x) und L (−x) */
  pair(name: string, parent: string, p: P3, parentPaired = true): void {
    for (const s of ['R', 'L']) this.bone(name + s, parentPaired ? parent + s : parent, s === 'R' ? p : mirror(p));
  }

  id(name: string): number {
    const i = this.bones.findIndex((b) => b.name === name);
    if (i < 0) throw new Error(`Knochen ${name} fehlt`);
    return i;
  }

  chain(pts: [number, number, number, number][], bones: string[], mat: string, o: { sx?: number; k?: number; both?: boolean } = {}): void {
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, ay, az, ra] = pts[i], [bx, by, bz, rb] = pts[i + 1];
      const bone = bones[Math.min(i, bones.length - 1)];
      const add = (a: P3, b: P3, name: string): void => void this.limbs.push({ a, b, ra, rb, bone: this.id(name), mat, sx: o.sx, k: o.k });
      if (o.both) {
        // paarig, wo es das Bein als Knochenpaar gibt; Schulter und Hüfte hängen am Rumpf
        const paired = this.bones.some((q) => q.name === bone + 'R');
        add([ax, ay, az], [bx, by, bz], paired ? bone + 'R' : bone);
        add([-ax, ay, az], [-bx, by, bz], paired ? bone + 'L' : bone);
      } else add([ax, ay, az], [bx, by, bz], bone);
    }
  }

  /** beidseitig am selben Knochen (Wangen, Ohren) */
  twin(pts: [number, number, number, number][], bone: string, mat: string, o: { sx?: number; k?: number } = {}): void {
    this.chain(pts, [bone], mat, o);
    this.chain(pts.map(([x, y, z, r]) => [-x, y, z, r]), [bone], mat, o);
  }
}

// ───────────────────────────── Pferd ─────────────────────────────

function horseForm(): AnimalForm {
  const b = new Builder();
  b.bone('body', null, [0, 1.2, 0]);
  b.bone('neck1', 'body', [0, 1.34, 0.62]);
  b.bone('neck2', 'neck1', [0, 1.64, 0.92]);
  b.bone('head', 'neck2', [0, 1.9, 1.1]);
  b.bone('tail1', 'body', [0, 1.42, -0.9]);
  b.bone('tail2', 'tail1', [0, 1.02, -1.04]);
  b.pair('fore', 'body', [0.16, 1.12, 0.5], false);
  b.pair('foreLow', 'fore', [0.15, 0.6, 0.53]);
  b.pair('foreFoot', 'foreLow', [0.15, 0.17, 0.52]);
  b.pair('hind', 'body', [0.17, 1.16, -0.6], false);
  b.pair('hindLow', 'hind', [0.17, 0.6, -0.84]);
  b.pair('hindFoot', 'hindLow', [0.165, 0.18, -0.79]);
  // Rumpf: tiefe Brust, eingezogene Flanke, runde Kruppe, Widerrist
  b.chain([[0, 1.17, 0.56, 0.27], [0, 1.14, 0.22, 0.325], [0, 1.15, -0.12, 0.325], [0, 1.2, -0.42, 0.29], [0, 1.25, -0.66, 0.275], [0, 1.2, -0.84, 0.19]], ['body'], 'coat', { sx: 0.86, k: 0.12 });
  b.chain([[0, 1.36, 0.6, 0.15], [0, 1.41, 0.38, 0.14], [0, 1.33, 0.05, 0.15]], ['body'], 'coat', { sx: 0.7, k: 0.16 });
  b.chain([[0, 1.12, 0.72, 0.19], [0, 1.02, 0.62, 0.17]], ['body'], 'coat', { sx: 1.05, k: 0.12 });
  // Hals: kräftig am Ansatz, schmal am Genick, mit Kamm
  b.chain([[0, 1.26, 0.66, 0.245], [0, 1.52, 0.86, 0.185], [0, 1.74, 1.01, 0.145], [0, 1.88, 1.1, 0.118]], ['neck1', 'neck1', 'neck2'], 'coat', { sx: 0.62, k: 0.13 });
  // Mähnenkamm: füllt den Ansatz unter den Strähnen
  b.chain([[0, 1.53, 0.56, 0.03], [0, 1.69, 0.76, 0.034], [0, 1.85, 0.93, 0.034], [0, 1.975, 1.05, 0.026]], ['neck1', 'neck1', 'neck2'], 'mane', { sx: 1, k: 0.03 });
  // Kopf: Stirn, Nasenrücken, Maul, Ganaschen
  b.chain([[0, 1.905, 1.16, 0.112], [0, 1.79, 1.32, 0.094], [0, 1.665, 1.47, 0.07]], ['head'], 'coat', { sx: 0.82, k: 0.06 });
  b.chain([[0, 1.655, 1.485, 0.068], [0, 1.6, 1.53, 0.062]], ['head'], 'muzzle', { sx: 0.95, k: 0.05 });
  b.chain([[0, 1.575, 1.495, 0.036], [0, 1.55, 1.52, 0.03]], ['head'], 'muzzle', { sx: 1.2, k: 0.03 });
  b.twin([[0.038, 1.8, 1.17, 0.082], [0.03, 1.7, 1.33, 0.052]], 'head', 'coat', { sx: 0.6, k: 0.05 });
  b.twin([[0.075, 1.875, 1.275, 0.026], [0.066, 1.84, 1.32, 0.018]], 'head', 'coat', { k: 0.05 });
  b.twin([[0.05, 1.99, 1.115, 0.03], [0.058, 2.05, 1.12, 0.032], [0.066, 2.13, 1.14, 0.007]], 'head', 'coat', { sx: 0.8, k: 0.025 });
  // Vorderbeine: Schulter, Oberarm, Knie, Röhre, Fessel, Huf
  b.chain([[0.12, 1.27, 0.5, 0.115], [0.14, 1.03, 0.57, 0.115], [0.145, 0.88, 0.5, 0.09], [0.15, 0.62, 0.53, 0.057]], ['body', 'fore', 'fore'], 'coat', { both: true, k: 0.09 });
  b.chain([[0.15, 0.6, 0.535, 0.06], [0.15, 0.53, 0.53, 0.047], [0.15, 0.22, 0.515, 0.041]], ['foreLow'], 'low', { both: true, k: 0.04 });
  b.chain([[0.15, 0.19, 0.515, 0.054], [0.15, 0.11, 0.55, 0.043]], ['foreFoot'], 'low', { both: true, k: 0.035 });
  b.chain([[0.15, 0.075, 0.562, 0.055], [0.15, 0.015, 0.585, 0.073]], ['foreFoot'], 'hoof', { both: true, k: 0.012 });
  // Hinterbeine: Keule, Knie, Hose, Sprunggelenk, Röhre, Fessel, Huf
  b.chain([[0.1, 1.22, -0.68, 0.17], [0.13, 1.02, -0.6, 0.15], [0.155, 0.86, -0.62, 0.115], [0.17, 0.64, -0.82, 0.062]], ['body', 'hind', 'hind'], 'coat', { both: true, k: 0.1 });
  b.chain([[0.17, 0.62, -0.855, 0.05], [0.17, 0.55, -0.84, 0.055], [0.165, 0.46, -0.83, 0.045], [0.165, 0.22, -0.8, 0.043]], ['hindLow'], 'low', { both: true, k: 0.04 });
  b.chain([[0.165, 0.19, -0.79, 0.055], [0.165, 0.11, -0.75, 0.044]], ['hindFoot'], 'low', { both: true, k: 0.035 });
  b.chain([[0.165, 0.075, -0.742, 0.055], [0.165, 0.015, -0.72, 0.072]], ['hindFoot'], 'hoof', { both: true, k: 0.012 });
  const shape: Shape = { limbs: b.limbs, floor: 0 };
  const deco = (out: SkinData, fine: boolean): void => {
    const f = new Field(shape);
    const w = (p: P3) => f.weights(p[0], p[1], p[2], 0.09);
    const head = b.id('head');
    const rnd = mulberry32(31);
    // Mähne: Strähnen vom Kamm zur rechten Seite, darunter eine zweite Lage links für die Fülle
    const crest = new THREE.CatmullRomCurve3([[0, 1.5, 0.5], [0, 1.66, 0.74], [0, 1.83, 0.93], [0, 1.985, 1.06]].map((p) => new THREE.Vector3(...(p as P3))));
    const N = fine ? 30 : 10;
    for (let i = 0; i < N; i++) {
      const c = crest.getPoint((i + 0.2 + rnd() * 0.6) / N);
      const side = i % 4 === 3 ? -1 : 1;
      const len = 0.24 + rnd() * 0.1;
      const r = (fine ? 0.042 : 0.07) * (0.85 + rnd() * 0.4);
      const sway = (rnd() - 0.5) * 0.06;
      const pts: P3[] = [], rad: number[] = [];
      const S = fine ? 6 : 3;
      const ws = w([c.x, c.y - 0.05, c.z]);
      for (let s = 0; s <= S; s++) {
        const t = s / S;
        const p: P3 = [side * (0.012 + 0.1 * Math.sin(Math.min(1, t * 1.4) * 1.3) + 0.012 * rnd()), c.y + 0.03 * Math.sin(t * 3) - len * t * t * 0.55 - len * t * 0.5, c.z - 0.06 * t + sway * t];
        // auf dem Hals aufliegen, nicht hinein
        for (let q = 0; q < 5; q++) {
          const d = f.at(...p);
          if (d < r * 0.35) p[0] += side * (r * 0.35 - d);
        }
        pts.push(p);
        rad.push(r * (0.65 + 0.5 * Math.sin(Math.PI * Math.min(1, t * 1.15))) * (t > 0.99 ? 0.12 : 1));
      }
      addTube(out, pts, rad, fine ? 6 : 4, i % 3 === 0 ? 'mane2' : 'mane', () => ws, 0.5);
    }
    // Schopf zwischen den Ohren
    for (let i = 0; i < (fine ? 5 : 2); i++) {
      const x = (i - (fine ? 2 : 0.5)) * 0.014;
      addTube(out, [[x * 0.6, 2.0, 1.1], [x, 2.02, 1.18], [x * 1.4, 1.95, 1.25], [x * 1.7, 1.87, 1.3 + Math.abs(x) * 0.3]], [0.02, 0.024, 0.018, 0.003], fine ? 6 : 4, i % 2 ? 'mane2' : 'mane', head, 0.6);
    }
    // Schweif
    const t1 = b.id('tail1'), t2 = b.id('tail2');
    const T = fine ? 14 : 5;
    for (let i = 0; i < T; i++) {
      const a = (i / T) * Math.PI * 2;
      const q = i === 0 ? 0 : 0.55 + rnd() * 0.45;
      const ox = Math.cos(a) * 0.075 * q, oz = Math.sin(a) * 0.05 * q;
      const len = 0.78 + rnd() * 0.22;
      const pts: P3[] = [], rad: number[] = [];
      const S = fine ? 8 : 4;
      for (let s = 0; s <= S; s++) {
        const t = s / S;
        const wide = Math.sin(Math.min(1, t * 1.25 + 0.08) * Math.PI * 0.62);
        pts.push([ox * wide * 1.35 + Math.sin(t * 5 + i) * 0.006, 1.43 + 0.05 * Math.sin(t * 6) * (1 - t) - len * t, -0.9 - 0.15 * Math.sin(Math.min(1, t * 2.4) * 1.5) + oz * wide]);
        rad.push((fine ? 0.036 : 0.062) * (0.55 + 0.75 * wide) * (t > 0.99 ? 0.1 : t > 0.86 ? 0.65 : 1));
      }
      addTube(out, pts, rad, fine ? 6 : 4, i % 3 === 0 ? 'mane2' : 'mane', (p) => {
        const e = Math.min(1, Math.max(0, (1.2 - p[1]) / 0.4));
        return { si: [t1, t2, 0, 0], sw: [1 - e, e, 0, 0] };
      }, 0.8);
    }
    for (const s of [1, -1]) {
      addBall(out, [s * 0.09, 1.858, 1.272], [0.019, 0.025, 0.029], 'eye', head, fine ? 10 : 6, fine ? 8 : 4);
      addBall(out, [s * 0.043, 1.64, 1.565], [0.009, 0.013, 0.012], 'nostril', head, 6, 4);
    }
  };
  const far = skinShape(shape, 0.054, 0.055);
  deco(far, false);
  return new AnimalForm('horse', b.bones, far, () => fineForm(shape, 0.036, 0.055, deco));
}

// ───────────────────────────── Schaf ─────────────────────────────

function sheepForm(): AnimalForm {
  const b = new Builder();
  b.bone('body', null, [0, 0.6, 0]);
  b.bone('neck1', 'body', [0, 0.68, 0.3]);
  b.bone('head', 'neck1', [0, 0.82, 0.42]);
  b.bone('tail1', 'body', [0, 0.68, -0.42]);
  b.pair('fore', 'body', [0.1, 0.5, 0.24], false);
  b.pair('foreLow', 'fore', [0.1, 0.25, 0.25]);
  b.pair('hind', 'body', [0.105, 0.52, -0.26], false);
  b.pair('hindLow', 'hind', [0.105, 0.27, -0.32]);
  b.chain([[0, 0.62, 0.24, 0.19], [0, 0.61, 0.02, 0.225], [0, 0.63, -0.22, 0.215], [0, 0.62, -0.32, 0.17]], ['body'], 'wool', { sx: 0.92, k: 0.08 });
  b.chain([[0, 0.7, 0.28, 0.15], [0, 0.8, 0.37, 0.11]], ['neck1'], 'wool', { sx: 0.9, k: 0.08 });
  b.chain([[0, 0.66, -0.42, 0.05], [0, 0.54, -0.47, 0.04]], ['tail1'], 'wool', { k: 0.04 });
  // Kopf: schmal, geschwungener Nasenrücken; Wollschopf obenauf
  b.chain([[0, 0.865, 0.43, 0.07], [0, 0.82, 0.53, 0.055], [0, 0.765, 0.605, 0.038]], ['head'], 'skin', { sx: 0.85, k: 0.04 });
  b.chain([[0, 0.8, 0.45, 0.05], [0, 0.755, 0.575, 0.028]], ['head'], 'skin', { sx: 0.85, k: 0.04 });
  b.chain([[0, 0.925, 0.41, 0.05], [0, 0.915, 0.455, 0.036]], ['head'], 'wool', { sx: 1.25, k: 0.03 });
  b.twin([[0.05, 0.875, 0.41, 0.016], [0.105, 0.872, 0.405, 0.024], [0.15, 0.845, 0.41, 0.008]], 'head', 'skin', { k: 0.015 });
  b.chain([[0.095, 0.55, 0.25, 0.085], [0.1, 0.42, 0.245, 0.06], [0.1, 0.33, 0.25, 0.036]], ['fore'], 'wool', { both: true, k: 0.05 });
  b.chain([[0.1, 0.33, 0.25, 0.026], [0.1, 0.25, 0.255, 0.027], [0.1, 0.08, 0.245, 0.02]], ['fore', 'foreLow'], 'skin', { both: true, k: 0.02 });
  b.chain([[0.1, 0.045, 0.25, 0.024], [0.1, 0.01, 0.262, 0.03]], ['foreLow'], 'hoof', { both: true, k: 0.008 });
  b.chain([[0.095, 0.56, -0.27, 0.11], [0.105, 0.42, -0.27, 0.075], [0.105, 0.33, -0.31, 0.04]], ['hind'], 'wool', { both: true, k: 0.05 });
  b.chain([[0.105, 0.34, -0.31, 0.03], [0.105, 0.27, -0.335, 0.028], [0.105, 0.08, -0.315, 0.021]], ['hind', 'hindLow'], 'skin', { both: true, k: 0.02 });
  b.chain([[0.105, 0.045, -0.31, 0.024], [0.105, 0.01, -0.298, 0.03]], ['hindLow'], 'hoof', { both: true, k: 0.008 });
  const relief = (x: number, y: number, z: number, mat: string): number => (mat === 'wool' ? 0.012 + 0.03 * (fbm3(x * 9, y * 9, z * 9) - 0.42) + 0.03 * Math.abs(noise3(x * 17 + 7, y * 17, z * 17) - 0.5) : 0);
  const shape: Shape = { limbs: b.limbs, floor: 0, relief };
  const deco = (o: SkinData, fine: boolean): void => {
    for (const s of [1, -1]) addBall(o, [s * 0.05, 0.862, 0.487], [0.009, 0.012, 0.013], 'eye', b.id('head'), fine ? 8 : 5, fine ? 6 : 4);
  };
  const far = skinShape({ ...shape, relief: undefined }, 0.033, 0.025);
  deco(far, false);
  return new AnimalForm('sheep', b.bones, far, () => fineForm(shape, 0.026, 0.025, deco));
}

// ───────────────────────────── Fuchs ─────────────────────────────

function foxForm(): AnimalForm {
  const b = new Builder();
  b.bone('body', null, [0, 0.31, 0]);
  b.bone('neck1', 'body', [0, 0.35, 0.18]);
  b.bone('head', 'neck1', [0, 0.45, 0.28]);
  b.bone('tail1', 'body', [0, 0.34, -0.26]);
  b.bone('tail2', 'tail1', [0, 0.27, -0.45]);
  b.pair('fore', 'body', [0.055, 0.29, 0.16], false);
  b.pair('foreLow', 'fore', [0.052, 0.15, 0.155]);
  b.pair('hind', 'body', [0.055, 0.3, -0.18], false);
  b.pair('hindLow', 'hind', [0.055, 0.16, -0.235]);
  b.chain([[0, 0.31, 0.16, 0.085], [0, 0.305, 0.02, 0.083], [0, 0.32, -0.14, 0.076], [0, 0.32, -0.21, 0.07]], ['body'], 'coat', { sx: 0.82, k: 0.05 });
  b.chain([[0, 0.265, 0.185, 0.055], [0, 0.25, 0.08, 0.04]], ['body'], 'white', { sx: 0.9, k: 0.05 });
  b.chain([[0, 0.34, 0.19, 0.075], [0, 0.42, 0.26, 0.056]], ['neck1'], 'coat', { sx: 0.88, k: 0.05 });
  b.chain([[0, 0.31, 0.225, 0.05], [0, 0.4, 0.285, 0.036]], ['neck1'], 'white', { sx: 1, k: 0.04 });
  b.chain([[0, 0.462, 0.29, 0.056], [0, 0.452, 0.33, 0.045]], ['head'], 'coat', { sx: 1.08, k: 0.03 });
  b.chain([[0, 0.444, 0.35, 0.026], [0, 0.428, 0.425, 0.0135]], ['head'], 'coat', { k: 0.03 });
  b.chain([[0, 0.424, 0.33, 0.026], [0, 0.415, 0.408, 0.0095]], ['head'], 'white', { sx: 1.1, k: 0.02 });
  b.twin([[0.036, 0.44, 0.3, 0.03], [0.05, 0.425, 0.285, 0.015]], 'head', 'white', { k: 0.03 });
  b.twin([[0.036, 0.492, 0.275, 0.027], [0.046, 0.53, 0.272, 0.019], [0.053, 0.574, 0.274, 0.003]], 'head', 'ear', { sx: 1.15, k: 0.014 });
  b.chain([[0.052, 0.29, 0.155, 0.05], [0.054, 0.21, 0.15, 0.029], [0.052, 0.15, 0.158, 0.019]], ['fore'], 'coat', { both: true, k: 0.03 });
  b.chain([[0.052, 0.155, 0.158, 0.0195], [0.05, 0.04, 0.152, 0.0145]], ['foreLow'], 'dark', { both: true, k: 0.012 });
  b.chain([[0.05, 0.016, 0.155, 0.018], [0.05, 0.013, 0.178, 0.015]], ['foreLow'], 'dark', { both: true, k: 0.012 });
  b.chain([[0.048, 0.3, -0.18, 0.062], [0.056, 0.22, -0.165, 0.042], [0.055, 0.16, -0.228, 0.02]], ['hind'], 'coat', { both: true, k: 0.03 });
  b.chain([[0.055, 0.155, -0.233, 0.0185], [0.053, 0.04, -0.212, 0.0145]], ['hindLow'], 'dark', { both: true, k: 0.012 });
  b.chain([[0.053, 0.016, -0.21, 0.018], [0.053, 0.013, -0.188, 0.015]], ['hindLow'], 'dark', { both: true, k: 0.012 });
  // Lunte: buschig, weiße Spitze
  b.chain([[0, 0.345, -0.25, 0.03], [0, 0.3, -0.36, 0.055], [0, 0.245, -0.47, 0.07], [0, 0.205, -0.58, 0.056]], ['tail1', 'tail1', 'tail2'], 'coat', { k: 0.03 });
  b.chain([[0, 0.2, -0.6, 0.05], [0, 0.185, -0.7, 0.008]], ['tail2'], 'white', { k: 0.02 });
  const relief = (x: number, y: number, z: number, mat: string): number => (mat === 'dark' ? 0 : 0.007 * (fbm3(x * 42, y * 42, z * 16) - 0.5) * (z < -0.28 ? 2.2 : 1));
  const shape: Shape = { limbs: b.limbs, floor: 0, relief };
  const head = b.id('head');
  const deco = (o: SkinData): void => {
    addBall(o, [0, 0.4335, 0.4375], [0.0095, 0.008, 0.008], 'nostril', head, 8, 6);
    for (const s of [1, -1]) addBall(o, [s * 0.0315, 0.467, 0.3625], [0.0075, 0.0085, 0.0075], 'eye', head, 8, 6);
  };
  const far = skinShape({ ...shape, relief: undefined }, 0.021, 0.02);
  deco(far);
  return new AnimalForm('fox', b.bones, far, () => fineForm(shape, 0.0145, 0.02, deco));
}

// ───────────────────────────── Huhn ─────────────────────────────

function chickenForm(): AnimalForm {
  const b = new Builder();
  b.bone('body', null, [0, 0.2, 0]);
  b.bone('neck1', 'body', [0, 0.245, 0.075]);
  b.bone('head', 'neck1', [0, 0.345, 0.115]);
  b.bone('tail1', 'body', [0, 0.25, -0.12]);
  b.pair('hind', 'body', [0.038, 0.16, 0.0], false);
  b.pair('hindLow', 'hind', [0.038, 0.085, -0.012]);
  b.chain([[0, 0.205, 0.065, 0.072], [0, 0.195, -0.01, 0.088], [0, 0.225, -0.09, 0.055]], ['body'], 'coat', { sx: 0.88, k: 0.05 });
  b.chain([[0, 0.235, 0.075, 0.06], [0, 0.3, 0.105, 0.038], [0, 0.35, 0.118, 0.029]], ['neck1', 'neck1'], 'neck', { k: 0.04 });
  b.chain([[0, 0.36, 0.122, 0.029], [0, 0.356, 0.136, 0.024]], ['head'], 'neck', { k: 0.015 });
  b.twin([[0.07, 0.225, 0.045, 0.034], [0.078, 0.21, -0.03, 0.034], [0.062, 0.215, -0.095, 0.012]], 'body', 'wing', { sx: 0.6, k: 0.015 });
  b.chain([[0.04, 0.165, 0.005, 0.034], [0.038, 0.11, -0.008, 0.015]], ['hind'], 'coat', { both: true, k: 0.02 });
  const shape: Shape = { limbs: b.limbs };
  const head = b.id('head'), tail = b.id('tail1');
  const deco = (o: SkinData, fine: boolean): void => {
    // Schwanzfedern als Fächer
    const F = fine ? 9 : 4;
    for (let i = 0; i < F; i++) {
      const a = (i / (F - 1) - 0.5) * 1.5;
      const l = 0.13 - Math.abs(a) * 0.03;
      const dx = Math.sin(a) * 0.55;
      addTube(o, [[dx * 0.03, 0.245, -0.1], [dx * l * 0.55, 0.245 + l * 0.62, -0.1 - l * 0.5], [dx * l, 0.245 + l * 1.02, -0.1 - l * 0.95]], [0.013, fine ? 0.017 : 0.03, 0.004], fine ? 5 : 4, 'tail', tail, 0.3);
    }
    // Kamm, Kehllappen, Schnabel
    for (let i = 0; i < 4; i++) addTube(o, [[0, 0.375, 0.105 + i * 0.0125], [0, 0.402 - Math.abs(i - 1.3) * 0.004, 0.1 + i * 0.0125]], [0.0085, 0.0045], fine ? 6 : 3, 'red', head, 0.5);
    for (const s of [1, -1]) addBall(o, [s * 0.007, 0.328, 0.149], [0.006, 0.014, 0.007], 'red', head, 6, 5);
    addTube(o, [[0, 0.356, 0.15], [0, 0.353, 0.168], [0, 0.345, 0.182]], [0.0105, 0.0075, 0.0012], fine ? 7 : 4, 'horn', head, 0.8);
    for (const s of [1, -1]) {
      addBall(o, [s * 0.0235, 0.364, 0.139], [0.004, 0.0052, 0.0052], 'eye', head, 6, 5);
      const h = b.id(s > 0 ? 'hindLowR' : 'hindLowL'), u = b.id(s > 0 ? 'hindR' : 'hindL');
      const x = s * 0.038;
      addTube(o, [[x, 0.125, -0.004], [x, 0.088, -0.012]], [0.009, 0.0068], fine ? 6 : 3, 'horn', u);
      addTube(o, [[x, 0.09, -0.012], [x, 0.012, 0.0]], [0.0068, 0.0062], fine ? 6 : 3, 'horn', h);
      if (fine) for (const [tx, tz] of [[0, 0.05], [0.026, 0.038], [-0.026, 0.038], [0, -0.026]]) addTube(o, [[x, 0.011, 0], [x + tx * 0.6, 0.009, tz * 0.6], [x + tx, 0.003, tz]], [0.0062, 0.005, 0.0018], 5, 'horn', h);
    }
  };
  const far = skinShape(shape, 0.026, 0.014);
  deco(far, false);
  return new AnimalForm('chicken', b.bones, far, () => fineForm(shape, 0.0125, 0.014, deco));
}

const FORMS = new Map<AnimalKind, AnimalForm>();

export function animalForm(kind: AnimalKind): AnimalForm {
  let f = FORMS.get(kind);
  if (!f) FORMS.set(kind, (f = kind === 'horse' ? horseForm() : kind === 'sheep' ? sheepForm() : kind === 'fox' ? foxForm() : chickenForm()));
  return f;
}

// ───────────────────────────── Färbung ─────────────────────────────

/** Farbe je Stoff; `low` = Beine unten, `mane2` = zweite Strähnenfarbe */
export type Coat = Record<string, string> & { patch?: string };

export const HORSE_COATS: Coat[] = [
  // Brauner mit schwarzem Langhaar, Schimmel, Rappe, Fuchs mit hellem Langhaar
  { coat: '#7c4a2a', low: '#2c1c14', mane: '#241812', mane2: '#38261a', muzzle: '#3a2822', hoof: '#3a3028', eye: '#0c0806', nostril: '#140c0a' },
  { coat: '#cfc9bf', low: '#8f8a84', mane: '#e4dfd6', mane2: '#b8b2a8', muzzle: '#6f6864', hoof: '#6a5f52', eye: '#0c0806', nostril: '#2c2624' },
  { coat: '#3a302b', low: '#1f1916', mane: '#171210', mane2: '#2a211c', muzzle: '#221b18', hoof: '#2a2420', eye: '#080605', nostril: '#0a0706' },
  { coat: '#a8622f', low: '#efe6d6', mane: '#ead9b8', mane2: '#cfb386', muzzle: '#7a4c38', hoof: '#8a7860', eye: '#0c0806', nostril: '#24140e' },
];
export const SHEEP_COATS: Coat[] = [
  { wool: '#ddd3c0', skin: '#2e2722', hoof: '#1c1714', eye: '#0a0806' },
  { wool: '#5a4a3e', skin: '#231c18', hoof: '#1a1512', eye: '#0a0806' },
  { wool: '#e6ddcb', skin: '#c9b294', hoof: '#3a3028', eye: '#0a0806' },
];
export const FOX_COAT: Coat = { coat: '#c4622a', white: '#efe6d8', dark: '#2a1d17', ear: '#8a4423', eye: '#1a0e06', nostril: '#120c0a' };
export const HEN_COATS: Coat[] = [
  { coat: '#efe9db', neck: '#f4efe4', wing: '#e2dac8', tail: '#e8e0ce', red: '#b8261e', horn: '#d79a35', eye: '#120a06' },
  { coat: '#a45f2e', neck: '#c0793a', wing: '#8a4b24', tail: '#3a2820', red: '#b8261e', horn: '#d79a35', eye: '#120a06' },
  { coat: '#7c4326', neck: '#a05e2c', wing: '#673620', tail: '#2a201c', red: '#b8261e', horn: '#c98f35', eye: '#120a06' },
  { coat: '#d2a873', neck: '#e0bd88', wing: '#b98c58', tail: '#6a4a30', red: '#b8261e', horn: '#d79a35', eye: '#120a06' },
  { coat: '#3e322c', neck: '#6a4a30', wing: '#2c2420', tail: '#1c1816', red: '#b8261e', horn: '#8a7a5a', eye: '#120a06' },
];

/** Glanz und Fellart je Stoff: [Glanz 0…1, Relief: 0 glatt, 0,5 kurzes Fell, 1 Wolle/Federn] */
const FINISH: Record<string, [number, number]> = {
  eye: [1, 0], nostril: [0.45, 0], hoof: [0.35, 0.15], horn: [0.3, 0.1], red: [0.3, 0.2], muzzle: [0.25, 0.2], skin: [0.12, 0.35],
  wool: [0, 1], coat: [0.22, 0.5], low: [0.2, 0.45], mane: [0.3, 0.7], mane2: [0.3, 0.7], tail: [0.2, 0.6], wing: [0.15, 0.8], neck: [0.15, 0.7], white: [0.08, 0.7], dark: [0.15, 0.45], ear: [0.08, 0.5],
};

function toGeometry(kind: AnimalKind, d: SkinData, coat: Coat, seed: number): THREE.BufferGeometry {
  const n = d.pos.length / 3;
  const col = new Float32Array(n * 3), fin = new Float32Array(n * 2);
  const table = new Map<string, THREE.Color>();
  const base = (m: string): THREE.Color => {
    let c = table.get(m);
    if (!c) table.set(m, (c = new THREE.Color(coat[m] ?? coat.coat ?? '#888888')));
    return c;
  };
  const c = new THREE.Color();
  for (let i = 0; i < n; i++) {
    const x = d.pos[i * 3], y = d.pos[i * 3 + 1], z = d.pos[i * 3 + 2], ny = d.nor[i * 3 + 1];
    c.setRGB(0, 0, 0);
    let gl = 0, rl = 0;
    for (const [m, w] of d.mats[i]) {
      const b = base(m);
      c.r += b.r * w;
      c.g += b.g * w;
      c.b += b.b * w;
      const f = FINISH[m] ?? [0.1, 0.5];
      gl += f[0] * w;
      // Pferde: kurzes, glattes Sommerfell
      rl += f[1] * w * (kind === 'horse' && (m === 'coat' || m === 'low') ? 0.4 : 1);
    }
    const soft = d.mats[i].has('eye') || d.mats[i].has('nostril') ? 0 : 1;
    // große Flecken, Bauch und Schenkelinnenseiten dunkler, Rücken von der Sonne ausgebleicht
    const v = fbm3(x * 3.1 + seed, y * 3.1, z * 3.1);
    const under = Math.max(0, -ny);
    let k = 1 + soft * ((v - 0.5) * 0.34 - under * 0.22 + Math.max(0, ny) * 0.06);
    if (kind === 'horse' && soft) {
      // Apfelung beim Schimmel, Sattellage dunkler beim Braunen
      if (coat.coat === HORSE_COATS[1].coat) k *= 1 - 0.2 * Math.max(0, fbm3(x * 11 + 3, y * 11, z * 11) - 0.45) * 3 * Math.min(1, Math.max(0, y - 0.5));
      // Blesse beim Fuchs, Stern beim Braunen
      if ((seed === 0 || seed === 3) && z > 1.15 && Math.abs(x) < (seed === 3 ? 0.024 : 0.016) && ny > 0.1 && y < (seed === 3 ? 2 : 1.93) && y > (seed === 3 ? 1.68 : 1.84) && !d.mats[i].has('mane')) c.lerp(base('mark').set('#efe6d8'), 0.85);
    }
    col[i * 3] = c.r * k;
    col[i * 3 + 1] = c.g * k;
    col[i * 3 + 2] = c.b * k;
    fin[i * 2] = gl;
    fin[i * 2 + 1] = rl;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(d.pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(d.nor, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('aFinish', new THREE.BufferAttribute(fin, 2));
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(d.si, 4));
  g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(d.sw, 4));
  g.setIndex(n > 65535 ? new THREE.Uint32BufferAttribute(d.idx, 1) : new THREE.Uint16BufferAttribute(d.idx, 1));
  return g;
}

/** Geometrien einer Tierart in einer Fellfarbe; `near` baut die feine Fassung notfalls sofort */
export interface AnimalGeometry {
  readonly far: THREE.BufferGeometry;
  readonly near: THREE.BufferGeometry;
  /** ist die feine Fassung fertig (Anzeige ohne Ruckler)? */
  readonly ready: boolean;
}

const GEOS = new Map<string, AnimalGeometry>();

/** Geometrie einer Tierart in einer Fellfarbe (geteilt zwischen allen Tieren gleicher Farbe) */
export function animalGeometry(kind: AnimalKind, coat: number): AnimalGeometry {
  const coats = kind === 'horse' ? HORSE_COATS : kind === 'sheep' ? SHEEP_COATS : kind === 'fox' ? [FOX_COAT] : HEN_COATS;
  const c = coat % coats.length;
  const key = `${kind}:${c}`;
  let g = GEOS.get(key);
  if (!g) {
    const f = animalForm(kind);
    let near: THREE.BufferGeometry | null = null;
    g = {
      far: toGeometry(kind, f.far, coats[c], c),
      get near() {
        return (near ??= toGeometry(kind, f.near, coats[c], c));
      },
      get ready() {
        return near !== null;
      },
    };
    GEOS.set(key, g);
  }
  return g;
}
