import * as THREE from 'three';
import { animalForm, animalGeometry, type AnimalForm, type AnimalGeometry, type AnimalKind } from './models';
import { animalMaterial } from './material';

/** Bewegungszustand eines Tiers für die Haltung */
export interface AnimalPose {
  /** zurückgelegter Weg (m) – treibt den Schritt an, damit die Hufe nicht gleiten */
  way: number;
  /** 0 = steht, 1 = geht */
  walk: number;
  /** 0 = Kopf oben, 1 = am Boden (grasen, picken, schnüffeln) */
  graze: number;
  /** Blick zur Seite (rad) */
  look: number;
  /** eigene Uhr (s) */
  time: number;
}

/** Schrittlänge (m) und Anteil der Standphase */
const GAIT: Record<AnimalKind, { stride: number; swing: number }> = {
  horse: { stride: 1.45, swing: 0.36 },
  sheep: { stride: 0.62, swing: 0.4 },
  fox: { stride: 0.52, swing: 0.45 },
  chicken: { stride: 0.2, swing: 0.42 },
};
/** Fußfolge im Schritt: hinten links, vorn links, hinten rechts, vorn rechts */
const PHASE: Record<string, number> = { hindL: 0, foreL: 0.25, hindR: 0.5, foreR: 0.75 };
/** Hals, Genick und Kopf beim Grasen (rad) */
const GRAZE: Record<AnimalKind, [number, number, number]> = {
  horse: [1.42, 0.62, -0.5],
  sheep: [1.35, 0, -0.1],
  fox: [1.15, 0, 0.05],
  chicken: [1.35, 0, 0.45],
};

/** Streckung beim Grasen: Halslänge (Anteil) und Absenken des Halsansatzes (m) */
const STRETCH: Partial<Record<AnimalKind, [number, number]>> = { horse: [0.22, 0.1], sheep: [0.75, 0.08], fox: [0.2, 0.03] };

/** Ein Tier: Skelett, Netz (nah/fern) und Haltung aus dem Bewegungszustand */
export class AnimalRig {
  readonly root = new THREE.Group();
  readonly mesh: THREE.SkinnedMesh;
  private bones = new Map<string, THREE.Bone>();
  private geos: AnimalGeometry;
  private form: AnimalForm;
  private legs: { name: string; up: THREE.Bone; low: THREE.Bone | null; foot: THREE.Bone | null; reach: number }[] = [];
  private bodyY = 0;
  private neckRest: THREE.Vector3;
  private headRest: THREE.Vector3;

  constructor(readonly kind: AnimalKind, coat: number) {
    const form = (this.form = animalForm(kind));
    this.geos = animalGeometry(kind, coat);
    const list: THREE.Bone[] = [];
    for (const d of form.bones) {
      const b = new THREE.Bone();
      b.name = d.name;
      const par = d.parent ? form.bones.find((x) => x.name === d.parent)! : null;
      b.position.set(d.p[0] - (par?.p[0] ?? 0), d.p[1] - (par?.p[1] ?? 0), d.p[2] - (par?.p[2] ?? 0));
      if (d.parent) this.bones.get(d.parent)!.add(b);
      this.bones.set(d.name, b);
      list.push(b);
    }
    this.root.name = `tier-${kind}`;
    this.root.rotation.order = 'YXZ';
    this.mesh = new THREE.SkinnedMesh(this.geos.far, animalMaterial());
    this.mesh.add(list[0]);
    this.root.add(this.mesh);
    this.root.updateMatrixWorld(true);
    this.mesh.bind(new THREE.Skeleton(list));
    // feste Hüllkugel (alle Haltungen) statt Neuberechnung aus den Ecken
    const r = kind === 'horse' ? 1.9 : kind === 'sheep' ? 0.95 : kind === 'fox' ? 0.9 : 0.4;
    this.mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, r * 0.55, 0), r);
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.bodyY = list[0].position.y;
    this.neckRest = this.bones.get('neck1')!.position.clone();
    this.headRest = (this.bones.get('neck2') ?? this.bones.get('head')!).position.clone();
    for (const d of form.bones) {
      const base = d.name.slice(0, -1), side = d.name.slice(-1);
      if ((base !== 'fore' && base !== 'hind') || (side !== 'L' && side !== 'R')) continue;
      this.legs.push({ name: d.name, up: this.bones.get(d.name)!, low: this.bones.get(`${base}Low${side}`) ?? null, foot: this.bones.get(`${base}Foot${side}`) ?? null, reach: d.p[1] });
    }
  }

  /** ferne Fassung mit einem Viertel der Dreiecke */
  setFar(far: boolean): void {
    const g = far || !this.geos.ready ? this.geos.far : this.geos.near;
    if (this.mesh.geometry !== g) this.mesh.geometry = g;
  }

  /** feine Fassung vorbereiten (höchstens `budgetMs`); true, sobald sie bereitsteht */
  prepare(budgetMs: number): boolean {
    if (this.geos.ready) return true;
    // Einfärben im nächsten Aufruf: hält das Zeitbudget je Bild ein
    if (!this.form.ready) this.form.step(budgetMs);
    else void this.geos.near;
    return this.geos.ready;
  }

  bone(name: string): THREE.Bone | undefined {
    return this.bones.get(name);
  }

  pose(p: AnimalPose): void {
    const k = this.kind;
    const g = GAIT[k];
    const cyc = p.way / g.stride;
    const w = p.walk;
    const stance = 1 - g.swing;
    for (const l of this.legs) {
      const ph = (((cyc + (k === 'chicken' ? (l.name === 'hindL' ? 0 : 0.5) : PHASE[l.name])) % 1) + 1) % 1;
      const amp = Math.asin(Math.min(0.6, (g.stride * stance) / 2 / l.reach));
      let a: number, lift = 0;
      if (ph < stance) a = amp * (1 - (2 * ph) / stance);
      else {
        const s = (ph - stance) / g.swing;
        a = -amp + 2 * amp * s * s * (3 - 2 * s);
        lift = Math.sin(Math.PI * Math.min(1, s * 1.12));
      }
      const hind = l.name.startsWith('hind');
      // vorn beugt das Knie nach hinten, hinten das Sprunggelenk nach vorn
      l.up.rotation.x = w * (-a - lift * (hind ? 0.28 : 0.3));
      if (l.low) l.low.rotation.x = w * lift * (k === 'chicken' ? 0.9 : hind ? 0.62 : 0.95);
      if (l.foot) l.foot.rotation.x = w * lift * (hind ? 0.55 : 0.7);
    }
    const body = this.bones.get('body')!;
    const bob = k === 'horse' ? 0.018 : k === 'chicken' ? 0.006 : 0.008;
    body.position.y = this.bodyY + w * (Math.cos(cyc * Math.PI * 4) * bob - bob);
    body.rotation.z = w * Math.sin(cyc * Math.PI * 2) * (k === 'chicken' ? 0.07 : 0.022);
    body.rotation.x = k === 'chicken' ? p.graze * 0.32 : 0;
    const breathe = Math.sin(p.time * 1.5) * 0.004;
    body.scale.x = 1 + breathe;
    const [g1, g2, g3] = GRAZE[k];
    const nod = w * Math.sin(cyc * Math.PI * 4 + 0.8) * (k === 'chicken' ? 0 : 0.045);
    const gz = p.graze;
    const n1 = this.bones.get('neck1')!, n2 = this.bones.get('neck2'), head = this.bones.get('head')!, tail = this.bones.get('tail1'), tail2 = this.bones.get('tail2');
    n1.rotation.set(g1 * gz + nod + w * 0.08, p.look * 0.45 * (1 - gz * 0.6), 0);
    if (n2) n2.rotation.set(g2 * gz, p.look * 0.35 * (1 - gz * 0.6), 0);
    // Hals streckt sich beim Grasen nach vorn unten
    if (STRETCH[k]) {
      const [out, down] = STRETCH[k]!;
      n1.position.y = this.neckRest.y - down * gz;
      const h = n2 ?? head;
      h.position.copy(this.headRest).multiplyScalar(1 + out * gz);
    }
    // Kauen beim Grasen
    head.rotation.set(g3 * gz - nod * 0.7 + (k === 'chicken' ? 0 : gz * Math.sin(p.time * 5.2) * 0.025), p.look * 0.4, k === 'chicken' ? 0 : p.look * 0.12);
    // Hühner halten den Kopf im Raum still und rucken nach
    if (k === 'chicken') {
      const c = (cyc * 2) % 1;
      n1.position.z = 0.075 + w * (c < 0.35 ? c / 0.35 - 0.5 : 0.5 - (c - 0.35) / 0.65) * 0.035;
    }
    if (tail) {
      const flick = Math.max(0, Math.sin(p.time * 0.37 + this.root.id)) ** 6;
      const sw = Math.sin(p.time * 2.1 + this.root.id) * (0.08 + 0.4 * flick) + w * Math.sin(cyc * Math.PI * 2) * 0.1;
      tail.rotation.set(k === 'fox' ? -0.12 * w : 0.05 * Math.sin(p.time * 1.3), sw * 0.6, k === 'horse' ? sw * 0.55 : 0);
      tail2?.rotation.set(0, sw * 0.7, k === 'horse' ? sw * 0.8 : 0);
    }
  }
}
