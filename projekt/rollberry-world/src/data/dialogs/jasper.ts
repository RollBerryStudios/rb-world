import type { Condition, DialogDef, DialogOption } from '../types';
import { talent, xp } from './hurdles';
import { ALL_FISH_CAUGHT, FISH_MASTER_FLAG } from '../fishing';

/**
 * Jasper Weidenrute – Fischer am Silberlauf, Geschichtenerzähler (die Hälfte stimmt – welche, verrät er nie).
 * Trinkt abends mit Thorgrim und Wendel, verkauft Berthold Räucherforellen, kannte Idas Vater gut.
 *
 * Eigene Flags: jasper.gave_fish (Probierforelle geschenkt), jasper.told_pearls (Perlenstellen verraten),
 * jasper.told_crate (angespülte Kiste verraten), jasper.gave_pearl (Perle für die richtige Hälfte).
 * Liest: met.jasper, q_mead (Status/Stufen), berthold.angry, amulet.temple, amulet.kept, vex.departed,
 * q_moonwort, q_undead, {race}, {background}, {cursed}.
 * Welche Hälfte stimmt? [Menschenkenntnis] sofort, sonst nach allen drei Geschichten (Perle als Belohnung);
 * Unterweltkontakt für Kriminelle.
 */

const MEAD_DONE: Condition = { quest: 'q_mead', status: 'completed' };
const MEAD_SOLD: Condition = { any: [{ quest: 'q_mead', status: 'failed' }, { flag: 'berthold.angry' }] };
const MEAD_EARLY: Condition = {
  any: [
    { quest: 'q_mead', status: 'notStarted' },
    { all: [{ quest: 'q_mead', status: 'active' }, { quest: 'q_mead', stage: ['ask_ida', 'get_fitting'] }] },
  ],
};

const FISH_PRICE = 7;

const BYE = (): DialogOption => ({ text: 'Gute Fänge, Jasper! Ich muss weiter.', goto: 'end' });
const BACK = (): DialogOption => ({ text: 'Erzähl mir von etwas anderem.', goto: 'hub' });

/** Orte seines Tages (Version 2.24: Begrüßungen hängen am Ort, nicht an der Uhrzeit) */
const AT_TAVERN: Condition = { npcAt: 'tavern.seat3' };
const AT_PIER: Condition = { npcAt: 'fisher.pier' };
/** die Runde am Stammtisch ist vollzählig */
const TRIO: Condition = { withNpcs: ['thorgrim', 'wendel'] };

const hub = (): DialogOption[] => [
  { text: 'Erzähl mir eine deiner Geschichten.', conditions: [{ notVisited: 'dlg.jasper.story1' }], goto: 'story1' },
  {
    text: 'Erzähl mir noch eine Geschichte.',
    conditions: [{ visited: 'dlg.jasper.story1' }, { notVisited: 'dlg.jasper.story2' }],
    goto: 'story2',
  },
  { text: 'Hast du noch eine Geschichte auf Lager?', conditions: [{ visited: 'dlg.jasper.story2' }], goto: 'story3' },
  { text: 'Was holt man aus dem Silberlauf außer Fischen?', goto: 'pearls' },
  { text: 'Du kanntest Idas Vater?', conditions: [{ visited: 'dlg.ida.farm' }], goto: 'ida' },
  { text: 'Was hältst du von den Lichtern an der Warte?', goto: 'lights' },
  { text: 'Verkaufst du auch etwas von deinem Fang?', goto: 'fish' },
  // ── Angeln (src/data/fishing.ts) ──
  { text: 'Bringst du mir das Angeln bei?', conditions: [{ notFlag: 'jasper.rod_lent' }], goto: 'fishing' },
  { text: 'Wo beißt was am Silberlauf?', conditions: [{ flag: 'jasper.rod_lent' }], goto: 'fishing_hints' },
  {
    text: 'Ich habe jeden Fisch gefangen, den der Silberlauf kennt.',
    once: true,
    conditions: [...ALL_FISH_CAUGHT, { notFlag: FISH_MASTER_FLAG }],
    effects: [{ type: 'setFlag', flag: FISH_MASTER_FLAG }, { type: 'giveGold', amount: 60 }, xp('Jeden Fisch des Silberlaufs gefangen', 150)],
    goto: 'fishing_master',
  },
  {
    text: 'Du hast früher nicht nur Fische über den Fluss gebracht.',
    conditions: [{ background: 'criminal' }, { notVisited: 'dlg.jasper.smuggler' }],
    goto: 'smuggler',
  },
  {
    text: 'Wie ist es für dich, als Halbelf alt zu werden?',
    conditions: [{ race: 'half_elf' }, { notVisited: 'dlg.jasper.halfelf' }],
    goto: 'halfelf',
  },
  BYE(),
];

export const dialog: DialogDef = {
  id: 'dlg.jasper',
  npc: 'jasper',
  entries: [
    { when: [{ any: [{ notFlag: 'met.jasper' }, { notVisited: 'dlg.jasper.intro' }] }], node: 'intro' },
    { when: [{ cursed: true }], node: 'start' },
    { when: [MEAD_DONE, { notVisited: 'dlg.jasper.react_mead_done' }], node: 'react_mead_done' },
    { when: [MEAD_SOLD, { notVisited: 'dlg.jasper.react_mead_sold' }], node: 'react_mead_sold' },
    { when: [{ flag: 'amulet.temple' }, { notVisited: 'dlg.jasper.react_temple' }], node: 'react_temple' },
    { when: [{ flag: 'vex.departed' }, { notVisited: 'dlg.jasper.react_vex_gone' }], node: 'react_vex_gone' },
    { when: [{ flag: 'amulet.kept' }, { notVisited: 'dlg.jasper.react_kept' }], node: 'react_kept' },
    { when: [{ quest: 'q_undead', status: 'completed' }, { notVisited: 'dlg.jasper.react_undead' }], node: 'react_undead' },
    { node: 'start' },
  ],
  nodes: {
    // ── Angeln ──
    fishing: {
      mood: 'happy',
      text: 'Angeln? Das lernt man nicht, das wartet man sich an. Aber gut: Nimm die alte Haselrute da, die fängt besser als meine neue. Drei Stellen taugen etwas – mein Steg hier, das Ufer unter der Brücke und das Schilf dazwischen. Und merk dir: Jeder Fisch hat seine Stunde. Wer zur falschen kommt, fängt Geduld.',
      options: [
        {
          text: 'Danke, Jasper. Wann beißt was?',
          once: true,
          conditions: [{ notFlag: 'jasper.rod_lent' }],
          effects: [{ type: 'giveItem', item: 'fishing_rod' }, { type: 'setFlag', flag: 'jasper.rod_lent' }],
          goto: 'fishing_hints',
        },
        BACK(),
        BYE(),
      ],
    },
    fishing_hints: {
      mood: 'thinking',
      text: 'Die Forelle steht in der Dämmerung am Steg, morgens wie abends; tagsüber holst du dort höchstens Rotaugen. Unter der Brücke sitzen vormittags die Krebse zwischen den Steinen – und spät in der Nacht kommt die Silberschuppe, die leuchtet ein wenig, seit die Warte spukt. Im Schilf steht mittags der Hecht, nachts zieht der Aal. Jeder beißt nur einmal am Tag. Fische sind nicht dumm, nur hungrig.',
      options: [BACK(), BYE()],
    },
    fishing_master: {
      mood: 'surprised',
      text: 'Alle sechs? Auch die Silberschuppe? … Dann bist du nach mir {der Zweite am Silberlauf, der|die Zweite am Silberlauf, die} das von sich sagen kann – und {der Erste, dem|die Erste, der} ich es glaube. Hier. Das hat mir Idas Vater in die Hand gedrückt, als ich es geschafft hatte, und ich gebe es weiter, wie es sich gehört.',
      options: [BACK(), BYE()],
    },
    // ───────── Begrüßungen ─────────
    intro: {
      mood: 'smug',
      text: [
        {
          when: [{ cursed: true }],
          text: 'Du hast den Blick von jemandem, der zu lange in kaltes Wasser gestarrt hat. Jasper Weidenrute, Fischer. Und mein Rat, umsonst: Geh zur Priesterin, bevor es dich ganz hinunterzieht.',
        },
        {
          when: [{ race: 'half_elf' }],
          text: 'Ha! Halbelfenblut, wie ich. Dann weißt du ja, wie das ist: Für die Elfen lebt man zu kurz, für die Menschen zu lang – bleibt nur das Angeln. Jasper Weidenrute, Fischer und ehrlichster Lügner im Tal.',
        },
        {
          when: [AT_TAVERN, TRIO],
          text: 'Neu im Krug, was? Setz dich ruhig – Thorgrim beißt nicht, und Wendel merkt es gar nicht. Jasper Weidenrute, Fischer, und der einzige Mann im Tal, der je einen Hecht mit bloßen Händen gefangen hat. Wahrscheinlich.',
        },
        {
          when: [AT_TAVERN],
          text: 'Neu im Krug, was? Setz dich ruhig. Jasper Weidenrute, Fischer, und der einzige Mann im Tal, der je einen Hecht mit bloßen Händen gefangen hat. Wahrscheinlich.',
        },
        {
          when: [AT_PIER],
          text: 'Pssst! Nicht so laut, die Forellen hören mit. … Na, jetzt sind sie eh weg. Jasper Weidenrute, Fischer, Geschichtenerzähler und der einzige Mann im Tal, der je einen Hecht mit bloßen Händen gefangen hat. Wahrscheinlich.',
        },
        {
          text: 'Ein neues Gesicht am Silberlauf! Jasper Weidenrute, Fischer, Geschichtenerzähler und der einzige Mann im Tal, der je einen Hecht mit bloßen Händen gefangen hat. Wahrscheinlich.',
        },
      ],
      options: hub(),
    },
    start: {
      mood: 'happy',
      text: [
        {
          when: [{ cursed: true }],
          text: 'Du hast den Blick von jemandem, der zu lange in kaltes Wasser gestarrt hat, {player}. Geh zur Priesterin, bevor es dich ganz hinunterzieht. Das ist keine Geschichte – das ist ein Rat.',
        },
        {
          when: [AT_PIER, { hour: [5, 8] }],
          text: 'Früh auf, was? Die beste Zeit. Der Nebel liegt noch auf dem Wasser, und die Fische sind zu verschlafen, um misstrauisch zu sein.',
        },
        {
          when: [{ npcAt: 'fisher.door' }],
          text: 'Mittagspause, {player}. Selbst ein Fischer muss mal etwas essen, das er nicht selbst gefangen hat. Was führt dich her?',
        },
        {
          when: [AT_TAVERN, TRIO],
          text: '{player}! Setz dich zu uns. Thorgrim brummt, Wendel nickt, und ich erzähle – wir sind ein eingespieltes Trio.',
        },
        {
          when: [AT_TAVERN],
          text: '{player}! Setz dich. Der Krug ist voll, und die Geschichten sind es auch.',
        },
        {
          when: [AT_PIER],
          text: 'Ah, {player}! Komm ruhig näher, aber leise. Am Wasser redet man mit gedämpfter Stimme – oder man isst abends Brot statt Forelle.',
        },
        { text: 'Ah, {player}! Eine Frage, ein Geschäft – oder soll ich dir eine Geschichte erzählen?' },
      ],
      options: hub(),
    },
    hub: {
      text: [
        { when: [AT_TAVERN], text: 'Noch was? Mein Krug ist noch halb voll – oder halb leer, je nach Geschichte.' },
        { text: 'Noch was, {player}? Die Fische laufen nicht weg. Na ja, eigentlich schon.' },
      ],
      options: hub(),
    },

    // ───────── Einmalige Reaktionen ─────────
    react_mead_done: {
      mood: 'happy',
      text: 'Hab gehört, du hast Idas Met heil zum Krug gebracht. Ihr Vater wär stolz gewesen – auf sie, mein ich. Und ein bisschen auf dich.',
      options: hub(),
    },
    react_mead_sold: {
      mood: 'sad',
      text: 'Idas Met an Oswin verkauft, hm? Ihr Vater hätte dir dafür den Hut vom Kopf geangelt. Ich tu’s nicht. Noch nicht.',
      options: hub(),
    },
    react_temple: {
      mood: 'happy',
      text: 'Seit die Lichter fort sind, beißen die Forellen wieder! Ich sag dir, die haben was gespürt. Fische spüren alles – außer meinem Haken, wenn ich Glück hab.',
      options: hub(),
    },
    react_vex_gone: {
      text: 'Die Gelehrte ist im Morgengrauen über die Brücke, ohne sich ein einziges Mal umzusehen. Wer’s so eilig hat, trägt meistens etwas im Gepäck, das schwerer wiegt als Bücher.',
      options: hub(),
    },
    react_kept: {
      mood: 'worried',
      text: 'Man sagt, du trägst jetzt etwas aus der Warte bei dir. Pass gut darauf auf. Dinge aus alten Gräbern haben ein langes Gedächtnis.',
      options: hub(),
    },

    react_undead: {
      mood: 'surprised',
      text: 'Hab gehört, du hast Valdruns alte Wache zur Ruhe gebracht. Mein Großvater hat erzählt, in Neumondnächten hätte man sie oben an der Warte marschieren hören. Ich hab’s nie geglaubt. Jetzt glaub ich’s – weil es so still geworden ist.',
      options: hub(),
    },

    // ───────── Geschichten ─────────
    story1: {
      mood: 'smug',
      text: 'Unter der Brücke wohnt ein Hecht, so lang wie ein Ruderboot. Graubart nenn ich ihn. Dreimal hatte ich ihn am Haken: Einmal nahm er meine Rute mit, einmal meinen Hut – und einmal mich.',
      options: [{ text: 'Stimmt das wirklich?', goto: 'truth' }, BACK(), BYE()],
    },
    story2: {
      mood: 'happy',
      text: 'Als Thorgrim vor vierzig Jahren vom Grauen Joch herunterkam, hat er als Erstes den Fluss probiert. Getrunken, gegurgelt, ausgespuckt – und gesagt: „Taugt zum Härten.“ Dann hat er sich hingesetzt und ist nie wieder gegangen.',
      options: [{ text: 'Stimmt das wirklich?', goto: 'truth' }, BACK(), BYE()],
    },
    story3: {
      mood: 'thinking',
      text: 'Die älteste, die ich kenne: In einer Nacht vor langer Zeit fiel ein Stern in den Dämmerwald, und der Fluss leuchtete drei Tage lang silbern – darum heißt er Silberlauf. Valdrun soll den Stern gefangen und in seiner Warte eingesperrt haben. Mein Großvater hatte’s von seinem Großvater – und der von einem Fisch.',
      options: [{ text: 'Stimmt das wirklich?', goto: 'truth' }, BACK(), BYE()],
    },
    truth: {
      mood: 'smug',
      text: [
        {
          when: [{ any: [{ flag: 'amulet.temple' }, { flag: 'amulet.vex' }, { flag: 'amulet.kept' }] }],
          text: 'Die Hälfte davon. Rat mal, welche. … Obwohl – nach dem, was du aus der Warte geholt hast, ist es bei manchen Geschichten vielleicht mehr als die Hälfte.',
        },
        { text: 'Jedes Wort! Na ja – jedes zweite. Rat mal, welche.' },
      ],
      options: [
        {
          text: 'Lass mich raten, welche Hälfte stimmt.',
          once: true,
          conditions: [{ notFlag: 'jasper.gave_pearl' }],
          requires: [talent('menschenkenntnis')],
          effects: [
            { type: 'giveItem', item: 'river_pearl', qty: 1 },
            { type: 'setFlag', flag: 'jasper.gave_pearl' },
            xp('Jaspers Geheimnis durchschaut'),
          ],
          goto: 'truth_seen',
        },
        {
          text: 'In jeder deiner Geschichten kommt ein Fisch vor.',
          once: true,
          conditions: [{ notFlag: 'jasper.gave_pearl' }, { visited: 'dlg.jasper.story3' }],
          effects: [
            { type: 'giveItem', item: 'river_pearl', qty: 1 },
            { type: 'setFlag', flag: 'jasper.gave_pearl' },
          ],
          goto: 'truth_seen',
        },
        { text: 'Die Hälfte mit dem Hecht ist gelogen!', conditions: [{ notFlag: 'jasper.gave_pearl' }], goto: 'truth_missed' },
        BACK(),
        BYE(),
      ],
    },
    truth_seen: {
      mood: 'surprised',
      text: 'Ha! Du hast mir auf die Finger geschaut statt auf den Mund. Die Hälfte, die stimmt, ist immer die mit dem Fisch – den Rest erfinde ich. Hier, für dein scharfes Auge: eine Perle, die ich letzte Woche unter dem Steg gefunden hab. Die ist echt. Ehrenwort. Ganz.',
      options: [{ text: 'Danke, Jasper!', goto: 'hub' }, BYE()],
    },
    truth_missed: {
      mood: 'smug',
      text: 'Falsch geraten! Oder richtig? Ich verrat’s nicht. Wer bei Jasper fragt, kriegt Geschichten, keine Antworten. Und jetzt hör dir erst mal alle meine Geschichten an – vielleicht fällt dir dann etwas auf.',
      options: [BACK(), BYE()],
    },
    smuggler: {
      mood: 'smug',
      text: '… Leise! Das ist zwanzig Jahre her. Salz am Zöllner vorbei, ein paar Fässer Wein, einmal eine Ziege, frag nicht. Unter uns Halunken: Die Goblins am Ostweg sind schlecht fürs Geschäft – fürs ehrliche wie fürs andere. Wer ihren Anführer zum Abziehen bringt, hat an jedem Steg am Silberlauf einen Freund. Also an meinem.',
      options: [{ text: 'Dein Geheimnis ist bei mir sicher.', goto: 'hub' }, BYE()],
    },

    // ───────── Perlen & angespülte Kiste (Hinweise) ─────────
    pearls: {
      mood: 'smug',
      effects: [{ type: 'setFlag', flag: 'jasper.told_pearls' }],
      text: 'Perlen, wenn man weiß, wo. Muscheln mögen’s ruhig und sandig. Zwei Stellen verrat ich dir, weil du ein ehrliches Gesicht hast: unterhalb der Brücke auf der Dorfseite, hinter Rosas Häuschen, wo das Ufer flach wird. Und weit flussab, südlich meiner Hütte, am anderen Ufer. Oswin zahlt gut für Perlen, Mirella noch besser – frag mich nicht, was sie damit braut.',
      options: [
        { text: 'Hat der Fluss noch mehr angespült?', goto: 'crate' },
        BACK(),
        BYE(),
      ],
    },
    crate: {
      effects: [{ type: 'setFlag', flag: 'jasper.told_crate' }],
      text: 'Das letzte Hochwasser hat eine Kiste ans Ufer gedrückt, ein gutes Stück südlich meiner Hütte, drüben auf der anderen Seite. Ich hab reingeschaut: ein Seil, ein paar Äpfel und Eisenbarren, schwer wie ein schlechtes Gewissen. Ich angle Fische, keine Barren – nimm sie ruhig mit.',
      options: [BACK(), BYE()],
    },

    // ───────── Idas Vater (Hinweis für q_mead) ─────────
    ida: {
      mood: 'sad',
      text: 'Kannte ihn gut. Als Jungen haben wir in diesem Fluss Krebse gefangen, kaum größer als die Krebse selbst. Er hat die ersten Bienenstöcke auf Grünwiese aufgestellt. Ida hat seinen Dickkopf geerbt – und seine Art, nie um Hilfe zu bitten.',
      options: [
        { text: 'Der Met für den Krug ist überfällig. Weißt du was?', conditions: [MEAD_EARLY], goto: 'ida_mead' },
        { text: 'Was ist mit ihm geschehen?', goto: 'ida_father' },
        BACK(),
        BYE(),
      ],
    },
    ida_mead: {
      mood: 'worried',
      text: 'Wenn Ida nicht liefert, steckt sie fest, glaub mir. Ihr Karren war schon alt, als ihr Vater ihn gekauft hat, und die Radbeschläge sind älter als ich. Geh zu ihr – aber frag nicht, ob sie Hilfe braucht. Frag, ob du helfen darfst.',
      options: [BACK(), BYE()],
    },
    ida_father: {
      mood: 'sad',
      text: 'Das Alter und ein harter Winter. Er ist friedlich gegangen, mit Blick auf seine Bienenstöcke. Seitdem trink ich den ersten Becher Met jedes Jahres auf ihn.',
      options: [BACK(), BYE()],
    },

    // ───────── Lichter, Mondkraut, Vex ─────────
    lights: {
      mood: 'worried',
      text: [
        {
          when: [{ flag: 'amulet.temple' }],
          text: 'Erloschen, und gut so. Ich hab sie damals vom Boot aus gesehen – blau wie Mondkraut. Nie bin ich schneller gerudert. Flussaufwärts!',
        },
        {
          text: 'Hab sie gesehen, in einer Neumondnacht vom Boot aus: blau wie Mondkraut, unruhig wie Glühwürmchen, die etwas suchen. Ich bin heimgerudert, so schnell ich konnte – flussaufwärts! Das ist die Wahrheit. Die ganze.',
        },
      ],
      options: [
        { text: 'Blau wie Mondkraut? Wo wächst das?', goto: 'moonwort' },
        { text: 'Hat die Gelehrte dich auch ausgefragt?', conditions: [{ notFlag: 'vex.departed' }, { flag: 'met.vex' }], goto: 'vex' },
        BACK(),
        BYE(),
      ],
    },
    moonwort: {
      text: [
        {
          when: [{ quest: 'q_moonwort', status: 'completed' }],
          text: 'Drüben im Dämmerwald, auf der Mondlichtung mit dem alten Steinkreis – am Rand, wo die großen Bäume Schatten werfen. Nachts leuchtet es schwach, da findest du’s am leichtesten. Mirella hat jetzt ihren Vorrat, aber sie kauft dir immer noch jedes Büschel ab.',
        },
        {
          text: 'Drüben im Dämmerwald, auf der Mondlichtung mit dem alten Steinkreis – am Rand, wo die großen Bäume Schatten werfen. Nachts leuchtet es schwach, da findest du’s am leichtesten. Mirella sucht schon seit Wochen danach und zahlt gut.',
        },
      ],
      options: [BACK(), BYE()],
    },
    vex: {
      mood: 'surprised',
      text: 'Oh ja. Sie wollte wissen, ob der Silberlauf je rückwärts geflossen ist. Rückwärts! Ich hab gesagt: zweimal, an einem Dienstag. Sie hat’s aufgeschrieben, ganz ernst. Ich mag sie irgendwie.',
      options: [BACK(), BYE()],
    },

    // ───────── Räucherforellen (Geschenk & kleiner Handel) ─────────
    fish: {
      mood: 'happy',
      text: 'Räucherforellen – die besten im Tal, über Erlenholz geräuchert. Berthold kauft sie mir ab und verkauft sie teurer weiter. Dir geb ich zwei Stück für sieben Gold – und wer zum ersten Mal fragt, kriegt eine zum Probieren umsonst.',
      options: [
        {
          text: 'Eine zum Probieren? Gern!',
          once: true,
          conditions: [{ notFlag: 'jasper.gave_fish' }],
          effects: [
            { type: 'giveItem', item: 'fish_smoked', qty: 1 },
            { type: 'setFlag', flag: 'jasper.gave_fish' },
          ],
          goto: 'fish_free',
        },
        {
          text: 'Zwei Forellen für sieben Gold – abgemacht.',
          requires: [{ cond: { gold: FISH_PRICE }, reason: 'Nicht genug Gold' }],
          effects: [
            { type: 'takeGold', amount: FISH_PRICE },
            { type: 'giveItem', item: 'fish_smoked', qty: 2 },
          ],
          goto: 'fish_bought',
        },
        BACK(),
        BYE(),
      ],
    },
    fish_free: {
      text: 'Na? Rauchig, zart, ein Hauch von Erle. Wer meine Forellen einmal probiert hat, kommt wieder. Das ist keine Geschichte, das ist Erfahrung.',
      options: [{ text: 'Köstlich! Ich überleg’s mir.', goto: 'hub' }, BYE()],
    },
    fish_bought: {
      text: 'Lass sie dir schmecken. Und erzähl Berthold nicht, wie günstig ich bin – sonst merkt er, dass er mir zu viel zahlt.',
      options: [{ text: 'Mein Mund ist versiegelt.', goto: 'hub' }, BYE()],
    },

    // ───────── Halbelfische Spieler ─────────
    halfelf: {
      mood: 'sad',
      text: 'Langsam. Ich hab zwei Hunde überlebt, drei Boote und meinen besten Freund – Idas Vater. Das ist das Schwerste daran: nicht das Altwerden, sondern das Zurückbleiben. Darum erzähl ich Geschichten. Da bleibt keiner zurück.',
      options: [{ text: 'Danke, dass du mir das erzählst, Jasper.', goto: 'hub' }, BYE()],
    },
  },
};
