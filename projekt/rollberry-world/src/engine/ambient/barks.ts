/**
 * Zurufe der Bewohner: wählt beim Vorbeigehen einen passenden Satz (Tageszeit, Wetter, Spielstand über
 * Bedingungen, Volk/Klasse/Hintergrund der Figur, Tätigkeit, Gefahr) mit Abklingzeiten pro Bewohner und global.
 * Rein (ohne three.js) – Anzeige: `src/ui/barks.ts`, Stimme: `AudioEngine.voice`.
 */
import { BARKS, type BarkDef, type BarkTime, type BarkWeather } from '../../data/barks';
import type { Activity } from '../../data/types';
import { evalAll, hourIn, placeMatches } from '../../systems/conditions';
import type { GameState } from '../../systems/state';
import type { WeatherKind } from './weather';

export interface BarkNpc {
  id: string;
  area: string;
  x: number;
  y: number;
  z: number;
  activity: Activity;
  /** spricht gerade mit der Spielfigur (Dialog/Handel) */
  talking: boolean;
  /** NpcDef.voice (0,5..1,5) */
  voice: number;
  /** Navigationsknoten, an dem die Figur steht (`NpcSystem.placeOf`); unterwegs `null` (Filter `BarkDef.at`) */
  place?: string | null;
  /** auf dem Weg von einem Ort zum nächsten (Filter `BarkDef.walking`) */
  walking?: boolean;
}

export interface BarkContext {
  state: GameState;
  playerArea: string;
  playerPos: { x: number; y: number; z: number };
  /** Minute des Tages */
  minute: number;
  weather: WeatherKind;
  inside: boolean;
  /** Kreatur in der Nähe bemerkt/jagt (A) */
  danger: boolean;
  /** Dialog, Handel, Menü, Zwischensequenz, Ohnmacht … → keine Zurufe */
  blocked: boolean;
}

export interface BarkEvent {
  npc: string;
  text: string;
  /** Anzeigedauer (s) */
  duration: number;
  voice: number;
  /** Silben fürs Stimm-Murmeln */
  syllables: number;
}

export interface BarkOptions {
  /** Auslöseradius (m) */
  radius?: number;
  /** Abklingzeit je Bewohner (s) */
  npcCooldown?: number;
  /** Mindestabstand zwischen zwei Zurufen insgesamt (s) */
  globalCooldown?: number;
  /** Wahrscheinlichkeit, beim Herankommen zu rufen */
  chance?: number;
  random?: () => number;
}

export function barkTime(minute: number): BarkTime {
  const h = (((minute % 1440) + 1440) % 1440) / 60;
  if (h >= 5 && h < 10) return 'morning';
  if (h >= 10 && h < 17) return 'day';
  if (h >= 17 && h < 21.5) return 'evening';
  return 'night';
}

function weatherMatches(list: BarkWeather[], w: WeatherKind): boolean {
  for (const x of list) {
    if (x === w) return true;
    if (x === 'wet' && (w === 'drizzle' || w === 'rain' || w === 'storm')) return true;
  }
  return false;
}

/** Spezifität: je mehr Filter, desto eher gewählt */
function specificity(b: BarkDef): number {
  let s = 0;
  if (b.when?.length) s += 1.2;
  if (b.time) s += 0.4;
  if (b.weather) s += 0.8;
  if (b.activity) s += 0.6;
  if (b.at) s += 0.8;
  if (b.hour) s += 0.4;
  if (b.walking !== undefined) s += 0.4;
  if (b.danger) s += 2;
  return s;
}

export class BarkSystem {
  private defs: BarkDef[];
  private byNpc = new Map<string, BarkDef[]>();
  private radius: number;
  private npcCooldown: number;
  private globalCooldown: number;
  private chance: number;
  private random: () => number;
  private clock = 0;
  private lastGlobal = -1e9;
  private lastNpc = new Map<string, number>();
  private lastText = new Map<string, string>();
  private used = new Set<string>();
  private inside = new Set<string>();
  private current: { npc: string; text: string; until: number } | null = null;

  constructor(defs: BarkDef[] = BARKS, opts: BarkOptions = {}) {
    this.defs = defs;
    for (const d of defs) {
      const l = this.byNpc.get(d.npc);
      if (l) l.push(d);
      else this.byNpc.set(d.npc, [d]);
    }
    this.radius = opts.radius ?? 6.5;
    this.npcCooldown = opts.npcCooldown ?? 50;
    this.globalCooldown = opts.globalCooldown ?? 9;
    this.chance = opts.chance ?? 0.7;
    this.random = opts.random ?? Math.random;
  }

  /** Bewohner hat gerade gesprochen (Dialog beendet) → eine Weile still */
  hush(npcId: string, seconds = this.npcCooldown): void {
    this.lastNpc.set(npcId, this.clock - this.npcCooldown + seconds);
    if (this.current?.npc === npcId) this.current = null;
  }

  /** z. B. nach Laden/Bereichswechsel */
  reset(): void {
    this.inside.clear();
    this.current = null;
    this.lastGlobal = this.clock;
  }

  /** aktuell sichtbarer Zuruf (für Anzeige/Tests) */
  get active(): { npc: string; text: string; remaining: number } | null {
    return this.current ? { npc: this.current.npc, text: this.current.text, remaining: this.current.until - this.clock } : null;
  }

  /** Kandidaten für einen Bewohner in der aktuellen Lage (ohne Abklingzeiten) */
  candidates(npc: BarkNpc, ctx: BarkContext): BarkDef[] {
    const own = this.byNpc.get(npc.id) ?? [];
    const all = this.byNpc.get('*') ?? [];
    const time = barkTime(ctx.minute);
    const sleeping = npc.activity === 'sleep';
    const out: BarkDef[] = [];
    for (const b of own.length || sleeping ? [...own, ...all] : own) {
      if (b.once && this.used.has(b.id)) continue;
      if (sleeping ? !b.activity?.includes('sleep') : b.activity && !b.activity.includes(npc.activity)) continue;
      if (b.time && !b.time.includes(time)) continue;
      if (b.hour && !hourIn(ctx.minute, b.hour)) continue;
      if (b.at && !placeMatches(b.at, npc.place)) continue;
      if (b.walking !== undefined && b.walking !== !!npc.walking) continue;
      if (b.weather && (ctx.inside && !b.weather.includes('wet') ? true : !weatherMatches(b.weather, ctx.weather))) continue;
      if (b.danger === true && !ctx.danger) continue;
      if (b.danger === false && ctx.danger) continue;
      if (b.place === 'outside' && ctx.inside) continue;
      if (b.place === 'inside' && !ctx.inside) continue;
      if (b.when && !safeEval(ctx.state, b)) continue;
      out.push(b);
    }
    return out;
  }

  private pick(list: BarkDef[], npcId: string, danger: boolean): BarkDef | null {
    if (!list.length) return null;
    const last = this.lastText.get(npcId);
    let total = 0;
    const w = list.map((b) => {
      let x = (b.weight ?? 1) * (1 + specificity(b));
      if (danger && b.danger) x *= 4;
      if (b.text === last) x *= list.length > 1 ? 0.02 : 1;
      total += x;
      return x;
    });
    let r = this.random() * total;
    for (let i = 0; i < list.length; i++) {
      r -= w[i];
      if (r <= 0) return list[i];
    }
    return list[list.length - 1];
  }

  /**
   * Pro Bild (oder alle paar Bilder) aufrufen. Gibt einen neuen Zuruf zurück, wenn einer ausgelöst wurde.
   * Ausgelöst wird beim Herankommen (Eintritt in den Radius), nie während Dialog/Menü.
   */
  update(dt: number, npcs: Iterable<BarkNpc>, ctx: BarkContext): BarkEvent | null {
    this.clock += dt;
    if (this.current && this.clock >= this.current.until) this.current = null;
    if (ctx.blocked) {
      this.current = null;
      // Radius-Zustand trotzdem nachführen, damit nach dem Dialog niemand sofort ruft
      for (const n of npcs) if (this.near(n, ctx)) this.inside.add(n.id);
      return null;
    }
    let fired: BarkEvent | null = null;
    const r2 = this.radius * this.radius;
    for (const n of npcs) {
      const near = this.near(n, ctx, r2);
      const wasNear = this.inside.has(n.id);
      if (!near) {
        // Hysterese: erst bei deutlichem Abstand wieder „draußen“
        if (wasNear && this.dist2(n, ctx) > r2 * 1.8) this.inside.delete(n.id);
        continue;
      }
      if (wasNear) continue;
      this.inside.add(n.id);
      if (fired || n.talking) continue;
      if (this.current) continue;
      if (this.clock - this.lastGlobal < this.globalCooldown) continue;
      const lastN = this.lastNpc.get(n.id);
      if (lastN !== undefined && this.clock - lastN < this.npcCooldown) continue;
      const danger = ctx.danger;
      if (!danger && this.random() > this.chance) continue;
      const b = this.pick(this.candidates(n, ctx), n.id, danger);
      if (!b) continue;
      this.lastGlobal = this.clock;
      this.lastNpc.set(n.id, this.clock);
      this.lastText.set(n.id, b.text);
      if (b.once) this.used.add(b.id);
      const duration = Math.min(7, Math.max(2.8, 1.6 + b.text.length * 0.055));
      this.current = { npc: n.id, text: b.text, until: this.clock + duration };
      const words = b.text.split(/\s+/).length;
      fired = { npc: n.id, text: b.text, duration, voice: n.voice, syllables: Math.min(14, Math.max(2, Math.round(words * 1.4))) };
    }
    return fired;
  }

  private dist2(n: BarkNpc, ctx: BarkContext): number {
    const dx = n.x - ctx.playerPos.x, dz = n.z - ctx.playerPos.z, dy = n.y - ctx.playerPos.y;
    return dx * dx + dz * dz + dy * dy * 0.25;
  }

  private near(n: BarkNpc, ctx: BarkContext, r2 = this.radius * this.radius): boolean {
    return n.area === ctx.playerArea && this.dist2(n, ctx) < r2;
  }

  /** Alle Definitionen (Tests/Werkzeuge) */
  get all(): readonly BarkDef[] {
    return this.defs;
  }
}

function safeEval(state: GameState, b: BarkDef): boolean {
  try {
    return evalAll(state, b.when);
  } catch {
    return false;
  }
}
