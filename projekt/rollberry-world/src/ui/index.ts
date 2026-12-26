/**
 * Bedienoberfläche von „RollBerry World“ (Die Chroniken von Eichenfurt).
 * Einstieg: `createUI()` liefert den `UIController`; das Spiel ruft `mount(root, api)` auf.
 */
import '@fontsource/alegreya/latin-400.css';
import '@fontsource/alegreya/latin-400-italic.css';
import '@fontsource/alegreya/latin-500.css';
import '@fontsource/alegreya/latin-700.css';
import './css/base.css';
import './css/game.css';
import './css/windows.css';
import './css/start.css';

import type { SfxId } from '../engine/audio';
import type { QuestEvent } from '../systems/quests';
import type { DialogViewUI, HudData, NotifyKind, PanelId, PromptInfo, UIController, UIGameApi } from './api';
import { createCharacter } from './character';
import { createContainer } from './container';
import type { Layer, QuantityRequest, UICtx } from './ctx';
import { Creator } from './creator';
import { DialogLayer } from './dialog';
import { createDocument } from './document';
import { Tooltip, h, isTextInput } from './dom';
import { FloatLayer, type FloatKind } from './floats';
import { createHelp } from './help';
import { Hud, Notifier } from './hud';
import { createInventory } from './inventory';
import { createJournal } from './journal';
import { createLevelUp } from './levelup';
import { LoadingScreen } from './loading';
import { MainMenu } from './mainMenu';
import { createMap } from './map';
import { createConfirmLayer, createQuantityLayer, moveFocus } from './modal';
import { createPause } from './pause';
import { createSaves } from './saves';
import { createSettings } from './settings';
import { createSetup } from './setup';
import { createTrade } from './trade';
import { actionForCode, activeKeymap, type ActionId } from '../systems/keymap';

/** Fenster je Aktion der Tastenbelegung (systems/keymap.ts); Hilfe liegt fest auf F1 und – solange frei – auf H */
const PANEL_OF_ACTION: Partial<Record<ActionId, PanelId>> = { inventory: 'inventory', hero: 'character', journal: 'journal', map: 'map', levelup: 'levelup' };

class UIRoot implements UIController {
  private api!: UIGameApi;
  private root!: HTMLElement;
  private host!: HTMLDivElement;
  private layerHost!: HTMLDivElement;
  private fadeEl!: HTMLDivElement;
  private layers: Layer[] = [];
  private loading!: LoadingScreen;
  private menu!: MainMenu;
  private creator!: Creator;
  private hud!: Hud;
  private floats!: FloatLayer;
  private notes!: Notifier;
  private tooltip!: Tooltip;
  private ctx!: UICtx;
  private dialog: DialogLayer | null = null;
  private inGame = false;
  private lastBlocking = false;
  private switching = false;
  private layerOpenedAt = 0;
  private mounted = false;
  private fadeTimer = 0;
  private fadeResolve: (() => void) | null = null;
  private readonly onMouseDown = (e: MouseEvent) => {
    const t = e.target as HTMLElement | null;
    if (t && t.closest('button') && !isTextInput(t)) e.preventDefault();
  };
  private readonly onContextMenu = (e: MouseEvent) => {
    if (!isTextInput(e.target as Element)) e.preventDefault();
  };

  // ───────────────────────────── Aufbau ─────────────────────────────

  mount(root: HTMLElement, api: UIGameApi): void {
    if (this.mounted) this.unmountInternal();
    this.api = api;
    this.root = root;
    root.classList.add('ui-root');
    this.host = h('div', { class: 'ui' });
    root.appendChild(this.host);
    this.tooltip = new Tooltip(this.host);
    this.ctx = this.makeCtx();

    this.hud = new Hud(this.host);
    this.hud.onToast = (e) => this.toastSound(e);
    this.hud.onLevelUp = () => this.openLevelUp();
    this.hud.onUseAbility = (id) => this.useAbility(id);
    this.hud.mini.source = () => this.api.mapInfo();
    this.hud.mini.onOpen = () => this.togglePanel('map');
    this.floats = new FloatLayer(this.host);
    this.menu = new MainMenu(this.host, this.ctx, () => {
      try {
        this.api.enterCreator();
      } catch (err) {
        console.warn(err);
      }
      this.showCreator();
    });
    this.creator = new Creator(this.host, this.ctx, () => {
      try {
        this.api.leaveCreator();
      } catch (err) {
        console.warn(err);
      }
      this.showMainMenu();
    });
    this.layerHost = h('div', { class: 'ui-layers' });
    this.host.appendChild(this.layerHost);
    this.notes = new Notifier(this.host);
    this.fadeEl = h('div', { class: 'ui-fade' });
    this.host.appendChild(this.fadeEl);
    this.loading = new LoadingScreen(this.host);
    // Tooltip ganz oben
    this.host.appendChild(this.tooltip.el);

    this.host.addEventListener('mousedown', this.onMouseDown);
    this.host.addEventListener('contextmenu', this.onContextMenu);
    this.mounted = true;
    this.lastBlocking = false;
    this.applyHudSettings();
    this.syncMode();
  }

  private unmountInternal(): void {
    this.floats?.clear();
    for (const l of [...this.layers]) this.removeLayer(l, false);
    this.host?.removeEventListener('mousedown', this.onMouseDown);
    this.host?.removeEventListener('contextmenu', this.onContextMenu);
    this.tooltip?.dispose();
    this.host?.remove();
    this.mounted = false;
  }

  private makeCtx(): UICtx {
    return {
      api: this.api,
      root: this.root,
      tooltip: this.tooltip,
      pushLayer: (l) => this.pushLayer(l),
      removeLayer: (l) => this.removeLayer(l),
      hasLayer: (l) => this.layers.includes(l),
      confirm: (t, x, b, o) => this.confirmInternal(t, x, b, o),
      askQuantity: (req) => this.askQuantity(req),
      notify: (t, k) => this.notify(t, k),
      openSubPanel: (id) => this.openSubPanel(id),
      switchPanel: (id) => this.switchPanel(id),
      sound: (id) => this.sound(id),
      isInGame: () => this.inGame,
      settingsChanged: () => this.applyHudSettings(),
      hud: () => this.hud?.last ?? null,
      isNoticed: () => !!this.hud?.last?.noticed,
    };
  }

  private sound(id: SfxId): void {
    try {
      this.api.playSound(id);
    } catch {
      /* Klang optional */
    }
  }

  private toastSound(e: QuestEvent): void {
    this.sound(e.type === 'started' ? 'quest_start' : e.type === 'completed' ? 'quest_complete' : 'quest_update');
  }

  private applyHudSettings(): void {
    try {
      const s = this.api.getSettings();
      this.hud.applySettings(s);
    } catch {
      /* ignorieren */
    }
  }

  private syncMode(): void {
    this.root.classList.toggle('ui-mode-game', this.inGame && !this.menu.visible && !this.creator.visible);
    this.root.classList.toggle('ui-mode-menu', this.menu.visible || this.creator.visible || !this.inGame);
    // Gesprächsmodus nur, solange das Gespräch die oberste Ebene ist (HUD-Anzeigen bleiben darüber sichtbar)
    this.root.classList.toggle('ui-has-dialog', this.layers.length > 0 && this.layers[this.layers.length - 1].kind === 'dialog');
    this.root.classList.toggle('ui-has-modal', this.layers.length > 0);
    // Auftragskarten und Ortsbanner warten, solange ein Gespräch oder Fenster offen ist
    this.hud.setHold(this.layers.length > 0);
  }

  // ───────────────────────────── Ebenen ─────────────────────────────

  private pushLayer(l: Layer): void {
    const active = document.activeElement as HTMLElement | null;
    if (active && active !== document.body && !l.el.contains(active)) active.blur?.();
    this.tooltip.hide();
    this.layers.push(l);
    this.layerHost.appendChild(l.el);
    if (!this.switching) {
      l.el.classList.add('is-entering');
      requestAnimationFrame(() => requestAnimationFrame(() => l.el.classList.remove('is-entering')));
    }
    this.layerOpenedAt = performance.now();
    if (l.kind === 'panel' || l.kind === 'trade' || l.kind === 'container') this.sound('ui_open');
    else if (l.kind === 'document') this.sound('page');
    this.updateStack();
  }

  private removeLayer(l: Layer, sound = true): void {
    const i = this.layers.indexOf(l);
    if (i < 0) return;
    this.layers.splice(i, 1);
    if (l === this.dialog) this.dialog = null;
    try {
      l.dispose?.();
    } catch (err) {
      console.warn(err);
    }
    const active = document.activeElement as HTMLElement | null;
    if (active && l.el.contains(active)) active.blur?.();
    l.el.remove();
    this.tooltip.hide();
    if (sound && (l.kind === 'panel' || l.kind === 'trade' || l.kind === 'container' || l.kind === 'document')) this.sound('ui_close');
    this.updateStack();
  }

  /** Verdeckte Panels ausblenden, Modus-Klassen und onModalChanged aktualisieren */
  private updateStack(): void {
    const n = this.layers.length;
    for (let i = 0; i < n; i++) {
      const l = this.layers[i];
      let covered = false;
      for (let j = i + 1; j < n; j++) {
        if (this.layers[j].kind !== 'confirm' && this.layers[j].kind !== 'dialog') covered = true;
      }
      l.el.classList.toggle('is-covered', covered && l.kind !== 'dialog');
      l.el.classList.toggle('is-top', i === n - 1);
    }
    this.syncMode();
    this.updateModal();
  }

  private updateModal(): void {
    if (!this.mounted) return;
    const b = this.isBlockingInput();
    if (b !== this.lastBlocking) {
      this.lastBlocking = b;
      try {
        this.api.onModalChanged(b);
      } catch (err) {
        console.warn(err);
      }
    }
  }

  private closeAllLayers(callApi: boolean): void {
    for (const l of [...this.layers].reverse()) {
      if (!this.layers.includes(l)) continue;
      if (callApi && l.kind !== 'panel' && l.kind !== 'confirm') {
        l.requestClose();
        if (this.layers.includes(l)) this.removeLayer(l, false);
      } else this.removeLayer(l, false);
    }
  }

  private makePanel(id: PanelId): Layer {
    switch (id) {
      case 'inventory':
        return createInventory(this.ctx);
      case 'character':
        return createCharacter(this.ctx);
      case 'journal':
        return createJournal(this.ctx);
      case 'map':
        return createMap(this.ctx);
      case 'settings':
        return createSettings(this.ctx);
      case 'saves':
        return createSaves(this.ctx);
      case 'help':
        return createHelp(this.ctx);
      case 'pause':
        return createPause(this.ctx);
      case 'levelup':
        return createLevelUp(this.ctx);
      case 'setup':
        return createSetup(this.ctx);
      default:
        return createHelp(this.ctx);
    }
  }

  /** Wechsel zwischen den Spielfenstern: ohne erneutes Einblenden, damit nur der Inhalt wechselt */
  private switchPanel(id: PanelId): void {
    this.switching = true;
    this.openPanel(id);
    this.switching = false;
  }

  private openSubPanel(id: PanelId): void {
    const existing = this.layers.find((l) => l.kind === 'panel' && l.id === id);
    if (existing) {
      existing.refresh?.();
      return;
    }
    this.pushLayer(this.makePanel(id));
  }

  private confirmInternal(title: string, text: string, buttons: string[], opts?: { danger?: number }): Promise<number> {
    return new Promise<number>((resolve) => {
      if (!this.mounted) {
        resolve(Math.max(0, buttons.length - 1));
        return;
      }
      this.pushLayer(createConfirmLayer(this.ctx, title, text, buttons, resolve, opts));
    });
  }

  private askQuantity(req: QuantityRequest): Promise<number | null> {
    return new Promise<number | null>((resolve) => this.pushLayer(createQuantityLayer(this.ctx, req, resolve)));
  }

  // ───────────────────────────── UIController ─────────────────────────────

  showLoading(progress: number, text: string): void {
    if (!this.mounted) return;
    this.loading.show(progress, text);
    this.updateModal();
  }

  hideLoading(): void {
    if (!this.mounted) return;
    this.loading.hide();
    this.updateModal();
  }

  showMainMenu(): void {
    if (!this.mounted) return;
    this.closeAllLayers(false);
    this.creator.hide();
    this.hud.setPrompt(null);
    this.menu.show();
    this.syncMode();
    this.updateModal();
  }

  hideMainMenu(): void {
    if (!this.mounted) return;
    if (this.menu.visible) {
      // Vom Hauptmenü aus geöffnete Fenster (Laden, Einstellungen, Steuerung) mit schließen
      for (const l of [...this.layers]) if (l.kind === 'panel' || l.kind === 'confirm') this.removeLayer(l, false);
    }
    this.menu.hide();
    this.syncMode();
    this.updateModal();
  }

  showCreator(): void {
    if (!this.mounted) return;
    this.closeAllLayers(false);
    this.menu.hide();
    this.creator.show();
    this.syncMode();
    this.updateModal();
  }

  enterGame(): void {
    if (!this.mounted) return;
    this.inGame = true;
    this.closeAllLayers(false);
    this.menu.hide();
    this.creator.hide();
    this.applyHudSettings();
    this.hud.show();
    this.syncMode();
    this.updateModal();
  }

  leaveGame(): void {
    if (!this.mounted) return;
    this.inGame = false;
    this.floats.clear();
    this.closeAllLayers(false);
    this.dialog = null;
    this.hud.hide();
    this.syncMode();
    this.updateModal();
  }

  isBlockingInput(): boolean {
    if (!this.mounted) return false;
    return this.loading.visible || this.menu.visible || this.creator.visible || this.layers.length > 0;
  }

  openDialog(view: DialogViewUI): void {
    if (!this.mounted) return;
    if (this.dialog && this.layers.includes(this.dialog)) {
      this.dialog.update(view);
      return;
    }
    this.dialog = new DialogLayer(this.ctx, view);
    this.pushLayer(this.dialog);
  }

  updateDialog(view: DialogViewUI): void {
    if (!this.mounted) return;
    if (this.dialog && this.layers.includes(this.dialog)) this.dialog.update(view);
    else this.openDialog(view);
  }

  closeDialog(): void {
    if (!this.mounted) return;
    if (this.dialog) {
      const d = this.dialog;
      this.dialog = null;
      this.removeLayer(d, false);
    }
  }

  openTrade(merchantId: string): void {
    if (!this.mounted) return;
    for (const l of this.layers.filter((x) => x.kind === 'trade')) this.removeLayer(l, false);
    this.pushLayer(createTrade(this.ctx, merchantId));
  }

  openContainer(chestId: string, title: string): void {
    if (!this.mounted) return;
    for (const l of this.layers.filter((x) => x.kind === 'container')) this.removeLayer(l, false);
    this.pushLayer(createContainer(this.ctx, chestId, title));
  }

  openDocument(title: string, text: string, kind: 'sign' | 'board' | 'book' | 'tablet' | 'letter'): void {
    if (!this.mounted) return;
    for (const l of this.layers.filter((x) => x.kind === 'document')) this.removeLayer(l, false);
    this.pushLayer(createDocument(this.ctx, title, text, kind));
  }

  openPanel(panel: PanelId): void {
    if (!this.mounted) return;
    const existing = this.layers.find((l) => l.kind === 'panel' && l.id === panel);
    if (existing) {
      // Darüberliegende Panels schließen, vorhandenes auffrischen
      const idx = this.layers.indexOf(existing);
      for (const l of this.layers.slice(idx + 1).reverse()) if (l.kind === 'panel') this.removeLayer(l, false);
      existing.refresh?.();
      return;
    }
    for (const l of [...this.layers].reverse()) if (l.kind === 'panel') this.removeLayer(l, false);
    this.pushLayer(this.makePanel(panel));
  }

  togglePanel(panel: PanelId): void {
    if (!this.mounted) return;
    const existing = this.layers.find((l) => l.kind === 'panel' && l.id === panel);
    if (existing) {
      for (const l of [...this.layers].reverse()) if (l.kind === 'panel') this.removeLayer(l, l === existing);
      return;
    }
    this.openPanel(panel);
  }

  closeAll(): void {
    if (!this.mounted) return;
    this.closeAllLayers(true);
  }

  confirm(title: string, text: string, buttons: string[]): Promise<number> {
    return this.confirmInternal(title, text, buttons);
  }

  setPrompt(p: PromptInfo | null): void {
    if (!this.mounted) return;
    // Bei offenen Fenstern blendet CSS den Hinweis aus; er bleibt gespeichert und erscheint danach wieder
    this.hud.setPrompt(p);
  }

  notify(text: string, kind: NotifyKind = 'info'): void {
    if (!this.mounted) return;
    this.notes.notify(String(text ?? ''), kind);
  }

  questEvent(e: QuestEvent): void {
    if (!this.mounted) return;
    this.hud.questEvent(e);
    for (const l of this.layers) if (l.kind === 'panel' && l.id === 'journal') l.refresh?.();
  }

  updateHud(d: HudData): void {
    if (!this.mounted) return;
    this.hud.update(d);
  }

  refresh(): void {
    if (!this.mounted) return;
    for (const l of [...this.layers]) {
      try {
        l.refresh?.();
      } catch (err) {
        console.warn('Aktualisieren fehlgeschlagen', err);
      }
    }
    if (this.menu.visible && !this.layers.length) this.menu.render();
    this.applyHudSettings();
  }

  fade(toBlack: boolean, ms = 400): Promise<void> {
    if (!this.mounted) return Promise.resolve();
    window.clearTimeout(this.fadeTimer);
    this.fadeResolve?.();
    this.fadeResolve = null;
    const dur = Math.max(0, ms);
    this.fadeEl.style.transitionDuration = `${dur}ms`;
    void this.fadeEl.offsetWidth;
    this.fadeEl.classList.toggle('is-black', toBlack);
    return new Promise<void>((resolve) => {
      this.fadeResolve = resolve;
      this.fadeTimer = window.setTimeout(() => {
        this.fadeResolve = null;
        resolve();
      }, dur + 20);
    });
  }

  banner(title: string, sub?: string): void {
    if (!this.mounted) return;
    this.hud.banner(title, sub);
  }

  floatText(text: string, kind: 'damage' | 'heal' | 'info' | 'xp', screen: { x: number; y: number }): void {
    if (!this.mounted || !screen) return;
    this.floats.show(String(text ?? ''), kind as FloatKind, screen);
  }

  // ───────────────────────────── Held ─────────────────────────────

  /** Klick auf die Fähigkeitenleiste (Tasten 1–6 behandelt das Spiel selbst) */
  private useAbility(id: string): void {
    if (!this.inGame || this.isBlockingInput()) return;
    let r;
    try {
      r = this.api.useAbility(id);
    } catch (err) {
      console.warn(err);
      return;
    }
    if (!r.ok) {
      this.sound('ui_error');
      this.notify(r.reason, 'warning');
    }
  }

  /** Stufenaufstieg öffnen, sofern möglich (sonst Hinweis) */
  private openLevelUp(): void {
    let ready = false;
    try {
      ready = !!this.api.levelUpPreview();
    } catch (err) {
      console.warn(err);
    }
    if (!ready) {
      const last = this.hud.last;
      this.sound('ui_error');
      this.notify(last && last.xpNext === null ? 'Du hast die höchste Stufe erreicht.' : 'Du hast noch nicht genug Erfahrung für die nächste Stufe.', 'info');
      return;
    }
    if (this.hud.last?.noticed) {
      this.sound('ui_error');
      this.notify('Nicht jetzt – du wirst verfolgt! Bring dich erst in Sicherheit.', 'warning');
      return;
    }
    this.openPanel('levelup');
  }

  handleKey(e: KeyboardEvent): boolean {
    if (!this.mounted) return false;
    const key = e.key;
    const active = document.activeElement as HTMLElement | null;
    // Regler und Auswahllisten sind keine Textfelder, und der Controller (Tastendruck aus dem Skript) tippt nicht:
    // dort gehen die Pfeiltasten an moveFocus, sonst käme man mit ihm nicht weiter
    const inField = e.isTrusted && !!active && isTextInput(active) && this.host.contains(active) && !(active instanceof HTMLSelectElement) && (active as HTMLInputElement).type !== 'range';
    const top = this.layers[this.layers.length - 1];

    if (key === 'Escape') {
      e.preventDefault();
      if (inField) active!.blur();
      if (e.repeat) return true;
      if (this.loading.visible) return true;
      if (top) {
        top.requestClose();
        return true;
      }
      if (this.creator.visible || this.menu.visible) return true;
      if (this.inGame) {
        this.openPanel('pause');
        return true;
      }
      return false;
    }

    if (inField) {
      if (key === 'Enter' && top?.onKey?.(e)) {
        e.preventDefault();
        return true;
      }
      // Tippen im Textfeld: keine Tastenkürzel auslösen, das Spiel ignoriert die Taste
      return true;
    }

    if (this.loading.visible) return true;

    const blocking = this.isBlockingInput();
    // Fokussierter Knopf: Enter/Leertaste lösen nativ einen Klick aus
    if ((key === 'Enter' || key === ' ') && active instanceof HTMLButtonElement && this.host.contains(active)) {
      if (blocking) {
        // Vom Controller kommt der Tastendruck aus dem Skript, dann klickt der Browser nicht von selbst
        if (!e.isTrusted) active.click();
        return true;
      }
      active.blur();
    }
    if (!blocking && active && active !== document.body && this.host.contains(active)) active.blur();

    if (top) {
      // Gleicher Tastendruck, der das Fenster geöffnet hat, soll es nicht sofort bedienen
      if (performance.now() - this.layerOpenedAt < 180 && (e.code === activeKeymap().interact || key === 'Enter' || key === ' ')) return true;
      if (top.onKey?.(e)) {
        e.preventDefault();
        return true;
      }
      // Fenster ohne eigene Pfeiltasten: die Auswahl wandert durch die Knöpfe
      if (moveFocus(top.el, key)) {
        e.preventDefault();
        return true;
      }
    } else if (this.menu.visible) {
      if (this.menu.onKey(e)) {
        e.preventDefault();
        return true;
      }
    } else if (this.creator.visible) {
      if (this.creator.onKey(e)) {
        e.preventDefault();
        return true;
      }
    }

    const act = actionForCode(activeKeymap(), e.code);
    const pid: PanelId | undefined = (act ? PANEL_OF_ACTION[act] : undefined) ?? (key === 'F1' || (!act && e.code === 'KeyH') ? 'help' : undefined);
    if (pid && !e.ctrlKey && !e.altKey && !e.metaKey) {
      if (key === 'F1') e.preventDefault();
      if (e.repeat) return blocking || key === 'F1';
      const modalOpen = this.layers.some((l) => l.kind !== 'panel');
      if (this.inGame && !this.menu.visible && !this.creator.visible && !modalOpen) {
        e.preventDefault();
        const isOpen = this.layers.some((l) => l.kind === 'panel' && l.id === pid);
        if (!isOpen && pid === 'levelup') {
          this.openLevelUp();
          return true;
        }
        this.togglePanel(pid);
        return true;
      }
      if (key === 'F1' && this.menu.visible && !this.layers.length) {
        this.openSubPanel('help');
        return true;
      }
      return blocking || key === 'F1';
    }
    // Solange ein Fenster/Menü offen ist, gehört die Tastatur der Oberfläche (keine Spielsteuerung)
    return blocking;
  }
}

export function createUI(): UIController {
  return new UIRoot();
}

export type { UIController, UIGameApi } from './api';
