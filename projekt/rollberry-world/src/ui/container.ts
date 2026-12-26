/**
 * Behälterfenster (Truhen, Kisten, Fässer): Inhalt ansehen und nehmen.
 */
import { ITEM_MAP } from '../data/items';
import type { ItemStack } from '../data/types';
import type { ActionResult } from '../systems/state';
import type { Layer, UICtx } from './ctx';
import { button, categoryLine, esc, h, itemTipHtml, setRichTip } from './dom';
import { iconSvg } from './icons';
import { createWindow } from './modal';

export function createContainer(ctx: UICtx, chestId: string, title: string): Layer {
  const api = ctx.api;
  let items: ItemStack[] = [];
  let busy = false;

  const win = createWindow({ title: title || 'Behälter', cls: 'container', onClose: () => layer.requestClose() });
  const list = h('div', { class: 'cnt__list lst', role: 'list' });
  const cap = h('div', { class: 'cnt__cap' });
  win.body.append(list, cap);
  const takeAll = button('Alles nehmen', () => doTakeAll(), { variant: 'primary', key: 'R' });
  win.actions.append(takeAll);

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
    if (!items.length) list.appendChild(h('p', { class: 'ui-empty', text: 'Hier ist nichts mehr zu finden.' }));
    for (const s of items) {
      const def = ITEM_MAP[s.id];
      const r = h('button', { class: 'lst__row', type: 'button', 'data-item': s.id });
      r.innerHTML = `<span class="lst__icon">${def ? iconSvg(def.icon, 36) : ''}</span><span class="lst__main"><span class="lst__name">${esc(def?.name ?? s.id)}</span><span class="lst__sub">${def ? esc(categoryLine(def)) : ''}</span></span>${s.qty > 1 ? `<span class="lst__value">${s.qty}</span>` : ''}`;
      setRichTip(r, () => itemTipHtml(s.id, { qty: s.qty, note: s.qty > 1 ? 'Klicken, um eine Menge zu nehmen' : 'Klicken zum Nehmen' }));
      r.addEventListener('click', () => void take(s));
      list.appendChild(r);
    }
    const c = api.getCapacity();
    cap.textContent = c ? `Rucksack: ${c.used} von ${c.capacity} Plätzen belegt` : '';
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
