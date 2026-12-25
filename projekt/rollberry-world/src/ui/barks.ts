/**
 * Sprechblasen-Schicht für Zurufe der Bewohner (eigenständig, ohne three.js).
 * Das Spiel liefert pro Bild die Bildschirmposition über dem Kopf (CSS-Pixel des Fensters) oder null
 * (hinter der Kamera / zu weit / verdeckt). Blasen blenden weich ein und aus, skalieren leicht mit der
 * Entfernung und bleiben innerhalb des Bildschirms.
 */

const CSS = `
.ui-barks { position: fixed; inset: 0; pointer-events: none; z-index: 6; overflow: hidden; }
.ui-bark { position: absolute; left: 0; top: 0; max-width: 250px; padding: 6px 12px 7px; border-radius: 12px;
  background: linear-gradient(180deg, rgba(250, 242, 222, 0.96), rgba(234, 220, 190, 0.96));
  color: var(--ink, #3a2a1a); font: italic 500 15px/1.3 var(--font-body, 'Alegreya', Georgia, serif);
  box-shadow: 0 3px 10px rgba(20, 12, 4, 0.35), inset 0 0 0 1px rgba(143, 110, 44, 0.45);
  transform-origin: 50% 100%; opacity: 0; transition: opacity 0.28s ease; will-change: transform, opacity;
  text-align: center; text-wrap: balance; white-space: normal; }
.ui-bark::after { content: ''; position: absolute; left: var(--tail, 50%); bottom: -7px; width: 14px; height: 14px; margin-left: -7px;
  background: rgba(236, 222, 193, 0.96); transform: rotate(45deg); box-shadow: 1px 1px 0 rgba(143, 110, 44, 0.45); border-radius: 0 0 3px 0; }
.ui-bark--on { opacity: 1; }
.ui-bark__name { display: block; font: 600 10.5px/1.2 var(--font-head, 'Cinzel', Georgia, serif); letter-spacing: 0.06em; font-style: normal;
  color: var(--gold-lo, #8f6e2c); margin-bottom: 2px; text-transform: uppercase; }
`;

let cssInjected = false;
function injectCss(): void {
  if (cssInjected || typeof document === 'undefined') return;
  cssInjected = true;
  const st = document.createElement('style');
  st.dataset.module = 'barks';
  st.textContent = CSS;
  document.head.appendChild(st);
}

export interface BarkAnchor {
  /** CSS-Pixel im Fenster (Kopfposition) */
  x: number;
  y: number;
  /** Entfernung zur Kamera in m */
  dist: number;
  /** verdeckt (z. B. hinter Wand) → ausblenden */
  occluded?: boolean;
}

interface Bubble {
  key: string;
  el: HTMLDivElement;
  textEl: HTMLSpanElement;
  remaining: number;
  shown: boolean;
  w: number;
  h: number;
  /** zuletzt geschriebene Stilwerte (nur Änderungen schreiben) */
  tf: string;
  tail: string;
}

export class BarkLayer {
  readonly el: HTMLDivElement;
  private bubbles = new Map<string, Bubble>();
  /** ab dieser Entfernung (m) wird ausgeblendet */
  maxDistance = 22;
  /** Name über dem Text zeigen */
  showNames = true;

  constructor(host: HTMLElement = document.body) {
    injectCss();
    this.el = document.createElement('div');
    this.el.className = 'ui-barks';
    this.el.setAttribute('aria-live', 'polite');
    host.appendChild(this.el);
  }

  /** Zeigt (oder ersetzt) die Sprechblase für `key` (z. B. NPC-ID) für `duration` Sekunden */
  show(key: string, text: string, opts: { duration?: number; name?: string } = {}): void {
    let b = this.bubbles.get(key);
    if (!b) {
      const el = document.createElement('div');
      el.className = 'ui-bark';
      el.style.transformOrigin = '0 0';
      const textEl = document.createElement('span');
      el.appendChild(textEl);
      this.el.appendChild(el);
      b = { key, el, textEl, remaining: 0, shown: false, w: 0, h: 0, tf: '', tail: '' };
      this.bubbles.set(key, b);
    }
    b.el.querySelector('.ui-bark__name')?.remove();
    if (opts.name && this.showNames) {
      const n = document.createElement('span');
      n.className = 'ui-bark__name';
      n.textContent = opts.name;
      b.el.insertBefore(n, b.textEl);
    }
    b.textEl.textContent = text;
    b.remaining = Math.max(1, opts.duration ?? 4);
    b.w = b.el.offsetWidth;
    b.h = b.el.offsetHeight;
  }

  hide(key: string): void {
    const b = this.bubbles.get(key);
    if (b) b.remaining = Math.min(b.remaining, 0.001);
  }

  clear(): void {
    for (const b of this.bubbles.values()) b.el.remove();
    this.bubbles.clear();
  }

  get count(): number {
    return this.bubbles.size;
  }

  /** Pro Bild: positioniert und blendet die Blasen. */
  update(dt: number, locate: (key: string) => BarkAnchor | null): void {
    if (this.bubbles.size === 0) return;
    const vw = window.innerWidth, vh = window.innerHeight;
    // Map-Iteration verträgt das Entfernen des aktuellen Eintrags (kein Hilfsarray pro Bild)
    for (const b of this.bubbles.values()) {
      b.remaining -= dt;
      if (b.remaining <= -0.4) {
        b.el.remove();
        this.bubbles.delete(b.key);
        continue;
      }
      const a = b.remaining > 0 ? locate(b.key) : null;
      const visible = !!a && !a.occluded && a.dist < this.maxDistance && Number.isFinite(a.x) && Number.isFinite(a.y);
      if (visible !== b.shown) {
        b.shown = visible;
        b.el.classList.toggle('ui-bark--on', visible);
      }
      if (!a || !visible) continue;
      const scale = Math.max(0.72, Math.min(1.05, 1.15 - a.dist * 0.022));
      if (!b.w) {
        b.w = b.el.offsetWidth;
        b.h = b.el.offsetHeight;
      }
      const w = b.w * scale, h = b.h * scale;
      // über dem Kopf, innerhalb des Bildschirms halten; Spitze zeigt weiter auf den Kopf
      const left = Math.min(vw - w - 8, Math.max(8, a.x - w / 2));
      const top = Math.min(vh - h - 16, Math.max(8, a.y - h - 14 * scale));
      const tail = Math.min(w - 14, Math.max(14, a.x - left)) / scale;
      const tl = `${tail.toFixed(0)}px`;
      if (tl !== b.tail) {
        b.tail = tl;
        b.el.style.setProperty('--tail', tl);
      }
      const tf = `translate(${left.toFixed(1)}px, ${top.toFixed(1)}px) scale(${scale.toFixed(3)})`;
      if (tf !== b.tf) {
        b.tf = tf;
        b.el.style.transform = tf;
      }
    }
  }

  dispose(): void {
    this.clear();
    this.el.remove();
  }
}
