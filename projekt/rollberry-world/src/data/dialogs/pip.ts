import type { Condition, DialogDef, DialogOption } from '../types';
import { talent, xp } from './hurdles';

/**
 * Pip Hügelfuß – Stallbursche, jüngerer Bruder von Rosa, Freund von Brakka.
 * Plappert, träumt vom Rittertum, bewundert Rhogar und weiß alles, was auf den Straßen passiert.
 *
 * Eigene Flags: pip.gave_apple (Apfel geschenkt).
 * Liest: met.pip, q_mead, q_letter, berthold.angry, amulet.temple, amulet.kept, vex.departed, {cursed},
 * goblins.camp_cleared/parley_*, till.freed, q_wolves, {class}, {background}.
 * Straßengerüchte: [Überreden] oder ein Apfel für Hafer → Hinweis auf Tills Karren und die Goblins am Ostweg
 * (setzt goblins.tracked – der Weg ohne Fährtenlesen zum Goblinlager).
 */

const MEAD_DONE: Condition = { quest: 'q_mead', status: 'completed' };
const MEAD_SOLD: Condition = { any: [{ quest: 'q_mead', status: 'failed' }, { flag: 'berthold.angry' }] };
const MEAD_OPEN: Condition = { quest: 'q_mead', status: ['notStarted', 'active'] };
const GOBLINS_DONE: Condition = { any: [{ flag: 'goblins.parley_fled' }, { flag: 'goblins.parley_paid' }] };

const BYE = (): DialogOption => ({ text: 'Ich muss los. Mach’s gut, Pip!', goto: 'end' });
const BACK = (): DialogOption => ({ text: 'Erzähl mir was anderes, Pip.', goto: 'hub' });

/** abends am Tisch im Goldenen Krug (Version 2.24: Begrüßungen hängen am Ort, nicht an der Uhrzeit) */
const AT_TAVERN: Condition = { npcAt: 'tavern.seat6' };

const hub = (): DialogOption[] => [
  { text: 'Erzähl mir von dir, Pip.', goto: 'about' },
  { text: 'Was hört man so auf den Straßen?', goto: 'roads' },
  { text: 'Du scheinst Rhogar sehr zu bewundern.', conditions: [{ flag: 'met.rhogar' }], goto: 'rhogar' },
  { text: 'Du und Brakka, ihr seid Freunde?', conditions: [{ flag: 'met.brakka' }], goto: 'brakka' },
  { text: 'Was machst du den ganzen Tag mit den Pferden?', goto: 'horses' },
  { text: 'Ich soll Rhogar einen Brief von Aldric bringen.', conditions: [{ quest: 'q_letter', status: 'active' }], goto: 'letter' },
  {
    text: 'Willst du sehen, wie man ein Schwert wirklich führt?',
    conditions: [{ any: [{ class: 'fighter' }, { background: 'soldier' }] }, { notVisited: 'dlg.pip.lesson' }],
    goto: 'lesson',
  },
  {
    text: 'Na los, frag mich ruhig über Drachengeborene aus.',
    conditions: [{ race: 'dragonborn' }, { notVisited: 'dlg.pip.dragon' }],
    goto: 'dragon',
  },
  BYE(),
];

export const dialog: DialogDef = {
  id: 'dlg.pip',
  npc: 'pip',
  entries: [
    { when: [{ any: [{ notFlag: 'met.pip' }, { notVisited: 'dlg.pip.intro' }] }], node: 'intro' },
    { when: [{ cursed: true }], node: 'start' },
    { when: [{ flag: 'amulet.temple' }, { notVisited: 'dlg.pip.react_temple' }], node: 'react_temple' },
    { when: [{ flag: 'vex.departed' }, { notVisited: 'dlg.pip.react_vex_gone' }], node: 'react_vex_gone' },
    { when: [{ flag: 'amulet.kept' }, { notVisited: 'dlg.pip.react_kept' }], node: 'react_kept' },
    { when: [GOBLINS_DONE, { notVisited: 'dlg.pip.react_goblins_done' }], node: 'react_goblins_done' },
    { when: [{ flag: 'goblins.camp_cleared' }, { notVisited: 'dlg.pip.react_goblin_camp' }], node: 'react_goblin_camp' },
    { when: [{ flag: 'till.freed' }, { notVisited: 'dlg.pip.react_till' }], node: 'react_till' },
    { when: [{ quest: 'q_wolves', status: 'completed' }, { notVisited: 'dlg.pip.react_wolves' }], node: 'react_wolves' },
    { when: [MEAD_DONE, { notVisited: 'dlg.pip.react_mead_done' }], node: 'react_mead_done' },
    { when: [MEAD_SOLD, { notVisited: 'dlg.pip.react_mead_sold' }], node: 'react_mead_sold' },
    { when: [{ quest: 'q_letter', status: 'completed' }, { notVisited: 'dlg.pip.react_letter' }], node: 'react_letter' },
    { node: 'start' },
  ],
  nodes: {
    // ───────── Begrüßungen ─────────
    intro: {
      mood: 'happy',
      text: [
        {
          when: [{ cursed: true }],
          text: 'Huch! Du bist ja ganz blass – wie ein Gespenst! Bist du ein Gespenst? … Nein, Gespenster tragen keine Rucksäcke. Ich bin Pip, und du solltest ganz schnell zu Schwester Elinor.',
        },
        {
          when: [{ race: 'dragonborn' }],
          text: 'Bei allen Hufeisen – du bist drachengeboren! Wie Rhogar! Ich bin Pip, Stallbursche und zukünftiger Ritter. Kannst du Feuer spucken? Rhogar sagt, das gehört sich nicht im Stall, aber er hat nie gesagt, dass er’s nicht kann!',
        },
        {
          when: [{ race: 'halfling' }],
          text: 'Oh, Hügellandvolk! Hat Rosa dich schon gefüttert? Sie füttert jeden Halbling, der zur Tür reinkommt – eigentlich jeden, der zur Tür reinkommt. Ich bin Pip, ihr Bruder. Der bessere Teil der Familie, sag ich immer.',
        },
        {
          when: [{ race: 'orc' }],
          text: 'Hallo! Du siehst ein bisschen aus wie Brakka – kennst du Brakka? Sie biegt Hufeisen mit bloßen Händen gerade. Na ja, fast. Ich bin Pip, Stallbursche und bald Ritter!',
        },
        {
          text: 'Hallo! Du bist neu hier, oder? Natürlich bist du neu – ich kenne jeden in Eichenfurt, sogar die Pferde. Ich bin Pip: Stallbursche, Botengänger und angehender Ritter!',
        },
      ],
      options: hub(),
    },
    start: {
      mood: 'happy',
      text: [
        {
          when: [{ cursed: true }],
          text: '{player}, du bist ganz grau im Gesicht, und deine Finger zittern! So sehen die Leute in Jaspers Gruselgeschichten aus, kurz bevor’s schlimm wird. Geh zu Schwester Elinor – schnell!',
        },
        {
          when: [AT_TAVERN],
          text: 'Psst, {player}! Sag Rosa nicht, dass ich noch hier sitze. Das hier ist übrigens Bier. Fast. Es hat Schaum.',
        },
        {
          when: [{ npcAt: 'stable.front' }],
          text: 'Ich fege. Ein Ritter muss Demut lernen, sagt Rhogar. Ich glaub ja, er wollte bloß nicht selber fegen. Was gibt’s, {player}?',
        },
        {
          when: [{ npcAt: 'stable.paddock' }],
          text: 'Langsam, nicht so schnell – Hafer ist schreckhaft. Das ist der dicke Braune da. Hallo, {player}!',
        },
        {
          when: [{ npcAt: ['market.sw', 'market.se', 'village.s', 'market.fountain_rest'] }],
          text: '{player}! Ich mach gerade meine Runde und sammle Neuigkeiten. Ein guter Bote weiß alles, bevor es passiert!',
        },
        { text: 'Hallo, {player}! Brauchst du einen Boten? Ich bin schnell. Na ja – für meine Beinlänge.' },
      ],
      options: hub(),
    },
    hub: {
      text: [
        { when: [AT_TAVERN], text: 'Noch was? Aber leise – Rosa hat Ohren wie ein Luchs.' },
        { text: 'Noch was? Frag ruhig, ich weiß fast alles. Und den Rest erfinde ich nicht – versprochen!' },
      ],
      options: hub(),
    },

    // ───────── Einmalige Reaktionen ─────────
    react_temple: {
      mood: 'happy',
      text: 'Die Lichter sind weg! Ich hab’s vom Heuboden aus gesehen – na ja, nicht gesehen, sie sind ja weg. Alle sagen, DU warst das! Ich hab’s Rhogar gleich erzählt, und er hat genickt. Zweimal!',
      options: hub(),
    },
    react_vex_gone: {
      mood: 'surprised',
      text: 'Die Gelehrte ist weg! Ganz früh über die Brücke, mit einem Bündel unterm Mantel, das sie keinen Augenblick losgelassen hat. Mir hat sie eine alte Silbermünze zugeworfen. Ich glaub, die ist verflucht. Oder sehr wertvoll. Oder beides!',
      options: hub(),
    },
    react_kept: {
      mood: 'surprised',
      text: 'Auf dem Markt sagen sie, du hast was aus der Warte mitgebracht und behalten. Darf ich’s sehen? Nein? Ist es verflucht? Ist es nur ein ganz kleines bisschen verflucht?',
      options: hub(),
    },
    react_goblin_camp: {
      mood: 'surprised',
      text: 'Du hast die Goblins im Wald verjagt?! Die echten?! Ich hab sie bis zum Heuboden kreischen hören! Wie viele waren es? Zehn? Zwanzig? Hatten sie Wolfsreiter? Rhogar sagt, Goblins reiten keine Wölfe – aber Rhogar hat auch noch nie einen Wolfsreiter gesehen, also woher will er das wissen?',
      options: hub(),
    },
    react_goblins_done: {
      mood: 'happy',
      text: [
        {
          when: [{ visited: 'dlg.pip.roads_goblins' }],
          text: 'Krummzahn ist weg, und der Ostweg ist wieder frei! Ich hab Rhogar gefragt, ob ich jetzt Ritter werde, weil ich dir von dem Karren erzählt hab. Er hat „Nein“ gesagt. Aber er hat gelächelt. Glaub ich. Bei Rhogar weiß man das nie.',
        },
        {
          text: 'Krummzahn ist weg, und der Ostweg ist wieder frei! Gestern kam ein Händler mit drei Maultieren durch, und ich durfte sie striegeln. Eins hat mich gebissen. Ein Ritter beklagt sich nicht. Ich hab mich auch nicht beklagt. Nur ein bisschen geweint.',
        },
      ],
      options: hub(),
    },
    react_till: {
      mood: 'happy',
      text: 'Till ist zurück! Er hat mir erzählt, wie du ihn aus dem Käfig geholt hast, und dabei so mit den Armen gefuchtelt, dass Graupe vor Schreck Aldrics zweiten Handschuh gefressen hat. Jetzt hat Aldric keine Handschuhe mehr. Aber Till ist wieder da!',
      options: hub(),
    },
    react_wolves: {
      mood: 'happy',
      text: 'Ida sagt, die Wölfe kommen nicht wieder! Ich wollte eigentlich selbst hin, mit meinem Holzschwert. Rosa hat mich im Stall eingesperrt. „Zu deinem eigenen Schutz“, sagt sie. Die Pferde fanden’s lustig.',
      options: hub(),
    },
    react_mead_done: {
      mood: 'happy',
      text: 'Du hast den Met gerettet! Berthold hat beim Zapfen gesungen, ich hab’s gehört. Es war furchtbar. Aber ein schönes Furchtbar!',
      options: hub(),
    },
    react_mead_sold: {
      mood: 'worried',
      text: 'Rosa sagt, ich soll mit dir nicht über Met reden. Also reden wir nicht über Met. … Worüber reden wir denn dann?',
      options: hub(),
    },
    react_letter: {
      mood: 'happy',
      text: 'Rhogar hat erzählt, dass du ihm Aldrics Brief gebracht hast. Ein echter Botengang, mit Siegel und allem! Ich bin kein bisschen neidisch. Nur ein ganz kleines bisschen.',
      options: hub(),
    },

    // ───────── Über Pip ─────────
    about: {
      mood: 'happy',
      text: 'Ich versorge die Pferde, trage Botschaften aus und weiß alles, was auf den Straßen los ist. Aber eines Tages werde ich Ritter! Oder wenigstens Bote des Grafen von Hohenstein, mit eigenem Pferd und einem Horn zum Blasen.',
      options: [{ text: 'Warum ausgerechnet Ritter?', goto: 'about_knight' }, BACK(), BYE()],
    },
    about_knight: {
      text: 'Weil Ritter Leuten helfen, die sich nicht selbst helfen können. Und weil sie Umhänge haben. Rosa sagt, Halblinge werden keine Ritter – aber Rhogar sagt, ein Ritter ist, wer hält, was er verspricht. Und das kann ich!',
      options: [{ text: 'Das klingt nach einem guten Anfang, Pip.', goto: 'hub' }, BYE()],
    },

    // ───────── Straßen & Gerüchte ─────────
    roads: {
      mood: 'thinking',
      text: 'Auf den Straßen? Nicht viel – das ist ja gerade das Seltsame. Der Westpass ist seit dem Steinschlag am Grauen Joch dicht, und die Straße nach Hohenstein wird ausgebessert. Seit Wochen ist keiner mehr durchgekommen außer der gehörnten Gelehrten.',
      options: [
        { text: 'Hast du Ida in letzter Zeit gesehen?', conditions: [MEAD_OPEN, { any: [{ quest: 'q_mead', status: 'active' }, { flag: 'met.ida' }] }], goto: 'roads_ida' },
        { text: 'Was weißt du über die Gelehrte?', conditions: [{ notFlag: 'vex.departed' }], goto: 'roads_vex' },
        { text: 'Ist es nachts sicher im Dorf?', goto: 'roads_night' },
        {
          text: 'Komm schon, Pip. Was hast du wirklich gehört?',
          conditions: [{ notVisited: 'dlg.pip.roads_goblins' }],
          requires: [talent('ueberreden')],
          effects: [xp('Pip zum Reden gebracht')],
          goto: 'roads_goblins',
        },
        {
          text: 'Hier, ein Apfel für deine Pferde. Und jetzt raus mit der Sprache.',
          conditions: [{ notVisited: 'dlg.pip.roads_goblins' }],
          requires: [{ cond: { hasItem: 'apple' }, reason: 'Du hast keinen Apfel dabei.' }],
          effects: [{ type: 'takeItem', item: 'apple' }],
          goto: 'roads_goblins',
        },
        { text: 'Was hast du am Ostweg gesehen?', conditions: [{ visited: 'dlg.pip.roads_goblins' }], goto: 'roads_goblins' },
        { text: 'Und sonst? Hast du noch mehr gehört?', conditions: [{ notVisited: 'dlg.pip.roads_goblins' }], goto: 'roads_shy' },
        BACK(),
        BYE(),
      ],
    },
    roads_goblins: {
      mood: 'smug',
      // Pips Bericht ersetzt das Spurenlesen am Karren (Weg ohne Talent zum Goblinlager)
      effects: [{ type: 'setFlag', flag: 'goblins.tracked' }],
      text: [
        {
          when: [GOBLINS_DONE],
          text: 'Na gut, jetzt darf ich’s ja erzählen: Am Ostweg, hinter der Weggabelung, lag Oswins Karren im Graben – überall kleine Fußspuren, wie von Kindern, aber mit Krallen. Goblins! Rhogar hat gesagt, ich soll niemandem Angst machen. Jetzt hat keiner mehr Angst. Wegen dir!',
        },
        {
          text: 'Na gut, aber du hast es nicht von mir! Am Ostweg, hinter der Weggabelung, liegt ein Karren im Graben – Oswins Karren, mit dem Till losgefahren ist! Überall kleine Fußspuren, wie von Kindern, aber mit Krallen. Goblins! Und die Spuren führen nach Norden in den Wald. Rhogar sagt, ich soll das nicht herumerzählen. Ich erzähl’s ja auch nicht herum. Nur dir.',
        },
      ],
      options: [BACK(), BYE()],
    },
    roads_shy: {
      mood: 'worried',
      text: 'Ich hab … nichts gehört. Gar nichts. Rhogar hat gesagt, ich soll nicht so viel tratschen, und ein Ritter hält sich an Befehle. Auch an langweilige. … Außer vielleicht, jemand bringt Hafer einen Apfel. Hafer liebt Äpfel. Und ich rede gern mit Leuten, die Hafer mögen.',
      options: [BACK(), BYE()],
    },
    roads_ida: {
      text: 'Nicht Ida, aber ihren Karren! Der steht schief auf dem Hofweg in Grünwiese, ein Rad ganz krumm, und der eiserne Beschlag ist mittendurch gebrochen. Ida hat geflucht wie ein Fuhrknecht – ich hab’s bis zur Feldstraße gehört.',
      options: [BACK(), BYE()],
    },
    roads_vex: {
      text: 'Sie heißt Vex. Jeden Mittag steht sie am Ostende der Brücke und liest in ihrem dicken Buch, nachmittags sitzt sie im Tempel. Gestern hat sie mich gefragt, wann Rhogar schlafen geht. Ich hab’s ihr nicht gesagt – ich weiß es nämlich selber nicht.',
      options: [BACK(), BYE()],
    },
    roads_night: {
      mood: 'happy',
      text: [
        {
          when: [{ flag: 'amulet.temple' }],
          text: 'Klar! Rhogar dreht jede Nacht mit der Laterne seine Runde, ab acht bis kurz vor Mitternacht – von der Weststraße über den Markt bis hinüber zum Mühlweg. Kein Dieb traut sich da raus. Und die blauen Lichter über dem Dämmerwald sind ja jetzt zum Glück weg.',
        },
        {
          text: 'Klar! Rhogar dreht jede Nacht mit der Laterne seine Runde, ab acht bis kurz vor Mitternacht – von der Weststraße über den Markt bis hinüber zum Mühlweg. Kein Dieb traut sich da raus. Nur vom Heuboden aus sieht man manchmal die blauen Lichter über dem Dämmerwald.',
        },
      ],
      options: [BACK(), BYE()],
    },

    // ───────── Rhogar ─────────
    rhogar: {
      mood: 'happy',
      text: 'Rhogar ist der tapferste Mann im ganzen Tal! Zwanzig Jahre im Heer des Grafen, und er hat noch nie ein Versprechen gebrochen, nicht ein einziges. Er hat mir gezeigt, wie man ein Schwert hält. Mit einem Besenstiel, aber es zählt.',
      options: [{ text: 'Wo finde ich Rhogar?', goto: 'rhogar_where' }, BACK(), BYE()],
    },
    rhogar_where: {
      text: 'Tagsüber steht er an der Brücke Wache, gleich beim Turm. Mittags macht er eine Runde über den Markt, und nachts läuft er mit der Laterne durchs Dorf. Ich weiß das, weil ich … äh, weil ich eben gut aufpasse.',
      options: [BACK(), BYE()],
    },
    letter: {
      text: 'Ein echter Botengang! Rhogar steht tagsüber an der Brücke, gleich beim Wachturm. Und denk dran: Boten rennen nicht, Boten schreiten. Na ja – außer, es brennt.',
      options: [BACK(), BYE()],
    },

    // ───────── Brakka ─────────
    brakka: {
      mood: 'happy',
      text: 'Brakka ist meine beste Freundin! Am ersten Tag hab ich sie gefragt, ob ihre Hauer beim Essen stören, und sie hat so laut gelacht, dass Sturmwind durchgegangen ist. Sie tut grimmig, aber sie hat geweint, als die alte Stute gestorben ist. Sag ihr bloß nicht, dass ich das erzählt hab!',
      options: [{ text: 'Was erzählt sie vom Söldnerlager?', goto: 'brakka_camp' }, BACK(), BYE()],
    },
    brakka_camp: {
      text: 'Nicht viel. Nur dass es dort nie warm war, nicht mal im Sommer – und dass sie hier zum ersten Mal einen Ofen hatte, den sie selbst anheizen durfte. Abends kommt sie zum Pferch, und wir füttern zusammen die Pferde.',
      options: [BACK(), BYE()],
    },

    // ───────── Schwertstunde (Kämpfer, Soldaten) ─────────
    lesson: {
      mood: 'surprised',
      text: 'WIRKLICH? Ein echter Krieger zeigt mir was? Rhogar zeigt mir nur, wie man richtig steht. Seit drei Wochen. Stehen! Ich kann inzwischen sehr gut stehen. Warte kurz, ich hol mein Holzschwert … So! Und jetzt?',
      options: [
        { text: 'Stehen ist das Wichtigste, Pip. Rhogar hat recht.', goto: 'lesson_stand' },
        { text: 'Knie locker, Klinge hoch, Blick auf die Schultern.', goto: 'lesson_swing' },
        BYE(),
      ],
    },
    lesson_stand: {
      mood: 'surprised',
      text: 'Du auch?! … Na gut. Wenn zwei echte Krieger dasselbe sagen, muss was dran sein. Ich steh dann mal weiter. Aber mit mehr Würde.',
      options: [BACK(), BYE()],
    },
    lesson_swing: {
      text: 'Knie locker … Klinge hoch … Blick auf die Schultern – nicht auf das Schwert! Uff! Ich hab Hafer getroffen. Ganz sanft! Er hat’s nicht mal gemerkt. Darf ich das Rhogar zeigen? Bitte sag, dass ich das Rhogar zeigen darf!',
      options: [BACK(), BYE()],
    },

    // ───────── Pferde & Apfel ─────────
    horses: {
      mood: 'happy',
      text: 'Das ist mein Reich! Hafer, der Dicke, Sturmwind, der Faule, und Graupe, die alles frisst, was nicht festgenagelt ist – einmal sogar Aldrics Hut. Ich striegle sie, füttere sie und erzähle ihnen Geschichten. Hafer mag die mit Drachen am liebsten.',
      options: [
        {
          text: 'Bekommen die drei auch Äpfel? Ich könnte selbst einen vertragen.',
          once: true,
          conditions: [{ notFlag: 'pip.gave_apple' }],
          effects: [
            { type: 'giveItem', item: 'apple', qty: 1 },
            { type: 'setFlag', flag: 'pip.gave_apple' },
          ],
          goto: 'horses_apple',
        },
        BACK(),
        BYE(),
      ],
    },
    horses_apple: {
      text: 'Eigentlich sind die für die Pferde. Aber hier, nimm einen – Hafer ist sowieso schon kugelrund, und Graupe hatte heute schon Aldrics Handschuh.',
      options: [{ text: 'Danke, Pip!', goto: 'hub' }, BYE()],
    },

    // ───────── Drachengeborene Spieler ─────────
    dragon: {
      mood: 'surprised',
      text: 'Wirklich? Also: Wie alt wirst du? Kannst du fliegen? Nicht? Auch nicht ein bisschen? Rhogar beantwortet immer nur eine Frage am Tag, und meistens mit „Nein“.',
      options: [
        { text: 'Fliegen nicht. Aber Feuer speien, das kann ich.', goto: 'dragon_fire' },
        { text: 'Eine Frage am Tag klingt vernünftig, Pip.', goto: 'hub' },
        BYE(),
      ],
    },
    dragon_fire: {
      mood: 'surprised',
      text: 'WIRKLICH? Nein, warte – nicht hier, nicht im Stall! Rosa bringt mich um, und Hafer erst recht. Später. Draußen. Versprochen?',
      options: [{ text: 'Versprochen.', goto: 'hub' }, BYE()],
    },
  },
};
