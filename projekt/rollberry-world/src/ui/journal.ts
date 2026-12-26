/**
 * Tagebuch (J): links die Liste (Aufträge oder Personen), rechts der gewählte Eintrag.
 */
import type { PersonUI, QuestUI } from './api';
import type { Layer, UICtx } from './ctx';
import { button, fmtDayTime, h, paragraphs } from './dom';
import { createWindow, tabs } from './modal';

type JTab = 'quests' | 'people';

export function createJournal(ctx: UICtx): Layer {
  const api = ctx.api;
  let tab: JTab = 'quests';
  let selQuest: string | null = null;
  let selPerson: string | null = null;

  const win = createWindow({ title: 'Tagebuch', cls: 'journal', onClose: () => layer.requestClose(), nav: { ctx, active: 'journal' }, noFoot: true });
  const tabsHost = h('div', { class: 'jrn__tabs' });
  const list = h('div', { class: 'jrn__list lst' });
  const detail = h('article', { class: 'jrn__detail' });
  win.body.append(h('div', { class: 'jrn' }, h('div', { class: 'jrn__side' }, tabsHost, list), detail));

  function safe<T>(fn: () => T[]): T[] {
    try {
      return fn();
    } catch {
      return [];
    }
  }

  function render(): void {
    const quests = safe(() => api.quests());
    const people = safe(() => api.people());
    win.setGold(api.getState()?.inventory.gold ?? 0);
    tabsHost.replaceChildren(
      tabs<JTab>(
        [
          { id: 'quests', label: 'Aufträge', count: quests.filter((q) => q.status === 'active').length },
          { id: 'people', label: 'Personen', count: people.length },
        ],
        tab,
        (t) => {
          if (t === tab) return;
          tab = t;
          ctx.sound('page');
          render();
          list.scrollTop = detail.scrollTop = 0;
        },
      ),
    );
    const s1 = list.scrollTop;
    const s2 = detail.scrollTop;
    list.replaceChildren();
    detail.replaceChildren();
    if (tab === 'quests') renderQuests(quests);
    else renderPeople(people);
    list.scrollTop = s1;
    detail.scrollTop = s2;
  }

  /** Zeile der Liste */
  function entry(id: string, title: string, sub: string, active: boolean, mark: string | null, pick: () => void): HTMLButtonElement {
    const b = h('button', { class: `lst__row${active ? ' is-active' : ''}`, type: 'button', 'data-id': id }, h('span', { class: 'lst__main' }, h('span', { class: 'lst__name', text: title }), h('span', { class: 'lst__sub', text: sub })), mark ? h('span', { class: 'lst__mark', text: mark }) : null);
    b.addEventListener('click', () => {
      if (active) return;
      pick();
      ctx.sound('page');
      detail.scrollTop = 0;
      render();
    });
    return b;
  }

  /** Reihenfolge der sichtbaren Aufträge: aktive, dann abgeschlossene, dann gescheiterte */
  const ordered = (quests: QuestUI[]): QuestUI[] => (['active', 'completed', 'failed'] as const).flatMap((s) => quests.filter((q) => q.status === s));

  function renderQuests(quests: QuestUI[]): void {
    const tracked = api.trackedQuest();
    if (!selQuest || !quests.some((q) => q.id === selQuest)) selQuest = (tracked && quests.some((q) => q.id === tracked) ? tracked : null) ?? ordered(quests)[0]?.id ?? null;
    if (!quests.length) {
      list.appendChild(h('p', { class: 'ui-empty', text: 'Noch keine Aufträge. Sprich mit den Bewohnern von Eichenfurt, viele von ihnen brauchen Hilfe.' }));
      return;
    }
    const groups: [QuestUI['status'], string][] = [
      ['active', ''],
      ['completed', 'Abgeschlossen'],
      ['failed', 'Gescheitert'],
    ];
    for (const [status, label] of groups) {
      const items = quests.filter((q) => q.status === status);
      if (!items.length) continue;
      if (label) list.appendChild(h('h4', { class: 'lst__head', text: label }));
      for (const q of items) list.appendChild(entry(q.id, q.title, q.giver, q.id === selQuest, q.id === tracked ? 'Verfolgt' : null, () => (selQuest = q.id)));
    }
    const q = quests.find((x) => x.id === selQuest);
    if (!q) return;
    detail.append(h('h3', { class: 'jrn__title', text: q.title }), h('p', { class: 'jrn__meta', text: `Auftrag von ${q.giver}${q.status === 'completed' ? ', abgeschlossen' : q.status === 'failed' ? ', gescheitert' : ''}` }));
    if (q.endingTitle) detail.appendChild(h('p', { class: 'jrn__ending', text: `Ausgang: ${q.endingTitle}` }));
    detail.appendChild(h('p', { class: 'jrn__summary', text: q.summary }));
    if (q.objectives.length) {
      const ul = h('ul', { class: 'jrn__goals' });
      for (const o of q.objectives) {
        const prog = o.target !== undefined ? `${o.current ?? 0} von ${o.target}` : '';
        ul.appendChild(h('li', { class: o.done ? 'is-done' : '' }, h('span', { text: o.text }), prog ? h('span', { class: 'jrn__prog', text: prog }) : null));
      }
      detail.append(h('h4', { class: 'jrn__h', text: 'Ziele' }), ul);
    }
    if (q.status === 'active') {
      const isTracked = tracked === q.id;
      detail.appendChild(
        button(isTracked ? 'Nicht mehr verfolgen' : 'Verfolgen', () => {
          api.setTrackedQuest(isTracked ? null : q.id);
          ctx.sound('ui_click');
          render();
        }, { variant: isTracked ? '' : 'primary', tip: isTracked ? 'Ziel nicht mehr im Spiel anzeigen' : 'Ziel dieses Auftrags im Spiel und auf der Karte anzeigen', cls: 'jrn__track' }),
      );
    }
    if (q.journal.length) {
      detail.appendChild(h('h4', { class: 'jrn__h', text: 'Einträge' }));
      for (const e of [...q.journal].reverse()) detail.appendChild(h('div', { class: 'jrn__entry' }, h('div', { class: 'jrn__date', text: fmtDayTime(e.day, e.minute) }), paragraphs(e.text).map((p) => h('p', { text: p }))));
    }
  }

  function renderPeople(people: PersonUI[]): void {
    if (!selPerson || !people.some((p) => p.id === selPerson)) selPerson = people[0]?.id ?? null;
    if (!people.length) {
      list.appendChild(h('p', { class: 'ui-empty', text: 'Du hast noch niemanden kennengelernt.' }));
      return;
    }
    for (const p of people) list.appendChild(entry(p.id, p.name, p.title, p.id === selPerson, null, () => (selPerson = p.id)));
    const p = people.find((x) => x.id === selPerson);
    if (!p) return;
    detail.append(h('h3', { class: 'jrn__title', text: p.name }), h('p', { class: 'jrn__meta', text: [p.title, p.raceName].filter(Boolean).join(', ') }), ...paragraphs(p.bio).map((t) => h('p', { class: 'jrn__summary', text: t })));
    if (p.relations.length) detail.append(h('h4', { class: 'jrn__h', text: 'Beziehungen' }), h('ul', { class: 'jrn__goals' }, p.relations.map((r) => h('li', {}, h('span', { text: r })))));
  }

  const layer: Layer = {
    kind: 'panel',
    id: 'journal',
    el: win.el,
    refresh: render,
    // Pfeiltasten bzw. Steuerkreuz: auf/ab in der Liste, links/rechts zwischen Aufträgen und Personen
    onKey: (e) => {
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        const next: JTab = e.key === 'ArrowLeft' ? 'quests' : 'people';
        if (next !== tab) {
          tab = next;
          ctx.sound('page');
          render();
        }
        return true;
      }
      const follow = e.key === 'Enter' ? win.el.querySelector<HTMLButtonElement>('.jrn__track') : null;
      if (follow) {
        follow.click();
        return true;
      }
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return false;
      const ids = tab === 'quests' ? ordered(safe(() => api.quests())).map((q) => q.id) : safe(() => api.people()).map((p) => p.id);
      if (!ids.length) return true;
      const cur = Math.max(0, ids.indexOf((tab === 'quests' ? selQuest : selPerson) ?? ''));
      const next = ids[Math.min(ids.length - 1, Math.max(0, cur + (e.key === 'ArrowDown' ? 1 : -1)))];
      if (tab === 'quests') selQuest = next;
      else selPerson = next;
      detail.scrollTop = 0;
      render();
      list.querySelector('.is-active')?.scrollIntoView({ block: 'nearest' });
      return true;
    },
    requestClose: () => ctx.removeLayer(layer),
    dispose: () => win.status.dispose(),
  };
  render();
  return layer;
}
