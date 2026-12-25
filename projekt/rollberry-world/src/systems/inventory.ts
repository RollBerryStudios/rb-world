import { ITEM_MAP, maxStackOf } from '../data/items';
import { EQUIP_SLOTS, type AbilityId, type ChestDef, type EquipSlot, type ItemAbilityId, type ItemCategory, type ItemDef, type ItemStack, type PickupDef, type ToolId } from '../data/types';
import { REGIONS } from '../data/world';
import { questLockingItem } from './quests';
import type { ActionResult, GameState, InventoryState } from './state';
import { capacityOf, clampVitals, computeStats } from './stats';

/*
 * Kapazitätsregel: jeder Stapel nicht-Quest-Gegenstände belegt 1 Platz; stapelbare Gegenstände bis
 * maxStackOf(def) pro Platz; Ausgerüstetes und Questgegenstände belegen keine Plätze.
 * Alle Aktionen prüfen vollständig und verändern den Zustand nur bei Erfolg.
 */

const ok = (message?: string): ActionResult => ({ ok: true, message });
const fail = (reason: string): ActionResult => ({ ok: false, reason });

/** Positive ganze Zahl? (lehnt 0, negative, gebrochene Werte, NaN, Infinity ab) */
export function isValidQty(qty: unknown): qty is number {
  return typeof qty === 'number' && Number.isInteger(qty) && qty > 0;
}

const qtyLabel = (def: ItemDef, qty: number) => (qty > 1 ? `${qty}× ${def.name}` : def.name);

function cloneInv(inv: InventoryState): InventoryState {
  return { gold: inv.gold, stacks: inv.stacks.map((s) => ({ id: s.id, qty: s.qty })), equipment: { ...inv.equipment } };
}

function occupiesSlot(id: string): boolean {
  const def = ITEM_MAP[id];
  return !def || def.category !== 'quest';
}

export function usedSlots(inv: InventoryState): number {
  let n = 0;
  for (const s of inv.stacks) if (occupiesSlot(s.id)) n++;
  return n;
}

/** Anzahl im Rucksack (ohne Ausgerüstetes) */
export function countItem(inv: InventoryState, id: string): number {
  let n = 0;
  for (const s of inv.stacks) if (s.id === id) n += s.qty;
  return n;
}

/** Anzahl ausgerüsteter Exemplare */
export function equippedCount(inv: InventoryState, id: string): number {
  let n = 0;
  for (const slot of EQUIP_SLOTS) if (inv.equipment[slot] === id) n++;
  return n;
}

/** Rucksack + Ausgerüstetes (für Bedingungen `hasItem` und Questziele) */
export function ownedCount(inv: InventoryState, id: string): number {
  return countItem(inv, id) + equippedCount(inv, id);
}

/** Wie viele Stück dieses Gegenstands noch passen (Questgegenstände: Infinity, unbekannt: 0) */
export function spaceFor(inv: InventoryState, id: string, capacity: number): number {
  const def = ITEM_MAP[id];
  if (!def) return 0;
  if (def.category === 'quest') return Infinity;
  const ms = maxStackOf(def);
  let free = 0;
  for (const s of inv.stacks) if (s.id === id && s.qty < ms) free += ms - s.qty;
  const freeSlots = Math.max(0, capacity - usedSlots(inv));
  return free + freeSlots * ms;
}

/**
 * Fügt Gegenstände hinzu: erst bestehende Stapel auffüllen, dann neue Plätze belegen.
 * Ohne force nur so viel, wie passt; mit force alles (Rucksack darf dann überladen sein).
 */
export function addItem(
  inv: InventoryState,
  id: string,
  qty: number,
  capacity: number,
  opts?: { force?: boolean },
): { added: number; overloaded: boolean } {
  const def = ITEM_MAP[id];
  if (!def || !isValidQty(qty)) return { added: 0, overloaded: usedSlots(inv) > capacity };
  const toAdd = opts?.force ? qty : Math.min(qty, spaceFor(inv, id, capacity));
  const ms = maxStackOf(def);
  let remaining = toAdd;
  for (const s of inv.stacks) {
    if (remaining <= 0) break;
    if (s.id !== id || s.qty >= ms) continue;
    const take = Math.min(ms - s.qty, remaining);
    s.qty += take;
    remaining -= take;
  }
  while (remaining > 0) {
    const take = Math.min(ms, remaining);
    inv.stacks.push({ id, qty: take });
    remaining -= take;
  }
  return { added: toAdd, overloaded: usedSlots(inv) > capacity };
}

/** Entfernt genau qty Stück aus dem Rucksack (alles oder nichts; hintere Stapel zuerst) */
export function removeItem(inv: InventoryState, id: string, qty: number): boolean {
  if (!isValidQty(qty) || countItem(inv, id) < qty) return false;
  let remaining = qty;
  for (let i = inv.stacks.length - 1; i >= 0 && remaining > 0; i--) {
    const s = inv.stacks[i];
    if (s.id !== id) continue;
    const take = Math.min(s.qty, remaining);
    s.qty -= take;
    remaining -= take;
    if (s.qty <= 0) inv.stacks.splice(i, 1);
  }
  return true;
}

export function isOverloaded(state: GameState): boolean {
  return usedSlots(state.inventory) > capacityOf(state);
}

// ───────────────────────────── Ausrüstung ─────────────────────────────

/** Zweihändiger Gegenstand? (Bogen, Armbrust, Zweihänder – braucht eine freie Nebenhand) */
export function isTwoHanded(id: string | undefined): boolean {
  return !!id && !!ITEM_MAP[id]?.twoHanded;
}

/**
 * Rüstet 1 Stück aus dem Rucksack aus; vorheriger Gegenstand des Slots kommt an dessen Stelle zurück.
 * Zweihändige Waffen brauchen eine freie Nebenhand: Ausrüsten legt die Nebenhand in den Rucksack; umgekehrt
 * legt das Belegen der Nebenhand eine zweihändige Waffe ab. Scheitert mit Meldung, wenn kein Platz ist.
 */
export function equipItem(state: GameState, id: string): ActionResult {
  const def = ITEM_MAP[id];
  if (!def) return fail('Unbekannter Gegenstand.');
  if (def.category !== 'equipment' || !def.slot) return fail(`${def.name} kann nicht ausgerüstet werden.`);
  if (countItem(state.inventory, id) < 1) return fail(`${def.name} ist nicht in deinem Rucksack.`);
  const slot = def.slot;
  const prev = state.inventory.equipment[slot];
  // Durch die Zweihand-Regel zusätzlich abgelegter Gegenstand (Nebenhand bzw. zweihändige Waffe)
  let extraSlot: EquipSlot | null = null;
  if (slot === 'mainHand' && isTwoHanded(id) && state.inventory.equipment.offHand) extraSlot = 'offHand';
  if (slot === 'offHand' && isTwoHanded(state.inventory.equipment.mainHand)) extraSlot = 'mainHand';
  const extra = extraSlot ? state.inventory.equipment[extraSlot] : undefined;
  const inv = cloneInv(state.inventory);

  // Position des (letzten) Stapels merken, damit das Abgelegte dort landet
  let pos = -1;
  for (let i = inv.stacks.length - 1; i >= 0; i--) if (inv.stacks[i].id === id) { pos = i; break; }
  const stackGone = inv.stacks[pos].qty === 1;
  removeItem(inv, id, 1);
  if (prev && ITEM_MAP[prev]) {
    const prevDef = ITEM_MAP[prev];
    if (stackGone && !prevDef.stackable) inv.stacks.splice(pos, 0, { id: prev, qty: 1 });
    else addItem(inv, prev, 1, Infinity, { force: true });
  }
  if (extraSlot && extra && ITEM_MAP[extra]) {
    addItem(inv, extra, 1, Infinity, { force: true });
    delete inv.equipment[extraSlot];
  }
  const cap = capacityOf(state);
  const before = usedSlots(state.inventory);
  const after = usedSlots(inv);
  if (after > cap && after > before) {
    if (extraSlot && extra) {
      const why = extraSlot === 'offHand' ? `${def.name} braucht beide Hände` : `${ITEM_MAP[extra]?.name ?? 'Die Waffe'} braucht beide Hände`;
      return fail(`Kein Platz im Rucksack für ${ITEM_MAP[extra]?.name ?? 'den abgelegten Gegenstand'} – ${why}.`);
    }
    return fail(`Kein Platz im Rucksack für ${ITEM_MAP[prev!]?.name ?? 'den abgelegten Gegenstand'}.`);
  }
  inv.equipment[slot] = id;
  state.inventory.stacks = inv.stacks;
  state.inventory.equipment = inv.equipment;
  clampVitals(state);
  if (extraSlot && extra && ITEM_MAP[extra]) {
    return ok(`${def.name} ausgerüstet – ${ITEM_MAP[extra].name} liegt jetzt im Rucksack (${extraSlot === 'offHand' ? 'die Waffe braucht beide Hände' : 'zweihändige Waffe abgelegt'}).`);
  }
  return ok(`${def.name} ausgerüstet.`);
}

/** Legt den Gegenstand eines Slots zurück in den Rucksack (braucht einen freien Platz). */
export function unequipSlot(state: GameState, slot: EquipSlot): ActionResult {
  if (!EQUIP_SLOTS.includes(slot)) return fail('Ungültiger Ausrüstungsplatz.');
  const id = state.inventory.equipment[slot];
  if (!id) return fail('An diesem Platz ist nichts ausgerüstet.');
  const def = ITEM_MAP[id];
  if (!def) {
    delete state.inventory.equipment[slot];
    return ok('Unbekannter Gegenstand entfernt.');
  }
  if (spaceFor(state.inventory, id, capacityOf(state)) < 1) return fail(`Kein Platz im Rucksack für ${def.name}.`);
  delete state.inventory.equipment[slot];
  addItem(state.inventory, id, 1, Infinity, { force: true });
  clampVitals(state);
  return ok(`${def.name} in den Rucksack gelegt.`);
}

// ───────────────────────────── Verbrauchsgüter ─────────────────────────────

/** Ergebnis von useItem: bei Gegenständen mit Wirkung in der Welt (Weihwasser, Funkenpulver, Köder, Rauchkugel) nennt `ability` die Wirkung, die das Spiel auslösen soll. */
export type UseItemResult = { ok: true; message?: string; ability?: AbilityId | ItemAbilityId; item?: string } | { ok: false; reason: string };

/**
 * Benutzt 1 Verbrauchsgut: feste Heilung (`hp`), Ausdauer, Fluch aufheben (`cure`). Schlägt fehl, wenn es keine
 * Wirkung hätte. Gegenstände mit `use.ability` werden verbraucht und liefern `ability` zurück – das Spiel löst die
 * Wirkung aus (abilityStats(state, ability) in src/rules/hero.ts liefert Radius/Dauer).
 */
export function useItem(state: GameState, id: string): UseItemResult {
  const def = ITEM_MAP[id];
  if (!def) return fail('Unbekannter Gegenstand.');
  const use = def.use;
  if (!use) return fail(`${def.name} kann man nicht benutzen.`);
  if (countItem(state.inventory, id) < 1) return fail(`${def.name} ist nicht in deinem Rucksack.`);

  if (use.ability) {
    removeItem(state.inventory, id, 1);
    return { ok: true, message: use.message ?? `Du setzt ${def.name} ein.`, ability: use.ability, item: id };
  }

  const stats = computeStats(state);
  const p = state.player;
  const hpAmount = Math.max(0, use.hp ?? 0);
  const hpAfter = hpAmount > 0 ? Math.min(stats.maxHp, Math.max(p.hp, p.hp + hpAmount)) : p.hp;
  const stAfter = use.stamina ? Math.min(stats.maxStamina, Math.max(p.stamina, p.stamina + use.stamina)) : p.stamina;
  const hpGain = hpAfter - p.hp;
  const stGain = stAfter - p.stamina;
  const cures = !!use.cure && p.cursed;
  if (hpGain <= 0 && stGain <= 0 && !cures) return fail(`${def.name} hätte gerade keine Wirkung – du bist bei voller Kraft.`);
  removeItem(state.inventory, id, 1);
  p.hp = hpAfter;
  p.stamina = stAfter;
  if (cures) p.cursed = false;
  const parts: string[] = [];
  if (hpGain > 0) parts.push(`+${Math.round(hpGain)} Leben`);
  if (stGain > 0) parts.push(`+${Math.round(stGain)} Ausdauer`);
  if (cures) parts.push('Fluch aufgehoben');
  const base = use.message ?? `Du verbrauchst: ${def.name}.`;
  return ok(`${base} (${parts.join(', ')})`);
}

/** Besitzt die Figur dieses Werkzeug (Rucksack genügt)? */
export function hasTool(state: GameState, tool: ToolId): boolean {
  const owns = (itemId: string | undefined) => !!itemId && ITEM_MAP[itemId]?.tool === tool;
  return state.inventory.stacks.some((s) => s.qty > 0 && owns(s.id)) || Object.values(state.inventory.equipment).some(owns);
}

// ───────────────────────────── Ablegen & Aufheben ─────────────────────────────

/** Prüft, ob ein Gegenstand abgelegt/verkauft werden darf (Quest, noSell, Quest-Sperre). */
export function canDropOrSell(state: GameState, id: string): ActionResult {
  const def = ITEM_MAP[id];
  if (!def) return fail('Unbekannter Gegenstand.');
  if (def.category === 'quest') return fail(`${def.name} ist ein Questgegenstand und kann weder abgelegt noch verkauft werden.`);
  if (def.noSell) return fail(`${def.name} lässt sich nicht weggeben.`);
  const quest = questLockingItem(state, id);
  if (quest) return fail(`${def.name} wird noch für die Aufgabe „${quest}“ benötigt.`);
  return ok();
}

/** Legt Gegenstände aus dem Rucksack in die Welt (world.dropped), wo sie aufhebbar bleiben. */
export function dropItem(
  state: GameState,
  id: string,
  qty: number,
  at: { area: string; x: number; y: number; z: number },
  uid: string,
): ActionResult {
  const def = ITEM_MAP[id];
  if (!def) return fail('Unbekannter Gegenstand.');
  if (!isValidQty(qty)) return fail('Ungültige Menge.');
  const have = countItem(state.inventory, id);
  if (have < 1) return fail(`${def.name} ist nicht in deinem Rucksack.`);
  if (have < qty) return fail(`Du hast nur ${have}× ${def.name}.`);
  const chk = canDropOrSell(state, id);
  if (!chk.ok) return chk;
  if (typeof uid !== 'string' || uid === '' || state.world.dropped.some((d) => d.uid === uid)) {
    return fail('Interner Fehler: ungültige Kennung für den abgelegten Gegenstand.');
  }
  if (!at || typeof at.area !== 'string' || ![at.x, at.y, at.z].every((v) => typeof v === 'number' && Number.isFinite(v))) {
    return fail('Hier kann nichts abgelegt werden.');
  }
  removeItem(state.inventory, id, qty);
  state.world.dropped.push({ uid, item: id, qty, area: at.area, x: at.x, y: at.y, z: at.z });
  return ok(`${qtyLabel(def, qty)} abgelegt.`);
}

/** Hebt einen abgelegten Gegenstand auf; passt nicht alles, bleibt der Rest liegen. */
export function pickUpDropped(state: GameState, uid: string): ActionResult {
  const idx = state.world.dropped.findIndex((d) => d.uid === uid);
  if (idx < 0) return fail('Hier liegt nichts mehr.');
  const d = state.world.dropped[idx];
  const def = ITEM_MAP[d.item];
  if (!def) return fail('Unbekannter Gegenstand.');
  if (!isValidQty(d.qty)) return fail('Hier liegt nichts mehr.');
  const space = spaceFor(state.inventory, d.item, capacityOf(state));
  if (space < 1) return fail('Kein Platz im Rucksack.');
  const take = Math.min(d.qty, space);
  addItem(state.inventory, d.item, take, Infinity, { force: true });
  if (take >= d.qty) {
    state.world.dropped.splice(idx, 1);
    return ok(`${qtyLabel(def, take)} aufgehoben.`);
  }
  d.qty -= take;
  return ok(`${qtyLabel(def, take)} aufgehoben – für den Rest (${d.qty}) ist kein Platz.`);
}

// ───────────────────────────── Aufsammelobjekte ─────────────────────────────

export function findPickup(pickupId: string): PickupDef | null {
  for (const r of REGIONS) {
    const p = r.pickups.find((x) => x.id === pickupId);
    if (p) return p;
  }
  return null;
}

/** Nimmt ein Aufsammelobjekt der Region (nur einmal, alles oder nichts). */
export function takePickup(state: GameState, pickupId: string): ActionResult {
  const p = findPickup(pickupId);
  if (!p) return fail('Hier gibt es nichts aufzuheben.');
  if (state.world.pickupsTaken.includes(pickupId)) return fail('Das hast du bereits eingesammelt.');
  if (stillHidden(state, p)) return fail('Hier gibt es nichts aufzuheben.');
  const def = ITEM_MAP[p.item];
  if (!def || !isValidQty(p.qty)) return fail('Unbekannter Gegenstand.');
  if (spaceFor(state.inventory, p.item, capacityOf(state)) < p.qty) return fail(`Kein Platz im Rucksack für ${def.name}.`);
  addItem(state.inventory, p.item, p.qty, Infinity, { force: true });
  state.world.pickupsTaken.push(pickupId);
  return ok(`${qtyLabel(def, p.qty)} eingesammelt.`);
}

// ───────────────────────────── Truhen ─────────────────────────────

export function findChest(chestId: string): ChestDef | null {
  for (const r of REGIONS) {
    const c = r.chests.find((x) => x.id === chestId);
    if (c) return c;
  }
  return null;
}

/** Aktueller Inhalt (world.chests ?? ChestDef.contents), als Kopie */
export function chestContents(state: GameState, chestId: string): ItemStack[] {
  const src = state.world.chests[chestId] ?? findChest(chestId)?.contents ?? [];
  return src.map((s) => ({ id: s.id, qty: s.qty }));
}

/** Versteckt und noch nicht gefunden? */
function stillHidden(state: GameState, def: { id: string; hidden?: boolean }): boolean {
  return !!def.hidden && !state.world.found.includes(def.id);
}

/**
 * Zugriff auf eine Truhe: Besitzer, Versteck, Schloss. Ein Schloss ist offen, wenn die Truhe in `world.unlocked`
 * steht (siehe openLock in src/rules/requirements.ts) oder der Schlüssel im Besitz ist.
 */
function chestAccess(state: GameState, def: ChestDef): ActionResult {
  if (def.ownerText) return fail(def.ownerText);
  if (stillHidden(state, def)) return fail('Hier ist nichts zu finden.');
  const key = def.lock?.key ?? def.key;
  if ((def.lock || def.key) && !state.world.unlocked.includes(def.id)) {
    if (key && ownedCount(state.inventory, key) > 0) return ok();
    return fail(`${def.name} ist verschlossen.${key && !def.lock ? ' Dir fehlt der passende Schlüssel.' : ''}`);
  }
  return ok();
}

/** Öffnen einer Truhe (Besitz-/Schlüsselprüfung); merkt sie in world.chestsOpened. */
export function openChest(state: GameState, chestId: string): ActionResult {
  const def = findChest(chestId);
  if (!def) return fail('Unbekannter Behälter.');
  const acc = chestAccess(state, def);
  if (!acc.ok) return acc;
  if (!state.world.chestsOpened.includes(chestId)) state.world.chestsOpened.push(chestId);
  return ok();
}

function markOpened(state: GameState, chestId: string) {
  if (!state.world.chestsOpened.includes(chestId)) state.world.chestsOpened.push(chestId);
}

/** Nimmt genau qty Stück eines Gegenstands aus einer Truhe (alles oder nichts). */
export function takeFromChest(state: GameState, chestId: string, itemId: string, qty: number): ActionResult {
  const chest = findChest(chestId);
  if (!chest) return fail('Unbekannter Behälter.');
  const acc = chestAccess(state, chest);
  if (!acc.ok) return acc;
  if (!isValidQty(qty)) return fail('Ungültige Menge.');
  const def = ITEM_MAP[itemId];
  if (!def) return fail('Unbekannter Gegenstand.');
  const contents = chestContents(state, chestId);
  const available = contents.reduce((n, s) => n + (s.id === itemId ? s.qty : 0), 0);
  if (available < 1) return fail(`${def.name} ist nicht (mehr) in ${chest.name}.`);
  if (available < qty) return fail(`In ${chest.name} sind nur ${available}× ${def.name}.`);
  const space = spaceFor(state.inventory, itemId, capacityOf(state));
  if (space < qty) {
    return fail(space < 1 ? 'Kein Platz im Rucksack.' : `Im Rucksack ist nur noch Platz für ${space}× ${def.name}.`);
  }
  let remaining = qty;
  for (let i = contents.length - 1; i >= 0 && remaining > 0; i--) {
    const s = contents[i];
    if (s.id !== itemId) continue;
    const take = Math.min(s.qty, remaining);
    s.qty -= take;
    remaining -= take;
    if (s.qty <= 0) contents.splice(i, 1);
  }
  addItem(state.inventory, itemId, qty, Infinity, { force: true });
  state.world.chests[chestId] = contents;
  markOpened(state, chestId);
  return ok(`${qtyLabel(def, qty)} genommen.`);
}

/** Nimmt so viel wie passt; der Rest bleibt in der Truhe. */
export function takeAllFromChest(state: GameState, chestId: string): ActionResult {
  const chest = findChest(chestId);
  if (!chest) return fail('Unbekannter Behälter.');
  const acc = chestAccess(state, chest);
  if (!acc.ok) return acc;
  const contents = chestContents(state, chestId);
  if (contents.length === 0) return fail(`${chest.name} ist leer.`);
  const cap = capacityOf(state);
  const inv = cloneInv(state.inventory);
  const rest: ItemStack[] = [];
  const taken: string[] = [];
  for (const s of contents) {
    const def = ITEM_MAP[s.id];
    const take = def && isValidQty(s.qty) ? Math.min(s.qty, spaceFor(inv, s.id, cap)) : 0;
    if (take > 0) {
      addItem(inv, s.id, take, Infinity, { force: true });
      taken.push(qtyLabel(def, take));
    }
    if (s.qty - take > 0) rest.push({ id: s.id, qty: s.qty - take });
  }
  if (taken.length === 0) return fail('Kein Platz im Rucksack.');
  state.inventory.stacks = inv.stacks;
  state.world.chests[chestId] = rest;
  markOpened(state, chestId);
  const msg = `Genommen: ${taken.join(', ')}.`;
  return ok(rest.length ? `${msg} Für den Rest ist kein Platz im Rucksack.` : msg);
}

// ───────────────────────────── Anzeige & Reparatur ─────────────────────────────

const CATEGORY_ORDER: ItemCategory[] = ['equipment', 'consumable', 'material', 'quest'];

/** Kopie der Stapel, sortiert nach Kategorie, dann Name (dann Menge absteigend) */
export function sortedStacks(inv: InventoryState): ItemStack[] {
  const catIdx = (id: string) => {
    const def = ITEM_MAP[id];
    return def ? CATEGORY_ORDER.indexOf(def.category) : CATEGORY_ORDER.length;
  };
  return inv.stacks
    .map((s) => ({ id: s.id, qty: s.qty }))
    .sort((a, b) => {
      const c = catIdx(a.id) - catIdx(b.id);
      if (c) return c;
      const n = (ITEM_MAP[a.id]?.name ?? a.id).localeCompare(ITEM_MAP[b.id]?.name ?? b.id, 'de');
      if (n) return n;
      return b.qty - a.qty;
    });
}

/**
 * Repariert ein (geladenes) Inventar in-place: unbekannte IDs, 0-/ungültige Mengen, Überstapel,
 * ungültiges Gold, Ausrüstung im falschen/unbekannten Slot (→ Rucksack). Liefert Warnungen.
 * Ein gültiges Inventar bleibt unverändert.
 */
export function normalizeInventory(inv: InventoryState): string[] {
  const warnings: string[] = [];
  if (typeof inv.gold !== 'number' || !Number.isFinite(inv.gold) || inv.gold < 0) {
    warnings.push('Ungültiger Goldbetrag wurde auf 0 gesetzt.');
    inv.gold = 0;
  } else if (!Number.isInteger(inv.gold)) {
    inv.gold = Math.floor(inv.gold);
  }

  const src: unknown[] = Array.isArray(inv.stacks) ? inv.stacks : [];
  if (!Array.isArray(inv.stacks)) warnings.push('Rucksackinhalt war ungültig und wurde geleert.');
  const out: ItemStack[] = [];
  for (const raw of src) {
    const s = raw as Partial<ItemStack> | null;
    const id = s && typeof s.id === 'string' ? s.id : null;
    const def = id ? ITEM_MAP[id] : undefined;
    if (!id || !def) {
      warnings.push(`Unbekannter Gegenstand „${String(id ?? '?')}“ wurde aus dem Rucksack entfernt.`);
      continue;
    }
    let qty = typeof s!.qty === 'number' && Number.isFinite(s!.qty) ? Math.floor(s!.qty) : 0;
    if (qty !== s!.qty && qty > 0) warnings.push(`Ungültige Menge bei „${def.name}“ korrigiert.`);
    if (qty <= 0) {
      warnings.push(`Leerer Stapel „${def.name}“ entfernt.`);
      continue;
    }
    const ms = maxStackOf(def);
    if (qty > ms) warnings.push(`Zu großer Stapel „${def.name}“ (${qty}) wurde aufgeteilt.`);
    while (qty > 0) {
      const take = Math.min(ms, qty);
      out.push({ id, qty: take });
      qty -= take;
    }
  }
  inv.stacks = out;

  if (!inv.equipment || typeof inv.equipment !== 'object' || Array.isArray(inv.equipment)) {
    if (inv.equipment !== undefined) warnings.push('Ausrüstung war ungültig und wurde zurückgesetzt.');
    inv.equipment = {};
  }
  const eq = inv.equipment as Record<string, unknown>;
  for (const key of Object.keys(eq)) {
    const id = eq[key];
    const def = typeof id === 'string' ? ITEM_MAP[id] : undefined;
    if (!def) {
      warnings.push(`Unbekannte Ausrüstung „${String(id)}“ wurde entfernt.`);
      delete eq[key];
      continue;
    }
    if (!EQUIP_SLOTS.includes(key as EquipSlot) || def.category !== 'equipment' || def.slot !== key) {
      warnings.push(`${def.name} war falsch ausgerüstet und liegt jetzt im Rucksack.`);
      delete eq[key];
      addItem(inv, def.id, 1, Infinity, { force: true });
    }
  }
  return warnings;
}
