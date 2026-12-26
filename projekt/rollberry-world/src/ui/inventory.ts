/**
 * Inventar (I): links die Figur mit ihren Ausrüstungsplätzen, in der Mitte der Rucksack, rechts der gewählte Gegenstand.
 */
import { CATEGORY_LABELS, ITEM_MAP, SLOT_LABELS } from '../data/items';
import { EQUIP_SLOTS, type EquipSlot, type IconShape, type ItemCategory } from '../data/types';
import type { ActionResult } from '../systems/state';
import type { Layer, UICtx } from './ctx';
import { button, categoryLine, esc, fmtNum, goldHtml, h, itemTipHtml, setRichTip, setTip, statLines } from './dom';
import { protectionPercent } from './glossary';
import { iconSvg } from './icons';
import { createWindow, tabs } from './modal';

type Filter = 'all' | ItemCategory;

export const CAPACITY_RULE = 'Jeder Stapel belegt einen Platz. Ausgerüstete Gegenstände und Questgegenstände belegen keinen Platz.';

const SLOT_GLYPH: Record<EquipSlot, IconShape> = {
  head: 'helmet',
  body: 'tunic',
  legs: 'trousers',
  feet: 'boots',
  cloak: 'cloak',
  mainHand: 'sword',
  offHand: 'shield_round',
  amulet: 'amulet',
};

/** Standbild der Spielfigur; ohne Aufnahme (Prüfstand) bleibt das Feld leer */
export function heroFigure(portrait: HTMLCanvasElement | null, cls = ''): HTMLElement {
  const fig = h('div', { class: `hero-figure ${cls}` });
  if (portrait) {
    portrait.className = 'hero-figure__img';
    fig.appendChild(portrait);
  }
  return fig;
}

/** Plätze links und rechts der Figur */
const SLOTS_LEFT: EquipSlot[] = ['head', 'amulet', 'body', 'mainHand'];

/** Spalten des Rucksackrasters (für die Auswahl mit Pfeiltasten und Steuerkreuz) */
export const INV_COLUMNS = 8;

/** Schritt in einer Rasterliste je Pfeiltaste: links/rechts ±1, auf/ab ± Spaltenzahl; sonst 0 */
export function gridStep(key: string, columns: number): number {
  return key === 'ArrowRight' ? 1 : key === 'ArrowLeft' ? -1 : key === 'ArrowDown' ? columns : key === 'ArrowUp' ? -columns : 0;
}

/** Kopf eines Gegenstands: Symbol, Name, Art, Beschreibung, Wirkung (Inventar und Handel) */
export function itemDetail(id: string, stats: string[]): HTMLElement[] {
  const def = ITEM_MAP[id];
  if (!def) return [];
  return [
    h('div', { class: 'itm__icon', html: iconSvg(def.icon, 84) }),
    h('div', {}, h('h3', { class: 'itm__name', text: def.name }), h('div', { class: 'itm__cat', text: categoryLine(def) })),
    h('p', { class: 'itm__desc', text: def.description }),
    ...(stats.length ? [h('ul', { class: 'itm__stats' }, stats.map((s) => h('li', { text: s })))] : []),
  ];
}

export function createInventory(ctx: UICtx): Layer {
  const api = ctx.api;
  let filter: Filter = 'all';
  let selected: string | null = null;
  let busy = false;

  const win = createWindow({ title: 'Inventar', cls: 'inventory', onClose: () => layer.requestClose(), nav: { ctx, active: 'inventory' } });

  const colL = h('div', { class: 'inv__slots' });
  const colR = h('div', { class: 'inv__slots' });
  const doll = h('div', { class: 'inv__doll' }, colL, heroFigure(api.heroPortrait()), colR);
  const statsEl = h('dl', { class: 'facts' });
  const left = h('div', { class: 'inv__left' }, doll, statsEl);

  const tabsHost = h('div', { class: 'inv__tabs' });
  const capEl = h('div', { class: 'inv__cap', tip: CAPACITY_RULE });
  const grid = h('div', { class: 'inv__grid', role: 'listbox', 'aria-label': 'Rucksack' });
  const questSec = h('div', { class: 'inv__quest' });
  const scroller = h('div', { class: 'inv__scroll' }, grid, questSec);
  const mid = h('div', { class: 'inv__mid' }, tabsHost, scroller, capEl);

  const detail = h('div', { class: 'inv__detail' });
  win.body.appendChild(h('div', { class: 'inv' }, left, mid, detail));

  const slotEls = new Map<EquipSlot, HTMLButtonElement>();
  for (const slot of EQUIP_SLOTS) {
    const b = h('button', { class: 'slot', type: 'button', 'aria-label': SLOT_LABELS[slot] });
    b.addEventListener('click', () => {
      const st = api.getState();
      if (!st?.inventory.equipment[slot] || busy) return;
      act(() => api.unequip(slot), 'equip');
    });
    b.addEventListener('dblclick', (e) => e.preventDefault());
    slotEls.set(slot, b);
    (SLOTS_LEFT.includes(slot) ? colL : colR).appendChild(b);
  }

  function act(fn: () => ActionResult, okSound: 'equip' | 'drink' | 'eat' | 'ui_click' = 'ui_click'): void {
    if (busy) return;
    busy = true;
    let r: ActionResult;
    try {
      r = fn();
    } catch (err) {
      r = { ok: false, reason: `Aktion fehlgeschlagen: ${String((err as Error)?.message ?? err)}` };
    }
    if (r.ok) {
      ctx.sound(okSound);
      if (r.message) win.status.show(r.message, 'ok');
    } else {
      ctx.sound('ui_error');
      win.status.show(r.reason, 'bad');
    }
    render();
    busy = false;
  }

  function useSound(id: string): 'drink' | 'eat' {
    const shape = ITEM_MAP[id]?.icon.shape ?? '';
    return /^(potion|vial|holy_water|mug|teacup|bottle)/.test(shape) ? 'drink' : 'eat';
  }

  function primaryAction(id: string): void {
    const def = ITEM_MAP[id];
    if (!def) return;
    if (def.category === 'equipment' && def.slot) act(() => api.equip(id), 'equip');
    else if (def.use) act(() => api.useItem(id), useSound(id));
  }

  async function drop(id: string): Promise<void> {
    const def = ITEM_MAP[id];
    const st = api.getState();
    if (!def || !st || busy) return;
    const chk = api.canDropOrSell(id);
    if (!chk.ok) {
      ctx.sound('ui_error');
      win.status.show(chk.reason, 'bad');
      return;
    }
    const have = st.inventory.stacks.reduce((n, s) => n + (s.id === id ? s.qty : 0), 0);
    let qty: number | null = 1;
    if (have > 1) {
      qty = await ctx.askQuantity({ title: 'Ablegen', text: 'Abgelegte Gegenstände bleiben an dieser Stelle liegen und können wieder aufgehoben werden.', max: have, initial: have, confirmLabel: 'Ablegen', itemId: id });
    } else {
      const i = await ctx.confirm('Ablegen', `${def.name} wirklich ablegen? Der Gegenstand bleibt an dieser Stelle liegen und kann wieder aufgehoben werden.`, ['Ablegen', 'Abbrechen']);
      qty = i === 0 ? 1 : null;
    }
    if (!qty || !ctx.hasLayer(layer)) return;
    const n = qty;
    act(() => api.dropItem(id, n), 'ui_click');
  }

  function renderStats(): void {
    const s = api.getStats();
    const st = api.getState();
    statsEl.replaceChildren();
    if (!s || !st) return;
    let sheet = null;
    try {
      sheet = api.heroSheet();
    } catch {
      sheet = null;
    }
    const cursed = st.player.cursed;
    const cap = api.getCapacity();
    const over = !!cap && cap.used > cap.capacity;
    const prot = sheet?.protection ?? s.protection;
    const tempo = Math.round(s.speedMul * (over ? 0.75 : 1) * 100);
    // Leben, Ausdauer und Schutz immer; alles andere nur, wenn es vom Üblichen abweicht
    const rows: [string, string, string, boolean?][] = [
      ['Leben', `${Math.round(st.player.hp)} von ${sheet?.maxHp ?? s.maxHp}`, 'Berührungen von Kreaturen und Fallen kosten Leben.'],
      ['Ausdauer', `${Math.round(st.player.stamina)} von ${s.maxStamina}`, 'Rennen und Springen kosten Ausdauer.'],
      ['Schutz', String(prot), prot > 0 ? `Berührungen von Kreaturen kosten dich ${protectionPercent(prot)} % weniger Leben.` : 'Rüstung, Schild oder Helm würden dich schützen.'],
    ];
    if (tempo !== 100) rows.push(['Tempo', `${tempo} %`, over ? 'Überladen: nur 75 % Tempo.' : 'Gehgeschwindigkeit im Vergleich zu einem Menschen ohne Ausrüstung.', over]);
    if (s.light > 0) rows.push(['Licht', `${s.light} m`, 'Leuchtweite einer Laterne oder Fackel in der Nebenhand.']);
    if (cursed) rows.push(['Ausdauer je Sekunde', fmtNum(s.staminaRegen / 2), 'Durch den Fluch halbiert.', true]);
    for (const [label, value, tip, warn] of rows) statsEl.appendChild(h('div', { class: `facts__row${warn ? ' is-warn' : ''}`, tip }, h('dt', { text: label }), h('dd', { text: value })));
  }

  function renderSlots(): void {
    const st = api.getState();
    for (const slot of EQUIP_SLOTS) {
      const b = slotEls.get(slot)!;
      const id = st?.inventory.equipment[slot];
      const def = id ? ITEM_MAP[id] : undefined;
      b.classList.toggle('is-empty', !def);
      if (def && id) {
        b.innerHTML = iconSvg(def.icon, 44);
        setRichTip(b, () => itemTipHtml(id, { note: 'Klicken zum Ablegen in den Rucksack' }));
      } else {
        b.innerHTML = `<span class="slot__ghost">${iconSvg({ shape: SLOT_GLYPH[slot], color: '#8a94a2' }, 38)}</span>`;
        setRichTip(b, () => `<div class="tip-simple"><b>${esc(SLOT_LABELS[slot])}</b><br><span class="muted">Nichts ausgerüstet</span></div>`);
      }
    }
  }

  /** Vom selben Gegenstand kann es mehrere Stapel geben: hervorgehoben ist immer nur einer */
  let marked = false;

  function cell(id: string, qty: number, idx: number): HTMLButtonElement {
    const def = ITEM_MAP[id];
    const mark = selected === id && !marked;
    if (mark) marked = true;
    const b = h('button', { class: `slot slot--item${mark ? ' is-selected' : ''}`, type: 'button', role: 'option', 'data-item': id, 'data-idx': String(idx) });
    b.innerHTML = iconSvg(def?.icon ?? { shape: 'scroll', color: '#888' }, 44);
    if (qty > 1) b.appendChild(h('span', { class: 'slot__qty', text: String(qty) }));
    setRichTip(b, () => itemTipHtml(id, { qty, note: def?.category === 'equipment' ? 'Doppelklick: ausrüsten' : def?.use ? 'Doppelklick: benutzen' : undefined }));
    b.addEventListener('click', () => {
      if (b.classList.contains('is-selected')) return;
      for (const el of Array.from(scroller.querySelectorAll('.slot.is-selected'))) el.classList.remove('is-selected');
      b.classList.add('is-selected');
      ctx.sound('ui_click');
      if (selected !== id) {
        selected = id;
        renderDetail();
      }
    });
    b.addEventListener('dblclick', () => {
      selected = id;
      primaryAction(id);
    });
    return b;
  }

  function renderGrid(): void {
    const st = api.getState();
    const cap = api.getCapacity();
    marked = false;
    grid.replaceChildren();
    questSec.replaceChildren();
    if (!st) {
      grid.appendChild(h('p', { class: 'ui-empty', text: 'Kein Spiel geladen.' }));
      return;
    }
    const stacks = st.inventory.stacks;
    tabsHost.replaceChildren(
      tabs<Filter>(
        [
          { id: 'all', label: 'Alle' },
          { id: 'equipment', label: CATEGORY_LABELS.equipment },
          { id: 'consumable', label: CATEGORY_LABELS.consumable },
          { id: 'material', label: CATEGORY_LABELS.material },
          { id: 'quest', label: 'Aufträge' },
        ],
        filter,
        (f) => {
          filter = f;
          ctx.sound('ui_click');
          renderGrid();
        },
      ),
    );

    if (cap) {
      const over = cap.used > cap.capacity;
      capEl.className = `inv__cap${over ? ' is-over' : ''}`;
      capEl.textContent = `${cap.used} von ${cap.capacity} Plätzen belegt${over ? ', du bist überladen und kommst nur langsam voran' : ''}`;
    }

    const showBag = filter !== 'quest';
    const showQuest = filter === 'all' || filter === 'quest';
    if (showBag) {
      let n = 0;
      stacks.forEach((s, i) => {
        const def = ITEM_MAP[s.id];
        if (!def || def.category === 'quest') return;
        if (filter !== 'all' && def.category !== filter) return;
        grid.appendChild(cell(s.id, s.qty, i));
        n++;
      });
      if (filter === 'all' && cap) {
        const free = Math.max(0, cap.capacity - n);
        for (let i = 0; i < free; i++) grid.appendChild(h('div', { class: 'slot is-empty', 'aria-hidden': 'true' }));
      }
      if (n === 0 && filter !== 'all') grid.appendChild(h('p', { class: 'ui-empty', text: `Keine ${CATEGORY_LABELS[filter] ?? 'Gegenstände'} im Rucksack.` }));
      grid.style.display = '';
    } else grid.style.display = 'none';

    if (showQuest) {
      const qs = stacks.map((s, i) => ({ s, i })).filter(({ s }) => ITEM_MAP[s.id]?.category === 'quest');
      if (qs.length || filter === 'quest') {
        const qgrid = h('div', { class: 'inv__grid' });
        for (const { s, i } of qs) qgrid.appendChild(cell(s.id, s.qty, i));
        questSec.append(h('h4', { class: 'lst__head', text: 'Questgegenstände', tip: 'Questgegenstände belegen keinen Platz.' }), qs.length ? qgrid : h('p', { class: 'ui-empty', text: 'Du trägst derzeit keine Questgegenstände bei dir.' }));
      }
    }
  }

  function renderDetail(): void {
    const st = api.getState();
    detail.replaceChildren();
    if (selected && (!st || !st.inventory.stacks.some((s) => s.id === selected))) selected = null;
    if (!selected || !st) {
      detail.appendChild(h('p', { class: 'ui-empty', text: 'Wähle einen Gegenstand im Rucksack.' }));
      return;
    }
    const id = selected;
    const def = ITEM_MAP[id];
    if (!def) return;
    const qty = st.inventory.stacks.reduce((n, s) => n + (s.id === id ? s.qty : 0), 0);
    const stats = statLines(def);
    // Beschreibung rollt, die Knöpfe darunter bleiben auch in niedrigen Fenstern im Bild
    const info = h('div', { class: 'itm__info' }, itemDetail(id, stats));
    detail.appendChild(info);
    if (def.category === 'equipment' && def.slot) {
      const cur = st.inventory.equipment[def.slot];
      if (cur && ITEM_MAP[cur]) info.appendChild(h('p', { class: 'itm__note', text: `Ersetzt: ${ITEM_MAP[cur].name}` }));
    }
    const facts = h('dl', { class: 'facts' });
    if (qty > 1) facts.appendChild(h('div', { class: 'facts__row' }, h('dt', { text: 'Anzahl' }), h('dd', { text: String(qty) })));
    if (def.category !== 'quest') facts.appendChild(h('div', { class: 'facts__row' }, h('dt', { text: 'Wert' }), h('dd', { html: goldHtml(def.value, 17) })));
    if (facts.childElementCount) info.appendChild(facts);
    const actions = h('div', { class: 'itm__actions' });
    if (def.category === 'equipment' && def.slot) actions.appendChild(button('Ausrüsten', () => act(() => api.equip(id), 'equip'), { variant: 'primary' }));
    if (def.use) actions.appendChild(button('Benutzen', () => act(() => api.useItem(id), useSound(id)), { variant: 'primary' }));
    const chk = api.canDropOrSell(id);
    if (chk.ok) actions.appendChild(button('Ablegen', () => void drop(id), { tip: 'Gegenstand auf den Boden legen' }));
    if (actions.childElementCount) detail.appendChild(actions);
    if (!chk.ok) detail.appendChild(h('p', { class: 'itm__note', text: chk.reason }));
  }

  function render(): void {
    const st = api.getState();
    win.setGold(st?.inventory.gold ?? 0);
    const scroll = scroller.scrollTop;
    // Nie mit leerem Detailfeld öffnen: ohne Auswahl den ersten sichtbaren Gegenstand zeigen (OBERFLÄCHE 1)
    if (st && (!selected || !st.inventory.stacks.some((s) => s.id === selected))) {
      const first = st.inventory.stacks.find((s) => {
        const d = ITEM_MAP[s.id];
        return !!d && d.category !== 'quest' && (filter === 'all' || d.category === filter);
      });
      selected = first ? first.id : null;
    }
    renderSlots();
    renderStats();
    renderGrid();
    renderDetail();
    scroller.scrollTop = scroll;
  }

  const layer: Layer = {
    kind: 'panel',
    id: 'inventory',
    el: win.el,
    refresh: render,
    // Pfeiltasten bzw. Steuerkreuz wählen im Rucksack, Eingabe bzw. A benutzt oder legt an (Version 2.17)
    onKey: (e) => {
      const st = api.getState();
      if (!st) return false;
      const list = st.inventory.stacks
        .filter((s) => {
          const d = ITEM_MAP[s.id];
          return !!d && d.category !== 'quest' && (filter === 'all' || d.category === filter);
        })
        .map((s) => s.id);
      if (!list.length) return false;
      const step = gridStep(e.key, INV_COLUMNS);
      if (step) {
        const i = Math.max(0, list.indexOf(selected ?? ''));
        const j = Math.min(list.length - 1, Math.max(0, i + step));
        if (list[j] !== selected) {
          selected = list[j];
          ctx.sound('ui_click');
          render();
        }
        return true;
      }
      if (e.key === 'Enter' && selected && !busy) {
        primaryAction(selected);
        return true;
      }
      return false;
    },
    requestClose: () => ctx.removeLayer(layer),
    dispose: () => win.status.dispose(),
  };
  render();
  return layer;
}
