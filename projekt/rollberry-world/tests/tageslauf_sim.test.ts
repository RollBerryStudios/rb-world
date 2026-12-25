import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { NPCS } from '../src/data/npcs';
import { defaultAppearance } from '../src/data/races';
import type { ScheduleEntry } from '../src/data/types';
import { EICHENFURT } from '../src/data/world/eichenfurt';
import { NpcManager } from '../src/engine/npcs';
import { createNewGame } from '../src/systems/newgame';
import type { GameState } from '../src/systems/state';
import { CollisionWorld } from '../src/world/collision';
import { buildingColliders, deckColliders, interiorColliders, propColliders } from '../src/world/footprints';
import { buildRegionNavGraph } from '../src/world/navigation';

/**
 * Ein ganzer Tag mit der ECHTEN Bewegungslogik der Bewohner (`NpcManager.update` → `think`), ohne Bild (Version 2.24).
 *
 * `tests/tagesplaene.test.ts` rechnet die Wege auf dem Wegenetz nach. Dieser Test lässt die Figuren wirklich gehen:
 * zwei Spieltage in Schritten von einer Viertelsekunde (eine Spielminute dauert eine Sekunde), ausgewertet wird der
 * zweite Tag. So ist belegt – und nicht nur ausgerechnet –, dass jede Figur an jedem Ort ihres Plans ankommt, dass
 * abends alle sieben am Feuer sitzen, dass keine zwei Figuren ineinander stehen und dass Runden ihre Punkte erreichen.
 * Bisher ließ sich das nur per Zeitsprung im Browser ansehen, und der setzt jede Figur einfach an ihren Platz.
 */
const EXT = 'eichenfurt.exterior';
const DAY = 1440;
const DT = 0.25;
const H = (h: number) => h * 60;
const hm = (m: number) => `${Math.floor((((m % DAY) + DAY) % DAY) / 60)}:${String(Math.floor((((m % DAY) + DAY) % DAY) % 60)).padStart(2, '0')}`;
const COMPANY = ['yaevis', 'tibba', 'thorwall', 'pelaios', 'milo', 'lionora', 'allanon'];

interface Sample {
  t: number;
  node: string;
  walking: boolean;
  area: string;
  x: number;
  z: number;
  yaw: number;
  activity: string;
  place: string | null;
  present: boolean;
}

function makeManager(): NpcManager {
  const worlds = new Map<string, CollisionWorld>();
  worlds.set(EXT, new CollisionWorld([...buildingColliders(EICHENFURT), ...propColliders(EICHENFURT), ...deckColliders(EICHENFURT)]));
  for (const a of EICHENFURT.areas) if (a.interior) worlds.set(a.id, new CollisionWorld(interiorColliders(a.interior)));
  const nav = buildRegionNavGraph(EICHENFURT, (a) => worlds.get(a) ?? null);
  // Welt ohne Bild: Wegenetz, flacher Boden, leere Szene – mehr braucht die Bewegungslogik nicht
  const world = { scene: new THREE.Scene(), nav, hf: { walkHeightAt: () => 0 }, trackShadowCaster: () => undefined, untrackShadowCaster: () => undefined };
  return new NpcManager(world as never);
}

function newState(flags: Record<string, boolean> = {}): GameState {
  const s = createNewGame({ name: 'Sim', appearance: defaultAppearance('human', 'm'), outfitId: 'traveler', id: 'sim', now: '2026-01-01T00:00:00.000Z' });
  Object.assign(s.world.flags, flags);
  return s;
}

/** zwei Tage laufen lassen; Stichprobe jede Spielminute des zweiten Tages */
function simulate(flags: Record<string, boolean> = {}): { samples: Map<string, Sample[]>; mgr: NpcManager; state: GameState } {
  const mgr = makeManager();
  const state = newState(flags);
  state.world.minute = 0;
  mgr.snapAll(state);
  const far = new THREE.Vector3(9999, 0, 9999);
  const samples = new Map<string, Sample[]>();
  const steps = (2 * DAY) / DT;
  for (let step = 0; step < steps; step++) {
    const t = step * DT;
    state.world.minute = t % DAY;
    mgr.update(DT, state, 'nirgends', far, true);
    if (t >= DAY && step % (1 / DT) === 0) {
      for (const n of mgr.list) {
        let list = samples.get(n.def.id);
        if (!list) samples.set(n.def.id, (list = []));
        list.push({ t: t - DAY, node: n.node, walking: n.walking, area: n.area, x: n.x, z: n.z, yaw: n.yaw, activity: n.activity, place: mgr.placeOf(n), present: n.present });
      }
    }
  }
  return { samples, mgr, state };
}

const BASE = simulate();

/** längste zusammenhängende Zeit (Minuten), die die Figur im Fenster [from, to) an einem der Knoten steht */
function longestStay(list: Sample[], nodes: (n: string) => boolean, from: number, to: number): number {
  let best = 0;
  let run = 0;
  for (let t = from; t < to; t++) {
    const s = list[((t % DAY) + DAY) % DAY];
    if (s && !s.walking && nodes(s.node)) best = Math.max(best, ++run);
    else run = 0;
  }
  return best;
}

describe('Tageslauf mit echter Bewegung', () => {
  it('jede Figur kommt an jedem Ort ihres Tagesplans an und bleibt mindestens 20 Minuten', () => {
    const bad: string[] = [];
    for (const def of NPCS) {
      const list = BASE.samples.get(def.id);
      if (!list || !list.some((s) => s.present)) continue; // Figuren, die es zu Spielbeginn noch nicht gibt
      const plan: ScheduleEntry[] = def.schedule.filter((e) => !e.when).sort((a, b) => a.at - b.at);
      plan.forEach((e, i) => {
        const next = plan[(i + 1) % plan.length];
        if (plan.length > 1 && next.node === e.node && !e.wander) return; // derselbe Ort: zählt beim nächsten Eintrag mit
        let to = next.at;
        while (to <= e.at) to += DAY;
        // Aufenthalte am selben Ort über mehrere Einträge hinweg (Schlaf über Mitternacht) zusammen sehen
        let from = e.at;
        for (let k = 1; k < plan.length; k++) {
          const prev = plan[(i - k + plan.length) % plan.length];
          if (prev.node !== e.node || prev.wander) break;
          from = prev.at > from ? prev.at - DAY : prev.at;
        }
        const here = e.wander?.length ? (n: string) => e.wander!.includes(n) : (n: string) => n === e.node;
        const stay = longestStay(list, here, from, to + 1);
        const need = plan.length === 1 ? 1 : e.wander?.length ? 5 : 20;
        if (stay < need) bad.push(`${def.id}: ${hm(e.at)} ${e.wander?.length ? 'Runde ' + e.wander.join('/') : e.node} – steht dort höchstens ${stay} min`);
      });
    }
    expect(bad).toEqual([]);
  });

  it('keine zwei Figuren stehen je ineinander (Abstand zweier Stehender mindestens 0,9 m)', () => {
    const ids = [...BASE.samples.keys()];
    let min = Infinity;
    let where = '';
    for (let t = 0; t < DAY; t++) {
      for (let i = 0; i < ids.length; i++) {
        const a = BASE.samples.get(ids[i])![t];
        if (!a.present || a.walking || a.area === 'offstage') continue;
        for (let j = i + 1; j < ids.length; j++) {
          const b = BASE.samples.get(ids[j])![t];
          if (!b.present || b.walking || b.area !== a.area) continue;
          if (a.activity === 'sleep' && b.activity === 'sleep') continue; // Ehebett der Mahlsteins
          const d = Math.hypot(a.x - b.x, a.z - b.z);
          if (d < min) {
            min = d;
            where = `${hm(t)} ${ids[i]}@${a.node} / ${ids[j]}@${b.node}`;
          }
        }
      }
    }
    expect(min, where).toBeGreaterThanOrEqual(0.9);
  });

  it('abends sitzen alle sieben wirklich am Feuer: von 19:30 bis 21:30 durchgehend', () => {
    for (const id of COMPANY) {
      const list = BASE.samples.get(id)!;
      for (let t = H(19.5); t < H(21.5); t++) {
        const s = list[t];
        expect(!s.walking && /^camp\.f[1-7]$/.test(s.node), `${id} um ${hm(t)}: ${s.walking ? 'unterwegs' : s.node}`).toBe(true);
        expect(['sit', 'drink', 'read']).toContain(s.activity);
      }
    }
  });

  it('Thorwall und Milo stehen nachmittags mindestens eine halbe Stunde gemeinsam an der Brückenfuge', () => {
    const th = BASE.samples.get('thorwall')!;
    const mi = BASE.samples.get('milo')!;
    let both = 0;
    for (let t = H(15); t < H(18); t++) if (!th[t].walking && th[t].node === 'bridge.joint_t' && !mi[t].walking && mi[t].node === 'bridge.joint_m') both++;
    expect(both).toBeGreaterThanOrEqual(30);
  });

  it('Runden erreichen ihre Punkte: Rhogars Nachtstreife, Aldrics Marktrunde, Almas Weide', () => {
    const points = (id: string, from: number, to: number) => new Set(BASE.samples.get(id)!.slice(from, to).filter((s) => !s.walking).map((s) => s.node));
    const patrol = points('rhogar', H(20), H(23.5));
    for (const p of patrol) expect(['watch.patrol1', 'market.w', 'watch.patrol2', 'market.s', 'watch.patrol3', 'bridge.guard']).toContain(p);
    expect([...patrol].filter((p) => p !== 'bridge.guard').length, [...patrol].join()).toBeGreaterThanOrEqual(2);
    expect([...points('aldric', H(12), H(14))].filter((p) => p.startsWith('market.')).length).toBeGreaterThanOrEqual(2);
    expect([...points('alma', H(13), H(19.5))].filter((p) => p.startsWith('hamlet.meadow')).length).toBeGreaterThanOrEqual(2);
  });

  it('auf der Runde gilt der zuletzt erreichte Punkt als Ort – auch im Gehen; auf dem Weg zur Arbeit gilt keiner', () => {
    const aldric = BASE.samples.get('aldric')!;
    const onRound = aldric.slice(H(12), H(14)).filter((s) => s.walking && s.place);
    expect(onRound.length).toBeGreaterThan(0);
    for (const s of onRound) expect(s.place!.startsWith('market.')).toBe(true);
    // Hilde auf der Landstraße (kurz nach acht): unterwegs, kein Ort – sie bekommt die neutrale Begrüßung
    const hilde = BASE.samples.get('hilde')![H(8.5)];
    expect([hilde.walking, hilde.place]).toEqual([true, null]);
    // und um zehn steht sie hinter dem Tuchstand
    const at10 = BASE.samples.get('hilde')![H(10)];
    expect([at10.walking, at10.place]).toEqual([false, 'market.stall2']);
  });

  it('wer unterwegs angesprochen wird, bleibt stehen und dreht sich zur Spielfigur', () => {
    const mgr = makeManager();
    const state = newState();
    const far = new THREE.Vector3(9999, 0, 9999);
    state.world.minute = H(7.7);
    mgr.snapAll(state);
    // bis Hilde losgegangen ist und draußen auf der Straße läuft
    const hilde = mgr.get('hilde')!;
    for (let t = H(7.7); t < H(8.4); t += DT) {
      state.world.minute = t;
      mgr.update(DT, state, 'nirgends', far, true);
    }
    expect(hilde.walking).toBe(true);
    expect(hilde.area).toBe(EXT);
    const player = new THREE.Vector3(hilde.x - 1.2, 0, hilde.z + 0.6);
    const before = { x: hilde.x, z: hilde.z };
    mgr.beginTalk('hilde', player);
    for (let i = 0; i < 40; i++) mgr.update(DT, state, 'nirgends', far, true);
    expect(hilde.yaw).toBeCloseTo(Math.atan2(player.x - hilde.x, player.z - hilde.z), 5);
    expect(Math.hypot(hilde.x - before.x, hilde.z - before.z)).toBeLessThan(0.01); // bleibt stehen
    expect(mgr.placeOf(hilde)).toBeNull();
    mgr.endTalk();
    for (let i = 0; i < 40; i++) mgr.update(DT, state, 'nirgends', far, true);
    expect(Math.hypot(hilde.x - before.x, hilde.z - before.z)).toBeGreaterThan(5); // geht weiter
  });
});

describe('Tageslauf nach der Geschichte', () => {
  const STORY = simulate({ 'yaevis.tracks_done': true, 'thorwall.vigil_ready': true });

  it('Yaevis erreicht nachts den Pfad am Mundloch und wacht dort bis fünf', () => {
    const list = STORY.samples.get('yaevis')!;
    const arrive = list.findIndex((s, t) => t < H(5) && !s.walking && s.node === 'mine.watch');
    expect(arrive, 'Ankunft nach Mitternacht').toBeGreaterThanOrEqual(0);
    expect(arrive).toBeLessThanOrEqual(H(0.75));
    for (let t = arrive; t < H(5); t++) expect(list[t].node, hm(t)).toBe('mine.watch');
    // und abends sitzt sie trotzdem mit am Feuer
    for (let t = H(19.5); t < H(21.5); t++) expect(list[t].node, hm(t)).toBe('camp.f4');
  });

  it('Allanon wartet tagsüber am Mundloch und ist abends rechtzeitig am Feuer', () => {
    const list = STORY.samples.get('allanon')!;
    expect(longestStay(list, (n) => n === 'mine.wait', H(7), H(17))).toBeGreaterThanOrEqual(240);
    for (let t = H(19.5); t < H(21.5); t++) expect(list[t].node, hm(t)).toBe('camp.f5');
  });
});
