import { describe, expect, it } from 'vitest';
import { defaultAppearance } from '../src/data/races';
import type { ClassId, RaceId, TrapDef, WorldActionDef } from '../src/data/types';
import { grantXp, applyLevelUp } from '../src/rules/hero';
import {
  areaKindOf,
  bracketLabel,
  canDisarmTrap,
  canFindHidden,
  chestLock,
  completeWorldAction,
  disarmTrap,
  hiddenRevealed,
  isUnlocked,
  lockOptions,
  markFound,
  openLock,
  reasonFor,
  spotTrap,
  tagOf,
  trapDamage,
  trapDetects,
  triggerTrap,
  worldAction,
} from '../src/rules/requirements';
import { addItem } from '../src/systems/inventory';
import { createNewGame } from '../src/systems/newgame';
import type { GameState } from '../src/systems/state';
import { capacityOf } from '../src/systems/stats';

const game = (race: RaceId, classId: ClassId, background = 'sage', outfitId = 'traveler'): GameState =>
  createNewGame({ name: 'Hürde', appearance: defaultAppearance(race, 'f'), outfitId, id: 'rq', hero: { classId, background, bonusTalent: race === 'human' ? 'natur' : undefined } });
const snap = (s: GameState) => JSON.stringify(s);

describe('Etiketten & Begründungen', () => {
  it('tagOf: erste Talent-/Wert-/Klassen-/Volks-/Hintergrundbedingung, requires vor conditions', () => {
    expect(tagOf([{ talent: 'ueberreden' }])).toEqual({ label: 'Überreden', kind: 'talent' });
    expect(tagOf([{ stat: 'kraft', min: 3 }])).toEqual({ label: 'Kraft 3', kind: 'stat' });
    expect(tagOf([{ class: 'rogue' }])).toEqual({ label: 'Schurke', kind: 'class' });
    expect(tagOf([{ class: ['orc' as ClassId] }])?.kind).toBe('class');
    expect(tagOf([{ race: 'dwarf' }])).toEqual({ label: 'Zwerg', kind: 'race' });
    expect(tagOf([{ race: ['orc', 'dragonborn'] }])).toEqual({ label: 'Ork / Drachengeborener', kind: 'race' });
    expect(tagOf([{ background: 'soldier' }])).toEqual({ label: 'Soldat', kind: 'background' });
    expect(tagOf([{ gold: 30 }, { flag: 'x' }])).toBeUndefined();
    expect(tagOf([{ gold: 30 }, { talent: 'taeuschen' }, { stat: 'magie', min: 4 }])).toEqual({ label: 'Täuschen', kind: 'talent' });
    expect(tagOf([{ cond: { talent: 'glaube' }, reason: 'x' }, { race: 'gnome' }])).toEqual({ label: 'Glaube', kind: 'talent' });
    expect(tagOf([{ any: [{ talent: 'einschuechtern' }, { race: 'orc' }] }])).toEqual({ label: 'Einschüchtern / Ork', kind: 'talent' });
    expect(tagOf([{ hasAbility: 'sparks' }])).toEqual({ label: 'Funkenflug', kind: 'class' });
    expect(bracketLabel([{ stat: 'kraft', min: 4 }])).toBe('[Kraft 4]');
    expect(bracketLabel([{ talent: 'steinkunde' }])).toBe('[Steinkunde]');
  });

  it('reasonFor: verständliche Gründe', () => {
    const s = game('gnome', 'wizard');
    expect(reasonFor(s, { talent: 'ueberreden' })).toBe('Benötigt Talent: Überreden');
    expect(reasonFor(s, { stat: 'kraft', min: 4 })).toBe('Benötigt Kraft 4 (du hast 1)');
    expect(reasonFor(s, { class: ['rogue', 'bard'] })).toBe('Nur für Schurke oder Barde');
    expect(reasonFor(s, { race: 'dwarf' })).toBe('Nur für Zwerge');
    expect(reasonFor(s, { background: 'soldier' })).toBe('Nur mit Hintergrund Soldat');
    expect(reasonFor(s, { level: 3 })).toBe('Ab Stufe 3 (du bist Stufe 1)');
    expect(reasonFor(s, { hasAbility: 'misty_step' })).toBe('Benötigt Fähigkeit: Nebelschritt');
    expect(reasonFor(s, { hasItem: 'torch' })).toBe('Benötigt Fackel');
    expect(reasonFor(s, { any: [{ talent: 'steinkunde' }, { stat: 'kraft', min: 4 }] })).toBe('Benötigt eines davon: Steinkunde, Kraft 4');
  });
});

const BOULDER: WorldActionDef = {
  id: 'chk.test_boulder',
  prompt: 'Felsbrocken wegschieben',
  ways: [
    { requires: [{ stat: 'kraft', min: 4 }], label: '[Kraft 4]' },
    { requires: [{ talent: 'steinkunde' }], label: '[Steinkunde]', text: 'Du findest den lockeren Keilstein – der Brocken rollt beiseite.' },
  ],
  successText: 'Mit einem Ruck schiebst du den Brocken beiseite.',
  blockedText: 'Zu schwer. Mit Kraft 4 oder Steinkunde ginge es.',
  effects: [{ type: 'setFlag', flag: 'mine.boulder_moved' }],
  hideAfterSuccess: true,
};

describe('Welt-Aktionen', () => {
  it('Wege offen/geschlossen mit Grund; blockiert ändert nichts', () => {
    const s = game('gnome', 'wizard');
    const v = worldAction(s, BOULDER);
    expect(v).toMatchObject({ visible: true, done: false, open: false });
    expect(v.ways).toEqual([
      { index: 0, label: '[Kraft 4]', open: false, reason: 'Benötigt Kraft 4 (du hast 1)' },
      { index: 1, label: '[Steinkunde]', open: false, reason: 'Benötigt Talent: Steinkunde', text: 'Du findest den lockeren Keilstein – der Brocken rollt beiseite.' },
    ]);
    const before = snap(s);
    const r = completeWorldAction(s, BOULDER);
    expect(r).toEqual({ ok: false, reason: BOULDER.blockedText });
    expect(snap(s)).toBe(before);
  });

  it('Erfolg über den passenden Weg: gespeichert, EP (Standard 15), Effekte zurück; danach ausgeblendet', () => {
    const s = game('dwarf', 'wizard'); // Steinkunde, Kraft 2
    const r = completeWorldAction(s, BOULDER);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.way).toBe(1);
    expect(r.text).toMatch(/Keilstein/);
    expect(r.xp?.gained).toBe(15);
    expect(r.effects).toEqual([{ type: 'setFlag', flag: 'mine.boulder_moved' }]);
    expect(s.world.checks['chk.test_boulder']).toEqual({ result: 'success', day: s.world.day });
    expect(s.character.hero.xp).toBe(15);
    expect(worldAction(s, BOULDER)).toMatchObject({ visible: false, done: true, open: false });
    expect(completeWorldAction(s, BOULDER).ok).toBe(false);
  });

  it('gewählter Weg muss offen sein; Kraft 4 durch Volk + Klasse', () => {
    const s = game('orc', 'fighter'); // Kraft 4
    expect(completeWorldAction(s, BOULDER, 1)).toEqual({ ok: false, reason: 'Benötigt Talent: Steinkunde' });
    const r = completeWorldAction(s, BOULDER, 0);
    expect(r.ok && r.text).toBe(BOULDER.successText);
  });

  it('Aktion ohne Hürde, wiederholbar, when-Bedingung, xp 0', () => {
    const look: WorldActionDef = { id: 'chk.test_look', prompt: 'Wolfsbau beobachten', ways: [], successText: 'Drei Wölfe …', blockedText: '', repeatable: true, xp: 0, when: [{ flag: 'wolves.known' }] };
    const s = game('human', 'bard');
    expect(worldAction(s, look).visible).toBe(false);
    s.world.flags['wolves.known'] = true;
    expect(worldAction(s, look)).toMatchObject({ visible: true, open: true, ways: [] });
    for (let i = 0; i < 3; i++) {
      const r = completeWorldAction(s, look);
      expect(r.ok && r.way).toBeNull();
      expect(r.ok && r.xp).toBeNull();
    }
    expect(s.character.hero.xp).toBe(0);
  });

  it('Fähigkeit oder Volk als Weg (Spinnennetze: Funkenflug/Drachenodem | Tiefling | Fackel)', () => {
    const webs: WorldActionDef = {
      id: 'chk.test_webs',
      prompt: 'Spinnennetze verbrennen',
      ways: [
        { requires: [{ hasAbility: 'sparks' }], label: '[Funkenflug]' },
        { requires: [{ race: 'tiefling' }], label: '[Tiefling]' },
        { requires: [{ any: [{ hasItem: 'torch' }, { hasItem: 'spark_powder' }] }], label: 'Fackel oder Funkenpulver' },
      ],
      successText: 'Die Netze verglühen knisternd.',
      blockedText: 'Feuer würde helfen.',
    };
    expect(worldAction(game('dragonborn', 'cleric'), webs).open).toBe(true);
    expect(worldAction(game('tiefling', 'cleric'), webs).open).toBe(true);
    const cleric = game('dwarf', 'cleric');
    expect(worldAction(cleric, webs).open).toBe(false);
    addItem(cleric.inventory, 'spark_powder', 1, capacityOf(cleric));
    expect(worldAction(cleric, webs).ways[2].open).toBe(true);
    const fighter = game('dwarf', 'fighter');
    expect(worldAction(fighter, webs).ways[2].open).toBe(true); // Fackel aus dem Kämpfer-Kit
    const wiz = game('gnome', 'wizard');
    expect(worldAction(wiz, webs).ways[0].open).toBe(false); // Funkenflug erst ab Stufe 3
    grantXp(wiz, 650);
    applyLevelUp(wiz, { stat: 'magie' });
    applyLevelUp(wiz, { stat: 'magie' });
    expect(worldAction(wiz, webs).ways[0].open).toBe(true);
  });
});

describe('Schlösser', () => {
  const GATE = { key: 'mine_key', breakKraft: 4 };
  const VAULT = { breakKraft: 5, tinker: true };

  it('Wege: Schlüssel, Talent + Diebeswerkzeug, Tüftler, Kraft – mit Gründen', () => {
    const s = game('high_elf', 'wizard');
    const o = lockOptions(s, GATE);
    expect(o.open).toBe(false);
    expect(o.ways.map((w) => [w.id, w.label, w.open, w.reason])).toEqual([
      ['key', 'Schlüssel: Grubenschlüssel', false, 'Dir fehlt: Grubenschlüssel'],
      ['pick', '[Schlösser knacken]', false, 'Benötigt Talent: Schlösser knacken'],
      ['break', '[Kraft 4]', false, 'Benötigt Kraft 4 (du hast 1)'],
    ]);
    const r = game('human', 'rogue', 'sage'); // Talent, Werkzeug aus dem Kit
    expect(lockOptions(r, GATE).ways.find((w) => w.id === 'pick')!.open).toBe(true);
    const c = game('human', 'bard', 'criminal'); // Talent und Werkzeug über den Hintergrund
    expect(lockOptions(c, GATE).ways.find((w) => w.id === 'pick')!.open).toBe(true);
    const noTools = game('human', 'rogue', 'sage');
    noTools.inventory.stacks = noTools.inventory.stacks.filter((x) => x.id !== 'thieves_tools');
    expect(lockOptions(noTools, GATE).ways.find((w) => w.id === 'pick')!.reason).toBe('Benötigt Diebeswerkzeug im Rucksack');
  });

  it('openLock: Schlüssel (ohne EP), Knacken/Aufbrechen (+15 EP), world.unlocked, kein Doppelöffnen', () => {
    const s = game('human', 'fighter'); // Kraft 4
    const r = openLock(s, 'portal.mine', GATE);
    expect(r).toMatchObject({ ok: true, way: 'break' });
    expect(r.ok && r.xp?.gained).toBe(15);
    expect(isUnlocked(s, 'portal.mine')).toBe(true);
    expect(openLock(s, 'portal.mine', GATE).ok).toBe(false);

    const k = game('gnome', 'cleric');
    addItem(k.inventory, 'mine_key', 1, capacityOf(k));
    const rk = openLock(k, 'portal.mine', GATE);
    expect(rk).toMatchObject({ ok: true, way: 'key', xp: null });
    expect(k.character.hero.xp).toBe(0);

    const w = game('high_elf', 'wizard');
    const before = snap(w);
    expect(openLock(w, 'portal.mine', GATE).ok).toBe(false);
    expect(openLock(w, 'portal.mine', GATE, 'break').ok).toBe(false);
    expect(snap(w)).toBe(before);
  });

  it('Tüftler: Gnome öffnen Mechanismen mit Diebeswerkzeug auch ohne Talent', () => {
    const g = game('gnome', 'wizard');
    expect(lockOptions(g, VAULT).ways.find((w) => w.id === 'tinker')).toMatchObject({ open: false, reason: 'Benötigt Diebeswerkzeug im Rucksack' });
    addItem(g.inventory, 'thieves_tools', 1, capacityOf(g));
    expect(openLock(g, 'chest.mine_vault', VAULT, 'tinker')).toMatchObject({ ok: true, way: 'tinker' });
    const e = game('high_elf', 'wizard');
    addItem(e.inventory, 'thieves_tools', 1, capacityOf(e));
    expect(lockOptions(e, VAULT).ways.find((w) => w.id === 'tinker')!.reason).toBe('Nur für Gnome (Tüftler)');
    expect(lockOptions(e, { key: 'x' }).ways.some((w) => w.id === 'tinker')).toBe(false);
  });

  it('chestLock: einfacher Schlüssel als Schloss; ohne breakKraft kein Aufbrechen', () => {
    expect(chestLock({ key: 'cage_key' })).toEqual({ key: 'cage_key' });
    expect(chestLock({})).toBeUndefined();
    expect(chestLock({ lock: { breakKraft: 3 }, key: 'x' })).toEqual({ breakKraft: 3 });
    const s = game('human', 'fighter');
    expect(lockOptions(s, { key: 'cage_key' }).ways.map((w) => w.id)).toEqual(['key', 'pick']);
  });
});

describe('Fallen', () => {
  const DARTS: TrapDef = { id: 'trap.mine_darts', name: 'Pfeilfalle', area: 'eichenfurt.mine', pos: [0, 0], radius: 1, kind: 'darts', damage: 6 };
  const BELL: TrapDef = { id: 'trap.mine_bell', name: 'Alarmglocke', area: 'eichenfurt.mine', pos: [0, 0], radius: 1, kind: 'bell', damage: 0, onTrigger: [{ type: 'alertEncounter', encounter: 'enc.mine_guards' }] };

  it('Entdecken: Fallenkunde, Spürsinn, Tüftler, im Stollen Steinkunde', () => {
    expect(trapDetects(game('human', 'rogue'), DARTS, 'exterior')).toBe(true);
    expect(trapDetects(game('wood_elf', 'fighter'), DARTS, 'exterior')).toBe(true); // Spürsinn
    expect(trapDetects(game('gnome', 'fighter'), DARTS, 'exterior')).toBe(true);
    const d = game('dwarf', 'fighter');
    expect(trapDetects(d, DARTS, 'mine')).toBe(true);
    expect(trapDetects(d, DARTS, 'interior')).toBe(false);
    expect(trapDetects(game('orc', 'fighter'), DARTS, 'mine')).toBe(false);
    expect(areaKindOf('eichenfurt.mine')).toBe('mine');
    expect(areaKindOf('eichenfurt.exterior')).toBe('exterior');
    expect(areaKindOf('eichenfurt.tavern')).toBe('interior');
  });

  it('Schaden: halbiert für Glückspilze und ab Geschick 4; alte Würfelangabe als Durchschnitt; Schwierigkeit', () => {
    expect(trapDamage(game('orc', 'fighter'), DARTS)).toBe(6);
    expect(trapDamage(game('halfling', 'fighter'), DARTS)).toBe(3);
    expect(trapDamage(game('human', 'rogue'), DARTS)).toBe(3); // Geschick 4
    expect(trapDamage(game('orc', 'fighter'), BELL)).toBe(0);
    expect(trapDamage(game('orc', 'fighter'), { ...DARTS, damage: 7 })).toBe(7);
    expect(trapDamage(game('halfling', 'fighter'), { ...DARTS, damage: 1 })).toBe(1); // mindestens 1
    expect(trapDamage(game('orc', 'fighter'), DARTS, 'story')).toBe(3);
    expect(trapDamage(game('orc', 'fighter'), DARTS, 'hard')).toBe(8);
  });

  it('Entschärfen nur mit Fallenkunde + Diebeswerkzeug (+20 EP); Auslösen einmalig mit Folgen', () => {
    const r = game('human', 'rogue');
    expect(canDisarmTrap(r)).toEqual({ ok: true });
    expect(spotTrap(r, DARTS.id)).toBe(true);
    expect(spotTrap(r, DARTS.id)).toBe(false);
    const d = disarmTrap(r, DARTS);
    expect(d.ok && d.xp.gained).toBe(20);
    expect(r.world.traps[DARTS.id]).toBe('disarmed');
    expect(disarmTrap(r, DARTS).ok).toBe(false);
    expect(triggerTrap(r, DARTS)).toBeNull();

    const f = game('orc', 'fighter');
    expect(canDisarmTrap(f)).toEqual({ ok: false, reason: 'Benötigt Talent: Fallenkunde' });
    const g = game('gnome', 'wizard'); // Fallenkunde vom Volk, aber kein Werkzeug
    expect(canDisarmTrap(g)).toEqual({ ok: false, reason: 'Benötigt Diebeswerkzeug im Rucksack' });
    const t = triggerTrap(f, BELL);
    expect(t).toEqual({ damage: 0, halved: false, effects: BELL.onTrigger });
    expect(f.world.traps[BELL.id]).toBe('triggered');
    expect(triggerTrap(f, BELL)).toBeNull();
    const h = game('halfling', 'bard');
    expect(triggerTrap(h, DARTS)).toEqual({ damage: 3, halved: true, effects: [] });
    expect(h.player.hp).toBeGreaterThan(0); // Schaden zieht das Spiel ab
  });
});

describe('Verstecke', () => {
  it('Finden: Spürsinn, Waldelfen, im Stollen Zwerge; +10 EP einmalig', () => {
    expect(canFindHidden(game('human', 'fighter'), 'exterior')).toBe(false);
    expect(canFindHidden(game('wood_elf', 'fighter'), 'exterior')).toBe(true);
    expect(canFindHidden(game('dwarf', 'fighter'), 'mine')).toBe(true);
    expect(canFindHidden(game('dwarf', 'fighter'), 'exterior')).toBe(false);
    const s = game('wood_elf', 'bard');
    const pk = { id: 'pk.test', hidden: true };
    expect(hiddenRevealed(s, pk)).toBe(false);
    expect(markFound(s, 'pk.test')?.gained).toBe(10);
    expect(markFound(s, 'pk.test')).toBeNull();
    expect(hiddenRevealed(s, pk)).toBe(true);
    expect(hiddenRevealed(s, { id: 'pk.other' })).toBe(true);
  });
});
