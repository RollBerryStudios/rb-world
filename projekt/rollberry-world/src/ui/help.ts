/**
 * Hilfe / Steuerung (F1 oder H).
 */
import type { Layer, UICtx } from './ctx';
import { esc, glyph, h } from './dom';
import { createWindow } from './modal';
import { CAPACITY_RULE } from './inventory';
import { keyOf } from '../systems/keymap';

/** Tastenliste mit der gültigen Belegung (systems/keymap.ts) – wird bei jedem Öffnen neu gebaut */
const controls = (): [string[], string][] => [
  [[keyOf('forward'), keyOf('left'), keyOf('back'), keyOf('right')], 'Bewegen (oder Pfeiltasten)'],
  [[keyOf('run')], 'Rennen (gedrückt halten oder – Einstellungen – umschalten; kostet Ausdauer)'],
  [[keyOf('jump')], 'Springen'],
  [[keyOf('sneak')], 'Schleichen an/aus'],
  [['Rechte Maustaste'], 'Gedrückt halten: Kamera drehen'],
  [['Linke Maustaste'], 'Ziehen: Kamera drehen'],
  [['Mausrad'], 'Kameraabstand ändern'],
  [[keyOf('interact'), 'Linksklick'], 'Interagieren: sprechen, öffnen, aufheben, lesen'],
  [['1', '–', '4'], 'Fähigkeiten deiner Klasse'],
  [['5', '–', '8'], 'Gegenstände der Fähigkeitenleiste'],
  [[keyOf('heal')], 'Heiltrank trinken'],
  [[keyOf('inventory')], 'Inventar'],
  [[keyOf('hero')], 'Heldenbogen'],
  [[keyOf('journal')], 'Tagebuch'],
  [[keyOf('map')], 'Karte'],
  [[keyOf('levelup')], 'Stufenaufstieg'],
  [['F5'], 'Schnellspeichern'],
  [['F9'], 'Schnellladen'],
  [['Esc'], 'Menü öffnen / Fenster schließen'],
  [['F1', 'H'], 'Diese Hilfe'],
  [['1', '–', '9'], 'Im Gespräch: Antwort wählen'],
];

export function createHelp(ctx: UICtx): Layer {
  const win = createWindow({ title: 'Steuerung & Hilfe', cls: 'help', icon: 'help', onClose: () => layer.requestClose() });

  const keyTable = (rows: [string[], string][]) => {
    const table = h('div', { class: 'hlp__keys' });
    for (const [keys, action] of rows) {
      const kc = h('div', { class: 'hlp__kc' });
      keys.forEach((k, i) => {
        if (k === '–') {
          kc.appendChild(h('span', { class: 'hlp__sep', text: '–' }));
          return;
        }
        if (i > 0 && keys[i - 1] !== '–') kc.appendChild(h('span', { class: 'hlp__sep', text: keys.length === 4 ? '' : 'oder' }));
        kc.appendChild(h('kbd', { class: `ui-key${k.length > 3 ? ' ui-key--wide' : ''}`, text: k }));
      });
      table.appendChild(h('div', { class: 'hlp__row' }, kc, h('div', { class: 'hlp__action', text: action })));
    }
    return table;
  };
  const table = keyTable(controls());

  const tip = (icon: string, title: string, ...paras: string[]) =>
    h('section', { class: 'hlp__tip' }, h('h4', { class: 'hlp__th', html: `${glyph(icon, 16)}<span>${esc(title)}</span>` }), ...paras.map((p) => h('p', { text: p })));

  win.body.appendChild(
    h(
      'div',
      { class: 'hlp' },
      h('section', { class: 'hlp__col parch' }, h('h3', { class: 'hlp__h', text: 'Tastenbelegung' }), table),
      h(
        'section',
        { class: 'hlp__col parch hlp__col--tips' },
        h('h3', { class: 'hlp__h', text: 'Gut zu wissen' }),
        tip('person', 'Dein Held', 'Volk, Klasse und Hintergrund bestimmen, welche Wege dir offenstehen. Kannst du etwas, gelingt es – ganz ohne Zufall. Fehlt dir ein Talent oder ein Wert, siehst du den Grund und suchst dir einen anderen Weg: einen Gegenstand, Gold, einen Umweg oder die Hilfe eines Bewohners.'),
        tip('eye', 'Kreaturen & Gefahren', 'Wölfe, Goblins, Spinnen und rastlose Tote leben in der Welt. Sie bemerken dich, verfolgen dich, und eine Berührung kostet Leben. Schleiche vorbei (X), lauf davon, verscheuche oder beruhige sie mit deinen Fähigkeiten – oder verhandle. Getötet wird niemand.', 'Verlierst du alles Leben, wirst du gerettet und erwachst im Tempel.'),
        tip('magic', 'Fähigkeiten', 'Mit 1–4 setzt du die Fähigkeiten deiner Klasse ein, 5 und 6 benutzen Gegenstände wie Weihwasser, Funkenpulver, Fleischköder oder Rauchkugeln. Danach brauchen sie eine Weile, bis sie wieder bereit sind.'),
        tip('level', 'Erfahrung & Stufen', 'Aufträge, neue Orte, friedlich gelöste Gefahren und Talent-Aktionen bringen Erfahrung. Ist eine neue Stufe bereit, steigst du mit L auf – bis Stufe 5. Dabei wählst du einen Wert, der wächst, und lernst neue Fähigkeiten.'),
        tip('bag', 'Rucksack', CAPACITY_RULE, 'Stapelbare Dinge wie Brot oder Kräuter teilen sich einen Platz, bis der Stapel voll ist. Wer mehr trägt, als Plätze vorhanden sind, ist überladen und kommt nur langsam voran.'),
        tip('scales', 'Gold & Handel', 'Sprich mit Händlern und wähle „Handeln“. Sie verlangen einen Aufschlag auf den Grundwert und kaufen höchstens zum halben Grundwert an. Jeder Händler hat nur begrenzt Gold und nimmt nicht alles. Questgegenstände lassen sich weder verkaufen noch ablegen.', 'Händler füllen ihre Waren jeden Morgen wieder auf. Stammkunden bekommen manchmal bessere Preise.'),
        tip('heart', 'Heilung & Rast', 'Essen und Tränke stellen Lebenspunkte und Ausdauer wieder her – mit Q trinkst du schnell einen Heiltrank. Ein gemietetes Zimmer im Goldenen Krug heilt über Nacht vollständig; Schwester Elinor im Tempel hilft gegen Wunden und Flüche.'),
        tip('compass', 'Controller', 'Ein angeschlossenes Gamepad wird erkannt, sobald du einen Knopf drückst. Linker Stick: Bewegung · rechter Stick: Kamera · A: Interagieren und Bestätigen · B oder Start: Zurück und Menü · X: Springen · Y: Inventar · LB halten: Rennen · RB: Heiltrank · LT: Schleichen · RT: Karte · Ansicht: Tagebuch · Steuerkreuz: Auswahl in Gesprächen. Die Knöpfe folgen deiner Tastenbelegung.'),
        tip('save', 'Speichern', 'Das Spiel speichert regelmäßig automatisch. Mit F5 speicherst du schnell, im Menü (Esc → Spielstände) stehen dir fünf eigene Speicherplätze zur Verfügung – und du kannst Spielstände als Datei exportieren.'),
      ),
    ),
  );

  const layer: Layer = {
    kind: 'panel',
    id: 'help',
    el: win.el,
    requestClose: () => ctx.removeLayer(layer),
    dispose: () => win.status.dispose(),
  };
  return layer;
}
