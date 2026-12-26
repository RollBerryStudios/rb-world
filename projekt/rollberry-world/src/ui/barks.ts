/**
 * Sprechblasen-Schicht für Zurufe der Bewohner (eigenständig, ohne three.js).
 * Das Spiel liefert pro Bild die Bildschirmposition über dem Kopf (CSS-Pixel des Fensters) oder null
 * (hinter der Kamera / zu weit / verdeckt). Blasen blenden weich ein und aus, skalieren leicht mit der
 * Entfernung und bleiben innerhalb des Bildschirms. Aussehen: css/game.css (`.ui-bark`).
 */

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
