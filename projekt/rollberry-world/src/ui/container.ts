/**
 * Behälterfenster (Truhen, Kisten, Fässer): Inhalt ansehen und nehmen.
 */
import { ITEM_MAP } from '../data/items';
import type { ItemStack } from '../data/types';
import type { ActionResult } from '../systems/state';
import type { Layer, UICtx } from './ctx';
import { button, categoryLine, esc, glyph, goldHtml, h, itemTipHtml, setRichTip } from './dom';
import { iconSvg } from './icons';
import { createWindow } from './modal';

export function createContainer(ctx: UICtx, chestId: string, title: string): Layer {
  const api = ctx.api;
  let items: ItemStack[] = [];
  let busy = false;

  const win = createWindow({ title: title || 'Behälter', sub: 'Inhalt', cls: 'container', icon: 'chest', onClose: () => layer.requestClose() });
  const list = h('div', { class: 'cnt__list', role: 'list' });
  const cap = h('div', { class: 'cnt__cap' });
  win.body.append(list, cap);
  const takeAll = button(h('span', { class: 'ui-btn__label', html: `${glyph('hand', 15)}<span>Alles nehmen</span>` }), () => doTakeAll(), { variant: 'primary', key: 'R' });
  const closeBtn = button('Schließen', () => layer.requestClose(), { key: 'Esc' });
  win.actions.append(takeAll, closeBtn);

  function load(): void {
    try {
      items = api.containerContents(chestId).filter((s) => s.qty > 0);
    } catch (err) {
      items = [];
      win.status.show(`Behälter nicht verfügbar: ${String((err as Error)?.message ?? err)}`, 'bad');
    }
  }

  function result(r: ActionResult): void {
    if (r.ok) {
      ctx.sound('pickup');
      win.status.show(r.message ?? 'Genommen.', 'ok');
    } else {
      ctx.sound('ui_error');
      win.status.show(r.reason, 'bad');
    }
  }

  async function take(s: ItemStack): Promise<void> {
    if (busy) return;
    let qty: number | null = s.qty;
    if (s.qty > 1) {
      qty = await ctx.askQuantity({ title: 'Nehmen', max: s.qty, initial: s.qty, confirmLabel: 'Nehmen', itemId: s.id });
      if (!qty || !ctx.hasLayer(layer)) return;
    }
    busy = true;
    const n = qty;
    let r: ActionResult;
    try {
      r = api.takeFromContainer(chestId, s.id, n);
    } catch (err) {
      r = { ok: false, reason: String((err as Error)?.message ?? err) };
    }
    result(r);
    busy = false;
    load();
    render();
  }

  function doTakeAll(): void {
    if (busy || !items.length) return;
    busy = true;
    let r: ActionResult;
    try {
      r = api.takeAllFromContainer(chestId);
    } catch (err) {
      r = { ok: false, reason: String((err as Error)?.message ?? err) };
    }
    busy = false;
    load();
    if (r.ok && items.length === 0) {
      ctx.sound('pickup');
      ctx.notify(r.message ?? 'Alles genommen.', 'item');
      layer.requestClose();
      return;
    }
    result(r);
    render();
  }

  function render(): void {
    list.replaceChildren();
    if (!items.length) {
      list.appendChild(h('div', { class: 'cnt__empty', html: `${glyph('chest', 34)}<p>Hier ist nichts (mehr) zu finden.</p>` }));
    }
    for (const s of items) {
      const def = ITEM_MAP[s.id];
      const r = h('div', { class: 'cnt__row', role: 'listitem' });
      r.innerHTML = `<span class="cnt__icon ui-slot ui-slot--${def?.category ?? 'material'}">${def ? iconSvg(def.icon, 40) : ''}${s.qty > 1 ? `<span class="ui-slot__qty">${s.qty}</span>` : ''}</span><span class="cnt__text"><span class="cnt__name">${esc(def?.name ?? s.id)}${s.qty > 1 ? ` <span class="cnt__qty">×${s.qty}</span>` : ''}</span><span class="cnt__cat">${def ? esc(categoryLine(def)) : ''}</span></span><span class="cnt__val">${def && def.category !== 'quest' ? goldHtml(def.value, 14) : ''}</span>`;
      setRichTip(r.querySelector('.cnt__icon') as HTMLElement, () => itemTipHtml(s.id, { qty: s.qty }));
      r.appendChild(button(s.qty > 1 ? 'Nehmen …' : 'Nehmen', () => void take(s), { variant: 'small', tip: s.qty > 1 ? 'Menge wählen und nehmen' : 'In den Rucksack legen' }));
      r.addEventListener('dblclick', () => void take(s));
      list.appendChild(r);
    }
    const c = api.getCapacity();
    cap.innerHTML = c ? `${glyph('bag', 14)}<span>Rucksack: <b>${c.used}</b> / ${c.capacity} Plätze belegt</span><span class="cnt__rule">Jeder Stapel belegt einen Platz.</span>` : '';
    cap.classList.toggle('is-full', !!c && c.used >= c.capacity);
    takeAll.disabled = !items.length;
  }

  const layer: Layer = {
    kind: 'container',
    id: 'container',
    el: win.el,
    refresh: () => {
      load();
      render();
    },
    onKey: (e) => {
      if ((e.key === 'r' || e.key === 'R') && !e.repeat) {
        doTakeAll();
        return true;
      }
      return false;
    },
    requestClose: () => {
      ctx.removeLayer(layer);
      try {
        api.closeContainer();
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
