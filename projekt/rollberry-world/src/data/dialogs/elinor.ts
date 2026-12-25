import type { Condition, DialogDef, DialogOption, Effect, Requirement } from '../types';
import { atStage } from '../quests';
import { anyTalent, gold, klass, talent, xp } from './hurdles';
import { MAIN_ELINOR } from './mainStory';

/**
 * Schwester Elinor Silberhain – hochelfische Priesterin des Morgenlichts.
 * Heilung & Fluchbann, Wissen über Valdrun und den Stern, Entscheidung in q_ruin (Tempel / behalten).
 * Auftraggeberin von q_undead (nach ruin.amulet_taken): Ritus mit geweihtem Öl nachts an den Gebeinen, die Wächter
 * auf Abstand halten – schenkt einmal Weihwasser (mehr bei Mirella). Bestattungsriten: [Glaube] oder [Geschichte],
 * sonst Verweis auf die Chronik; Valdruns Wächter: [Menschenkenntnis], [Kleriker] oder wer Valdruns Münzen kennt
 * (→ lore.valdrun_guardians). Obdach der Gläubigen (Akolythen heilt sie kostenlos), Morgenandacht für Gläubige.
 */
const D = 'dlg.elinor';
const ACOLYTE = { background: 'acolyte' };
const HAS_AMULET: Requirement = { cond: { hasItem: 'amulet_star' }, reason: 'Du hast das Sternenamulett nicht dabei.' };
const BEFORE_DECIDE = ['investigate', 'read_tablet', 'open_seal', 'find_source'];
/** Annahme von q_undead: geweihtes Öl für den Ritus und einmal Weihwasser gegen die Wächter */
const ACCEPT_UNDEAD: Effect[] = [
  { type: 'startQuest', quest: 'q_undead' },
  { type: 'giveItem', item: 'sacred_oil' },
  { type: 'giveItem', item: 'holy_water' },
];
/** Wer weiß, dass Valdruns Silber einen Eid trägt (Berthold, Vex oder Thorgrim) */
const KNOWS_OATH_COINS = {
  any: [
    { flag: 'rumor.vex_coins' },
    { visited: 'dlg.vex.coins_confronted' },
    { visited: 'dlg.vex.reveal_arcana' },
    { visited: 'dlg.thorgrim.mine_lore' },
  ],
};

/** im Tempel (Altar): Begrüßungen, die das Haus des Morgenlichts voraussetzen, gelten nur dort (Version 2.24) */
const IN_TEMPLE: Condition = { npcAt: 'temple.*' };

const HUB: DialogOption[] = [
  // ── Hauptgeschichte „Was aus den Sternen fällt“ (mainStory.ts) ──
  ...MAIN_ELINOR.options,
  // ── Quest „Das Flüstern der Alten Warte“ ──
  {
    text: 'Ich habe dieses Amulett in der Alten Warte gefunden.',
    conditions: [{ quest: 'q_ruin', status: 'notStarted' }, { hasItem: 'amulet_star' }],
    effects: [{ type: 'startQuest', quest: 'q_ruin' }],
    goto: 'amulet_found',
  },
  {
    text: 'Ich habe die Quelle der Lichter gefunden – dieses Amulett.',
    conditions: [...atStage('q_ruin', ...BEFORE_DECIDE), { hasItem: 'amulet_star' }],
    effects: [{ type: 'setStage', quest: 'q_ruin', stage: 'decide' }],
    goto: 'amulet_talk',
  },
  {
    text: 'Was soll ich mit dem Sternenamulett tun?',
    conditions: [...atStage('q_ruin', 'decide'), { hasItem: 'amulet_star' }],
    goto: 'amulet_talk',
  },
  // ── Quest „Ruhelose Gebeine“ ──
  {
    text: 'Der Ritus ist vollzogen. Valdruns Wächter ruhen.',
    conditions: atStage('q_undead', 'return'),
    effects: [
      { type: 'setFlag', flag: 'q_undead.reported' },
      { type: 'completeQuest', quest: 'q_undead' },
    ],
    goto: 'undead_done',
  },
  { text: 'Ist an der Alten Warte wieder Ruhe eingekehrt, Schwester?', conditions: [{ quest: 'q_undead', status: 'notStarted' }, { flag: 'ruin.amulet_taken' }], goto: 'undead_offer' },
  { text: 'Wegen der Toten in der Warte …', conditions: atStage('q_undead', 'slay', 'rite'), goto: 'undead_progress' },
  { text: 'Hast du noch Weihwasser für mich?', conditions: [{ quest: 'q_undead', status: 'active' }], goto: 'holy_water' },
  // ── Dienste ──
  {
    text: 'Kannst du meine Wunden heilen? (15 Gold)',
    conditions: [{ hpBelowMax: true }, { notFlag: 'amulet.temple' }, { not: ACOLYTE }],
    requires: [gold(15)],
    effects: [{ type: 'service', service: 'heal', cost: 15 }],
    goto: 'healed',
  },
  {
    text: 'Gewährst du mir Obdach und Heilung, im Namen des Lichts?',
    conditions: [{ hpBelowMax: true }, { notFlag: 'amulet.temple' }, ACOLYTE],
    effects: [{ type: 'service', service: 'heal', cost: 0 }],
    goto: 'healed',
  },
  {
    text: 'Kannst du meine Wunden heilen?',
    conditions: [{ hpBelowMax: true }, { flag: 'amulet.temple' }],
    effects: [{ type: 'service', service: 'heal', cost: 0 }],
    goto: 'healed',
  },
  { text: 'Kannst du mich heilen?', conditions: [{ not: { hpBelowMax: true } }], goto: 'not_hurt' },
  {
    text: 'Bitte nimm diesen Fluch von mir. (25 Gold)',
    conditions: [{ cursed: true }, { notFlag: 'amulet.temple' }],
    requires: [gold(25)],
    effects: [{ type: 'service', service: 'cure', cost: 25 }],
    goto: 'cured',
  },
  {
    text: 'Bitte nimm diesen Fluch von mir.',
    conditions: [{ cursed: true }, { flag: 'amulet.temple' }],
    effects: [{ type: 'service', service: 'cure', cost: 0 }],
    goto: 'cured',
  },
  // ── Glaube ──
  { text: 'Darf ich die Morgenandacht mit dir halten?', conditions: [{ talent: 'glaube' }, IN_TEMPLE, { hour: [6, 8] }], goto: 'prayer' },
  { text: 'Auch ich trage die Sonnenscheibe des Morgenlichts.', conditions: [{ class: 'cleric' }, { notVisited: `${D}.cleric` }], goto: 'cleric' },
  // ── Themen ──
  { text: 'Wer war Valdrun?', goto: 'valdrun' },
  { text: 'Erzähl mir von der Morgenlicht-Göttin.', goto: 'goddess' },
  { text: 'Was hältst du von Vex?', conditions: [{ flag: 'met.vex' }], goto: 'vex' },
  { text: 'Lebt wohl, Schwester.' },
];

export const dialog: DialogDef = {
  id: D,
  npc: 'elinor',
  entries: [{ when: [{ notFlag: 'met.elinor' }], node: 'first' }, { node: 'start' }],
  nodes: {
    ...MAIN_ELINOR.nodes,
    first: {
      mood: 'happy',
      text: [
        {
          when: [{ hasItem: 'amulet_star' }],
          text: 'Halt. Tritt näher … Dieses Licht an dir – ich kenne es. Ich bin Schwester Elinor Silberhain, und ich glaube, wir müssen reden.',
        },
        {
          when: [{ race: 'high_elf' }],
          text: 'Ein Kind der hohen Häuser, hier in Eichenfurt? Sei willkommen im Licht des Morgens. Ich bin Schwester Elinor Silberhain. Es ist lange her, dass ich jemandem aus meinem Volk begegnet bin.',
        },
        {
          when: [{ race: 'tiefling' }, IN_TEMPLE],
          text: 'Sei willkommen im Haus des Morgenlichts. Das Licht fragt nicht nach Hörnern, nur nach dem Herzen. Ich bin Schwester Elinor Silberhain.',
        },
        {
          when: [{ race: 'orc' }, IN_TEMPLE],
          text: 'Willkommen. Brakka, der Lehrling des Schmieds, kam vor Jahren auch voller Misstrauen durch diese Tür. Heute singt sie im Morgengebet am lautesten – und am schiefsten. Ich bin Schwester Elinor.',
        },
        {
          when: [IN_TEMPLE],
          text: 'Sei willkommen im Tempel des Morgenlichts. Ich bin Schwester Elinor Silberhain. Wenn dich Wunden plagen – sichtbare oder unsichtbare –, so sprich.',
        },
        {
          when: [{ npcAt: 'cemetery' }],
          text: 'Sei gegrüßt. Du triffst mich bei den Toten von Eichenfurt – sie bekommen jeden Nachmittag Besuch. Ich bin Schwester Elinor Silberhain, Priesterin des Morgenlichts. Wenn dich Wunden plagen – sichtbare oder unsichtbare –, so sprich.',
        },
        {
          text: 'Sei gegrüßt. Ich bin Schwester Elinor Silberhain, Priesterin des Morgenlichts; der Tempel steht nördlich vom Markt. Wenn dich Wunden plagen – sichtbare oder unsichtbare –, so sprich.',
        },
      ],
      options: HUB,
    },
    start: {
      text: [
        {
          when: [{ hasItem: 'amulet_star' }],
          text: 'Dieses Licht … du trägst es bei dir. Ich spüre seine Kälte bis hierher. Valdruns Stern. Wir müssen reden, {player}.',
        },
        {
          when: [{ cursed: true }],
          text: 'Du bist blass, und deine Hände zittern. Eine Kälte, die nicht von dieser Welt ist, hält dich fest. Komm näher, ich kann dir helfen.',
        },
        {
          when: atStage('q_ruin', 'report'),
          text: 'Du hast getan, was getan werden musste. Nun geh zu Aldric – er schläft seit Wochen schlecht, und er verdient es zu erfahren, dass es vorbei ist.',
        },
        {
          when: atStage('q_undead', 'return'),
          text: 'Du riechst nach Lampenöl und Morgenlicht, {player}. Ich habe es heute früh bei der Andacht gespürt – als hätte jemand ein Fenster geöffnet. Erzähl mir alles.',
        },
        {
          when: [{ quest: 'q_undead', status: 'completed' }],
          text: 'Seit Varn und seine Männer ruhen, brennt ihre Kerze Tag und Nacht, und sie flackert nie. Ich glaube, sie sind dankbar, {player}. Ich bin es jedenfalls.',
        },
        {
          when: [{ quest: 'q_undead', status: 'notStarted' }, { flag: 'ruin.amulet_taken' }, { notFlag: 'amulet.temple' }],
          text: 'Du kommst gerade recht, {player}. Ich habe heute Nacht kaum geschlafen. Über der Warte brennen Lichter, die nicht blau sind, sondern grün. Grabesgrün.',
        },
        {
          when: [{ flag: 'amulet.temple' }],
          text: '{player}! Seit der Stern auf dem Podest ruht, ist das Morgenlicht heller als seit hundert Jahren. Die Göttin vergisst nicht, wer ihr dient.',
        },
        {
          when: [{ flag: 'amulet.vex' }],
          text: 'Du bist zurück. Der Stern ist fort – mit ihr. Ich bete, dass du wusstest, was du getan hast.',
        },
        {
          when: [{ flag: 'amulet.kept' }],
          text: 'Du trägst ihn, nicht wahr? Ich sehe sein Leuchten unter deinem Kragen. Valdrun trug ihn einst ebenso. Möge dein Herz reiner bleiben als seins.',
        },
        {
          when: [{ npcAt: 'cemetery' }],
          text: 'Ich spreche gerade mit den Toten. Sie haben Geduld – du sicher weniger. Was brauchst du?',
        },
        {
          when: [IN_TEMPLE, { hour: [6, 8] }],
          text: 'Die Morgenandacht ist fast vorüber. Tritt näher, das Licht hat Platz für alle.',
        },
        { when: [IN_TEMPLE], text: 'Sei gegrüßt, {player}. Was führt dich ins Haus des Morgenlichts?' },
        { text: 'Sei gegrüßt, {player}. Was führt dich zu mir?' },
      ],
      options: HUB,
    },
    hub: {
      text: 'Gibt es noch etwas, das dein Herz beschwert?',
      options: HUB,
    },

    // ── Dienste ──
    healed: {
      mood: 'happy',
      text: [
        {
          when: [ACOLYTE, { notFlag: 'amulet.temple' }],
          text: 'Wer dem Licht dient, findet in diesem Haus Obdach – so war es immer, und so bleibt es. Spürst du die Wärme? Deine Wunden schließen sich. Und nun steh auf, du hast Arbeit vor dir.',
        },
        {
          when: [{ flag: 'amulet.temple' }],
          text: 'Für dich ist das Licht umsonst. Spürst du die Wärme? Deine Wunden schließen sich. Geh behutsam mit deinem Leib um – er ist geliehen, nicht geschenkt.',
        },
        {
          text: 'Spürst du die Wärme? Das ist das Licht des Morgens. Deine Wunden schließen sich. Geh behutsam mit deinem Leib um – er ist geliehen, nicht geschenkt.',
        },
      ],
      options: [{ text: 'Danke, Schwester.', goto: 'hub' }],
    },
    not_hurt: {
      mood: 'neutral',
      text: 'Ich sehe keine Wunde an dir, die meiner Hilfe bedarf. Spar dein Gold für schlechtere Tage – die kommen ganz von allein.',
      options: [{ text: 'Dann ist es gut.', goto: 'hub' }],
    },
    cured: {
      mood: 'happy',
      text: 'Weiche, Kälte, dem Licht des Morgens! … Da. Der Fluch ist gebannt. Atme tief durch. Leichter, nicht wahr?',
      options: [{ text: 'Viel leichter. Danke.', goto: 'hub' }],
    },

    // ── Quest: Sternenamulett ──
    amulet_found: {
      mood: 'surprised',
      text: 'Du warst in der Warte – ganz allein, ohne dass dich jemand geschickt hat? Mutig oder töricht, das wird sich zeigen. Aldric wird davon hören wollen. Doch zuerst: dieses Amulett.',
      options: [
        {
          text: 'Was ist das für ein Amulett?',
          conditions: atStage('q_ruin', ...BEFORE_DECIDE),
          effects: [{ type: 'setStage', quest: 'q_ruin', stage: 'decide' }],
          goto: 'amulet_talk',
        },
        { text: 'Was ist das für ein Amulett?', conditions: atStage('q_ruin', 'decide'), goto: 'amulet_talk' },
        { text: 'Darüber rede ich ein andermal.', goto: 'hub' },
      ],
    },
    amulet_talk: {
      mood: 'worried',
      text: 'Valdruns Stern – der Splitter eines gefallenen Sterns, in Silber gefasst. Er ruft nach seinesgleichen und nährt sich von Träumen. Valdrun hielt ihn im Zaum, solange er lebte. Nun liegt die Entscheidung bei dir. Ich bitte dich: Lass ihn im Licht des Morgens ruhen.',
      options: [
        {
          text: 'Ich lege den Stern in den Tempel, ins Licht des Morgens.',
          conditions: atStage('q_ruin', 'decide'),
          requires: [HAS_AMULET],
          effects: [
            { type: 'takeItem', item: 'amulet_star' },
            { type: 'setFlag', flag: 'amulet.temple' },
            { type: 'setFlag', flag: 'blessing.elinor' },
            { type: 'setCurse', value: false },
            { type: 'giveGold', amount: 40 },
            { type: 'setFlag', flag: 'q_ruin.decided' },
          ],
          goto: 'temple_done',
        },
        {
          text: 'Ich behalte ihn und hüte ihn selbst.',
          conditions: atStage('q_ruin', 'decide'),
          requires: [HAS_AMULET],
          effects: [
            { type: 'takeItem', item: 'amulet_star' },
            { type: 'giveItem', item: 'amulet_star_bound' },
            { type: 'setFlag', flag: 'amulet.kept' },
            { type: 'setCurse', value: false },
            { type: 'setFlag', flag: 'q_ruin.decided' },
          ],
          goto: 'kept_done',
        },
        { text: 'Was geschieht, wenn ich ihn behalte?', goto: 'keep_explain' },
        { text: 'Vex würde mir viel Gold dafür geben.', goto: 'vex_offer' },
        { text: 'Ich muss darüber nachdenken.', goto: 'hub' },
      ],
    },
    keep_explain: {
      text: 'Ich kann ihn an dich binden, wie Valdrun ihn einst an sich band. Dann weicht die Kälte, und seine Kraft fließt in dich – Ausdauer, wie du sie nie gekannt hast. Doch er nimmt sich seinen Teil: ein wenig von deiner Lebenskraft, für immer.',
      options: [{ text: 'Ich verstehe.', goto: 'amulet_talk' }],
    },
    vex_offer: {
      mood: 'worried',
      text: 'Gold, gewiss. Viel Gold. Und dafür bekommt sie einen Schlüssel zu Türen, die besser verschlossen bleiben. Ich kann dich nicht aufhalten, {player}. Aber ich bitte dich: Tu es nicht.',
      options: [{ text: 'Ich habe verstanden.', goto: 'amulet_talk' }],
    },
    temple_done: {
      mood: 'happy',
      text: 'Dann sei es so. Sieh nur – kaum ruht er auf dem Podest, wird sein Licht warm wie ein Sommermorgen. Die Kälte weicht aus deinen Gliedern. Nimm diese Spende des Tempels und den Segen der Göttin; er wird dich stärken. Und nun geh zu Aldric.',
      options: [{ text: 'Danke, Schwester Elinor.', goto: 'hub' }],
    },
    kept_done: {
      mood: 'thinking',
      text: 'Halt still … Spürst du es? Die Kälte ist fort; nun schlägt er im Takt deines Herzens. Er gehört dir – und du ein wenig ihm. Geh zu Aldric und berichte ihm. Und komm zu mir, wenn er dir böse Träume schickt.',
      options: [{ text: 'Das werde ich.', goto: 'hub' }],
    },

    // ── Themen ──
    valdrun: {
      text: 'Ein Magierfürst, der vor Jahrhunderten im Dämmerwald einen Wachturm errichtete – „um das Tal vor dem zu schützen, was aus den Sternen fällt“. So steht es in der Chronik im Rathaus. Was die Chronik verschweigt: Er selbst hat dabei ein wenig zu lange in die Sterne geschaut.',
      options: [
        { text: 'Was fiel denn aus den Sternen?', goto: 'star' },
        {
          text: 'Man salbte Valdruns Getreue, nicht wahr? Mit Morgenöl.',
          conditions: [{ notVisited: `${D}.valdrun_rites` }],
          requires: [anyTalent('glaube', 'geschichte')],
          effects: [xp('Die alten Bestattungsriten')],
          goto: 'valdrun_rites',
        },
        { text: 'Wie wurden Valdruns Getreue bestattet?', conditions: [{ notVisited: `${D}.valdrun_rites` }], goto: 'valdrun_rites_chronicle' },
        { text: 'Erzähl mir noch einmal von den alten Riten.', conditions: [{ visited: `${D}.valdrun_rites` }], goto: 'valdrun_rites' },
        { text: 'Danke, Schwester.', goto: 'hub' },
      ],
    },
    valdrun_rites: {
      text: 'Du kennst die alten Bräuche? Dann weißt du, dass man damals Krieger nicht verbrannte, sondern salbte – mit Öl, das im ersten Morgenlicht geweiht wurde, damit ihre Seelen den Weg nach Hause finden. Valdruns Wächter wurden nie gesalbt. Er ließ sie unter der Warte liegen, um seinen Stern zu hüten. Ein Eid über den Tod hinaus. Ich habe nie verstanden, wie eine Göttin des Morgens so etwas zulassen konnte.',
      options: [
        { text: 'Und wenn man sie jetzt salben würde?', goto: 'valdrun_rites2' },
        { text: 'Danke, Schwester.', goto: 'hub' },
      ],
    },
    valdrun_rites2: {
      text: 'Dann fänden sie Frieden. Aber Tote, die einen Eid geschworen haben, lassen sich nicht gern salben – man müsste sie auf Abstand halten, solange die Worte gesprochen werden. Mit Licht, mit Weihwasser, mit einem Gebet. Ich bete, dass es nie nötig wird.',
      options: [{ text: 'Das hoffe ich auch.', goto: 'hub' }],
    },
    valdrun_rites_chronicle: {
      text: 'Wie alle Krieger jener Zeit, vermute ich – aber die Bräuche haben sich seither dreimal geändert, und ich will dir nichts Falsches sagen. Die Chronik im Rathaus weiß vielleicht mehr. Aldric liest sie dir gern vor. Stundenlang. Nur so viel: Damals ging man mit den Toten sanfter um als heute mit den Lebenden.',
      options: [
        { text: 'Sanfter? Wie meinst du das?', goto: 'valdrun_rites' },
        { text: 'Danke, Schwester.', goto: 'hub' },
      ],
    },
    star: {
      text: 'Ein Stern – oder ein Splitter davon. Er fiel in den Dämmerwald, und Valdrun fasste ihn in Silber, damit sein Licht nicht die Träume der Schlafenden verzehrt. Nach Valdruns Tod versiegelte man die Gruft unter der Warte. Und nun … flackern die Lichter wieder.',
      options: [
        { text: 'Du weißt mehr, als du sagst, Schwester.', goto: 'secret' },
        { text: 'Das klingt bedrohlich.', goto: 'hub' },
      ],
    },
    secret: {
      mood: 'sad',
      text: '… Du hast ein scharfes Auge. Vor hundertsechzig Jahren stieg ich als junge Novizin mit meiner Lehrmeisterin in diese Gruft hinab. Wir erneuerten das Siegel. Ich habe den Stern gesehen, {player}. Er hat zu mir gesprochen. Ich schwor, nie davon zu reden – und nun habe ich es doch getan.',
      options: [
        { text: 'Was hat er gesagt?', goto: 'secret2' },
        { text: 'Dein Geheimnis ist bei mir sicher.', goto: 'hub' },
      ],
    },
    secret2: {
      mood: 'worried',
      text: 'Er sagte: „Ich bin nicht allein.“ Seitdem bete ich jeden Morgen, dass er sich irrt. Valdruns Inschrift in der Gruft rät, ihn ins Licht des Morgens zu bringen – oder ihn mit reinem Herzen zu hüten. Ich weiß, welchen Weg ich wählen würde.',
      options: [
        {
          text: 'Da ist noch etwas, Schwester. Ich sehe es dir an.',
          conditions: [{ notFlag: 'lore.valdrun_guardians' }],
          requires: [talent('menschenkenntnis')],
          effects: [{ type: 'setFlag', flag: 'lore.valdrun_guardians' }, xp('Elinors letztes Geheimnis')],
          goto: 'guardians',
        },
        {
          text: 'Schwester im Licht – was verschweigst du mir?',
          conditions: [{ notFlag: 'lore.valdrun_guardians' }],
          requires: [klass('cleric')],
          effects: [{ type: 'setFlag', flag: 'lore.valdrun_guardians' }, xp('Elinors letztes Geheimnis')],
          goto: 'guardians',
        },
        {
          text: 'Valdruns Silbermünzen tragen einen Eid. Wem galt er?',
          conditions: [{ notFlag: 'lore.valdrun_guardians' }, KNOWS_OATH_COINS],
          effects: [{ type: 'setFlag', flag: 'lore.valdrun_guardians' }],
          goto: 'guardians',
        },
        { text: 'Ich werde daran denken.', goto: 'hub' },
      ],
    },
    guardians: {
      mood: 'worried',
      text: '… Du siehst zu viel, {player}. Valdrun hatte Wächter: Hauptmann Varn und seine Männer, die schworen, den Stern zu hüten – im Leben und darüber hinaus. Bezahlt mit Silber, in das ihr Eid geprägt war. Als meine Lehrmeisterin und ich das Siegel erneuerten, hörten wir sie unter den Steinen. Schritte. Ein Wachwechsel, nach dreihundert Jahren. Solange der Stern im Sarg liegt, schlafen sie. Nimmt ihn jemand heraus, wachen sie auf.',
      options: [{ text: 'Und dann?', goto: 'guardians2' }],
    },
    guardians2: {
      text: 'Dann suchen sie ihn. Jede Nacht, bis sie ihn finden – oder bis jemand ihre Gebeine mit geweihtem Öl salbt und die Worte des Morgens spricht, damit sie heimgehen dürfen. Das ist das Letzte, was ich dir verschweigen wollte. Jetzt weißt du alles.',
      options: [{ text: 'Danke für dein Vertrauen.', goto: 'hub' }],
    },
    // ── Quest: Ruhelose Gebeine ──
    undead_offer: {
      mood: 'worried',
      text: [
        {
          when: [{ flag: 'lore.valdrun_guardians' }],
          text: 'Erinnerst du dich, was ich dir über Hauptmann Varn erzählt habe? Es ist geschehen. Der Stern ist aus dem Sarg, und die Wächter sind erwacht. Ich sehe ihre Lichter jede Nacht über der Warte, grün und kalt. Sie suchen, was sie verloren haben – und sie werden nicht aufhören, bis jemand ihnen den Frieden schenkt, den Valdrun ihnen verweigert hat.',
        },
        {
          text: 'Seit der Stern aus Valdruns Sarg genommen wurde, brennen über der Warte Lichter – nicht blau, sondern grün. Grabesgrün. Valdruns Wächter haben geschworen, den Stern über den Tod hinaus zu hüten, und nun suchen sie ihn, jede Nacht. Die Wachen am Sarg hast du sicher schon gesehen – und bist ihnen hoffentlich davongelaufen. Kein Schwert bringt sie zur Ruhe, {player}. Nur ein Ritus.',
        },
      ],
      options: [
        {
          text: 'Die Toten verdienen ihren Frieden. Ich gehe noch heute Nacht.',
          conditions: [{ quest: 'q_undead', status: 'notStarted' }, { talent: 'glaube' }],
          effects: [...ACCEPT_UNDEAD, xp('Den Toten Frieden versprochen')],
          goto: 'undead_accepted',
        },
        {
          text: 'Ich bringe sie zur Ruhe.',
          conditions: [{ quest: 'q_undead', status: 'notStarted' }],
          effects: ACCEPT_UNDEAD,
          goto: 'undead_accepted',
        },
        { text: 'Was genau müsste ich tun?', goto: 'undead_how' },
        { text: 'Später, Schwester.', goto: 'hub' },
      ],
    },
    undead_how: {
      mood: 'thinking',
      text: 'Varn und seine Männer erheben sich nach Sonnenuntergang im Hof der Warte. Mitten im Hof liegen ihre Gebeine – dort gießt du das geweihte Öl aus und sprichst die Worte der Morgenandacht. Das dauert einige Atemzüge, und die Toten werden es nicht wollen. Halte sie dir vom Leib: mit Licht, mit Weihwasser, mit einem Gebet – oder bleib einfach ungesehen, bis du an den Gebeinen bist. Den Rest übernimmt das Licht.',
      options: [
        {
          text: 'Ich bringe sie zur Ruhe.',
          conditions: [{ quest: 'q_undead', status: 'notStarted' }],
          effects: ACCEPT_UNDEAD,
          goto: 'undead_accepted',
        },
        { text: 'Und wenn sie mich erwischen?', goto: 'undead_danger' },
        { text: 'Ich muss darüber nachdenken.', goto: 'hub' },
      ],
    },
    undead_danger: {
      mood: 'worried',
      text: 'Dann lauf. Tote sind langsam, aber sie werden nicht müde – und ihre Berührung ist kalt wie der Winter. Weit genug von den Mauern entfernt geben sie auf und kehren zu ihren Gebeinen zurück. Komm wieder, wenn du Atem geschöpft hast. Das Öl verdirbt nicht.',
      options: [
        { text: 'Zurück zum Ritus.', goto: 'undead_how' },
        { text: 'Danke, Schwester.', goto: 'hub' },
      ],
    },
    undead_accepted: {
      text: [
        {
          when: [{ talent: 'glaube' }],
          text: 'Ich wusste, dass das Licht dich schickt. Nimm dieses Öl – geweiht im ersten Licht des Morgens – und dieses Fläschchen Weihwasser. Du kennst die Worte, du brauchst sie nicht abzulesen. Geh nach Sonnenuntergang zu den Gebeinen im Ruinenhof. Und {player}: Sie waren einmal gute Männer.',
        },
        {
          text: 'Nimm dieses Öl. Es ist geweiht, im ersten Licht des Morgens. Und dieses Fläschchen Weihwasser – wirf es, wenn sie dir zu nahe kommen, dann weichen sie. Geh nach Sonnenuntergang zu den Gebeinen im Ruinenhof, vorher zeigen sie sich nicht. Die Worte stehen auf dem Zettel am Flaschenhals. Und {player}: Sie waren einmal gute Männer.',
        },
      ],
      options: [
        { text: 'Ich vergesse es nicht.', goto: 'hub' },
        { text: 'Was genau soll ich tun?', goto: 'undead_how' },
      ],
    },
    undead_progress: {
      text: [
        {
          when: [{ hour: [20, 5] }],
          text: 'Jetzt? Die Lichter brennen schon über der Warte, ich sehe sie vom Turm aus. Geh – zu den Gebeinen im Hof. Halte sie mit Licht und Weihwasser auf Abstand, gieß das Öl aus und sprich die Worte. Die Göttin wird dich hören.',
        },
        {
          text: 'Sie erheben sich erst nach Sonnenuntergang, im Hof der Warte. Die Gebeine liegen mitten im Hof. Nimm Licht mit, und Weihwasser – Mirella hat welches, wenn meines verbraucht ist. Wenn dir die Worte entfallen, sprich einfach, was du fühlst. Die Göttin versteht beides.',
        },
      ],
      options: [
        { text: 'Was genau soll ich tun?', goto: 'undead_how' },
        { text: 'Ich bleibe dran.', goto: 'hub' },
      ],
    },
    holy_water: {
      text: 'Mein letztes Fläschchen hast du schon. Das Wasser wird nur zur Morgenandacht geweiht, und der Brunnen gibt nicht mehr her, als die Göttin will. Geh zu Mirella in die Kräuterstube – sie füllt es für mich ab und verkauft es für ein paar Münzen. Ich weiß nicht, wo sie die Flaschen herhat. Ich frage auch nicht.',
      options: [{ text: 'Danke, Schwester.', goto: 'hub' }],
    },
    undead_done: {
      mood: 'happy',
      text: 'Ich habe es gespürt, heute Morgen bei der Andacht. Sie ruhen. Nach dreihundert Jahren Wache dürfen sie endlich heimgehen. Hier, für dich: dreißig Gold aus dem Opferstock – und die Morgenrot-Medaille, die meine Lehrmeisterin trug. Damit dich der Morgen immer findet.',
      options: [{ text: 'Danke, Schwester Elinor.', goto: 'hub' }],
    },

    // ── Glaube (Akolythen, Kleriker) ──
    prayer: {
      text: 'Gern. Knie nieder, wenn du magst, oder bleib stehen – die Göttin sieht auf das Herz, nicht auf die Knie. „Morgenlicht, das jeden Tag neu beginnt, gib uns Mut für das, was kommt, und Gnade für das, was war.“',
      options: [
        {
          text: '„… und Gnade für das, was war.“',
          once: true,
          effects: [xp('Morgenandacht mit Schwester Elinor')],
          goto: 'prayer_done',
        },
        { text: 'Danke, Schwester.', goto: 'hub' },
      ],
    },
    prayer_done: {
      mood: 'happy',
      text: 'Spürst du es? Das ist kein Zauber, nur Zuversicht. Aber Zuversicht hat schon mehr Wege geebnet als jedes Schwert. Geh mit dem Licht, {player}.',
      options: [{ text: 'Mit dem Licht.', goto: 'hub' }],
    },
    cleric: {
      text: 'Eine Sonnenscheibe … und sie trägt Kerben vom Gebrauch, nicht vom Putzen. Dann sind wir Geschwister im Licht. Wenn du Kraft brauchst oder Rat, steht dir dieses Haus offen – Tag und Nacht. Und wenn du je Untote vertreiben musst: Halte das Symbol hoch und sprich klar. Sie hassen Klarheit – und sie weichen ihr.',
      options: [{ text: 'Danke, Schwester im Licht.', goto: 'hub' }],
    },
    goddess: {
      mood: 'happy',
      text: 'Die Morgenlicht-Göttin wacht über jeden neuen Tag. Sie verlangt nicht viel: Dankbarkeit für den Morgen, Barmherzigkeit für den Abend. Wer verwundet ist, dem helfe ich in ihrem Namen – gegen eine kleine Spende, denn auch Kerzen wachsen nicht auf Bäumen.',
      options: [
        { text: 'Wie lange dienst du ihr schon?', goto: 'goddess2' },
        { text: 'Danke, Schwester.', goto: 'hub' },
      ],
    },
    goddess2: {
      text: 'Über zweihundert Jahre. Ich habe drei Generationen von Eichenfurtern getauft, geheilt und begraben. Aldrics Großvater hat bei seiner Taufe so laut geschrien, dass die Glocke mitgeschwungen hat. Ich erzähle es ihm bei jeder Ratssitzung.',
      options: [{ text: 'Das wird ihn freuen.', goto: 'hub' }],
    },
    vex: {
      mood: 'thinking',
      text: [
        {
          when: [{ flag: 'amulet.vex' }],
          text: 'Sie ist fort – und der Stern mit ihr. Ich bete jede Nacht, dass ich mich in ihr getäuscht habe. Bisher hat die Göttin nicht geantwortet.',
        },
        {
          text: 'Vex ist höflich, gebildet und stellt die richtigen Fragen – an die falschen Leute. Es ist nicht ihr Blut, das mich sorgt, sondern ihr Hunger. Wer mit Valdruns Münzen bezahlt, hat sie irgendwo gefunden. Ich frage mich, wo.',
        },
      ],
      options: [{ text: 'Ich werde vorsichtig sein.', goto: 'hub' }],
    },
  },
};
