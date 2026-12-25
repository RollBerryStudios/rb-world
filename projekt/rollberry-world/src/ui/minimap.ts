import { h, setTip } from './dom';
import type { MapInfo } from './api';
import { keyOf } from '../systems/keymap';

/**
 * Übersichtskarte im HUD (Version 2.5): runder Ausschnitt der gezeichneten Karte um die Spielfigur, mit der
 * Blickrichtung nach oben. Zeigt Dächer, das Ziel des verfolgten Auftrags (am Rand, wenn es außerhalb liegt) und
 * die Nordrichtung. Ein Klick öffnet die große Karte.
 *
 * Gezeichnet wird nur bei Bewegung und höchstens rund zwölfmal je Sekunde; die Kartendaten (Auftragsziel,
 * Gebäude) werden einmal je Sekunde neu geholt.
 */

/** Sichtweite der Übersicht: Radius in Metern */
export const MINIMAP_RANGE = 42;
/** Kantenlänge in CSS-Pixeln (siehe `.hud-mini`) */
export const MINIMAP_SIZE = 148;

const TAU = Math.PI * 2;

/** Lage eines Weltpunkts auf der Übersicht (Pixel ab Mitte), Blickrichtung `heading` zeigt nach oben */
export function minimapOffset(dx: number, dz: number, heading: number, pxPerMeter: number): [number, number] {
  const a = heading + Math.PI;
  const cs = Math.cos(a), sn = Math.sin(a);
  return [(dx * cs - dz * sn) * pxPerMeter, (dx * sn + dz * cs) * pxPerMeter];
}

export class Minimap {
  readonly el: HTMLButtonElement;
  private readonly canvas: HTMLCanvasElement;
  private readonly g: CanvasRenderingContext2D | null;
  private readonly dpr: number;
  private info: MapInfo | null = null;
  private infoAt = -1e9;
  private drawnAt = -1e9;
  private last = { x: NaN, z: NaN, heading: NaN, yaw: NaN, interior: false };
  /** Quelle der Kartendaten (Spiel) */
  source: (() => MapInfo) | null = null;
  onOpen: () => void = () => {};

  constructor() {
    this.dpr = Math.min(2, Math.max(1, typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1));
    this.canvas = h('canvas', { class: 'hud-mini__map' });
    this.canvas.width = this.canvas.height = Math.round(MINIMAP_SIZE * this.dpr);
    this.g = this.canvas.getContext('2d');
    this.el = h('button', { class: 'hud-mini', type: 'button', 'aria-label': 'Karte öffnen' }, this.canvas, h('span', { class: 'hud-mini__ring' }));
    this.el.addEventListener('click', () => this.onOpen());
    this.label();
  }

  /** Hinweistext mit der gerade gültigen Taste */
  label(): void {
    setTip(this.el, `Umgebung – Blickrichtung oben, die Raute zeigt das Ziel des verfolgten Auftrags. Klick oder ${keyOf('map')}: große Karte`);
  }

  /** Daten beim nächsten Bild neu holen (z. B. nach Laden oder Ortswechsel) */
  invalidate(): void {
    this.infoAt = -1e9;
    this.drawnAt = -1e9;
  }

  /**
   * @param now Zeit in Millisekunden
   * @param x,z Standort (im Innenraum: Lage des Gebäudes)
   * @param heading Blickrichtung der Kamera (0 = Süden)
   * @param yaw Ausrichtung der Spielfigur
   */
  update(now: number, x: number, z: number, heading: number, yaw: number, interior: boolean): void {
    if (!this.g || !this.source) return;
    let fresh = false;
    if (now - this.infoAt > 1000 || !this.info) {
      this.info = this.source();
      this.infoAt = now;
      fresh = true;
    }
    const l = this.last;
    const moved = Math.abs(x - l.x) > 0.12 || Math.abs(z - l.z) > 0.12 || Math.abs(heading - l.heading) > 0.008 || Math.abs(yaw - l.yaw) > 0.03 || interior !== l.interior;
    if (!(fresh || (moved && now - this.drawnAt > 80))) return;
    this.drawnAt = now;
    l.x = x;
    l.z = z;
    l.heading = heading;
    l.yaw = yaw;
    l.interior = interior;
    this.draw(x, z, heading, yaw, interior);
  }

  private draw(x: number, z: number, heading: number, yaw: number, interior: boolean): void {
    const g = this.g!;
    const info = this.info!;
    const W = this.canvas.width;
    const c = W / 2;
    const u = this.dpr;
    const k = c / MINIMAP_RANGE; // Pixel je Meter
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, W, W);
    g.save();
    g.beginPath();
    g.arc(c, c, c, 0, TAU);
    g.clip();
    g.fillStyle = '#cdbb8e';
    g.fillRect(0, 0, W, W);
    g.translate(c, c);
    g.rotate(heading + Math.PI);
    g.scale(k, k);
    g.translate(-x, -z);
    const half = info.extent / 2;
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'high';
    try {
      g.drawImage(info.image, -half, -half, info.extent, info.extent);
    } catch {
      /* Bild noch nicht bereit */
    }
    // Dächer wie auf der großen Karte
    const reach = MINIMAP_RANGE + 16;
    g.lineWidth = (1.1 * u) / k;
    for (const b of info.buildings) {
      if (Math.abs(b.x - x) > reach || Math.abs(b.z - z) > reach) continue;
      g.save();
      g.translate(b.x, b.z);
      g.rotate(-b.rot);
      g.fillStyle = 'rgba(50, 36, 18, 0.24)';
      g.fillRect(-b.w / 2 + 0.6, -b.d / 2 + 0.6, b.w, b.d);
      g.fillStyle = b.enterable ? '#b9573c' : '#877b6c';
      g.fillRect(-b.w / 2, -b.d / 2, b.w, b.d);
      g.strokeStyle = '#3a2a1a';
      g.strokeRect(-b.w / 2, -b.d / 2, b.w, b.d);
      g.beginPath();
      if (b.w >= b.d) {
        g.moveTo(-b.w / 2, 0);
        g.lineTo(b.w / 2, 0);
      } else {
        g.moveTo(0, -b.d / 2);
        g.lineTo(0, b.d / 2);
      }
      g.strokeStyle = 'rgba(58, 42, 26, 0.5)';
      g.stroke();
      g.restore();
    }
    g.restore();

    // Rand abdunkeln (liest sich als Lupe); im Innenraum zusätzlich gedämpft
    g.save();
    g.beginPath();
    g.arc(c, c, c, 0, TAU);
    g.clip();
    const vg = g.createRadialGradient(c, c, c * 0.55, c, c, c);
    vg.addColorStop(0, 'rgba(40, 26, 12, 0)');
    vg.addColorStop(1, 'rgba(40, 26, 12, 0.42)');
    g.fillStyle = vg;
    g.fillRect(0, 0, W, W);
    if (interior) {
      g.fillStyle = 'rgba(30, 20, 10, 0.3)';
      g.fillRect(0, 0, W, W);
    }
    g.restore();

    // Norden am Rand
    {
      const [nx, ny] = minimapOffset(0, -1, heading, 1);
      const r = c - 10 * u;
      g.save();
      g.translate(c + nx * r, c + ny * r);
      g.beginPath();
      g.arc(0, 0, 7.5 * u, 0, TAU);
      g.fillStyle = 'rgba(28, 18, 10, 0.88)';
      g.fill();
      g.lineWidth = u;
      g.strokeStyle = 'rgba(214, 176, 92, 0.9)';
      g.stroke();
      g.fillStyle = '#f0d58c';
      g.font = `700 ${Math.round(9.5 * u)}px Georgia, serif`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('N', 0, 0.5 * u);
      g.restore();
    }

    // Ziel des verfolgten Auftrags: Raute; außerhalb der Sichtweite am Rand mit Richtungskeil
    const lim = c - 12 * u;
    for (const m of info.questMarkers) {
      let [sx, sy] = minimapOffset(m.x - x, m.z - z, heading, k);
      const d = Math.hypot(sx, sy);
      const out = d > lim;
      if (out) {
        sx *= lim / d;
        sy *= lim / d;
      }
      g.save();
      g.translate(c + sx, c + sy);
      if (out) {
        g.rotate(Math.atan2(sy, sx) + Math.PI / 2);
        g.beginPath();
        g.moveTo(0, -9.5 * u);
        g.lineTo(5 * u, -4.5 * u);
        g.lineTo(-5 * u, -4.5 * u);
        g.closePath();
        g.fillStyle = '#f4d47a';
        g.strokeStyle = '#2a1a0c';
        g.lineWidth = 1.2 * u;
        g.fill();
        g.stroke();
      }
      const r = (out ? 4.2 : 5.4) * u;
      g.beginPath();
      g.moveTo(0, -r);
      g.lineTo(r, 0);
      g.lineTo(0, r);
      g.lineTo(-r, 0);
      g.closePath();
      g.fillStyle = '#f4d47a';
      g.strokeStyle = '#2a1a0c';
      g.lineWidth = 1.5 * u;
      g.fill();
      g.stroke();
      g.restore();
    }

    // Spielfigur: Pfeil in der Mitte, zeigt in ihre Laufrichtung (oben = Blickrichtung der Kamera)
    g.save();
    g.translate(c, c);
    g.beginPath();
    g.arc(0, 0, 11 * u, 0, TAU);
    g.fillStyle = 'rgba(255, 255, 255, 0.2)';
    g.fill();
    g.rotate(heading - yaw);
    g.beginPath();
    g.moveTo(0, -8.5 * u);
    g.lineTo(5.8 * u, 6 * u);
    g.lineTo(0, 2.6 * u);
    g.lineTo(-5.8 * u, 6 * u);
    g.closePath();
    g.fillStyle = '#c0261c';
    g.strokeStyle = '#fff3d6';
    g.lineWidth = 1.4 * u;
    g.lineJoin = 'round';
    g.fill();
    g.stroke();
    g.restore();
  }
}
