/**
 * Pausenmenü (Esc im Spiel).
 */
import type { Layer, UICtx } from './ctx';
import { glyph, h } from './dom';
import { crestSvg } from './loading';

export function createPause(ctx: UICtx): Layer {
  const item = (label: string, icon: string, fn: () => void, cls = '') => {
    const b = h('button', { class: `mm__item ${cls}`, type: 'button', html: `<span class="mm__item-icon">${glyph(icon, 18)}</span><span class="mm__item-label"></span>` });
    (b.querySelector('.mm__item-label') as HTMLElement).textContent = label;
    b.addEventListener('click', () => {
      ctx.sound('ui_click');
      fn();
    });
    return b;
  };

  const quit = async () => {
    const i = await ctx.confirm('Zum Hauptmenü', 'Möchtest du zum Hauptmenü zurückkehren? Fortschritt seit dem letzten Speichern geht verloren.', ['Zum Hauptmenü', 'Weiterspielen'], { danger: 0 });
    if (i !== 0 || !ctx.hasLayer(layer)) return;
    try {
      ctx.api.quitToMenu();
    } catch (err) {
      console.warn(err);
    }
  };

  const st = ctx.api.getState();
  const box = h(
    'section',
    { class: 'pse__box', role: 'dialog', 'aria-label': 'Pause' },
    h('div', { class: 'pse__crest', html: crestSvg(58) }),
    h('h2', { class: 'pse__title', text: 'Pause' }),
    st ? h('div', { class: 'pse__sub', text: `${st.character.name} · Tag ${st.world.day}` }) : null,
    h('div', { class: 'ui-divider ui-divider--gold' }),
    h(
      'div',
      { class: 'pse__list' },
      item('Fortsetzen', 'play', () => layer.requestClose(), 'mm__item--primary'),
      item('Spielstände', 'save', () => ctx.openSubPanel('saves')),
      item('Einstellungen', 'gear', () => ctx.openSubPanel('settings')),
      item('Steuerung', 'help', () => ctx.openSubPanel('help')),
      item('Zum Hauptmenü', 'door', () => void quit(), 'mm__item--quiet'),
    ),
  );
  const el = h('div', { class: 'ui-win ui-win--pause' }, box);

  const layer: Layer = {
    kind: 'panel',
    id: 'pause',
    el,
    requestClose: () => ctx.removeLayer(layer),
  };
  return layer;
}
