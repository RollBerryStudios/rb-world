/**
 * Fähigkeitenleiste im HUD: Tasten 1–4 (Klassenfähigkeiten) und 5–8 (Fähigkeits-Gegenstände).
 * Abklingring, Restsekunden, Wirkungsbalken, Mengenanzeige, Tooltip; deaktivierte Plätze mit Grund.
 * Ein Klick ruft `onUse(id)` auf (das Spiel führt die Fähigkeit aus wie bei den Tasten).
 */
import type { AbilitySlotUI } from './api';
import { abilityIconHtml, abilityTint } from './abilityIcons';
import { esc, glyph, h, setRichTip } from './dom';

interface SlotView {
  el: HTMLButtonElement;
  ring: HTMLElement;
  secs: HTMLElement;
  act: HTMLElement;
  qty: HTMLElement;
  data: AbilitySlotUI;
  lastCd: number;
}

function fmtSecs(s: number): string {
  if (s >= 60) {
    const m = Math.floor(s / 60);
    return `${m}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  }
  return String(Math.ceil(s));
}

function slotTipHtml(d: AbilitySlotUI): string {
  const rows: string[] = [];
  if (d.active > 0) rows.push(`<div class="tip-ab__state is-active">${glyph('magic', 12)}<span>Wirkt gerade</span></div>`);
  if (d.remaining > 0.05) rows.push(`<div class="tip-ab__state">${glyph('hourglass', 12)}<span>Wieder bereit in ${esc(fmtSecs(d.remaining))} s</span></div>`);
  else if (d.enabled) rows.push(`<div class="tip-ab__state is-ready">${glyph('check', 12)}<span>Bereit – Taste ${esc(d.key)} oder Klick</span></div>`);
  if (!d.enabled && d.reason) rows.push(`<div class="tip-ab__state is-bad">${glyph('warn', 12)}<span>${esc(d.reason)}</span></div>`);
  const qty = d.kind === 'item' ? `<span class="tip-ab__qty">${d.qty ?? 0}×</span>` : '';
  return `<div class="tip-ab"><div class="tip-ab__head"><kbd class="ui-key">${esc(d.key)}</kbd><span class="tip-ab__name">${esc(d.name)}</span>${qty}</div><div class="tip-ab__kind">${d.kind === 'item' ? 'Gegenstand' : 'Fähigkeit'}</div><p class="tip-ab__desc">${esc(d.description)}</p>${rows.join('')}</div>`;
}

export class AbilityBar {
  readonly el: HTMLDivElement;
  private readonly abilityRow: HTMLDivElement;
  private readonly itemRow: HTMLDivElement;
  private views = new Map<string, SlotView>();
  private layoutKey = '';
  /** Klick auf einen Platz */
  onUse: (id: string) => void = () => {};

  constructor() {
    this.abilityRow = h('div', { class: 'abar__group' });
    this.itemRow = h('div', { class: 'abar__group abar__group--items' });
    this.el = h('div', { class: 'abar', role: 'toolbar', 'aria-label': 'Fähigkeiten' }, this.abilityRow, this.itemRow);
    this.el.style.display = 'none';
  }

  update(list: AbilitySlotUI[] | undefined): void {
    const slots = Array.isArray(list) ? list : [];
    if (!slots.length) {
      if (this.layoutKey !== '') {
        this.layoutKey = '';
        this.views.clear();
        this.abilityRow.replaceChildren();
        this.itemRow.replaceChildren();
      }
      if (this.el.style.display !== 'none') this.el.style.display = 'none';
      return;
    }
    if (this.el.style.display === 'none') this.el.style.display = '';
    const key = slots.map((s) => `${s.id}:${s.key}:${s.kind}:${s.icon}`).join('|');
    if (key !== this.layoutKey) this.rebuild(slots, key);
    for (const s of slots) {
      const v = this.views.get(s.id);
      if (v) this.apply(v, s);
    }
  }

  private rebuild(slots: AbilitySlotUI[], key: string): void {
    this.layoutKey = key;
    this.views.clear();
    const abilities = slots.filter((s) => s.kind !== 'item');
    const items = slots.filter((s) => s.kind === 'item');
    // Nur, was sich benutzen lässt: Fähigkeiten, die erst später kommen, stehen im Fenster „Held“
    this.abilityRow.replaceChildren(...[...abilities].sort((a, b) => a.key.localeCompare(b.key)).map((s) => this.makeSlot(s)));
    this.itemRow.replaceChildren(...[...items].sort((a, b) => a.key.localeCompare(b.key)).map((s) => this.makeSlot(s)));
    this.itemRow.style.display = items.length ? '' : 'none';
  }

  private makeSlot(s: AbilitySlotUI): HTMLButtonElement {
    const ring = h('span', { class: 'abar__ring' });
    const secs = h('span', { class: 'abar__secs' });
    const act = h('span', { class: 'abar__act' }, h('span', { class: 'abar__actfill' }));
    const qty = h('span', { class: 'abar__qty' });
    const el = h(
      'button',
      { class: `abar__slot abar__slot--${s.kind === 'item' ? 'item' : 'ability'}`, type: 'button', 'data-key': s.key, 'data-id': s.id, 'aria-label': `${s.name} (Taste ${s.key})` },
      h('span', { class: 'abar__face', html: abilityIconHtml({ id: s.id, icon: s.icon, kind: s.kind, size: 40 }) }),
      ring,
      secs,
      h('span', { class: 'abar__key', text: s.key }),
      qty,
      act,
    );
    el.style.setProperty('--tint', abilityTint(s.id, s.icon));
    const view: SlotView = { el, ring, secs, act, qty, data: s, lastCd: s.cooldown };
    el.addEventListener('click', () => {
      this.onUse(view.data.id);
    });
    setRichTip(el, () => slotTipHtml(view.data));
    this.views.set(s.id, view);
    return el;
  }

  private apply(v: SlotView, s: AbilitySlotUI): void {
    v.data = s;
    const cd = Math.max(0, Math.min(1, Number.isFinite(s.cooldown) ? s.cooldown : 0));
    const cooling = cd > 0.001 && s.remaining > 0.05;
    const cdKey = cooling ? cd.toFixed(3) : '0';
    if (v.ring.dataset.v !== cdKey) {
      v.ring.dataset.v = cdKey;
      v.el.style.setProperty('--cd', cooling ? `${(cd * 360).toFixed(1)}deg` : '0deg');
    }
    const secText = cooling ? fmtSecs(s.remaining) : '';
    if (v.secs.textContent !== secText) v.secs.textContent = secText;
    // Gerade ausgelöst (auch per Taste im Spiel) → kurzes Aufleuchten
    if (v.lastCd <= 0.02 && cd >= 0.85) {
      v.el.classList.remove('is-fired');
      void v.el.offsetWidth;
      v.el.classList.add('is-fired');
    }
    v.lastCd = cooling ? cd : 0;
    const active = Math.max(0, Math.min(1, Number.isFinite(s.active) ? s.active : 0));
    const actKey = active > 0 ? active.toFixed(3) : '0';
    if (v.act.dataset.v !== actKey) {
      v.act.dataset.v = actKey;
      v.el.style.setProperty('--act', String(active));
    }
    v.el.classList.toggle('is-active', active > 0);
    v.el.classList.toggle('is-cooling', cooling);
    v.el.classList.toggle('is-disabled', !s.enabled && !cooling);
    const dis = s.enabled ? 'false' : 'true';
    if (v.el.getAttribute('aria-disabled') !== dis) v.el.setAttribute('aria-disabled', dis);
    const q = s.kind === 'item' ? String(Math.max(0, s.qty ?? 0)) : '';
    // dataset.v ist anfangs leer (undefined) → erster Aufruf schreibt Text und Sichtbarkeit
    if (v.qty.dataset.v !== q) {
      v.qty.dataset.v = q;
      v.qty.textContent = q;
      v.qty.style.display = q ? '' : 'none';
    }
  }
}
