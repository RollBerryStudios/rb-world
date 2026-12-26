# Protokolle der Prüfläufe

Rohausgaben der Skripte aus `../werkzeuge/`, unverändert bis auf neutralisierte Pfade (`<ARBEITSORDNER>`). Die
Auswertung steht im Prüfbericht des Projekts (`projekt/rollberry-world/docs/PRUEFBERICHT.md`); diese Dateien sind der
Beleg dazu.

## `abschluss_3.3.0/` – Läufe der Fassung 3.3.0

`e2e_low.log` (Mensch und Ork, „Niedrig“) und `e2e_high.log` (Mensch, Start auf „Hoch“), gelaufen gegen den Build, aus
dem `spiel/rollberry-world-standalone_3.3.0.html` stammt; `messung.log`: Bildzeiten 3.2.0 gegen 3.3.0.

## `abschluss_3.2.0/` – Läufe der Fassung 3.2.0

`e2e_low.log` (Mensch und Ork, „Niedrig“) und `e2e_high.log` (Mensch, Start auf „Hoch“), gelaufen gegen den Build, aus
dem `spiel/rollberry-world-standalone_3.2.0.html` stammt; `messung.log`: Bildzeiten 3.1.0 gegen 3.2.0.

## `abschluss_3.1.0/` – Läufe der Fassung 3.1.0

`e2e_low.log` (Mensch und Ork, „Niedrig“) und `e2e_high.log` (Mensch, Start auf „Hoch“), gelaufen gegen den Build, aus
dem `spiel/rollberry-world-standalone_3.1.0.html` stammt; `messung.log`: Bildzeiten 3.0.0 gegen 3.1.0.

## `abschluss_3.0.0/` – Läufe der Fassung 3.0.0

`e2e_low.log` (Mensch und Ork, „Niedrig“) und `e2e_high.log` (Mensch, Start auf „Hoch“), gelaufen gegen den Build, aus
dem `spiel/rollberry-world-standalone_3.0.0.html` stammt.

## `abschluss_2.24.0/` – Läufe der ausgelieferten Fassung

| Datei | Lauf | Ergebnis |
|---|---|---|
| `paketpruefung_gesamtpaket.txt` | Projekt aus diesem Paket in leerem Ordner: `npm ci`, Typprüfung, Tests, Build; Vergleich mit dem mitgelieferten Build; Einzeldatei per `file://` | ohne Fehler; 1162 von 1162; Build und Einzeldatei bytegleich; Version 2.24.0, keine Konsolenfehler |
| `e2e_low.log` | Browser-Test, Automatik wählt „Niedrig“, Mensch und Ork | 32 von 32 |
| `e2e_high.log` | Browser-Test mit Start auf „Hoch“, Mensch | 31 von 31 |
| `standalone_224.log` | Einzeldatei per `file://` | Version 2.24.0, keine Konsolenfehler |
| `g224_places.log` | Plätze, Sitzen, Begrüßung am Ort (37 Fälle bei 20 Figuren) | Begrüßung passt in jedem Fall zum Ort |
| `g224_walk.log`, `g224_turn.log` | unterwegs angesprochen; Zuwenden im Gehen; Bezeichnungen | neutrale Begrüßung; Figur wendet sich zu |
| `g224_ui_1280.log`, `g224_ui_1024.log`, `g224_ui_960.log` | Suche nach abgeschnittenem Text in allen Fenstern je Fenstergröße | siehe Hinweis unten |
| `g224_ui2.log` bis `g224_ui8.log` | Nachkontrollen nach den Korrekturen der Oberfläche | siehe Hinweis unten |

**Hinweis zu den Läufen der Oberfläche.** Die Dateien stehen in der Reihenfolge, in der gesucht, behoben und
nachgeprüft wurde. Frühe Läufe enthalten deshalb Befunde, die spätere Läufe als behoben zeigen:

| Befund im frühen Lauf | Datei | Nachkontrolle |
|---|---|---|
| Klassenkarten der Heldenerschaffung abgeschnitten (Spielweise, Talente) | `g224_ui_1280.log` | `g224_ui2.log`: ohne Befund bei 1280×720 und 1024×600 |
| Einblendung zum Auftrag höher als ihr Feld | `g224_ui_1280.log` | `g224_ui3.log`: Text und Feld gleich hoch bei 1280×720 und 1024×600 |
| Volkskarten bei 1024×600 abgeschnitten („Furchteinflößend · +1 Kraft“, „Drachengeborener“) | `g224_ui_1024.log` | `g224_ui4.log`, `g224_ui5.log`: ohne Befund bei allen drei Größen |
| Begründung in der Handelszeile abgeschnitten | `g224_ui2.log` | `g224_ui4.log`: zweizeilig |
| Handel bei 960×540: Listen unter dem Fensterrand | `g224_ui4.log` | `g224_ui6.log` bis `g224_ui8.log`: drei Spalten, Knopf im Bild |
| Langer Name im HUD bei 960×540 abgeschnitten | `g224_ui_960.log` | `g224_ui8.log`: zwei Zeilen, Breite 122 von 122 |
| Klicks auf „Einstellungen“ und „Steuerung“ schlagen fehl | `g224_ui3.log` | Fehler der Probe, nicht des Spiels (sie las den Zustand falsch und schloss das Pausenmenü selbst wieder); `g224_ui6.log`: alle drei Menüfenster bei drei Größen |

Drei Arten von Meldungen sind keine Befunde am Spiel:

- „AUSSERHALB …“ für die Tastenhinweise im Gespräch (`g224_ui2.log`, Gespräche mit Ida, Elinor und Aldric): Die Probe
  maß während der Einblendung des Gesprächsfensters; auf den Bildern stehen die Hinweise im Fenster.
- „AUSSERHALB … +1 Schutz / Wert 35“ und „… Ausrüstung · Oberkörper“ in `g224_ui6.log` sowie „… Talent: Steinkunde“
  in `g224_ui4.log`: der ausgeblendete Tooltip, der nach einer Größenänderung des Fensters noch an seiner alten
  Stelle im Dokument liegt. Er ist unsichtbar und richtet sich bei der nächsten Mausbewegung neu aus;
  `g224_ui5.log` zeigt, dass der sichtbare Tooltip im Fenster bleibt.
- „nicht ansprechbar“ bei Berthold und Oswin in `g224_ui_*.log`: Die Probe erreicht Figuren hinter einem Tresen nicht
  von jeder Seite; `g224_ui3.log` spricht Berthold an.

## `laeufe/` – übrige Läufe aus allen Runden

101 Dateien, benannt nach dem Skript. Jeder neue Lauf eines Skripts hat die Datei überschrieben; sie zeigt also den
jeweils letzten Lauf, nicht jeden. Eine Auswahl:

| Dateien | Inhalt |
|---|---|
| `standalone_26.log` bis `standalone_29.log`, `standalone_210.log` bis `standalone_223.log` | Start der Einzeldatei je Version |
| `e2e23.log`, `e2e23_high.log`, `e2e24.log`, `e2e24_high.log`, `e2e*.log` | Browser-Tests früherer Stände |
| `perf_base.log`, `perf_new.log`, `ab_ao*.log` | Bildkosten alt gegen neu (2.2.0) |
| `fig_*.log`, `bod_*.log`, `faces*.log`, `hats*.log`, `look28.log` | Figuren, Köpfe, Haare, Umhang |
| `fishing*.log`, `cooking_*.log`, `marek.log`, `salt.log`, `reply.log`, `sweep.log`, `hamlet*.log`, `brakk.log` | Inhalte 2.3 bis 2.18 |
| `camp.log`, `company*.log`, `lines*.log`, `v220*.log`, `council.log`, `follow.log`, `story*.log` | die sieben Gefährten, 2.19 bis 2.22 |
| `qual.log`, `fire.log`, `scene.log` | strenge Prüfung der Gespräche, 2.23 |

Die Bilder, die diese Läufe erzeugt haben, sind nicht im Paket; die ausgewählten liegen unter
`projekt/rollberry-world/docs/bilder/`.
