/**
 * Schwebende Texte über der Spielszene: Schaden (rot), Heilung (grün), Erfahrung (gold), Hinweise.
 * Die Bildschirmposition kommt vom Spiel (projizierte Weltposition in CSS-Pixeln des Fensters).
 */
import { h, uiScale } from './dom';

export type FloatKind = 'damage' | 'heal' | 'info' | 'xp';

const LIFETIME: Record<FloatKind, number> = { damage: 1500, heal: 1600, info: 1700, xp: 2100 };

export class FloatLayer {
  readonly el: HTMLDivElement;
  private last = { x: 0, y: 0, t: 0, n: 0 };
  /** UI-Maßstab zwischengespeichert: das Messen erzwingt Layout – höchstens einmal je Sekunde neu */
  private scale = 1;
  private scaleAt = -Infinity;

  constructor(host: HTMLElement) {
    this.el = h('div', { class: 'ui-floats', 'aria-hidden': 'true' });
    host.appendChild(this.el);
  }

  show(text: string, kind: FloatKind, screen: { x: number; y: number }): void {
    if (!text || !Number.isFinite(screen.x) || !Number.isFinite(screen.y)) return;
    const k: FloatKind = LIFETIME[kind] ? kind : 'info';
    // Mehrere Texte kurz hintereinander an derselben Stelle stapeln sich, statt sich zu überdecken
    const now = performance.now();
    if (now - this.scaleAt > 1000) {
      this.scale = uiScale(this.el);
      this.scaleAt = now;
    }
    const scale = this.scale;
    const near = Math.hypot(screen.x - this.last.x, screen.y - this.last.y) < 40 && now - this.last.t < 450;
    const n = near ? Math.min(4, this.last.n + 1) : 0;
    const stack = n * 24;
    this.last = { x: screen.x, y: screen.y, t: now, n };
    const jitter = (Math.random() - 0.5) * 18;
    const el = h('div', { class: `ui-float ui-float--${k}` }, h('span', { class: 'ui-float__text', text }));
    el.style.left = `${(screen.x / scale + jitter).toFixed(1)}px`;
    el.style.top = `${((screen.y - stack) / scale).toFixed(1)}px`;
    this.el.appendChild(el);
    while (this.el.childElementCount > 24) this.el.firstElementChild?.remove();
    window.setTimeout(() => el.remove(), LIFETIME[k]);
  }

  clear(): void {
    this.el.replaceChildren();
  }
}
