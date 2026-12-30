// Shown until the Google Sheet answers, and whenever it can't be reached.
const FALLBACK_BOOKS = [
  ["January", "Sometimes I Lie", "Alice Feeney", "Psychological thriller"],
  ["February", "Recursion", "Blake Crouch", "Science fiction, Thriller"],
  ["March", "", "", "Memoir", "2027-02-01", "2027-02-07"],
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

function localToday() {
  const d = new Date();
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-");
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
async function send(payload) {
  changes++;
  payload = { ...payload, key };
  // text/plain keeps this a simple request, which Apps Script needs.
  const res = await fetch(CONFIG.API_URL, {
    method: "POST",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (data.error) throw new Error(data.error);
  state = data;
  status = "ready";
  keep();
}

function problem(err) {
  return err instanceof TypeError || err instanceof SyntaxError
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
  if (name || !key || status !== "loading") scene.write(`Hello, ${name || "reader"}`);
  const user = me();
  const count = (m) => state.books.filter((b) => m.done.includes(b.month)).length;
  const total = state.members.length * state.books.length;
  const club = total ? state.members.reduce((sum, m) => sum + count(m), 0) / total : 0;
  scene.mood(club, Boolean(user) && count(user) === state.books.length);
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

// The list starts with this month and the next two.
function renderBooks() {
  const now = currentIndex();
  const all = opened.has("books");
  const from = Math.min(now, state.books.length - 3);
  $("all-books").textContent = all ? "Show fewer" : `All ${state.books.length} books`;
  $("all-books").setAttribute("aria-expanded", String(all));
  $("book-list").replaceChildren(
    ...state.books.map((b, i) => {
      const li = el("li", { className: b.opens ? "choice" : "" },
        el("span", { className: "month" }, b.month),
        el("span", { className: "book" },
          b.book ? el("strong", {}, b.book) : el("em", {}, "Readers' choice, by vote"),
          b.book && b.author ? el("span", {}, b.author) : null),
        el("span", { className: "genre" }, b.genre));
      if (i === now) li.setAttribute("aria-current", "true");
      li.hidden = !all && (i < from || i > from + 2);
      return li;
    })
  );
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
function tick(month, done) {
  finished = done ? month : "";
  signedAt = performance.now();
  const payload = { action: "progress", month, done };
  const paint = (on) => {
    const m = me();
    if (m) m.done = on ? [...new Set([...m.done, month])] : m.done.filter((x) => x !== month);
  };
  paint(done);
  renderProgress("Saving…", false, month);
  waiting++;
  saving = saving.then(async () => {
    const before = state;
    try {
      await send(payload);
      if (waiting > 1) state = before;
      waiting--;
      if (!waiting) renderProgress("Saved.", false, month);
    } catch (err) {
      waiting--;
      paint(!done);
      finished = "";
      renderProgress(problem(err), true, month);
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

// Only organizers get this. It gathers everything ticked since the last post into one message.
function postPanel() {
  const items = state.unposted || [];
  if (!state.organizer) return null;
  if (!items.length) {
    return toggle("post", "WhatsApp update (nothing new)", el("p", {}, "Nothing new since your last post."));
  }
  const line = (u) => {
    const b = state.books.find((x) => x.month === u.month);
    return `${u.name} finished ${b && b.book ? b.book : `the ${u.month} book`}`;
  };
  const message = ["📚 Book club update", ...items.map((u) => "• " + line(u)), "", location.origin + location.pathname].join("\n");
  const open = el("a", {
    className: "share",
    href: "https://wa.me/?text=" + encodeURIComponent(message),
    target: "_blank",
    rel: "noopener noreferrer",
  }, "Open in WhatsApp");
  const form = el("form", { className: "panel" },
    el("p", { className: "hint" }, "Only organizers see this. Post it to the group, then mark it as posted so it doesn't come up again."),
    el("p", { className: "message" }, message),
    el("p", { className: "msg", role: "status" }),
    el("div", { className: "actions" }, open, el("button", { type: "submit", className: "plain" }, "Mark as posted")));
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    submit(form, { action: "posted", items }, () => render());
  });
  return toggle("post", `WhatsApp update (${items.length} new)`, form);
}

function renderProgress(note = "", bad = false, focus = "") {
  renderHello();
  const box = $("progress-body");
  const hadFocus = focus && box.contains(document.activeElement);
  if (status !== "ready") {
    const text = {
      off: "Progress tracking isn't switched on yet.",
      loading: "Loading everyone's progress…",
      error: "Couldn't load everyone's progress. Refresh the page to try again.",
    }[status];
    box.replaceChildren(el("p", { className: "empty" }, text));
    return;
  }

  const user = me();
  if (!user) {
    box.replaceChildren(el("p", { className: "empty" }, linkNote("see everyone's progress and tick off your books")));
    return;
  }
  const parts = [];
  const swap = el("button", { type: "button", className: "plain" }, "Sign out");
  swap.addEventListener("click", () => {
    key = "";
    finished = "";
    remember.set("key", "");
    remember.set("state", "");
    state = { ...state, me: "", members: [], updates: [], suggestions: [], myVotes: {} };
    load();
  });
  const grid = el("div", { className: "ticks" }), rest = el("div", { className: "ticks" });
  const nowAt = currentIndex();
  state.books.forEach((b, i) => {
    const on = user.done.includes(b.month);
    const button = el("button", { type: "button", className: "tick", disabled: !b.book },
      el("span", { className: "box" }),
      el("span", { className: "name" }, el("small", {}, b.month), b.book || "Not picked yet"));
    if (on) button.firstElementChild.innerHTML = '<svg viewBox="0 0 44 32"><path pathLength="1" d="M5 17q4 2 7 9Q20 8 40 3" /></svg>';
    if (on && b.month === finished) {
      // The list is redrawn when the save lands, so pick the signature up where it was.
      button.classList.add("signing");
      button.style.setProperty("--since", `${Math.round(signedAt - performance.now())}ms`);
      button.firstElementChild.append(icon("quill", "quill"));
    }
    button.dataset.month = b.month;
    button.querySelector(".box").setAttribute("aria-hidden", "true");
    button.setAttribute("aria-pressed", String(on));
    button.addEventListener("click", () => tick(b.month, !on));
    (i === nowAt ? grid : rest).append(button);
  });
  parts.push(el("div", { className: "panel" }, ...[
    el("p", {}, "Finished this month's book? Tap it."),
    grid,
    el("p", { className: bad ? "msg bad" : "msg", role: "status" }, note),
    shareLink(user),
    toggle("mine", "The rest of my books", rest, swap)].filter(Boolean)));
  const post = postPanel();
  if (post) parts.push(post);

  // Whoever has read the most comes first.
  const count = (m) => state.books.filter((b) => m.done.includes(b.month)).length;
  const rows = [...state.members].sort((a, b) => count(b) - count(a) || a.name.localeCompare(b.name)).map((m) => {
    const dots = el("span", { className: "dots" }, ...state.books.map((b) =>
      el("i", { className: m.done.includes(b.month) ? "on" : "", title: `${b.month}: ${b.book || "not picked yet"}` }, b.month[0])));
    dots.setAttribute("aria-hidden", "true");
    return el("li", {}, el("strong", {}, m.name), dots, el("span", { className: "count" }, `${count(m)} of ${state.books.length}`));
  });
  parts.push(el("h3", {}, state.members.some(count) ? "Top readers" : "Readers"), el("ul", { className: "board" }, ...rows.slice(0, 3)));
  if (rows.length > 3) parts.push(toggle("everyone", `Everyone else (${rows.length - 3})`, el("ul", { className: "board" }, ...rows.slice(3))));

  if (state.updates.length) {
    parts.push(toggle("updates", "Latest updates",
      el("ul", { className: "updates" }, ...state.updates.map((u) => {
        const b = state.books.find((x) => x.month === u.month);
        return el("li", {}, el("span", {}, el("strong", {}, u.name), ` finished ${b && b.book ? b.book : `the ${u.month} book`}`),
          u.on ? el("span", { className: "hint" }, nice(u.on)) : null);
      }))));
  }
  box.replaceChildren(...parts);
  if (hadFocus) box.querySelector(`[data-month="${focus}"]`)?.focus({ preventScroll: true });
}

function renderVote(note = "") {
  const box = $("vote-body");
  // The next month still waiting for a book. Months that have already passed are skipped.
  const poll = state.books.find((b, i) => b.opens && b.closes && !b.book && i >= currentIndex());
  if (!poll) {
    box.replaceChildren(el("p", { className: "lead" }, "No votes coming up. Every book is picked."));
    return;
  }
  const closed = state.today > poll.closes;
  const open = !closed && state.today >= poll.opens;
  const kind = poll.genre.toLowerCase();
  const heading = el("p", { className: "lead" },
    closed ? `Voting for the ${poll.month} ${kind} has closed. The winner goes on the reading list soon.`
      : open ? `Vote for the ${kind} we'll all read in ${poll.month}, until the end of ${nice(poll.closes)}.`
      : `We'll all read one ${kind} in ${poll.month}. Suggest books now, then vote from ${nice(poll.opens)} to ${nice(poll.closes)}.`);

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
      el("p", { className: "msg", role: "status" }, note),
      el("button", { type: "submit" }, "Vote"),
      el("p", { className: "hint" }, `Voting as ${user.name}. One vote each, and voting again changes it.`));
    voteForm.addEventListener("submit", (e) => {
      e.preventDefault();
      const f = Object.fromEntries(new FormData(voteForm));
      submit(voteForm, { action: "vote", month: poll.month, id: f.id }, () => {
        render("Vote saved.");
      });
    });
  }
  parts.push(voteForm);
  if (open || closed) {
    box.replaceChildren(...parts);
    return;
  }
  const suggest = el("form", { className: "panel" },
    el("div", { className: "pair" },
      el("label", {}, "Title", el("input", { name: "title", required: true, maxLength: 120 })),
      el("label", {}, "Author", el("input", { name: "author", required: true, maxLength: 80 }))),
    el("p", { className: "msg", role: "status" }),
    el("button", { type: "submit" }, "Suggest book"));
  suggest.addEventListener("submit", (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(suggest));
    submit(suggest, { action: "suggest", month: poll.month, ...f }, () => {
      opened.delete("suggest");
      render();
    });
  });
  parts.push(toggle("suggest", "Suggest a book", suggest));
  box.replaceChildren(...parts);
}

function render(note) {
  renderCurrent();
  renderBooks();
  renderProgress();
  renderVote(note);
}

$("all-books").addEventListener("click", () => {
  if (!opened.delete("books")) opened.add("books");
  renderBooks();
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
    ? fetch(CONFIG.API_URL, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify({ action: "read", key }),
      })
    : fetch(CONFIG.API_URL);
  return request
    .then((r) => r.json())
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
