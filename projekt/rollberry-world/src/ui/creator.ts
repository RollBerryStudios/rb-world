/**
 * Charaktererschaffung: Seitenleiste links (Volk und Aussehen, dann Klasse, Hintergrund, ggf. Bonustalent und
 * „Dein Held“), rechts transparente Bühne für die 3D-Vorschau mit der Startausrüstung der Klasse.
 */
import { CLASS_MAP, RACE_HERO, TALENT_MAP } from '../data/hero';
import { ITEM_MAP, OUTFITS, START_ITEMS } from '../data/items';
import { BEARD_STYLE_LABELS, BODY_PRESETS, HAIR_STYLE_LABELS, RACES, RACE_MAP, defaultAppearance, sanitizeAppearance } from '../data/races';
import type { Appearance, BodyType, EquipmentMap, RaceDef, RaceId, RaceOptionDef } from '../data/types';
import { startEquipment } from '../rules/hero';
import type { ActionResult } from '../systems/state';
import type { HeroSheetUI } from './api';
import type { UICtx } from './ctx';
import { button, clamp, esc, fmtDec, glyph, h, itemTipHtml, setRichTip } from './dom';
import { STAT_INFO } from './glossary';
import { HERO_STEPS, HeroBuilder, heroSteps, type HeroStep } from './heroBuilder';
import { iconSvg } from './icons';
import { tabs } from './modal';

type LookTab = 'origin' | 'body' | 'look' | 'traits' | 'outfit';
type CrTab = LookTab | HeroStep;
const TAB_LABELS: { id: LookTab; label: string; tip?: string }[] = [
  { id: 'origin', label: 'Volk', tip: 'Name und Volk' },
  { id: 'body', label: 'Körper', tip: 'Körperbau, Statur, Gesicht und Größe' },
  { id: 'look', label: 'Aussehen', tip: 'Haut, Augen, Haare und Bart' },
  { id: 'traits', label: 'Merkmale', tip: 'Besondere Merkmale deines Volkes' },
  { id: 'outfit', label: 'Kleidung', tip: 'Startkleidung' },
];
const HERO_TAB_IDS = new Set<string>(HERO_STEPS.map((x) => x.id));

/** Körperliche Eigenheiten eines Volkes (ohne Angaben zu Leben/Rüstung – die regelt das Heldensystem) */
function physicalTraits(r: RaceDef): string[] {
  return r.traits.filter((t) => !/Lebenspunkte|Rüstung/.test(t));
}

/** Kurzinfo eines Volkes für Karten/Tooltips: „Weltgewandt · +1 Kraft“ */
function raceHeroLine(id: RaceId): string {
  const rh = RACE_HERO[id];
  if (!rh) return '';
  const bonus = Object.entries(rh.statBonus).map(([k, v]) => `+${v} ${STAT_INFO[k as keyof typeof STAT_INFO]?.label ?? k}`).join(', ');
  return [rh.passive.name, bonus].filter(Boolean).join(' · ');
}

function raceHeroTipHtml(r: RaceDef): string {
  const rh = RACE_HERO[r.id];
  const talents = rh?.talents.map((t) => TALENT_MAP[t]?.name ?? t) ?? [];
  const items: string[] = [];
  if (rh) items.push(`<li><b>${esc(raceHeroLine(r.id))}</b></li>`);
  if (talents.length) items.push(`<li>Talent${talents.length > 1 ? 'e' : ''}: ${esc(talents.join(', '))}</li>`);
  if (rh?.bonusTalent) items.push('<li>Ein Talent nach Wahl</li>');
  if (rh?.hpBonus) items.push(`<li>+${rh.hpBonus} Leben</li>`);
  return `<div class="tip-race"><div class="tip-race__name">${esc(r.name)}</div><div class="tip-race__desc">${esc(r.description)}</div><ul>${items.join('')}</ul>${rh ? `<div class="tip-race__desc"><i>${esc(rh.passive.description)}</i></div>` : ''}</div>`;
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
  private readonly randBtn: HTMLButtonElement;
  private readonly plateName: HTMLDivElement;
  private readonly plateSub: HTMLDivElement;
  private readonly plateStats: HTMLDivElement;
  private readonly heroHint: HTMLDivElement;
  private builder: HeroBuilder;
  private sheet: HeroSheetUI | null = null;
  private check: ActionResult = { ok: true };
  private readonly stage: HTMLDivElement;
  private anim: 'idle' | 'walk' | 'run' | 'talk' = 'idle';
  private focus: 'body' | 'face' = 'body';
  private readonly animBtns = new Map<string, HTMLButtonElement>();
  private readonly focusBtns = new Map<string, HTMLButtonElement>();
  private drag: { id: number; x: number } | null = null;

  constructor(host: HTMLElement, private readonly ctx: UICtx, private readonly onBack: () => void) {
    this.builder = this.makeBuilder();
    this.tabsHost = h('div', { class: 'cr__tabs' });
    this.heroHint = h('div', { class: 'cr__herohint' });
    this.content = h('div', { class: 'cr__content' });
    this.err = h('div', { class: 'cr__error', role: 'alert' });
    this.randBtn = button(h('span', { class: 'ui-btn__label', html: `${glyph('dice', 16)}<span>Zufällig</span>` }), () => this.randomize(), { variant: 'small', tip: 'Alle Merkmale dieser Herkunft zufällig wählen', cls: 'cr__rand' });
    this.backBtn = button('Zurück', () => this.back(), { variant: 'ghost small', tip: 'Zurück zum Hauptmenü' });
    this.startBtn = button('Abenteuer beginnen', () => void this.start(), { variant: 'primary', cls: 'cr__start' });

    const panel = h(
      'aside',
      { class: 'cr__panel' },
      h('header', { class: 'cr__head' }, h('h1', { class: 'cr__title', text: 'Erschaffe deinen Helden' }), h('p', { class: 'cr__lead', text: 'Wer wirst du in Eichenfurt sein?' })),
      this.tabsHost,
      this.content,
      this.err,
      h('footer', { class: 'cr__foot' }, h('div', { class: 'cr__foot-row' }, this.randBtn, h('div', { class: 'cr__foot-gap' }), this.backBtn), this.heroHint, this.startBtn),
    );

    this.plateName = h('div', { class: 'cr__plate-name' });
    this.plateSub = h('div', { class: 'cr__plate-sub' });
    this.plateStats = h('div', { class: 'cr__plate-stats' });
    const controls = h('div', { class: 'cr__controls' });
    const viewGroup = h('div', { class: 'cr__ctrlgroup' }, h('span', { class: 'cr__ctrllabel', text: 'Ansicht' }));
    for (const [id, label, icon] of [['face', 'Gesicht', 'face'], ['body', 'Ganzkörper', 'body']] as const) {
      const b = h('button', { class: 'cr__ctrl', type: 'button', html: `${glyph(icon, 16)}<span>${label}</span>`, tip: id === 'face' ? 'Nah an das Gesicht heranzoomen' : 'Die ganze Figur zeigen' });
      b.addEventListener('click', () => {
        this.focus = id;
        this.ctx.api.preview.focus(id);
        this.ctx.sound('ui_click');
        this.syncCtrl();
      });
      this.focusBtns.set(id, b);
      viewGroup.appendChild(b);
    }
    const zoomOut = h('button', { class: 'cr__ctrl cr__ctrl--icon', type: 'button', html: glyph('minus', 16), tip: 'Herauszoomen', 'aria-label': 'Herauszoomen' });
    const zoomIn = h('button', { class: 'cr__ctrl cr__ctrl--icon', type: 'button', html: glyph('plus', 16), tip: 'Heranzoomen', 'aria-label': 'Heranzoomen' });
    zoomOut.addEventListener('click', () => this.ctx.api.preview.zoomBy(-0.25));
    zoomIn.addEventListener('click', () => this.ctx.api.preview.zoomBy(0.25));
    viewGroup.append(zoomOut, zoomIn);
    const animGroup = h('div', { class: 'cr__ctrlgroup' }, h('span', { class: 'cr__ctrllabel', text: 'Haltung' }));
    for (const [id, label] of [['idle', 'Stehen'], ['walk', 'Gehen'], ['run', 'Laufen'], ['talk', 'Sprechen']] as const) {
      const b = h('button', { class: 'cr__ctrl', type: 'button', text: label });
      b.addEventListener('click', () => {
        this.anim = id;
        this.ctx.api.preview.setAnimation(id);
        this.ctx.sound('ui_click');
        this.syncCtrl();
      });
      this.animBtns.set(id, b);
      animGroup.appendChild(b);
    }
    controls.append(viewGroup, animGroup);

    this.stage = h(
      'div',
      { class: 'cr__stage' },
      h('div', { class: 'cr__plate' }, this.plateName, this.plateSub, this.plateStats),
      h('div', { class: 'cr__hint', html: `${glyph('rotate', 15)}<span>Ziehen zum Drehen · Mausrad zum Zoomen</span>` }),
      controls,
    );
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
    this.anim = 'idle';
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
    for (const [id, b] of this.animBtns) b.classList.toggle('is-active', id === this.anim);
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
    if (this.check.ok) {
      this.heroHint.classList.remove('is-visible');
      this.heroHint.replaceChildren();
    } else {
      const reason = this.check.reason;
      const target: CrTab = this.builder.needsBonusTalent && !this.builder.hero.bonusTalent ? 'talent' : 'summary';
      // Fehlende Wahl (Bonustalent) ist ein freundlicher Hinweis, kein Fehler
      this.heroHint.className = `cr__herohint is-visible${target === 'talent' ? ' is-info' : ''}`;
      const go = h('button', { class: 'cr__herohint-go', type: 'button', text: 'Ansehen' });
      go.addEventListener('click', () => this.gotoTab(target));
      this.heroHint.replaceChildren(h('span', { html: glyph(target === 'talent' ? 'info' : 'warn', 14) }), h('span', { class: 'cr__herohint-text', text: reason }), go);
    }
    this.updatePlate();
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

  private back(): void {
    if (this.busy) return;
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
    (this.startBtn.querySelector('.ui-btn__label') as HTMLElement).textContent = b ? 'Die Reise beginnt …' : 'Abenteuer beginnen';
  }

  private showError(text: string): void {
    this.ctx.sound('ui_error');
    this.err.innerHTML = `${glyph('warn', 16)}<span></span>`;
    (this.err.lastElementChild as HTMLElement).textContent = text;
    this.err.classList.add('is-visible');
  }

  private updatePlate(): void {
    const r = this.race;
    this.plateName.textContent = this.name.trim() || 'Namenlos';
    const cls = CLASS_MAP[this.builder.hero.classId];
    this.plateSub.textContent = `${r.name} · ${cls?.name ?? ''} · ${this.app.bodyType === 'f' ? 'weiblich' : 'männlich'} · ${fmtDec(heightMeters(r, this.app), 2)} m`;
    const s = this.sheet;
    if (!s) {
      this.plateStats.replaceChildren();
      return;
    }
    const chip = (icon: string, label: string, value: string, tip?: string) => h('span', { class: 'cr__pstat', tip, html: `${glyph(icon, 13)}<span class="cr__pstat-l">${esc(label)}</span><b>${esc(value)}</b>` });
    this.plateStats.replaceChildren(
      chip('heart', 'Leben', String(s.maxHp)),
      ...s.stats.map((st) => chip(STAT_INFO[st.id]?.icon ?? 'star', STAT_INFO[st.id]?.short ?? st.label, String(st.value), `${st.label}: ${st.description}`)),
      h('span', { class: 'cr__pstat cr__pstat--text', html: `${glyph('scroll', 13)}<span>${esc(s.backgroundName)}</span>` }),
    );
  }

  // ───────────── Darstellung ─────────────

  private render(): void {
    this.renderTabs();
    this.renderContent();
  }

  /** Zwei Reiterreihen: Erscheinung und Held */
  private renderTabs(): void {
    const steps = heroSteps(this.app.race);
    const row2 = tabs<string>(steps.map((x) => ({ id: x.id, label: x.label, tip: x.tip })), this.tab, (id) => this.gotoTab(id as CrTab), 'ui-tabs--creator ui-tabs--hero');
    const sum = row2.querySelector<HTMLElement>('[data-tab="summary"]');
    if (sum) {
      const todo = !this.check.ok && this.builder.needsBonusTalent && !this.builder.hero.bonusTalent;
      sum.classList.add(this.check.ok ? 'is-ok' : todo ? 'is-todo' : 'is-bad');
      sum.insertAdjacentHTML('afterbegin', glyph(this.check.ok ? 'check' : todo ? 'info' : 'warn', 12));
    }
    const tal = row2.querySelector<HTMLElement>('[data-tab="talent"]');
    if (tal && !this.builder.hero.bonusTalent) {
      tal.classList.add('is-todo');
      tal.insertAdjacentHTML('afterbegin', glyph('info', 12));
    }
    const row1 = tabs<string>(TAB_LABELS, this.tab, (id) => this.gotoTab(id as CrTab), 'ui-tabs--creator');
    row1.setAttribute('aria-label', 'Erscheinung');
    row2.setAttribute('aria-label', 'Held');
    this.tabsHost.replaceChildren(h('div', { class: 'cr__tabrow' }, row1), h('div', { class: 'cr__tabrow' }, row2));
    this.el.classList.toggle('is-hero', HERO_TAB_IDS.has(this.tab));
    // Hinweis unten nicht doppelt: auf „Dein Held“ und „Talent“ steht er schon im Inhalt
    this.el.dataset.tab = this.tab;
  }

  /** Reihenfolge aller Schritte (für „Weiter“) */
  private order(): CrTab[] {
    return [...TAB_LABELS.map((t) => t.id), ...heroSteps(this.app.race).map((x) => x.id)];
  }

  /** „Weiter“-Knopf am Ende eines Schritts */
  private nextButton(): HTMLElement | null {
    const order = this.order();
    const i = order.indexOf(this.tab);
    const next = order[i + 1];
    if (!next) return null;
    const label = TAB_LABELS.find((t) => t.id === next)?.label ?? HERO_STEPS.find((x) => x.id === next)?.label ?? '';
    const b = h('button', { class: 'cr__next', type: 'button', html: `<span>Weiter: ${esc(label)}</span>${glyph('play', 12)}` });
    b.addEventListener('click', () => {
      this.gotoTab(next);
    });
    return h('div', { class: 'cr__nextrow' }, b);
  }

  private renderContent(): void {
    const scroll = this.content.scrollTop;
    this.content.replaceChildren();
    switch (this.tab) {
      case 'origin':
        this.renderOrigin();
        break;
      case 'body':
        this.renderBody();
        break;
      case 'look':
        this.renderLook();
        break;
      case 'traits':
        this.renderTraits();
        break;
      case 'outfit':
        this.renderOutfit();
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
    const next = this.nextButton();
    if (next) this.content.appendChild(next);
    this.content.scrollTop = scroll;
    this.updatePlate();
  }

  private sec(title: string, ...children: (Node | null)[]): HTMLElement {
    return h('section', { class: 'cr__sec' }, h('h3', { class: 'cr__sectitle', text: title }), ...children);
  }

  private choices(items: { id: string; label: string; tip?: string }[], selected: string, onPick: (id: string) => void, cls = ''): HTMLDivElement {
    const row = h('div', { class: `ui-choices ${cls}` });
    for (const it of items) {
      const b = h('button', { class: `ui-choice${it.id === selected ? ' is-active' : ''}`, type: 'button', text: it.label, tip: it.tip, 'aria-pressed': it.id === selected ? 'true' : 'false' });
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
      const b = h('button', { class: `ui-swatch${c.toLowerCase() === String(selected).toLowerCase() ? ' is-active' : ''}`, type: 'button', role: 'radio', tip: `${label} ${i + 1}`, 'aria-label': `${label} ${i + 1}`, style: { background: c } });
      b.addEventListener('click', () => {
        this.ctx.sound('ui_click');
        onPick(c);
      });
      row.appendChild(b);
    });
    return row;
  }

  private slider(label: string, min: number, max: number, step: number, value: number, fmt: (v: number) => string, onInput: (v: number) => void, ariaLabel?: string, hint?: string): HTMLDivElement {
    const out = h('span', { class: 'ui-field__value', text: fmt(value) });
    const input = h('input', { class: 'ui-range', type: 'range', min: String(min), max: String(max), step: String(step), value: String(value), 'aria-label': ariaLabel ?? label });
    const sync = () => {
      const pct = ((Number(input.value) - min) / (max - min || 1)) * 100;
      input.style.setProperty('--fill', `${pct}%`);
    };
    sync();
    input.addEventListener('input', () => {
      const v = Number(input.value);
      out.textContent = fmt(v);
      sync();
      onInput(v);
    });
    return h('div', { class: 'ui-field' }, h('div', { class: 'ui-field__row' }, label ? h('label', { class: 'ui-field__label', text: label }) : h('span', { class: 'ui-field__label ui-field__label--muted', text: hint ?? '' }), out), input);
  }

  private select(label: string, options: { id: string; label: string }[], value: string, onChange: (v: string) => void): HTMLDivElement {
    const sel = h('select', { class: 'ui-select', 'aria-label': label });
    for (const o of options) sel.appendChild(h('option', { value: o.id, text: o.label, selected: o.id === value }));
    sel.value = value;
    sel.addEventListener('change', () => {
      this.ctx.sound('ui_click');
      onChange(sel.value);
    });
    return h('div', { class: 'ui-field' }, h('label', { class: 'ui-field__label', text: label }), h('div', { class: 'ui-select-wrap' }, sel));
  }

  private renderOrigin(): void {
    const input = h('input', { class: 'ui-input cr__name', type: 'text', maxlength: String(MAX_NAME), placeholder: 'Name deiner Figur', value: this.name, autocomplete: 'off', spellcheck: 'false', 'aria-label': 'Name' });
    const counter = h('span', { class: 'cr__count', text: `${this.name.length}/${MAX_NAME}` });
    input.addEventListener('input', () => {
      this.name = input.value.slice(0, MAX_NAME);
      counter.textContent = `${this.name.length}/${MAX_NAME}`;
      input.classList.remove('is-invalid');
      this.err.classList.remove('is-visible');
      this.updatePlate();
    });
    const sugg = h('button', { class: 'ui-btn ui-btn--small cr__suggest', type: 'button', html: `${glyph('dice', 15)}<span>Vorschlag</span>`, tip: `Einen typischen Namen für ${this.race.plural} vorschlagen` });
    sugg.addEventListener('click', () => {
      this.name = this.suggestName();
      input.value = this.name;
      counter.textContent = `${this.name.length}/${MAX_NAME}`;
      input.classList.remove('is-invalid');
      this.err.classList.remove('is-visible');
      this.ctx.sound('ui_click');
      this.updatePlate();
    });
    this.content.appendChild(this.sec('Name', h('div', { class: 'cr__namerow' }, h('div', { class: 'cr__namebox' }, input, counter), sugg)));

    const grid = h('div', { class: 'cr__races' });
    for (const r of RACES) {
      const active = r.id === this.app.race;
      const card = h('button', { class: `cr__race${active ? ' is-active' : ''}`, type: 'button', 'aria-pressed': active ? 'true' : 'false' });
      const emblemColor = r.skin.colors[Math.min(2, r.skin.colors.length - 1)];
      card.innerHTML = `<span class="cr__race-emblem" style="--c:${esc(emblemColor)}">${esc(r.name.charAt(0))}</span><span class="cr__race-text"><span class="cr__race-name${r.name.length > 12 ? ' cr__race-name--long' : ''}">${esc(r.name)}</span><span class="cr__race-trait">${esc(raceHeroLine(r.id))}</span></span>`;
      // Gesicht des Volks über dem Anfangsbuchstaben (erscheint, sobald es aufgenommen ist)
      const face = this.ctx.api.racePortrait?.(r.id);
      if (face) {
        face.className = 'cr__race-face';
        card.firstElementChild?.appendChild(face);
      }
      setRichTip(card, () => raceHeroTipHtml(r));
      card.addEventListener('click', () => this.setRace(r.id));
      grid.appendChild(card);
    }
    this.content.appendChild(this.sec('Herkunft', grid));

    const r = this.race;
    const rh = RACE_HERO[r.id];
    const phys = physicalTraits(r);
    const talents = rh?.talents ?? [];
    const detail = h(
      'div',
      { class: 'cr__racedetail parch' },
      h('div', { class: 'cr__racedetail-head' }, h('span', { class: 'cr__racedetail-name', text: r.name }), h('span', { class: 'cr__racedetail-plural', text: r.plural })),
      h('p', { class: 'cr__racedetail-desc', text: r.description }),
      rh
        ? h(
            'div',
            { class: 'cr__racedetail-hero' },
            h('span', { html: `<b>Bonus:</b> ${esc(Object.entries(rh.statBonus).map(([k, v]) => `+${v} ${STAT_INFO[k as keyof typeof STAT_INFO]?.label ?? k}`).join(', '))}` }),
            h('span', { html: `<b>Talent${talents.length > 1 ? 'e' : ''}:</b> ${talents.length ? esc(talents.map((t) => TALENT_MAP[t]?.name ?? t).join(', ')) : ''}${rh.bonusTalent ? `${talents.length ? ', ' : ''}eines nach Wahl` : ''}` }),
            rh.hpBonus ? h('span', { html: `<b>Leben:</b> +${rh.hpBonus}` }) : null,
          )
        : null,
      h(
        'ul',
        { class: 'ui-traits' },
        rh ? h('li', { html: `${glyph('star', 13)}<span><b>${esc(rh.passive.name)}</b> – ${esc(rh.passive.description)}</span>` }) : null,
        phys.map((t) => h('li', { class: 'is-minor', html: `${glyph('body', 13)}<span>${esc(t)}</span>` })),
      ),
    );
    this.content.appendChild(detail);
  }

  private renderBody(): void {
    const r = this.race;
    this.content.appendChild(
      this.sec(
        'Körperbau',
        this.choices(
          [
            { id: 'm', label: 'Männlich' },
            { id: 'f', label: 'Weiblich' },
          ],
          this.app.bodyType,
          (id) => this.setBodyType(id as BodyType),
          'ui-choices--big',
        ),
      ),
    );
    this.content.appendChild(this.sec('Statur', this.choices(BODY_PRESETS.map((b) => ({ id: b.id, label: b.label })), this.app.bodyPreset, (id) => this.apply({ bodyPreset: id }))));
    this.content.appendChild(this.sec('Gesichtszüge', this.choices(r.facePresets.map((f) => ({ id: f.id, label: f.label })), this.app.facePreset, (id) => this.apply({ facePreset: id }))));
    this.content.appendChild(
      this.sec(
        'Größe',
        this.slider('', 0, 1, 0.01, this.app.height, (v) => `${fmtDec(heightMeters(r, { ...this.app, height: v }), 2)} m`, (v) => this.apply({ height: v }, false), 'Körpergröße'),
        h('p', { class: 'cr__note', text: `${r.plural} werden etwa ${fmtDec(heightMeters(r, { ...this.app, height: 0 }), 2)} bis ${fmtDec(heightMeters(r, { ...this.app, height: 1 }), 2)} m groß.` }),
      ),
    );
  }

  private renderLook(): void {
    const r = this.race;
    this.content.appendChild(this.sec(r.skin.label, this.swatches(r.skin.colors, this.app.skin, (c) => this.apply({ skin: c }), r.skin.label)));
    this.content.appendChild(this.sec('Augenfarbe', this.swatches(r.eyeColors, this.app.eyeColor, (c) => this.apply({ eyeColor: c }), 'Augenfarbe')));
    const hasHair = !(r.hair.styles.length === 1 && r.hair.styles[0] === 'none');
    if (hasHair) {
      this.content.appendChild(
        this.sec(
          'Haare',
          this.select('Frisur', r.hair.styles.map((s) => ({ id: s, label: HAIR_STYLE_LABELS[s] ?? s })), this.app.hairStyle, (v) => this.apply({ hairStyle: v })),
          h('div', { class: 'ui-field' }, h('span', { class: 'ui-field__label', text: 'Haarfarbe' }), this.swatches(r.hair.colors, this.app.hairColor, (c) => this.apply({ hairColor: c }), 'Haarfarbe')),
        ),
      );
    }
    const hasBeard = !(r.beard.styles.length === 1 && r.beard.styles[0] === 'none') && r.beard.styles.length > 0;
    if (hasBeard) {
      const opts = r.beard.styles.includes('none') ? r.beard.styles : ['none', ...r.beard.styles];
      this.content.appendChild(this.sec('Bart', this.select('Bartstil', opts.map((s) => ({ id: s, label: BEARD_STYLE_LABELS[s] ?? s })), this.app.beardStyle, (v) => this.apply({ beardStyle: v }))));
    }
    if (!hasHair && !hasBeard) this.content.appendChild(h('p', { class: 'cr__note', text: `${r.plural} tragen weder Haare noch Bart – ihr Kopf ist von Schuppen bedeckt.` }));
  }

  private renderTraits(): void {
    const r = this.race;
    if (!r.options.length) {
      this.content.appendChild(h('p', { class: 'cr__note', text: 'Diese Herkunft hat keine besonderen Merkmale.' }));
      return;
    }
    this.content.appendChild(h('h3', { class: 'cr__subhead', text: `Rassenmerkmale der ${r.plural}` }));
    for (const o of r.options) this.content.appendChild(this.renderOption(o));
  }

  private renderOption(o: RaceOptionDef): HTMLElement {
    const cur = this.app.raceOptions[o.id];
    if (o.type === 'slider') {
      const v = typeof cur === 'number' ? cur : o.default;
      const fmt = (x: number) => (o.min >= 0 && o.max <= 1 ? `${Math.round(x * 100)} %` : `${fmtDec(x, 2)}×`);
      return this.sec(o.label, this.slider('', o.min, o.max, o.step, v, fmt, (x) => this.apply({ raceOptions: { [o.id]: x } }, false), o.label));
    }
    if (o.type === 'choice') {
      return this.sec(o.label, this.choices(o.choices, String(cur ?? o.default), (id) => this.apply({ raceOptions: { [o.id]: id } })));
    }
    return this.sec(o.label, this.swatches(o.colors, String(cur ?? o.default), (c) => this.apply({ raceOptions: { [o.id]: c } }), o.label));
  }

  private renderOutfit(): void {
    const list = h('div', { class: 'cr__outfits' });
    for (const o of OUTFITS) {
      const active = o.id === this.outfitId;
      const card = h('button', { class: `cr__outfit${active ? ' is-active' : ''}`, type: 'button', 'aria-pressed': active ? 'true' : 'false' });
      const icons = h('span', { class: 'cr__outfit-icons' });
      for (const id of Object.values(o.equipment)) {
        if (!id || !ITEM_MAP[id]) continue;
        const ic = h('span', { class: 'cr__outfit-icon', html: iconSvg(ITEM_MAP[id].icon, 30) });
        setRichTip(ic, () => itemTipHtml(id));
        icons.appendChild(ic);
      }
      for (const ex of o.extraItems ?? []) {
        if (!ITEM_MAP[ex.id]) continue;
        const ic = h('span', { class: 'cr__outfit-icon cr__outfit-icon--extra', html: iconSvg(ITEM_MAP[ex.id].icon, 30) });
        setRichTip(ic, () => itemTipHtml(ex.id, { qty: ex.qty }));
        icons.appendChild(ic);
      }
      card.append(h('span', { class: 'cr__outfit-name', text: o.name }), h('span', { class: 'cr__outfit-desc', text: o.description }), icons);
      card.addEventListener('click', () => {
        if (this.outfitId === o.id) return;
        this.outfitId = o.id;
        this.ctx.sound('ui_click');
        this.refreshHero();
        this.pushPreview();
        this.renderContent();
      });
      list.appendChild(card);
    }
    this.content.appendChild(this.sec('Startkleidung', list));
    const cls = CLASS_MAP[this.builder.hero.classId];
    const kit = Object.values(cls?.kit.equipment ?? {}).filter((id): id is string => !!id && !!ITEM_MAP[id]).map((id) => ITEM_MAP[id].name);
    if (cls && kit.length) this.content.appendChild(h('p', { class: 'cr__note', text: `Als ${this.app.bodyType === 'f' ? cls.nameF : cls.name} trägst du außerdem: ${kit.join(', ')} – sie ersetzen die entsprechenden Kleidungsstücke.` }));
    const extra = START_ITEMS.filter((s) => ITEM_MAP[s.id]).map((s) => `${s.qty}× ${ITEM_MAP[s.id].name}`);
    if (extra.length) this.content.appendChild(h('p', { class: 'cr__note', text: `Außerdem im Gepäck: ${extra.join(', ')}.` }));
  }
}
