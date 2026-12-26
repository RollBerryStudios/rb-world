# Versionsübersicht – RollBerry World 1.0.0 bis 3.5.0

Eine Zeile je Version. Was sich im Einzelnen geändert hat, steht in [`CHANGELOG.md`](CHANGELOG.md) (identisch mit
`projekt/rollberry-world/CHANGELOG.md`); was dazu geprüft wurde und was nicht, in
`projekt/rollberry-world/docs/PRUEFBERICHT.md` unter derselben Versionsnummer.

Die Versionen 1.0.0 bis 2.1.0 sind die Ausgangsfassung (`rollberry-world_1.zip`). Die Aufwertung zum Zielbild umfasst
2.2.0 bis 2.24.0 – 23 Versionen vom 10. bis 13. November 2026, jede als eigenes Archiv und als Einzeldatei
ausgeliefert. 3.0.0, 3.1.0 (25. Dezember 2026), 3.2.0 und 3.3.0 (26. Dezember 2026) erneuern die Modelle und ihre Bewegung, 3.4.0 (26. Dezember 2026) Licht und Oberflächen, 3.5.0 (26. Dezember 2026) die Bedienoberfläche; alle liegen als Einzeldateien neben 2.24.0 unter `spiel/`.

Die Spalte „Unit-Tests“ nennt die Zahl der bestandenen Tests laut Prüfbericht. Der Browser-Test lief in jeder Version
ab 2.2.0 zweimal: auf „Niedrig“ mit Mensch und Ork (32 Prüfungen) und mit Start auf „Hoch“ mit Mensch (31 Prüfungen).

## Ausgangsfassung

| Version | Datum | Titel | Schwerpunkt | Unit-Tests |
|---|---|---|---|---|
| 1.0.0 | 9. Nov. | Die Chroniken von Eichenfurt | Spielbares 3D-Rollenspiel im Browser: Charaktergenerator mit zehn Völkern, Dorf mit Tal, begehbare Häuser, fünfzehn Bewohner, Handel, vier Aufträge | – |
| 2.0.0 | 9./10. Nov. | RollBerry World | Umbenennung; Heldensystem ohne Kampf und Würfel (Klassen, Hintergründe, Talente, Hürden statt Proben); Gefahren statt Kämpfe mit zwölf Kreaturenarten | – |
| 2.1.0 | 10. Nov. | Übergabestand | Bedienung und Komfort (Einstiegsauftrag, Tipps, Einblendungen ohne Überlagerung); Stabilität (Pflichtmechaniken für Browserspiele); Leistung auf Onboard-Grafik, kürzere Ladezeit | 852 |

## Aufwertung: Bild, Figuren, Oberfläche

| Version | Datum | Titel | Schwerpunkt | Unit-Tests |
|---|---|---|---|---|
| 2.2.0 | 10. Nov. | Licht und Tiefe | Umgebungsverdeckung, Schärfentiefe im Gespräch, dichte Wiese – alles nur auf „Hoch“ und abschaltbar | 852 |
| 2.3.0 | 10. Nov. | Hauptgeschichte, Angeln und Kochen | „Was aus den Sternen fällt“ mit vier Wegen, vier Ausgängen und Epilog in der Chronik; Angeln am Silberlauf ohne Zufall; Rosa kocht aus dem Fang | 871 |
| 2.4.0 | 10. Nov. | Figuren und Tastenbelegung | Größerer Kopf, schmalere Schultern, schlankerer Hals für alle Völker; 14 Aktionen frei belegbar | 877 |
| 2.5.0 | 10. Nov. | Figuren 2 und Oberfläche 1 | Umhang als Schulterkragen mit Rückenbahn, rundere Augen, Blickkontakt; Übersichtskarte im HUD, gezeichnete Karte | 887 |
| 2.6.0 | 10. Nov. | Heldenvorschau und Gesprächsbild | Gerenderte eigene Figur in Inventar und Heldenbogen, Porträt im HUD; Gegenüber im Gespräch größer im Bild | 890 |
| 2.7.0 | 11. Nov. | Köpfe: Haare, Locken, Ohren | Vollere Haare, Ringellocken statt Haken, größere runde Ohren | 891 |
| 2.8.0 | 11. Nov. | Köpfe: Gesichtsform und Strähnen | Gesicht läuft zum Kinn hin zu, deutlichere Wangenknochen, flacher gestufte Strähnen | 892 |
| 2.9.0 | 11. Nov. | Haare: Locken statt Zacken | Strähnen mit runden Enden – weiche, überlappende Locken | 893 |

## Inhalt: der Südosten des Tals

| Version | Datum | Titel | Schwerpunkt | Unit-Tests |
|---|---|---|---|---|
| 2.10.0 | 11. Nov. | Köhlerei am Südforst | Neuer Ort mit begehbarer Hütte, Köhler Ruprecht, Auftrag „Kalter Meiler“ | 906 |
| 2.11.0 | 11. Nov. | Steinkreis, Zollhaus, Kohle für die Esse | Steinkreis im Südforst, Altes Zollhaus mit Zöllnerin Gundula, Aufträge „Die schweigenden Steine“ (zwei Enden) und „Kohle für die Esse“ | 920 |
| 2.12.0 | 11. Nov. | Was Hadmar versprach | Handlungsbogen um den vergessenen Grenzvertrag: Ilvara am Steinkreis, drei Pfänder, zwei Enden, Folgen in Gesprächen und Chronik | 932 |
| 2.13.0 | 11. Nov. | Die Straße lebt wieder | Salzfuhrmann Marek als Händler am Zollhaus, drei neue Waren, tägliche Nebentätigkeit „Den Kreis halten“ | 942 |

## Offene Punkte und Abnahmefassung

| Version | Datum | Titel | Schwerpunkt | Unit-Tests |
|---|---|---|---|---|
| 2.14.0 | 11. Nov. | Nachprüfung und sichtbare Folgen | Weltobjekte erscheinen nach Spielstand (Salzwagen nach dem Vertrag); zweite Enden, Handel, Lesestoff und Tagesabläufe der neuen Inhalte im Browser nachgeprüft | 943 |
| 2.15.0 | 11. Nov. | Gegenstandsbilder und „Salz für das Tal“ | Symbole mit Tintenrand und Schatten; neuer Auftrag mit dauerhaftem Preisnachlass | 945 |
| 2.16.0 | 11. Nov. | Controller und „Antwort aus dem Archiv“ | Standard-Gamepad steuert das Spiel; Auftrag, der den Bogen im Tal schließt und auf Hohenstein verweist | 951 |
| 2.17.0 | 11. Nov. | Abnahmefassung | Inventar und Handel mit Pfeiltasten und Steuerkreuz; erstes Abnahmeblatt | 953 |

## Lebendigere Welt und die sieben Gefährten

| Version | Datum | Titel | Schwerpunkt | Unit-Tests |
|---|---|---|---|---|
| 2.18.0 | 12. Nov. | Weiler Lindenbruch und der Hausierer | Neuer Ort im Westen mit Weberei und Schäferhütte, Hilde, Alma und der Hausierer Brakk, Auftrag „Wolle für den Winter“ | 983 |
| 2.19.0 | 12. Nov. | Die sieben Gefährten | Yaevis, Tibba, Thorwall, Pelaios, Milo, Lionora und Allanon nach Porträts und Spielleitfaden: Lager am Silberlauf, Tagesläufe, Gespräche, Auftrag „Sieben am Feuer“ | 1063 |
| 2.20.0 | 12. Nov. | Die Gefährten im Mittelpunkt | Sieben eigene Questlinien, Allanon als erste Begegnung am Startpunkt, Rat zu allen übrigen Aufträgen, Begegnung an der Brücke | 1094 |
| 2.21.0 | 12. Nov. | Rat am Feuer | Die Hauptgeschichte läuft über die Gefährten: Szene mit allen sieben; vollständige Nachprüfung zu 2.20 | 1096 |
| 2.22.0 | 12. Nov. | Was der Rat beschloss | Drei Folgeaufträge, Wetterschacht als zweiter Zugang zum Stollen, „Wache der Sieben“ als fünfter Ausgang der Hauptgeschichte | 1108 |

## Qualitätsprüfung

| Version | Datum | Titel | Schwerpunkt | Unit-Tests |
|---|---|---|---|---|
| 2.23.0 | 12. Nov. | Strenge Prüfung der Gespräche | Name vor dem Gespräch; erste Begegnungen ohne Voraussetzungen; ein Sprecher je Schritt; Szenen nur mit Anwesenden; zehn Gesprächsregeln als Tests | 1123 |
| 2.24.0 | 13. Nov. | Strenge globale Nachprüfung | Tagespläne aller 31 Figuren gegen die Wege; Begrüßungen aller Bewohner nach Ort; Zurufe mit Ortsfilter; Anrede nach Körperbau; kleine Fenster; fünf weitere Regeln und ein simulierter Tag als Tests | 1162 |

Zum Gesamtpaket gehört ein Nachtrag ohne neue Versionsnummer: nur Dokumentation, Quelltext und Build unverändert
(siehe Ende des Abschnitts 2.24.0 im Changelog).

## Neue Gestalt

| Version | Datum | Titel | Schwerpunkt | Unit-Tests |
|---|---|---|---|---|
| 3.0.0 | 25. Dez. | Neue Gestalt | Köpfe, Haare, Bärte, Kleidung und Tiere neu modelliert; Laub, Gebirge, Himmel und Felsen neu; verzerrtes Bild in Gesprächen behoben; Inhalt unverändert | 1178 |
| 3.1.0 | 25. Dez. | Monster und Gebäude | Alle Kreaturen und die Außenseiten der Gebäude neu modelliert, mit Nah- und Fernform; durchscheinendes Bild auf „Niedrig“ behoben; Inhalt unverändert | 1190 |
| 3.2.0 | 26. Dez. | Räume, Hände, Requisiten und Gegenstände | Innenräume mit Möbeln und Licht, Hände, Waffen, Requisiten, Gruft und Stollen, alle Gegenstandsmodelle und 75 Symbole neu; Rauschen auf der Figur und Naht im Boden behoben; Inhalt unverändert | 1213 |
| 3.3.0 | 26. Dez. | Finger, Haare und Umhänge in Bewegung | Einzeln bewegte Finger mit Griff nach gemessener Dicke, Umhänge als Stoff, schwingende Haare und Bärte, Wind; Inhalt unverändert | 1226 |
| 3.4.0 | 26. Dez. | Licht und Material | Stufe „Ultra“, Spiegelung der Umgebung, feine Oberflächen, neues Pflaster; überstrahlte Gesichter, Lichtschlitze und schwarze Runensteine behoben; Inhalt unverändert | 1251 |
| 3.5.0 | 26. Dez. | Neue Oberfläche | Menüs, Gespräche, Anzeige, Heldenerschaffung und alle Fenster neu, einfacher und ohne Zierrahmen; verlorene Tastendrücke am Controller behoben; Inhalt unverändert | 1253 |
