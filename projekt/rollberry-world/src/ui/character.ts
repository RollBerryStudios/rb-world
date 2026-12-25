/**
 * Heldenbogen (C) mit Reitern
 *  - Held: Werte (Leben, Ausdauer, Kraft, Geschick, Magie mit Erklärung), Schutz, Fähigkeiten (Taste, Abklingzeit),
 *    Talente mit Herkunft und Nutzen, Besonderheiten von Volk und Hintergrund
 *  - Ausrüstung: Ausrüstungsplätze (ablegen/anlegen) und Schutz
 *  - Herkunft: Aussehen, Volk, Hintergrund, Leiden, Chronik
 * Daten kommen aus `api.heroSheet()`; ohne Heldendaten bleiben Ausrüstung und Herkunft nutzbar.
 */
import { CONFIG } from '../config';
import { RACE_HERO, TALENT_MAP } from '../data/hero';
import { CATEGORY_LABELS, ITEM_MAP, OUTFITS, SLOT_LABELS } from '../data/items';
import { BEARD_STYLE_LABELS, BODY_PRESETS, HAIR_STYLE_LABELS, RACE_MAP } from '../data/races';
import { EQUIP_SLOTS, type EquipSlot, type IconShape } from '../data/types';
import { formatClock } from '../systems/time';
import type { ActionResult } from '../systems/state';
import type { HeroAbilityUI, HeroSheetUI } from './api';
import type { Layer, UICtx } from './ctx';
import { abilityIconHtml, classEmblemHtml } from './abilityIcons';
import { button, esc, fmtDec, fmtNum, fmtPlayTime, glyph, goldHtml, h, itemTipHtml, setRichTip } from './dom';
import { STAT_INFO, protectionPercent, protectionTipHtml, termTipHtml } from './glossary';
import { fmtCooldown } from './heroData';
import { iconSvg } from './icons';
import { dollFigure } from './inventory';
import { createWindow, tabs } from './modal';

type SheetTab = 'hero' | 'gear' | 'origin';

const SLOT_GLYPH: Record<EquipSlot, IconShape> = { head: 'helmet', body: 'tunic', legs: 'trousers', feet: 'boots', cloak: 'cloak', mainHand: 'sword', offHand: 'shield_round', amulet: 'amulet' };

let lastTab: SheetTab = 'hero';

export function createCharacter(ctx: UICtx): Layer {
  const api = ctx.api;
  let tab: SheetTab = lastTab;
  let busy = false;
  const win = createWindow({ title: 'Held', cls: 'character', icon: 'person', onClose: () => layer.requestClose() });
  const tabsHost = h('div', { class: 'csh__tabs' });
  const banner = h('div', { class: 'csh__banner' });
  const content = h('div', { class: 'csh__content' });
  win.body.append(banner, tabsHost, content);

  const swatch = (c: string) => `<span class="chr__swatch" style="background:${esc(c)}"></span>`;

  function sheet(): HeroSheetUI | null {
    try {
      return api.heroSheet();
    } catch (err) {
      console.warn('Heldenbogen fehlgeschlagen', err);
      return null;
    }
  }

  async function run(fn: () => Promise<ActionResult> | ActionResult, okSound: 'equip' | 'ui_click' = 'ui_click'): Promise<void> {
    if (busy) return;
    busy = true;
    let r: ActionResult;
    try {
      r = await fn();
    } catch (err) {
      r = { ok: false, reason: `Aktion fehlgeschlagen: ${String((err as Error)?.message ?? err)}` };
    }
    busy = false;
    if (!ctx.hasLayer(layer)) return;
    if (r.ok) {
      ctx.sound(okSound);
      if (r.message) win.status.show(r.message, 'ok');
    } else {
      ctx.sound('ui_error');
      win.status.show(r.reason, 'bad');
    }
    render();
  }

  // ───────────── Kopf ─────────────

  function renderHead(s: HeroSheetUI | null): void {
    win.headExtra.replaceChildren();
    if (!s) return;
    const pct = s.xpNext === null ? 100 : Math.max(0, Math.min(100, ((s.xp - s.xpPrev) / Math.max(1, s.xpNext - s.xpPrev)) * 100));
    const xp = h(
      'div',
      { class: 'csh__xp' },
      h('div', { class: 'csh__xp-row' }, h('span', { class: 'csh__xp-label', text: `Stufe ${s.level}` }), h('span', { class: 'csh__xp-num', text: s.xpNext === null ? `${fmtNum(s.xp)} EP · höchste Stufe` : `${fmtNum(s.xp)} / ${fmtNum(s.xpNext)} EP` })),
      h('div', { class: `csh__xp-bar${s.xpNext === null ? ' is-max' : ''}` }, h('div', { class: 'csh__xp-fill', style: { width: `${pct.toFixed(1)}%` } })),
    );
    setRichTip(xp, () => termTipHtml('xp', s.xpNext === null ? 'Du hast die höchste Stufe erreicht.' : `Noch ${fmtNum(Math.max(0, s.xpNext - s.xp))} EP bis Stufe ${s.level + 1}.`));
    win.headExtra.appendChild(xp);
    if (s.levelUpReady && !s.needsSetup) {
      const lb = button(h('span', { class: 'ui-btn__label', html: `${glyph('level', 15)}<span>Aufsteigen</span>` }), () => {
        if (ctx.isNoticed()) {
          ctx.sound('ui_error');
          win.status.show('Nicht jetzt – du wirst verfolgt! Bring dich erst in Sicherheit.', 'bad');
          return;
        }
        ctx.openSubPanel('levelup');
      }, { variant: 'primary small', tip: 'Stufenaufstieg (L)', key: 'L', cls: 'csh__lvlbtn' });
      win.headExtra.appendChild(lb);
    }
  }

  // ───────────── Reiter: Held ─────────────

  function meter(cls: string, icon: string, label: string, value: number, max: number, tipKey: string): HTMLElement {
    const pct = Math.max(0, Math.min(100, (value / Math.max(1, max)) * 100));
    const el = h(
      'div',
      { class: `csh__meter csh__meter--${cls}` },
      h('div', { class: 'csh__meter-row' }, h('span', { class: 'csh__meter-label', html: `${glyph(icon, 14)}<span>${esc(label)}</span>` }), h('span', { class: 'csh__meter-num', html: `<b>${Math.round(value)}</b> / ${Math.round(max)}` })),
      h('div', { class: 'csh__meter-bar' }, h('div', { class: 'csh__meter-fill', style: { width: `${pct.toFixed(1)}%` } })),
    );
    setRichTip(el, () => termTipHtml(tipKey));
    return el;
  }

  function renderStats(s: HeroSheetUI): HTMLElement {
    const box = h('section', { class: 'csh__col csh__box parch' }, h('h4', { class: 'chr__h', text: 'Werte' }));
    box.append(meter('hp', 'heart', 'Leben', s.hp, s.maxHp, 'hp'), meter('st', 'bolt', 'Ausdauer', s.stamina, s.maxStamina, 'stamina'));
    for (const st of s.stats) {
      const info = STAT_INFO[st.id];
      const base = st.value - st.fromRace - st.fromLevels;
      const cells = h('span', { class: 'hero-stat__cells hero-stat__cells--big' });
      for (let i = 1; i <= st.max; i++) cells.appendChild(h('i', { class: `hero-stat__cell${i <= base ? ' is-on' : i <= base + st.fromRace ? ' is-race' : i <= st.value ? ' is-level' : ''}` }));
      const parts = [`Klasse ${st.fromClass}`];
      if (st.fromRace) parts.push(`Volk +${st.fromRace}`);
      if (st.fromLevels) parts.push(`Stufen +${st.fromLevels}`);
      const row = h(
        'div',
        { class: `csh__stat csh__stat--${st.id}` },
        h('div', { class: 'csh__stat-top' }, h('span', { class: 'csh__stat-icon', html: glyph(info?.icon ?? 'star', 16) }), h('span', { class: 'csh__stat-name', text: st.label || info?.label || st.id }), cells, h('span', { class: 'csh__stat-val', text: String(st.value) })),
        h('p', { class: 'csh__stat-desc', text: st.description || info?.text || '' }),
      );
      setRichTip(row, () => `<div class="tip-rule"><div class="tip-rule__title">${esc(st.label)} ${st.value} von ${st.max}</div><div class="tip-rule__text">${esc(parts.join(' · '))}</div><div class="tip-rule__extra">Beim Stufenaufstieg wächst ein Wert deiner Wahl um 1.</div></div>`);
      box.appendChild(row);
    }
    const prot = h(
      'div',
      { class: `csh__prot${s.protection > 0 ? '' : ' is-none'}` },
      h('span', { class: 'csh__prot-badge', html: glyph('shield', 34) }, h('b', { text: String(s.protection) })),
      h('span', { class: 'csh__prot-text' }, h('b', { text: 'Schutz' }), h('span', { text: s.protection > 0 ? `Berührungen kosten dich ${protectionPercent(s.protection)} % weniger Leben.` : 'Rüstung, Schild oder Helm würden dich schützen.' })),
    );
    setRichTip(prot, () => protectionTipHtml(s.protection));
    box.appendChild(prot);
    return box;
  }

  function abilityRow(a: HeroAbilityUI): HTMLElement {
    return h(
      'div',
      { class: `csh__abil${a.unlocked ? '' : ' is-locked'}` },
      h('span', { class: 'csh__abil-icon', html: abilityIconHtml({ id: a.id, icon: a.icon, size: 44 }) }, a.unlocked && a.key ? h('kbd', { class: 'ui-key csh__abil-key', text: a.key }) : null),
      h(
        'span',
        { class: 'csh__abil-text' },
        h('span', { class: 'csh__abil-head' }, h('b', { class: 'csh__abil-name', text: a.name }), a.unlocked ? h('span', { class: 'csh__abil-cd', html: `${glyph('hourglass', 12)}<span>${esc(fmtCooldown(a.cooldown))}</span>` }) : h('span', { class: 'csh__abil-lock', html: `${glyph('level', 12)}<span>ab Stufe ${a.level}</span>` })),
        h('span', { class: 'csh__abil-desc', text: a.description }),
      ),
    );
  }

  function renderAbilities(s: HeroSheetUI): HTMLElement {
    const box = h('section', { class: 'csh__col csh__box parch' }, h('h4', { class: 'chr__h', text: 'Fähigkeiten' }));
    const list = h('div', { class: 'csh__abils' });
    const sorted = [...s.abilities].sort((a, b) => Number(b.unlocked) - Number(a.unlocked) || (a.key ?? '9').localeCompare(b.key ?? '9') || a.level - b.level);
    for (const a of sorted) list.appendChild(abilityRow(a));
    if (!s.abilities.length) list.appendChild(h('p', { class: 'ui-empty', text: 'Noch keine Fähigkeiten.' }));
    box.append(list, h('p', { class: 'csh__hint', html: `${glyph('info', 13)}<span>Tasten <kbd class="ui-key">1</kbd>–<kbd class="ui-key">4</kbd> setzen Fähigkeiten ein, <kbd class="ui-key">5</kbd>–<kbd class="ui-key">8</kbd> hilfreiche Gegenstände.</span>` }));
    return box;
  }

  function renderTalents(s: HeroSheetUI): HTMLElement {
    const box = h('section', { class: 'csh__col csh__box parch' });
    const head = h('h4', { class: 'chr__h has-tip', text: `Talente (${s.talents.length})` });
    setRichTip(head, () => termTipHtml('talents'));
    box.appendChild(head);
    const list = h('div', { class: 'csh__talents' });
    for (const t of s.talents) {
      const def = TALENT_MAP[t.id];
      list.appendChild(
        h(
          'div',
          { class: 'csh__talent', style: { '--tc': def?.color ?? '#8a6a3a' } as Record<string, string> },
          h('span', { class: 'csh__talent-icon', html: def ? iconSvg({ shape: def.icon, color: def.color }, 26) : glyph('star', 18) }),
          h('span', { class: 'csh__talent-text' }, h('span', { class: 'csh__talent-head' }, h('b', { text: t.name }), ...t.sources.map((src) => h('span', { class: 'csh__src', text: src }))), h('span', { class: 'csh__talent-desc', text: t.description })),
        ),
      );
    }
    if (!s.talents.length) list.appendChild(h('p', { class: 'ui-empty', text: 'Noch keine Talente.' }));
    box.appendChild(list);
    box.appendChild(h('h4', { class: 'chr__h', text: 'Besonderheiten' }));
    const pas = h('div', { class: 'csh__passives' });
    for (const p of s.passives) pas.appendChild(h('div', { class: 'hero-feature' }, h('span', { class: 'hero-feature__icon', html: glyph('star', 15) }), h('span', {}, h('b', { text: p.name }), h('span', { class: 'hero-feature__src', text: ` (${p.source})` }), h('span', { text: ` – ${p.description}` }))));
    const bf = s.backgroundFeature;
    if (bf?.name && !s.passives.some((p) => p.name === bf.name)) pas.appendChild(h('div', { class: 'hero-feature' }, h('span', { class: 'hero-feature__icon', html: glyph('scroll', 15) }), h('span', {}, h('b', { text: bf.name }), h('span', { class: 'hero-feature__src', text: ` (${s.backgroundName})` }), h('span', { text: ` – ${bf.description}` }))));
    if (!pas.childElementCount) pas.appendChild(h('p', { class: 'ui-empty', text: 'Keine.' }));
    box.appendChild(pas);
    return box;
  }

  function renderHero(s: HeroSheetUI): void {
    content.appendChild(h('div', { class: 'csh__grid' }, renderStats(s), renderAbilities(s), renderTalents(s)));
  }

  // ───────────── Reiter: Ausrüstung ─────────────

  function renderGear(s: HeroSheetUI | null): void {
    const st = api.getState();
    if (!st) return;
    const doll = h('div', { class: 'inv__doll csh__doll' }, dollFigure(api.heroPortrait('body')));
    const protItems: { name: string; armor: number }[] = [];
    for (const slot of EQUIP_SLOTS) {
      const id = st.inventory.equipment[slot];
      const def = id ? ITEM_MAP[id] : undefined;
      const b = h('button', { class: `inv__slot inv__slot--${slot}${def ? '' : ' is-empty'}`, type: 'button', 'aria-label': SLOT_LABELS[slot] });
      if (def && id) {
        if (def.stats?.armor) protItems.push({ name: def.name, armor: def.stats.armor });
        b.innerHTML = iconSvg(def.icon, 46);
        setRichTip(b, () => itemTipHtml(id, { note: 'Klicken zum Ablegen in den Rucksack' }));
        b.addEventListener('click', () => void run(() => api.unequip(slot), 'equip'));
      } else {
        b.innerHTML = `<span class="inv__slotghost">${iconSvg({ shape: SLOT_GLYPH[slot], color: '#6a5536' }, 40)}</span>`;
        setRichTip(b, () => `<div class="tip-simple"><b>${esc(SLOT_LABELS[slot])}</b><br><span class="muted">Nichts ausgerüstet</span></div>`);
      }
      doll.appendChild(h('div', { class: `inv__slotwrap inv__slotwrap--${slot}` }, b, h('span', { class: 'inv__slotlabel', text: SLOT_LABELS[slot] })));
    }
    const list = h('div', { class: 'csh__gearlist' });
    const equippable = st.inventory.stacks.filter((x) => ITEM_MAP[x.id]?.category === 'equipment' && ITEM_MAP[x.id]?.slot);
    for (const x of equippable) {
      const def = ITEM_MAP[x.id];
      const extra = [def.stats?.armor ? `Schutz ${def.stats.armor}` : '', def.stats?.light ? `Licht ${def.stats.light} m` : ''].filter(Boolean).join(' · ');
      const row = h('button', { class: 'csh__gear', type: 'button' }, h('span', { class: 'ui-slot ui-slot--equipment csh__gear-icon', html: iconSvg(def.icon, 36) }), h('span', { class: 'csh__gear-text' }, h('span', { class: 'csh__gear-name', text: def.name }), h('span', { class: 'csh__gear-slot', text: `${SLOT_LABELS[def.slot!] ?? ''}${extra ? ` · ${extra}` : ''}` })), h('span', { class: 'csh__gear-act', text: 'Anlegen' }));
      setRichTip(row, () => itemTipHtml(x.id, { qty: x.qty, note: 'Klicken zum Anlegen' }));
      row.addEventListener('click', () => void run(() => api.equip(x.id), 'equip'));
      list.appendChild(row);
    }
    if (!equippable.length) list.appendChild(h('p', { class: 'ui-empty', text: 'Keine weitere Ausrüstung im Rucksack.' }));
    const prot = s?.protection ?? protItems.reduce((n, p) => n + p.armor, 0);
    const protInfo = h(
      'div',
      { class: `csh__prot csh__prot--wide${prot > 0 ? '' : ' is-none'}` },
      h('span', { class: 'csh__prot-badge', html: glyph('shield', 40) }, h('b', { text: String(prot) })),
      h('span', { class: 'csh__prot-text' }, h('span', { text: prot > 0 ? `Berührungen von Kreaturen kosten dich ${protectionPercent(prot)} % weniger Leben.` : 'Du trägst nichts, was dich schützt.' }), protItems.length ? h('span', { class: 'csh__prot-items', text: protItems.map((p) => `${p.name} +${p.armor}`).join(' · ') } ) : null),
    );
    setRichTip(protInfo, () => protectionTipHtml(prot));
    content.appendChild(
      h(
        'div',
        { class: 'csh__gearwrap' },
        h('section', { class: 'csh__box csh__dollbox' }, h('h4', { class: 'chr__h chr__h--light', text: 'Angelegt' }), doll),
        h('section', { class: 'csh__box parch csh__gearside' }, h('h4', { class: 'chr__h', text: 'Schutz' }), protInfo, h('h4', { class: 'chr__h', text: `Im Rucksack (${CATEGORY_LABELS.equipment})` }), list, h('p', { class: 'csh__hint', html: `${glyph('info', 13)}<span>Weitere Gegenstände findest du im Inventar (<kbd class="ui-key">I</kbd>).</span>` })),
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
    const face = race.facePresets.find((f) => f.id === a.facePreset)?.label ?? a.facePreset;
    const body = BODY_PRESETS.find((b) => b.id === a.bodyPreset)?.label ?? a.bodyPreset;
    const outfit = OUTFITS.find((o) => o.id === st.character.outfit)?.name ?? st.character.outfit;
    const hasHair = !(race.hair.styles.length === 1 && race.hair.styles[0] === 'none');
    const hasBeard = race.beard.styles.some((b) => b !== 'none');
    const rows: [string, string][] = [
      ['Körperbau', a.bodyType === 'f' ? 'Weiblich' : 'Männlich'],
      ['Statur', esc(body)],
      ['Gesichtszüge', esc(face)],
      ['Größe', `${fmtDec(height, 2)} m`],
      [race.skin.label, swatch(a.skin)],
      ['Augenfarbe', swatch(a.eyeColor)],
    ];
    if (hasHair) rows.push(['Frisur', `${esc(HAIR_STYLE_LABELS[a.hairStyle] ?? a.hairStyle)} ${a.hairStyle !== 'bald' && a.hairStyle !== 'none' ? swatch(a.hairColor) : ''}`]);
    if (hasBeard) rows.push(['Bart', esc(BEARD_STYLE_LABELS[a.beardStyle] ?? a.beardStyle)]);
    rows.push(['Startkleidung', esc(outfit)]);
    const raceHero = rh
      ? h(
          'div',
          { class: 'chr__racehero' },
          h('span', { class: 'chr__rh-item', html: `${glyph('plus', 13)}<span>${esc(Object.entries(rh.statBonus).map(([k, v]) => `+${v} ${STAT_INFO[k as keyof typeof STAT_INFO]?.label ?? k}`).join(', '))}</span>` }),
          ...rh.talents.map((t) => h('span', { class: 'chr__rh-item', html: `${glyph('check', 13)}<span>${esc(TALENT_MAP[t]?.name ?? t)}</span>` })),
          h('span', { class: 'chr__rh-item chr__rh-item--passive', html: `${glyph('star', 13)}<span><b>${esc(rh.passive.name)}</b> – ${esc(rh.passive.description)}</span>` }),
        )
      : null;
    const left = h(
      'div',
      { class: 'chr__left parch' },
      h('div', { class: 'chr__namebox' }, s ? h('span', { class: 'chr__emblem', html: classEmblemHtml(s.classId, 46) }) : null, h('div', {}, h('div', { class: 'chr__name', text: st.character.name }), h('div', { class: 'chr__race', text: `${race.name} · ${a.bodyType === 'f' ? 'weiblich' : 'männlich'}${s ? ` · ${s.className}` : ''}` }))),
      h('div', { class: 'ui-divider ui-divider--ink' }),
      h('h4', { class: 'chr__h', text: `Volk: ${race.plural}` }),
      h('p', { class: 'chr__desc', text: race.description }),
      raceHero,
      h('h4', { class: 'chr__h', text: 'Aussehen' }),
      h('dl', { class: 'chr__dl' }, rows.map(([k, v]) => [h('dt', { text: k }), h('dd', { html: v })])),
    );
    const right = h('div', { class: 'chr__right' });
    if (s) {
      right.appendChild(
        h(
          'section',
          { class: 'chr__box parch' },
          h('h4', { class: 'chr__h', text: `Hintergrund: ${s.backgroundName}` }),
          h('div', { class: 'hero-feature' }, h('span', { class: 'hero-feature__icon', html: glyph('star', 15) }), h('span', {}, h('b', { text: s.backgroundFeature.name }), h('span', { text: ` – ${s.backgroundFeature.description}` }))),
        ),
      );
    }
    const cap = api.getCapacity();
    const over = !!cap && cap.used > cap.capacity;
    const effects = h('div', { class: 'chr__effects' });
    if (st.player.cursed) {
      effects.appendChild(h('div', { class: 'chr__effect chr__effect--curse' }, h('div', { class: 'chr__effect-icon', html: glyph('skull', 22) }), h('div', {}, h('div', { class: 'chr__effect-name', text: 'Fluch der Alten Warte' }), h('p', { text: `Eine eisige Kälte nagt an dir: Der Fluch raubt dir langsam Leben – bis auf ${Math.round(CONFIG.curse.floor * 100)} % – und halbiert deine Ausdauerregeneration.` }), h('p', { class: 'chr__effect-cure', html: `${glyph('info', 13)}<span>Heilung: Schwester Elinor im Tempel des Morgenlichts kann ihn aufheben, ebenso ein Reinigungstrank.</span>` }))));
    }
    if (over) effects.appendChild(h('div', { class: 'chr__effect chr__effect--over' }, h('div', { class: 'chr__effect-icon', html: glyph('weight', 22) }), h('div', {}, h('div', { class: 'chr__effect-name', text: 'Überladen' }), h('p', { text: `Dein Rucksack ist übervoll (${cap?.used} von ${cap?.capacity} Plätzen). Du bewegst dich nur mit ${Math.round(CONFIG.player.overloadedSpeed * 100)} % Tempo.` }))));
    if (st.world.flags['blessing.elinor']) effects.appendChild(h('div', { class: 'chr__effect chr__effect--bless' }, h('div', { class: 'chr__effect-icon', html: glyph('sun', 22) }), h('div', {}, h('div', { class: 'chr__effect-name', text: 'Segen des Morgenlichts' }), h('p', { text: 'Schwester Elinor hat dich gesegnet – du hältst mehr aus als zuvor.' }))));
    if (!effects.childElementCount) effects.appendChild(h('p', { class: 'chr__none', html: `${glyph('check', 14)}<span>Keine Flüche, Leiden oder Segnungen. Du bist wohlauf.</span>` }));
    right.appendChild(h('section', { class: 'chr__box parch' }, h('h4', { class: 'chr__h', text: 'Zustände & Segen' }), effects));
    const quests = Object.values(st.quests);
    right.appendChild(
      h(
        'section',
        { class: 'chr__box parch' },
        h('h4', { class: 'chr__h', text: 'Chronik' }),
        h('dl', { class: 'chr__dl chr__dl--general' }, h('dt', { text: 'Spielzeit' }), h('dd', { text: fmtPlayTime(st.playTime) }), h('dt', { text: 'Tag' }), h('dd', { text: `Tag ${st.world.day}, ${formatClock(st.world.minute)} Uhr` }), h('dt', { text: 'Gold' }), h('dd', { html: goldHtml(st.inventory.gold, 15) }), h('dt', { text: 'Aufträge' }), h('dd', { text: `${quests.filter((q) => q.status === 'active').length} aktiv · ${quests.filter((q) => q.status === 'completed').length} abgeschlossen` })),
      ),
    );
    content.appendChild(h('div', { class: 'chr' }, left, right));
  }

  // ───────────── Gesamt ─────────────

  function render(): void {
    const st = api.getState();
    const s = sheet();
    content.replaceChildren();
    banner.replaceChildren();
    if (!st) {
      content.appendChild(h('p', { class: 'ui-empty', text: 'Kein Spiel geladen.' }));
      return;
    }
    win.setTitle(st.character.name, s ? `${s.raceName} · ${s.className} · Stufe ${s.level} · ${s.backgroundName}` : undefined);
    renderHead(s);
    if (s?.needsSetup) {
      banner.appendChild(
        h(
          'div',
          { class: 'csh__setup' },
          h('span', { class: 'csh__setup-icon', html: glyph('person', 22) }),
          h('span', { class: 'csh__setup-text', html: '<b>Dein Spielstand stammt aus einer früheren Version.</b><span>Lege Klasse und Hintergrund fest, um Talente und Fähigkeiten zu nutzen.</span>' }),
          button('Jetzt festlegen', () => ctx.openSubPanel('setup'), { variant: 'primary small' }),
        ),
      );
    }
    const items: { id: SheetTab; label: string; tip?: string }[] = [
      { id: 'hero', label: 'Held', tip: 'Werte, Fähigkeiten, Talente und Besonderheiten' },
      { id: 'gear', label: 'Ausrüstung', tip: 'Angelegte Ausrüstung und Schutz' },
      { id: 'origin', label: 'Herkunft', tip: 'Volk, Aussehen, Hintergrund, Chronik' },
    ];
    if (!s && tab === 'hero') tab = 'origin';
    tabsHost.replaceChildren(
      tabs(items, tab, (id) => {
        if (id === tab) return;
        tab = id;
        lastTab = id;
        ctx.sound('ui_click');
        render();
      }),
    );
    const scroll = content.scrollTop;
    if (tab === 'hero' && s) renderHero(s);
    else if (tab === 'gear') renderGear(s);
    else renderOrigin(s);
    content.scrollTop = scroll;
  }

  const layer: Layer = {
    kind: 'panel',
    id: 'character',
    el: win.el,
    refresh: render,
    requestClose: () => ctx.removeLayer(layer),
    dispose: () => win.status.dispose(),
  };
  render();
  return layer;
}
