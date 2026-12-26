import * as THREE from 'three';
import { activeBuildAtlas, createBuildAtlasShell, setActiveBuildAtlas } from './builders/atlas';
import { extractAtlasData } from './builders/atlasData';
import { ATLAS_TEXTURE_KEYS } from './builders/libraryTextures';
import { skipHiddenChildMatrices } from './matrixSkip';
import { sections } from './perf/sections';
import { getItem, hasItemDef } from '../data/items';
import type { Effect, InteriorDef, RegionDef, SpecialDef, Vec2 } from '../data/types';
import { OFFSTAGE_AREA } from '../data/world';
import type { DroppedItem, GameState } from '../systems/state';
import { CollisionWorld } from '../world/collision';
import { dungeonPathOptions, geodesicDistances, nearestFloorCell, parseDungeon, type DungeonGrid } from '../world/dungeon';
import { areaColliders } from '../world/footprints';
import { createHeightfield, type Heightfield } from '../world/heightfield';
import { NavGraph } from '../world/navigation';
import { GridPathfinder, type GridPathOptions } from '../world/pathgrid';
import { buildInterior, buildSettlementSliced, createItemModel, createMaterialLibrary, updateItemMaterials, type MaterialLibrary } from './builders';
import { AnimalSystem } from './animals';
import { EnvironmentLight } from './envLight';
import { enableShadowProxies } from './character/shadowProxy';
import { LightPool, ShadowScheduler } from './graphics';
import { WalkSurfaces } from '../world/walk';
import { qualityProfile, qualityRank } from './quality';
import { buildNatureSteps, SkySystem, SmokeSystem, type NatureArea } from './nature';
import { ensureGround, fillGround, setGroundQuality } from './nature/groundTex';
import type { Quality } from './nature/uniforms';
import type { AreaUpdateContext, BuiltArea, LightAnchor } from './types';
import { paintMap } from './mapPainter';

export interface AreaRuntime {
  id: string;
  kind: 'exterior' | 'interior';
  name: string;
  interior?: InteriorDef;
  built: BuiltArea;
  collision: CollisionWorld;
  /** Gruppe für abgelegte Gegenstände */
  dropped: THREE.Group;
  groundAt: (x: number, z: number) => number;
  /** begehbare Flächen dieses Bereichs (Stufen, Treppen, Podeste) – fließen in `groundAt` ein */
  walk: WalkSurfaces;
  /**
   * Wegsuche für Kreaturen (Raster-A* mit Glättung, berücksichtigt den aktuellen Kollisionsstand inkl.
   * geschalteter Hindernisse). Ergebnis: Wegpunkte OHNE Startpunkt (y = Bodenhöhe), letzter Punkt = Ziel bzw.
   * nächster erreichbarer Punkt am Ziel, falls das Ziel blockiert ist; `null`, wenn es keinen Weg gibt.
   * Dungeon: Raster 1 m auf den Gangmitten; Innenräume: Raumraster 0,5 m; außen: Spielfeld, Raster 1 m (ohne Wasser).
   */
  findPath?(from: { x: number; z: number }, to: { x: number; z: number }, radius: number): THREE.Vector3[] | null;
  /** Dungeon-Raster (nur Bereiche mit `InteriorDef.dungeon`) */
  dungeon?: DungeonGrid;
}

const INTERIOR_AMBIENT: Record<InteriorDef['ambient'], number> = {
  tavern: 0x8a6a50,
  shop: 0x8a7a64,
  forge: 0x7a5a48,
  herbs: 0x6a7a60,
  temple: 0x8a90a8,
  home: 0x8a7058,
  hall: 0x8a7a68,
  crypt: 0x404a6a,
  mine: 0x7a6a56,
};

const nextFrame = () => new Promise<void>((r) => requestAnimationFrame(() => r()));

/**
 * Verwaltet die räumlichen Bereiche einer Region: Außenbereich (Siedlung + Natur + Himmel),
 * Innenräume (bei Bedarf gebaut), Kollision, Navigation, Lichter und den sichtbaren Weltzustand.
 */
export class World {
  readonly hf: Heightfield;
  readonly mats: MaterialLibrary;
  sky!: SkySystem;
  settlement!: BuiltArea;
  nature!: NatureArea;
  smoke!: SmokeSystem;
  animals!: AnimalSystem;
  readonly nav: NavGraph;
  readonly lightPool: LightPool;
  /** Schattenkarte der Sonne nur bei Bedarf neu zeichnen (Bewegung, Lichtwechsel, bewegte Figuren) */
  readonly shadows: ShadowScheduler;
  readonly exteriorId: string;
  private areas = new Map<string, AreaRuntime>();
  activeId = '';
  private droppedModels = new Map<string, THREE.Object3D>();
  private doorAnims: { pivot: THREE.Object3D; from: number; to: number; t: number; dur: number; done?: () => void }[] = [];
  private lidAnims: { lid: THREE.Object3D; t: number; dur: number; open: boolean }[] = [];
  private quality: Quality;
  /**
   * Zellgröße (m) der Detailstufen statischer Geometrie: fein, wenn der Browser Mehrfach-Zeichnen kann
   * (`WEBGL_multi_draw` → ein Drawcall je Material), sonst gröber (three zeichnet die Abschnitte dann einzeln).
   */
  private readonly lodCell: number;
  /** Jede Region hat ihre eigene Szene; das Spiel rendert die Szene der aktuellen Region. */
  readonly scene = new THREE.Scene();

  constructor(private renderer: THREE.WebGLRenderer, readonly region: RegionDef, quality: Quality) {
    this.quality = quality;
    // ausgeblendete Bereiche (im Innenraum das ganze Dorf) nicht jedes Bild durchrechnen; beim Einblenden erneuert
    // `setActiveArea` die Matrizen ohnehin vollständig
    skipHiddenChildMatrices(this.scene);
    this.hf = createHeightfield(region.terrain);
    this.mats = createMaterialLibrary(quality);
    // gemeinsames Material für einfache statische Teile (Texturfeld aller Bautexturen, siehe builders/atlas.ts)
    // (`?atlas=0` schaltet ihn für Vergleiche ab)
    const atlasOff = typeof location !== 'undefined' && new URLSearchParams(location.search).get('atlas') === '0';
    if (!activeBuildAtlas() && !atlasOff && typeof document !== 'undefined') {
      // Zuordnung sofort (Bauteile werden schon zusammengeführt), Pixel sobald die Bautexturen fertig sind
      const shell = createBuildAtlasShell(this.mats.texturePairs, ATLAS_TEXTURE_KEYS);
      const p = qualityProfile(quality);
      shell.setDetail(p.surfaceDetail, p.anisotropy);
      setActiveBuildAtlas(shell);
      const lib = this.mats;
      this.atlasReady = lib.ready.then(() => {
        type Src = CanvasImageSource & { width: number; height: number };
        const data = lib.atlasData ?? extractAtlasData(lib.texturePairs.map((p) => ({ map: p.map.image as Src, bump: p.bump.image as Src })));
        if (data) shell.fill(data, lib.detailData);
        // ohne Pixel kein Atlas: neu gebaute Bereiche nutzen dann wieder ihre Einzelmaterialien
        else if (activeBuildAtlas() === shell) setActiveBuildAtlas(null);
      });
    }
    // Pflaster und Bodenstruktur ebenso: Pixel aus dem Worker, sonst hier erzeugen
    setGroundQuality(qualityRank(quality) >= 2, qualityProfile(quality).anisotropy);
    if (typeof document !== 'undefined') {
      const lib = this.mats;
      this.groundReady = lib.ready.then(() => (lib.groundData ? fillGround(lib.groundData) : ensureGround()));
    }
    this.exteriorId = region.areas.find((a) => a.kind === 'exterior')!.id;
    // Navigationsgraph aus datengetriebenen Grundrissen (unabhängig vom Rendering, getestet in tests/navigation.test.ts)
    const navCollision = new Map<string, CollisionWorld>();
    const collisionByArea = (area: string) => {
      if (area === OFFSTAGE_AREA) return null;
      let cw = navCollision.get(area);
      if (!cw) {
        cw = new CollisionWorld(areaColliders(region, area));
        navCollision.set(area, cw);
      }
      return cw;
    };
    this.nav = new NavGraph(region.navNodes, region.navLinks ?? [], collisionByArea);
    // Pool so groß wie das größte Lichterbudget aller Stufen; aktiv sind je Qualität `pointLights`
    const poolSize = Math.max(qualityProfile('ultra').pointLights, qualityProfile('high').pointLights, qualityProfile('medium').pointLights, qualityProfile('low').pointLights);
    this.lightPool = new LightPool(this.scene, poolSize);
    this.shadows = new ShadowScheduler();
    this.lodCell = renderer.extensions?.has?.('WEBGL_multi_draw') ? 16 : 40;
  }

  /** Detailstufen eines gebauten Bereichs an Qualität und Schattenplaner anbinden */
  private attachLod(built: BuiltArea): void {
    const lod = built.lod;
    if (!lod) return;
    lod.setQuality(this.quality);
    lod.onShadowCastersChanged = () => this.shadows.invalidate();
  }

  async build(progress: (p: number, text: string) => void): Promise<void> {
    progress(0.05, 'Der Himmel über dem Tal wird gemalt …');
    await nextFrame();
    this.sky = new SkySystem(this.scene, this.renderer);
    this.sky.setQuality(this.quality);
    progress(0.15, 'Fachwerk wird gezimmert …');
    await nextFrame();
    this.settlement = await buildSettlementSliced(this.region, this.hf, this.mats, this.exteriorId, this.lodCell, nextFrame, (f) => progress(0.15 + 0.35 * f, 'Fachwerk wird gezimmert …'));
    this.attachLod(this.settlement);
    progress(0.5, 'Bäume wachsen im Dämmerwald …');
    await nextFrame();
    {
      // in Zeitscheiben (Ladeanzeige bleibt lebendig, Worker-Ergebnisse kommen dazwischen an)
      const it = buildNatureSteps(this.region, this.hf, this.settlement.colliders, this.quality);
      let t = performance.now();
      let r = it.next();
      while (!r.done) {
        if (performance.now() - t > 200) {
          progress(0.5 + 0.3 * r.value, 'Bäume wachsen im Dämmerwald …');
          await nextFrame();
          t = performance.now();
        }
        r = it.next();
      }
      this.nature = r.value;
    }
    this.nature.setShadowLight(this.sky.sun);
    enableShadowProxies(this.sky.near);
    progress(0.8, 'Kaminfeuer werden entzündet …');
    await nextFrame();
    this.smoke = new SmokeSystem(this.settlement.smoke);
    this.smoke.setQuality(this.quality);
    this.lightPool.setMax(qualityProfile(this.quality).pointLights);
    this.shadows.setQuality(this.quality);
    const extGroup = new THREE.Group();
    extGroup.name = 'exterior';
    extGroup.add(this.settlement.root, this.nature.root, this.smoke.object);
    this.animals = new AnimalSystem(this.hf, this.region.herds ?? []);
    extGroup.add(this.animals.group);
    for (const r of this.animals.roots()) this.shadows.track(r);
    const dropped = new THREE.Group();
    extGroup.add(dropped);
    this.scene.add(extGroup);
    const collision = new CollisionWorld([...this.settlement.colliders, ...this.nature.colliders]);
    const hf = this.hf;
    const extWalk = new WalkSurfaces(this.settlement.walk ?? []);
    const extHandles = handleQuery(this.settlement);
    const ext: AreaRuntime = {
      id: this.exteriorId,
      kind: 'exterior',
      name: this.region.areas.find((a) => a.id === this.exteriorId)!.name,
      built: { ...this.settlement, root: extGroup as THREE.Group },
      collision,
      dropped,
      groundAt: (x, z) => extWalk.heightAt(x, z, hf.walkHeightAt(x, z), extHandles),
      walk: extWalk,
    };
    const pe = this.region.terrain.playExtent;
    ext.findPath = pathFinder(ext, (r) => ({
      minX: -pe, minZ: -pe, maxX: pe, maxZ: pe, step: 1,
      free: (x, z) => hf.waterDepthAt(x, z) < 0.35 && !collision.circleOverlaps(x, z, r),
      clear: (ax, az, bx, bz) => {
        if (!collision.segmentClear(ax, az, bx, bz, r)) return false;
        const n = Math.ceil(Math.hypot(bx - ax, bz - az));
        for (let i = 1; i < n; i++) if (hf.waterDepthAt(ax + ((bx - ax) * i) / n, az + ((bz - az) * i) / n) >= 0.35) return false;
        return true;
      },
    }));
    this.areas.set(this.exteriorId, ext);
    progress(0.9, 'Die Bewohner erwachen …');
    await nextFrame();
    // Bautexturen (Worker) müssen vor dem ersten Bild da sein – meist sind sie es längst
    await this.mats.ready;
    await Promise.all([this.atlasReady, this.groundReady]);
  }

  /** Atlas-Pixel übernommen (oder kein Atlas) */
  private atlasReady: Promise<void> = Promise.resolve();
  private groundReady: Promise<void> = Promise.resolve();

  /** Baut einen Innenraum bei Bedarf */
  ensureArea(areaId: string): AreaRuntime | null {
    const existing = this.areas.get(areaId);
    if (existing) return existing;
    const def = this.region.areas.find((a) => a.id === areaId);
    if (!def || def.kind !== 'interior' || !def.interior) return null;
    const built = buildInterior(this.region, areaId, this.mats, this.lodCell, this.quality);
    this.attachLod(built);
    const dropped = new THREE.Group();
    built.root.add(dropped);
    built.root.visible = false;
    this.scene.add(built.root);
    built.root.updateMatrixWorld(true);
    built.root.matrixWorldAutoUpdate = false;
    const base = built.groundAt ?? (() => 0);
    const walk = new WalkSurfaces(built.walk ?? []);
    const handles = handleQuery(built);
    const ground = (x: number, z: number) => walk.heightAt(x, z, base(x, z), handles);
    const collision = new CollisionWorld(built.colliders);
    const rt: AreaRuntime = {
      id: areaId,
      kind: 'interior',
      name: def.name,
      interior: def.interior,
      built,
      collision,
      dropped,
      groundAt: ground,
      walk,
    };
    const layout = def.interior.dungeon;
    if (layout) {
      const grid = parseDungeon(layout);
      rt.dungeon = grid;
      rt.findPath = pathFinder(rt, (r) => dungeonPathOptions(grid, collision, r));
    } else {
      const [w, d] = def.interior.size;
      rt.findPath = pathFinder(rt, (r) => ({
        minX: -w / 2, minZ: -d / 2, maxX: w / 2, maxZ: d / 2, step: 0.5,
        free: (x, z) => !collision.circleOverlaps(x, z, r),
        clear: (ax, az, bx, bz) => collision.segmentClear(ax, az, bx, bz, r),
      }));
    }
    this.areas.set(areaId, rt);
    return rt;
  }

  area(areaId: string): AreaRuntime | null {
    return this.areas.get(areaId) ?? this.ensureArea(areaId);
  }

  /** Bereich nur zurückgeben, wenn er bereits gebaut ist (baut nichts nach) */
  peekArea(areaId: string): AreaRuntime | null {
    return this.areas.get(areaId) ?? null;
  }

  get active(): AreaRuntime {
    return this.areas.get(this.activeId)!;
  }

  isKnownArea(areaId: string): boolean {
    return this.region.areas.some((a) => a.id === areaId);
  }

  setActiveArea(areaId: string): AreaRuntime {
    const target = this.area(areaId);
    if (!target) throw new Error(`Unbekannter Bereich ${areaId}`);
    for (const a of this.areas.values()) {
      const on = a.id === areaId;
      a.built.root.visible = on;
      // Matrizen verborgener Bereiche nicht jedes Bild neu berechnen (spart Szenen-Durchlauf)
      a.built.root.matrixWorldAutoUpdate = on;
      if (on) a.built.root.updateMatrixWorld(true);
    }
    this.activeId = areaId;
    if (target.kind === 'interior') {
      const kind = target.interior!.ambient;
      this.sky.setInterior(true, INTERIOR_AMBIENT[kind], kind === 'crypt' || kind === 'mine' ? 0 : 1);
    } else {
      this.sky.setInterior(false);
    }
    this.lightPool.clear();
    this.shadows.invalidate();
    return target;
  }

  /**
   * Shader vorkompilieren (gegen Ruckler beim ersten Bild bzw. beim Betreten eines Bereichs): die Materialien aller
   * gebauten Bereiche (auch verborgener Objekte) werden mit `compileAsync` (paralleles Kompilieren, falls der Treiber
   * es kann) übersetzt. `extra`: weitere Objekte, die später in die Szene kommen (Spielfigur, Kreaturen).
   * `target`: Renderziel der Nachbearbeitung (`graphics.post.compileTarget()`), sonst Bildschirm.
   * Schatten-Tiefenmaterialien entstehen erst beim ersten Schattenbild – danach ein Bild hinter dem
   * Ladebildschirm rendern (`graphics.render(...)`).
   */
  async precompile(renderer: THREE.WebGLRenderer, camera: THREE.Camera, extra: THREE.Object3D[] = [], target: THREE.WebGLRenderTarget | null = null): Promise<void> {
    // Umgebung wie im nächsten Bild: Sie entscheidet mit, welche Shader gebraucht werden
    this.scene.environment = qualityProfile(this.quality).environment ? (this.env ??= new EnvironmentLight(this.renderer)).prepare() : null;
    const tmp = new THREE.Group();
    for (const o of extra) if (!o.parent) tmp.add(o);
    this.scene.add(tmp);
    // three übersetzt die Materialien ALLER Objekte (auch verborgener: andere Bereiche, Bewohner, Zustandsvarianten),
    // Lichter aber nur sichtbare – daher nichts umschalten, sonst stimmt die Lichterzahl nicht.
    // Programme hängen vom Renderziel ab (Bildschirm: Tonemapping + sRGB; HDR-Ziel der Nachbearbeitung: linear) –
    // daher mit demselben Ziel übersetzen, in das später gerendert wird. Der synchrone Teil legt die Programme an.
    const prev = renderer.getRenderTarget();
    renderer.setRenderTarget(target);
    let pending: Promise<unknown> | null = null;
    try {
      pending = renderer.compileAsync(this.scene, camera);
    } catch {
      renderer.compile(this.scene, camera);
    }
    renderer.setRenderTarget(prev);
    if (pending) await pending.catch(() => undefined);
    this.scene.remove(tmp);
    for (const o of [...tmp.children]) tmp.remove(o);
  }

  setQuality(q: Quality): void {
    this.quality = q;
    activeBuildAtlas()?.setDetail(qualityProfile(q).surfaceDetail, qualityProfile(q).anisotropy);
    setGroundQuality(qualityRank(q) >= 2, qualityProfile(q).anisotropy);
    this.sky.setQuality(q);
    this.nature.setQuality(q);
    this.lightPool.setMax(qualityProfile(q).pointLights);
    this.shadows.setQuality(q);
    this.smoke?.setQuality(q);
    for (const a of this.areas.values()) a.built.lod?.setQuality(q);
  }

  // ───────────────────────── Zustand → Darstellung ─────────────────────────

  /** Gleicht die sichtbare Welt mit dem Spielzustand ab (nach Laden und nach Aktionen). */
  syncState(state: GameState): void {
    const flags = state.world.flags;
    const taken = new Set(state.world.pickupsTaken);
    const found = new Set(state.world.found ?? []);
    const unlocked = new Set(state.world.unlocked ?? []);
    for (const a of this.areas.values()) {
      for (const p of this.region.pickups) {
        if (p.area !== a.id) continue;
        const h = a.built.handles[p.id];
        if (h) h.visible = !taken.has(p.id) && (!isHidden(p) || found.has(p.id));
      }
      for (const c of this.region.chests) {
        if (c.area !== a.id) continue;
        const h = a.built.handles[c.id];
        const lid = h?.getObjectByName('lid');
        if (lid) this.setLidPose(lid, state.world.chestsOpened.includes(c.id) ? 1 : 0);
        const lock = h?.getObjectByName('lock');
        if (lock) lock.visible = !unlocked.has(c.id);
        if (isHidden(c) && h) {
          h.visible = found.has(c.id);
          a.collision.setEnabled(c.id, h.visible);
        }
      }
      this.syncDndObjects(a, state, unlocked);
    }
    const ext = this.areas.get(this.exteriorId);
    if (ext) {
      const h = ext.built.handles;
      const open = !!flags['ruin.seal_open'];
      if (h['ruin.seal.closed']) h['ruin.seal.closed'].visible = !open;
      if (h['ruin.seal.open']) h['ruin.seal.open'].visible = open;
      const lightsGone = !!flags['ruin.amulet_taken'];
      if (h['ruin.wisps']) h['ruin.wisps'].visible = !lightsGone;
      const cut = !!flags['ruin.brambles_cut'];
      if (h['ruin.brambles']) h['ruin.brambles'].visible = !cut;
      if (cut) ext.collision.remove('ruin.brambles');
      for (const r of ['rune.moon', 'rune.river', 'rune.oak']) {
        const glow = h[r]?.getObjectByName('glow');
        if (glow) glow.visible = open;
      }
    }
    const temple = this.areas.get('eichenfurt.temple');
    if (temple?.built.handles['temple.amulet']) temple.built.handles['temple.amulet'].visible = !!flags['amulet.temple'];
    this.syncDropped(state.world.dropped);
  }

  /** D&D-Weltobjekte: Proben-Hindernisse, Käfig, Knochenhaufen, Fallen, Gittertor */
  private syncDndObjects(a: AreaRuntime, state: GameState, unlocked: Set<string>): void {
    const flags = state.world.flags;
    const checks = state.world.checks ?? {};
    const traps = state.world.traps ?? {};
    const h = a.built.handles;
    // Fyra, die Füchsin der Gefährten, ist fort, solange sie gesucht wird (Auftrag q_yaevis)
    this.animals.setHidden('fox', !!flags['yaevis.fyra_missing'] && !flags['q_yaevis.freed']);
    const done = (s: SpecialDef) => {
      const c = worldActionOf(s);
      if (!c) return false;
      if (checks[c.id]?.result === 'success') return true;
      return [...(c.success ?? []), ...(c.effects ?? [])].some((e) => e.type === 'setFlag' && !!flags[e.flag]);
    };
    for (const s of this.region.specials) {
      if (s.area !== a.id) continue;
      const obj = h[s.id];
      if (!obj) continue;
      if (AFTER_FLAGS[s.id]) {
        // Zustand hängt allein an einem Flag, nicht an der eigenen Aktion (z. B. das Seil im Wetterschacht)
        const on = !!flags[AFTER_FLAGS[s.id]];
        const before = obj.getObjectByName('before');
        const after = obj.getObjectByName('after');
        if (before) before.visible = !on;
        if (after) after.visible = on;
      } else if (SHOW_FLAGS[s.id]) {
        // erscheint erst mit einem Flag (z. B. der Salzwagen nach dem erneuerten Vertrag) – samt Kollision
        const on = !!flags[SHOW_FLAGS[s.id]];
        obj.visible = on;
        a.collision.setEnabled(s.id, on);
        // vorher/nachher auch bei Objekten, die erst mit einem Flag erscheinen (z. B. die Schlinge mit Fyra)
        const before = obj.getObjectByName('before');
        const after = obj.getObjectByName('after');
        if (before || after) {
          const ok = done(s);
          if (before) before.visible = !ok;
          if (after) after.visible = ok;
        }
      } else if (s.kind === 'check' && (worldActionOf(s)?.hideAfterSuccess || HIDE_FLAGS[s.id] || s.model === 'webs')) {
        const fallback = HIDE_FLAGS[s.id];
        const ok = done(s) || (!!fallback && !!flags[fallback]);
        const before = obj.getObjectByName('before');
        const after = obj.getObjectByName('after');
        if (before) before.visible = !ok;
        if (after) after.visible = ok;
        a.collision.setEnabled(s.id, !ok);
      } else if (s.kind === 'cage') {
        const open = unlocked.has(s.id);
        const door = obj.getObjectByName('door');
        if (door) door.rotation.y = open ? ((door.userData.openAngle as number | undefined) ?? -1.9) : 0;
        const lock = obj.getObjectByName('lock');
        if (lock) lock.visible = !open;
        a.collision.setEnabled(s.id, !open);
      } else if (s.kind === 'bones') {
        const cons = obj.getObjectByName('consecrated');
        if (cons) cons.visible = done(s) || !!flags['undead.rite_done'];
      }
    }
    for (const t of this.region.traps ?? []) {
      if (t.area !== a.id) continue;
      const g = h[t.id];
      if (!g) continue;
      const st = traps[t.id] ?? 'hidden';
      for (const c of g.children) {
        const show = c.userData.showIn as string[] | undefined;
        if (show) c.visible = show.includes(st);
      }
      if (t.kind === 'pit') a.collision.setEnabled(t.id, st === 'triggered');
    }
    for (const p of this.region.portals) {
      if (!p.lock || p.a.area !== a.id) continue;
      const gate = h[`${p.id}.gate`];
      if (!gate) continue;
      const open = unlocked.has(p.id);
      const leaf = gate.getObjectByName('leaf');
      if (leaf) leaf.rotation.y = open ? 0.55 : 0;
      const lock = gate.getObjectByName('lock');
      if (lock) lock.visible = !open;
    }
  }

  private syncDropped(list: DroppedItem[]): void {
    const keep = new Set(list.map((d) => d.uid));
    for (const [uid, obj] of this.droppedModels) {
      if (!keep.has(uid)) {
        obj.removeFromParent();
        this.droppedModels.delete(uid);
      }
    }
    for (const d of list) {
      if (this.droppedModels.has(d.uid) || !hasItemDef(d.item)) continue;
      const a = this.area(d.area);
      if (!a) continue;
      const m = createItemModel(getItem(d.item));
      m.position.set(d.x, d.y, d.z);
      m.rotation.y = (d.uid.length * 1.7) % (Math.PI * 2);
      a.dropped.add(m);
      this.droppedModels.set(d.uid, m);
    }
  }

  setRuneGlow(id: string, on: boolean): void {
    const glow = this.areas.get(this.exteriorId)?.built.handles[id]?.getObjectByName('glow');
    if (glow) glow.visible = on;
  }

  /** Truhendeckel öffnen/schließen (animiert) */
  animateChest(areaId: string, chestId: string, open: boolean): void {
    const lid = this.areas.get(areaId)?.built.handles[chestId]?.getObjectByName('lid');
    if (!lid) return;
    this.lidAnims = this.lidAnims.filter((l) => l.lid !== lid);
    this.lidAnims.push({ lid, t: 0, dur: 0.45, open });
  }

  private setLidPose(lid: THREE.Object3D, f: number): void {
    const ud = lid.userData as { mode?: string; openRotX?: number; openOffset?: THREE.Vector3 | [number, number, number]; openRotY?: number; base?: THREE.Vector3 };
    if (!ud.base) ud.base = lid.position.clone();
    if (ud.mode === 'slide') {
      const off = ud.openOffset instanceof THREE.Vector3 ? ud.openOffset : new THREE.Vector3(...((ud.openOffset as [number, number, number]) ?? [0, 0, 0]));
      lid.position.copy(ud.base).addScaledVector(off, f);
      lid.rotation.y = (ud.openRotY ?? 0) * f;
    } else {
      lid.rotation.x = (ud.openRotX ?? -1.2) * f;
    }
  }

  /** Tür aufschwingen lassen; Rückgabe: Promise nach Ende der Animation */
  animateDoor(areaId: string, doorKey: string, open: boolean, dur = 0.35): Promise<void> {
    const door = this.areas.get(areaId)?.built.doors[doorKey];
    if (!door) return Promise.resolve();
    this.doorAnims = this.doorAnims.filter((d) => {
      if (d.pivot !== door.pivot) return true;
      d.done?.();
      return false;
    });
    return new Promise((resolve) => {
      this.doorAnims.push({ pivot: door.pivot, from: door.pivot.rotation.y, to: open ? door.openAngle : 0, t: 0, dur, done: resolve });
    });
  }

  closeAllDoors(): void {
    for (const a of this.areas.values()) for (const d of Object.values(a.built.doors)) d.pivot.rotation.y = 0;
  }

  // ───────────────────────── Pro Frame ─────────────────────────

  update(dt: number, ctx: AreaUpdateContext, anchorActive: (a: LightAnchor, area: AreaRuntime) => number): void {
    const a = this.active;
    if (!a) return;
    sections.mark('welt.himmel');
    this.sky.update(ctx.minuteOfDay, dt, ctx.playerPos, ctx.camera);
    this.mats.update(this.sky.nightFactor, ctx.minuteOfDay);
    updateItemMaterials(this.sky.nightFactor, ctx.time);
    if (a.kind === 'exterior') {
      sections.mark('welt.kleinkram');
      this.updatePropCull(dt, a, ctx.camera.position);
      sections.mark('welt.siedlung');
      this.settlement.update?.(dt, ctx);
      sections.mark('welt.natur');
      this.nature.update?.(dt, ctx);
      sections.mark('welt.rauch+tiere');
      this.smoke.update(dt, ctx.wind);
      this.animals.update(dt, ctx.time, ctx.playerPos);
    } else {
      sections.mark('welt.innenraum');
      a.built.update?.(dt, ctx);
    }
    sections.mark('welt.lichter+schatten');
    for (const d of this.doorAnims) {
      d.t += dt;
      const k = Math.min(1, d.t / d.dur);
      const e = k * k * (3 - 2 * k);
      d.pivot.rotation.y = d.from + (d.to - d.from) * e;
      if (k >= 1 && d.done) {
        d.done();
        d.done = undefined;
      }
    }
    if (this.doorAnims.length) this.doorAnims = this.doorAnims.filter((d) => d.t < d.dur);
    for (const l of this.lidAnims) {
      l.t += dt;
      const k = Math.min(1, l.t / l.dur);
      this.setLidPose(l.lid, l.open ? k : 1 - k);
    }
    if (this.lidAnims.length) this.lidAnims = this.lidAnims.filter((l) => l.t < l.dur);
    const visible = a.dungeon ? this.dungeonLightFilter(a, a.dungeon, ctx.playerPos) : null;
    this.lightPool.update(dt, ctx.time, ctx.playerPos, a.built.lights, (anchor) => (visible && !visible(anchor) ? 0 : anchorActive(anchor, a)));
    if (this.doorAnims.length || this.lidAnims.length) this.shadows.invalidate();
    this.shadows.update(this.sky.sun, a.kind === 'interior', ctx.playerPos);
    this.shadows.updateNear(this.sky.near, this.sky.sun, a.kind === 'interior', this.sky.portrait.weight);
  }

  /**
   * Umgebung für Spiegelungen erneuern (nur Stufen mit `environment`) – direkt vor dem Bild, wenn Himmel, Wetter und
   * Lichter feststehen. Außen der Himmel, innen der Raum von seiner Mitte aus, unter Tage der Ort der Figur.
   */
  updateEnvironment(minute: number, at: THREE.Vector3): void {
    if (!qualityProfile(this.quality).environment) {
      this.scene.environment = null;
      return;
    }
    const env = (this.env ??= new EnvironmentLight(this.renderer)), a = this.active;
    if (a.kind === 'exterior') env.updateSky(this.sky);
    else {
      const p = new THREE.Vector3(0, Math.min(1.7, (a.interior?.height ?? 3) * 0.5), 0);
      let id = a.id;
      if (a.dungeon) {
        p.set(at.x, a.groundAt(at.x, at.z) + 1.5, at.z);
        id += `|${Math.round(at.x / 6)}|${Math.round(at.z / 6)}`;
      }
      env.updateRoom(id, String(Math.floor(minute / 20)), this.scene, p, (o) => o.name === 'character' || o.name === 'creature' || !!o.userData.creatureModel);
    }
    this.scene.environment = env.texture;
  }
  private env: EnvironmentLight | null = null;
  /** Grafikkontext verloren: Umgebung beim nächsten Bild neu aufnehmen */
  resetEnvironment(): void {
    this.env?.invalidate();
  }

  /**
   * Kleine Weltobjekte (Aufsammelbares, Truhen, Lesbares, Runensteine …) sind je eigene Meshes – ohne Sichtgrenze
   * zeichnete der Marktplatz Kräuter von der Mondlichtung (Messung: ≈ 50 von 220 Aufrufen je Bild für Dinge, die
   * kleiner als ein Pixel sind). Jenseits von `detailDistance` (wie anderer Kleinkram) fallen sie aus Bild und
   * Schattenkarte. Über Ebenen (`layers`), nicht `visible` – Sichtbarkeit gehört der Spiellogik (aufgehoben, geöffnet).
   */
  private propCull: { obj: THREE.Object3D; meshes: THREE.Object3D[]; pos: THREE.Vector3; r: number; culled: boolean }[] | null = null;
  private propCullArea: AreaRuntime | null = null;
  private propCullTimer = 0;

  private updatePropCull(dt: number, a: AreaRuntime, cam: THREE.Vector3): void {
    if (this.propCullArea !== a) {
      this.propCullArea = a;
      this.propCull = collectCullableProps(a.built.handles);
      this.propCullTimer = 0;
    }
    this.propCullTimer -= dt;
    if (this.propCullTimer > 0 || !this.propCull) return;
    this.propCullTimer = 0.25;
    const far = qualityProfile(this.quality).detailDistance;
    for (const p of this.propCull) {
      const lim = far + p.r * 8;
      const cull = p.pos.distanceToSquared(cam) > lim * lim;
      if (cull === p.culled) continue;
      p.culled = cull;
      for (const m of p.meshes) m.layers.mask = cull ? 0 : 1;
    }
  }

  /**
   * Bewegliches Objekt, dessen Schatten mitlaufen soll (Spielfigur, Bewohner, Kreaturen, Tiere): Bewegt es
   * sich im Schattenbereich, wird die Schattenkarte im selben Bild neu gezeichnet. Bewohner und Tiere
   * meldet die Welt selbst an.
   */
  trackShadowCaster(obj: THREE.Object3D): void {
    this.shadows.track(obj);
  }

  untrackShadowCaster(obj: THREE.Object3D): void {
    this.shadows.untrack(obj);
  }

  private lightGeo: { area: string; cell: number; dist: Float32Array; cells: Map<LightAnchor, number> } | null = null;

  /**
   * Dungeon: Lichter, deren Weg durch die Gänge viel länger ist als der Luftabstand (hinter massivem Fels),
   * bekommen kein echtes Punktlicht – sonst schiene es ohne Schatten durch die Wand in den Nachbarstollen.
   */
  private dungeonLightFilter(a: AreaRuntime, grid: DungeonGrid, p: THREE.Vector3): ((l: LightAnchor) => boolean) | null {
    const start = nearestFloorCell(grid, p.x, p.z, 3);
    if (!start) return null; // Standpunkt weit im Fels (z. B. freie Kamera): nicht filtern
    const [c, r] = start;
    const cell = r * grid.cols + c;
    let g = this.lightGeo;
    if (!g || g.area !== a.id) {
      const cells = new Map<LightAnchor, number>();
      for (const l of a.built.lights) {
        const lc = nearestFloorCell(grid, l.pos.x, l.pos.z, 1);
        cells.set(l, lc ? lc[1] * grid.cols + lc[0] : -1);
      }
      g = this.lightGeo = { area: a.id, cell: -1, dist: new Float32Array(grid.cols * grid.rows), cells };
    }
    if (g.cell !== cell) {
      geodesicDistances(grid, c, r, g.dist);
      g.cell = cell;
    }
    const gg = g;
    return (l) => {
      const i = gg.cells.get(l);
      if (i === undefined || i < 0 || i >= gg.dist.length) return true;
      const euclid = Math.hypot(l.pos.x - p.x, l.pos.z - p.z);
      return gg.dist[i] <= euclid * 1.5 + 3.5;
    };
  }

  interiorDef(areaId: string): InteriorDef | undefined {
    return this.region.areas.find((x) => x.id === areaId)?.interior;
  }

  areaName(areaId: string): string {
    return this.region.areas.find((x) => x.id === areaId)?.name ?? areaId;
  }

  // ───────────────────────── Karte ─────────────────────────

  private mapCanvas: HTMLCanvasElement | null = null;

  /** Vorgerendertes Kartenbild (lazy): gezeichnete Karte auf Pergament, siehe mapPainter.ts */
  mapImage(extent: number): HTMLCanvasElement {
    if (!this.mapCanvas) this.mapCanvas = paintMap(this.hf, this.region.terrain, extent);
    return this.mapCanvas;
  }
}

/**
 * Erzeugt `AreaRuntime.findPath`: je Radius ein zwischengespeicherter `GridPathfinder`, der verworfen wird,
 * sobald sich der Kollisionsstand ändert (z. B. Felsbrocken weggeräumt, Käfigtür offen).
 */
function pathFinder(rt: AreaRuntime, options: (radius: number) => GridPathOptions): NonNullable<AreaRuntime['findPath']> {
  const cache = new Map<string, GridPathfinder>();
  let revision = rt.collision.revision;
  return (from, to, radius) => {
    if (rt.collision.revision !== revision) {
      cache.clear();
      revision = rt.collision.revision;
    }
    const key = radius.toFixed(2);
    let pf = cache.get(key);
    if (!pf) {
      if (cache.size > 6) cache.clear();
      pf = new GridPathfinder(options(radius));
      cache.set(key, pf);
    }
    const path = pf.find([from.x, from.z] as Vec2, [to.x, to.z] as Vec2);
    return path ? path.map(([x, z]) => new THREE.Vector3(x, rt.groundAt(x, z), z)) : null;
  };
}

/**
 * Probe bzw. Welt-Aktion eines Sonderobjekts. Liest sowohl `check` (WorldCheckDef, älteres Format) als auch `action`
 * (WorldActionDef, docs/SPEC_WELT.md §5.3), damit die Darstellung den laufenden Vertragsumbau übersteht.
 */
function worldActionOf(s: SpecialDef): { id: string; hideAfterSuccess?: boolean; success?: Effect[]; effects?: Effect[] } | undefined {
  const r = s as unknown as { check?: { id: string; hideAfterSuccess?: boolean; success?: Effect[] }; action?: { id: string; hideAfterSuccess?: boolean; effects?: Effect[] } };
  return r.action ?? r.check;
}

/** Feste Zuordnung der Stollen-Hindernisse zu ihren Flags (Felsbrocken weg, Mauer offen, Netze verbrannt) – greift zusätzlich zu den Effekten */
/** Weltobjekte, die erst erscheinen, wenn ein Flag gesetzt ist (Gegenstück zu HIDE_FLAGS) */
export const SHOW_FLAGS: Record<string, string> = {
  'obj.salt_wagon': 'ilvara.oath_done',
  'chk.fyra_snare': 'yaevis.fyra_missing',
  'chk.shaft_rope': 'q_shaft.found',
};

/** Weltobjekte, deren „nachher“-Teil allein an einem Flag hängt (unabhängig von der eigenen Aktion) */
export const AFTER_FLAGS: Record<string, string> = {
  'obj.shaft_bottom': 'q_shaft.roped',
};

const HIDE_FLAGS: Record<string, string> = {
  'chk.mine_boulder': 'mine.boulder_moved',
  'chk.mine_loose_stones': 'mine.vault_found',
  'mine.webs': 'mine.webs_burned',
};

/** Versteckt? (`hiddenDc` im älteren Format bzw. `hidden: true` laut SPEC_WELT §5.6) */
function isHidden(o: { id: string }): boolean {
  const r = o as unknown as { hiddenDc?: number; hidden?: boolean };
  return !!(r.hiddenDc || r.hidden);
}

/** Sichtbarkeit benannter Objekte (für begehbare Flächen, die an einen Zustand gebunden sind, z. B. das Siegel) */
function handleQuery(built: BuiltArea): (h: string) => boolean {
  return (h) => {
    const o = built.handles[h];
    return !!o && o.visible;
  };
}

/** Handles, die als Kleinkram aus der Ferne ausgeblendet werden dürfen (keine Türen, Tore, Räder – Löcher in Fassaden) */
const CULL_PREFIX = /^(pk\.|chest\.|read\.|rune\.|ruin\.|herb\.|special\.|trap\.)/;
const NO_CULL = /door|portal|gate|wheel|bridge|fountain|well/i;

export function collectCullableProps(handles: Record<string, THREE.Object3D>): { obj: THREE.Object3D; meshes: THREE.Object3D[]; pos: THREE.Vector3; r: number; culled: boolean }[] {
  const out: { obj: THREE.Object3D; meshes: THREE.Object3D[]; pos: THREE.Vector3; r: number; culled: boolean }[] = [];
  const box = new THREE.Box3();
  const sphere = new THREE.Sphere();
  for (const [id, obj] of Object.entries(handles)) {
    if (!CULL_PREFIX.test(id) || NO_CULL.test(id)) continue;
    obj.updateWorldMatrix(true, true);
    box.setFromObject(obj);
    if (box.isEmpty()) continue;
    box.getBoundingSphere(sphere);
    // nur wirklich Kleines (große Ruinenteile bleiben Teil der Silhouette)
    if (sphere.radius > 3) continue;
    const meshes: THREE.Object3D[] = [];
    obj.traverse((o) => {
      if ((o as THREE.Mesh).isMesh || (o as THREE.Points).isPoints || (o as THREE.Sprite).isSprite) meshes.push(o);
    });
    if (meshes.length) out.push({ obj, meshes, pos: sphere.center.clone(), r: sphere.radius, culled: false });
  }
  return out;
}
