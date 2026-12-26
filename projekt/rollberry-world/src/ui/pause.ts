/**
 * Pausenmenü (Esc im Spiel): führt zu allen Fenstern und nennt ihre Tasten.
 */
import { keyOf } from '../systems/keymap';
import type { PanelId } from './api';
import type { Layer, UICtx } from './ctx';
import { h } from './dom';
import { menuItem } from './mainMenu';
import { moveFocus } from './modal';

export function createPause(ctx: UICtx): Layer {
  const item = (label: string, fn: () => void, key?: string) =>
    menuItem(label, () => {
      ctx.sound('ui_click');
      fn();
    }, key);
  const panel = (label: string, id: PanelId, key: string) => item(label, () => ctx.switchPanel(id), key);

  const quit = async () => {
    const i = await ctx.confirm('Zum Hauptmenü', 'Möchtest du zum Hauptmenü zurückkehren? Fortschritt seit dem letzten Speichern geht verloren.', ['Zum Hauptmenü', 'Weiterspielen'], { danger: 0 });
    if (i !== 0 || !ctx.hasLayer(layer)) return;
    try {
      ctx.api.quitToMenu();
    } catch (err) {
      console.warn(err);
    }
  };

  const list = h(
    'div',
    { class: 'mm__list', role: 'menu' },
    item('Weiterspielen', () => layer.requestClose(), 'Esc'),
    h(
      'div',
      { class: 'mm__group' },
      panel('Inventar', 'inventory', keyOf('inventory')),
      panel('Held', 'character', keyOf('hero')),
      panel('Tagebuch', 'journal', keyOf('journal')),
      panel('Karte', 'map', keyOf('map')),
    ),
    h(
      'div',
      { class: 'mm__group' },
      item('Spielstände', () => ctx.openSubPanel('saves')),
      item('Einstellungen', () => ctx.openSubPanel('settings')),
      item('Steuerung', () => ctx.openSubPanel('help'), 'F1'),
    ),
    item('Zum Hauptmenü', () => void quit()),
  );
  const el = h('div', { class: 'ui-win ui-win--pause' }, h('section', { class: 'mm__column', role: 'dialog', 'aria-label': 'Pause' }, h('h2', { class: 'mm__pause', text: 'Pause' }), list));

  const layer: Layer = {
    kind: 'panel',
    id: 'pause',
    el,
    onKey: (e) => moveFocus(list, e.key),
    requestClose: () => ctx.removeLayer(layer),
  };
  return layer;
}
