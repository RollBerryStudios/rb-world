/**
 * Spielanzeige (HUD): Stufe/Klasse/EP/Schutz, Leben/Ausdauer, Zustände und laufende Wirkungen, Uhr, Ort, Gold,
 * Kompass, verfolgte Quest, Fähigkeitenleiste, „Bemerkt!“-Hinweis, dezenter Gefahrenrand, Interaktionshinweis,
 * Quest-Einblendungen, Ortsbanner, Tastenhinweise, FPS.
 * updateHud() wird ~10×/s aufgerufen und ändert nur Knoten, deren Wert sich geändert hat.
 */
import { Minimap } from './minimap';
import { ITEM_MAP } from '../data/items';
import type { QuestEvent } from '../systems/quests';
import { readingTime, wholeSentences } from '../systems/sentences';
import { formatClock } from '../systems/time';
import { AbilityBar } from './abilityBar';
import type { HudData, NotifyKind, PromptInfo, Settings } from './api';
import { esc, fmtNum, glyph, h, setRichTip, setTip } from './dom';
import { protectionTipHtml } from './glossary';
import { goldCoinSvg } from './icons';
import { keyOf, keymapVersion } from '../systems/keymap';

const TAU = Math.PI * 2;
const wrap = (a: number) => {
  let x = (a + Math.PI) % TAU;
  if (x < 0) x += TAU;
  return x - Math.PI;
};

const CURSE_TIP = 'Fluch der Alten Warte: Raubt langsam Lebenspunkte (bis auf 25 % des Maximums) und halbiert die Ausdauerregeneration. Schwester Elinor im Tempel oder ein Reinigungstrank heben ihn auf.';
const OVERLOAD_TIP = 'Überladen: Dein Rucksack ist übervoll – du bewegst dich nur mit 75 % Tempo. Lege etwas ab oder verkaufe es.';
const EXHAUST_TIP = 'Erschöpft: Deine Ausdauer ist aufgebraucht. Du kannst erst wieder rennen, wenn sie sich etwas erholt hat.';
const sneakTip = () => `Schleichen (${keyOf('sneak')}): Du gehst langsamer, aber leise. Kreaturen bemerken dich erst viel später – mit dem Talent Schleichen noch später. Rennen oder eine brennende Fackel verraten dich dagegen leichter.`;
const NOTICED_TIP = 'Eine Kreatur hat dich bemerkt und kommt näher. Lauf weg, versteck dich, verscheuche oder beruhige sie mit einer Fähigkeit – oder wirf einen passenden Gegenstand. Eine Berührung kostet Leben.';

type CenterItem = { kind: 'toast'; e: QuestEvent } | { kind: 'banner'; title: string; sub?: string; at: number };

class Bar {
  readonly el: HTMLDivElement;
  private readonly fill: HTMLDivElement;
  private readonly ghost: HTMLDivElement;
  private readonly num: HTMLSpanElement;
  private last = '';
  private lastPct = -1;
  constructor(cls: string, icon: string, label: string) {
    this.fill = h('div', { class: 'bar__fill' });
    this.ghost = h('div', { class: 'bar__ghost' });
    this.num = h('span', { class: 'bar__num' });
    this.el = h('div', { class: `bar ${cls}`, tip: label }, h('span', { class: 'bar__icon', html: glyph(icon, 15) }), h('div', { class: 'bar__track' }, this.ghost, this.fill, h('div', { class: 'bar__shine' })), this.num);
  }
  set(v: number, max: number): void {
    const vv = Math.max(0, Math.round(v));
    const mm = Math.max(1, Math.round(max));
    const pct = Math.max(0, Math.min(100, (v / Math.max(1, max)) * 100));
    const pr = Math.round(pct * 10) / 10;
    if (pr !== this.lastPct) {
      // Treffer: kurzes Aufblitzen der Leiste
      if (this.lastPct >= 0 && pr < this.lastPct - 0.5) {
        this.el.classList.remove('is-hit');
        void this.el.offsetWidth;
        this.el.classList.add('is-hit');
      }
      this.fill.style.width = `${pr}%`;
      this.ghost.style.width = `${pr}%`;
      this.el.classList.toggle('is-low', pct < 25);
      this.lastPct = pr;
    }
    const t = `${vv} / ${mm}`;
    if (t !== this.last) {
      this.num.textContent = t;
      this.last = t;
    }
  }
}

export class Hud {
  readonly el: HTMLDivElement;
  /** Übersichtskarte oben rechts */
  readonly mini = new Minimap();
  private readonly hp = new Bar('bar--hp', 'heart', 'Leben – Berührungen von Kreaturen und Fallen kosten Leben. Essen, Tränke, Heilung und Schlaf stellen es wieder her.');
  private readonly st = new Bar('bar--st', 'bolt', 'Ausdauer – Rennen und Springen kosten Ausdauer, im Stehen und Gehen erholt sie sich.');
  private readonly chipCurse: HTMLElement;
  private readonly chipOver: HTMLElement;
  private readonly chipExh: HTMLElement;
  private readonly chipSneak: HTMLElement;
  private readonly fxChips: HTMLElement;
  private readonly fxEls = new Map<string, { el: HTMLElement; text: HTMLElement }>();
  private readonly lvlNum: HTMLElement;
  private readonly lvlBox: HTMLElement;
  private readonly classEl: HTMLElement;
  private readonly xpFill: HTMLElement;
  private readonly xpText: HTMLElement;
  private readonly xpBox: HTMLElement;
  private readonly protNum: HTMLElement;
  private readonly protBox: HTMLElement;
  private readonly levelChip: HTMLButtonElement;
  private readonly abilities = new AbilityBar();
  private readonly alertEl: HTMLDivElement;
  private readonly dangerEl: HTMLDivElement;
  private xpTip = '';
  private protection = 0;
  private readonly clockGlyph: HTMLSpanElement;
  private readonly clockText: HTMLSpanElement;
  private readonly place: HTMLDivElement;
  private readonly goldNum: HTMLSpanElement;
  private readonly goldBox: HTMLDivElement;
  private readonly goldDelta: HTMLSpanElement;
  private readonly compass: HTMLDivElement;
  private readonly compassStrip: HTMLDivElement;
  private readonly compassCaption: HTMLDivElement;
  /** Kompassstriche mit zuletzt geschriebenen Stilwerten (nur Änderungen schreiben) */
  private readonly ticks: { el: HTMLElement; yaw: number; tf: string; op: string }[] = [];
  private readonly markers: HTMLElement[] = [];
  private readonly markerTf: string[] = [];
  private readonly questBox: HTMLDivElement;
  private readonly prompt: HTMLDivElement;
  private readonly toast: HTMLDivElement;
  private readonly bannerEl: HTMLDivElement;
  private readonly fps: HTMLDivElement;
  private readonly cache: Record<string, unknown> = {};
  /**
   * Eine Mitte-Einblendung zur Zeit (gängige Praxis: Ereignis-Warteschlange statt übereinanderliegender Einblendungen):
   * Auftragskarten und Ortsbanner teilen sich eine Warteschlange in Ankunftsreihenfolge. Ein Ortsbanner, das zu lange
   * gewartet hat, entfällt (der Ort ist dann längst Vergangenheit). Der „Bemerkt!“-Hinweis hat eine eigene Zeile unter
   * dem Kompass, die Karte rückt dann darunter; Meldungen stehen links unter der Lebensanzeige bzw. über der Leiste.
   */
  private centerQueue: CenterItem[] = [];
  /** gerade gezeigte Mitte-Einblendung */
  private current: CenterItem | null = null;
  /** Gespräch oder Fenster offen: Einblendungen warten (sie lägen sonst über der sprechenden Figur bzw. dem Fenster) */
  private held = false;
  private toastTimer = 0;
  private toastBusy = false;
  private bannerTimer = 0;
  private settings: Pick<Settings, 'showCompass' | 'showFps' | 'showMinimap'> = { showCompass: true, showFps: false, showMinimap: true };
  private promptKey = '';
  private compassHalfWidth = 210;
  /** Zuletzt angezeigte Werte (für Prüfungen der Oberfläche, z. B. Stufenaufstieg in Gefahr) */
  last: HudData | null = null;
  onToast: (e: QuestEvent) => void = () => {};
  /** Klick auf „Stufenaufstieg bereit“ */
  onLevelUp: () => void = () => {};
  /** Klick auf einen Platz der Fähigkeitenleiste */
  onUseAbility: (id: string) => void = () => {};

  constructor(host: HTMLElement) {
    this.chipCurse = h('span', { class: 'hud-chip hud-chip--curse', tip: CURSE_TIP, html: `${glyph('skull', 13)}<span>Verflucht</span>` });
    this.chipOver = h('span', { class: 'hud-chip hud-chip--over', tip: OVERLOAD_TIP, html: `${glyph('weight', 13)}<span>Überladen</span>` });
    this.chipExh = h('span', { class: 'hud-chip hud-chip--exh', tip: EXHAUST_TIP, html: `${glyph('tired', 13)}<span>Erschöpft</span>` });
    this.chipSneak = h('span', { class: 'hud-chip hud-chip--sneak', tip: sneakTip(), html: `${glyph('eye_off', 13)}<span>Schleichen</span>` });
    for (const c of [this.chipCurse, this.chipOver, this.chipExh, this.chipSneak]) c.style.display = 'none';
    this.fxChips = h('span', { class: 'hud-fx' });

    // Kopfzeile: Stufe, Klasse, EP-Balken, Schutz
    this.lvlNum = h('span', { class: 'hud-lvl__num', text: '1' });
    this.lvlBox = h('span', { class: 'hud-lvl' }, h('span', { class: 'hud-lvl__label', text: 'Stufe' }), this.lvlNum);
    this.classEl = h('span', { class: 'hud-id__class' });
    this.xpFill = h('span', { class: 'hud-xp__fill' });
    this.xpBox = h('span', { class: 'hud-xp' }, this.xpFill);
    this.xpText = h('span', { class: 'hud-xp__text' });
    this.protNum = h('span', { class: 'hud-prot__num', text: '0' });
    this.protBox = h('span', { class: 'hud-prot', html: glyph('shield', 30) }, this.protNum);
    setRichTip(this.protBox, () => protectionTipHtml(this.protection));
    setRichTip(this.lvlBox, () => `<div class="tip-rule"><div class="tip-rule__title">Stufe ${esc(this.lvlNum.textContent ?? '')}</div><div class="tip-rule__text">${esc(this.xpTip)}</div><div class="tip-rule__extra">Erfahrung bekommst du für Aufträge, entdeckte Orte, friedlich gelöste Gefahren, geknackte Schlösser und Talent-Proben.</div></div>`);
    setRichTip(this.xpBox, () => `<div class="tip-simple">${esc(this.xpTip)}</div>`);
    const idRow = h('div', { class: 'hud-id' }, this.lvlBox, h('span', { class: 'hud-id__mid' }, this.classEl, this.xpBox, this.xpText), this.protBox);
    this.levelChip = h('button', { class: 'hud-levelup', type: 'button', html: `${glyph('level', 15)}<span>Stufenaufstieg bereit</span><kbd class="ui-key">L</kbd>` });
    this.levelChip.addEventListener('click', () => this.onLevelUp());
    setTip(this.levelChip, 'Du hast genug Erfahrung gesammelt. Drücke L, um aufzusteigen – sobald dich keine Kreatur mehr verfolgt.');
    this.levelChip.style.display = 'none';
    const vitals = h('div', { class: 'hud-vitals hud-plate' }, idRow, this.hp.el, this.st.el, h('div', { class: 'hud-chips' }, this.chipSneak, this.chipCurse, this.chipOver, this.chipExh, this.fxChips), this.levelChip);
    // Meldungen stehen unter der Lebensanzeige – deren Höhe wechselt (Zustände, Stufenaufstieg)
    const vro = new ResizeObserver(() => {
      if (vitals.offsetHeight > 0) host.style.setProperty('--hud-vitals-bottom', `${vitals.offsetTop + vitals.offsetHeight}px`);
    });
    vro.observe(vitals);

    this.clockGlyph = h('span', { class: 'hud-clock__glyph' });
    this.clockText = h('span', { class: 'hud-clock__text' });
    this.place = h('div', { class: 'hud-place' });
    this.goldNum = h('span', { class: 'hud-gold__num', text: '0' });
    this.goldDelta = h('span', { class: 'hud-gold__delta' });
    this.goldBox = h('div', { class: 'hud-gold', tip: 'Dein Gold' }, h('span', { class: 'hud-gold__coin', html: goldCoinSvg(20) }), this.goldNum, this.goldDelta);
    const topRight = h('div', { class: 'hud-topright' }, h('div', { class: 'hud-topright__col' }, h('div', { class: 'hud-time hud-plate' }, h('div', { class: 'hud-clock' }, this.clockGlyph, this.clockText), this.place), this.goldBox), this.mini.el);

    this.compassStrip = h('div', { class: 'compass__strip' });
    for (let deg = 0; deg < 360; deg += 15) {
      const yaw = Math.PI - (deg * Math.PI) / 180;
      const names: Record<number, string> = { 0: 'N', 45: 'NO', 90: 'O', 135: 'SO', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };
      const label = names[deg];
      const el = h('div', { class: `compass__tick${label ? (label.length === 1 ? ' is-cardinal' : ' is-inter') : ''}` }, label ? h('span', { text: label }) : null);
      this.compassStrip.appendChild(el);
      this.ticks.push({ el, yaw, tf: '', op: '' });
    }
    this.compassCaption = h('div', { class: 'compass__caption' });
    const ro = new ResizeObserver(() => {
      const w = this.compassStrip.parentElement?.clientWidth ?? 0;
      if (w > 0) {
        this.compassHalfWidth = Math.max(60, w / 2 - 16);
        delete this.cache.heading;
      }
    });
    queueMicrotask(() => this.compassStrip.parentElement && ro.observe(this.compassStrip.parentElement));
    this.compass = h('div', { class: 'hud-compass' }, h('div', { class: 'compass__frame' }, this.compassStrip, h('div', { class: 'compass__needle' })), this.compassCaption);

    // Gefahr: dezenter roter Rand (die kräftige Vignette kommt aus der Nachbearbeitung) und „Bemerkt!“
    this.dangerEl = h('div', { class: 'hud-danger', 'aria-hidden': 'true' });
    this.alertEl = h('div', { class: 'hud-alert', role: 'status', tip: NOTICED_TIP }, h('span', { class: 'hud-alert__icon', html: glyph('eye', 18) }), h('span', { class: 'hud-alert__text' }, h('span', { class: 'hud-alert__title', text: 'Du wurdest bemerkt!' }), h('span', { class: 'hud-alert__sub', text: 'Lauf, versteck dich oder setz eine Fähigkeit ein' })));

    this.abilities.onUse = (id) => this.onUseAbility(id);

    this.questBox = h('div', { class: 'hud-quest' });
    this.questBox.style.display = 'none';
    this.prompt = h('div', { class: 'hud-prompt' });
    this.toast = h('div', { class: 'hud-toast' });
    this.bannerEl = h('div', { class: 'hud-banner' });
    this.fps = h('div', { class: 'hud-fps' });
    this.fps.style.display = 'none';
    const keys = h('div', { class: 'hud-keys' });
    this.keysEl = keys;
    this.renderKeys();
    this.el = h('div', { class: 'hud' }, this.dangerEl, vitals, this.compass, this.alertEl, topRight, this.questBox, this.toast, this.bannerEl, this.prompt, this.abilities.el, keys, this.fps);
    this.el.style.display = 'none';
    host.appendChild(this.el);
  }

  show(): void {
    this.el.style.display = '';
  }

  /** Brustbild der Spielfigur im Stufen-Medaillon (der Canvas wird vom Spiel an Ort und Stelle neu gefüllt) */
  setPortrait(c: HTMLCanvasElement | null): void {
    if (!c || c.parentElement === this.lvlBox) return;
    c.classList.add('hud-lvl__face');
    this.lvlBox.insertBefore(c, this.lvlBox.firstChild);
    this.lvlBox.classList.add('hud-lvl--face');
  }

  hide(): void {
    this.el.style.display = 'none';
    this.setPrompt(null);
    this.centerQueue = [];
    this.current = null;
    window.clearTimeout(this.toastTimer);
    this.toastBusy = false;
    this.toast.className = 'hud-toast';
    this.bannerEl.className = 'hud-banner';
    window.clearTimeout(this.bannerTimer);
    this.alertEl.classList.remove('is-visible');
    this.dangerEl.style.opacity = '0';
    this.last = null;
    for (const k of Object.keys(this.cache)) delete this.cache[k];
  }

  /** Tastenhinweise und Tastenbeschriftungen mit der gültigen Belegung (systems/keymap.ts) */
  private keysEl: HTMLElement | null = null;

  private keyVer = -1;

  private renderKeys(): void {
    this.keyVer = keymapVersion();
    this.mini.label();
    const keys = this.keysEl;
    if (!keys) return;
    keys.textContent = '';
    const list: [string, string][] = [
      [keyOf('inventory'), 'Inventar'], [keyOf('hero'), 'Held'], [keyOf('journal'), 'Tagebuch'], [keyOf('map'), 'Karte'],
      [keyOf('sneak'), 'Schleichen'], ['Esc', 'Menü'], ['F1', 'Hilfe'],
    ];
    for (const [k, l] of list) keys.appendChild(h('span', { class: 'hud-keys__item' }, h('kbd', { class: 'ui-key', text: k }), h('span', { text: l })));
    const chipKey = this.levelChip?.querySelector('kbd');
    if (chipKey) chipKey.textContent = keyOf('levelup');
    if (this.levelChip) setTip(this.levelChip, `Du hast genug Erfahrung gesammelt. Drücke ${keyOf('levelup')}, um aufzusteigen – sobald dich keine Kreatur mehr verfolgt.`);
    if (this.chipSneak) setTip(this.chipSneak, sneakTip());
  }

  applySettings(s: Pick<Settings, 'showCompass' | 'showFps' | 'showMinimap'>): void {
    this.renderKeys();
    this.settings = { showCompass: s.showCompass, showFps: s.showFps, showMinimap: s.showMinimap !== false };
    this.el.classList.toggle('hud--nomini', !this.settings.showMinimap);
    this.mini.invalidate();
    this.compass.style.display = s.showCompass ? '' : 'none';
    if (!s.showFps) this.fps.style.display = 'none';
    delete this.cache.fps;
  }

  private changed(key: string, v: unknown): boolean {
    if (this.cache[key] === v) return false;
    this.cache[key] = v;
    return true;
  }

  update(d: HudData): void {
    // Tastenbeschriftungen folgen der Belegung und dem Tastaturlayout (beides kann sich im Spiel ändern)
    if (keymapVersion() !== this.keyVer) this.renderKeys();
    this.last = d;
    this.hp.set(d.hp, d.maxHp);
    this.st.set(d.stamina, d.maxStamina);
    if (this.changed('curse', d.cursed)) this.chipCurse.style.display = d.cursed ? '' : 'none';
    if (this.changed('over', d.overloaded)) this.chipOver.style.display = d.overloaded ? '' : 'none';
    if (this.changed('exh', d.exhausted)) this.chipExh.style.display = d.exhausted ? '' : 'none';
    this.el.classList.toggle('is-cursed', d.cursed);
    this.updateHero(d);

    const isDay = d.minute >= 6 * 60 && d.minute < 20 * 60;
    if (this.changed('daynight', isDay)) {
      this.clockGlyph.innerHTML = glyph(isDay ? 'sun' : 'moon', 16);
      this.clockGlyph.className = `hud-clock__glyph ${isDay ? 'is-day' : 'is-night'}`;
      setTip(this.clockGlyph, isDay ? 'Tag' : 'Nacht');
    }
    const clock = `Tag ${d.day} · ${formatClock(d.minute)}`;
    if (this.changed('clock', clock)) this.clockText.textContent = clock;
    if (this.changed('place', d.place)) {
      this.place.textContent = d.place || '';
      this.place.style.display = d.place ? '' : 'none';
    }
    this.place.classList.toggle('is-interior', d.isInterior);

    const prevGold = this.cache.gold as number | undefined;
    if (this.changed('gold', d.gold)) {
      this.goldNum.textContent = fmtNum(d.gold);
      if (prevGold !== undefined && prevGold !== d.gold) {
        const diff = d.gold - prevGold;
        this.goldDelta.textContent = `${diff > 0 ? '+' : '−'}${fmtNum(Math.abs(diff))}`;
        this.goldDelta.className = `hud-gold__delta ${diff > 0 ? 'is-plus' : 'is-minus'}`;
        void this.goldDelta.offsetWidth;
        this.goldDelta.classList.add('is-anim');
        this.goldBox.classList.remove('is-pulse');
        void this.goldBox.offsetWidth;
        this.goldBox.classList.add('is-pulse');
      }
    }

    if (this.settings.showCompass) this.updateCompass(d);
    if (this.settings.showMinimap && d.pos) this.mini.update(performance.now(), d.pos.x, d.pos.z, d.heading, d.pos.yaw, d.isInterior);
    this.updateQuest(d.tracked);

    if (this.settings.showFps && typeof d.fps === 'number') {
      const f = Math.round(d.fps);
      const cap = d.fpsCap ?? 0;
      if (this.changed('fps', f * 1000 + cap)) {
        // mit Obergrenze: „30 / 30 FPS“ – zeigt, dass 30 gewollt sind (Begrenzung) und nicht zu wenig Leistung
        this.fps.textContent = cap > 0 ? `${f} / ${cap} FPS` : `${f} FPS`;
        this.fps.style.display = '';
        this.fps.classList.toggle('is-bad', f < (cap > 0 && cap <= 30 ? 26 : 30));
      }
    }
  }

  /** Held: Stufe, EP, Schutz, Schleichen, Wirkungen, Gefahr, Fähigkeitenleiste */
  private updateHero(d: HudData): void {
    const level = Number.isFinite(d.level) ? d.level : 1;
    if (this.changed('level', level)) this.lvlNum.textContent = String(level);
    // Name und Klasse („Alrik · Kämpfer“): wer man ist, nicht nur was
    const idText = `${d.heroName ?? ''}|${d.className ?? ''}`;
    if (this.changed('class', idText)) {
      this.classEl.replaceChildren();
      // lange Namen: Name und Klasse untereinander und der Name in kleinerer Schrift – statt „MAXIMILIANE VON H…“
      // ohne Klasse (Namen dürfen 24 Zeichen lang sein)
      const both = (d.heroName?.length ?? 0) + (d.className?.length ?? 0);
      const two = !!d.heroName && !!d.className && both > 17;
      this.classEl.classList.toggle('is-two', two);
      this.classEl.classList.toggle('is-long', (d.heroName?.length ?? 0) > 15);
      if (d.heroName) this.classEl.appendChild(h('span', { class: 'hud-id__name', text: d.heroName, title: d.heroName }));
      if (d.className) this.classEl.appendChild(h('span', { class: 'hud-id__cls', text: d.heroName && !two ? ` · ${d.className}` : d.className }));
    }
    const xp = Number.isFinite(d.xp) ? d.xp : 0;
    const prev = Number.isFinite(d.xpPrev) ? d.xpPrev : 0;
    const next = d.xpNext ?? null;
    const xpKey = `${xp}|${prev}|${next}`;
    if (this.changed('xp', xpKey)) {
      const pct = next === null ? 100 : Math.max(0, Math.min(100, ((xp - prev) / Math.max(1, next - prev)) * 100));
      this.xpFill.style.width = `${pct.toFixed(1)}%`;
      this.xpBox.classList.toggle('is-max', next === null);
      this.xpTip = next === null ? `${fmtNum(xp)} EP – höchste Stufe erreicht` : `${fmtNum(xp)} / ${fmtNum(next)} EP – noch ${fmtNum(Math.max(0, next - xp))} bis Stufe ${level + 1}`;
      this.xpText.textContent = next === null ? `${fmtNum(xp)} EP · höchste Stufe` : `${fmtNum(xp)} / ${fmtNum(next)} EP`;
    }
    const prot = Number.isFinite(d.protection) ? Math.max(0, Math.round(d.protection)) : 0;
    if (this.changed('prot', prot)) {
      this.protection = prot;
      this.protNum.textContent = String(prot);
      this.protBox.classList.toggle('is-none', prot <= 0);
    }
    if (this.changed('sneak', !!d.sneaking)) this.chipSneak.style.display = d.sneaking ? '' : 'none';
    this.el.classList.toggle('is-sneaking', !!d.sneaking);
    const ready = !!d.levelUpReady;
    if (this.changed('lvlup', ready)) {
      this.levelChip.style.display = ready ? '' : 'none';
      this.lvlBox.classList.toggle('is-ready', ready);
    }
    this.levelChip.classList.toggle('is-blocked', ready && !!d.noticed);
    this.updateEffects(d.effects);
    this.updateDanger(d);
    this.abilities.update(d.abilities, d.abilityPreview);
    this.el.classList.toggle('has-abilities', !!d.abilities?.length);
  }

  private updateEffects(list: HudData['effects'] | undefined): void {
    const fx = Array.isArray(list) ? list : [];
    const seen = new Set<string>();
    for (const e of fx) {
      seen.add(e.id);
      let v = this.fxEls.get(e.id);
      if (!v) {
        const text = h('span', { class: 'hud-fx__time' });
        const el = h('span', { class: 'hud-chip hud-chip--fx' }, h('span', { class: 'hud-fx__icon', html: glyph('magic', 12) }), h('span', { class: 'hud-fx__label', text: e.label }), text);
        setTip(el, `${e.label}: wirkt noch eine Weile`);
        this.fxChips.appendChild(el);
        v = { el, text };
        this.fxEls.set(e.id, v);
      }
      const secs = Math.max(0, Math.ceil(e.remaining));
      const t = secs >= 60 ? `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}` : `${secs} s`;
      if (v.text.textContent !== t) {
        v.text.textContent = t;
        setTip(v.el, `${e.label}: wirkt noch ${secs >= 60 ? `${Math.floor(secs / 60)} min ${secs % 60} s` : `${secs} s`}`);
      }
      v.el.classList.toggle('is-ending', secs <= 3);
    }
    for (const [id, v] of this.fxEls) {
      if (seen.has(id)) continue;
      v.el.remove();
      this.fxEls.delete(id);
    }
  }

  private updateDanger(d: HudData): void {
    const noticed = !!d.noticed;
    if (this.changed('noticed', noticed)) {
      if (noticed) {
        this.alertEl.classList.remove('is-visible');
        void this.alertEl.offsetWidth;
      }
      this.alertEl.classList.toggle('is-visible', noticed);
      this.el.classList.toggle('has-alert', noticed);
    }
    const danger = Math.max(0, Math.min(1, Number.isFinite(d.danger) ? d.danger : 0));
    const dk = Math.round(danger * 40) / 40;
    if (this.changed('danger', dk)) {
      // dezent: der Rand bleibt halbtransparent, die Bildmitte frei
      this.dangerEl.style.opacity = (dk * 0.62).toFixed(3);
      this.dangerEl.classList.toggle('is-pulse', dk >= 0.55);
    }
  }

  private updateCompass(d: HudData): void {
    const half = this.compassHalfWidth;
    const fov = Math.PI / 2; // ±90°
    const heading = Math.round(d.heading * 200) / 200;
    if (this.changed('heading', heading)) {
      for (const t of this.ticks) {
        const rel = wrap(t.yaw - d.heading);
        const visible = Math.abs(rel) < fov;
        if (!visible) {
          if (t.op !== '0') {
            t.op = '0';
            t.el.style.opacity = '0';
          }
          continue;
        }
        const x = (-rel / fov) * half;
        // nur geänderte Werte schreiben (jede Stilzuweisung kostet Parsen und Stilneuberechnung)
        const tf = `translateX(${x.toFixed(1)}px)`;
        if (tf !== t.tf) {
          t.tf = tf;
          t.el.style.transform = tf;
        }
        const op = Math.max(0, 1 - Math.pow(Math.abs(rel) / fov, 3)).toFixed(2);
        if (op !== t.op) {
          t.op = op;
          t.el.style.opacity = op;
        }
      }
    }
    // Marken (Pool)
    const list = d.compass ?? [];
    while (this.markers.length < list.length) {
      const m = h('div', { class: 'compass__marker' }, h('span', { class: 'compass__marker-icon' }), h('span', { class: 'compass__marker-label' }));
      this.compassStrip.appendChild(m);
      this.markers.push(m);
      this.markerTf.push('');
    }
    let ahead = '';
    let aheadRel = 0.22;
    let aheadQuest = false;
    for (let i = 0; i < this.markers.length; i++) {
      const m = this.markers[i];
      const c = list[i];
      if (!c) {
        if (m.style.display !== 'none') m.style.display = 'none';
        continue;
      }
      const rel = wrap(c.yaw - d.heading);
      // Beschriftung: Auftragsziel hat Vorrang, mit Entfernung („Berthold im Goldenen Krug · 85 m“)
      const isQuest = c.kind === 'quest';
      if ((Math.abs(rel) < aheadRel && !(aheadQuest && !isQuest)) || (isQuest && Math.abs(rel) < 0.22 && !aheadQuest)) {
        aheadRel = Math.abs(rel);
        aheadQuest = isQuest;
        ahead = c.dist !== undefined && c.dist >= 8 ? `${c.label} · ${Math.round(c.dist / 5) * 5} m` : c.label;
      }
      const clamped = Math.max(-fov, Math.min(fov, rel));
      const x = (-clamped / fov) * half;
      if (m.style.display === 'none') m.style.display = '';
      const tf = `translateX(${x.toFixed(1)}px)`;
      if (tf !== this.markerTf[i]) {
        this.markerTf[i] = tf;
        m.style.transform = tf;
      }
      const kind = `compass__marker compass__marker--${c.kind}${Math.abs(rel) > fov ? ' is-edge' : ''}${Math.abs(rel) < 0.2 ? ' is-ahead' : ''}`;
      if (m.className !== kind) m.className = kind;
      const icon = m.firstElementChild as HTMLElement;
      const ik = `${c.kind}`;
      if (icon.dataset.k !== ik) {
        icon.dataset.k = ik;
        icon.innerHTML = glyph(c.kind === 'quest' ? 'star' : c.kind === 'npc' ? 'person' : 'pin', 14);
      }
      const label = m.lastElementChild as HTMLElement;
      if (label.textContent !== c.label) label.textContent = c.label;
    }
    if (this.compassCaption.textContent !== ahead) this.compassCaption.textContent = ahead;
  }

  private updateQuest(t: HudData['tracked']): void {
    const key = t ? JSON.stringify(t) : '';
    if (!this.changed('quest', key)) return;
    if (!t) {
      this.questBox.style.display = 'none';
      this.questBox.replaceChildren();
      return;
    }
    this.questBox.style.display = '';
    const prevDone = new Set(Array.from(this.questBox.querySelectorAll('li.is-done')).map((li) => li.textContent));
    const ul = h('ul', { class: 'hud-quest__list' });
    for (const o of t.objectives) {
      const li = h('li', { class: o.done ? 'is-done' : '' }, h('span', { class: 'hud-quest__mark', html: o.done ? glyph('check', 12) : '' }), h('span', { class: 'hud-quest__text', text: o.text }), o.progress ? h('span', { class: 'hud-quest__prog', text: o.progress }) : null);
      if (o.done && !prevDone.has(li.textContent) && this.questBox.childElementCount) li.classList.add('is-new');
      ul.appendChild(li);
    }
    this.questBox.replaceChildren(h('div', { class: 'hud-quest__label', html: `${glyph('scroll', 12)}<span>Verfolgter Auftrag</span>` }), h('div', { class: 'hud-quest__title', text: t.title }), ul);
  }

  // ───────────── Interaktionshinweis ─────────────

  setPrompt(p: PromptInfo | null): void {
    const key = p ? `${p.key}|${p.text}|${p.enabled}|${p.hint ?? ''}|${p.sub ?? ''}` : '';
    if (key === this.promptKey) return;
    this.promptKey = key;
    if (!p) {
      this.prompt.classList.remove('is-visible');
      return;
    }
    this.prompt.className = `hud-prompt is-visible${p.enabled ? '' : ' is-disabled'}`;
    this.prompt.innerHTML = `<kbd class="ui-key ui-key--big">${esc(p.key)}</kbd><div class="hud-prompt__text"><div class="hud-prompt__main">${esc(p.text)}</div>${p.sub ? `<div class="hud-prompt__sub">${esc(p.sub)}</div>` : ''}${!p.enabled && p.hint ? `<div class="hud-prompt__hint">${glyph('warn', 12)}<span>${esc(p.hint)}</span></div>` : ''}</div>`;
  }

  // ───────────── Quest-Einblendung ─────────────

  questEvent(e: QuestEvent): void {
    this.centerQueue.push({ kind: 'toast', e });
    // höchstens 6 Karten wartend (älteste zuerst verwerfen), Banner zählen nicht
    let cards = this.centerQueue.filter((x) => x.kind === 'toast').length;
    while (cards > 6) {
      const i = this.centerQueue.findIndex((x) => x.kind === 'toast');
      this.centerQueue.splice(i, 1);
      cards--;
    }
    if (!this.toastBusy) this.nextToast();
  }

  /** Wartezeit, nach der ein Ortsbanner verfällt (ms) */
  static readonly BANNER_STALE_MS = 7000;

  /** Einblendungen anhalten (Gespräch/Fenster) bzw. fortsetzen; eine laufende Auftragskarte kommt danach erneut */
  setHold(on: boolean): void {
    if (on === this.held) return;
    this.held = on;
    if (on) {
      if (this.toastBusy && this.current) {
        window.clearTimeout(this.toastTimer);
        window.clearTimeout(this.bannerTimer);
        this.toast.classList.remove('is-visible');
        this.bannerEl.className = 'hud-banner';
        // Ortsbanner ist dann Vergangenheit; Auftragskarten nicht verlieren
        if (this.current.kind === 'toast') this.centerQueue.unshift(this.current);
        this.current = null;
        this.toastBusy = false;
      }
    } else if (!this.toastBusy) this.nextToast();
  }

  private nextToast(): void {
    if (this.held) {
      this.toastBusy = false;
      this.current = null;
      return;
    }
    let item = this.centerQueue.shift();
    while (item && item.kind === 'banner' && performance.now() - item.at > Hud.BANNER_STALE_MS) item = this.centerQueue.shift();
    if (!item) {
      this.toastBusy = false;
      this.current = null;
      return;
    }
    this.toastBusy = true;
    this.current = item;
    if (item.kind === 'banner') {
      this.showBanner(item.title, item.sub);
      return;
    }
    const e = item.e;
    this.onToast(e);
    const head: Record<QuestEvent['type'], string> = {
      started: 'Neuer Auftrag',
      updated: 'Auftrag aktualisiert',
      completed: 'Auftrag abgeschlossen',
      failed: 'Auftrag gescheitert',
    };
    const icon: Record<QuestEvent['type'], string> = { started: 'scroll', updated: 'quill', completed: 'check', failed: 'cross' };
    let reward = '';
    if (e.type === 'completed' && e.reward) {
      const parts: string[] = [];
      if (e.reward.gold && e.reward.gold > 0) parts.push(`<span class="hud-toast__gold">${goldCoinSvg(16)}<b>+${fmtNum(e.reward.gold)}</b> Gold</span>`);
      if (e.reward.xp && e.reward.xp > 0) parts.push(`<span class="hud-toast__xp">${glyph('xp', 15)}<b>+${fmtNum(e.reward.xp)}</b> EP</span>`);
      for (const it of e.reward.items ?? []) parts.push(`<span class="hud-toast__item">${it.qty > 1 ? `${it.qty}× ` : ''}${esc(ITEM_MAP[it.id]?.name ?? it.id)}</span>`);
      if (parts.length) reward = `<div class="hud-toast__reward"><span class="hud-toast__rlabel">Belohnung</span>${parts.join('')}</div>`;
    }
    // ganze Sätze statt eines Schnitts mitten im Wort; die Anzeigedauer richtet sich nach der Länge
    const text = wholeSentences(e.text, 250);
    this.toast.className = `hud-toast hud-toast--${e.type}`;
    this.toast.innerHTML = `<div class="hud-toast__icon">${glyph(icon[e.type], 22)}</div><div class="hud-toast__body"><div class="hud-toast__head">${head[e.type]}</div><div class="hud-toast__title">${esc(e.title)}</div><div class="hud-toast__text">${esc(text)}</div>${reward}</div>`;
    void this.toast.offsetWidth;
    this.toast.classList.add('is-visible');
    const dur = Math.max(e.type === 'updated' ? 5200 : 6500, readingTime(`${e.title} ${text}`));
    window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => {
      this.toast.classList.remove('is-visible');
      this.toastTimer = window.setTimeout(() => this.nextToast(), 500);
    }, dur);
  }

  // ───────────── Banner ─────────────

  banner(title: string, sub?: string): void {
    // gleiches Banner schon wartend → nicht doppelt
    if (this.centerQueue.some((x) => x.kind === 'banner' && x.title === title)) return;
    this.centerQueue.push({ kind: 'banner', title, sub, at: performance.now() });
    if (!this.toastBusy) this.nextToast();
  }

  private showBanner(title: string, sub?: string): void {
    window.clearTimeout(this.bannerTimer);
    this.bannerEl.className = 'hud-banner';
    this.bannerEl.innerHTML = `<div class="hud-banner__orn"></div><div class="hud-banner__title">${esc(title)}</div>${sub ? `<div class="hud-banner__sub">${esc(sub)}</div>` : ''}<div class="hud-banner__orn hud-banner__orn--b"></div>`;
    void this.bannerEl.offsetWidth;
    this.bannerEl.classList.add('is-visible');
    this.bannerTimer = window.setTimeout(() => {
      this.bannerEl.classList.remove('is-visible');
      this.bannerEl.classList.add('is-out');
      // Ausblenden dauert 1,3 s; danach die nächste Einblendung
      this.bannerTimer = window.setTimeout(() => this.nextToast(), 900);
    }, 3800);
  }
}

// ───────────────────────────── Benachrichtigungen ─────────────────────────────

const NOTE_ICON: Record<NotifyKind, string> = {
  info: 'info',
  success: 'check',
  warning: 'warn',
  error: 'cross',
  item: 'bag',
  gold: 'coin',
  quest: 'scroll',
  discover: 'compass',
  save: 'save',
  hint: 'help',
};

export class Notifier {
  readonly el: HTMLDivElement;
  constructor(host: HTMLElement) {
    this.el = h('div', { class: 'ui-notes', 'aria-live': 'polite' });
    host.appendChild(this.el);
  }

  notify(text: string, kind: NotifyKind = 'info'): void {
    const k: NotifyKind = NOTE_ICON[kind] ? kind : 'info';
    const last = this.el.lastElementChild as HTMLElement | null;
    if (last && !last.classList.contains('is-out') && last.dataset.text === text && last.dataset.kind === k) {
      const n = Number(last.dataset.count ?? '1') + 1;
      last.dataset.count = String(n);
      const badge = last.querySelector('.ui-note__count') as HTMLElement;
      badge.textContent = `×${n}`;
      badge.style.display = '';
      this.schedule(last, k);
      return;
    }
    const icon = k === 'gold' ? goldCoinSvg(18) : glyph(NOTE_ICON[k], 16);
    const note = h('div', { class: `ui-note ui-note--${k}`, role: k === 'error' ? 'alert' : 'status' });
    note.dataset.text = text;
    note.dataset.kind = k;
    note.innerHTML = `<span class="ui-note__icon">${icon}</span><span class="ui-note__text"></span><span class="ui-note__count" style="display:none"></span>`;
    (note.querySelector('.ui-note__text') as HTMLElement).textContent = text;
    this.el.appendChild(note);
    // wenige, dafür lesbare Meldungen: ältere weichen (im Spiel 4, in Menüs 6)
    const max = this.el.closest('.ui-mode-game') ? 4 : 6;
    while (this.el.childElementCount > max) this.el.firstElementChild?.remove();
    requestAnimationFrame(() => note.classList.add('is-in'));
    this.schedule(note, k);
  }

  private schedule(note: HTMLElement, k: NotifyKind): void {
    const prev = Number(note.dataset.timer ?? '0');
    if (prev) window.clearTimeout(prev);
    // Tipps bleiben länger stehen (man liest sie nebenbei)
    const ms = k === 'hint' ? 10000 : k === 'error' || k === 'warning' ? 6500 : k === 'quest' || k === 'discover' ? 5500 : 4500;
    const t = window.setTimeout(() => {
      note.classList.add('is-out');
      window.setTimeout(() => note.remove(), 600);
    }, ms);
    note.dataset.timer = String(t);
  }

  clear(): void {
    this.el.replaceChildren();
  }
}
