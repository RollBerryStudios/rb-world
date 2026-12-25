import { atWork } from './helpers/scene';
import { describe, expect, it } from 'vitest';
import { ALL_FISH_CAUGHT, FISH, FISHING_SPOTS, FISH_MAP, FISH_MASTER_FLAG, RECIPES, fishCaughtFlag, fishDailyFlag } from '../src/data/fishing';
import { ITEM_MAP } from '../src/data/items';
import { clearDailyFlags } from '../src/data/dialogs/hurdles';
import { defaultAppearance } from '../src/data/races';
import { EICHENFURT } from '../src/data/world/eichenfurt';
import { completeWorldAction, worldAction } from '../src/rules/requirements';
import { evalCondition, isFlagSet, setFlag } from '../src/systems/conditions';
import { applyEffects, chooseOption, startDialog, type DialogServices } from '../src/systems/dialog';
import { addItem, countItem } from '../src/systems/inventory';
import { createNewGame } from '../src/systems/newgame';
import { chronicleText } from '../src/systems/chronicle';
import type { GameState } from '../src/systems/state';

/** Angeln am Silberlauf: ohne Zufall – Stelle, Stunde und Angelrute entscheiden; jede Art einmal am Tag. */

const svc: DialogServices = { openTrade: () => undefined, service: () => undefined, notify: () => undefined, sound: () => undefined, questEvents: () => undefined, itemsGained: () => undefined };
const newGame = (): GameState => createNewGame({ name: 'Angler', appearance: defaultAppearance('human', 'm'), outfitId: 'traveler', id: 'fish', now: '2026-01-01T00:00:00.000Z' });
const actionOf = (id: string) => EICHENFURT.specials.find((s) => s.id === id)!.action!;
const at = (s: GameState, hour: number) => { s.world.minute = hour * 60; };

/** An der Stelle auswerfen; liefert den gefangenen Gegenstand oder null */
function cast(s: GameState, spot: string): string | null {
  const def = actionOf(spot);
  const r = completeWorldAction(s, def);
  if (!r.ok) return null;
  const before = new Map(FISH.map((f) => [f.item, countItem(s.inventory, f.item)]));
  applyEffects(s, r.effects, svc, '');
  return FISH.find((f) => countItem(s.inventory, f.item) > (before.get(f.item) ?? 0))?.item ?? null;
}

describe('Angeln: Daten', () => {
  it('sechs Arten mit Gegenständen; drei Stellen im Außenbereich; alle Arten erreichbar', () => {
    expect(FISH).toHaveLength(6);
    for (const f of FISH) expect(ITEM_MAP[f.item]?.category, f.item).toBe('consumable');
    expect(FISHING_SPOTS).toHaveLength(3);
    for (const sp of FISHING_SPOTS) expect(EICHENFURT.specials.some((x) => x.id === sp.id && x.model === 'fishing_spot')).toBe(true);
    const reachable = new Set(FISHING_SPOTS.flatMap((sp) => sp.bites.map((b) => b.fish)));
    expect([...reachable].sort()).toEqual(FISH.map((f) => f.id).sort());
  });

  it('je Stelle ist zu jeder Stunde höchstens eine Art dran (keine Auswahl nötig)', () => {
    for (const sp of FISHING_SPOTS) {
      for (let h = 0; h < 24; h += 0.5) {
        const open = sp.bites.filter((b) => evalCondition({ world: { minute: h * 60 } } as GameState, { hour: b.hour }));
        expect(open.length, `${sp.id} um ${h}`).toBeLessThanOrEqual(1);
      }
    }
  });
});

describe('Angeln: Ablauf', () => {
  it('ohne Angelrute beißt nichts; Jasper leiht eine und nennt die Stunden', () => {
    const s = newGame();
    setFlag(s, 'met.jasper');
    at(s, 6);
    expect(worldAction(s, actionOf('fish.pier')).open).toBe(false);
    expect(cast(s, 'fish.pier')).toBeNull();
    let v = startDialog(s, 'dlg.jasper', svc);
    v = chooseOption(s, v, v.options.find((o) => o.text.includes('Angeln bei'))!.index, svc);
    v = chooseOption(s, v, v.options.find((o) => o.text.includes('Wann beißt was'))!.index, svc);
    expect(countItem(s.inventory, 'fishing_rod')).toBe(1);
    expect(v.text).toContain('Silberschuppe');
    // die Rute gibt es nur einmal
    expect(startDialog(s, 'dlg.jasper', svc).options.some((o) => o.text.includes('Angeln bei'))).toBe(false);
    expect(cast(s, 'fish.pier')).toBe('fish_trout');
  });

  it('Stelle und Stunde entscheiden – immer gleich, nie zufällig', () => {
    const s = newGame();
    addItem(s.inventory, 'fishing_rod', 1, Infinity, { force: true });
    const expectCatch = (spot: string, hour: number, item: string | null) => {
      at(s, hour);
      clearDailyFlags(s.world.flags);
      expect(cast(s, spot), `${spot} um ${hour}`).toBe(item);
    };
    expectCatch('fish.pier', 6, 'fish_trout');
    expectCatch('fish.pier', 12, 'fish_roach');
    expectCatch('fish.pier', 19, 'fish_trout');
    expectCatch('fish.pier', 23, null);
    expectCatch('fish.bridge', 9, 'fish_crayfish');
    expectCatch('fish.bridge', 23, 'fish_silverscale');
    expectCatch('fish.bridge', 2, 'fish_silverscale');
    expectCatch('fish.bridge', 15, null);
    expectCatch('fish.reeds', 12, 'fish_pike');
    expectCatch('fish.reeds', 22, 'fish_eel');
    expectCatch('fish.reeds', 7, null);
  });

  it('jede Art beißt einmal am Tag; am nächsten Tag wieder', () => {
    const s = newGame();
    addItem(s.inventory, 'fishing_rod', 1, Infinity, { force: true });
    at(s, 6);
    expect(cast(s, 'fish.pier')).toBe('fish_trout');
    expect(isFlagSet(s, fishDailyFlag('trout'))).toBe(true);
    expect(cast(s, 'fish.pier')).toBeNull();
    // abends dieselbe Art an derselben Stelle: heute nicht mehr
    at(s, 19);
    expect(cast(s, 'fish.pier')).toBeNull();
    clearDailyFlags(s.world.flags);
    expect(cast(s, 'fish.pier')).toBe('fish_trout');
    expect(isFlagSet(s, fishCaughtFlag('trout'))).toBe(true);
  });

  it('alle sechs Arten → Jaspers Lohn (einmal) und ein Vermerk in der Chronik', () => {
    const s = newGame();
    setFlag(s, 'met.jasper');
    setFlag(s, 'jasper.rod_lent');
    const offer = () => startDialog(s, 'dlg.jasper', svc).options.find((o) => o.text.includes('jeden Fisch gefangen'));
    expect(offer()).toBeUndefined();
    for (const f of FISH) setFlag(s, fishCaughtFlag(f.id));
    expect(ALL_FISH_CAUGHT.every((c) => evalCondition(s, c))).toBe(true);
    const gold = s.inventory.gold;
    chooseOption(s, startDialog(s, 'dlg.jasper', svc), offer()!.index, svc);
    expect(s.inventory.gold).toBe(gold + 60);
    expect(isFlagSet(s, FISH_MASTER_FLAG)).toBe(true);
    expect(offer()).toBeUndefined();
    expect(chronicleText(s)).toContain('jeden Fisch, den der Silberlauf kennt');
  });
});

describe('Kochen bei Rosa', () => {
  it('jede Art hat ein Rezept; das Gericht stärkt mehr als der rohe Fisch', () => {
    expect(RECIPES.map((r) => r.fish).sort()).toEqual(FISH.map((f) => f.id).sort());
    for (const r of RECIPES) {
      const raw = ITEM_MAP[FISH_MAP[r.fish].item].use ?? {};
      const meal = ITEM_MAP[r.item].use ?? {};
      const worth = (u: { hp?: number; stamina?: number }) => (u.hp ?? 0) + (u.stamina ?? 0) / 10;
      expect(worth(meal), r.id).toBeGreaterThan(worth(raw) * r.count);
    }
  });

  it('Rosa kocht gegen Fisch und Feuerholzgeld; ohne Zutat ist die Zeile gesperrt und nennt sie', () => {
    const s = newGame();
    setFlag(s, 'met.rosa');
    s.dialog.visited.push('dlg.rosa.intro');
    const hubOffer = () => (atWork('rosa'), startDialog(s, 'dlg.rosa', svc)).options.find((o) => o.text.includes('aus meinem Fang'));
    expect(hubOffer()).toBeUndefined();
    addItem(s.inventory, 'fish_trout', 1, Infinity, { force: true });
    addItem(s.inventory, 'fish_roach', 1, Infinity, { force: true });
    s.inventory.gold = 10;
    let v = chooseOption(s, startDialog(s, 'dlg.rosa', svc), hubOffer()!.index, svc);
    expect(v.nodeId).toBe('cook');
    const row = (part: string) => v.options.find((o) => o.text.includes(part))!;
    expect(row('Forelle Müllerin').enabled).toBe(true);
    // zwei Rotaugen nötig, nur eines da
    expect(row('Bratfisch').enabled).toBe(false);
    expect(row('Bratfisch').reason).toContain('2 Rotaugen');
    expect(row('Hechtklößchen').enabled).toBe(false);
    v = chooseOption(s, v, row('Forelle Müllerin').index, svc);
    expect(countItem(s.inventory, 'fish_trout')).toBe(0);
    expect(countItem(s.inventory, 'meal_trout')).toBe(1);
    expect(s.inventory.gold).toBe(8);
  });
});
