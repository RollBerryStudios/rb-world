/**
 * Tastatur- und Mauseingabe. Hält gedrückte Tasten (KeyboardEvent.code) und sammelt Mausbewegungen
 * für die Kamera. Beim Verlust des Fokus oder beim Öffnen von Menüs werden alle Tasten gelöscht,
 * damit keine Bewegung „hängen bleibt“.
 */
export interface InputHandlers {
  keydown(e: KeyboardEvent): void;
  /** Klick (ohne Ziehen) auf die Spielfläche */
  click(x: number, y: number, button: number): void;
}

export class Input {
  private keys = new Set<string>();
  private mouseDX = 0;
  private mouseDY = 0;
  private wheel = 0;
  private leftDown = false;
  private rightDown = false;
  private dragDist = 0;
  private downX = 0;
  private downY = 0;
  mouseX = -1;
  mouseY = -1;
  /** Mauszeiger über der Spielfläche (nicht über UI) */
  pointerOverCanvas = false;
  enabled = true;

  constructor(private canvas: HTMLCanvasElement, private handlers: InputHandlers) {
    window.addEventListener('keydown', this.onKeyDown, { capture: false });
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', () => this.clear());
    document.addEventListener('visibilitychange', () => document.hidden && this.clear());
    canvas.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('pointermove', this.onPointerMove);
    canvas.addEventListener('pointerenter', () => (this.pointerOverCanvas = true));
    canvas.addEventListener('pointerleave', () => (this.pointerOverCanvas = false));
    canvas.addEventListener('wheel', this.onWheel, { passive: false });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  private onKeyDown = (e: KeyboardEvent) => {
    const t = e.target as HTMLElement | null;
    const typing = !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);
    if (!typing) this.keys.add(e.code);
    // Browser-Standardaktionen für Spieltasten unterdrücken
    if (!typing && (e.code === 'Space' || e.code === 'F1' || e.code === 'F5' || e.code === 'F9' || e.code.startsWith('Arrow') || e.code === 'Tab')) e.preventDefault();
    this.handlers.keydown(e);
  };

  private onKeyUp = (e: KeyboardEvent) => {
    this.keys.delete(e.code);
  };

  private onPointerDown = (e: PointerEvent) => {
    if (e.button === 0) this.leftDown = true;
    if (e.button === 2) this.rightDown = true;
    this.dragDist = 0;
    this.downX = e.clientX;
    this.downY = e.clientY;
    try {
      this.canvas.setPointerCapture(e.pointerId);
    } catch {
      /* ignorieren */
    }
  };

  private onPointerUp = (e: PointerEvent) => {
    const wasLeft = e.button === 0 && this.leftDown;
    if (e.button === 0) this.leftDown = false;
    if (e.button === 2) this.rightDown = false;
    if (wasLeft && this.dragDist < 5 && e.target === this.canvas) this.handlers.click(e.clientX, e.clientY, 0);
  };

  private onPointerMove = (e: PointerEvent) => {
    this.mouseX = e.clientX;
    this.mouseY = e.clientY;
    if (this.leftDown || this.rightDown) {
      this.dragDist = Math.max(this.dragDist, Math.hypot(e.clientX - this.downX, e.clientY - this.downY));
      if (this.rightDown || this.dragDist >= 5) {
        this.mouseDX += e.movementX;
        this.mouseDY += e.movementY;
      }
    }
  };

  private onWheel = (e: WheelEvent) => {
    e.preventDefault();
    this.wheel += Math.sign(e.deltaY) * Math.min(3, Math.abs(e.deltaY) / 60 || 1);
  };

  isDown(code: string): boolean {
    return this.enabled && this.keys.has(code);
  }

  any(...codes: string[]): boolean {
    return this.enabled && codes.some((c) => this.keys.has(c));
  }

  /** Mausbewegung seit dem letzten Aufruf (nur beim Ziehen/rechter Taste) */
  consumeMouse(): { dx: number; dy: number } {
    const r = { dx: this.enabled ? this.mouseDX : 0, dy: this.enabled ? this.mouseDY : 0 };
    this.mouseDX = this.mouseDY = 0;
    return r;
  }

  consumeWheel(): number {
    const w = this.enabled ? this.wheel : 0;
    this.wheel = 0;
    return w;
  }

  get dragging(): boolean {
    return this.rightDown || (this.leftDown && this.dragDist >= 5);
  }

  /** Alle Tasten/Mauszustände löschen (z. B. beim Öffnen eines Menüs) */
  clear(): void {
    this.keys.clear();
    this.mouseDX = this.mouseDY = 0;
    this.wheel = 0;
    this.leftDown = this.rightDown = false;
  }
}
