import type { DialogDef, DialogOption } from '../types';

/**
 * Milo – Halbling, Schurke, einer der sieben Gefährten (Version 2.19). Wachsam, gesellig, auf seine Freiheit bedacht:
 * spricht beiläufig, schaut dabei nach dem zweiten Ausgang, macht Angebote, bei denen beide gewinnen und er sich einen
 * Ausweg offenhält. Kippt, wenn jemand für ihn entscheidet oder grelles Licht ihm den Überblick nimmt. Betrachtet
 * Schönes eine Spur zu lange, gibt es weiter und ist danach gelöster. Vorgaben zu Stimme, Gestik und Verhalten: docs/GEFAEHRTEN.md.
 *
 * Questlinie q_milo „Der zweite Vorschlag“ (Version 2.20): Handel zwischen Hilde und Brakk, zwei Enden (milo.deal_done).
 * Gibt den Tipp für Thorwalls Brückenfuge (milo.joint_tip). Anlaufstelle für q_mead; kann q_company beginnen.
 *
 * Eigene Flags: milo.gave_bead (Glasperle verschenkt). Liest: met.milo, q_company (Status), {player}.
 *
 * Folgeauftrag q_shaft „Wo die Luft zieht“ (Version 2.22, nach dem Rat am Feuer): Wetterschacht finden, Seil von
 * Pelaios, zweiter Ausgang (milo.shaft_done).
 */

const BYE = (): DialogOption => ({ text: 'Ich muss weiter. Bis später, Milo.', goto: 'end' });
const BACK = (): DialogOption => ({ text: 'Reden wir über etwas anderes.', goto: 'hub' });

const hub = (): DialogOption[] => [
  { text: 'Du wolltest den Wetterschacht suchen.', conditions: [{ quest: 'q_council', status: 'completed' }, { quest: 'q_shaft', status: 'notStarted' }], goto: 'shaft_offer' },
  { text: 'Ich habe den Wetterschacht gefunden. Ohne Seil ist er kein Weg.', conditions: [{ quest: 'q_shaft', stage: ['rope'] }], goto: 'shaft_rope' },
  { text: 'Das Seil hängt. Der Stollen hat einen zweiten Ausgang.', conditions: [{ quest: 'q_shaft', stage: ['tell'] }], effects: [{ type: 'setFlag', flag: 'milo.shaft_done' }, { type: 'completeQuest', quest: 'q_shaft', ending: 'default' }], goto: 'shaft_done' },
  { text: 'Wer sind „die sieben am Fluss“?', conditions: [{ quest: 'q_company', status: 'notStarted' }], effects: [{ type: 'startQuest', quest: 'q_company' }], goto: 'seven' },
  { text: 'Kann ich bei einem deiner Geschäfte helfen?', conditions: [{ quest: 'q_milo', status: 'notStarted' }], goto: 'deal_offer' },
  { text: 'Hilde will erst das Salz, Brakk erst den Riemen.', conditions: [{ quest: 'q_milo', stage: ['second'] }], goto: 'deal_stuck' },
  { text: 'Thorwall sagt, du weißt, wie man die Fuge an der Brücke öffnet.', conditions: [{ quest: 'q_thorwall', stage: ['joint'] }, { notFlag: 'milo.joint_tip' }], effects: [{ type: 'setFlag', flag: 'milo.joint_tip' }], goto: 'joint' },
  { text: 'Der Wirt schickt mich wegen seines Mets durchs halbe Tal.', conditions: [{ quest: 'q_mead', status: 'active' }], goto: 'adv_mead' },
  { text: 'Was treibst du den ganzen Tag im Dorf?', goto: 'deals' },
  { text: 'Warum schaust du immer zuerst nach dem Ausgang?', goto: 'light' },
  BYE(),
];

export const dialog: DialogDef = {
  id: 'dlg.milo',
  npc: 'milo',
  plainMood: true,
  entries: [
    { when: [{ any: [{ notFlag: 'met.milo' }, { notVisited: 'dlg.milo.intro' }] }], node: 'intro' },
    { node: 'start' },
  ],
  nodes: {
    intro: {
      // am Lager geht der Blick zum Ufer – auf dem Markt und unterwegs gibt es keins
      text: [
        { when: [{ npcAt: 'camp.*' }], text: '(Sein Blick geht kurz an dir vorbei – zum Weg, dann zum Ufer – und erst dann zu dir.) Entschuldige, alte Gewohnheit: Ich schaue immer zuerst, wo es wieder hinausgeht. Ich bin Milo. Ich gehöre zu den sieben, die am Fluss lagern; die anderen sechs sind die Ernsten. Wenn du etwas brauchst oder etwas loswerden willst: Ich kenne meistens jemanden.' },
        { text: '(Sein Blick geht kurz an dir vorbei – den Weg hinauf, den Weg hinunter – und erst dann zu dir.) Entschuldige, alte Gewohnheit: Ich schaue immer zuerst, wo es wieder hinausgeht. Ich bin Milo. Ich gehöre zu den sieben, die am Fluss lagern; die anderen sechs sind die Ernsten. Wenn du etwas brauchst oder etwas loswerden willst: Ich kenne meistens jemanden.' },
      ],
      options: hub(),
    },
    start: {
      text: [
        { when: [{ quest: 'q_company', status: 'completed' }, { npcAt: 'camp.f*' }], mood: 'happy', text: '{player}! Dein Platz ist der mit dem Blick auf den Pfad – den habe ich dir ausgesucht. Hab ich dir erzählt, wie Thorwall am Pass seinen Hammer gesucht hat? Er hatte ihn in der Hand. Beide Male.' },
        { when: [{ npcAt: ['market.stall2_front', 'smithy.yard', 'road.e1'] }, { hour: [11, 14] }], text: '(Er tritt einen Schritt aus der Sonne in den Schatten.) Zu hell hier, zu viele Stimmen. So ist es besser. Was gibt es, {player}?' },
        { text: '(Sein Blick geht kurz zum Weg und wieder zurück.) {player}. Gut, dich zu sehen. Was gibt es?' },
      ],
      options: hub(),
    },
    hub: { text: [{ text: '(Er lässt eine Münze über die Fingerknöchel wandern und fängt sie wieder.) Und sonst?' }], options: hub() },
    deals: {
      text: [
        { when: [{ notFlag: 'milo.gave_bead' }], text: 'Ich bringe Leute zusammen. Der Müller braucht geflickte Säcke, die Weberin in Lindenbruch hat Tuchreste und will Mehl. Ich trage nichts – ich sage nur beiden Bescheid, und für mich fällt ein Brot ab. Beide gewinnen, keiner schuldet mir etwas, und ich kann morgen weiterziehen, wenn mir danach ist. (Beim Reden dreht er eine blaue Glasperle zwischen den Fingern.)' },
        { text: 'Ich bringe Leute zusammen. Der Müller braucht geflickte Säcke, die Weberin in Lindenbruch hat Tuchreste und will Mehl. Ich trage nichts – ich sage nur beiden Bescheid, und für mich fällt ein Brot ab. Beide gewinnen, keiner schuldet mir etwas, und ich kann morgen weiterziehen, wenn mir danach ist.' },
      ],
      options: [
        { text: 'Und wenn ein Handel feststeckt?', goto: 'second' },
        { text: 'Was ist das für eine Perle?', conditions: [{ notFlag: 'milo.gave_bead' }], effects: [{ type: 'giveItem', item: 'glass_bead' }, { type: 'setFlag', flag: 'milo.gave_bead' }], goto: 'bead' },
        BACK(),
        BYE(),
      ],
    },
    second: {
      mood: 'smug',
      text: [{ text: 'Dann sage ich: Das war dein erster Vorschlag. Was ist der zweite? Es gibt immer einen zweiten. Man kann tauschen, man kann außen herumgehen, man kann die Sache anders hinstellen. Nur stehen bleiben kann man nicht. Und solange die anderen noch beraten, fasse ich schon mal an – dann ist die Hälfte erledigt, bis sie fertig sind.' }],
      options: [BACK(), BYE()],
    },
    bead: {
      text: [{ text: 'Die? (Er hält sie gegen das Licht und sieht sie einen Augenblick zu lange an.) Lag am Ufer. Schön, nicht? Wie sie das Licht hält. … Nimm du’s. Ich wollte es eben noch. Jetzt gerade ist es mir lieber, wenn du’s hast. (Er atmet aus und rollt die Schultern, als hätte er etwas Schweres abgestellt.) So ist es besser. Frag nicht, warum.' }],
      options: [BACK(), BYE()],
    },
    light: {
      text: [{ text: 'Weil ich einmal an einem Ort war, der nur einen hatte. Seither will ich sehen, wer kommt, und wissen, wo es hinausgeht. Mittags auf dem Markt sehe ich nichts. Alles blendet, alle reden, und irgendwer will, dass ich mich irgendwohin stelle. Dann gehe ich. Nicht weit – nur so weit, dass ich wieder alles sehe. Für mich entscheiden lasse ich nicht. Das hat einmal jemand getan, und es hat lange gedauert, bis ich wieder draußen war.' }],
      options: [BACK(), BYE()],
    },
    seven: {
      text: [{ text: 'Sieben Leute und eine Füchsin. Thorwall ist der Laute, den findest du abends am Feuer, östlich der Brücke am Fluss. Das Dorf macht einen Bogen um uns – das ist sein erster Vorschlag. Der zweite wärst du: Red mit jedem von uns, einmal reicht. Dann macht es der Nächste nach.' }],
      options: [BACK(), BYE()],
    },
    deal_offer: {
      text: [{ text: 'Eins steckt gerade fest, da kommst du recht. Brakk, der Hausierer, braucht einen neuen Tragriemen für die Kiepe; der alte hält noch drei Tage, sagt sein Rücken. Hilde in Lindenbruch webt Gurtband, das einen Ochsen hält. Sie will dafür Steinsalz, für ihr Färbebad. Brakk hat Salz. Klingt einfach. Geh zu beiden und frag, was jeder zuerst will – ich wette, da hakt es.' }],
      options: [
        { text: 'Ich frage beide.', conditions: [{ quest: 'q_milo', status: 'notStarted' }], effects: [{ type: 'startQuest', quest: 'q_milo' }], goto: 'deal_go' },
        BACK(),
        BYE(),
      ],
    },
    deal_go: {
      text: [{ text: 'Hilde steht vormittags auf dem Markt, sonst am Webstuhl in Lindenbruch. Brakk sitzt morgens unter der Linde, ist mittags auf dem Markt und nachmittags am Wegkreuz. Und komm wieder zu mir, bevor du einem von beiden etwas versprichst.' }],
      options: [BACK(), BYE()],
    },
    deal_stuck: {
      mood: 'smug',
      text: [{ text: '(Er lacht leise.) Natürlich. Jeder will zuerst haben und dann geben. Das war ihr erster Vorschlag. Und der zweite? Ich sehe sogar zwei. Du legst das Salz aus – einen Brocken Steinsalz, den gibt es bei Brakk selbst oder beim Salzfuhrmann. Dann schuldet dir Brakk etwas, und Schulden mag er nicht, also zahlt er gut. Oder keiner gibt zuerst: Beide legen ihre Ware mittags bei Alma auf den Weidezaun, gleichzeitig, und Alma sieht zu. Such es dir aus. Du trägst es, nicht ich.' }],
      options: [
        { text: 'Ich lege das Salz aus.', conditions: [{ quest: 'q_milo', stage: ['second'] }, { hasItem: 'rock_salt' }], effects: [{ type: 'takeItem', item: 'rock_salt' }, { type: 'setFlag', flag: 'milo.deal_done' }, { type: 'completeQuest', quest: 'q_milo', ending: 'advance' }], goto: 'deal_advance' },
        { text: 'Beide legen ihre Ware bei Alma auf den Zaun.', conditions: [{ quest: 'q_milo', stage: ['second'] }], effects: [{ type: 'setFlag', flag: 'milo.deal_done' }, { type: 'completeQuest', quest: 'q_milo', ending: 'fence' }], goto: 'deal_fence' },
        BACK(),
        BYE(),
      ],
    },
    deal_advance: {
      mood: 'happy',
      text: [{ text: 'Dann trägst du das Risiko, und dafür wirst du bezahlt. So ist es richtig. Ich sage beiden Bescheid. … Hier, Brakks Anteil für dich. Er hat ihn mir gestern schon hingelegt – er wusste, dass es einer auslegen würde. (Er zählt dir die Münzen in die Hand.) Und von heute an lässt er dir etwas nach; das habe ich gleich mit ausgehandelt.' }],
      options: [BACK(), BYE()],
    },
    deal_fence: {
      mood: 'happy',
      text: [{ text: 'Der gefällt mir besser. Keiner schuldet, keiner wartet, und Alma hat endlich etwas zu erzählen. … Brakk schickt dir das hier für die Lauferei, und er lässt dir von heute an etwas nach. Merk dir den Zaun: Ein Ort, an dem beide gleichzeitig loslassen müssen, löst die Hälfte aller Händel.' }],
      options: [BACK(), BYE()],
    },
    joint: {
      mood: 'smug',
      text: [{ text: 'Hab ich längst gesehen. Thorwall will, dass man sie „öffnet“ – typisch. Die geht nicht auf, wenn man drückt; drücken ist der erste Vorschlag. Schieb den Stein nach links, mit zwei Fingern, bis es klickt. Dann hebt er sich von selbst. Ich habe es nicht gemacht, weil die Wache hinsah. Dir sieht keiner auf die Finger.' }],
      options: [BACK(), BYE()],
    },
    adv_mead: {
      text: [{ text: 'Dreimal durchs Tal für ein Fass Met? Das ist der erste Vorschlag. Der zweite: Frag jeden, bevor du losgehst, was er vom Nächsten braucht – dann trägst du auf dem Hinweg schon mit, was du auf dem Rückweg holen müsstest. Und wenn dir unterwegs einer ein besseres Geschäft anbietet: Hör es dir an. Aber sag dem Wirt, wie du dich entschieden hast. Hintenherum hält kein Handel.' }],
      options: [BACK(), BYE()],
    },
    shaft_offer: {
      text: [{ text: '(Er sieht nicht dich an, sondern den Hang im Norden.) Suchen wollte ich ihn. Gefunden habe ich drei Stellen, an denen er nicht ist. Ein Stollen braucht Luft, also gibt es ein Loch, und das Loch liegt oben am Hang über dem Mundloch. Nur gehe ich dort nicht allein hinauf, solange keiner weiß, wer am Tor ein und aus geht. Das war mein erster Vorschlag. Der zweite: Du gehst, und ich sage dir, worauf du achtest.' }],
      options: [
        { text: 'Worauf achte ich?', conditions: [{ quest: 'q_shaft', status: 'notStarted' }], effects: [{ type: 'startQuest', quest: 'q_shaft' }], goto: 'shaft_how' },
        BACK(),
        BYE(),
      ],
    },
    shaft_how: {
      text: [{ text: 'Auf die Luft. Nimm eine Fackel mit – nicht zum Leuchten, zum Schauen: Wo die Flamme sich flach legt, obwohl kein Wind geht, da atmet der Berg. Wer ein Auge für den Wald hat, sieht es am Farn; wer gute Ohren hat, hört es. Und wenn du ihn hast: nicht hineinsteigen. Erst klären wir, wie man wieder herauskommt. Dann, wie man hineingeht.' }],
      options: [BACK(), BYE()],
    },
    shaft_rope: {
      text: [{ text: '(Er zählt etwas an den Fingern ab.) Vier Atemzüge, bis der Stein aufschlägt? Dann sind es gut fünfzehn Schritt. Mein Seil reicht für einen Gartenzaun. Frag Pelaios. Der schießt seit Tagen dasselbe Seil auf und wieder ab, und wenn du ihm sagst, wofür es ist, fragt er nur, wer oben hält. Sag: ein Eichenpflock. Der gefällt ihm besser als jeder von uns.' }],
      options: [BACK(), BYE()],
    },
    shaft_done: {
      mood: 'happy',
      text: [
        { when: [{ npcAt: 'camp.f*' }], text: '(Er atmet aus und setzt sich – richtig, mit dem Rücken zum Pfad.) Zwei Wege hinaus. Jetzt kann man über den Stollen reden wie über jeden anderen Keller. … Hier. (Er hält einen Bernstein gegen das Feuer, eine Spur zu lange.) Der liegt seit dem Pass in meiner Tasche. Nimm du’s. Mir ist gerade lieber, wenn du’s hast. Und eine Fackel dazu, für den Rückweg.' },
        // nicht am Feuer (Markt, Ufer, Brücke, unterwegs): kein Sitzplatz, kein Feuer
        { text: '(Er atmet aus, lange.) Zwei Wege hinaus. Jetzt kann man über den Stollen reden wie über jeden anderen Keller. … Hier. (Er hält einen Bernstein ins Licht, eine Spur zu lange.) Der liegt seit dem Pass in meiner Tasche. Nimm du’s. Mir ist gerade lieber, wenn du’s hast. Und eine Fackel dazu, für den Rückweg.' },
      ],
      options: [BACK(), BYE()],
    },
  },
};
