/**
 * Anzeige im Spiel (HUD): Leben unten links, Fähigkeiten unten in der Mitte, Umgebungskarte und Ziel oben rechts.
 * Alles Weitere zeigt sich nur, wenn es gerade zählt: Ausdauer, solange sie nicht voll ist, Gold, wenn sich der Betrag
 * ändert, Zustände und Wirkungen, solange sie anhalten, Hinweise zur Taste vor einem Ziel. Stufe, Erfahrung, Schutz,
 * Uhrzeit und Ort stehen in den Fenstern (Inventar, Held, Tagebuch, Karte).
 * updateHud() wird ~10×/s aufgerufen und ändert nur Knoten, deren Wert sich geändert hat.
 */
import { Minimap } from './minimap';
import { ITEM_MAP } from '../data/items';
import type { QuestEvent } from '../systems/quests';
import { AbilityBar } from './abilityBar';
import type { HudData, NotifyKind, PromptInfo, Settings } from './api';
import { esc, fmtNum, glyph, h, setTip } from './dom';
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

/** Schmaler Balken mit Zahl */
class Bar {
  readonly el: HTMLDivElement;
  private readonly fill: HTMLDivElement;
  private readonly ghost: HTMLDivElement;
  private readonly num: HTMLSpanElement;
  private last = '';
  private lastPct = -1;
  constructor(cls: string, label: string) {
    this.fill = h('div', { class: 'bar__fill' });
    this.ghost = h('div', { class: 'bar__ghost' });
    this.num = h('span', { class: 'bar__num' });
    this.el = h('div', { class: `bar ${cls}`, tip: label }, h('div', { class: 'bar__track' }, this.ghost, this.fill), this.num);
  }
  set(v: number, max: number): void {
    const pct = Math.max(0, Math.min(100, (v / Math.max(1, max)) * 100));
    const pr = Math.round(pct * 10) / 10;
    if (pr !== this.lastPct) {
      this.fill.style.width = `${pr}%`;
      this.ghost.style.width = `${pr}%`;
      this.el.classList.toggle('is-low', pct < 25);
      this.el.classList.toggle('is-full', pr >= 100);
      this.lastPct = pr;
    }
    const t = String(Math.max(0, Math.round(v)));
    if (t !== this.last) {
      this.num.textContent = t;
      this.last = t;
    }
  }
}

/** Ziel ohne den Hinweis in Klammern am Ende; der ganze Satz steht im Tagebuch */
export function shortGoal(text: string): string {
  return text.replace(/\s*\([^()]*\)$/, '');
}

export class Hud {
  readonly el: HTMLDivElement;
  /** Übersichtskarte oben rechts */
  readonly mini = new Minimap();
  private readonly hp = new Bar('bar--hp', 'Leben – Berührungen von Kreaturen und Fallen kosten Leben. Essen, Tränke, Heilung und Schlaf stellen es wieder her.');
  private readonly st = new Bar('bar--st', 'Ausdauer – Rennen und Springen kosten Ausdauer, im Stehen und Gehen erholt sie sich.');
  private readonly stCurse: HTMLElement;
  private readonly stOver: HTMLElement;
  private readonly stExh: HTMLElement;
  private readonly stSneak: HTMLElement;
  private readonly states: HTMLElement;
  private readonly fxEls = new Map<string, { el: HTMLElement; text: HTMLElement }>();
  private readonly levelBtn: HTMLButtonElement;
  private readonly abilities = new AbilityBar();
  private readonly alertEl: HTMLDivElement;
  private readonly dangerEl: HTMLDivElement;
  private readonly goldNum: HTMLSpanElement;
  private readonly goldBox: HTMLDivElement;
  private readonly goldDelta: HTMLSpanElement;
  private goldTimer = 0;
  private readonly compass: HTMLDivElement;
  private readonly compassStrip: HTMLDivElement;
  private readonly compassCaption: HTMLDivElement;
  /** Kompassstriche mit zuletzt geschriebenen Stilwerten (nur Änderungen schreiben) */
  private readonly ticks: { el: HTMLElement; yaw: number; tf: string; op: string }[] = [];
  private readonly markers: HTMLElement[] = [];
  private readonly markerTf: string[] = [];
  private readonly questBox: HTMLDivElement;
  private readonly questTitle = h('span');
  private readonly questDist = h('span', { class: 'hud-quest__dist' });
  private readonly questList = h('ul', { class: 'hud-quest__list' });
  private readonly prompt: HTMLDivElement;
  private readonly toast: HTMLDivElement;
  private readonly bannerEl: HTMLDivElement;
  private readonly fps: HTMLDivElement;
  private readonly cache: Record<string, unknown> = {};
  /**
   * Eine Mitte-Einblendung zur Zeit (gängige Praxis: Ereignis-Warteschlange statt übereinanderliegender Einblendungen):
   * Auftragskarten und Ortsbanner teilen sich eine Warteschlange in Ankunftsreihenfolge. Ein Ortsbanner, das zu lange
   * gewartet hat, entfällt (der Ort ist dann längst Vergangenheit). Der „Bemerkt!“-Hinweis hat eine eigene Zeile darüber,
   * Meldungen stehen unten links über der Lebensanzeige.
   */
  private centerQueue: CenterItem[] = [];
  /** gerade gezeigte Mitte-Einblendung */
  private current: CenterItem | null = null;
  /** Gespräch oder Fenster offen: Einblendungen warten (sie lägen sonst über der sprechenden Figur bzw. dem Fenster) */
  private held = false;
  private toastTimer = 0;
  private toastBusy = false;
  private bannerTimer = 0;
  private settings: Pick<Settings, 'showCompass' | 'showFps' | 'showMinimap'> = { showCompass: false, showFps: false, showMinimap: true };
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
    const state = (cls: string, text: string, tip: string) => h('span', { class: `hud-state ${cls}`, text, tip });
    this.stSneak = state('', 'Schleichen', sneakTip());
    this.stCurse = state('hud-state--bad', 'Verflucht', CURSE_TIP);
    this.stOver = state('hud-state--bad', 'Überladen', OVERLOAD_TIP);
    this.stExh = state('hud-state--bad', 'Erschöpft', EXHAUST_TIP);
    for (const c of [this.stSneak, this.stCurse, this.stOver, this.stExh]) c.style.display = 'none';
    this.states = h('div', { class: 'hud-states' }, this.stSneak, this.stCurse, this.stOver, this.stExh);
    this.levelBtn = h('button', { class: 'hud-levelup', type: 'button' }, h('span', { text: 'Stufenaufstieg bereit' }), h('kbd', { class: 'ui-key', text: 'L' }));
    this.levelBtn.addEventListener('click', () => this.onLevelUp());
    this.levelBtn.style.display = 'none';
    const vitals = h('div', { class: 'hud-vitals' }, this.levelBtn, this.states, this.hp.el, this.st.el);
    // Meldungen stehen über der Lebensanzeige – deren Höhe wechselt (Zustände, Stufenaufstieg)
    const vro = new ResizeObserver(() => {
      if (vitals.offsetHeight > 0) host.style.setProperty('--vitals-h', `${vitals.offsetHeight}px`);
    });
    vro.observe(vitals);

    this.goldNum = h('span', { class: 'hud-gold__num', text: '0' });
    this.goldDelta = h('span', { class: 'hud-gold__delta' });
    this.goldBox = h('div', { class: 'hud-gold', role: 'status' }, this.goldDelta, h('span', { html: goldCoinSvg(20) }), this.goldNum);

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
    this.alertEl = h('div', { class: 'hud-alert', role: 'status', tip: NOTICED_TIP, text: 'Du wurdest bemerkt!' });

    this.abilities.onUse = (id) => this.onUseAbility(id);

    this.questBox = h('div', { class: 'hud-quest' }, h('div', { class: 'hud-quest__title' }, this.questTitle, this.questDist), this.questList);
    this.questBox.style.display = 'none';
    this.prompt = h('div', { class: 'hud-prompt' });
    this.toast = h('div', { class: 'hud-toast' });
    this.bannerEl = h('div', { class: 'hud-banner' });
    this.fps = h('div', { class: 'hud-fps' });
    this.fps.style.display = 'none';
    const side = h('div', { class: 'hud-side' }, this.mini.el, this.questBox, this.goldBox);
    this.renderKeys();
    this.el = h('div', { class: 'hud' }, this.dangerEl, vitals, this.compass, this.alertEl, side, this.toast, this.bannerEl, this.prompt, this.abilities.el, this.fps);
    this.el.style.display = 'none';
    host.appendChild(this.el);
  }

  show(): void {
    this.el.style.display = '';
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
    window.clearTimeout(this.goldTimer);
    this.goldBox.classList.remove('is-visible');
    this.alertEl.classList.remove('is-visible');
    this.dangerEl.style.opacity = '0';
    this.last = null;
    for (const k of Object.keys(this.cache)) delete this.cache[k];
  }

  private keyVer = -1;

  /** Tastenbeschriftungen mit der gültigen Belegung (systems/keymap.ts) */
  private renderKeys(): void {
    this.keyVer = keymapVersion();
    this.mini.label();
    (this.levelBtn.lastElementChild as HTMLElement).textContent = keyOf('levelup');
    setTip(this.levelBtn, `Du hast genug Erfahrung gesammelt. Drücke ${keyOf('levelup')}, um aufzusteigen – sobald dich keine Kreatur mehr verfolgt.`);
    setTip(this.stSneak, sneakTip());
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
    const show = (key: string, el: HTMLElement, on: boolean) => {
      if (this.changed(key, on)) el.style.display = on ? '' : 'none';
    };
    show('curse', this.stCurse, !!d.cursed);
    show('over', this.stOver, !!d.overloaded);
    show('exh', this.stExh, !!d.exhausted);
    show('sneak', this.stSneak, !!d.sneaking);
    show('lvlup', this.levelBtn, !!d.levelUpReady);
    this.levelBtn.classList.toggle('is-blocked', !!d.levelUpReady && !!d.noticed);
    this.updateEffects(d.effects);
    this.updateDanger(d);
    this.abilities.update(d.abilities);
    this.updateGold(d.gold);

    if (this.settings.showCompass) this.updateCompass(d);
    if (this.settings.showMinimap && d.pos) this.mini.update(performance.now(), d.pos.x, d.pos.z, d.heading, d.pos.yaw, d.isInterior);
    this.updateQuest(d);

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

  /** Gold: erscheint nur, wenn sich der Betrag ändert, und verschwindet nach kurzer Zeit wieder */
  private updateGold(gold: number): void {
    const prev = this.cache.gold as number | undefined;
    if (!this.changed('gold', gold)) return;
    this.goldNum.textContent = fmtNum(gold);
    if (prev === undefined) return;
    const diff = gold - prev;
    this.goldDelta.textContent = `${diff > 0 ? '+' : '−'}${fmtNum(Math.abs(diff))}`;
    this.goldBox.classList.add('is-visible');
    window.clearTimeout(this.goldTimer);
    this.goldTimer = window.setTimeout(() => this.goldBox.classList.remove('is-visible'), 4500);
  }

  private updateEffects(list: HudData['effects'] | undefined): void {
    const fx = Array.isArray(list) ? list : [];
    const seen = new Set<string>();
    for (const e of fx) {
      seen.add(e.id);
      let v = this.fxEls.get(e.id);
      if (!v) {
        const text = h('span', { class: 'hud-state__time' });
        const el = h('span', { class: 'hud-state' }, `${e.label} `, text);
        this.states.appendChild(el);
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
      // Beschriftung: Auftragsziel hat Vorrang, mit Entfernung („Berthold im Goldenen Krug, 85 m“)
      const isQuest = c.kind === 'quest';
      if ((Math.abs(rel) < aheadRel && !(aheadQuest && !isQuest)) || (isQuest && Math.abs(rel) < 0.22 && !aheadQuest)) {
        aheadRel = Math.abs(rel);
        aheadQuest = isQuest;
        ahead = c.dist !== undefined && c.dist >= 8 ? `${c.label}, ${Math.round(c.dist / 5) * 5} m` : c.label;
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
        icon.innerHTML = glyph(c.kind === 'quest' ? 'diamond' : c.kind === 'npc' ? 'person' : 'pin', 14);
      }
      const label = m.lastElementChild as HTMLElement;
      if (label.textContent !== c.label) label.textContent = c.label;
    }
    if (this.compassCaption.textContent !== ahead) this.compassCaption.textContent = ahead;
  }

  /** Verfolgter Auftrag: Titel mit Entfernung zum Ziel, darunter die Ziele */
  private updateQuest(d: HudData): void {
    const t = d.tracked;
    const mark = t ? (d.compass ?? []).find((c) => c.kind === 'quest' && c.dist !== undefined) : undefined;
    const dist = mark?.dist !== undefined && mark.dist >= 8 ? `${Math.round(mark.dist / 5) * 5} m` : '';
    if (this.changed('questdist', dist)) this.questDist.textContent = dist ? ` ${dist}` : '';
    const key = t ? JSON.stringify(t) : '';
    if (!this.changed('quest', key)) return;
    this.questBox.style.display = t ? '' : 'none';
    if (!t) return;
    this.questTitle.textContent = t.title;
    const open = t.objectives.filter((o) => !o.done);
    this.questList.replaceChildren(
      // erledigte Ziele stehen nur da, solange nichts Offenes übrig ist
      ...(open.length ? open : t.objectives).map((o) => h('li', { class: o.done ? 'is-done' : '' }, h('span', { text: shortGoal(o.text) }), o.progress ? h('span', { class: 'hud-quest__prog', text: o.progress }) : null)),
    );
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
    this.prompt.innerHTML = `<kbd class="ui-key">${esc(p.key)}</kbd><div><div class="hud-prompt__main">${esc(p.text)}</div>${!p.enabled && p.hint ? `<div class="hud-prompt__hint">${esc(p.hint)}</div>` : p.sub ? `<div class="hud-prompt__sub">${esc(p.sub)}</div>` : ''}</div>`;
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
    let reward = '';
    if (e.type === 'completed' && e.reward) {
      const parts: string[] = [];
      if (e.reward.gold && e.reward.gold > 0) parts.push(`<span>${goldCoinSvg(18)}${fmtNum(e.reward.gold)} Gold</span>`);
      if (e.reward.xp && e.reward.xp > 0) parts.push(`<span>${fmtNum(e.reward.xp)} EP</span>`);
      for (const it of e.reward.items ?? []) parts.push(`<span>${it.qty > 1 ? `${it.qty}× ` : ''}${esc(ITEM_MAP[it.id]?.name ?? it.id)}</span>`);
      if (parts.length) reward = `<div class="hud-toast__reward">${parts.join('')}</div>`;
    }
    this.toast.className = `hud-toast hud-toast--${e.type}`;
    this.toast.innerHTML = `<div class="hud-toast__head">${head[e.type]}</div><div class="hud-toast__title">${esc(e.title)}</div>${reward}`;
    void this.toast.offsetWidth;
    this.toast.classList.add('is-visible');
    const dur = reward ? 5600 : 3800;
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
    this.bannerEl.innerHTML = `<div class="hud-banner__title">${esc(title)}</div>${sub ? `<div class="hud-banner__sub">${esc(sub)}</div>` : ''}`;
    void this.bannerEl.offsetWidth;
    this.bannerEl.classList.add('is-visible');
    this.bannerTimer = window.setTimeout(() => {
      this.bannerEl.classList.remove('is-visible');
      // erst ausblenden, dann die nächste Einblendung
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
    const icon = k === 'gold' ? goldCoinSvg(18) : glyph(NOTE_ICON[k], 17);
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
