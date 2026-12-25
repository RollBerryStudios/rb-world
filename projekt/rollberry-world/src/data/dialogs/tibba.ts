import type { DialogDef, DialogOption } from '../types';

/**
 * Tibba – Gnomin, Hexenmeisterin, eine der sieben Gefährten (Version 2.19). Neugierig und handlungsfähig: Wird etwas
 * Magisches interessant, spricht sie schneller und genauer und will wissen, was jemand selbst gesehen hat. Ihr
 * Geheimnis: ein Zeichen unter dem Kragen, durch das „die Königin“ miterlebt – spürbar als kurze Unterbrechung (der
 * Blick bleibt hängen, sie fängt den Satz neu an). Was es bedeutet, vertraut sie erst an, wenn der Platz am Feuer
 * vergeben ist. Vorgaben zu Stimme, Gestik und Verhalten: docs/GEFAEHRTEN.md.
 *
 * Questlinie q_tibba „Selbst gesehen“ (Version 2.20): Augenschein an der Alten Warte, Kreidezeichen am Aufgang –
 * die Bindung lockert sich an einer Stelle (tibba.told_ruin, tibba.answered). Anlaufstelle für q_ruin und q_undead;
 * kann q_company beginnen.
 *
 * Eigene Flags: tibba.heard_ruin, tibba.confided. Liest: met.tibba, q_company, q_ruin (Status), {player}.
 *
 * In q_year (Version 2.22) gibt sie die dritte Antwort – aber erst, wenn die Spielfigur selbst in der Vorkammer
 * gestanden hat (tibba.year_seen).
 */

const BYE = (): DialogOption => ({ text: 'Ich sage Bescheid, wenn ich etwas selbst sehe, Tibba.', goto: 'end' });
const BACK = (): DialogOption => ({ text: 'Reden wir über etwas anderes.', goto: 'hub' });

const hub = (): DialogOption[] => [
  { text: 'Ich habe vor der Kammer gestanden, in der der Stern liegt.', conditions: [{ quest: 'q_year', status: 'active' }, { flag: 'q_year.marks' }, { notFlag: 'tibba.year_seen' }], goto: 'year_where' },
  { text: 'Wer sind „die sieben am Fluss“?', conditions: [{ quest: 'q_company', status: 'notStarted' }], effects: [{ type: 'startQuest', quest: 'q_company' }], goto: 'seven' },
  { text: 'Ich war an der Alten Warte. Ich stand am Aufgang.', conditions: [{ quest: 'q_tibba', stage: ['tell'] }, { notFlag: 'tibba.told_ruin' }], goto: 'tell' },
  {
    text: 'Dein Zeichen ist an einer Stelle von selbst verblasst.',
    conditions: [{ quest: 'q_tibba', stage: ['answer'] }],
    effects: [{ type: 'setFlag', flag: 'tibba.answered' }, { type: 'completeQuest', quest: 'q_tibba', ending: 'default' }],
    goto: 'answer',
  },
  { text: 'Was hast du über die Alte Warte zusammengetragen?', conditions: [{ quest: 'q_ruin', status: 'active' }], goto: 'adv_ruin' },
  { text: 'An der Alten Warte finden die Toten keine Ruhe.', conditions: [{ quest: 'q_undead', status: 'active' }], goto: 'adv_undead' },
  { text: 'Was willst du von den Leuten hier wissen?', goto: 'ask' },
  { text: 'Ich war selbst in der Gruft unter der Alten Warte.', conditions: [{ quest: 'q_ruin', status: 'completed' }, { notFlag: 'tibba.heard_ruin' }], effects: [{ type: 'setFlag', flag: 'tibba.heard_ruin' }], goto: 'witness' },
  { text: 'Du hältst manchmal mitten im Satz inne.', conditions: [{ notFlag: 'tibba.confided' }], goto: 'pause' },
  BYE(),
];

export const dialog: DialogDef = {
  id: 'dlg.tibba',
  npc: 'tibba',
  plainMood: true,
  entries: [
    { when: [{ any: [{ notFlag: 'met.tibba' }, { notVisited: 'dlg.tibba.intro' }] }], node: 'intro' },
    { node: 'start' },
  ],
  nodes: {
    intro: {
      text: [{ text: 'Guten Tag! Ich wollte dich gerade … (Ihr Blick bleibt einen Atemzug lang an etwas hängen, das nicht da ist; dann fängt sie den Satz neu an.) Entschuldige. Noch einmal von vorn: Ich bin Tibba, Hexenmeisterin, eine von den sieben am Fluss. Ich frage die Leute hier, was sie gesehen haben – selbst gesehen, nicht gehört.' }],
      options: hub(),
    },
    start: {
      text: [
        { when: [{ flag: 'tibba.confided' }], mood: 'happy', text: '{player}. Bei dir muss ich den Satz nicht zweimal anfangen. Das ist angenehmer, als du ahnst. Was hast du gesehen?' },
        { when: [{ npcAt: 'cemetery.path' }], text: 'Ich lese die Namen auf den Steinen. Bei manchen bleibt mein Blick hängen, und ich bin nicht sicher, ob ich es bin, die hinsieht. … Was gibt es, {player}?' },
        { text: 'Ah, {player}. Hast du etwas gesehen, seit wir uns gesprochen haben? Selbst, meine ich.' },
      ],
      options: hub(),
    },
    hub: { text: [{ text: 'Noch etwas? Ich höre zu. Beide Ohren, versprochen.' }], options: hub() },
    ask: {
      text: [{ text: 'Alles über die Alte Warte im Dämmerwald. Der halbe Markt weiß, dass es dort flüstert – gesehen hat es keiner. Die Müllerin hat es von der Bäuerin, die Bäuerin von einem Fuhrmann. Ich will den Fuhrmann. Besser noch: jemanden, der selbst dort stand. Dann frage ich, wo genau, zu welcher Stunde und was zuerst zu sehen war. Aus Erzähltem lässt sich nichts ablesen.' }],
      options: [
        { text: 'Ich gehe selbst zur Alten Warte und sehe nach.', conditions: [{ quest: 'q_tibba', status: 'notStarted' }], effects: [{ type: 'startQuest', quest: 'q_tibba' }], goto: 'go_see' },
        BACK(),
        BYE(),
      ],
    },
    witness: {
      mood: 'happy',
      text: [{ text: 'Selbst? (Sie spricht schneller.) Dann bist du {der Erste, den|die Erste, die} ich fragen kann, statt nur zuzuhören. Ich will alles wissen: ob die Zeichen schon hell waren oder erst unter der Hand, welches zuerst kam, ob die Luft kälter wurde. Aber nicht zwischen Tür und Angel. Erzähl es mir der Reihe nach, wenn wir einmal am Feuer sitzen. Für heute genügt mir, dass es jemanden gibt, der dort stand.' }],
      options: [BACK(), BYE()],
    },
    pause: {
      text: [
        { when: [{ quest: 'q_company', status: 'completed' }], text: 'Das ist dir aufgefallen. Und du sitzt inzwischen an unserem Feuer. … Gut. Frag.' },
        { text: 'Das fällt dir auf. Den meisten nicht. … Frag mich nachher noch mal, warum ich eben so still war. Nicht hier, und nicht, solange wir uns kaum kennen.' },
      ],
      options: [
        { text: 'Warum warst du so still?', conditions: [{ quest: 'q_company', status: 'completed' }], once: true, effects: [{ type: 'setFlag', flag: 'tibba.confided' }], goto: 'queen' },
        BACK(),
        BYE(),
      ],
    },
    queen: {
      mood: 'thinking',
      text: [{ text: 'Unter dem Kragen trage ich ein Zeichen. Es gehört nicht mir. Durch das Zeichen erlebt jemand mit, was ich erlebe – ich nenne sie die Königin, weil sie sich so benimmt. Wenn es jemandem schlecht geht, spüre ich, dass sie sich freut. Dann werde ich still, weil ich entscheide, was ich damit mache. Meistens helfe ich zuerst und denke später. … Ich suche jemanden, der mir genau sagen kann, welche Bindung sich lösen lässt und was dann von meinen Kräften bleibt. Wenn du so jemandem begegnest, will ich es wissen.' }],
      options: [BACK(), BYE()],
    },
    seven: {
      text: [{ text: 'Sieben Leute, ein Feuer, zu viele Meinungen. Thorwall führt das Wort; abends findest du uns östlich der Brücke am Fluss. Im Dorf redet man über uns, nicht mit uns – also weiß keiner etwas aus erster Hand. Du könntest {der Erste sein, der|die Erste sein, die} uns alle selbst gesehen hat. Das wäre mir etwas wert.' }],
      options: [BACK(), BYE()],
    },
    go_see: {
      text: [{ text: 'Selbst. Gut. Dann sieh genau hin, ich frage dich danach aus: Wo stehst du? Was hörst du zuerst – und was siehst du zuerst? Geh nicht hinein, wenn du nicht musst. Der Aufgang genügt mir. Und merk dir, was du erwartest, bevor du ankommst; dann kannst du es nachher abziehen.' }],
      options: [BACK(), BYE()],
    },
    tell: {
      text: [{ text: 'Am Aufgang also. Dann frage ich genau, solange du es noch vor dir hast: Das Flüstern dort – kam es eher aus den Mauern oder aus dem Boden?' }],
      options: [
        { text: 'Aus dem Boden, unter den Stufen.', conditions: [{ notFlag: 'tibba.told_ruin' }], effects: [{ type: 'giveItem', item: 'chalk_sigil' }, { type: 'setFlag', flag: 'tibba.told_ruin' }], goto: 'tell_ground' },
        { text: 'Aus den Mauern.', conditions: [{ notFlag: 'tibba.told_ruin' }], effects: [{ type: 'giveItem', item: 'chalk_sigil' }, { type: 'setFlag', flag: 'tibba.told_ruin' }], goto: 'tell_walls' },
        { text: 'Ich habe dort kein Flüstern gehört.', conditions: [{ notFlag: 'tibba.told_ruin' }], effects: [{ type: 'giveItem', item: 'chalk_sigil' }, { type: 'setFlag', flag: 'tibba.told_ruin' }], goto: 'tell_none' },
        BYE(),
      ],
    },
    answer: {
      mood: 'happy',
      text: [{ text: 'An einer Stelle. Nur an einer? (Sie spricht schneller.) Oben links, wo sich die Striche kreuzen – das ist der Knoten. Dann bricht das, was dort oben liegt, keine Bindung. Es lockert sie, an genau einem Punkt. Das ist kein Zufall, das ist eine Möglichkeit. … (Ihr Blick bleibt hängen, länger als sonst.) … Sie hat es auch gesehen. Es gefällt ihr nicht. Das ist die beste Nachricht seit dem Pass. – Ich helfe dir, wobei du willst. Frag mich nachher noch mal, warum ich eben so still war.' }],
      options: [BACK(), BYE()],
    },
    adv_ruin: {
      text: [{ text: 'Nur das, was jemand selbst gesehen hat – und das ist wenig. Die Steintafel am Aufgang nennt eine Reihenfolge: zuerst der Mond, dann der Fluss, zuletzt die Eiche. Drei Steine, drei Zeichen. Wer die Ordnung bricht, den weist der Stein zurück; so steht es da, und das habe ich mit eigenen Augen gelesen. Alles andere – blaue Lichter, Stimmen – ist Erzähltes. Wenn du dort etwas siehst: Merk dir, wo du standest.' }],
      options: [BACK(), BYE()],
    },
    adv_undead: {
      text: [{ text: '(Ihr Blick bleibt einen Atemzug lang hängen.) … Entschuldige. Wenn Tote nicht ruhen, freut sich jemand, den ich kenne. Deshalb sage ich es deutlich: Bring sie zur Ruhe, nicht zu Fall. Schwester Elinor kennt den Ritus – frag sie, was du dafür brauchst, und frag genau. Ein halber Ritus ist schlimmer als keiner.' }],
      options: [BACK(), BYE()],
    },
    year_where: {
      mood: 'surprised',
      text: [{ text: 'Hast du die Kerben selbst gesehen? Erzähl mir genau, wo du standest. (Sie spricht schneller.) Vor der Platte, die vermauerte Kammer zur Linken? Und das Summen – kam es durch die Luft oder durch den Boden?' }],
      options: [
        { text: 'Durch die Sohlen. Als stünde man auf einer Saite.', conditions: [{ notFlag: 'tibba.year_seen' }], effects: [{ type: 'setFlag', flag: 'tibba.year_seen' }], goto: 'year_seen' },
        BACK(),
        BYE(),
      ],
    },
    year_seen: {
      mood: 'thinking',
      text: [{ text: 'Dann ist es so, wie ich … (Ihr Blick bleibt an etwas hängen, das nicht da ist. Sie fängt den Satz noch einmal an.) Dann ist es so: Es schläft nicht, weil man es einmauert. Die Mauer ist für uns, nicht für ihn. Es schläft, weil jemand dabei war, bis es eingeschlafen ist – und es wacht auf, wenn es merkt, dass keiner mehr kommt. Ich weiß, wie es ist, wenn etwas durch einen hindurch zuhört. Sag Lionora den Satz mit der Mauer. Den Rest braucht sie nicht.' }],
      options: [BACK(), BYE()],
    },
    tell_ground: {
      mood: 'thinking',
      text: [{ text: 'Aus dem Boden. (Ihr Blick bleibt hängen; sie fängt den Satz neu an.) Aus dem Boden – das passt zu nichts, was man mir erzählt hat, also ist es wahrscheinlich wahr. Hier. Das ist Kreide, und das Zeichen, das ich hineingeritzt habe, ist meins, nicht ihres. Zieh es am ersten Stein des Aufgangs nach, in einem Zug, ohne abzusetzen. Dann sieh zu, was damit geschieht. Ich will wissen, ob dort etwas bindet – oder löst.' }],
      options: [BACK(), BYE()],
    },
    tell_walls: {
      mood: 'thinking',
      text: [{ text: 'Aus den Mauern. Das sagen auf dem Markt alle – aber du bist {der Erste, der|die Erste, die} es selbst gehört hat. (Ihr Blick bleibt hängen; sie fängt den Satz neu an.) Dann prüfen wir es. Hier. Das ist Kreide, und das Zeichen, das ich hineingeritzt habe, ist meins, nicht ihres. Zieh es am ersten Stein des Aufgangs nach, in einem Zug, ohne abzusetzen. Dann sieh zu, was damit geschieht. Ich will wissen, ob dort etwas bindet – oder löst.' }],
      options: [BACK(), BYE()],
    },
    tell_none: {
      mood: 'thinking',
      text: [{ text: 'Kein Flüstern. Das ist auch eine Auskunft, und eine ehrlichere als alle vom Markt. (Ihr Blick bleibt hängen; sie fängt den Satz neu an.) Dann prüfen wir es anders. Hier. Das ist Kreide, und das Zeichen, das ich hineingeritzt habe, ist meins, nicht ihres. Zieh es am ersten Stein des Aufgangs nach, in einem Zug, ohne abzusetzen. Dann sieh zu, was damit geschieht. Ich will wissen, ob dort etwas bindet – oder löst.' }],
      options: [BACK(), BYE()],
    },
  },
};
