import type { Condition, DialogDef, DialogOption } from '../types';
import { atStage } from '../quests';
import { race, talent, xp } from './hurdles';

/**
 * Oswin Kesselflick – gnomischer Gemischtwarenhändler. Handel, Angebot für das Metfass (Ende „sold“).
 * Auftraggeber von q_prisoner (Neffe Till). Nachlass von 10 % (oswin.haggled, einmalig) über [Überreden]
 * („Stammkunde“), [Täuschen] („Steuerprüfer des Grafen“ – mit Goblin-Hinweis) oder [Gnome] (unter Landsleuten);
 * ohne Talent bleibt der Dankbarkeitspreis nach q_prisoner. Verkauft Funkenpulver, Rauchkugeln und Fackeln.
 * Eigene Flags: oswin.haggled (Händler-Modifikator), q_prisoner.reported.
 */
const D = 'dlg.oswin';
/** abends am Tisch im Goldenen Krug */
const AT_TAVERN: Condition = { npcAt: 'tavern.seat4' };
/** hinter dem Tresen im eigenen Laden */
const AT_STORE: Condition = { npcAt: 'store.counter' };
const CAN_HAGGLE = [{ notFlag: 'oswin.haggled' }];

const HUB: DialogOption[] = [
  {
    text: 'Was ist mit dem Fass?',
    conditions: [...atStage('q_mead', 'deliver_barrel'), { hasItem: 'mead_barrel' }],
    goto: 'mead_offer',
  },
  // ── Quest „Verschollen im Stollen“ ──
  {
    text: 'Till ist frei! Er ist auf dem Heimweg.',
    conditions: atStage('q_prisoner', 'return'),
    effects: [
      { type: 'setFlag', flag: 'q_prisoner.reported' },
      { type: 'completeQuest', quest: 'q_prisoner' },
    ],
    goto: 'till_thanks',
  },
  {
    text: 'Ich habe Till aus dem alten Silberstollen befreit.',
    conditions: [{ quest: 'q_prisoner', status: 'notStarted' }, { flag: 'till.freed' }],
    effects: [
      { type: 'setFlag', flag: 'till.found' },
      { type: 'setFlag', flag: 'q_prisoner.reported' },
      { type: 'startQuest', quest: 'q_prisoner' },
      { type: 'completeQuest', quest: 'q_prisoner' },
    ],
    goto: 'till_thanks_surprise',
  },
  { text: 'Und wie geht es dir selbst, Oswin?', conditions: [{ quest: 'q_prisoner', status: 'notStarted' }, { notFlag: 'till.freed' }], goto: 'till_worry' },
  { text: 'Wegen Till …', conditions: atStage('q_prisoner', 'search', 'free'), goto: 'till_progress' },
  // ── Handel ──
  { text: 'Zeig mir deine Waren.', effects: [{ type: 'openTrade', merchant: 'merchant.general' }] },
  { text: 'Lässt sich über deine Preise reden?', conditions: CAN_HAGGLE, goto: 'haggle' },
  { text: 'Hast du Eisenbarren?', conditions: atStage('q_mead', 'get_fitting'), goto: 'iron' },
  { text: 'Wie laufen die Geschäfte?', goto: 'business' },
  { text: 'Was ist das für eine Maschine da hinten?', conditions: [AT_STORE], goto: 'machine' },
  { text: 'Du und Berthold – was ist da los?', conditions: [{ flag: 'met.berthold' }], goto: 'berthold' },
  { text: 'Kennst du die Gelehrte, Vex?', conditions: [{ flag: 'met.vex' }], goto: 'vex' },
  { text: 'Deine Türschlösser taugen nichts, Oswin.', conditions: [{ class: 'rogue' }, AT_STORE, { notVisited: `${D}.locks` }], goto: 'locks' },
  { text: 'Was hast du für Abenteurer im Regal?', conditions: [AT_STORE], goto: 'adventure_goods' },
  { text: 'Was führst du für Leute, die viel unterwegs sind?', conditions: [{ not: AT_STORE }], goto: 'adventure_goods' },
  { text: 'Bis später, Oswin.' },
];

export const dialog: DialogDef = {
  id: D,
  npc: 'oswin',
  entries: [{ when: [{ notFlag: 'met.oswin' }], node: 'first' }, { node: 'start' }],
  nodes: {
    first: {
      mood: 'happy',
      text: [
        {
          when: [{ race: 'gnome' }],
          text: '{Ein Gnom|Eine Gnomin}! Endlich jemand, der nicht auf meinen Tresen herabschaut! Oswin Kesselflick, Gemischtwaren aller Art. Für Landsleute gelten dieselben Preise wie für alle – aber mit Lächeln.',
        },
        {
          when: [AT_TAVERN],
          text: 'Ein neues Gesicht! Oswin Kesselflick, Gemischtwaren aller Art. Der Laden hat zwar Feierabend, aber für ein gutes Geschäft bin ich nie zu müde.',
        },
        {
          when: [AT_STORE],
          text: 'Kundschaft! Herein, herein! Oswin Kesselflick, Gemischtwaren aller Art – von Kerzen bis Kettenhemd. Na gut, Kettenhemden hat Thorgrim. Aber Kerzen! Was suchst du?',
        },
        {
          text: 'Ein neues Gesicht! Oswin Kesselflick, Gemischtwaren aller Art – von Kerzen bis Kettenhemd. Na gut, Kettenhemden hat Thorgrim. Aber Kerzen! Mein Laden steht gleich nordöstlich vom Markt. Was suchst du?',
        },
      ],
      options: HUB,
    },
    start: {
      mood: 'happy',
      text: [
        {
          when: [...atStage('q_mead', 'deliver_barrel'), { hasItem: 'mead_barrel' }],
          text: 'Moment, Moment! Ist das, was ich glaube? Ein ganzes Fass Grünwiese-Met? Lass mich nur mal schnuppern …',
        },
        {
          when: atStage('q_prisoner', 'return'),
          text: '{player}! Du siehst aus wie jemand mit Neuigkeiten. Gute Neuigkeiten? Sag, dass es gute Neuigkeiten sind.',
        },
        {
          when: [{ flag: 'oswin.grateful' }, AT_STORE],
          text: '{player}! Mein Lieblingskunde – und diesmal meine ich es ernst! Till, einen Stuhl für unseren Ehrengast! … Ach, er ist auf dem Markt. Dann hol ich ihn selbst. Nein, warte – ich hab ja gar keinen Stuhl.',
        },
        {
          when: atStage('q_prisoner', 'search', 'free'),
          text: 'Hast du … nein? Noch nichts von Till? Schon gut. Schon gut. Was brauchst du? Ich muss mich ablenken.',
        },
        {
          when: [{ flag: 'berthold.angry' }],
          text: '{player}, mein Geschäftspartner! Der Met verkauft sich prächtig. Berthold grüßt übrigens nicht mehr zurück, aber das hat er früher auch selten getan.',
        },
        {
          when: [{ flag: 'oswin.grateful' }],
          text: '{player}! Mein Lieblingskunde – und diesmal meine ich es ernst! Was darf’s sein?',
        },
        {
          when: [AT_TAVERN],
          text: 'Ah, {player}! Setz dich, aber erwarte nicht, dass ich die Runde zahle. Der Laden ist zu – aber für ein Geschäft bin ich nie zu müde.',
        },
        { text: '{player}! Mein Lieblingskunde – zumindest heute. Was darf’s sein?' },
      ],
      options: HUB,
    },
    hub: {
      text: 'Sonst noch ein Wunsch? Wünsche kosten bei mir übrigens nichts – nur Waren.',
      options: HUB,
    },

    // ── Angebot für das Metfass ──
    mead_offer: {
      mood: 'smug',
      text: 'Hör zu. Was zahlt dir Berthold für das Fass – dreißig, fünfunddreißig? Ich gebe dir siebzig. Sieb-zig! Bar auf die Hand. Der Met geht nach Hohenstein, sobald die Straße frei ist, und Berthold … nun, Berthold wird es überleben.',
      options: [
        {
          text: 'Abgemacht. Siebzig Gold, und das Fass gehört dir.',
          conditions: atStage('q_mead', 'deliver_barrel'),
          requires: [{ cond: { hasItem: 'mead_barrel' }, reason: 'Du hast das Fass nicht dabei.' }],
          effects: [
            { type: 'takeItem', item: 'mead_barrel' },
            { type: 'completeQuest', quest: 'q_mead', ending: 'sold' },
          ],
          goto: 'mead_sold',
        },
        { text: 'Nein. Das Fass gehört Berthold.', goto: 'mead_refused' },
        { text: 'Ich überlege es mir.', goto: 'hub' },
      ],
    },
    mead_sold: {
      mood: 'happy',
      text: 'Ein Vergnügen, mit dir Geschäfte zu machen! Hier, siebzig, zweimal nachgezählt. Und, äh … falls Berthold fragt: Du hast mich nie gesehen.',
      options: [{ text: 'Ich habe dich nie gesehen.', goto: 'hub' }],
    },
    mead_refused: {
      mood: 'smug',
      text: 'Ehrlich, treu und arm. Na gut, na gut. Das Angebot steht, solange du das Fass durch die Gegend schleppst.',
      options: [{ text: 'Dann eben arm.', goto: 'hub' }],
    },

    // ── Quest: Verschollen im Stollen ──
    till_worry: {
      mood: 'worried',
      text: 'Mir? Blendend! … Nein. Gar nicht. Ich rechne die ganze Zeit. Zwölf Tage. So lange braucht man nicht nach Hohenstein, nicht einmal mit meinem Karren und einem lahmen Maultier. Till, mein Neffe, ist mit einer Ladung Kerzen und Eisenwaren über den Ostweg los. Gestern kam ein Brief vom Händler in Hohenstein: Wo bleibt die Ware? Die Ware! Als ob mich die Ware kümmert.',
      options: [
        { text: 'Ich suche nach ihm.', conditions: [{ quest: 'q_prisoner', status: 'notStarted' }], effects: [{ type: 'startQuest', quest: 'q_prisoner' }], goto: 'till_accepted' },
        { text: 'Erzähl mir von Till.', goto: 'till_about' },
        { text: 'Das tut mir leid. Im Moment kann ich nicht helfen.', goto: 'hub' },
      ],
    },
    till_about: {
      mood: 'sad',
      text: 'Meine Schwester hat ihn als Säugling aus einem Weidenkorb am Silberlauf gezogen. Darum ist er einen Kopf größer als die ganze Familie und doppelt so ungeschickt. Aber er rechnet wie ein Gnom, liest wie ein Schreiber und verkauft Kerzen, als wären es Sterne. Er wird einmal einen besseren Laden führen als ich. Sag ihm das nie.',
      options: [
        { text: 'Ich finde ihn, Oswin.', conditions: [{ quest: 'q_prisoner', status: 'notStarted' }], effects: [{ type: 'startQuest', quest: 'q_prisoner' }], goto: 'till_accepted' },
        { text: 'Ich überlege es mir.', goto: 'hub' },
      ],
    },
    till_accepted: {
      mood: 'surprised',
      text: 'Wirklich? Du … gut. Gut! Er ist über den Ostweg, hinter der Brücke an der Weggabelung nach Osten. Groß, Sommersprossen, eine Wollmütze, die er nie abnimmt. Und wenn du ihn findest, sag ihm … sag ihm, der Karren ist mir egal.',
      options: [{ text: 'Ich mache mich auf den Weg.', goto: 'hub' }],
    },
    till_progress: {
      text: [
        {
          when: atStage('q_prisoner', 'free'),
          text: 'Du hast ihn gefunden? In einem KÄFIG? Bei Goblins? … Hol ihn da raus. Ich zahle, was du willst. Na ja – beinahe, was du willst. Aber hol ihn raus!',
        },
        {
          when: [{ flag: 'goblins.tracked' }],
          text: 'Goblinspuren am Karren? Mein Karren? Bei allen Zahnrädern … Wenn diese Biester ihm etwas angetan haben, dann … dann verkaufe ich ihnen nie wieder etwas. Nie wieder! Bitte, finde ihn.',
        },
        {
          text: 'Noch keine Spur? Pip sagt, auf dem Ostweg liege ein umgestürzter Karren im Graben. Wenn das meiner ist … Bitte beeil dich.',
        },
      ],
      options: [{ text: 'Ich bleibe dran.', goto: 'hub' }],
    },
    till_thanks: {
      mood: 'happy',
      text: 'Er ist … er ist frei? Er kommt nach Hause? Bei allen Zahnrädern … Entschuldige, mir ist etwas ins Auge geflogen. Ein Staubkorn. Ein sehr großes. Hier – fünfzig Gold, ohne Feilschen. Und solange ich lebe, zahlst du in diesem Laden Dankbarkeitspreise.',
      options: [{ text: 'Gern geschehen, Oswin.', goto: 'hub' }],
    },
    till_thanks_surprise: {
      mood: 'surprised',
      text: 'Du hast WAS? Till war bei den Goblins, und du hast ihn rausgeholt, ohne dass ich dich darum gebeten hab? Ich … ich wollte heute Abend zu Rhogar gehen, ich schwöre es! Hier, fünfzig Gold, und ab sofort Dankbarkeitspreise. Ich muss mich setzen. Auf den Tresen. Egal.',
      options: [{ text: 'Er ist wohlauf, Oswin.', goto: 'hub' }],
    },

    // ── Feilschen ──
    haggle: {
      mood: 'surprised',
      text: 'Über Preise reden? Mit MIR? Ha! Das ist, als wolltest du mit dem Silberlauf über die Fließrichtung reden. … Na gut. Ich höre.',
      options: [
        {
          text: 'Ich kaufe viel. Stammkunden verdienen einen Nachlass.',
          conditions: CAN_HAGGLE,
          requires: [talent('ueberreden')],
          effects: [{ type: 'setFlag', flag: 'oswin.haggled' }, xp('Oswin heruntergehandelt')],
          goto: 'haggle_ok',
        },
        {
          text: 'Steuerprüfung im Auftrag des Grafen. Deine Bücher, bitte.',
          conditions: CAN_HAGGLE,
          requires: [talent('taeuschen')],
          effects: [{ type: 'setFlag', flag: 'oswin.haggled' }, xp('Oswin hereingelegt')],
          goto: 'inspector_ok',
        },
        {
          text: 'Unter Gnomen feilscht man doch nicht – man rechnet.',
          conditions: CAN_HAGGLE,
          requires: [race('gnome')],
          effects: [{ type: 'setFlag', flag: 'oswin.haggled' }],
          goto: 'haggle_gnome',
        },
        { text: 'Deine Preise sind zu hoch, Oswin. Einfach zu hoch.', conditions: CAN_HAGGLE, goto: 'haggle_no' },
        { text: 'Schon gut.', goto: 'hub' },
      ],
    },
    haggle_ok: {
      mood: 'thinking',
      text: 'Stammkunde … Stammkunde! Du hast recht, verflixt. Wer bei mir kauft, soll wiederkommen, und wer wiederkommt, soll nicht zu Berthold überlaufen. Zehn Prozent. Aber erzähl’s niemandem, sonst will das ganze Dorf feilschen.',
      options: [{ text: 'Abgemacht.', goto: 'hub' }],
    },
    inspector_ok: {
      mood: 'worried',
      text: 'Steu… Steuern? Jetzt? Aber – die Bücher sind … beim Buchbinder! Und überhaupt, wie soll ich Steuern zahlen, wenn auf dem Ostweg die Goblins jeden Karren plündern? Eine ganze Bande, mit einem Anführer, der Krummzahn heißt! Rhogar sucht seit Wochen Freiwillige. Hier – zehn Prozent Nachlass für die Krone, ja? Als … Zeichen meiner Steuerfreude.',
      options: [{ text: 'Ich werde es dem Grafen berichten.', goto: 'hub' }],
    },
    haggle_gnome: {
      text: 'Rechnen! Endlich sagt’s mal einer! Drei Kerzen zu vier, macht zwölf, abzüglich Landsmannschaft, Zahnradbruderschaft und einem Lächeln … zehn Prozent. Und keinen Kupferling weniger, sonst rechne ich noch mal nach, und dann wird’s teurer.',
      options: [{ text: 'Abgemacht, Landsmann.', goto: 'hub' }],
    },
    haggle_no: {
      mood: 'angry',
      text: 'Zu hoch? Zu HOCH? Ich bezahle Lagerkosten, Wegzoll, Mäusegift und meine Nerven! … Na gut, ein Geheimnis: Wer mir einen Gefallen tut, bekommt bei mir Dankbarkeitspreise. Große Gefallen, große Dankbarkeit. Bis dahin: Preise wie angeschlagen.',
      options: [{ text: 'Ich merk’s mir.', goto: 'hub' }],
    },

    // ── Themen ──
    iron: {
      text: 'Eisen? Drei Barren hab ich da, aus Hohenstein – na ja, aus der Zeit vor dem Steinschlag. Sonst schau mal hinter Thorgrims Schmiede, da liegt manchmal was herum. Und Jasper erzählt, am Fluss südlich seiner Hütte sei eine Kiste angeschwemmt worden.',
      options: [
        { text: 'Dann zeig mir deine Barren.', effects: [{ type: 'openTrade', merchant: 'merchant.general' }] },
        { text: 'Danke für den Tipp.', goto: 'hub' },
      ],
    },
    business: {
      mood: 'sad',
      text: [
        {
          when: [{ flag: 'berthold.angry' }],
          text: 'Seit dem Met? Blendend! Die Flaschen mit „Kesselflicks Honigtrunk“ stehen schon bereit, sobald die Straße frei ist. Ich hab sogar ein Etikett gemalt. Mit Biene.',
        },
        {
          when: [{ quest: 'q_goblins', status: 'completed' }],
          text: 'Besser! Seit die Goblins fort sind, kommen wieder Karren über den Ostweg. Gestern drei Kisten Pfeffer, heute ein Fass Lampenöl. Ich könnte vor Freude tanzen. Ich tue es nicht. Aber ich könnte.',
        },
        {
          text: 'Schlecht! Grauenhaft! Der Westpass zu, die Straße nach Hohenstein kaputt, keine Händler, keine Ware. Ich verkaufe inzwischen Dinge, die ich den Leuten letzten Monat abgekauft habe. Zum doppelten Preis – irgendwer muss ja die Lagerkosten tragen.',
        },
      ],
      options: [
        { text: 'Du verkaufst den Leuten ihre eigenen Sachen?', goto: 'business2' },
        { text: 'Und was ist mit dem Ostweg?', conditions: [{ quest: 'q_goblins', status: ['notStarted', 'active'] }], goto: 'east_road' },
        { text: 'Verstehe.', goto: 'hub' },
      ],
    },
    business2: {
      text: 'Gereinigt, sortiert und liebevoll ins Regal gestellt! Das nennt man Mehrwert. Wendel hat letzte Woche seine eigene Mütze zurückgekauft und sich bedankt, dass ich sie gefunden habe.',
      options: [{ text: 'Du bist unglaublich.', goto: 'hub' }],
    },
    east_road: {
      mood: 'worried',
      text: 'Der Ostweg? Der ist schlimmer als der Pass! Goblins, eine ganze Bande. Sie überfallen jeden Karren, der nach Hohenstein will, und ihr Anführer nennt sich Krummzahn. Rhogar an der Brücke sucht jemanden, der die Bande aufspürt – am Wachturm hängt sogar eine Kopfgeldtafel. Wenn du mich fragst: Wer das erledigt, bekommt bei mir Rabatt. Na ja. Vielleicht.',
      options: [{ text: 'Ich rede mit Rhogar.', goto: 'hub' }],
    },
    machine: {
      mood: 'happy',
      text: 'Ah, du hast sie bemerkt! Der Kesselflick’sche Apfelschäler, Modell sieben. Kurbel, Zahnrad, Messer – zack, geschälter Apfel! Theoretisch. Praktisch schält er bisher vor allem Ärmel.',
      options: [
        { text: 'Modell sieben? Was wurde aus den anderen sechs?', goto: 'machine2' },
        { text: 'Viel Glück damit.', goto: 'hub' },
      ],
    },
    machine2: {
      text: 'Eins bis drei: Feuer. Vier hat Berthold beleidigt, frag nicht wie. Fünf und sechs liegen bei Thorgrim im Altmetall. Er sagt, die Zahnräder seien „fast ordentlich“. Aus seinem Mund ist das ein Ritterschlag!',
      options: [
        { text: 'Du bewunderst Thorgrim, oder?', goto: 'thorgrim' },
        { text: 'Faszinierend.', goto: 'hub' },
      ],
    },
    thorgrim: {
      text: 'Bewundern? Ich? Unsinn! … Na gut. Seine Scharniere quietschen nicht, seine Klingen biegen sich nicht, und seine Preise sind fast so frech wie meine. Und erzähl’s bloß nicht seinem Lehrling – die Orkin lacht schon jetzt über meine Zahnräder.',
      options: [{ text: 'Mein Mund ist versiegelt.', goto: 'hub' }],
    },
    adventure_goods: {
      text: 'Für Abenteurer? Ha! Fackeln – halten Spinnen auf Abstand und alte Stollen hell. Funkenpulver aus Hohenstein – ein Wurf, ein Zischen, und jedes Tier im Umkreis rennt, als hätte es Oswins Preise gesehen. Rauchkugeln – Puff, und keiner weiß mehr, wo du hin bist. Und Diebeswerkzeug, nur für Schlossreparaturen, versteht sich. Alles in Kesselflick’scher Qualität!',
      options: [
        { text: 'Zeig her.', effects: [{ type: 'openTrade', merchant: 'merchant.general' }] },
        { text: 'Vielleicht später.', goto: 'hub' },
      ],
    },
    berthold: {
      mood: 'smug',
      text: 'Berthold? Ein ehrlicher Mann mit unehrlichen Preisen! Sechs Gold für einen Eintopf – Rosas Eintopf, wohlgemerkt, er rührt nur um. Ich sag ihm das jeden Abend bei einem Krug. Den er mir natürlich berechnet.',
      options: [{ text: 'Klingt nach echter Freundschaft.', goto: 'hub' }],
    },
    vex: {
      text: [
        {
          when: [{ flag: 'vex.departed' }],
          text: 'Die Gelehrte ist abgereist. Hat mir zum Abschied ihre Kerzenstummel geschenkt. Die hatte ich ihr natürlich vorher verkauft. Eine Kundin wie aus dem Bilderbuch – ich vermisse sie jetzt schon.',
        },
        {
          text: 'Vex! Eine Dame mit Geschmack und – noch wichtiger – mit Silber. Sie hat mir sämtliche Kerzen abgekauft, drei Seile und einen Spiegel. Wozu eine Gelehrte drei Seile braucht? Ich frage nicht. Wer bar zahlt, stellt die Fragen.',
        },
      ],
      options: [{ text: 'Sehr diskret von dir.', goto: 'hub' }],
    },
    locks: {
      text: 'Wie bitte?! Diese Schlösser sind Kesselflick’sche Spezialanfertigungen mit doppelter Zuhaltung! … Du hast es schon ausprobiert, oder? Du hast es ausprobiert. Bei allen Zahnrädern. Weißt du was? Ich verkaufe dir ein Diebeswerkzeug, und du verrätst mir, wie du es gemacht hast. Für Schlossreparaturen, natürlich. Nur für Reparaturen.',
      options: [
        { text: 'Zeig mir das Werkzeug.', effects: [{ type: 'openTrade', merchant: 'merchant.general' }] },
        { text: 'Ein Meister verrät seine Tricks nicht.', goto: 'hub' },
      ],
    },
  },
};
