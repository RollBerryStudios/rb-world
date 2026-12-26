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
  'Im Tagebuch (J) kannst du einen Auftrag verfolgen – sein Ziel steht dann oben rechts unter der Übersichtskarte.',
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
  private readonly text: HTMLDivElement;
  private readonly tip: HTMLParagraphElement;
  private tipIndex = Math.floor(Math.random() * TIPS.length);
  private tipTimer = 0;
  private hideTimer = 0;
  visible = false;

  constructor(host: HTMLElement) {
    this.fill = h('div', { class: 'ld__fill' });
    this.text = h('div', { class: 'ld__text', text: 'Wird geladen …' });
    this.tip = h('p', { class: 'ld__tip' });
    this.el = h(
      'div',
      { class: 'scr-loading', 'aria-busy': 'true' },
      h('div', { class: 'ld__center' }, h('h1', { class: 'mm__title', text: 'RollBerry World' }), h('p', { class: 'mm__sub', text: 'Die Chroniken von Eichenfurt' }), h('div', { class: 'ld__track' }, this.fill), this.text),
      this.tip,
    );
    this.el.style.display = 'none';
    host.appendChild(this.el);
    this.setTip();
  }

  private setTip(): void {
    this.tip.textContent = TIPS[this.tipIndex % TIPS.length];
  }

  show(progress: number, text: string): void {
    window.clearTimeout(this.hideTimer);
    const p = clamp(Number.isFinite(progress) ? progress : 0, 0, 1);
    this.fill.style.width = `${(p * 100).toFixed(1)}%`;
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
