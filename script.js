// Shown until the Google Sheet answers, and whenever it can't be reached.
const FALLBACK_BOOKS = [
  ["January", "Sometimes I Lie", "Alice Feeney", "Psychological thriller"],
  ["February", "Recursion", "Blake Crouch", "Science fiction, Thriller"],
  ["March", "", "", "Memoir", "2027-02-01", "2027-02-20"],
  ["April", "Into Thin Air", "Jon Krakauer", "Memoir, Adventure"],
  ["May", "The Ocean Would Paint Me Blue", "Zoulfa Katouh", "Young adult, Magical realism"],
  ["June", "", "", "Horror", "2027-05-01", "2027-05-20"],
  ["July", "Maus (2 parts)", "Art Spiegelman", "Graphic novel, History"],
  ["August", "Anxious People", "Fredrik Backman", "Contemporary fiction, Comedy"],
  ["September", "", "", "Bildungsroman", "2027-08-01", "2027-08-20"],
  ["October", "The Criminal Mind", "Dr Duncan Harding", "Memoir, True crime"],
  ["November", "Red Rising", "Pierce Brown", "Fantasy fiction, Dystopia"],
  ["December", "", "", "Satire", "2027-11-01", "2027-11-20"],
].map(([month, book, author, genre, opens = "", closes = ""]) => ({ month, book, author, genre, opens, closes }));

const YEAR = 2027;
const $ = (id) => document.getElementById(id);
const connected = Boolean(CONFIG.API_URL);
let state = { today: localToday(), books: FALLBACK_BOOKS, members: [], suggestions: [] };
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

async function send(payload) {
  // text/plain keeps this a simple request, which Apps Script needs.
  const res = await fetch(CONFIG.API_URL, {
    method: "POST",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (data.error) throw new Error(data.error);
  remember.set("passcode", payload.passcode);
  state = data;
  status = "ready";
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

// Who is using this phone. No accounts: a name, plus the passcode everyone shares.
function me() {
  const name = remember.get("name").toLowerCase();
  return (name && remember.get("passcode") && state.members.find((m) => m.name.toLowerCase() === name)) || null;
}

function currentIndex() {
  const [y, m] = state.today.split("-").map(Number);
  if (y < YEAR) return 0;
  if (y > YEAR) return state.books.length - 1;
  return Math.min(m - 1, state.books.length - 1);
}

function renderCurrent() {
  const i = currentIndex();
  const b = state.books[i];
  const next = state.books[i + 1];
  const early = Number(state.today.slice(0, 4)) < YEAR;
  $("current").replaceChildren(
    el("p", { className: "when" }, early ? `First up, ${b.month}` : `Reading in ${b.month}`),
    el("p", { className: "title" }, b.book || "Readers' choice"),
    el("p", {}, b.book ? b.author : b.genre),
    next ? el("p", { className: "next" }, `Then ${next.book || `your pick of ${next.genre.toLowerCase()}`} in ${next.month}`) : null
  );
}

function renderBooks() {
  const now = currentIndex();
  $("book-list").replaceChildren(
    ...state.books.map((b, i) => {
      const li = el("li", { className: b.opens ? "choice" : "" },
        el("span", { className: "month" }, b.month),
        el("span", { className: "book" },
          b.book ? el("strong", {}, b.book) : el("em", {}, "Readers' choice, by vote"),
          b.book && b.author ? el("span", {}, b.author) : null),
        el("span", { className: "genre" }, b.genre));
      if (i === now) li.setAttribute("aria-current", "true");
      return li;
    })
  );
}

function whoForm() {
  const select = el("select", { name: "pick", required: true }, el("option", { value: "" }, "Choose…"));
  state.members.forEach((m) => select.append(el("option", { value: "=" + m.name }, m.name)));
  select.append(el("option", { value: "new" }, "I'm new here"));
  const typed = el("input", { name: "typed", maxLength: 40, autocomplete: "given-name" });
  const newName = el("label", { hidden: true }, "Your first name", typed);
  const sync = () => {
    newName.hidden = select.value !== "new";
    typed.required = !newName.hidden;
  };
  select.addEventListener("change", sync);
  if (!state.members.length) select.value = "new";
  sync();
  const form = el("form", { className: "panel" },
    el("h3", {}, "Who are you?"),
    el("div", { className: "pair" },
      el("label", {}, "Your name", select),
      newName,
      el("label", {}, "Club passcode", el("input", { name: "passcode", required: true, maxLength: 60, autocomplete: "off", value: remember.get("passcode") }))),
    el("p", { className: "msg", role: "status" }),
    el("button", { type: "submit" }, "That's me"),
    el("p", { className: "hint" }, "You only do this once on each device. The passcode is in the WhatsApp group. This page is public, so stick to first names."));
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const isNew = select.value === "new";
    const name = (isNew ? typed.value : select.value.slice(1)).trim();
    submit(form, { action: "join", name, isNew, passcode: form.elements.passcode.value }, () => {
      remember.set("name", name);
      render();
    });
  });
  return form;
}

// Ticks show straight away and save one after another, so quick taps can't overwrite each other.
let saving = Promise.resolve();
let waiting = 0;
function tick(month, done) {
  const user = me();
  const payload = { action: "progress", name: user.name, month, done, passcode: remember.get("passcode") };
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
      renderProgress(problem(err), true, month);
    }
  });
}

function renderProgress(note = "", bad = false, focus = "") {
  const box = $("progress-body");
  const hadFocus = focus && box.contains(document.activeElement);
  const lead = el("p", { className: "lead" }, "Tap a book when you finish it. No deadlines and no judgment.");
  if (status !== "ready") {
    const text = {
      off: "Progress tracking isn't switched on yet.",
      loading: "Loading everyone's progress…",
      error: "Couldn't load everyone's progress. Refresh the page to try again.",
    }[status];
    box.replaceChildren(lead, el("p", { className: "empty" }, text));
    return;
  }

  const user = me();
  const parts = [lead];
  if (user) {
    const swap = el("button", { type: "button", className: "plain" }, `Not ${user.name}?`);
    swap.addEventListener("click", () => { remember.set("name", ""); render(); });
    const grid = el("div", { className: "ticks" });
    state.books.forEach((b) => {
      const on = user.done.includes(b.month);
      const button = el("button", { type: "button", className: "tick", disabled: !b.book },
        el("span", { className: "box" }, on ? "✓" : ""),
        el("span", {}, el("small", {}, b.month), b.book || "Not picked yet"));
      button.dataset.month = b.month;
      button.querySelector(".box").setAttribute("aria-hidden", "true");
      button.setAttribute("aria-pressed", String(on));
      button.addEventListener("click", () => tick(b.month, !on));
      grid.append(button);
    });
    parts.push(el("div", { className: "panel" },
      el("div", { className: "head" }, el("h3", {}, `Your books, ${user.name}`), swap),
      grid,
      el("p", { className: bad ? "msg bad" : "msg", role: "status" }, note)));
  } else {
    parts.push(whoForm());
  }

  if (state.members.length) {
    parts.push(el("ul", { className: "board" }, ...state.members.map((m) => {
      const n = state.books.filter((b) => m.done.includes(b.month)).length;
      const dots = el("span", { className: "dots" }, ...state.books.map((b) =>
        el("i", { className: m.done.includes(b.month) ? "on" : "", title: `${b.month}: ${b.book || "not picked yet"}` }, b.month[0])));
      dots.setAttribute("aria-hidden", "true");
      return el("li", {}, el("strong", {}, m.name), dots, el("span", { className: "count" }, `${n} of ${state.books.length}`));
    })));
  }
  box.replaceChildren(...parts);
  if (hadFocus) box.querySelector(`[data-month="${focus}"]`)?.focus({ preventScroll: true });
}

function renderVote(note = "") {
  const box = $("vote-body");
  const poll = state.books.find((b) => b.opens && b.closes && !b.book && state.today <= b.closes);
  if (!poll) {
    box.replaceChildren(el("p", { className: "lead" }, "No votes coming up. Every book is picked."));
    return;
  }
  const open = state.today >= poll.opens;
  const heading = el("p", { className: "lead" },
    open
      ? `Pick the ${poll.genre.toLowerCase()} for ${poll.month}. Voting closes at the end of ${nice(poll.closes)}.`
      : `Next up is a ${poll.genre.toLowerCase()} for ${poll.month}. Voting runs from ${nice(poll.opens)} to ${nice(poll.closes)}.`);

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
  const options = state.suggestions.filter((s) => s.month === poll.month);
  if (open) options.sort((a, b) => b.votes - a.votes);
  const most = Math.max(1, ...options.map((s) => s.votes));
  const parts = [heading];

  const voteForm = el("form", { className: "panel" });
  const mine = remember.get("vote-" + poll.month);
  options.forEach((s) => {
    const row = el("label", { className: "option" });
    if (open && user) row.append(el("input", { type: "radio", name: "id", value: s.id, required: true, checked: s.id === mine }));
    row.append(el("span", { className: "what" }, el("strong", {}, s.title),
      el("span", {}, [s.author, `suggested by ${s.by}`].filter(Boolean).join(", "))));
    if (open) {
      const bar = el("span", { className: "bar" });
      bar.style.setProperty("--share", s.votes / most);
      row.append(el("span", { className: "count" }, `${s.votes} ${s.votes === 1 ? "vote" : "votes"}`), bar);
    }
    voteForm.append(row);
  });
  if (!options.length) voteForm.append(el("p", { className: "empty" }, "No suggestions yet. Be the first."));
  if (open && user && options.length) {
    voteForm.append(
      el("p", { className: "msg", role: "status" }, note),
      el("button", { type: "submit" }, "Vote"),
      el("p", { className: "hint" }, `Voting as ${user.name}. One vote each, and voting again changes it.`));
    voteForm.addEventListener("submit", (e) => {
      e.preventDefault();
      const f = Object.fromEntries(new FormData(voteForm));
      submit(voteForm, { action: "vote", month: poll.month, id: f.id, name: user.name, passcode: remember.get("passcode") }, () => {
        remember.set("vote-" + poll.month, f.id);
        render("Vote saved.");
      });
    });
  }
  parts.push(voteForm);
  if (!user) {
    parts.push(el("p", {}, el("a", { href: "#progress" }, "Pick your name"), " first, then you can suggest and vote."));
    box.replaceChildren(...parts);
    return;
  }

  const suggest = el("form", { className: "panel" },
    el("h3", {}, "Suggest a book"),
    el("div", { className: "pair" },
      el("label", {}, "Title", el("input", { name: "title", required: true, maxLength: 120 })),
      el("label", {}, "Author", el("input", { name: "author", required: true, maxLength: 80 }))),
    el("p", { className: "msg", role: "status" }),
    el("button", { type: "submit" }, "Suggest book"));
  suggest.addEventListener("submit", (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(suggest));
    submit(suggest, { action: "suggest", month: poll.month, ...f, name: user.name, passcode: remember.get("passcode") }, () => render());
  });
  parts.push(suggest);
  box.replaceChildren(...parts);
}

function render(note) {
  renderCurrent();
  renderBooks();
  renderProgress();
  renderVote(note);
}

if (CONFIG.GOODREADS_URL) {
  $("goodreads").hidden = false;
  $("goodreads").firstElementChild.href = CONFIG.GOODREADS_URL;
}

render();
if (connected) {
  fetch(CONFIG.API_URL)
    .then((r) => r.json())
    .then((data) => {
      if (data.error) throw new Error(data.error);
      state = data;
      status = "ready";
    })
    .catch(() => { status = "error"; })
    .finally(() => render());
}
