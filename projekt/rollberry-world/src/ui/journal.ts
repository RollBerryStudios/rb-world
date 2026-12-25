/**
 * Tagebuch (J): Aufträge (aktiv/abgeschlossen/gescheitert) und Personen.
 */
import type { PersonUI, QuestUI } from './api';
import type { Layer, UICtx } from './ctx';
import { button, esc, fmtDayTime, glyph, h, paragraphs } from './dom';
import { createWindow, tabs } from './modal';

type JTab = 'quests' | 'people';

export function createJournal(ctx: UICtx): Layer {
  const api = ctx.api;
  let tab: JTab = 'quests';
  let selQuest: string | null = null;
  let selPerson: string | null = null;

  const win = createWindow({ title: 'Tagebuch', cls: 'journal', icon: 'book', onClose: () => layer.requestClose() });
  const tabsHost = h('div', { class: 'jrn__tabs' });
  const listPage = h('div', { class: 'jrn__page jrn__page--list' });
  const detailPage = h('div', { class: 'jrn__page jrn__page--detail' });
  win.body.append(tabsHost, h('div', { class: 'jrn__book' }, listPage, h('div', { class: 'jrn__fold' }), detailPage));

  function safeQuests(): QuestUI[] {
    try {
      return api.quests();
    } catch {
      return [];
    }
  }
  function safePeople(): PersonUI[] {
    try {
      return api.people();
    } catch {
      return [];
    }
  }

  function render(): void {
    const quests = safeQuests();
    const people = safePeople();
    tabsHost.replaceChildren(
      tabs<JTab>(
        [
          { id: 'quests', label: 'Aufträge', count: quests.filter((q) => q.status === 'active').length },
          { id: 'people', label: 'Personen', count: people.length },
        ],
        tab,
        (t) => {
          tab = t;
          ctx.sound('page');
          render();
        },
      ),
    );
    const s1 = listPage.scrollTop;
    const s2 = detailPage.scrollTop;
    if (tab === 'quests') renderQuests(quests);
    else renderPeople(people);
    listPage.scrollTop = s1;
    detailPage.scrollTop = s2;
  }

  function renderQuests(quests: QuestUI[]): void {
    listPage.replaceChildren();
    detailPage.replaceChildren();
    const tracked = api.trackedQuest();
    if (!selQuest || !quests.some((q) => q.id === selQuest)) selQuest = (tracked && quests.some((q) => q.id === tracked) ? tracked : null) ?? quests.find((q) => q.status === 'active')?.id ?? quests[0]?.id ?? null;
    const groups: [QuestUI['status'], string][] = [
      ['active', 'Aktiv'],
      ['completed', 'Abgeschlossen'],
      ['failed', 'Gescheitert'],
    ];
    listPage.appendChild(h('h3', { class: 'jrn__pagetitle', text: 'Aufträge' }));
    if (!quests.length) listPage.appendChild(h('p', { class: 'jrn__empty', text: 'Noch keine Aufträge. Sprich mit den Bewohnern von Eichenfurt – viele von ihnen brauchen Hilfe.' }));
    for (const [status, label] of groups) {
      const list = quests.filter((q) => q.status === status);
      const sec = h('section', { class: `jrn__group jrn__group--${status}` }, h('h4', { class: 'jrn__grouptitle', html: `<span>${label}</span><span class="jrn__groupcount">${list.length}</span>` }));
      if (!list.length) sec.appendChild(h('p', { class: 'jrn__none', text: status === 'active' ? 'Keine aktiven Aufträge.' : '—' }));
      for (const q of list) {
        const b = h('button', { class: `jrn__entry${q.id === selQuest ? ' is-active' : ''}${q.id === tracked ? ' is-tracked' : ''}`, type: 'button' });
        b.innerHTML = `<span class="jrn__entry-mark">${glyph(status === 'completed' ? 'check' : status === 'failed' ? 'cross' : q.id === tracked ? 'target' : 'scroll', 15)}</span><span class="jrn__entry-text"><span class="jrn__entry-title">${esc(q.title)}</span><span class="jrn__entry-sub">${esc(q.giver)}</span></span>`;
        b.addEventListener('click', () => {
          if (selQuest === q.id) return;
          selQuest = q.id;
          ctx.sound('page');
          detailPage.scrollTop = 0;
          render();
        });
        sec.appendChild(b);
      }
      listPage.appendChild(sec);
    }
    const q = quests.find((x) => x.id === selQuest);
    if (!q) {
      detailPage.appendChild(h('div', { class: 'jrn__placeholder', html: `${glyph('quill', 40)}<p>Hier stehen die Einzelheiten zu einem Auftrag.</p>` }));
      return;
    }
    const statusLabel = { active: 'Aktiv', completed: 'Abgeschlossen', failed: 'Gescheitert' }[q.status];
    const head = h(
      'div',
      { class: 'jrn__qhead' },
      h('h3', { class: 'jrn__qtitle', text: q.title }),
      h('div', { class: 'jrn__qmeta' }, h('span', { class: `jrn__badge jrn__badge--${q.status}`, text: statusLabel }), h('span', { class: 'jrn__giver', html: `${glyph('person', 13)}<span>Auftraggeber: ${esc(q.giver)}</span>` })),
    );
    detailPage.appendChild(head);
    if (q.status === 'active') {
      const isTracked = tracked === q.id;
      detailPage.appendChild(
        h(
          'div',
          { class: 'jrn__track' },
          button(h('span', { class: 'ui-btn__label', html: `${glyph('target', 15)}<span>${isTracked ? 'Nicht mehr verfolgen' : 'Verfolgen'}</span>` }), () => {
            api.setTrackedQuest(isTracked ? null : q.id);
            ctx.sound('ui_click');
            render();
          }, { variant: isTracked ? 'small' : 'primary small', tip: isTracked ? 'Ziele nicht mehr am Bildschirmrand anzeigen' : 'Ziele dieses Auftrags am rechten Bildschirmrand anzeigen' }),
          isTracked ? h('span', { class: 'jrn__tracknote', text: 'Wird am Bildschirmrand angezeigt.' }) : null,
        ),
      );
    }
    if (q.endingTitle) detailPage.appendChild(h('div', { class: `jrn__ending jrn__ending--${q.status}`, html: `${glyph(q.status === 'failed' ? 'cross' : 'star', 16)}<span>Ausgang: <b>${esc(q.endingTitle)}</b></span>` }));
    detailPage.appendChild(h('p', { class: 'jrn__summary', text: q.summary }));
    if (q.objectives.length) {
      const ul = h('ul', { class: 'jrn__objectives' });
      for (const o of q.objectives) {
        const prog = o.target !== undefined ? `${o.current ?? 0} / ${o.target}` : '';
        ul.appendChild(h('li', { class: o.done ? 'is-done' : '' }, h('span', { class: 'jrn__check', html: o.done ? glyph('check', 13) : '' }), h('span', { class: 'jrn__otext', text: o.text }), prog ? h('span', { class: 'jrn__oprog', text: prog }) : null));
      }
      detailPage.append(h('h4', { class: 'jrn__subtitle', text: q.status === 'active' ? 'Aktuelle Ziele' : 'Ziele' }), ul);
    }
    if (q.journal.length) {
      const entries = h('div', { class: 'jrn__entries' });
      for (const e of [...q.journal].reverse()) {
        const ent = h('div', { class: 'jrn__jentry' }, h('div', { class: 'jrn__jdate', text: fmtDayTime(e.day, e.minute) }));
        for (const p of paragraphs(e.text)) ent.appendChild(h('p', { text: p }));
        entries.appendChild(ent);
      }
      detailPage.append(h('h4', { class: 'jrn__subtitle', text: 'Tagebucheinträge' }), entries);
    }
  }

  function renderPeople(people: PersonUI[]): void {
    listPage.replaceChildren();
    detailPage.replaceChildren();
    if (!selPerson || !people.some((p) => p.id === selPerson)) selPerson = people[0]?.id ?? null;
    listPage.appendChild(h('h3', { class: 'jrn__pagetitle', text: 'Personen' }));
    if (!people.length) {
      listPage.appendChild(h('p', { class: 'jrn__empty', text: 'Du hast noch niemanden kennengelernt.' }));
    }
    for (const p of people) {
      const b = h('button', { class: `jrn__entry${p.id === selPerson ? ' is-active' : ''}`, type: 'button' });
      b.innerHTML = `<span class="jrn__entry-mark jrn__initial">${esc(p.name.charAt(0))}</span><span class="jrn__entry-text"><span class="jrn__entry-title">${esc(p.name)}</span><span class="jrn__entry-sub">${esc(p.title)}</span></span>`;
      b.addEventListener('click', () => {
        if (selPerson === p.id) return;
        selPerson = p.id;
        ctx.sound('page');
        detailPage.scrollTop = 0;
        render();
      });
      listPage.appendChild(b);
    }
    const p = people.find((x) => x.id === selPerson);
    if (!p) {
      detailPage.appendChild(h('div', { class: 'jrn__placeholder', html: `${glyph('person', 40)}<p>Wen du kennenlernst, wird hier vermerkt.</p>` }));
      return;
    }
    detailPage.append(
      h('div', { class: 'jrn__qhead' }, h('h3', { class: 'jrn__qtitle', text: p.name }), h('div', { class: 'jrn__qmeta' }, h('span', { class: 'jrn__badge', text: p.title }), h('span', { class: 'jrn__giver', text: p.raceName }))),
    );
    for (const para of paragraphs(p.bio)) detailPage.appendChild(h('p', { class: 'jrn__summary', text: para }));
    if (p.relations.length) {
      detailPage.append(h('h4', { class: 'jrn__subtitle', text: 'Beziehungen' }), h('ul', { class: 'jrn__relations' }, p.relations.map((r) => h('li', { html: `${glyph('person', 12)}<span>${esc(r)}</span>` }))));
    }
  }

  const layer: Layer = {
    kind: 'panel',
    id: 'journal',
    el: win.el,
    refresh: render,
    requestClose: () => ctx.removeLayer(layer),
    dispose: () => win.status.dispose(),
  };
  render();
  return layer;
}
