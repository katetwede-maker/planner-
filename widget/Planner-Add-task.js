// Kate's Planner: "Add to planner" for Siri, via the Scriptable app.
// Setup: paste this whole script into a new Scriptable script named "Add to Planner".
// It uses the same sign-in as the By EOD widget (run that once first, or this script asks you to sign in).
// Then make a Shortcut (see the planner chat) so "Hey Siri, add to planner" runs it with what you say.
//
// What you say is filed like this:
//  - Start with a section to choose it: "REAcT: email Jody about the invoice", "Work ...", "Wellness ...",
//    "Athletics ...", "Michael ...", "Today ...". Otherwise the words decide (REAcT, LDCT, MCAT, run...).
//  - A sub-tab whose name you say is used (e.g. "LDCT" → Work › LDCT compliance).
//  - "today"/"tonight" puts it on By EOD; "tomorrow", "on Friday", "by Dec 12" set a due date.
//  - Anything that fits nowhere goes on By EOD for today, so it never gets lost.

const API_KEY = "AIzaSyCGrd24Gd_7cihXCyOKI_FDOEUbP9kWrMs";
const PROJECT_ID = "kate-s-planner";
const KC_TOKEN = "kates-planner.refreshToken";
const KC_UID = "kates-planner.uid";
const NAMES = { inbox: "By EOD", react: "REAcT", work: "Work", wellness: "Wellness", athletics: "Athletics", michael: "Michael" };

// ---------- words that decide the section (used when you don't name one; "word*" also matches longer words) ----------
const KEYWORDS = {
  react: ["react", "tourniquet", "cooley", "jody", "patent", "nda", "investor*", "pitch", "deck", "fundrais*", "safe note", "equity",
    "jeremy", "milad", "surgeon*", "prototype", "manufactur*", "sage", "biotex", "finish line", "finishline", "alentra", "fda", "ems",
    "pic", "rbpc", "board meeting", "cap table", "valuation", "co2", "cartridge"],
  work: ["ldct", "nsclc", "lung", "screening", "sana", "marta", "joanne", "terry", "anita", "aviv", "wazer", "brown", "lit review",
    "literature review", "systematic review", "cancer cluster", "ajco", "manuscript", "irb", "patient navigat*", "abstract", "redcap", "data pull"],
  athletics: ["run", "running", "ran", "long run", "tempo", "race", "marathon", "half marathon", "triathlon", "swim", "bike ride", "workout", "training", "strava"],
  wellness: ["mcat", "anki", "med school", "medical school", "amcas", "application", "doctor", "dentist", "appointment", "therapy", "pharmacy",
    "prescription", "groceries", "laundry", "clean*", "rent", "bank", "frog*", "snail*", "tank", "haircut", "mom", "dad", "abram"],
  michael: ["michael", "date night", "anniversary"]
};
const EXPLICIT = [
  [/^(react|re act|reacts)\b[\s:,-]*/i, "react"], [/^work\b[\s:,-]*/i, "work"], [/^wellness\b[\s:,-]*/i, "wellness"],
  [/^athletics\b[\s:,-]*/i, "athletics"], [/^(michael|for michael)\b[\s:,-]*/i, "michael"], [/^(today|by eod|by end of day)\b[\s:,-]*/i, "inbox"]
];

// ---------- dates ----------
const pad = n => String(n).padStart(2, "0");
const fmt = d => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
const DAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
function parseWhen(text, now) {
  const t0 = fmt(now);
  let m, due = null, eod = null, s = text;
  const cut = re => { s = s.replace(re, " ").replace(/\s{2,}/g, " ").trim(); };
  if ((m = s.match(/\b(today|tonight|this (morning|afternoon|evening))\b/i))) { eod = t0; cut(m[0]); }
  else if ((m = s.match(/\b(by |on |due |for )?tomorrow\b/i))) { const d = new Date(now); d.setDate(d.getDate() + 1); due = fmt(d); cut(m[0]); }
  else if ((m = s.match(/\b(by |on |due |this |next |for )?(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/i))) {
    const want = DAYS.indexOf(m[2].toLowerCase()), d = new Date(now);
    let add = (want - d.getDay() + 7) % 7; if (add === 0) add = 7; if (/next/i.test(m[1] || "") && add < 7) add += 7;
    d.setDate(d.getDate() + add); due = fmt(d); cut(m[0]);
  } else if ((m = s.match(/\b(by |on |due |for )?(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.? (\d{1,2})(st|nd|rd|th)?\b/i))) {
    const mo = MONTHS.indexOf(m[2].toLowerCase().slice(0, 3)), day = Number(m[3]);
    let d = new Date(now.getFullYear(), mo, day); if (fmt(d) < t0) d = new Date(now.getFullYear() + 1, mo, day);
    due = fmt(d); cut(m[0]);
  } else if ((m = s.match(/\b(next week)\b/i))) { const d = new Date(now); d.setDate(d.getDate() + ((8 - d.getDay()) % 7 || 7)); due = fmt(d); cut(m[0]); }
  return { text: s, due, eod };
}

// ---------- sorting ----------
const norm = v => String(v || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
function pickSection(text) {
  for (const [re, sec] of EXPLICIT) if (re.test(text)) return { section: sec, text: text.replace(re, "").trim(), named: true };
  const n = " " + norm(text) + " ";
  let best = null, score = 0;
  Object.keys(KEYWORDS).forEach(sec => {
    const sc = KEYWORDS[sec].filter(k => k.endsWith("*") ? n.includes(" " + k.slice(0, -1)) : n.includes(" " + k + " ")).length;
    if (sc > score) { score = sc; best = sec; }
  });
  return { section: best || "inbox", text, named: false };
}
function pickSubtab(config, section, text) {
  const tabs = ((config && config.subtabs) || {})[section] || [];
  const n = " " + norm(text) + " ";
  let best = null, score = 0;
  tabs.forEach(t => {
    const name = norm(t.name); if (!name) return;
    const words = name.split(" ").filter(w => w.length > 2);
    const sc = n.includes(" " + name + " ") ? 10 : words.filter(w => n.includes(" " + w + " ")).length;
    if (sc > score) { score = sc; best = t; }
  });
  return best;
}
function tidyTitle(s) {
  s = s.replace(/^(remind me to|remind me|i need to|i have to|add|to do|todo)\b[\s:,-]*/i, "").replace(/\s+(to|on) my planner$/i, "").trim();
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
}

// ---------- sign-in & Firestore ----------
async function signIn() {
  const a = new Alert();
  a.title = "Sign in to your planner";
  a.message = "Same email and password as the planner. Only a sign-in token is kept, in your iPhone's Keychain.";
  a.addTextField("Email"); a.addSecureTextField("Password"); a.addAction("Sign in"); a.addCancelAction("Cancel");
  if ((await a.presentAlert()) === -1) return false;
  const r = new Request("https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=" + API_KEY);
  r.method = "POST"; r.headers = { "Content-Type": "application/json" };
  r.body = JSON.stringify({ email: a.textFieldValue(0).trim(), password: a.textFieldValue(1), returnSecureToken: true });
  const res = await r.loadJSON();
  if (!res.refreshToken) return false;
  Keychain.set(KC_TOKEN, res.refreshToken); Keychain.set(KC_UID, res.localId);
  return true;
}
async function idToken() {
  if (!Keychain.contains(KC_TOKEN)) return null;
  const r = new Request("https://securetoken.googleapis.com/v1/token?key=" + API_KEY);
  r.method = "POST"; r.headers = { "Content-Type": "application/x-www-form-urlencoded" };
  r.body = "grant_type=refresh_token&refresh_token=" + encodeURIComponent(Keychain.get(KC_TOKEN));
  const res = await r.loadJSON();
  if (!res.id_token) return null;
  if (res.refresh_token) Keychain.set(KC_TOKEN, res.refresh_token);
  return res.id_token;
}
const docUrl = name => "https://firestore.googleapis.com/v1/projects/" + PROJECT_ID + "/databases/(default)/documents/users/" + Keychain.get(KC_UID) + "/planner/" + name;
async function getDoc(token, name) {
  const r = new Request(docUrl(name)); r.headers = { Authorization: "Bearer " + token };
  const res = await r.loadJSON();
  if (r.response.statusCode === 404) return { data: null, n: 0, updateTime: null };
  if (!res || !res.fields) throw new Error("read failed");
  const f = res.fields;
  return { data: f.data && f.data.stringValue ? JSON.parse(f.data.stringValue) : null, n: f.n ? Number(f.n.integerValue || 0) : 0, updateTime: res.updateTime };
}
// Same rule as the planner: only add this one task, and only if nobody saved in between (else re-read and retry).
async function addToCloud(token, task) {
  for (let attempt = 0; attempt < 6; attempt++) {
    const cur = await getDoc(token, "tasks");
    const body = cur.data && cur.data.items ? cur.data : { items: {} };
    body.items[task.id] = task;
    const n = cur.n + 1;
    let url = docUrl("tasks") + "?updateMask.fieldPaths=data&updateMask.fieldPaths=rev&updateMask.fieldPaths=n&updateMask.fieldPaths=updatedAt";
    url += cur.updateTime ? "&currentDocument.updateTime=" + encodeURIComponent(cur.updateTime) : "&currentDocument.exists=false";
    const r = new Request(url);
    r.method = "PATCH"; r.headers = { Authorization: "Bearer " + token, "Content-Type": "application/json" };
    r.body = JSON.stringify({ fields: {
      data: { stringValue: JSON.stringify(body) }, rev: { stringValue: "siri:" + Date.now() },
      n: { integerValue: String(n) }, updatedAt: { integerValue: String(Date.now()) } } });
    await r.loadJSON();
    const code = r.response.statusCode;
    if (code >= 200 && code < 300) return true;
    if (code !== 400 && code !== 409 && code !== 412) throw new Error("save failed (" + code + ")");
  }
  throw new Error("busy");
}

// ---------- main ----------
function say(text) { Script.setShortcutOutput(text); if (!config.runsWithSiri && !config.runsInWidget) { const a = new Alert(); a.title = "Planner"; a.message = text; a.addAction("OK"); return a.present(); } }

async function main() {
  let input = args.shortcutParameter || (args.plainTexts && args.plainTexts[0]) || "";
  if (typeof input !== "string") input = String(input || "");
  if (!input.trim() && !config.runsWithSiri) {
    const a = new Alert(); a.title = "Add to planner"; a.addTextField("e.g. Work: send Sana the table by Friday"); a.addAction("Add"); a.addCancelAction("Cancel");
    if ((await a.presentAlert()) === -1) return;
    input = a.textFieldValue(0);
  }
  if (!input.trim()) return say("I didn't catch a task.");
  let token = await idToken();
  if (!token) {
    if (config.runsWithSiri) return say("Open Scriptable and run Add to Planner once to sign in.");
    if (!(await signIn())) return say("Couldn't sign in.");
    token = await idToken();
  }
  const now = new Date();
  const pick = pickSection(input.trim());
  const when = parseWhen(pick.text, now);
  const title = tidyTitle(when.text);
  if (!title) return say("I didn't catch a task.");
  let subtab = null;
  if (["react", "work", "wellness"].includes(pick.section)) {
    try { const c = await getDoc(token, "config"); subtab = pickSubtab(c.data, pick.section, title); } catch (e) {}
  }
  const section = pick.section;
  const task = { id: "s" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7), title, done: false, doneAt: null, parent: null,
    section, subtab: subtab ? subtab.id : null, list: null, due: when.due, eod: section === "inbox" ? (when.eod || fmt(now)) : when.eod,
    order: Date.now(), note: null, from: "siri" };
  try { await addToCloud(token, task); }
  catch (e) { return say("Sorry, that didn't save. Check your connection and try again."); }
  const where = NAMES[section] + (subtab ? " › " + subtab.name : "");
  const whenTxt = task.due ? ", due " + new Date(task.due + "T12:00:00").toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" }) : (task.eod && section !== "inbox" ? ", on today's list" : "");
  return say("Added " + title + " to " + where + whenTxt + ".");
}
await main();
Script.complete();
