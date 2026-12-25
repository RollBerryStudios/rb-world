/**
 * Ladebildschirm mit Fortschrittsbalken und wechselnden Tipps.
 */
import { clamp, h } from './dom';

const TIPS = [
  'Jeder Stapel im Rucksack belegt einen Platz. Ausgerüstete Gegenstände und Questgegenstände belegen keinen Platz.',
  'Händler zahlen höchstens die Hälfte des Grundwerts – verkaufe Flussperlen und alte Münzen dort, wo man am meisten bietet.',
  'Mit Q trinkst du schnell einen Heiltrank aus deinem Rucksack.',
  'Ein gemietetes Zimmer im Goldenen Krug stellt über Nacht alle Lebenspunkte wieder her.',
  'Mondkraut wächst nur im Schatten alter Bäume – in klaren Nächten leuchtet es schwach.',
  'Mit F5 speicherst du schnell, mit F9 lädst du den Schnellspeicherstand.',
  'Im Tagebuch (J) kannst du einen Auftrag verfolgen – seine Ziele erscheinen dann am rechten Bildschirmrand.',
  'Wer überladen ist, kommt nur langsam voran. Lege Überflüssiges ab oder verkaufe es.',
  'Rede mit den Bewohnern mehrmals – manche erzählen zu späterer Stunde ganz andere Dinge.',
  'Die Karte (M) zeigt dir entdeckte Orte und betretbare Gebäude. Mausrad zoomt, Ziehen verschiebt.',
  'Ein Fluch raubt dir langsam Lebenspunkte. Schwester Elinor im Tempel oder ein Reinigungstrank können helfen.',
  'Rennen (Umschalt) kostet Ausdauer. Bier, Met und Ausdauertränke füllen sie wieder auf.',
  'Mit X schleichst du – Kreaturen bemerken dich dann erst viel später.',
  'Fehlt dir ein Talent, gibt es immer einen anderen Weg: einen Gegenstand, Gold, einen Umweg oder die Hilfe eines Bewohners.',
  'Weihwasser hält rastlose Tote auf Abstand – dafür musst du kein Kleriker sein.',
  'Hungrige Wölfe lassen sich mit einem Fleischköder eine ganze Weile ablenken.',
  'Sobald du genug Erfahrung gesammelt hast, steigst du mit L eine Stufe auf.',
  'Die Fähigkeiten deiner Klasse liegen auf den Tasten 1 bis 4 – nach dem Einsatz brauchen sie eine Weile.',
];

export class LoadingScreen {
  readonly el: HTMLDivElement;
  private readonly fill: HTMLDivElement;
  private readonly pct: HTMLSpanElement;
  private readonly text: HTMLDivElement;
  private readonly tip: HTMLParagraphElement;
  private tipIndex = Math.floor(Math.random() * TIPS.length);
  private tipTimer = 0;
  private hideTimer = 0;
  visible = false;

  constructor(host: HTMLElement) {
    this.fill = h('div', { class: 'ld__fill' });
    this.pct = h('span', { class: 'ld__pct', text: '0 %' });
    this.text = h('div', { class: 'ld__text', text: 'Wird geladen …' });
    this.tip = h('p', { class: 'ld__tip' });
    this.el = h(
      'div',
      { class: 'scr-loading', 'aria-busy': 'true' },
      h(
        'div',
        { class: 'ld__center' },
        h('div', { class: 'ld__crest', html: crestSvg() }),
        h('h1', { class: 'ld__title', 'aria-label': 'RollBerry World – Die Chroniken von Eichenfurt' }, h('span', { class: 'ld__title-big', text: 'RollBerry World' }), h('span', { class: 'ld__title-small ld__title-sub', text: 'Die Chroniken von Eichenfurt' })),
        h('div', { class: 'ui-divider ui-divider--gold' }),
        h('div', { class: 'ld__bar' }, h('div', { class: 'ld__track' }, this.fill), this.pct),
        this.text,
      ),
      h('div', { class: 'ld__tipbox' }, h('div', { class: 'ld__tiplabel', text: 'Wusstest du?' }), this.tip),
    );
    this.el.style.display = 'none';
    host.appendChild(this.el);
    this.setTip();
  }

  private setTip(): void {
    this.tip.classList.remove('is-in');
    this.tip.textContent = TIPS[this.tipIndex % TIPS.length];
    void this.tip.offsetWidth;
    this.tip.classList.add('is-in');
  }

  show(progress: number, text: string): void {
    window.clearTimeout(this.hideTimer);
    const p = clamp(Number.isFinite(progress) ? progress : 0, 0, 1);
    this.fill.style.width = `${(p * 100).toFixed(1)}%`;
    this.pct.textContent = `${Math.round(p * 100)} %`;
    if (text) this.text.textContent = text;
    if (!this.visible) {
      this.visible = true;
      this.el.style.display = '';
      this.el.classList.remove('is-hiding');
      window.clearInterval(this.tipTimer);
      this.tipTimer = window.setInterval(() => {
        this.tipIndex++;
        this.setTip();
      }, 6000);
    }
  }

  hide(): void {
    if (!this.visible) return;
    this.visible = false;
    window.clearInterval(this.tipTimer);
    this.el.classList.add('is-hiding');
    this.hideTimer = window.setTimeout(() => {
      this.el.style.display = 'none';
      this.el.classList.remove('is-hiding');
    }, 450);
  }
}

/** Wappen: Eiche über Furt im Schild */
let crestN = 0;
export function crestSvg(size = 84): string {
  const g = `crestG${++crestN}`;
  const f = `crestF${crestN}`;
  return `<svg width="${size}" height="${size}" viewBox="0 0 100 100" aria-hidden="true">
    <defs>
      <linearGradient id="${g}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f3d98a"/><stop offset=".55" stop-color="#c8a24a"/><stop offset="1" stop-color="#7a5a22"/></linearGradient>
      <linearGradient id="${f}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3b2a1b"/><stop offset="1" stop-color="#1d140d"/></linearGradient>
    </defs>
    <path d="M50 6 L88 18 V48 C88 72 70 88 50 95 C30 88 12 72 12 48 V18 Z" fill="url(#${f})" stroke="url(#${g})" stroke-width="3.5"/>
    <path d="M50 14 L80 23.5 V48 C80 67 66 80 50 86 C34 80 20 67 20 48 V23.5 Z" fill="none" stroke="#c8a24a" stroke-opacity=".35" stroke-width="1.2"/>
    <g fill="url(#${g})">
      <circle cx="50" cy="38" r="13"/><circle cx="38" cy="44" r="10"/><circle cx="62" cy="44" r="10"/><circle cx="44" cy="31" r="9"/><circle cx="57" cy="31" r="9"/>
      <path d="M47 50 h6 l2 16 h-10z"/>
    </g>
    <path d="M26 72 C34 68 42 76 50 72 S66 68 74 72" fill="none" stroke="#7fb0d0" stroke-width="2.6" stroke-linecap="round"/>
    <path d="M30 79 C37 75.5 43 82 50 79 S63 75.5 70 79" fill="none" stroke="#7fb0d0" stroke-opacity=".7" stroke-width="2.2" stroke-linecap="round"/>
  </svg>`;
}
