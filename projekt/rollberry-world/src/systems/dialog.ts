import { CONFIG } from '../config';
import { DIALOG_MAP } from '../data/dialogs';
import { ITEM_MAP } from '../data/items';
import { NPC_MAP } from '../data/npcs';
import { raceLabel } from '../data/races';
import type { Condition, DialogDef, DialogNode, DialogOption, Effect, ResolveHow, ServiceKind } from '../data/types';
import { resolveGroup } from '../rules/groups';
import { grantXp, maxHpOf } from '../rules/hero';
import { reasonFor, tagOf, type ConditionTag } from '../rules/requirements';
import { clearFlag, evalAll, evalCondition, getFlag, isFlagSet, setFlag } from './conditions';
import { addItem, countItem, isValidQty, ownedCount, removeItem } from './inventory';
import { completeQuest, setQuestStage, startQuest, updateQuests, type QuestEvent } from './quests';
import type { GameState } from './state';
import { capacityOf, computeStats } from './stats';
import { sleepUntil } from './time';

export interface DialogServices {
  openTrade(merchantId: string): void;
  /** Gold wurde bereits abgezogen. Das Spiel führt die Leistung aus (z. B. über performService). */
  service(kind: ServiceKind, cost: number): void;
  notify(text: string): void;
  sound(id: string): void;
  questEvents(events: QuestEvent[]): void;
  itemsGained(item: string, qty: number): void;
  // ── Heldensystem (optional) ──
  /** Erfahrungspunkte erhalten (giveXp, Gruppen, Quest-Belohnungen) */
  xpGained?(amount: number, reason: string): void;
  /** Durch eine EP-Vergabe ist ein Stufenaufstieg bereit geworden */
  levelUpReady?(): void;
  /** Gruppe friedlich gelöst (Kreaturen ziehen ab / sinken zusammen) – auch für mitgelöste Goblin-Gruppen */
  groupResolved?(encounterId: string, how: ResolveHow): void;
  /** Gruppe jagt dich sofort (nach Dialogende) */
  alertEncounter?(encounterId: string): void;
  /** Schaden erlitten (Effekt damage); Leben können dabei auf 0 fallen */
  damaged?(amount: number, text: string): void;
}

export interface DialogOptionView {
  index: number;
  text: string;
  enabled: boolean;
  reason?: string;
  /** Etikett einer Talent-/Wert-/Klassen-/Volks-/Hintergrundoption (SPEC_WELT §5.2), nicht im Text */
  tag?: ConditionTag;
}

export interface DialogView {
  dialogId: string;
  npcId: string;
  nodeId: string;
  text: string;
  options: DialogOptionView[];
  ended: boolean;
  /**
   * Intern: true für den Einstiegsknoten eines ersten Gesprächs. Die Ansicht wurde vor dem Setzen
   * von `met.<npcId>` berechnet; chooseOption prüft diese Ansicht daher ebenfalls ohne das Flag.
   */
  firstMeeting?: boolean;
}

/** Index der synthetischen „Gespräch beenden“-Option, falls ein Knoten keine sichtbare Option hat */
export const END_OPTION_INDEX = -1;
const END_OPTION_TEXT = '(Gespräch beenden)';

/**
 * Anreden und Bezeichnungen, die es in zwei Formen gibt: `{Landsmann|Landsfrau}`, `{der Erste, der|die Erste, die}`.
 * Gewählt wird nach dem Körperbau der Spielfigur (Version 2.24 – vorher war jede Zwergin ein „Landsmann“).
 */
export function genderForm(text: string, female: boolean): string {
  return text.replace(/\{([^{}|]*)\|([^{}|]*)\}/g, (_m, m: string, f: string) => (female ? f : m));
}

export function formatText(state: GameState, text: string, npcId: string): string {
  if (typeof text !== 'string') return '';
  return genderForm(text, state.character.appearance.bodyType === 'f').replace(/\{(player|race|npc|gold)\}/g, (_m, key: string) => {
    switch (key) {
      case 'player':
        return state.character.name;
      case 'race':
        return raceLabel(state.character.appearance.race, state.character.appearance.bodyType);
      case 'npc':
        return NPC_MAP[npcId]?.name ?? npcId;
      case 'gold':
        return String(state.inventory.gold);
      default:
        return _m;
    }
  });
}

function endedView(def: { id: string; npc: string } | null, dialogId: string): DialogView {
  return { dialogId, npcId: def?.npc ?? '', nodeId: 'end', text: '', options: [], ended: true };
}

const onceKey = (dialogId: string, nodeId: string, index: number) => `${dialogId}.${nodeId}#${index}`;

/** Effekte, nach denen das Gespräch endet (Handel öffnet sich, eine Gruppe jagt dich) */
const endsDialog = (e: Effect) => e.type === 'openTrade' || e.type === 'alertEncounter';

/** Bedingungen, aus denen das Etikett einer Option entsteht (requires vor conditions) */
function tagConditions(opt: DialogOption): Condition[] {
  return [...(opt.requires ?? []).map((r) => r.cond), ...(opt.conditions ?? [])];
}

function nodeText(state: GameState, def: DialogDef, node: DialogNode): string {
  let raw = '';
  if (typeof node.text === 'string') raw = node.text;
  else if (Array.isArray(node.text)) {
    const v = node.text.find((t) => evalAll(state, t.when)) ?? node.text[node.text.length - 1];
    raw = v?.text ?? '';
  }
  return formatText(state, raw, def.npc);
}

type OptionState = { visible: boolean; enabled: boolean; reason?: string };

function optionState(state: GameState, def: DialogDef, nodeId: string, opt: DialogOption, index: number): OptionState {
  if (!evalAll(state, opt.conditions)) return { visible: false, enabled: false };
  if (opt.once && state.dialog.chosen.includes(onceKey(def.id, nodeId, index))) return { visible: false, enabled: false };
  for (const r of opt.requires ?? []) {
    if (!evalCondition(state, r.cond)) return { visible: true, enabled: false, reason: r.reason ? formatText(state, r.reason, def.npc) : reasonFor(state, r.cond) };
  }
  return { visible: true, enabled: true };
}

function renderNode(state: GameState, def: DialogDef, nodeId: string): DialogView {
  const node = def.nodes[nodeId];
  if (!node) return endedView(def, def.id);
  const options: DialogOptionView[] = [];
  (node.options ?? []).forEach((opt, index) => {
    const st = optionState(state, def, nodeId, opt, index);
    if (!st.visible) return;
    const o: DialogOptionView = { index, text: formatText(state, opt.text, def.npc), enabled: st.enabled };
    if (st.reason !== undefined) o.reason = st.reason;
    const tag = tagOf(tagConditions(opt), state.character.appearance.bodyType === 'f');
    if (tag) o.tag = tag;
    options.push(o);
  });
  if (!options.some((o) => o.enabled)) options.push({ index: END_OPTION_INDEX, text: END_OPTION_TEXT, enabled: true });
  return { dialogId: def.id, npcId: def.npc, nodeId, text: nodeText(state, def, node), options, ended: false };
}

/** Betritt einen Knoten: visited, Knoten-Effekte, Ansicht */
function enterNode(state: GameState, def: DialogDef, nodeId: string, svc: DialogServices): DialogView {
  const node = def.nodes[nodeId];
  if (!node) return endedView(def, def.id);
  const key = `${def.id}.${nodeId}`;
  if (!state.dialog.visited.includes(key)) state.dialog.visited.push(key);
  if (node.effects?.length) {
    applyEffects(state, node.effects, svc, def.npc);
    if (node.effects.some(endsDialog)) return endedView(def, def.id);
  }
  return renderNode(state, def, nodeId);
}

/** Startet ein Gespräch: erster passender Einstieg, Knoten-Effekte, visited; setzt danach `met.<npcId>`. */
export function startDialog(state: GameState, dialogId: string, svc: DialogServices): DialogView {
  const def = DIALOG_MAP[dialogId];
  if (!def) return endedView(null, dialogId);
  const metFlag = `met.${def.npc}`;
  const firstMeeting = !isFlagSet(state, metFlag);
  const entry = def.entries.find((e) => evalAll(state, e.when) && def.nodes[e.node]);
  if (!entry) {
    setFlag(state, metFlag, true);
    return endedView(def, dialogId);
  }
  const view = enterNode(state, def, entry.node, svc);
  setFlag(state, metFlag, true);
  if (firstMeeting && !view.ended) view.firstMeeting = true;
  return view;
}

/**
 * Sicht auf den Zustand ohne `met.<npc>` (nur lesend, flache Kopie) – für Ansichten aus dem ersten
 * Gespräch, die vor dem Setzen des Flags berechnet wurden. Der echte Zustand wird nicht verändert.
 */
function evalState(state: GameState, view: DialogView, metFlag: string): GameState {
  if (!view.firstMeeting || getFlag(state, metFlag) === undefined) return state;
  const flags = { ...state.world.flags };
  delete flags[metFlag];
  return { ...state, world: { ...state.world, flags } };
}

/** Aktuelle Ansicht desselben Knotens (ohne Knoten-Effekte) */
function rerender(state: GameState, def: DialogDef, view: DialogView, metFlag: string): DialogView {
  const v = renderNode(evalState(state, view, metFlag), def, view.nodeId);
  if (view.firstMeeting && !v.ended) v.firstMeeting = true;
  return v;
}

/**
 * Wählt eine Option. Prüft erneut (Sichtbarkeit, once, requires); ungültige Wahl ändert nichts und
 * liefert die aktuelle Ansicht des Knotens (ohne erneute Knoten-Effekte). Danach: once merken,
 * Effekte, goto (fehlt/'end' → Ende; openTrade/alertEncounter → Ende). Erfolg ist sicher – es wird nicht gewürfelt.
 */
export function chooseOption(state: GameState, view: DialogView, index: number, svc: DialogServices): DialogView {
  if (!view || view.ended) return view;
  const def = DIALOG_MAP[view.dialogId];
  if (!def) return endedView(null, view.dialogId);
  const node = def.nodes[view.nodeId];
  if (!node) return endedView(def, def.id);
  const opts = node.options ?? [];
  const metFlag = `met.${def.npc}`;

  if (index === END_OPTION_INDEX) return endedView(def, def.id);

  const opt = Number.isInteger(index) ? opts[index] : undefined;
  if (!opt) return rerender(state, def, view, metFlag);
  const st = optionState(evalState(state, view, metFlag), def, view.nodeId, opt, index);
  if (!st.visible || !st.enabled) {
    if (st.visible && st.reason) svc.notify(st.reason);
    return rerender(state, def, view, metFlag);
  }

  if (opt.once) {
    const k = onceKey(def.id, view.nodeId, index);
    if (!state.dialog.chosen.includes(k)) state.dialog.chosen.push(k);
  }
  const effects = opt.effects ?? [];
  if (effects.length) applyEffects(state, effects, svc, def.npc);
  if (effects.some(endsDialog)) return endedView(def, def.id);
  const target = opt.goto;
  if (!target || target === 'end' || !def.nodes[target]) return endedView(def, def.id);
  return enterNode(state, def, target, svc);
}

/**
 * Führt Effekte der Reihe nach aus. takeGold/takeItem/service nur, wenn möglich (sonst Hinweis).
 * resolveGroup verbucht die Gruppe (EP) und führt deren onResolve-Effekte aus. Danach updateQuests;
 * alle Quest-Ereignisse gehen gesammelt an svc.questEvents.
 */
export function applyEffects(state: GameState, effects: Effect[], svc: DialogServices, npcId = ''): void {
  const events: QuestEvent[] = [];
  runEffects(state, effects, svc, npcId, events, 0);
  events.push(...updateQuests(state));
  if (events.length) svc.questEvents(events);
}

function runEffects(state: GameState, effects: Effect[], svc: DialogServices, npcId: string, events: QuestEvent[], depth: number): void {
  const xp = (amount: number, reason: string) => {
    const g = grantXp(state, amount, reason);
    if (g.gained > 0) svc.xpGained?.(g.gained, reason);
    if (g.becameReady) svc.levelUpReady?.();
  };
  const group = (encounter: string, how: ResolveHow, amount?: number) => {
    const r = resolveGroup(state, encounter, how, amount);
    if (!r.ok) return;
    svc.groupResolved?.(encounter, how);
    for (const other of r.alsoResolved) svc.groupResolved?.(other, how);
    if (r.xp && r.xp.gained > 0) svc.xpGained?.(r.xp.gained, r.xp.reason);
    if (r.xp?.becameReady) svc.levelUpReady?.();
    if (r.effects.length && depth < 8) runEffects(state, r.effects, svc, npcId, events, depth + 1);
  };
  for (const e of effects ?? []) {
    switch (e.type) {
      case 'setFlag':
        setFlag(state, e.flag, e.value ?? true);
        break;
      case 'clearFlag':
        clearFlag(state, e.flag);
        break;
      case 'startQuest':
        events.push(...startQuest(state, e.quest));
        break;
      case 'setStage':
        events.push(...setQuestStage(state, e.quest, e.stage));
        break;
      case 'completeQuest': {
        const evs = completeQuest(state, e.quest, e.ending ?? 'default');
        events.push(...evs);
        for (const ev of evs) {
          if (ev.type !== 'completed' && ev.type !== 'failed') continue;
          for (const it of ev.reward?.items ?? []) if (ITEM_MAP[it.id] && isValidQty(it.qty)) svc.itemsGained(it.id, it.qty);
          if (ev.xp) svc.xpGained?.(ev.xp, `Quest: ${ev.title}`);
          if (ev.levelUpReady) svc.levelUpReady?.();
        }
        break;
      }
      case 'giveItem': {
        const qty = e.qty ?? 1;
        if (!ITEM_MAP[e.item] || !isValidQty(qty)) break;
        addItem(state.inventory, e.item, qty, capacityOf(state), { force: true });
        svc.itemsGained(e.item, qty);
        break;
      }
      case 'takeItem': {
        const qty = e.qty ?? 1;
        const def = ITEM_MAP[e.item];
        if (!def || !isValidQty(qty)) break;
        if (ownedCount(state.inventory, e.item) < qty) {
          svc.notify(`Dir fehlt: ${def.name}.`);
          break;
        }
        const fromBag = Math.min(qty, countItem(state.inventory, e.item));
        if (fromBag > 0) removeItem(state.inventory, e.item, fromBag);
        let rest = qty - fromBag;
        for (const slot of Object.keys(state.inventory.equipment) as (keyof typeof state.inventory.equipment)[]) {
          if (rest <= 0) break;
          if (state.inventory.equipment[slot] === e.item) {
            delete state.inventory.equipment[slot];
            rest--;
          }
        }
        svc.notify(`Abgegeben: ${qty > 1 ? `${qty}× ` : ''}${def.name}.`);
        break;
      }
      case 'giveGold': {
        const n = Math.floor(e.amount);
        if (!(n > 0)) break;
        state.inventory.gold += n;
        svc.notify(`Du erhältst ${n} Gold.`);
        svc.sound('coin');
        break;
      }
      case 'takeGold': {
        const n = Math.floor(e.amount);
        if (!(n > 0)) break;
        if (state.inventory.gold < n) {
          svc.notify('Nicht genug Gold.');
          break;
        }
        state.inventory.gold -= n;
        svc.notify(`Du bezahlst ${n} Gold.`);
        svc.sound('coin');
        break;
      }
      case 'openTrade':
        svc.openTrade(e.merchant);
        break;
      case 'service': {
        const cost = Math.max(0, Math.floor(e.cost || 0));
        if (state.inventory.gold < cost) {
          svc.notify('Nicht genug Gold.');
          break;
        }
        state.inventory.gold -= cost;
        if (cost > 0) svc.sound('coin');
        svc.service(e.service, cost);
        break;
      }
      case 'notify':
        svc.notify(formatText(state, e.text, npcId));
        break;
      case 'sound':
        svc.sound(e.id);
        break;
      case 'setCurse':
        state.player.cursed = !!e.value;
        break;
      // ── Heldensystem ──
      case 'giveXp': {
        const n = Math.floor(e.amount);
        if (n > 0) xp(n, e.reason ?? 'Erfahrung');
        break;
      }
      case 'heal': {
        const max = maxHpOf(state);
        const before = Math.max(0, state.player.hp);
        const amount = e.amount === 'full' ? max : Math.max(0, Math.floor(Number(e.amount) || 0));
        state.player.hp = Math.min(max, before + amount);
        if (state.player.hp > before) {
          svc.notify(`+${Math.round(state.player.hp - before)} Leben.`);
          svc.sound('heal');
        }
        break;
      }
      case 'damage': {
        const amount = Math.max(0, Math.floor(Number(e.amount) || 0));
        state.player.hp = Math.max(0, state.player.hp - amount);
        const text = e.text ? formatText(state, e.text, npcId) : `Du verlierst ${amount} Leben.`;
        if (svc.damaged) svc.damaged(amount, text);
        else svc.notify(text);
        break;
      }
      case 'resolveGroup':
        group(e.encounter, e.how, e.xp);
        break;
      case 'alertEncounter':
        svc.alertEncounter?.(e.encounter);
        break;
      default:
        break;
    }
  }
}

/**
 * Hilfsfunktion für das Spiel (z. B. aus DialogServices.service aufrufen): führt die Leistung aus,
 * ohne Gold abzuziehen. rest: Schlaf bis CONFIG.time.wakeMinute, volle Leben und Ausdauer,
 * `tavern.room_rented` wird gelöscht; heal: volle Leben; cure: Fluch aufheben.
 */
export function performService(state: GameState, kind: ServiceKind): { daysPassed: number } {
  switch (kind) {
    case 'rest': {
      const r = sleepUntil(state, CONFIG.time.wakeMinute);
      const s2 = computeStats(state);
      state.player.hp = s2.maxHp;
      state.player.stamina = s2.maxStamina;
      clearFlag(state, 'tavern.room_rented');
      return r;
    }
    case 'heal':
      state.player.hp = maxHpOf(state);
      return { daysPassed: 0 };
    case 'cure':
      state.player.cursed = false;
      return { daysPassed: 0 };
    default:
      return { daysPassed: 0 };
  }
}
