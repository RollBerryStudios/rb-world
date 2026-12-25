import sys
sys.path.insert(0,'<ARBEITSORDNER>/tools')
from edit import F
D='src/data/dialogs/'
f=F(D+'allanon.ts')
f.rep("(Er setzt sich und sagt eine Weile nichts.) Sie lahmt.","(Er sagt eine Weile nichts.) Sie lahmt.")
f.rep("stehen wir morgen noch hier. (Er prüft den Docht der Laterne.) Ich kenne den Wald","stehen wir morgen noch hier. Ich kenne den Wald")
f.rep("Ich bin umgekehrt. (Er hört auf zu arbeiten.) Bei Wölfen","Ich bin umgekehrt. (Er hält inne.) Bei Wölfen")
f.save()
f=F(D+'alma.ts')
f.rep("      text: [{ text: 'Meine Glocke! Die hat mein Großvater gegossen. … Komm her, Hadmar. So. Hörst du? Jetzt hören sie alle wieder. Hier – drei Vliese, die wollte Hilde schon vor zwei Wochen haben. Sag ihr, das Warten war nicht meine Schuld. Sag ihr, es war Hadmars.' }],",
"""      text: [
        { when: [AT_MEADOW], text: 'Meine Glocke! Die hat mein Großvater gegossen. … Komm her, Hadmar. So. Hörst du? Jetzt hören sie alle wieder. Hier – drei Vliese, die wollte Hilde schon vor zwei Wochen haben. Sag ihr, das Warten war nicht meine Schuld. Sag ihr, es war Hadmars.' },
        // nicht bei der Herde (Mittag im Hof, abends in der Hütte, unterwegs): Der Leithammel steht nicht daneben
        { text: 'Meine Glocke! Die hat mein Großvater gegossen. … Sobald ich wieder bei der Herde bin, hängt sie an Hadmars Hals – dann hören sie alle wieder. Hier – drei Vliese, die wollte Hilde schon vor zwei Wochen haben. Sag ihr, das Warten war nicht meine Schuld. Sag ihr, es war Hadmars.' },
      ],""")
f.save()
f=F(D+'milo.ts')
f.rep("      text: [{ text: '(Er atmet aus und setzt sich – richtig, mit dem Rücken zum Pfad.) Zwei Wege hinaus. Jetzt kann man über den Stollen reden wie über jeden anderen Keller. … Hier. (Er hält einen Bernstein gegen das Feuer, eine Spur zu lange.) Der liegt seit dem Pass in meiner Tasche. Nimm du’s. Mir ist gerade lieber, wenn du’s hast. Und eine Fackel dazu, für den Rückweg.' }],",
"""      text: [
        { when: [{ npcAt: 'camp.f*' }], text: '(Er atmet aus und setzt sich – richtig, mit dem Rücken zum Pfad.) Zwei Wege hinaus. Jetzt kann man über den Stollen reden wie über jeden anderen Keller. … Hier. (Er hält einen Bernstein gegen das Feuer, eine Spur zu lange.) Der liegt seit dem Pass in meiner Tasche. Nimm du’s. Mir ist gerade lieber, wenn du’s hast. Und eine Fackel dazu, für den Rückweg.' },
        // nicht am Feuer (Markt, Ufer, Brücke, unterwegs): kein Sitzplatz, kein Feuer
        { text: '(Er atmet aus, lange.) Zwei Wege hinaus. Jetzt kann man über den Stollen reden wie über jeden anderen Keller. … Hier. (Er hält einen Bernstein ins Licht, eine Spur zu lange.) Der liegt seit dem Pass in meiner Tasche. Nimm du’s. Mir ist gerade lieber, wenn du’s hast. Und eine Fackel dazu, für den Rückweg.' },
      ],""")
f.rep("(Er schiebt dir die Münzen über sein Knie zu.)","(Er zählt dir die Münzen in die Hand.)")
f.save()
f=F(D+'pelaios.ts')
f.rep("text: '(Er legt das Seil hin.) Ein Junge.","text: '(Er sieht auf.) Ein Junge.")
f.rep("wenn der dritte Hering sitzt und das Seil hier liegt.","wenn der dritte Hering sitzt und ich das Seil in der Hand halte.")
f.rep("(Er nickt und arbeitet weiter.) Schräg einschlagen","(Er nickt.) Schräg einschlagen")
f.rep("      text: [{ text: '(Er legt das Seil über die Knie und zieht einen Knoten nach dem anderen fest.) Fünfzehn Schritt. Du gehst hinunter, nehme ich an. Dann eine Frage, bevor ich etwas hergebe: Wer hält oben?' }],",
"""      text: [
        { when: [{ npcAt: 'camp.*' }], text: '(Er legt das Seil über die Knie und zieht einen Knoten nach dem anderen fest.) Fünfzehn Schritt. Du gehst hinunter, nehme ich an. Dann eine Frage, bevor ich etwas hergebe: Wer hält oben?' },
        // unterwegs, am Markt, im Krug: Er sitzt nicht bei seinem Zeug
        { text: '(Er zieht ein Seil aus seinem Bündel und prüft es, Knoten für Knoten.) Fünfzehn Schritt. Du gehst hinunter, nehme ich an. Dann eine Frage, bevor ich etwas hergebe: Wer hält oben?' },
      ],""")
f.save()
f=F(D+'yaevis.ts')
f.rep("(Sie hebt einen Halm auf, der quer über dem Pfad liegt, und legt ihn wieder hin, anders herum.)","(Sie hebt einen Halm auf und dreht ihn zwischen den Fingern.)")
f.rep("(Sie drückt den Daumen in den weichen Boden neben dem Feuer.)","(Sie geht in die Hocke und drückt den Daumen in den weichen Boden.)")
f.save()
f=F(D+'mainStory.ts')
f.rep("wie ein Amboss klingen soll. Setz dich. Das gehört in die Chronik – und zwar mit deinem Namen.","wie ein Amboss klingen soll. Das gehört in die Chronik – und zwar mit deinem Namen.")
f.rep("Genau das tue ich jetzt. Setz dich – dein Name gehört in die Chronik.","Genau das tue ich – und dein Name gehört in die Chronik.")
f.rep("options: [{ text: 'Zeig her, was du schreibst.' }],","options: [{ text: 'Was wirst du schreiben?' }],",5)
f.save()
f=F(D+'aldric.ts')
f.rep("Die Chronik liegt hier im Rathaus aus – und Schwester Elinor weiß sicher mehr.","Die Chronik liegt im Rathaus aus – und Schwester Elinor weiß sicher mehr.")
f.rep("""    conditions: [{ background: 'sage' }, { notVisited: `${D}.chronicle` }],
    goto: 'chronicle',""","""    conditions: [{ background: 'sage' }, { notVisited: `${D}.chronicle` }, AT_DESK],
    goto: 'chronicle',
  },
  {
    // Die Chronik liegt im Rathaus: unterwegs, am Markt und im Krug kann Aldric sie nicht aufschlagen
    text: 'Darf ich einen Blick in Valdruns Chronik werfen?',
    conditions: [{ background: 'sage' }, { notVisited: `${D}.chronicle` }, { not: AT_DESK }],
    goto: 'chronicle_away',""")
f.rep("""const NOON: Condition = { npcAt: ['market.n', 'market.e', 'market.s', 'market.w'] };
""","""const NOON: Condition = { npcAt: ['market.n', 'market.e', 'market.s', 'market.w'] };
/** Am Schreibtisch im Rathaus (vormittags und nachmittags): Nur dort liegt die Chronik. */
const AT_DESK: Condition = { npcAt: 'townhall.*' };
""")
f.rep("""    chronicle2: {
      mood: 'surprised',""","""    chronicle_away: {
      mood: 'happy',
      text: 'Jemand, der freiwillig die Chronik lesen will? Die Seiten über Valdrun hat noch keiner aufgeschlagen! Sie liegt im Rathaus auf meinem Tisch. Komm vormittags oder am Nachmittag dorthin, dann blättern wir zusammen.',
      options: [{ text: 'Ich komme ins Rathaus.', goto: 'hub' }],
    },
    chronicle2: {
      mood: 'surprised',""")
f.save()
print('ok')
