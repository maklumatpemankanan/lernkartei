# Lernkartei

**Deutsch** | [English](README.en.md)

Ein Karteikartentrainer nach dem Prinzip von Phase6, der lokal unter Linux und Windows im Browser läuft. Er braucht nur Python, keine weiteren Pakete, kein Konto und kein Internet.

## Funktionen

- Karten mit Frage und Antwort, gegliedert in Fächer und Themengebiete
- Sechs Lernstufen: Was du sicher weißt, kommt seltener dran
- Freies Üben, ohne den Lernstand zu verändern
- Import vieler Karten auf einmal, auch aus Excel oder LibreOffice kopiert
- Suche, Tastaturbedienung, helles und dunkles Design
- Alle Daten in einer einzigen SQLite-Datei auf deinem Rechner

## Installation

Voraussetzung ist **Python 3.7 oder neuer**.

Lade das Projekt auf GitHub über **Code → Download ZIP** herunter und entpacke es, oder klone es mit Git.

### Linux

1. Prüfe, ob Python vorhanden ist: `python3 --version`.
   Falls nicht, unter Debian, Ubuntu oder Mint: `sudo apt install python3`
2. Öffne im Projektordner ein Terminal und starte:

   ```sh
   sh start.sh
   ```

### Windows

1. Installiere Python von [python.org](https://www.python.org/downloads/) und kreuze dabei **„Add python.exe to PATH“** an.
2. Doppelklicke im Projektordner auf `start.bat`.

### Nach dem Start

Der Browser öffnet sich von selbst. Falls nicht, rufe <http://127.0.0.1:8765> auf. Ist dieser Port belegt, nimmt die App den nächsten freien und zeigt die Adresse im Startfenster an.

Zum Beenden schließt du das Startfenster oder drückst dort `Strg+C`.

## Kurzanleitung

1. **Fach anlegen:** Klicke links unten auf „Neues Fach“.
2. **Thema anlegen:** Klicke im Fach auf „Neues Thema“.
3. **Karten anlegen:** Klicke auf „Neue Karte“ und gib Frage und Antwort ein. Für viele Karten nutze „Mehrere importieren“, mit einer Karte pro Zeile:

   ```text
   Hauptstadt von Frankreich?;Paris
   Wie viele Bundesländer hat Deutschland?;16
   ```

4. **Lernen:** Wähle links ein Thema, ein Fach oder „Alle Fächer“ und klicke auf „Lernen“. Drehe die Karte um und gib an, ob du die Antwort gewusst hast.

„Frei üben“ fragt alle Karten der Auswahl ab, ohne ihre Stufen zu verändern, zum Beispiel vor einer Klassenarbeit.

### Tastatur

| Taste | Wirkung |
|---|---|
| Leertaste | Karte umdrehen |
| `1` | Nicht gewusst |
| `2` | Gewusst |
| `Strg+Enter` | Karte speichern (beim Eingeben) |

### Lernstufen

Jede Karte beginnt auf Stufe 1. Nach zwei richtigen Antworten in Folge steigt sie eine Stufe auf. Eine falsche Antwort setzt sie auf Stufe 1 zurück.

| Stufe | 1 | 2 | 3 | 4 | 5 | 6 |
|---|---|---|---|---|---|---|
| Wiederholung nach | sofort | 1 Tag | 3 Tagen | 9 Tagen | 29 Tagen | 90 Tagen |

Die Anzahl der richtigen Antworten, die Pausen ab Stufe 2 und das Verhalten bei falschen Antworten änderst du unter „Einstellungen“.

## Daten sichern

Fächer, Karten und Lernstand stehen in `lernkartei.db`. Die Datei entsteht beim ersten Start im Projektordner. Zum Sichern oder für den Umzug auf einen anderen Rechner beendest du die App und kopierst die Datei. Sie funktioniert unter Linux und Windows.

## Startoptionen

Die Optionen hängst du an `sh start.sh` oder `start.bat` an, zum Beispiel `sh start.sh --port 9000`.

| Option | Wirkung |
|---|---|
| `--port 9000` | anderen Port verwenden |
| `--db PFAD` | andere Datenbankdatei verwenden |
| `--no-browser` | Browser nicht automatisch öffnen |
