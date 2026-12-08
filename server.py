#!/usr/bin/env python3
"""Lernkartei - lokaler Karteikartentrainer (nur Python-Standardbibliothek)."""
import argparse
import json
import os
import re
import sqlite3
import sys
import threading
import urllib.request
import webbrowser
from contextlib import contextmanager
from datetime import date, datetime, timedelta
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

BASE = os.path.dirname(os.path.abspath(__file__))
STATIC = os.path.join(BASE, "static")
DB_PATH = os.path.join(BASE, "lernkartei.db")
LOCK = threading.Lock()

FILES = {
    "/": ("index.html", "text/html"),
    "/app.js": ("app.js", "text/javascript"),
    "/style.css": ("style.css", "text/css"),
}

# needed:    richtige Antworten in Folge, bis eine Karte eine Stufe aufsteigt
# intervals: Pause in Tagen fuer Stufe 1 bis 6 (Stufe 1 ist immer sofort faellig)
# on_wrong:  "first" = zurueck auf Stufe 1, "back" = eine Stufe zurueck
DEFAULTS = {"needed": 2, "intervals": [0, 1, 3, 9, 29, 90], "on_wrong": "first"}

SCHEMA = """
CREATE TABLE IF NOT EXISTS subjects(
  id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE);
CREATE TABLE IF NOT EXISTS topics(
  id INTEGER PRIMARY KEY,
  subject_id INTEGER NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
  name TEXT NOT NULL, UNIQUE(subject_id, name));
CREATE TABLE IF NOT EXISTS cards(
  id INTEGER PRIMARY KEY,
  topic_id INTEGER NOT NULL REFERENCES topics(id) ON DELETE CASCADE,
  question TEXT NOT NULL, answer TEXT NOT NULL,
  stage INTEGER NOT NULL DEFAULT 1, streak INTEGER NOT NULL DEFAULT 0,
  due TEXT NOT NULL,
  right_count INTEGER NOT NULL DEFAULT 0, wrong_count INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS reviews(
  id INTEGER PRIMARY KEY,
  card_id INTEGER NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
  time TEXT NOT NULL, known INTEGER NOT NULL, mode TEXT NOT NULL,
  stage_before INTEGER NOT NULL, stage_after INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS idx_cards_topic ON cards(topic_id);
CREATE INDEX IF NOT EXISTS idx_reviews_card ON reviews(card_id);
"""


class ApiError(Exception):
    def __init__(self, message, status=400):
        super().__init__(message)
        self.status = status


@contextmanager
def database():
    with LOCK:
        con = sqlite3.connect(DB_PATH)
        con.row_factory = sqlite3.Row
        con.execute("PRAGMA foreign_keys=ON")
        try:
            with con:
                yield con
        finally:
            con.close()


def today():
    return date.today().isoformat()


def text(body, key, label):
    value = body.get(key)
    if not isinstance(value, str) or not value.strip():
        raise ApiError("Bitte „%s“ ausfüllen." % label)
    return value.strip()


def get_settings(con):
    result = dict(DEFAULTS)
    for row in con.execute("SELECT key, value FROM settings"):
        result[row["key"]] = json.loads(row["value"])
    return result


CARD_SQL = """SELECT c.*, t.name AS topic, t.subject_id, s.name AS subject
  FROM cards c JOIN topics t ON t.id=c.topic_id JOIN subjects s ON s.id=t.subject_id"""


def get_card(con, cid):
    row = con.execute(CARD_SQL + " WHERE c.id=?", (cid,)).fetchone()
    if not row:
        raise ApiError("Diese Karte gibt es nicht mehr.", 404)
    return dict(row, is_due=row["due"] <= today())


def check_topic(con, tid):
    if not con.execute("SELECT 1 FROM topics WHERE id=?", (tid,)).fetchone():
        raise ApiError("Bitte ein Themengebiet auswählen.")


# ---------- API-Funktionen: f(con, id, body, query) ----------

def state(con, _id, _body, _q):
    subjects = [dict(r, topics=[]) for r in
                con.execute("SELECT * FROM subjects ORDER BY name COLLATE NOCASE")]
    by_id = {s["id"]: s for s in subjects}
    for r in con.execute(
            """SELECT t.*, COUNT(c.id) AS total, COALESCE(SUM(c.due<=?),0) AS due
               FROM topics t LEFT JOIN cards c ON c.topic_id=t.id
               GROUP BY t.id ORDER BY t.name COLLATE NOCASE""", (today(),)):
        by_id[r["subject_id"]]["topics"].append(dict(r))
    return {"subjects": subjects, "settings": get_settings(con)}


def list_cards(con, _id, _body, q):
    where, args = "", []
    if "topic" in q:
        where, args = " WHERE t.id=?", [q["topic"][0]]
    elif "subject" in q:
        where, args = " WHERE s.id=?", [q["subject"][0]]
    now = today()
    return [dict(r, is_due=r["due"] <= now)
            for r in con.execute(CARD_SQL + where + " ORDER BY c.id DESC", args)]


def add_subject(con, _id, body, _q):
    cur = con.execute("INSERT INTO subjects(name) VALUES(?)", (text(body, "name", "Name"),))
    return {"id": cur.lastrowid}


def edit_subject(con, sid, body, _q):
    con.execute("UPDATE subjects SET name=? WHERE id=?", (text(body, "name", "Name"), sid))


def del_subject(con, sid, _body, _q):
    con.execute("DELETE FROM subjects WHERE id=?", (sid,))


def add_topic(con, _id, body, _q):
    sid = body.get("subject_id")
    if not con.execute("SELECT 1 FROM subjects WHERE id=?", (sid,)).fetchone():
        raise ApiError("Dieses Fach gibt es nicht mehr.", 404)
    cur = con.execute("INSERT INTO topics(subject_id, name) VALUES(?,?)",
                      (sid, text(body, "name", "Name")))
    return {"id": cur.lastrowid}


def edit_topic(con, tid, body, _q):
    con.execute("UPDATE topics SET name=? WHERE id=?", (text(body, "name", "Name"), tid))


def del_topic(con, tid, _body, _q):
    con.execute("DELETE FROM topics WHERE id=?", (tid,))


def insert_card(con, tid, question, answer):
    return con.execute("INSERT INTO cards(topic_id, question, answer, due) VALUES(?,?,?,?)",
                       (tid, question, answer, today())).lastrowid


def add_card(con, _id, body, _q):
    tid = body.get("topic_id")
    check_topic(con, tid)
    return {"id": insert_card(con, tid, text(body, "question", "Frage"),
                              text(body, "answer", "Antwort"))}


def edit_card(con, cid, body, _q):
    get_card(con, cid)
    check_topic(con, body.get("topic_id"))
    con.execute("UPDATE cards SET topic_id=?, question=?, answer=? WHERE id=?",
                (body["topic_id"], text(body, "question", "Frage"),
                 text(body, "answer", "Antwort"), cid))


def del_card(con, cid, _body, _q):
    con.execute("DELETE FROM cards WHERE id=?", (cid,))


def import_cards(con, _id, body, _q):
    tid = body.get("topic_id")
    check_topic(con, tid)
    added, skipped = 0, []
    for number, line in enumerate(text(body, "text", "Karten").splitlines(), 1):
        if not line.strip():
            continue
        question, _, answer = line.partition("\t" if "\t" in line else ";")
        if question.strip() and answer.strip():
            insert_card(con, tid, question.strip(), answer.strip())
            added += 1
        else:
            skipped.append(number)
    return {"added": added, "skipped": skipped}


def answer_card(con, cid, body, _q):
    known = body.get("known")
    if not isinstance(known, bool):
        raise ApiError("Ungültige Antwort.")
    mode = "free" if body.get("mode") == "free" else "due"
    card, cfg = get_card(con, cid), get_settings(con)
    stage, streak, due = card["stage"], card["streak"], card["due"]
    if mode == "due":  # freies Ueben veraendert die Stufe nicht
        if known:
            streak += 1
            if streak >= cfg["needed"] and stage < 6:
                stage, streak = stage + 1, 0
            due = (date.today() + timedelta(days=cfg["intervals"][stage - 1])).isoformat()
        else:
            stage = 1 if cfg["on_wrong"] == "first" else max(1, stage - 1)
            streak, due = 0, today()
    con.execute("""UPDATE cards SET stage=?, streak=?, due=?,
                   right_count=right_count+?, wrong_count=wrong_count+? WHERE id=?""",
                (stage, streak, due, int(known), int(not known), cid))
    con.execute("""INSERT INTO reviews(card_id, time, known, mode, stage_before, stage_after)
                   VALUES(?,?,?,?,?,?)""",
                (cid, datetime.now().isoformat(timespec="seconds"), int(known), mode,
                 card["stage"], stage))
    return get_card(con, cid)


def save_settings(con, _id, body, _q):
    def whole(v, low, high):
        return type(v) is int and low <= v <= high
    iv = body.get("intervals")
    if not whole(body.get("needed"), 1, 20):
        raise ApiError("Die Anzahl richtiger Antworten muss zwischen 1 und 20 liegen.")
    if (not isinstance(iv, list) or len(iv) != 6 or iv[0] != 0
            or not all(whole(v, 1, 3650) for v in iv[1:]) or iv != sorted(iv)):
        raise ApiError("Die Pausen müssen mindestens 1 Tag betragen und dürfen "
                       "von Stufe zu Stufe nicht kürzer werden.")
    if body.get("on_wrong") not in ("first", "back"):
        raise ApiError("Ungültige Einstellung.")
    for key in DEFAULTS:
        con.execute("INSERT OR REPLACE INTO settings VALUES(?,?)", (key, json.dumps(body[key])))


ROUTES = [
    ("GET", r"/api/state", state),
    ("GET", r"/api/cards", list_cards),
    ("POST", r"/api/subjects", add_subject),
    ("PUT", r"/api/subjects/(\d+)", edit_subject),
    ("DELETE", r"/api/subjects/(\d+)", del_subject),
    ("POST", r"/api/topics", add_topic),
    ("PUT", r"/api/topics/(\d+)", edit_topic),
    ("DELETE", r"/api/topics/(\d+)", del_topic),
    ("POST", r"/api/cards", add_card),
    ("POST", r"/api/import", import_cards),
    ("PUT", r"/api/cards/(\d+)", edit_card),
    ("DELETE", r"/api/cards/(\d+)", del_card),
    ("POST", r"/api/cards/(\d+)/answer", answer_card),
    ("PUT", r"/api/settings", save_settings),
]


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def reply(self, status, data, ctype="application/json"):
        if not isinstance(data, bytes):
            data = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", ctype + "; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(data)

    def handle_any(self):
        try:
            # Nur Aufrufe vom eigenen Rechner; schuetzt vor fremden Webseiten.
            port = self.server.server_address[1]
            if self.headers.get("Host") not in ("127.0.0.1:%d" % port, "localhost:%d" % port):
                return self.reply(403, {"error": "Zugriff nur lokal erlaubt."})
            url = urlparse(self.path)
            if self.command == "GET" and url.path in FILES:
                name, ctype = FILES[url.path]
                with open(os.path.join(STATIC, name), "rb") as f:
                    return self.reply(200, f.read(), ctype)
            if self.command == "GET" and url.path == "/api/ping":
                return self.reply(200, {"app": "lernkartei"})
            body = {}
            if self.command in ("POST", "PUT"):
                if not self.headers.get("Content-Type", "").startswith("application/json"):
                    raise ApiError("JSON erwartet.", 415)
                body = json.loads(self.rfile.read(int(self.headers.get("Content-Length") or 0)))
                if not isinstance(body, dict):
                    raise ApiError("JSON-Objekt erwartet.")
            for method, pattern, func in ROUTES:
                m = re.fullmatch(pattern, url.path)
                if m and method == self.command:
                    ident = int(m.group(1)) if m.groups() else None
                    with database() as con:
                        result = func(con, ident, body, parse_qs(url.query))
                    return self.reply(200, {"ok": True} if result is None else result)
            self.reply(404, {"error": "Nicht gefunden."})
        except ApiError as e:
            self.reply(e.status, {"error": str(e)})
        except sqlite3.IntegrityError:
            self.reply(400, {"error": "Diesen Namen gibt es schon."})
        except ValueError:
            self.reply(400, {"error": "Ungültige Anfrage."})
        except ConnectionError:
            pass
        except Exception as e:  # Server soll weiterlaufen
            print("Fehler:", repr(e), file=sys.stderr)
            self.reply(500, {"error": "Interner Fehler: %s" % e})

    do_GET = do_POST = do_PUT = do_DELETE = handle_any


class Server(ThreadingHTTPServer):
    daemon_threads = True
    # Unter Windows wuerde SO_REUSEADDR zwei Server auf demselben Port erlauben.
    allow_reuse_address = os.name != "nt"


def already_running(port):
    try:
        opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
        with opener.open("http://127.0.0.1:%d/api/ping" % port, timeout=1) as r:
            return json.loads(r.read()).get("app") == "lernkartei"
    except Exception:
        return False


def main():
    global DB_PATH
    ap = argparse.ArgumentParser(description="Lernkartei")
    ap.add_argument("--port", type=int, default=8765)
    ap.add_argument("--db", default=DB_PATH, help="Pfad zur Datenbankdatei")
    ap.add_argument("--no-browser", action="store_true", help="Browser nicht oeffnen")
    args = ap.parse_args()
    DB_PATH = os.path.abspath(args.db)

    server = None
    for port in range(args.port, args.port + 10):
        if already_running(port):
            print("Die Lernkartei laeuft bereits: http://127.0.0.1:%d" % port)
            if not args.no_browser:
                webbrowser.open("http://127.0.0.1:%d" % port)
            return
        try:
            server = Server(("127.0.0.1", port), Handler)
            break
        except OSError:
            continue
    if server is None:
        sys.exit("Kein freier Port gefunden.")

    with database() as con:
        con.executescript(SCHEMA)

    url = "http://127.0.0.1:%d" % port
    print("Lernkartei laeuft: " + url)
    print("Zum Beenden dieses Fenster schliessen oder Strg+C druecken.", flush=True)
    if not args.no_browser:
        threading.Timer(0.5, webbrowser.open, (url,)).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nBeendet.")


if __name__ == "__main__":
    main()
