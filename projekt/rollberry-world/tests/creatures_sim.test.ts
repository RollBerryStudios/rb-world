import { describe, expect, it } from 'vitest';
import { mulberry32 } from '../src/core/math';
import { defaultAppearance } from '../src/data/races';
import type { ClassId, CreatureDef, EncounterDef, RaceId } from '../src/data/types';
import { CreatureSim, SIM, type SimEnv, type SimEvent, type SimPlayer } from '../src/engine/creatures/sim';
import { noticeContextFor, noticeRadius, touchDamageFor } from '../src/engine/creatures/rules';
import { addItem, equipItem } from '../src/systems/inventory';
import { createNewGame } from '../src/systems/newgame';
import type { GameState } from '../src/systems/state';

/**
 * Verhaltensautomat der Kreaturen (docs/SPEC_WELT.md §4) – ohne three.js:
 * Entdeckung, Verfolgung, Berührung, Heimkehr, Verscheuchen/Beruhigen/Bannen, Gruppenlogik, Lösung am Bau.
 */

const game = (race: RaceId = 'human', classId: ClassId = 'fighter'): GameState =>
  createNewGame({ name: 'Wanderer', appearance: defaultAppearance(race, 'm'), outfitId: 'peasant', id: 'cr', hero: { classId, background: 'sage', bonusTalent: race === 'human' ? 'natur' : undefined } });

interface EnvOpts {
  los?: (ax: number, az: number, bx: number, bz: number) => boolean;
  walkable?: (x: number, z: number) => boolean;
  radius?: (c: CreatureDef, g: number | undefined) => number;
}

function env(o: EnvOpts = {}): SimEnv {
  return {
    noticeRadius: o.radius ?? ((c, g) => g ?? c.noticeRadius),
    lineOfSight: o.los ?? (() => true),
    slide: (_fx, _fz, tx, tz) => ({ x: tx, z: tz }),
    preferPaths: false,
    walkable: (x, z) => (o.walkable ? o.walkable(x, z) : true),
    random: mulberry32(7),
  };
}

const player = (x: number, z: number, extra: Partial<SimPlayer> = {}): SimPlayer => ({
  x, z, radius: 0.35, present: true, running: false, invisible: false, sanctuary: false, unstoppable: false, lightAvoid: 0, fireAvoid: 0, burnsWebs: false, ...extra,
});

const DEN: EncounterDef = {
  id: 'enc.den', name: 'Wolfsbau', area: 'a', center: [0, 0], leashRadius: 40, homeRadius: 12, resolvedBy: ['scare', 'calm'], xp: 150,
  monsters: [
    { id: 'w1', monster: 'wolf', pos: [2, 0] },
    { id: 'w2', monster: 'wolf', pos: [-2, 0] },
    { id: 'alpha', monster: 'dire_wolf', name: 'Graufell', pos: [0, -2] },
  ],
};
const CAMP: EncounterDef = {
  id: 'enc.camp', name: 'Lager', area: 'a', center: [0, 0], leashRadius: 35,
  monsters: [
    { id: 'g1', monster: 'goblin', pos: [1.5, 0] },
    { id: 'a1', monster: 'goblin_archer', pos: [-1.5, 0] },
  ],
};
const CRYPT: EncounterDef = {
  id: 'enc.crypt', name: 'Gruft', area: 'a', center: [0, 0], leashRadius: 25, ambushFlag: 'ruin.amulet_taken',
  monsters: [
    { id: 's1', monster: 'skeleton', pos: [1, 0] },
    { id: 'cap', monster: 'skeleton_captain', pos: [-1, 0] },
  ],
};
const HALL: EncounterDef = {
  id: 'enc.hall', name: 'Halle', area: 'a', center: [0, 0], leashRadius: 30, resolvedBy: ['parley'],
  parley: { dialog: 'dlg.krummzahn', speaker: 'Krummzahn', title: 'Goblinboss', monster: 'boss' },
  monsters: [
    { id: 'boss', monster: 'goblin_boss', pos: [0, -3] },
    { id: 'worg', monster: 'worg', pos: [1.5, -2] },
  ],
};

/** n Bilder à dt simulieren; player optional je Bild neu */
function run(sim: CreatureSim, seconds: number, p: SimPlayer | ((t: number) => SimPlayer), dt = 0.05): SimEvent[] {
  const ev: SimEvent[] = [];
  for (let t = 0; t < seconds; t += dt) {
    sim.update(dt, typeof p === 'function' ? p(t) : p);
    ev.push(...sim.drain());
  }
  return ev;
}

const modes = (sim: CreatureSim) => Object.fromEntries(sim.creatures.map((c) => [c.memberId, c.mode]));

describe('Entdeckung', () => {
  it('ruht, solange die Spielfigur weit weg ist', () => {
    const sim = new CreatureSim(env());
    sim.addGroup(DEN);
    const ev = run(sim, 3, player(0, 35));
    expect(ev.filter((e) => e.type === 'notice')).toHaveLength(0);
    expect(sim.creatures.every((c) => c.mode === 'rest')).toBe(true);
    expect(sim.threat()).toEqual({ danger: 0, noticed: false });
  });

  it('im Bemerk-Radius mit Sichtlinie: 1 s Zögern mit Ausrufezeichen, dann Jagd – die ganze Gruppe wird alarmiert', () => {
    const sim = new CreatureSim(env());
    sim.addGroup(DEN);
    const ev = run(sim, 0.4, player(0, 12));
    const notices = ev.filter((e) => e.type === 'notice');
    expect(notices.length).toBe(3);
    expect(sim.creatures.every((c) => c.mode === 'alert' && c.marker === 'alert')).toBe(true);
    expect(sim.threat().noticed).toBe(true);
    run(sim, 1.3, player(0, 12));
    expect(sim.creatures.every((c) => c.mode === 'chase')).toBe(true);
    expect(sim.hostileNear(20)).toBe(true);
  });

  it('ohne Sichtlinie kein Bemerken (außer ganz nah)', () => {
    const sim = new CreatureSim(env({ los: () => false }));
    sim.addGroup(DEN);
    run(sim, 2, player(0, 10));
    expect(sim.creatures.every((c) => c.mode === 'rest' || c.mode === 'wary')).toBe(true);
    expect(sim.threat().noticed).toBe(false);
    const ev = run(sim, 0.5, player(2, 1.5));
    expect(ev.some((e) => e.type === 'notice')).toBe(true);
  });

  it('am Rand des Radius: Fragezeichen (wachsam), danach wieder Ruhe', () => {
    const sim = new CreatureSim(env());
    sim.addGroup({ ...DEN, monsters: [DEN.monsters[0]] });
    const ev = run(sim, 0.5, player(2, 15 + 3));
    expect(ev.some((e) => e.type === 'wary')).toBe(true);
    const w = sim.creatures[0];
    expect(w.mode).toBe('wary');
    expect(w.marker).toBe('question');
    expect(w.look).toBe('player');
    run(sim, 3, player(2, 40));
    expect(w.mode).toBe('rest');
    expect(w.marker).toBe('none');
  });

  it('Schleichen (Talent), Schatten und Tarnmantel verkleinern den Bemerk-Radius (rules/groups.ts)', () => {
    const rogue = game('halfling', 'rogue'); // Talent Schleichen
    const fighter = game('human', 'fighter');
    const wolfR = (s: GameState, inp: Parameters<typeof noticeContextFor>[1]) => (c: CreatureDef, g: number | undefined) => noticeRadius(s, c, g, noticeContextFor(s, inp));
    const at = player(2, 9);
    // Kämpfer gehend: bemerkt
    let sim = new CreatureSim(env({ radius: wolfR(fighter, { sneaking: false, running: false }) }));
    sim.addGroup({ ...DEN, monsters: [DEN.monsters[0]] });
    expect(run(sim, 0.5, at).some((e) => e.type === 'notice')).toBe(true);
    // Kämpfer schleichend (× 0,5 → 7,5 m): nicht bemerkt
    sim = new CreatureSim(env({ radius: wolfR(fighter, { sneaking: true, running: false }) }));
    sim.addGroup({ ...DEN, monsters: [DEN.monsters[0]] });
    expect(run(sim, 0.5, at).some((e) => e.type === 'notice')).toBe(false);
    // Halbling-Schurke schleichend (× 0,35 → 5,25 m): bei 6 m nicht bemerkt
    sim = new CreatureSim(env({ radius: wolfR(rogue, { sneaking: true, running: false }) }));
    sim.addGroup({ ...DEN, monsters: [DEN.monsters[0]] });
    expect(run(sim, 0.5, player(2, 6)).some((e) => e.type === 'notice')).toBe(false);
    // Schatten (× 0,2 → 3 m): bei 4 m nicht bemerkt
    sim = new CreatureSim(env({ radius: wolfR(fighter, { sneaking: false, running: false, shadow: true }) }));
    sim.addGroup({ ...DEN, monsters: [DEN.monsters[0]] });
    expect(run(sim, 0.5, player(2, 4)).some((e) => e.type === 'notice')).toBe(false);
    // Rennen (× 1,4 → 21 m): bei 19 m bemerkt
    sim = new CreatureSim(env({ radius: wolfR(fighter, { sneaking: false, running: true }) }));
    sim.addGroup({ ...DEN, monsters: [DEN.monsters[0]] });
    expect(run(sim, 0.5, player(2, 19)).some((e) => e.type === 'notice')).toBe(true);
    // Tarnmantel: unsichtbar
    sim = new CreatureSim(env({ radius: wolfR(fighter, { sneaking: false, running: false, camouflaged: true }) }));
    sim.addGroup({ ...DEN, monsters: [DEN.monsters[0]] });
    expect(run(sim, 0.5, player(2, 3)).some((e) => e.type === 'notice')).toBe(false);
  });
});

describe('Verfolgung, Berührung, Heimkehr', () => {
  it('jagt mit Jagdtempo, Berührung unter 1,1 m: Ereignis mit 2 m Zurückstoßen, dann 1,5 s Pause', () => {
    const sim = new CreatureSim(env());
    sim.addGroup({ ...DEN, monsters: [{ id: 'w', monster: 'worg', pos: [0, 0] }] });
    const ev = run(sim, 6, player(0, 8));
    const touch = ev.find((e) => e.type === 'touch');
    expect(touch).toBeTruthy();
    if (touch?.type !== 'touch') throw new Error('keine Berührung');
    expect(Math.hypot(touch.pushX, touch.pushZ)).toBeCloseTo(SIM.push, 5);
    expect(touch.pushZ).toBeGreaterThan(0); // weg von der Kreatur
    const c = sim.creatures[0];
    // Pause: in der nächsten Sekunde keine weitere Berührung
    const after = run(sim, 1.2, player(c.x, c.z + 1.6));
    expect(after.filter((e) => e.type === 'touch')).toHaveLength(0);
  });

  it('kehrt heim, wenn die Spielfigur die Leine verlässt; ignoriert sie danach kurz', () => {
    const sim = new CreatureSim(env());
    sim.addGroup({ ...DEN, leashRadius: 20, monsters: [{ id: 'w', monster: 'wolf', pos: [0, 0] }] });
    run(sim, 1.6, player(0, 10));
    const c = sim.creatures[0];
    expect(c.mode).toBe('chase');
    run(sim, 0.5, player(0, 30));
    expect(c.mode).toBe('return');
    const ev = run(sim, 25, player(0, 30));
    expect(ev.some((e) => e.type === 'home')).toBe(true);
    expect(c.mode).toBe('rest');
    // ruht wieder am Bau (Choreografie: liegen oder ein paar Schritte umherstreifen)
    expect(Math.hypot(c.x - c.homeX, c.z - c.homeZ)).toBeLessThan(4);
  });

  it('Spur verloren (unsichtbar): sucht an der letzten Stelle, dann heim', () => {
    const sim = new CreatureSim(env());
    sim.addGroup({ ...DEN, monsters: [{ id: 'w', monster: 'wolf', pos: [0, 0] }] });
    run(sim, 1.5, player(0, 12));
    const c = sim.creatures[0];
    expect(c.mode).toBe('chase');
    const ev = run(sim, 0.3, player(0, 12, { invisible: true }));
    expect(ev.some((e) => e.type === 'lost')).toBe(true);
    expect(c.mode).toBe('search');
    expect(c.marker).toBe('question');
    run(sim, 20, player(0, 12, { invisible: true }));
    expect(['return', 'rest']).toContain(c.mode);
  });

  it('ohne Sicht über längere Zeit gibt die Kreatur auf', () => {
    let seeing = true;
    const sim = new CreatureSim(env({ los: () => seeing }));
    sim.addGroup({ ...DEN, monsters: [{ id: 'r', monster: 'rat', pos: [0, 0] }] });
    run(sim, 1.4, player(0, 5));
    const c = sim.creatures[0];
    expect(c.mode).toBe('chase');
    seeing = false;
    // Spieler entfernt sich hinter eine Ecke
    run(sim, SIM.loseSight + 1, (t) => player(10 + t * 3, 5));
    expect(['search', 'return']).toContain(c.mode);
  });

  it('Schutzsegen: Kreaturen prallen ab, keine Berührung', () => {
    const sim = new CreatureSim(env());
    sim.addGroup({ ...DEN, monsters: [{ id: 'w', monster: 'wolf', pos: [0, 0] }] });
    const ev = run(sim, 8, player(0, 6, { sanctuary: true }));
    expect(ev.some((e) => e.type === 'bounce')).toBe(true);
    expect(ev.some((e) => e.type === 'touch')).toBe(false);
  });

  it('Unaufhaltsam: Kreaturen weichen aus statt zu berühren', () => {
    const sim = new CreatureSim(env());
    sim.addGroup({ ...DEN, monsters: [{ id: 'w', monster: 'worg', pos: [0, 0] }] });
    const ev = run(sim, 6, player(0, 7, { unstoppable: true }));
    expect(ev.some((e) => e.type === 'dodge')).toBe(true);
    expect(ev.some((e) => e.type === 'touch')).toBe(false);
  });

  it('Licht-Zauber: lichtscheue Kreaturen (Skelett) halten Abstand; Wölfe nicht', () => {
    const sim = new CreatureSim(env());
    sim.addGroup({ ...CRYPT, ambushFlag: undefined, monsters: [{ id: 's', monster: 'skeleton', pos: [0, 0] }] });
    const ev = run(sim, 10, player(0, 8, { lightAvoid: 6 }));
    expect(ev.some((e) => e.type === 'touch')).toBe(false);
    const s = sim.creatures[0];
    expect(Math.hypot(s.x - 0, s.z - 8)).toBeGreaterThan(5.4);
    const sim2 = new CreatureSim(env());
    sim2.addGroup({ ...DEN, monsters: [{ id: 'w', monster: 'wolf', pos: [0, 0] }] });
    expect(run(sim2, 6, player(0, 7, { lightAvoid: 6 })).some((e) => e.type === 'touch')).toBe(true);
  });

  it('Ohnmacht: alle kehren sofort heim', () => {
    const sim = new CreatureSim(env());
    sim.addGroup(DEN);
    run(sim, 3, player(0, 8));
    expect(sim.threat().noticed).toBe(true);
    sim.reset();
    run(sim, 0.2, player(0, 60, { present: false }));
    expect(sim.creatures.every((c) => c.mode === 'rest' && Math.hypot(c.x - c.homeX, c.z - c.homeZ) < 0.6)).toBe(true);
    expect(sim.threat().noticed).toBe(false);
  });

  it('Gefahr 0..1 steigt mit der Nähe der jagenden Kreatur', () => {
    const sim = new CreatureSim(env());
    sim.addGroup({ ...DEN, monsters: [{ id: 'w', monster: 'wolf', pos: [0, 0] }] });
    run(sim, 1.3, player(0, 12));
    const far = sim.threat().danger;
    run(sim, 0.6, player(0, 12));
    const c = sim.creatures[0];
    const near = sim.threat().danger;
    expect(c.mode === 'chase' || c.mode === 'touch').toBe(true);
    expect(near).toBeGreaterThan(far);
    expect(near).toBeLessThanOrEqual(1);
  });
});

describe('Schaden mit Schutz (rules/groups.ts creatureDamage)', () => {
  it('Schutz der Ausrüstung, Standhaft und Schwierigkeit verringern bzw. erhöhen den Schaden', () => {
    const s = game('human', 'fighter');
    const base = touchDamageFor(s, 'dire_wolf', 'normal', false);
    expect(base).toBeGreaterThanOrEqual(1);
    expect(touchDamageFor(s, 'dire_wolf', 'normal', true)).toBeLessThan(base);
    expect(touchDamageFor(s, 'dire_wolf', 'story', false)).toBeLessThan(touchDamageFor(s, 'dire_wolf', 'hard', false));
    // Kettenhemd anlegen → weniger Schaden als ohne Rüstung
    const bare = game('human', 'wizard');
    const bareDmg = touchDamageFor(bare, 'skeleton_captain', 'normal', false);
    expect(bareDmg).toBe(7);
    const armored = game('human', 'wizard');
    addItem(armored.inventory, 'chain_mail_heavy', 1, 99, { force: true });
    expect(equipItem(armored, 'chain_mail_heavy').ok).toBe(true);
    expect(touchDamageFor(armored, 'skeleton_captain', 'normal', false)).toBeLessThan(bareDmg);
  });

  it('Zwerge: Spinnengift halbiert', () => {
    expect(touchDamageFor(game('dwarf', 'fighter'), 'spider', 'normal', false)).toBeLessThan(touchDamageFor(game('human', 'fighter'), 'spider', 'normal', false));
  });
});

describe('Verscheuchen, Beruhigen, Bannen', () => {
  it('Kampfschrei am Bau mit Graufell in Reichweite: Rudel flieht und zieht ab → gelöst „scare“', () => {
    const sim = new CreatureSim(env());
    sim.addGroup(DEN);
    run(sim, 1.5, player(0, 7));
    const out = sim.applyEffect({ kind: 'scare', origin: { x: 0, z: 6 }, radius: 10, duration: 12, affects: ['beast', 'humanoid'], exceptBoss: true });
    expect(out.affected).toBe(3);
    expect(out.resolved).toEqual({ encounter: 'enc.den', how: 'scare' });
    const ev = sim.drain();
    expect(ev.some((e) => e.type === 'resolved')).toBe(true);
    expect(sim.creatures.every((c) => c.mode === 'leave')).toBe(true);
    const later = run(sim, SIM.leaveMax + 1, player(0, 6));
    expect(later.filter((e) => e.type === 'gone')).toHaveLength(3);
    expect(sim.groups).toHaveLength(0);
  });

  it('weit weg vom Bau oder ohne Graufell in Reichweite: nur Flucht, keine Lösung; Graufell flieht nur 6 s', () => {
    const sim = new CreatureSim(env());
    sim.addGroup({ ...DEN, monsters: [...DEN.monsters.slice(0, 2), { id: 'alpha', monster: 'dire_wolf', pos: [0, -9] }] });
    const out = sim.applyEffect({ kind: 'scare', origin: { x: 0, z: 4 }, radius: 7, duration: 12 });
    expect(out.affected).toBe(2);
    expect(out.resolved).toBeUndefined();
    const sim2 = new CreatureSim(env());
    sim2.addGroup(DEN);
    const far = sim2.applyEffect({ kind: 'scare', origin: { x: 0, z: 20 }, radius: 30, duration: 12 });
    expect(far.affected).toBe(3);
    expect(far.resolved).toBeUndefined();
    const alpha = sim2.creature('enc.den/alpha')!;
    const wolf = sim2.creature('enc.den/w1')!;
    expect(alpha.mode).toBe('flee');
    expect(alpha.dur).toBe(6);
    expect(wolf.dur).toBe(12);
    run(sim2, 6.5, player(0, 40));
    expect(alpha.mode).not.toBe('flee');
    expect(wolf.mode).toBe('flee');
  });

  it('Beruhigen am Bau → friedlich (keine Berührung) und gelöst „calm“', () => {
    const sim = new CreatureSim(env());
    sim.addGroup(DEN);
    run(sim, 1.5, player(0, 8));
    const out = sim.applyEffect({ kind: 'calm', origin: { x: 0, z: 5 }, radius: 10, duration: 20, affects: ['beast', 'humanoid'] });
    expect(out.resolved).toEqual({ encounter: 'enc.den', how: 'calm' });
    expect(sim.creatures.every((c) => c.mode === 'calm' && c.dur === Infinity)).toBe(true);
    const ev = run(sim, 10, player(0.5, 1));
    expect(ev.some((e) => e.type === 'touch' || e.type === 'notice')).toBe(false);
  });

  it('Melodie auf Goblins (ohne Lösung): 20 s friedlich, danach wieder Ruhe', () => {
    const sim = new CreatureSim(env());
    sim.addGroup(CAMP);
    run(sim, 1.5, player(0, 8));
    const out = sim.applyEffect({ kind: 'calm', origin: { x: 0, z: 6 }, radius: 10, duration: 20, affects: ['beast', 'humanoid'] });
    expect(out.affected).toBe(2);
    expect(out.resolved).toBeUndefined();
    expect(run(sim, 15, player(0, 3)).some((e) => e.type === 'touch')).toBe(false);
    run(sim, 6, player(0, 60));
    expect(sim.creatures.every((c) => c.mode !== 'calm')).toBe(true);
  });

  it('Fleischköder am Bau: Tiere fressen und gelten als beruhigt', () => {
    const sim = new CreatureSim(env());
    sim.addGroup(DEN);
    const out = sim.applyEffect({ kind: 'bait', origin: { x: 0, z: 9 }, point: { x: 0, z: 5 }, radius: 15, duration: 40, affects: ['beast'] });
    expect(out.affected).toBe(3);
    expect(out.resolved?.how).toBe('calm');
  });

  it('Köder fern vom Bau: Tiere fressen 40 s, keine Lösung', () => {
    const sim = new CreatureSim(env());
    sim.addGroup(DEN);
    const out = sim.applyEffect({ kind: 'bait', origin: { x: 0, z: 22 }, point: { x: 0, z: 14 }, radius: 15, duration: 40, affects: ['beast'] });
    expect(out.resolved).toBeUndefined();
    run(sim, 8, player(0, 22));
    const w = sim.creature('enc.den/w1')!;
    expect(w.mode).toBe('eat');
    expect(Math.hypot(w.x - 0, w.z - 14)).toBeLessThan(1.6);
  });

  it('Bannen: Untote fliehen (Hauptmann Varn nur 8 s); Kampfschrei wirkt nicht auf Untote', () => {
    const sim = new CreatureSim(env());
    sim.addGroup({ ...CRYPT, ambushFlag: undefined });
    const cry = sim.applyEffect({ kind: 'scare', origin: { x: 0, z: 4 }, radius: 10, duration: 12, affects: ['beast', 'humanoid'], exceptBoss: true });
    expect(cry.affected).toBe(0);
    const ward = sim.applyEffect({ kind: 'ward', origin: { x: 0, z: 4 }, radius: 12, duration: 20, affects: ['undead'] });
    expect(ward.affected).toBe(2);
    expect(ward.resolved).toBeUndefined();
    const cap = sim.creature('enc.crypt/cap')!;
    const sk = sim.creature('enc.crypt/s1')!;
    expect(cap.mode).toBe('banished');
    expect(cap.dur).toBe(8);
    expect(sk.dur).toBe(20);
    expect(cap.pose).toBe('cower');
  });

  it('Funkenflug (Kegel): erfasst nur Kreaturen vor dir; Riesenspinne flieht vor Feuer, Netze verbrennen', () => {
    const sim = new CreatureSim(env());
    sim.addGroup({
      id: 'enc.sp', name: 'Spinnen', area: 'a', center: [0, 0], leashRadius: 30,
      monsters: [{ id: 'q', monster: 'spider', pos: [0, 5] }, { id: 'b', monster: 'spider_small', pos: [0, -5] }],
    });
    const webs = sim.webs.length;
    expect(webs).toBeGreaterThan(0); // Netze rund um die Riesenspinne
    sim.addWeb(0, 3);
    const out = sim.applyEffect({ kind: 'fire', origin: { x: 0, z: 0 }, dir: { x: 0, z: 1 }, angle: 1.05, radius: 8, duration: 15 });
    expect(out.affected).toBe(1);
    expect(sim.creature('enc.sp/q')!.mode).toBe('flee');
    expect(sim.creature('enc.sp/b')!.mode).toBe('rest');
    expect(out.burnedWebs).toBeGreaterThanOrEqual(1);
    expect(sim.webs.some((w) => w.x === 0 && w.z === 3)).toBe(false);
  });

  it('Rauch: jagende Kreaturen verlieren die Spur; Goblins fliehen vor Rauch', () => {
    const sim = new CreatureSim(env());
    sim.addGroup(DEN);
    sim.addGroup({ ...CAMP, id: 'enc.camp2', center: [0, 2], monsters: [{ id: 'g', monster: 'goblin', pos: [3, 2] }] });
    run(sim, 1.6, player(0, 8));
    expect(sim.creature('enc.den/w1')!.mode).toBe('chase');
    sim.applyEffect({ kind: 'smoke', origin: { x: 0, z: 7 }, radius: 12, duration: 6 });
    expect(sim.creature('enc.den/w1')!.mode).toBe('return');
    expect(sim.creature('enc.camp2/g')!.mode).toBe('flee');
    const ev = run(sim, 2, player(0, 7));
    expect(ev.some((e) => e.type === 'notice' && e.group === 'enc.den')).toBe(false);
  });

  it('Ablenkung: ruhende Kreaturen untersuchen den Punkt, jagende nicht', () => {
    const sim = new CreatureSim(env());
    sim.addGroup(CAMP);
    sim.applyEffect({ kind: 'distract', origin: { x: 0, z: 30 }, point: { x: 6, z: 6 }, radius: 15, duration: 10 });
    expect(sim.creatures.every((c) => c.mode === 'investigate' && c.marker === 'question')).toBe(true);
    run(sim, 6, player(0, 40));
    for (const c of sim.creatures) expect(Math.hypot(c.x - 6, c.z - 6)).toBeLessThan(2.2);
    run(sim, 6, player(0, 40));
    expect(sim.creatures.every((c) => c.mode === 'return' || c.mode === 'rest')).toBe(true);
    // jagend: keine Ablenkung
    const sim2 = new CreatureSim(env());
    sim2.addGroup(CAMP);
    run(sim2, 1.6, player(0, 8));
    sim2.applyEffect({ kind: 'distract', origin: { x: 0, z: 8 }, point: { x: 6, z: 6 }, radius: 15, duration: 10 });
    expect(sim2.creatures.every((c) => c.mode === 'chase' || c.mode === 'touch')).toBe(true);
  });

  it('Ablenkendes Echo: Kreaturen folgen dem wandernden Klang', () => {
    const sim = new CreatureSim(env());
    sim.addGroup({ ...CAMP, monsters: [CAMP.monsters[0]] });
    sim.applyEffect({ kind: 'distract', follow: true, origin: { x: 0, z: -5 }, point: { x: 0, z: 5 }, radius: 15, duration: 15 });
    run(sim, 10, player(0, -40));
    const g = sim.creatures[0];
    expect(g.mode).toBe('investigate');
    expect(g.z).toBeGreaterThan(8); // folgt dem Klang vom Spieler weg
  });
});

describe('Gruppenlogik', () => {
  it('Späher schlägt Alarm und weckt eine benachbarte Goblin-Gruppe', () => {
    const sim = new CreatureSim(env({ los: (ax, az, bx, bz) => Math.hypot(ax - bx, az - bz) < 25 }));
    sim.addGroup({ ...CAMP, monsters: [{ id: 'a1', monster: 'goblin_archer', pos: [0, 0] }] });
    sim.addGroup({ ...CAMP, id: 'enc.warren', center: [20, 0], monsters: [{ id: 'g1', monster: 'goblin', pos: [20, 0] }] });
    const ev = run(sim, 0.5, player(0, 15));
    expect(ev.some((e) => e.type === 'alarm')).toBe(true);
    expect(sim.creature('enc.warren/g1')!.mode).toBe('alert');
  });

  it('Unterhandlung statt Jagd; gescheitert (alertEncounter) → Jagd; wartend → ansprechbar', () => {
    const sim = new CreatureSim(env());
    sim.addGroup(HALL);
    const ev = run(sim, 1.5, player(0, 8));
    expect(ev.filter((e) => e.type === 'parley')).toHaveLength(1);
    expect(ev.some((e) => e.type === 'notice')).toBe(false);
    sim.parleyStarted('enc.hall');
    expect(run(sim, 3, player(0, 2)).some((e) => e.type === 'touch' || e.type === 'parley')).toBe(false);
    // Dialog ohne Ergebnis beendet → wartet, startet nicht von selbst neu, ist aber ansprechbar
    sim.parleyEnded('enc.hall');
    expect(run(sim, 2, player(0, 1.5)).some((e) => e.type === 'parley' || e.type === 'touch')).toBe(false);
    expect(sim.parleyTarget()?.name).toBe('Krummzahn');
    // gescheitert → Worg jagt, Krummzahn bleibt am Thron
    sim.alertGroup('enc.hall');
    run(sim, 6, (t) => player(0, 4 + t * 2));
    const worg = sim.creature('enc.hall/worg')!;
    const boss = sim.creature('enc.hall/boss')!;
    expect(['chase', 'touch', 'dodge']).toContain(worg.mode);
    expect(Math.hypot(boss.x - boss.homeX, boss.z - boss.homeZ)).toBeLessThan(SIM.throneLeash + 1);
    expect(sim.parleyTarget(50)).toBeNull();
  });

  it('Unterhandlung erfolgreich (vom Dialog verbucht) → die Goblins ziehen ab', () => {
    const sim = new CreatureSim(env());
    sim.addGroup(HALL);
    run(sim, 1, player(0, 8));
    expect(sim.resolveGroup('enc.hall', 'parley')).toBe(true);
    expect(sim.creatures.every((c) => c.mode === 'leave' && c.pose === 'stand')).toBe(true);
    const ev = run(sim, SIM.leaveMax + 1, player(0, 8));
    expect(ev.filter((e) => e.type === 'gone')).toHaveLength(2);
  });

  it('Hinterhalt: Gruftwächter erheben sich und jagen sofort', () => {
    const sim = new CreatureSim(env());
    sim.addGroup(CRYPT, { ambush: true });
    expect(sim.creatures.every((c) => c.mode === 'rise' && c.pose === 'down')).toBe(true);
    const ev = run(sim, 3.5, player(0, 22));
    expect(ev.filter((e) => e.type === 'rise')).toHaveLength(2);
    expect(sim.creatures.every((c) => c.mode === 'chase' || c.mode === 'touch')).toBe(true);
  });

  it('Ritus: alle Gebeine sinken zusammen und zerfallen', () => {
    const sim = new CreatureSim(env());
    sim.addGroup({ ...CRYPT, ambushFlag: undefined });
    run(sim, 2, player(0, 6));
    expect(sim.resolveGroup('enc.crypt', 'rite')).toBe(true);
    expect(sim.creatures.every((c) => c.mode === 'collapsed' && c.pose === 'down')).toBe(true);
    expect(run(sim, 3, player(0, 2)).some((e) => e.type === 'touch')).toBe(false);
    const ev = run(sim, SIM.collapseRest + 6, player(0, 6));
    expect(ev.filter((e) => e.type === 'gone')).toHaveLength(2);
  });

  it('Morgengrauen: Gruppe trottet ohne Lösung davon', () => {
    const sim = new CreatureSim(env());
    sim.addGroup(DEN);
    expect(sim.dismissGroup('enc.den')).toBe(true);
    expect(sim.group('enc.den')!.resolved).toBeNull();
    const ev = run(sim, SIM.leaveMax + 1, player(0, 60));
    expect(ev.filter((e) => e.type === 'gone')).toHaveLength(3);
  });

  it('Ruhe-Choreografie bleibt am Heimatpunkt und auf begehbarem Grund', () => {
    const walkable = (x: number, z: number) => Math.abs(x) < 6 && Math.abs(z) < 6;
    const sim = new CreatureSim(env({ walkable }));
    sim.addGroup(DEN);
    sim.addGroup({ ...CAMP, id: 'enc.c2' });
    run(sim, 90, player(0, 80));
    for (const c of sim.creatures) {
      expect(walkable(c.x, c.z)).toBe(true);
      expect(Math.hypot(c.x - c.homeX, c.z - c.homeZ)).toBeLessThan(7);
    }
  });
});

describe('Netze und Verlangsamung', () => {
  it('im Netz langsamer; Spinnenbiss verlangsamt 3 s; Feuerfeste verbrennen Netze bei Berührung', () => {
    const sim = new CreatureSim(env());
    sim.addWeb(10, 10);
    run(sim, 0.1, player(10, 10.2));
    expect(sim.playerInWeb).toBe(true);
    expect(sim.playerSpeedFactor()).toBeCloseTo(SIM.webSlow);
    const ev = run(sim, 0.1, player(10, 10.2, { burnsWebs: true }));
    expect(ev.some((e) => e.type === 'webBurned')).toBe(true);
    expect(sim.playerSpeedFactor()).toBe(1);
    // Biss der Wolfsspinne
    sim.addGroup({ id: 'enc.s', name: 's', area: 'a', center: [0, 0], leashRadius: 30, monsters: [{ id: 's', monster: 'spider_small', pos: [0, 0] }] });
    const t = run(sim, 6, player(0, 5));
    const touch = t.find((e) => e.type === 'touch');
    expect(touch && touch.type === 'touch' && touch.slow).toBe(3);
    expect(sim.playerSpeedFactor()).toBeLessThan(1);
  });

  it('Riesenspinne schießt beim Jagen Netze nach der Spielfigur', () => {
    const sim = new CreatureSim(env());
    sim.addGroup({ id: 'enc.q', name: 'q', area: 'a', center: [0, 0], leashRadius: 30, monsters: [{ id: 'q', monster: 'spider', pos: [0, 0] }] });
    const ev = run(sim, 5, (t) => player(0, 7 + t * 0.5));
    expect(ev.some((e) => e.type === 'webShot')).toBe(true);
  });
});

describe('Modi', () => {
  it('liefert lesbare Zustände je Mitglied', () => {
    const sim = new CreatureSim(env());
    sim.addGroup(DEN);
    expect(modes(sim)).toEqual({ w1: 'rest', w2: 'rest', alpha: 'rest' });
  });
});
