import sys; sys.path.insert(0,'<ARBEITSORDNER>/tools')
from dlgedit import F

# ───────────────────────── Yaevis
f=F('yaevis')
f.node('intro', """    intro: {
      text: [{ text: '(Sie sieht dir schon entgegen und wartet, bis der Abstand zum Reden reicht.) Guten Tag. Ich bin Yaevis, Waldläuferin. Ich gehöre zu den sieben, die am Fluss lagern. Ich lese, was in diesem Tal seine Spuren hinterlässt – Tiere, Leute, Wetter. Wenn du etwas wissen willst, frag.' }],
      options: hub(),
    },""")
f.node('start', """    start: {
      text: [
        { when: [{ npcAt: 'mine.watch' }], text: '(Sie steht reglos am Rand des Pfads, den Blick auf das Stollentor.) Leise, {player}. Heute Nacht kam noch niemand den Pfad herauf. Was gibt es?' },
        { when: [{ quest: 'q_company', status: 'completed' }, { npcAt: 'camp.f*' }], mood: 'happy', text: 'Fyra hat sich gestern Abend neben deinen Platz am Feuer gelegt, {player}. Das tut sie bei niemandem ohne Grund.' },
        { when: [{ npcAt: 'camp.bank' }], text: 'Hörst du den Eisvogel? Er ruft nur, wenn am anderen Ufer niemand ist. Der Morgen ist ruhig. Was gibt es, {player}?' },
        { when: [{ npcAt: ['forest.r1', 'forest.r2'] }], text: 'Der Häher hat schon vor einer Weile gemeldet, dass jemand kommt. Was gibt es, {player}?' },
        { text: '{player}. Frag ruhig – was ich gesehen habe, sage ich dir.' },
      ],
      options: hub(),
    },""")
f.rep("  { text: 'Du siehst aus, als suchtest du etwas.', conditions: [{ quest: 'q_yaevis', status: 'notStarted' }], goto: 'missing' },", "  { text: 'Ist bei euch im Lager alles in Ordnung?', conditions: [{ quest: 'q_yaevis', status: 'notStarted' }], goto: 'missing' },")
f.rep("  { text: 'Du hast im Dämmerwald Goblinspuren gesehen?', conditions:", "  { text: 'Hast du im Dämmerwald Spuren von Goblins gesehen?', conditions:")
f.rep("  { text: 'Was siehst du, das andere übersehen?', goto: 'tracks' },\n  { text: 'Der Fuchs im Lager – gehört er zu dir?', goto: 'fyra' },", "  { text: 'Was hast du zuletzt aus einer Spur gelesen?', goto: 'tracks' },\n  { text: 'Stimmt es, dass eine Füchsin mit euch zieht?', goto: 'fyra' },")
f.rep("{ text: 'Dort, am Wegrand. Die Spur führt weiter – aber hier hat jemand angehalten und zurückgeschaut. Beide Füße nebeneinander, das Gewicht auf den Fersen. Wer ein Dorf verlässt und sich noch einmal umdreht, lässt etwas zurück. Für euch heißt das:", "{ text: 'Heute früh, am Waldweg hinter der Brücke: Die Spur führt weiter – aber an einer Stelle hat jemand angehalten und zurückgeschaut. Beide Füße nebeneinander, das Gewicht auf den Fersen. Wer ein Dorf verlässt und sich noch einmal umdreht, lässt etwas zurück. Für das Dorf heißt das:")
f.rep("{ text: 'Fyra. Sie gehört zu mir und ich zu ihr – anders herum stimmt es eher. Wenn du im Lager bei Fyra bleibst,", "{ text: 'Es stimmt. Sie heißt Fyra. Sie gehört zu mir und ich zu ihr – anders herum stimmt es eher. Wenn du im Lager bei Fyra bleibst,")
f.rep("{ text: 'Nicht mit Worten. Gib die Hand her. – Drei Finger, hier. Der Daumen bleibt weg von der Sehne. Zieh nicht mit dem Arm, zieh mit dem Rücken. … So. Den Rest lernt die Hand. Sylthari hat mich das gelehrt,", "{ text: '(Sie nimmt den Bogen von der Schulter und legt drei Finger an die Sehne.) Sieh auf meine Hand, nicht auf den Bogen: drei Finger, der Daumen bleibt weg von der Sehne. Man zieht nicht mit dem Arm, man zieht mit dem Rücken. Den Rest lernt die Hand von selbst. Sylthari hat mich das gelehrt,")
f.rep("{ text: '(Sie atmet aus. Es ist das erste Mal, dass du sie ausatmen hörst.) Ich weiß. Sie ist an mir vorbeigelaufen, als wäre nichts gewesen, und hat sich auf Lionoras Bücher gelegt. … Eine Hasenschlinge, sagst du. Dann war es niemandes böser Wille; ich rede mit dem Köhler, ruhig. Du hast dich hingesetzt. Das können wenige.", "{ text: '(Sie atmet hörbar aus – zum ersten Mal.) Ich weiß. Sie ist an mir vorbeigelaufen, als wäre nichts gewesen, und hat sich auf Lionoras Bücher gelegt. Am Lauf hat sie den Abdruck von Draht: eine Hasenschlinge. Dann war es niemandes böser Wille; ich rede mit dem Köhler, ruhig. Und Fyra ist nicht vor dir geflohen. Das heißt, du hast dich erst hingesetzt. Das können wenige.")
f.save()

# ───────────────────────── Tibba
f=F('tibba')
f.node('intro', """    intro: {
      text: [{ text: 'Guten Tag! Ich wollte dich gerade … (Ihr Blick bleibt einen Atemzug lang an etwas hängen, das nicht da ist; dann fängt sie den Satz neu an.) Entschuldige. Noch einmal von vorn: Ich bin Tibba, Hexenmeisterin, eine von den sieben am Fluss. Ich frage die Leute hier, was sie gesehen haben – selbst gesehen, nicht gehört.' }],
      options: hub(),
    },""")
f.rep("{ when: [{ hour: [15, 19] }], text: 'Ich lese Namen. Bei manchen bleibt mein Blick hängen,", "{ when: [{ npcAt: 'cemetery.path' }], text: 'Ich lese die Namen auf den Steinen. Bei manchen bleibt mein Blick hängen,")
f.rep("  { text: 'Ich gehe selbst zur Alten Warte und sehe nach.', conditions: [{ quest: 'q_tibba', status: 'notStarted' }], effects: [{ type: 'startQuest', quest: 'q_tibba' }], goto: 'go_see' },\n", "")
f.rep("  {\n    text: 'Ich war an der Alten Warte. Ich stand am Aufgang.',\n    conditions: [{ quest: 'q_tibba', stage: ['tell'] }, { notFlag: 'tibba.told_ruin' }],\n    effects: [{ type: 'giveItem', item: 'chalk_sigil' }, { type: 'setFlag', flag: 'tibba.told_ruin' }],\n    goto: 'tell',\n  },", "  { text: 'Ich war an der Alten Warte. Ich stand am Aufgang.', conditions: [{ quest: 'q_tibba', stage: ['tell'] }, { notFlag: 'tibba.told_ruin' }], goto: 'tell' },")
f.rep("  { text: 'Du warst eben einen Augenblick still.', conditions: [{ notFlag: 'tibba.confided' }], goto: 'pause' },", "  { text: 'Du hast vorhin mitten im Satz innegehalten.', conditions: [{ notFlag: 'tibba.confided' }], goto: 'pause' },")
# Auftrag beginnt dort, wo sie davon erzählt
f.node('ask', """    ask: {
      text: [{ text: 'Alles über die Alte Warte im Dämmerwald. Der halbe Markt weiß, dass es dort flüstert – gesehen hat es keiner. Die Müllerin hat es von der Bäuerin, die Bäuerin von einem Fuhrmann. Ich will den Fuhrmann. Besser noch: jemanden, der selbst dort stand. Dann frage ich, wo genau, zu welcher Stunde und was zuerst zu sehen war. Aus Erzähltem lässt sich nichts ablesen.' }],
      options: [
        { text: 'Ich gehe selbst zur Alten Warte und sehe nach.', conditions: [{ quest: 'q_tibba', status: 'notStarted' }], effects: [{ type: 'startQuest', quest: 'q_tibba' }], goto: 'go_see' },
        BACK(),
        BYE(),
      ],
    },""")
f.node('witness', """    witness: {
      mood: 'happy',
      text: [{ text: 'Selbst? (Sie spricht schneller.) Dann bist du der Erste, den ich fragen kann, statt nur zuzuhören. Ich will alles wissen: ob die Zeichen schon hell waren oder erst unter der Hand, welches zuerst kam, ob die Luft kälter wurde. Aber nicht zwischen Tür und Angel. Erzähl es mir der Reihe nach, wenn wir einmal am Feuer sitzen. Für heute genügt mir, dass es jemanden gibt, der dort stand.' }],
      options: [BACK(), BYE()],
    },""")
GIVE="conditions: [{ notFlag: 'tibba.told_ruin' }], effects: [{ type: 'giveItem', item: 'chalk_sigil' }, { type: 'setFlag', flag: 'tibba.told_ruin' }]"
f.node('tell', """    tell: {
      text: [{ text: 'Am Aufgang also. Dann frage ich genau, solange du es noch vor dir hast: Das Flüstern dort – kam es eher aus den Mauern oder aus dem Boden?' }],
      options: [
        { text: 'Aus dem Boden, unter den Stufen.', """+GIVE+""", goto: 'tell_ground' },
        { text: 'Aus den Mauern.', """+GIVE+""", goto: 'tell_walls' },
        { text: 'Ich habe dort kein Flüstern gehört.', """+GIVE+""", goto: 'tell_none' },
        BYE(),
      ],
    },""")
CHALK="Hier. Das ist Kreide, und das Zeichen, das ich hineingeritzt habe, ist meins, nicht ihres. Zieh es am ersten Stein des Aufgangs nach, in einem Zug, ohne abzusetzen. Dann sieh zu, was damit geschieht. Ich will wissen, ob dort etwas bindet – oder löst."
f.add_nodes(f"""    tell_ground: {{
      mood: 'thinking',
      text: [{{ text: 'Aus dem Boden. (Ihr Blick bleibt hängen; sie fängt den Satz neu an.) Aus dem Boden – das passt zu nichts, was man mir erzählt hat, also ist es wahrscheinlich wahr. {CHALK}' }}],
      options: [BACK(), BYE()],
    }},
    tell_walls: {{
      mood: 'thinking',
      text: [{{ text: 'Aus den Mauern. Das sagen auf dem Markt alle – aber du bist der Erste, der es selbst gehört hat. (Ihr Blick bleibt hängen; sie fängt den Satz neu an.) Dann prüfen wir es. {CHALK}' }}],
      options: [BACK(), BYE()],
    }},
    tell_none: {{
      mood: 'thinking',
      text: [{{ text: 'Kein Flüstern. Das ist auch eine Auskunft, und eine ehrlichere als alle vom Markt. (Ihr Blick bleibt hängen; sie fängt den Satz neu an.) Dann prüfen wir es anders. {CHALK}' }}],
      options: [BACK(), BYE()],
    }},
""")
f.save()
print('ok')
