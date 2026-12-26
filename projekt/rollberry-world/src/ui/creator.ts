/**
 * Charaktererschaffung in fünf (Menschen: sechs) Schritten: Volk, Aussehen, Klasse, Hintergrund, Talent, Überblick.
 * Links die Auswahl, rechts die 3D-Figur mit der Startausrüstung der Klasse.
 */
import { CLASS_MAP, RACE_HERO, TALENT_MAP } from '../data/hero';
import { ITEM_MAP, OUTFITS } from '../data/items';
import { BEARD_STYLE_LABELS, BODY_PRESETS, HAIR_STYLE_LABELS, RACES, RACE_MAP, defaultAppearance, sanitizeAppearance, raceLabel } from '../data/races';
import type { Appearance, BodyType, EquipmentMap, RaceDef, RaceId, RaceOptionDef } from '../data/types';
import { startEquipment } from '../rules/hero';
import type { ActionResult } from '../systems/state';
import type { HeroSheetUI } from './api';
import type { UICtx } from './ctx';
import { button, clamp, fmtDec, h } from './dom';
import { STAT_INFO } from './glossary';
import { HeroBuilder, heroSteps, type HeroStep } from './heroBuilder';
import { keepFocus, moveFocus, tabs } from './modal';

type LookTab = 'origin' | 'look';
type CrTab = LookTab | HeroStep;
const LOOK_TABS: { id: LookTab; label: string }[] = [
  { id: 'origin', label: 'Volk' },
  { id: 'look', label: 'Aussehen' },
];

/** Körperliche Eigenheiten eines Volkes (ohne Angaben zu Leben/Rüstung – die regelt das Heldensystem) */
function physicalTraits(r: RaceDef): string[] {
  return r.traits.filter((t) => !/Lebenspunkte|Rüstung/.test(t));
}

const MAX_NAME = 24;

function pick<T>(arr: readonly T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

function heightMeters(race: RaceDef, a: Appearance): number {
  const [lo, hi] = race.heightRange;
  return race.body.height * (lo + (hi - lo) * a.height) * (a.bodyType === 'f' ? 0.96 : 1);
}

export class Creator {
  readonly el: HTMLDivElement;
  visible = false;
  private app: Appearance = sanitizeAppearance(defaultAppearance('human', 'm'));
  private outfitId = OUTFITS[0].id;
  private name = '';
  private tab: CrTab = 'origin';
  private busy = false;
  private readonly tabsHost: HTMLDivElement;
  private readonly content: HTMLDivElement;
  private readonly err: HTMLDivElement;
  private readonly startBtn: HTMLButtonElement;
  private readonly backBtn: HTMLButtonElement;
  private readonly nextBtn: HTMLButtonElement;
  private readonly randBtn: HTMLButtonElement;
  private readonly plateName: HTMLDivElement;
  private readonly plateSub: HTMLDivElement;
  private builder: HeroBuilder;
  private sheet: HeroSheetUI | null = null;
  private check: ActionResult = { ok: true };
  private readonly stage: HTMLDivElement;
  private focus: 'body' | 'face' = 'body';
  private readonly focusBtns = new Map<string, HTMLButtonElement>();
  private drag: { id: number; x: number } | null = null;

  constructor(host: HTMLElement, private readonly ctx: UICtx, private readonly onBack: () => void) {
    this.builder = this.makeBuilder();
    this.tabsHost = h('div', { class: 'cr__tabs' });
    this.content = h('div', { class: 'cr__content' });
    this.err = h('div', { class: 'cr__error', role: 'alert' });
    this.randBtn = button('Zufällig', () => this.randomize(), { variant: 'ghost', tip: 'Aussehen, Kleidung und, falls leer, den Namen würfeln' });
    this.backBtn = button('Zurück', () => this.back(), { variant: 'ghost', cls: 'cr__back' });
    this.nextBtn = button('Weiter', () => this.step(1), { variant: 'primary', cls: 'cr__next' });
    this.startBtn = button('Abenteuer beginnen', () => void this.start(), { variant: 'primary', cls: 'cr__start' });

    const panel = h(
      'aside',
      { class: 'cr__panel' },
      this.tabsHost,
      this.content,
      this.err,
      h('footer', { class: 'cr__foot' }, this.backBtn, this.randBtn, h('div', { class: 'cr__gap' }), this.nextBtn, this.startBtn),
    );

    this.plateName = h('div', { class: 'cr__platename' });
    this.plateSub = h('div', { class: 'cr__platesub' });
    const views = h('div', { class: 'cr__views' });
    for (const [id, label] of [['body', 'Ganze Figur'], ['face', 'Gesicht']] as const) {
      const b = h('button', { class: 'ui-choice', type: 'button', text: label });
      b.addEventListener('click', () => {
        this.focus = id;
        this.ctx.api.preview.focus(id);
        this.ctx.sound('ui_click');
        this.syncCtrl();
      });
      this.focusBtns.set(id, b);
      views.appendChild(b);
    }
    this.stage = h('div', { class: 'cr__stage', tip: undefined }, h('div', { class: 'cr__plate' }, this.plateName, this.plateSub), views);
    this.stage.addEventListener('pointerdown', (e) => this.onPointerDown(e));
    this.stage.addEventListener('pointermove', (e) => this.onPointerMove(e));
    this.stage.addEventListener('pointerup', (e) => this.onPointerUp(e));
    this.stage.addEventListener('pointercancel', (e) => this.onPointerUp(e));
    this.stage.addEventListener('wheel', (e) => {
      e.preventDefault();
      const d = clamp(-e.deltaY * 0.0015, -0.4, 0.4);
      if (d !== 0) this.ctx.api.preview.zoomBy(d);
    }, { passive: false });

    this.el = h('div', { class: 'scr-creator' }, panel, this.stage);
    this.el.style.display = 'none';
    host.appendChild(this.el);
  }

  // ───────────── Sichtbarkeit ─────────────

  show(): void {
    this.visible = true;
    this.busy = false;
    this.app = sanitizeAppearance(defaultAppearance('human', 'm'));
    this.outfitId = OUTFITS[0].id;
    this.name = '';
    this.tab = 'origin';
    this.focus = 'body';
    this.builder = this.makeBuilder();
    this.err.classList.remove('is-visible');
    this.el.style.display = '';
    this.el.classList.remove('is-in');
    void this.el.offsetWidth;
    this.el.classList.add('is-in');
    this.setBusy(false);
    this.refreshHero();
    this.render();
    this.pushPreview();
    try {
      this.ctx.api.preview.setAnimation('idle');
      this.ctx.api.preview.focus('body');
    } catch {
      /* Vorschau optional */
    }
    this.syncCtrl();
  }

  hide(): void {
    this.visible = false;
    this.drag = null;
    this.el.style.display = 'none';
  }

  /** Tasten, solange der Generator sichtbar ist (kein Textfeld fokussiert) */
  onKey(e: KeyboardEvent): boolean {
    // hoch/runter wandert durch die Auswahl, danach auch links/rechts; ohne Auswahl drehen links/rechts die Figur
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown' || this.el.contains(document.activeElement)) {
      if (moveFocus(this.el, e.key)) return true;
    }
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      this.ctx.api.preview.rotateBy(e.key === 'ArrowLeft' ? -0.2 : 0.2);
      return true;
    }
    if (e.key === '+' || e.key === '=') {
      this.ctx.api.preview.zoomBy(0.25);
      return true;
    }
    if (e.key === '-') {
      this.ctx.api.preview.zoomBy(-0.25);
      return true;
    }
    return false;
  }

  // ───────────── Bühne ─────────────

  private onPointerDown(e: PointerEvent): void {
    if ((e.target as HTMLElement).closest('button')) return;
    if (e.button !== 0 && e.button !== 2) return;
    this.drag = { id: e.pointerId, x: e.clientX };
    try {
      this.stage.setPointerCapture(e.pointerId);
    } catch {
      /* ignorieren */
    }
    this.stage.classList.add('is-dragging');
  }

  private onPointerMove(e: PointerEvent): void {
    if (!this.drag || e.pointerId !== this.drag.id) return;
    const dx = e.clientX - this.drag.x;
    this.drag.x = e.clientX;
    if (dx !== 0) this.ctx.api.preview.rotateBy(dx * 0.012);
  }

  private onPointerUp(e: PointerEvent): void {
    if (!this.drag || e.pointerId !== this.drag.id) return;
    this.drag = null;
    this.stage.classList.remove('is-dragging');
    try {
      this.stage.releasePointerCapture(e.pointerId);
    } catch {
      /* ignorieren */
    }
  }

  private syncCtrl(): void {
    for (const [id, b] of this.focusBtns) b.classList.toggle('is-active', id === this.focus);
  }

  // ───────────── Zustand ─────────────

  private get race(): RaceDef {
    return RACE_MAP[this.app.race] ?? RACE_MAP.human;
  }

  /** Startausrüstung am Vorschaumodell: Kleidung des Outfits + Ausrüstung der Klasse (wie beim Spielstart) */
  private equipment(): EquipmentMap {
    try {
      return startEquipment(this.outfitId, this.builder.hero.classId);
    } catch {
      return { ...(OUTFITS.find((o) => o.id === this.outfitId) ?? OUTFITS[0]).equipment };
    }
  }

  private makeBuilder(): HeroBuilder {
    const b = new HeroBuilder(this.ctx, this.app.race);
    b.onChange = () => {
      this.refreshHero();
      this.pushPreview();
    };
    b.onRerender = () => {
      this.renderTabs();
      this.renderContent();
    };
    return b;
  }

  /** Heldenvorschau (api.heroPreview) und Prüfung (api.validateHero) auffrischen */
  private refreshHero(): void {
    this.check = this.builder.validate();
    try {
      this.sheet = this.ctx.api.heroPreview(this.builder.value(), sanitizeAppearance(this.app), this.outfitId);
    } catch (err) {
      console.warn('Heldenvorschau fehlgeschlagen', err);
      this.sheet = null;
    }
    this.startBtn.disabled = this.busy || !this.check.ok;
    this.updatePlate();
  }

  private step(d: number): void {
    const order = this.order();
    const n = order[order.indexOf(this.tab) + d];
    if (n) this.gotoTab(n);
  }

  private gotoTab(id: CrTab): void {
    if (id === this.tab) return;
    this.tab = id;
    this.ctx.sound('ui_click');
    this.render();
    this.content.scrollTop = 0;
  }

  private pushPreview(): void {
    try {
      this.ctx.api.preview.setCharacter(sanitizeAppearance(this.app), this.equipment());
    } catch (err) {
      console.warn('Vorschau fehlgeschlagen', err);
    }
    this.updatePlate();
  }

  private apply(partial: Partial<Appearance>, rerender = true): void {
    this.app = sanitizeAppearance({ ...this.app, ...partial, raceOptions: { ...this.app.raceOptions, ...(partial.raceOptions ?? {}) } });
    this.pushPreview();
    if (rerender) this.renderContent();
  }

  private setRace(id: RaceId): void {
    if (id === this.app.race) return;
    this.app = sanitizeAppearance(defaultAppearance(id, this.app.bodyType));
    this.ctx.sound('ui_click');
    // löst über onChange Vorschau und Prüfung aus
    this.builder.setRace(id);
    if (this.tab === 'talent' && !this.builder.needsBonusTalent) this.tab = 'summary';
    this.renderTabs();
    this.renderContent();
  }

  private setBodyType(bt: BodyType): void {
    if (bt === this.app.bodyType) return;
    const d = defaultAppearance(this.app.race, bt);
    this.apply({ bodyType: bt, beardStyle: d.beardStyle });
  }

  private randomize(): void {
    const r = this.race;
    const bodyType: BodyType = Math.random() < 0.5 ? 'm' : 'f';
    const raceOptions: Record<string, number | string> = {};
    for (const o of r.options) {
      if (o.type === 'slider') {
        const steps = Math.round((o.max - o.min) / o.step);
        raceOptions[o.id] = Number((o.min + Math.floor(Math.random() * (steps + 1)) * o.step).toFixed(4));
      } else if (o.type === 'choice') raceOptions[o.id] = pick(o.choices).id;
      else raceOptions[o.id] = pick(o.colors);
    }
    const beards = r.beard.styles;
    const beardStyle = bodyType === 'f' ? (Math.random() < 0.85 || !beards.length ? 'none' : pick(beards)) : beards.length ? pick(beards) : 'none';
    this.app = sanitizeAppearance({
      race: r.id,
      bodyType,
      bodyPreset: pick(BODY_PRESETS).id,
      facePreset: pick(r.facePresets).id,
      height: Math.round(Math.random() * 100) / 100,
      skin: pick(r.skin.colors),
      hairStyle: pick(r.hair.styles),
      hairColor: pick(r.hair.colors),
      beardStyle,
      eyeColor: pick(r.eyeColors),
      raceOptions,
    });
    this.outfitId = pick(OUTFITS).id;
    if (!this.name.trim()) this.name = pick(r.names[bodyType]);
    this.ctx.sound('ui_click');
    this.refreshHero();
    this.pushPreview();
    this.renderContent();
  }

  private suggestName(): string {
    const list = this.race.names[this.app.bodyType] ?? this.race.names.m;
    const others = list.filter((n) => n !== this.name);
    return pick(others.length ? others : list);
  }

  /** Einen Schritt zurück, vom ersten Schritt ins Hauptmenü */
  private back(): void {
    if (this.busy) return;
    if (this.tab !== 'origin') {
      this.step(-1);
      return;
    }
    this.ctx.sound('ui_click');
    this.onBack();
  }

  private async start(): Promise<void> {
    if (this.busy) return;
    const name = this.name.replace(/\s+/g, ' ').trim();
    if (name.length < 1 || name.length > MAX_NAME) {
      this.showError(name.length < 1 ? 'Bitte gib deiner Figur einen Namen (1–24 Zeichen).' : 'Der Name darf höchstens 24 Zeichen lang sein.');
      if (this.tab !== 'origin') {
        this.tab = 'origin';
        this.render();
      }
      const input = this.content.querySelector<HTMLInputElement>('.cr__name');
      input?.classList.add('is-invalid');
      input?.focus();
      return;
    }
    this.refreshHero();
    if (!this.check.ok) {
      this.showError(this.check.reason);
      this.gotoTab(this.builder.needsBonusTalent && !this.builder.hero.bonusTalent ? 'talent' : 'summary');
      return;
    }
    this.err.classList.remove('is-visible');
    this.ctx.sound('ui_click');
    this.setBusy(true);
    try {
      const res = await this.ctx.api.startNewGame({
        name,
        appearance: sanitizeAppearance(this.app),
        outfitId: this.outfitId,
        hero: this.builder.value(),
      });
      if (!res.ok) {
        this.showError(res.reason);
        this.setBusy(false);
      }
    } catch (err) {
      this.showError(`Das Spiel konnte nicht gestartet werden: ${String((err as Error)?.message ?? err)}`);
      this.setBusy(false);
    }
  }

  private setBusy(b: boolean): void {
    this.busy = b;
    this.startBtn.disabled = b || !this.check.ok;
    this.backBtn.disabled = b;
    this.randBtn.disabled = b;
    (this.startBtn.querySelector('.ui-btn__label') as HTMLElement).textContent = b ? 'Wird gestartet …' : 'Abenteuer beginnen';
  }

  private showError(text: string): void {
    this.ctx.sound('ui_error');
    this.err.textContent = text;
    this.err.classList.add('is-visible');
  }

  private updatePlate(): void {
    const r = this.race;
    this.plateName.textContent = this.name.trim();
    const cls = CLASS_MAP[this.builder.hero.classId];
    this.plateSub.textContent = [raceLabel(this.app.race, this.app.bodyType), this.app.bodyType === 'f' ? cls?.nameF : cls?.name, this.sheet ? `${this.sheet.maxHp} Leben` : ''].filter(Boolean).join(', ');
  }

  // ───────────── Darstellung ─────────────

  private render(): void {
    keepFocus(this.el, () => {
      this.renderTabs();
      this.fillContent();
    });
  }

  private renderContent(): void {
    keepFocus(this.el, () => this.fillContent());
  }

  private renderTabs(): void {
    const steps = heroSteps(this.app.race);
    this.tabsHost.replaceChildren(tabs<string>([...LOOK_TABS, ...steps], this.tab, (id) => this.gotoTab(id as CrTab)));
    // offene Wahl: der Schritt trägt einen Punkt
    if (this.builder.needsBonusTalent && !this.builder.hero.bonusTalent) this.tabsHost.querySelector('[data-tab="talent"]')?.classList.add('is-todo');
    this.el.dataset.tab = this.tab;
    const last = this.order().indexOf(this.tab) === this.order().length - 1;
    // immer nur ein Hauptknopf: bis zum Überblick „Weiter“, dort „Abenteuer beginnen“
    this.nextBtn.style.display = last ? 'none' : '';
    this.startBtn.style.display = last ? '' : 'none';
    (this.backBtn.querySelector('.ui-btn__label') as HTMLElement).textContent = this.tab === 'origin' ? 'Zum Hauptmenü' : 'Zurück';
    this.randBtn.style.visibility = this.tab === 'origin' || this.tab === 'look' ? '' : 'hidden';
  }

  /** Reihenfolge aller Schritte (für „Weiter“) */
  private order(): CrTab[] {
    return [...LOOK_TABS.map((t) => t.id), ...heroSteps(this.app.race).map((x) => x.id)];
  }

  private fillContent(): void {
    const scroll = this.content.scrollTop;
    this.content.replaceChildren();
    switch (this.tab) {
      case 'origin':
        this.renderOrigin();
        break;
      case 'look':
        this.renderLook();
        break;
      case 'class':
        this.builder.renderClass(this.content);
        break;
      case 'background':
        this.builder.renderBackground(this.content);
        break;
      case 'talent':
        this.builder.renderTalent(this.content);
        break;
      case 'summary':
        this.builder.renderSummary(this.content, this.sheet, this.check, this.name);
        break;
    }
    this.content.scrollTop = scroll;
    this.updatePlate();
  }

  private sec(title: string, ...children: (Node | null)[]): HTMLElement {
    return h('section', { class: 'cr__sec' }, h('h3', { class: 'cr__sectitle', text: title }), ...children);
  }

  private choices(items: { id: string; label: string }[], selected: string, onPick: (id: string) => void): HTMLDivElement {
    const row = h('div', { class: 'ui-choices' });
    for (const it of items) {
      const b = h('button', { class: `ui-choice${it.id === selected ? ' is-active' : ''}`, type: 'button', text: it.label, 'aria-pressed': it.id === selected ? 'true' : 'false' });
      b.addEventListener('click', () => {
        if (it.id === selected) return;
        this.ctx.sound('ui_click');
        onPick(it.id);
      });
      row.appendChild(b);
    }
    return row;
  }

  private swatches(colors: string[], selected: string, onPick: (c: string) => void, label: string): HTMLDivElement {
    const row = h('div', { class: 'ui-swatches', role: 'radiogroup', 'aria-label': label });
    colors.forEach((c, i) => {
      const b = h('button', { class: `ui-swatch${c.toLowerCase() === String(selected).toLowerCase() ? ' is-active' : ''}`, type: 'button', role: 'radio', 'aria-label': `${label} ${i + 1}`, style: { background: c } });
      b.addEventListener('click', () => {
        this.ctx.sound('ui_click');
        onPick(c);
      });
      row.appendChild(b);
    });
    return row;
  }

  private slider(label: string, min: number, max: number, step: number, value: number, fmt: (v: number) => string, onInput: (v: number) => void): HTMLDivElement {
    const out = h('span', { class: 'set__value', text: fmt(value) });
    const input = h('input', { class: 'ui-range', type: 'range', min: String(min), max: String(max), step: String(step), value: String(value), 'aria-label': label });
    const sync = () => input.style.setProperty('--pos', `${((Number(input.value) - min) / (max - min || 1)) * 100}%`);
    sync();
    input.addEventListener('input', () => {
      const v = Number(input.value);
      out.textContent = fmt(v);
      sync();
      onInput(v);
    });
    return h('div', { class: 'set__slider' }, input, out);
  }

  private select(label: string, options: { id: string; label: string }[], value: string, onChange: (v: string) => void): HTMLSelectElement {
    const sel = h('select', { class: 'ui-select', 'aria-label': label });
    for (const o of options) sel.appendChild(h('option', { value: o.id, text: o.label, selected: o.id === value }));
    sel.value = value;
    sel.addEventListener('change', () => {
      this.ctx.sound('ui_click');
      onChange(sel.value);
    });
    return sel;
  }

  private renderOrigin(): void {
    const input = h('input', { class: 'ui-input cr__name', type: 'text', maxlength: String(MAX_NAME), placeholder: 'Name deiner Figur', value: this.name, autocomplete: 'off', spellcheck: 'false', 'aria-label': 'Name' });
    const changed = (): void => {
      input.classList.remove('is-invalid');
      this.err.classList.remove('is-visible');
      this.updatePlate();
    };
    input.addEventListener('input', () => {
      this.name = input.value.slice(0, MAX_NAME);
      changed();
    });
    const suggest = button('Vorschlag', () => {
      this.name = this.suggestName();
      input.value = this.name;
      this.ctx.sound('ui_click');
      changed();
    }, { tip: `Ein typischer Name für ${this.race.plural}` });
    this.content.appendChild(h('div', { class: 'cr__namerow' }, input, suggest));

    const grid = h('div', { class: 'cr__races' });
    for (const r of RACES) {
      const active = r.id === this.app.race;
      const card = h('button', { class: `cr__race opt${active ? ' is-active' : ''}`, type: 'button', 'aria-pressed': active ? 'true' : 'false' }, h('span', { class: 'cr__raceface', style: { background: r.skin.colors[Math.min(2, r.skin.colors.length - 1)] } }), h('span', { class: 'cr__race-name', text: r.name }));
      // Gesicht des Volks (erscheint, sobald es aufgenommen ist; bis dahin steht dort die Hautfarbe)
      const face = this.ctx.api.racePortrait?.(r.id);
      if (face) {
        face.className = '';
        card.firstElementChild?.appendChild(face);
      }
      card.addEventListener('click', () => this.setRace(r.id));
      grid.appendChild(card);
    }
    this.content.appendChild(grid);

    const r = this.race;
    const rh = RACE_HERO[r.id];
    const row = (label: string, text: string): HTMLElement => h('div', { class: 'hero-row' }, h('span', { class: 'hero-row__label', text: label }), h('div', { class: 'hero-row__content' }, h('p', { class: 'hero-line', text })));
    const detail = h('div', { class: 'hero-detail' }, h('h3', { class: 'hero-detail__name', text: r.plural }), h('p', { class: 'csh__read', text: r.description }));
    if (rh) {
      const bonus = [...Object.entries(rh.statBonus).map(([k, v]) => `+${v} ${STAT_INFO[k as keyof typeof STAT_INFO]?.label ?? k}`), rh.hpBonus ? `+${rh.hpBonus} Leben` : ''].filter(Boolean).join(', ');
      const talents = [...rh.talents.map((t) => TALENT_MAP[t]?.name ?? t), rh.bonusTalent ? 'eines nach Wahl' : ''].filter(Boolean).join(', ');
      if (bonus) detail.appendChild(row('Bonus', bonus));
      if (talents) detail.appendChild(row('Talente', talents));
      detail.appendChild(row(rh.passive.name, rh.passive.description));
    }
    const phys = physicalTraits(r);
    if (phys.length) detail.appendChild(row('Körper', phys.join(', ')));
    this.content.appendChild(detail);
  }

  /** Alles Sichtbare auf einer Seite: Körper, Farben, Haare, Merkmale des Volkes, Kleidung */
  private renderLook(): void {
    const r = this.race;
    const add = (title: string, node: Node): void => {
      this.content.appendChild(this.sec(title, node));
    };
    add('Körperbau', this.choices([{ id: 'm', label: 'Männlich' }, { id: 'f', label: 'Weiblich' }], this.app.bodyType, (id) => this.setBodyType(id as BodyType)));
    add('Statur', this.choices(BODY_PRESETS.map((b) => ({ id: b.id, label: b.label })), this.app.bodyPreset, (id) => this.apply({ bodyPreset: id })));
    add('Größe', this.slider('Körpergröße', 0, 1, 0.01, this.app.height, (v) => `${fmtDec(heightMeters(r, { ...this.app, height: v }), 2)} m`, (v) => this.apply({ height: v }, false)));
    add('Gesichtszüge', this.choices(r.facePresets.map((f) => ({ id: f.id, label: f.label })), this.app.facePreset, (id) => this.apply({ facePreset: id })));
    add(r.skin.label, this.swatches(r.skin.colors, this.app.skin, (c) => this.apply({ skin: c }), r.skin.label));
    add('Augenfarbe', this.swatches(r.eyeColors, this.app.eyeColor, (c) => this.apply({ eyeColor: c }), 'Augenfarbe'));
    if (!(r.hair.styles.length === 1 && r.hair.styles[0] === 'none')) {
      add('Frisur', this.select('Frisur', r.hair.styles.map((s) => ({ id: s, label: HAIR_STYLE_LABELS[s] ?? s })), this.app.hairStyle, (v) => this.apply({ hairStyle: v })));
      add('Haarfarbe', this.swatches(r.hair.colors, this.app.hairColor, (c) => this.apply({ hairColor: c }), 'Haarfarbe'));
    }
    if (r.beard.styles.some((s) => s !== 'none')) {
      const opts = r.beard.styles.includes('none') ? r.beard.styles : ['none', ...r.beard.styles];
      add('Bart', this.select('Bart', opts.map((s) => ({ id: s, label: BEARD_STYLE_LABELS[s] ?? s })), this.app.beardStyle, (v) => this.apply({ beardStyle: v })));
    }
    for (const o of r.options) this.content.appendChild(this.renderOption(o));
    add('Kleidung', this.choices(OUTFITS.map((o) => ({ id: o.id, label: o.name })), this.outfitId, (id) => this.setOutfit(id)));
    const outfit = OUTFITS.find((o) => o.id === this.outfitId);
    const cls = CLASS_MAP[this.builder.hero.classId];
    const kit = Object.values(cls?.kit.equipment ?? {}).filter((id): id is string => !!id && !!ITEM_MAP[id]).map((id) => ITEM_MAP[id].name);
    if (outfit) this.content.appendChild(h('p', { class: 'cr__note', text: `${outfit.description}${cls && kit.length ? ` Als ${this.app.bodyType === 'f' ? cls.nameF : cls.name} trägst du darüber: ${kit.join(', ')}.` : ''}` }));
  }

  private setOutfit(id: string): void {
    this.outfitId = id;
    this.refreshHero();
    this.pushPreview();
    this.renderContent();
  }

  private renderOption(o: RaceOptionDef): HTMLElement {
    const cur = this.app.raceOptions[o.id];
    if (o.type === 'slider') {
      const v = typeof cur === 'number' ? cur : o.default;
      const fmt = (x: number) => (o.min >= 0 && o.max <= 1 ? `${Math.round(x * 100)} %` : `${fmtDec(x, 2)}×`);
      return this.sec(o.label, this.slider(o.label, o.min, o.max, o.step, v, fmt, (x) => this.apply({ raceOptions: { [o.id]: x } }, false)));
    }
    if (o.type === 'choice') {
      return this.sec(o.label, this.choices(o.choices, String(cur ?? o.default), (id) => this.apply({ raceOptions: { [o.id]: id } })));
    }
    return this.sec(o.label, this.swatches(o.colors, String(cur ?? o.default), (c) => this.apply({ raceOptions: { [o.id]: c } }), o.label));
  }

}
