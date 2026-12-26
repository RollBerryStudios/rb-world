import { beforeAll, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { ITEMS } from '../src/data/items';
import { defaultAppearance } from '../src/data/races';
import type { RaceId } from '../src/data/types';
import { computeBody } from '../src/engine/character/proportions';
import { fingerPoint, gripCenter, gripGeo, measureGrip, solveGrip, thumbPoint } from '../src/engine/character/hands_grip';
import { handPreset, itemGripRadius, itemHasHandle } from '../src/engine/character/hands_pose';
import { MeshBuilder, skin1 } from '../src/engine/character/meshBuilder';
import { buildMainItem } from '../src/engine/character/props';
import { resolveOutfit } from '../src/engine/character/outfit';
import { CharacterModel } from '../src/engine/character';
import { B, BONE_COUNT } from '../src/engine/character/rig';
import { MAX_SWING_BONES, setFigureWind, swingSkin, type SwingBody, type SwingRig, type SwingSim } from '../src/engine/character/swing';
import type { Appearance, EquipmentMap } from '../src/data/types';
import type { AnimInput } from '../src/engine/types';

const RACES: RaceId[] = ['human', 'dwarf', 'halfling', 'gnome', 'orc', 'dragonborn'];
const handOf = (r: RaceId, bt: 'm' | 'f' = 'm') => computeBody(defaultAppearance(r, bt)).hand;

/** kleinster Abstand der Haut eines Fingerglieds zur Stieloberfläche (Handlängen) */
function gap(h: ReturnType<typeof handOf>, R: number, f: number, seg: number, p = solveGrip(h, R * h.hl)): number {
  const g = gripGeo(h), c = gripCenter(g, R), r = g.f[f].r * [0.97, 0.88, 0.8][seg];
  let d = 1;
  for (let i = 0; i <= 12; i++) {
    const q = fingerPoint(g, p, f, seg, i / 12);
    d = Math.min(d, Math.hypot(q[0] - c[0], q[1] - c[1]) - R - r);
  }
  return d;
}

describe('Griff: Finger schließen sich bis zur Berührung', () => {
  it('jeder Finger liegt am Stiel an, keiner steckt darin – von 4,5 bis 32 mm Radius, alle Völker', () => {
    for (const race of RACES) for (const bt of ['m', 'f'] as const) {
      const h = handOf(race, bt);
      for (const r of [0.0045, 0.0075, 0.0125, 0.0165, 0.022, 0.032]) {
        const R = Math.round(r * 4000) / 4000 / h.hl;
        for (let f = 0; f < 4; f++) {
          const d = [0, 1, 2].map((s) => gap(h, R, f, s));
          // seitliche Neigung der Finger lässt höchstens Bruchteile eines Millimeters Unterschied zu
          expect(Math.min(...d) * h.hl, `${race} ${bt} r=${r} Finger ${f} steckt im Stiel`).toBeGreaterThan(-0.0012);
          // um einen dünnen Bügel reicht der Platz zwischen Handteller und Fingerbeere nicht ganz
          expect(Math.min(d[1], d[2]) * h.hl, `${race} ${bt} r=${r} Finger ${f} berührt nicht`).toBeLessThan(r < 0.006 ? 0.045 * h.hl : 0.0045);
        }
      }
    }
  });

  it('dicker Stiel: Finger offener; Faust: am engsten; Daumen liegt über den Fingern', () => {
    const h = handOf('human'), curl = (p: Float32Array): number => p[4] + p[5] + p[6];
    expect(curl(solveGrip(h, 0.03))).toBeLessThan(curl(solveGrip(h, 0.0145)));
    expect(curl(solveGrip(h, 0.0145))).toBeLessThan(curl(solveGrip(h, 0)));
    const g = gripGeo(h);
    for (const r of [0, 0.008, 0.0145, 0.02]) {
      const p = solveGrip(h, r), t = thumbPoint(g, p, 1, 1);
      let d = 1;
      for (const f of [0, 1]) for (const s of [1, 2]) for (let i = 0; i <= 8; i++) {
        const q = fingerPoint(g, p, f, s, i / 8);
        d = Math.min(d, Math.hypot(q[0] - t[0], q[1] - t[1], q[2] - t[2]) - g.f[f].r - g.rt);
      }
      // Kuppe liegt auf der Haut von Zeige- oder Mittelfinger
      expect(d * h.hl, `r=${r}`).toBeLessThan(0.006);
      expect(d * h.hl, `r=${r}`).toBeGreaterThan(-0.008);
    }
  });

  it('Zeigen: nur der Zeigefinger ist gestreckt; Pinzettengriff: Daumen trifft den Zeigefinger', () => {
    const h = handOf('human'), g = gripGeo(h), p = handPreset('point', h);
    expect(p[0] + p[1] + p[2]).toBeLessThan(0.3);
    for (const f of [1, 2, 3]) expect(p[f * 4] + p[f * 4 + 1] + p[f * 4 + 2]).toBeGreaterThan(3);
    for (const k of ['pinch', 'ring'] as const) {
      const q = handPreset(k, h), a = fingerPoint(g, q, 0, 2, 0.75), b = thumbPoint(g, q, 1, 1);
      expect(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) * h.hl, k).toBeLessThan(0.02);
    }
  });

  it('Griffstärke wird am Gegenstand gemessen: jede Haupthandwaffe hat einen greifbaren Stiel', () => {
    const bs = computeBody(defaultAppearance('human', 'm'));
    let n = 0;
    for (const it of ITEMS) {
      if (it.slot !== 'mainHand' || !it.visual || !itemHasHandle(it.visual.kind)) continue;
      const mb = new MeshBuilder();
      mb.detail = 1;
      const o = new THREE.Vector3(0.3, 0.8, 0.1), info = buildMainItem(mb, resolveOutfit({ mainHand: it.id }).main!, bs, o, skin1(0));
      expect(info.grip!, it.id).toBeGreaterThan(0.004);
      expect(info.grip!, it.id).toBeLessThan(0.036);
      expect(itemGripRadius(it.visual.kind, info.grip!, 1), it.id).toBeCloseTo(info.grip!, 6);
      n++;
    }
    expect(n).toBeGreaterThan(10);
  });

  it('measureGrip: Zylinder ergibt seinen Radius, daneben nichts', () => {
    const geo = new THREE.CylinderGeometry(0.02, 0.02, 0.4, 24), pos = geo.getAttribute('position').array, idx = [geo.index!.array];
    expect(measureGrip(pos, idx, { x: 0, y: 0, z: 0 }, 1)).toBeCloseTo(0.02, 3);
    expect(measureGrip(pos, idx, { x: 0.5, y: 0, z: 0 }, 1)).toBe(0);
  });
});

// ───────────────────────────── Umhang, Haar und Bart ─────────────────────────────

/** Minimaler Canvas-Ersatz für Node (Texturen der Figuren werden als Canvas gezeichnet) */
function installCanvasStub(): void {
  const g = globalThis as unknown as { document?: unknown };
  if (g.document) return;
  const ctx = new Proxy({}, {
    get: (_t, k) => {
      if (k === 'createImageData') return (w: number, h: number) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) });
      if (k === 'createLinearGradient' || k === 'createRadialGradient') return () => ({ addColorStop: () => undefined });
      return () => undefined;
    },
    set: () => true,
  });
  g.document = { createElement: () => ({ width: 0, height: 0, getContext: () => ctx }) };
}

interface Rigged { model: CharacterModel; sim: SwingSim; rig: SwingRig; body: SwingBody }
const CLOAK: EquipmentMap = { body: 'tunic_traveler', legs: 'trousers_wool', feet: 'boots_leather', cloak: 'cloak_red' };
function figure(race: RaceId, bt: 'm' | 'f', over: Partial<Appearance> = {}, eq: EquipmentMap = CLOAK): Rigged {
  const model = new CharacterModel({ ...defaultAppearance(race, bt), ...over }, eq, { detail: 1 });
  const m = model as unknown as { swing: SwingSim; bs: { swing: SwingRig } };
  return { model, sim: m.swing, rig: m.bs.swing, body: m.bs.swing.body! };
}
const IDLE: AnimInput = { speed: 0, running: false, airborne: false, activity: 'idle' };
const WALK: AnimInput = { ...IDLE, speed: 1.4 };
const RUN: AnimInput = { ...IDLE, speed: 5, running: true };
/** t Sekunden bewegen; die Figur läuft dabei wirklich vorwärts */
function go(f: Rigged, input: AnimInput, t: number, dt = 1 / 60, turn = 0, each?: () => void): void {
  const r = f.model.root;
  for (let q = 0; q < Math.round(t / dt); q++) {
    r.rotation.y += turn * dt;
    r.position.x += Math.sin(r.rotation.y) * input.speed * dt;
    r.position.z += Math.cos(r.rotation.y) * input.speed * dt;
    f.model.update(dt, input);
    each?.();
  }
}
const _a = new THREE.Vector3(), _b = new THREE.Vector3();
/** größter Abstand der Knoten eines Teils von der Ruhelage */
function away(f: Rigged, part: number): number {
  const p = f.rig.patches[part];
  let d = 0;
  for (let r = 1; r <= p.rows; r++) for (let c = 0; c < p.cols; c++) d = Math.max(d, f.sim.node(part, r, c, _a).distanceTo(f.sim.goalOf(part, r, c, _b)));
  return d;
}
/** größte Dehnung der senkrechten Fäden (1 = wie gewebt) */
function stretch(f: Rigged): number {
  let m = 0;
  f.rig.patches.forEach((p, i) => {
    for (let r = 1; r <= p.rows; r++) for (let c = 0; c < p.cols; c++) {
      const at = (row: number, v: THREE.Vector3) => v.fromArray(p.rest, (row * p.cols + c) * 3);
      const L = at(r, _a).distanceTo(at(r - 1, _b));
      m = Math.max(m, f.sim.node(i, r, c, _a).distanceTo(f.sim.node(i, r - 1, c, _b)) / L);
    }
  });
  return m;
}
const HAIR: [string, RaceId, 'm' | 'f', Partial<Appearance>][] = [
  ['langes Haar', 'human', 'f', { hairStyle: 'long' }], ['Pferdeschwanz', 'human', 'f', { hairStyle: 'ponytail' }], ['Zopf', 'human', 'f', { hairStyle: 'braid' }],
  ['Haarknoten', 'orc', 'm', { hairStyle: 'topknot', beardStyle: 'forked' }], ['Bartzöpfe', 'dwarf', 'm', { beardStyle: 'braided' }], ['Vollbart', 'human', 'm', { beardStyle: 'full' }],
];

describe('Umhang, Haar und Bart in Bewegung', () => {
  beforeAll(() => {
    installCanvasStub();
    setFigureWind(0, 0, 0);
  });

  it('In Ruhe steht die modellierte Form: aufgebaut ohne Versatz, nach drei Sekunden Stehen kaum Abweichung', () => {
    // Völker mit Schwanz tragen den Umhang darüber, siehe nächste Prüfung
    for (const race of RACES.filter((r) => r !== 'dragonborn')) {
      const f = figure(race, 'm');
      expect(away(f, f.rig.patches.length - 1), `${race} beim Aufbau`).toBeLessThan(0.03);
      go(f, IDLE, 3);
      f.rig.patches.forEach((p, i) => expect(away(f, i), `${race} ${p.name}`).toBeLessThan(0.035));
    }
  });

  it('Schwanz: Der Umhang liegt immer obenauf, im Stehen ruhig, im Gehen ohne Durchstoßen', () => {
    for (const race of ['dragonborn', 'tiefling'] as const) {
      const f = figure(race, 'm'), k = f.rig.patches.findIndex((p) => p.name === 'cloak'), p = f.rig.patches[k];
      expect(f.body.tail.length).toBe(2);
      const bones = (f.model.root.getObjectByName('character-mesh') as THREE.SkinnedMesh).skeleton.bones;
      const seg = new THREE.Line3(), q = new THREE.Vector3(), s = new THREE.Vector3();
      let under = -1, hits = 0, fast = 0;
      const last = new Map<number, THREE.Vector3>();
      const check = (still: boolean) => () => {
        f.model.root.updateMatrixWorld(true);
        for (let r = 1; r <= p.rows; r++) {
          f.sim.node(k, r, p.cols >> 1, q);
          const before = last.get(r);
          if (before && still) fast = Math.max(fast, before.distanceTo(q) * 60);
          last.set(r, q.clone());
          for (const l of f.body.tail) {
            f.model.root.worldToLocal(seg.start.setFromMatrixPosition(bones[l.a].matrixWorld));
            f.model.root.worldToLocal(seg.end.setFromMatrixPosition(bones[l.b].matrixWorld));
            const t = seg.closestPointToPointParameter(q, false);
            if (t < 0 || t > 1) continue;
            seg.at(t, s);
            // mittlere Spalte: dicht über der Schwanzachse, nie darunter
            if (Math.abs(q.x - s.x) > 0.04) continue;
            hits++;
            under = Math.max(under, s.y - q.y);
          }
        }
      };
      go(f, IDLE, 1.5);
      go(f, IDLE, 2, 1 / 60, 0, check(true));
      expect(fast, `${race} zappelt im Stehen (m/s)`).toBeLessThan(0.25);
      last.clear();
      go(f, WALK, 2, 1 / 60, 0, check(false));
      expect(hits, `${race} geprüfte Lagen`).toBeGreaterThan(20);
      expect(under, `${race} Stoff unter dem Schwanz`).toBeLessThan(0);
    }
  });

  it('Der Umhang weht beim Laufen nach hinten, schwingt nach dem Anhalten aus und kommt zur Ruhe', () => {
    const f = figure('human', 'm'), k = f.rig.patches.findIndex((p) => p.name === 'cloak'), p = f.rig.patches[k];
    const hem = () => f.sim.node(k, p.rows, 2, _a).z;
    go(f, IDLE, 1);
    const rest = hem();
    go(f, WALK, 2);
    const walk = hem();
    go(f, RUN, 2);
    const run = hem();
    expect(walk).toBeLessThan(rest - 0.03);
    expect(run).toBeLessThan(rest - 0.25);
    const seen: number[] = [];
    go(f, IDLE, 1.2, 1 / 60, 0, () => seen.push(hem()));
    // schwingt vor, ohne durch die Beine zu gehen
    expect(Math.max(...seen)).toBeGreaterThan(run + 0.2);
    go(f, IDLE, 3);
    expect(away(f, k)).toBeLessThan(0.035);
  });

  it('Haar und Bart schwingen mit und kehren zurück', () => {
    for (const [name, race, bt, over] of HAIR) {
      const f = figure(race, bt, over, { body: 'tunic_traveler' });
      expect(f.rig.patches.length, name).toBeGreaterThan(0);
      go(f, IDLE, 1);
      let most = 0;
      go(f, RUN, 1, 1 / 60, 0, () => (most = Math.max(most, ...f.rig.patches.map((_, i) => away(f, i)))));
      expect(most, `${name} schwingt`).toBeGreaterThan(0.012);
      go(f, IDLE, 3);
      f.rig.patches.forEach((p, i) => expect(away(f, i), `${name} ${p.name} in Ruhe`).toBeLessThan(0.03));
    }
  });

  it('Beine, Arme und Rumpf stechen nicht durch die Knoten des Umhangs', () => {
    for (const race of RACES) {
      const f = figure(race, 'm'), k = f.rig.patches.findIndex((p) => p.name === 'cloak'), p = f.rig.patches[k];
      const bones = () => (f.model.root.getObjectByName('character-mesh') as THREE.SkinnedMesh).skeleton.bones;
      const at = (b: number, v: THREE.Vector3): THREE.Vector3 => f.model.root.worldToLocal(v.setFromMatrixPosition(bones()[b].matrixWorld));
      const seg = new THREE.Line3(), q = new THREE.Vector3(), s = new THREE.Vector3();
      let worst = 0;
      const check = () => {
        f.model.root.updateMatrixWorld(true);
        for (const l of f.body.limbs) {
          at(l.a, seg.start);
          at(l.b, seg.end);
          for (let r = 1; r <= p.rows; r++) for (let c = 0; c < p.cols; c++) {
            f.sim.node(k, r, c, q);
            const t = seg.closestPointToPointParameter(q, true);
            worst = Math.max(worst, l.ra + (l.rb - l.ra) * t - seg.at(t, s).distanceTo(q));
          }
        }
      };
      go(f, WALK, 1.5, 1 / 60, 0, check);
      go(f, RUN, 1, 1 / 60, 2, check);
      go(f, IDLE, 1, 1 / 60, 0, check);
      expect(worst, race).toBeLessThan(0.012);
    }
  });

  it('Nichts dehnt sich und nichts fliegt davon: schnelle Drehung, grobe Zeitschritte, Ortswechsel, Kampf, Liegen', () => {
    const f = figure('human', 'f', { hairStyle: 'long' });
    let long = 0, far = 0;
    const watch = () => {
      long = Math.max(long, stretch(f));
      f.rig.patches.forEach((_, i) => (far = Math.max(far, away(f, i))));
    };
    go(f, RUN, 1, 1 / 60, 8, watch);
    go(f, WALK, 3, 0.25, 0, watch);
    f.model.root.position.set(400, 12, -300);
    go(f, IDLE, 0.5, 1 / 60, 0, watch);
    f.model.playAction('attack_melee');
    go(f, IDLE, 1, 1 / 60, 0, watch);
    expect(long).toBeLessThan(1.06);
    expect(far).toBeLessThan(1.3);
    f.model.playAction('death');
    go(f, IDLE, 4);
    expect(stretch(f)).toBeLessThan(1.06);
    const k = f.rig.patches.findIndex((p) => p.name === 'cloak'), p = f.rig.patches[k];
    for (let r = 1; r <= p.rows; r++) for (let c = 0; c < p.cols; c++) {
      const y = f.sim.node(k, r, c, _a).y;
      expect(y, 'liegt flach').toBeLessThan(0.3);
      expect(y, 'nicht im Boden').toBeGreaterThan(-0.01);
    }
  });

  it('Wind bewegt den Umhang im Stehen, Windstille nicht', () => {
    const f = figure('human', 'm'), k = f.rig.patches.findIndex((p) => p.name === 'cloak');
    setFigureWind(1, 0, 4.5);
    go(f, IDLE, 1);
    let most = 0;
    go(f, IDLE, 2, 1 / 60, 0, () => (most = Math.max(most, away(f, k))));
    setFigureWind(0, 0, 0);
    expect(most).toBeGreaterThan(0.08);
    go(f, IDLE, 3);
    expect(away(f, k)).toBeLessThan(0.035);
  });

  it('Hautgewichte: Summe 1, stetig über alle Reihen und Spalten; alle Stufen teilen dieselben Teile', () => {
    const f = figure('dwarf', 'f', { hairStyle: 'long' });
    expect(f.rig.count).toBeLessThanOrEqual(MAX_SWING_BONES);
    const names = f.rig.patches.map((p) => p.name).join();
    f.model.tierStats(2, true);
    expect(f.rig.patches.map((p) => p.name).join()).toBe(names);
    const top = skin1(B.CHEST), vec = (u: number, v: number, p: SwingRig['patches'][number]) => {
      const w = swingSkin(p, u, v, top), out = new Float64Array(BONE_COUNT + f.rig.count);
      out[w.b0] += 1 - w.w1 - w.w2 - w.w3;
      out[w.b1] += w.w1;
      out[w.b2] += w.w2;
      out[w.b3] += w.w3;
      return out;
    };
    for (const p of f.rig.patches) for (let i = 0; i <= 60; i++) for (let j = 0; j <= 12; j++) {
      const v = (i / 60) * p.rows, u = (j / 12) * (p.cols - 1), a = vec(u, v, p), b = vec(u, Math.min(p.rows, v + 0.01), p);
      expect(a.reduce((x, y) => x + y, 0)).toBeCloseTo(1, 6);
      expect(Math.max(...a.map((x, q) => Math.abs(x - b[q])))).toBeLessThan(0.03);
      expect(Math.min(...a)).toBeGreaterThanOrEqual(-1e-9);
    }
  });
});
