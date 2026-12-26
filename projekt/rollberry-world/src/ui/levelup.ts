/**
 * Stufenaufstieg (L): einen Wert wählen (+1), neue Fähigkeit bzw. Verbesserungen und Leben-Zuwachs sehen.
 * Ausführung über `api.levelUp({ stat })`. Nicht möglich, solange Kreaturen den Helden verfolgen.
 */
import type { StatId } from '../data/types';
import type { LevelUpUI } from './api';
import type { Layer, UICtx } from './ctx';
import { dots } from './character';
import { button, h, setTip } from './dom';
import { STAT_INFO } from './glossary';
import { createWindow } from './modal';
import { keyOf } from '../systems/keymap';

export function createLevelUp(ctx: UICtx): Layer {
  const api = ctx.api;
  const win = createWindow({ title: 'Stufenaufstieg', cls: 'levelup', onClose: () => layer.requestClose() });
  const body = h('div', { class: 'lvl' });
  win.body.appendChild(body);
  const confirmBtn = button('Aufsteigen', () => void confirm(), { variant: 'primary' });
  win.actions.append(button('Später', () => layer.requestClose(), { variant: 'ghost', tip: `Du kannst jederzeit mit ${keyOf('levelup')} aufsteigen.` }), confirmBtn);

  let ui: LevelUpUI | null = null;
  let stat: StatId | null = null;
  let busy = false;

  function load(): void {
    try {
      ui = api.levelUpPreview();
    } catch (err) {
      console.warn(err);
      ui = null;
    }
    // Einziger wählbarer Wert → gleich vorauswählen
    const open = ui?.stats.filter((s) => s.value < s.max) ?? [];
    stat = open.length === 1 ? open[0].id : null;
  }

  function pick(id: StatId): void {
    const s = ui?.stats.find((x) => x.id === id);
    if (!s || s.value >= s.max) {
      ctx.sound('ui_error');
      return;
    }
    if (stat === id) return;
    stat = id;
    ctx.sound('ui_click');
    render();
  }

  function render(): void {
    body.replaceChildren();
    if (!ui) {
      win.setTitle('Stufenaufstieg');
      body.appendChild(h('p', { class: 'ui-empty', text: 'Du hast noch nicht genug Erfahrung für die nächste Stufe gesammelt.' }));
      confirmBtn.disabled = true;
      return;
    }
    const u = ui;
    win.setTitle(`Stufe ${u.to}`, 'Welcher Wert soll um 1 steigen?');

    const grid = h('div', { class: 'lvl__stats', role: 'radiogroup', 'aria-label': 'Wert wählen' });
    u.stats.forEach((s, i) => {
      const info = STAT_INFO[s.id];
      const full = s.value >= s.max;
      const on = stat === s.id;
      const card = h(
        'button',
        { class: `lvl__stat${on ? ' is-active' : ''}`, type: 'button', role: 'radio', 'aria-checked': on ? 'true' : 'false', disabled: full },
        h('span', { class: 'lvl__key', text: String(i + 1) }),
        h('span', { class: 'lvl__name', text: s.label || info?.label || s.id }),
        h('span', { class: 'lvl__val' }, dots(s.value, s.max, on ? 1 : 0), full ? 'Höchstwert' : on ? `${s.value + 1}` : String(s.value)),
        h('span', { class: 'lvl__desc', text: info?.text ?? '' }),
      );
      card.addEventListener('click', () => pick(s.id));
      grid.appendChild(card);
    });

    const news = h('ul', { class: 'lvl__news' });
    const add = (name: string, text: string): void => {
      news.appendChild(h('li', {}, h('b', { text: name }), h('span', { text })));
    };
    if (u.hpGain > 0) add(`+${u.hpGain} Leben`, stat === 'kraft' ? 'Kraft bringt zusätzlich 2 Leben je Punkt.' : '');
    if (u.newAbility) add(`Neue Fähigkeit: ${u.newAbility.name}`, u.newAbility.description);
    for (const up of u.upgrades) add('', up);
    body.append(grid, h('h4', { class: 'csh__h', text: 'Außerdem bekommst du' }), news);

    const noticed = ctx.isNoticed();
    const miss = !stat ? 'Wähle zuerst einen Wert, der wächst.' : noticed ? 'Nicht jetzt – du wirst verfolgt! Bring dich erst in Sicherheit.' : null;
    confirmBtn.disabled = busy || !!miss;
    setTip(confirmBtn, miss ?? `Auf Stufe ${u.to} aufsteigen`);
    if (miss) win.status.show(miss, noticed && stat ? 'bad' : 'info', 0);
    else {
      const chosen = u.stats.find((s) => s.id === stat);
      win.status.show(`${chosen?.label || STAT_INFO[stat!]?.label || ''} steigt auf ${(chosen?.value ?? 0) + 1}.`, 'ok', 0);
    }
  }

  async function confirm(): Promise<void> {
    if (busy || !ui) return;
    if (!stat) {
      ctx.sound('ui_error');
      win.status.show('Wähle zuerst einen Wert, der wächst.', 'bad');
      return;
    }
    busy = true;
    confirmBtn.disabled = true;
    let r;
    try {
      r = api.levelUp({ stat });
    } catch (err) {
      r = { ok: false as const, reason: `Stufenaufstieg fehlgeschlagen: ${String((err as Error)?.message ?? err)}` };
    }
    busy = false;
    if (!ctx.hasLayer(layer)) return;
    if (!r.ok) {
      ctx.sound('ui_error');
      win.status.show(r.reason, 'bad');
      render();
      return;
    }
    const reached = ui.to;
    ctx.sound('quest_complete');
    ctx.notify(r.message ?? `Du hast Stufe ${reached} erreicht!`, 'success');
    load();
    if (ui) {
      // Viel Erfahrung auf einmal: der nächste Aufstieg ist gleich bereit
      render();
      win.status.show(`Stufe ${reached} erreicht! Ein weiterer Aufstieg ist bereit.`, 'ok');
    } else layer.requestClose();
  }

  const layer: Layer = {
    kind: 'panel',
    id: 'levelup',
    el: win.el,
    refresh: () => {
      if (busy) return;
      let fresh: LevelUpUI | null = null;
      try {
        fresh = api.levelUpPreview();
      } catch {
        fresh = null;
      }
      if (!fresh || !ui || fresh.from !== ui.from) load();
      else ui = fresh;
      render();
    },
    onKey: (e) => {
      if (e.key === 'Enter' && !confirmBtn.disabled) {
        void confirm();
        return true;
      }
      if (ui && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
        const open = ui.stats.filter((s) => s.value < s.max);
        const i = open.findIndex((s) => s.id === stat);
        const next = open[(i < 0 ? 0 : i + (e.key === 'ArrowRight' ? 1 : -1) + open.length) % open.length];
        if (next) pick(next.id);
        return true;
      }
      const n = Number(e.key);
      if (ui && Number.isInteger(n) && n >= 1 && n <= ui.stats.length) {
        pick(ui.stats[n - 1].id);
        return true;
      }
      return false;
    },
    requestClose: () => {
      if (busy) return;
      ctx.removeLayer(layer);
    },
    dispose: () => win.status.dispose(),
  };
  load();
  render();
  return layer;
}
