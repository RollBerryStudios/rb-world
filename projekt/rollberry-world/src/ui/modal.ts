/**
 * Fensterrahmen, Statuszeile, Mengenwähler, Reiter, Bestätigungs- und Mengendialog.
 */
import { keyOf, type ActionId } from '../systems/keymap';
import { formatClock } from '../systems/time';
import type { PanelId } from './api';
import type { Layer, QuantityRequest, UICtx } from './ctx';
import { button, clamp, glyph, goldHtml, h, itemIcon, itemName } from './dom';

// ───────────────────────────── Statuszeile ─────────────────────────────

export class StatusLine {
  readonly el: HTMLDivElement;
  private timer = 0;
  constructor(cls = '') {
    this.el = h('div', { class: `ui-status ${cls}`, 'aria-live': 'polite' });
  }
  show(text: string, kind: 'ok' | 'bad' | 'info' = 'info', ms = 6000): void {
    window.clearTimeout(this.timer);
    this.el.className = `ui-status ui-status--${kind} is-visible`;
    this.el.innerHTML = `${glyph(kind === 'ok' ? 'check' : kind === 'bad' ? 'warn' : 'info', 16)}<span></span>`;
    (this.el.lastElementChild as HTMLElement).textContent = text;
    if (ms > 0) this.timer = window.setTimeout(() => this.el.classList.remove('is-visible'), ms);
  }
  clear(): void {
    window.clearTimeout(this.timer);
    this.el.classList.remove('is-visible');
  }
  dispose(): void {
    window.clearTimeout(this.timer);
  }
}

// ───────────────────────────── Fenster ─────────────────────────────

export interface WinParts {
  el: HTMLDivElement;
  frame: HTMLElement;
  head: HTMLElement;
  headExtra: HTMLElement;
  body: HTMLDivElement;
  foot: HTMLElement;
  actions: HTMLDivElement;
  status: StatusLine;
  setTitle(title: string, sub?: string): void;
}

/** Die vier Spielfenster teilen sich eine Kopfzeile: ein Klick oder die Taste wechselt zwischen ihnen */
const NAV: { id: PanelId; label: string; action: ActionId }[] = [
  { id: 'inventory', label: 'Inventar', action: 'inventory' },
  { id: 'character', label: 'Held', action: 'hero' },
  { id: 'journal', label: 'Tagebuch', action: 'journal' },
  { id: 'map', label: 'Karte', action: 'map' },
];

function navBar(ctx: UICtx, active: PanelId): HTMLElement {
  const nav = h('nav', { class: 'ui-nav', 'aria-label': 'Spielfenster' });
  for (const n of NAV) {
    const on = n.id === active;
    const b = h('button', { class: `ui-nav__item${on ? ' is-active' : ''}`, type: 'button', 'aria-current': on ? 'page' : undefined }, h('span', { text: n.label }), h('span', { class: 'ui-nav__key', text: keyOf(n.action) }));
    b.addEventListener('click', () => {
      if (!on) ctx.switchPanel(n.id);
    });
    nav.appendChild(b);
  }
  return nav;
}

/** Ort, Uhrzeit und Gold – rechts in der Kopfzeile der Spielfenster */
function statusLine(ctx: UICtx): HTMLElement {
  const d = ctx.hud();
  const el = h('div', { class: 'ui-where' });
  if (d) el.append(h('span', { text: d.place }), h('span', { text: `Tag ${d.day}, ${formatClock(d.minute)}` }));
  return el;
}

export function createWindow(opts: { title: string; sub?: string; cls: string; onClose: () => void; noFoot?: boolean; closeTip?: string; nav?: { ctx: UICtx; active: PanelId } }): WinParts & { setGold(n: number): void } {
  const titleEl = h('h2', { class: 'ui-win__title', text: opts.title });
  const subEl = h('div', { class: 'ui-win__sub', text: opts.sub ?? '' });
  const headExtra = h('div', { class: 'ui-win__headx' });
  const goldEl = h('span', { class: 'ui-where__gold' });
  const close = h('button', { class: 'ui-win__close', type: 'button', tip: opts.closeTip ?? 'Schließen (Esc)', 'aria-label': 'Schließen', html: glyph('close', 22) });
  close.addEventListener('click', () => opts.onClose());
  if (opts.nav) headExtra.append(statusLine(opts.nav.ctx), goldEl);
  const head = h('header', { class: 'ui-win__head' }, opts.nav ? navBar(opts.nav.ctx, opts.nav.active) : h('div', { class: 'ui-win__titles' }, titleEl, subEl), headExtra, close);
  const body = h('div', { class: 'ui-win__body' });
  const status = new StatusLine();
  const actions = h('div', { class: 'ui-win__actions' });
  const foot = h('footer', { class: 'ui-win__foot' }, status.el, actions);
  const frame = h('section', { class: 'ui-win__frame', role: 'dialog', 'aria-label': opts.title }, head, body, opts.noFoot ? null : foot);
  const el = h('div', { class: `ui-win ui-win--${opts.cls}` }, frame);
  if (!opts.sub) subEl.style.display = 'none';
  return {
    el,
    frame,
    head,
    headExtra,
    body,
    foot,
    actions,
    status,
    setTitle(title: string, sub?: string) {
      titleEl.textContent = title;
      subEl.textContent = sub ?? '';
      subEl.style.display = sub ? '' : 'none';
    },
    setGold(n: number) {
      goldEl.innerHTML = goldHtml(n, 20);
    },
  };
}

// ───────────────────────────── Reiter ─────────────────────────────

export function tabs<T extends string>(items: { id: T; label: string; count?: number; tip?: string }[], active: T, onSelect: (id: T) => void, cls = ''): HTMLDivElement {
  const wrap = h('div', { class: `ui-tabs ${cls}`, role: 'tablist' });
  for (const it of items) {
    const b = h('button', { class: `ui-tab${it.id === active ? ' is-active' : ''}`, type: 'button', role: 'tab', 'aria-selected': it.id === active ? 'true' : 'false', tip: it.tip, 'data-tab': it.id });
    b.appendChild(h('span', { text: it.label }));
    if (it.count !== undefined) b.appendChild(h('span', { class: 'ui-tab__count', text: String(it.count) }));
    b.addEventListener('click', () => onSelect(it.id));
    wrap.appendChild(b);
  }
  return wrap;
}

// ───────────────────────────── Mengenwähler ─────────────────────────────

export class QtySelector {
  readonly el: HTMLDivElement;
  private readonly input: HTMLInputElement;
  private readonly minus: HTMLButtonElement;
  private readonly plus: HTMLButtonElement;
  private readonly maxBtn: HTMLButtonElement;
  private max = 1;
  value = 1;
  onChange: (v: number) => void = () => {};

  constructor(max: number, initial = 1) {
    this.input = h('input', { class: 'ui-qty__input', type: 'number', min: '1', step: '1', inputmode: 'numeric', 'aria-label': 'Menge' });
    this.minus = h('button', { class: 'ui-qty__btn', type: 'button', tip: 'Weniger', html: glyph('minus', 14) });
    this.plus = h('button', { class: 'ui-qty__btn', type: 'button', tip: 'Mehr', html: glyph('plus', 14) });
    this.maxBtn = h('button', { class: 'ui-qty__max', type: 'button', text: 'Max', tip: 'Höchstmenge' });
    this.minus.addEventListener('click', () => this.set(this.value - 1, true));
    this.plus.addEventListener('click', () => this.set(this.value + 1, true));
    this.maxBtn.addEventListener('click', () => this.set(this.max, true));
    this.input.addEventListener('input', () => {
      const v = parseInt(this.input.value, 10);
      if (Number.isFinite(v)) {
        this.value = clamp(v, 1, Math.max(1, this.max));
        this.syncButtons();
        this.onChange(this.value);
      }
    });
    this.input.addEventListener('change', () => this.set(parseInt(this.input.value, 10) || 1, true));
    this.input.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.set(this.value + (e.deltaY < 0 ? 1 : -1), true);
    }, { passive: false });
    this.el = h('div', { class: 'ui-qty' }, this.minus, this.input, this.plus, this.maxBtn);
    this.setMax(max);
    this.set(initial, false);
  }

  setMax(max: number): void {
    this.max = Math.max(1, Math.floor(max));
    this.input.max = String(this.max);
    if (this.value > this.max) this.set(this.max, false);
    this.syncButtons();
  }

  set(v: number, fire: boolean): void {
    this.value = clamp(Number.isFinite(v) ? Math.floor(v) : 1, 1, this.max);
    this.input.value = String(this.value);
    this.syncButtons();
    if (fire) this.onChange(this.value);
  }

  setDisabled(d: boolean): void {
    this.input.disabled = d;
    this.syncButtons(d);
  }

  private syncButtons(forceDisabled = false): void {
    this.minus.disabled = forceDisabled || this.value <= 1;
    this.plus.disabled = forceDisabled || this.value >= this.max;
    this.maxBtn.disabled = forceDisabled || this.value >= this.max;
  }

  focus(): void {
    this.input.focus();
    this.input.select();
  }
}

// ───────────────────────────── Auswahl mit Pfeiltasten ─────────────────────────────

const focusables = (host: HTMLElement): HTMLElement[] =>
  Array.from(host.querySelectorAll<HTMLElement>('button:not(:disabled), input[type="range"]:not(:disabled), select:not(:disabled)')).filter((b) => b.offsetParent !== null);

/** Inhalt neu aufbauen und die Auswahl an derselben Stelle behalten (Tastatur und Controller) */
export function keepFocus(host: HTMLElement, rebuild: () => void): void {
  const cur = document.activeElement as HTMLElement | null;
  const i = cur && host.contains(cur) ? focusables(host).indexOf(cur) : -1;
  const focusVisible = i >= 0 && cur!.matches(':focus-visible');
  rebuild();
  if (i < 0 || (cur!.isConnected && cur!.offsetParent !== null)) return;
  const list = focusables(host);
  list[Math.min(i, list.length - 1)]?.focus({ focusVisible, preventScroll: true } as FocusOptions);
}

/**
 * Pfeiltasten bzw. Steuerkreuz bewegen die Auswahl durch die Knöpfe eines Menüs (Fokus); Eingabe bzw. A löst den
 * Knopf aus. Liefert true, wenn die Taste verbraucht ist.
 */
export function moveFocus(host: HTMLElement, key: string): boolean {
  const d = key === 'ArrowDown' || key === 'ArrowRight' ? 1 : key === 'ArrowUp' || key === 'ArrowLeft' ? -1 : 0;
  if (!d) return false;
  // Regler und Auswahllisten: links/rechts ändert den Wert (auch vom Controller, dessen Tasten der Browser nicht selbst umsetzt)
  const cur = document.activeElement;
  if ((key === 'ArrowLeft' || key === 'ArrowRight') && cur && host.contains(cur)) {
    if (cur instanceof HTMLInputElement && cur.type === 'range') {
      if (d > 0) cur.stepUp();
      else cur.stepDown();
      cur.dispatchEvent(new Event('input', { bubbles: true }));
      cur.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    }
    if (cur instanceof HTMLSelectElement) {
      const n = cur.selectedIndex + d;
      if (n >= 0 && n < cur.options.length) {
        cur.selectedIndex = n;
        cur.dispatchEvent(new Event('change', { bubbles: true }));
      }
      return true;
    }
  }
  const list = focusables(host);
  if (!list.length) return false;
  const i = list.indexOf(cur as HTMLElement);
  const next = i < 0 ? (d > 0 ? 0 : list.length - 1) : (i + d + list.length) % list.length;
  list[next].focus({ focusVisible: true } as FocusOptions);
  return true;
}

// ───────────────────────────── Bestätigung ─────────────────────────────

export function createConfirmLayer(ctx: UICtx, title: string, text: string, buttons: string[], resolve: (i: number) => void, opts?: { danger?: number }): Layer {
  const labels = buttons.length ? buttons : ['OK'];
  let done = false;
  const finish = (i: number) => {
    if (done) return;
    done = true;
    ctx.removeLayer(layer);
    resolve(i);
  };
  const btnRow = h('div', { class: 'cfm__buttons' });
  labels.forEach((label, i) => {
    const variant = i === 0 ? (opts?.danger === 0 ? 'danger' : 'primary') : opts?.danger === i ? 'danger' : '';
    btnRow.appendChild(button(label, () => { ctx.sound('ui_click'); finish(i); }, { variant, cls: 'cfm__btn' }));
  });
  const textEl = h('div', { class: 'cfm__text' });
  for (const p of String(text ?? '').split(/\n+/)) if (p.trim()) textEl.appendChild(h('p', { text: p }));
  const box = h('section', { class: 'cfm__box', role: 'alertdialog', 'aria-label': title }, h('h3', { class: 'cfm__title', text: title }), textEl, btnRow);
  const el = h('div', { class: 'ui-win ui-win--confirm' }, box);
  const layer: Layer = {
    kind: 'confirm',
    id: 'confirm',
    el,
    requestClose: () => finish(labels.length - 1),
    onKey: (e) => {
      if (moveFocus(btnRow, e.key)) return true;
      if (e.key === 'Enter' && !(document.activeElement instanceof HTMLButtonElement)) {
        finish(0);
        return true;
      }
      return false;
    },
    dispose: () => {
      if (!done) {
        done = true;
        resolve(labels.length - 1);
      }
    },
  };
  return layer;
}

// ───────────────────────────── Mengendialog ─────────────────────────────

export function createQuantityLayer(ctx: UICtx, req: QuantityRequest, resolve: (n: number | null) => void): Layer {
  let done = false;
  const qty = new QtySelector(req.max, req.initial ?? req.max);
  const finish = (v: number | null) => {
    if (done) return;
    done = true;
    ctx.removeLayer(layer);
    resolve(v);
  };
  const preview = h('div', { class: 'qty-dlg__item' });
  if (req.itemId) {
    preview.innerHTML = `<span class="qty-dlg__icon">${itemIcon(req.itemId, 44)}</span>`;
    preview.appendChild(h('span', { class: 'qty-dlg__name', text: itemName(req.itemId) }));
  }
  const box = h(
    'section',
    { class: 'cfm__box qty-dlg', role: 'dialog', 'aria-label': req.title },
    h('h3', { class: 'cfm__title', text: req.title }),
    req.itemId ? preview : null,
    req.text ? h('p', { class: 'cfm__text', text: req.text }) : null,
    h('div', { class: 'qty-dlg__row' }, qty.el, h('span', { class: 'qty-dlg__of', text: `von ${req.max}` })),
    h(
      'div',
      { class: 'cfm__buttons' },
      button(req.confirmLabel, () => { ctx.sound('ui_click'); finish(qty.value); }, { variant: 'primary' }),
      button('Abbrechen', () => { ctx.sound('ui_click'); finish(null); }),
    ),
  );
  const el = h('div', { class: 'ui-win ui-win--confirm' }, box);
  const layer: Layer = {
    kind: 'confirm',
    id: 'quantity',
    el,
    requestClose: () => finish(null),
    onKey: (e) => {
      if (e.key === 'Enter') {
        finish(qty.value);
        return true;
      }
      return false;
    },
    dispose: () => {
      if (!done) {
        done = true;
        resolve(null);
      }
    },
  };
  queueMicrotask(() => qty.focus());
  return layer;
}
