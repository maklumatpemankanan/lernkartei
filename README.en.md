# Lernkartei

[Deutsch](README.md) | **English**

A flashcard trainer in the style of Phase6 that runs locally in your browser on Linux and Windows. All it needs is Python: no extra packages, no account and no internet connection.

The user interface is in German. This guide gives the German button labels with their translations.

## Features

- Question and answer cards, organized into subjects and topics
- Six learning stages: the better you know a card, the less often it appears
- Free practice that leaves your progress unchanged
- Bulk import, including copy and paste from Excel or LibreOffice
- Search, keyboard control, light and dark themes
- All data in a single SQLite file on your computer

## Installation

You need **Python 3.7 or later**.

Download the project from GitHub with **Code → Download ZIP** and extract it, or clone it with Git.

### Linux

1. Check that Python is installed: `python3 --version`.
   If it isn't, on Debian, Ubuntu or Mint run `sudo apt install python3`.
2. Open a terminal in the project folder and run:

   ```sh
   sh start.sh
   ```

### Windows

1. Install Python from [python.org](https://www.python.org/downloads/) and tick **"Add python.exe to PATH"** during setup.
2. Double-click `start.bat` in the project folder.

### Once it's running

Your browser opens automatically. If it doesn't, go to <http://127.0.0.1:8765>. If that port is taken, the app uses the next free one and shows the address in the start window.

To quit, close the start window or press `Ctrl+C` in it.

## Quick guide

1. **Add a subject:** click "Neues Fach" (new subject) at the bottom left.
2. **Add a topic:** inside the subject, click "Neues Thema" (new topic).
3. **Add cards:** click "Neue Karte" (new card) and enter a question ("Frage") and an answer ("Antwort"). To add many at once, use "Mehrere importieren" (import several), with one card per line:

   ```text
   Capital of France?;Paris
   How many federal states does Germany have?;16
   ```

4. **Study:** pick a topic, a subject or "Alle Fächer" (all subjects) on the left and click "Lernen" (study). Turn the card with "Karte umdrehen", then choose "Gewusst" (knew it) or "Nicht gewusst" (didn't know it).

"Frei üben" (free practice) goes through every card in your selection without changing its stage, which is handy before a test.

### Keyboard

| Key | Action |
|---|---|
| Space | Turn the card |
| `1` | Didn't know it |
| `2` | Knew it |
| `Ctrl+Enter` | Save the card (while typing) |

### Learning stages

Every card starts at stage 1. Two correct answers in a row move it up a stage. A wrong answer sends it back to stage 1.

| Stage | 1 | 2 | 3 | 4 | 5 | 6 |
|---|---|---|---|---|---|---|
| Repeats after | immediately | 1 day | 3 days | 9 days | 29 days | 90 days |

Under "Einstellungen" (settings) you can change the number of correct answers, the intervals from stage 2 up, and what a wrong answer does.

## Backing up your data

Subjects, cards and progress are stored in `lernkartei.db`, which is created in the project folder on first start. To back up or move to another computer, quit the app and copy that file. It works on both Linux and Windows.

## Start options

Add these to `sh start.sh` or `start.bat`, for example `sh start.sh --port 9000`.

| Option | Effect |
|---|---|
| `--port 9000` | use a different port |
| `--db PATH` | use a different database file |
| `--no-browser` | don't open the browser automatically |
