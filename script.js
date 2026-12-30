// Shown until the Google Sheet answers, and whenever it can't be reached.
const FALLBACK_BOOKS = [
  ["January", "Sometimes I Lie", "Alice Feeney", "Psychological thriller"],
  ["February", "Recursion", "Blake Crouch", "Science fiction, Thriller"],
  ["March", "", "", "Memoir", "2027-02-15", "2027-02-21"],
  ["April", "Into Thin Air", "Jon Krakauer", "Memoir, Adventure"],
  ["May", "The Ocean Would Paint Me Blue", "Zoulfa Katouh", "Young adult, Magical realism"],
  ["June", "", "", "Horror", "2027-05-01", "2027-05-07"],
  ["July", "Maus (2 parts)", "Art Spiegelman", "Graphic novel, History"],
  ["August", "Anxious People", "Fredrik Backman", "Contemporary fiction, Comedy"],
  ["September", "", "", "Bildungsroman", "2027-08-01", "2027-08-07"],
  ["October", "The Criminal Mind", "Dr Duncan Harding", "Memoir, True crime"],
  ["November", "Red Rising", "Pierce Brown", "Fantasy fiction, Dystopia"],
  ["December", "", "", "Satire", "2027-11-01", "2027-11-07"],
].map(([month, book, author, genre, opens = "", closes = ""]) => ({ month, book, author, genre, opens, closes }));

const YEAR = 2027;
const $ = (id) => document.getElementById(id);
const connected = Boolean(CONFIG.API_URL);
let state = { today: localToday(), me: "", myVotes: {}, books: FALLBACK_BOOKS, members: [], updates: [], suggestions: [] };
let status = connected ? "loading" : "off"; // off | loading | ready | error

// The club keeps Indian time, wherever someone opens the page.
function localToday() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

// Everything people type goes through textContent, never innerHTML.
function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.filter((c) => c !== null && c !== undefined && c !== ""));
  return node;
}

function nice(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-GB", { day: "numeric", month: "long" });
}

const remember = {
  get(key) { try { return localStorage.getItem("ii-" + key) || ""; } catch { return ""; } },
  set(key, value) { try { localStorage.setItem("ii-" + key, value); } catch { /* private mode */ } },
};

// A personal link looks like …/#me=KEY. Keep the key on this device and take it out of the address bar.
let key = remember.get("key");
let badKey = false;
function takeKey() {
  const found = location.hash.match(/^#me=([a-z0-9]+)$/i);
  if (!found) return false;
  key = found[1];
  remember.set("name", "");
  remember.set("key", key);
  history.replaceState(null, "", location.pathname + location.search);
  return true;
}
takeKey();

// Google Sheets takes a few seconds to answer, so members first see what this device saw last time.
function keep() {
  remember.set("state", state.me ? JSON.stringify({ key, state }) : "");
}
function recall() {
  try {
    const saved = JSON.parse(remember.get("state"));
    if (!key || saved.key !== key || !Array.isArray(saved.state.members)) return false;
    state = { ...saved.state, today: localToday() };
    return true;
  } catch { return false; }
}

let changes = 0;
function ask(options = {}) {
  // Give up after 30 seconds, so nobody is left looking at "Saving…" forever.
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), 30000);
  return fetch(CONFIG.API_URL, { ...options, signal: stop.signal })
    .then((r) => r.json())
    .finally(() => clearTimeout(timer));
}
async function send(payload) {
  changes++;
  payload = { ...payload, key };
  // text/plain keeps this a simple request, which Apps Script needs.
  const data = await ask({
    method: "POST",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify(payload),
  });
  if (data.error) throw new Error(data.error);
  state = data;
  status = "ready";
  keep();
}

function announce(text) {
  $("announce").textContent = text;
}

function problem(err) {
  return err instanceof TypeError || err instanceof SyntaxError || err.name === "AbortError"
    ? "Couldn't reach the sheet. Check your connection and try again."
    : err.message;
}

async function submit(form, payload, done) {
  const msg = form.querySelector(".msg");
  const buttons = form.querySelectorAll("button");
  buttons.forEach((b) => (b.disabled = true));
  msg.className = "msg";
  msg.textContent = "Saving…";
  try {
    await send(payload);
    done();
  } catch (err) {
    msg.className = "msg bad";
    msg.textContent = problem(err);
    announce(msg.textContent);
  } finally {
    buttons.forEach((b) => (b.disabled = false));
  }
}

function me() {
  return state.members.find((m) => m.name === state.me) || null;
}

function currentIndex() {
  const [y, m] = state.today.split("-").map(Number);
  if (y < YEAR) return 0;
  if (y > YEAR) return state.books.length - 1;
  return Math.min(m - 1, state.books.length - 1);
}

// Only this month's book sits under the lamp. The arrow dims the light and shows the next one for a moment.
let peeking = false;
let peekTimer = 0;
function renderCurrent() {
  const now = currentIndex();
  const next = state.books[now + 1];
  const b = peeking && next ? next : state.books[now];
  const early = Number(state.today.slice(0, 4)) < YEAR;
  const shown = `${peeking} ${b.month} ${b.book} ${early}`;
  if ($("current").dataset.shown === shown) return;
  $("current").dataset.shown = shown;
  $("current").replaceChildren(
    el("p", {}, b === next ? `Next, in ${b.month}` : early ? `First up, ${b.month}` : `Reading in ${b.month}`),
    el("p", { className: "title" }, b.book || `A ${b.genre.toLowerCase()}`),
    el("p", {}, b.book ? b.author : "Picked by the club's vote")
  );
  $("peek").hidden = !next;
  $("peek").classList.toggle("back", peeking);
  $("peek").setAttribute("aria-label", peeking ? "Back to this month's book" : "Show next month's book");
}
function peek(value) {
  clearTimeout(peekTimer);
  $("current").classList.add("dim");
  scene.dim();
  setTimeout(() => {
    peeking = value;
    renderCurrent();
    $("current").classList.remove("dim");
  }, 380);
  if (value) peekTimer = setTimeout(() => peek(false), 7000);
}
$("peek").addEventListener("click", () => peek(!peeking));

// The name is kept on the device too, so the greeting doesn't wait for the sheet.
function renderHello() {
  if (status === "ready") remember.set("name", state.me);
  const name = key ? remember.get("name") : "";
  $("who").textContent = name;
  $("account").hidden = !name;
  const user = me();
  const count = (m) => state.books.filter((b) => m.done.includes(b.month)).length;
  const people = state.members.length;
  const read = state.members.reduce((sum, m) => sum + count(m), 0);
  const share = people ? read / (people * state.books.length) : 0;
  scene.mood({
    share,
    // Every book anyone finishes moves the moon. It crosses the sky once for every book per person.
    moon: read ? ((read - 1) % people + 1) / people : 0,
    missed: missed(),
    done: share === 1 || (Boolean(user) && count(user) === state.books.length),
  });
}

// The part of the club that hasn't finished the last month's book. January and February are the
// leisure period, so nobody can fall behind before March.
function missed() {
  const [y, m] = state.today.split("-").map(Number);
  if (!state.members.length || y < YEAR || (y === YEAR && m < 3)) return 0;
  const over = state.books.slice(0, y > YEAR ? 12 : m - 1).filter((b) => b.book);
  const last = over[over.length - 1];
  return last ? state.members.filter((p) => !p.done.includes(last.month)).length / state.members.length : 0;
}

function icon(id, className) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  const use = document.createElementNS("http://www.w3.org/2000/svg", "use");
  use.setAttribute("href", "#" + id);
  svg.setAttribute("class", className);
  svg.setAttribute("aria-hidden", "true");
  svg.append(use);
  return svg;
}

// Toggles remember whether they're open, because the page redraws after every save.
const opened = new Set();
function toggle(id, label, ...content) {
  const box = el("details", { className: "toggle", open: opened.has(id) }, el("summary", {}, label), ...content);
  box.addEventListener("toggle", () => (box.open ? opened.add(id) : opened.delete(id)));
  return box;
}

// All twelve books. For members each row is also the checkbox for finishing it.
function renderBooks(note = "", bad = false, month = "") {
  const list = $("book-list");
  const hadFocus = month && list.contains(document.activeElement);
  const user = status === "ready" ? me() : null;
  const now = currentIndex();
  list.replaceChildren(...state.books.map((b, i) => {
    const step = user ? stepOf(user, b.month) : "";
    const on = step === "finished";
    const row = el(user ? "button" : "div", { className: user ? "row tick" : "row" },
      user ? el("span", { className: "box" }) : null,
      el("span", { className: "book" },
        el("strong", {}, b.book || "Readers' choice"),
        b.book ? el("small", {}, b.author, el("span", { className: "genre" }, `, ${b.genre.toLowerCase()}`))
          : el("small", {}, `${b.genre}, by vote`)),
      el("span", { className: "side" },
        el("span", { className: "month" }, b.month),
        step ? el("span", { className: "step" }, step === "reading" ? "Reading" : "Finished") : null));
    if (user) {
      row.type = "button";
      row.disabled = !b.book;
      row.dataset.month = b.month;
      row.firstElementChild.setAttribute("aria-hidden", "true");
      row.setAttribute("aria-pressed", on ? "true" : step ? "mixed" : "false");
      row.addEventListener("click", () => tick(b.month, nextStep(step)));
      if (step === "reading") row.firstElementChild.append(icon("open-book", "open-book"));
      if (on) row.firstElementChild.innerHTML = '<svg viewBox="0 0 44 32"><path pathLength="1" d="M5 17q4 2 7 9Q20 8 40 3" /></svg>';
      if (on && b.month === finished) {
        // The list is redrawn when the save lands, so pick the signature up where it was.
        row.classList.add("signing");
        row.style.setProperty("--since", `${Math.round(signedAt - performance.now())}ms`);
        row.firstElementChild.append(icon("quill", "quill"));
      }
    }
    const li = el("li", { className: b.book ? "" : "choice" }, row);
    if (i === now) li.setAttribute("aria-current", "true");
    if (user && b.month === month && note) {
      li.append(el("div", { className: "after" }, ...[
        el("p", { className: bad ? "msg bad" : "msg" }, note), shareLink(user)].filter(Boolean)));
    }
    return li;
  }));
  if (hadFocus) list.querySelector(`[data-month="${month}"]`)?.focus({ preventScroll: true });
}

function linkNote(what) {
  return badKey
    ? "That personal link doesn't work any more. Ask whoever runs the club for a new one."
    : `Open your personal link to ${what}. It was sent to you privately on WhatsApp.`;
}

// Ticks show straight away and save one after another, so quick taps can't overwrite each other.
let saving = Promise.resolve();
let waiting = 0;
let finished = ""; // the month just ticked, so the page can offer to share it
let signedAt = 0; // when the quill started signing that tick
// One tap: reading. Two: finished. Three: clear. An older script only knows finished.
const stepOf = (m, month) => (m.done.includes(month) ? "finished" : (m.reading || []).includes(month) ? "reading" : "");
const nextStep = (now) => (state.steps ? { "": "reading", reading: "finished", finished: "" }[now] : now ? "" : "finished");
function tick(month, step) {
  const before = stepOf(me(), month);
  finished = step === "finished" ? month : "";
  signedAt = performance.now();
  const payload = { action: "progress", month, status: step, done: step === "finished" };
  const paint = (to) => {
    const m = me();
    if (!m) return;
    m.done = m.done.filter((x) => x !== month);
    m.reading = (m.reading || []).filter((x) => x !== month);
    if (to) (to === "finished" ? m.done : m.reading).push(month);
  };
  paint(step);
  redraw("Saving…", false, month);
  waiting++;
  saving = saving.then(async () => {
    const latest = state;
    try {
      await send(payload);
      if (waiting > 1) state = latest;
      waiting--;
      if (!waiting) redraw(step === "reading" ? "Enjoy! Tap again when you finish." : "Saved.", false, month);
    } catch (err) {
      waiting--;
      paint(before);
      finished = "";
      redraw(problem(err), true, month);
    }
  });
}

// WhatsApp opens with the message written. The person picks the group and presses send.
function shareLink(user) {
  const b = state.books.find((x) => x.month === finished);
  if (!b || !user.done.includes(b.month)) return null;
  const n = state.books.filter((x) => user.done.includes(x.month)).length;
  const message = `I just finished ${b.book} by ${b.author}! That's ${n} of ${state.books.length} for me.\n${location.origin}${location.pathname}`;
  return el("a", {
    className: "share",
    href: "https://wa.me/?text=" + encodeURIComponent(message),
    target: "_blank",
    rel: "noopener noreferrer",
  }, "Tell the WhatsApp group");
}

function redraw(...note) {
  announce(note[0] || "");
  renderHello();
  renderBooks(...note);
  renderProgress();
}

// Everyone in the club, with whoever has read the most first.
function renderProgress() {
  const box = $("progress-body");
  if (status !== "ready") {
    const text = {
      off: "Progress tracking isn't switched on yet.",
      loading: "Loading everyone's progress…",
      error: "Couldn't load everyone's progress. Refresh the page to try again.",
    }[status];
    box.replaceChildren(el("p", { className: "empty" }, text));
    return;
  }
  if (!me()) {
    box.replaceChildren(el("p", { className: "empty" }, linkNote("see everyone's progress and tick off your books")));
    return;
  }
  const count = (m) => state.books.filter((b) => m.done.includes(b.month)).length;
  const letters = el("li", { className: "letters" }, el("span", {}),
    el("span", { className: "dots" }, ...state.books.map((b) => el("i", {}, b.month[0]))), el("span", {}));
  letters.setAttribute("aria-hidden", "true");
  const rows = [...state.members].sort((a, b) => count(b) - count(a) || a.name.localeCompare(b.name)).map((m) => {
    const dots = el("span", { className: "dots" }, ...state.books.map((b) =>
      el("i", {
        className: { finished: "on", reading: "half" }[stepOf(m, b.month)] || "",
        title: `${b.month}: ${b.book || "not picked yet"}`,
      })));
    dots.setAttribute("aria-hidden", "true");
    const mine = m.name === state.me;
    return el("li", { className: mine ? "you" : "" }, el("strong", {}, m.name, mine ? el("span", { className: "unseen" }, " (you)") : null), dots,
      el("span", { className: "count" }, String(count(m)), el("span", { className: "unseen" }, ` of ${state.books.length} books${(m.reading || []).length ? ", reading now" : ""}`)));
  });
  const parts = [el("ul", { className: "board" }, letters, ...rows)];
  if (state.updates.length) {
    parts.push(toggle("updates", "Latest updates",
      el("ul", { className: "updates" }, ...state.updates.map((u) => {
        const b = state.books.find((x) => x.month === u.month);
        return el("li", {}, el("span", {}, el("strong", {}, u.name), ` ${u.reading ? "started" : "finished"} ${b && b.book ? b.book : `the ${u.month} book`}`),
          u.on ? el("span", { className: "hint" }, nice(u.on)) : null);
      }))));
  }
  box.replaceChildren(...parts);
}

// What someone has typed so far, kept so a redraw while they type loses nothing.
let draft = {};
function renderVote(note = "") {
  const box = $("vote-body");
  // The next month still waiting for a book. Months that have already passed are skipped.
  const poll = state.books.find((b, i) => b.opens && b.closes && !b.book && i >= currentIndex());
  $("vote-title").textContent = poll ? `The vote - ${poll.genre}` : "The vote";
  if (!poll) {
    box.replaceChildren(el("p", { className: "lead" }, "No votes coming up. Every book is picked."));
    return;
  }
  const closed = state.today > poll.closes;
  const open = !closed && state.today >= poll.opens;
  const [from, to] = [nice(poll.opens), nice(poll.closes)];
  const dates = from.split(" ")[1] === to.split(" ")[1] ? `${from.split(" ")[0]} to ${to}` : `${from} to ${to}`;
  const heading = el("p", { className: "lead" },
    closed ? `Voting for ${poll.month} has closed. The winner goes on the reading list soon.`
      : open ? `Vote now for the book we'll all read in ${poll.month}! Voting is open from ${dates}.`
      : `Suggest books for ${poll.month} now! Voting is open from ${dates}.`);

  if (status !== "ready") {
    const text = {
      off: "Suggestions and voting aren't switched on yet.",
      loading: "Loading votes…",
      error: "Couldn't load the votes. Refresh the page to try again.",
    }[status];
    box.replaceChildren(heading, el("p", { className: "empty" }, text));
    return;
  }
  const user = me();
  if (!user) {
    box.replaceChildren(heading, el("p", { className: "empty" }, linkNote("suggest books and vote")));
    return;
  }
  const options = state.suggestions.filter((s) => s.month === poll.month);
  if (open || closed) options.sort((a, b) => b.votes - a.votes);
  const most = Math.max(1, ...options.map((s) => s.votes));
  const parts = [heading];

  const voteForm = el("form", { className: "panel" });
  const mine = state.myVotes[poll.month];
  options.forEach((s) => {
    const row = el("label", { className: "option" });
    if (open) row.append(el("input", { type: "radio", name: "id", value: s.id, required: true, checked: s.id === mine }));
    row.append(el("span", { className: "what" }, el("strong", {}, s.title),
      el("span", {}, [s.author, s.pages && `${s.pages} pages`, s.by && `suggested by ${s.by}`].filter(Boolean).join(", ")),
      s.why ? el("span", { className: "why" }, s.why) : null));
    if (open || closed) {
      const bar = el("span", { className: "bar" });
      bar.style.setProperty("--share", s.votes / most);
      const count = el("span", { className: "count" }, `${s.votes} ${s.votes === 1 ? "vote" : "votes"}`);
      if (s.id === mine) {
        row.classList.add("mine");
        count.append(el("span", { className: "unseen" }, ", your vote"), icon("seal", note ? "seal stamp" : "seal"));
      }
      row.append(count, bar);
    }
    voteForm.append(row);
  });
  if (!options.length) voteForm.append(el("p", { className: "empty" }, open || closed ? "Nothing was suggested for this vote." : "No suggestions yet. Be the first."));
  if (open && options.length) {
    voteForm.append(
      el("p", { className: "msg" }, note),
      el("button", { type: "submit" }, "Vote"),
      el("p", { className: "hint" }, `Voting as ${user.name}. One vote each, and voting again changes it.`));
    voteForm.addEventListener("submit", (e) => {
      e.preventDefault();
      const f = Object.fromEntries(new FormData(voteForm));
      submit(voteForm, { action: "vote", month: poll.month, id: f.id }, () => {
        render("Vote saved.");
        announce("Vote saved.");
      });
    });
  }
  parts.push(voteForm);
  if (open || closed) {
    box.replaceChildren(...parts);
    return;
  }
  const typed = (name, max) => el("input", { name, required: true, maxLength: max, value: draft[name] || "" });
  const suggest = el("form", { className: "panel" },
    el("div", { className: "pair" },
      el("label", {}, "Title", typed("title", 120)),
      el("label", {}, "Author", typed("author", 80))),
    el("p", { className: "msg" }),
    el("button", { type: "submit" }, "Suggest book"));
  suggest.addEventListener("input", (e) => { draft[e.target.name] = e.target.value; });
  suggest.addEventListener("submit", (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(suggest));
    submit(suggest, { action: "suggest", month: poll.month, ...f }, () => {
      draft = {};
      render();
      announce("Suggestion saved.");
    });
  });
  parts.push(suggest);
  const field = box.contains(document.activeElement) && document.activeElement.name;
  box.replaceChildren(...parts);
  if (field && suggest.elements[field]) {
    suggest.elements[field].focus({ preventScroll: true });
    suggest.elements[field].setSelectionRange(999, 999);
  }
}

function render(note) {
  renderHello();
  renderCurrent();
  renderBooks();
  renderProgress();
  renderVote(note);
}

$("sign-out").addEventListener("click", () => {
  if (!confirm("Sign out on this device? You'll need your personal link to get back in.")) return;
  key = "";
  finished = "";
  remember.set("key", "");
  remember.set("state", "");
  state = { ...state, me: "", members: [], updates: [], suggestions: [], myVotes: {} };
  load();
  scrollTo(0, 0);
});

if (CONFIG.GOODREADS_URL) {
  $("goodreads").hidden = false;
  $("goodreads").firstElementChild.href = CONFIG.GOODREADS_URL;
}

function load() {
  if (!connected) return render();
  status = recall() ? "ready" : "loading";
  const fromMemory = status === "ready";
  render();
  const before = changes;
  const request = key
    ? ask({
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify({ action: "read", key }),
      })
    : ask();
  return request
    .then((data) => {
      if (data.error) throw new Error(data.error);
      badKey = Boolean(data.badKey);
      // If something was saved while this was loading, that answer is the newer one.
      if (changes !== before && !badKey) return;
      const same = fromMemory && JSON.stringify(data) === JSON.stringify(state);
      state = data;
      status = "ready";
      keep();
      if (!same) render();
    })
    .catch(() => {
      if (fromMemory) return;
      status = "error";
      render();
    });
}

window.addEventListener("hashchange", () => { if (takeKey()) load(); });
load();
