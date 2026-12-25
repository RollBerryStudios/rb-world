/**
 * Gesprächsfenster, filmisch inszeniert: dezente Kinobalken, großes Namensschild (Titel, Volk, Stimmungsfarbe),
 * Text Zeichen für Zeichen (Tempo aus den Einstellungen, Pausen an Satzzeichen; Klick/Leertaste vervollständigt),
 * nummerierte Antworten mit farbigen Etiketten (Talent, Wert, Klasse, Volk, Hintergrund – erfüllt leuchtend,
 * sonst ausgegraut mit Grund), Symbolen (Handel, Auftrag, Abschied …), abgedunkelten bereits erkundeten Antworten
 * und aufklappbarem Gesprächsverlauf. Die gewählte Antwort „spricht“ die Spielfigur kurz (Gegenschuss), bevor
 * das Gegenüber antwortet.
 *
 * Die Phasen (open/speak/listen/reply/close) gehen an die Gesprächsregie (src/engine/dialogCamera.ts →
 * DialogDirector.onPhase) über setDialogPhaseListener().
 */
import type { DialogOptionIcon, DialogPhase } from '../engine/dialogCamera';
import { MOOD_STYLE, inferMood, isMood, type Mood } from '../engine/character/mood';
import type { DialogViewUI, Settings } from './api';
import type { Layer, LayerKind, UICtx } from './ctx';
import { esc, glyph, h } from './dom';

// ───────────────────────────── Zusatzfelder (optional) ─────────────────────────────

export type { DialogOptionIcon };

/** Antwort mit optionalen Zusatzangaben (vom Spiel über dialogOptionHints() gefüllt) */
export type DialogOptionCine = DialogViewUI['options'][number] & {
  /** Symbol (fehlt es, wird es aus dem Text geschätzt: Abschied, Handel) */
  icon?: DialogOptionIcon;
  /** Bereits erkundet → abgedunkelt */
  seen?: boolean;
};

/** DialogViewUI mit optionalen Zusatzfeldern für die filmische Darstellung */
export interface DialogViewCine extends DialogViewUI {
  options: DialogOptionCine[];
  /** Name der Spielfigur (Gesprächsverlauf, Antwortzeile); Standard „Du“ */
  playerName?: string;
}

const ICON_GLYPH: Record<DialogOptionIcon, { glyph: string; label: string }> = {
  trade: { glyph: 'scales', label: 'Handel' },
  quest: { glyph: 'scroll', label: 'Auftrag' },
  quest_done: { glyph: 'star', label: 'Auftrag abschließen' },
  service: { glyph: 'heart', label: 'Dienst' },
  give: { glyph: 'hand', label: 'Übergeben' },
  farewell: { glyph: 'door', label: 'Gespräch beenden' },
};

/** Symbol aus dem Antworttext schätzen (nur Abschied und Handel sind sicher erkennbar) */
export function guessOptionIcon(text: string): DialogOptionIcon | undefined {
  const t = text.trim().toLowerCase();
  if (/^\(gespräch beenden\)/.test(t)) return 'farewell';
  if (/^(leb(e)? ?wohl|auf wiedersehen|bis (bald|später|dann|morgen)|ich (muss|geh|gehe|mach mich)|mach[’']?s gut|tschüss|gute nacht|wir sehen uns|genug für heute|danke,? das war[’']?s|schon gut,? ich)/.test(t)) return 'farewell';
  if (/(deine waren|eure waren|waren an|zeig mir,? was du|was hast du (im angebot|zu verkaufen|anzubieten)|handeln|ich möchte (etwas )?(kaufen|verkaufen)|sortiment)/.test(t)) return 'trade';
  return undefined;
}

// ───────────────────────────── Phasen an die Regie ─────────────────────────────

let phaseListener: ((p: DialogPhase) => void) | null = null;

/** Empfänger der Gesprächsphasen (DialogDirector.onPhase); null = keiner */
export function setDialogPhaseListener(fn: ((p: DialogPhase) => void) | null): void {
  phaseListener = fn;
}

function emit(p: DialogPhase): void {
  if (!phaseListener) return;
  try {
    phaseListener(p);
  } catch (err) {
    console.warn('Gesprächsregie', err);
  }
}

// ───────────────────────────── Schreibtempo ─────────────────────────────

/** Zeichen je Sekunde je Einstellung */
export const TEXT_CPS: Record<Settings['textSpeed'], number> = { slow: 24, normal: 42, fast: 80, instant: Infinity };

export interface TypeSchedule {
  /** Zeitpunkt (ms ab Beginn), zu dem Zeichen i erscheint */
  times: Float32Array;
  /** Gesamtdauer (ms) */
  total: number;
  /** Sprechpausen (Sekunden ab Beginn) an Satzzeichen – für die Lippenbewegung */
  pauses: [number, number][];
}

/** Pause nach einem Zeichen (ms bei normalem Tempo) */
function pauseAfter(text: string, i: number): number {
  const c = text[i];
  const next = text[i + 1];
  const endish = next === undefined || next === ' ' || next === '\n' || next === '“' || next === '"' || next === '«' || next === '»' || next === ')' || next === '*';
  if (c === '\n') return 220;
  if (c === '…') return 420;
  if ((c === '.' || c === '!' || c === '?') && endish) {
    // „z. B.“, „Nr.“ – kurze Abkürzungen ohne lange Pause
    if (c === '.' && /(?:^|\s)\p{L}{1,2}\.$/u.test(text.slice(Math.max(0, i - 3), i + 1))) return 60;
    return text[i - 1] === '.' ? 0 : 320;
  }
  if ((c === ',' || c === ';' || c === ':') && endish) return 140;
  if ((c === '–' || c === '—') && endish) return 170;
  return 0;
}

/**
 * Zeitplan des Textaufbaus: gleichmäßiges Tempo plus Pausen an Satzzeichen (bei schnellerem Tempo kürzer).
 * Für 'instant' (cps = ∞) erscheint alles sofort; die Pausen für die Lippen werden dann im Normaltempo geschätzt.
 */
export function typeSchedule(text: string, cps: number): TypeSchedule {
  const n = text.length;
  const times = new Float32Array(n);
  const instant = !Number.isFinite(cps);
  const rate = instant ? TEXT_CPS.normal : cps;
  const step = 1000 / rate;
  const pk = Math.sqrt(TEXT_CPS.normal / rate);
  const pauses: [number, number][] = [];
  let t = 0;
  for (let i = 0; i < n; i++) {
    times[i] = instant ? 0 : t;
    t += text[i] === ' ' ? step * 0.6 : step;
    const p = pauseAfter(text, i) * pk;
    if (p > 0) {
      if (p >= 120 && i < n - 1) pauses.push([t / 1000, (t + p * 0.85) / 1000]);
      t += p;
    }
  }
  return { times, total: instant ? 0 : t, pauses };
}

/** Geschätzte Sprechdauer (s) eines Textes im Normaltempo (Lippen, wenn der Text sofort erscheint) */
export function speechSeconds(text: string): number {
  return Math.min(14, typeSchedule(text, TEXT_CPS.normal).total / 1000);
}

// ───────────────────────────── Fenster ─────────────────────────────

interface HistoryEntry {
  who: string;
  text: string;
  mood: Mood | null;
  player: boolean;
}

const HISTORY_MAX = 14;

/**
 * Regieanweisungen stehen in den Gesprächstexten in runden Klammern. Je Zeichen wird vermerkt, ob es dazugehört –
 * so lässt sich jeder Ausschnitt (Schreibmaschinen-Effekt) getrennt nach Sprache und Handlung darstellen.
 */
export function stageFlags(text: string): Uint8Array {
  const f = new Uint8Array(text.length);
  let depth = 0;
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '(') depth++;
    f[i] = depth > 0 ? 1 : 0;
    if (text[i] === ')' && depth > 0) depth--;
  }
  return f;
}

/** Ausschnitt [a, b) als HTML: Regieanweisungen kursiv und gedämpft (`dlg__stage`), Sprache unverändert */
export function stageHtml(text: string, flags: Uint8Array, a: number, b: number): string {
  let out = '';
  let i = Math.max(0, a);
  const end = Math.min(text.length, b);
  while (i < end) {
    const st = flags[i];
    let j = i;
    while (j < end && flags[j] === st) j++;
    const seg = esc(text.slice(i, j));
    out += st ? `<i class="dlg__stage">${seg}</i>` : seg;
    i = j;
  }
  return out;
}

export class DialogLayer implements Layer {
  /** Prüfhilfe (dev/dialog.ts): Antwortzeile der Spielfigur nicht von selbst beenden */
  static holdReply = false;
  readonly kind: LayerKind = 'dialog';
  readonly id = 'dialog';
  readonly el: HTMLDivElement;
  private view: DialogViewCine;
  private mood: Mood = 'neutral';
  private readonly panel: HTMLDivElement;
  private readonly nameEl: HTMLDivElement;
  private readonly subEl: HTMLDivElement;
  private readonly moodEl: HTMLDivElement;
  private readonly textBox: HTMLDivElement;
  /** je Zeichen: 1 = Regieanweisung in Klammern (kursiv abgesetzt) */
  private stage: Uint8Array = new Uint8Array(0);
  private readonly textShown: HTMLSpanElement;
  private readonly textFresh: HTMLSpanElement;
  private readonly textRest: HTMLSpanElement;
  private readonly optsEl: HTMLOListElement;
  private readonly histEl: HTMLDivElement;
  private readonly histList: HTMLOListElement;
  private readonly histBtn: HTMLButtonElement;
  private typing = false;
  private fullText = '';
  private sched: TypeSchedule | null = null;
  private typeStart = 0;
  private shownCount = 0;
  private raf = 0;
  private highlight = -1;
  private choosing = false;
  private closed = false;
  private history: HistoryEntry[] = [];
  private histOpen = false;
  /** Antwortzeile der Spielfigur läuft; das nächste Bild wartet in `pending` */
  private replying = false;
  private replyTimer: ReturnType<typeof setTimeout> | null = null;
  private pending: DialogViewCine | null = null;
  private listenTimer: ReturnType<typeof setTimeout> | null = null;
  private listened = true;

  constructor(private readonly ctx: UICtx, view: DialogViewUI) {
    this.view = view as DialogViewCine;
    this.nameEl = h('div', { class: 'dlg__name' });
    this.subEl = h('div', { class: 'dlg__sub' });
    this.moodEl = h('div', { class: 'dlg__mood' });
    this.textShown = h('span', { class: 'dlg__shown' });
    this.textFresh = h('span', { class: 'dlg__fresh' });
    this.textRest = h('span', { class: 'dlg__rest', 'aria-hidden': 'true' });
    this.textBox = h('div', { class: 'dlg__text', 'aria-live': 'polite' }, this.textShown, this.textFresh, this.textRest);
    this.optsEl = h('ol', { class: 'dlg__options', role: 'menu' });
    this.histList = h('ol', { class: 'dlg__hist-list' });
    this.histEl = h('div', { class: 'dlg__hist', 'aria-hidden': 'true' }, h('div', { class: 'dlg__hist-head', text: 'Gesprächsverlauf' }), this.histList);
    this.histBtn = h('button', { class: 'dlg__histbtn', type: 'button', title: 'Gesprächsverlauf (V)', html: `${glyph('book', 15)}<span>Verlauf</span><kbd class="ui-key">V</kbd>` });
    this.histBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.toggleHistory();
    });
    const catcher = h('div', { class: 'dlg__catcher' });
    catcher.addEventListener('click', () => this.advance());
    this.textBox.addEventListener('click', () => this.advance());
    this.panel = h(
      'div',
      { class: 'dlg__panel' },
      h('div', { class: 'dlg__head' }, h('div', { class: 'dlg__nameplate' }, h('div', { class: 'dlg__namebox' }, this.nameEl, this.subEl), this.moodEl), this.histBtn),
      this.histEl,
      this.textBox,
      this.optsEl,
      h('div', {
        class: 'dlg__hint',
        html: `<span><kbd class="ui-key">1</kbd>–<kbd class="ui-key">9</kbd> Antwort</span><span><kbd class="ui-key">Leertaste</kbd> weiter</span><span><kbd class="ui-key">V</kbd> Verlauf</span><span><kbd class="ui-key">Esc</kbd> Gespräch beenden</span>`,
      }),
    );
    this.el = h('div', { class: 'dlg is-entering' }, h('div', { class: 'dlg__bar dlg__bar--top' }), catcher, h('div', { class: 'dlg__bar dlg__bar--bottom' }), this.panel);
    requestAnimationFrame(() => requestAnimationFrame(() => this.el.classList.remove('is-entering')));
    this.mood = this.moodOf(this.view);
    emit({ kind: 'open', npcId: view.npcId, mood: this.mood });
    this.setView(this.view, true);
  }

  // ───────────── Ansicht ─────────────

  update(view: DialogViewUI): void {
    const v = view as DialogViewCine;
    this.choosing = false;
    if (this.replying) {
      this.pending = v;
      return;
    }
    if (v.npcId === this.view.npcId && v.text === this.fullText && !this.typing && this.listened) {
      // gleiche Rede (z. B. Auffrischung) → nur Antworten neu
      this.view = v;
      this.renderOptions(false);
      return;
    }
    this.setView(v, v.npcId !== this.view.npcId);
  }

  private moodOf(v: DialogViewUI): Mood {
    return isMood(v.mood) ? v.mood : inferMood(v.text ?? '');
  }

  private settings(): Settings['textSpeed'] {
    try {
      return this.ctx.api.getSettings().textSpeed ?? 'normal';
    } catch {
      return 'normal';
    }
  }

  private setView(view: DialogViewCine, newSpeaker: boolean): void {
    this.view = view;
    this.panel.classList.remove('is-reply');
    this.mood = this.moodOf(view);
    this.renderPlate(view.npcName, [view.npcTitle, view.npcRace].filter(Boolean).join(' · '), this.mood);
    if (newSpeaker) this.replay(this.panel, 'is-in');
    this.highlight = -1;
    this.pushHistory({ who: view.npcName, text: view.text ?? '', mood: this.mood, player: false });
    this.renderOptions(true);
    this.startTyping(view.text ?? '');
  }

  private renderPlate(name: string, sub: string, mood: Mood | null): void {
    this.nameEl.textContent = name;
    this.subEl.textContent = sub;
    this.subEl.style.display = sub ? '' : 'none';
    const st = mood ? MOOD_STYLE[mood] : null;
    this.panel.style.setProperty('--mood', st?.color ?? '#c8a24a');
    this.panel.dataset.mood = mood ?? 'player';
    this.moodEl.innerHTML = st ? `<i></i>${esc(st.label)}` : '';
    this.moodEl.style.display = st ? '' : 'none';
    this.replay(this.moodEl, 'is-pop');
  }

  private replay(el: HTMLElement, cls: string): void {
    el.classList.remove(cls);
    void el.offsetWidth;
    el.classList.add(cls);
  }

  // ───────────── Textaufbau ─────────────

  private startTyping(text: string): void {
    cancelAnimationFrame(this.raf);
    this.clearListenTimer();
    this.fullText = text;
    const speed = this.settings();
    const sched = typeSchedule(text, TEXT_CPS[speed]);
    this.sched = sched;
    this.shownCount = 0;
    this.stage = stageFlags(text);
    this.textShown.textContent = '';
    this.textFresh.textContent = '';
    this.textRest.innerHTML = stageHtml(text, this.stage, 0, text.length);
    this.textBox.scrollTop = 0;
    this.listened = false;
    const npcId = this.view.npcId;
    const lipDur = speed === 'instant' ? speechSeconds(text) : sched.total / 1000 + 0.15;
    if (text.length) emit({ kind: 'speak', npcId, mood: this.mood, text, duration: lipDur, pauses: sched.pauses });
    if (speed === 'instant' || !text.length) {
      this.typing = false;
      this.finishText(false);
      // Lippen laufen weiter; danach Halbtotale
      if (text.length) this.listenTimer = setTimeout(() => this.emitListen(), lipDur * 1000);
      else this.emitListen();
      return;
    }
    this.typing = true;
    this.el.classList.add('is-typing');
    this.typeStart = performance.now();
    const step = (now: number) => {
      if (!this.typing || this.closed) return;
      const el = now - this.typeStart;
      const times = sched.times;
      let n = this.shownCount;
      while (n < times.length && times[n] <= el) n++;
      if (n !== this.shownCount) {
        this.shownCount = n;
        const fresh = Math.max(0, n - 2);
        this.textShown.innerHTML = stageHtml(text, this.stage, 0, fresh);
        this.textFresh.innerHTML = stageHtml(text, this.stage, fresh, n);
        this.textRest.innerHTML = stageHtml(text, this.stage, n, text.length);
      }
      if (n >= times.length && el >= sched.total) this.finishText(true);
      else this.raf = requestAnimationFrame(step);
    };
    this.raf = requestAnimationFrame(step);
  }

  /** Text vollständig zeigen; natural = von selbst fertig geworden */
  private finishText(natural: boolean): void {
    cancelAnimationFrame(this.raf);
    this.typing = false;
    this.textShown.innerHTML = stageHtml(this.fullText, stageFlags(this.fullText), 0, this.fullText.length);
    this.textFresh.textContent = '';
    this.textRest.textContent = '';
    this.el.classList.remove('is-typing');
    this.replay(this.optsEl, 'is-shown');
    if (natural || this.settings() !== 'instant') this.emitListen();
  }

  private emitListen(): void {
    this.clearListenTimer();
    if (this.listened || this.closed) return;
    this.listened = true;
    emit({ kind: 'listen', npcId: this.view.npcId, mood: this.mood });
  }

  private clearListenTimer(): void {
    if (this.listenTimer) clearTimeout(this.listenTimer);
    this.listenTimer = null;
  }

  /** Text sofort vollständig anzeigen. Liefert true, wenn noch geschrieben wurde. */
  completeText(): boolean {
    if (!this.typing) return false;
    this.finishText(false);
    return true;
  }

  /** Klick/Leertaste: Antwortzeile überspringen bzw. Text vervollständigen */
  private advance(): boolean {
    if (this.replying) {
      this.endReply();
      return true;
    }
    return this.completeText();
  }

  // ───────────── Antworten ─────────────

  private renderOptions(animate: boolean): void {
    this.optsEl.replaceChildren();
    const n = this.view.options.length;
    this.optsEl.classList.toggle('is-many', n >= 5);
    this.optsEl.style.setProperty('--rows', String(Math.ceil(n / 2)));
    this.view.options.forEach((o, i) => {
      const num = i + 1;
      const icon = o.icon ?? guessOptionIcon(o.text);
      const cls = ['dlg__opt'];
      if (!o.enabled) cls.push('is-disabled');
      if (o.seen && o.enabled) cls.push('is-seen');
      if (o.tag) cls.push('has-tag');
      if (icon) cls.push(`is-${icon}`);
      if (i === this.highlight) cls.push('is-hl');
      const b = h('button', { class: cls.join(' '), type: 'button', role: 'menuitem', 'aria-disabled': o.enabled ? 'false' : 'true', 'data-num': String(num) });
      if (animate) b.style.setProperty('--i', String(i));
      const ic = icon ? `<span class="dlg__ico" title="${ICON_GLYPH[icon].label}">${glyph(ICON_GLYPH[icon].glyph, 15)}</span>` : '';
      const tag = o.tag ? `<span class="dlg__tag dlg__tag--${esc(o.tag.kind)}">${esc(o.tag.label)}</span>` : '';
      const reason = !o.enabled && o.reason ? `<span class="dlg__reason">${glyph(o.tag ? 'cross' : 'warn', 12)}${esc(o.reason)}</span>` : '';
      b.innerHTML = `<span class="dlg__num">${num <= 9 ? num : '·'}</span>${ic}<span class="dlg__otext">${tag}<span class="dlg__otxt">${esc(o.text)}</span>${reason}</span>`;
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        this.choose(i);
      });
      b.addEventListener('pointerenter', () => this.setHighlight(i, false));
      this.optsEl.appendChild(h('li', {}, b));
    });
  }

  private setHighlight(i: number, scroll: boolean): void {
    this.highlight = i;
    const items = Array.from(this.optsEl.querySelectorAll('.dlg__opt'));
    items.forEach((el, k) => el.classList.toggle('is-hl', k === i));
    if (scroll) (items[i] as HTMLElement | undefined)?.scrollIntoView({ block: 'nearest' });
  }

  private choose(i: number): void {
    if (this.closed || this.choosing) return;
    if (this.replying) {
      this.endReply();
      return;
    }
    if (this.typing) {
      this.completeText();
      return;
    }
    const o = this.view.options[i];
    if (!o) return;
    const btn = this.optsEl.querySelectorAll('.dlg__opt')[i] as HTMLElement | undefined;
    if (!o.enabled) {
      this.ctx.sound('ui_error');
      if (btn) this.replay(btn, 'is-shake');
      return;
    }
    this.ctx.sound('ui_click');
    btn?.classList.add('is-chosen');
    this.beginReply(o);
    this.choosing = true;
    try {
      this.ctx.api.chooseDialogOption(o.index);
    } catch (err) {
      console.warn('Dialogoption fehlgeschlagen', err);
    }
    this.choosing = false;
  }

  /** Die Spielfigur spricht ihre Antwort (Gegenschuss); das nächste Bild wartet so lange */
  private beginReply(o: DialogOptionCine): void {
    const speed = this.settings();
    const text = o.text.replace(/^\((.*)\)$/, '$1');
    const k = speed === 'slow' ? 1.25 : speed === 'fast' ? 0.6 : speed === 'instant' ? 0 : 1;
    const dur = Math.min(2.2, Math.max(0.75, 0.45 + text.length * 0.02)) * k;
    const who = this.view.playerName || 'Du';
    this.pushHistory({ who, text, mood: null, player: true });
    emit({ kind: 'reply', npcId: this.view.npcId, text, duration: Math.max(0.6, 0.3 + text.length * 0.045), tag: o.tag });
    if (dur <= 0) return;
    this.clearListenTimer();
    this.replying = true;
    this.pending = null;
    this.panel.classList.add('is-reply');
    this.renderPlate(who, o.tag ? o.tag.label : '', null);
    this.fullText = text;
    this.textShown.textContent = text;
    this.textFresh.textContent = '';
    this.textRest.textContent = '';
    this.replay(this.textBox, 'is-reply-in');
    if (!DialogLayer.holdReply) this.replyTimer = setTimeout(() => this.endReply(), dur * 1000);
  }

  private endReply(): void {
    if (!this.replying) return;
    if (this.replyTimer) clearTimeout(this.replyTimer);
    this.replyTimer = null;
    this.replying = false;
    this.panel.classList.remove('is-reply');
    if (this.closed) return;
    const next = this.pending ?? this.view;
    this.pending = null;
    this.setView(next, false);
  }

  // ───────────── Verlauf ─────────────

  private pushHistory(e: HistoryEntry): void {
    if (!e.text) return;
    const last = this.history[this.history.length - 1];
    if (last && last.text === e.text && last.who === e.who) return;
    this.history.push(e);
    if (this.history.length > HISTORY_MAX) this.history.shift();
    this.renderHistory();
  }

  private renderHistory(): void {
    // die aktuelle Zeile steht im Textfeld → im Verlauf nur die vorherigen
    const items = this.history.slice(0, -1);
    this.histList.replaceChildren(
      ...items.map((e) => {
        const li = h('li', { class: e.player ? 'is-player' : '' });
        if (e.mood) li.style.setProperty('--mood', MOOD_STYLE[e.mood].color);
        li.innerHTML = `<b>${esc(e.who)}</b><span>${esc(e.text)}</span>`;
        return li;
      }),
    );
    this.histBtn.disabled = items.length === 0;
    if (!items.length && this.histOpen) this.toggleHistory(false);
    if (this.histOpen) this.histList.scrollTop = this.histList.scrollHeight;
  }

  private toggleHistory(force?: boolean): void {
    const open = force ?? !this.histOpen;
    if (open && this.history.length < 2) return;
    this.histOpen = open;
    this.panel.classList.toggle('is-hist', open);
    this.histEl.setAttribute('aria-hidden', open ? 'false' : 'true');
    this.histBtn.classList.toggle('is-on', open);
    if (open) this.histList.scrollTop = this.histList.scrollHeight;
  }

  // ───────────── Tastatur ─────────────

  onKey(e: KeyboardEvent): boolean {
    const k = e.key;
    if (/^[1-9]$/.test(k)) {
      const i = Number(k) - 1;
      if (this.replying) {
        this.endReply();
        return true;
      }
      if (this.typing) {
        this.completeText();
        return true;
      }
      if (i < this.view.options.length) this.choose(i);
      return true;
    }
    if (k === 'v' || k === 'V') {
      if (!e.repeat) this.toggleHistory();
      return true;
    }
    if (k === 'ArrowDown' || k === 'ArrowUp' || k === 's' || k === 'w' || k === 'S' || k === 'W') {
      if (this.replying || this.typing) return true;
      const n = this.view.options.length;
      if (!n) return true;
      const dir = k === 'ArrowDown' || k === 's' || k === 'S' ? 1 : -1;
      const next = this.highlight < 0 ? (dir > 0 ? 0 : n - 1) : (this.highlight + dir + n) % n;
      this.setHighlight(next, true);
      return true;
    }
    if (k === 'Enter' || k === ' ' || k === 'e' || k === 'E') {
      if (e.repeat) return true;
      if (this.advance()) return true;
      if (this.highlight >= 0) {
        this.choose(this.highlight);
        return true;
      }
      const enabled = this.view.options.map((o, i) => ({ o, i })).filter((x) => x.o.enabled);
      if (enabled.length === 1) this.choose(enabled[0].i);
      else if (enabled.length > 1) this.setHighlight(enabled[0].i, true);
      return true;
    }
    // Alle anderen Tasten während des Gesprächs schlucken (keine Panels öffnen)
    return k.length === 1 || k === 'Tab';
  }

  requestClose(): void {
    if (this.closed) return;
    try {
      this.ctx.api.endDialog();
    } catch (err) {
      console.warn(err);
    }
    if (this.ctx.hasLayer(this)) this.ctx.removeLayer(this);
  }

  dispose(): void {
    if (this.closed) return;
    this.closed = true;
    this.typing = false;
    this.replying = false;
    cancelAnimationFrame(this.raf);
    if (this.replyTimer) clearTimeout(this.replyTimer);
    this.clearListenTimer();
    emit({ kind: 'close', npcId: this.view.npcId });
  }
}
