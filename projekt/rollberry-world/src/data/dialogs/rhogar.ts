import type { Condition, DialogDef, DialogOption } from '../types';
import { atStage } from '../quests';
import { background, talent, xp } from './hurdles';

/**
 * Rhogar Flammenschild – drachengeborene Brückenwache. Empfänger von q_letter, Wachgespräche, Westpass.
 * Auftraggeber von q_goblins (Kopfgeldtafel am Wachturm), liest Krummzahns Befehl (goblins.mine_known),
 * nimmt den Bericht entgegen (Enden parley = abgezogen, paid = Tribut gezahlt). Die Kerben auf seinem Schild:
 * [Geschichte] oder [Soldat] sofort, sonst erzählt er davon, sobald der Ostweg frei ist. Soldaten erfahren mehr
 * über den Westpass und gedenken mit ihm der Gefallenen.
 */
const D = 'dlg.rhogar';
/** Abends patrouilliert Rhogar mit der Laterne durchs Dorf. */
/** nachts auf Streife: an einem der Punkte seiner Runde oder zwischen zweien */
const PATROL: Condition = { all: [{ hour: [20, 24] }, { npcAt: ['watch.patrol1', 'market.w', 'watch.patrol2', 'market.s', 'watch.patrol3'] }] };
const SOLDIER = { background: 'soldier' };

const HUB: DialogOption[] = [
  {
    text: 'Ich habe einen Brief von Aldric für dich.',
    conditions: atStage('q_letter', 'deliver'),
    requires: [{ cond: { hasItem: 'letter_elder' }, reason: 'Du hast den Brief nicht dabei.' }],
    effects: [
      { type: 'takeItem', item: 'letter_elder' },
      { type: 'setFlag', flag: 'q_letter.delivered' },
      { type: 'completeQuest', quest: 'q_letter' },
    ],
    goto: 'letter_read',
  },
  // ── Quest „Die Krummzahn-Bande“ ──
  {
    text: 'Krummzahn ist mit seiner Bande über die Berge abgezogen.',
    conditions: [...atStage('q_goblins', 'report'), { flag: 'goblins.parley_fled' }],
    effects: [
      { type: 'setFlag', flag: 'goblins.reported' },
      { type: 'completeQuest', quest: 'q_goblins', ending: 'parley' },
    ],
    goto: 'report_fled',
  },
  {
    text: 'Ich habe Krummzahn bezahlt, damit er abzieht.',
    conditions: [...atStage('q_goblins', 'report'), { flag: 'goblins.parley_paid' }, { notFlag: 'goblins.parley_fled' }],
    effects: [
      { type: 'setFlag', flag: 'goblins.reported' },
      { type: 'completeQuest', quest: 'q_goblins', ending: 'paid' },
    ],
    goto: 'report_paid',
  },
  { text: 'Gibt es Ärger an der Brücke?', conditions: [{ quest: 'q_goblins', status: 'notStarted' }, { notFlag: 'bounty.read' }], goto: 'goblins_offer' },
  { text: 'Ich habe die Kopfgeldtafel am Wachturm gelesen.', conditions: [{ quest: 'q_goblins', status: 'notStarted' }, { flag: 'bounty.read' }], goto: 'goblins_offer' },
  {
    text: 'Diesen Befehl habe ich im Goblinlager gefunden.',
    conditions: [{ hasItem: 'goblin_orders' }, { notVisited: `${D}.orders` }],
    effects: [{ type: 'setFlag', flag: 'goblins.mine_known' }],
    goto: 'orders',
  },
  {
    // Sicherung: Krummzahn wurde schon im Stollen gestellt, bevor Lager oder Befehl gefunden waren
    text: 'Ich habe Krummzahn schon im Silberstollen gestellt.',
    conditions: [...atStage('q_goblins', 'find_camp', 'camp'), { encounterDone: 'enc.mine_boss' }],
    effects: [{ type: 'setStage', quest: 'q_goblins', stage: 'report' }],
    goto: 'goblins_accepted',
  },
  { text: 'Wegen der Goblins …', conditions: atStage('q_goblins', 'find_camp', 'camp', 'mine'), goto: 'goblins_progress' },
  // ── Themen ──
  { text: 'Wie ist die Lage?', goto: 'status' },
  { text: 'Sind die Wege aus dem Tal frei?', goto: 'westpass' },
  { text: 'Warst du schon immer Brückenwache?', goto: 'army' },
  { text: 'Pip scheint dich sehr zu bewundern.', conditions: [{ flag: 'met.pip' }], goto: 'pip' },
  { text: 'Aus welchem Clan stammst du?', conditions: [{ race: 'dragonborn' }], goto: 'clan' },
  { text: 'Gute Wacht, Rhogar.' },
];

export const dialog: DialogDef = {
  id: D,
  npc: 'rhogar',
  entries: [{ when: [{ notFlag: 'met.rhogar' }], node: 'first' }, { node: 'start' }],
  nodes: {
    first: {
      mood: 'neutral',
      text: [
        {
          when: [{ race: 'dragonborn' }],
          text: '… {Ein Drachengeborener. Lange keinen|Eine Drachengeborene. Lange keine} mehr gesehen. Welcher Clan? … Gleich. Hier zählt, was du tust, nicht woher du kommst. Rhogar Flammenschild. Ich bewache die Brücke.',
        },
        {
          when: [{ hasItem: 'letter_elder' }],
          text: 'Halt. … Das Siegel des Vorstehers an deinem Gürtel. Rhogar Flammenschild, Brückenwache. Ist der Brief für mich?',
        },
        {
          when: [SOLDIER],
          text: 'Halt. … Du stehst wie {einer, der|eine, die} gedient hat. Gerader Rücken, Blick auf die Hände. Rhogar Flammenschild, Brückenwache. Sprich, {Soldat|Soldatin}.',
        },
        {
          text: 'Halt. … Gut. Du siehst nicht aus wie Ärger. Rhogar Flammenschild, Brückenwache. Sprich.',
        },
      ],
      options: HUB,
    },
    start: {
      mood: 'neutral',
      text: [
        {
          when: [...atStage('q_letter', 'deliver'), { hasItem: 'letter_elder' }],
          text: 'Das Siegel des Vorstehers. Für mich?',
        },
        {
          when: atStage('q_goblins', 'report'),
          text: '{player}. Du bist zurück, und du lebst. Bericht.',
        },
        {
          when: [PATROL],
          text: 'Nachtstreife. Halt dich an die Laternen. Was gibt’s?',
        },
        {
          when: [{ quest: 'q_goblins', status: 'completed' }],
          text: '{player}. Der Ostweg ist frei. Die Brücke ist ruhig. Beides dank dir. Was gibt’s?',
        },
        {
          when: [{ level: 3 }],
          text: '{player}. Man redet über dich. Im Krug, auf dem Markt, sogar Pip. Pip redet immer, aber diesmal hört man ihm zu. Was gibt’s?',
        },
        {
          when: [{ quest: 'q_letter', status: 'completed' }],
          text: '{player}. Die Brücke ist ruhig. Was gibt’s?',
        },
        { text: 'Hm. Sprich.' },
      ],
      options: HUB,
    },
    hub: {
      text: 'Noch was?',
      options: HUB,
    },

    // ── Brief ──
    letter_read: {
      text: '… Gut. Steinbrecher im Frühjahr, Sold für den Winter. Der Vorsteher hält Wort. Hier. Zehn Gold, für den Weg. Du hast mir gute Nachricht gebracht.',
      options: [
        { text: 'Was steht über den Westpass drin?', goto: 'westpass' },
        { text: 'Gern geschehen.', goto: 'hub' },
      ],
    },

    // ── Quest: Die Krummzahn-Bande ──
    goblins_offer: {
      mood: 'worried',
      text: [
        {
          when: [{ flag: 'bounty.read' }],
          text: 'Die Tafel. Ja. Mein Aushang. … Goblins. Eine Bande, ein Anführer namens Krummzahn. Sie plündern Fuhrwerke auf dem Ostweg, seit drei Wochen. Ich darf die Brücke nicht verlassen. Befehl des Vorstehers. Also suche ich jemanden, der es darf.',
        },
        {
          text: 'Ärger. Nicht hier. Am Ostweg. Goblins überfallen Fuhrwerke, seit drei Wochen. Ein Anführer, Krummzahn genannt. Ich darf die Brücke nicht verlassen. Befehl des Vorstehers. Du darfst.',
        },
      ],
      options: [
        {
          text: 'Ich kümmere mich um die Bande.',
          conditions: [{ quest: 'q_goblins', status: 'notStarted' }],
          effects: [{ type: 'startQuest', quest: 'q_goblins' }],
          goto: 'goblins_accepted',
        },
        { text: 'Was zahlt die Wache?', goto: 'goblins_pay' },
        { text: 'Nicht jetzt.', goto: 'hub' },
      ],
    },
    goblins_pay: {
      text: 'Achtzig Gold aus der Wachkasse, wenn die Bande verschwunden ist. Ohne Blut – Goblins, die man erschlägt, haben Vettern, und Vettern kommen wieder. Musst du sie mit Gold loswerden, gleiche ich es aus, so gut die Kasse kann. Der Vorsteher hat vielleicht mehr. Frag ihn hinterher.',
      options: [
        {
          text: 'Abgemacht.',
          conditions: [{ quest: 'q_goblins', status: 'notStarted' }],
          effects: [{ type: 'startQuest', quest: 'q_goblins' }],
          goto: 'goblins_accepted',
        },
        { text: 'Ich überlege es mir.', goto: 'hub' },
      ],
    },
    goblins_accepted: {
      mood: 'neutral',
      text: [
        {
          when: atStage('q_goblins', 'report'),
          text: 'Krummzahn ist schon erledigt? Und ich habe dich gerade erst gefragt. … Dann sprich. Was ist passiert?',
        },
        {
          when: atStage('q_goblins', 'mine'),
          text: 'Du warst schon im Lager und hast ihren Befehl? Dann weißt du mehr als ich. „Silberloch“ – das ist der alte Stollen im Nordwesten. Thorgrim hat einen Schlüssel zum Gitter.',
        },
        {
          when: [SOLDIER],
          text: 'Gut, {Soldat|Soldatin}. Lage: Ein Karren liegt im Graben, östlich der Weggabelung. Dort beginnt die Spur. Feind: Goblins. Feige, schnell, viele. Späher mit scharfen Augen. Nicht angreifen – aufklären. Wer ihren Anführer findet, kann mit ihm reden. Das weißt du. Ich sag’s trotzdem.',
        },
        {
          text: 'Gut. Ein Karren liegt im Graben, östlich der Weggabelung. Fang dort an. Goblins sind feige, schnell und viele – bleib unter ihnen ungesehen, und wenn sie dich bemerken, lauf. Feuer und Lärm machen ihnen Angst. Ihr Anführer ist gierig und eitel. Mit so einem kann man reden. Und unterschätz sie nicht. Pip tut das auch.',
        },
      ],
      options: [{ text: 'Verstanden.', goto: 'hub' }],
    },
    goblins_progress: {
      text: [
        {
          when: atStage('q_goblins', 'mine'),
          text: 'Der alte Silberstollen. Nordwestlich, hinter dem Krug den Hang hinauf. Thorgrim hat einen Schlüssel – oder du findest einen anderen Weg durch das Gitter. Krummzahn wird sich in der tiefsten Halle verkriechen. Anführer tun das. Rede mit ihm. Angst, Gold oder Ehre – einer davon wirkt bei jedem Goblin.',
        },
        {
          when: atStage('q_goblins', 'camp'),
          text: 'Das Lager hast du gefunden. Gut. Aber eine Bande dieser Größe braucht mehr als ein paar Zelte. Durchsuch alles. Goblins schreiben selten. Wenn sie es tun, ist es wichtig.',
        },
        {
          text: 'Der Karren im Graben, östlich der Weggabelung. Lies die Spuren. Goblins treten schwer auf für ihre Größe. Sie tragen zu viel Beute.',
        },
      ],
      options: [{ text: 'Verstanden.', goto: 'hub' }],
    },
    orders: {
      mood: 'thinking',
      text: 'Zeig her. … „Alles ins Silberloch. Wer was behält, kriegt den Zahn. Der Langbein zählt. – K.“ Silberloch. Der alte Silberstollen im Nordwesten. Zwergenarbeit, seit hundert Jahren leer. Und „der Langbein“ … ein Gefangener. Thorgrim weiß mehr über den Stollen. Er hat einen Schlüssel zum Gitter.',
      options: [{ text: 'Ich gehe zu Thorgrim.', goto: 'hub' }],
    },
    report_fled: {
      mood: 'surprised',
      text: 'Abgezogen. Ohne Kampf? … Du hast ihn dazu gebracht, ohne ein Schwert zu ziehen. Das ist eine Kunst. Hier – achtzig Gold aus der Wachkasse. Du hast getan, was ich nicht durfte. Und wenn er zurückkommt, findet er mich an der Brücke.',
      options: [{ text: 'Er kommt nicht zurück.', goto: 'hub' }],
    },
    report_paid: {
      mood: 'thinking',
      text: 'Bezahlt. Mit deinem eigenen Gold. … Hm. Kein Toter auf unserer Seite, keiner auf seiner. Ein Soldat würde sagen, das ist kein Sieg. Ein Wächter sagt: Es ist das Beste, was es gibt. Hier, sechzig Gold. Das gleicht es wenigstens aus.',
      options: [{ text: 'Danke, Rhogar.', goto: 'hub' }],
    },

    // ── Themen ──
    status: {
      text: [
        {
          when: [{ flag: 'amulet.temple' }],
          text: 'Ruhig. Die Lichter über dem Wald sind fort. Gut. Ich habe ihnen nie getraut.',
        },
        {
          when: [{ quest: 'q_ruin', status: 'completed' }],
          text: 'Ruhig. Keine Lichter mehr über dem Wald. Pip ist enttäuscht. Er wollte sie mit dem Holzschwert verjagen.',
        },
        {
          text: 'Ruhig. Keine Händler, seit die Straße nach Hohenstein kaputt ist. Nachts sehe ich blaue Lichter über dem Wald. Der Vorsteher will nicht, dass ich meinen Posten verlasse. Also bleibe ich.',
        },
      ],
      options: [
        { text: 'Und die Straße nach Hohenstein?', goto: 'hohenstein' },
        { text: 'Danke.', goto: 'hub' },
      ],
    },
    hohenstein: {
      text: 'Zwei Tagesreisen nach Südosten. Die Brücke über die Klamm wird ausgebessert. Bis dahin kommt keiner rein und keiner raus – außer zu Fuß durch die Schlucht, und das versuchen nur Narren.',
      options: [{ text: 'Verstanden.', goto: 'hub' }],
    },
    westpass: {
      text: [
        {
          when: [{ quest: 'q_letter', status: 'completed' }],
          text: 'Nach Westen nicht. Steinschlag am Grauen Joch, sagen sie. Ich sage: ein halber Berg. Ich war oben. Kein Weg, kein Steg, nur Geröll und Gämsen. Der Graf schickt im Frühjahr Steinbrecher – steht im Brief. Bis dahin ist das Tal ein Kessel mit Deckel.',
        },
        {
          when: [SOLDIER],
          text: 'Der Westpass ist gesperrt. Ratsangelegenheit. … Du hast gedient, also unter uns: Ein halber Berg ist heruntergekommen. Ich war oben. Kein Weg, kein Steg, nur Geröll und Gämsen. Bis zum Frühjahr ist das Tal ein Kessel mit Deckel. Sag’s nicht weiter.',
        },
        {
          text: 'Der Westpass ist gesperrt. Mehr darf ich nicht sagen. Ratsangelegenheit. Frag den Vorsteher.',
        },
      ],
      options: [
        { text: 'Ein halber Berg? Wie kam das?', conditions: [{ any: [{ quest: 'q_letter', status: 'completed' }, SOLDIER] }], goto: 'westpass2' },
        { text: 'Verstanden.', goto: 'hub' },
      ],
    },
    westpass2: {
      text: 'Ein Gewitter, drei Nächte lang. Thorgrim sagt, der Fels war morsch. Jasper sagt, ein Riese hätte sich umgedreht. Ich sage: Das Warum ist mir gleich. Wichtig ist, dass keiner verschüttet wurde.',
      options: [{ text: 'Ein Glück.', goto: 'hub' }],
    },
    army: {
      text: 'Nein. Zwanzig Jahre im Heer. Drei Feldzüge. Ein Graf, der sich meinen Namen nie gemerkt hat. Dann wollte ich eine Brücke bewachen, die nicht brennt. Diese hier ist Zwergenstein. Sie brennt nicht.',
      options: [
        {
          text: 'Die Kerben auf deinem Schild – die Krähenfurt, oder?',
          conditions: [{ notVisited: `${D}.old_wars` }],
          requires: [talent('geschichte')],
          effects: [xp('Die Schlacht an der Krähenfurt')],
          goto: 'old_wars',
        },
        {
          text: 'Solche Kerben schlägt nur eine Reiterlanze. Wo war das?',
          conditions: [{ notVisited: `${D}.old_wars` }],
          requires: [background('soldier')],
          goto: 'old_wars',
        },
        {
          text: 'Erzählst du mir jetzt von den Kerben auf deinem Schild?',
          conditions: [{ notVisited: `${D}.old_wars` }, { quest: 'q_goblins', status: 'completed' }],
          goto: 'old_wars',
        },
        {
          text: 'Woher stammen die Kerben auf deinem Schild?',
          conditions: [{ notVisited: `${D}.old_wars` }, { notVisited: `${D}.old_wars_fail` }, { not: { any: [{ talent: 'geschichte' }, SOLDIER] } }],
          goto: 'old_wars_fail',
        },
        { text: 'Die Brücke bedeutet dir viel.', goto: 'bridge' },
        { text: 'Danke, dass du es erzählst.', goto: 'hub' },
      ],
    },
    old_wars: {
      mood: 'sad',
      text: 'Die Krähenfurt. … Kaum einer weiß noch davon. Der Graf gegen die Raubritter vom Grauen Joch. Drei Tage im Schlamm. Am dritten hielten wir die Furt mit zwanzig Schilden gegen hundert Reiter. Von den zwanzig kamen sieben zurück. Ich grüße sie jeden Morgen, wenn ich den Schlussstein grüße. Nun weißt du es.',
      options: [
        {
          text: 'Auch ich habe unter einem Banner gedient. Ich grüße sie mit dir.',
          once: true,
          conditions: [SOLDIER],
          effects: [xp('Gedenken an die Gefallenen der Krähenfurt', 25)],
          goto: 'old_wars_soldier',
        },
        { text: 'Danke, dass du es mir erzählst.', goto: 'hub' },
      ],
    },
    old_wars_soldier: {
      mood: 'sad',
      text: '… Dann weißt du, wie Schlamm schmeckt und wie still es nach der Schlacht wird. Ich sehe es dir an: Du hältst, was du versprichst. Hier an der Brücke zählt das. Dein Wort gilt hier wie meins, {Soldat|Soldatin}.',
      options: [{ text: 'Und deins wie meins.', goto: 'hub' }],
    },
    old_wars_fail: {
      mood: 'sad',
      text: 'Kerben. Von einer Schlacht. … Lass es. Manche Dinge erzählt man nicht jedem. Vielleicht, wenn ich dich besser kenne.',
      options: [{ text: 'Verzeih.', goto: 'hub' }],
    },
    bridge: {
      mood: 'happy',
      text: 'Thorgrims Ahnen haben sie gebaut. Kein Stein hat sich bewegt, seit Generationen. Jeden Morgen grüße ich den Schlussstein. Thorgrim lacht darüber. Aber er grüßt ihn auch.',
      options: [{ text: 'Eine schöne Sitte.', goto: 'hub' }],
    },
    pip: {
      mood: 'happy',
      text: 'Der Junge folgt mir überall hin. Ich habe ihm ein Holzschwert geschnitzt. Er übt jeden Tag. Er wird kein Ritter. Aber vielleicht ein guter Mann. Das ist mehr wert.',
      options: [{ text: 'Er hat Glück, dich zu haben.', goto: 'hub' }],
    },
    clan: {
      text: 'Flammenschild. Mein Clan trug Schilde, keine Schwerter. Wir schützen. Und du – vergiss deinen Clan nicht. Auch wenn er dich vergisst.',
      options: [{ text: 'Ich werde ihn nicht vergessen.', goto: 'hub' }],
    },
  },
};
