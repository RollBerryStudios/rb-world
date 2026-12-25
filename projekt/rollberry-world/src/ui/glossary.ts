/**
 * Kurze Erklärungen für Tooltips des Heldensystems (Werte, Schutz, Erfahrung, Talente) –
 * bewusst in Alltagssprache, ohne Würfel- oder Regelbegriffe.
 */
import type { StatId } from '../data/types';
import { esc } from './dom';

const TERMS: Record<string, { title: string; text: string }> = {
  hp: { title: 'Leben', text: 'Berührungen von Kreaturen und ausgelöste Fallen kosten Leben. Essen, Tränke, Heilung und eine Nacht im Bett stellen es wieder her. Sinkt es auf null, wirst du gerettet und erwachst im Tempel.' },
  stamina: { title: 'Ausdauer', text: 'Rennen und Springen kosten Ausdauer; beim Gehen und Stehen erholt sie sich wieder.' },
  protection: { title: 'Schutz', text: 'Rüstung, Schild und Helm schützen dich: Jeder Punkt Schutz verringert, was dich eine Berührung durch Kreaturen kostet.' },
  xp: { title: 'Erfahrung', text: 'Erfahrung bekommst du für Aufträge, neu entdeckte Orte, friedlich gelöste Gefahren, geknackte Schlösser, entschärfte Fallen und gelungene Talent-Aktionen.' },
  talents: { title: 'Talente', text: 'Talente hast du – oder eben nicht. Sie öffnen dir besondere Wege: im Gespräch, an Schlössern, Spuren, Fallen und Hindernissen. Fehlt dir eines, gibt es immer noch einen anderen Weg.' },
};

/** HTML für einen Begriffs-Tooltip */
export function termTipHtml(key: string, extra?: string): string {
  const r = TERMS[key];
  if (!r) return extra ? `<div class="tip-simple">${esc(extra)}</div>` : '';
  return `<div class="tip-rule"><div class="tip-rule__title">${esc(r.title)}</div><div class="tip-rule__text">${esc(r.text)}</div>${extra ? `<div class="tip-rule__extra">${esc(extra)}</div>` : ''}</div>`;
}

/** Anteil, um den Schutz den Schaden durch Kreaturen verringert (8 % je Punkt) */
export function protectionPercent(p: number): number {
  return Math.round(Math.max(0, Math.min(10, p)) * 8);
}

export function protectionTipHtml(p: number): string {
  const extra = p > 0 ? `Dein Schutz ${p}: Berührungen kosten dich ${protectionPercent(p)} % weniger Leben.` : 'Du trägst gerade nichts, was dich schützt.';
  return termTipHtml('protection', extra);
}

/** Bezeichnung und Bedeutung der drei Heldenwerte */
export const STAT_INFO: Record<StatId, { label: string; short: string; icon: string; text: string }> = {
  kraft: { label: 'Kraft', short: 'KRA', icon: 'fist', text: 'Körperliche Hürden: Felsbrocken bewegen, Tore aufbrechen, Armdrücken. Mehr Kraft bedeutet auch mehr Leben.' },
  geschick: { label: 'Geschick', short: 'GES', icon: 'run', text: 'Balancieren, Klettern, flinkeres Schleichen. Ab Geschick 4 weichst du Fallen geschickt aus und erleidest nur halben Schaden.' },
  magie: { label: 'Magie', short: 'MAG', icon: 'magic', text: 'Magische Hürden wie Runen und Barrieren. Jeder Punkt über 2 lässt deine Fähigkeiten länger und weiter wirken.' },
};

/** Höchstwert der Heldenwerte */
export const STAT_MAX = 6;
