# Arbeitsprotokoll – Aufwertung von RollBerry World

Zeitraum: 10. bis 13. November 2026. Ausgangsfassung 2.1.0, Endstand 2.24.0.

Dieses Protokoll hält fest, welche Aufträge es gab, was daraus in welcher Version wurde und welche Befunde die
Arbeitsweise verändert haben. Es ersetzt keines der Projektdokumente: Was sich je Version geändert hat, steht im
`CHANGELOG.md`; was geprüft wurde und was nicht, in `docs/PRUEFBERICHT.md`; das Ziel jeder Runde in
`docs/FAHRPLAN.md` (alle unter `projekt/rollberry-world/`).

## Ausgangslage

Übergeben wurden `rollberry-world_1.zip` (Projekt, Version 2.1.0) und `rollberry-world-standalone_1.html` (das Spiel
als Einzeldatei). Der Auftrag lautete, das Projekt zu analysieren und zu einem qualitativ hochwertigen Produkt
aufzubereiten.

Die Analyse umfasste Quelltext, Aufbau und erzeugte Inhalte, einen Lauf im Browser mit Messung und eine Liste von
Befunden mit Empfehlungen. Daraus entstanden die Festlegungen und der Fahrplan.

## Festlegungen des Auftraggebers

| Frage | Entscheidung |
|---|---|
| Inhalte | Bleiben vollständig im Browser erzeugt. Keine externen Dateien; die Einzeldatei bleibt. |
| Spielprinzip | Ohne Kampf, ohne Würfel. |
| Plattform | Browser am Desktop. „Hoch“ zielt auf 60 Bilder/s mit einer Mittelklasse-Grafikkarte. |
| Reihenfolge | Wie empfohlen; eigenständig durcharbeiten, ohne weitere Rückfragen. |
| Die sieben Gefährten | Name, Volk, Klasse und Geschlecht sind vorgegeben (Dateinamen der Porträts), das Aussehen folgt den Bildern, Stimme und Verhalten dem Spielleitfaden. Sie sind Hauptfokus, Hauptauftraggeber und Anlaufstellen. |

## Arbeitsregeln, die sich aus den Aufträgen ergaben

- Es liegt immer eine ausgelieferte, abnahmefähige Fassung vor; daran wird weiter verbessert und erweitert.
- Offene Aufgaben werden erledigt, bevor Neues beginnt – nichts bleibt liegen.
- Jede Runde hat ein Ziel; es steht mit dem Ergebnis im Fahrplan.
- Figuren haben besonderes Gewicht; die Oberfläche muss an Qualität gewinnen.
- Jede Version wird als neue Datei neben die Originale gelegt. Frühere Stände werden nie überschrieben.
- Jeder Schritt wird geprüft. Was nicht geprüft werden konnte, wird ausdrücklich genannt.

## Verlauf

Die Zuordnung der Aufträge zu den Versionen folgt den Zielen im Fahrplan und den Titeln im Changelog. Innerhalb
einer Phase lief die Arbeit eigenständig weiter; nicht zu jeder Version gehört ein eigener Auftrag.

| Phase | Auftrag | Versionen | Ergebnis |
|---|---|---|---|
| 1 Analyse | Projekt analysieren; Ziel ist ein hochwertiges Produkt | – | Befunde, Festlegungen, Fahrplan |
| 2 Bild und Geschichte | In empfohlener Reihenfolge, eigenständig | 2.2.0, 2.3.0 | Umgebungsverdeckung, Schärfentiefe, dichte Wiese; Hauptgeschichte mit vier Ausgängen und Epilog; Angeln und Kochen |
| 3 Figuren und Oberfläche | „Gerade die Figuren sind sehr wichtig“; „Interface muss auch deutlich an Qualität gewinnen“ | 2.4.0 bis 2.9.0 | Proportionen, Umhang, Augen, Blickkontakt, Kopfform, Haare; Tastenbelegung; Übersichtskarte, gezeichnete Karte, Heldenvorschau, Porträt im HUD |
| 4 Inhalt | „Jetzt Inhaltserweiterung: neue Gebiete, Häuser, Quests“; weitere Erweiterungen von Story, Abwechslung, Figuren und Worldbuilding | 2.10.0 bis 2.13.0 | Köhlerei, Steinkreis, Altes Zollhaus; Ruprecht, Gundula, Ilvara, Marek; vier Aufträge, darunter der Bogen „Was Hadmar versprach“; tägliche Nebentätigkeit |
| 5 Offenes und Abnahme | Offene und zurückgestellte Punkte abarbeiten; nichts liegen lassen; arbeiten, bis eine abnahmefähige Version vorliegt | 2.14.0 bis 2.17.0 | Nachprüfung der neuen Inhalte; Gegenstandsbilder; Controller; zwei weitere Aufträge; Inventar und Handel ohne Maus; erstes Abnahmeblatt |
| 6 Lebendigere Welt | „Inhalte erweitern: neue Gebiete, Häuser, NPCs, immersiveres Erlebnis, lebendigere Welt“ | 2.18.0 | Weiler Lindenbruch mit zwei begehbaren Häusern; Hilde, Alma und der Hausierer Brakk, der durchs ganze Tal zieht |
| 7 Die sieben Gefährten | Sieben Porträts und ein Spielleitfaden: „Diese Charaktere müssen im Spiel vorkommen“ | 2.19.0 | Lager am Silberlauf, sieben Tagesläufe und Gespräche, Auftrag „Sieben am Feuer“ |
| | Die Figuren viel mehr in die Story einbinden; Hauptfokus und Hauptquestgeber | 2.20.0 | Sieben Questlinien, Allanon als erste Begegnung, Rat zu allen übrigen Aufträgen |
| | „Was nicht geprüft wurde, prüfen. Sonst wie empfohlen fortfahren.“ | 2.21.0, 2.22.0 | Vollständige Nachprüfung zu 2.20; „Rat am Feuer“; drei Folgeaufträge, zweiter Zugang zum Stollen, fünfter Ausgang |
| 8 Qualitätsprüfung | Beanstandung: Gespräche verwirrend, Handlungen im ersten Satz vorausgesetzt, Allanons Name erst im Gespräch | 2.23.0 | Ursachen behoben, zehn Gesprächsregeln als Tests |
| | „Nochmal strenge globale Nachprüfung und Nachbesserung“ | 2.24.0 | Tagespläne, Begrüßungen, Antworten, Zurufe, Anreden, Texte und Fenster aller Bereiche geprüft und nachgebessert; fünf weitere Regeln, ein simulierter Tag |
| 9 Gesamtpaket | Gesamtpaket mit Changelogs und Arbeitsdokumentation | 2.24.0 | Dieses Paket; Dokumente auf den heutigen Stand gebracht |

Eine Zeile je Version steht in `../changelog/VERSIONSUEBERSICHT.md`.

## Befunde, die die Arbeitsweise geändert haben

**Ungeprüftes wird nachgeholt (2.14, 2.21).** Nach den Inhaltsrunden waren zweite Enden, Lesetexte und einzelne
Tagesabläufe nur durch Tests belegt, nicht im Browser gespielt. Jeder Abschnitt des Prüfberichts nennt, was nicht
geprüft wurde; zweimal war das Nachholen ein eigenes Ziel der folgenden Runde.

**Regeln statt Einzelkorrekturen (2.23).** Die Beanstandung der Gespräche traf zu. Statt nur die genannten Stellen
zu ändern, wurden die Ursachen als Regeln gefasst und als Tests über alle Gespräche festgeschrieben. Für jeden neuen
Inhalt gilt: erst die Regel, dann der Text.

**Ein Zeitsprung beweist keine Ankunft (2.23, 2.24).** Die Prüfseite kann die Uhr stellen; dabei setzt das Spiel
alle Figuren an ihren Platz. So blieb verborgen, dass Pelaios das Feuer erst um 22:29 Uhr erreichte und um 22:15 Uhr
schon wieder gehen sollte. Seither werden Wegzeiten gegen das Wegenetz gerechnet, und ein Test lässt alle Bewohner
zwei Spieltage mit der echten Bewegungslogik laufen.

**Eine Ursache für viele Befunde (2.24).** Eine Spielminute dauert eine Sekunde, Figuren gehen 1,35 m/s – die Uhr
läuft sechzigmal so schnell wie die Beine. Tagespläne, Begrüßungen nach Uhrzeit und Zeitangaben in Texten waren
geschrieben, als kostete ein Ortswechsel keine Zeit. Deshalb hängen Begrüßungen, Zurufe und ortsgebundene Handlungen
jetzt am Ort der Figur, nicht an der Stunde.

**Tests müssen anschlagen (2.24).** Neue Regeln wurden stichprobenweise mit dem alten Stand gegengeprüft: Mit
Wendels altem Mittagsplan und Rosas altem Platz schlägt der simulierte Tag an, mit Aldrics „Setz dich“ und Allanons
„setzt sich“ die Regel R15. Für die übrigen Regeln gibt es diese Gegenprobe nicht.

**Drei Fenstergrößen (2.24).** Die Suche nach abgeschnittenem Text lief zuerst bei zwei Größen. Erst bei 960×540
zeigte sich, dass der Handel dort nicht benutzbar war. Geprüft wird seither bei 1280×720, 1024×600 und 960×540.

**Zeichnen heißt Dreiecke, nicht Formeln (3.0).** Bemalung, Ärmel und Torbogen saßen nach der Formel richtig und waren
im Bild trotzdem falsch: Gezeichnet werden Dreiecke, und die liegen neben der glatten Form. Tests messen seither am
fertigen Netz, und jede neue Form wird aus der Nähe, von der Seite und in Bewegung angesehen.

## Lieferungen

| Was | Umfang |
|---|---|
| Projektarchive `rollberry-world_<Version>.zip` | 23, für 2.2.0 bis 2.24.0 |
| Einzeldateien `rollberry-world-standalone_<Version>.html` | 23, für 2.2.0 bis 2.24.0 |
| Abnahmeblätter `ABNAHME_<Version>.md` | 8, ab 2.17.0 (Kopien unter `abnahmeblaetter/`) |
| Gefährten-Leitfäden `GEFAEHRTEN_<Version>.md` | 6, ab 2.19.0 (Kopien unter `abnahmeblaetter/`) |
| Gesamtpaket | dieses Paket |

Alle Lieferungen liegen als eigene Dateien neben den beiden Originalen; keine frühere Datei wurde überschrieben.

## Stand bei Abschluss von 2.24.0

TypeScript ohne Fehler; 1162 von 1162 Unit-Tests in 61 Suites; Browser-Test 32 von 32 auf „Niedrig“ und 31 von 31 mit
Start auf „Hoch“; die Einzeldatei startet ohne Netz als 2.24.0. Was offen ist und was nur auf einem echten Rechner
geprüft werden kann, steht in `projekt/rollberry-world/docs/ABNAHME.md`.

## Nachtrag: 3.0.0 – Neue Gestalt (25. Dezember 2026)

Auftrag: die schwach umgesetzten Modelle und alles Übrige, was gegenüber dem Inhalt zurückgeblieben war, drastisch
verbessern, bis das Spiel vorzeigbar ist. Entscheidung: Es bleibt bei Inhalten, die im Browser entstehen, und bei der
einen HTML-Datei. Deshalb wurden keine fertigen Modelle eingebunden, sondern die Formen selbst neu gerechnet.

Reihenfolge: Köpfe, Haare und Bärte, Körper und Kleidung, Bäume und Büsche, Gebirge, Himmel und Licht,
Gesprächskamera und Oberfläche, Tiere; danach Startzeit und Waldschatten, zuletzt die Nachprüfung im Bild.

Stand: TypeScript ohne Fehler; 1178 von 1178 Unit-Tests in 64 Suites; Browser-Test 32 von 32 auf „Niedrig“ und 31 von
31 mit Start auf „Hoch“; die Einzeldatei startet ohne Netz als 3.0.0. Geliefert: `spiel/rollberry-world-standalone_3.0.0.html`
neben der Fassung 2.24.0 und `abnahmeblaetter/ABNAHME_3.0.0.md`. Befunde, Messwerte, angehobene Grenzwerte und offene
Punkte stehen im Prüfbericht.

## Nachtrag: 3.1.0 – Monster und Gebäude (25. Dezember 2026)

Auftrag: direkt mit Monstern und Gebäuden weitermachen, die nach 3.0.0 als Einziges noch aus der Fassung 2.x stammten.
Entscheidung: Gebäude bekommen zwei Fassungen, eine einfache für Ferne und Schatten und eine ausgearbeitete für die Nähe.
Lage, Türen, Hindernisse und Lichter blieben unangetastet, damit Tagespläne und Aufträge weiter stimmen.

Reihenfolge: Tiere, Goblins und Skelette, Spinnen; Wände, Fenster, Balken und Dächer; Tempel, Turm und Nebengebäude;
Blumen und Efeu. Die erste Messung zeigte einen längeren Start und auf „Niedrig“ bis 30 % höhere Kosten im Dorf; beides
wurde vor der Auslieferung nachgebessert. Dabei fiel ein Fehler aus 3.0.0 auf (durchscheinendes Bild auf „Niedrig“).

Stand: TypeScript ohne Fehler; 1190 von 1190 Unit-Tests in 65 Suites; Browser-Test 32 von 32 auf „Niedrig“ und 31 von
31 mit Start auf „Hoch“; die Einzeldatei startet ohne Netz als 3.1.0. Geliefert: `spiel/rollberry-world-standalone_3.1.0.html`
neben 3.0.0 und 2.24.0 und `abnahmeblaetter/ABNAHME_3.1.0.md`. Befunde, Messwerte, angehobene Grenzwerte und offene
Punkte stehen im Prüfbericht.

## Nachtrag: 3.2.0 – Räume, Hände, Requisiten und Gegenstände (26. Dezember 2026)

Auftrag: alle ausstehenden Modelle drastisch verbessern. Das war alles, was nach 3.1.0 noch aus der Fassung 2.x stammte.
Entscheidung: Hindernisse, Lichterzahl, Wege und Namen bleiben, damit Tagespläne und Aufträge weiter stimmen.

Reihenfolge: Innenräume und Möbel, Hände, Requisiten im Freien, Gruft, Stollen und Alte Warte, Waffen, Gegenstände, Symbole.
Die erste Messung zeigte in den Räumen 35 bis 55 % höhere Kosten; umgedrehte Zeichenreihenfolge und Sichtlinien im Stollen
senkten sie. Der Bildvergleich mit 3.1.0 zeigte danach, dass die neuen Möbel im alten, dunklen Raumlicht kaum zu sehen waren.
Deshalb kam das Raumlicht dazu, und mit ihm fielen das Rauschen auf der Figur und die Naht im Boden auf.

Vor der Auslieferung zeigte die Messung auf „Niedrig“ bis zu 69 % Mehrkosten. Kleine Teile bekamen darauf einfache Zweitformen. Der
erste Anlauf mittelte Farben und Texturlage und verzerrte Teppiche, Bücher und Kräuter; der Bildvergleich deckte es auf. Seitdem
kommen beide unverändert von der alten Form, und eine Fehlergrenze entscheidet, ob ein Teil überhaupt vereinfacht wird.

Stand: TypeScript ohne Fehler; 1213 von 1213 Unit-Tests in 68 Suites; Browser-Test 32 von 32 auf „Niedrig“ und 31 von
31 mit Start auf „Hoch“; die Einzeldatei startet ohne Netz als 3.2.0. Geliefert: `spiel/rollberry-world-standalone_3.2.0.html`
neben den früheren Fassungen und `abnahmeblaetter/ABNAHME_3.2.0.md`. Befunde, Messwerte, angehobene Grenzwerte und offene
Punkte stehen im Prüfbericht.

## Nachtrag: 3.3.0 – Finger, Haare und Umhänge in Bewegung (26. Dezember 2026)

Auftrag: direkt mit Fingern, Haaren und Umhängen weitermachen. Zuerst entstand eine Prüfbühne für Bildfolgen
(`dev/motion.html`), denn an Einzelbildern ist Bewegung nicht zu beurteilen. Danach Finger, Umhang, Haare und Bärte, zuletzt Wind.

Entscheidung: In Ruhe steht immer genau die modellierte Form. Dafür werden alle Hindernisse an der Ruhelage geeicht.
Die ersten Fassungen waren zu wild (waagrecht fliegende Strähnen, hochgerissener Saum); Dämpfung, eine Grenze für den Ausschlag
und begrenzte Beschleunigung brachten Ruhe hinein. Zwei Fehler fanden erst die neuen Tests, nicht die Bilder: den zappelnden
Umhang über dem Drachenschwanz und den Pferdeschwanz, der nach dem Anhalten waagrecht stehen blieb.

Stand: TypeScript ohne Fehler; 1226 von 1226 Unit-Tests in 69 Suites; Browser-Test 32 von 32 auf „Niedrig“ und 31 von 31
mit Start auf „Hoch“; die Einzeldatei startet ohne Netz als 3.3.0. Geliefert: `spiel/rollberry-world-standalone_3.3.0.html`
neben den früheren Fassungen und `abnahmeblaetter/ABNAHME_3.3.0.md`. Befunde, Messwerte und offene Punkte stehen im Prüfbericht.

## Pause nach 3.3.0 (26. Dezember 2026)

Auftrag: mit den langen Roben weitermachen; kurz darauf: pausieren, offene Aufgaben dokumentieren, alles nach `main` bringen.

Stand der Roben: Bestandsaufnahme mit Bildfolgen und Entwurf des Lösungswegs, keine Änderung am Quelltext. Beides steht in
`docs/PLAN_ROBEN.md`, die vollständige Liste offener Aufgaben im Fahrplan. Dabei berichtigt: Übergabe und Fahrplan nannten Hände,
Faltenwurf und Innenräume noch als offen, der Prüfbericht zu 3.3.0 sechs statt fünf Völker beim Kapuzenvergleich. Die
Werkzeuge für Bildbögen und Messung, bisher nur im Arbeitsordner, liegen jetzt unter `werkzeuge/grafik_3x/`. Ein versehentlich
eingechecktes Prüfbild aus 3.1.0 (`shots/alpha_menu.png`) ist entfernt.

## Nachtrag: 3.4.0 – Licht und Material (26. Dezember 2026)

Auftrag: Etappen 1 und 2 aus `docs/PLAN_AAA.md`: Fehler beheben, dann Licht und Material, noch ohne Modelle aus Blender. Zuerst entstanden
zwölf feste Referenzbilder und eine Messung auf der echten Grafikkarte (`werkzeuge/referenz/`), danach die drei Bildfehler, dann Umgebungs-
spiegelung, Oberflächenkarten, Boden und die Stufe „Ultra“.

Entscheidung: „Ultra“ schaltet sich nie von selbst ein, und „Hoch“ sollte höchstens wenige Zehntel Millisekunden teurer werden. Alles entsteht
weiter im Browser, das Spiel bleibt eine Datei.

Ein zweiter Agent prüfte erst die Bilder, dann den Quelltext. Sein wichtigster Fund war ein Vorzeichenfehler in der Verdeckung auf „Ultra“;
eine angehobene Raumhelligkeit hatte ihn verdeckt. Mit der Korrektur fiel die Anhebung wieder weg. Der erste Anlauf für das Kettenhemd sah nach
Tarnmuster aus und wurde verworfen.

Stand: TypeScript ohne Fehler; 1251 von 1251 Unit-Tests in 71 Suites; Browser-Test 32 von 32 auf „Niedrig“ und 31 von 31 mit Start auf „Hoch“;
die Einzeldatei startet ohne Netz als 3.4.0. Geliefert: `spiel/rollberry-world-standalone_3.4.0.html` neben den früheren Fassungen und
`abnahmeblaetter/ABNAHME_3.4.0.md`. Befunde, Messwerte und offene Punkte stehen im Prüfbericht. Vor Etappe 3 braucht es die Entscheidung über
Weg A, B oder C.

## Nachtrag: 3.5.0 – Neue Oberfläche (26. Dezember 2026)

Auftrag: Die gesamte Oberfläche sei qualitativ nicht annehmbar, die Gespräche schlecht dargestellt; alles deutlich besser, einfacher und
minimaler, auch Menüs und Bedienung. Etappe 3 aus `docs/PLAN_AAA.md` rückt dafür nach hinten.

Entscheidung: nicht nachbessern, sondern neu bauen. Rahmen, Holz, Gold und Zierschrift sind weg, ebenso alles, was in der Anzeige doppelt oder
ohne Anlass zu sehen war (Porträt, Erfahrungsbalken, gesperrte Fähigkeiten, Tastenzeile, Kompass). Die Logik hinter den Fenstern blieb.

Jede Ansicht wurde im laufenden Spiel angesehen und mehrfach nachgebessert, etwa das freigestellte Heldenbild, die Lesbarkeit des Auftrags vor
hellem Himmel und die Knöpfe in kleinen Fenstern. Dafür entstand `werkzeuge/oberflaeche/ansichten.mjs`.

Stand: TypeScript ohne Fehler; 1253 von 1253 Unit-Tests in 72 Suites; Browser-Test 32 von 32 auf „Niedrig“ und 31 von 31 mit Start auf „Hoch“;
die Einzeldatei startet ohne Netz als 3.5.0. Geliefert: `spiel/rollberry-world-standalone_3.5.0.html` neben den früheren Fassungen und
`abnahmeblaetter/ABNAHME_3.5.0.md`. Befunde und offene Punkte stehen im Prüfbericht.
