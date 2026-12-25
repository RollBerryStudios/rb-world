import sys, re; sys.path.insert(0,'<ARBEITSORDNER>/tools')
from dlgedit import F
f=F('thorwall')
f.rep("import type { DialogDef, DialogOption } from '../types';", "import type { Condition, DialogDef, DialogOption } from '../types';")
f.rep("const BACK = (): DialogOption => ({ text: 'Reden wir über etwas anderes.', goto: 'hub' });", """const BACK = (): DialogOption => ({ text: 'Reden wir über etwas anderes.', goto: 'hub' });
/**
 * Szenen, in denen alle sieben sprechen oder handeln (Platz am Feuer, Rat, Wachen), finden nur statt, wenn die
 * anderen sechs wirklich bei Thorwall sitzen – nicht nach der Uhr. Sonst vertröstet er auf den Abend am Feuer.
 */
const ALL_PRESENT: Condition = { withNpcs: ['milo', 'pelaios', 'tibba', 'allanon', 'yaevis', 'lionora'] };
const NEXT = (goto: string): DialogOption => ({ text: 'Weiter zuhören.', goto });""")
VIG="{ quest: 'q_year', status: 'completed' }, { quest: 'q_shaft', status: 'completed' }, { quest: 'q_tracks', status: 'completed' }, { quest: 'q_main', stage: ['prepare', 'rest'] }, { notFlag: 'thorwall.vigil_ready' }"
f.rep("  { text: 'Wir wissen jetzt, was Valdrun in jenem Jahr getan hat.', conditions: ["+VIG+"], goto: 'vigil1' },", "  { text: 'Wir wissen jetzt, was Valdrun in jenem Jahr getan hat.', conditions: ["+VIG+", ALL_PRESENT], goto: 'vigil1' },\n  { text: 'Wir wissen jetzt, was Valdrun in jenem Jahr getan hat.', conditions: ["+VIG+", { not: ALL_PRESENT }], goto: 'vigil_later' },")
f.rep("conditions: [{ quest: 'q_council', stage: ['council'] }, { hour: [17, 23] }], goto: 'council1' },", "conditions: [{ quest: 'q_council', stage: ['council'] }, ALL_PRESENT], goto: 'council1' },")
f.rep("conditions: [{ quest: 'q_council', stage: ['council'] }, { not: { hour: [17, 23] } }], goto: 'council_later' },", "conditions: [{ quest: 'q_council', stage: ['council'] }, { not: ALL_PRESENT }], goto: 'council_later' },")
f.rep("    conditions: [{ quest: 'q_company', stage: ['fire'] }, { notFlag: 'thorwall.welcomed' }, { hour: [17, 23] }],", "    conditions: [{ quest: 'q_company', stage: ['fire'] }, { notFlag: 'thorwall.welcomed' }, ALL_PRESENT],")
f.rep("conditions: [{ quest: 'q_company', stage: ['fire'] }, { notFlag: 'thorwall.welcomed' }, { not: { hour: [17, 23] } }], goto: 'later' },", "conditions: [{ quest: 'q_company', stage: ['fire'] }, { notFlag: 'thorwall.welcomed' }, { not: ALL_PRESENT }], goto: 'later' },")
f.rep("  { text: 'Für Fremde ist Vorsteher Aldric zuständig, im Rathaus.', once: true, effects: [{ type: 'setFlag', flag: 'thorwall.told_aldric' }], goto: 'aldric' },\n  { text: 'Was erwartest du von mir?', conditions:", "  { text: 'Für Fremde ist Vorsteher Aldric zuständig, im Rathaus.', conditions: [{ flag: 'met.aldric' }], once: true, effects: [{ type: 'setFlag', flag: 'thorwall.told_aldric' }], goto: 'aldric' },\n  { text: 'Wer hier zuständig ist, weiß ich selbst noch nicht.', conditions: [{ notFlag: 'met.aldric' }], once: true, goto: 'unknown' },\n  { text: 'Wie kann ich euch helfen?', conditions:")
f.node('intro', """    intro: {
      text: [{ text: 'Thorwall, Kleriker. Wir lagern zu siebt östlich der Brücke am Fluss und bleiben, bis die Klamm nach Hohenstein wieder offen ist. Ich suche den, der in diesem Tal für Fremde zuständig ist. Weißt du, wer das ist?' }],
      options: hub(),
    },""")
f.node('start', """    start: {
      text: [
        { when: [{ quest: 'q_company', status: 'completed' }, { npcAt: 'camp.f*' }], mood: 'happy', text: '{player}. Dein Platz ist frei. Setz dich – und sag mir, ob ich heute etwas für dich tun kann. Ich stehe noch in deiner Schuld.' },
        { when: [{ npcAt: 'temple.aisle' }], text: '(Er beendet ein leises Gebet und steht auf.) Das Morgenlicht hat hier das Hausrecht, ich bin nur Gast. Worum geht es, {player}?' },
        { when: [{ npcAt: 'smithy.floor' }], text: '(Er betrachtet eine Zange auf der Werkbank.) Die Niete ist zwergisch, der Griff nicht. Ich wüsste gern, wer sie zuletzt neu gefasst hat. – Aber erst du. Worum geht es, {player}?' },
        { when: [{ npcAt: 'bridge.joint_t' }], text: '(Er steht am Widerlager der Brücke und fährt mit dem Daumen eine Fuge nach.) {player}. Worum geht es?' },
        { text: '{player}. Worum geht es?' },
      ],
      options: hub(),
    },""")
f.rep("Allanon räumt morgens die Weststraße frei und ist mittags in Lindenbruch. Abends sind alle am Feuer. Mich kennst du.' }],", "Allanon räumt morgens die Weststraße frei und ist mittags in Lindenbruch. Ab halb acht am Abend sitzen alle am Feuer. Mich kennst du.' }],")
f.node('later', """    later: {
      text: [{ text: 'Gut. Dann halte ich Wort – aber am Feuer und vor allen sieben. Abends zwischen halb acht und halb zehn sitzen wir vollzählig im Lager. Zugesagt ist der Platz am Feuer, also bekommst du ihn am Feuer.' }],
      options: [BACK(), BYE()],
    },""")
f.rep("(Milo rückt, bis du den Pfad im Blick hast. Pelaios schiebt dir wortlos eine Kiste hin. Allanon legt Holz nach. Yaevis nickt zu der Stelle, an der du durchs Gras gekommen bist. Lionora wartet, bis du sitzt, und fragt als Erste, wie dein Tag war. Tibba sieht einen Atemzug lang an dir vorbei und lächelt dann doch.)", "(Milo rückt zur Seite, damit der Platz den Blick auf den Pfad hat. Pelaios schiebt wortlos eine Kiste hin. Allanon legt Holz nach. Yaevis nickt dir zu. Lionora fragt als Erste, wie dein Tag war. Tibba sieht einen Atemzug lang an dir vorbei und lächelt dann doch.)")
f.node('ore', """    ore: {
      mood: 'thinking',
      text: [{ text: '(Er nimmt den Brocken, hält ihn ins Licht und dreht ihn langsam.) Sieh dir die Kante an: Das ist kein Bruch, das ist ein Ansatz. So setzt man bei uns das Eisen, wenn man die Ader schonen will. In diesem Stollen haben Zwerge gearbeitet, lange bevor das Dorf ihn „alt“ genannt hat. Eines muss ich wissen: Wo lag der Brocken – vorn am Mundloch oder tiefer drin?' }],
      options: [
        { text: 'Vorn, nicht weit vom Eingang.', conditions: [{ notFlag: 'thorwall.saw_ore' }], effects: [{ type: 'setFlag', flag: 'thorwall.saw_ore' }], goto: 'ore_front' },
        { text: 'Tiefer drin, hinter dem ersten Verbau.', conditions: [{ notFlag: 'thorwall.saw_ore' }], effects: [{ type: 'setFlag', flag: 'thorwall.saw_ore' }], goto: 'ore_deep' },
        BACK(),
        BYE(),
      ],
    },
    ore_front: {
      text: [{ text: 'Vorn. Dann hat ihn jemand hinausgetragen und fallen lassen – Erz wandert nicht von selbst zum Eingang. Das merke ich mir. Wenn du wieder hineingehst: Achte auf Zeichen in Kniehöhe, links vom Stoß. Dort schreibt, wer für die Nachkommenden schreibt.' }],
      options: [BACK(), BYE()],
    },""")
f.rep("(Er hält den Keil ins Licht und dreht ihn langsam.) Wo genau lag er – quer, oder mit der Spitze zum Fluss? … Und wer hatte ihn zuletzt in der Hand? Niemand seit dem Bau; sieh dir den Grünspan an. Das ist ein Schlusskeil vom Grauen Joch.", "(Er hält den Keil ins Licht und dreht ihn langsam.) Grünspan in jeder Kerbe: Den hatte seit dem Bau niemand mehr in der Hand. Das ist ein Schlusskeil vom Grauen Joch.")
f.node('marks', """    marks: {
      mood: 'surprised',
      text: [{ text: '(Er nimmt das Blatt und hält es ins Licht.) Sauber abgezeichnet. Das ist die Schrift der Sippe Silberader – und so tief im Berg hat sie seit dem Mauern niemand mehr gelesen. Hör zu: „Der Turmherr kam zu jedem dunklen Mond und saß bei ihm, die Nacht hindurch. Er nahm nichts mit und ließ nichts da. Im dreizehnten Mond sang es nicht mehr. Wir mauerten ohne Hammer.“ – Ohne Hammer, {player}. Mit Holzkeilen und Lehm, damit kein Schlag durch den Fels geht. So mauert meine Sippe nur neben einer Wiege.' }],
      options: [BACK(), BYE()],
    },""")
f.node('council_later', """    council_later: {
      text: [{ text: 'Das gehört ans Feuer und vor alle sieben – eine Frage, die alle betrifft, hören alle. Abends zwischen halb acht und halb zehn sitzen wir vollzählig im Lager. Komm dann.' }],
      options: [BACK(), BYE()],
    },
    unknown: {
      text: [{ text: 'Dann sind wir schon zwei, die es nicht wissen. Wenn du es herausfindest, sag es mir – ich frage ungern zweimal an derselben Tür.' }],
      options: [BACK(), BYE()],
    },
    vigil_later: {
      text: [{ text: 'Das beschließen wir nicht zu zweit. Abends zwischen halb acht und halb zehn sitzen alle sieben am Feuer. Trag es dort vor, dann sagt jeder selbst, was er übernimmt.' }],
      options: [BACK(), BYE()],
    },""")

# ── Rat am Feuer: je Knoten ein Sprecher, Namensschild und Kamera folgen ihm (kein „MILO (…):“ mehr im Text)
SPK={'MILO':('milo','Er'),'PELAIOS':('pelaios','Er'),'TIBBA':('tibba','Sie'),'ALLANON':('allanon','Er'),'YAEVIS':('yaevis','Sie'),'LIONORA':('lionora','Sie')}
def despeak(m):
    name,direction=m.group(1),m.group(2)
    pron=SPK[name][1]
    d=direction.strip()
    d = (d[0].upper()+d[1:]) if d.lower().startswith('ihr ') else f"{pron} {d}"
    if not d.endswith(('.', '!', '?', '…')): d+='.'
    return f"text: '({d}) "
for i,(name,(sid,_)) in zip(range(2,8), SPK.items()):
    a=f.s.index(f"\n    council{i}: {{")+1
    b=f.s.index("\n    },\n",a)
    blk=f.s[a:b]
    assert name+' (' in blk,(i,name)
    blk=re.sub(r"text: '("+name+r") \(([^)]*)\): ", despeak, blk)
    assert name+' (' not in blk
    blk=blk.replace(f"    council{i}: {{\n", f"    council{i}: {{\n      speaker: '{sid}',\n",1)
    blk=blk.replace("{ text: 'Weiter zuhören.', goto: 'council%d' }"%(i+1), "NEXT('council%d')"%(i+1))
    f.s=f.s[:a]+blk+f.s[b:]
f.rep("        { text: 'Weiter zuhören.', goto: 'council2' },", "        NEXT('council2'),")

# ── Wachen: jede Figur sagt ihre Nacht selbst
a=f.s.index("\n    vigil1: {")+1; b=f.s.index("\n    vigil4: {")+1
f.s=f.s[:a]+"""    vigil1: {
      text: [{ text: '(Er stellt den Hammer ab, Kopf nach unten, und stützt beide Hände darauf.) Dann frage ich, wie immer, zuerst: Wer ist zuständig? Der Vorsteher – und der hat uns den Hang freigegeben. Was ist zu tun? Das, was der Turmherr tat: hingehen und dabeisitzen, bis es schläft. Nicht mauern, nicht handeln, nichts vortäuschen. Wer geht? Das sage nicht ich. Das sagt jeder selbst.' }],
      options: [NEXT('vigil2'), BYE()],
    },
    vigil2: {
      speaker: 'allanon',
      text: [{ text: '(Er steht schon und nimmt die Laterne vom Ast.) Ich gehe zuerst hin. Sagt mir, wenn ihr von hier aus etwas seht, das ich übersehe.' }],
      options: [NEXT('vigil3'), BYE()],
    },
    vigil3: {
      speaker: 'pelaios',
      text: [{ text: '(Er sieht nicht auf; das Seil läuft weiter durch seine Hände.) Sieben Nächte, sieben Leute. Was zahlt das Dorf dafür? Nichts, ich weiß. Gut. Dann zahlt auch keiner drauf, und danach sind wir mit dem Tal quitt. Ich nehme die zweite Nacht und prüfe vorher jeden Knoten.' }],
      options: [NEXT('vigil4'), BYE()],
    },
    vigil4: {
      speaker: 'milo',
      text: [{ text: '(Er rückt, bis er den Pfad sieht.) Die dritte. Aber ich sitze unter dem Schacht, nicht vor dem Stein. Von dort sehe ich beide Wege.' }],
      options: [NEXT('vigil5'), BYE()],
    },
    vigil5: {
      speaker: 'yaevis',
      text: [{ text: '(Sie legt einen Halm quer über den Pfad.) Die vierte. Fyra bleibt draußen am Mundloch; sie hört eher als ich, wer kommt.' }],
      options: [NEXT('vigil6'), BYE()],
    },
    vigil6: {
      speaker: 'lionora',
      text: [{ text: '(Sie zählt Kiesel ab.) Die fünfte fällt auf den dunklen Mond. Die möchte ich. Ich will sehen, was es tut, wenn nichts es ansieht.' }],
      options: [NEXT('vigil7'), BYE()],
    },
    vigil7: {
      speaker: 'tibba',
      mood: 'thinking',
      text: [{ text: '(Sie setzt an, hält inne und fängt noch einmal an.) Die sechste. Ich helfe euch. Fragt mich nachher noch mal, warum ich eben so still war.' }],
      options: [NEXT('vigil8'), BYE()],
    },
    vigil8: {
      text: [{ text: '(Er nickt.) Die siebte ist meine. Und die achte, {player}, ist deine: Die Frage kam mit dir ans Feuer, also hörst du auch die Antwort.' }],
      options: [
        { text: 'Dann halten wir Wache.', conditions: [{ notFlag: 'thorwall.vigil_ready' }], effects: [{ type: 'setFlag', flag: 'thorwall.vigil_ready' }, { type: 'setFlag', flag: 'main.ready' }], goto: 'vigil9' },
        BYE(),
      ],
    },
"""+f.s[b:].replace("    vigil4: {","    vigil9: {",1)
f.save()
print('ok')
