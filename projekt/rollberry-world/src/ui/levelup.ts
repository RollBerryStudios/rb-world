/**
 * Stufenaufstieg (L): einen Wert wählen (+1), neue Fähigkeit bzw. Verbesserungen und Leben-Zuwachs sehen.
 * Ausführung über `api.levelUp({ stat })`. Nicht möglich, solange Kreaturen den Helden verfolgen.
 */
import type { StatId } from '../data/types';
import type { LevelUpUI } from './api';
import type { Layer, UICtx } from './ctx';
import { abilityIconHtml } from './abilityIcons';
import { button, glyph, h, setTip } from './dom';
import { STAT_INFO } from './glossary';
import { abilityIdByName } from './heroData';
import { createWindow } from './modal';
import { keyOf } from '../systems/keymap';

export function createLevelUp(ctx: UICtx): Layer {
  const api = ctx.api;
  const win = createWindow({ title: 'Stufenaufstieg', cls: 'levelup', icon: 'level', onClose: () => layer.requestClose() });
  const body = h('div', { class: 'lvl' });
  win.body.appendChild(body);
  const confirmBtn = button(h('span', { class: 'ui-btn__label', html: `${glyph('level', 16)}<span>Aufsteigen</span>` }), () => void confirm(), { variant: 'primary' });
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
      body.appendChild(h('div', { class: 'lvl__none', html: `${glyph('level', 40)}<p>Du hast noch nicht genug Erfahrung für die nächste Stufe gesammelt.</p>` }));
      confirmBtn.disabled = true;
      return;
    }
    const u = ui;
    win.setTitle('Stufenaufstieg', `${u.className} · Stufe ${u.from} → ${u.to}`);

    body.appendChild(
      h(
        'div',
        { class: 'lvl__hero' },
        h('div', { class: 'lvl__emblem' }, h('span', { class: 'lvl__emblem-label', text: 'Stufe' }), h('span', { class: 'lvl__emblem-num', text: String(u.to) })),
        h('div', { class: 'lvl__herotext' }, h('div', { class: 'lvl__title', text: `Du erreichst Stufe ${u.to}!` }), h('p', { class: 'lvl__lead', text: 'Deine Erlebnisse haben dich wachsen lassen. Wähle, worin du dich weiterentwickelst.' })),
      ),
    );

    const cols = h('div', { class: 'lvl__cols' });
    const left = h('section', { class: 'lvl__sec parch' }, h('h4', { class: 'chr__h', html: `${glyph('plus', 14)}<span>Wähle einen Wert (+1)</span>` }));
    const grid = h('div', { class: 'lvl__stats', role: 'radiogroup', 'aria-label': 'Wert wählen' });
    u.stats.forEach((s, i) => {
      const info = STAT_INFO[s.id];
      const full = s.value >= s.max;
      const on = stat === s.id;
      const pips = h('span', { class: 'lvl__pips' });
      for (let k = 1; k <= s.max; k++) pips.appendChild(h('i', { class: `lvl__pip${k <= s.value ? ' is-on' : ''}${on && k === s.value + 1 ? ' is-new' : ''}` }));
      const card = h(
        'button',
        { class: `lvl__stat${on ? ' is-active' : ''}${full ? ' is-full' : ''}`, type: 'button', role: 'radio', 'aria-checked': on ? 'true' : 'false', disabled: full },
        h('span', { class: 'lvl__stat-key', text: String(i + 1) }),
        h('span', { class: 'lvl__stat-icon', html: glyph(info?.icon ?? 'star', 22) }),
        h('span', { class: 'lvl__stat-name', text: s.label || info?.label || s.id }),
        h('span', { class: 'lvl__stat-val', html: on ? `${s.value} <i>→</i> <b>${s.value + 1}</b>` : full ? `${s.value} <small>Höchstwert</small>` : String(s.value) }),
        pips,
        h('span', { class: 'lvl__stat-desc', text: info?.text ?? '' }),
      );
      if (full) setTip(card, `${s.label} hat schon den Höchstwert ${s.max}.`);
      card.addEventListener('click', () => pick(s.id));
      grid.appendChild(card);
    });
    left.appendChild(grid);

    const right = h('section', { class: 'lvl__sec parch' }, h('h4', { class: 'chr__h', html: `${glyph('star', 14)}<span>Das erwartet dich</span>` }));
    const list = h('ul', { class: 'lvl__news' });
    if (u.hpGain > 0) list.appendChild(h('li', { class: 'lvl__new lvl__new--hp' }, h('span', { class: 'lvl__new-icon', html: glyph('heart', 16) }), h('span', {}, h('b', { text: `+${u.hpGain} Leben` }), h('span', { class: 'lvl__new-desc', text: 'Du hältst mehr aus, bevor dich eine Gefahr in die Knie zwingt.' }))));
    if (stat === 'kraft') list.appendChild(h('li', { class: 'lvl__new lvl__new--hp' }, h('span', { class: 'lvl__new-icon', html: glyph('fist', 16) }), h('span', {}, h('b', { text: 'Kraft stärkt auch dein Leben' }), h('span', { class: 'lvl__new-desc', text: 'Jeder Punkt Kraft schenkt dir zusätzlich 2 Leben.' }))));
    if (u.newAbility) {
      const id = abilityIdByName(u.newAbility.name);
      list.appendChild(
        h(
          'li',
          { class: 'lvl__new lvl__new--ability' },
          h('span', { class: 'lvl__new-ab', html: abilityIconHtml({ id: id ?? 'inspiration', size: 44 }) }),
          h('span', {}, h('span', { class: 'lvl__new-tag', text: 'Neue Fähigkeit' }), h('b', { text: u.newAbility.name }), h('span', { class: 'lvl__new-desc', text: u.newAbility.description })),
        ),
      );
    }
    for (const up of u.upgrades) list.appendChild(h('li', { class: 'lvl__new lvl__new--up' }, h('span', { class: 'lvl__new-icon', html: glyph('level', 15) }), h('span', { class: 'lvl__new-desc lvl__new-desc--main', text: up })));
    if (!list.childElementCount) list.appendChild(h('li', { class: 'lvl__new', text: 'Mehr Leben und neue Kraft für dein Abenteuer.' }));
    right.appendChild(list);
    cols.append(left, right);
    body.appendChild(cols);

    const noticed = ctx.isNoticed();
    const miss = !stat ? 'Wähle zuerst einen Wert, der wächst.' : noticed ? 'Nicht jetzt – du wirst verfolgt! Bring dich erst in Sicherheit.' : null;
    confirmBtn.disabled = busy || !!miss;
    setTip(confirmBtn, miss ?? `Auf Stufe ${u.to} aufsteigen`);
    if (miss) win.status.show(miss, noticed && stat ? 'bad' : 'info', 0);
    else {
      const chosen = u.stats.find((s) => s.id === stat);
      win.status.show(`${chosen?.label || STAT_INFO[stat!]?.label || ''} steigt auf ${(chosen?.value ?? 0) + 1}. Bereit zum Aufstieg!`, 'ok', 0);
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
