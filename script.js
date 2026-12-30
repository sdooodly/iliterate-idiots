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

async function submit(form, payload, done) {
  const msg = form.querySelector(".msg");
  const buttons = form.querySelectorAll("button");
  buttons.forEach((b) => (b.disabled = true));
  msg.className = "msg";
  msg.textContent = "Saving…";
  try {
    await send(payload);
    msg.textContent = "";
    done();
  } catch (err) {
    msg.className = "msg bad";
    msg.textContent = err instanceof TypeError || err instanceof SyntaxError
      ? "Couldn't reach the sheet. Check your connection and try again."
      : err.message;
  } finally {
    buttons.forEach((b) => (b.disabled = false));
  }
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

function nameSelect() {
  const select = el("select", { name: "name", required: true }, el("option", { value: "" }, "Pick your name"));
  state.members.forEach((m) => select.append(el("option", { value: m.name }, m.name)));
  const saved = remember.get("name");
  if (state.members.some((m) => m.name === saved)) select.value = saved;
  return select;
}

function passcodeInput() {
  return el("input", { name: "passcode", required: true, maxLength: 60, autocomplete: "off", value: remember.get("passcode") });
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
  if (!state.members.length) {
    box.replaceChildren(heading, el("p", { className: "empty" }, "Add yourself to the idiots below, then you can suggest and vote."));
    return;
  }

  const options = state.suggestions.filter((s) => s.month === poll.month);
  if (open) options.sort((a, b) => b.votes - a.votes);
  const most = Math.max(1, ...options.map((s) => s.votes));
  const parts = [heading];

  const voteForm = el("form", { className: "panel" });
  const mine = remember.get("vote-" + poll.month);
  options.forEach((s) => {
    const row = el("label", { className: "option" });
    if (open) row.append(el("input", { type: "radio", name: "id", value: s.id, required: true, checked: s.id === mine }));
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
  if (open && options.length) {
    voteForm.append(
      el("div", { className: "pair" }, el("label", {}, "Your name", nameSelect()), el("label", {}, "Club passcode", passcodeInput())),
      el("p", { className: "msg", role: "status" }, note),
      el("button", { type: "submit" }, "Vote"),
      el("p", { className: "hint" }, "One vote each. Voting again changes your vote."));
    voteForm.addEventListener("submit", (e) => {
      e.preventDefault();
      const f = Object.fromEntries(new FormData(voteForm));
      submit(voteForm, { action: "vote", month: poll.month, ...f }, () => {
        remember.set("name", f.name);
        remember.set("vote-" + poll.month, f.id);
        render("Vote saved.");
      });
    });
  }
  parts.push(voteForm);

  const suggest = el("form", { className: "panel" },
    el("h3", {}, "Suggest a book"),
    el("div", { className: "pair" },
      el("label", {}, "Title", el("input", { name: "title", required: true, maxLength: 120 })),
      el("label", {}, "Author", el("input", { name: "author", required: true, maxLength: 80 })),
      el("label", {}, "Your name", nameSelect()),
      el("label", {}, "Club passcode", passcodeInput())),
    el("p", { className: "msg", role: "status" }),
    el("button", { type: "submit" }, "Suggest book"));
  suggest.addEventListener("submit", (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(suggest));
    submit(suggest, { action: "suggest", month: poll.month, ...f }, () => {
      remember.set("name", f.name);
      render();
    });
  });
  parts.push(suggest);
  box.replaceChildren(...parts);
}

function renderMembers() {
  const box = $("member-list");
  $("add-member").hidden = status !== "ready";
  if (status !== "ready" || !state.members.length) {
    const text = {
      off: "Introductions aren't switched on yet.",
      loading: "Loading the idiots…",
      error: "Couldn't load the members. Refresh the page to try again.",
      ready: "Nobody here yet. Someone has to go first.",
    }[status];
    box.replaceChildren(el("p", { className: "empty" }, text));
    return;
  }
  box.replaceChildren(el("ul", { className: "people" }, ...state.members.map((m) => {
    const edit = el("button", { type: "button", className: "plain" }, "Edit");
    edit.setAttribute("aria-label", `Edit ${m.name}'s intro`);
    edit.addEventListener("click", () => openMember(m));
    return el("li", {},
      el("div", { className: "head" }, el("h3", {}, m.name), edit),
      m.connection ? el("p", { className: "hint" }, m.connection) : null,
      m.about ? el("p", {}, m.about) : null,
      m.genre ? el("p", {}, el("b", {}, "Reads: "), m.genre) : null,
      m.book ? el("p", {}, el("b", {}, "All-time favorite: "), m.book) : null);
  })));
}

let editing = false;
function openMember(member) {
  const form = $("member-form");
  form.reset();
  editing = Boolean(member);
  $("member-title").textContent = member ? `Edit ${member.name}'s intro` : "Introduce yourself";
  for (const key of ["name", "connection", "about", "genre", "book"]) form.elements[key].value = member ? member[key] : "";
  form.elements.name.readOnly = editing;
  form.elements.passcode.value = remember.get("passcode");
  form.querySelector(".msg").textContent = "";
  $("member-dialog").showModal();
}

function render(note) {
  renderCurrent();
  renderBooks();
  renderVote(note);
  renderMembers();
}

$("add-member").addEventListener("click", () => openMember(null));
$("member-cancel").addEventListener("click", () => $("member-dialog").close());
$("member-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const f = Object.fromEntries(new FormData(e.target));
  submit(e.target, { action: "member", edit: editing, ...f }, () => {
    remember.set("name", f.name.trim());
    $("member-dialog").close();
    render();
  });
});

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
