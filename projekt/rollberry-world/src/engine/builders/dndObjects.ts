import * as THREE from 'three';
import type { RegionDef, SpecialDef, TrapDef, Vec2 } from '../../data/types';
import { CAGE_HALF, specialStaticColliders } from '../../world/footprints';
import { parseDungeon, spanAcross, type DungeonGrid } from '../../world/dungeon';
import { GEO, Kit, boxCol, menhirGeo, mossy, rngFor, rockGeo, rotXZ, shade, WOOD } from './b2_kit';
import { bonePile, bonesScatter, partEnv, pawPrint, rubbleCluster, webCocoon, webTriangle, type PartEnv } from './dnd_parts';
import { GeometrySink, type BuildContext } from './sink';

/**
 * Modelle der D&D-Weltobjekte (von `buildWorldObjects` aufgerufen):
 *  - Sonderobjekte kind 'check' (model 'den', 'tracks', 'cart_wreck', 'beam', 'boulder', 'loose_stones', 'webs'),
 *    'cage' (Käfig mit Tür als Kind 'door' und Vorhängeschloss 'lock') und 'bones' (Knochenhaufen; Kind
 *    'consecrated' wird nach dem Ritus eingeblendet).
 *    Proben mit `hideAfterSuccess` bekommen die Kinder 'before'/'after' und einen schaltbaren Kollider
 *    mit der ID des Sonderobjekts (Felsbrocken, Mauer, Netzsperre). Der Käfig hat feste Gitter (ID `<id>.fixed`)
 *    und einen schaltbaren Türkollider (ID des Sonderobjekts).
 *  - Fallen (`region.traps`): Handle = Fallen-ID; jedes Kind trägt `userData.showIn` (Liste der Zustände
 *    'hidden' | 'spotted' | 'disarmed' | 'triggered', in denen es sichtbar ist). Offene Fallgruben haben
 *    einen schaltbaren Kollider mit der Fallen-ID (nur im Zustand 'triggered' aktiv).
 *  - Vorhängeschloss an verschlossenen Truhen (Kind 'lock').
 */

export type TrapVisual = 'hidden' | 'spotted' | 'disarmed' | 'triggered';

type Ground = (x: number, z: number) => number;

interface Env extends PartEnv {
  ctx: BuildContext;
}

/** Baut ein Teilobjekt in eine eigene Sink und hängt es als benanntes Kind an */
function child(parent: THREE.Object3D, name: string, build: (k: Kit) => void, showIn?: TrapVisual[]): THREE.Group {
  const sink = new GeometrySink();
  build(new Kit(sink));
  const g = sink.build();
  g.name = name;
  if (showIn) g.userData.showIn = showIn;
  parent.add(g);
  return g;
}

function handleGroup(ctx: BuildContext, id: string, x: number, y: number, z: number, rot: number): THREE.Group {
  const g = new THREE.Group();
  g.name = id;
  g.position.set(x, y, z);
  g.rotation.y = rot;
  ctx.root.add(g);
  ctx.handles[id] = g;
  return g;
}

/**
 * Sonderobjekte der D&D-Erweiterung; Rückgabe false = nicht zuständig.
 * `grid`: Dungeon-Raster des Bereichs (für Objekte, die sich der Gangbreite anpassen, z. B. die Netzsperre).
 */
export function buildDndSpecial(ctx: BuildContext, s: SpecialDef, ground: Ground, interior: boolean, grid?: DungeonGrid | null): boolean {
  if (s.kind !== 'check' && s.kind !== 'cage' && s.kind !== 'bones') return false;
  const e: Env = { ...partEnv(ctx.mats), ctx };
  const [x, z] = s.pos;
  const y = ground(x, z) + (s.y ?? 0);
  const rot = s.rot ?? 0;
  const tag = interior ? 'furniture' : 'prop';
  ctx.colliders.push(...specialStaticColliders(s, y, tag));
  const g = handleGroup(ctx, s.id, x, y, z, rot);
  const rnd = rngFor(s.id);
  if (s.kind === 'cage') {
    cage(e, g, s.id, x, y, z, rot);
    return true;
  }
  if (s.kind === 'bones') {
    child(g, 'pile', (k) => {
      bonePile(k, e, rnd, 1.25);
      for (let i = 0; i < 3; i++) k.sphere(e.VC, 0.11, 0.1, 0.12, -0.5 + i * 0.45, 0.1, -0.45 + (i % 2) * 0.2, { color: '#cfc3a6' });
    });
    const cons = child(g, 'consecrated', (k) => {
      k.box(e.b2.runeCircle, 2.4, 0.002, 2.4, 0, 0.03, 0, { uv: 'keep', cast: false, recv: false });
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + 0.4;
        k.cylB(e.VC, 0.035, 0.12, Math.cos(a) * 0.95, 0, Math.sin(a) * 0.95, { seg: 6, color: '#efe6c8' });
        k.sphere(e.mats.glow('#ffd890', 2.4), 0.022, 0.04, 0.022, Math.cos(a) * 0.95, 0.15, Math.sin(a) * 0.95, {});
      }
    });
    cons.visible = false;
    ctx.lights.push({ pos: new THREE.Vector3(x, y + 0.8, z), color: 0xffd890, intensity: 1.0, distance: 6, kind: 'candle', flicker: true, handle: `${s.id}.consecrated` });
    ctx.handles[`${s.id}.consecrated`] = cons;
    return true;
  }
  switch (s.model) {
    case 'den':
      child(g, 'model', (k) => denMark(k, e, rnd, ground, x, z, y, rot));
      break;
    case 'tracks':
      child(g, 'model', (k) => farmTracks(k, e, rnd, ground, x, z, y, rot));
      break;
    case 'tracks_bare':
    case 'tracks_load':
    case 'tracks_boots':
      // Fußspuren am Mundloch (q_tracks): kleine nackte Füße, dieselben mit Last, genagelte Stiefel mit Stock
      child(g, 'model', (k) => footTracks(k, e, rnd, ground, x, z, y, rot, s.model === 'tracks_boots' ? 'boots' : s.model === 'tracks_load' ? 'load' : 'bare'));
      break;
    case 'cart_wreck':
      child(g, 'model', (k) => cartWreck(k, e, rnd, ground, x, z, y, rot));
      break;
    case 'beam':
      child(g, 'model', (k) => {
        // Seilsicherung an einem Holzpflock und Kreidezeichen – der Balken selbst kommt aus der Dungeon-Karte
        k.cylB(e.W, 0.07, 0.9, 0.7, 0, -0.2, { seg: 6, color: WOOD.dark });
        k.rod(e.VC, 0.7, 0.85, -0.2, 0.15, 0.12, 0.6, 0.015, { seg: 4, color: '#b89a68' });
        k.rod(e.VC, 0.15, 0.12, 0.6, -0.4, 0.1, 1.4, 0.015, { seg: 4, color: '#b89a68' });
        k.box(e.b2.unlit, 0.4, 0.004, 0.05, -0.6, 0.02, 0.0, { color: '#d8d4c8', ry: 0.6 });
        k.box(e.b2.unlit, 0.4, 0.004, 0.05, -0.6, 0.02, 0.0, { color: '#d8d4c8', ry: -0.6 });
      });
      break;
    case 'boulder': {
      child(g, 'before', (k) => {
        k.geo(rockGeo(5101, 1, 0.2), e.b2.rockVC, 0, 1.0, 0, 1.15, 1.05, 0.95, { color: '#7a746a', uvScale: 1.6 });
        k.geo(rockGeo(5103, 0, 0.3), e.b2.rockVC, 0.6, 0.35, 0.6, 0.45, 0.4, 0.4, { color: '#6e6a62' });
        rubbleCluster(k.at(0, 0, 0.9), e, rnd, 12, 0.7, '#7d776e', 0.22);
        rubbleCluster(k.at(0, 0, -0.9), e, rnd, 10, 0.7, '#7d776e', 0.22);
        // Kratzspuren der Goblins, die es versucht haben
        for (let i = 0; i < 3; i++) k.box(e.b2.unlit, 0.02, 0.3, 0.004, -0.3 + i * 0.1, 0.9, -0.92, { color: '#5a5650', rz: 0.3 });
      });
      const after = child(g, 'after', (k) => {
        for (const [lx, lz, sc, seed] of [[-0.85, 0.5, 0.42, 5111], [0.9, -0.3, 0.5, 5113], [0.8, 0.8, 0.35, 5115]] as const) {
          k.geo(rockGeo(seed, 1, 0.25), e.b2.rockVC, lx, sc * 0.6, lz, sc * 1.2, sc, sc, { color: '#7a746a' });
        }
        rubbleCluster(k, e, rnd, 18, 1.0, '#7d776e', 0.2);
      });
      after.visible = false;
      ctx.colliders.push(boxCol(x, z, 1.05, 0.75, rot, y - 0.5, y + 2.2, tag, s.id));
      break;
    }
    case 'loose_stones': {
      const ceiling = 3.6;
      const W = 2.3;
      const before = child(g, 'before', (k) => masonryWall(k, e, rnd, W, ceiling, false));
      before.visible = true;
      const after = child(g, 'after', (k) => masonryWall(k, e, rnd, W, ceiling, true));
      after.visible = false;
      ctx.colliders.push(boxCol(x, z, W / 2, 0.3, rot, y - 0.5, y + ceiling, 'wall', s.id));
      break;
    }
    case 'webs': {
      // Spinnennetz-Sperre quer über den Gang (Dungeon: von Wand zu Wand), 'after' = verkohlte Reste
      const H = 2.7;
      let wa: Vec2 = rotXZ(x, z, rot, -1.3, 0);
      let wb: Vec2 = rotXZ(x, z, rot, 1.3, 0);
      if (grid) {
        const sp = spanAcross(grid, x, z);
        const ins = 0.06;
        wa = sp.axis === 'x' ? [sp.a[0] + ins, sp.a[1]] : [sp.a[0], sp.a[1] + ins];
        wb = sp.axis === 'x' ? [sp.b[0] - ins, sp.b[1]] : [sp.b[0], sp.b[1] - ins];
      }
      const toLocal = (p: Vec2): Vec2 => {
        const dx = p[0] - x;
        const dz = p[1] - z;
        const c = Math.cos(rot);
        const sn = Math.sin(rot);
        return [dx * c - dz * sn, dx * sn + dz * c];
      };
      const la = toLocal(wa);
      const lb = toLocal(wb);
      child(g, 'before', (k) => webCurtain(k, e, rnd, la, lb, H));
      const after = child(g, 'after', (k) => webAshes(k, e, rnd, la, lb, H));
      after.visible = false;
      const len = Math.hypot(wb[0] - wa[0], wb[1] - wa[1]);
      const ang = Math.atan2(-(wb[1] - wa[1]) / len, (wb[0] - wa[0]) / len);
      ctx.colliders.push(boxCol((wa[0] + wb[0]) / 2, (wa[1] + wb[1]) / 2, len / 2, 0.3, ang, y - 0.5, y + H, tag, s.id, false));
      break;
    }
    case 'fox_snare': {
      // Hasenschlinge an einem Haselstecken; vorher sitzt die Füchsin Fyra geduckt daneben, nachher ist die Schlinge leer
      const snare = (k: Kit): void => {
        k.rod(e.W, 0.55, -0.05, 0.1, 0.5, 0.62, 0.06, 0.022, { seg: 5, color: '#6a5238' });
        k.rod(e.VC, 0.5, 0.6, 0.06, 0.22, 0.1, 0.02, 0.006, { seg: 3, color: '#b8a070' });
        k.part(GEO.torus(0.08, 4, 14), e.VC, 0.16, 0.06, 0.02, 0.11, 0.11, 0.11, { rx: Math.PI / 2, color: '#b8a070' });
      };
      child(g, 'model', snare);
      child(g, 'before', (k) => {
        const coat = '#c8632a', dark = '#2a1c14', white = '#f0e8dc';
        k.sphere(e.VC, 0.13, 0.11, 0.25, -0.12, 0.17, 0, { color: coat, w: 10, h: 8 });
        k.sphere(e.VC, 0.09, 0.085, 0.1, -0.1, 0.2, 0.2, { color: white, w: 8, h: 6 });
        k.sphere(e.VC, 0.1, 0.09, 0.1, -0.1, 0.3, 0.3, { color: coat, w: 10, h: 8 });
        k.cone(e.VC, 0.05, 0.14, -0.1, 0.27, 0.42, { rx: Math.PI / 2, color: coat, seg: 7 });
        k.sphere(e.VC, 0.016, 0.016, 0.016, -0.1, 0.275, 0.49, { color: dark, w: 6, h: 5 });
        for (const sx of [-1, 1]) {
          k.cone(e.VC, 0.038, 0.11, -0.1 + sx * 0.06, 0.41, 0.28, { color: coat, seg: 4, rz: -sx * 0.25 });
          k.sphere(e.VC, 0.012, 0.012, 0.012, -0.1 + sx * 0.045, 0.32, 0.385, { color: dark, w: 6, h: 5 });
          k.cyl(e.VC, 0.024, 0.16, -0.1 + sx * 0.07, 0.08, 0.16, { color: dark, seg: 6 });
        }
        k.sphere(e.VC, 0.08, 0.08, 0.2, -0.3, 0.12, -0.22, { color: coat, w: 8, h: 7, ry: 0.9 });
        k.sphere(e.VC, 0.055, 0.055, 0.08, -0.43, 0.12, -0.33, { color: white, w: 7, h: 6 });
      });
      child(g, 'after', () => {});
      break;
    }
    case 'air_shaft': {
      // Wetterschacht am Nordhang (q_shaft): Rahmen aus alten Kanthölzern im Farn; vorher mit bemoosten Bohlen
      // abgedeckt, nachher sind die Bohlen beiseitegelegt und das Loch liegt offen
      child(g, 'model', (k) => {
        for (const [bx, bz, bw, bd] of [[0, -0.62, 1.5, 0.16], [0, 0.62, 1.5, 0.16], [-0.67, 0, 0.16, 1.1], [0.67, 0, 0.16, 1.1]] as const) {
          k.boxB(e.W, bw, 0.16, bd, bx, 0.02, bz, { color: '#4a3a28' });
        }
        k.geo(rockGeo(8101, 0, 0.3), e.b2.rockVC, -0.95, 0.12, -0.5, 0.3, 0.22, 0.26, { color: '#6c6a62' });
        k.geo(rockGeo(8103, 0, 0.3), e.b2.rockVC, 0.9, 0.1, 0.62, 0.24, 0.18, 0.22, { color: '#74726a' });
        k.geo(rockGeo(8105, 0, 0.3), e.b2.rockVC, 0.25, 0.08, -0.95, 0.2, 0.14, 0.18, { color: '#66645c' });
        // Farnwedel rings um den Rahmen
        for (let i = 0; i < 9; i++) {
          const a = (i / 9) * Math.PI * 2 + rnd() * 0.4;
          const r = 1.05 + rnd() * 0.35;
          const fx = Math.cos(a) * r, fz = Math.sin(a) * r;
          k.rod(e.VC, fx, 0, fz, fx + Math.cos(a) * 0.32, 0.34 + rnd() * 0.12, fz + Math.sin(a) * 0.32, 0.03, { seg: 3, color: i % 2 ? '#3f6a34' : '#4c7a3a' });
          k.rod(e.VC, fx, 0, fz, fx - Math.sin(a) * 0.26, 0.26, fz + Math.cos(a) * 0.26, 0.025, { seg: 3, color: '#467238' });
        }
      });
      child(g, 'before', (k) => {
        for (let i = 0; i < 5; i++) {
          k.boxB(e.W, 0.24, 0.05, 1.34, -0.52 + i * 0.26, 0.18, (i % 2) * 0.05, { color: i % 2 ? '#5a4a34' : '#52442f', ry: (rnd() - 0.5) * 0.08 });
          k.boxB(e.VC, 0.2, 0.012, 0.5 + rnd() * 0.4, -0.52 + i * 0.26, 0.232, (rnd() - 0.5) * 0.5, { color: '#4a6a36' });
        }
      });
      const open = child(g, 'after', (k) => {
        k.boxB(e.b2.void, 1.16, 0.02, 1.06, 0, 0.1, 0, {});
        // Bohlen beiseitegelegt
        for (let i = 0; i < 3; i++) k.boxB(e.W, 0.24, 0.05, 1.34, 1.3 + i * 0.07, 0.04 + i * 0.05, -0.2 + i * 0.12, { color: '#5a4a34', ry: 0.25 + i * 0.12 });
        for (let i = 0; i < 2; i++) k.boxB(e.W, 0.24, 0.05, 1.34, -1.35, 0.04 + i * 0.05, 0.25 - i * 0.2, { color: '#52442f', ry: -0.4 + i * 0.2 });
      });
      open.visible = false;
      break;
    }
    case 'shaft_stake': {
      // Eichenpflock neben dem Wetterschacht; nachher führt Pelaios’ Knotenseil vom Pflock in das Loch (bei rot 0
      // liegt der Schacht 1,2 m westlich und 0,6 m nördlich)
      child(g, 'model', (k) => {
        k.cylB(e.W, 0.075, 0.62, 0, 0, 0, { seg: 7, color: '#5c4630', rz: 0.08 });
        k.cylB(e.W, 0.09, 0.05, 0, 0.6, 0, { seg: 7, color: '#6a5238' });
      });
      child(g, 'before', () => {});
      const rope = child(g, 'after', (k) => {
        const c = '#b89a68';
        for (let i = 0; i < 3; i++) k.part(GEO.torus(0.09, 4, 10), e.VC, 0, 0.3 + i * 0.045, 0, 1, 1, 1, { rx: Math.PI / 2, color: c });
        const pts: [number, number, number][] = [[0.02, 0.36, -0.03], [-0.35, 0.16, -0.2], [-0.7, 0.2, -0.38], [-0.82, -0.6, -0.42]];
        for (let i = 0; i + 1 < pts.length; i++) k.rod(e.VC, ...pts[i], ...pts[i + 1], 0.02, { seg: 5, color: c });
        k.sphere(e.VC, 0.036, 0.036, 0.036, -0.35, 0.16, -0.2, { color: c, w: 6, h: 5 });
        k.sphere(e.VC, 0.036, 0.036, 0.036, -0.7, 0.2, -0.38, { color: c, w: 6, h: 5 });
      });
      rope.visible = false;
      break;
    }
    case 'shaft_bottom': {
      // Fuß des Wetterschachts in der Vorkammer: Schuttkegel, altes Laub und ein fahler Lichtschein von oben;
      // nachher hängt das Knotenseil herab
      child(g, 'model', (k) => {
        rubbleCluster(k, e, rnd, 14, 0.75, '#77726a', 0.2);
        k.geo(rockGeo(8201, 0, 0.3), e.b2.rockVC, -0.35, 0.14, 0.2, 0.34, 0.24, 0.3, { color: '#716c64' });
        for (let i = 0; i < 7; i++) k.boxB(e.VC, 0.1, 0.006, 0.06, (rnd() - 0.5) * 1.1, 0.02 + i * 0.002, (rnd() - 0.5) * 1.1, { color: i % 2 ? '#7a5a2c' : '#5e6a34', ry: rnd() * 3 });
        // Schachtöffnung in der Decke und Lichtsäule
        k.boxB(e.b2.void, 0.9, 0.02, 0.9, 0, 3.17, 0, {});
        for (const [bx, bz, bw, bd] of [[0, -0.5, 1.1, 0.12], [0, 0.5, 1.1, 0.12], [-0.5, 0, 0.12, 0.9], [0.5, 0, 0.12, 0.9]] as const) {
          k.boxB(e.W, bw, 0.12, bd, bx, 3.06, bz, { color: '#3e3022' });
        }
        k.geo(lightColumn(0.34, 0.6, 3.12, 0.02), e.b2.shaft, 0, 0, 0, 1, 1, 1, { uv: 'keep', cast: false, recv: false });
      });
      child(g, 'before', () => {});
      const rope = child(g, 'after', (k) => {
        const c = '#b89a68';
        k.rod(e.VC, 0.12, 3.15, 0.1, 0.1, 0.25, 0.08, 0.022, { seg: 5, color: c });
        for (let i = 0; i < 5; i++) k.sphere(e.VC, 0.04, 0.04, 0.04, 0.12 - i * 0.004, 2.7 - i * 0.55, 0.1 - i * 0.004, { color: c, w: 6, h: 5 });
        k.part(GEO.torus(0.14, 4, 10), e.VC, 0.1, 0.06, 0.08, 1, 1, 1, { rx: Math.PI / 2, color: c });
      });
      rope.visible = false;
      ctx.lights.push({ pos: new THREE.Vector3(x, y + 1.3, z), color: 0xcfdcee, intensity: 1.5, distance: 6.5, kind: 'magic', flicker: false, handle: `${s.id}.light` });
      break;
    }
    case 'tally_wall':
      // Schichtkerben der Sippe Silberader (q_year): behauene Steinplatte an der Mauer, zwölf Reihen Kerben, unter
      // jeder Reihe ein kleines Zeichen, darunter eine Zeile Runen (lokal +z = Wand)
      child(g, 'model', (k0) => {
        // die Platte sitzt 0,28 m hinter dem Interaktionspunkt an der Wand
        const k = k0.at(0, 0, 0.28);
        k.boxB(e.b2.ashlarVC, 1.9, 1.5, 0.14, 0, 0.55, 0.08, { color: '#8a8478' });
        k.boxB(e.b2.ashlarVC, 2.06, 0.1, 0.2, 0, 0.47, 0.06, { color: '#7a7468' });
        for (let r = 0; r < 12; r++) {
          const yy = 1.93 - r * 0.095;
          const depth = r === 11 ? 0.5 : 1;
          for (let i = 0; i < 30; i++) {
            k.box(e.b2.unlit, 0.012, 0.055 * (r === 11 ? 1 - i * 0.02 : 1), 0.004, -0.82 + i * 0.05, yy, -0.002, { color: r === 11 ? '#5a564e' : '#3a3630', rz: (rnd() - 0.5) * 0.25 * depth });
          }
          // das Zeichen unter jeder Reihe: ein kleiner Hocker
          k.box(e.b2.unlit, 0.05, 0.008, 0.004, 0.78, yy - 0.012, -0.002, { color: '#3a3630' });
          k.box(e.b2.unlit, 0.008, 0.03, 0.004, 0.76, yy - 0.03, -0.002, { color: '#3a3630' });
          k.box(e.b2.unlit, 0.008, 0.03, 0.004, 0.8, yy - 0.03, -0.002, { color: '#3a3630' });
        }
        // Runenzeile
        for (let i = 0; i < 22; i++) {
          const rx0 = -0.8 + i * 0.075;
          k.box(e.b2.unlit, 0.01, 0.07, 0.004, rx0, 0.72, -0.002, { color: '#2e2a26' });
          k.box(e.b2.unlit, 0.01, 0.045, 0.004, rx0 + 0.018, 0.73 + (i % 3) * 0.008, -0.002, { color: '#2e2a26', rz: i % 2 ? 0.7 : -0.7 });
        }
      });
      break;
    case 'salt_wagon':
      // Salzwagen: Kasten auf vier Rädern, Plane über Säcken, Deichsel nach vorn (−z)
      child(g, 'model', (k) => {
        k.boxB(e.W, 1.5, 0.16, 2.9, 0, 0.62, 0, { color: WOOD.dark });
        k.boxB(e.W, 0.08, 0.5, 2.9, -0.75, 0.74, 0, { color: '#6a4a2c' });
        k.boxB(e.W, 0.08, 0.5, 2.9, 0.75, 0.74, 0, { color: '#6a4a2c' });
        k.boxB(e.W, 1.5, 0.5, 0.08, 0, 0.74, 1.45, { color: '#6a4a2c' });
        k.boxB(e.W, 1.5, 0.5, 0.08, 0, 0.74, -1.45, { color: '#6a4a2c' });
        // Ladung unter der Plane
        k.sphere(e.W, 0.62, 0.42, 0.75, 0, 1.2, -0.55, { color: '#cfc6b2' });
        k.sphere(e.W, 0.6, 0.4, 0.7, 0, 1.18, 0.6, { color: '#c8bfaa' });
        // Räder (Scheiben quer zur Fahrtrichtung) und Achsen
        for (const z of [-0.95, 0.95]) {
          k.rod(e.W, -0.98, 0.5, z, 0.98, 0.5, z, 0.09, { seg: 6, color: '#3a2a1a' });
          for (const sx of [-1, 1]) k.rod(e.W, sx * 0.82, 0.46, z, sx * 0.94, 0.46, z, 0.86, { seg: 14, color: '#4a3622' });
        }
        // Deichsel
        k.rod(e.W, -0.28, 0.62, -1.45, -0.2, 0.42, -3.1, 0.07, { seg: 5, color: WOOD.dark });
        k.rod(e.W, 0.28, 0.62, -1.45, 0.2, 0.42, -3.1, 0.07, { seg: 5, color: WOOD.dark });
      });
      break;
    case 'stone_circle':
      // Steinkreis: acht stehende Steine im Kreis (Radius 4,6 m), niedriger Mittelstein mit der Inschrift
      child(g, 'model', (k) => {
        k.geo(rockGeo(7300, 1, 0.22), e.b2.rockVC, 0, 0.5, 0, 0.75, 0.62, 0.6, { color: '#7d776c', uvScale: 1.4 });
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2 + 0.2;
          const hgt = 1.0 + ((i * 37) % 5) * 0.09;
          // tief gegründet: der Kreis steht am Hang, kein Stein soll über dem Boden schweben
          const tone = i % 3 === 0 ? '#8c867b' : '#9a948a', sy = hgt * 1.05 + 0.55;
          k.geo(mossy(menhirGeo(7301 + (i % 4)), tone, 0.46, sy, 0.3), e.b2.rockVC, Math.cos(a) * 4.6, hgt - 0.55, Math.sin(a) * 4.6, 0.46, sy, 0.3, { color: tone, keepColors: true, ry: Math.PI / 2 - a, uvScale: 1.5 });
        }
      });
      break;
    case 'charcoal_kiln':
      // Kohlenmeiler: mit Erde gedeckter Holzstoß, Scheite am Fuß, Zündschacht und ein Stapel Buchenholz daneben
      child(g, 'model', (k) => {
        // Kuppel aus vier Ringen: unten Grassoden, darüber dunkle Erde, oben die Abzugsöffnung
        k.cylB(e.W, 1.5, 0.4, 0, 0, 0, { seg: 16, color: '#4d5636', top: 0.95 });
        k.cylB(e.W, 1.42, 0.5, 0, 0.4, 0, { seg: 16, color: '#4a4032', top: 0.79 });
        k.cylB(e.W, 1.12, 0.42, 0, 0.9, 0, { seg: 16, color: '#3f372c', top: 0.55 });
        k.cylB(e.W, 0.62, 0.2, 0, 1.32, 0, { seg: 12, color: '#332d25', top: 0.39 });
        k.cylB(e.W, 0.24, 0.12, 0, 1.52, 0, { seg: 8, color: '#1e1a17', top: 0.85 });
        k.cylB(e.W, 0.2, 0.34, 1.3, 0.05, 0.25, { seg: 8, color: '#1e1a17' });
        for (let i = 0; i < 5; i++) k.rod(e.W, 2.1, 0.12 + (i % 2) * 0.2, -0.9 + i * 0.22 - (i % 2) * 0.1, 2.1, 0.12 + (i % 2) * 0.2, 0.9 - i * 0.05, 0.1, { seg: 6, color: WOOD.dark });
      });
      break;
    case 'fishing_spot':
      // Angelstelle: Astgabel als Rutenhalter, Eimer und ein flacher Sitzstein am Ufer
      child(g, 'model', (k) => {
        k.cylB(e.W, 0.03, 0.62, 0.32, 0, 0.1, { seg: 6, color: WOOD.dark });
        k.rod(e.W, 0.32, 0.6, 0.1, 0.4, 0.78, 0.02, 0.018, { seg: 5, color: WOOD.dark });
        k.rod(e.W, 0.32, 0.6, 0.1, 0.24, 0.78, 0.18, 0.018, { seg: 5, color: WOOD.dark });
        k.cylB(e.W, 0.15, 0.26, -0.38, 0, 0.3, { seg: 10, color: '#7a5a3a', top: 0.17 });
        k.geo(rockGeo(6201, 0, 0.25), e.b2.rockVC, -0.1, 0.1, -0.35, 0.42, 0.14, 0.34, { color: '#857f74' });
      });
      break;
    case 'star_heart': {
      // Sternenherz (Hauptgeschichte): Kristallstufe in einer Silberader – 'before' glüht blau (mit Licht),
      // 'after' ruht matt. Felssockel bleibt in beiden Zuständen gleich.
      const crystals: [number, number, number, number, number, number][] = [
        [0, 0.95, 0, 0.16, 0.62, 0.16], [-0.26, 0.72, 0.1, 0.11, 0.4, 0.11], [0.24, 0.78, -0.06, 0.12, 0.46, 0.12],
        [0.08, 0.62, 0.26, 0.08, 0.3, 0.08], [-0.12, 0.6, -0.24, 0.09, 0.32, 0.09], [0.36, 0.52, 0.2, 0.06, 0.22, 0.06],
      ];
      const base = (k: Kit) => {
        k.geo(rockGeo(7301, 1, 0.3), e.b2.rockVC, 0, 0.3, 0, 0.72, 0.42, 0.62, { color: '#6e7480', uvScale: 1.4 });
        k.geo(rockGeo(7303, 0, 0.3), e.b2.rockVC, 0.5, 0.16, 0.34, 0.26, 0.2, 0.24, { color: '#7c828c' });
        k.geo(rockGeo(7305, 0, 0.3), e.b2.rockVC, -0.48, 0.14, -0.3, 0.22, 0.18, 0.2, { color: '#666c76' });
      };
      const shards = (k: Kit, mat: THREE.Material) => {
        crystals.forEach(([cx, cy, cz, sx, sy, sz], i) => k.geo(GEO.ico(0), mat, cx, cy, cz, sx, sy, sz, { rz: (i % 2 ? 0.22 : -0.18) * (1 + i * 0.2), rx: i % 3 ? 0.12 : -0.1, cast: false }));
      };
      const before = child(g, 'before', (k) => {
        base(k);
        shards(k, e.mats.glow('#7ab8ff', 3.4));
        k.box(e.b2.runeCircle, 2.2, 0.002, 2.2, 0, 0.025, 0, { uv: 'keep', cast: false, recv: false });
      });
      const after = child(g, 'after', (k) => {
        base(k);
        shards(k, e.mats.glow('#aeb9c8', 0.25));
      });
      after.visible = false;
      ctx.handles[`${s.id}.glow`] = before;
      ctx.lights.push({ pos: new THREE.Vector3(x, y + 1.1, z), color: 0x7ab8ff, intensity: 1.8, distance: 9, kind: 'magic', flicker: true, handle: `${s.id}.glow` });
      break;
    }
    default:
      break;
  }
  return true;
}

/** Punkt auf der Netzfläche: t 0…1 von a nach b, Höhe h, leichte Wölbung quer zur Fläche */
function curtainPoint(a: Vec2, b: Vec2, t: number, h: number, H: number, bulge: number): THREE.Vector3 {
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  const len = Math.hypot(dx, dz) || 1;
  const nx = -dz / len;
  const nz = dx / len;
  const off = Math.sin(Math.PI * t) * Math.sin((Math.PI * h) / H) * bulge;
  return new THREE.Vector3(a[0] + dx * t + nx * off, h, a[1] + dz * t + nz * off);
}

function webCurtain(k: Kit, e: Env, rnd: () => number, a: Vec2, b: Vec2, H: number): void {
  const P = (t: number, h: number, bulge = 0.18) => curtainPoint(a, b, t, h, H, bulge);
  const j = () => (rnd() - 0.5) * 0.25;
  const top = H + 0.3;
  // Radnetz: vier Viertel um einen Mittelpunkt (Netzmitte der Textur liegt im ersten Punkt), Ecken unregelmäßig an Fels und Decke
  const M = P(0.48 + j() * 0.3, H * 0.55 + j(), 0.22);
  const TL = P(0.03, top - 0.25 + j(), 0.05);
  const TR = P(0.97, top + j() * 0.5, 0.05);
  const BR = P(1, 0.25 + rnd() * 0.3, 0.05);
  const BL = P(0, 0.45 + rnd() * 0.3, 0.05);
  webTriangle(k, e, M, TL, TR);
  webTriangle(k, e, M, TR, BR);
  webTriangle(k, e, M, BR, BL);
  webTriangle(k, e, M, BL, TL);
  // Eck-Netze in den Winkeln zwischen Wand und Decke bzw. Boden
  webTriangle(k, e, P(0, top - 0.1, 0.1), P(0.55 + j(), top, 0.1), P(0, 1.3 + j(), 0.1));
  webTriangle(k, e, P(1, 0.05, 0.12), P(1, 1.2 + j(), 0.12), P(0.5 + j(), 0.05, 0.12));
  webTriangle(k, e, P(0, 0.05, 0.3), P(0.45 + j(), 0.05, 0.3), P(0, 0.9 + j(), 0.3));
  // dicke Haltefäden von Wänden und Decke zur Netzmitte
  for (let i = 0; i < 8; i++) {
    const side = i % 2;
    const q = P(side, 0.2 + rnd() * (H - 0.3), 0);
    k.rod(e.b2.fabricVC, q.x, q.y, q.z, M.x + (rnd() - 0.5) * 0.3, M.y + (rnd() - 0.5) * 0.4, M.z, 0.007, { seg: 3, color: '#e4e0d4' });
  }
  for (let i = 0; i < 3; i++) {
    const q = P(0.2 + i * 0.3 + j() * 0.3, top, 0);
    k.rod(e.b2.fabricVC, q.x, q.y, q.z, M.x, M.y, M.z, 0.006, { seg: 3, color: '#e4e0d4' });
  }
  // eingesponnene Beute im Netz
  const c1 = P(0.72, 0, 0.25);
  webCocoon(k.at(c1.x, 0.35, c1.z), e, rnd, true);
  const c2 = P(0.25, 0, 0.1);
  webCocoon(k.at(c2.x, 0, c2.z), e, rnd, false);
}

function webAshes(k: Kit, e: Env, rnd: () => number, a: Vec2, b: Vec2, H: number): void {
  const P = (t: number, h: number) => curtainPoint(a, b, t, h, H, 0);
  // verkohlte Fadenreste an Decke und Wänden
  for (let i = 0; i < 10; i++) {
    const t = rnd();
    const q = P(t, H);
    k.rod(e.VC, q.x, q.y, q.z, q.x + (rnd() - 0.5) * 0.2, q.y - 0.25 - rnd() * 0.5, q.z + (rnd() - 0.5) * 0.2, 0.01, { seg: 3, color: '#2c2824' });
  }
  for (const side of [0, 1]) {
    for (let i = 0; i < 3; i++) {
      const q = P(side, 0.4 + rnd() * (H - 0.6));
      const r = P(side ? 0.88 : 0.12, q.y - 0.3);
      k.rod(e.VC, q.x, q.y, q.z, r.x, r.y, r.z, 0.01, { seg: 3, color: '#3a3430' });
    }
  }
  // Ruß und Asche am Boden
  for (let i = 0; i < 4; i++) {
    const q = P(0.15 + i * 0.23 + (rnd() - 0.5) * 0.1, 0);
    k.cylB(e.VC, 0.35 + rnd() * 0.25, 0.012, q.x + (rnd() - 0.5) * 0.4, 0.004, q.z + (rnd() - 0.5) * 0.4, { seg: 9, color: i % 2 ? '#26221e' : '#3a3530', cast: false });
  }
  for (let i = 0; i < 5; i++) {
    const q = P(rnd(), 0);
    k.sphere(e.VC, 0.08 + rnd() * 0.06, 0.05, 0.07, q.x + (rnd() - 0.5) * 0.5, 0.03, q.z + (rnd() - 0.5) * 0.5, { color: '#2a2622' });
  }
}

// ───────────────────────────── Modelle der Proben ─────────────────────────────

/** Reviermarke am Wolfspfad: zerkratzter Baumstumpf, Fellbüschel, abgenagte Knochen, Pfotenspuren */
function denMark(k: Kit, e: Env, rnd: () => number, ground: Ground, x: number, z: number, y: number, rot: number): void {
  const sk = k.at(0.9, ground(...rotXZ(x, z, rot, 0.9, -0.3)) - y - 0.05, -0.3, 0.4);
  sk.geo(GEO.lathe('denStump', [[0.5, 0], [0.42, 0.12], [0.36, 0.35], [0.34, 0.75], [0.3, 0.8], [0, 0.82]], 10), e.W, 0, 0, 0, 1, 1, 1, { color: '#6a5440' });
  sk.cylB(e.W, 0.29, 0.02, 0, 0.8, 0, { seg: 10, color: '#a88a62' });
  for (let i = 0; i < 4; i++) sk.box(e.b2.unlit, 0.015, 0.35, 0.004, -0.1 + i * 0.06, 0.3, 0.355, { color: '#d8c8a8', rz: 0.15 });
  for (let i = 0; i < 4; i++) sk.sphere(e.b2.fabricVC, 0.06, 0.03, 0.05, (rnd() - 0.5) * 0.6, 0.82, (rnd() - 0.5) * 0.4, { color: '#8a847a' });
  bonesScatter(k.at(-0.2, ground(x, z) - y, 0.4), e, rnd, 6, 0.45, false);
  for (let i = 0; i < 6; i++) {
    const lx = -0.6 + i * 0.32;
    const lz = 0.6 - i * 0.55;
    const [wx, wz] = rotXZ(x, z, rot, lx, lz);
    pawPrint(k, e, lx, ground(wx, wz) - y, lz, 0.2 + (rnd() - 0.5) * 0.4, 1.15);
  }
}

/** Spuren an der Weide: Pfotenfährte (14 m nach lokal −Z), Wollfetzen, dunkle Flecken */
/**
 * Fußspuren von Zweibeinern entlang der lokalen −z-Achse. `bare`: kleine nackte Füße, viele übereinander; `load`:
 * dieselben mit kurzem Schritt und tiefer Ferse; `boots`: genagelte Stiefel, rechts ein Stockloch bei jedem zweiten
 * Schritt – am Ende stehen zwei Abdrücke nebeneinander, einer dreht zurück.
 */
function footTracks(k: Kit, e: Env, rnd: () => number, ground: Ground, x: number, z: number, y: number, rot: number, kind: 'bare' | 'load' | 'boots'): void {
  // deutlich dunkler als Weg und festgetretener Boden – feuchte Trittsiegel, die man auch aus dem Stand erkennt
  const c = '#1c1510';
  const flat = { rx: -Math.PI / 2, color: c, cast: false } as const;
  // Jeder Abdruck liegt in der Neigung des Bodens (sonst versinkt am Hang die bergseitige Hälfte)
  const at = (lx: number, lz: number, yaw: number, sc = 1): Kit => {
    const h = (dx: number, dz: number): number => {
      const [wx, wz] = rotXZ(x, z, rot, lx + dx, lz + dz);
      return ground(wx, wz);
    };
    // Neigung im eigenen Rahmen des Abdrucks (Kit dreht in der Reihenfolge Y, X, Z): Gefälle nach vorn und zur Seite
    const d = 0.14;
    const cs = Math.cos(yaw), sn = Math.sin(yaw);
    const fwd = (h(sn * d, cs * d) - h(-sn * d, -cs * d)) / (2 * d);
    const side = (h(cs * d, -sn * d) - h(-cs * d, sn * d)) / (2 * d);
    // 7 cm über dem Gelände: Wege und festgetretener Boden liegen als eigene Bänder 3,5 cm darüber
    return k.at(lx, h(0, 0) - y + 0.07, lz, yaw, sc, -Math.atan(fwd), Math.atan(side));
  };
  const bare = (lx: number, lz: number, yaw: number, heel: boolean): void => {
    const kk = at(lx, lz, yaw, 1.15); // Kreisscheibe mit Radius 1: ergibt einen Fuß von gut 15 cm
    kk.part(GEO.circle(8), e.VC, 0, 0, 0.02, 0.03, 0.045, 1, flat);
    kk.part(GEO.circle(8), e.VC, 0, heel ? 0.002 : 0, -0.05, heel ? 0.03 : 0.022, heel ? 0.03 : 0.024, 1, { ...flat, color: heel ? '#0e0a07' : c });
    for (let i = 0; i < 4; i++) kk.part(GEO.circle(5), e.VC, -0.027 + i * 0.018, 0.001, 0.078 - Math.abs(i - 1) * 0.006, 0.008, 0.01, 1, flat);
  };
  // Stiefel aus kleinen Stücken, jedes für sich auf den Boden gelegt – so versinkt am Hang nichts
  const boot = (lx: number, lz: number, yaw: number): void => {
    const fx = Math.sin(yaw), fz = Math.cos(yaw);
    const piece = (o: number, w: number, l: number, col: string): void => {
      at(lx + fx * o, lz + fz * o, yaw).part(GEO.circle(10), e.VC, 0, 0, 0, w, l, 1, { ...flat, color: col });
    };
    piece(0.13, 0.05, 0.055, c);
    piece(0.07, 0.058, 0.06, c);
    piece(0.015, 0.052, 0.055, c);
    piece(-0.085, 0.046, 0.044, '#0e0a07');
  };
  if (kind === 'boots') {
    let i = 0;
    for (let t = 6.2; t > 0.5; t -= 0.62, i++) {
      const side = i % 2 ? 1 : -1;
      const lx = side * 0.11 + Math.sin(t * 0.5) * 0.12;
      boot(lx, t, Math.PI + (rnd() - 0.5) * 0.12);
      // Stockloch rechts (in Gehrichtung), bei jedem zweiten Schritt
      if (i % 2 === 0) at(-0.42 + Math.sin(t * 0.5) * 0.12, t - 0.2, 0).part(GEO.circle(7), e.VC, 0, 0.001, 0, 0.028, 0.028, 1, { ...flat, color: '#0a0705' });
    }
    // angehalten: zwei Abdrücke nebeneinander, Spitzen zum Tor (−z) – und einer, der zurückdreht
    boot(-0.12, 0.05, Math.PI);
    boot(0.12, 0.02, Math.PI);
    boot(0.2, 0.32, Math.PI - 2.2);
    at(-0.45, -0.05, 0).part(GEO.circle(7), e.VC, 0, 0.001, 0, 0.035, 0.035, 1, { ...flat, color: '#0a0705' });
    return;
  }
  const step = kind === 'load' ? 0.3 : 0.42;
  const lanes = kind === 'load' ? [0] : [-0.16, 0.14, 0.02];
  for (const lane of lanes) {
    let i = 0;
    for (let t = 3.2; t > -3.2; t -= step * (0.9 + rnd() * 0.2), i++) {
      const side = i % 2 ? 1 : -1;
      bare(lane + side * 0.07 + (rnd() - 0.5) * 0.05, t, Math.PI + (rnd() - 0.5) * 0.25, kind === 'load');
    }
  }
}

function farmTracks(k: Kit, e: Env, rnd: () => number, ground: Ground, x: number, z: number, y: number, rot: number): void {
  for (let t = 0.3; t < 14; t += 0.44) {
    const side = Math.round(t / 0.44) % 2 ? 1 : -1;
    for (const off of [0, 0.9]) {
      const lx = side * 0.14 + off + Math.sin(t * 0.4) * 0.3 + (rnd() - 0.5) * 0.1;
      const lz = -t + (rnd() - 0.5) * 0.1;
      const [wx, wz] = rotXZ(x, z, rot, lx, lz);
      pawPrint(k, e, lx, ground(wx, wz) - y, lz, Math.PI + (rnd() - 0.5) * 0.3, off ? 1.4 : 1.05);
    }
  }
  for (let i = 0; i < 6; i++) {
    const lx = (rnd() - 0.5) * 1.4;
    const lz = (rnd() - 0.5) * 1.4;
    const [wx, wz] = rotXZ(x, z, rot, lx, lz);
    k.sphere(e.b2.fabricVC, 0.08 + rnd() * 0.06, 0.04, 0.07, lx, ground(wx, wz) - y + 0.03, lz, { color: '#ece6d8' });
  }
  for (let i = 0; i < 4; i++) {
    const lx = (rnd() - 0.5) * 1.2;
    const lz = (rnd() - 0.5) * 1.2;
    const [wx, wz] = rotXZ(x, z, rot, lx, lz);
    k.part(GEO.circle(8), e.VC, lx, ground(wx, wz) - y + 0.03, lz, 0.12 + rnd() * 0.1, 0.08, 1, { rx: -Math.PI / 2, color: '#4a1e14', cast: false });
  }
}

/** Überfallener Karren: auf der Seite liegend, zerschlagene Kisten, verstreute Säcke, Goblinpfeile */
function cartWreck(k: Kit, e: Env, rnd: () => number, ground: Ground, x: number, z: number, y: number, rot: number): void {
  const gy = (lx: number, lz: number) => {
    const [wx, wz] = rotXZ(x, z, rot, lx, lz);
    return ground(wx, wz) - y;
  };
  // Wagenkasten auf der Seite (lange Achse lokal Z)
  const ck = k.at(0, gy(0, 0) + 0.68, 0, 0, 1, 0, Math.PI / 2 - 0.08);
  ck.boxB(e.W, 1.25, 0.06, 1.95, 0, 0.0, 0, { color: WOOD.mid });
  for (const sx of [-1, 1]) ck.boxB(e.W, 0.05, 0.4, 1.95, sx * 0.62, 0.06, 0, { color: shade('#8a6440', 0.9) });
  ck.boxB(e.W, 1.25, 0.4, 0.05, 0, 0.06, -0.95, { color: '#8a6440' });
  ck.rod(e.W, -0.3, -0.05, 0.9, -0.2, -0.3, 2.3, 0.07, { color: WOOD.dark });
  for (const zz of [-0.55, 0.55]) {
    ck.cyl(e.W, 0.48, 0.08, 0.7, -0.3, zz, { rz: Math.PI / 2, seg: 14, color: WOOD.dark });
    ck.cyl(e.b2.metal, 0.5, 0.03, 0.74, -0.3, zz, { rz: Math.PI / 2, seg: 14, open: true, color: '#4a4846' });
  }
  // abgebrochenes Rad, zerschlagene Kisten, Säcke, Ware
  const wk = k.at(1.5, gy(1.5, -1.2) + 0.05, -1.2, 0.5, 1, Math.PI / 2);
  wk.part(GEO.torus(0.09, 5, 18), e.W, 0, 0, 0, 0.48, 0.48, 0.75, { color: WOOD.dark });
  for (let i = 0; i < 5; i++) wk.rod(e.W, 0, 0, 0, Math.cos(i * 1.2) * 0.42, Math.sin(i * 1.2) * 0.42, 0, 0.035, { color: WOOD.mid });
  for (const [lx, lz, r] of [[-1.3, 0.9, 0.3], [1.4, 1.3, -0.6], [-1.6, -0.7, 1.1]] as const) {
    const bk = k.at(lx, gy(lx, lz), lz, r);
    bk.boxB(e.W, 0.6, 0.35, 0.6, 0, 0, 0, { color: '#b08a5a', rz: 0.2 });
    for (let i = 0; i < 3; i++) bk.boxB(e.W, 0.55, 0.04, 0.1, (rnd() - 0.5) * 0.8, 0.02, 0.5 + i * 0.12, { color: '#9a7a4e', ry: rnd() * 2 });
  }
  for (const [lx, lz] of [[-0.9, 1.6], [0.4, -1.5], [1.0, 1.9]] as const) {
    k.geo(GEO.lathe('wreckSack', [[0, 0], [0.24, 0.02], [0.28, 0.12], [0.22, 0.24], [0, 0.26]], 9), e.b2.fabricVC, lx, gy(lx, lz), lz, 1, 0.7, 1.3, { color: '#c8b08a', ry: rnd() * 3 });
    k.part(GEO.hemi(8, 3), e.b2.strawVC, lx + 0.35, gy(lx + 0.35, lz + 0.2) + 0.005, lz + 0.2, 0.35, 0.03, 0.25, { color: '#d8c890' });
  }
  // schwarz gefiederte Pfeile im Holz und im Boden
  for (let i = 0; i < 6; i++) {
    const lx = (rnd() - 0.5) * 1.6;
    const lz = (rnd() - 0.5) * 2.6;
    const ak = k.at(lx, gy(lx, lz) + (i < 3 ? 0.6 + rnd() * 0.5 : 0.05), lz, rnd() * 6, 1, 0.4 + rnd() * 0.4);
    ak.cylB(e.W, 0.008, 0.55, 0, 0, 0, { seg: 4, color: '#5a4430' });
    for (const s of [-1, 1]) ak.box(e.VC, 0.004, 0.1, 0.035, s * 0.012, 0.5, 0, { color: '#1a1614' });
  }
  // kleine nackte Fußspuren nach Norden
  for (let t = 1.6; t < 7; t += 0.5) {
    const side = Math.round(t / 0.5) % 2 ? 1 : -1;
    const lx = 0.4 + side * 0.1 + t * 0.15;
    const lz = -t;
    const fk = k.at(lx, gy(lx, lz) + 0.022, lz, Math.PI + 0.15);
    fk.part(GEO.circle(8), e.VC, 0, 0, 0, 0.045, 0.09, 1, { rx: -Math.PI / 2, color: '#3e3226', cast: false });
  }
}

/** Zwergenmauer mit lockeren Steinen; open = geöffneter Durchgang (Steintür nach innen geschwenkt) */
/**
 * Lichtsäule aus drei gekreuzten Flächen (für die Lichtbahn-Textur: u = 0 oben hell → u = 1 unten dunkel, v quer mit
 * weichen Rändern), oben schmal, unten breit.
 */
function lightColumn(rTop: number, rBottom: number, yTop: number, yBottom: number): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const nor: number[] = [];
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI;
    const cx = Math.cos(a), cz = Math.sin(a);
    const t0 = [-cx * rTop, yTop, -cz * rTop], t1 = [cx * rTop, yTop, cz * rTop];
    const b0 = [-cx * rBottom, yBottom, -cz * rBottom], b1 = [cx * rBottom, yBottom, cz * rBottom];
    pos.push(...t0, ...b0, ...b1, ...t0, ...b1, ...t1);
    uv.push(0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1);
    for (let n = 0; n < 6; n++) nor.push(-cz, 0, cx);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return g;
}

function masonryWall(k: Kit, e: Env, rnd: () => number, W: number, H: number, open: boolean): void {
  const S = e.b2.ashlarVC;
  const rows = 9;
  const bh = H / rows;
  const doorW = 1.4;
  const doorH = 2.2;
  for (let r = 0; r < rows; r++) {
    const y = r * bh;
    let xx = -W / 2 - (r % 2) * 0.3;
    while (xx < W / 2) {
      const bw = 0.45 + rnd() * 0.25;
      const x0 = Math.max(-W / 2, xx);
      const x1 = Math.min(W / 2, xx + bw);
      xx += bw;
      if (x1 - x0 < 0.05) continue;
      const cx = (x0 + x1) / 2;
      if (open && Math.abs(cx) < doorW / 2 && y < doorH) continue;
      const loose = !open && r >= 2 && r <= 4 && Math.abs(cx - 0.25) < 0.4 && rnd() < 0.7;
      k.boxB(S, x1 - x0 - 0.02, bh - 0.02, 0.5, cx, y, loose ? 0.06 : 0, { color: shade(loose ? '#c2b8a4' : '#aaa292', 0.9 + rnd() * 0.15) });
    }
  }
  if (open) {
    // nach innen geschwenkte Steintür und herausgefallene Steine
    const dk = k.at(-doorW / 2, 0, -0.25, -1.3);
    dk.boxB(S, doorW, doorH, 0.4, doorW / 2, 0, -0.2, { color: '#a49c8c' });
    for (let i = 0; i < 6; i++) k.geo(rockGeo(5200 + i, 0, 0.3), S, (rnd() - 0.5) * 1.4, 0.08, 0.5 + rnd() * 0.6, 0.18, 0.12, 0.14, { color: '#aaa292' });
  } else {
    // Spuren: Kratzer am Boden vor dem lockeren Stein
    for (let i = 0; i < 3; i++) k.box(e.b2.unlit, 0.3, 0.004, 0.02, 0.25, 0.012, 0.5 + i * 0.08, { color: '#7a7466' });
  }
}

// ───────────────────────────── Käfig ─────────────────────────────

function cage(e: Env, g: THREE.Group, id: string, x: number, y: number, z: number, rot: number): void {
  const h = CAGE_HALF;
  const H = 2.15;
  const M = e.b2.metal;
  const iron = '#3a3634';
  child(g, 'frame', (k) => {
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) k.boxB(M, 0.08, H, 0.08, sx * h, 0, sz * h, { color: iron });
    for (const y0 of [0.05, H - 0.06]) {
      k.boxB(M, 2 * h, 0.06, 0.06, 0, y0, -h, { color: iron });
      k.boxB(M, 0.06, 0.06, 2 * h, -h, y0, 0, { color: iron });
      k.boxB(M, 0.06, 0.06, 2 * h, h, y0, 0, { color: iron });
      k.boxB(M, 2 * h, 0.06, 0.06, 0, y0, h, { color: iron });
    }
    const n = 9;
    for (let i = 1; i < n; i++) {
      const t = -h + (2 * h * i) / n;
      k.cylB(M, 0.018, H, t, 0, -h, { seg: 5, color: iron });
      k.cylB(M, 0.018, H, -h, 0, t, { seg: 5, color: iron });
      k.cylB(M, 0.018, H, h, 0, t, { seg: 5, color: iron });
      k.cyl(M, 0.016, 2 * h, t, H - 0.03, 0, { rx: Math.PI / 2, seg: 4, color: iron });
    }
    // Stroh, Sitzkiste, Wassernapf
    k.part(GEO.hemi(10, 3), e.b2.strawVC, 0, 0, 0, h * 0.95, 0.07, h * 0.95, { color: '#b8a070', uvScale: 1.2 });
    k.boxB(e.W, 0.5, 0.4, 0.42, 0, 0, -0.1, { color: '#8a6a44' });
    k.cylB(e.W, 0.12, 0.08, 0.5, 0.05, 0.5, { seg: 10, color: '#6a4a30' });
  });
  // Tür an lokal +Z: Scharnier bei x = −h, Kind 'door' (Drehpunkt), Vorhängeschloss 'lock'
  const door = new THREE.Group();
  door.name = 'door';
  door.position.set(-h, 0, h);
  g.add(door);
  child(door, 'leaf', (k) => {
    const w = 2 * h - 0.08;
    k.boxB(M, w, 0.06, 0.06, w / 2 + 0.04, 0.12, 0, { color: iron });
    k.boxB(M, w, 0.06, 0.06, w / 2 + 0.04, H - 0.2, 0, { color: iron });
    for (let i = 0; i < 7; i++) k.cylB(M, 0.018, H - 0.3, 0.12 + (i * (w - 0.12)) / 6, 0.12, 0, { seg: 5, color: iron });
  });
  child(door, 'lock', (k) => {
    k.boxB(M, 0.1, 0.12, 0.05, 2 * h - 0.12, 0.95, 0.06, { color: '#4a4440' });
    k.part(GEO.torus(0.18, 4, 10, Math.PI), M, 2 * h - 0.12, 1.07, 0.06, 0.04, 0.055, 0.04, { color: '#5a5450' });
  });
  door.userData.openAngle = -1.9;
  // schaltbarer Türkollider (geöffnet → ausgeschaltet)
  const [cx, cz] = rotXZ(x, z, rot, 0, h);
  e.ctx.colliders.push(boxCol(cx, cz, h + 0.08, 0.1, rot, y - 0.2, y + H, 'furniture', id, false));
}

// ───────────────────────────── Fallen ─────────────────────────────

/** Alle Fallen eines Bereichs */
export function buildTraps(region: RegionDef, areaId: string, ctx: BuildContext, ground: Ground): void {
  const traps = (region.traps ?? []).filter((t) => t.area === areaId);
  if (!traps.length) return;
  const e: Env = { ...partEnv(ctx.mats), ctx };
  const def = region.areas.find((a) => a.id === areaId)?.interior;
  const grid = def?.dungeon ? parseDungeon(def.dungeon) : null;
  for (const t of traps) {
    const [x, z] = t.pos;
    const y = ground(x, z);
    // Spannweite quer zum Gang (Dungeon) bzw. 2 m quer (außen)
    const span = grid ? spanAcross(grid, x, z) : { a: [x - 1, z] as Vec2, b: [x + 1, z] as Vec2, axis: 'x' as const };
    const rot = span.axis === 'x' ? 0 : Math.PI / 2; // lokale X-Achse entlang der Spannweite
    const half = Math.hypot(span.b[0] - span.a[0], span.b[1] - span.a[1]) / 2;
    const mid: Vec2 = span.axis === 'x' ? [(span.a[0] + span.b[0]) / 2, z] : [x, (span.a[1] + span.b[1]) / 2];
    const off = span.axis === 'x' ? x - mid[0] : -(z - mid[1]);
    const g = handleGroup(ctx, t.id, mid[0], y, mid[1], rot);
    const rnd = rngFor(t.id);
    switch (t.kind) {
      case 'darts':
        dartTrap(e, g, off, half, rnd);
        break;
      case 'pit':
        pitTrap(e, g, off, t, rnd);
        ctx.colliders.push(boxCol(x, z, t.radius, t.radius, rot, y - 3, y + 0.6, 'trap', t.id, false));
        break;
      case 'rockfall':
        rockfallTrap(e, g, off, half, rnd);
        break;
      case 'bell':
        bellTrap(e, g, half);
        break;
      case 'blade':
        child(g, 'blade', (k) => k.boxB(e.b2.metal, 0.02, 1.2, 0.5, -half + 0.05, 0.6, 0, { color: '#8a8c90' }), ['spotted', 'triggered']);
        break;
    }
  }
}

const ALL: TrapVisual[] = ['hidden', 'spotted', 'disarmed', 'triggered'];

/*
 * Rahmen der Fallenmodelle: Ursprung = Mitte der Gangbreite, lokale X-Achse quer über den Gang
 * (Wände bei ±half), die Falle selbst liegt bei (ox, 0).
 */

function tripwire(e: Env, g: THREE.Group, half: number, y: number): void {
  child(g, 'pegs', (k) => {
    for (const s of [-1, 1]) k.cylB(e.W, 0.025, y + 0.08, s * (half - 0.08), 0, 0, { seg: 5, color: WOOD.dark });
  }, ALL);
  child(g, 'wire', (k) => k.rod(e.VC, -(half - 0.08), y, 0, half - 0.08, y, 0, 0.006, { seg: 3, color: '#2a2622' }), ['hidden', 'spotted']);
  child(g, 'marked', (k) => {
    k.box(e.b2.fabricVC, 0.05, 0.14, 0.01, 0.1, y - 0.07, 0, { color: '#b02a1a', rz: 0.2 });
    for (const s of [-1, 1]) k.box(e.b2.unlit, 0.5, 0.004, 0.05, s * 0.35, 0.012, 0.45, { color: '#e0dcd0', ry: s * 0.5 });
  }, ['spotted', 'disarmed']);
  child(g, 'cut', (k) => {
    for (const s of [-1, 1]) k.rod(e.VC, s * (half - 0.08), y, 0, s * (half - 0.4), 0.02, 0.1 * s, 0.006, { seg: 3, color: '#2a2622' });
  }, ['disarmed', 'triggered']);
}

function dartTrap(e: Env, g: THREE.Group, ox: number, half: number, rnd: () => number): void {
  child(g, 'plate', (k) => {
    k.boxB(e.b2.rockVC, 0.62, 0.035, 0.62, ox, -0.005, 0, { color: '#6e6050' });
    // Löcher in beiden Gangwänden
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) k.part(GEO.circle(8), e.b2.void, s * (half - 0.04), 0.95 + i * 0.16, (i - 1) * 0.18, 0.025, 0.025, 1, { ry: -s * Math.PI / 2 });
  }, ALL);
  child(g, 'marked', (k) => {
    k.part(GEO.torus(0.04, 3, 18), e.b2.unlit, ox, 0.02, 0, 0.42, 0.42, 0.1, { rx: Math.PI / 2, color: '#d8d4c8' });
    for (const r of [0.7, -0.7]) k.box(e.b2.unlit, 0.004, 0.02, 0.18, -half + 0.05, 1.4, 0, { rx: r, color: '#d8d4c8' });
  }, ['spotted', 'disarmed']);
  child(g, 'wedge', (k) => k.boxB(e.W, 0.1, 0.06, 0.24, ox + 0.3, 0.0, 0, { color: '#9a7a50', rx: 0.25 }), ['disarmed']);
  child(g, 'darts', (k) => {
    for (let i = 0; i < 6; i++) {
      const side = i % 2 ? 1 : -1;
      const dk = k.at(side * (half - 0.08), 0.85 + rnd() * 0.5, (rnd() - 0.5) * 0.6, side > 0 ? -Math.PI / 2 : Math.PI / 2, 1, 0.05);
      dk.cyl(e.W, 0.008, 0.22, 0, 0, 0.08, { seg: 4, color: '#4a3a2a', rx: Math.PI / 2 });
    }
    for (let i = 0; i < 3; i++) k.cyl(e.W, 0.008, 0.22, ox + (rnd() - 0.5) * 0.8, 0.04, (rnd() - 0.5) * 0.6, { seg: 4, color: '#4a3a2a', rz: Math.PI / 2 - 0.2, ry: rnd() * 3 });
  }, ['triggered']);
}

function pitTrap(e: Env, g: THREE.Group, ox: number, t: TrapDef, rnd: () => number): void {
  const r = t.radius;
  const D = 2.2;
  // Grube (der Dungeonboden ist an dieser Stelle ausgespart)
  child(g, 'pit', (k) => {
    for (const [lx, lz, w, d] of [[0, -r, 2 * r, 0.1], [0, r, 2 * r, 0.1], [-r, 0, 0.1, 2 * r], [r, 0, 0.1, 2 * r]] as const) k.boxB(e.b2.rockVC, w + 0.1, D, d + 0.1, ox + lx, -D, lz, { color: '#4a4440' });
    k.boxB(e.b2.rockVC, 2 * r, 0.1, 2 * r, ox, -D, 0, { color: '#3a3430' });
    for (let i = 0; i < 9; i++) k.cone(e.W, 0.04, 0.5, ox + (rnd() - 0.5) * 1.5 * r, -D + 0.3, (rnd() - 0.5) * 1.5 * r, { seg: 5, color: '#4a3a28' });
  }, ALL);
  // Abdeckung: Bretter unter einer Erdschicht – unauffällig, nur die Fugen verraten sie
  child(g, 'cover', (k) => {
    k.boxB(e.b2.rockVC, 2 * r + 0.06, 0.04, 2 * r + 0.06, ox, -0.02, 0, { color: '#8a7862' });
    for (let i = 0; i < 14; i++) k.geo(rockGeo(5400 + (i % 6), 0, 0.3), e.b2.rockVC, ox + (rnd() - 0.5) * 1.8 * r, 0.03, (rnd() - 0.5) * 1.8 * r, 0.05, 0.03, 0.05, { color: '#7a6a56' });
  }, ['hidden', 'spotted', 'disarmed']);
  child(g, 'marked', (k) => {
    for (let i = 0; i < 5; i++) k.box(e.W, 2 * r, 0.006, 0.02, ox, 0.022, -r + (i + 0.5) * ((2 * r) / 5), { color: '#4a3a28' });
    for (const [lx, lz, ry] of [[0, -r - 0.1, 0], [0, r + 0.1, 0], [-r - 0.1, 0, Math.PI / 2], [r + 0.1, 0, Math.PI / 2]] as const) k.box(e.b2.unlit, 2 * r, 0.004, 0.04, ox + lx, 0.03, lz, { ry, color: '#d8d4c8' });
  }, ['spotted', 'disarmed']);
  child(g, 'boards', (k) => {
    for (let i = 0; i < 4; i++) k.boxB(e.W, 2 * r + 0.8, 0.06, 0.32, ox, 0.03, -0.6 + i * 0.4, { color: shade('#8a6a44', 0.9 + (i % 2) * 0.1) });
  }, ['disarmed']);
  child(g, 'broken', (k) => {
    for (let i = 0; i < 4; i++) k.boxB(e.W, 0.12, 0.03, 0.5, ox + (rnd() - 0.5) * r, -0.2 - rnd() * 0.3, (i < 2 ? -r : r) * 0.8, { color: '#6a5a44', rx: (i < 2 ? -1 : 1) * 0.8 });
  }, ['triggered']);
}

function rockfallTrap(e: Env, g: THREE.Group, ox: number, half: number, rnd: () => number): void {
  tripwire(e, g, half, 0.16);
  child(g, 'ceiling', (k) => {
    for (let i = 0; i < 6; i++) k.geo(rockGeo(5300 + i, 0, 0.3), e.b2.rockVC, ox + (rnd() - 0.5) * 1.4, 3.0 + rnd() * 0.1, (rnd() - 0.5) * 1.2, 0.22, 0.14, 0.2, { color: '#7a746a' });
    k.boxB(e.W, 2.0, 0.15, 0.2, ox * 0.5, 2.92, -0.4, { color: '#5a4630', rx: 0.4 });
  }, ['hidden', 'spotted', 'disarmed']);
  child(g, 'fallen', (k) => {
    rubbleCluster(k.at(ox * 0.5, 0, 0), e, rnd, 22, 1.0, '#7d776e', 0.32);
    k.boxB(e.W, 2.0, 0.15, 0.2, ox * 0.5, 0.05, 0.3, { color: '#5a4630', ry: 0.6 });
  }, ['triggered']);
}

function bellTrap(e: Env, g: THREE.Group, half: number): void {
  tripwire(e, g, half, 0.2);
  const bell = (k: Kit, tilt: number) => {
    const bk = k.at(half - 0.15, 1.95, 0, 0, 1, tilt);
    bk.rod(e.b2.metal, 0.12, 0.2, 0, -0.05, 0.2, 0, 0.03, { color: '#3a3836' });
    bk.geo(GEO.lathe('alarmBell', [[0, 0.16], [0.05, 0.15], [0.08, 0.06], [0.12, -0.08], [0.13, -0.1], [0, -0.1]], 12), e.b2.metal, -0.05, 0.05, 0, 1, 1, 1, { color: '#a08040' });
    k.rod(e.VC, half - 0.2, 1.95, 0, half - 0.12, 0.2, 0, 0.006, { seg: 3, color: '#2a2622' });
  };
  child(g, 'bell', (k) => bell(k, 0), ['hidden', 'spotted', 'disarmed']);
  child(g, 'bellRung', (k) => bell(k, 0.5), ['triggered']);
  child(g, 'muffled', (k) => k.sphere(e.b2.fabricVC, 0.08, 0.06, 0.08, half - 0.2, 1.88, 0, { color: '#8a7a5a' }), ['disarmed']);
}

// ───────────────────────────── Vorhängeschloss an Truhen ─────────────────────────────

/** Vorhängeschloss (Kind 'lock') an der Vorderseite einer Truhe (lokal +Z), Höhe y */
export function chestPadlock(parent: THREE.Object3D, mats: BuildContext['mats'], front: number, y: number): void {
  const e = partEnv(mats);
  const lock = child(parent, 'lock', (k) => {
    k.boxB(e.b2.metal, 0.09, 0.1, 0.045, 0, y - 0.12, front + 0.03, { color: '#4a4440' });
    k.part(GEO.torus(0.18, 4, 10, Math.PI), e.b2.metal, 0, y - 0.02, front + 0.03, 0.035, 0.05, 0.035, { color: '#6a6460' });
  });
  lock.userData.lock = true;
}
