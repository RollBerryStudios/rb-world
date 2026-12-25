import sys; sys.path.insert(0,'<ARBEITSORDNER>/tools')
from dlgedit import F

# ───────────────────────── Pelaios
f=F('pelaios')
f.node('intro', """    intro: {
      text: [{ text: '(Er schießt ein Seil auf und sieht erst auf, als die letzte Bucht liegt.) Pelaios. Einer von den sieben, die am Fluss lagern – der mit den Hörnern, falls man es dir so beschrieben hat. Sie sind echt. Wenn du etwas von mir willst: Sag mir, was zu tun ist, was du zahlst und wann wir quitt sind.' }],
      options: hub(),
    },""")
f.rep("{ when: [{ quest: 'q_company', status: 'completed' }], text: '(Er rückt eine Kiste zurecht, damit du sitzen kannst, und arbeitet weiter.) Der achte Platz.", "{ when: [{ quest: 'q_company', status: 'completed' }, { npcAt: 'camp.*' }], text: '(Er schiebt mit dem Fuß eine Kiste neben das Feuer und arbeitet weiter.) Der achte Platz.")
f.rep("{ when: [{ hour: [21, 24] }], text: '(Neben ihm liegt der Fuchs.", "{ when: [{ hour: [21, 24] }, { npcAt: 'camp.*' }], text: '(Neben ihm liegt die Füchsin.")
f.rep("Pelaios zupft ihm mit zwei Fingern eine Klette aus dem Fell,", "Pelaios zupft ihr mit zwei Fingern eine Klette aus dem Fell,")
f.rep("{ when: [{ hour: [0, 2] }], text: '(Er prüft im Dunkeln eine Zeltleine mit dem Daumen.)", "{ when: [{ hour: [0, 2] }, { npcAt: 'camp.*' }], text: '(Er prüft im Dunkeln eine Zeltleine mit dem Daumen.)")
f.rep("  { text: 'Brauchst du Hilfe mit den Leinen?', conditions: [{ quest: 'q_pelaios', status: 'notStarted' }], goto: 'terms' },", "  { text: 'Hast du Arbeit für mich?', conditions: [{ quest: 'q_pelaios', status: 'notStarted' }], goto: 'terms' },")
f.rep("  { text: 'Was tust du da?', goto: 'work' },\n  { text: 'Im Dorf traut man dir nicht.', goto: 'trust' },", "  { text: 'Was machst du da mit dem Seil?', goto: 'work' },\n  { text: 'Wie kommst du mit den Leuten im Dorf zurecht?', goto: 'trust' },")
f.rep("  { text: 'Milo braucht ein Seil für einen Schacht. Fünfzehn Schritt tief.', conditions: [{ quest: 'q_shaft', stage: ['rope'] }, { notFlag: 'pelaios.rope_given' }], effects: [{ type: 'giveItem', item: 'rope_knotted' }, { type: 'setFlag', flag: 'pelaios.rope_given' }], goto: 'shaft_rope' },", "  { text: 'Milo braucht ein Seil für einen Schacht. Fünfzehn Schritt tief.', conditions: [{ quest: 'q_shaft', stage: ['rope'] }, { notFlag: 'pelaios.rope_given' }], goto: 'shaft_ask' },")
f.node('work', """    work: {
      text: [
        { when: [{ npcAt: 'camp.*' }], text: 'Zeltleinen. Der Knoten hier hat sich über Nacht gesetzt. (Er zieht nach und prüft mit dem Daumen.) Wenn es stürmt, zahlt das der, der darunter schläft – und der hat es nicht ausgesucht. Irgendwer macht die Arbeit immer, und irgendwer zahlt, wenn sie liegen bleibt. Ich weiß gern vorher, wer das ist. Dann gibt es hinterher keinen Streit.' },
        { text: 'Ich prüfe es. (Er lässt es Bucht für Bucht durch die Finger laufen.) Jede Elle, bevor ich mich darauf verlasse. Reißt eine Zeltleine im Sturm, zahlt der, der darunter schläft – und der hat das Seil nicht ausgesucht. Irgendwer macht die Arbeit immer, und irgendwer zahlt, wenn sie liegen bleibt. Ich weiß gern vorher, wer das ist. Dann gibt es hinterher keinen Streit.' },
      ],
      options: [BACK(), BYE()],
    },""")
f.rep("{ text: 'Der Krämer legt die Hand auf die Kasse, wenn ich hereinkomme. Soll er. Ich habe nichts richtigzustellen.' }", "{ text: 'Man traut mir nicht. Der Krämer legt die Hand auf die Kasse, wenn ich hereinkomme. Soll er. Ich habe nichts richtigzustellen.' }")
f.rep("{ text: '(Er legt das Seil hin.) Ein Junge. Seit wann? … Und im Dorf reden die Erwachsenen darüber, wer schuld ist. – Nein, lass. Ich will nichts dafür, und ich feilsche nicht. Sag mir, wo das Mundloch ist und wer den Käfig bewacht. Wenn du vor mir dort bist:", "{ text: '(Er legt das Seil hin.) Ein Junge. Und im Dorf reden die Erwachsenen darüber, wer schuld ist. – Nein, lass. Ich will nichts dafür, und ich feilsche nicht. Ich höre mich um, wer den Käfig bewacht. Wenn du vor mir dort bist:")
f.node('quitt', """    quitt: {
      text: [
        { when: [{ npcAt: 'camp.*' }], text: '(Er prüft jeden der drei Heringe mit dem Fuß, dann lässt er das Seil Elle für Elle durch die Finger laufen.) Sitzt. Sitzt. Sitzt. Das Seil ist gut. – Zwölf Gold. Nicht elf, nicht dreizehn. Wir sind quitt. Die Kugel ist kein Trinkgeld; sie lag übrig. Und eine Auskunft, weil du nicht nachverhandelt hast: Wenn du einmal vor einem Schloss stehst, das klüger ist als sein Besitzer, weißt du, wen du fragst.' },
        { text: '(Er lässt das Seil Elle für Elle durch die Finger laufen.) Das Seil ist gut. Die Heringe sehe ich mir heute Abend an; bis dahin gilt dein Wort. – Zwölf Gold. Nicht elf, nicht dreizehn. Wir sind quitt. Die Kugel ist kein Trinkgeld; sie lag übrig. Und eine Auskunft, weil du nicht nachverhandelt hast: Wenn du einmal vor einem Schloss stehst, das klüger ist als sein Besitzer, weißt du, wen du fragst.' },
      ],
      options: [BACK(), BYE()],
    },""")
f.node('shaft_rope', """    shaft_ask: {
      text: [{ text: '(Er legt das Seil über die Knie und zieht einen Knoten nach dem anderen fest.) Fünfzehn Schritt. Du gehst hinunter, nehme ich an. Dann eine Frage, bevor ich etwas hergebe: Wer hält oben?' }],
      options: [
        { text: 'Ein alter Eichenpflock neben dem Schacht.', conditions: [{ notFlag: 'pelaios.rope_given' }], effects: [{ type: 'giveItem', item: 'rope_knotted' }, { type: 'setFlag', flag: 'pelaios.rope_given' }], goto: 'shaft_rope' },
        BACK(),
        BYE(),
      ],
    },
    shaft_rope: {
      text: [{ text: 'Ein Pflock aus Eiche. Gut – der wird nicht müde und läuft nicht weg. Was ich zahle: das Seil. Was du zahlst: Du hängst dich mit deinem ganzen Gewicht hinein, bevor du dich darauf verlässt. Alle zwei Ellen ein Knoten. Nicht für hinunter. Für hinauf, wenn die Hände nass sind. Zwei Schläge um den Pflock, das Ende zweimal durch. Dann sind wir quitt.' }],
      options: [BACK(), BYE()],
    },""")
f.save()

# ───────────────────────── Lionora
f=F('lionora')
f.rep("{ when: [{ hour: [19, 23] }], text: 'Der Mond steht gleich über dem Dämmerwald.", "{ when: [{ hour: [19, 23] }, { npcAt: 'camp.*' }], text: 'Der Mond steht gleich über dem Dämmerwald.")
f.rep("{ when: [{ quest: 'q_company', status: 'completed' }], text: '{player}. Setz dich zu mir.", "{ when: [{ quest: 'q_company', status: 'completed' }, { npcAt: 'camp.*' }], text: '{player}. Setz dich zu mir.")
f.rep("{ when: [{ hour: [10, 15] }], text: 'Einen Augenblick, bitte. Dieses eine Wort passt nicht zu den anderen in der Zeile, und alle vor mir haben darüber hinweggelesen. … So. Jetzt bin ich bei dir.' }", "{ when: [{ npcAt: ['temple.side', 'camp.read'] }], text: '(Sie legt einen Finger auf die Zeile, bevor sie aufsieht.) Dieses eine Wort passt nicht zu den anderen, und alle vor mir haben darüber hinweggelesen. Aber das läuft nicht weg. Was gibt es, {player}?' }")
f.rep("  { text: 'Ich suche nach jemandem, der es gesehen hat.', conditions: [{ quest: 'q_lionora', status: 'notStarted' }], effects: [{ type: 'startQuest', quest: 'q_lionora' }], goto: 'sources' },\n", "")
f.rep("  { text: 'Warum ist gerade das die wichtige Frage?', goto: 'question' },", "  { text: 'Du fragst, wer gesehen hat, dass es ein Stern war. Warum?', goto: 'question' },")
f.node('question', """    question: {
      text: [{ text: 'Weil sich mit der Antwort der nächste Schritt ändert. Alle im Tal wissen, wo der Stern gefallen ist. Hat es jemand gesehen, suche ich diese Person oder ihre Aufzeichnung. Hat es niemand gesehen, ist „Stern“ nur das Wort, auf das man sich geeinigt hat – und ich muss fragen, was davor am Himmel stand. Bei einem Zauber ist es dasselbe: Mich beschäftigt weniger, was er getan hat, als was unmittelbar davor geschah.' }],
      options: [
        { text: 'Ich suche für dich nach jemandem, der es gesehen hat.', conditions: [{ quest: 'q_lionora', status: 'notStarted' }], effects: [{ type: 'startQuest', quest: 'q_lionora' }], goto: 'sources' },
        BACK(),
        BYE(),
      ],
    },""")
f.rep("(Sie legt einen Flusskiesel zwischen euch auf den Boden.)", "(Sie legt einen Flusskiesel vor dich auf den Boden.)")
f.save()
print('ok')
