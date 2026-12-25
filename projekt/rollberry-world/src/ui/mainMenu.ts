/**
 * Hauptmenü über dem lebendigen 3D-Hintergrund.
 */
import type { UICtx } from './ctx';
import { glyph, h } from './dom';
import { crestSvg } from './loading';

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
      h('div', { class: 'mm__vignette' }),
      h(
        'div',
        { class: 'mm__column' },
        h(
          'div',
          { class: 'mm__titlebox' },
          h('div', { class: 'mm__crest', html: crestSvg(92) }),
          h('h1', { class: 'mm__title', 'aria-label': 'RollBerry World – Die Chroniken von Eichenfurt' }, h('span', { class: 'mm__title-big', text: 'RollBerry World' }), h('span', { class: 'mm__title-small mm__title-sub', text: 'Die Chroniken von Eichenfurt' })),
          h('div', { class: 'mm__tagline', text: 'Völker, Klassen und Abenteuer im Tal des Silberlaufs' }),
        ),
        h('div', { class: 'ui-divider ui-divider--gold mm__divider' }),
        this.list,
        this.msg,
      ),
      this.version,
    );
    this.el.style.display = 'none';
    host.appendChild(this.el);
  }

  show(): void {
    this.visible = true;
    this.busy = false;
    this.el.style.display = '';
    this.el.classList.remove('is-in');
    void this.el.offsetWidth;
    this.el.classList.add('is-in');
    this.render();
  }

  hide(): void {
    this.visible = false;
    this.el.style.display = 'none';
    this.clearError();
  }

  render(): void {
    const api = this.ctx.api;
    this.version.textContent = `Version ${api.version}`;
    this.list.replaceChildren();
    let hasContinue = false;
    try {
      hasContinue = api.hasContinue();
    } catch {
      hasContinue = false;
    }
    if (hasContinue) this.list.appendChild(this.item('Fortsetzen', 'play', () => void this.continueGame(), 'Den zuletzt gespeicherten Spielstand laden', true));
    this.list.appendChild(this.item('Neues Spiel', 'quill', () => {
      this.ctx.sound('ui_click');
      this.onNewGame();
    }, 'Eine neue Figur erschaffen und das Abenteuer beginnen', !hasContinue));
    this.list.appendChild(this.item('Laden', 'load', () => {
      this.ctx.sound('ui_click');
      this.ctx.openSubPanel('saves');
    }, 'Einen gespeicherten Spielstand laden oder importieren'));
    this.list.appendChild(this.item('Einstellungen', 'gear', () => {
      this.ctx.sound('ui_click');
      this.ctx.openSubPanel('settings');
    }, 'Klang, Grafik und Steuerung anpassen'));
    this.list.appendChild(this.item('Steuerung', 'help', () => {
      this.ctx.sound('ui_click');
      this.ctx.openSubPanel('help');
    }, 'Tastenbelegung und Hinweise zum Spiel'));
  }

  private item(label: string, icon: string, fn: () => void, tip: string, primary = false): HTMLButtonElement {
    const b = h('button', { class: `mm__item${primary ? ' mm__item--primary' : ''}`, type: 'button', role: 'menuitem', tip });
    b.innerHTML = `<span class="mm__item-icon">${glyph(icon, 18)}</span><span class="mm__item-label"></span>`;
    (b.querySelector('.mm__item-label') as HTMLElement).textContent = label;
    b.addEventListener('click', () => {
      if (this.busy || b.disabled) return;
      fn();
    });
    return b;
  }

  private async continueGame(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    this.ctx.sound('ui_click');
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
    this.msg.innerHTML = `${glyph('warn', 18)}<span></span>`;
    (this.msg.lastElementChild as HTMLElement).textContent = text;
    this.msg.classList.add('is-visible');
  }

  clearError(): void {
    this.msg.classList.remove('is-visible');
    this.msg.replaceChildren();
  }
}
