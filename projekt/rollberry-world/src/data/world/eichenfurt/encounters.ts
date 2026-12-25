import type { Effect, EncounterDef, ResolveHow, TrapDef, Vec2 } from '../../types';
import { yawOf } from '../geometry';
import { MINE_AREA, mineCell } from './mine';

/**
 * Kreaturengruppen und Fallen der Region Eichenfurt (docs/SPEC_WELT.md §4.2 und §5.5): Gefahren, keine Gegner.
 * Gruppen werden friedlich gelöst (`resolvedBy`, EP `xp`, `onResolve`); Goblin-Gruppen verschwinden nach der
 * Unterhandlung mit Krummzahn von selbst (src/rules/groups.ts). Fallen kosten feste Leben (`damage`).
 * Monsterpositionen liegen auf begehbarem Grund: außen innerhalb der Lichtungen bzw. auf Wegen
 * (dort wachsen weder Bäume noch große Felsen), innen auf begehbaren Zellen der Stollenkarte
 * (geprüft in tests/dungeon_world.test.ts).
 */

const EXT = 'eichenfurt.exterior';
const CRYPT = 'eichenfurt.crypt';
const RUIN: Vec2 = [128, -140];
const rp = (dx: number, dz: number): Vec2 => [RUIN[0] + dx, RUIN[1] + dz];
const M = mineCell;

/** Wolfsbau am Westhang */
export const WOLF_DEN: Vec2 = [-140, -34];
/** Goblinlager im Dämmerwald */
export const GOBLIN_CAMP: Vec2 = [150, -62];
/** Lichtung der nächtlichen Wölfe am Waldweg */
export const NIGHT_WOLVES: Vec2 = [110, -31];

const DEN_APPROACH: Vec2 = [-136, -18];

export const ENCOUNTERS: EncounterDef[] = [
  {
    id: 'enc.wolves_den',
    name: 'Wolfsbau',
    area: EXT,
    center: WOLF_DEN,
    monsters: [
      { id: 'w1', monster: 'wolf', pos: [-137.5, -31.0], yaw: yawOf([-137.5, -31.0], DEN_APPROACH) },
      { id: 'w2', monster: 'wolf', pos: [-142.5, -30.5], yaw: yawOf([-142.5, -30.5], DEN_APPROACH) },
      { id: 'alpha', monster: 'dire_wolf', name: 'Graufell', pos: [-141.0, -36.5], yaw: yawOf([-141.0, -36.5], DEN_APPROACH) },
    ],
    leashRadius: 40,
    homeRadius: 12,
    // vertrieben (Kampfschrei, Funken, Lärm – während Graufell zusieht) oder beruhigt (Köder, Melodie, Tiere besänftigen)
    resolvedBy: ['scare', 'calm'],
    xp: 100,
    // Art der Lösung → wolves.driven_off bzw. wolves.calmed über GROUP_OUTCOME_EFFECTS (unten)
    onResolve: [],
  },
  {
    id: 'enc.night_wolves',
    name: 'Wölfe im Dämmerwald',
    area: EXT,
    center: NIGHT_WOLVES,
    monsters: [
      { id: 'w1', monster: 'wolf', pos: [108.5, -29.5], yaw: -1.4 },
      { id: 'w2', monster: 'wolf', pos: [111.8, -32.6], yaw: -1.8 },
    ],
    leashRadius: 35,
    // nur Gefahr: Scheuchen wirkt kurz, nach drei Tagen sind sie wieder da
    when: [{ hour: [21, 5] }],
    respawnDays: 3,
  },
  {
    id: 'enc.goblin_camp',
    name: 'Goblinlager',
    area: EXT,
    center: GOBLIN_CAMP,
    monsters: [
      { id: 'g1', monster: 'goblin', pos: [146.5, -60.0], yaw: -1.7 },
      { id: 'g2', monster: 'goblin', pos: [153.2, -64.2], yaw: -2.2 },
      { id: 'a1', monster: 'goblin_archer', pos: [151.5, -56.2], yaw: -1.9 },
    ],
    leashRadius: 40,
    homeRadius: 14,
    // Lärm und Feuer am Lager jagen die drei Hals über Kopf in den Stollen (der Befehl in der Kiste bleibt liegen)
    resolvedBy: ['scare'],
    xp: 50,
    onResolve: [{ type: 'setFlag', flag: 'goblins.camp_cleared' }],
  },
  {
    id: 'enc.crypt_guardians',
    name: 'Wächter der Gruft',
    area: CRYPT,
    center: [0, -1.5],
    monsters: [
      { id: 's1', monster: 'skeleton', pos: [-5.6, -0.8], yaw: Math.PI / 2 },
      { id: 's2', monster: 'skeleton', pos: [5.4, 1.5], yaw: -Math.PI / 2 },
    ],
    leashRadius: 25,
    // erheben sich, sobald das Amulett genommen ist: Flucht nach oben; Bannen/Weihwasser verschafft Zeit.
    // Nach dem Ritus (q_undead) ruhen auch sie.
    ambushFlag: 'ruin.amulet_taken',
    when: [{ notFlag: 'undead.rite_done' }],
  },
  {
    id: 'enc.ruin_night',
    name: 'Ruhelose Gebeine',
    area: EXT,
    center: RUIN,
    monsters: [
      { id: 's1', monster: 'skeleton', pos: rp(-3, 3), yaw: Math.PI },
      { id: 's2', monster: 'skeleton', pos: rp(3.5, 1.5), yaw: Math.PI },
      { id: 'a1', monster: 'skeleton_archer', pos: rp(-8.5, -8), yaw: 0.6 },
      { id: 'cap', monster: 'skeleton_captain', name: 'Hauptmann Varn', pos: rp(1.5, -6.5), yaw: 0 },
    ],
    leashRadius: 40,
    homeRadius: 14,
    when: [{ flag: 'ruin.amulet_taken' }, { hour: [20, 5] }],
    // Ritus an den Gebeinen (Sonderobjekt ruin.bones, q_undead) – alle sinken zusammen
    resolvedBy: ['rite'],
    xp: 150,
    onResolve: [{ type: 'setFlag', flag: 'undead.ruin_cleared' }],
  },
  {
    id: 'enc.mine_rats',
    name: 'Ratten im Eingangsstollen',
    area: MINE_AREA,
    center: M(14, 19),
    monsters: [
      { id: 'r1', monster: 'rat', pos: M(15, 19, 0, 0.3), yaw: Math.PI },
      { id: 'r2', monster: 'rat', pos: M(15, 20, 0, 0.2), yaw: 0.4 },
    ],
    leashRadius: 30,
  },
  {
    id: 'enc.mine_spiders',
    name: 'Spinnenhöhle',
    area: MINE_AREA,
    center: M(4, 13),
    monsters: [
      { id: 's1', monster: 'spider_small', pos: M(3, 10, 0.4, 0.2), yaw: 1.2 },
      { id: 's2', monster: 'spider_small', pos: M(4, 17, 0.6, 0), yaw: 2.4 },
      { id: 'queen', monster: 'spider', pos: M(4, 13, -0.4, -0.2), yaw: Math.PI / 2 },
    ],
    leashRadius: 30,
    // nur Gefahr: Licht und Feuer halten sie fern; die Netze vor der Höhle (mine.webs) brennen
  },
  {
    id: 'enc.mine_guards',
    name: 'Wachstube',
    area: MINE_AREA,
    center: M(15, 3),
    monsters: [
      { id: 'g1', monster: 'goblin', pos: M(13, 3, 0.2, 0.4), yaw: 0.3 },
      { id: 'a1', monster: 'goblin_archer', pos: M(17, 4, 0, -0.2), yaw: -0.5 },
    ],
    leashRadius: 30,
  },
  {
    id: 'enc.mine_warren',
    name: 'Goblinbau',
    area: MINE_AREA,
    center: M(25, 4),
    monsters: [
      { id: 'g1', monster: 'goblin', pos: M(23, 3, 0, 0.3), yaw: -1.6 },
      { id: 'g2', monster: 'goblin', pos: M(27, 4, 0, 0), yaw: 2.6 },
      { id: 'a1', monster: 'goblin_archer', pos: M(26, 1, 0.2, 0.3), yaw: Math.PI / 2 },
    ],
    leashRadius: 30,
  },
  {
    id: 'enc.mine_boss',
    name: 'Krummzahns Halle',
    area: MINE_AREA,
    center: M(30, 12),
    monsters: [
      { id: 'boss', monster: 'goblin_boss', name: 'Krummzahn', pos: M(32, 12, 0, 0.4), yaw: -Math.PI / 2 },
      { id: 'worg', monster: 'worg', name: 'Schattenfang', pos: M(30, 13, 0, 0.2), yaw: -Math.PI / 2 },
      { id: 'g1', monster: 'goblin', pos: M(28, 10, 0.4, 0.4), yaw: -2.4 },
    ],
    leashRadius: 30,
    homeRadius: 10,
    // Unterhandlung beim Betreten der Halle (dlg.krummzahn): Erfolg → alle Goblin-Gruppen ziehen ab
    resolvedBy: ['parley'],
    xp: 150,
    parley: { dialog: 'dlg.krummzahn', speaker: 'Krummzahn', title: 'Goblinhäuptling', monster: 'boss' },
  },
];

export const TRAPS: TrapDef[] = [
  { id: 'trap.mine_darts', name: 'Pfeilfalle', area: MINE_AREA, pos: M(10, 13), radius: 0.9, kind: 'darts', damage: 4 },
  {
    id: 'trap.mine_bell',
    name: 'Alarmglocke',
    area: MINE_AREA,
    pos: M(14, 7, 1, -0.2),
    radius: 1.1,
    kind: 'bell',
    damage: 0,
    // Die Glocke weckt die Wachstube
    onTrigger: [{ type: 'alertEncounter', encounter: 'enc.mine_guards' }],
  },
  { id: 'trap.mine_rockfall', name: 'Steinschlag', area: MINE_AREA, pos: M(14, 9, 1, 0), radius: 1.1, kind: 'rockfall', damage: 6 },
  { id: 'trap.mine_pit', name: 'Fallgrube', area: MINE_AREA, pos: M(28, 8, 1, 0), radius: 1.0, kind: 'pit', damage: 5 },
];

/**
 * Zusätzliche Effekte je Lösungsart einer Gruppe (`onResolve` gilt für jede Art). Das Spiel führt sie nach
 * `resolveGroup` (src/rules/groups.ts) zusammen mit `onResolve` aus – siehe `groupOutcomeEffects`.
 */
export const GROUP_OUTCOME_EFFECTS: Record<string, Partial<Record<ResolveHow, Effect[]>>> = {
  'enc.wolves_den': {
    scare: [{ type: 'setFlag', flag: 'wolves.driven_off' }],
    calm: [{ type: 'setFlag', flag: 'wolves.calmed' }],
  },
};

/** Effekte, die eine Lösung `how` der Gruppe `id` zusätzlich zu `onResolve` auslöst (leer, wenn keine) */
export function groupOutcomeEffects(id: string, how: ResolveHow): Effect[] {
  return [...(GROUP_OUTCOME_EFFECTS[id]?.[how] ?? [])];
}
