/**
 * Inventar (I): Ausrüstungsplätze, Werte, Rucksack mit Filtern, Questgegenstände, Detailbereich.
 */
import { CATEGORY_LABELS, ITEM_MAP, SLOT_LABELS } from '../data/items';
import { EQUIP_SLOTS, type EquipSlot, type IconShape, type ItemCategory } from '../data/types';
import type { ActionResult } from '../systems/state';
import type { Layer, UICtx } from './ctx';
import { button, categoryLine, esc, fmtNum, glyph, goldHtml, h, itemTipHtml, setRichTip, setTip, statLines } from './dom';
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

export function silhouetteSvg(): string {
  return `<svg class="inv__silhouette" viewBox="0 0 200 320" aria-hidden="true" preserveAspectRatio="xMidYMid meet">
    <defs><linearGradient id="silG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#c8a24a" stop-opacity=".12"/><stop offset="1" stop-color="#c8a24a" stop-opacity=".05"/></linearGradient></defs>
    <g fill="url(#silG)" stroke="#c8a24a" stroke-opacity=".18" stroke-width="1.5" stroke-linejoin="round">
      <ellipse cx="100" cy="38" rx="21" ry="25"/>
      <path d="M88 60 h24 l2 12 c22 3 34 12 38 30 l10 70 c1 8-10 10-12 2 l-12-58 -4 60 c-1 12 2 30 4 48 l6 80 c1 10-16 11-18 1 l-12-86 h-8 l-12 86 c-2 10-19 9-18-1 l6-80 c2-18 5-36 4-48 l-4-60 -12 58 c-2 8-13 6-12-2 l10-70 c4-18 16-27 38-30z"/>
    </g>
  </svg>`;
}

/**
 * Mittelfeld der Ausrüstungspuppe: das gerenderte Standbild der Spielfigur (Version 2.6); ohne Bild (Prüfstand,
 * noch keine Aufnahme) der alte Schattenriss.
 */
export function dollFigure(portrait: HTMLCanvasElement | null): HTMLElement {
  const fig = h('div', { class: 'inv__figure' });
  if (portrait) {
    portrait.classList.add('inv__portrait');
    fig.appendChild(portrait);
  } else fig.innerHTML = silhouetteSvg();
  return fig;
}

/** Spalten des Rucksackrasters (für die Auswahl mit Pfeiltasten und Steuerkreuz) */
export const INV_COLUMNS = 8;

/** Schritt in einer Rasterliste je Pfeiltaste: links/rechts ±1, auf/ab ± Spaltenzahl; sonst 0 */
export function gridStep(key: string, columns: number): number {
  return key === 'ArrowRight' ? 1 : key === 'ArrowLeft' ? -1 : key === 'ArrowDown' ? columns : key === 'ArrowUp' ? -columns : 0;
}

export function createInventory(ctx: UICtx): Layer {
  const api = ctx.api;
  let filter: Filter = 'all';
  let selected: string | null = null;
  let busy = false;

  const win = createWindow({ title: 'Inventar', cls: 'inventory', icon: 'bag', onClose: () => layer.requestClose() });
  const goldEl = h('div', { class: 'win-gold', tip: 'Dein Gold' });
  win.headExtra.appendChild(goldEl);

  const doll = h('div', { class: 'inv__doll' }, dollFigure(api.heroPortrait('body')));
  const statsEl = h('div', { class: 'inv__stats parch' });
  const left = h('div', { class: 'inv__left' }, h('h3', { class: 'ui-heading', text: 'Ausrüstung' }), doll, statsEl);

  const tabsHost = h('div', { class: 'inv__tabs' });
  const capEl = h('div', { class: 'inv__cap' });
  const grid = h('div', { class: 'inv__grid', role: 'listbox', 'aria-label': 'Rucksack' });
  const questSec = h('div', { class: 'inv__questsec' });
  const scroller = h('div', { class: 'inv__scroll' }, grid, questSec);
  const mid = h('div', { class: 'inv__mid' }, h('h3', { class: 'ui-heading', text: 'Rucksack' }), tabsHost, capEl, scroller);

  const detail = h('div', { class: 'inv__detail parch' });
  win.body.appendChild(h('div', { class: 'inv' }, left, mid, detail));

  const slotEls = new Map<EquipSlot, HTMLButtonElement>();
  for (const slot of EQUIP_SLOTS) {
    const b = h('button', { class: `inv__slot inv__slot--${slot}`, type: 'button', 'aria-label': SLOT_LABELS[slot] });
    b.addEventListener('click', () => {
      const st = api.getState();
      if (!st?.inventory.equipment[slot] || busy) return;
      act(() => api.unequip(slot), 'equip');
    });
    b.addEventListener('dblclick', (e) => e.preventDefault());
    slotEls.set(slot, b);
    doll.appendChild(h('div', { class: `inv__slotwrap inv__slotwrap--${slot}` }, b, h('span', { class: 'inv__slotlabel', text: SLOT_LABELS[slot] })));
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
    const rows: [string, string, string, string?][] = [
      ['heart', 'Leben', `${Math.round(st.player.hp)} / ${sheet?.maxHp ?? s.maxHp}`, 'Berührungen von Kreaturen und Fallen kosten Leben.'],
      ['shield', 'Schutz', String(prot), prot > 0 ? `Berührungen von Kreaturen kosten dich ${protectionPercent(prot)} % weniger Leben.` : 'Rüstung, Schild oder Helm würden dich schützen.'],
      ['bolt', 'Ausdauer', `${Math.round(st.player.stamina)} / ${s.maxStamina}`],
      ['boot', 'Tempo', `${Math.round(s.speedMul * (over ? 0.75 : 1) * 100)} %`, over ? 'Überladen: nur 75 % Tempo.' : 'Gehgeschwindigkeit im Vergleich zu einem Menschen ohne Ausrüstung.'],
      ['hourglass', 'Ausdauerregeneration', `${fmtNum(cursed ? s.staminaRegen / 2 : s.staminaRegen)} / Sek.`, cursed ? 'Durch den Fluch halbiert.' : 'So schnell erholt sich deine Ausdauer.'],
      ['lamp', 'Licht', s.light > 0 ? `${s.light} m` : '–', 'Leuchtweite einer Laterne oder Fackel in der Nebenhand.'],
    ];
    const table = h('div', { class: 'ui-stats' });
    for (const [icon, label, value, tip] of rows) {
      const warn = (label === 'Tempo' && over) || (label === 'Ausdauerregeneration' && cursed);
      table.appendChild(h('div', { class: `ui-stats__row${warn ? ' is-warn' : ''}`, tip }, h('span', { class: 'ui-stats__icon', html: glyph(icon, 15) }), h('span', { class: 'ui-stats__label', text: label }), h('span', { class: 'ui-stats__value', text: value })));
    }
    statsEl.appendChild(table);
  }

  function renderSlots(): void {
    const st = api.getState();
    for (const slot of EQUIP_SLOTS) {
      const b = slotEls.get(slot)!;
      const id = st?.inventory.equipment[slot];
      const def = id ? ITEM_MAP[id] : undefined;
      b.classList.toggle('is-empty', !def);
      if (def && id) {
        b.innerHTML = iconSvg(def.icon, 46);
        setRichTip(b, () => itemTipHtml(id, { note: 'Klicken zum Ablegen in den Rucksack' }));
      } else {
        b.innerHTML = `<span class="inv__slotghost">${iconSvg({ shape: SLOT_GLYPH[slot], color: '#6a5536' }, 40)}</span>`;
        setRichTip(b, () => `<div class="tip-simple"><b>${esc(SLOT_LABELS[slot])}</b><br><span class="muted">Nichts ausgerüstet</span></div>`);
      }
    }
  }

  function cell(id: string, qty: number, idx: number): HTMLButtonElement {
    const def = ITEM_MAP[id];
    const b = h('button', { class: `ui-slot ui-slot--${def?.category ?? 'material'}${selected === id ? ' is-selected' : ''}`, type: 'button', role: 'option', 'data-item': id, 'data-idx': String(idx) });
    b.innerHTML = iconSvg(def?.icon ?? { shape: 'scroll', color: '#888' }, 44);
    if (qty > 1) b.appendChild(h('span', { class: 'ui-slot__qty', text: String(qty) }));
    setRichTip(b, () => itemTipHtml(id, { qty, note: def?.category === 'equipment' ? 'Doppelklick: ausrüsten' : def?.use ? 'Doppelklick: benutzen' : undefined }));
    b.addEventListener('click', () => {
      if (selected !== id) {
        selected = id;
        ctx.sound('ui_click');
        for (const el of Array.from(scroller.querySelectorAll('.ui-slot.is-selected'))) el.classList.remove('is-selected');
        for (const el of Array.from(scroller.querySelectorAll('.ui-slot'))) if ((el as HTMLElement).dataset.item === id) el.classList.add('is-selected');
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
    grid.replaceChildren();
    questSec.replaceChildren();
    if (!st) {
      grid.appendChild(h('p', { class: 'ui-empty', text: 'Kein Spiel geladen.' }));
      return;
    }
    const stacks = st.inventory.stacks;
    const counts: Record<Filter, number> = { all: 0, equipment: 0, consumable: 0, material: 0, quest: 0 };
    for (const s of stacks) {
      const c = ITEM_MAP[s.id]?.category;
      if (!c) continue;
      counts[c]++;
      if (c !== 'quest') counts.all++;
    }
    tabsHost.replaceChildren(
      tabs<Filter>(
        [
          { id: 'all', label: 'Alle', count: counts.all + counts.quest },
          { id: 'equipment', label: CATEGORY_LABELS.equipment, count: counts.equipment },
          { id: 'consumable', label: CATEGORY_LABELS.consumable, count: counts.consumable },
          { id: 'material', label: CATEGORY_LABELS.material, count: counts.material },
          { id: 'quest', label: CATEGORY_LABELS.quest, count: counts.quest },
        ],
        filter,
        (f) => {
          filter = f;
          ctx.sound('ui_click');
          renderGrid();
        },
        'ui-tabs--small',
      ),
    );

    if (cap) {
      const pct = Math.min(100, (cap.used / Math.max(1, cap.capacity)) * 100);
      const over = cap.used > cap.capacity;
      capEl.className = `inv__cap${over ? ' is-over' : cap.used >= cap.capacity ? ' is-full' : ''}`;
      capEl.innerHTML = `<div class="inv__caprow"><span class="inv__caplabel">${glyph('bag', 14)}<span>Plätze belegt</span></span><span class="inv__capnum"><b>${cap.used}</b> / ${cap.capacity}</span><span class="inv__caphelp">${glyph('help', 15)}</span></div><div class="inv__capbar"><div style="width:${pct.toFixed(1)}%"></div></div><div class="inv__caprule">${esc(CAPACITY_RULE)}${over ? ' <b>Du bist überladen und kommst nur langsam voran.</b>' : ''}</div>`;
      setTip(capEl.querySelector('.inv__caphelp') as HTMLElement, CAPACITY_RULE);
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
        for (let i = 0; i < free; i++) grid.appendChild(h('div', { class: 'ui-slot is-empty', 'aria-hidden': 'true' }));
      }
      if (n === 0 && filter !== 'all') grid.appendChild(h('p', { class: 'ui-empty', text: `Keine ${CATEGORY_LABELS[filter] ?? 'Gegenstände'} im Rucksack.` }));
      grid.style.display = '';
    } else grid.style.display = 'none';

    if (showQuest) {
      const qs = stacks.map((s, i) => ({ s, i })).filter(({ s }) => ITEM_MAP[s.id]?.category === 'quest');
      const qgrid = h('div', { class: 'inv__grid inv__grid--quest' });
      for (const { s, i } of qs) qgrid.appendChild(cell(s.id, s.qty, i));
      if (!qs.length) qgrid.appendChild(h('p', { class: 'ui-empty', text: 'Du trägst derzeit keine Questgegenstände bei dir.' }));
      questSec.append(h('div', { class: 'inv__questhead', html: `${glyph('scroll', 14)}<span>Questgegenstände</span><span class="inv__questnote">belegen keinen Platz</span>` }), qgrid);
    }
  }

  function renderDetail(): void {
    const st = api.getState();
    detail.replaceChildren();
    if (selected && (!st || !st.inventory.stacks.some((s) => s.id === selected))) selected = null;
    if (!selected || !st) {
      detail.classList.add('is-empty');
      detail.appendChild(h('div', { class: 'inv__detail-empty', html: `${glyph('bag', 40)}<p>Wähle einen Gegenstand im Rucksack, um ihn genauer zu betrachten.</p><p class="muted">Klicke auf einen Ausrüstungsplatz, um den Gegenstand dort abzulegen.</p>` }));
      return;
    }
    detail.classList.remove('is-empty');
    const id = selected;
    const def = ITEM_MAP[id];
    if (!def) return;
    const qty = st.inventory.stacks.reduce((n, s) => n + (s.id === id ? s.qty : 0), 0);
    const stats = statLines(def);
    detail.append(
      h('div', { class: 'inv__dhead' }, h('div', { class: `inv__dicon ui-slot--${def.category}`, html: iconSvg(def.icon, 72) }), h('div', { class: 'inv__dtitle' }, h('div', { class: 'inv__dname', text: def.name }), h('div', { class: 'inv__dcat', text: categoryLine(def) }))),
      h('div', { class: 'ui-divider ui-divider--ink' }),
      h('p', { class: 'inv__ddesc', text: def.description }),
    );
    if (stats.length) detail.appendChild(h('ul', { class: 'inv__dstats' }, stats.map((s) => h('li', { text: s }))));
    if (def.category === 'equipment' && def.slot) {
      const cur = st.inventory.equipment[def.slot];
      detail.appendChild(h('div', { class: 'inv__dcompare', text: cur && ITEM_MAP[cur] ? `Ersetzt: ${ITEM_MAP[cur].name} (${SLOT_LABELS[def.slot]})` : `Platz „${SLOT_LABELS[def.slot]}“ ist frei.` }));
    }
    detail.appendChild(
      h(
        'div',
        { class: 'inv__dmeta' },
        h('span', { class: 'inv__dqty', html: `<span class="muted">Anzahl</span> <b>${qty}</b>` }),
        def.category === 'quest' ? h('span', { class: 'muted', text: 'Questgegenstand' }) : h('span', { class: 'inv__dval', html: `<span class="muted">Wert</span> ${goldHtml(def.value, 15)}` }),
      ),
    );
    const actions = h('div', { class: 'inv__dactions' });
    if (def.category === 'equipment' && def.slot) actions.appendChild(button('Ausrüsten', () => act(() => api.equip(id), 'equip'), { variant: 'primary' }));
    if (def.use) actions.appendChild(button('Benutzen', () => act(() => api.useItem(id), useSound(id)), { variant: 'primary' }));
    const chk = api.canDropOrSell(id);
    const dropBtn = button(h('span', { class: 'ui-btn__label', html: `${glyph('download', 15)}<span>Ablegen</span>` }), () => void drop(id), { disabled: !chk.ok, tip: chk.ok ? 'Gegenstand auf den Boden legen' : chk.reason });
    actions.appendChild(dropBtn);
    detail.appendChild(actions);
    if (!chk.ok) detail.appendChild(h('div', { class: 'inv__dreason', html: `${glyph('info', 14)}<span>${esc(chk.reason)}</span>` }));
  }

  function render(): void {
    const st = api.getState();
    win.setTitle('Inventar', st ? st.character.name : undefined);
    goldEl.innerHTML = goldHtml(st?.inventory.gold ?? 0, 20);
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
