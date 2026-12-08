"use strict";
const $ = s => document.querySelector(s);
const side = $("#side"), main = $("#main"), dlg = $("#dlg");
let data = { subjects: [], settings: {} };
let sel = {};            // {} = alles, {subject: id} oder {topic: id}
let cards = [], query = "";
let study = null;

// Baut ein Element. Text wird nie als HTML interpretiert.
function el(tag, props, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === "class") n.className = v;
    else if (k in n && !k.startsWith("aria")) n[k] = v;
    else n.setAttribute(k, v);
  }
  n.append(...kids.flat().filter(k => k !== null && k !== undefined && k !== false));
  return n;
}
const btn = (label, onclick, cls, props) => el("button", { type: "button", class: cls, onclick, ...props }, label);
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

async function api(method, path, body) {
  let res;
  try {
    res = await fetch("/api/" + path, {
      method,
      headers: body ? { "Content-Type": "application/json" } : {},
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch { throw new Error("Keine Verbindung. Läuft die Lernkartei noch? Bitte neu starten."); }
  const out = await res.json();
  if (!res.ok) throw new Error(out.error || "Unbekannter Fehler");
  return out;
}
let toastTimer;
function toast(msg) {
  const t = $("#toast");
  t.textContent = msg; t.classList.add("on");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove("on"), 4000);
}
// Fuehrt eine Aktion aus und zeigt Fehler an.
const run = fn => async () => { try { await fn(); } catch (e) { toast(e.message); } };

// ---------- Daten ----------
const allTopics = () => data.subjects.flatMap(s => s.topics.map(t => ({ ...t, subject: s })));
const sum = (topics, key) => topics.reduce((a, t) => a + t[key], 0);
const curTopic = () => sel.topic && allTopics().find(t => t.id === sel.topic);
const curSubject = () => sel.subject && data.subjects.find(s => s.id === sel.subject);
const selQuery = () => sel.topic ? "?topic=" + sel.topic : sel.subject ? "?subject=" + sel.subject : "";

async function refresh() {
  data = await api("GET", "state");
  if ((sel.topic && !curTopic()) || (sel.subject && !curSubject())) sel = {};
  cards = await api("GET", "cards" + selQuery());
  renderSide();
  if (!study) renderMain();
}
const select = s => run(async () => { sel = s; query = ""; stopStudy(); await refresh(); main.scrollTop = 0; });

// ---------- Seitenleiste ----------
function renderSide() {
  const item = (cls, label, due, target, on) =>
    el("button", { type: "button", class: "item " + cls, onclick: select(target), "aria-current": on && "true" },
      el("span", {}, label), due ? el("span", { class: "num", title: plural(due, "Karte", "Karten") + " fällig" }, String(due)) : null);
  side.replaceChildren(
    el("div", { class: "brand" }, "Lernkartei"),
    el("nav", { "aria-label": "Fächer" },
      item("", "Alle Fächer", sum(allTopics(), "due"), {}, !sel.topic && !sel.subject),
      data.subjects.map(s => [
        item("subject", s.name, sum(s.topics, "due"), { subject: s.id }, sel.subject === s.id),
        s.topics.map(t => item("topic", t.name, t.due, { topic: t.id }, sel.topic === t.id)),
      ]).flat(2)),
    el("div", { class: "foot" }, btn("Neues Fach", newSubject), btn("Einstellungen", settingsDialog)));
}

// ---------- Uebersicht ----------
function renderMain() {
  const t = curTopic(), s = curSubject();
  const title = t ? t.name : s ? s.name : "Alle Fächer";
  const due = cards.filter(c => c.is_due).length;
  const wrap = el("div", { class: "wrap" });
  main.replaceChildren(wrap);

  wrap.append(el("div", { class: "row between" },
    el("div", {}, t && el("p", { class: "soft" }, t.subject.name), el("h1", {}, title)),
    (t || s) && el("div", { class: "row" },
      s && btn("Neues Thema", () => newTopic(s)),
      btn("Umbenennen", () => rename(t ? "topics" : "subjects", t || s), "link"),
      btn("Löschen", () => removeGroup(t ? "topics" : "subjects", t || s), "link danger"))));

  if (!data.subjects.length) {
    wrap.append(el("div", { class: "empty" }, el("h2", {}, "Noch keine Karten"),
      el("p", {}, "Lege zuerst ein Unterrichtsfach an, danach Themengebiete und Karten."),
      btn("Neues Fach", newSubject, "primary")));
    return;
  }
  if (s && !s.topics.length) {
    wrap.append(el("div", { class: "empty" }, el("p", {}, "Dieses Fach hat noch keine Themengebiete."),
      btn("Neues Thema", () => newTopic(s), "primary")));
    return;
  }
  if (!allTopics().length) {
    wrap.append(el("div", { class: "empty" }, el("p", {}, "Wähle links ein Fach und lege dort ein Themengebiet an.")));
    return;
  }
  if (!cards.length) {
    wrap.append(el("div", { class: "empty" }, el("p", {}, "Hier sind noch keine Karten."),
      el("div", { class: "row" }, btn("Neue Karte", () => cardDialog(), "primary"), btn("Mehrere importieren", importDialog))));
    return;
  }

  const next = cards.map(c => c.due).sort()[0];
  wrap.append(
    el("div", { class: "row" },
      btn(due ? `Lernen (${due} fällig)` : "Nichts fällig", () => startStudy("due"), "primary", { disabled: !due }),
      btn("Frei üben", () => startStudy("free"), "", { title: "Alle Karten üben, ohne die Stufen zu verändern" }),
      !due && el("span", { class: "soft" }, "Nächste Karte fällig am " + fmt(next))),
    el("div", { class: "box" }, data.settings.intervals.map((d, i) =>
      el("div", { class: "stage" }, el("span", {}, "Stufe " + (i + 1)),
        el("b", { class: "num" }, String(cards.filter(c => c.stage === i + 1).length)),
        el("span", {}, d === 0 ? "sofort" : "nach " + (d === 1 ? "1 Tag" : d + " Tagen"))))));

  const list = el("ul", { class: "list" });
  const fill = () => {
    const q = query.toLowerCase();
    const hits = cards.filter(c => (c.question + "\n" + c.answer).toLowerCase().includes(q));
    list.replaceChildren(...(hits.length ? hits.map(cardRow) : [el("li", {}, "Keine Karte gefunden.")]));
  };
  const search = el("input", { type: "search", placeholder: "Karten durchsuchen", "aria-label": "Karten durchsuchen", value: query, oninput: e => { query = e.target.value; fill(); } });
  fill();
  wrap.append(el("div", { class: "row between" }, el("h2", {}, plural(cards.length, "Karte", "Karten")),
    el("div", { class: "row" }, btn("Neue Karte", () => cardDialog()), btn("Mehrere importieren", importDialog))), search, list);
}
const fmt = iso => iso.split("-").reverse().join(".");
function cardRow(c) {
  return el("li", {},
    el("div", {}, el("div", { class: "t" }, c.question), !sel.topic && el("small", {}, c.subject + " / " + c.topic)),
    el("div", { class: "t" }, c.answer),
    el("div", {}, "Stufe " + c.stage, el("small", {}, c.is_due ? "jetzt fällig" : "ab " + fmt(c.due)),
      el("small", { class: "num" }, `${c.right_count} richtig, ${c.wrong_count} falsch`)),
    el("div", {}, btn("Bearbeiten", () => cardDialog(c), "link"),
      btn("Löschen", run(async () => {
        if (!confirm("Diese Karte löschen?")) return;
        await api("DELETE", "cards/" + c.id); await refresh();
      }), "link danger")));
}

// ---------- Dialoge ----------
// onOk(form) darf "offen" zurueckgeben, damit der Dialog offen bleibt.
function dialog(title, content, onOk, okLabel = "Speichern") {
  const err = el("p", { class: "err", role: "alert" });
  let busy = false;
  const form = el("form", {
    onsubmit: async e => {
      e.preventDefault();
      if (busy) return;
      busy = true; err.textContent = "";
      try {
        const r = await onOk(form);
        if (r !== "offen") dlg.close();
        await refresh();
      } catch (x) { err.textContent = x.message; }
      busy = false;
    },
  }, el("h2", {}, title), ...content, err,
    el("div", { class: "row end" }, btn("Schließen", () => dlg.close()), el("button", { class: "primary", type: "submit" }, okLabel)));
  dlg.replaceChildren(form);
  dlg.showModal();
  (form.querySelector("[data-focus]") || form.querySelector("input,textarea,select")).focus();
}
const nameField = (value, ph) => [el("label", {}, "Name", el("input", { name: "name", value: value || "", required: true, placeholder: ph || "" }))];

const newSubject = () => dialog("Neues Fach", nameField("", "z. B. Biologie"), async f => {
  const r = await api("POST", "subjects", { name: f.elements.name.value });
  stopStudy(); sel = { subject: r.id };
}, "Fach anlegen");
const newTopic = s => dialog("Neues Thema in " + s.name, nameField("", "z. B. Zellen"), async f => {
  const r = await api("POST", "topics", { name: f.elements.name.value, subject_id: s.id });
  sel = { topic: r.id };
}, "Thema anlegen");
const rename = (kind, o) => dialog("Umbenennen", nameField(o.name), f => api("PUT", kind + "/" + o.id, { name: f.elements.name.value }).then(() => {}));
const removeGroup = (kind, o) => run(async () => {
  const n = plural(cards.length, "Karte", "Karten");
  if (!confirm(`„${o.name}“ mit ${n} endgültig löschen?`)) return;
  await api("DELETE", kind + "/" + o.id);
  sel = kind === "topics" ? { subject: o.subject_id } : {};
  await refresh();
})();

function topicField(current) {
  const s = el("select", { name: "topic", required: true }, data.subjects.filter(x => x.topics.length).map(x =>
    el("optgroup", { label: x.name }, x.topics.map(t => el("option", { value: String(t.id) }, t.name)))));
  const first = curSubject() && curSubject().topics[0];
  const want = current || sel.topic || (first && first.id);
  if (want) s.value = String(want);
  return el("label", {}, "Themengebiet", s);
}
function cardDialog(c) {
  const q = el("textarea", { name: "q", required: true, "data-focus": "1", value: c ? c.question : "" });
  const a = el("textarea", { name: "a", required: true, value: c ? c.answer : "" });
  for (const x of [q, a]) x.onkeydown = e => { if (e.key === "Enter" && e.ctrlKey) x.form.requestSubmit(); };
  dialog(c ? "Karte bearbeiten" : "Neue Karte",
    [topicField(c && c.topic_id), el("label", {}, "Frage", q), el("label", {}, "Antwort", a), el("small", { class: "soft" }, "Strg + Enter speichert.")],
    async f => {
      const body = { topic_id: Number(f.elements.topic.value), question: q.value, answer: a.value };
      if (c) { await api("PUT", "cards/" + c.id, body); return; }
      await api("POST", "cards", body);
      q.value = a.value = ""; q.focus(); toast("Karte gespeichert");
      return "offen";
    });
}
function importDialog() {
  dialog("Mehrere Karten importieren", [topicField(),
    el("label", {}, "Karten", el("small", {}, "Eine Karte pro Zeile: Frage;Antwort. Aus Excel oder LibreOffice kannst du zwei Spalten direkt einfügen."),
      el("textarea", { name: "text", rows: 10, required: true, "data-focus": "1", placeholder: "Hauptstadt von Frankreich?;Paris" }))],
    async f => {
      const r = await api("POST", "import", { topic_id: Number(f.elements.topic.value), text: f.elements.text.value });
      toast(plural(r.added, "Karte", "Karten") + " importiert" + (r.skipped.length ? `, übersprungene Zeilen: ${r.skipped.join(", ")}` : ""));
    }, "Importieren");
}
function settingsDialog() {
  const st = data.settings;
  const wrong = el("select", { name: "wrong" }, el("option", { value: "first" }, "zurück auf Stufe 1"), el("option", { value: "back" }, "eine Stufe zurück"));
  wrong.value = st.on_wrong;
  dialog("Einstellungen", [
    el("label", {}, "Richtige Antworten bis zur nächsten Stufe", el("small", {}, "So oft hintereinander musst du eine Karte wissen, bevor sie seltener kommt."),
      el("input", { type: "number", name: "needed", min: "1", max: "20", required: true, value: String(st.needed) })),
    el("label", {}, "Bei falscher Antwort", wrong),
    el("div", {}, el("b", {}, "Pause in Tagen"), el("div", { class: "six" }, st.intervals.slice(1).map((d, i) =>
      el("label", {}, "Stufe " + (i + 2), el("input", { type: "number", name: "iv", min: "1", max: "3650", required: true, value: String(d) }))))),
  ], async f => {
    const iv = [...f.querySelectorAll("[name=iv]")].map(x => Number(x.value));
    await api("PUT", "settings", { needed: Number(f.elements.needed.value), on_wrong: wrong.value, intervals: [0, ...iv] });
  });
}

// ---------- Lernen ----------
function startStudy(mode) {
  const queue = cards.filter(c => mode === "free" || c.is_due);
  for (let i = queue.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [queue[i], queue[j]] = [queue[j], queue[i]];
  }
  study = { mode, queue, total: queue.length, right: 0, wrong: 0, turned: false, busy: false };
  document.body.classList.add("studying");
  renderStudy();
}
function stopStudy() { study = null; document.body.classList.remove("studying"); }
const endStudy = run(async () => { stopStudy(); await refresh(); });

function renderStudy() {
  const s = study, c = s.queue[0];
  s.turned = false;
  if (!c) {
    main.replaceChildren(el("div", { class: "wrap" }, el("h1", {}, "Geschafft!"),
      el("p", {}, `${s.right}-mal gewusst, ${s.wrong}-mal nicht gewusst.`),
      el("div", {}, btn("Zur Übersicht", endStudy, "primary"))));
    main.querySelector("button").focus();
    return;
  }
  const face = (cls, label, txt) => el("div", { class: "face " + cls },
    el("header", {}, el("span", {}, label), el("span", {}, `${c.subject} / ${c.topic}`)),
    el("div", { class: "body" }, el("div", { class: txt.length > 160 ? "long" : "" }, txt)));
  const front = face("front", "Frage", c.question), back = face("back", "Antwort", c.answer);
  const flip = el("div", { class: "flip", "aria-live": "polite" }, el("div", { class: "inner" }, front, back));
  const actions = el("div", { class: "actions" });
  s.show = () => {
    flip.classList.toggle("turned", s.turned);
    front.inert = s.turned; back.inert = !s.turned;
    actions.replaceChildren(...(s.turned
      ? [btn("Nicht gewusst", () => answer(false), "no"), btn("Gewusst", () => answer(true), "yes"), btn("Frage nochmal ansehen", turn, "link wide")]
      : [btn("Karte umdrehen", turn, "primary wide")]));
  };
  s.show();
  main.replaceChildren(el("div", { class: "study" },
    el("div", { class: "row between" },
      el("span", { class: "num" }, `${s.total - s.queue.length} von ${s.total} geschafft`, s.mode === "free" ? " (frei üben)" : `, Stufe ${c.stage}`),
      btn("Beenden", endStudy, "link")),
    el("progress", { max: s.total, value: s.total - s.queue.length, "aria-label": "Fortschritt" }),
    flip, actions,
    el("p", { class: "soft hint" }, "Tastatur: Leertaste umdrehen, 1 nicht gewusst, 2 gewusst")));
}
function turn() { study.turned = !study.turned; study.show(); }
async function answer(known) {
  const s = study;
  if (!s || s.busy || !s.turned) return;
  s.busy = true;
  try {
    const c = await api("POST", `cards/${s.queue[0].id}/answer`, { known, mode: s.mode });
    if (study !== s) return;
    s.queue.shift();
    known ? s.right++ : s.wrong++;
    // Noch nicht sicher genug: kommt in dieser Runde wieder dran.
    if (s.mode === "free" ? !known : c.is_due) s.queue.push(c);
    renderStudy();
  } catch (e) { toast(e.message); }
  s.busy = false;
}
document.addEventListener("keydown", e => {
  if (!study || !study.queue.length || dlg.open || e.repeat || e.ctrlKey || e.altKey || e.metaKey) return;
  if (e.key === " ") { e.preventDefault(); turn(); }
  else if (e.key === "1") answer(false);
  else if (e.key === "2") answer(true);
});
// Leertaste soll nicht zusaetzlich einen fokussierten Knopf ausloesen.
document.addEventListener("keyup", e => { if (e.key === " " && study && study.queue.length && !dlg.open) e.preventDefault(); });

run(refresh)();
