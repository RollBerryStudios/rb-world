/**
 * Steuerung und Hilfe (F1 oder H): Tasten, Controller, Regeln – je ein Reiter.
 */
import { keyOf } from '../systems/keymap';
import type { Layer, UICtx } from './ctx';
import { h } from './dom';
import { CAPACITY_RULE } from './inventory';
import { createWindow, tabs } from './modal';

type HelpTab = 'keys' | 'pad' | 'rules';
type Row = [string[], string];

/** Tasten mit der gültigen Belegung (systems/keymap.ts) – wird bei jedem Öffnen neu gebaut */
const keyGroups = (): [string, Row[]][] => [
  [
    'Bewegen',
    [
      [[keyOf('forward'), keyOf('left'), keyOf('back'), keyOf('right')], 'Gehen, auch mit den Pfeiltasten'],
      [[keyOf('run')], 'Rennen, kostet Ausdauer'],
      [[keyOf('jump')], 'Springen'],
      [[keyOf('sneak')], 'Schleichen an und aus'],
      [['Maus ziehen'], 'Kamera drehen'],
      [['Mausrad'], 'Kameraabstand'],
    ],
  ],
  [
    'Handeln',
    [
      [[keyOf('interact')], 'Sprechen, öffnen, aufheben, lesen, auch mit Linksklick'],
      [['1 bis 4'], 'Fähigkeiten deiner Klasse'],
      [['5 bis 8'], 'Gegenstände der Leiste'],
      [[keyOf('heal')], 'Heiltrank trinken'],
      [['1 bis 9'], 'Im Gespräch: Antwort wählen'],
    ],
  ],
  [
    'Fenster',
    [
      [[keyOf('inventory')], 'Inventar'],
      [[keyOf('hero')], 'Held'],
      [[keyOf('journal')], 'Tagebuch'],
      [[keyOf('map')], 'Karte'],
      [[keyOf('levelup')], 'Stufenaufstieg'],
      [['F5'], 'Schnell speichern'],
      [['F9'], 'Schnell laden'],
      [['Esc'], 'Menü öffnen, Fenster schließen'],
    ],
  ],
];

const padGroups = (): [string, Row[]][] => [
  [
    'Bewegen',
    [
      [['Linker Stick'], 'Gehen'],
      [['Rechter Stick'], 'Kamera'],
      [['X'], 'Springen'],
      [['LB'], 'Rennen (halten)'],
      [['LT'], 'Schleichen an und aus'],
    ],
  ],
  [
    'Handeln',
    [
      [['A'], 'Interagieren, bestätigen'],
      [['B'], 'Zurück, Menü'],
      [['RB'], 'Heiltrank trinken'],
      [['Steuerkreuz'], 'Auswahl in Gesprächen und Menüs'],
    ],
  ],
  [
    'Fenster',
    [
      [['Y'], 'Inventar'],
      [['Ansicht'], 'Tagebuch'],
      [['RT'], 'Karte'],
      [['Start'], 'Menü'],
    ],
  ],
];

const rules = (): [string, string][] => [
  ['Dein Held', 'Volk, Klasse und Hintergrund bestimmen, welche Wege dir offenstehen. Kannst du etwas, gelingt es, ganz ohne Zufall. Fehlt dir ein Talent oder ein Wert, siehst du den Grund und suchst einen anderen Weg.'],
  ['Kreaturen', `Sie bemerken und verfolgen dich, eine Berührung kostet Leben. Schleiche vorbei (${keyOf('sneak')}), lauf davon, setze Fähigkeiten ein oder verhandle. Getötet wird niemand. Verlierst du alles Leben, wirst du gerettet und erwachst im Tempel.`],
  ['Fähigkeiten', 'Mit 1 bis 4 setzt du die Fähigkeiten deiner Klasse ein, mit 5 bis 8 Gegenstände wie Weihwasser, Funkenpulver, Fleischköder oder Rauchkugeln. Danach brauchen sie eine Weile, bis sie wieder bereit sind.'],
  ['Erfahrung und Stufen', `Aufträge, neue Orte, friedlich gelöste Gefahren und Talente bringen Erfahrung. Ist eine Stufe bereit, steigst du mit ${keyOf('levelup')} auf, bis Stufe 5.`],
  ['Rucksack', `${CAPACITY_RULE} Wer mehr trägt, als Plätze da sind, ist überladen und kommt nur langsam voran.`],
  ['Handel', 'Händler verlangen einen Aufschlag und kaufen höchstens zum halben Grundwert an. Sie haben nur begrenzt Gold und füllen ihre Waren jeden Morgen auf. Questgegenstände lassen sich weder verkaufen noch ablegen.'],
  ['Heilung', `Essen und Tränke stellen Leben und Ausdauer wieder her, ${keyOf('heal')} trinkt einen Heiltrank. Ein Zimmer im Goldenen Krug heilt über Nacht vollständig. Schwester Elinor im Tempel hilft gegen Wunden und Flüche.`],
  ['Speichern', 'Das Spiel speichert regelmäßig von selbst. F5 speichert schnell, im Menü gibt es fünf eigene Plätze. Spielstände lassen sich als Datei sichern.'],
];

let lastTab: HelpTab = 'keys';

export function createHelp(ctx: UICtx): Layer {
  let tab: HelpTab = lastTab;
  const win = createWindow({ title: 'Steuerung', cls: 'help', onClose: () => layer.requestClose(), noFoot: true });
  const tabsHost = h('div', { class: 'hlp__tabs' });
  const page = h('div', { class: 'hlp' });
  win.body.append(tabsHost, page);

  const table = (groups: [string, Row[]][]): HTMLElement =>
    h(
      'div',
      { class: 'hlp__cols' },
      groups.map(([title, rows]) => h('section', {}, h('h4', { class: 'csh__h', text: title }), rows.map(([keys, action]) => h('div', { class: 'hlp__row' }, h('span', { class: 'hlp__keys' }, keys.map((k) => h('kbd', { class: 'ui-key', text: k }))), h('span', { text: action }))))),
    );

  function pick(id: HelpTab): void {
    if (id === tab) return;
    tab = lastTab = id;
    ctx.sound('ui_click');
    render();
    page.scrollTop = 0;
  }

  const TABS: { id: HelpTab; label: string }[] = [
    { id: 'keys', label: 'Tastatur und Maus' },
    { id: 'pad', label: 'Controller' },
    { id: 'rules', label: 'Regeln' },
  ];

  function render(): void {
    tabsHost.replaceChildren(tabs<HelpTab>(TABS, tab, pick));
    if (tab === 'rules') page.replaceChildren(h('div', { class: 'hlp__rules' }, rules().map(([t, text]) => h('section', {}, h('h4', { class: 'csh__h', text: t }), h('p', { text })))));
    else if (tab === 'pad') page.replaceChildren(table(padGroups()), h('p', { class: 'hlp__note', text: 'Der Controller wird erkannt, sobald du einen Knopf drückst.' }));
    else page.replaceChildren(table(keyGroups()), h('p', { class: 'hlp__note', text: 'Die Tasten änderst du unter Einstellungen, Steuerung.' }));
  }

  const layer: Layer = {
    kind: 'panel',
    id: 'help',
    el: win.el,
    onKey: (e) => {
      const i = TABS.findIndex((t) => t.id === tab);
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        pick(TABS[Math.min(TABS.length - 1, Math.max(0, i + (e.key === 'ArrowRight' ? 1 : -1)))].id);
        return true;
      }
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        page.scrollBy({ top: e.key === 'ArrowDown' ? 70 : -70 });
        return true;
      }
      return false;
    },
    requestClose: () => ctx.removeLayer(layer),
    dispose: () => win.status.dispose(),
  };
  render();
  return layer;
}
