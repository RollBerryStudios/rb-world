/**
 * Gemeinsame Typen der UI-Module (Ebenenstapel und UI-Kontext).
 */
import type { SfxId } from '../engine/audio';
import type { HudData, NotifyKind, PanelId, UIGameApi } from './api';
import type { Tooltip } from './dom';

export type LayerKind = 'panel' | 'dialog' | 'trade' | 'container' | 'document' | 'confirm';

/** Ein modales Fenster im Ebenenstapel */
export interface Layer {
  kind: LayerKind;
  /** Panel-ID bzw. Art */
  id: string;
  el: HTMLElement;
  /** Inhalt aus dem Spielzustand neu zeichnen */
  refresh?(): void;
  /** Tastendruck, solange diese Ebene oben liegt. true = verbraucht. */
  onKey?(e: KeyboardEvent): boolean;
  /** Schließen auf Wunsch des Spielers (Esc, ×-Knopf): ruft ggf. die API und entfernt die Ebene */
  requestClose(): void;
  /** Aufräumen (Listener, Animationen) – wird beim Entfernen aufgerufen */
  dispose?(): void;
}

export interface QuantityRequest {
  title: string;
  text?: string;
  max: number;
  initial?: number;
  confirmLabel: string;
  itemId?: string;
}

export interface UICtx {
  api: UIGameApi;
  root: HTMLElement;
  tooltip: Tooltip;
  /** Ebene oben auf den Stapel legen (DOM einhängen) */
  pushLayer(l: Layer): void;
  /** Ebene entfernen (dispose + DOM aushängen) */
  removeLayer(l: Layer): void;
  /** Liegt die Ebene noch im Stapel? */
  hasLayer(l: Layer): boolean;
  confirm(title: string, text: string, buttons: string[], opts?: { danger?: number }): Promise<number>;
  askQuantity(req: QuantityRequest): Promise<number | null>;
  notify(text: string, kind?: NotifyKind): void;
  /** Panel über dem aktuellen öffnen (z. B. Einstellungen aus dem Pausenmenü) */
  openSubPanel(id: PanelId): void;
  /** Zu einem anderen Spielfenster wechseln (Kopfzeile von Inventar, Held, Tagebuch, Karte) */
  switchPanel(id: PanelId): void;
  sound(id: SfxId): void;
  isInGame(): boolean;
  /** Einstellungen wurden geändert (HUD aktualisiert Kompass/FPS) */
  settingsChanged(): void;
  /** Zuletzt angezeigte Spielwerte (Ort, Uhrzeit, Gold …) */
  hud(): HudData | null;
  /** Wird der Held gerade von Kreaturen verfolgt? (letzter HUD-Stand) */
  isNoticed(): boolean;
}
