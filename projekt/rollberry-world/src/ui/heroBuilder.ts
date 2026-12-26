/**
 * Heldenauswahl: Klasse, Hintergrund, (Menschen) Bonustalent und die Zusammenfassung „Dein Held“.
 * Gemeinsam genutzt vom Charaktergenerator (schmale Seitenleiste) und vom Einrichtungsfenster alter
 * Spielstände (breites Fenster). Geprüft wird über `api.validateHero`, die Werte der Zusammenfassung
 * liefert `api.heroPreview` bzw. der Aufrufer.
 */
import { ABILITY_MAP, BACKGROUNDS, BACKGROUND_MAP, CLASSES, CLASS_MAP, RACE_HERO, TALENTS, TALENT_MAP } from '../data/hero';
import { ITEM_MAP } from '../data/items';
import { RACE_MAP } from '../data/races';
import type { AbilityDef, BackgroundDef, ClassDef, ClassId, RaceId, TalentId } from '../data/types';
import type { ActionResult } from '../systems/state';
import type { HeroSheetUI, NewCharacterHero } from './api';
import type { UICtx } from './ctx';
import { abilityIconHtml } from './abilityIcons';
import { dots } from './character';
import { esc, goldHtml, h, itemTipHtml, setRichTip } from './dom';
import { STAT_INFO, STAT_MAX, termTipHtml } from './glossary';
import { SUGGESTED_BACKGROUND, classAbilities, fmtCooldown, ownedTalents, startStats } from './heroData';
import { iconSvg } from './icons';

export type HeroStep = 'class' | 'background' | 'talent' | 'summary';

export const HERO_STEPS: { id: HeroStep; label: string }[] = [
  { id: 'class', label: 'Klasse' },
  { id: 'background', label: 'Hintergrund' },
  { id: 'talent', label: 'Talent' },
  { id: 'summary', label: 'Überblick' },
];

/** Schritte für ein Volk (Bonustalent nur bei Menschen) */
export function heroSteps(race: RaceId, withSummary = true): { id: HeroStep; label: string }[] {
  return HERO_STEPS.filter((s) => (s.id !== 'talent' || !!RACE_HERO[race]?.bonusTalent) && (withSummary || s.id !== 'summary'));
}

// ───────────────────────────── Bausteine ─────────────────────────────

function talentTipHtml(id: TalentId, extra?: string): string {
  const t = TALENT_MAP[id];
  if (!t) return '';
  return `<div class="tip-rule"><div class="tip-rule__title">${esc(t.name)}</div><div class="tip-rule__text">${esc(t.description)}</div>${extra ? `<div class="tip-rule__extra">${esc(extra)}</div>` : ''}</div>`;
}

/** Talentnamen als Text, jeder mit Erklärung am Mauszeiger */
function talentLine(ids: { id: TalentId; source?: string }[]): HTMLElement {
  const el = h('p', { class: 'hero-line' });
  ids.forEach((t, i) => {
    const s = h('span', { class: 'has-tip', text: TALENT_MAP[t.id]?.name ?? t.id });
    setRichTip(s, () => talentTipHtml(t.id, t.source ? `Von: ${t.source}` : undefined));
    el.append(...(i ? [', '] : []), s);
  });
  return el;
}

/** Zeile „Bezeichnung – Inhalt“ */
function line(label: string, ...content: (Node | string)[]): HTMLElement {
  return h('div', { class: 'hero-row' }, h('span', { class: 'hero-row__label', text: label }), h('div', { class: 'hero-row__content' }, content));
}

function statLine(label: string, value: number, max: number, tip: () => string): HTMLElement {
  const row = h('span', { class: 'hero-stat' }, h('span', { text: label }), dots(value, max), h('b', { text: String(value) }));
  setRichTip(row, tip);
  return row;
}

/** Fähigkeit mit Symbol, Name, Zeitpunkt und Beschreibung */
function abilityLine(a: { id: string; icon?: string; name: string; description: string }, when: string, later = false): HTMLElement {
  return h(
    'div',
    { class: `csh__abil${later ? ' is-locked' : ''}` },
    h('span', { class: 'csh__abilicon', html: abilityIconHtml({ id: a.id, icon: a.icon, size: 50 }) }),
    h('div', {}, h('div', { class: 'csh__abilhead' }, h('span', { class: 'csh__itemname', text: a.name }), h('span', { class: 'csh__meta', text: when })), h('p', { class: 'csh__text', text: a.description })),
  );
}

const h4 = (text: string): HTMLElement => h('h4', { class: 'csh__h', text });

/** Gegenstände der Startausrüstung als Text */
function kitLine(ids: { id: string; qty?: number }[], gold?: number): HTMLElement {
  const el = h('p', { class: 'hero-line' });
  const known = ids.filter((it) => ITEM_MAP[it.id]);
  known.forEach((it, i) => {
    const s = h('span', { class: 'has-tip', text: `${it.qty && it.qty > 1 ? `${it.qty}× ` : ''}${ITEM_MAP[it.id].name}` });
    setRichTip(s, () => itemTipHtml(it.id, { qty: it.qty }));
    el.append(...(i ? [', '] : []), s);
  });
  if (gold) el.append(known.length ? ', ' : '', h('span', { html: goldHtml(gold, 16) }));
  return el;
}

// ───────────────────────────── Auswahl ─────────────────────────────

export class HeroBuilder {
  hero: NewCharacterHero;
  race: RaceId;
  private bgTouched = false;
  /** Nach jeder Änderung (Vorschau, Prüfung auffrischen) */
  onChange: () => void = () => {};
  /** Aktuellen Schritt neu zeichnen */
  onRerender: () => void = () => {};

  constructor(private readonly ctx: UICtx, race: RaceId, initial?: Partial<NewCharacterHero>) {
    this.race = race;
    const classId: ClassId = initial?.classId && CLASS_MAP[initial.classId] ? initial.classId : 'fighter';
    const bg = initial?.background && BACKGROUND_MAP[initial.background] ? initial.background : SUGGESTED_BACKGROUND[classId];
    this.hero = { classId, background: bg };
    if (initial?.background && BACKGROUND_MAP[initial.background]) this.bgTouched = true;
    if (initial?.bonusTalent) this.hero.bonusTalent = initial.bonusTalent;
    this.normalize();
  }

  get cls(): ClassDef {
    return CLASS_MAP[this.hero.classId] ?? CLASS_MAP.fighter;
  }

  get needsBonusTalent(): boolean {
    return !!RACE_HERO[this.race]?.bonusTalent;
  }

  /** Kopie der Auswahl für API-Aufrufe */
  value(): NewCharacterHero {
    const out: NewCharacterHero = { classId: this.hero.classId, background: this.hero.background };
    if (this.hero.bonusTalent && this.needsBonusTalent) out.bonusTalent = this.hero.bonusTalent;
    return out;
  }

  validate(): ActionResult {
    try {
      return this.ctx.api.validateHero(this.value(), this.race);
    } catch (err) {
      return { ok: false, reason: `Prüfung fehlgeschlagen: ${String((err as Error)?.message ?? err)}` };
    }
  }

  setRace(race: RaceId): void {
    if (race === this.race) return;
    this.race = race;
    this.normalize();
    this.onChange();
  }

  /** Bonustalent nur für Menschen und nur, wenn es nicht ohnehin schon vorhanden ist */
  private normalize(): void {
    if (!this.needsBonusTalent) {
      delete this.hero.bonusTalent;
      return;
    }
    const t = this.hero.bonusTalent;
    if (t && (!TALENT_MAP[t] || ownedTalents(this.hero, this.race).has(t))) delete this.hero.bonusTalent;
  }

  private changed(): void {
    this.normalize();
    this.ctx.sound('ui_click');
    this.onChange();
    this.onRerender();
  }

  setClass(id: ClassId): void {
    if (id === this.hero.classId || !CLASS_MAP[id]) return;
    this.hero.classId = id;
    if (!this.bgTouched) this.hero.background = SUGGESTED_BACKGROUND[id];
    this.changed();
  }

  setBackground(id: string): void {
    if (id === this.hero.background || !BACKGROUND_MAP[id]) return;
    this.hero.background = id;
    this.bgTouched = true;
    this.changed();
  }

  setBonusTalent(id: TalentId): void {
    if (id === this.hero.bonusTalent) return;
    if (ownedTalents(this.hero, this.race).has(id)) {
      this.ctx.sound('ui_error');
      return;
    }
    this.hero.bonusTalent = id;
    this.changed();
  }

  // ───────────── Schritt: Klasse ─────────────

  renderClass(host: HTMLElement): void {
    const grid = h('div', { class: 'opts opts--2', role: 'radiogroup', 'aria-label': 'Klasse' });
    for (const c of CLASSES) {
      const active = c.id === this.hero.classId;
      const b = h('button', { class: `hero-class opt${active ? ' is-active' : ''}`, type: 'button', role: 'radio', 'aria-checked': active ? 'true' : 'false', 'data-class': c.id, text: c.name });
      b.addEventListener('click', () => this.setClass(c.id));
      grid.appendChild(b);
    }
    host.append(grid, this.classDetail(this.cls));
  }

  private classDetail(c: ClassDef): HTMLElement {
    const stats = h('div', { class: 'hero-stats' });
    for (const s of startStats(c.id, this.race)) {
      const info = STAT_INFO[s.id];
      stats.appendChild(statLine(info.label, s.total, STAT_MAX, () => `<div class="tip-rule"><div class="tip-rule__title">${esc(info.label)} ${s.total}</div><div class="tip-rule__text">${esc(info.text)}</div><div class="tip-rule__extra">Klasse ${s.base}${s.race ? `, Volk +${s.race}` : ''}</div></div>`));
    }
    const kitIds = [...Object.values(c.kit.equipment).filter((x): x is string => !!x).map((id) => ({ id })), ...c.kit.items];
    return h(
      'div',
      { class: 'hero-detail' },
      h('h3', { class: 'hero-detail__name', text: c.name }),
      h('p', { class: 'csh__read', text: c.description }),
      stats,
      line('Talente', talentLine(c.talents.map((id) => ({ id })))),
      line('Ausrüstung', kitLine(kitIds)),
      h4('Fähigkeiten'),
      ...classAbilities(c.id, this.race).map((a) => abilityLine(a, a.unlock.level === 1 ? 'von Anfang an' : `ab Stufe ${a.unlock.level}`, a.unlock.level > 1)),
    );
  }

  // ───────────── Schritt: Hintergrund ─────────────

  renderBackground(host: HTMLElement): void {
    const grid = h('div', { class: 'opts opts--2', role: 'radiogroup', 'aria-label': 'Hintergrund' });
    for (const b of BACKGROUNDS) {
      const active = b.id === this.hero.background;
      const el = h('button', { class: `hero-bg opt${active ? ' is-active' : ''}`, type: 'button', role: 'radio', 'aria-checked': active ? 'true' : 'false', 'data-bg': b.id, text: b.name });
      el.addEventListener('click', () => this.setBackground(b.id));
      grid.appendChild(el);
    }
    host.appendChild(grid);
    const bg = BACKGROUND_MAP[this.hero.background];
    if (bg) host.appendChild(this.backgroundDetail(bg));
  }

  private backgroundDetail(b: BackgroundDef): HTMLElement {
    const owned = new Set<TalentId>(this.cls.talents);
    const dup = b.talents.filter((t) => owned.has(t)).map((t) => TALENT_MAP[t]?.name ?? t);
    return h(
      'div',
      { class: 'hero-detail' },
      h('h3', { class: 'hero-detail__name', text: b.name }),
      h('p', { class: 'csh__read', text: b.description }),
      line('Talente', talentLine(b.talents.map((id) => ({ id })))),
      line('Im Gepäck', kitLine(b.items, b.gold)),
      line(b.feature.name, h('p', { class: 'hero-line', text: b.feature.description })),
      dup.length ? h('p', { class: 'cr__note', text: `${dup.join(' und ')} hast du schon durch deine Klasse. Doppelt zählt einfach.` }) : null,
    );
  }

  // ───────────── Schritt: Bonustalent (Menschen) ─────────────

  renderTalent(host: HTMLElement): void {
    if (!this.needsBonusTalent) {
      host.appendChild(h('p', { class: 'cr__note', text: `${RACE_MAP[this.race]?.plural ?? 'Dein Volk'} bringen ihre Talente schon mit – hier gibt es nichts zu wählen.` }));
      return;
    }
    const owned = ownedTalents(this.hero, this.race);
    const grid = h('div', { class: 'opts opts--2', role: 'radiogroup', 'aria-label': 'Talent' });
    for (const t of TALENTS) {
      const has = owned.has(t.id);
      const on = this.hero.bonusTalent === t.id;
      const b = h('button', { class: `hero-tpick__opt opt${on ? ' is-active' : ''}`, type: 'button', role: 'radio', 'aria-checked': on ? 'true' : 'false', disabled: has, 'data-talent': t.id, text: t.name });
      setRichTip(b, () => talentTipHtml(t.id, has ? 'Dieses Talent hast du bereits.' : undefined));
      b.addEventListener('click', () => this.setBonusTalent(t.id));
      grid.appendChild(b);
    }
    const chosen = this.hero.bonusTalent ? TALENT_MAP[this.hero.bonusTalent] : undefined;
    host.append(
      h('p', { class: 'cr__note cr__note--top', text: 'Menschen wählen ein zusätzliches Talent. Die grauen beherrschst du schon.' }),
      grid,
      chosen ? h('div', { class: 'hero-detail' }, h('h3', { class: 'hero-detail__name', text: chosen.name }), h('p', { class: 'csh__read', text: chosen.description })) : h('p', { class: 'hero-valid', text: 'Noch kein Talent gewählt.' }),
    );
  }

  // ───────────── Schritt: Überblick ─────────────

  renderSummary(host: HTMLElement, sheet: HeroSheetUI | null, check: ActionResult, name?: string): void {
    if (!check.ok) host.appendChild(h('p', { class: 'hero-valid', text: check.reason }));
    if (sheet) host.appendChild(heroSummaryCard(sheet, name));
    else host.appendChild(h('p', { class: 'cr__note', text: 'Die Vorschau ist gerade nicht verfügbar.' }));
  }
}

// ───────────────────────────── Überblick (Erschaffung und Nachrüstung) ─────────────────────────────

/** Der Held auf einen Blick: Leben, Werte, Talente mit Herkunft, Fähigkeiten, Besonderheiten */
export function heroSummaryCard(s: HeroSheetUI, name?: string, opts?: { keepLevel?: boolean }): HTMLElement {
  const stats = h('div', { class: 'hero-stats' });
  const hp = h('span', { class: 'hero-stat' }, h('span', { text: 'Leben' }), h('b', { text: String(s.maxHp) }));
  setRichTip(hp, () => termTipHtml('hp'));
  stats.appendChild(hp);
  for (const st of s.stats) {
    const info = STAT_INFO[st.id];
    const parts = [`Klasse ${st.fromClass}`, st.fromRace ? `Volk +${st.fromRace}` : '', st.fromLevels ? `Stufen +${st.fromLevels}` : ''].filter(Boolean).join(', ');
    stats.appendChild(statLine(st.label || info?.label || st.id, st.value, st.max, () => `<div class="tip-rule"><div class="tip-rule__title">${esc(st.label)} ${st.value}</div><div class="tip-rule__text">${esc(st.description || info?.text || '')}</div><div class="tip-rule__extra">${esc(parts)}</div></div>`));
  }
  const abilities = [...s.abilities].sort((a, b) => Number(b.unlocked) - Number(a.unlocked) || a.level - b.level);
  return h(
    'div',
    { class: 'hero-detail hero-sum' },
    h('h3', { class: 'hero-detail__name', text: name?.trim() || s.name || 'Dein Held' }),
    h('p', { class: 'hero-detail__sub', text: `${s.raceName}, ${s.className}, ${s.backgroundName}${opts?.keepLevel ? '. Stufe und Erfahrung bleiben erhalten.' : ''}` }),
    stats,
    line('Talente', talentLine(s.talents.map((t) => ({ id: t.id, source: t.sources.join(', ') })))),
    ...s.passives.map((p) => line(p.name, h('p', { class: 'hero-line', text: p.description }))),
    h4('Fähigkeiten'),
    ...abilities.map((a) => abilityLine(a, a.unlocked ? `alle ${fmtCooldown(a.cooldown)}` : `ab Stufe ${a.level}`, !a.unlocked)),
  );
}
