/**
 * Nachrüstung alter Spielstände (PanelId 'setup'): Klasse, Hintergrund und – bei Menschen – ein Bonustalent
 * festlegen, ohne das Aussehen zu ändern. Rechts die laufende Vorschau „Dein Held“ (api.heroPreview).
 * Abschluss über `api.completeSetup`.
 */
import { CLASS_MAP } from '../data/hero';
import type { HeroSheetUI } from './api';
import type { Layer, UICtx } from './ctx';
import { button, glyph, h } from './dom';
import { HeroBuilder, heroSteps, heroSummaryCard, type HeroStep } from './heroBuilder';
import { createWindow, tabs } from './modal';

export function createSetup(ctx: UICtx): Layer {
  const api = ctx.api;
  const st = api.getState();
  const race = st?.character.appearance.race ?? 'human';
  let initial: HeroSheetUI | null = null;
  try {
    initial = api.heroSheet();
  } catch {
    initial = null;
  }
  // Vorbelegung: geratene Klasse aus der Migration
  const builder = new HeroBuilder(ctx, race, initial ? { classId: initial.classId } : undefined);
  const steps = heroSteps(race, false);
  let step: HeroStep = 'class';
  let busy = false;

  const win = createWindow({ title: 'Held festlegen', sub: 'Klasse und Hintergrund für deinen Spielstand', cls: 'setup', icon: 'person', onClose: () => layer.requestClose() });
  const intro = h('div', { class: 'stp__intro', html: `${glyph('info', 16)}<span>Dein Spielstand stammt aus einer früheren Version. Lege fest, wer dein Held ist – Aussehen, Gold, Gegenstände und Aufträge bleiben erhalten, gesammelte Erfahrung zählt weiter.</span>` });
  const tabsHost = h('div', { class: 'stp__tabs' });
  const content = h('div', { class: 'stp__content' });
  const side = h('aside', { class: 'stp__side' });
  win.body.append(intro, h('div', { class: 'stp' }, h('div', { class: 'stp__main' }, tabsHost, content), side));

  const prevBtn = button('Zurück', () => go(-1), { variant: 'ghost' });
  const nextBtn = button('Weiter', () => go(1));
  const doneBtn = button(h('span', { class: 'ui-btn__label', html: `${glyph('check', 15)}<span>Festlegen</span>` }), () => void finish(), { variant: 'primary' });
  win.actions.append(button('Später', () => layer.requestClose(), { variant: 'ghost', tip: 'Du kannst das später im Heldenbogen (C) nachholen.' }), prevBtn, nextBtn, doneBtn);

  builder.onChange = () => renderSide();
  builder.onRerender = () => render();

  function go(d: number): void {
    const i = steps.findIndex((x) => x.id === step);
    const n = steps[Math.max(0, Math.min(steps.length - 1, i + d))];
    if (!n || n.id === step) return;
    step = n.id;
    ctx.sound('ui_click');
    render();
    content.scrollTop = 0;
  }

  function renderSide(): void {
    const check = builder.validate();
    side.replaceChildren();
    let sheet: HeroSheetUI | null = null;
    try {
      if (st) sheet = api.heroPreview(builder.value(), st.character.appearance, st.character.outfit);
    } catch (err) {
      console.warn('Vorschau fehlgeschlagen', err);
    }
    const valid = h('div', { class: `hero-valid ${check.ok ? 'is-ok' : 'is-bad'}`, html: `${glyph(check.ok ? 'check' : 'warn', 16)}<span></span>` });
    (valid.lastElementChild as HTMLElement).textContent = check.ok ? 'Bereit zum Festlegen' : check.reason;
    side.appendChild(valid);
    if (sheet) side.appendChild(heroSummaryCard(sheet, st?.character.name, { keepLevel: true }));
    doneBtn.disabled = busy || !check.ok;
  }

  function render(): void {
    const i = steps.findIndex((x) => x.id === step);
    tabsHost.replaceChildren(
      tabs(
        steps.map((x, k) => ({ id: x.id, label: `${k + 1}. ${x.label}`, tip: x.tip })),
        step,
        (id) => {
          if (id === step) return;
          step = id;
          ctx.sound('ui_click');
          render();
          content.scrollTop = 0;
        },
        'stp__tabbar',
      ),
    );
    const scroll = content.scrollTop;
    content.replaceChildren();
    if (step === 'background') builder.renderBackground(content);
    else if (step === 'talent') builder.renderTalent(content);
    else builder.renderClass(content);
    content.scrollTop = scroll;
    prevBtn.disabled = i <= 0;
    nextBtn.disabled = i >= steps.length - 1;
    renderSide();
    win.setTitle('Held festlegen', `${CLASS_MAP[builder.hero.classId]?.name ?? ''} · Schritt ${i + 1} von ${steps.length}`);
  }

  async function finish(): Promise<void> {
    if (busy) return;
    const check = builder.validate();
    if (!check.ok) {
      ctx.sound('ui_error');
      win.status.show(check.reason, 'bad');
      return;
    }
    busy = true;
    doneBtn.disabled = true;
    let r;
    try {
      r = api.completeSetup(builder.value());
    } catch (err) {
      r = { ok: false as const, reason: `Festlegen fehlgeschlagen: ${String((err as Error)?.message ?? err)}` };
    }
    busy = false;
    if (!ctx.hasLayer(layer)) return;
    if (!r.ok) {
      ctx.sound('ui_error');
      win.status.show(r.reason, 'bad');
      renderSide();
      return;
    }
    ctx.sound('quest_complete');
    ctx.notify(r.message ?? 'Dein Held ist bereit.', 'success');
    layer.requestClose();
  }

  const layer: Layer = {
    kind: 'panel',
    id: 'setup',
    el: win.el,
    refresh: () => renderSide(),
    onKey: (e) => {
      if (e.key === 'Enter' && !doneBtn.disabled) {
        void finish();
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
  render();
  return layer;
}
