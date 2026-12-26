/**
 * Hauptmenü über dem lebendigen 3D-Hintergrund: Titel und eine Liste, sonst nichts.
 */
import type { UICtx } from './ctx';
import { h } from './dom';
import { moveFocus } from './modal';

/** Zeile eines Menüs (Hauptmenü, Pause); `key` steht als Taste am Zeilenende */
export function menuItem(label: string, fn: () => void, key?: string): HTMLButtonElement {
  const b = h('button', { class: 'mm__item', type: 'button', role: 'menuitem' }, h('span', { text: label }), key ? h('span', { class: 'mm__key', text: key }) : null);
  b.addEventListener('click', () => fn());
  return b;
}

export class MainMenu {
  readonly el: HTMLDivElement;
  private readonly list: HTMLDivElement;
  private readonly msg: HTMLDivElement;
  private readonly version: HTMLDivElement;
  private busy = false;
  visible = false;

  constructor(host: HTMLElement, private readonly ctx: UICtx, private readonly onNewGame: () => void) {
    this.list = h('div', { class: 'mm__list', role: 'menu' });
    this.msg = h('div', { class: 'mm__msg', role: 'alert' });
    this.version = h('div', { class: 'mm__version' });
    this.el = h(
      'div',
      { class: 'scr-menu' },
      h('div', { class: 'mm__column' }, h('h1', { class: 'mm__title', text: 'RollBerry World' }), h('p', { class: 'mm__sub', text: 'Die Chroniken von Eichenfurt' }), this.list, this.msg),
      this.version,
    );
    this.el.style.display = 'none';
    host.appendChild(this.el);
  }

  show(): void {
    this.visible = true;
    this.busy = false;
    this.el.style.display = '';
    this.render();
  }

  hide(): void {
    this.visible = false;
    this.el.style.display = 'none';
    this.clearError();
  }

  onKey(e: KeyboardEvent): boolean {
    return moveFocus(this.list, e.key);
  }

  render(): void {
    const api = this.ctx.api;
    this.version.textContent = `Version ${api.version}`;
    let hasContinue = false;
    try {
      hasContinue = api.hasContinue();
    } catch {
      hasContinue = false;
    }
    this.list.replaceChildren(
      ...(hasContinue ? [this.item('Fortsetzen', () => void this.continueGame())] : []),
      this.item('Neues Spiel', () => this.onNewGame()),
      this.item('Laden', () => this.ctx.openSubPanel('saves')),
      this.item('Einstellungen', () => this.ctx.openSubPanel('settings')),
      this.item('Steuerung', () => this.ctx.openSubPanel('help')),
    );
  }

  private item(label: string, fn: () => void): HTMLButtonElement {
    return menuItem(label, () => {
      if (this.busy) return;
      this.ctx.sound('ui_click');
      fn();
    });
  }

  private async continueGame(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    this.clearError();
    this.setButtonsDisabled(true);
    try {
      const r = await this.ctx.api.continueGame();
      if (!r.ok) this.showError(r.reason);
    } catch (err) {
      this.showError(`Der Spielstand konnte nicht geladen werden: ${String((err as Error)?.message ?? err)}`);
    } finally {
      this.busy = false;
      if (this.visible) this.setButtonsDisabled(false);
    }
  }

  private setButtonsDisabled(d: boolean): void {
    for (const b of Array.from(this.list.querySelectorAll('button'))) (b as HTMLButtonElement).disabled = d;
  }

  showError(text: string): void {
    this.ctx.sound('ui_error');
    this.msg.textContent = text;
  }

  clearError(): void {
    this.msg.textContent = '';
  }
}
