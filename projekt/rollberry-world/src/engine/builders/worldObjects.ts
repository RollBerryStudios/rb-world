import * as THREE from 'three';
import type { ChestDef, PickupDef, ReadableDef, RegionDef, SpecialDef } from '../../data/types';
import { ITEM_MAP } from '../../data/items';
import { GeometrySink, type BuildContext } from './sink';
import { Kit, GEO, b2mats, boxCol, circleCol, rotXZ, snapToSurface, rngFor, hashUnit, lp, rockGeo, shade, WOOD, registerSurface } from './b2_kit';
import { createItemModel, updateItemMaterials } from './itemModel';
import { buildDndSpecial, buildTraps, chestPadlock } from './dndObjects';
import { parseDungeon, type DungeonGrid } from '../../world/dungeon';
import * as TX from './b2_tex';
import { partEnv } from './dnd_parts';
import { featherGeo } from './dungeon_parts';
import { chestBody, chestLid, curledSheet } from './furniture_extras';
import { discBoard } from './furniture_parts';
import { mushroomGeo, openBookGeo, turnedGeo } from './goods';
import { barrelAt, crateAt } from './outdoor_build';
import { haystackGeo, headstoneGeo, moundGeo, netGeo, strawTuftGeo } from './outdoor_parts';
import { blockGeo } from './rock_parts';
import { fernGeo, stumpGeo } from './wild_parts';
import { barkLidGeo, barrier, bronzeStand, sarcophagusBody, sarcophagusLid, signPost, templePedestal, wallTablet } from './world_parts';

/**
 * Teil B2 – Weltobjekte eines Bereichs: Truhen (handle = chest.id, Kind 'lid'), Aufsammelobjekte
 * (handle = pickup.id), Lesbares ohne `modelless` (handle = readable.id), Sonderobjekt 'pedestal'
 * (handle 'temple.amulet', unsichtbar). Collider-IDs = Objekt-ID.
 *
 * Deckel-Konvention (lid.userData):
 *  - chest/crate/barrel/stump: Scharnier hinten oben → öffnen über lid.rotation.x = userData.openRotX (negativ, ≈ −1.2)
 *  - sarcophagus: Deckel gleitet → lid.position += userData.openOffset (lokal), lid.rotation.y = userData.openRotY
 *    (lid.userData.mode = 'hinge' | 'slide')
 */
export function buildWorldObjects(region: RegionDef, areaId: string, ctx: BuildContext): void {
  const area = region.areas.find((a) => a.id === areaId);
  const interior = area?.kind === 'interior' || !ctx.hf;
  const ground = (x: number, z: number) => (interior || !ctx.hf ? 0 : ctx.hf.heightAt(x, z));

  for (const ch of region.chests) if (ch.area === areaId) buildChest(ctx, ch, ground, interior);
  let anyPickup = false;
  const sparkles: THREE.Object3D[] = [];
  for (const p of region.pickups) {
    if (p.area !== areaId) continue;
    sparkles.push(buildPickup(ctx, region, p, ground, interior));
    anyPickup = true;
  }
  if (sparkles.length) addSparkles(ctx, sparkles);
  for (const r of region.readables) if (r.area === areaId && !r.modelless) buildReadable(ctx, region, r, ground, interior, areaId);
  const idef = region.areas.find((a) => a.id === areaId)?.interior;
  const dgrid = idef?.dungeon ? parseDungeon(idef.dungeon) : null;
  for (const s of region.specials) if (s.area === areaId) buildSpecial(ctx, s, ground, interior, dgrid);
  buildTraps(region, areaId, ctx, ground);
  if (anyPickup || region.specials.some((s) => s.area === areaId && s.kind === 'pedestal')) {
    ctx.updaters.push((_dt, u) => updateItemMaterials(u.nightFactor, u.time));
  }
}

// ───────────────────────────── Truhen ─────────────────────────────

function finishGroup(sink: GeometrySink): THREE.Group {
  const g = sink.build();
  g.name = 'parts';
  return g;
}

function buildChest(ctx: BuildContext, ch: ChestDef, ground: (x: number, z: number) => number, interior: boolean): void {
  const mats = ctx.mats;
  const b2 = b2mats(mats);
  const W = mats.vertexColorWood;
  const M = b2.metal;
  const env = partEnv(mats);
  const [x, z] = ch.pos;
  const model = ch.model ?? 'chest';
  const stump = /stumpf/i.test(ch.name);
  const drift = /angespült|treibholz/i.test(ch.name);
  const rnd = rngFor(ch.id);
  // Bodenhöhe: Minimum unter der Grundfläche, damit nichts schwebt
  let gy = ground(x, z);
  if (!interior) for (const [dx, dz] of [[0.4, 0.3], [-0.4, 0.3], [0.4, -0.3], [-0.4, -0.3]]) gy = Math.min(gy, ground(x + dx, z + dz));
  const y = gy + (ch.y ?? 0);

  const group = new THREE.Group();
  group.name = ch.id;
  group.position.set(x, y, z);
  group.rotation.y = ch.rot;
  const body = new GeometrySink();
  const lidSink = new GeometrySink();
  const k = new Kit(body);
  const pivot = new THREE.Group();
  pivot.name = 'lid';
  const lk = new Kit(lidSink);
  let hw = 0.5;
  let hd = 0.32;
  let h = 0.7;

  if (stump) {
    // hohler Baumstumpf mit Wurzelanläufen, Deckel = bemooste Rindenplatte
    k.geo(stumpGeo(0.36, 0.62, 3, true), W, 0, 0, 0, 1, 1, 1, { keepColors: true });
    k.cylB(b2.soot, 0.25, 0.01, 0, 0.42, 0, { seg: 16, cast: false });
    for (let i = 0; i < 3; i++) k.geo(fernGeo(i), b2.leaf, Math.cos(i * 2 + 0.7) * 0.48, 0, Math.sin(i * 2 + 0.7) * 0.44, 0.6, 0.6, 0.6, { keepColors: true, ry: i * 2.2 });
    for (let i = 0; i < 4; i++) k.withDetail('fine').geo(mushroomGeo('#b3643a', '#e2d6bc', false), mats.vertexColor, 0.36 + 0.05 * (i % 2), 0.02 + i * 0.004, 0.16 - i * 0.09, 0.4, 0.4, 0.4, { keepColors: true, ry: i });
    pivot.position.set(0, 0.62, -0.36);
    lk.geo(barkLidGeo(), W, 0, 0, 0.36, 1, 1, 1, { keepColors: true });
    pivot.userData = { mode: 'hinge', openRotX: -1.6 };
    hw = hd = 0.5;
    h = 0.7;
  } else if (model === 'chest') {
    const iron = /eisen/i.test(ch.name);
    const old = /verwittert/i.test(ch.name);
    const wood = old ? '#8a7a64' : iron ? '#7a5032' : pick3(rnd, ['#a8744a', '#9a6a42', '#b07c50']);
    const look = { iron, interior: true, metal: old ? '#6a4a34' : '#45474a', lock: old ? '#8a6a3a' : '#b48d40' };
    const Wd = 0.95;
    const D = 0.56;
    const H = 0.44;
    chestBody(k, env, Wd, H, D, wood, look);
    pivot.position.set(0, H, -D / 2);
    chestLid(lk.at(0, 0, D / 2), env, Wd, D, shade(wood, 1.03), look);
    if (old) {
      for (const [mx, mz, s] of [[0.2, 0.1, 1], [-0.28, -0.05, 0.7]]) lk.geo(moundGeo(0.2, 0.13, 0.035, 1, 31), mats.vertexColor, mx, 0.055 + Math.sqrt(1 - ((mz * 2) / D) ** 2) * 0.15, D / 2 + mz, s, s, s, { keepColors: true, rx: mz * 2.2 });
      for (let i = 0; i < 4; i++) k.geo(strawTuftGeo(i), b2.leaf, -0.45 + i * 0.31, -0.02, 0.32, 0.9, 1.1, 0.9, { color: '#6e8a3c', ry: i * 1.7 });
    }
    pivot.userData = { mode: 'hinge', openRotX: -1.25 };
    hw = Wd / 2 + 0.03;
    hd = D / 2 + 0.03;
    h = H + 0.22;
  } else if (model === 'crate') {
    const wood = drift ? '#9a948a' : '#b8925e';
    const S = 0.72;
    const B = 0.64;
    const H = 0.62;
    crateAt(env, k, 0, 0, 0, B, 0, wood, true);
    if (drift) {
      // angespült: Tang, Netzrest mit Korken, Seepocken
      k.geo(netGeo(0.7, 0.5, 9, 7), mats.vertexColor, 0.08, B * 0.98, B / 2 + 0.02, 1, 1, 1, { keepColors: true, rx: 0.12 });
      for (let i = 0; i < 5; i++) k.geo(featherGeo(0.3 + i * 0.03, '#4c6236', '#2e4326'), mats.vertexColor, -0.3 + i * 0.13, 0.02, B / 2 + 0.05, 1, 1, 1, { keepColors: true, rx: 1.2 + i * 0.1, ry: i - 2 });
      for (let i = 0; i < 9; i++) k.withDetail('fine').part(GEO.cyl(7, 0.45), mats.vertexColor, -0.29 + rnd() * 0.2, 0.05 + rnd() * 0.22, B / 2 + 0.012, 0.014, 0.014, 0.014, { rx: Math.PI / 2, color: '#d9d2c2' });
    } else for (let i = 0; i < 6; i++) k.geo(strawTuftGeo(i), b2.strawVC, -0.18 + (i % 3) * 0.18, B - 0.16, -0.1 + Math.floor(i / 3) * 0.2, 1.1, 0.7, 1.1, { color: '#dcc27c', ry: i * 1.3 });
    pivot.position.set(0, B, -B / 2);
    for (let i = 0; i < 4; i++) lk.boxB(W, B + 0.03, 0.024, (B + 0.03) / 4 - 0.006, 0, 0, (i + 0.5) * ((B + 0.03) / 4) - 0.015, { color: shade(wood, 0.92 + ((i * 3) % 4) * 0.06) });
    for (const t of [0.1, B - 0.1]) lk.boxB(W, B - 0.02, 0.022, 0.06, 0, 0.023, t, { color: shade(wood, 0.72) });
    for (const sx of [-1, 1]) for (const t of [0.1, B - 0.1]) lk.withDetail('fine').sphere(M, 0.01, 0.006, 0.01, sx * (B / 2 - 0.05), 0.046, t, { color: '#4a4640', w: 6, h: 4 });
    pivot.userData = { mode: 'hinge', openRotX: -1.35 };
    hw = hd = S / 2 + 0.02;
    h = H + 0.05;
  } else if (model === 'barrel') {
    const R = 0.32;
    const H = 0.92;
    barrelAt(env, k, 0, 0, 0, { open: true, scale: 1.02, color: '#a06c42' });
    pivot.position.set(0, H, -0.25);
    lk.cylB(W, 0.24, 0.016, 0, -0.012, 0.25, { seg: 20, color: '#5c3c24' });
    for (let i = 0; i < 4; i++) lk.geo(discBoard(0.252, 4, i), W, 0, 0.008, 0.25, 1, 1, 1, { color: shade('#96653c', 0.9 + (i % 2) * 0.14) });
    lk.boxB(W, 0.4, 0.026, 0.055, 0, 0.012, 0.25, { color: '#6a4626' });
    lk.part(GEO.torus(0.16, 6, 16), M, 0, 0.044, 0.25, 0.045, 0.045, 0.045, { rx: Math.PI / 2 - 0.25, color: '#4a4844' });
    pivot.userData = { mode: 'hinge', openRotX: -1.5 };
    hw = hd = R;
    h = H;
  } else {
    // Sarkophag: lange Achse entlang lokal Z, Kopfende −Z
    const stone = '#b8b0a2';
    const Wd = 1.1;
    const L = 2.3;
    const H = 0.82;
    sarcophagusBody(k, env, Wd, L, H, stone);
    pivot.position.set(0, H, 0);
    sarcophagusLid(lk, env, Wd, L, stone);
    pivot.userData = { mode: 'slide', openOffset: new THREE.Vector3(0.62, 0.02, 0.35), openRotY: 0.28, openRotX: -0.0 };
    // leuchtender Runenkreis am Boden (statisch)
    new Kit(ctx.sink).at(x, y + 0.012, z, ch.rot).box(b2.runeCircle, 3.6, 0.002, 3.6, 0, 0, 0, { uv: 'keep', cast: false, recv: false });
    hw = Wd / 2 + 0.15;
    hd = L / 2 + 0.15;
    h = H + 0.4;
  }

  group.add(finishGroup(body));
  pivot.add(finishGroup(lidSink));
  group.add(pivot);
  // Vorhängeschloss (Kind 'lock'), solange die Truhe verschlossen ist (World.syncState blendet es aus)
  if (ch.lock && !stump) chestPadlock(group, mats, model === 'barrel' ? 0.32 : model === 'crate' ? 0.32 : hd - 0.03, model === 'chest' ? h - 0.14 : h - 0.05);
  ctx.root.add(group);
  ctx.handles[ch.id] = group;
  const tag = interior ? 'furniture' : 'prop';
  if (stump) ctx.colliders.push(circleCol(x, z, 0.45, y, y + h, tag, ch.id));
  else if (model === 'barrel') ctx.colliders.push(circleCol(x, z, hw, y, y + h, tag, ch.id));
  else ctx.colliders.push(boxCol(x, z, hw, hd, ch.rot, y, y + h, tag, ch.id));
  if (model !== 'sarcophagus' || interior) registerSurface(ctx, { x, z, hw: hw * 0.8, hd: hd * 0.8, rot: ch.rot, y: y + h });
}

function pick3(rnd: () => number, a: string[]): string {
  return a[Math.floor(rnd() * a.length) % a.length];
}

// ───────────────────────────── Aufsammelobjekte ─────────────────────────────

function buildPickup(ctx: BuildContext, region: RegionDef, p: PickupDef, ground: (x: number, z: number) => number, interior: boolean): THREE.Object3D {
  const def = ITEM_MAP[p.item];
  const [x, z] = p.pos;
  if (!def) {
    const o = new THREE.Object3D();
    o.visible = false;
    return o;
  }
  const g0 = ground(x, z);
  let y = g0 + (p.y ?? 0);
  if (interior) {
    y = snapToSurface(ctx, x, z, y);
  } else if ((p.y ?? 0) > 0.15) {
    const snapped = snapToSurface(ctx, x, z, y, 0.3);
    if (snapped === y) buildSupport(ctx, region, x, z, g0, p.y ?? 0, p.id);
    else y = snapped;
  }
  const group = new THREE.Group();
  group.name = p.id;
  group.position.set(x, y, z);
  group.rotation.y = hashUnit(p.id) * Math.PI * 2;
  group.add(createItemModel(def));
  const extra = Math.min(2, Math.max(0, p.qty - 1));
  const kind = def.worldModel ?? '';
  if (extra > 0 && ['generic', 'mushroom', 'herb', 'flower', 'moonwort', 'bottle', 'ingot', 'pearl'].includes(kind)) {
    for (let i = 0; i < extra; i++) {
      const m = createItemModel(def);
      const a = 1.3 + i * 2.2;
      m.position.set(Math.cos(a) * 0.14, 0, Math.sin(a) * 0.14);
      m.rotation.y = a * 1.7;
      group.add(m);
    }
  }
  ctx.root.add(group);
  ctx.handles[p.id] = group;
  return group;
}

/**
 * Dezentes Funkeln über Aufsammelobjekten (ein Points-Drawcall). Verschwindet automatisch, sobald das
 * Spiel das Handle entfernt (kein parent) oder unsichtbar schaltet.
 */
function addSparkles(ctx: BuildContext, groups: THREE.Object3D[]): void {
  const n = groups.length;
  const pos = new Float32Array(n * 3);
  const col = new Float32Array(n * 3);
  groups.forEach((g, i) => {
    pos[i * 3] = g.position.x;
    pos[i * 3 + 1] = g.position.y + 0.22;
    pos[i * 3 + 2] = g.position.z;
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const mat = new THREE.PointsMaterial({ size: 0.42, map: TX.sparkleTexture(), vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true });
  const pts = new THREE.Points(geo, mat);
  pts.name = 'pickup-sparkles';
  pts.frustumCulled = false;
  pts.renderOrder = 6;
  ctx.root.add(pts);
  const phase = groups.map((g) => hashUnit(g.name) * 20);
  ctx.updaters.push((_dt, u) => {
    for (let i = 0; i < n; i++) {
      const g = groups[i];
      let a = 0;
      if (g.parent && g.visible) {
        const s = Math.sin(u.time * 0.9 + phase[i]);
        a = 0.08 + Math.pow(Math.max(0, s), 14) * (0.9 + u.nightFactor * 0.4);
      }
      col[i * 3] = a;
      col[i * 3 + 1] = a * 0.92;
      col[i * 3 + 2] = a * 0.7;
    }
    geo.attributes.color.needsUpdate = true;
  });
}

/** Unterlage für ein erhöht liegendes Objekt ohne passende Fläche (Heuhaufen oder Kiste) */
function buildSupport(ctx: BuildContext, region: RegionDef, x: number, z: number, gy: number, h: number, seed: string): void {
  const b2 = b2mats(ctx.mats);
  const nearHay = region.props.some((pr) => pr.type === 'hay_bale' && Math.hypot(pr.pos[0] - x, pr.pos[1] - z) < 3.5);
  const k = new Kit(ctx.sink).at(x, gy, z, hashUnit(seed) * 3);
  if (nearHay) {
    k.geo(haystackGeo(1), b2.strawVC, 0, -0.04, 0, 0.72, (h + 0.1) / 1.7, 0.66, { keepColors: true, uvScale: 1.2 });
    for (let i = 0; i < 5; i++) k.geo(strawTuftGeo(i), b2.strawVC, Math.cos(i * 1.3) * 0.66, 0, Math.sin(i * 1.3) * 0.6, 1.3, 1, 1.3, { color: '#d8bc70', ry: i });
    ctx.colliders.push(circleCol(x, z, 0.7, gy, gy + h, 'prop'));
  } else {
    const W = ctx.mats.vertexColorWood;
    if (h > 0.35) crateAt(partEnv(ctx.mats), k.at(0, 0, 0, 0, h / 0.6), 0, 0, 0, 0.6, 0, '#b08a5a');
    else { k.boxB(W, 0.6, h - 0.04, 0.6, 0, 0, 0, { color: '#8a6438' }); for (let i = 0; i < 4; i++) k.boxB(W, 0.62, 0.035, 0.148, 0, h - 0.035, -0.23 + i * 0.154, { color: shade('#b08a5a', 0.9 + (i % 3) * 0.08) }); }
    ctx.colliders.push(boxCol(x, z, 0.3, 0.3, 0, gy, gy + h, 'prop'));
  }
}

// ───────────────────────────── Lesbares ─────────────────────────────

function buildReadable(ctx: BuildContext, region: RegionDef, r: ReadableDef, ground: (x: number, z: number) => number, interior: boolean, areaId: string): void {
  const mats = ctx.mats;
  const b2 = b2mats(mats);
  const env = partEnv(mats);
  const W = mats.vertexColorWood;
  const [x, z] = r.pos;
  const g0 = ground(x, z);
  const sink = new GeometrySink();
  const k = new Kit(sink);
  const group = new THREE.Group();
  group.name = r.id;
  let y = g0 + (r.y ?? 0);
  const tag = interior ? 'furniture' : 'prop';

  switch (r.kind) {
    case 'sign':
    case 'board': {
      if (/meilenstein/i.test(r.title)) {
        k.geo(headstoneGeo('round', '#d2cabb'), b2.rockVC, 0, 0, 0, 0.92, 1.06, 1.8, { keepColors: true });
        k.box(b2.engraved, 0.38, 0.4, 0.008, 0, 0.44, 0.147, { uv: 'keep', cast: false });
        for (let i = 0; i < 6; i++) { const a = i * 1.05 + 0.3; k.geo(blockGeo(0.17, 0.12, 0.13, i, '#a8a092', 1, 0.7), b2.rockVC, Math.cos(a) * 0.33, 0.01, Math.sin(a) * 0.22, 1, 1, 1, { keepColors: true, ry: a * 2, rz: 0.15 }); }
        ctx.colliders.push(circleCol(x, z, 0.32, g0, g0 + 0.9, tag, r.id));
      } else if (/bronze|plakette/i.test(r.title)) {
        bronzeStand(k, env);
        ctx.colliders.push(boxCol(x, z, 0.3, 0.2, r.rot, g0, g0 + 1.1, tag, r.id));
      } else {
        const warn = /warn|gesperrt/i.test(r.title + r.text.slice(0, 30));
        signPost(k, env, r.id);
        if (warn) {
          // Absperrbock daneben
          barrier(k.at(0.95, 0, 0.4, 0.3), env);
          const [bx, bz] = rotXZ(x, z, r.rot, 0.95, 0.4);
          ctx.colliders.push(boxCol(bx, bz, 0.9, 0.3, r.rot + 0.3, g0, g0 + 0.95, tag));
        }
        ctx.colliders.push(circleCol(x, z, 0.2, g0, g0 + 1.6, tag, r.id));
      }
      y = g0;
      break;
    }
    case 'tablet': {
      if ((r.y ?? 0) > 0.4) {
        // Wandtafel (Rückseite an −Z); vor rauer Felswand etwas abrücken
        if (region.areas.find((a) => a.id === areaId)?.interior?.walls === 'cave') {
          const [px, pz] = rotXZ(x, z, r.rot, 0, 0.3);
          group.userData.offset = [px - x, pz - z];
        }
        wallTablet(k, env);
        ctx.colliders.push(boxCol(...rotXZ(x, z, r.rot, 0, 0.07), 0.5, 0.08, r.rot, y - 0.4, y + 0.4, tag, r.id));
      } else {
        // freistehende Stele, leicht geneigt, bemoost
        k.boxB(b2.rockVC, 1.14, 0.14, 0.44, 0, -0.08, 0, { color: '#9c968a' });
        const kk = k.at(0, 0, 0, 0, 1, -0.05, 0.03);
        kk.geo(headstoneGeo('tablet', '#c4bfb2'), b2.rockVC, 0, -0.08, 0, 1.08, 0.95, 1.15, { keepColors: true });
        kk.box(b2.engraved, 0.76, 0.78, 0.008, 0, 0.56, 0.117, { uv: 'keep', cast: false });
        for (const [mx, mz, s] of [[-0.42, 0.2, 1], [0.46, 0.12, 1.3], [0.05, -0.24, 1.1]]) k.geo(moundGeo(0.2, 0.15, 0.08, 1, 33), mats.vertexColor, mx, 0.03, mz, s, 1, s, { keepColors: true });
        ctx.colliders.push(boxCol(x, z, 0.5, 0.15, r.rot, g0, g0 + 1.3, tag, r.id));
        y = g0;
      }
      break;
    }
    case 'book': {
      const interiorDef = region.areas.find((a) => a.id === areaId)?.interior;
      const lectern = interiorDef?.furniture.find((f) => f.type === 'lectern' && Math.hypot(f.pos[0] - x, f.pos[1] - z) < 0.45);
      if ((r.y ?? 0) < 0.3 && !lectern) {
        // eigenes Buchpult
        k.geo(turnedGeo([[0.19, 0], [0.19, 0.03], [0.14, 0.05], [0.055, 0.08], [0.045, 0.14], [0.062, 0.3], [0.05, 0.5], [0.036, 0.68], [0.05, 0.72], [0.036, 0.76], [0.044, 0.85], [0.08, 0.92]], 16, WOOD.dark), W, 0, 0, 0, 1, 1, 1, { keepColors: true });
        const lt = k.at(0, 0.92, 0, 0, 1, 0.3);
        lt.boxB(W, 0.54, 0.03, 0.42, 0, 0, 0, { color: WOOD.mid });
        lt.boxB(W, 0.54, 0.035, 0.022, 0, 0.02, 0.2, { color: WOOD.dark });
        openBook(k.at(0, 0.97, 0, 0, 1, 0.3), b2);
        ctx.colliders.push(circleCol(x, z, 0.25, g0, g0 + 1.0, tag, r.id));
      } else if (lectern) {
        y = g0 + 1.0;
        openBook(k.at(0, 0.02, 0, 0, 1, 0.32), b2);
        ctx.colliders.push(circleCol(x, z, 0.2, y - 0.1, y + 0.1, tag, r.id));
      } else {
        y = snapToSurface(ctx, x, z, y);
        openBook(k, b2);
        ctx.colliders.push(circleCol(x, z, 0.2, y - 0.05, y + 0.08, tag, r.id));
      }
      break;
    }
    case 'letter':
    default: {
      y = interior ? snapToSurface(ctx, x, z, y) : y;
      k.geo(curledSheet(), b2.paper, 0, 0.001, 0, 1, 1, 1, { uv: 'keep', ry: 0.2 });
      k.geo(turnedGeo([[0.02, 0], [0.021, 0.004], [0.017, 0.007], [0.012, 0.005], [0, 0.005]], 14, '#a01a1a'), b2.gloss, 0.05, 0.004, 0.08, 1.1, 1, 1, { keepColors: true });
      for (const a of [0.35, -0.3]) k.boxB(b2.fabricVC, 0.011, 0.001, 0.055, 0.05 + a * 0.03, 0.004, 0.108, { ry: a, color: '#8a2222', cast: false });
      ctx.colliders.push(circleCol(x, z, 0.15, y - 0.05, y + 0.05, tag, r.id));
    }
  }
  const off = (group.userData.offset as [number, number] | undefined) ?? [0, 0];
  group.position.set(x + off[0], y, z + off[1]);
  group.rotation.y = r.rot;
  group.add(finishGroup(sink));
  ctx.root.add(group);
  ctx.handles[r.id] = group;
}

function openBook(k: Kit, b2: ReturnType<typeof b2mats>): void {
  k.geo(openBookGeo('#5e2a1c'), b2.gloss, 0, 0, 0, 1.03, 1, 1.03, { keepColors: true });
  k.boxB(b2.fabricVC, 0.011, 0.0015, 0.24, 0.012, 0.041, 0.07, { color: '#a02020', rx: 0.02, rz: 0.1, cast: false });
}

// ───────────────────────────── Sonderobjekte ─────────────────────────────

function buildSpecial(ctx: BuildContext, s: SpecialDef, ground: (x: number, z: number) => number, interior: boolean, dgrid: DungeonGrid | null): void {
  if (buildDndSpecial(ctx, s, ground, interior, dgrid)) return;
  const [x, z] = s.pos;
  const gy = ground(x, z) + (s.y ?? 0);
  switch (s.kind) {
    case 'rune_stone':
    case 'brambles':
      return; // Modelle von Teil B1
    case 'pedestal': {
      templePedestal(new Kit(ctx.sink).at(x, gy, z, s.rot ?? 0), partEnv(ctx.mats));
      const marker = new THREE.Object3D();
      marker.name = s.id;
      marker.position.set(x, gy, z);
      ctx.root.add(marker);
      ctx.handles[s.id] = marker;
      const def = ITEM_MAP['amulet_star'];
      if (def) {
        const am = new THREE.Group();
        am.name = 'temple.amulet';
        const model = createItemModel(def);
        model.scale.setScalar(2.1);
        am.add(model);
        am.position.set(x, gy + 1.02, z);
        am.rotation.y = (s.rot ?? 0) + 0.4;
        am.visible = false;
        ctx.root.add(am);
        ctx.handles['temple.amulet'] = am;
        ctx.lights.push({ pos: new THREE.Vector3(x, gy + 1.3, z), color: 0x7ab8ff, intensity: 0.9, distance: 4.5, kind: 'magic', flicker: true, handle: 'temple.amulet' });
      }
      ctx.colliders.push(circleCol(x, z, 0.42, gy, gy + 1.05, interior ? 'furniture' : 'prop', s.id));
      return;
    }
    default: {
      // fountain/well/shrine/…: Modell kommt vom Prop/Möbel – nur Markierung für das Spiel
      if (!ctx.handles[s.id]) {
        const marker = new THREE.Object3D();
        marker.name = s.id;
        marker.position.set(x, gy, z);
        ctx.root.add(marker);
        ctx.handles[s.id] = marker;
      }
    }
  }
}

