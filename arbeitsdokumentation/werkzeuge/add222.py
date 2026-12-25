import sys
D='src/data/dialogs/'
def add(name, opts, nodes, doc):
    p=D+name+'.ts'
    s=open(p,encoding='utf-8').read()
    h='const hub = (): DialogOption[] => [\n'
    assert s.count(h)==1, name
    s=s.replace(h, h+opts)
    assert s.endswith('  },\n};\n'), name
    s=s[:-len('  },\n};\n')]+nodes+'  },\n};\n'
    a=' */\n\nconst BYE'
    assert s.count(a)==1, name
    s=s.replace(a, ' *\n'+doc+' */\n\nconst BYE')
    open(p,'w',encoding='utf-8').write(s)

DONE3 = "{ quest: 'q_year', status: 'completed' }, { quest: 'q_shaft', status: 'completed' }, { quest: 'q_tracks', status: 'completed' }"

# ───────── Milo
add('milo', """  { text: 'Du wolltest den Wetterschacht suchen.', conditions: [{ quest: 'q_council', status: 'completed' }, { quest: 'q_shaft', status: 'notStarted' }], goto: 'shaft_offer' },
  { text: 'Ich habe den Wetterschacht gefunden. Ohne Seil ist er kein Weg.', conditions: [{ quest: 'q_shaft', stage: ['rope'] }], goto: 'shaft_rope' },
  { text: 'Das Seil hängt. Der Stollen hat einen zweiten Ausgang.', conditions: [{ quest: 'q_shaft', stage: ['tell'] }], effects: [{ type: 'setFlag', flag: 'milo.shaft_done' }, { type: 'completeQuest', quest: 'q_shaft', ending: 'default' }], goto: 'shaft_done' },
""", """    shaft_offer: {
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
      text: [{ text: '(Er atmet aus und setzt sich – richtig, mit dem Rücken zum Pfad.) Zwei Wege hinaus. Jetzt kann man über den Stollen reden wie über jeden anderen Keller. … Hier. (Er hält einen Bernstein gegen das Feuer, eine Spur zu lange.) Der liegt seit dem Pass in meiner Tasche. Nimm du’s. Mir ist gerade lieber, wenn du’s hast. Und eine Fackel dazu, für den Rückweg.' }],
      options: [BACK(), BYE()],
    },
""", " * Folgeauftrag q_shaft „Wo die Luft zieht“ (Version 2.22, nach dem Rat am Feuer): Wetterschacht finden, Seil von\n * Pelaios, zweiter Ausgang (milo.shaft_done).\n")

# ───────── Pelaios
add('pelaios', """  { text: 'Milo braucht ein Seil für einen Schacht. Fünfzehn Schritt tief.', conditions: [{ quest: 'q_shaft', stage: ['rope'] }, { notFlag: 'pelaios.rope_given' }], effects: [{ type: 'giveItem', item: 'rope_knotted' }, { type: 'setFlag', flag: 'pelaios.rope_given' }], goto: 'shaft_rope' },
""", """    shaft_rope: {
      text: [{ text: '(Er legt das Seil über die Knie und zieht einen Knoten nach dem anderen fest.) Wer geht hinunter? … Du. Wer hält oben? … Ein Pflock aus Eiche. Gut – der wird nicht müde und läuft nicht weg. Was ich zahle: das Seil. Was du zahlst: Du hängst dich mit deinem ganzen Gewicht hinein, bevor du dich darauf verlässt. Alle zwei Ellen ein Knoten. Nicht für hinunter. Für hinauf, wenn die Hände nass sind. Zwei Schläge um den Pflock, das Ende zweimal durch. Dann sind wir quitt.' }],
      options: [BACK(), BYE()],
    },
""", " * Gibt in q_shaft (Version 2.22) das Knotenseil für den Wetterschacht (pelaios.rope_given).\n")

# ───────── Yaevis
add('yaevis', """  { text: 'Du wolltest das Mundloch lesen.', conditions: [{ quest: 'q_council', status: 'completed' }, { quest: 'q_tracks', status: 'notStarted' }], goto: 'tracks_offer' },
  { text: 'Ich habe die drei Spuren am Mundloch gelesen.', conditions: [{ quest: 'q_tracks', stage: ['tell'] }], effects: [{ type: 'setFlag', flag: 'yaevis.tracks_read' }], goto: 'tracks_told' },
  { text: 'Wer im Dorf geht nachts mit einem Stock?', conditions: [{ quest: 'q_tracks', stage: ['aldric'] }], goto: 'tracks_who' },
  { text: 'Die Stiefel am Pfad gehören Aldric, dem Vorsteher.', conditions: [{ quest: 'q_tracks', stage: ['back'] }], effects: [{ type: 'setFlag', flag: 'yaevis.tracks_done' }, { type: 'completeQuest', quest: 'q_tracks', ending: 'default' }], goto: 'tracks_done' },
""", """    tracks_offer: {
      text: [{ text: '(Sie hebt einen Halm auf, der quer über dem Pfad liegt, und legt ihn wieder hin, anders herum.) Ich war zweimal dort. Beide Male ist danach jemand anders gegangen als vorher: Ich habe die Spuren verändert, indem ich sie las. Ein dritter Besuch, und wer dort ein und aus geht, weiß, dass eine Elfe zusieht. Dich kennt der Hang noch nicht. Geh du. Ich zeige dir den Blick.' }],
      options: [
        { text: 'Zeig mir, wie man eine Spur liest.', conditions: [{ quest: 'q_tracks', status: 'notStarted' }], effects: [{ type: 'startQuest', quest: 'q_tracks' }], goto: 'tracks_lesson' },
        BACK(),
        BYE(),
      ],
    },
    tracks_lesson: {
      text: [{ text: '(Sie drückt den Daumen in den weichen Boden neben dem Feuer.) Sieh hin. Erst die Ränder: scharf heißt frisch, eingefallen heißt alt. Dann die Tiefe: vorn läuft, hinten trägt. Dann das, was fehlt – das ist das Schwerste. Wer nicht stehen bleibt, kennt den Weg. Wer stehen bleibt, hat etwas gehört. Drei Stellen: am Gleis vor dem Tor, östlich der Abraumhalde, unten am Pfad. Fass nichts an, und geh nicht in deinen eigenen Abdrücken zurück.' }],
      options: [BACK(), BYE()],
    },
    tracks_told: {
      mood: 'thinking',
      text: [
        { when: [{ quest: 'q_goblins', status: 'completed' }], text: '(Sie hört zu, ohne zu unterbrechen, und zeichnet mit dem Halm nach.) Die kleinen Füße sind Krummzahns Leute – und so, wie du die Ränder beschreibst, sind sie alt. Seit du mit ihm fertig bist, läuft dort keiner mehr. Gut. Das Dritte ist es. Stiefel, genagelt, rechts ein Stock. Der kommt aus dem Dorf, steht lange, schaut zurück und kehrt um. Die Spur führt weiter, nur nicht hinein. Wer so steht, hat Angst um etwas hinter sich, nicht vor etwas vor sich. Frag im Dorf, wer nachts nicht schläft.' },
        { text: '(Sie hört zu, ohne zu unterbrechen, und zeichnet mit dem Halm nach.) Die kleinen Füße sind Goblins. Sie tragen Vorrat hinein und zögern nicht: Sie haben sich eingerichtet, und sie fürchten nichts dort unten. Merk dir das. Das Dritte ist es. Stiefel, genagelt, rechts ein Stock. Der kommt aus dem Dorf, steht lange, schaut zurück und kehrt um. Die Spur führt weiter, nur nicht hinein. Wer so steht, hat Angst um etwas hinter sich, nicht vor etwas vor sich. Frag im Dorf, wer nachts nicht schläft.' },
      ],
      options: [
        { text: 'Wer im Dorf geht nachts mit einem Stock?', goto: 'tracks_who' },
        BACK(),
        BYE(),
      ],
    },
    tracks_who: {
      text: [{ text: 'Das weißt du besser als ich; ich kenne dort nur die Dächer. Einer, der genagelte Stiefel trägt und sie lange nicht hat richten lassen. Einer, der es sich leisten kann, nachts wach zu sein, und der dabei nicht gesehen werden will. Thorwall würde fragen, wer zuständig ist. Fang dort an.' }],
      options: [BACK(), BYE()],
    },
    tracks_done: {
      text: [{ text: '(Sie legt den Halm weg.) Der Vorsteher. Dann hat er nicht den Stollen bewacht, sondern das Dorf – nur von der falschen Seite. … Sag ihm nichts. Ich stehe ab heute Abend dort, wo er stand; dann sieht er ein Licht am Hang und kann zu Hause bleiben. Und du hast die dritte Spur gefunden, an der ich zweimal vorbeigegangen bin. Morgen gehst du voraus, und ich lese hinter dir her.' }],
      options: [BACK(), BYE()],
    },
""", " * Folgeauftrag q_tracks „Wer vor uns da war“ (Version 2.22, nach dem Rat am Feuer): drei Spuren am Mundloch lesen,\n * die dritte führt zu Aldric (yaevis.tracks_read, yaevis.tracks_done).\n")

# ───────── Lionora
add('lionora', """  { text: 'Du wolltest wissen, was im Jahr dazwischen geschah.', conditions: [{ quest: 'q_council', status: 'completed' }, { quest: 'q_year', status: 'notStarted' }], goto: 'year_offer' },
  { text: 'Wo fange ich an zu suchen?', conditions: [{ quest: 'q_year', stage: ['sources'] }], goto: 'year_hint' },
  { text: 'Ich habe drei Antworten. Für jeden Kiesel eine.', conditions: [{ quest: 'q_year', stage: ['answer'] }], effects: [{ type: 'setFlag', flag: 'lionora.year_answered' }, { type: 'completeQuest', quest: 'q_year', ending: 'default' }], goto: 'year_answer' },
""", """    year_offer: {
      mood: 'thinking',
      text: [{ text: '(Sie legt drei Kiesel in eine Reihe und schiebt den mittleren ein Stück heraus.) Im Jahr 97 fallen zwei Sterne. Im Jahr 98 lässt Valdrun den Stollen schließen. Alle lesen das als einen Satz. Es sind zwei, und dazwischen liegt ein Jahr, über das niemand etwas aufgeschrieben hat. Oder doch – nur nicht dort, wo man sucht. Die Bücher könnte ich lesen. In den Stollen kann ich nicht, und Tibba spricht nicht mit jemandem, der nur gelesen hat.' }],
      options: [
        { text: 'Sag mir, wo ich suchen soll.', conditions: [{ quest: 'q_year', status: 'notStarted' }], effects: [{ type: 'startQuest', quest: 'q_year' }], goto: 'year_hint' },
        BACK(),
        BYE(),
      ],
    },
    year_hint: {
      text: [{ text: 'Ein Kiesel für das, was die Zwerge wissen: Sie haben die Kammer vermauert, und Zwerge schlagen in die Wand, was sie nicht vergessen wollen. Such in der Kammer davor; die Schrift liest dir Thorwall. Ein Kiesel für das, was das Dorf aufgeschrieben hat – nicht die Chronik, die ist für die Nachwelt. Das Ratsbuch im Archiv über dem Ratssaal: Dort steht, wofür Geld ausgegeben wurde, und Geld lügt selten. Und einer für das, was man nur spürt. Den hat Tibba. Geh erst zu ihr, wenn du selbst dort unten gestanden hast.' }],
      options: [BACK(), BYE()],
    },
    year_answer: {
      mood: 'thinking',
      text: [{ text: '(Sie nimmt die Kiesel einzeln und legt sie hin, diesmal im Dreieck.) Nicht gekonnt – das fällt weg; die Zwerge sagen, er hätte ihn heraufholen können. Nicht gewollt – das stimmt, und der Schreiber kennt sogar den Grund: Zwei an einem Ort halten einander wach. Aber das ist erst die halbe Antwort. Die ganze steht unter jeder Reihe Kerben: ein Hocker. Er ist hingegangen. Zwölfmal, bei dunklem Mond, und hat dort gesessen, bis es schlief. Das kann man nicht kaufen und nicht mauern. Man kann es nur tun. Bring das zu Thorwall. Und wenn es so weit ist: Du kannst es selbst versuchen. Ich bleibe hier, solange du mich brauchst.' }],
      options: [BACK(), BYE()],
    },
""", " * Folgeauftrag q_year „Das Jahr dazwischen“ (Version 2.22, nach dem Rat am Feuer): Kerben in der Vorkammer (Thorwall\n * liest die Runen), Ratsbuch im Archiv, Tibbas Satz – Abschluss hier (lionora.year_answered).\n")

# ───────── Tibba
add('tibba', """  { text: 'Ich habe vor der Kammer gestanden, in der der Stern liegt.', conditions: [{ quest: 'q_year', status: 'active' }, { flag: 'q_year.marks' }, { notFlag: 'tibba.year_seen' }], goto: 'year_where' },
""", """    year_where: {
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
""", " * In q_year (Version 2.22) gibt sie die dritte Antwort – aber erst, wenn die Spielfigur selbst in der Vorkammer\n * gestanden hat (tibba.year_seen).\n")

# ───────── Allanon
add('allanon', """  { text: 'Du gehst als Erster hinunter.', conditions: [{ flag: 'thorwall.vigil_ready' }, { quest: 'q_main', status: 'active' }], goto: 'vigil_first' },
""", """    vigil_first: {
      text: [{ text: 'Einer muss, und wenn ich warte, bis sich jemand meldet, stehen wir morgen noch hier. (Er prüft den Docht der Laterne.) Ich kenne den Wald, keine Stollen. Sag mir vorher, wo die Balken morsch sind – das lerne ich lieber von dir als allein. Und falls du fragst: Dort unten ist kein Wolf und nichts, was jagt. Nur etwas, das nicht allein sein will. Das kenne ich von Tieren. Man setzt sich dazu und wartet.' }],
      options: [BACK(), BYE()],
    },
""", " * Übernimmt in der Wache am Sternenherz (Version 2.22) die erste Nacht (liest thorwall.vigil_ready).\n")

# ───────── Thorwall
add('thorwall', """  { text: 'Ich habe im Stollen Zwergenrunen abgezeichnet. Liest du sie mir?', conditions: [{ flag: 'q_year.marks' }, { notFlag: 'thorwall.read_marks' }], effects: [{ type: 'setFlag', flag: 'thorwall.read_marks' }], goto: 'marks' },
  { text: 'Wir wissen jetzt, was Valdrun in jenem Jahr getan hat.', conditions: [""" + DONE3 + """, { quest: 'q_main', stage: ['prepare', 'rest'] }, { notFlag: 'thorwall.vigil_ready' }], goto: 'vigil1' },
  { text: 'Was fehlt noch, bevor wir zum Sternenherz gehen?', conditions: [{ quest: 'q_council', status: 'completed' }, { notFlag: 'thorwall.vigil_ready' }, { not: { quest: 'q_main', status: 'completed' } }, { not: { all: [""" + DONE3 + """, { quest: 'q_main', stage: ['prepare', 'rest'] }] } }], goto: 'vigil_open' },
""", """    marks: {
      mood: 'surprised',
      text: [{ text: '(Er nimmt das Blatt, dreht es um – du hast es verkehrt herum gehalten – und hält es ins Licht.) Wo genau war das? … In der Kammer vor der vermauerten. Und wer hat die Platte zuletzt angefasst? … Dann warst du es, und vor dir lange keiner. Gut. Hör zu: „Der Turmherr kam zu jedem dunklen Mond und saß bei ihm, die Nacht hindurch. Er nahm nichts mit und ließ nichts da. Im dreizehnten Mond sang es nicht mehr. Wir mauerten ohne Hammer.“ – Ohne Hammer, {player}. Mit Holzkeilen und Lehm, damit kein Schlag durch den Fels geht. So mauert meine Sippe nur neben einer Wiege.' }],
      options: [BACK(), BYE()],
    },
    vigil_open: {
      text: [
        { when: [{ not: { quest: 'q_shaft', status: 'completed' } }], text: 'Milo geht nirgends hinein, wo es nur einen Weg hinaus gibt, und ich schicke niemanden dorthin, wo Milo nicht hingeht. Erst der Wetterschacht. Sprich mit ihm.' },
        { when: [{ not: { quest: 'q_tracks', status: 'completed' } }], text: 'Ich weiß noch nicht, wer am Mundloch ein und aus geht, und der Vorsteher weiß noch nicht, dass wir kommen. Zuständig ist er. Erst Yaevis, dann Aldric.' },
        { when: [{ not: { quest: 'q_year', status: 'completed' } }], text: 'Lionoras Frage ist offen. Solange wir nicht wissen, was der Turmherr in jenem Jahr getan hat, ist alles, was wir dort unten tun, geraten. Sprich mit ihr.' },
        { text: 'Die Abmachungen sind erfüllt. Jetzt will ich, dass du das Ding gesehen hast, bevor wir beschließen, was wir tun. Geh hinunter – durch das Tor oder durch Milos Schacht – und sieh es dir an. Fass es nicht an. Dann komm wieder.' },
      ],
      options: [BACK(), BYE()],
    },
    vigil1: {
      text: [{ text: '(Er stellt den Hammer ab, Kopf nach unten, und stützt beide Hände darauf.) Dann frage ich, wie immer, zuerst: Wer ist zuständig? Der Vorsteher – und der hat uns den Hang freigegeben. Was ist zu tun? Das, was der Turmherr tat: hingehen und dabeisitzen, bis es schläft. Nicht mauern, nicht handeln, nichts vortäuschen. Wer geht? Das sage nicht ich. Das sagt jeder selbst.' }],
      options: [
        { text: 'Weiter zuhören.', goto: 'vigil2' },
        BYE(),
      ],
    },
    vigil2: {
      text: [{ text: 'ALLANON (steht schon und nimmt die Laterne vom Ast): Ich gehe zuerst hin. Sagt mir, wenn ihr von hier aus etwas seht, das ich übersehe. – PELAIOS (ohne aufzusehen, das Seil in den Händen): Sieben Nächte, sieben Leute. Was zahlt das Dorf? … Nichts. Gut. Dann zahlt auch keiner drauf, und danach sind wir mit dem Tal quitt. Ich nehme die zweite Nacht und prüfe vorher jeden Knoten. – MILO (rückt, bis er den Pfad sieht): Die dritte. Aber ich sitze unter dem Schacht, nicht vor dem Stein. Von dort sehe ich beide Wege.' }],
      options: [
        { text: 'Weiter zuhören.', goto: 'vigil3' },
        BYE(),
      ],
    },
    vigil3: {
      text: [{ text: 'YAEVIS (legt einen Halm quer über den Pfad): Die vierte. Fyra bleibt draußen am Mundloch; sie hört eher als ich, wer kommt. – LIONORA (zählt Kiesel ab): Die fünfte fällt auf den dunklen Mond. Die möchte ich. Ich will sehen, was es tut, wenn nichts es ansieht. – TIBBA (setzt an, hält inne, fängt noch einmal an): Die sechste. Ich helfe euch. Fragt mich nachher noch mal, warum ich eben so still war. – (Thorwall nickt.) Die siebte ist meine. Und die achte, {player}, ist deine: Du hast die Frage gebracht, du hörst die Antwort.' }],
      options: [
        { text: 'Dann halten wir Wache.', conditions: [{ notFlag: 'thorwall.vigil_ready' }], effects: [{ type: 'setFlag', flag: 'thorwall.vigil_ready' }, { type: 'setFlag', flag: 'main.ready' }], goto: 'vigil4' },
        BYE(),
      ],
    },
    vigil4: {
      mood: 'happy',
      text: [{ text: 'Abgemacht. Geh hinunter und setz dich davor. Mehr ist es nicht, und es ist schwerer, als es klingt: Du tust nichts. Allanon kommt nach und löst dich ab; wir zählen die Nächte hier am Feuer, mit Lionoras Kieseln. (Er hebt den Hammer wieder auf.) Und wenn du unten noch etwas anderes in der Hand hast – eine Kerze, Keile, eine Kassette –, dann entscheidest du dort. Das nehmen wir dir nicht ab.' }],
      options: [BACK(), BYE()],
    },
""", " * Version 2.22: liest in q_year die Runenzeile aus der Vorkammer (thorwall.read_marks) und verteilt, wenn die drei\n * Folgeaufträge des Rats erledigt sind, die Wachen am Sternenherz (thorwall.vigil_ready, setzt auch main.ready) –\n * der fünfte Weg der Hauptgeschichte.\n")
print('dialogs ok')
