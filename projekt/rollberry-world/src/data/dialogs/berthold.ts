import type { DialogDef, DialogOption, TextVariant } from '../types';
import { atStage } from '../quests';
import { gold, klass, stat, talent, xp } from './hurdles';

/**
 * Berthold Krugmann – Wirt des Goldenen Krugs. Auftraggeber von q_mead, Zimmer, Essen, Gerüchte.
 * Talente statt Würfel: Zimmerpreis herunterhandeln ([Überreden] oder [Kraft 3] – Fässer schleppen; einmalig,
 * berthold.haggled), Vex' Silbermünzen ([Menschenkenntnis] oder eine Runde für 3 Gold), abendliche Auftritte
 * (jede Figur darf singen, der Lohn richtet sich nach dem Talent Auftreten; einmal pro Abend über das
 * Tagesflag daily.berthold_show – das Spiel löscht daily.* beim Tageswechsel, zusätzlich wird die Bühne frei,
 * sobald man Berthold tagsüber anspricht). Gerüchte über Goblins, Wölfe, Till und die Untoten.
 * Eigene Flags: berthold.room_discount (halber Zimmerpreis, wird beim Mieten verbraucht), berthold.haggled,
 * rumor.vex_coins, daily.berthold_show.
 */
const D = 'dlg.berthold';
const seen = (node: string) => `${D}.${node}`;
const NIGHT = { any: [{ hour: [22, 24] as [number, number] }, { hour: [0, 6] as [number, number] }] };
/** Auftritte im Schankraum: abends */
const SHOW_TIME = { hour: [18, 23] as [number, number] };
const SHOW_DONE = { flag: 'daily.berthold_show' };
const DISCOUNT = { flag: 'berthold.room_discount' };
const NO_DISCOUNT = { notFlag: 'berthold.room_discount' };
const GOBLINS_GONE = { any: [{ flag: 'goblins.parley_fled' }, { flag: 'goblins.parley_paid' }] };
const WOLVES_GONE = { any: [{ flag: 'wolves.calmed' }, { flag: 'wolves.driven_off' }] };

/** Halber Zimmerpreis nach erfolgreichem Handeln (Flag wird beim Mieten verbraucht) */
const ROOM_DISCOUNTED: DialogOption[] = [
  {
    text: 'Abgemacht. (5 Gold)',
    conditions: [{ notFlag: 'berthold.angry' }, { notFlag: 'tavern.regular' }, DISCOUNT],
    requires: [gold(5)],
    effects: [
      { type: 'clearFlag', flag: 'berthold.room_discount' },
      { type: 'service', service: 'rest', cost: 5 },
    ],
  },
  {
    text: 'Abgemacht. (4 Gold)',
    conditions: [{ notFlag: 'berthold.angry' }, { flag: 'tavern.regular' }, DISCOUNT],
    requires: [gold(4)],
    effects: [
      { type: 'clearFlag', flag: 'berthold.room_discount' },
      { type: 'service', service: 'rest', cost: 4 },
    ],
  },
];

/** Begrüßung nach dem ersten Gespräch (geteilt von start und start_new_day) */
const START_TEXT: TextVariant[] = [
  {
    when: [{ flag: 'berthold.angry' }],
    text: 'Ah. Du. Was willst du – außer mir noch mal in den Rücken zu fallen? Die Preise für dich sind gestiegen, nur damit das klar ist.',
  },
  {
    when: [...atStage('q_mead', 'deliver_barrel'), { hasItem: 'mead_barrel' }],
    text: 'Bei allen Fässern – ist das etwa …? Ich rieche Grünwiese-Met! Komm her, komm her!',
  },
  {
    when: [{ flag: 'tavern.regular' }],
    text: '{player}! Mein liebster Stammgast! Setz dich, der Met ist kühl und Rosa hat Eintopf auf dem Feuer.',
  },
  {
    when: [{ level: 4 }],
    text: 'Platz da, Platz da – da kommt ja unsere Legende! Die Kinder spielen auf dem Markt schon „{player} gegen die Ungeheuer“, und keiner will das Ungeheuer sein. Was darf’s sein?',
  },
  {
    when: [{ quest: 'q_mead', status: 'active' }],
    text: 'Na, gibt’s Neuigkeiten vom Hof? Meine Gäste fragen schon nach dem Met, und mir gehen langsam die Ausreden aus.',
  },
  {
    when: [{ npcAt: 'tavern.floor2' }],
    text: 'Früh auf den Beinen, was? Ich fege noch – pass auf deine Füße auf. Der Ausschank ist trotzdem offen.',
  },
  {
    when: [NIGHT],
    text: 'Spät geworden, hm? Für ein Bett und einen Schlummertrunk ist es nie zu spät.',
  },
  { text: 'Ah, {player}! Schön, dich wiederzusehen. Was darf’s sein?' },
];

const HUB: DialogOption[] = [
  // ── Quest „Met für den Goldenen Krug“ ──
  {
    text: 'Hier ist dein Fass Honigmet von Hof Grünwiese.',
    conditions: atStage('q_mead', 'deliver_barrel'),
    requires: [{ cond: { hasItem: 'mead_barrel' }, reason: 'Du hast das Fass nicht dabei.' }],
    effects: [
      { type: 'takeItem', item: 'mead_barrel' },
      { type: 'setFlag', flag: 'q_mead.delivered' },
      { type: 'completeQuest', quest: 'q_mead', ending: 'delivered' },
    ],
    goto: 'mead_thanks',
  },
  { text: 'Wie laufen die Geschäfte im Krug?', conditions: [{ quest: 'q_mead', status: 'notStarted' }], goto: 'mead_offer' },
  { text: 'Wegen deines Mets …', conditions: atStage('q_mead', 'ask_ida', 'get_fitting', 'bring_fitting'), goto: 'mead_progress' },
  {
    text: 'Es tut mir leid, das mit dem Met.',
    conditions: [{ flag: 'berthold.angry' }, { notVisited: seen('angry_sorry') }],
    goto: 'angry_sorry',
  },
  // ── Dienste ──
  { text: 'Was geben Küche und Keller heute her?', effects: [{ type: 'openTrade', merchant: 'merchant.tavern' }] },
  { text: 'Ich brauche ein Zimmer für die Nacht.', goto: 'room' },
  { text: 'Darf ich heute Abend für deine Gäste spielen?', conditions: [SHOW_TIME, { not: SHOW_DONE }], goto: 'stage' },
  { text: 'Noch ein Lied für deine Gäste?', conditions: [SHOW_TIME, SHOW_DONE], goto: 'stage_done' },
  // ── Gerüchte (jeweils nur eine Variante sichtbar) ──
  { text: 'Was gibt es Neues im Dorf?', conditions: [{ notVisited: seen('rumor_lights') }], goto: 'rumor_lights' },
  {
    text: 'Was gibt es Neues im Dorf?',
    conditions: [{ visited: seen('rumor_lights') }, { notVisited: seen('rumor_herbs') }],
    goto: 'rumor_herbs',
  },
  {
    text: 'Was gibt es Neues im Dorf?',
    conditions: [{ visited: seen('rumor_herbs') }, { notVisited: seen('rumor_vex') }],
    goto: 'rumor_vex',
  },
  {
    text: 'Was gibt es Neues im Dorf?',
    conditions: [{ visited: seen('rumor_vex') }, { notVisited: seen('rumor_pass') }],
    goto: 'rumor_pass',
  },
  {
    text: 'Was gibt es Neues im Dorf?',
    conditions: [{ visited: seen('rumor_pass') }, { notVisited: seen('rumor_road') }],
    goto: 'rumor_road',
  },
  { text: 'Was gibt es Neues im Dorf?', conditions: [{ visited: seen('rumor_road') }], goto: 'rumor_more' },
  // ── Themen ──
  { text: 'Erzähl mir vom Goldenen Krug.', goto: 'tavern' },
  { text: 'Wer ist hier im Dorf wichtig?', goto: 'people' },
  { text: 'Bis später, Berthold.' },
];

export const dialog: DialogDef = {
  id: D,
  npc: 'berthold',
  entries: [
    { when: [{ notFlag: 'met.berthold' }], node: 'first' },
    // Rückfallebene für Tagesflags: Wer Berthold tagsüber anspricht, findet die Bühne für den Abend wieder frei.
    { when: [SHOW_DONE, { hour: [5, 18] }], node: 'start_new_day' },
    { node: 'start' },
  ],
  nodes: {
    first: {
      mood: 'happy',
      text: [
        {
          when: [{ hasItem: 'mead_barrel' }],
          text: 'Bei allen Fässern – ist das etwa …? Ich rieche Grünwiese-Met! {Fremder|Fremde}, wer du auch bist: Komm her, komm her! Berthold Krugmann, Wirt des Goldenen Krugs.',
        },
        {
          when: [{ race: 'dwarf' }],
          text: '{Ein Zwerg|Eine Zwergin}! Thorgrim wird sich freuen – oder knurren, bei ihm weiß man das nie so genau. Willkommen im Goldenen Krug! Berthold Krugmann, Wirt. Was darf’s sein?',
        },
        {
          when: [{ race: 'dragonborn' }],
          text: 'Willkommen – und Vorsicht mit dem Kopf am Türbalken! Rhogar hat ihn schon zweimal angeknackst. Berthold Krugmann, Wirt des Goldenen Krugs. Was darf’s sein?',
        },
        {
          when: [{ race: 'orc' }],
          text: 'Willkommen im Goldenen Krug! Keine Sorge, hier wird jeder bedient, der zahlt und die Möbel heil lässt. Berthold Krugmann mein Name. Was darf’s sein?',
        },
        {
          when: [{ race: 'halfling' }],
          text: 'Willkommen im Goldenen Krug! Rosa in der Küche wird sich freuen, endlich mal wieder jemanden vom Hügelvolk zu bekochen. Berthold Krugmann, Wirt. Was darf’s sein?',
        },
        {
          text: 'Willkommen im Goldenen Krug, {Fremder|Fremde}! Berthold Krugmann – Wirt, Zapfer und Hüter der besten Gerüchte diesseits der Berge. Was darf’s sein?',
        },
      ],
      options: HUB,
    },
    start: {
      mood: 'happy',
      text: START_TEXT,
      options: HUB,
    },
    start_new_day: {
      mood: 'happy',
      effects: [{ type: 'clearFlag', flag: 'daily.berthold_show' }],
      text: START_TEXT,
      options: HUB,
    },
    hub: {
      text: [
        { when: [{ flag: 'berthold.angry' }], text: 'Sonst noch was?' },
        { text: 'Noch etwas, oder darf ich wieder Krüge polieren?' },
      ],
      options: HUB,
    },

    // ── Zimmer ──
    room: {
      text: [
        {
          when: [{ flag: 'berthold.angry' }],
          text: 'Ein Zimmer? Für dich fünfzehn Gold. Aufschlag für Leute, die anderer Leute Met verscherbeln. Geweckt wird um sieben.',
        },
        {
          when: [DISCOUNT],
          text: 'Abgemacht ist abgemacht: Für dich heute zum halben Preis. Aber erzähl’s nicht Oswin, sonst will der auch feilschen.',
        },
        {
          when: [{ flag: 'tavern.regular' }],
          text: 'Für meinen Stammgast? Acht Goldstücke, frische Laken und Rosas Frühstücksbrot obendrein. Geweckt wird um sieben.',
        },
        {
          text: 'Das Gästezimmer liegt hinten rechts: ein weiches Bett, eine Truhe und kein Fenster, das zieht. Zehn Goldstücke die Nacht, geweckt wird um sieben.',
        },
      ],
      options: [
        {
          text: 'Abgemacht. (10 Gold)',
          conditions: [{ notFlag: 'berthold.angry' }, { notFlag: 'tavern.regular' }, NO_DISCOUNT],
          requires: [gold(10)],
          effects: [{ type: 'service', service: 'rest', cost: 10 }],
        },
        {
          text: 'Abgemacht. (8 Gold)',
          conditions: [{ notFlag: 'berthold.angry' }, { flag: 'tavern.regular' }, NO_DISCOUNT],
          requires: [gold(8)],
          effects: [{ type: 'service', service: 'rest', cost: 8 }],
        },
        ...ROOM_DISCOUNTED,
        {
          text: 'Na schön. (15 Gold)',
          conditions: [{ flag: 'berthold.angry' }],
          requires: [gold(15)],
          effects: [{ type: 'service', service: 'rest', cost: 15 }],
        },
        {
          text: 'Eine fensterlose Kammer für so viel Gold? Da geht noch was.',
          conditions: [{ notFlag: 'berthold.angry' }, NO_DISCOUNT, { notFlag: 'berthold.haggled' }],
          requires: [talent('ueberreden')],
          effects: [
            { type: 'setFlag', flag: 'berthold.room_discount' },
            { type: 'setFlag', flag: 'berthold.haggled' },
            xp('Berthold heruntergehandelt'),
          ],
          goto: 'room_haggled',
        },
        {
          text: 'Ich schlepp dir die neuen Fässer in den Keller – für den halben Preis.',
          conditions: [{ notFlag: 'berthold.angry' }, NO_DISCOUNT, { notFlag: 'berthold.haggled' }],
          requires: [stat('kraft', 3)],
          effects: [
            { type: 'setFlag', flag: 'berthold.room_discount' },
            { type: 'setFlag', flag: 'berthold.haggled' },
            xp('Fässer für Berthold geschleppt'),
          ],
          goto: 'room_barrels',
        },
        { text: 'Doch nicht, danke.', goto: 'hub' },
      ],
    },
    room_haggled: {
      mood: 'surprised',
      text: 'Du feilschst ja schlimmer als Oswin! … Na gut, na gut. Heute ist ohnehin kaum Betrieb, und das Bett wird vom Leerstehen nicht weicher. Für dich die Hälfte – aber nur für eine Nacht.',
      options: [...ROOM_DISCOUNTED, { text: 'Vielleicht später.', goto: 'hub' }],
    },
    room_barrels: {
      mood: 'surprised',
      text: 'Die Fässer? Alle zwölf? … Na, wenn du darauf bestehst! Rosa, halt die Kellertür auf! … Bei allen Fässern, die trägst du ja wie Brotlaibe. Abgemacht: Für dich heute Nacht die Hälfte – aber nur einmal, sonst stell ich dich noch als Knecht ein.',
      options: [...ROOM_DISCOUNTED, { text: 'Vielleicht später.', goto: 'hub' }],
    },

    // ── Auftritte im Schankraum (abends, einmal pro Abend; Lohn nach Talent Auftreten) ──
    stage: {
      text: [
        {
          when: [{ class: 'bard' }],
          text: 'Eine Laute im Krug! Na, dann zeig, was du kannst. Die Bühne ist das Fass neben dem Kamin. Aber ich warne dich: Thorgrim wirft mit Nussschalen, wenn ihm ein Lied nicht gefällt.',
        },
        {
          when: [{ background: 'entertainer' }],
          text: 'Dich hab ich doch schon mal gesehen – auf dem Jahrmarkt in Hohenstein, mit drei Fackeln und einem Hut voller Münzen! Die Bühne ist das Fass neben dem Kamin. Mach mir die Gäste durstig.',
        },
        {
          text: 'Du willst auftreten? Hier wird gesungen, getanzt und gelogen, dass die Balken knarren – Jasper macht das jeden Abend umsonst. Die Bühne ist das Fass neben dem Kamin. Und duck dich, falls Thorgrim nach Nussschalen greift.',
        },
      ],
      options: [
        {
          text: 'Ein bekanntes Trinklied, sicher vorgetragen.',
          conditions: [{ notFlag: 'daily.berthold_show' }],
          requires: [talent('auftreten')],
          effects: [
            { type: 'setFlag', flag: 'daily.berthold_show' },
            { type: 'giveGold', amount: 5 },
          ],
          goto: 'stage_applause',
        },
        {
          text: 'Ein neues Lied – über die blauen Lichter der Warte.',
          conditions: [{ notFlag: 'daily.berthold_show' }],
          requires: [talent('auftreten'), klass('bard')],
          effects: [
            { type: 'setFlag', flag: 'daily.berthold_show' },
            { type: 'giveGold', amount: 10 },
          ],
          goto: 'stage_ovation',
        },
        {
          text: 'Ich singe einfach, so gut ich kann.',
          conditions: [{ notFlag: 'daily.berthold_show' }],
          effects: [
            { type: 'setFlag', flag: 'daily.berthold_show' },
            { type: 'giveGold', amount: 1 },
          ],
          goto: 'stage_pity',
        },
        { text: 'Lieber ein andermal.', goto: 'hub' },
      ],
    },
    stage_applause: {
      mood: 'happy',
      text: 'Hörst du das? Sie klopfen auf die Tische! Selbst Wendel hat mitgesummt – zweimal! Hier, fünf Gold aus der Kasse. Wer meine Gäste durstig singt, ist mir jeden Abend willkommen.',
      options: [{ text: 'Danke, Berthold.', goto: 'hub' }],
    },
    stage_ovation: {
      mood: 'surprised',
      text: 'Bei allen Fässern … Sie stehen auf den Bänken! Pip heult, Jasper will die Strophen auswendig lernen, und Thorgrim hat eine Nussschale fallen lassen, statt sie zu werfen. Zehn Gold – und das Lied singst du bitte wieder, wenn der Graf mal vorbeikommt.',
      options: [{ text: 'Mit Vergnügen.', goto: 'hub' }],
    },
    stage_pity: {
      mood: 'thinking',
      text: 'Nun ja. Die Hunde draußen haben mitgeheult, das ist auch eine Art Beifall. Und Rosa hat gelächelt – oder sie hatte Zwiebeln geschnitten. Hier, ein Goldstück für den Mut. Morgen Abend ist ein neuer Abend.',
      options: [{ text: 'Morgen wird es besser.', goto: 'hub' }],
    },
    stage_done: {
      text: 'Noch eins? Die Leute haben heute schon genug gesungen – Jasper hat sich heiser gegrölt, und Wendel ist eingeschlafen. Komm morgen Abend wieder, dann gehört die Bühne dir.',
      options: [{ text: 'Bis morgen Abend.', goto: 'hub' }],
    },

    // ── Quest: Met ──
    mead_offer: {
      mood: 'worried',
      text: 'Die Geschäfte? Frag lieber nicht – ich bin verzweifelt! Mein Honigmet von Hof Grünwiese ist seit fünf Tagen überfällig, und Ida war noch nie zu spät. Ich kann hier nicht weg – würdest du auf dem Hof nachsehen? Es soll dein Schaden nicht sein.',
      options: [
        { text: 'Ich sehe auf dem Hof nach.', effects: [{ type: 'startQuest', quest: 'q_mead' }], goto: 'mead_accepted' },
        { text: 'Wo liegt dieser Hof?', goto: 'mead_where' },
        { text: 'Vielleicht später.', goto: 'hub' },
      ],
    },
    mead_where: {
      text: 'Südwestlich vom Dorf. Folg einfach der Hofstraße an den Feldern vorbei, bis es nach Bienen und Heu riecht. Hof Grünwiese – nicht zu verfehlen.',
      options: [
        { text: 'Gut, ich gehe hin.', effects: [{ type: 'startQuest', quest: 'q_mead' }], goto: 'mead_accepted' },
        { text: 'Ich überlege es mir.', goto: 'hub' },
      ],
    },
    mead_accepted: {
      mood: 'happy',
      text: [
        {
          when: [{ flag: 'q_mead.ida_talked' }],
          text: 'Du warst schon bei Ida? Ein gebrochener Radbeschlag – und deshalb verdurstet mein Gasthaus! Thorgrim kann so etwas im Schlaf schmieden. Bitte, hilf ihr!',
        },
        {
          text: 'Die Götter segnen dich! Frag nach Ida Grünwiese – blonder Zopf, Kopftuch, meist von Bienen umschwirrt. Und sag ihr, der alte Berthold macht sich Sorgen.',
        },
      ],
      options: [{ text: 'Verlass dich auf mich.', goto: 'hub' }],
    },
    mead_progress: {
      text: [
        {
          when: atStage('q_mead', 'ask_ida'),
          text: 'Warst du schon auf Hof Grünwiese? Südwestlich, immer die Hofstraße entlang. Ich zähle derweil die Fässer im Keller – es sind beängstigend wenige.',
        },
        {
          when: atStage('q_mead', 'get_fitting'),
          text: 'Ein gebrochener Radbeschlag? Das ist alles? Ich dachte schon, die Bienen wären eingegangen! Thorgrim in der Schmiede östlich vom Markt kann dir einen machen. Beeil dich, bitte.',
        },
        { text: 'Du hast den Beschlag? Dann nichts wie zum Hof damit! Ich halte die Krüge bereit.' },
      ],
      options: [{ text: 'Ich kümmere mich darum.', goto: 'hub' }],
    },
    mead_thanks: {
      mood: 'happy',
      text: 'Bei Hadmars Eiche – du hast es geschafft! Riech nur, dieser Duft … Hier, dein Lohn. Und von heute an bist du Stammgast im Goldenen Krug: Essen und Zimmer kosten dich weniger, solange ich lebe!',
      options: [{ text: 'Auf den Goldenen Krug!', goto: 'hub' }],
    },
    angry_sorry: {
      mood: 'angry',
      text: 'Leid tut’s dir? Mir tut’s leid, dass meine Gäste jetzt Wasser trinken. Oswin verkauft den Met übrigens weiter – zum dreifachen Preis. Zahl du eben ein bisschen mehr bei mir, dann sind wir irgendwann quitt.',
      options: [{ text: 'Verstanden.', goto: 'hub' }],
    },

    // ── Gerüchte ──
    rumor_lights: {
      mood: 'worried',
      text: 'Neues? Die Lichter, natürlich! Seit dem letzten Neumond tanzen blaue Irrlichter über der Alten Warte im Dämmerwald. Jasper schwört, er hätte dort Musik gehört – aber Jasper schwört vieles. Aldric im Rathaus sucht jedenfalls jemanden mit Mut.',
      effects: [{ type: 'setFlag', flag: 'rumor.ruin_lights' }],
      options: [
        { text: 'Weißt du noch mehr?', goto: 'rumor_herbs' },
        { text: 'Danke für den Hinweis.', goto: 'hub' },
      ],
    },
    rumor_herbs: {
      text: 'Mirella, unsere Kräuterfrau, sucht händeringend Mondkraut. Das wächst nur drüben an der Mondlichtung, und seit den Lichtern traut sich keiner mehr hin. Sie zahlt anständig, sagt man.',
      effects: [{ type: 'setFlag', flag: 'rumor.moonwort' }],
      options: [
        { text: 'Weißt du noch mehr?', goto: 'rumor_vex' },
        { text: 'Danke für den Hinweis.', goto: 'hub' },
      ],
    },
    rumor_vex: {
      mood: 'thinking',
      text: [
        {
          when: [{ flag: 'vex.departed' }],
          text: 'Die Tieflingsgelehrte ist abgereist, bei Morgengrauen. Hat ihr Zimmer bezahlt, in alten Silbermünzen wie immer. Fast vermisse ich sie – Ärger hat sie nie gemacht, nur Fragen gestellt.',
        },
        {
          text: 'Kennst du schon Vex, die Dame mit den Hörnern, die immer über ihren Büchern hockt? Wohnt seit einer Woche oben, zahlt mit Silbermünzen, auf denen Valdruns Turm prangt, und fragt jeden nach der Alten Warte aus. Höflich ist sie. Unheimlich auch.',
        },
      ],
      options: [
        {
          text: 'Du verschweigst etwas über Vex, Berthold.',
          conditions: [{ notFlag: 'rumor.vex_coins' }],
          requires: [talent('menschenkenntnis')],
          effects: [{ type: 'setFlag', flag: 'rumor.vex_coins' }, xp('Bertholds Geheimnis durchschaut')],
          goto: 'vex_coins',
        },
        {
          text: 'Ich geb eine Runde aus. Und dann erzählst du mir von Vex. (3 Gold)',
          conditions: [{ notFlag: 'rumor.vex_coins' }],
          requires: [gold(3)],
          effects: [
            { type: 'takeGold', amount: 3 },
            { type: 'setFlag', flag: 'rumor.vex_coins' },
          ],
          goto: 'vex_coins_round',
        },
        { text: 'Weißt du noch mehr?', goto: 'rumor_pass' },
        { text: 'Danke für den Hinweis.', goto: 'hub' },
      ],
    },
    vex_coins: {
      mood: 'smug',
      text: '… Du hast Augen wie Rosa, wenn ich vom Eintopf nasche. Na schön, aber das bleibt unter uns: Die Gelehrte wollte mir einen ganzen Beutel von ihren Silbermünzen verkaufen – zum Einschmelzen. Ich hab eine davon Thorgrim gezeigt. Er sagt, das Silber kommt aus dem alten Stollen im Nordwesten, Zwergenarbeit, und die Prägung sei „kein Geld, sondern ein Eid“. Seitdem schlafe ich schlechter.',
      options: [
        { text: 'Ein Eid? Was für ein Eid?', goto: 'vex_coins2' },
        { text: 'Danke für deine Ehrlichkeit.', goto: 'hub' },
      ],
    },
    vex_coins2: {
      text: 'Frag mich nicht, ich zapfe Bier! Thorgrim hat nur gebrummt und gesagt, ich soll die Münzen nicht in meiner Kasse behalten. Ich hab sie Vex zurückgegeben. Sie hat gelächelt, als hätte ich eine Prüfung bestanden. Ich mag es nicht, wenn man mich prüft.',
      options: [{ text: 'Ich werde Vex danach fragen.', goto: 'hub' }],
    },
    vex_coins_round: {
      text: 'Eine Runde? Für alle? … Na, dann halt mal den Krug. Und rück näher, das ist nichts für Oswins lange Ohren. Die Gelehrte wollte mir einen ganzen Beutel von ihren Silbermünzen verkaufen – zum Einschmelzen. Ich hab eine davon Thorgrim gezeigt. Er sagt, das Silber kommt aus dem alten Stollen im Nordwesten, Zwergenarbeit, und die Prägung sei „kein Geld, sondern ein Eid“. Seitdem schlafe ich schlechter.',
      options: [
        { text: 'Ein Eid? Was für ein Eid?', goto: 'vex_coins2' },
        { text: 'Danke für deine Ehrlichkeit.', goto: 'hub' },
      ],
    },
    rumor_pass: {
      text: 'Wer nach Westen will, hat Pech: Am Grauen Joch ist der Pass verschüttet, Steinschlag, gesperrt bis zum Frühjahr. Rhogar an der Brücke weiß Genaueres – wenn man ihm die Worte aus der Nase zieht.',
      options: [
        { text: 'Und sonst?', goto: 'rumor_road' },
        { text: 'Danke für den Hinweis.', goto: 'hub' },
      ],
    },
    rumor_road: {
      mood: 'worried',
      text: [
        {
          when: [{ quest: 'q_goblins', status: 'completed' }],
          text: 'Seit die Krummzahn-Bande fort ist, rollen wieder Karren über den Ostweg. Und Ida sagt, nachts hört sie keine Wölfe mehr – oder nur noch die, die sie träumt. Die Kopfgeldtafel am Wachturm hängt trotzdem noch. Rhogar nimmt nie etwas ab, was er einmal aufgehängt hat.',
        },
        {
          text: 'Und dann der Ostweg. Goblins, sagt man, eine ganze Bande mit einem Anführer namens Krummzahn – sie plündern Fuhrwerke. Ida hört nachts Wölfe heulen, und Wendel schimpft über Spinnen. Am Wachturm bei der Brücke hängt eine Kopfgeldtafel, falls du dir ein paar Münzen verdienen willst.',
        },
      ],
      options: [
        { text: 'Und sonst?', goto: 'rumor_more' },
        { text: 'Danke für den Hinweis.', goto: 'hub' },
      ],
    },
    rumor_more: {
      text: [
        {
          when: [GOBLINS_GONE],
          text: 'Die Goblins sind abgezogen, heißt es, ohne dass ein Tropfen Blut geflossen ist. Seitdem trinken die Fuhrleute wieder hier, bevor sie über den Ostweg fahren. Rhogar sagt, das sei dein Werk. Wer Goblins zum Gehen bringt, kann auch mir einen Krug abschwatzen. Beinahe. Auf dich, {player}!',
        },
        {
          when: [{ flag: 'goblins.camp_cleared' }],
          text: 'Hast du gehört? Jemand hat die Goblins im Dämmerwald so erschreckt, dass sie ohne ihre Töpfe davongerannt sind! Pip erzählt jedem, er hätte das Gekreische bis zum Heuboden gehört. So wie ich dich kenne, warst du das.',
        },
        {
          when: [{ flag: 'till.freed' }],
          text: 'Oswins Junge ist wieder da! Till hat gestern drei Teller Eintopf gegessen und Rosa dabei so lange von Goblins erzählt, bis sie ihm einen vierten hingestellt hat – damit er endlich still ist.',
        },
        {
          when: [{ flag: 'undead.rite_done' }],
          text: 'Seit Elinor ihre Kerze für die alten Wächter angezündet hat, schläft man im Dorf ruhiger. Jasper behauptet, er habe früher nachts Trommeln von der Warte gehört. Jetzt hört er nur noch sich selbst schnarchen.',
        },
        {
          when: [WOLVES_GONE],
          text: 'Ida war hier, strahlend wie lange nicht. Die Wölfe sind fort, sagt sie, und ihre Schafe fressen wieder in Ruhe. Sie hat auf dich angestoßen – mit meinem besten Met, versteht sich.',
        },
        {
          when: [{ flag: 'amulet.temple' }],
          text: 'Seit das Sternenamulett im Tempel liegt, ist es still über der Warte. Die Leute schlafen wieder – und trinken leider auch weniger.',
        },
        {
          when: [{ flag: 'amulet.vex' }],
          text: 'Man munkelt, die Tieflingsfrau hätte aus der Warte bekommen, was sie wollte. Mir gefällt das nicht, aber mich fragt ja keiner.',
        },
        {
          when: [{ flag: 'amulet.kept' }],
          text: 'Man erzählt sich, du trägst jetzt den Stern aus der Warte um den Hals. Pass nur auf, dass er dir nicht zu Kopf steigt.',
        },
        {
          when: [{ quest: 'q_ruin', status: 'active' }],
          text: 'Alle reden nur noch von dir und der Warte. Ich habe Wetten laufen, ob du heil zurückkommst. Ich hab auf dich gesetzt – enttäusch mich nicht.',
        },
        {
          text: 'Sonst? Wendels Mühlrad quietscht, Pip will immer noch Ritter werden, und Oswin behauptet, mein Bier sei zu teuer. Er trinkt es trotzdem jeden Abend. So ist das in Eichenfurt.',
        },
      ],
      options: [{ text: 'Danke, Berthold.', goto: 'hub' }],
    },

    // ── Themen ──
    tavern: {
      mood: 'happy',
      text: 'Dreißig Jahre steh ich hinter diesem Tresen, mein Vater davor und dessen Mutter auch. Der Krug hat zwei Fluten, drei Grafen und einen betrunkenen Oger überlebt. Unser Stolz ist der Honigmet von Hof Grünwiese.',
      options: [
        { text: 'Ein betrunkener Oger?', goto: 'ogre' },
        { text: 'Was ist so besonders an dem Met?', goto: 'mead_lore' },
        { text: 'Lass uns über etwas anderes reden.', goto: 'hub' },
      ],
    },
    ogre: {
      mood: 'happy',
      text: 'Kam über den Westpass, als der noch offen war, trank elf Fässer Bier und schlief auf drei Tischen ein. Am Morgen hat er sich entschuldigt, die Tische bezahlt und Rosa einen Heiratsantrag gemacht. Sie hat abgelehnt. Er schreibt ihr heute noch.',
      options: [
        { text: 'Was ist so besonders an dem Met?', goto: 'mead_lore' },
        { text: 'Herrlich. Etwas anderes …', goto: 'hub' },
      ],
    },
    mead_lore: {
      text: 'Idas Bienen fliegen über Klee, Linde und – sagt sie – ein bisschen Mondkraut vom Waldrand. Ihr Vater hat das Rezept erfunden, sie hat es verbessert. Ein Schluck, und du hörst die Wiesen summen.',
      options: [{ text: 'Klingt köstlich.', goto: 'hub' }],
    },
    people: {
      text: 'Wichtig? Wenn man sie fragt, alle. Aber gut – wen meinst du?',
      options: [
        { text: 'Erzähl mir von Aldric.', goto: 'people_aldric' },
        { text: 'Und dieser Oswin?', goto: 'people_oswin' },
        { text: 'Wer kocht hier so gut?', goto: 'people_rosa' },
        { text: 'Schon gut.', goto: 'hub' },
      ],
    },
    people_aldric: {
      text: 'Aldric, unser Vorsteher. Sitzt im Rathaus westlich vom Markt, raucht Pfeife und hält Ratssitzungen, bis allen die Ohren abfallen. Aber ein guter Mann. Abends sitzt er hier am Fenstertisch – zwei Krüge, nie drei.',
      options: [{ text: 'Und die anderen?', goto: 'people' }, { text: 'Danke.', goto: 'hub' }],
    },
    people_oswin: {
      mood: 'smug',
      text: 'Oswin Kesselflick! Der Gnom verkauft dir deinen eigenen Schatten, wenn du nicht aufpasst – und behauptet dann, mein Eintopf sei zu teuer. Zu teuer! Dabei feilscht er jeden Abend auf meiner Bank um jeden Schluck.',
      options: [{ text: 'Und die anderen?', goto: 'people' }, { text: 'Danke.', goto: 'hub' }],
    },
    people_rosa: {
      mood: 'happy',
      text: 'Rosa ist das Herz dieses Hauses – ich bin nur der Bauch. Ihr Linseneintopf hat schon Grafen zum Weinen gebracht. Und wehe, du beschwerst dich übers Essen: Sie ist klein, aber ihre Kelle ist es nicht.',
      options: [{ text: 'Und die anderen?', goto: 'people' }, { text: 'Danke.', goto: 'hub' }],
    },
  },
};
