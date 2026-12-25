import { describe, expect, it } from 'vitest';
import { START_QUEST, QUEST_MAP } from '../src/data/quests';
import { defaultAppearance } from '../src/data/races';
import { OUTFITS } from '../src/data/items';
import { upcomingAbilities } from '../src/rules/hero';
import { sanitizeSettings, UI_SCALES } from '../src/settings';
import { setFlag } from '../src/systems/conditions';
import { HINTS, nextHint, type HintContext } from '../src/systems/hints';
import { compassLocations, nearFade } from '../src/systems/hudLogic';
import { createNewGame, DEFAULT_HERO } from '../src/systems/newgame';
import { startQuest, updateQuests } from '../src/systems/quests';
import { buildMeta, questProgress, SaveStore } from '../src/systems/save';

const newGame = (hero = DEFAULT_HERO, race: Parameters<typeof defaultAppearance>[0] = 'human') =>
  createNewGame({ name: 'Prüfer', appearance: defaultAppearance(race, 'm'), outfitId: OUTFITS[0].id, hero });

const ctx = (over: Partial<HintContext> = {}): HintContext => ({
  playSeconds: 0,
  prompt: false,
  promptLocked: false,
  noticed: false,
  hpFraction: 1,
  hasPotion: false,
  levelUpReady: false,
  overloaded: false,
  cursed: false,
  night: false,
  exterior: true,
  activeQuests: 0,
  ...over,
});

describe('Einstiegsauftrag „Ankunft“', () => {
  it('startet mit Ziel Berthold und endet selbsttätig beim ersten Gespräch', () => {
    const s = newGame();
    const ev = startQuest(s, START_QUEST);
    expect(ev[0]).toMatchObject({ type: 'started', quest: START_QUEST });
    expect(s.quests[START_QUEST].status).toBe('active');
    expect(updateQuests(s)).toEqual([]);
    const xp0 = s.character.hero.xp;
    setFlag(s, 'met.berthold');
    const done = updateQuests(s);
    expect(done.some((e) => e.type === 'completed' && e.quest === START_QUEST)).toBe(true);
    expect(s.quests[START_QUEST]).toMatchObject({ status: 'completed', ending: 'arrived', rewardGranted: true });
    expect(s.character.hero.xp - xp0).toBe(QUEST_MAP[START_QUEST].endings.arrived.reward!.xp);
    // genau einmal
    expect(updateQuests(s)).toEqual([]);
  });

  it('zählt nicht zum Fortschritt der Spielstände', () => {
    const s = newGame();
    startQuest(s, START_QUEST);
    setFlag(s, 'met.berthold');
    updateQuests(s);
    const p = questProgress(s);
    expect(p.done).toBe(0);
    // acht Aufträge und die Hauptgeschichte (2.3)
    expect(p.total).toBe(28);
    const m = buildMeta(s, '2026-11-10T12:00:00.000Z');
    expect(m).toMatchObject({ questsDone: 0, questsTotal: 28, level: 1 });
  });
});

describe('Hinweise beim ersten Mal', () => {
  it('nichts ohne Anlass; Steuerung nach einigen Sekunden', () => {
    expect(nextHint(() => false, ctx())).toBeNull();
    expect(nextHint(() => false, ctx({ playSeconds: 9 }))?.id).toBe('controls');
  });

  it('Gefahr vor Komfort, jeder Hinweis nur einmal', () => {
    const c = ctx({ playSeconds: 30, noticed: true, prompt: true, activeQuests: 1 });
    expect(nextHint(() => false, c)?.id).toBe('noticed');
    const seen = new Set(['noticed']);
    expect(nextHint((id) => seen.has(id), c)?.id).toBe('interact');
    seen.add('interact');
    expect(nextHint((id) => seen.has(id), c)?.id).toBe('quests');
    for (const h of HINTS) seen.add(h.id);
    expect(nextHint((id) => seen.has(id), c)).toBeNull();
  });

  it('gesperrte Hürde statt allgemeinem Interaktionshinweis; Heiltrank-Hinweis je nach Vorrat', () => {
    expect(nextHint(() => false, ctx({ prompt: true, promptLocked: true }))?.id).toBe('locked');
    const low = nextHint(() => false, ctx({ hpFraction: 0.3, hasPotion: true }))!;
    expect(low.id).toBe('low_hp');
    expect(low.text(ctx({ hasPotion: true }))).toMatch(/Q trinkt/);
    expect(low.text(ctx({ hasPotion: false }))).toMatch(/Oswin und Mirella/);
  });

  it('keine Hinweise auf Töten', () => {
    expect(JSON.stringify(HINTS.map((h) => h.text(ctx())))).not.toMatch(/(^|\s)töte|erschlag|Kampf gegen/i);
  });
});

describe('Kompass', () => {
  const locs = [
    { name: 'A', pos: [10, 0] as [number, number], radius: 5 },
    { name: 'B', pos: [0, 30] as [number, number], radius: 5 },
    { name: 'C', pos: [-40, 0] as [number, number], radius: 5 },
    { name: 'D', pos: [0, -60] as [number, number], radius: 5 },
    { name: 'Fern', pos: [200, 0] as [number, number], radius: 5 },
    { name: 'Hier', pos: [1, 1] as [number, number], radius: 8 },
  ];
  it('höchstens drei nahe Orte, nächste zuerst, nicht der eigene Ort, nicht weiter als 90 m', () => {
    const r = compassLocations(locs, { x: 0, z: 0 }, NaN);
    expect(r.map((x) => x.label)).toEqual(['A', 'B', 'C']);
  });
  it('kein Ort in Richtung des Auftragsziels', () => {
    const toA = Math.atan2(10, 0);
    const r = compassLocations(locs, { x: 0, z: 0 }, toA);
    expect(r.map((x) => x.label)).toEqual(['B', 'C', 'D']);
  });
});

describe('Spielfigur bei naher Kamera', () => {
  it('ausgeblendet, durchscheinend, voll', () => {
    expect(nearFade(0.5)).toBe(0);
    expect(nearFade(1.0)).toBeGreaterThan(0.3);
    expect(nearFade(1.0)).toBeLessThan(1);
    expect(nearFade(1.4)).toBe(1); // kleinster frei wählbarer Abstand bleibt voll sichtbar
  });
  it('von einer Wand herangezogen: früher durchscheinend', () => {
    expect(nearFade(1.6, true)).toBeLessThan(1);
    expect(nearFade(1.6, false)).toBe(1);
    expect(nearFade(2, true)).toBe(1);
  });
});

describe('Fähigkeitenleiste: Vorschau statt leerer Plätze', () => {
  it('Kämpfer auf Stufe 1: zwei gesperrte Fähigkeiten mit Stufe und Taste', () => {
    const s = newGame();
    expect(upcomingAbilities(s).map((a) => [a.key, a.level])).toEqual([['2', 3], ['3', 5]]);
  });
  it('höchstens vier Tasten (Drachengeborene haben eine Volksfähigkeit)', () => {
    const s = newGame(DEFAULT_HERO, 'dragonborn');
    const up = upcomingAbilities(s);
    expect(up.every((a) => Number(a.key) >= 2 && Number(a.key) <= 4)).toBe(true);
    expect(up.length).toBe(2);
  });
});

describe('Einstellungen der Quick Wins', () => {
  it('Vorgaben', () => {
    const d = sanitizeSettings({});
    expect(d).toMatchObject({ showHints: true, uiScale: 1, runToggle: false, reduceFlashes: false });
  });
  it('nur feste Oberflächengrößen, sonst Vorgabe', () => {
    for (const v of UI_SCALES) expect(sanitizeSettings({ uiScale: v }).uiScale).toBe(v);
    expect(sanitizeSettings({ uiScale: 2.5 }).uiScale).toBe(1);
    expect(sanitizeSettings({ uiScale: 'groß' as never }).uiScale).toBe(1);
    expect(sanitizeSettings({ runToggle: true, reduceFlashes: true, showHints: false })).toMatchObject({ runToggle: true, reduceFlashes: true, showHints: false });
  });
});

describe('Vorschaubilder der Spielstände', () => {
  const mem = () => {
    const m = new Map<string, string>();
    return { m, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
  };
  it('getrennt vom Spielstand gespeichert und mit ihm gelöscht', () => {
    const st = mem();
    const store = new SaveStore(st);
    const s = newGame();
    expect(store.save('slot1', s).ok).toBe(true);
    store.setThumb('slot1', 'data:image/jpeg;base64,AAAA');
    expect(store.thumb('slot1')).toBe('data:image/jpeg;base64,AAAA');
    // Spielstand selbst unverändert (Prüfsumme gilt weiter)
    expect(store.load('slot1').ok).toBe(true);
    store.remove('slot1');
    expect(store.thumb('slot1')).toBeNull();
  });
  it('nur Bilder, nicht zu groß', () => {
    const store = new SaveStore(mem());
    store.setThumb('slot2', 'javascript:alert(1)');
    expect(store.thumb('slot2')).toBeNull();
    store.setThumb('slot2', 'data:image/jpeg;base64,' + 'A'.repeat(70_000));
    expect(store.thumb('slot2')).toBeNull();
  });
});
