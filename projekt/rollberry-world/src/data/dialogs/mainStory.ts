import type { DialogNode, DialogOption, Effect } from '../types';
import { atStage } from '../quests';
import { gold, race, talent, xp } from './hurdles';

/**
 * Hauptgeschichte „Was aus den Sternen fällt“ (q_main): Gesprächsbausteine für Aldric (Auftrag, Bericht), Elinor
 * (Kerze des ersten Morgens), Thorgrim (Zwergenkeile), Vex (Bleikassette) und Mirella (Hüter-Weg).
 *
 * Jeder Baustein besteht aus Optionen für die Themenliste des Bewohners und eigenen Knoten (Präfix `main_`); die
 * Dialogdateien binden sie ein. Die Entscheidung fällt nicht im Gespräch, sondern am Sternenherz selbst
 * (`main.star_heart` in `world/eichenfurt/mine.ts`): Wer mehrere Wege vorbereitet hat, wählt dort.
 *
 * Flags: `main.ready` (mindestens ein Weg vorbereitet), `main.keeper_ready` (Mirellas Tinktur), `main.vex_deal`,
 * `main.heart_resting`, `main.end.dawn|sealed|sold|keeper|vigil` (gewählter Weg), `main.reported`.
 * Der fünfte Weg „Wache“ (Version 2.22) wird nicht im Dorf vorbereitet, sondern am Feuer der Gefährten
 * (`thorwall.vigil_ready`, dialogs/thorwall.ts).
 * Jeder Weg hat einen Zugang für jede Figur: Kerze (30 Gold) und Keile (40 Gold) sind käuflich.
 */

const PREPARING = atStage('q_main', 'prepare', 'rest');
const READY: Effect = { type: 'setFlag', flag: 'main.ready' };
/** Jede Gabe gibt es genau einmal (Flag als Sperre – auch für die Inhaltsprüfung „Belohnung nicht doppelt“) */
const NO_CANDLE = { notFlag: 'main.candle_given' };
const NO_WEDGES = { notFlag: 'main.wedges_given' };
const NO_DEAL = { notFlag: 'main.vex_deal' };
const GIVE_CANDLE: Effect[] = [{ type: 'giveItem', item: 'dawn_candle' }, { type: 'setFlag', flag: 'main.candle_given' }, READY];
const GIVE_WEDGES: Effect[] = [{ type: 'giveItem', item: 'dwarf_wedges' }, { type: 'setFlag', flag: 'main.wedges_given' }, READY];

const report = (end: 'dawn' | 'sealed' | 'sold' | 'keeper' | 'vigil', text: string): DialogOption => ({
  text,
  conditions: [...atStage('q_main', 'report'), { flag: `main.end.${end}` }],
  effects: [
    { type: 'setFlag', flag: 'main.reported' },
    { type: 'completeQuest', quest: 'q_main', ending: end },
  ],
  goto: `main_report_${end}`,
});

interface StoryPart {
  options: DialogOption[];
  nodes: Record<string, DialogNode>;
}

// ───────────────────────────── Aldric: Auftrag und Bericht ─────────────────────────────

export const MAIN_ALDRIC: StoryPart = {
  options: [
    {
      // Auftrag q_oath (Version 2.12): Hadmars Siegel für den Grenzvertrag mit dem Wald
      text: 'Dein Vorfahr Hadmar hat einen Vertrag mit dem Wald geschlossen.',
      conditions: [{ quest: 'q_oath', status: 'active' }, { notFlag: 'aldric.gave_seal' }],
      effects: [{ type: 'giveItem', item: 'council_seal' }, { type: 'setFlag', flag: 'aldric.gave_seal' }],
      goto: 'oath_seal',
    },
    {
      text: 'Die Warte ist dunkel. Was hält dich nachts trotzdem wach?',
      conditions: [{ quest: 'q_ruin', status: 'completed' }, { quest: 'q_main', status: 'notStarted' }],
      goto: 'main_offer',
    },
    { text: 'Was genau soll ich in der Chronik suchen?', conditions: atStage('q_main', 'omen'), goto: 'main_hint_chronicle' },
    { text: 'Der Stollen ist groß. Wo soll ich suchen?', conditions: atStage('q_main', 'descend'), goto: 'main_hint_descend' },
    { text: 'Ich habe die Kammer gefunden, in der das Silber singt.', conditions: PREPARING, goto: 'main_hint_prepare' },
    report('dawn', 'Das Sternenherz schläft – im Licht einer Kerze des ersten Morgens.'),
    report('sealed', 'Das Sternenherz ist eingemauert, mit Zwergenkeilen aus kaltem Eisen.'),
    report('sold', 'Das Sternenherz ist fort. Vex hat es mitgenommen.'),
    report('keeper', 'Ich trage nun beide Sterne.'),
    report('vigil', 'Das Sternenherz schläft. Acht Nächte haben wir bei ihm gewacht.'),
    {
      // q_tracks (Version 2.22): Yaevis hat seine Spur am Stollentor gelesen
      text: 'Jemand steht nachts am Stollentor und schaut zurück zum Dorf.',
      conditions: [{ quest: 'q_tracks', stage: ['aldric'] }],
      effects: [{ type: 'setFlag', flag: 'aldric.night_admitted' }],
      goto: 'tracks_night',
    },
  ],
  nodes: {
    oath_seal: {
      mood: 'surprised',
      text: '„Bis zu diesen Steinen das Feuer und die Axt.“ … Das steht bei uns als Trinkspruch über der Ratstür, {player}. Niemand wusste mehr, woher er kommt. Mein Großvater sagte nur: Hadmar hat das Tal nicht erobert, er hat es gemietet. Ich hielt das für einen Scherz. Hier – Hadmars Siegelstock. Er hat seit vier Menschenaltern nur Marktordnungen gesiegelt. Bring ihn mir wieder, wenn der Wald es erlaubt.',
      options: [{ text: 'Ich gebe gut darauf acht.', goto: 'hub' }],
    },
    main_offer: {
      mood: 'worried',
      text: 'Der Fluss. Seit die Lichter über der Warte erloschen sind, schimmert nachts der Silberlauf – ganz schwach, wie Mondlicht unter Wasser. Wendel schwört, der alte Stollen im Nordwald summe, und Thorgrims Amboss klingt seit Tagen einen halben Ton zu hoch. Valdrun schrieb: „Der Stern ruft nach seinesgleichen.“ Ich fürchte, es hat ihm jemand geantwortet.',
      options: [
        { text: 'Dann finden wir heraus, wer.', effects: [{ type: 'startQuest', quest: 'q_main' }], goto: 'main_accepted' },
        { text: 'Das klingt nach einer Sache für später.', goto: 'hub' },
      ],
    },
    main_accepted: {
      mood: 'thinking',
      text: 'Fang in der Chronik an – sie liegt auf dem Pult im Rathaus. Mein Urgroßvater hat darin Randnotizen hinterlassen, die ich nie verstanden habe. Vielleicht verstehst du sie, jetzt, da du die Gruft gesehen hast.',
      options: [{ text: 'Ich sehe nach.', goto: 'hub' }],
    },
    main_hint_chronicle: {
      mood: 'thinking',
      text: 'Such nach dem Jahr, in dem Valdrun den Stollen schließen ließ. Am Rand steht etwas in anderer Tinte. Ich habe es immer für einen Tintenfleck mit Ehrgeiz gehalten.',
      options: [{ text: 'Ich sehe nach.', goto: 'hub' }],
    },
    main_hint_descend: {
      mood: 'thinking',
      text: 'Die Zwerge der Sippe Silberader haben ihre Schatzkammer hinter einem verschütteten Seitenstollen verborgen, gleich hinter dem Eingang. Thorgrim weiß mehr darüber, als er zugibt – frag ihn nach dem Stollen. Und nimm Licht mit.',
      options: [{ text: 'Ich finde sie.', goto: 'hub' }],
    },
    main_hint_prepare: {
      mood: 'thinking',
      text: [
        {
          when: [{ flag: 'vex.departed' }],
          text: 'Ein zweiter Stern, eingemauert von Zwergen … Dann frag die, die sich mit so etwas auskennen: Schwester Elinor kennt die Riten des Morgenlichts, Thorgrim das Handwerk der Sippe Silberader. Vex ist ja mit dem ersten Stern über alle Berge – ausnahmsweise ein Jammer. Entscheide du. Du hast schon einmal über einen Stern entschieden.',
        },
        {
          text: 'Ein zweiter Stern, eingemauert von Zwergen … Dann frag die, die sich mit so etwas auskennen: Schwester Elinor kennt die Riten des Morgenlichts, Thorgrim das Handwerk der Sippe Silberader. Und diese Vex im Goldenen Krug weiß mehr über gefallene Sterne, als mir lieb ist. Entscheide du. Du hast schon einmal über einen Stern entschieden.',
        },
      ],
      options: [{ text: 'Ich höre mich um.', goto: 'hub' }],
    },
    main_report_dawn: {
      mood: 'happy',
      text: 'Im Morgenlicht … Elinor wird die Glocke läuten, bis ihr der Arm abfällt. Der Fluss ist wieder nur ein Fluss, und der Amboss klingt, wie ein Amboss klingen soll. Das gehört in die Chronik – und zwar mit deinem Namen.',
      options: [{ text: 'Was wirst du schreiben?' }],
    },
    main_report_sealed: {
      mood: 'happy',
      text: 'Eingemauert, mit Zwergenkeilen. Hadmar hätte es genauso gemacht: Was man nicht versteht, verschließt man ordentlich und schreibt auf, wo. Genau das tue ich – und dein Name gehört in die Chronik.',
      options: [{ text: 'Was wirst du schreiben?' }],
    },
    main_report_sold: {
      mood: 'sad',
      text: 'Verkauft. An Vex. … Das Tal ist still, das gebe ich zu, und geschadet hat es dir auch nicht. Aber ich schreibe es so in die Chronik, wie es war – mit deinem Namen. Unsere Enkel sollen wissen, wohin der Stern gegangen ist, falls er je zurückkommt.',
      options: [{ text: 'Was wirst du schreiben?' }],
    },
    tracks_night: {
      mood: 'worried',
      text: '(Er sieht lange auf seine Stiefel.) … Den Stock nehme ich nur nachts, wegen der Wurzeln. Jede Nacht, seit die Warte dunkel ist. Ich gehe bis ans Tor und horche. Dann drehe ich mich um, sehe die Lichter im Dorf und denke: Wenn dort unten etwas aufwacht, bin ich der, der es hätte wissen müssen. Weiter als bis ans Tor habe ich mich nie getraut. Wer hat das gelesen – die Elfe vom Lager? Dann liest sie besser als mein Schreiber. Sag den Sieben, sie haben meinen Segen für den Hang. Und sag ihnen … nein. Das sage ich ihnen selbst, wenn das hier vorbei ist.',
      options: [{ text: 'Ich richte es aus.', goto: 'hub' }],
    },
    main_report_vigil: {
      mood: 'happy',
      text: 'Acht Nächte. Ich habe euer Licht am Hang gesehen, jede einzelne – und in der dritten bin ich zum ersten Mal seit Wochen durchgeschlafen. Ich habe das Dorf einen Bogen um die Sieben machen lassen, {player}. Und dann sitzen sie dort unten, wo ich mich nicht einmal durchs Tor getraut habe. Acht Namen kommen in die Chronik. Und wer zum nächsten dunklen Mond hinuntergeht, berät der Rat – mit Thorwall am Tisch.',
      options: [{ text: 'Was wirst du schreiben?' }],
    },
    main_report_keeper: {
      mood: 'worried',
      text: 'Beide Sterne. An einem Herzen. … Valdrun hat einen gehütet und dafür einen Turm gebraucht. Du brauchst nur dich. Ich weiß nicht, ob mich das beruhigt. Aber es steht dir zu, dass es in der Chronik steht – mit deinem Namen.',
      options: [{ text: 'Was wirst du schreiben?' }],
    },
  },
};

// ───────────────────────────── Elinor: Kerze des ersten Morgens ─────────────────────────────

export const MAIN_ELINOR: StoryPart = {
  options: [
    {
      // Auftrag q_salt (Version 2.15): Bestellung für den Salzfuhrmann
      text: 'Der Salzfuhrmann fragt, was der Tempel an Salz braucht.',
      conditions: [{ quest: 'q_salt', status: 'active' }, { notFlag: 'elinor.salt_order' }],
      effects: [{ type: 'setFlag', flag: 'elinor.salt_order' }],
      goto: 'salt_order',
    },
    {
      text: 'Im Silberstollen ruht ein zweiter Stern. Wie bringt man ihn zur Ruhe?',
      conditions: [...PREPARING, NO_CANDLE],
      goto: 'main_elinor',
    },
  ],
  nodes: {
    salt_order: {
      mood: 'thinking',
      text: 'Der Tempel braucht wenig, aber das Richtige. Feines weißes Salz, eine Handvoll, für die Schwelle. Am ersten Morgen jedes Monats streuen wir eine Linie vor die Tür – nicht gegen etwas, sondern für das Licht, das hereinkommt. Seit dem Frühjahr nehme ich Kreide. Die Göttin ist geduldig, aber Kreide ist nicht dasselbe. Sag ihm: ein Beutel, gut verschnürt.',
      options: [{ text: 'Feines Salz für die Schwelle. Ich richte es aus.', goto: 'hub' }],
    },
    main_elinor: {
      mood: 'thinking',
      text: 'Ein zweiter … Dann hatte Valdruns Inschrift recht: Der Stern ruft nach seinesgleichen. Es gibt einen alten Ritus – die Kerze des ersten Morgens. Man entzündet sie vor dem, was nicht schlafen kann, und spricht ihm zu, bis es glaubt, es sei Tag geworden. Die Kerze kann ich dir geben. Die Geduld musst du mitbringen.',
      options: [
        { text: 'Der erste Stern ruht in deinem Tempel. Hilft uns das?', conditions: [{ flag: 'amulet.temple' }, NO_CANDLE], effects: GIVE_CANDLE, goto: 'main_elinor_temple' },
        { text: 'Lehre mich die Worte des Ritus.', requires: [talent('glaube')], conditions: [NO_CANDLE], effects: [...GIVE_CANDLE, xp('Ritus des ersten Morgens gelernt')], goto: 'main_elinor_given' },
        { text: 'Eine Opfergabe für den Tempel – dreißig Gold.', requires: [gold(30)], conditions: [NO_CANDLE], effects: [{ type: 'takeGold', amount: 30 }, ...GIVE_CANDLE], goto: 'main_elinor_given' },
        { text: 'Ich denke darüber nach.', goto: 'hub' },
      ],
    },
    main_elinor_given: {
      mood: 'happy',
      text: 'Hier. Sie brennt länger, als sie aussieht. Stell sie dicht vor das Leuchten und sprich ruhig – was du sagst, ist weniger wichtig als wie. Sterne sind wie müde Kinder: Sie müssen nur glauben, dass jemand wacht.',
      options: [{ text: 'Ich werde wachen.', goto: 'hub' }],
    },
    main_elinor_temple: {
      mood: 'happy',
      text: 'Mehr, als du ahnst. Seit er hier ruht, summt er leise, wenn die Glocke schlägt – als zähle er mit. Ich habe diese Kerze an seinem Licht entzündet und wieder gelöscht; sie kennt nun den Weg. Nimm sie. Der zweite Stern wird den ersten darin hören.',
      options: [{ text: 'Danke, Schwester.', goto: 'hub' }],
    },
  },
};

// ───────────────────────────── Thorgrim: Zwergenkeile ─────────────────────────────

export const MAIN_THORGRIM: StoryPart = {
  options: [
    {
      // Auftrag q_salt (Version 2.15): Bestellung für den Salzfuhrmann
      text: 'Der Salzfuhrmann fragt, was die Schmiede an Salz braucht.',
      conditions: [{ quest: 'q_salt', status: 'active' }, { notFlag: 'thorgrim.salt_order' }],
      effects: [{ type: 'setFlag', flag: 'thorgrim.salt_order' }],
      goto: 'salt_order',
    },
    {
      // Auftrag q_delivery (Version 2.11): Ruprechts erste Kohle
      text: 'Ruprecht schickt dir die erste Kohle aus dem neuen Meiler.',
      conditions: [{ quest: 'q_delivery', status: 'active' }, { hasItem: 'charcoal_sack' }],
      effects: [{ type: 'takeItem', item: 'charcoal_sack' }, { type: 'setFlag', flag: 'thorgrim.coal_delivered' }, { type: 'completeQuest', quest: 'q_delivery', ending: 'default' }],
      goto: 'coal_delivery',
    },
    {
      text: 'Hinter einer Zwergenmauer im Silberstollen singt das Silber.',
      conditions: [...PREPARING, NO_WEDGES],
      goto: 'main_thorgrim',
    },
  ],
  nodes: {
    salt_order: {
      mood: 'happy',
      text: 'Ein Fuhrmann, der fragt, bevor er lädt? Den heirate ich. Härtesalz – das graue, bittere, nicht das für die Suppe. Eine Klinge, die man in Salzlake abschreckt, wird härter als in Wasser und springt nicht wie in Öl. Mein Meister schwor darauf. Zwei Säcke, und sag ihm: Wenn er mir Speisesalz bringt, schmiede ich ihm die Radreifen eckig.',
      options: [{ text: 'Härtesalz, zwei Säcke. Ich richte es aus.', goto: 'hub' }],
    },
    coal_delivery: {
      mood: 'happy',
      text: 'Lass hören. … Klingt wie Glas. Das ist Schwarzhand-Kohle, die brennt heiß und sauber. Drei Wochen habe ich mit Torf geschmiedet wie ein Lehrjunge. Hier, dein Botenlohn – und sag dem alten Rauchfang, er bekommt ein neues Türband für seine Hütte. Geschmiedet mit seiner eigenen Kohle.',
      options: [{ text: 'Ich richte es ihm aus.', goto: 'hub' }],
    },
    main_thorgrim: {
      mood: 'thinking',
      text: 'Singt. Hm. Dann stimmt die alte Geschichte: Die Sippe Silberader fand im Berg etwas, das heller war als Silber, und mauerte es ein, statt es zu verkaufen. Für Zwerge ist das die höchste Form von Furcht. Die Mauer hält seit dreihundert Jahren – aber Mauern wollen gepflegt werden. Mit Schlusskeilen aus kaltem Eisen bekommst du die Ader so dicht, dass kein Ton mehr herauskommt.',
      options: [
        { text: 'Ein Zwerg weiß, wie man einen Schlussstein setzt.', requires: [race('dwarf')], conditions: [NO_WEDGES], effects: GIVE_WEDGES, goto: 'main_thorgrim_given' },
        { text: 'Zeig mir, wo die Keile sitzen müssen.', requires: [talent('steinkunde')], conditions: [NO_WEDGES], effects: [...GIVE_WEDGES, xp('Zwergenkeile verstanden')], goto: 'main_thorgrim_given' },
        { text: 'Unter Freunden?', conditions: [{ flag: 'thorgrim.friend' }, NO_WEDGES], effects: GIVE_WEDGES, goto: 'main_thorgrim_given' },
        { text: 'Ich zahle dir die Keile – vierzig Gold.', requires: [gold(40)], conditions: [NO_WEDGES], effects: [{ type: 'takeGold', amount: 40 }, ...GIVE_WEDGES], goto: 'main_thorgrim_given' },
        { text: 'Ich überlege es mir.', goto: 'hub' },
      ],
    },
    main_thorgrim_given: {
      mood: 'neutral',
      text: 'Sechs Keile, kaltgeschmiedet. Setz sie von unten nach oben und schlag jeden nur einmal – Zwergenmauern mögen kein Gehämmer. Wenn es still wird, hast du es richtig gemacht. Wenn es lauter wird … geh zügig.',
      options: [{ text: 'Von unten nach oben. Verstanden.', goto: 'hub' }],
    },
  },
};

// ───────────────────────────── Vex: Bleikassette ─────────────────────────────

export const MAIN_VEX: StoryPart = {
  options: [
    {
      text: 'Du sammelst gefallene Sterne. Unter dem Berg liegt noch einer.',
      conditions: [...PREPARING, NO_DEAL],
      goto: 'main_vex',
    },
  ],
  nodes: {
    main_vex: {
      mood: 'smug',
      text: 'Noch einer. Natürlich – sie fallen selten allein. … Ich mache dir ein Angebot, und ich mache es nur einmal höflich: Diese Kassette ist mit Blei und Mondsilber ausgeschlagen. Was darin liegt, hört man nicht mehr rufen. Leg das Herz hinein und lass sie am Stolleneingang stehen; meine Leute hinterlegen zweihundert Gold bei eurem Vorsteher. Das Tal hat Ruhe, du hast Gold, und ich habe etwas, das in besseren Händen ist als in einer Mauer.',
      options: [
        {
          text: 'Abgemacht.',
          conditions: [NO_DEAL],
          effects: [{ type: 'giveItem', item: 'lead_casket' }, READY, { type: 'setFlag', flag: 'main.vex_deal' }],
          goto: 'main_vex_given',
        },
        { text: 'Wozu brauchst du sie wirklich?', requires: [talent('menschenkenntnis')], conditions: [{ notVisited: 'dlg.vex.main_vex_why' }], goto: 'main_vex_why' },
        { text: 'Nein.', goto: 'hub' },
      ],
    },
    main_vex_why: {
      mood: 'thinking',
      text: 'Du hörst genau hin. Gut. … Es gibt einen Ort im Süden, an dem man solche Steine sammelt, damit sie einander rufen können, ohne dass ein Dorf darüber liegt. Ob das klug ist, darüber streiten Klügere als wir. Mehr sage ich nicht.',
      options: [{ text: 'Das genügt mir.', once: true, effects: [xp('Vex durchschaut')], goto: 'main_vex' }, { text: 'Zurück zu deinem Angebot.', goto: 'main_vex' }],
    },
    main_vex_given: {
      mood: 'smug',
      text: 'Klug. Die Kassette ist schwerer, als sie aussieht – wie alle guten Entscheidungen. Und falls dir unterwegs Zweifel kommen: Du musst sie ja nicht benutzen.',
      options: [{ text: 'Wir werden sehen.', goto: 'hub' }],
    },
  },
};

// ───────────────────────────── Mirella: der Weg des Hüters ─────────────────────────────

export const MAIN_MIRELLA: StoryPart = {
  options: [
    {
      // Auftrag q_salt (Version 2.15): Bestellung für den Salzfuhrmann
      text: 'Der Salzfuhrmann fragt, was die Kräuterstube an Salz braucht.',
      conditions: [{ quest: 'q_salt', status: 'active' }, { notFlag: 'mirella.salt_order' }],
      effects: [{ type: 'setFlag', flag: 'mirella.salt_order' }],
      goto: 'salt_order',
    },
    {
      text: 'Ich trage Valdruns Stern. Könnte er den zweiten halten?',
      conditions: [...PREPARING, { flag: 'amulet.kept' }, { notFlag: 'main.keeper_ready' }],
      goto: 'main_mirella',
    },
  ],
  nodes: {
    salt_order: {
      mood: 'happy',
      text: 'Endlich! Ich lege seit dem Frühjahr in Asche ein, und alles schmeckt nach Kamin. Grobes Salz, ungemahlen, einen halben Sack. Salbei und Liebstöckel halten in Salz den ganzen Winter, und Mondkraut verliert darin seine Bitterkeit – das steht in keinem Buch, das habe ich von meiner Großmutter. Und frag ihn nach Salzblüte, falls die Sieder noch welche abschöpfen.',
      options: [{ text: 'Grobes Salz und Salzblüte. Ich sage es ihm.', goto: 'hub' }],
    },
    main_mirella: {
      mood: 'worried',
      text: 'Halten? Er wird ihn rufen, sobald du die Kammer betrittst – die Frage ist, ob du dabei stehen bleibst. Valdrun hat Mondkraut-Tinktur getrunken, bevor er an den Stern ging; das steht in meinem Kräuterbuch am Rand, in seiner Schrift. Sie hält das Herz ruhig, wenn zwei Lichter daran ziehen. Ich braue sie dir. Aber versprich mir, dass du umkehrst, wenn dir kalt wird.',
      options: [
        { text: 'Versprochen.', effects: [{ type: 'setFlag', flag: 'main.keeper_ready' }, READY], goto: 'main_mirella_given' },
        { text: 'Lieber nicht.', goto: 'hub' },
      ],
    },
    main_mirella_given: {
      mood: 'neutral',
      text: 'Trink. Schmeckt nach Wiese und ein bisschen nach Angst – das ist normal. Die Wirkung hält, bis du dem zweiten Stern gegenüberstehst. Danach hältst entweder du ihn oder er dich.',
      options: [{ text: 'Ich halte ihn.', goto: 'hub' }],
    },
  },
};
