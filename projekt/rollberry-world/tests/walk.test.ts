import { describe, expect, it } from 'vitest';
import { EICHENFURT } from '../src/data/world/eichenfurt/index';
import { INTERIORS, UPPER_STAIRWELLS } from '../src/data/world/eichenfurt/interiors';
import { WalkSurfaces, stairsDims, toLocal, toWorld, walkTopAt, type WalkBox } from '../src/world/walk';

const box = (o: Partial<WalkBox>): WalkBox => ({ x: 0, z: 0, hw: 1, hd: 1, rot: 0, top: 0.5, ...o });

describe('Begehbare Flächen (WalkSurfaces)', () => {
  it('Rechteck: innen Oberkante, außen Grund; höchste Fläche gewinnt, niedrigere als der Grund zählen nicht', () => {
    const w = new WalkSurfaces([box({ top: 0.5 }), box({ x: 0.5, hw: 0.3, top: 0.8 }), box({ x: 5, top: -1 })]);
    expect(w.heightAt(0, 0, 0)).toBe(0.5);
    expect(w.heightAt(0.6, 0, 0)).toBeCloseTo(0.8);
    expect(w.heightAt(3, 0, 0.2)).toBe(0.2);
    expect(w.heightAt(5, 0, 0)).toBe(0);
  });

  it('gedrehtes Rechteck folgt der Collider-Drehkonvention (toLocal/toWorld sind invers)', () => {
    const b = box({ x: 2, z: -1, hw: 2, hd: 0.25, rot: Math.PI / 2, top: 1 });
    const [wx, wz] = toWorld(2, -1, Math.PI / 2, 1.5, 0);
    expect(walkTopAt(b, wx, wz)).toBe(1);
    const [lx, lz] = toLocal(b, wx, wz);
    expect(lx).toBeCloseTo(1.5);
    expect(lz).toBeCloseTo(0);
    // quer zur langen Seite außerhalb
    const [ox, oz] = toWorld(2, -1, Math.PI / 2, 0, 0.6);
    expect(Number.isNaN(walkTopAt(b, ox, oz))).toBe(true);
  });

  it('Rampe steigt linear von −hd nach +hd; Scheibe; Schacht ersetzt den Grund', () => {
    const ramp = box({ hd: 2, top: 0, top1: 1 });
    expect(walkTopAt(ramp, 0, -2)).toBeCloseTo(0);
    expect(walkTopAt(ramp, 0, 0)).toBeCloseTo(0.5);
    expect(walkTopAt(ramp, 0, 2)).toBeCloseTo(1);
    const w = new WalkSurfaces([box({ r: 1, top: 0.3 }), box({ x: 10, top: -0.6, below: true })]);
    expect(w.heightAt(0.5, 0.5, 0)).toBeCloseTo(0.3);
    expect(w.heightAt(10, 0, 0)).toBeCloseTo(-0.6);
  });

  it('an ein Handle gebundene Flächen gelten nur bei passender Sichtbarkeit', () => {
    const w = new WalkSurfaces([box({ top: 1, handle: 'h' }), box({ top: 0.4, handle: '!h' })]);
    expect(w.heightAt(0, 0, 0, () => true)).toBe(1);
    expect(w.heightAt(0, 0, 0, () => false)).toBeCloseTo(0.4);
  });

  it('räumlicher Index findet Flächen über Zellgrenzen hinweg', () => {
    const w = new WalkSurfaces([box({ x: 3.9, z: 3.9, hw: 0.5, hd: 0.5, top: 0.2 })]);
    expect(w.heightAt(4.2, 4.2, 0)).toBeCloseTo(0.2);
    expect(w.heightAt(3.5, 3.5, 0)).toBeCloseTo(0.2);
  });
});

describe('Treppen in den Daten – keine Treppe ins Nichts', () => {
  const portals = EICHENFURT.portals;

  it('jede Innenraumtreppe hat einen begehbaren Übergang nach oben (Obergeschoss existiert)', () => {
    for (const def of INTERIORS) {
      for (const f of def.furniture.filter((x) => x.type === 'stairs')) {
        const area = `eichenfurt.${def.id}`;
        const p = portals.find((x) => x.stairs && x.a.area === area);
        expect(p, `Treppe in ${def.id} führt nirgendwohin`).toBeTruthy();
        expect(p!.walk?.a, `Treppe in ${def.id} ohne Auslöser`).toBeTruthy();
        expect(EICHENFURT.areas.some((a) => a.id === p!.b.area)).toBe(true);
        expect(p!.walk!.a!.pos).toEqual(f.pos);
      }
    }
  });

  it('Ankunftspunkte liegen nicht im Auslöser der Gegenrichtung (kein Hin-und-her-Springen)', () => {
    for (const p of portals.filter((x) => x.stairs)) {
      const lower = INTERIORS.find((i) => `eichenfurt.${i.id}` === p.a.area)!;
      const st = stairsDims(lower.height);
      const down = EICHENFURT.spawns.find((s) => s.id === p.a.spawn)!;
      const up = EICHENFURT.spawns.find((s) => s.id === p.b.spawn)!;
      // unten: Ankunft auf der dritten Stufe → Fußhöhe 3 × Steigung < Auslösehöhe
      expect(3 * st.rise).toBeLessThan(p.walk!.a!.minY!);
      // oben: Ankunft außerhalb des Schachts
      const t = p.walk!.b!;
      const [lx, lz] = toLocal({ x: t.pos[0], z: t.pos[1], rot: t.rot }, up.pos[0], up.pos[1]);
      expect(Math.abs(lx) > t.hw || Math.abs(lz) > t.hd).toBe(true);
      expect(down.area).toBe(p.a.area);
      expect(up.area).toBe(p.b.area);
    }
  });

  it('Obergeschosse: Bodenaussparung deckt den Treppenschacht', () => {
    for (const [id, sw] of Object.entries(UPPER_STAIRWELLS)) {
      const def = INTERIORS.find((i) => i.id === `${id}_upper`)!;
      const hole = def.floorHoles![0];
      expect(hole.x).toBe(sw.pos[0]);
      expect(hole.z).toBe(sw.pos[1]);
      const along = Math.abs(Math.cos(sw.rot)) > 0.5 ? hole.d : hole.w;
      expect(along).toBeCloseTo(6 * 0.23 + 0.4, 5);
      expect(def.entrance).toBe('none');
      expect(def.furniture.some((f) => f.type === 'stairs_down')).toBe(true);
    }
  });
});
