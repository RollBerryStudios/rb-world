/**
 * Kleine DOM-Hilfen, Formatierer, Glyphen und Tooltip-System der Bedienoberfläche.
 */
import { CATEGORY_LABELS, ITEM_MAP, SLOT_LABELS } from '../data/items';
import type { ItemDef } from '../data/types';
import { formatClock } from '../systems/time';
import { goldCoinSvg, iconSvg } from './icons';

// ───────────────────────────── Element-Erzeugung ─────────────────────────────

export type Child = Node | string | number | null | undefined | false;
export type ChildArg = Child | readonly ChildArg[];
type Props = Record<string, unknown>;

/** Erzeugt ein Element. Props: class, text, html, style, tip, data-*, on<Event>, Properties (disabled, value …) */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props?: Props | null, ...children: ChildArg[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (props) {
    for (const k of Object.keys(props)) {
      const v = props[k];
      if (v === undefined || v === null || v === false) continue;
      if (k === 'class') el.className = String(v);
      else if (k === 'text') el.textContent = String(v);
      else if (k === 'html') el.innerHTML = String(v);
      else if (k === 'style' && typeof v === 'object') {
        for (const [sk, sv] of Object.entries(v as Record<string, unknown>)) {
          if (sv === undefined || sv === null) continue;
          // CSS-Variablen (--name) lassen sich nur über setProperty setzen
          if (sk.startsWith('--')) el.style.setProperty(sk, String(sv));
          else (el.style as unknown as Record<string, unknown>)[sk] = sv;
        }
      }
      else if (k === 'tip') el.dataset.tip = String(v);
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v as EventListener);
      else if (k === 'value' || k === 'checked' || k === 'disabled' || k === 'selected') (el as unknown as Record<string, unknown>)[k] = v;
      else el.setAttribute(k, v === true ? '' : String(v));
    }
  }
  appendChildren(el, children);
  return el;
}

function appendChildren(el: HTMLElement, children: readonly ChildArg[]): void {
  for (const c of children) {
    if (Array.isArray(c)) appendChildren(el, c as readonly ChildArg[]);
    else if (c === null || c === undefined || c === false) continue;
    else if (typeof c === 'string' || typeof c === 'number') el.appendChild(document.createTextNode(String(c)));
    else el.appendChild(c as Node);
  }
}

/** Element aus HTML-Zeichenkette (erstes Element) */
export function fromHtml(html: string): HTMLElement {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content.firstElementChild as HTMLElement;
}

export function clear(el: Element): void {
  while (el.firstChild) el.removeChild(el.firstChild);
}

export function esc(s: unknown): string {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c);
}

/** Knopf (Standardstil). variant: primary | ghost | danger | small | icon (kombinierbar mit Leerzeichen) */
export function button(label: string | Node, onClick: (e: MouseEvent) => void, opts?: { variant?: string; tip?: string; disabled?: boolean; cls?: string; key?: string }): HTMLButtonElement {
  const cls = ['ui-btn', ...(opts?.variant ?? '').split(' ').filter(Boolean).map((v) => `ui-btn--${v}`), opts?.cls ?? ''].filter(Boolean).join(' ');
  const b = h('button', { class: cls, type: 'button', tip: opts?.tip, disabled: !!opts?.disabled });
  if (opts?.key) b.appendChild(h('span', { class: 'ui-key', text: opts.key }));
  if (typeof label === 'string') b.appendChild(h('span', { class: 'ui-btn__label', text: label }));
  else b.appendChild(label);
  b.addEventListener('click', (e) => {
    if (b.disabled) return;
    onClick(e);
  });
  return b;
}

/** Setzt Tooltip-Text eines Elements (leer = entfernen) */
export function setTip(el: HTMLElement, text: string | null | undefined): void {
  if (text) el.dataset.tip = text;
  else delete el.dataset.tip;
}

const richTips = new WeakMap<Element, () => string>();
/** Tooltip mit HTML-Inhalt (wird beim Anzeigen erzeugt) */
export function setRichTip(el: HTMLElement, fn: () => string): void {
  richTips.set(el, fn);
  el.dataset.richtip = '1';
}

// ───────────────────────────── Tooltip ─────────────────────────────

export class Tooltip {
  readonly el: HTMLDivElement;
  private target: HTMLElement | null = null;
  private lastX = 0;
  private lastY = 0;
  private readonly onOver = (e: PointerEvent) => this.over(e);
  private readonly onMove = (e: PointerEvent) => this.move(e);
  private readonly onOut = (e: PointerEvent) => this.out(e);
  private readonly onDown = () => this.hide();
  private readonly host: HTMLElement;

  constructor(host: HTMLElement) {
    this.host = host;
    this.el = h('div', { class: 'ui-tooltip', role: 'tooltip' });
    host.appendChild(this.el);
    host.addEventListener('pointerover', this.onOver);
    host.addEventListener('pointermove', this.onMove);
    host.addEventListener('pointerout', this.onOut);
    host.addEventListener('pointerdown', this.onDown, true);
  }

  dispose(): void {
    this.host.removeEventListener('pointerover', this.onOver);
    this.host.removeEventListener('pointermove', this.onMove);
    this.host.removeEventListener('pointerout', this.onOut);
    this.host.removeEventListener('pointerdown', this.onDown, true);
    this.el.remove();
  }

  private findTarget(node: EventTarget | null): HTMLElement | null {
    let el = node instanceof Element ? (node as HTMLElement) : null;
    while (el && el !== this.host) {
      if (el.dataset && (el.dataset.tip || el.dataset.richtip)) return el;
      el = el.parentElement;
    }
    return null;
  }

  private over(e: PointerEvent): void {
    const t = this.findTarget(e.target);
    this.lastX = e.clientX;
    this.lastY = e.clientY;
    if (t === this.target) return;
    this.target = t;
    if (!t) return this.hide();
    this.render();
  }

  /** Inhalt neu aufbauen (z. B. nachdem sich der Tooltip-Text geändert hat) */
  render(): void {
    const t = this.target;
    if (!t || !t.isConnected) return this.hide();
    const fn = richTips.get(t);
    if (fn) {
      // leerer Inhalt = kein Tooltip (z. B. bedingte Hinweise)
      const html = fn();
      if (!html) return this.hide();
      this.el.innerHTML = html;
    } else if (t.dataset.tip) this.el.textContent = t.dataset.tip;
    else return this.hide();
    this.el.classList.toggle('ui-tooltip--rich', !!fn);
    this.el.classList.add('is-visible');
    this.position();
  }

  /** Für Elemente ohne DOM-Ziel (z. B. Kartenzeichnung) */
  showAt(text: string, x: number, y: number): void {
    this.target = null;
    this.el.textContent = text;
    this.el.classList.remove('ui-tooltip--rich');
    this.el.classList.add('is-visible');
    this.lastX = x;
    this.lastY = y;
    this.position();
  }

  private move(e: PointerEvent): void {
    this.lastX = e.clientX;
    this.lastY = e.clientY;
    if (this.target) {
      if (!this.target.isConnected) return this.hide();
      // Text kann sich geändert haben (z. B. dynamische Begründungen)
      if (!richTips.get(this.target) && this.target.dataset.tip && this.el.textContent !== this.target.dataset.tip) this.el.textContent = this.target.dataset.tip;
      this.position();
    }
  }

  private out(e: PointerEvent): void {
    const to = this.findTarget(e.relatedTarget);
    if (to === this.target) return;
    this.target = to;
    if (!to) this.hide();
    else this.render();
  }

  hide(): void {
    this.target = null;
    this.el.classList.remove('is-visible');
  }

  private position(): void {
    const pad = 14;
    const r = this.el.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    let x = this.lastX + pad;
    let y = this.lastY + pad + 4;
    if (x + r.width > vw - 6) x = Math.max(6, this.lastX - r.width - pad);
    if (y + r.height > vh - 6) y = Math.max(6, this.lastY - r.height - pad);
    // Die Oberfläche kann per CSS-zoom skaliert sein: Bildschirm- in Layoutkoordinaten umrechnen
    const k = uiScale(this.host);
    this.el.style.transform = `translate(${Math.round(x / k)}px, ${Math.round(y / k)}px)`;
  }
}

/** Skalierungsfaktor eines (per CSS-zoom vergrößerten) Elements: Bildschirm-Pixel je Layout-Pixel */
export function uiScale(el: HTMLElement): number {
  const w = el.offsetWidth;
  if (!w) return 1;
  const k = el.getBoundingClientRect().width / w;
  return Number.isFinite(k) && k > 0 ? k : 1;
}

// ───────────────────────────── Formatierung ─────────────────────────────

export function fmtNum(n: number): string {
  return Math.floor(n).toLocaleString('de-DE');
}

export function fmtDec(n: number, digits = 1): string {
  return n.toLocaleString('de-DE', { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

export function fmtPlayTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec || 0));
  const hh = Math.floor(s / 3600);
  const mm = Math.floor((s % 3600) / 60);
  if (hh > 0) return `${hh} Std. ${String(mm).padStart(2, '0')} Min.`;
  if (mm > 0) return `${mm} Min.`;
  return 'unter 1 Min.';
}

export function fmtDayTime(day: number, minute: number): string {
  return `Tag ${day}, ${formatClock(minute)}`;
}

export function fmtDate(iso: string): string {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return 'unbekannt';
  const d = new Date(t);
  return `${d.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' })}, ${d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })} Uhr`;
}

export function goldHtml(n: number, size = 18): string {
  return `<span class="ui-gold">${goldCoinSvg(size)}<span class="ui-gold__num">${fmtNum(n)}</span></span>`;
}

export function itemName(id: string): string {
  return ITEM_MAP[id]?.name ?? id;
}

export function itemIcon(id: string, size = 48): string {
  const def = ITEM_MAP[id];
  if (!def) return glyph('help', size);
  return iconSvg(def.icon, size);
}

// ───────────────────────────── Gegenstands-Beschreibung ─────────────────────────────

/** Werte eines Gegenstands als kurze Zeilen (Tooltip, Detailansicht) */
export function statLines(def: ItemDef): string[] {
  const out: string[] = [];
  const s = def.stats;
  if (s) {
    if (s.armor) out.push(`${s.armor > 0 ? '+' : ''}${s.armor} Schutz`);
    if (s.maxHp) out.push(`${s.maxHp > 0 ? '+' : ''}${s.maxHp} max. Leben`);
    if (s.maxStamina) out.push(`${s.maxStamina > 0 ? '+' : ''}${s.maxStamina} max. Ausdauer`);
    if (s.speed) out.push(`${s.speed > 0 ? '+' : ''}${Math.round(s.speed * 100)} % Tempo`);
    if (s.staminaRegen) out.push(`${s.staminaRegen > 0 ? '+' : ''}${s.staminaRegen} Ausdauerregeneration`);
    if (s.light) out.push(`Licht im Umkreis von ${s.light} m`);
    if (s.stealth) out.push(`Leise Schritte: Kreaturen bemerken dich ${Math.round(s.stealth * 100)} % später`);
  }
  if (def.twoHanded) out.push('Braucht beide Hände');
  if (def.magic) out.push(`Magisch (${def.magic.rarity === 'rare' ? 'selten' : 'ungewöhnlich'})`);
  const u = def.use;
  if (u) {
    if (u.hp) out.push(`Stellt ${u.hp} Leben wieder her`);
    if (u.stamina) out.push(`Stellt ${u.stamina} Ausdauer wieder her`);
    if (u.cure) out.push('Hebt Flüche auf');
    if (u.ability) out.push('Wirkt in der Welt – einsetzbar über die Fähigkeitenleiste (5–8)');
  }
  if (def.tool) out.push('Werkzeug – im Rucksack genügt');
  return out;
}

export function categoryLine(def: ItemDef): string {
  const cat = CATEGORY_LABELS[def.category] ?? def.category;
  if (def.category === 'equipment' && def.slot) return `${cat}, ${SLOT_LABELS[def.slot] ?? def.slot}`;
  return cat;
}

/** HTML für einen Gegenstands-Tooltip */
export function itemTipHtml(id: string, extra?: { qty?: number; price?: string; note?: string; noteBad?: boolean }): string {
  const def = ITEM_MAP[id];
  if (!def) return `<div class="tip-item"><div class="tip-item__name">${esc(id)}</div></div>`;
  const stats = statLines(def);
  return `<div class="tip-item tip-item--${def.category}">
    <div class="tip-item__head"><span class="tip-item__icon">${iconSvg(def.icon, 34)}</span><span><span class="tip-item__name">${esc(def.name)}${extra?.qty && extra.qty > 1 ? ` <span class="tip-item__qty">×${extra.qty}</span>` : ''}</span><span class="tip-item__cat">${esc(categoryLine(def))}</span></span></div>
    <div class="tip-item__desc">${esc(def.description)}</div>
    ${stats.length ? `<ul class="tip-item__stats">${stats.map((s) => `<li>${esc(s)}</li>`).join('')}</ul>` : ''}
    <div class="tip-item__foot">${extra?.price ? extra.price : def.category === 'quest' ? '<span class="muted">Questgegenstand</span>' : `<span class="muted">Wert</span> ${goldHtml(def.value, 14)}`}</div>
    ${extra?.note ? `<div class="tip-item__note${extra.noteBad ? ' is-bad' : ''}">${esc(extra.note)}</div>` : ''}
  </div>`;
}

// ───────────────────────────── Glyphen ─────────────────────────────

const GLYPHS: Record<string, string> = {
  close: '<path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>',
  check: '<path d="M5 12.5l4.2 4.2L19 7" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>',
  cross: '<path d="M7 7l10 10M17 7L7 17" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/>',
  info: '<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 10.5v6" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/><circle cx="12" cy="7.3" r="1.4" fill="currentColor"/>',
  warn: '<path d="M12 3.5L21.5 20h-19z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M12 9.5v5" stroke="currentColor" stroke-width="2.3" stroke-linecap="round"/><circle cx="12" cy="17.2" r="1.3" fill="currentColor"/>',
  heart: '<path d="M12 20.5s-7.5-4.6-7.5-10.3C4.5 7.4 6.6 5.5 9 5.5c1.4 0 2.4.7 3 1.7.6-1 1.6-1.7 3-1.7 2.4 0 4.5 1.9 4.5 4.7 0 5.7-7.5 10.3-7.5 10.3z" fill="currentColor"/>',
  bolt: '<path d="M13.5 2.5L5 13.5h6l-1.5 8 8.5-11h-6z" fill="currentColor"/>',
  sun: '<circle cx="12" cy="12" r="4.4" fill="currentColor"/><g stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="M12 2.5v2.6M12 18.9v2.6M2.5 12h2.6M18.9 12h2.6M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M5.3 18.7l1.8-1.8M16.9 7.1l1.8-1.8"/></g>',
  moon: '<path d="M15.5 3.2a8.8 8.8 0 1 0 5.3 13.3A7.2 7.2 0 0 1 15.5 3.2z" fill="currentColor"/>',
  bag: '<path d="M8.5 8V6.5a3.5 3.5 0 0 1 7 0V8" fill="none" stroke="currentColor" stroke-width="1.9"/><path d="M4.8 8.2h14.4l1.3 12.3H3.5z" fill="currentColor"/>',
  scroll: '<path d="M7 4h11a2 2 0 0 1 2 2v1h-3v11a2.5 2.5 0 0 1-2.5 2.5H6.5A2.5 2.5 0 0 1 4 18v-1h3z" fill="currentColor"/><path d="M9.5 9h5M9.5 12h5M9.5 15h3.5" stroke="rgba(0,0,0,.45)" stroke-width="1.4" stroke-linecap="round"/>',
  star: '<path d="M12 2.5l2.3 6.9 7.2.3-5.7 4.4 2 7-5.8-4.1-5.8 4.1 2-7-5.7-4.4 7.2-.3z" fill="currentColor"/>',
  compass: '<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M12 4.5l2.2 7.5L12 19.5 9.8 12z" fill="currentColor"/>',
  quill: '<path d="M20 3.5c-6.5.6-11 5-12.6 11.3L6 20.5l2-1.3c.6-1.6 1.3-2.9 2.1-3.9 5.6-.8 8.9-5.6 9.9-11.8z" fill="currentColor"/><path d="M4 20.5h7" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>',
  skull: '<path d="M12 3a7.5 7.5 0 0 0-7.5 7.5c0 2.6 1.2 4.4 2.8 5.5v3h9.4v-3c1.6-1.1 2.8-2.9 2.8-5.5A7.5 7.5 0 0 0 12 3z" fill="currentColor"/><circle cx="9" cy="11" r="1.9" fill="#1a0f0a"/><circle cx="15" cy="11" r="1.9" fill="#1a0f0a"/><path d="M10.5 19v-2M13.5 19v-2" stroke="#1a0f0a" stroke-width="1.3"/>',
  weight: '<path d="M9.5 6.5a2.5 2.5 0 1 1 5 0" fill="none" stroke="currentColor" stroke-width="1.9"/><path d="M6.5 8.5h11l2.6 11.5H3.9z" fill="currentColor"/>',
  tired: '<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="1.9"/><path d="M7.5 10.5h3M13.5 10.5h3M9 16c1.8-1.2 4.2-1.2 6 0" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" fill="none"/>',
  shield: '<path d="M12 2.8l7.5 2.8v5.6c0 5-3.3 8.6-7.5 10.2-4.2-1.6-7.5-5.2-7.5-10.2V5.6z" fill="currentColor"/>',
  boot: '<path d="M7 3h6v9l6.5 3.2c.9.5 1.5 1.4 1.5 2.4V20H4V3z" fill="currentColor"/>',
  lamp: '<path d="M9 4h6l1 2H8z" fill="currentColor"/><path d="M8 7h8v9a4 4 0 0 1-8 0z" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M12 10c1.4 1.5 1.4 3.4 0 4.6-1.4-1.2-1.4-3.1 0-4.6z" fill="currentColor"/>',
  hourglass: '<path d="M6.5 3h11M6.5 21h11M8 3c0 5 8 5 8 9s-8 4-8 9M16 3c0 5-8 5-8 9s8 4 8 9" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
  person: '<circle cx="12" cy="7.5" r="4" fill="currentColor"/><path d="M4 21c.6-4.6 3.8-7.2 8-7.2s7.4 2.6 8 7.2z" fill="currentColor"/>',
  book: '<path d="M3.5 5.5c3-.8 6-.6 8.5 1.2v13c-2.5-1.8-5.5-2-8.5-1.2zM20.5 5.5c-3-.8-6-.6-8.5 1.2v13c2.5-1.8 5.5-2 8.5-1.2z" fill="currentColor"/>',
  gear: '<path d="M10.3 2.5h3.4l.5 2.6 1.9.8 2.2-1.5 2.4 2.4-1.5 2.2.8 1.9 2.5.5v3.4l-2.5.5-.8 1.9 1.5 2.2-2.4 2.4-2.2-1.5-1.9.8-.5 2.6h-3.4l-.5-2.6-1.9-.8-2.2 1.5-2.4-2.4 1.5-2.2-.8-1.9-2.5-.5v-3.4l2.5-.5.8-1.9-1.5-2.2 2.4-2.4 2.2 1.5 1.9-.8z" fill="currentColor"/><circle cx="12" cy="12" r="3.3" fill="#1a0f0a"/>',
  map: '<path d="M3 6l6-2.5 6 2.5 6-2.5v14.5L15 20.5l-6-2.5L3 20.5z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M9 3.5v14.5M15 6v14.5" stroke="currentColor" stroke-width="1.6"/>',
  diamond: '<path d="M12 3.5 20.5 12 12 20.5 3.5 12z" fill="currentColor"/>',
  pin: '<path d="M12 21.5s-6.5-6.4-6.5-11.3a6.5 6.5 0 0 1 13 0c0 4.9-6.5 11.3-6.5 11.3z" fill="currentColor"/><circle cx="12" cy="10" r="2.4" fill="#1a0f0a"/>',
  plus: '<path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>',
  minus: '<path d="M5 12h14" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>',
  target: '<circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="12" cy="12" r="3" fill="currentColor"/><path d="M12 1.5v4M12 18.5v4M1.5 12h4M18.5 12h4" stroke="currentColor" stroke-width="1.8"/>',
  dice: '<rect x="3.5" y="3.5" width="17" height="17" rx="3.5" fill="none" stroke="currentColor" stroke-width="1.9"/><circle cx="8.3" cy="8.3" r="1.6" fill="currentColor"/><circle cx="15.7" cy="15.7" r="1.6" fill="currentColor"/><circle cx="12" cy="12" r="1.6" fill="currentColor"/><circle cx="15.7" cy="8.3" r="1.6" fill="currentColor"/><circle cx="8.3" cy="15.7" r="1.6" fill="currentColor"/>',
  rotate: '<path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M19.8 3.5v4.6h-4.6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
  face: '<circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" stroke-width="1.9"/><circle cx="9" cy="10.5" r="1.3" fill="currentColor"/><circle cx="15" cy="10.5" r="1.3" fill="currentColor"/><path d="M8.8 15c1.9 1.5 4.5 1.5 6.4 0" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" fill="none"/>',
  body: '<circle cx="12" cy="4.5" r="2.5" fill="currentColor"/><path d="M8 8.5h8l-1 6.5h-1.2l-.8 6.5h-2l-.8-6.5H9z" fill="currentColor"/>',
  download: '<path d="M12 4v11M7 10.5l5 5 5-5" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/><path d="M4.5 19.5h15" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"/>',
  upload: '<path d="M12 16V5M7 9.5l5-5 5 5" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/><path d="M4.5 19.5h15" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"/>',
  trash: '<path d="M5 7h14M10 4h4M7 7l1 13h8l1-13" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>',
  save: '<path d="M5 4h11l3 3v13H5z" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/><path d="M8 4v5h7V4M8 20v-6h8v6" fill="none" stroke="currentColor" stroke-width="1.7"/>',
  load: '<path d="M4 7h6l2 2h8v10H4z" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/>',
  help: '<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="1.9"/><path d="M9.3 9.4a2.8 2.8 0 1 1 3.9 2.6c-.8.4-1.2 1-1.2 1.9v.6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="12" cy="17.2" r="1.3" fill="currentColor"/>',
  play: '<path d="M7 4.5l12 7.5-12 7.5z" fill="currentColor"/>',
  door: '<path d="M6 21V4.5L16 3v18" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/><circle cx="13" cy="12.5" r="1.2" fill="currentColor"/><path d="M3.5 21h17" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/>',
  chest: '<path d="M3.5 10h17v9.5h-17z" fill="currentColor"/><path d="M3.5 10c0-3.3 2-5.5 5-5.5h7c3 0 5 2.2 5 5.5" fill="none" stroke="currentColor" stroke-width="1.9"/><rect x="10.5" y="11" width="3" height="4" rx=".6" fill="#1a0f0a"/>',
  scales: '<path d="M12 3.5v16M7 20.5h10M4.5 6.5h15" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/><path d="M6 7l-3 6.5a3 3 0 0 0 6 0zM18 7l-3 6.5a3 3 0 0 0 6 0z" fill="currentColor"/><circle cx="12" cy="4" r="1.6" fill="currentColor"/>',
  bell: '<path d="M4 9.5h3.5L13 5v14l-5.5-4.5H4z" fill="currentColor"/><path d="M16 9a4.2 4.2 0 0 1 0 6M18.5 6.5a7.8 7.8 0 0 1 0 11" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/>',
  hand: '<path d="M7 12V6.5a1.5 1.5 0 0 1 3 0V11V4.5a1.5 1.5 0 0 1 3 0V11V5.5a1.5 1.5 0 0 1 3 0V12.5V8.5a1.5 1.5 0 0 1 3 0v6.5c0 3.6-2.8 6.5-6.4 6.5h-.9c-2.2 0-3.7-.9-5-2.6L4.4 15c-.8-1-.6-2.3.4-2.9.9-.6 1.8-.3 2.2.4z" fill="currentColor"/>',
  // ── Helden & Gefahren ──
  sword: '<path d="M20.5 3.5l-1 4.6L9.6 18l-3.6-3.6L15.9 4.5z" fill="currentColor"/><path d="M4.2 13.3l6.5 6.5M5.8 18.2l-2.6 2.6" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',
  bow: '<path d="M6 3c7.5 3 12 9.5 15 15" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><path d="M6 3l15 15" stroke="currentColor" stroke-width="1" opacity=".8"/><path d="M3.5 20.5l12-12" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/><path d="M15.5 8.5l1.2-3.7 2.5 2.5zM3.5 20.5l.4-3 1.6 1z" fill="currentColor"/>',
  magic: '<path d="M10 2.5l1.6 4.9 4.9 1.6-4.9 1.6L10 15.5l-1.6-4.9L3.5 9l4.9-1.6z" fill="currentColor"/><path d="M18 12.5l.9 2.6 2.6.9-2.6.9-.9 2.6-.9-2.6-2.6-.9 2.6-.9zM6 16.5l.7 1.8 1.8.7-1.8.7L6 21.5l-.7-1.8-1.8-.7 1.8-.7z" fill="currentColor"/>',
  eye: '<path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z" fill="none" stroke="currentColor" stroke-width="1.9"/><circle cx="12" cy="12" r="3.3" fill="currentColor"/>',
  eye_off: '<path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z" fill="none" stroke="currentColor" stroke-width="1.9" opacity=".7"/><path d="M4 20L20 4" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',
  run: '<circle cx="15" cy="4.5" r="2.3" fill="currentColor"/><path d="M8.5 9.5l4-2 3 3 3 1M12.5 7.5l-2 6 3.5 2.5-1 5M10.5 13.5l-2.5 3.5H4.5" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/>',
  fist: '<path d="M6 9.5c0-1.4 1-2.5 2.3-2.5h8.4c1.8 0 3.3 1.5 3.3 3.3V14c0 3.6-2.9 6.5-6.5 6.5h-1.3C8.6 20.5 6 17.9 6 14.6z" fill="currentColor"/><path d="M9.5 7v4M13 7v4M16.5 7.3v3.7M6 13h5" stroke="#1a0f0a" stroke-width="1.3" opacity=".5" stroke-linecap="round"/>',
  potion: '<path d="M9.5 3h5v5.2c2.9 1 4.5 3.4 4.5 6.3a7 7 0 0 1-14 0c0-2.9 1.6-5.3 4.5-6.3z" fill="currentColor"/><path d="M8.5 3h7" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M7.3 14.5h9.4" stroke="#1a0f0a" stroke-width="1.2" opacity=".4"/>',
  level: '<path d="M5 13l7-6 7 6M5 19l7-6 7 6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/><path d="M8 4.5h8" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',
  xp: '<path d="M12 2.5l2.5 5.6 6 .6-4.5 4 1.3 5.9L12 15.5l-5.3 3.1L8 12.7 3.5 8.7l6-.6z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M12 7.5l1.2 2.7 2.9.3-2.2 1.9.6 2.9L12 13.8l-2.5 1.5.6-2.9-2.2-1.9 2.9-.3z" fill="currentColor"/>',
  coin: '<circle cx="12" cy="12" r="8.5" fill="currentColor"/><circle cx="12" cy="12" r="5.8" fill="none" stroke="#1a0f0a" stroke-width="1.2" opacity=".45"/>',
};

export function glyph(name: string, size = 18, cls = ''): string {
  const body = GLYPHS[name] ?? GLYPHS.info;
  return `<svg class="ui-glyph ${cls}" width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true">${body}</svg>`;
}

export function glyphEl(name: string, size = 18, cls = ''): HTMLElement {
  return fromHtml(`<span class="ui-glyph-wrap">${glyph(name, size, cls)}</span>`);
}

// ───────────────────────────── Sonstiges ─────────────────────────────

export function isTextInput(el: Element | null): boolean {
  if (!el) return false;
  const tag = el.tagName;
  if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (tag === 'INPUT') return true;
  return (el as HTMLElement).isContentEditable === true;
}

export function clamp(v: number, a: number, b: number): number {
  return Math.max(a, Math.min(b, v));
}

/** Absätze aus Text (Leerzeile trennt) */
export function paragraphs(text: string): string[] {
  return String(text ?? '')
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);
}
