/**
 * Handel: eine Liste (Kaufen oder Verkaufen), daneben der gewählte Gegenstand mit Menge und Preis.
 */
import { ITEM_MAP } from '../data/items';
import { spaceFor } from '../systems/inventory';
import type { ActionResult } from '../systems/state';
import type { TradeOfferUI, TradeSellableUI } from './api';
import type { Layer, UICtx } from './ctx';
import { button, esc, fmtNum, goldHtml, h, itemTipHtml, setRichTip, statLines } from './dom';
import { iconSvg } from './icons';
import { itemDetail } from './inventory';
import { QtySelector, createWindow, tabs } from './modal';

type Side = 'buy' | 'sell';

export function createTrade(ctx: UICtx, merchantId: string): Layer {
  const api = ctx.api;
  let side: Side = 'buy';
  let sel: { side: Side; item: string } | null = null;
  let busy = false;
  let offers: TradeOfferUI[] = [];
  let sellables: TradeSellableUI[] = [];
  let merchant = { name: 'Händler', npcName: '', gold: 0, modifiers: [] as string[] };

  const win = createWindow({ title: 'Handel', cls: 'trade', onClose: () => layer.requestClose() });
  const goldBox = h('div', { class: 'trd__golds' });
  win.headExtra.appendChild(goldBox);
  const tabsHost = h('div', { class: 'trd__tabs' });
  const list = h('div', { class: 'trd__list lst', role: 'listbox' });
  const capInfo = h('div', { class: 'inv__cap' });
  const center = h('div', { class: 'trd__center' });
  win.body.append(h('div', { class: 'trd' }, h('div', { class: 'trd__side' }, tabsHost, list), center));
  win.foot.prepend(capInfo);

  const qty = new QtySelector(1, 1);
  const totalEl = h('div', { class: 'trd__total' });
  const reasonEl = h('div', { class: 'trd__reason' });
  const actionBtn = button('Kaufen', () => doAction(), { variant: 'primary', cls: 'trd__action' });
  qty.onChange = () => updateTotals();

  function load(): void {
    try {
      merchant = api.merchantInfo(merchantId);
      offers = api.merchantOffers(merchantId);
      sellables = api.sellableItems(merchantId);
    } catch (err) {
      win.status.show(`Handel nicht möglich: ${String((err as Error)?.message ?? err)}`, 'bad');
      offers = [];
      sellables = [];
    }
  }

  function playerGold(): number {
    return api.getState()?.inventory.gold ?? 0;
  }

  function space(itemId: string): number {
    const st = api.getState();
    const cap = api.getCapacity();
    if (!st || !cap) return 0;
    return spaceFor(st.inventory, itemId, cap.capacity);
  }

  function row(item: string, sub: string, price: number, reason?: string): HTMLButtonElement {
    const def = ITEM_MAP[item];
    const active = sel?.item === item;
    const b = h('button', { class: `trd__row lst__row${active ? ' is-active' : ''}${reason ? ' is-disabled' : ''}`, type: 'button', role: 'option', 'aria-selected': active ? 'true' : 'false', 'data-item': item, 'data-side': side });
    b.innerHTML = `<span class="lst__icon">${def ? iconSvg(def.icon, 36) : ''}</span><span class="lst__main"><span class="trd__rname lst__name">${esc(def?.name ?? item)}</span><span class="lst__sub">${esc(reason ?? sub)}</span></span><span class="lst__value">${price > 0 ? goldHtml(price, 17) : ''}</span>`;
    setRichTip(b, () => itemTipHtml(item, { note: reason, noteBad: !!reason }));
    b.addEventListener('click', () => pick(item));
    return b;
  }

  function pick(item: string | undefined): void {
    if (!item || (sel?.side === side && sel.item === item)) return;
    sel = { side, item };
    qty.set(1, false);
    ctx.sound('ui_click');
    renderList();
    renderCenter();
    list.querySelector('.is-active')?.scrollIntoView({ block: 'nearest' });
  }

  const itemsOf = (s: Side): string[] => (s === 'buy' ? offers.map((o) => o.item) : sellables.map((x) => x.item));

  function setSide(s: Side): void {
    if (s === side) return;
    side = s;
    sel = null;
    list.scrollTop = 0;
    qty.set(1, false);
    ctx.sound('ui_click');
    render();
  }

  function renderHeader(): void {
    win.setTitle(merchant.name, [merchant.npcName, ...merchant.modifiers].filter(Boolean).join(', ') || undefined);
    goldBox.innerHTML = `<span data-tip="Mehr kann der Händler dir nicht bezahlen">Händler ${goldHtml(merchant.gold, 19)}</span><span class="trd__mine">Du ${goldHtml(playerGold(), 19)}</span>`;
    tabsHost.replaceChildren(
      tabs<Side>(
        [
          { id: 'buy', label: 'Kaufen' },
          { id: 'sell', label: 'Verkaufen' },
        ],
        side,
        setSide,
      ),
    );
  }

  function renderList(): void {
    const scroll = list.scrollTop;
    list.replaceChildren();
    if (side === 'buy') {
      const gold = playerGold();
      if (!offers.length) list.appendChild(h('p', { class: 'ui-empty', text: 'Der Händler hat derzeit nichts zu verkaufen.' }));
      for (const o of offers) list.appendChild(row(o.item, `${o.qty} vorrätig`, o.price, o.price > gold ? 'Zu teuer' : undefined));
    } else {
      if (!sellables.length) list.appendChild(h('p', { class: 'ui-empty', text: 'Dein Rucksack ist leer.' }));
      for (const s of sellables) list.appendChild(row(s.item, `${s.qty} im Rucksack`, s.price, s.allowed ? undefined : s.reason ?? 'Nicht verkäuflich'));
    }
    list.scrollTop = scroll;
    const cap = api.getCapacity();
    capInfo.textContent = cap ? `Rucksack: ${cap.used} von ${cap.capacity} Plätzen belegt` : '';
    capInfo.classList.toggle('is-over', !!cap && cap.used >= cap.capacity);
  }

  /** Höchstmenge und Sperrgrund für die aktuelle Auswahl */
  function evaluate(): { max: number; reason: string | null; price: number; have: number } {
    if (!sel) return { max: 1, reason: null, price: 0, have: 0 };
    const def = ITEM_MAP[sel.item];
    const name = def?.name ?? sel.item;
    if (sel.side === 'buy') {
      const o = offers.find((x) => x.item === sel!.item);
      if (!o || o.qty < 1) return { max: 1, reason: 'Kein Bestand mehr – der Händler hat davon nichts mehr vorrätig.', price: o?.price ?? 0, have: 0 };
      const gold = playerGold();
      const sp = space(o.item);
      const byGold = Math.floor(gold / Math.max(1, o.price));
      const max = Math.max(1, Math.min(o.qty, byGold, sp === Infinity ? o.qty : sp));
      const n = Math.min(qty.value, max);
      let reason: string | null = null;
      if (byGold < 1 || o.price * n > gold) reason = `Zu wenig Gold – du brauchst ${fmtNum(o.price * n)}, hast aber nur ${fmtNum(gold)}.`;
      else if (sp < 1) reason = 'Rucksack voll – es ist kein Platz mehr frei.';
      else if (sp < n) reason = `Im Rucksack ist nur noch Platz für ${sp}× ${name}.`;
      return { max, reason, price: o.price, have: o.qty };
    }
    const s = sellables.find((x) => x.item === sel!.item);
    if (!s) return { max: 1, reason: 'Diesen Gegenstand hast du nicht mehr.', price: 0, have: 0 };
    if (!s.allowed) return { max: Math.max(1, s.qty), reason: s.reason ?? 'Das nimmt der Händler nicht.', price: s.price, have: s.qty };
    const byGold = Math.floor(merchant.gold / Math.max(1, s.price));
    const max = Math.max(1, Math.min(s.qty, byGold));
    const n = Math.min(qty.value, max);
    let reason: string | null = null;
    if (s.price <= 0) reason = 'Das ist dem Händler kein Gold wert.';
    else if (s.price * n > merchant.gold) reason = `Der Händler hat nicht genug Gold (${fmtNum(merchant.gold)}).`;
    return { max, reason, price: s.price, have: s.qty };
  }

  function updateTotals(): void {
    if (!sel) return;
    const ev = evaluate();
    // Nimmt der Händler den Gegenstand gar nicht, sind Menge und Erlös ohne Belang: Dann stehen nur Grund und Knopf da
    const offered = sel.side === 'sell' ? sellables.find((x) => x.item === sel!.item) : null;
    center.classList.toggle('is-refused', !!offered && (!offered.allowed || offered.price <= 0));
    qty.setMax(ev.max);
    const n = qty.value;
    const total = ev.price * n;
    const after = playerGold() + (sel.side === 'buy' ? -total : total);
    totalEl.innerHTML = `<span class="trd__totval">${goldHtml(total, 24)}</span>`;
    totalEl.appendChild(h('span', { class: `trd__after${after < 0 ? ' is-bad' : ''}`, text: `Danach hast du ${fmtNum(after)} Gold` }));
    const reason = ev.reason;
    actionBtn.disabled = busy || !!reason;
    (actionBtn.querySelector('.ui-btn__label') as HTMLElement).textContent = sel.side === 'buy' ? (n > 1 ? `${n} Stück kaufen` : 'Kaufen') : n > 1 ? `${n} Stück verkaufen` : 'Verkaufen';
    actionBtn.dataset.tip = reason ?? '';
    if (!reason) delete actionBtn.dataset.tip;
    reasonEl.textContent = reason ?? '';
    reasonEl.style.display = reason ? '' : 'none';
    qty.setDisabled(busy || ev.max <= 1 && !!reason);
  }

  function renderCenter(): void {
    center.replaceChildren();
    if (!sel) {
      center.appendChild(h('p', { class: 'ui-empty', text: side === 'buy' ? 'Wähle eine Ware.' : 'Wähle etwas aus deinem Rucksack.' }));
      return;
    }
    const def = ITEM_MAP[sel.item];
    if (!def) return;
    // Begründung vor dem Knopf: In niedrigen Fenstern bleibt so der Grund im Bild, nicht der gesperrte Knopf
    center.append(h('div', { class: 'itm__info' }, itemDetail(sel.item, statLines(def))), h('div', { class: 'trd__deal' }, h('div', { class: 'trd__qtyrow' }, qty.el, totalEl), reasonEl, actionBtn));
    updateTotals();
  }

  function doAction(): void {
    if (!sel || busy) return;
    const ev = evaluate();
    if (ev.reason) {
      ctx.sound('ui_error');
      win.status.show(ev.reason, 'bad');
      load();
      render();
      return;
    }
    busy = true;
    actionBtn.disabled = true;
    const item = sel.item;
    const n = qty.value;
    let r: ActionResult;
    try {
      r = side === 'buy' ? api.buy(merchantId, item, n) : api.sell(merchantId, item, n);
    } catch (err) {
      r = { ok: false, reason: `Handel fehlgeschlagen: ${String((err as Error)?.message ?? err)}` };
    }
    if (r.ok) {
      ctx.sound('coin');
      win.status.show(r.message ?? (side === 'buy' ? 'Gekauft.' : 'Verkauft.'), 'ok');
    } else {
      ctx.sound('ui_error');
      win.status.show(r.reason, 'bad');
    }
    load();
    if (sel) {
      const still = sel.side === 'buy' ? offers.some((o) => o.item === sel!.item) : sellables.some((s) => s.item === sel!.item);
      if (!still) sel = null;
    }
    qty.set(1, false);
    busy = false;
    render();
  }

  function render(): void {
    // Immer etwas auswählen, damit rechts nie ein leeres Feld steht
    if (!sel) {
      const first = itemsOf(side)[0];
      if (first) sel = { side, item: first };
    }
    renderHeader();
    renderList();
    renderCenter();
  }

  const layer: Layer = {
    kind: 'trade',
    id: 'trade',
    el: win.el,
    refresh: () => {
      load();
      render();
    },
    onKey: (e) => {
      // Pfeiltasten bzw. Steuerkreuz: auf/ab in der Liste, links/rechts zwischen Kaufen und Verkaufen
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        const ids = itemsOf(side);
        const i = Math.max(0, ids.indexOf(sel?.item ?? ''));
        pick(ids[Math.min(ids.length - 1, Math.max(0, i + (e.key === 'ArrowDown' ? 1 : -1)))]);
        return true;
      }
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        setSide(e.key === 'ArrowRight' ? 'sell' : 'buy');
        return true;
      }
      if (e.key === 'Enter' && sel && !actionBtn.disabled) {
        doAction();
        return true;
      }
      return false;
    },
    requestClose: () => {
      ctx.removeLayer(layer);
      try {
        api.closeTrade();
      } catch (err) {
        console.warn(err);
      }
    },
    dispose: () => win.status.dispose(),
  };
  load();
  render();
  return layer;
}
