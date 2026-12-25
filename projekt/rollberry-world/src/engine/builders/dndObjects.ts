import * as THREE from 'three';
import type { RegionDef, SpecialDef, TrapDef, Vec2 } from '../../data/types';
import { CAGE_HALF, specialStaticColliders } from '../../world/footprints';
import { parseDungeon, spanAcross, type DungeonGrid } from '../../world/dungeon';
import { GEO, Kit, boxCol, menhirGeo, mossy, rngFor, rockGeo, rotXZ, shade, WOOD } from './b2_kit';
import { bonePile, bonesScatter, partEnv, pawPrint, rubbleCluster, webCocoon, webTriangle, type PartEnv } from './dnd_parts';
import { crudeStakeGeo, ironGate, lashingGeo, puddleGeo, skullAt } from './dungeon_parts';
import { bucketAt } from './furniture_parts';
import { cached, candleGeo, Mesh, mul, rgb, ropeCoilGeo, sackGeo, tubeGeo, turnedGeo } from './goods';
import { crateAt, lanternAt, sackAt, wheelAt } from './outdoor_build';
import { moundGeo, poleGeo, strawLitterGeo } from './outdoor_parts';
import { blockGeo, cragGeo, slabGeo, twistedBarGeo } from './rock_parts';
import { alarmBellGeo, arrowAt, charcoalKiln, crouchedFoxGeo, crystalGeo, crystalMaterial, fernGeo, padlockAt, ropeGeo, stumpGeo, tarpGeo, woolTuftGeo } from './wild_parts';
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

const KC = { keepColors: true } as const;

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
      for (let i = 0; i < 3; i++) skullAt(k, e, -0.5 + i * 0.45, 0.01, -0.45 + (i % 2) * 0.2, i * 1.9 - 1.6, 1, false, -0.15);
    });
    const cons = child(g, 'consecrated', (k) => {
      k.box(e.b2.runeCircle, 2.4, 0.002, 2.4, 0, 0.03, 0, { uv: 'keep', cast: false, recv: false });
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + 0.4;
        k.geo(candleGeo(0.035, 0.12, i, true), e.b2.gloss, Math.cos(a) * 0.95, 0, Math.sin(a) * 0.95, 1, 1, 1, KC);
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
        // Seilsicherung an einem eingeschlagenen Holzpflock und Kreidezeichen – der Balken selbst kommt aus der Dungeon-Karte
        k.geo(crudeStakeGeo(0.95, 0.065, 3, '#7a6046'), e.W, 0.7, 0, -0.2, 1, 1, 1, { ...KC, rz: -0.08 });
        k.geo(lashingGeo(0.07, 4), e.VC, 0.71, 0.42, -0.2, 1, 1, 1, KC);
        k.geo(ropeGeo('beam', [[0.7, 0.42, -0.12], [0.45, 0.1, 0.16], [0.15, 0.03, 0.6], [-0.15, 0.03, 0.95], [-0.4, 0.04, 1.4]], 0.015), e.VC, 0, 0, 0, 1, 1, 1, KC);
        k.geo(ropeCoilGeo(0.17, 0.015, 4, '#b89a68'), e.VC, 0.95, 0.0, 0.2, 1, 1, 1, KC);
        k.box(e.b2.unlit, 0.4, 0.004, 0.05, -0.6, 0.02, 0.0, { color: '#d8d4c8', ry: 0.6 });
        k.box(e.b2.unlit, 0.4, 0.004, 0.05, -0.6, 0.02, 0.0, { color: '#d8d4c8', ry: -0.6 });
      });
      break;
    case 'boulder': {
      child(g, 'before', (k) => {
        k.geo(cragGeo(51, 1.22, 1.12, 1.0, '#a59d90', 0, 10, 0.9), e.b2.rockVC, 0, 0.98, 0, 1, 1, 1, { ...KC, uvScale: 1.6 });
        k.geo(cragGeo(53, 0.5, 0.42, 0.44, '#98907f', 0, 5, 0.5), e.b2.rockVC, 0.62, 0.32, 0.62, 1, 1, 1, KC);
        rubbleCluster(k.at(0, 0, 0.9), e, rnd, 12, 0.7, '#7d776e', 0.22);
        rubbleCluster(k.at(0, 0, -0.9), e, rnd, 10, 0.7, '#7d776e', 0.22);
        // Kratzspuren der Goblins, die es versucht haben
        for (let i = 0; i < 3; i++) k.box(e.b2.unlit, 0.014, 0.28, 0.02, -0.3 + i * 0.1, 0.9, -1.0, { color: '#8f8778', rz: 0.3 });
      });
      const after = child(g, 'after', (k) => {
        for (const [lx, lz, sc, seed] of [[-0.85, 0.5, 0.42, 5111], [0.9, -0.3, 0.5, 5113], [0.8, 0.8, 0.35, 5115]] as const) {
          k.geo(cragGeo(seed % 90, sc * 1.2, sc, sc, '#a59d90', 0, 6, 0.6), e.b2.rockVC, lx, sc * 0.6, lz, 1, 1, 1, KC);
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
      // sichtbare Breite: bis in die Gangwände hinein, damit an den Seiten nichts offen steht
      let x0 = -W / 2, x1 = W / 2;
      if (grid) {
        const sp = spanAcross(grid, x, z), c = Math.cos(rot), sn = Math.sin(rot), lx = (q: Vec2): number => (q[0] - x) * c - (q[1] - z) * sn, a = lx(sp.a), b = lx(sp.b);
        if (Math.abs(a - b) > 1) { x0 = Math.min(a, b) - 0.35; x1 = Math.max(a, b) + 0.35; }
      }
      const before = child(g, 'before', (k) => masonryWall(k, e, rngFor(`${s.id}|wall`), x0, x1, ceiling, false));
      before.visible = true;
      const after = child(g, 'after', (k) => masonryWall(k, e, rngFor(`${s.id}|wall`), x0, x1, ceiling, true));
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
        k.geo(poleGeo([[0.55, -0.08, 0.1], [0.54, 0.3, 0.09], [0.46, 0.56, 0.06], [0.3, 0.66, 0.03]], 0.02, 0.009, 3, '#6a5238'), e.W, 0, 0, 0, 1, 1, 1, KC);
        for (const [x0, y0, z0] of [[0.54, 0.24, 0.09], [0.5, 0.45, 0.08]] as const) k.rod(e.W, x0, y0, z0, x0 + 0.08, y0 + 0.1, z0 + 0.05, 0.005, { seg: 4, color: '#7a6248' });
        k.geo(ropeGeo('snare', [[0.3, 0.65, 0.03], [0.24, 0.4, 0.02], [0.24, 0.2, 0.02], [0.27, 0.08, 0.02]], 0.0045), e.VC, 0, 0, 0, 1, 1, 1, KC);
        k.geo(ropeGeo('snareloop', Array.from({ length: 13 }, (_, i) => { const a = (i / 12) * Math.PI * 2; return [0.16 + Math.cos(a) * 0.11, 0.05 + Math.sin(a) * 0.018, 0.02 + Math.sin(a) * 0.11] as [number, number, number]; }), 0.0045, [[0.27, 0.05, 0.02]]), e.VC, 0, 0, 0, 1, 1, 1, KC);
      };
      child(g, 'model', snare);
      child(g, 'before', (k) => {
        k.geo(crouchedFoxGeo(), e.VC, -0.12, 0, -0.05, 1, 1, 1, KC);
      });
      child(g, 'after', () => {});
      break;
    }
    case 'air_shaft': {
      // Wetterschacht am Nordhang (q_shaft): Rahmen aus alten Kanthölzern im Farn; vorher mit bemoosten Bohlen
      // abgedeckt, nachher sind die Bohlen beiseitegelegt und das Loch liegt offen
      child(g, 'model', (k) => {
        for (const [bx, bz, bw, bd] of [[0, -0.62, 1.5, 0.16], [0, 0.62, 1.5, 0.16], [-0.67, 0, 0.16, 1.1], [0.67, 0, 0.16, 1.1]] as const) {
          k.boxB(e.W, bw, 0.16, bd, bx, 0.02, bz, { color: shade('#6a5640', bw > 1 ? 1 : 0.88) });
        }
        for (const [bx, bz] of [[-0.67, -0.62], [0.67, -0.62], [-0.67, 0.62], [0.67, 0.62]]) k.withDetail('fine').cylB(e.b2.metal, 0.018, 0.02, bx, 0.18, bz, { seg: 7, color: '#6b5a4c' });
        for (const [seed, sx, x0, y0, z0] of [[81, 0.32, -0.95, 0.1, -0.5], [83, 0.26, 0.92, 0.08, 0.64], [85, 0.22, 0.25, 0.06, -0.97]] as const) k.geo(cragGeo(seed, sx, sx * 0.72, sx * 0.85, '#9a9486', 1, 4, sx * 1.2), e.b2.rockVC, x0, y0, z0, 1, 1, 1, KC);
        // Farnwedel rings um den Rahmen
        for (let i = 0; i < 9; i++) {
          const a = (i / 9) * Math.PI * 2 + rnd() * 0.4, r = 1.08 + rnd() * 0.35, s0 = 0.75 + rnd() * 0.45;
          k.geo(fernGeo(i % 3), e.b2.leaf, Math.cos(a) * r, -0.02, Math.sin(a) * r, s0, s0, s0, { ...KC, ry: rnd() * 6 });
        }
      });
      child(g, 'before', (k) => {
        for (let i = 0; i < 5; i++) {
          k.boxB(e.W, 0.24, 0.05, 1.34, -0.52 + i * 0.26, 0.18, (i % 2) * 0.05, { color: i % 2 ? '#7a684c' : '#6c5a42', ry: (rnd() - 0.5) * 0.08 });
          k.geo(moundGeo(0.1, 0.24 + rnd() * 0.2, 0.03, 1, i % 4), e.b2.leaf, -0.52 + i * 0.26, 0.226, (rnd() - 0.5) * 0.5, 1, 1, 1, KC);
        }
      });
      const open = child(g, 'after', (k) => {
        k.boxB(e.b2.void, 1.16, 0.02, 1.06, 0, 0.1, 0, {});
        // Bohlen beiseitegelegt
        for (let i = 0; i < 3; i++) k.boxB(e.W, 0.24, 0.05, 1.34, 1.3 + i * 0.07, 0.04 + i * 0.05, -0.2 + i * 0.12, { color: '#7a684c', ry: 0.25 + i * 0.12 });
        for (let i = 0; i < 2; i++) k.boxB(e.W, 0.24, 0.05, 1.34, -1.35, 0.04 + i * 0.05, 0.25 - i * 0.2, { color: '#6c5a42', ry: -0.4 + i * 0.2 });
      });
      open.visible = false;
      break;
    }
    case 'shaft_stake': {
      // Eichenpflock neben dem Wetterschacht; nachher führt Pelaios’ Knotenseil vom Pflock in das Loch (bei rot 0
      // liegt der Schacht 1,2 m westlich und 0,6 m nördlich)
      child(g, 'model', (k) => {
        k.geo(poleGeo([[0.03, -0.15, 0], [0, 0.3, 0], [-0.05, 0.66, 0]], 0.082, 0.078, 5, '#7a6046', 10), e.W, 0, 0, 0, 1, 1, 1, KC);
        k.geo(lashingGeo(0.082, 1, '#5a5048'), e.b2.metal, -0.04, 0.6, 0, 1, 1.6, 1, KC);
      });
      child(g, 'before', () => {});
      const rope = child(g, 'after', (k) => {
        const c = '#b89a68';
        k.geo(lashingGeo(0.084, 6, c), e.VC, 0, 0.35, 0, 1, 1.5, 1, KC);
        const pts: [number, number, number][] = [[0.02, 0.36, -0.08], [-0.3, 0.2, -0.17], [-0.62, 0.21, -0.34], [-0.8, 0.1, -0.41], [-0.83, -0.6, -0.42]];
        k.geo(ropeGeo('stake', pts, 0.02, [pts[1], pts[2]], c), e.VC, 0, 0, 0, 1, 1, 1, KC);
      });
      rope.visible = false;
      break;
    }
    case 'shaft_bottom': {
      // Fuß des Wetterschachts in der Vorkammer: Schuttkegel, altes Laub und ein fahler Lichtschein von oben;
      // nachher hängt das Knotenseil herab
      child(g, 'model', (k) => {
        rubbleCluster(k, e, rnd, 14, 0.75, '#77726a', 0.2);
        k.geo(cragGeo(82, 0.36, 0.26, 0.32, '#9a9486', 0.3, 5, 0.4), e.b2.rockVC, -0.35, 0.14, 0.2, 1, 1, 1, KC);
        for (let i = 0; i < 16; i++) k.geo(deadLeaf(), e.b2.fabricVC, (rnd() - 0.5) * 1.1, 0.02 + i * 0.002, (rnd() - 0.5) * 1.1, 1, 1, 1, { color: i % 2 ? '#96692f' : '#6e7638', ry: rnd() * 6 });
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
        k.geo(ropeGeo('shaft', [[0.12, 3.15, 0.1], [0.125, 2, 0.1], [0.11, 1, 0.09], [0.1, 0.06, 0.08]], 0.021, [2.7, 2.15, 1.6, 1.05, 0.5].map((h, i) => [0.12 - i * 0.004, h, 0.1 - i * 0.004] as [number, number, number]), c), e.VC, 0, 0, 0, 1, 1, 1, KC);
        k.geo(ropeCoilGeo(0.15, 0.02, 3, c), e.VC, 0.1, 0.01, 0.08, 1, 1, 1, KC);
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
        k.geo(blockGeo(1.94, 1.52, 0.16, 3, '#aea696', 0.7, 0, 4), e.b2.rockVC, 0, 1.31, 0.08, 1, 1, 1, { ...KC, uvScale: 1.4 });
        k.geo(blockGeo(2.12, 0.13, 0.26, 1, '#958d7e', 0.6, 0, 2), e.b2.rockVC, 0, 0.5, 0.04, 1, 1, 1, KC);
        k.geo(new THREE.PlaneGeometry(1.76, 1.36), e.b2.tally, 0, 1.31, -0.006, 1, 1, 1, { uv: 'keep', ry: Math.PI, cast: false });
      });
      break;
    case 'salt_wagon':
      // Salzwagen: Kasten auf vier Rädern, Plane über Säcken, Deichsel nach vorn (−z)
      child(g, 'model', (k) => {
        // Rahmen, Bodenbretter, Bordwände mit Rungen
        for (const sx of [-1, 1]) k.boxB(e.W, 0.12, 0.13, 3.0, sx * 0.5, 0.6, 0, { color: WOOD.dark });
        for (let i = 0; i < 9; i++) k.boxB(e.W, 1.5, 0.045, 0.31, 0, 0.73, -1.29 + i * 0.3225, { color: shade('#80603e', 0.85 + ((i * 5) % 4) * 0.09) });
        for (const sx of [-1, 1]) {
          for (let r = 0; r < 2; r++) k.boxB(e.W, 0.045, 0.235, 2.96, sx * (0.76 + r * 0.015), 0.76 + r * 0.245, 0, { color: shade('#80603e', 0.9 + ((r + sx) % 2) * 0.12), rz: sx * -0.05 });
          for (const zz of [-1.2, -0.4, 0.4, 1.2]) { k.boxB(e.W, 0.05, 0.62, 0.085, sx * 0.815, 0.62, zz, { color: WOOD.dark, rz: sx * -0.05 }); k.withDetail('fine').sphere(e.b2.metal, 0.008, 0.016, 0.016, sx * 0.85, 1.05, zz, { color: '#6b655e', w: 6, h: 4 }); }
        }
        for (const sz of [-1, 1]) for (let r = 0; r < 2; r++) k.boxB(e.W, 1.5, 0.235, 0.045, 0, 0.76 + r * 0.245, sz * 1.455, { color: shade('#80603e', 0.95 + r * 0.1) });
        // Salzsäcke unter der Plane, am Heck zu sehen
        for (const [sx, sy, sz, r] of [[-0.34, 0.77, 1.1, 0.3], [0.3, 0.77, 1.12, 1.9], [-0.02, 1.02, 0.95, 0.9]] as const) sackAt(e, k, sx, sy, sz, '#d6cdb8', r, 1.05, true);
        k.geo(tarpGeo('#b3a88c'), e.b2.fabricVC, 0, 1.24, 0, 1, 1, 1, KC);
        for (const zz of [-1.05, -0.35, 0.35, 1.05]) for (const sx of [-1, 1]) k.rod(e.VC, sx * 0.83, 1.1, zz, sx * 0.86, 0.86, zz + 0.05, 0.007, { seg: 4, color: '#b89a68' });
        // Räder, Achsen, Deichsel mit Querholz
        for (const zz of [-0.95, 0.95]) {
          k.rod(e.W, -0.98, 0.46, zz, 0.98, 0.46, zz, 0.085, { seg: 9, color: '#4a3826' });
          k.boxB(e.W, 1.0, 0.12, 0.13, 0, 0.49, zz, { color: WOOD.dark });
          for (const sx of [-1, 1]) wheelAt(e, k, sx * 0.9, 0.46, zz, 0.46);
        }
        for (const sx of [-1, 1]) k.geo(poleGeo([[sx * 0.28, 0.64, -1.4], [sx * 0.25, 0.52, -2.2], [sx * 0.2, 0.42, -3.1]], 0.045, 0.036, 4 + sx, '#6e553c', 9), e.W, 0, 0, 0, 1, 1, 1, KC);
        k.rod(e.W, -0.36, 0.44, -2.95, 0.36, 0.44, -2.95, 0.03, { seg: 8, color: '#7a5f43' });
        lanternAt(e, k, e.b2.gloss, 0.66, 0.98, 1.56, 0.85, 0.2);
      });
      break;
    case 'stone_circle':
      // Steinkreis: acht stehende Steine im Kreis (Radius 4,6 m), niedriger Mittelstein mit der Inschrift
      child(g, 'model', (k) => {
        k.geo(cragGeo(73, 0.82, 0.62, 0.66, '#a39c8f', 0.9, 8, 0.7), e.b2.rockVC, 0, 0.42, 0, 1, 1, 1, { ...KC, uvScale: 1.4 });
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
        charcoalKiln(k, e);
      });
      break;
    case 'fishing_spot':
      // Angelstelle: Astgabel als Rutenhalter, Eimer und ein flacher Sitzstein am Ufer
      child(g, 'model', (k) => {
        k.geo(poleGeo([[0.32, -0.1, 0.1], [0.325, 0.3, 0.1], [0.32, 0.6, 0.1], [0.41, 0.8, 0.02]], 0.024, 0.015, 2, '#6a5238'), e.W, 0, 0, 0, 1, 1, 1, KC);
        k.geo(poleGeo([[0.32, 0.57, 0.1], [0.27, 0.68, 0.14], [0.23, 0.79, 0.19]], 0.018, 0.013, 3, '#6a5238'), e.W, 0, 0, 0, 1, 1, 1, KC);
        bucketAt(e, k, -0.38, 0, 0.3);
        k.geo(cragGeo(62, 0.46, 0.17, 0.37, '#a69e90', 0.35, 6, 0.45), e.b2.rockVC, -0.1, 0.09, -0.35, 1, 1, 1, KC);
        k.geo(ropeCoilGeo(0.09, 0.006, 5, '#c8b48a'), e.VC, 0.12, 0.004, 0.36, 1, 1, 1, KC);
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
        k.geo(cragGeo(74, 0.78, 0.46, 0.68, '#8d94a2', 0, 9, 0.55), e.b2.rockVC, 0, 0.26, 0, 1, 1, 1, { ...KC, uvScale: 1.4 });
        k.geo(cragGeo(75, 0.3, 0.22, 0.27, '#9aa0ab', 0, 4, 0.4), e.b2.rockVC, 0.52, 0.12, 0.36, 1, 1, 1, KC);
        k.geo(cragGeo(76, 0.25, 0.19, 0.23, '#868d99', 0, 4, 0.4), e.b2.rockVC, -0.5, 0.1, -0.32, 1, 1, 1, KC);
        for (let i = 0; i < 14; i++) { const a = i * 2.4, r = 0.4 + (i % 4) * 0.13; k.geo(rockGeo(930 + (i % 5), 0, 0.42), e.b2.gloss, Math.cos(a) * r, 0.42 - r * 0.36, Math.sin(a) * r * 0.86, 0.05, 0.035, 0.045, { color: '#aeb6c0', ry: a }); }
      };
      const shards = (k: Kit, mat: THREE.Material) => {
        crystals.forEach(([cx, cy, cz, sx, sy, sz], i) => k.geo(crystalGeo(i), mat, cx * 0.7, cy - sy * 1.05, cz * 0.7, sx * 0.82, sy * 2.05, sz * 0.82, { ...KC, rz: -cx * 1.1, rx: cz * 1.1, cast: false }));
        for (let i = 0; i < 12; i++) { const a = i * 2.4 + 0.3, r = 0.2 + (i % 3) * 0.1, h = 0.12 + (i % 4) * 0.05; k.geo(crystalGeo(i % 6), mat, Math.cos(a) * r, 0.5 - r * 0.25, Math.sin(a) * r, 0.032, h, 0.032, { ...KC, rz: -Math.cos(a) * 0.6, rx: Math.sin(a) * 0.6, cast: false }); }
      };
      const before = child(g, 'before', (k) => {
        base(k);
        shards(k, crystalMaterial(true));
        k.box(e.b2.runeCircle, 2.2, 0.002, 2.2, 0, 0.025, 0, { uv: 'keep', cast: false, recv: false });
      });
      const after = child(g, 'after', (k) => {
        base(k);
        shards(k, crystalMaterial(false));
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
    { const r = 0.6 + rnd() * 0.4; k.geo(puddleGeo(i), e.b2.earthVC, q.x + (rnd() - 0.5) * 0.4, 0.012 + i * 0.003, q.z + (rnd() - 0.5) * 0.4, r, 1, r, { color: i % 2 ? '#2c2723' : '#4a443d', cast: false }); }
  }
  for (let i = 0; i < 5; i++) {
    const q = P(rnd(), 0);
    k.geo(rockGeo(955 + i, 0, 0.42), e.b2.soot, q.x + (rnd() - 0.5) * 0.5, 0.03, q.z + (rnd() - 0.5) * 0.5, 0.08 + rnd() * 0.06, 0.05, 0.07, { color: '#2a2622' });
  }
}

// ───────────────────────────── Modelle der Proben ─────────────────────────────

/** Reviermarke am Wolfspfad: zerkratzter Baumstumpf, Fellbüschel, abgenagte Knochen, Pfotenspuren */
function denMark(k: Kit, e: Env, rnd: () => number, ground: Ground, x: number, z: number, y: number, rot: number): void {
  const sk = k.at(0.9, ground(...rotXZ(x, z, rot, 0.9, -0.3)) - y - 0.05, -0.3, 0.4);
  sk.geo(stumpGeo(0.32, 0.8, 3), e.W, 0, 0, 0, 1, 1, 1, KC);
  // Krallenspuren: vier helle Kerben quer durch die Borke, Fellbüschel auf der Schnittfläche
  for (let i = 0; i < 4; i++) sk.geo(tubeGeo([[-0.12 + i * 0.065, 0.62, 0.325], [-0.1 + i * 0.065, 0.45, 0.345], [-0.06 + i * 0.065, 0.28, 0.36]], [0.004, 0.012, 0.003], 5, '#dcc39a', 2), e.W, 0, 0, 0, 1, 1, 1, KC);
  for (let i = 0; i < 5; i++) sk.geo(woolTuftGeo(i % 3, '#8f887c'), e.b2.fabricVC, (rnd() - 0.5) * 0.4, 0.8, (rnd() - 0.5) * 0.36, 1, 0.8, 1, { ...KC, ry: rnd() * 6 });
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
    k.geo(woolTuftGeo(i % 3), e.b2.fabricVC, lx, ground(wx, wz) - y + 0.02, lz, 1.2 + rnd() * 0.5, 1.2, 1.2, { ...KC, ry: rnd() * 6 });
  }
  for (let i = 0; i < 4; i++) {
    const lx = (rnd() - 0.5) * 1.2;
    const lz = (rnd() - 0.5) * 1.2;
    const [wx, wz] = rotXZ(x, z, rot, lx, lz);
    k.geo(puddleGeo(i % 3), e.VC, lx, ground(wx, wz) - y + 0.035, lz, 0.16 + rnd() * 0.12, 1, 0.13, { ry: rnd() * 6, color: '#4a1e14', cast: false });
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
  for (const sx of [-1, 1]) ck.boxB(e.W, 0.1, 0.1, 2.0, sx * 0.4, -0.1, 0, { color: WOOD.dark });
  for (let i = 0; i < 7; i++) if (i !== 4) ck.boxB(e.W, 1.25, 0.04, 0.265, 0, 0.0, -0.84 + i * 0.28, { color: shade(WOOD.mid, 0.85 + ((i * 3) % 4) * 0.09), ry: i === 5 ? 0.05 : 0 });
  for (const sx of [-1, 1]) {
    for (let r = 0; r < 2; r++) ck.boxB(e.W, 0.04, 0.19, sx > 0 && r ? 1.2 : 1.95, sx * 0.62, 0.05 + r * 0.2, sx > 0 && r ? -0.36 : 0, { color: shade('#8a6440', 0.88 + ((r + sx) % 2) * 0.14) });
    for (const zz of [-0.7, 0, 0.7]) ck.boxB(e.W, 0.05, 0.5, 0.07, sx * 0.655, -0.06, zz, { color: WOOD.dark });
  }
  for (let r = 0; r < 2; r++) ck.boxB(e.W, 1.25, 0.19, 0.04, 0, 0.05 + r * 0.2, -0.95, { color: shade('#8a6440', 1 + r * 0.1) });
  ck.geo(poleGeo([[-0.3, -0.05, 0.9], [-0.26, -0.16, 1.6], [-0.2, -0.3, 2.3]], 0.05, 0.042, 3, '#6e553c', 9), e.W, 0, 0, 0, 1, 1, 1, KC);
  ck.geo(poleGeo([[0.3, -0.06, 0.9], [0.3, -0.1, 1.35], [0.34, -0.06, 1.55]], 0.05, 0.03, 5, '#6e553c', 9), e.W, 0, 0, 0, 1, 1, 1, KC);
  ck.rod(e.b2.metal, -0.85, -0.3, 0, 0.85, -0.3, 0, 0.028, { seg: 8, color: '#55504a' });
  wheelAt(e, ck, 0.74, -0.3, 0, 0.5);
  // abgebrochenes Rad, zerschlagene Kisten, Säcke, Ware
  const wk = k.at(1.5, gy(1.5, -1.2) + 0.05, -1.2, 0.5, 1, Math.PI / 2);
  wheelAt(e, wk, 0, 0, 0, 0.5, 0, 0, true);
  for (const [lx, lz, r] of [[-1.3, 0.9, 0.3], [1.4, 1.3, -0.6], [-1.6, -0.7, 1.1]] as const) {
    const bk = k.at(lx, gy(lx, lz), lz, r);
    crateAt(e, bk.at(0, 0.02, 0, 0, 1, 0, 0.16), 0, 0, 0, 0.62, 0, '#b08a5a', true);
    for (let i = 0; i < 4; i++) bk.boxB(e.W, 0.5, 0.022, 0.1, (rnd() - 0.5) * 0.9, 0.02 + i * 0.012, 0.5 + i * 0.12, { color: shade('#a98556', 0.85 + rnd() * 0.3), ry: rnd() * 2, rz: (rnd() - 0.5) * 0.1 });
  }
  for (const [lx, lz] of [[-0.9, 1.6], [0.4, -1.5], [1.0, 1.9]] as const) {
    sackAt(e, k, lx, gy(lx, lz), lz, '#c8b08a', rnd() * 3, 1, true);
    k.geo(strawLitterGeo(Math.floor(rnd() * 3)), e.b2.strawVC, lx + 0.35, gy(lx + 0.35, lz + 0.2) + 0.005, lz + 0.2, 0.62, 0.8, 0.5, { ...KC, ry: rnd() * 6 });
  }
  // schwarz gefiederte Pfeile im Holz und im Boden
  for (let i = 0; i < 6; i++) {
    const lx = (rnd() - 0.5) * 1.6;
    const lz = (rnd() - 0.5) * 2.6;
    arrowAt(k, e, lx, gy(lx, lz) + (i < 3 ? 0.62 + rnd() * 0.4 : -0.06), lz, rnd() * 6, 0.35 + rnd() * 0.4);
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

/** Zwergenmauer mit lockeren Steinen (lokal x0…x1); open = geöffneter Durchgang (Steintür nach innen geschwenkt) */
function masonryWall(k: Kit, e: Env, rnd: () => number, x0: number, x1: number, H: number, open: boolean): void {
  const S = e.b2.rockVC, rows = 9, bh = H / rows, doorW = 1.4, doorH = 2.2, tones = ['#aaa293', '#b5ad9c', '#9c9588', '#a7a599'];
  // Mörtelkern: füllt die Fugen dunkel aus
  const core = (a: number, b: number, y0: number, y1: number): void => k.boxB(S, b - a, y1 - y0, 0.4, (a + b) / 2, y0, 0, { color: '#4a443a', cast: false });
  if (open) { core(x0, -doorW / 2 - 0.02, 0, doorH); core(doorW / 2 + 0.02, x1, 0, doorH); core(x0, x1, doorH + 0.02, H); } else core(x0, x1, 0, H);
  for (let r = 0; r < rows; r++) {
    const y = r * bh;
    let xx = x0 - (r % 2) * 0.3;
    while (xx < x1) {
      const bw = 0.5 + rnd() * 0.3, seed = Math.floor(rnd() * 5), tone = tones[Math.floor(rnd() * 4)], dice = rnd();
      const a = Math.max(x0, xx), b = Math.min(x1, xx + bw);
      xx += bw;
      if (b - a < 0.06) continue;
      const cx = (a + b) / 2;
      if (open && Math.abs(cx) < doorW / 2 + (b - a) * 0.3 && y + bh * 0.5 < doorH) continue;
      const loose = !open && r >= 2 && r <= 4 && Math.abs(cx - 0.25) < 0.4 && dice < 0.7;
      k.geo(blockGeo(b - a - 0.018, bh - 0.018, 0.52, seed, loose ? '#c8bea8' : tone, 0.5, 0, 1), S, cx, y + bh / 2, loose ? 0.055 : 0, 1, 1, 1, { ...KC, uvScale: 1.5, rx: loose ? 0.02 : 0, ry: loose ? (dice - 0.35) * 0.08 : 0 });
    }
  }
  if (open) {
    // nach innen geschwenkte Steintür: gemauertes Blatt auf eisernem Zapfen, davor herausgefallene Steine
    const dk = k.at(-doorW / 2, 0, -0.25, -1.3);
    for (let r = 0; r < 5; r++) for (let c = 0; c < 2; c++) { const f = r % 2 ? 0.62 : 0.4, w = doorW * (c ? 1 - f : f); dk.geo(blockGeo(w - 0.012, doorH / 5 - 0.012, 0.36, r + c, tones[(r + c * 2) % 4], 0.35, 0, 1), S, (c ? doorW * f : 0) + w / 2, (r + 0.5) * (doorH / 5), -0.2, 1, 1, 1, { ...KC, uvScale: 1.5 }); }
    for (const y of [0, doorH - 0.12]) dk.cylB(e.b2.metal, 0.05, 0.12, 0.03, y, 0, { seg: 10, color: '#5a524b' });
    for (let i = 0; i < 7; i++) k.geo(blockGeo(0.24 + (i % 3) * 0.06, 0.18, 0.2, i % 5, tones[i % 4], 1, 0, 1), S, (rnd() - 0.5) * 1.4, 0.075, 0.5 + rnd() * 0.6, 1, 1, 1, { ...KC, ry: rnd() * 6, rz: (rnd() - 0.5) * 0.25 });
    rubbleCluster(k.at(0, 0, 0.7), e, rnd, 12, 0.6, '#a49c8c', 0.07);
  } else {
    // Spuren: Kratzer und Mörtelstaub am Boden vor dem lockeren Stein
    for (let i = 0; i < 3; i++) k.box(e.b2.unlit, 0.3, 0.004, 0.02, 0.25, 0.012, 0.5 + i * 0.08, { color: '#7a7466' });
    k.geo(puddleGeo(1), e.b2.earthVC, 0.25, 0.009, 0.42, 0.45, 1, 0.22, { color: '#a89e8a', cast: false });
  }
}

// ───────────────────────────── Käfig ─────────────────────────────

function cage(e: Env, g: THREE.Group, id: string, x: number, y: number, z: number, rot: number): void {
  const h = CAGE_HALF;
  const H = 2.15;
  const M = e.b2.metal;
  const iron = '#3a3634';
  child(g, 'frame', (k) => {
    const lite = '#6d655d', fk = k.withDetail('fine');
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      k.boxB(M, 0.075, H, 0.075, sx * h, 0, sz * h, { color: iron });
      k.geo(turnedGeo([[0.055, 0], [0.055, 0.02], [0.03, 0.035], [0.044, 0.06], [0.03, 0.09], [0, 0.11]], 8, lite, 1), M, sx * h, H, sz * h, 1, 1, 1, KC);
    }
    // Gurte aus Flacheisen, Stäbe hindurchgesteckt und vernietet
    for (const y0 of [0.05, 0.98, H - 0.09]) {
      for (const sx of [-1, 1]) k.boxB(M, 0.02, 0.07, 2 * h, sx * h, y0, 0, { color: iron });
      k.boxB(M, 2 * h, 0.07, 0.02, 0, y0, -h, { color: iron });
      if (y0 !== 0.98) k.boxB(M, 2 * h, 0.07, 0.02, 0, y0, h, { color: iron });
    }
    const n = 9, bar = twistedBarGeo('#4a433d');
    for (let i = 1; i < n; i++) {
      const t = -h + (2 * h * i) / n;
      for (const [bx, bz] of [[t, -h], [-h, t], [h, t]]) k.geo(bar, M, bx, 0.02, bz, 0.0125, H - 0.06, 0.0125, KC);
      k.cyl(M, 0.014, 2 * h, t, H - 0.03, 0, { rx: Math.PI / 2, seg: 6, color: iron });
      for (const y0 of [0.085, 1.015, H - 0.055]) { for (const sx of [-1, 1]) fk.sphere(M, 0.007, 0.012, 0.012, sx * (h + 0.013), y0, t, { color: lite, w: 6, h: 4, cast: false }); fk.sphere(M, 0.012, 0.012, 0.007, t, y0, -h - 0.013, { color: lite, w: 6, h: 4, cast: false }); }
    }
    for (const q of [-0.5, 0.5]) k.boxB(M, 2 * h, 0.012, 0.06, 0, H - 0.014, q * h, { color: iron });
    // Stroh, Sitzkiste, Wassernapf, Fußkette
    k.geo(strawLitterGeo(1), e.b2.strawVC, 0, 0.0, 0, h * 1.15, 1.2, h * 1.35, KC);
    k.geo(strawLitterGeo(2), e.b2.strawVC, 0.25, 0.015, 0.3, 0.7, 1, 0.6, { ...KC, ry: 1.4 });
    crateAt(e, k, 0, 0, -0.1, 0.44, 0.08, '#9a7850');
    k.geo(turnedGeo([[0, 0], [0.07, 0], [0.12, 0.05], [0.125, 0.075], [0.115, 0.075], [0.1, 0.05], [0, 0.03]], 18, '#7d5a3a', 1), e.W, 0.5, 0.03, 0.5, 1, 1, 1, KC);
    k.cyl(e.b2.waterStill, 0.104, 0.003, 0.5, 0.082, 0.5, { seg: 14, cast: false });
  });
  // Tür an lokal +Z: Scharnier bei x = −h, Kind 'door' (Drehpunkt), Vorhängeschloss 'lock'
  const door = new THREE.Group();
  door.name = 'door';
  door.position.set(-h, 0, h);
  g.add(door);
  child(door, 'leaf', (k) => {
    ironGate(k.at(0.04, 0.08, 0), e, 2 * h - 0.08, H - 0.2, 8, false, '#453d37', false);
    for (const zz of [-0.03, 0.03]) k.boxB(M, 0.09, 0.03, 0.012, 2 * h - 0.09, 0.98, zz, { color: '#5a524b' });
  });
  child(door, 'lock', (k) => {
    padlockAt(k, e, 2 * h - 0.1, 0.9, 0.065, 1.35);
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
    for (const s of [-1, 1]) { k.geo(poleGeo([[s * (half - 0.07), -0.08, 0], [s * (half - 0.08), y * 0.5, 0], [s * (half - 0.09), y + 0.09, 0]], 0.024, 0.02, 3 + s, '#6a5238'), e.W, 0, 0, 0, 1, 1, 1, KC); k.geo(lashingGeo(0.024, 3, '#5a5048'), e.VC, s * (half - 0.08), y, 0, 1, 1, 1, KC); }
  }, ALL);
  child(g, 'wire', (k) => k.rod(e.VC, -(half - 0.08), y, 0, half - 0.08, y, 0, 0.006, { seg: 3, color: '#2a2622' }), ['hidden', 'spotted']);
  child(g, 'marked', (k) => {
    k.geo(ribbonGeo(), e.b2.fabricVC, 0.1, y, 0, 1, 1, 1, KC);
    for (const s of [-1, 1]) k.box(e.b2.unlit, 0.5, 0.004, 0.05, s * 0.35, 0.012, 0.45, { color: '#e0dcd0', ry: s * 0.5 });
  }, ['spotted', 'disarmed']);
  child(g, 'cut', (k) => {
    for (const s of [-1, 1]) k.rod(e.VC, s * (half - 0.08), y, 0, s * (half - 0.4), 0.02, 0.1 * s, 0.006, { seg: 3, color: '#2a2622' });
  }, ['disarmed', 'triggered']);
}

function dartTrap(e: Env, g: THREE.Group, ox: number, half: number, rnd: () => number): void {
  child(g, 'plate', (k) => {
    k.geo(slabGeo(0.62, 0.62, 0.05, 2, '#958a78'), e.b2.rockVC, ox, 0.034, 0, 1, 1, 1, KC);
    // Löcher in beiden Gangwänden
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) { const q = k.at(s * (half - 0.04), 0.95 + i * 0.16, (i - 1) * 0.18, -s * Math.PI / 2); q.part(GEO.circle(12), e.b2.void, 0, 0, 0.012, 0.024, 0.024, 1, {}); q.geo(turnedGeo([[0.024, 0], [0.028, 0.012], [0.045, 0.01], [0.06, -0.04]], 14, '#8d8577', 1), e.b2.rockVC, 0, 0, 0, 1, 1, 1, { ...KC, rx: Math.PI / 2, cast: false }); }
  }, ALL);
  child(g, 'marked', (k) => {
    k.part(GEO.torus(0.04, 3, 18), e.b2.unlit, ox, 0.02, 0, 0.42, 0.42, 0.1, { rx: Math.PI / 2, color: '#d8d4c8' });
    for (const r of [0.7, -0.7]) k.box(e.b2.unlit, 0.004, 0.02, 0.18, -half + 0.05, 1.4, 0, { rx: r, color: '#d8d4c8' });
  }, ['spotted', 'disarmed']);
  child(g, 'wedge', (k) => { for (const q of [-0.14, 0.12]) k.boxB(e.W, 0.24, 0.055, 0.09, ox + 0.33, 0.0, q, { color: '#b8935f', rz: 0.2, ry: q }); }, ['disarmed']);
  child(g, 'darts', (k) => {
    for (let i = 0; i < 6; i++) {
      const side = i % 2 ? 1 : -1;
      const dk = k.at(side * (half - 0.08), 0.85 + rnd() * 0.5, (rnd() - 0.5) * 0.6, side > 0 ? -Math.PI / 2 : Math.PI / 2, 1, 0.05);
      arrowAt(dk, e, 0, 0, -0.03, 0, Math.PI / 2, 0.24);
    }
    for (let i = 0; i < 3; i++) arrowAt(k, e, ox + (rnd() - 0.5) * 0.8, 0.03, (rnd() - 0.5) * 0.6, rnd() * 6, Math.PI / 2 - 0.05, 0.24);
  }, ['triggered']);
}

function pitTrap(e: Env, g: THREE.Group, ox: number, t: TrapDef, rnd: () => number): void {
  const r = t.radius;
  const D = 2.2;
  // Grube (der Dungeonboden ist an dieser Stelle ausgespart)
  child(g, 'pit', (k) => {
    for (const [lx, lz, w, d] of [[0, -r, 2 * r, 0.1], [0, r, 2 * r, 0.1], [-r, 0, 0.1, 2 * r], [r, 0, 0.1, 2 * r]] as const) k.boxB(e.b2.earthVC, w + 0.1, D, d + 0.1, ox + lx, -D, lz, { color: '#6a5a48' });
    k.boxB(e.b2.earthVC, 2 * r, 0.1, 2 * r, ox, -D, 0, { color: '#4e4236' });
    // Steine in den Grubenwänden, angespitzte Pfähle, alte Knochen
    for (let i = 0; i < 16; i++) { const a = (i % 4) * Math.PI / 2, t = (rnd() - 0.5) * 1.8 * r, s = 0.07 + rnd() * 0.09; k.geo(rockGeo(955 + (i % 6), 0, 0.42), e.b2.rockVC, ox + Math.cos(a) * (r - 0.05) + Math.sin(a) * t, -0.25 - rnd() * (D - 0.5), Math.sin(a) * (r - 0.05) - Math.cos(a) * t, s, s * 0.8, s, { color: '#7d7568', ry: rnd() * 6 }); }
    for (let i = 0; i < 9; i++) k.geo(crudeStakeGeo(0.75, 0.042, i % 6, '#7a6046'), e.W, ox + (rnd() - 0.5) * 1.5 * r, -D + 0.05, (rnd() - 0.5) * 1.5 * r, 1, 1, 1, { ...KC, rx: (rnd() - 0.5) * 0.3, rz: (rnd() - 0.5) * 0.3 });
    bonesScatter(k.at(ox, -D + 0.1, 0), e, rngFor('pitbones'), 4, r * 0.7, true);
  }, ALL);
  // Abdeckung: Bretter unter einer Erdschicht – unauffällig, nur die Fugen verraten sie
  child(g, 'cover', (k) => {
    k.boxB(e.b2.earthVC, 2 * r + 0.06, 0.04, 2 * r + 0.06, ox, -0.02, 0, { color: '#8a7762', uvScale: 1.7 });
    for (let i = 0; i < 14; i++) k.geo(rockGeo(5400 + (i % 6), 0, 0.3), e.b2.rockVC, ox + (rnd() - 0.5) * 1.8 * r, 0.03, (rnd() - 0.5) * 1.8 * r, 0.05, 0.03, 0.05, { color: '#7a6a56' });
  }, ['hidden', 'spotted', 'disarmed']);
  child(g, 'marked', (k) => {
    for (let i = 0; i < 5; i++) k.box(e.W, 2 * r, 0.006, 0.02, ox, 0.022, -r + (i + 0.5) * ((2 * r) / 5), { color: '#4a3a28' });
    for (const [lx, lz, ry] of [[0, -r - 0.1, 0], [0, r + 0.1, 0], [-r - 0.1, 0, Math.PI / 2], [r + 0.1, 0, Math.PI / 2]] as const) k.box(e.b2.unlit, 2 * r, 0.004, 0.04, ox + lx, 0.03, lz, { ry, color: '#d8d4c8' });
  }, ['spotted', 'disarmed']);
  child(g, 'boards', (k) => {
    for (let i = 0; i < 4; i++) { k.boxB(e.W, 2 * r + 0.8 + (i % 3) * 0.1, 0.055, 0.34, ox + (i % 2) * 0.05, 0.03, -0.6 + i * 0.4, { color: shade('#9a7850', 0.85 + ((i * 3) % 4) * 0.08), ry: (i - 1.5) * 0.015 }); }
  }, ['disarmed']);
  child(g, 'broken', (k) => {
    for (let i = 0; i < 4; i++) k.boxB(e.W, 0.12, 0.03, 0.5, ox + (rnd() - 0.5) * r, -0.2 - rnd() * 0.3, (i < 2 ? -r : r) * 0.8, { color: '#6a5a44', rx: (i < 2 ? -1 : 1) * 0.8 });
  }, ['triggered']);
}

function rockfallTrap(e: Env, g: THREE.Group, ox: number, half: number, rnd: () => number): void {
  tripwire(e, g, half, 0.16);
  child(g, 'ceiling', (k) => {
    for (let i = 0; i < 6; i++) k.geo(cragGeo(i, 0.26, 0.17, 0.23, '#a59d90', 0, 4, 0.35), e.b2.rockVC, ox + (rnd() - 0.5) * 1.4, 3.0 + rnd() * 0.1, (rnd() - 0.5) * 1.2, 1, 1, 1, { ...KC, ry: i });
    k.boxB(e.W, 2.0, 0.15, 0.2, ox * 0.5, 2.92, -0.4, { color: '#7a5f43', rx: 0.4 });
  }, ['hidden', 'spotted', 'disarmed']);
  child(g, 'fallen', (k) => {
    rubbleCluster(k.at(ox * 0.5, 0, 0), e, rnd, 22, 1.0, '#7d776e', 0.32);
    for (let i = 0; i < 3; i++) k.geo(cragGeo(i + 3, 0.42 - i * 0.06, 0.3, 0.36 - i * 0.05, '#a59d90', 0, 5, 0.4), e.b2.rockVC, ox * 0.5 + (i - 1) * 0.6, 0.2, (i - 1) * 0.25, 1, 1, 1, { ...KC, ry: i });
    k.boxB(e.W, 2.0, 0.15, 0.2, ox * 0.5, 0.05, 0.3, { color: '#7a5f43', ry: 0.6, rz: 0.12 });
  }, ['triggered']);
}

function bellTrap(e: Env, g: THREE.Group, half: number): void {
  tripwire(e, g, half, 0.2);
  const bell = (k: Kit, tilt: number) => {
    const bk = k.at(half - 0.15, 1.95, 0, 0, 1, tilt);
    bk.geo(tubeGeo([[0.16, 0.12, 0], [0.1, 0.2, 0], [0, 0.255, 0], [-0.07, 0.245, 0], [-0.075, 0.2, 0], [-0.045, 0.19, 0]], [0.014, 0.013, 0.012, 0.01, 0.008, 0.005], 7, '#4a433d', 3), e.b2.metal, 0, 0, 0, 1, 1, 1, KC);
    bk.part(GEO.torus(0.2, 5, 12), e.b2.metal, -0.05, 0.2, 0, 0.022, 0.022, 0.022, { color: '#6b5f45' });
    bk.geo(alarmBellGeo(), e.b2.metal, -0.05, 0.18, 0, 1, 1, 1, { ...KC, rz: tilt });
    bk.rod(e.b2.metal, -0.05, 0.1, 0, -0.05, -0.05, 0, 0.007, { seg: 5, color: '#4a433d' });
    bk.sphere(e.b2.metal, 0.024, 0.028, 0.024, -0.05, -0.06, 0, { color: '#4a433d' });
    k.geo(ropeGeo(`bell${half.toFixed(2)}`, [[half - 0.2, 1.87, 0], [half - 0.17, 1.2, 0.01], [half - 0.12, 0.2, 0]], 0.006), e.VC, 0, 0, 0, 1, 1, 1, KC);
  };
  child(g, 'bell', (k) => bell(k, 0), ['hidden', 'spotted', 'disarmed']);
  child(g, 'bellRung', (k) => bell(k, 0.5), ['triggered']);
  child(g, 'muffled', (k) => k.geo(sackGeo(2, false, '#a89468', ''), e.b2.fabricVC, half - 0.2, 1.8, 0, 0.36, 0.3, 0.36, KC), ['disarmed']);
}

// ───────────────────────────── Vorhängeschloss an Truhen ─────────────────────────────

/** Vorhängeschloss (Kind 'lock') an der Vorderseite einer Truhe (lokal +Z), Höhe y */
export function chestPadlock(parent: THREE.Object3D, mats: BuildContext['mats'], front: number, y: number): void {
  const e = partEnv(mats);
  const lock = child(parent, 'lock', (k) => {
    padlockAt(k, e, 0, y - 0.09, front + 0.032, 1.05);
  });
  lock.userData.lock = true;
}

/** Stoffstreifen als Warnzeichen am Stolperdraht */
function ribbonGeo(): THREE.BufferGeometry {
  return cached('trapribbon', () => { const m = new Mesh(), c = rgb('#b5291a'); for (const s of [1, -1]) for (const q of [-1, 1]) m.grid(2, 8, false, (u, v) => [q * 0.02 * v + (u - 0.5) * 0.035, 0.012 - v * 0.15, 0.012 * Math.sin(v * 7 + q) + s * 0.001], (_u, v) => mul(c, 0.7 + 0.5 * v), s > 0); return m.build(); });
}

/** Welkes Laubblatt, leicht gewölbt (≈ 0,1) */
function deadLeaf(): THREE.BufferGeometry {
  return cached('deadleaf', () => { const m = new Mesh(); for (const s of [1, -1]) m.grid(4, 6, false, (u, v) => { const w = 0.034 * Math.sin(Math.PI * Math.min(1, 0.06 + v * 0.94)) ** 0.8 * (1 + 0.14 * Math.cos(v * 26)); return [(u - 0.5) * 2 * w, 0.004 + 0.016 * Math.abs(u - 0.5) * 2 + 0.014 * v * v, (v - 0.5) * 0.12]; }, () => [1, 1, 1], s < 0); return m.build(); });
}
