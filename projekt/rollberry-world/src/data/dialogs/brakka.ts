import type { Condition, DialogDef, DialogOption } from '../types';
import { stat, xp } from './hurdles';

/**
 * Brakka – Schmiedelehrling bei Thorgrim, Freundin von Pip.
 * Wortkarg, trocken, geduldig geworden; wuchs in einem Söldnerlager auf.
 *
 * Eigene Flags: brakka.gave_dagger (alter Dolch verschenkt – für die Dornen in der Ruine),
 * brakka.armwrestle_won (Armdrücken gewonnen – danach keine Revanche).
 * Liest: met.brakka, q_mead, thorgrim.friend, berthold.angry, amulet.temple, vex.departed,
 * ruin.brambles_cut, q_ruin.decided, goblins.parley_*, {race}, {class}, {cursed}.
 * Armdrücken: mit [Kraft 4] gewinnst du einmal 10 Gold (brakka.armwrestle_won), sonst verlierst du ehrenvoll –
 * ohne Einsatz, beliebig oft, bis du stark genug bist.
 */

const MEAD_DONE: Condition = { quest: 'q_mead', status: 'completed' };
const MEAD_SOLD: Condition = { any: [{ quest: 'q_mead', status: 'failed' }, { flag: 'berthold.angry' }] };
const NEEDS_FITTING: Condition = { all: [{ quest: 'q_mead', status: 'active' }, { quest: 'q_mead', stage: 'get_fitting' }] };
const GOBLINS_DONE: Condition = { any: [{ flag: 'goblins.parley_fled' }, { flag: 'goblins.parley_paid' }] };

/** Begrüßungen, die Esse und Amboss voraussetzen, gelten nur dort (Version 2.24) */
const AT_FORGE: Condition = { npcAt: 'smithy.forge' };
const BYE = (): DialogOption => ({ text: 'Ich lass dich in Ruhe. Bis dann, Brakka.', goto: 'end' });
const BACK = (): DialogOption => ({ text: 'Etwas anderes …', goto: 'hub' });

const hub = (): DialogOption[] => [
  { text: 'Wie bist du nach Eichenfurt gekommen?', goto: 'past' },
  { text: 'Wie ist Thorgrim als Meister?', conditions: [{ flag: 'met.thorgrim' }], goto: 'master' },
  { text: 'Du und Pip – wie habt ihr euch kennengelernt?', conditions: [{ flag: 'met.pip' }], goto: 'pip' },
  { text: 'Ich brauche Eisen. Weißt du, wo ich welches finde?', goto: 'iron' },
  { text: 'Was weißt du über die Alte Warte?', goto: 'ruin' },
  { text: 'Lust auf eine Runde Armdrücken?', conditions: [{ notFlag: 'brakka.armwrestle_won' }], goto: 'armwrestle' },
  {
    text: 'Du hältst den Hammer wie eine Waffe.',
    conditions: [{ class: 'fighter' }, AT_FORGE, { notVisited: 'dlg.brakka.fighter' }],
    goto: 'fighter',
  },
  {
    text: 'Wie lebt es sich hier als Ork?',
    conditions: [{ race: 'orc' }, { notVisited: 'dlg.brakka.orc' }],
    goto: 'orc',
  },
  BYE(),
];

export const dialog: DialogDef = {
  id: 'dlg.brakka',
  npc: 'brakka',
  entries: [
    { when: [{ any: [{ notFlag: 'met.brakka' }, { notVisited: 'dlg.brakka.intro' }] }], node: 'intro' },
    { when: [{ cursed: true }], node: 'start' },
    { when: [{ flag: 'thorgrim.friend' }, { notVisited: 'dlg.brakka.react_friend' }], node: 'react_friend' },
    { when: [MEAD_DONE, { notVisited: 'dlg.brakka.react_mead_done' }], node: 'react_mead_done' },
    { when: [MEAD_SOLD, { notVisited: 'dlg.brakka.react_mead_sold' }], node: 'react_mead_sold' },
    { when: [{ flag: 'ruin.brambles_cut' }, { notVisited: 'dlg.brakka.react_brambles' }], node: 'react_brambles' },
    { when: [{ flag: 'amulet.temple' }, { notVisited: 'dlg.brakka.react_temple' }], node: 'react_temple' },
    { when: [{ flag: 'vex.departed' }, { notVisited: 'dlg.brakka.react_vex_gone' }], node: 'react_vex_gone' },
    { when: [GOBLINS_DONE, { notVisited: 'dlg.brakka.react_goblins' }], node: 'react_goblins' },
    { node: 'start' },
  ],
  nodes: {
    // ───────── Begrüßungen ─────────
    intro: {
      mood: 'neutral',
      text: [
        {
          when: [{ cursed: true }],
          text: 'Du riechst nach Grabstaub, und deine Hände zittern. Ich bin Brakka, Lehrling bei Thorgrim, dem Schmied. Und du gehörst zu Schwester Elinor in den Tempel – jetzt gleich.',
        },
        {
          when: [{ race: 'orc' }],
          text: 'Hm. Noch jemand von unserem Blut. … Welcher Clan? Nein – sag’s nicht. Hier fragt keiner danach, und das ist gut so. Brakka. Lehrling bei Thorgrim, dem Schmied.',
        },
        {
          when: [{ race: 'dwarf' }],
          text: 'Zwergenvolk. Thorgrim, mein Meister, wird sich freuen – er zeigt’s nur nicht. Er zeigt nie was. Ich bin Brakka, sein Lehrling in der Schmiede.',
        },
        {
          when: [AT_FORGE],
          text: 'Pass auf, wo du hintrittst, hier liegt überall Zunder. Ich bin Brakka, Lehrling bei Meister Thorgrim. Wenn du was kaufen willst, red mit ihm. Wenn du reden willst … na gut. Red mit mir.',
        },
        {
          text: 'Hm. Dich kenn ich nicht. Ich bin Brakka, Lehrling bei Thorgrim, dem Schmied. Wenn du was kaufen willst, red mit ihm. Wenn du reden willst … na gut. Red mit mir.',
        },
      ],
      options: hub(),
    },
    start: {
      text: [
        {
          when: [{ cursed: true }],
          text: 'Du siehst schlecht aus, {player}. Grau wie kalte Asche. Geh zu Elinor – sie hat mir auch mal geholfen. Nicht bei einem Fluch. Bei was anderem.',
        },
        {
          when: [{ npcAt: 'smithy.yard' }],
          text: 'Feierabend – für mich. Der Meister hämmert noch, ich räum den Hof auf. Was gibt’s, {player}?',
        },
        {
          when: [{ npcAt: 'tavern.seat5' }, { withNpcs: ['pip'] }],
          text: 'Setz dich, wenn du willst, {player}. Pip erklärt mir gerade, warum das in seinem Krug Bier ist. Es ist keins.',
        },
        {
          when: [{ npcAt: 'tavern.seat5' }],
          text: 'Setz dich, wenn du willst, {player}. Aber nicht auf den Platz neben mir – der ist für Pip und sein „Bier“.',
        },
        {
          when: [AT_FORGE],
          text: 'Moment – das Eisen wird kalt. … So. Was gibt’s, {player}?',
        },
        { text: '{player}. Was gibt’s?' },
      ],
      options: hub(),
    },
    hub: {
      text: [
        { when: [AT_FORGE], text: 'Noch was? Die Esse wartet nicht ewig.' },
        { text: 'Noch was?' },
      ],
      options: hub(),
    },

    // ───────── Einmalige Reaktionen ─────────
    react_friend: {
      text: '{player}. Der Meister hat gestern Abend von dir gesprochen. Drei Worte, und keins davon war „Unsinn“. Das heißt was.',
      options: hub(),
    },
    react_mead_done: {
      text: 'Idas Radbeschlag hält. Der Meister hat geschmiedet, ich hab gehalten. Gut, dass der Met wieder fließt – der Meister brummt abends eine Spur freundlicher.',
      options: hub(),
    },
    react_mead_sold: {
      mood: 'angry',
      text: 'Wir schmieden Ida einen Beschlag, und du verkaufst ihren Met an Oswin. Hm. Der Meister sagt nichts dazu. Ich auch nicht. Aber ich hab’s mir gemerkt.',
      options: hub(),
    },
    react_brambles: {
      text: 'Hab gehört, du bist durch die Dornen an der Warte gekommen. Gut. Die Klinge danach ölen – Dornensaft frisst Stahl.',
      options: hub(),
    },
    react_temple: {
      mood: 'happy',
      text: 'Die Lichter sind aus. Pip ist vor Freude dreimal um den Pferch gerannt. Gute Arbeit, {player}.',
      options: hub(),
    },
    react_vex_gone: {
      text: 'Die Gelehrte ist weg. War mal hier und wollte wissen, ob man Silber kalt umschmieden kann, ohne dass der Stein darin springt. Komische Frage. Ich hab ihr nichts gesagt.',
      options: hub(),
    },

    react_goblins: {
      mood: 'thinking',
      text: 'Krummzahn ist abgezogen, ohne Kampf. Hm. Seine Bande hat Pip letzten Herbst am Ostweg mit Steinen beworfen – hab ich nicht vergessen. Im Lager hätten sie dich ausgelacht, weil du keinen erschlagen hast. Ich lach nicht. Wer ohne Blut gewinnt, muss nicht nachts wach liegen.',
      options: hub(),
    },

    // ───────── Armdrücken (Kraft) ─────────
    armwrestle: {
      mood: 'smug',
      text: [
        {
          when: [{ race: 'orc' }],
          text: 'Armdrücken? Ork gegen Ork? … Das hab ich seit dem Lager nicht mehr gemacht. Fünf Gold Einsatz – gewinnst du, kriegst du zehn. Und keiner beißt.',
        },
        {
          text: 'Armdrücken? Mit mir? … Fünf Gold Einsatz – gewinnst du, kriegst du zehn. Und heul nicht, wenn’s knackt.',
        },
      ],
      options: [
        {
          text: 'Abgemacht – stell den Ellbogen auf.',
          once: true,
          conditions: [{ notFlag: 'brakka.armwrestle_won' }],
          requires: [stat('kraft', 4)],
          effects: [
            { type: 'giveGold', amount: 10 },
            { type: 'setFlag', flag: 'brakka.armwrestle_won' },
            xp('Brakka im Armdrücken besiegt'),
          ],
          goto: 'armwrestle_won',
        },
        { text: 'Ich versuch’s trotzdem. Mal sehen, wie lange ich halte.', goto: 'armwrestle_lost' },
        BACK(),
        BYE(),
      ],
    },
    armwrestle_won: {
      mood: 'surprised',
      text: '… Hm. Du bist stärker, als du aussiehst. Hier, zehn. Erzähl’s nicht Pip, sonst weiß es morgen das ganze Dorf. … Doch. Erzähl’s ihm. Er soll wissen, dass ich gegen jemand Gutes verloren hab.',
      options: [{ text: 'Du warst eine würdige Gegnerin.', goto: 'hub' }, BYE()],
    },
    armwrestle_lost: {
      mood: 'smug',
      text: 'Knack. Siehst du. … Behalt dein Gold, das war kein richtiger Kampf. Aber du hast nicht losgelassen, bis dein Handrücken auf dem Holz lag. Das gefällt mir. Komm wieder, wenn du mehr Kraft im Arm hast. Ich bin jeden Tag hier.',
      options: [BACK(), BYE()],
    },

    // ───────── Kämpfer unter sich ─────────
    fighter: {
      text: 'Im Lager hab ich mit allem gekämpft, was schwer genug war. Du hältst deine Waffe genauso – als würde sie gleich gebraucht. {Kämpfer erkennt Kämpfer|Kämpferin erkennt Kämpferin}. … Der Meister mag das nicht. Er sagt, ein Hammer ist zum Bauen da. Er hat recht. Meistens.',
      options: [{ text: 'Und wenn er nicht recht hat?', goto: 'fighter2' }, BACK(), BYE()],
    },
    fighter2: {
      text: 'Dann steht man vor der Schmiede und hält die Tür zu, bis Rhogar kommt. Ist einmal passiert. Betrunkener Söldner. Er hat den Meister beleidigt. Danach hat er sich entschuldigt. Mit beiden Zähnen, die ihm geblieben sind.',
      options: [BACK(), BYE()],
    },

    // ───────── Herkunft ─────────
    past: {
      mood: 'sad',
      text: 'Söldnerlager. Da lernt man zwei Dinge: zuschlagen und weglaufen. Mit fünfzehn bin ich weggelaufen – hierher. Der Meister hat mir einen Hammer in die Hand gedrückt: „Schlag aufs Eisen, nicht auf die Leute.“ Hat zwei Jahre gedauert.',
      options: [{ text: 'Wie haben die Leute hier auf dich reagiert?', goto: 'past_village' }, BACK(), BYE()],
    },
    past_village: {
      mood: 'sad',
      text: 'Die meisten haben ihre Kinder reingeholt, wenn ich kam. Schwester Elinor nicht. Sie hat mir die Tempeltür aufgemacht und gefragt, ob ich Hunger hab – nicht, woher ich komm. Das vergess ich ihr nie.',
      options: [BACK(), BYE()],
    },

    // ───────── Thorgrim ─────────
    master: {
      mood: 'neutral',
      text: 'Mürrisch wie ein nasser Bär, gerecht wie eine Waage. Kam vor vierzig Jahren vom Grauen Joch, weil das Wasser hier „zum Härten taugt“. Abends sitzt er mit Wendel und Jasper im Krug, und die drei schweigen sich an. Nennen das Gespräch.',
      options: [{ text: 'Würde er mir etwas schmieden?', goto: 'master_work' }, BACK(), BYE()],
    },
    master_work: {
      text: [
        {
          when: [NEEDS_FITTING, { race: 'dwarf' }],
          text: 'Einen Radbeschlag für Ida? Macht er. Andere zahlen zwanzig Gold oder bringen zwei Eisenbarren und fünf Gold für die Kohle. Dich lässt er wahrscheinlich gar nicht zahlen. Zwerge unter sich.',
        },
        {
          when: [NEEDS_FITTING],
          text: 'Einen Radbeschlag für Ida? Macht er. Zwanzig Gold – oder zwei Eisenbarren und fünf Gold für die Kohle. Bring ihm das Eisen, dann brummt er weniger.',
        },
        {
          text: 'Der Meister schmiedet alles, was ehrlich ist. Was im Regal liegt, verkauft er dir direkt. Für Sonderaufträge bring Eisen mit – dann ist er fast freundlich.',
        },
      ],
      options: [{ text: 'Und wo bekomme ich Eisen her?', goto: 'iron' }, BACK(), BYE()],
    },

    // ───────── Pip & Oswin ─────────
    pip: {
      text: 'Erster Tag hier. Alle starren. Dann kommt so ein Halbling an, barfuß, Stroh in den Haaren, und fragt, ob meine Hauer beim Essen stören. Seitdem sind wir Freunde. Wer Pip was tut, kriegt’s mit mir zu tun.',
      options: [{ text: 'Oswin scheint nicht viel von dir zu halten.', goto: 'oswin' }, BACK(), BYE()],
    },
    oswin: {
      mood: 'smug',
      text: 'Oswin glaubt, ich kann nicht rechnen. Ich lass ihn glauben. Dann verrechnet er sich – zu meinen Gunsten.',
      options: [BACK(), BYE()],
    },

    // ───────── Eisen (Hinweis für q_mead) ─────────
    iron: {
      text: 'Oswin hat Barren, aber er verlangt dafür, als hätte er sie selbst aus dem Berg gekratzt. Hinter der Schmiede, beim Schrotthaufen, liegt meistens einer, den der Meister „vergessen“ hat. Und Jasper erzählt was von einer Kiste, die das Hochwasser unten am Fluss angespült hat.',
      options: [
        { text: 'Den Barren hinter der Schmiede darf ich einfach nehmen?', goto: 'iron_take' },
        { text: 'Wo finde ich Jasper?', goto: 'iron_jasper' },
        BACK(),
        BYE(),
      ],
    },
    iron_take: {
      text: 'Nimm ihn. Der Meister weiß, dass er da liegt. Er nennt das „Lehrgeld für Leute, die die Augen aufmachen“.',
      options: [BACK(), BYE()],
    },
    iron_jasper: {
      text: 'Den Fischerpfad nach Süden, bis zur Hütte am Fluss. Tagsüber hockt er auf seinem Steg, abends im Krug beim Meister.',
      options: [BACK(), BYE()],
    },

    // ───────── Alte Warte (Hinweis: Dornen brauchen eine Klinge) ─────────
    ruin: {
      text: [
        {
          when: [{ flag: 'ruin.brambles_cut' }],
          text: 'Du warst schon drin, hab ich gehört, und durch die Dornen. Dann weißt du mehr als ich. Ich war nur einmal da, mit Pip, bevor die Lichter anfingen.',
        },
        {
          text: 'War einmal da, mit Pip, bevor die Lichter anfingen. Innen ist eine Nische, zugewuchert mit Dornenranken, dick wie mein Arm. Mit einem Stock kommst du da nicht durch. Du brauchst eine Schneide – Dolch, Sichel, Beil, Schwert.',
        },
      ],
      options: [
        {
          text: 'Ich habe nichts dabei, was schneidet.',
          once: true,
          conditions: [{ notFlag: 'brakka.gave_dagger' }, { notFlag: 'ruin.brambles_cut' }],
          effects: [
            { type: 'giveItem', item: 'dagger', qty: 1 },
            { type: 'setFlag', flag: 'brakka.gave_dagger' },
          ],
          goto: 'ruin_dagger',
        },
        { text: 'Hast du die Lichter selbst gesehen?', conditions: [{ notFlag: 'q_ruin.decided' }], goto: 'ruin_lights' },
        BACK(),
        BYE(),
      ],
    },
    ruin_dagger: {
      text: 'Hier. Mein erster Dolch, im zweiten Lehrjahr geschmiedet – krumm wie Oswins Rechnungen, aber scharf. Behalt ihn. Ich will ihn nicht mehr sehen.',
      options: [{ text: 'Danke, Brakka. Ich pass gut darauf auf.', goto: 'hub' }, BYE()],
    },
    ruin_lights: {
      mood: 'worried',
      text: 'Von der Brücke aus, ja. Blau und unruhig, wie Funken, die nicht verlöschen wollen. Funken verlöschen immer. Die nicht. Das gefällt mir nicht.',
      options: [BACK(), BYE()],
    },

    // ───────── Orkische Spieler ─────────
    orc: {
      mood: 'sad',
      text: 'Am Anfang? Mütter haben ihre Kinder reingeholt, wenn ich kam. Jetzt holen sie mich, wenn ein Wagen im Graben steckt. Gib ihnen Zeit. Und zeig ihnen deine Hände, nicht deine Hauer.',
      options: [{ text: 'Guter Rat. Danke, Brakka.', goto: 'hub' }, BYE()],
    },
  },
};
