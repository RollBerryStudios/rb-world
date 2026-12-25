import { CONFIG } from '../config';
import { ITEM_MAP } from '../data/items';
import { MERCHANTS, MERCHANT_MAP } from '../data/merchants';
import type { MerchantDef } from '../data/types';
import { passiveOf } from '../rules/hero';
import { isFlagSet } from './conditions';
import { addItem, canDropOrSell, countItem, isValidQty, removeItem, spaceFor } from './inventory';
import type { ActionResult, GameState, MerchantState } from './state';
import { capacityOf } from './stats';

const ok = (message?: string): ActionResult => ({ ok: true, message });
const fail = (reason: string): ActionResult => ({ ok: false, reason });

/** Toleranz gegen Gleitkomma-Artefakte (z. B. 20 × 1.1 = 22.000000000000004) */
const EPS = 1e-9;

/** Menschen (Weltgewandt): Rabatt bei allen Händlern */
function worldly(state: GameState): boolean {
  return !!state.character?.appearance && passiveOf(state.character.appearance.race) === 'worldly';
}

/**
 * sellMarkup × Π flagModifiers (gesetzte Flags) × Weltgewandt (Menschen, 0,95), mindestens CONFIG.trade.minSellFactor
 */
export function effectiveMarkup(state: GameState, merchantId: string): number {
  const def = MERCHANT_MAP[merchantId];
  if (!def) return CONFIG.trade.minSellFactor;
  let m = def.sellMarkup;
  for (const mod of def.flagModifiers ?? []) if (isFlagSet(state, mod.flag)) m *= mod.markup;
  if (worldly(state)) m *= CONFIG.hero.worldlyDiscount;
  return Math.max(CONFIG.trade.minSellFactor, m);
}

/** Aktive Preisänderungen eines Händlers als Anzeigetexte (Flags + Weltgewandt) */
export function markupModifiers(state: GameState, merchantId: string): string[] {
  const def = MERCHANT_MAP[merchantId];
  const out = (def?.flagModifiers ?? []).filter((m) => isFlagSet(state, m.flag)).map((m) => m.label);
  if (def && worldly(state)) out.push('Weltgewandt (−5 %)');
  return out;
}

/** Preis pro Stück, den der Spieler zahlt: max(Wert, ceil(Wert × Aufschlag)), mindestens 1 */
export function priceToBuy(state: GameState, merchantId: string, itemId: string): number {
  const def = ITEM_MAP[itemId];
  if (!def) return Infinity;
  const value = Math.max(0, def.value);
  return Math.max(1, value, Math.ceil(value * effectiveMarkup(state, merchantId) - EPS));
}

/** Preis pro Stück, den der Spieler erhält: min(floor(Wert × Ankaufsquote), floor(Wert × 0.5)), ≥ 0 */
export function priceToSell(state: GameState, merchantId: string, itemId: string): number {
  const def = ITEM_MAP[itemId];
  const m = MERCHANT_MAP[merchantId];
  if (!def || !m) return 0;
  const value = Math.max(0, def.value);
  const p = Math.min(Math.floor(value * m.buyRate + EPS), Math.floor(value * CONFIG.trade.maxBuyFactor + EPS));
  return Math.max(0, p);
}

function initialMerchant(def: MerchantDef, day: number): MerchantState {
  const stock: Record<string, number> = {};
  for (const e of def.stock) stock[e.item] = (stock[e.item] ?? 0) + Math.max(0, Math.floor(e.qty));
  return { stock, gold: def.gold, lastRestockDay: day };
}

/** Händlerzustand (legt ihn bei Bedarf aus der MerchantDef an). Wirft bei unbekannter ID. */
export function ensureMerchant(state: GameState, merchantId: string): MerchantState {
  const existing = state.merchants[merchantId];
  if (existing) return existing;
  const def = MERCHANT_MAP[merchantId];
  if (!def) throw new Error(`Unbekannter Händler: ${merchantId}`);
  const ms = initialMerchant(def, state.world.day);
  state.merchants[merchantId] = ms;
  return ms;
}

/** Lesender Zugriff ohne Seiteneffekt (für Prüfungen vor dem Mutieren) */
function merchantView(state: GameState, def: MerchantDef): MerchantState {
  return state.merchants[def.id] ?? initialMerchant(def, state.world.day);
}

/** Ist das Item im Sortiment sichtbar? (requiresFlag-Einträge erst nach Setzen des Flags) */
function isOffered(state: GameState, def: MerchantDef, itemId: string): boolean {
  const gated = def.stock.filter((e) => e.item === itemId && e.requiresFlag);
  if (gated.length === 0) return true;
  if (def.stock.some((e) => e.item === itemId && !e.requiresFlag)) return true;
  return gated.some((e) => isFlagSet(state, e.requiresFlag!));
}

/** Angebot des Händlers: Sortiment (requiresFlag beachtet) + vom Spieler verkaufte Ware, nur qty > 0 */
export function merchantOffers(state: GameState, merchantId: string): { item: string; qty: number; price: number }[] {
  const def = MERCHANT_MAP[merchantId];
  if (!def) return [];
  const ms = merchantView(state, def);
  const order: string[] = [];
  for (const e of def.stock) if (!order.includes(e.item)) order.push(e.item);
  for (const id of Object.keys(ms.stock)) if (!order.includes(id)) order.push(id);
  const out: { item: string; qty: number; price: number }[] = [];
  for (const item of order) {
    const qty = ms.stock[item] ?? 0;
    if (!(qty > 0) || !ITEM_MAP[item] || !isOffered(state, def, item)) continue;
    out.push({ item, qty, price: priceToBuy(state, merchantId, item) });
  }
  return out;
}

/** Kauft der Händler diesen Gegenstand grundsätzlich an? */
function merchantBuys(def: MerchantDef, itemId: string): boolean {
  const it = ITEM_MAP[itemId];
  if (!it) return false;
  if (def.refusesItems?.includes(itemId)) return false;
  return def.buysCategories.includes(it.category) || !!def.buysItems?.includes(itemId);
}

function sellCheck(state: GameState, def: MerchantDef, itemId: string, qty: number): ActionResult & { total?: number } {
  const it = ITEM_MAP[itemId];
  if (!it) return fail('Unbekannter Gegenstand.');
  const have = countItem(state.inventory, itemId);
  if (have < 1) return fail(`${it.name} ist nicht in deinem Rucksack.`);
  if (have < qty) return fail(`Du hast nur ${have}× ${it.name}.`);
  const chk = canDropOrSell(state, itemId);
  if (!chk.ok) return chk;
  if (!merchantBuys(def, itemId)) return fail(`${def.name} kauft so etwas nicht an.`);
  const price = priceToSell(state, def.id, itemId);
  if (price <= 0) return fail(`${it.name} ist dem Händler kein Gold wert.`);
  const total = price * qty;
  if (merchantView(state, def).gold < total) return fail(`${def.name} hat nicht genug Gold, um dir das abzukaufen.`);
  return { ok: true, total };
}

/** Rucksackinhalt aus Sicht des Händlers (je Gegenstand eine Zeile) */
export function sellableItems(
  state: GameState,
  merchantId: string,
): { item: string; qty: number; price: number; allowed: boolean; reason?: string }[] {
  const def = MERCHANT_MAP[merchantId];
  if (!def) return [];
  const seen: string[] = [];
  const out: { item: string; qty: number; price: number; allowed: boolean; reason?: string }[] = [];
  for (const s of state.inventory.stacks) {
    if (seen.includes(s.id) || !ITEM_MAP[s.id]) continue;
    seen.push(s.id);
    const qty = countItem(state.inventory, s.id);
    const price = priceToSell(state, merchantId, s.id);
    const chk = sellCheck(state, def, s.id, 1);
    out.push(chk.ok ? { item: s.id, qty, price, allowed: true } : { item: s.id, qty, price, allowed: false, reason: chk.reason });
  }
  return out;
}

/** Spieler kauft qty Stück: prüft Menge, Bestand, Gold, Platz; dann Gold↔, Bestand−, Inventar+ */
export function buy(state: GameState, merchantId: string, itemId: string, qty: number): ActionResult {
  const def = MERCHANT_MAP[merchantId];
  if (!def) return fail('Unbekannter Händler.');
  if (!isValidQty(qty)) return fail('Ungültige Menge.');
  const it = ITEM_MAP[itemId];
  if (!it) return fail('Unbekannter Gegenstand.');
  const view = merchantView(state, def);
  const stock = isOffered(state, def, itemId) ? view.stock[itemId] ?? 0 : 0;
  if (stock < 1) return fail(`${it.name} ist nicht vorrätig.`);
  if (stock < qty) return fail(`${def.name} hat nur noch ${stock}× ${it.name}.`);
  const price = priceToBuy(state, merchantId, itemId);
  const total = price * qty;
  if (state.inventory.gold < total) return fail(`Nicht genug Gold (${total} benötigt, du hast ${state.inventory.gold}).`);
  if (spaceFor(state.inventory, itemId, capacityOf(state)) < qty) return fail('Nicht genug Platz im Rucksack.');

  const ms = ensureMerchant(state, merchantId);
  state.inventory.gold -= total;
  ms.gold += total;
  ms.stock[itemId] = (ms.stock[itemId] ?? 0) - qty;
  if (ms.stock[itemId] <= 0) delete ms.stock[itemId];
  addItem(state.inventory, itemId, qty, Infinity, { force: true });
  return ok(`Gekauft: ${qty > 1 ? `${qty}× ` : ''}${it.name} für ${total} Gold.`);
}

/** Spieler verkauft qty Stück: prüft Besitz, Ankauf, Quest-Sperre, Händlergold; dann alles gemeinsam */
export function sell(state: GameState, merchantId: string, itemId: string, qty: number): ActionResult {
  const def = MERCHANT_MAP[merchantId];
  if (!def) return fail('Unbekannter Händler.');
  if (!isValidQty(qty)) return fail('Ungültige Menge.');
  const chk = sellCheck(state, def, itemId, qty);
  if (!chk.ok) return chk;
  const total = chk.total!;
  const it = ITEM_MAP[itemId];
  const ms = ensureMerchant(state, merchantId);
  removeItem(state.inventory, itemId, qty);
  state.inventory.gold += total;
  ms.gold -= total;
  ms.stock[itemId] = (ms.stock[itemId] ?? 0) + qty;
  return ok(`Verkauft: ${qty > 1 ? `${qty}× ` : ''}${it.name} für ${total} Gold.`);
}

/**
 * Tägliches Auffüllen (einmal pro Spieltag je Händler): restock-Einträge auf Grundmenge
 * (nie reduzieren), Gold += dailyGoldRecovery × Grundgold je vergangenem Tag, bis Grundgold.
 */
export function restockMerchants(state: GameState): void {
  const day = state.world.day;
  for (const def of MERCHANTS) {
    const ms = ensureMerchant(state, def.id);
    const days = day - ms.lastRestockDay;
    if (!(days > 0)) continue;
    const base: Record<string, number> = {};
    for (const e of def.stock) if (e.restock) base[e.item] = (base[e.item] ?? 0) + Math.max(0, Math.floor(e.qty));
    for (const item of Object.keys(base)) {
      if ((ms.stock[item] ?? 0) < base[item]) ms.stock[item] = base[item];
    }
    if (ms.gold < def.gold) {
      ms.gold = Math.min(def.gold, ms.gold + Math.ceil(CONFIG.trade.dailyGoldRecovery * def.gold * days));
    }
    ms.lastRestockDay = day;
  }
}
