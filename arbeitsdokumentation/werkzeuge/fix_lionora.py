import sys; sys.path.insert(0,'<ARBEITSORDNER>/tools')
from dlgedit import F

# ───────────────────────── Lionora
f=F('lionora')
f.rep("{ when: [{ hour: [19, 23] }], text: 'Der Mond steht gleich über dem Dämmerwald.", "{ when: [{ hour: [19, 23] }, { npcAt: 'camp.*' }], text: 'Der Mond steht gleich über dem Dämmerwald.")
f.rep("{ when: [{ quest: 'q_company', status: 'completed' }], mood: 'happy', text: '{player}. Setz dich zu mir.", "{ when: [{ quest: 'q_company', status: 'completed' }, { npcAt: 'camp.*' }], mood: 'happy', text: '{player}. Setz dich zu mir.")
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
