/**
 * Held (C) mit zwei Reitern
 *  - Held: Figur, Stufe und Erfahrung, Werte, Zustände, Fähigkeiten (auch spätere), Talente und Besonderheiten
 *  - Herkunft: Volk, Hintergrund, Aussehen, Spielzeit
 * Daten kommen aus `api.heroSheet()`; ohne Heldendaten bleibt die Herkunft nutzbar. Ausrüstung liegt im Inventar.
 */
import { CONFIG } from '../config';
import { RACE_HERO, TALENT_MAP } from '../data/hero';
import { OUTFITS } from '../data/items';
import { BEARD_STYLE_LABELS, BODY_PRESETS, HAIR_STYLE_LABELS, RACE_MAP } from '../data/races';
import { keyOf } from '../systems/keymap';
import type { HeroAbilityUI, HeroSheetUI } from './api';
import type { Layer, UICtx } from './ctx';
import { abilityIconHtml } from './abilityIcons';
import { button, esc, fmtDec, fmtNum, fmtPlayTime, h, setRichTip } from './dom';
import { STAT_INFO, protectionPercent, protectionTipHtml, termTipHtml } from './glossary';
import { fmtCooldown } from './heroData';
import { heroFigure } from './inventory';
import { createWindow, tabs } from './modal';

type SheetTab = 'hero' | 'origin';

let lastTab: SheetTab = 'hero';

/** Wert als Punktreihe: gefüllt, was vorhanden ist */
export function dots(value: number, max: number, plus = 0): HTMLElement {
  const el = h('span', { class: 'dots', 'aria-hidden': 'true' });
  for (let i = 1; i <= max; i++) el.appendChild(h('i', { class: i <= value ? 'is-on' : i <= value + plus ? 'is-plus' : '' }));
  return el;
}

export function createCharacter(ctx: UICtx): Layer {
  const api = ctx.api;
  let tab: SheetTab = lastTab;
  const win = createWindow({ title: 'Held', cls: 'character', onClose: () => layer.requestClose(), nav: { ctx, active: 'character' } });
  const tabsHost = h('div', { class: 'csh__tabs' });
  const content = h('div', { class: 'csh__content' });
  const side = h('div', { class: 'csh__side' });
  win.body.append(h('div', { class: 'csh' }, side, h('div', { class: 'csh__main' }, tabsHost, content)));

  function sheet(): HeroSheetUI | null {
    try {
      return api.heroSheet();
    } catch (err) {
      console.warn('Heldenbogen fehlgeschlagen', err);
      return null;
    }
  }

  // ───────────── Links: Figur, Name, Stufe ─────────────

  function renderSide(s: HeroSheetUI | null, name: string): void {
    side.replaceChildren(heroFigure(api.heroPortrait()), h('h3', { class: 'csh__name', text: name }));
    if (!s) return;
    side.appendChild(h('p', { class: 'csh__who', text: `${s.raceName}, ${s.className}, ${s.backgroundName}` }));
    const top = s.xpNext === null;
    const pct = s.xpNext === null ? 100 : Math.max(0, Math.min(100, ((s.xp - s.xpPrev) / Math.max(1, s.xpNext - s.xpPrev)) * 100));
    const xp = h(
      'div',
      { class: 'csh__xp' },
      h('div', { class: 'csh__xprow' }, h('span', { class: 'csh__level', text: `Stufe ${s.level}` }), h('span', { class: 'csh__xpnum', text: top ? 'Höchste Stufe' : `${fmtNum(s.xp)} von ${fmtNum(s.xpNext!)} EP` })),
      top ? null : h('div', { class: 'meter' }, h('div', { class: 'meter__fill', style: { width: `${pct.toFixed(1)}%` } })),
    );
    setRichTip(xp, () => termTipHtml('xp', s.xpNext === null ? 'Du hast die höchste Stufe erreicht.' : `Noch ${fmtNum(Math.max(0, s.xpNext - s.xp))} EP bis Stufe ${s.level + 1}.`));
    side.appendChild(xp);
    if (s.levelUpReady && !s.needsSetup) {
      side.appendChild(
        button('Stufe aufsteigen', () => {
          if (ctx.isNoticed()) {
            ctx.sound('ui_error');
            win.status.show('Nicht jetzt, du wirst verfolgt! Bring dich erst in Sicherheit.', 'bad');
            return;
          }
          ctx.openSubPanel('levelup');
        }, { variant: 'primary', key: keyOf('levelup'), cls: 'csh__lvlbtn' }),
      );
    }
  }

  // ───────────── Reiter: Held ─────────────

  const head = (text: string, tipKey?: string): HTMLElement => {
    const el = h('h4', { class: 'csh__h', text });
    if (tipKey) setRichTip(el, () => termTipHtml(tipKey));
    return el;
  };

  function statRows(s: HeroSheetUI): HTMLElement {
    const box = h('dl', { class: 'facts' });
    const row = (label: string, value: Node | string, tip: () => string, cls = ''): void => {
      const el = h('div', { class: `facts__row ${cls}` }, h('dt', { text: label }), h('dd', {}, value));
      setRichTip(el, tip);
      box.appendChild(el);
    };
    row('Leben', `${Math.round(s.hp)} von ${Math.round(s.maxHp)}`, () => termTipHtml('hp'));
    row('Ausdauer', `${Math.round(s.stamina)} von ${Math.round(s.maxStamina)}`, () => termTipHtml('stamina'));
    row('Schutz', s.protection > 0 ? `${s.protection} (−${protectionPercent(s.protection)} %)` : '0', () => protectionTipHtml(s.protection));
    for (const st of s.stats) {
      const info = STAT_INFO[st.id];
      const parts = [`Klasse ${st.fromClass}`, st.fromRace ? `Volk +${st.fromRace}` : '', st.fromLevels ? `Stufen +${st.fromLevels}` : ''].filter(Boolean).join(', ');
      row(
        st.label || info?.label || st.id,
        h('span', { class: 'facts__stat' }, dots(st.value, st.max), h('b', { text: String(st.value) })),
        () => `<div class="tip-rule"><div class="tip-rule__title">${esc(st.label)} ${st.value} von ${st.max}</div><div class="tip-rule__text">${esc(st.description || info?.text || '')}</div><div class="tip-rule__extra">${esc(parts)}. Beim Stufenaufstieg wächst ein Wert deiner Wahl um 1.</div></div>`,
      );
    }
    return box;
  }

  /** Flüche, Überladung, Segen – nur wenn es etwas zu melden gibt */
  function conditions(): HTMLElement[] {
    const st = api.getState();
    if (!st) return [];
    const out: HTMLElement[] = [];
    const add = (name: string, text: string, bad: boolean): void => {
      out.push(h('div', { class: `csh__item${bad ? ' is-bad' : ''}` }, h('div', { class: 'csh__itemname', text: name }), h('p', { class: 'csh__text', text })));
    };
    const cap = api.getCapacity();
    if (st.player.cursed) add('Fluch der Alten Warte', `Raubt dir langsam Leben, bis auf ${Math.round(CONFIG.curse.floor * 100)} %, und halbiert die Erholung der Ausdauer. Schwester Elinor im Tempel kann ihn aufheben, ebenso ein Reinigungstrank.`, true);
    if (cap && cap.used > cap.capacity) add('Überladen', `${cap.used} von ${cap.capacity} Plätzen belegt: Du bewegst dich nur mit ${Math.round(CONFIG.player.overloadedSpeed * 100)} % Tempo.`, true);
    if (st.world.flags['blessing.elinor']) add('Segen des Morgenlichts', 'Schwester Elinor hat dich gesegnet. Du hältst mehr aus als zuvor.', false);
    return out;
  }

  function abilityRow(a: HeroAbilityUI): HTMLElement {
    return h(
      'div',
      { class: `csh__abil${a.unlocked ? '' : ' is-locked'}` },
      h('span', { class: 'csh__abilicon', html: abilityIconHtml({ id: a.id, icon: a.icon, size: 50 }) }),
      h(
        'div',
        {},
        h('div', { class: 'csh__abilhead' }, h('span', { class: 'csh__itemname', text: a.name }), h('span', { class: 'csh__meta', text: a.unlocked ? [a.key ? `Taste ${a.key}` : '', `alle ${fmtCooldown(a.cooldown)}`].filter(Boolean).join(', ') : `ab Stufe ${a.level}` })),
        h('p', { class: 'csh__text', text: a.description }),
      ),
    );
  }

  function renderHero(s: HeroSheetUI): void {
    const abilities = [...s.abilities].sort((a, b) => Number(b.unlocked) - Number(a.unlocked) || (a.key ?? '9').localeCompare(b.key ?? '9') || a.level - b.level);
    const talents = s.talents.map((t) => {
      const el = h('div', { class: 'csh__item' }, h('div', { class: 'csh__itemname', text: t.name }), h('p', { class: 'csh__text', text: t.description }));
      setRichTip(el, () => `<div class="tip-simple">Von: ${esc(t.sources.join(', '))}</div>`);
      return el;
    });
    const special = s.passives.map((p) => ({ name: p.name, source: p.source, description: p.description }));
    const bf = s.backgroundFeature;
    if (bf?.name && !special.some((p) => p.name === bf.name)) special.push({ name: bf.name, source: s.backgroundName, description: bf.description });
    const cond = conditions();
    content.replaceChildren(
      h(
        'div',
        { class: 'csh__cols' },
        h('section', {}, head('Werte'), statRows(s), ...(cond.length ? [head('Zustände'), ...cond] : []), ...(special.length ? [head('Besonderheiten')] : []), ...special.map((p) => h('div', { class: 'csh__item' }, h('div', { class: 'csh__itemname', text: p.name }), h('p', { class: 'csh__text', text: p.description })))),
        h('section', {}, head('Fähigkeiten'), ...(abilities.length ? abilities.map(abilityRow) : [h('p', { class: 'ui-empty', text: 'Noch keine Fähigkeiten.' })])),
        h('section', {}, head('Talente', 'talents'), ...(talents.length ? talents : [h('p', { class: 'ui-empty', text: 'Noch keine Talente.' })])),
      ),
    );
  }

  // ───────────── Reiter: Herkunft ─────────────

  function renderOrigin(s: HeroSheetUI | null): void {
    const st = api.getState();
    if (!st) return;
    const a = st.character.appearance;
    const race = RACE_MAP[a.race] ?? RACE_MAP.human;
    const rh = RACE_HERO[a.race];
    const [lo, hi] = race.heightRange;
    const height = race.body.height * (lo + (hi - lo) * a.height) * (a.bodyType === 'f' ? 0.96 : 1);
    const swatch = (c: string): HTMLElement => h('span', { class: 'csh__swatch', style: { background: c } });
    const hasHair = !(race.hair.styles.length === 1 && race.hair.styles[0] === 'none');
    const rows: [string, Node | string][] = [
      ['Körperbau', `${a.bodyType === 'f' ? 'Weiblich' : 'Männlich'}, ${BODY_PRESETS.find((b) => b.id === a.bodyPreset)?.label ?? a.bodyPreset}`],
      ['Größe', `${fmtDec(height, 2)} m`],
      ['Gesichtszüge', race.facePresets.find((f) => f.id === a.facePreset)?.label ?? a.facePreset],
      [race.skin.label, swatch(a.skin)],
      ['Augenfarbe', swatch(a.eyeColor)],
    ];
    if (hasHair) rows.push(['Frisur', h('span', { class: 'csh__hair' }, HAIR_STYLE_LABELS[a.hairStyle] ?? a.hairStyle, a.hairStyle !== 'bald' && a.hairStyle !== 'none' ? swatch(a.hairColor) : null)]);
    if (race.beard.styles.some((b) => b !== 'none')) rows.push(['Bart', BEARD_STYLE_LABELS[a.beardStyle] ?? a.beardStyle]);
    rows.push(['Startkleidung', OUTFITS.find((o) => o.id === st.character.outfit)?.name ?? st.character.outfit]);
    const facts = (list: [string, Node | string][]): HTMLElement => h('dl', { class: 'facts' }, list.map(([k, v]) => h('div', { class: 'facts__row' }, h('dt', { text: k }), h('dd', {}, v))));
    const quests = Object.values(st.quests);
    const raceBits = rh ? [Object.entries(rh.statBonus).map(([k, v]) => `+${v} ${STAT_INFO[k as keyof typeof STAT_INFO]?.label ?? k}`).join(', '), ...rh.talents.map((t) => TALENT_MAP[t]?.name ?? t)].filter(Boolean).join(', ') : '';
    content.replaceChildren(
      h(
        'div',
        { class: 'csh__cols csh__cols--origin' },
        h(
          'section',
          {},
          head(`Volk: ${race.name}`),
          h('p', { class: 'csh__read', text: race.description }),
          raceBits ? h('p', { class: 'csh__text', text: raceBits }) : null,
          ...(rh ? [h('div', { class: 'csh__item' }, h('div', { class: 'csh__itemname', text: rh.passive.name }), h('p', { class: 'csh__text', text: rh.passive.description }))] : []),
          ...(s ? [head(`Hintergrund: ${s.backgroundName}`), h('div', { class: 'csh__item' }, h('div', { class: 'csh__itemname', text: s.backgroundFeature.name }), h('p', { class: 'csh__text', text: s.backgroundFeature.description }))] : []),
        ),
        h(
          'section',
          {},
          head('Aussehen'),
          facts(rows),
          head('Bisher'),
          facts([
            ['Spielzeit', fmtPlayTime(st.playTime)],
            ['Tag', String(st.world.day)],
            ['Aufträge', `${quests.filter((q) => q.status === 'active').length} aktiv, ${quests.filter((q) => q.status === 'completed').length} abgeschlossen`],
          ]),
        ),
      ),
    );
  }

  // ───────────── Gesamt ─────────────

  function render(): void {
    const st = api.getState();
    const s = sheet();
    if (!st) {
      side.replaceChildren();
      content.replaceChildren(h('p', { class: 'ui-empty', text: 'Kein Spiel geladen.' }));
      return;
    }
    win.setGold(st.inventory.gold);
    renderSide(s, st.character.name);
    if (!s && tab === 'hero') tab = 'origin';
    tabsHost.replaceChildren(
      tabs<SheetTab>(
        [
          { id: 'hero', label: 'Werte und Fähigkeiten' },
          { id: 'origin', label: 'Herkunft' },
        ],
        tab,
        (id) => {
          if (id === tab) return;
          tab = lastTab = id;
          ctx.sound('ui_click');
          render();
          content.scrollTop = 0;
        },
      ),
    );
    const scroll = content.scrollTop;
    if (tab === 'hero' && s) renderHero(s);
    else renderOrigin(s);
    if (s?.needsSetup) {
      content.prepend(
        h(
          'div',
          { class: 'csh__setup' },
          h('p', { text: 'Dein Spielstand stammt aus einer früheren Version. Lege Klasse und Hintergrund fest, um Talente und Fähigkeiten zu nutzen.' }),
          button('Jetzt festlegen', () => ctx.openSubPanel('setup'), { variant: 'primary' }),
        ),
      );
    }
    content.scrollTop = scroll;
  }

  const layer: Layer = {
    kind: 'panel',
    id: 'character',
    el: win.el,
    refresh: render,
    onKey: (e) => {
      const up = e.key === 'Enter' ? win.el.querySelector<HTMLButtonElement>('.csh__lvlbtn') : null;
      if (up) {
        up.click();
        return true;
      }
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        content.scrollBy({ top: e.key === 'ArrowDown' ? 70 : -70 });
        return true;
      }
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return false;
      const next: SheetTab = e.key === 'ArrowLeft' ? 'hero' : 'origin';
      if (next !== tab) {
        tab = lastTab = next;
        ctx.sound('ui_click');
        render();
        content.scrollTop = 0;
      }
      return true;
    },
    requestClose: () => ctx.removeLayer(layer),
    dispose: () => win.status.dispose(),
  };
  render();
  return layer;
}
