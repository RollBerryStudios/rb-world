import * as THREE from 'three';
import { ABILITY_MAP, ITEM_ABILITY_MAP } from '../../data/hero/abilities';
import type { ResolveHow } from '../../data/types';
import type { AbilityStats } from '../../rules/hero';
import type { ActionResult, GameState } from '../../systems/state';
import type { AbilitySlotUI, NotifyKind } from '../../ui/api';
import type { CreatureSfxId } from '../audio';
import type { CreatureAreaLike } from '../creatures/system';
import type { CreatureEffect, SimPoint } from '../creatures/sim';
import { CombatFx } from '../fx';
import {
  abilitySlots,
  ActiveEffects,
  buffsOf,
  Cooldowns,
  creatureEffectFor,
  ITEM_LOCKOUT,
  planUse,
  resolveAbilityId,
  throwRange,
  type BuffId,
  type PlayerBuffs,
  type UsePlan,
} from './logic';
import { AbilityVisuals } from './visuals';

/**
 * Laufzeit der Fähigkeiten (docs/SPEC_WELT.md §3): Tasten 1–4 (Klasse/Volk) und 5–8 (Gegenstände mit Wirkung),
 * Abklingzeiten (nicht gespeichert), laufende Wirkungen auf der Spielfigur (buffs), Effekte (CombatFx + eigene),
 * Klänge und Spielfigur-Animation. Wirkungen auf Kreaturen gehen an das CreatureSystem (applyEffect).
 */

export interface AbilityCreaturesLike {
  applyEffect(e: CreatureEffect): { affected: number; resolved?: { encounter: string; how: ResolveHow }; burnedWebs?: number };
  echoPoints?(): readonly SimPoint[];
  groupCenters?(): { id: string; name: string; x: number; z: number }[];
}

export interface AbilityHost {
  getState(): GameState | null;
  getSettings?(): { quality?: 'low' | 'medium' | 'high' | 'ultra' };
  readonly scene: THREE.Scene;
  readonly camera: THREE.Camera;
  /** Spielfigur: Position (Füße), Blickrichtung (yaw, 0 = +Z), Modell (playAction 'cast' | 'cast_heal' | 'throw') */
  readonly player: {
    readonly position: THREE.Vector3;
    readonly yaw: number;
    readonly radius?: number;
    readonly model?: { readonly root: THREE.Object3D; playAction?(action: 'cast' | 'cast_heal' | 'throw', opts?: { onImpact?: () => void }): number } | null;
  };
  /** Aktueller Bereich (Kollision, Boden, Wegsuche, Dungeonraster) */
  area(): CreatureAreaLike | null;
  /** Kreaturen-Laufzeit (für Wirkungen auf Kreaturen) */
  creatures(): AbilityCreaturesLike | null;
  readonly audio?: { creatureSfx?(id: CreatureSfxId, opts?: { volume?: number; pitch?: number; pan?: number }): void; play?(id: 'heal', opts?: { volume?: number }): void } | null;
  readonly ui: {
    notify(text: string, kind?: NotifyKind): void;
    floatText(text: string, kind: 'damage' | 'heal' | 'info' | 'xp', screen: { x: number; y: number }): void;
  };
  screenOf(p: THREE.Vector3): { x: number; y: number } | null;
  running(): boolean;
  /** Grund, warum gerade keine Fähigkeit geht (Dialog, Menü, Sturz, Übergang) – null = frei */
  blocked?(): string | null;
  /** Leben heilen (bis zum Maximum) → tatsächlich geheilte Leben */
  healPlayer(amount: number): number;
  /** Spielfigur versetzen (Nebelschritt; y aus dem Boden) */
  teleportPlayer(x: number, z: number): void;
  /** Ausdauer auffüllen (Inspiration) */
  refillStamina?(): void;
  /** Gegenstand aus dem Rucksack verbrauchen → false, wenn keiner da ist */
  consumeItem(itemId: string): boolean;
  /** Ziel der Fährtensicht (aktives Questziel); sonst nächster Bau/Lager aus den Kreaturen */
  trackTarget?(): { x: number; z: number; label?: string } | null;
  /** Verstecke, die die Fährtensicht zeigt (Weltkoordinaten) */
  hiddenSpots?(): { x: number; z: number }[];
  /** Fährtensicht an/aus (das Spiel kann Verstecke sichtbar machen) */
  onTrackSight?(active: boolean): void;
  /** Feuer (Funkenflug, Drachenodem, Funkenpulver): Netze der Welt (z. B. mine.webs) verbrennen */
  onFire?(origin: SimPoint, dir: SimPoint, range: number): void;
  /** Gemeinsame Effekte (sonst eigene Instanz) */
  readonly fx?: CombatFx | null;
}

/** Klang und Farbe je Wirkung */
const LOOK: Record<string, { sfx: CreatureSfxId; color: string; anim: 'cast' | 'cast_heal' | 'throw' | null }> = {
  battle_cry: { sfx: 'ab_shout', color: '#ff9a5a', anim: 'cast' },
  stalwart: { sfx: 'ab_aura', color: '#ffd860', anim: 'cast' },
  unstoppable: { sfx: 'ab_dust', color: '#c8a070', anim: null },
  light: { sfx: 'ab_orb', color: '#ffe0a0', anim: 'cast' },
  sparks: { sfx: 'ab_sparks', color: '#ff9a3a', anim: 'cast' },
  misty_step: { sfx: 'ab_mist', color: '#c8d0ff', anim: null },
  shadow: { sfx: 'ab_shadow', color: '#6a6a8a', anim: null },
  distraction: { sfx: 'ab_throw', color: '#c8c0a8', anim: 'throw' },
  smoke_bomb: { sfx: 'ab_smoke', color: '#8a8a90', anim: 'throw' },
  healing_light: { sfx: 'ab_holy', color: '#ffe08a', anim: 'cast_heal' },
  turn_undead: { sfx: 'ab_holy', color: '#fff0b0', anim: 'cast' },
  sanctuary: { sfx: 'ab_dome', color: '#ffe7a0', anim: 'cast_heal' },
  track_sight: { sfx: 'ab_trail', color: '#9cff7a', anim: null },
  soothe_beasts: { sfx: 'ab_soothe', color: '#7ad860', anim: 'cast' },
  camouflage: { sfx: 'ab_shimmer', color: '#a8d8a0', anim: null },
  calming_song: { sfx: 'ab_song', color: '#e8a8ff', anim: 'cast' },
  inspiration: { sfx: 'ab_inspire', color: '#ffd060', anim: 'cast' },
  echo: { sfx: 'ab_echo', color: '#c8a8ff', anim: 'cast' },
  bait: { sfx: 'ab_throw', color: '#a8443a', anim: 'throw' },
};

const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();

function plural(n: number, one: string, many: string): string {
  return n === 1 ? one : many;
}

/** leere Echo-Liste (kein neues Array pro Bild) */
const NO_ECHOES: readonly { x: number; z: number; t: number; dur: number }[] = [];

export class AbilitySystem {
  readonly cooldowns = new Cooldowns();
  readonly active = new ActiveEffects();
  private readonly fx: CombatFx;
  private readonly ownFx: boolean;
  readonly visuals: AbilityVisuals;
  private aura: { stop(): void } | null = null;
  /** Werte der laufenden Lichtkugel (Meidradius, Lichtradius) */
  private lightAvoid = 6;
  private inspirePower = 0.2;
  private trailT = 0;
  private time = 0;
  private disposed = false;

  constructor(private readonly host: AbilityHost) {
    const quality = host.getSettings?.().quality ?? 'medium';
    if (host.fx) {
      this.fx = host.fx;
      this.ownFx = false;
    } else {
      this.fx = new CombatFx(host.scene, { quality });
      this.ownFx = true;
    }
    this.visuals = new AbilityVisuals(host.scene, quality);
  }

  // ───────────── Abfragen ─────────────

  /** Fähigkeitenleiste (HudData.abilities) */
  slots(): AbilitySlotUI[] {
    const s = this.host.getState();
    if (!s) return [];
    return abilitySlots(s, this.cooldowns, this.active, this.host.blocked?.() ?? null);
  }

  /** Laufende Wirkungen (HudData.effects) */
  activeEffects(): { id: string; label: string; remaining: number }[] {
    return this.active.list();
  }

  /** Wirkungen auf der Spielfigur – für CreatureSystem (host.buffs) und das Spiel (Tempo, Ausdauer, Schaden) */
  buffs(): PlayerBuffs {
    return buffsOf(this.active, this.lightAvoid, this.inspirePower);
  }

  isActive(id: BuffId): boolean {
    return this.active.has(id);
  }

  // ───────────── Einsatz ─────────────

  /**
   * Fähigkeit (ID), Gegenstandswirkung (ID) oder Gegenstand (Item-ID) einsetzen – wie Tasten 1–8.
   * Prüft Freischaltung, Abklingzeit, Menge, Sonderfälle; verbraucht Gegenstände über host.consumeItem.
   */
  use(id: string): ActionResult {
    const state = this.host.getState();
    if (!state) return { ok: false, reason: 'Kein Spiel geladen.' };
    const r = resolveAbilityId(id);
    let target: { x: number; z: number; label?: string } | null = null;
    const effect = r ? (r.kind === 'ability' ? ABILITY_MAP[r.id].effect : ITEM_ABILITY_MAP[r.id].effect) : null;
    if (effect === 'track_sight') target = this.trackTarget();
    const plan = planUse(state, id, this.cooldowns, { blocked: this.host.blocked?.() ?? null, hasTrackTarget: effect === 'track_sight' ? !!target : undefined });
    if (!plan.ok) return plan;
    // Vorbereitung, die scheitern kann (ohne Abklingzeit/Verbrauch)
    let teleport: { x: number; z: number } | null = null;
    if (plan.stats.effect === 'misty_step') {
      teleport = this.mistyTarget(plan.stats.range || 8);
      if (!teleport) return { ok: false, reason: 'Vor dir ist kein freier Platz, an dem du hervortreten könntest.' };
    }
    if (plan.kind === 'item') {
      if (!plan.item || !this.host.consumeItem(plan.item)) return { ok: false, reason: `${plan.name}: nichts mehr im Rucksack.` };
      this.cooldowns.start(plan.id, ITEM_LOCKOUT);
    } else this.cooldowns.start(plan.id, plan.stats.cooldown);
    const message = this.execute(plan as Extract<UsePlan, { ok: true }>, target, teleport);
    return { ok: true, message };
  }

  private execute(plan: Extract<UsePlan, { ok: true }>, target: { x: number; z: number; label?: string } | null, teleport: { x: number; z: number } | null): string {
    const st = plan.stats;
    const look = LOOK[st.effect] ?? LOOK.battle_cry;
    const p = this.host.player.position;
    const yaw = this.host.player.yaw;
    const dir = { x: Math.sin(yaw), z: Math.cos(yaw) };
    const ground = this.groundAt.bind(this);
    const chest = new THREE.Vector3(p.x, p.y + 1.1, p.z);
    const isItem = plan.kind === 'item';
    this.sfx(look.sfx);
    const anim = isItem ? (st.effect === 'sparks' || st.effect === 'turn_undead' || st.effect === 'smoke_bomb' || st.effect === 'bait' ? 'throw' : null) : look.anim;
    if (anim) this.playAnim(anim);
    const name = plan.name;
    const creatures = (e: CreatureEffect | null) => (e ? this.host.creatures()?.applyEffect(e) ?? { affected: 0 } : { affected: 0 });
    switch (st.effect) {
      case 'battle_cry': {
        const res = creatures(creatureEffectFor(st, p, dir));
        this.fx.burst(_v.set(p.x, ground(p.x, p.z) + 0.6, p.z), Math.min(3, st.radius * 0.28), look.color);
        this.visuals.ring(_v.set(p.x, ground(p.x, p.z), p.z), 0.5, st.radius, 0.6, '#ffb070');
        return res.affected > 0 ? `${name}! ${res.affected} ${plural(res.affected, 'Kreatur weicht', 'Kreaturen weichen')} zurück.` : `${name}! Dein Ruf hallt weit.`;
      }
      case 'stalwart': {
        this.startBuff('stalwart', st);
        this.aura?.stop();
        if (this.host.player.model) this.aura = this.fx.aura(this.host.player.model.root, 0.85, look.color);
        return `${name}: Du stehst fest wie ein Fels.`;
      }
      case 'unstoppable': {
        this.startBuff('unstoppable', st);
        if (this.host.player.model) this.fx.buff(this.host.player.model.root, '#e0b880');
        return `${name}: Nichts hält dich auf.`;
      }
      case 'light': {
        this.startBuff('light', st);
        this.lightAvoid = st.radius || 6;
        this.visuals.setOrb(true, st.light || 10);
        return `${name}: Eine warme Lichtkugel begleitet dich.`;
      }
      case 'sparks': {
        const range = st.range || st.radius || 8;
        _v2.set(dir.x, 0, dir.z);
        this.fx.cone(chest.clone().addScaledVector(_v2, 0.4), _v2, range, 1.05, look.color);
        const res = creatures(creatureEffectFor(st, p, dir));
        this.host.onFire?.({ x: p.x, z: p.z }, dir, range);
        const burned = res.burnedWebs ?? 0;
        if (burned > 0) return `${name}: Die Netze gehen knisternd in Flammen auf.`;
        return res.affected > 0 ? `${name}! ${res.affected} ${plural(res.affected, 'Kreatur flieht', 'Kreaturen fliehen')} vor den Funken.` : `${name}: Funken stieben durch die Luft.`;
      }
      case 'misty_step': {
        const to = teleport!;
        const from = p.clone();
        const toV = new THREE.Vector3(to.x, ground(to.x, to.z), to.z);
        this.fx.teleport(from, toV);
        this.host.teleportPlayer(to.x, to.z);
        return `${name}: Du trittst aus silbrigem Nebel hervor.`;
      }
      case 'shadow': {
        this.startBuff('shadow', st);
        return `${name}: Du verschmilzt mit den Schatten.`;
      }
      case 'distraction':
      case 'echo': {
        const pt = this.throwPoint(p, dir, throwRange(st));
        const eff = creatureEffectFor(st, p, dir, pt);
        if (st.effect === 'distraction') {
          const from = chest.clone().add(_v.set(dir.x * 0.3, 0.4, dir.z * 0.3));
          const to = new THREE.Vector3(pt.x, ground(pt.x, pt.z) + 0.05, pt.z);
          this.visuals.throwObject('stone', from, to, () => {
            this.sfxAt('ab_clack', pt.x, pt.z, 1);
            const res = creatures(eff);
            if (res.affected > 0) this.host.ui.notify(`Klack! ${res.affected} ${plural(res.affected, 'Kreatur horcht', 'Kreaturen horchen')} auf.`, 'info');
          });
          return `${name}: Ein Stein fliegt durch die Luft …`;
        }
        const res = creatures(eff);
        const at = new THREE.Vector3(pt.x, ground(pt.x, pt.z) + 0.6, pt.z);
        this.visuals.ring(at, 0.2, 2.5, 0.8, look.color);
        this.visuals.notesAt(at, 4, look.color, 0.6);
        return res.affected > 0 ? `${name}: ${res.affected} ${plural(res.affected, 'Kreatur folgt', 'Kreaturen folgen')} dem Klang.` : `${name}: Deine Stimme hallt in der Ferne.`;
      }
      case 'smoke_bomb': {
        const res = creatures(creatureEffectFor(st, p, dir));
        this.visuals.smokeCloud(_v.set(p.x, ground(p.x, p.z), p.z), st.radius || 8);
        return res.affected > 0 ? `${name}: ${res.affected} ${plural(res.affected, 'Kreatur verliert', 'Kreaturen verlieren')} deine Spur.` : `${name}: Dichter Rauch hüllt dich ein.`;
      }
      case 'healing_light': {
        const healed = this.host.healPlayer(st.heal);
        this.fx.heal(_v.set(p.x, ground(p.x, p.z) + 0.05, p.z));
        const scr = this.host.screenOf(_v.set(p.x, p.y + 2.1, p.z));
        if (scr && healed > 0) this.host.ui.floatText(`+${healed}`, 'heal', scr);
        return healed > 0 ? `${name}: ${healed} Leben kehren zurück.` : `${name}: Wärme durchströmt dich.`;
      }
      case 'turn_undead': {
        const fire = () => {
          const res = creatures(creatureEffectFor(st, p, dir));
          this.fx.burst(_v.set(p.x, ground(p.x, p.z) + 0.8, p.z), Math.min(3.2, (st.radius || 8) * 0.25), look.color);
          this.visuals.ring(_v.set(p.x, ground(p.x, p.z), p.z), 0.6, st.radius || 8, 0.7, '#fff2c0');
          return res;
        };
        if (isItem) {
          this.sfx('ab_splash');
          const res = fire();
          return res.affected > 0 ? `${name}: ${res.affected} ${plural(res.affected, 'Untoter weicht', 'Untote weichen')} zurück.` : `${name}: Geweihte Tropfen glitzern im Licht.`;
        }
        const res = fire();
        return res.affected > 0 ? `${name}! ${res.affected} ${plural(res.affected, 'Untoter flieht', 'Untote fliehen')} vor dem Licht.` : `${name}: Heiliges Licht flutet die Umgebung.`;
      }
      case 'sanctuary': {
        this.startBuff('sanctuary', st);
        this.visuals.setDome(true, 1.8);
        creatures(creatureEffectFor(st, p, dir));
        return `${name}: Eine schimmernde Kuppel schützt dich.`;
      }
      case 'track_sight': {
        this.startBuff('track_sight', st);
        this.trailT = 0;
        this.refreshTrail(target);
        this.host.onTrackSight?.(true);
        return target?.label ? `${name}: Eine leuchtende Spur führt zu ${target.label}.` : `${name}: Eine leuchtende Spur zeigt dir den Weg.`;
      }
      case 'soothe_beasts':
      case 'calming_song': {
        const res = creatures(creatureEffectFor(st, p, dir));
        const g = _v.set(p.x, ground(p.x, p.z), p.z);
        this.visuals.ring(g, 0.5, st.radius || 10, 0.9, look.color);
        this.visuals.notesAt(_v2.set(p.x, ground(p.x, p.z) + 0.4, p.z), st.effect === 'calming_song' ? 8 : 4, look.color, 1.0);
        if (res.resolved) return `${name}: Das Rudel lässt dich fortan in Ruhe.`;
        return res.affected > 0 ? `${name}: ${res.affected} ${plural(res.affected, 'Kreatur wird', 'Kreaturen werden')} friedlich.` : `${name}: Eine sanfte Weise erfüllt die Luft.`;
      }
      case 'camouflage': {
        this.startBuff('camouflage', st);
        return `${name}: Du wirst eins mit Laub und Schatten – renn nicht!`;
      }
      case 'inspiration': {
        this.startBuff('inspiration', st);
        this.inspirePower = st.power || 0.2;
        this.host.refillStamina?.();
        if (this.host.player.model) this.fx.buff(this.host.player.model.root, look.color);
        return `${name}: Neue Kraft beflügelt deine Schritte.`;
      }
      case 'bait': {
        const pt = this.throwPoint(p, dir, throwRange(st));
        const from = chest.clone().add(_v.set(dir.x * 0.3, 0.3, dir.z * 0.3));
        const to = new THREE.Vector3(pt.x, ground(pt.x, pt.z) + 0.06, pt.z);
        const eff = creatureEffectFor(st, p, dir, pt);
        this.visuals.throwObject(
          'meat',
          from,
          to,
          () => {
            this.sfxAt('ab_bait', pt.x, pt.z, 1);
            const res = creatures(eff);
            if (res.resolved) return;
            if (res.affected > 0) this.host.ui.notify(`${res.affected} ${plural(res.affected, 'Tier macht', 'Tiere machen')} sich über den Köder her.`, 'info');
          },
          st.duration || 40,
        );
        return `${name}: Du wirfst den Köder vor dich.`;
      }
      default:
        return name;
    }
  }

  private startBuff(id: BuffId, st: AbilityStats): void {
    this.active.add(id, st.duration > 0 ? st.duration : 10);
  }

  private onBuffEnded(id: BuffId): void {
    switch (id) {
      case 'stalwart':
        this.aura?.stop();
        this.aura = null;
        break;
      case 'light':
        this.visuals.setOrb(false);
        break;
      case 'sanctuary':
        this.visuals.setDome(false);
        break;
      case 'track_sight':
        this.visuals.setTrail(null);
        this.visuals.setHiddenSpots([]);
        this.host.onTrackSight?.(false);
        break;
      default:
        break;
    }
    this.sfx('ab_end', 0.6);
  }

  // ───────────── Bild ─────────────

  update(dt: number): void {
    if (this.disposed) return;
    dt = Math.min(Math.max(dt, 0), 0.1);
    this.time += dt;
    // Jede Region hat ihre eigene Szene: Effekte in die aktuelle Szene hängen
    const scene = this.host.scene;
    if (this.visuals.group.parent !== scene) scene.add(this.visuals.group);
    if (this.ownFx && this.fx.group.parent !== scene) scene.add(this.fx.group);
    this.cooldowns.tick(dt);
    for (const id of this.active.tick(dt)) this.onBuffEnded(id);
    const cam = this.host.camera;
    if (cam instanceof THREE.PerspectiveCamera) {
      const h = typeof window !== 'undefined' ? window.innerHeight : 720;
      // Zahlenvergleich statt Schlüssel-String pro Bild
      if (h !== this.lastViewH || cam.fov !== this.lastViewFov) {
        this.lastViewH = h;
        this.lastViewFov = cam.fov;
        this.visuals.setViewport(h, cam.fov);
        if (this.ownFx) this.fx.setViewport(h, cam.fov);
      }
    }
    const running = this.host.running();
    this.visuals.setPlayerEffects({
      veil: this.active.has('shadow'),
      shimmer: this.active.has('camouflage') && !running,
      dust: this.active.has('unstoppable'),
      sparkle: this.active.has('inspiration'),
    });
    if (this.active.has('track_sight')) {
      this.trailT -= dt;
      if (this.trailT <= 0) {
        this.trailT = 1.5;
        this.refreshTrail(this.trackTarget());
      }
    }
    const echoes = this.host.creatures()?.echoPoints?.() ?? NO_ECHOES;
    this.visuals.echoPulse(echoes, this.groundFn, dt);
    this.visuals.update(dt, this.host.player.position, this.groundFn);
    if (this.ownFx) this.fx.update(dt);
  }

  // ───────────── Hilfen ─────────────

  /** einmal gebundene Bodenabfrage (keine Closure pro Bild) */
  private readonly groundFn = (x: number, z: number): number => this.groundAt(x, z);
  private lastViewH = -1;
  private lastViewFov = -1;

  private groundAt(x: number, z: number): number {
    const a = this.host.area();
    return a ? a.groundAt(x, z) : this.host.player.position.y;
  }

  private trackTarget(): { x: number; z: number; label?: string } | null {
    const t = this.host.trackTarget?.() ?? null;
    if (t) return t;
    const groups = this.host.creatures()?.groupCenters?.() ?? [];
    const p = this.host.player.position;
    let best: { x: number; z: number; label?: string } | null = null;
    let bd = Infinity;
    for (const g of groups) {
      const d = Math.hypot(g.x - p.x, g.z - p.z);
      if (d < bd && d > 3) {
        bd = d;
        best = { x: g.x, z: g.z, label: g.name };
      }
    }
    return best;
  }

  private refreshTrail(target: { x: number; z: number } | null): void {
    if (!target) {
      this.visuals.setTrail(null);
      return;
    }
    const p = this.host.player.position;
    const a = this.host.area();
    let pts: THREE.Vector3[] | null = null;
    const raw = a?.findPath?.({ x: p.x, z: p.z }, { x: target.x, z: target.z }, 0.3) ?? null;
    if (raw && raw.length) pts = [new THREE.Vector3(p.x, this.groundAt(p.x, p.z), p.z), ...raw.map((v) => new THREE.Vector3(v.x, this.groundAt(v.x, v.z), v.z))];
    if (!pts) {
      // gerade Linie, dem Boden folgend
      const d = Math.hypot(target.x - p.x, target.z - p.z);
      const n = Math.max(2, Math.ceil(d / 2));
      pts = [];
      for (let i = 0; i <= n; i++) {
        const x = p.x + ((target.x - p.x) * i) / n, z = p.z + ((target.z - p.z) * i) / n;
        pts.push(new THREE.Vector3(x, this.groundAt(x, z), z));
      }
    }
    // Spur auf 80 m begrenzen
    let len = 0;
    for (let i = 1; i < pts.length; i++) {
      len += pts[i].distanceTo(pts[i - 1]);
      if (len > 80) {
        pts = pts.slice(0, i + 1);
        break;
      }
    }
    this.visuals.setTrail(pts);
    this.visuals.setHiddenSpots(this.host.hiddenSpots?.() ?? []);
  }

  /** Wurfziel in Blickrichtung (bis range, vor Wänden), auf begehbarem Grund */
  private throwPoint(p: THREE.Vector3, dir: SimPoint, range: number): SimPoint {
    const a = this.host.area();
    let maxD = range;
    if (a) {
      const t = a.collision.raycast([p.x, p.y + 1.3, p.z], [dir.x, 0, dir.z], range);
      if (Number.isFinite(t)) maxD = Math.max(0.8, t - 0.5);
    }
    for (let d = maxD; d >= 0.8; d -= 0.5) {
      const x = p.x + dir.x * d, z = p.z + dir.z * d;
      if (a?.dungeon && !a.dungeon.walkableAt(x, z)) continue;
      if (a?.walkable && !a.walkable(x, z, 0.2)) continue;
      return { x, z };
    }
    return { x: p.x + dir.x * 0.8, z: p.z + dir.z * 0.8 };
  }

  /**
   * Nebelschritt: weitester freier Punkt bis `range` in Blickrichtung. Wände (Sicht-Raycast auf Brusthöhe) begrenzen,
   * Spalten/Abgründe dazwischen nicht. Landeplatz: begehbar, ohne Überlappung, Höhenunterschied ≤ 2,5 m.
   */
  mistyTarget(range: number): SimPoint | null {
    const a = this.host.area();
    const p = this.host.player.position;
    const yaw = this.host.player.yaw;
    const dx = Math.sin(yaw), dz = Math.cos(yaw);
    const r = this.host.player.radius ?? 0.35;
    if (!a) return { x: p.x + dx * range, z: p.z + dz * range };
    const t = a.collision.raycast([p.x, p.y + 1.25, p.z], [dx, 0, dz], range + r);
    const maxD = Math.min(range, Number.isFinite(t) ? t - r - 0.1 : range);
    for (let d = maxD; d >= 1.5; d -= 0.25) {
      const x = p.x + dx * d, z = p.z + dz * d;
      if (a.dungeon && !a.dungeon.walkableAt(x, z)) continue;
      if (a.walkable && !a.walkable(x, z, r)) continue;
      const gy = a.groundAt(x, z);
      if (!Number.isFinite(gy) || Math.abs(gy - p.y) > 2.5) continue;
      if (a.collision.circleOverlaps(x, z, r, { footY: gy })) continue;
      return { x, z };
    }
    return null;
  }

  private playAnim(action: 'cast' | 'cast_heal' | 'throw'): void {
    try {
      this.host.player.model?.playAction?.(action);
    } catch {
      /* Modell ohne diese Animation */
    }
  }

  private sfx(id: CreatureSfxId, volume = 1): void {
    this.host.audio?.creatureSfx?.(id, { volume });
  }

  private sfxAt(id: CreatureSfxId, x: number, z: number, volume: number): void {
    const p = this.host.player.position;
    const d = Math.hypot(x - p.x, z - p.z);
    const k = Math.max(0, 1 - d / 30);
    let pan = 0;
    if (d > 0.5) {
      _v.set(1, 0, 0).applyQuaternion(this.host.camera.quaternion);
      const l = Math.hypot(_v.x, _v.z) || 1;
      pan = (((x - p.x) * _v.x + (z - p.z) * _v.z) / (d * l)) * 0.75;
    }
    this.host.audio?.creatureSfx?.(id, { volume: volume * Math.max(0.15, k), pan });
  }

  /** Neues Spiel, Klasse geändert, Laden: Abklingzeiten und Wirkungen zurücksetzen */
  reset(): void {
    for (const id of [...this.active.list().map((e) => e.id)] as BuffId[]) this.active.end(id);
    this.cooldowns.clear();
    this.aura?.stop();
    this.aura = null;
    this.visuals.clear();
    this.host.onTrackSight?.(false);
  }

  /** Bereichswechsel: Würfe/Spur verwerfen, Wirkungen laufen weiter */
  onAreaChanged(): void {
    this.visuals.setTrail(null);
    this.trailT = 0;
  }

  /** Ohnmacht: laufende Wirkungen enden (Abklingzeiten bleiben) */
  onPlayerFainted(): void {
    for (const id of [...this.active.list().map((e) => e.id)] as BuffId[]) {
      this.active.end(id);
      this.onBuffEnded(id);
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.aura?.stop();
    this.visuals.dispose();
    if (this.ownFx) this.fx.dispose();
  }
}
