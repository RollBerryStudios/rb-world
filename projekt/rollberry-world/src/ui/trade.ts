/**
 * Handelsfenster: Angebot des Händlers, eigener Rucksack, Detail mit Mengenwahl, Kaufen/Verkaufen.
 */
import { ITEM_MAP } from '../data/items';
import { spaceFor } from '../systems/inventory';
import type { ActionResult } from '../systems/state';
import type { TradeOfferUI, TradeSellableUI } from './api';
import type { Layer, UICtx } from './ctx';
import { button, categoryLine, esc, fmtNum, glyph, goldHtml, h, itemTipHtml, setRichTip, statLines } from './dom';
import { iconSvg } from './icons';
import { QtySelector, createWindow } from './modal';

type Side = 'buy' | 'sell';

export function createTrade(ctx: UICtx, merchantId: string): Layer {
  const api = ctx.api;
  let sel: { side: Side; item: string } | null = null;
  let busy = false;
  let offers: TradeOfferUI[] = [];
  let sellables: TradeSellableUI[] = [];
  let merchant = { name: 'Händler', npcName: '', gold: 0, modifiers: [] as string[] };

  const win = createWindow({ title: 'Handel', cls: 'trade', icon: 'scales', onClose: () => layer.requestClose() });
  const goldBox = h('div', { class: 'trd__golds' });
  win.headExtra.appendChild(goldBox);
  const mods = h('div', { class: 'trd__mods' });
  const offerList = h('div', { class: 'trd__list', role: 'listbox', 'aria-label': 'Angebot des Händlers' });
  const sellList = h('div', { class: 'trd__list', role: 'listbox', 'aria-label': 'Dein Rucksack' });
  const offerHead = h('h3', { class: 'ui-heading trd__colhead' });
  const sellHead = h('h3', { class: 'ui-heading trd__colhead', html: `${glyph('bag', 15)}<span>Dein Rucksack</span>` });
  const capInfo = h('div', { class: 'trd__cap' });
  const center = h('div', { class: 'trd__center parch' });
  win.body.append(
    mods,
    h(
      'div',
      { class: 'trd' },
      h('section', { class: 'trd__col trd__col--buy' }, offerHead, offerList),
      center,
      h('section', { class: 'trd__col trd__col--sell' }, sellHead, sellList, capInfo),
    ),
  );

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

  function row(side: Side, item: string, qtyText: string, price: number, disabled: boolean, reason?: string): HTMLButtonElement {
    const def = ITEM_MAP[item];
    const active = sel?.side === side && sel.item === item;
    const b = h('button', { class: `trd__row${active ? ' is-active' : ''}${disabled ? ' is-disabled' : ''}`, type: 'button', role: 'option', 'aria-selected': active ? 'true' : 'false', 'data-item': item, 'data-side': side });
    b.innerHTML = `<span class="trd__ricon ui-slot--${def?.category ?? 'material'}">${def ? iconSvg(def.icon, 34) : ''}</span><span class="trd__rtext"><span class="trd__rname">${esc(def?.name ?? item)}</span><span class="trd__rsub">${esc(qtyText)}${disabled && reason ? ` · <span class="trd__rreason">${esc(reason)}</span>` : ''}</span></span><span class="trd__rprice">${price > 0 ? goldHtml(price, 15) : '<span class="muted">–</span>'}</span>`;
    setRichTip(b, () => itemTipHtml(item, { note: reason, noteBad: !!reason }));
    b.addEventListener('click', () => {
      if (sel?.side === side && sel.item === item) return;
      sel = { side, item };
      qty.set(1, false);
      ctx.sound('ui_click');
      renderLists();
      renderCenter();
    });
    return b;
  }

  function renderHeader(): void {
    win.setTitle(merchant.name, merchant.npcName || undefined);
    goldBox.innerHTML = `<div class="trd__goldbox" data-tip="Gold des Händlers – mehr kann er dir nicht bezahlen"><span class="trd__goldlabel">Händler</span>${goldHtml(merchant.gold, 18)}</div><div class="trd__goldbox trd__goldbox--mine" data-tip="Dein Gold"><span class="trd__goldlabel">Du</span>${goldHtml(playerGold(), 18)}</div>`;
    mods.replaceChildren();
    if (merchant.modifiers.length) {
      mods.appendChild(h('span', { class: 'trd__modlabel', text: 'Preise:' }));
      for (const m of merchant.modifiers) mods.appendChild(h('span', { class: 'ui-chip ui-chip--gold', html: `${glyph('star', 12)}<span>${esc(m)}</span>` }));
      mods.style.display = '';
    } else mods.style.display = 'none';
    offerHead.innerHTML = `${glyph('chest', 15)}<span>Angebot${merchant.npcName ? ` von ${esc(merchant.npcName.split(' ')[0])}` : ''}</span>`;
  }

  function renderLists(): void {
    const s1 = offerList.scrollTop;
    const s2 = sellList.scrollTop;
    offerList.replaceChildren();
    sellList.replaceChildren();
    const gold = playerGold();
    if (!offers.length) offerList.appendChild(h('p', { class: 'ui-empty', text: 'Der Händler hat derzeit nichts zu verkaufen.' }));
    for (const o of offers) {
      const tooExpensive = o.price > gold;
      offerList.appendChild(row('buy', o.item, `Vorrat: ${o.qty}`, o.price, tooExpensive, tooExpensive ? 'zu teuer' : undefined));
    }
    if (!sellables.length) sellList.appendChild(h('p', { class: 'ui-empty', text: 'Dein Rucksack ist leer.' }));
    for (const s of sellables) sellList.appendChild(row('sell', s.item, `Im Rucksack: ${s.qty}`, s.price, !s.allowed, s.allowed ? undefined : s.reason ?? 'nicht verkäuflich'));
    offerList.scrollTop = s1;
    sellList.scrollTop = s2;
    const cap = api.getCapacity();
    capInfo.innerHTML = cap ? `${glyph('bag', 13)}<span>Rucksack: <b>${cap.used}</b> / ${cap.capacity} Plätze belegt</span>` : '';
    capInfo.classList.toggle('is-full', !!cap && cap.used >= cap.capacity);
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
    totalEl.innerHTML = `<span class="trd__totlabel">${sel.side === 'buy' ? 'Gesamtpreis' : 'Erlös'}</span><span class="trd__totval">${goldHtml(total, 20)}</span>`;
    if (sel.side === 'buy') {
      const after = playerGold() - total;
      totalEl.appendChild(h('span', { class: `trd__after${after < 0 ? ' is-bad' : ''}`, text: `Danach: ${fmtNum(after)} Gold` }));
    } else totalEl.appendChild(h('span', { class: 'trd__after', text: `Danach: ${fmtNum(playerGold() + total)} Gold` }));
    const reason = ev.reason;
    actionBtn.disabled = busy || !!reason;
    (actionBtn.querySelector('.ui-btn__label') as HTMLElement).textContent = sel.side === 'buy' ? (n > 1 ? `${n} Stück kaufen` : 'Kaufen') : n > 1 ? `${n} Stück verkaufen` : 'Verkaufen';
    actionBtn.dataset.tip = reason ?? '';
    if (!reason) delete actionBtn.dataset.tip;
    reasonEl.innerHTML = reason ? `${glyph('warn', 14)}<span>${esc(reason)}</span>` : '';
    reasonEl.style.display = reason ? '' : 'none';
    qty.setDisabled(busy || ev.max <= 1 && !!reason);
  }

  function renderCenter(): void {
    center.replaceChildren();
    if (!sel) {
      center.classList.add('is-empty');
      center.appendChild(h('div', { class: 'trd__placeholder', html: `${glyph('bag', 40)}<p>Wähle links eine Ware zum Kaufen oder rechts etwas aus deinem Rucksack zum Verkaufen.</p><p class="muted">Händler kaufen höchstens zum halben Grundwert an.</p>` }));
      return;
    }
    center.classList.remove('is-empty');
    const def = ITEM_MAP[sel.item];
    if (!def) return;
    const ev = evaluate();
    const stats = statLines(def);
    const parts: (Node | null)[] = [
      h('div', { class: `trd__mode trd__mode--${sel.side}`, text: sel.side === 'buy' ? 'Kaufen' : 'Verkaufen' }),
      h('div', { class: 'trd__dhead' }, h('div', { class: `trd__dicon ui-slot--${def.category}`, html: iconSvg(def.icon, 64) }), h('div', {}, h('div', { class: 'trd__dname', text: def.name }), h('div', { class: 'trd__dcat', text: categoryLine(def) }))),
      h('p', { class: 'trd__ddesc', text: def.description }),
      stats.length ? h('ul', { class: 'trd__dstats' }, stats.map((s) => h('li', { text: s }))) : null,
      h('div', { class: 'trd__unit' }, h('span', { class: 'muted', text: 'Preis pro Stück' }), h('span', { html: goldHtml(ev.price, 16) }), h('span', { class: 'muted', text: sel.side === 'buy' ? `Vorrat: ${ev.have}` : `Du hast: ${ev.have}` })),
      h('div', { class: 'trd__qtyrow' }, h('span', { class: 'trd__qtylabel', text: 'Menge' }), qty.el),
      totalEl,
      // Begründung vor dem Knopf: In niedrigen Fenstern bleibt so der Grund im Bild, nicht der gesperrte Knopf
      reasonEl,
      actionBtn,
    ];
    center.append(...(parts.filter(Boolean) as Node[]));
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
    const { side, item } = sel;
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
    // Nie mit leerem Mittelfeld öffnen: ohne Auswahl die erste Ware des Händlers zeigen (OBERFLÄCHE 1)
    if (!sel && offers.length) sel = { side: 'buy', item: offers[0].item };
    renderHeader();
    renderLists();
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
      // Pfeiltasten bzw. Steuerkreuz: auf/ab in der Liste, links/rechts zwischen Angebot und Rucksack (Version 2.17)
      const buyList = offers.map((o) => o.item);
      const sellList = sellables.map((s) => s.item);
      const pickSel = (side: Side, item: string | undefined): boolean => {
        if (!item) return true;
        if (!sel || sel.side !== side || sel.item !== item) {
          sel = { side, item };
          qty.set(1, false);
          ctx.sound('ui_click');
          renderLists();
        }
        return true;
      };
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        const side: Side = sel?.side ?? 'buy';
        const list = side === 'buy' ? buyList : sellList;
        if (!list.length) return true;
        const i = Math.max(0, list.indexOf(sel?.item ?? ''));
        return pickSel(side, list[Math.min(list.length - 1, Math.max(0, i + (e.key === 'ArrowDown' ? 1 : -1)))]);
      }
      if (e.key === 'ArrowRight') return pickSel('sell', sellList[0]);
      if (e.key === 'ArrowLeft') return pickSel('buy', buyList[0]);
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
