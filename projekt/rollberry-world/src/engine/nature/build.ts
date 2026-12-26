import * as THREE from 'three';
import { damp } from '../../core/math';
import type { RegionDef } from '../../data/types';
import type { Heightfield } from '../../world/heightfield';
import type { AreaUpdateContext, BuiltArea, Collider } from '../types';
import { buildFieldDecals, buildPlazas, buildRoads, decalFade, DecalTiles, splitGeometryXZ } from './ground_decals';
import { ColliderIndex, getGroundInfo } from './ground';
import { GrassField } from './grass';
import { placeNature, TREE_VARIANTS, type Species } from './placement';
import {
  birchTree,
  bushGeometry,
  cabbageGeometry,
  fernGeometry,
  firTree,
  flowerGeometry,
  flowerSpikeGeometry,
  herbGeometry,
  leafyGeometry,
  mushroomGeometry,
  oakTree,
  reedGeometry,
  rockGeometry,
  stumpGeometry,
  wheatGeometry,
  type TreeGeo,
} from './plants';
import { qualityProfile, qualityRank, type QualityProfile } from '../quality';
import { SHADOW_PROXY_LAYER, ShadowCull, ViewCull } from './cull';
import { buildImpostorAtlas, createImpostorMaterial } from './impostor';
import { ScatterLayer } from './scatter';
import { buildTerrain } from './terrain';
import { fernTexture, wheatTexture } from './textures';
import { natureUniforms, type Quality } from './uniforms';
import { createVegMaterials, type VegMaterials, type VegOptions } from './vegmat';
import { LEAF_ALPHA, leafAtlas, leafTexture } from './leaves';
import { buildRiver } from './water';

export interface NatureArea extends BuiltArea {
  setQuality(q: Quality): void;
  /**
   * Lichtquelle, deren Schattenkamera die Schatten-Stellvertreter der Vegetation auswählt (Sonne/Mond).
   * Ohne Lichtquelle werfen Bäume/Büsche keine Schatten.
   */
  setShadowLight(light: THREE.DirectionalLight | null): void;
  /** Sicht-Prüfung (für Messungen abschaltbar) */
  readonly cull: ViewCull;
}

/**
 * Sichtweiten der Kleinvegetation bei „Hoch“ (m); andere Stufen skaliert mit `detailDistance` des Profils.
 * Bäume: Stufen aus dem Profil (`treeLod0`, `treeLod1`), danach Impostoren bis `treeFar`.
 */
const RANGES_HIGH: Record<string, number> = { bush: 95, fern: 48, rock: 70, flower: 52, mush: 34, reed: 75, stump: 60, crop: 110, veg: 64 };
const DETAIL_HIGH = 90;

function rangesFor(p: QualityProfile): Record<string, number> {
  const f = Math.min(1, p.detailDistance / DETAIL_HIGH);
  const out: Record<string, number> = {};
  for (const k of Object.keys(RANGES_HIGH)) out[k] = Math.round(RANGES_HIGH[k] * f);
  return out;
}

/**
 * Feinste Baumstufe (stärker unterteilte, verbeulte Laubbüschel, mehr Zweige) nur nah und nur bei der höchsten
 * Stufe (Figuren-Detailreichweite ≥ 14 m, d. h. „Hoch“); sonst 0 = nie. Schatten wirft weiter die volle Form.
 */
export const treeFine = (p: QualityProfile) => (p.characterDetailDistance >= 14 ? Math.round(p.treeLod0 * 0.45) : 0);
/** Bäume als Impostor bis hierhin (m); dahinter liegt fast nur noch Dunst (und das Gelände endet) */
export const treeFar = (p: QualityProfile) => Math.min(480, p.drawDistance * 0.55);
/** Bis hierhin (m) werfen Bäume einen Schatten mit ausgefranstem Laubrand, dahinter den ihrer deckenden Körper */
export const treeShadowNear = (p: QualityProfile) => Math.round(p.treeLod0 * 0.65);
/** Boden-Aufkleber (Wege, Platz, Felder) bis (m) */
export const decalFar = (p: QualityProfile) => Math.round(p.detailDistance * 2.9);
/** Busch: volle Form bis (Anteil der Sichtweite) */
const BUSH_LOD0 = 0.4;

interface SmallLayer {
  layer: ScatterLayer;
  kind: string;
  mats: VegMaterials;
  /** Schatten werfen nur bei hoher Qualität */
  shadowHigh: boolean;
}

/**
 * Baut die gesamte Natur des Außenbereichs: Terrain, Wege, Platz, Felder, Fluss, Bäume (Feinstufe nur „Hoch“ +
 * 2 LOD + Impostor), Büsche, Farne, Felsen, Blumen (Sternblüten und Blütenkerzen in Horsten), Pilze, Schilf,
 * Feldfrüchte und Gras um den Spieler.
 * `avoid` = Kollisionskörper der Gebäude/Requisiten (dort wächst nichts).
 */
export function buildNature(region: RegionDef, hf: Heightfield, avoid: Collider[], quality: Quality): NatureArea {
  const it = buildNatureSteps(region, hf, avoid, quality);
  let r = it.next();
  while (!r.done) r = it.next();
  return r.value;
}

/**
 * Wie `buildNature`, als Generator: Zwischen den großen Schritten (Bodeninfo, Gelände, Wege, Fluss, Baumformen,
 * Verteilung, Impostor-Atlas) kann der Aufrufer unterbrechen (Ladeanzeige, Eingaben). Liefert den Fortschritt 0 … 1.
 */
export function* buildNatureSteps(region: RegionDef, hf: Heightfield, avoid: Collider[], quality: Quality): Generator<number, NatureArea> {
  const t0 = performance.now();
  const root = new THREE.Group();
  root.name = 'nature';
  // alles hierunter ist statisch (Instanzen tragen ihre Weltmatrix selbst) → keine Matrix-Neuberechnung je Bild
  root.matrixAutoUpdate = false;
  const info = getGroundInfo(hf);
  const cidx = new ColliderIndex(avoid);
  yield 0.2;

  // ── Boden ──
  const terrain = buildTerrain(info, quality);
  root.add(terrain.group);
  yield 0.3;
  // Wege, Platz, Felder: in Kacheln, fern ausgeblendet (Gelände zeigt sie dort über die Vertexfarben)
  const decalMeshes = [buildRoads(hf), buildPlazas(hf), buildFieldDecals(hf)].filter((m): m is THREE.Mesh => !!m);
  const decals = new DecalTiles(decalMeshes, 80);
  const setDecalFar = (p: QualityProfile) => decalFade.value.set(decalFar(p) * 0.78, decalFar(p));
  setDecalFar(qualityProfile(quality));
  decals.setGloss(quality === 'ultra');
  root.add(decals.group);
  yield 0.4;
  // Fluss in 80-m-Kacheln (Frustum-Culling; das Band läuft quer durchs Tal)
  const river = buildRiver(hf);
  for (const g of splitGeometryXZ(river.geometry, 80)) {
    const m = new THREE.Mesh(g, river.material);
    m.name = river.name;
    m.renderOrder = river.renderOrder;
    m.receiveShadow = false;
    m.matrixAutoUpdate = false;
    m.updateMatrix();
    root.add(m);
  }

  // ── Geometrien ──
  const trees: Record<Species, TreeGeo[]> = {
    oak: Array.from({ length: TREE_VARIANTS }, (_, i) => oakTree(i + 1)),
    fir: Array.from({ length: TREE_VARIANTS }, (_, i) => firTree(i + 1)),
    birch: Array.from({ length: TREE_VARIANTS }, (_, i) => birchTree(i + 1)),
  };
  const rockBig = [rockGeometry(3, true), rockGeometry(8, true)];
  const footprint = rockBig.map((g) => {
    const b = g.boundingBox!;
    return Math.max(b.max.x, -b.min.x, b.max.z, -b.min.z);
  });
  yield 0.5;
  const placed = placeNature(info, cidx, trees, footprint);
  yield 0.6;

  // ── Materialien ──
  const camPos = new THREE.Vector3(0, 0, 0);
  const P0 = qualityProfile(quality);
  const R = rangesFor(P0);
  const fadeFor = (range: number) => ({ center: camPos, near: range * 0.72, far: range * 0.97 });
  // Laub, Nadeln und Borke liegen in einem Atlas: ein Material für alle Bäume (Alpha-Test, keine Sortierung)
  const leafMap = { map: leafTexture(), alphaTest: LEAF_ALPHA, side: THREE.DoubleSide };
  const treeMats = createVegMaterials({ key: 'tree', amp: 0.2, freq: 0.85, flutter: 0.045, tint: true, noFlip: true, translucency: 0.3 }, leafMap);
  const layers: ScatterLayer[] = [];
  const small: SmallLayer[] = [];

  // Bäume: feine Form (nur Hoch, nah) → volle Form → vereinfachte Form → Impostor (Atlas aus der feinen Form,
  // ohne WebGL gerastert)
  const species: Species[] = ['oak', 'fir', 'birch'];
  const atlas = buildImpostorAtlas(species.flatMap((sp) => trees[sp].map((t) => t.fine)), 128, 256, 4, leafAtlas());
  yield 0.85;
  const impostorMat = createImpostorMaterial(atlas, 0.3);
  const treeLayers: ScatterLayer[] = [];
  species.forEach((sp, si) => {
    for (let v = 0; v < TREE_VARIANTS; v++) {
      const items = placed.trees[sp][v];
      if (!items.length) continue;
      const layer = new ScatterLayer(
        `${sp}${v}`,
        items,
        [
          { geometry: trees[sp][v].fine, maxDist: treeFine(P0), castShadow: true },
          { geometry: trees[sp][v].lod0, maxDist: P0.treeLod0, castShadow: true },
          // vereinfachte Form: Schatten nur über den Stellvertreter (vereinfacht), selbst ohne Schattenempfang
          { geometry: trees[sp][v].lod1, maxDist: P0.treeLod1, castShadow: true, receiveShadow: false },
          { geometry: atlas.geometries[si * TREE_VARIANTS + v], maxDist: treeFar(P0), castShadow: false, material: impostorMat, receiveShadow: false },
        ],
        treeMats,
        { tint: true, step: 5, jitter: 0.07, nearFirst: 2, shadowDistance: P0.shadowDistance, shadowNear: treeShadowNear(P0), shadowGeometry: trees[sp][v].shadow, shadowFarGeometry: trees[sp][v].shadowFar },
      );
      layers.push(layer);
      treeLayers.push(layer);
    }
  });

  const addSmall = (
    kind: string,
    items: typeof placed.ferns,
    geometry: THREE.BufferGeometry,
    opts: Omit<VegOptions, 'fade' | 'key'>,
    params: THREE.MeshLambertMaterialParameters,
    shadowHigh: boolean,
    rangeKey: string,
  ) => {
    if (!items.length) return;
    const range = R[rangeKey];
    const mats = createVegMaterials({ key: kind, ...opts, fade: fadeFor(range) }, params);
    const castShadow = shadowHigh && qualityRank(quality) >= 2;
    const layer = new ScatterLayer(kind, items, [{ geometry, maxDist: range, castShadow }], mats, {
      tint: !!opts.tint,
      step: 3,
      shadowDistance: smallShadowRange(P0),
    });
    layers.push(layer);
    small.push({ layer, kind: rangeKey, mats, shadowHigh });
  };
  /** Kleinkram wirft Schatten nur in der Nähe (fern sind die Schatten wenige Pixel groß) */
  const smallShadowRange = (p: QualityProfile) => Math.min(p.shadowDistance, p.detailDistance * 0.5);

  // kahle, zertretene Stellen (Lager, Wolfsbau, Stollenvorplatz): kein Kleinbewuchs, kein Gras
  const bare = region.props.filter((p) => p.type === 'trampled_ground').map((p) => ({ x: p.pos[0], z: p.pos[1], r: p.scale ?? 6 }));
  const offBare = (items: typeof placed.ferns) =>
    bare.length ? items.filter((it) => !bare.some((b) => (it.x - b.x) ** 2 + (it.z - b.z) ** 2 < (b.r * 0.85) ** 2)) : items;
  placed.flowers = offBare(placed.flowers);
  placed.flowerSpikes = offBare(placed.flowerSpikes);
  placed.mushrooms = offBare(placed.mushrooms);
  placed.ferns = offBare(placed.ferns);
  placed.rocksSmall = offBare(placed.rocksSmall);

  // Büsche: zwei Stufen (volle Form nah, gröbere Ballen fern), Schatten fern mit der groben Form
  const bushLayers: { layer: ScatterLayer; mats: VegMaterials }[] = [];
  placed.bushes.forEach((items, i) => {
    if (!items.length) return;
    const range = R.bush;
    const mats = createVegMaterials({ key: `bush${i}`, amp: 0.06, freq: 1.1, flutter: 0.025, tint: true, noFlip: true, translucency: 0.25, fade: fadeFor(range) }, leafMap);
    const far = bushGeometry(i + 1, 0);
    const layer = new ScatterLayer(
      `bush${i}`,
      items,
      [
        { geometry: bushGeometry(i + 1, 1), maxDist: range * BUSH_LOD0, castShadow: qualityRank(quality) >= 2 },
        { geometry: far, maxDist: range, castShadow: qualityRank(quality) >= 2, receiveShadow: false },
      ],
      mats,
      { tint: true, step: 3, jitter: 0.08, shadowDistance: smallShadowRange(P0), shadowNear: 18, shadowFarGeometry: far },
    );
    layers.push(layer);
    bushLayers.push({ layer, mats });
  });
  addSmall('fern', placed.ferns, fernGeometry(1), { amp: 0.09, freq: 1.4, tint: true, noFlip: true }, { map: fernTexture(), alphaTest: 0.42, side: THREE.DoubleSide }, false, 'fern');
  // große Felsen: immer sichtbar (eine Stufe ohne Grenze), werfen Schatten
  const rockMats = createVegMaterials({ key: 'rock', amp: 0, stone: true }, {});
  const rockLayers: ScatterLayer[] = [];
  placed.rocksBig.forEach((items, i) => {
    if (!items.length) return;
    const layer = new ScatterLayer(`rockBig${i}`, items, [{ geometry: rockBig[i], maxDist: 42, castShadow: true }, { geometry: rockGeometry([3, 8][i], true, 3), maxDist: Infinity, castShadow: true }], rockMats, { step: 50, shadowDistance: P0.shadowDistance });
    layers.push(layer);
    rockLayers.push(layer);
  });
  addSmall('rockSmall', placed.rocksSmall, rockGeometry(5, false), { amp: 0, stone: true }, {}, true, 'rock');
  addSmall('flower', placed.flowers, flowerGeometry(1), { amp: 0.07, freq: 1.7, tint: true, noFlip: true }, { side: THREE.DoubleSide }, false, 'flower');
  addSmall('flowerSpike', placed.flowerSpikes, flowerSpikeGeometry(1), { amp: 0.09, freq: 1.5, tint: true, noFlip: true }, { side: THREE.DoubleSide }, false, 'flower');
  addSmall('mushroom', placed.mushrooms, mushroomGeometry(1), { amp: 0, tint: true }, {}, false, 'mush');
  addSmall('reed', placed.reeds, reedGeometry(1), { amp: 0.14, freq: 1.2, tint: true, noFlip: true }, { side: THREE.DoubleSide }, false, 'reed');
  addSmall('stump', placed.stumps, stumpGeometry(1), { amp: 0 }, {}, true, 'stump');
  addSmall('wheat', placed.wheat, wheatGeometry(), { amp: 0.12, freq: 1.25, tint: true, noFlip: true, clearView: 2.6, ao: 0.3 }, { map: wheatTexture(), alphaTest: 0.4, side: THREE.DoubleSide }, false, 'crop');
  addSmall('cabbage', placed.cabbage, cabbageGeometry(1), { amp: 0.02, tint: true }, { side: THREE.DoubleSide }, false, 'veg');
  addSmall('leafy', placed.leafy, leafyGeometry(1), { amp: 0.05, tint: true, noFlip: true }, { side: THREE.DoubleSide }, false, 'veg');
  addSmall('herb', placed.herbs, herbGeometry(1), { amp: 0.05, tint: true, noFlip: true }, { side: THREE.DoubleSide }, false, 'veg');

  for (const l of layers) {
    for (const m of l.meshes) root.add(m);
    if (l.shadowMesh) root.add(l.shadowMesh);
    if (l.shadowMeshFar) root.add(l.shadowMeshFar);
  }

  // ── Gras ──
  const grass = new GrassField(info, cidx, quality, bare);
  root.add(grass.mesh, grass.meshFar);

  // erste Verteilung um die Dorfmitte
  for (const l of layers) l.update(0, 0, true);

  let q = quality;
  let wind = 0.5;
  const windAngle = { v: 0.6 };
  const tmp = new THREE.Vector3();
  const view = new ViewCull();
  const shadowCull = new ShadowCull();
  let shadowLight: THREE.DirectionalLight | null = null;

  const setQuality = (nq: Quality) => {
    if (nq === q) return;
    q = nq;
    const P = qualityProfile(nq);
    const RR = rangesFor(P);
    for (const l of treeLayers) {
      l.setMaxDist(0, treeFine(P));
      l.setMaxDist(1, P.treeLod0);
      l.setMaxDist(2, P.treeLod1);
      l.setMaxDist(3, treeFar(P));
      l.setShadowRange(P.shadowDistance, treeShadowNear(P));
    }
    for (const l of rockLayers) l.setShadowRange(P.shadowDistance);
    for (const b of bushLayers) {
      b.layer.setMaxDist(0, RR.bush * BUSH_LOD0);
      b.layer.setMaxDist(1, RR.bush);
      b.mats.fadeUniform?.value.set(RR.bush * 0.72, RR.bush * 0.97);
      b.layer.setCastShadow(0, qualityRank(nq) >= 2);
      b.layer.setCastShadow(1, qualityRank(nq) >= 2);
      b.layer.setShadowRange(smallShadowRange(P));
    }
    for (const s of small) {
      const range = RR[s.kind];
      s.layer.setMaxDist(0, range);
      s.mats.fadeUniform?.value.set(range * 0.72, range * 0.97);
      s.layer.setCastShadow(0, s.shadowHigh && qualityRank(nq) >= 2);
      s.layer.setShadowRange(smallShadowRange(P));
    }
    grass.setQuality(nq);
    terrain.setQuality(nq);
    setDecalFar(P);
    decals.setGloss(nq === 'ultra');
  };

  const area: NatureArea = {
    root,
    colliders: placed.colliders,
    lights: [],
    smoke: [],
    doors: {},
    handles: {},
    groundAt: (x, z) => hf.walkHeightAt(x, z),
    update(dt: number, ctx: AreaUpdateContext) {
      const U = natureUniforms;
      U.uTime.value = ctx.time;
      wind = damp(wind, ctx.wind, 0.5, dt);
      U.uWind.value = wind;
      windAngle.v = 0.6 + Math.sin(ctx.time * 0.013) * 0.5 + Math.sin(ctx.time * 0.0047) * 0.4;
      U.uWindDir.value.set(Math.cos(windAngle.v), Math.sin(windAngle.v));
      ctx.camera.getWorldPosition(tmp);
      camPos.copy(tmp);
      view.update(ctx.camera);
      decals.update(tmp.x, tmp.z);
      shadowCull.update(shadowLight);
      for (const l of layers) {
        l.update(tmp.x, tmp.z, false, view);
        l.updateShadow(tmp.x, tmp.z, shadowCull);
      }
      grass.update(ctx.playerPos.x, ctx.playerPos.z, view);
    },
    setQuality,
    setShadowLight(light) {
      shadowLight = light;
      // Stellvertreter liegen auf Ebene 1: die Schattenkamera muss sie sehen (Ebene 0 bleibt aktiv)
      light?.shadow.camera.layers.enable(SHADOW_PROXY_LAYER);
    },
    cull: view,
    dispose() {
      root.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh && !(m as unknown as THREE.InstancedMesh).isInstancedMesh) {
          m.geometry.dispose();
          const mat = m.material as THREE.Material;
          mat.dispose();
        }
      });
      for (const l of layers) l.dispose();
      grass.dispose();
      terrain.dispose();
      decals.dispose();
      for (const s of small) {
        s.mats.material.dispose();
        s.mats.depth.dispose();
      }
      for (const b of bushLayers) {
        b.mats.material.dispose();
        b.mats.depth.dispose();
      }
      treeMats.material.dispose();
      treeMats.depth.dispose();
      impostorMat.dispose();
      atlas.albedo.dispose();
      atlas.normal.dispose();
      rockMats.material.dispose();
      rockMats.depth.dispose();
    },
  };
  (area as NatureArea & { stats?: unknown }).stats = {
    buildMs: Math.round(performance.now() - t0),
    trees: layers.filter((l) => /^(oak|fir|birch)/.test(l.name)).reduce((s, l) => s + l.count, 0),
    colliders: placed.colliders.length,
    layers: layers.map((l) => `${l.name}:${l.count}`).join(' '),
  };
  return area;
}
