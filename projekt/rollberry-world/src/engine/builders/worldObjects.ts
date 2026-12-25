import * as THREE from 'three';
import type { ChestDef, PickupDef, ReadableDef, RegionDef, SpecialDef } from '../../data/types';
import { ITEM_MAP } from '../../data/items';
import { GeometrySink, type BuildContext } from './sink';
import { Kit, GEO, b2mats, boxCol, circleCol, rotXZ, snapToSurface, rngFor, hashUnit, lp, rockGeo, shade, WOOD, registerSurface } from './b2_kit';
import { createItemModel, updateItemMaterials } from './itemModel';
import { buildDndSpecial, buildTraps, chestPadlock } from './dndObjects';
import { parseDungeon, type DungeonGrid } from '../../world/dungeon';
import * as TX from './b2_tex';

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
    // hohler Baumstumpf mit Wurzelansätzen, Deckel = bemooste Rindenplatte
    const bark = '#6a5440';
    k.geo(GEO.lathe('stump', lp(0.62, 0, 0.5, 0.12, 0.42, 0.3, 0.4, 0.62, 0.36, 0.66, 0.3, 0.62, 0.28, 0.4)), W, 0, 0, 0, 1, 1, 1, { color: bark });
    k.cylB(b2.soot, 0.29, 0.02, 0, 0.58, 0, { seg: 12 });
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + rnd() * 0.4;
      k.rod(W, Math.cos(a) * 0.35, 0.2, Math.sin(a) * 0.35, Math.cos(a) * 0.8, -0.05, Math.sin(a) * 0.8, 0.09, { color: shade(bark, 0.9), seg: 6 });
    }
    k.sphere(b2.leaf, 0.2, 0.06, 0.15, 0.25, 0.6, 0.12, { color: '#5a7a3a' });
    pivot.position.set(0, 0.64, -0.36);
    lk.cylB(W, 0.38, 0.06, 0, 0, 0.36, { color: '#7a6450', seg: 10 });
    lk.sphere(b2.leaf, 0.3, 0.05, 0.28, 0.02, 0.07, 0.34, { color: '#4e7034', w: 8, h: 4 });
    pivot.userData = { mode: 'hinge', openRotX: -1.6 };
    hw = hd = 0.5;
    h = 0.7;
  } else if (model === 'chest') {
    const iron = /eisen/i.test(ch.name);
    const old = /verwittert/i.test(ch.name);
    const wood = old ? '#8a7a64' : iron ? '#7a5032' : pick3(rnd, ['#a8744a', '#9a6a42', '#b07c50']);
    const metal = old ? '#5a4a3a' : '#4a4c50';
    const Wd = 0.95;
    const D = 0.56;
    const H = 0.44;
    k.boxB(W, Wd, H, D, 0, 0, 0, { color: wood });
    k.boxB(b2.soot, Wd - 0.1, 0.004, D - 0.1, 0, H, 0, { cast: false });
    for (const sx of [-1, 1]) {
      k.boxB(M, 0.06, H + 0.01, D + 0.02, sx * (Wd / 2 - 0.12), -0.005, 0, { color: metal });
      k.boxB(M, 0.03, 0.08, D + 0.02, sx * (Wd / 2 - 0.01), H - 0.08, 0, { color: metal });
      k.part(GEO.torus(0.18, 4, 10, Math.PI), M, sx * (Wd / 2 + 0.01), H * 0.62, 0, 0.06, 0.06, 0.06, { ry: Math.PI / 2, rz: Math.PI, color: metal });
    }
    if (iron) for (const yy of [0.06, H - 0.06]) k.boxB(M, Wd + 0.02, 0.04, D + 0.02, 0, yy - 0.02, 0, { color: metal });
    k.boxB(b2.metal, 0.14, 0.16, 0.03, 0, H - 0.2, D / 2 + 0.005, { color: '#b08a3a' });
    k.boxB(b2.unlit, 0.02, 0.05, 0.01, 0, H - 0.17, D / 2 + 0.02, { color: '#140c06' });
    pivot.position.set(0, H, -D / 2);
    const lidDome = 0.15;
    lk.boxB(W, Wd, 0.06, D, 0, 0, D / 2, { color: shade(wood, 0.95) });
    lk.part(halfCyl(), W, 0, 0.06, D / 2, lidDome, Wd, D / 2, { rz: Math.PI / 2, color: wood });
    for (const sx of [-1, 1]) lk.part(halfCyl(), M, sx * (Wd / 2 - 0.12), 0.06, D / 2, lidDome + 0.012, 0.065, D / 2 + 0.012, { rz: Math.PI / 2, color: metal });
    if (iron) lk.part(halfCyl(), M, 0, 0.06, D / 2, lidDome + 0.012, 0.065, D / 2 + 0.012, { rz: Math.PI / 2, color: metal });
    lk.boxB(M, 0.1, 0.1, 0.025, 0, -0.04, D + 0.005, { color: '#b08a3a' });
    if (old) lk.sphere(b2.leaf, 0.25, 0.04, 0.18, 0.15, 0.17, D / 2, { color: '#5a7a3a', w: 8, h: 4 });
    pivot.userData = { mode: 'hinge', openRotX: -1.25 };
    hw = Wd / 2 + 0.03;
    hd = D / 2 + 0.03;
    h = H + 0.22;
  } else if (model === 'crate') {
    const wood = drift ? '#9a948a' : '#b8925e';
    const slat = drift ? '#7a766c' : '#8a6438';
    const S = 0.72;
    const H = 0.62;
    k.boxB(W, S - 0.04, H - 0.02, S - 0.04, 0, 0, 0, { color: wood });
    k.boxB(b2.soot, S - 0.12, 0.004, S - 0.12, 0, H - 0.02, 0, { cast: false });
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) k.boxB(W, 0.07, H, 0.07, (sx * (S - 0.07)) / 2, 0, (sz * (S - 0.07)) / 2, { color: slat });
      k.boxB(W, S, 0.06, 0.03, 0, 0.04, (sx * S) / 2, { color: slat });
      k.boxB(W, 0.03, 0.06, S, (sx * S) / 2, 0.04, 0, { color: slat });
      k.rod(W, -S / 2 + 0.05, 0.08, (sx * S) / 2, S / 2 - 0.05, H - 0.06, (sx * S) / 2, 0.05, { d: 0.025, color: slat });
    }
    if (drift) {
      k.sphere(b2.leaf, 0.3, 0.05, 0.08, 0.1, 0.05, S / 2, { color: '#4a6a3a' });
      k.part(GEO.torus(0.12, 4, 12), W, -0.15, H * 0.6, S / 2 + 0.03, 0.12, 0.12, 0.12, { color: '#b89a6a' });
    }
    pivot.position.set(0, H - 0.02, -S / 2);
    lk.boxB(W, S, 0.05, S, 0, 0, S / 2, { color: shade(wood, 1.05) });
    for (const t of [0.12, 0.6]) lk.boxB(W, S + 0.01, 0.025, 0.07, 0, 0.05, t, { color: slat });
    if (!drift) lk.sphere(mats.vertexColor, 0.18, 0.04, 0.16, -0.1, 0.07, S * 0.5, { color: '#d8c080' });
    pivot.userData = { mode: 'hinge', openRotX: -1.35 };
    hw = hd = S / 2 + 0.02;
    h = H + 0.05;
  } else if (model === 'barrel') {
    const R = 0.32;
    const H = 0.92;
    k.geo(GEO.lathe('barrelChest', lp(0, 0, 0.27, 0, 0.32, 0.46, 0.27, 0.92, 0, 0.92), 16), W, 0, 0, 0, 1, 1, 1, { color: '#9a6a40' });
    k.cylB(b2.soot, 0.24, 0.004, 0, H, 0, { seg: 14, cast: false });
    for (const yy of [0.1, 0.32, 0.6, 0.82]) {
      const rr = 0.27 + 0.05 * Math.sin((yy / H) * Math.PI) + 0.006;
      k.cyl(M, rr, 0.035, 0, yy, 0, { seg: 16, open: true, color: '#3e3c3a' });
    }
    pivot.position.set(0, H, -0.27);
    lk.cylB(W, 0.265, 0.035, 0, 0, 0.27, { seg: 16, color: '#8a5c36' });
    lk.boxB(W, 0.42, 0.03, 0.06, 0, 0.035, 0.27, { color: '#6a4626' });
    lk.part(GEO.torus(0.2, 4, 10, Math.PI), M, 0, 0.065, 0.42, 0.04, 0.04, 0.04, { color: '#3e3c3a' });
    pivot.userData = { mode: 'hinge', openRotX: -1.5 };
    hw = hd = R;
    h = H;
  } else {
    // Sarkophag: lange Achse entlang lokal Z, Kopfende −Z
    const S = b2.ashlarVC;
    const stone = '#b8b0a2';
    const Wd = 1.1;
    const L = 2.3;
    const H = 0.82;
    k.boxB(S, Wd + 0.3, 0.16, L + 0.3, 0, 0, 0, { color: shade(stone, 0.82) });
    // hohler Trog: Wände, Boden, dunkles Inneres mit verhülltem Leichnam
    const wt = 0.13;
    for (const sx of [-1, 1]) k.boxB(S, wt, H - 0.16, L, sx * (Wd / 2 - wt / 2), 0.16, 0, { color: stone });
    for (const sz of [-1, 1]) k.boxB(S, Wd - 2 * wt, H - 0.16, wt, 0, 0.16, sz * (L / 2 - wt / 2), { color: stone });
    k.boxB(S, Wd - 2 * wt, 0.3, L - 2 * wt, 0, 0.16, 0, { color: shade(stone, 0.5) });
    k.boxB(b2.soot, Wd - 2 * wt - 0.01, 0.01, L - 2 * wt - 0.01, 0, 0.46, 0, { cast: false });
    k.sphere(b2.fabricVC, 0.3, 0.12, 0.85, 0, 0.5, 0.12, { color: '#8a8070' });
    k.sphere(b2.fabricVC, 0.13, 0.11, 0.15, 0, 0.53, -0.8, { color: '#9a907e' });
    k.sphere(b2.fabricVC, 0.22, 0.1, 0.3, 0, 0.53, -0.45, { color: '#8a8070' });
    k.boxB(S, Wd + 0.06, 0.08, L + 0.06, 0, 0.16, 0, { color: shade(stone, 0.9) });
    k.boxB(S, Wd + 0.06, 0.06, L + 0.06, 0, H - 0.06, 0, { color: shade(stone, 0.9) });
    for (const sx of [-1, 1]) {
      for (let i = 0; i < 3; i++) {
        const zz = -0.7 + i * 0.7;
        k.boxB(S, 0.03, 0.36, 0.5, sx * (Wd / 2 + 0.005), 0.3, zz, { color: shade(stone, 0.78) });
        k.boxB(b2.unlit, 0.01, 0.12, 0.12, sx * (Wd / 2 + 0.02), 0.42, zz, { color: '#4a7ac0', rx: Math.PI / 4 });
      }
    }
    // Lid
    pivot.position.set(0, H, 0);
    lk.boxB(S, Wd + 0.12, 0.14, L + 0.12, 0, 0, 0, { color: shade(stone, 1.05) });
    lk.boxB(S, Wd - 0.1, 0.05, L - 0.1, 0, 0.14, 0, { color: stone });
    // liegende Wächterfigur (stilisiert)
    lk.sphere(S, 0.13, 0.11, 0.14, 0, 0.24, -0.82, { color: shade(stone, 1.02) });
    lk.box(S, 0.42, 0.12, 0.9, 0, 0.24, -0.15, { color: shade(stone, 1.02) });
    lk.box(S, 0.32, 0.1, 0.6, 0, 0.23, 0.55, { color: shade(stone, 1.0) });
    lk.box(S, 0.08, 0.06, 0.95, 0, 0.32, 0.0, { color: shade(stone, 0.9) });
    lk.box(S, 0.24, 0.05, 0.05, 0, 0.32, -0.42, { color: shade(stone, 0.9) });
    // Sternsymbol (leuchtet schwach)
    for (let i = 0; i < 4; i++) lk.box(b2.unlit, 0.02, 0.01, 0.2, 0, 0.36, -0.38, { ry: (i * Math.PI) / 4, color: '#6aa8ff' });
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
  if (ch.lock && !stump) chestPadlock(group, mats, model === 'barrel' ? 0.32 : hd - 0.03, model === 'chest' ? h - 0.14 : h - 0.05);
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

function halfCyl(): THREE.BufferGeometry {
  return GEO.custom('halfcyl', () => new THREE.CylinderGeometry(1, 1, 1, 12, 1, false, 0, Math.PI));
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
    k.part(GEO.hemi(12, 5), b2.strawVC, 0, -0.05, 0, 0.75, h + 0.05, 0.65, { color: '#e0c880', uvScale: 1.2 });
    k.part(GEO.hemi(10, 4), b2.strawVC, 0.35, -0.05, 0.3, 0.45, h * 0.6, 0.4, { color: '#d8bc70', uvScale: 1.2 });
    ctx.colliders.push(circleCol(x, z, 0.7, gy, gy + h, 'prop'));
  } else {
    const W = ctx.mats.vertexColorWood;
    k.boxB(W, 0.6, h, 0.6, 0, 0, 0, { color: '#b08a5a' });
    k.boxB(W, 0.62, 0.05, 0.62, 0, h - 0.05, 0, { color: '#8a6438' });
    ctx.colliders.push(boxCol(x, z, 0.3, 0.3, 0, gy, gy + h, 'prop'));
  }
}

// ───────────────────────────── Lesbares ─────────────────────────────

function buildReadable(ctx: BuildContext, region: RegionDef, r: ReadableDef, ground: (x: number, z: number) => number, interior: boolean, areaId: string): void {
  const mats = ctx.mats;
  const b2 = b2mats(mats);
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
        const S = b2.rockVC;
        k.boxB(S, 0.5, 0.75, 0.28, 0, -0.1, 0, { color: '#d8d0c0' });
        k.part(halfCyl(), S, 0, 0.65, 0, 0.25, 0.28, 0.25, { rz: Math.PI / 2, ry: Math.PI / 2, color: '#d8d0c0' });
        k.box(b2.engraved, 0.38, 0.4, 0.01, 0, 0.42, 0.142, { uv: 'keep' });
        k.sphere(b2.leaf, 0.2, 0.06, 0.16, 0.1, 0.02, 0.1, { color: '#5a7a3a' });
        ctx.colliders.push(circleCol(x, z, 0.32, g0, g0 + 0.9, tag, r.id));
      } else if (/bronze|plakette/i.test(r.title)) {
        const S = b2.ashlarVC;
        k.boxB(S, 0.6, 0.12, 0.4, 0, -0.05, 0, { color: '#b0a898' });
        k.boxB(S, 0.46, 0.95, 0.26, 0, 0.05, 0, { color: '#c8c0b2', rx: 0 });
        k.boxB(S, 0.52, 0.08, 0.3, 0, 1.0, 0, { color: '#b0a898' });
        k.box(b2.brass, 0.36, 0.42, 0.02, 0, 0.62, 0.135, { color: '#c09040' });
        k.box(b2.metal, 0.3, 0.02, 0.022, 0, 0.74, 0.137, { color: '#5a4020' });
        k.box(b2.metal, 0.3, 0.02, 0.022, 0, 0.66, 0.137, { color: '#5a4020' });
        k.box(b2.metal, 0.26, 0.02, 0.022, 0, 0.58, 0.137, { color: '#5a4020' });
        k.box(b2.metal, 0.3, 0.02, 0.022, 0, 0.5, 0.137, { color: '#5a4020' });
        ctx.colliders.push(boxCol(x, z, 0.3, 0.2, r.rot, g0, g0 + 1.1, tag, r.id));
      } else {
        const warn = /warn|gesperrt/i.test(r.title + r.text.slice(0, 30));
        k.boxB(W, 0.11, 1.75, 0.11, 0, -0.25, -0.04, { color: WOOD.dark });
        k.box(b2.signText, 0.8, 0.46, 0.045, 0, 1.18, 0.04, { uv: 'keep' });
        k.box(W, 0.88, 0.05, 0.06, 0, 1.43, 0.04, { color: WOOD.dark });
        k.box(W, 0.88, 0.05, 0.06, 0, 0.93, 0.04, { color: WOOD.dark });
        k.part(GEO.cyl(4, 0), W, 0, 1.58, -0.04, 0.12, 0.14, 0.12, { ry: Math.PI / 4, color: WOOD.black });
        if (warn) {
          // Absperrbock daneben
          const bk = k.at(0.95, 0, 0.4, 0.3);
          for (const s of [-1, 1]) {
            bk.rod(W, s * 0.8, 0, -0.25, s * 0.8, 0.85, 0, 0.07, { color: WOOD.dark });
            bk.rod(W, s * 0.8, 0, 0.25, s * 0.8, 0.85, 0, 0.07, { color: WOOD.dark });
          }
          for (let i = 0; i < 6; i++) bk.box(W, 0.29, 0.14, 0.05, -0.72 + i * 0.29, 0.82, 0.02, { color: i % 2 ? '#e8e0d0' : '#a83a2a' });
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
        k.box(b2.ashlarVC, 0.95, 0.68, 0.1, 0, 0, 0.05, { color: '#a8a296' });
        k.box(b2.engraved, 0.8, 0.54, 0.012, 0, 0, 0.105, { uv: 'keep' });
        k.box(b2.ashlarVC, 1.05, 0.08, 0.14, 0, -0.38, 0.07, { color: '#8a857a' });
        k.box(b2.ashlarVC, 1.05, 0.08, 0.14, 0, 0.38, 0.07, { color: '#8a857a' });
        ctx.colliders.push(boxCol(...rotXZ(x, z, r.rot, 0, 0.07), 0.5, 0.08, r.rot, y - 0.4, y + 0.4, tag, r.id));
      } else {
        // freistehende Stele, leicht geneigt, bemoost
        const kk = k.at(0, 0, 0, 0, 1, -0.05, 0.03);
        kk.boxB(b2.rockVC, 0.95, 1.1, 0.24, 0, -0.15, 0, { color: '#c8c4b8' });
        kk.part(halfCyl(), b2.rockVC, 0, 0.95, 0, 0.3, 0.24, 0.475, { rz: Math.PI / 2, ry: Math.PI / 2, color: '#c8c4b8' });
        kk.box(b2.engraved, 0.78, 0.8, 0.012, 0, 0.55, 0.122, { uv: 'keep' });
        kk.geo(rockGeo(410, 1, 0.3), b2.leaf, -0.18, 1.12, 0.02, 0.28, 0.05, 0.15, { color: '#5a7a3a' });
        kk.sphere(b2.leaf, 0.3, 0.08, 0.2, 0.25, 0.0, 0.12, { color: '#4e6e34' });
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
        k.cylB(W, 0.05, 0.9, 0, 0, 0, { color: WOOD.dark, seg: 8 });
        k.boxB(W, 0.4, 0.04, 0.4, 0, 0, 0, { color: WOOD.dark });
        k.at(0, 0.92, 0, 0, 1, 0.3).boxB(W, 0.5, 0.04, 0.4, 0, 0, 0, { color: WOOD.mid });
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
      k.boxB(b2.paper, 0.22, 0.004, 0.3, 0, 0, 0, { uv: 'keep', ry: 0.2 });
      k.cylB(b2.gloss, 0.02, 0.008, 0.05, 0.004, 0.08, { color: '#a01a1a', seg: 10 });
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
  k.boxB(b2.fabricVC, 0.46, 0.014, 0.32, 0, 0, 0, { color: '#5a2a1a' });
  for (const s of [-1, 1]) {
    k.boxB(b2.paper, 0.21, 0.03, 0.29, s * 0.108, 0.012, 0, { uv: 'keep', rz: s * -0.07 });
  }
  k.box(b2.fabricVC, 0.01, 0.002, 0.2, 0.02, 0.05, 0.1, { color: '#a02020', rz: 0.3 });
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
      const b2 = b2mats(ctx.mats);
      const k = new Kit(ctx.sink).at(x, gy, z, s.rot ?? 0);
      const S = b2.ashlarVC;
      const stone = '#d8d0c0';
      k.cylB(S, 0.42, 0.12, 0, 0, 0, { seg: 8, color: shade(stone, 0.85) });
      k.cylB(S, 0.34, 0.1, 0, 0.12, 0, { seg: 8, color: shade(stone, 0.92) });
      k.cylB(S, 0.22, 0.62, 0, 0.22, 0, { seg: 8, color: stone, top: 0.85 });
      k.cylB(S, 0.32, 0.1, 0, 0.84, 0, { seg: 8, color: shade(stone, 0.92) });
      k.cylB(b2mats(ctx.mats).gold, 0.325, 0.025, 0, 0.88, 0, { seg: 8 });
      // Kissen
      k.part(GEO.sphere(10, 6), b2.fabricVC, 0, 0.96, 0, 0.24, 0.06, 0.2, { color: '#2a3a7a' });
      for (const [dx, dz] of [[-0.2, -0.16], [0.2, -0.16], [-0.2, 0.16], [0.2, 0.16]]) k.sphere(b2mats(ctx.mats).gold, 0.02, 0.03, 0.02, dx, 0.96, dz);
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

void rockGeo;
