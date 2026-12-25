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
import { CLASS_STYLE, abilityIconHtml, classEmblemHtml } from './abilityIcons';
import { esc, glyph, goldHtml, h, itemTipHtml, setRichTip } from './dom';
import { STAT_INFO, STAT_MAX, protectionTipHtml, termTipHtml } from './glossary';
import { SUGGESTED_BACKGROUND, classAbilities, fmtCooldown, ownedTalents, startStats } from './heroData';
import { iconSvg } from './icons';

export type HeroStep = 'class' | 'background' | 'talent' | 'summary';

export const HERO_STEPS: { id: HeroStep; label: string; tip: string }[] = [
  { id: 'class', label: 'Klasse', tip: 'Kämpfer, Magier, Schurke, Kleriker, Waldläufer oder Barde' },
  { id: 'background', label: 'Hintergrund', tip: 'Woher du kommst: Talente und ein besonderes Merkmal' },
  { id: 'talent', label: 'Talent', tip: 'Menschen wählen ein zusätzliches Talent' },
  { id: 'summary', label: 'Dein Held', tip: 'Alles auf einen Blick' },
];

/** Schritte für ein Volk (Bonustalent nur bei Menschen) */
export function heroSteps(race: RaceId, withSummary = true): { id: HeroStep; label: string; tip: string }[] {
  return HERO_STEPS.filter((s) => (s.id !== 'talent' || !!RACE_HERO[race]?.bonusTalent) && (withSummary || s.id !== 'summary'));
}

// ───────────────────────────── Bausteine ─────────────────────────────

function talentTipHtml(id: TalentId, extra?: string): string {
  const t = TALENT_MAP[id];
  if (!t) return '';
  return `<div class="tip-rule"><div class="tip-rule__title">${esc(t.name)}</div><div class="tip-rule__text">${esc(t.description)}</div>${extra ? `<div class="tip-rule__extra">${esc(extra)}</div>` : ''}</div>`;
}

/** Talent als Chip (Symbol + Name) mit Tooltip */
export function talentChip(id: TalentId, opts?: { source?: string; cls?: string }): HTMLElement {
  const t = TALENT_MAP[id];
  const el = h('span', { class: `hero-talent ${opts?.cls ?? ''}`, style: { '--tc': t?.color ?? '#c8a24a' } as Record<string, string> }, h('span', { class: 'hero-talent__icon', html: t ? iconSvg({ shape: t.icon, color: t.color }, 18) : '' }), h('span', { class: 'hero-talent__name', text: t?.name ?? id }));
  setRichTip(el, () => talentTipHtml(id, opts?.source ? `Herkunft: ${opts.source}` : undefined));
  return el;
}

function abilityTipHtml(a: AbilityDef): string {
  return `<div class="tip-ab"><div class="tip-ab__head"><span class="tip-ab__name">${esc(a.name)}</span></div><div class="tip-ab__kind">Fähigkeit · ab Stufe ${a.unlock.level} · Abklingzeit ${esc(fmtCooldown(a.cooldown))}</div><p class="tip-ab__desc">${esc(a.description)}</p></div>`;
}

/** Werte als Balken (6 Kästchen), Volksbonus hervorgehoben */
function statBars(classId: ClassId, race: RaceId, compact = false): HTMLElement {
  const wrap = h('div', { class: `hero-stats${compact ? ' hero-stats--compact' : ''}` });
  for (const s of startStats(classId, race)) {
    const info = STAT_INFO[s.id];
    const cells = h('span', { class: 'hero-stat__cells' });
    for (let i = 1; i <= STAT_MAX; i++) cells.appendChild(h('i', { class: `hero-stat__cell${i <= s.base ? ' is-on' : i <= s.total ? ' is-race' : ''}` }));
    const row = h('div', { class: `hero-stat hero-stat--${s.id}` }, h('span', { class: 'hero-stat__label', text: compact ? info.short : info.label }), cells, compact ? null : h('span', { class: 'hero-stat__num', text: String(s.total) }));
    if (!compact) {
      setRichTip(row, () => `<div class="tip-rule"><div class="tip-rule__title">${esc(info.label)} ${s.total}</div><div class="tip-rule__text">${esc(info.text)}</div><div class="tip-rule__extra">Klasse ${s.base}${s.race ? ` · Volk +${s.race}` : ''}</div></div>`);
    }
    wrap.appendChild(row);
  }
  return wrap;
}

function sec(title: string | Node, ...children: (Node | null)[]): HTMLElement {
  return h('section', { class: 'hero-sec' }, h('h3', { class: 'hero-sec__title' }, title), ...children);
}

/** Kleine Gegenstandsreihe (Startausrüstung, Gepäck) */
function itemRow(ids: { id: string; qty?: number }[], gold?: number): HTMLElement {
  const row = h('div', { class: 'hero-kit' });
  for (const it of ids) {
    const def = ITEM_MAP[it.id];
    if (!def) continue;
    const ic = h('span', { class: 'hero-kit__item', html: iconSvg(def.icon, 30) }, it.qty && it.qty > 1 ? h('span', { class: 'hero-kit__qty', text: `×${it.qty}` }) : null);
    setRichTip(ic, () => itemTipHtml(it.id, { qty: it.qty }));
    row.appendChild(ic);
  }
  if (gold) row.appendChild(h('span', { class: 'hero-kit__gold', html: `+ ${goldHtml(gold, 14)}` }));
  return row;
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
    const grid = h('div', { class: 'hero-classes', role: 'radiogroup', 'aria-label': 'Klasse' });
    for (const c of CLASSES) {
      const active = c.id === this.hero.classId;
      const abil = h('span', { class: 'hero-class__abils' });
      for (const a of classAbilities(c.id)) {
        const ic = h('span', { class: 'hero-class__abil', html: abilityIconHtml({ id: a.id, size: 22 }) });
        setRichTip(ic, () => abilityTipHtml(a));
        abil.appendChild(ic);
      }
      const card = h(
        'button',
        { class: `hero-class${active ? ' is-active' : ''}`, type: 'button', role: 'radio', 'aria-checked': active ? 'true' : 'false', style: { '--cc': CLASS_STYLE[c.id]?.color ?? c.color } as Record<string, string> },
        h('span', { class: 'hero-class__top' }, h('span', { class: 'hero-class__emblem', html: classEmblemHtml(c.id, 40) }), h('span', { class: 'hero-class__titles' }, h('span', { class: 'hero-class__name', text: c.name }), h('span', { class: 'hero-class__talents', text: c.talents.map((t) => TALENT_MAP[t]?.name ?? t).join(' · ') }))),
        h('span', { class: 'hero-class__play', text: c.playstyle }),
        statBars(c.id, this.race, true),
        abil,
      );
      setRichTip(card.querySelector('.hero-class__talents') as HTMLElement, () => `<div class="tip-rule"><div class="tip-rule__title">Talente: ${esc(c.name)}</div><div class="tip-rule__text">${c.talents.map((t) => esc(TALENT_MAP[t]?.name ?? t)).join(', ')}</div></div>`);
      card.addEventListener('click', () => this.setClass(c.id));
      grid.appendChild(card);
    }
    host.appendChild(sec('Wähle deine Klasse', grid));
    host.appendChild(this.classDetail(this.cls));
  }

  private classDetail(c: ClassDef): HTMLElement {
    const talents = h('div', { class: 'hero-talents' }, ...c.talents.map((t) => talentChip(t, { source: c.name })));
    const abil = h('ol', { class: 'hero-abils' });
    for (const a of classAbilities(c.id, this.race)) {
      const li = h(
        'li',
        { class: 'hero-abil' },
        h('span', { class: 'hero-abil__icon', html: abilityIconHtml({ id: a.id, size: 38 }) }),
        h('span', { class: 'hero-abil__text' }, h('span', { class: 'hero-abil__head' }, h('b', { class: 'hero-abil__name', text: a.name }), h('span', { class: `hero-abil__lvl${a.unlock.level === 1 ? ' is-now' : ''}`, text: a.unlock.race ? `${RACE_MAP[a.unlock.race]?.name ?? 'Volk'} · Stufe ${a.unlock.level}` : `Stufe ${a.unlock.level}` })), h('span', { class: 'hero-abil__desc', text: a.description })),
      );
      abil.appendChild(li);
    }
    const kitIds = [...Object.values(c.kit.equipment).filter((x): x is string => !!x).map((id) => ({ id })), ...c.kit.items];
    const hpRow = h('div', { class: 'hero-facts' }, h('span', { class: 'hero-fact', html: `${glyph('heart', 14)}<span>Leben-Bonus</span><b>+${c.hpBonus}</b>` }));
    setRichTip(hpRow.firstElementChild as HTMLElement, () => termTipHtml('hp', `Die Klasse ${c.name} bringt ${c.hpBonus} zusätzliche Leben mit.`));
    const prot = Object.values(c.kit.equipment).reduce((n, id) => n + (id ? ITEM_MAP[id]?.stats?.armor ?? 0 : 0), 0);
    if (prot > 0) {
      const p = h('span', { class: 'hero-fact', html: `${glyph('shield', 14)}<span>Schutz der Ausrüstung</span><b>${prot}</b>` });
      setRichTip(p, () => protectionTipHtml(prot));
      hpRow.appendChild(p);
    }
    return h(
      'div',
      { class: 'hero-detail parch', style: { '--cc': CLASS_STYLE[c.id]?.color ?? c.color } as Record<string, string> },
      h('div', { class: 'hero-detail__head' }, h('span', { class: 'hero-detail__emblem', html: classEmblemHtml(c.id, 52) }), h('span', { class: 'hero-detail__titles' }, h('span', { class: 'hero-detail__name', text: c.name }), h('span', { class: 'hero-detail__play', text: c.playstyle }))),
      h('p', { class: 'hero-detail__desc', text: c.description }),
      h('h4', { class: 'hero-detail__h', text: 'Werte zu Beginn' }),
      statBars(c.id, this.race),
      hpRow,
      h('h4', { class: 'hero-detail__h', text: 'Talente der Klasse' }),
      talents,
      h('h4', { class: 'hero-detail__h', text: 'Fähigkeiten' }),
      abil,
      h('h4', { class: 'hero-detail__h', text: 'Startausrüstung' }),
      itemRow(kitIds),
    );
  }

  // ───────────── Schritt: Hintergrund ─────────────

  renderBackground(host: HTMLElement): void {
    const grid = h('div', { class: 'hero-bgs', role: 'radiogroup', 'aria-label': 'Hintergrund' });
    for (const b of BACKGROUNDS) {
      const active = b.id === this.hero.background;
      const card = h(
        'button',
        { class: `hero-bg${active ? ' is-active' : ''}`, type: 'button', role: 'radio', 'aria-checked': active ? 'true' : 'false', style: { '--bc': b.color } as Record<string, string> },
        h('span', { class: 'hero-bg__icon', html: iconSvg({ shape: b.icon, color: b.color }, 30) }),
        h('span', { class: 'hero-bg__text' }, h('span', { class: 'hero-bg__name', text: b.name }), h('span', { class: 'hero-bg__talents', text: b.talents.map((t) => TALENT_MAP[t]?.name ?? t).join(' · ') })),
      );
      if (SUGGESTED_BACKGROUND[this.hero.classId] === b.id) card.appendChild(h('span', { class: 'hero-bg__hint', text: 'passt', tip: `Passt gut zu ${this.cls.name}` }));
      card.addEventListener('click', () => this.setBackground(b.id));
      grid.appendChild(card);
    }
    host.appendChild(sec('Woher kommst du?', grid));
    const bg = BACKGROUND_MAP[this.hero.background];
    if (bg) host.appendChild(this.backgroundDetail(bg));
  }

  private backgroundDetail(b: BackgroundDef): HTMLElement {
    const owned = new Set<TalentId>(this.cls.talents);
    return h(
      'div',
      { class: 'hero-detail parch', style: { '--cc': b.color } as Record<string, string> },
      h('div', { class: 'hero-detail__head' }, h('span', { class: 'hero-detail__emblem hero-detail__emblem--bg', html: iconSvg({ shape: b.icon, color: b.color }, 40) }), h('span', { class: 'hero-detail__titles' }, h('span', { class: 'hero-detail__name', text: b.name }))),
      h('p', { class: 'hero-detail__desc', text: b.description }),
      h('h4', { class: 'hero-detail__h', text: 'Talente' }),
      h('div', { class: 'hero-talents' }, ...b.talents.map((t) => talentChip(t, { source: b.name, cls: owned.has(t) ? 'is-dup' : '' }))),
      b.talents.some((t) => owned.has(t)) ? h('p', { class: 'hero-note', html: `${glyph('info', 13)}<span>Manches kannst du durch deine Klasse schon – doppelt zählt einfach.</span>` }) : null,
      h('div', { class: 'hero-feature' }, h('span', { class: 'hero-feature__icon', html: glyph('star', 16) }), h('span', {}, h('b', { text: b.feature.name }), h('span', { text: ` – ${b.feature.description}` }))),
      h('h4', { class: 'hero-detail__h', text: 'Im Gepäck' }),
      itemRow(b.items, b.gold),
    );
  }

  // ───────────── Schritt: Bonustalent (Menschen) ─────────────

  renderTalent(host: HTMLElement): void {
    if (!this.needsBonusTalent) {
      host.appendChild(h('p', { class: 'hero-note', text: `${RACE_MAP[this.race]?.plural ?? 'Dein Volk'} bringen ihre Talente schon mit – hier gibt es nichts zu wählen.` }));
      return;
    }
    const owned = ownedTalents(this.hero, this.race);
    const grid = h('div', { class: 'hero-tpick', role: 'radiogroup', 'aria-label': 'Bonustalent' });
    for (const t of TALENTS) {
      const has = owned.has(t.id);
      const on = this.hero.bonusTalent === t.id;
      const b = h(
        'button',
        { class: `hero-tpick__opt${on ? ' is-active' : ''}${has ? ' is-owned' : ''}`, type: 'button', role: 'radio', 'aria-checked': on ? 'true' : 'false', disabled: has, style: { '--tc': t.color } as Record<string, string> },
        h('span', { class: 'hero-tpick__icon', html: iconSvg({ shape: t.icon, color: t.color }, 26) }),
        h('span', { class: 'hero-tpick__name', text: t.name }),
        has ? h('span', { class: 'hero-tpick__has', html: glyph('check', 11) }) : null,
      );
      setRichTip(b, () => talentTipHtml(t.id, has ? 'Dieses Talent hast du bereits.' : on ? 'Gewählt.' : 'Klicken zum Wählen.'));
      b.addEventListener('click', () => this.setBonusTalent(t.id));
      grid.appendChild(b);
    }
    const chosen = this.hero.bonusTalent ? TALENT_MAP[this.hero.bonusTalent] : undefined;
    host.append(
      sec('Ein Talent nach Wahl', h('p', { class: 'hero-note hero-note--top', text: 'Menschen sind vielseitig: Wähle ein Talent, das du zusätzlich beherrschst. Talente, die du schon hast, sind abgehakt.' }), grid),
      chosen
        ? h('div', { class: 'hero-detail parch hero-detail--talent', style: { '--cc': chosen.color } as Record<string, string> }, h('div', { class: 'hero-detail__head' }, h('span', { class: 'hero-detail__emblem hero-detail__emblem--bg', html: iconSvg({ shape: chosen.icon, color: chosen.color }, 36) }), h('span', { class: 'hero-detail__titles' }, h('span', { class: 'hero-detail__name', text: chosen.name }), h('span', { class: 'hero-detail__play', text: 'Dein Bonustalent' }))), h('p', { class: 'hero-detail__desc', text: chosen.description }))
        : h('div', { class: 'hero-valid is-info', html: `${glyph('info', 16)}<span>Noch kein Talent gewählt – klicke eines an.</span>` }),
    );
  }

  // ───────────── Schritt: Dein Held ─────────────

  renderSummary(host: HTMLElement, sheet: HeroSheetUI | null, check: ActionResult, name?: string): void {
    // fehlende Wahl (Bonustalent) ist ein freundlicher Hinweis, kein Fehler
    const todo = !check.ok && this.needsBonusTalent && !this.hero.bonusTalent;
    host.appendChild(
      check.ok
        ? h('div', { class: 'hero-valid is-ok', html: `${glyph('check', 16)}<span>Dein Held ist bereit für das Abenteuer.</span>` })
        : h('div', { class: `hero-valid ${todo ? 'is-info' : 'is-bad'}`, html: `${glyph(todo ? 'info' : 'warn', 16)}<span>${esc(check.reason)}</span>` }),
    );
    if (sheet) host.appendChild(heroSummaryCard(sheet, name));
    else host.appendChild(h('p', { class: 'hero-note', text: 'Die Vorschau ist gerade nicht verfügbar.' }));
  }
}

// ───────────────────────────── „Dein Held“ (Generator & Einrichtung) ─────────────────────────────

/** Kompakte Heldenübersicht: Leben, Werte, Talente mit Herkunft, Fähigkeiten, Besonderheiten */
export function heroSummaryCard(s: HeroSheetUI, name?: string, opts?: { keepLevel?: boolean }): HTMLElement {
  const stats = h('div', { class: 'hero-sum__stats' });
  const hp = h('div', { class: 'hero-sum__hp' }, h('span', { class: 'hero-sum__hpicon', html: glyph('heart', 22) }), h('span', { class: 'hero-sum__hpval', text: String(s.maxHp) }), h('span', { class: 'hero-sum__hplabel', text: 'Leben' }));
  setRichTip(hp, () => termTipHtml('hp'));
  stats.appendChild(hp);
  for (const st of s.stats) {
    const info = STAT_INFO[st.id];
    const cells = h('span', { class: 'hero-stat__cells' });
    for (let i = 1; i <= st.max; i++) cells.appendChild(h('i', { class: `hero-stat__cell${i <= st.value - st.fromRace - st.fromLevels ? ' is-on' : i <= st.value ? ' is-race' : ''}` }));
    const row = h('div', { class: `hero-stat hero-stat--${st.id}` }, h('span', { class: 'hero-stat__label', text: st.label || info?.label || st.id }), cells, h('span', { class: 'hero-stat__num', text: String(st.value) }));
    setRichTip(row, () => `<div class="tip-rule"><div class="tip-rule__title">${esc(st.label)} ${st.value}</div><div class="tip-rule__text">${esc(st.description || info?.text || '')}</div><div class="tip-rule__extra">Klasse ${st.fromClass}${st.fromRace ? ` · Volk +${st.fromRace}` : ''}${st.fromLevels ? ` · Stufen +${st.fromLevels}` : ''}</div></div>`);
    stats.appendChild(row);
  }
  const talents = h('div', { class: 'hero-talents' }, ...s.talents.map((t) => talentChip(t.id, { source: t.sources.join(', ') })));
  const unlocked = s.abilities.filter((a) => a.unlocked);
  const abil = h('div', { class: 'hero-sum__abils' });
  for (const a of unlocked) {
    abil.appendChild(
      h(
        'div',
        { class: 'hero-sum__abil' },
        h('span', { class: 'hero-abil__icon', html: abilityIconHtml({ id: a.id, icon: a.icon, size: 40 }) }),
        h('span', { class: 'hero-abil__text' }, h('span', { class: 'hero-abil__head' }, a.key ? h('kbd', { class: 'ui-key', text: a.key }) : null, h('b', { class: 'hero-abil__name', text: a.name }), h('span', { class: 'hero-abil__lvl', text: `alle ${fmtCooldown(a.cooldown)}` })), h('span', { class: 'hero-abil__desc', text: a.description })),
      ),
    );
  }
  const later = s.abilities.filter((a) => !a.unlocked);
  if (later.length) {
    const row = h('div', { class: 'hero-sum__later' }, h('span', { class: 'hero-sum__laterlabel', text: 'Später:' }));
    for (const a of later) {
      const def = (ABILITY_MAP as Record<string, AbilityDef | undefined>)[a.id];
      const el = h('span', { class: 'hero-sum__lateritem', html: `${abilityIconHtml({ id: a.id, icon: a.icon, size: 20 })}<span>${esc(a.name)}</span><small>St. ${a.level}</small>` });
      setRichTip(el, () => (def ? abilityTipHtml(def) : `<div class="tip-simple">${esc(a.description)}</div>`));
      row.appendChild(el);
    }
    abil.appendChild(row);
  }
  const passives = h('div', { class: 'hero-sum__passives' });
  for (const p of s.passives) passives.appendChild(h('div', { class: 'hero-feature' }, h('span', { class: 'hero-feature__icon', html: glyph('star', 15) }), h('span', {}, h('b', { text: p.name }), h('span', { class: 'hero-feature__src', text: ` (${p.source})` }), h('span', { text: ` – ${p.description}` }))));
  return h(
    'div',
    { class: 'hero-sum parch', style: { '--cc': CLASS_STYLE[s.classId]?.color ?? '#c8a24a' } as Record<string, string> },
    h(
      'div',
      { class: 'hero-sum__head' },
      h('span', { class: 'hero-sum__emblem', html: classEmblemHtml(s.classId, 54) }),
      h('span', { class: 'hero-sum__titles' }, h('span', { class: 'hero-sum__name', text: name?.trim() || s.name || 'Dein Held' }), h('span', { class: 'hero-sum__sub', text: `${s.raceName} · ${s.className} · ${s.backgroundName}` }), opts?.keepLevel ? h('span', { class: 'hero-sum__lvl hero-sum__lvl--keep', text: 'Stufe und Erfahrung bleiben erhalten' }) : h('span', { class: 'hero-sum__lvl', text: `Stufe ${s.level}` })),
    ),
    stats,
    h('h4', { class: 'hero-detail__h', text: 'Talente' }),
    talents,
    h('h4', { class: 'hero-detail__h', text: unlocked.length > 1 ? 'Fähigkeiten' : 'Deine erste Fähigkeit' }),
    abil,
    s.passives.length ? h('h4', { class: 'hero-detail__h', text: 'Besonderheiten' }) : null,
    s.passives.length ? passives : null,
  );
}
