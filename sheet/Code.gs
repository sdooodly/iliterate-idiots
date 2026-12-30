/**
 * Iliterate idiots: the bit between the website and the Google Sheet.
 * Paste into Extensions > Apps Script, run setup() once, then deploy as a web app.
 */
const TABS = {
  Books: ['Month', 'Book', 'Author', 'Genre', 'Vote opens', 'Vote closes'],
  Members: ['Name'],
  Progress: ['Name', 'Month finished'],
  Suggestions: ['Id', 'Month', 'Title', 'Author', 'Suggested by'],
  Votes: ['Month', 'Name', 'Suggestion id'],
  Settings: ['Setting', 'Value'],
};

const BOOKS = [
  ['January', 'Sometimes I Lie', 'Alice Feeney', 'Psychological thriller', '', ''],
  ['February', 'Recursion', 'Blake Crouch', 'Science fiction, Thriller', '', ''],
  ['March', '', '', 'Memoir', '2027-02-01', '2027-02-20'],
  ['April', 'Into Thin Air', 'Jon Krakauer', 'Memoir, Adventure', '', ''],
  ['May', 'The Ocean Would Paint Me Blue', 'Zoulfa Katouh', 'Young adult, Magical realism', '', ''],
  ['June', '', '', 'Horror', '2027-05-01', '2027-05-20'],
  ['July', 'Maus (2 parts)', 'Art Spiegelman', 'Graphic novel, History', '', ''],
  ['August', 'Anxious People', 'Fredrik Backman', 'Contemporary fiction, Comedy', '', ''],
  ['September', '', '', 'Bildungsroman', '2027-08-01', '2027-08-20'],
  ['October', 'The Criminal Mind', 'Dr Duncan Harding', 'Memoir, True crime', '', ''],
  ['November', 'Red Rising', 'Pierce Brown', 'Fantasy fiction, Dystopia', '', ''],
  ['December', '', '', 'Satire', '2027-11-01', '2027-11-20'],
];

/** Run once. Makes the tabs. Safe to run again: it never touches a tab that exists. */
function setup() {
  const ss = SpreadsheetApp.getActive();
  Object.keys(TABS).forEach(function (name) {
    if (ss.getSheetByName(name)) return;
    const sheet = ss.insertSheet(name);
    sheet.appendRow(TABS[name]);
    sheet.setFrozenRows(1);
    if (name === 'Books') BOOKS.forEach(function (row) { sheet.appendRow(row); });
    if (name === 'Settings') sheet.appendRow(['Passcode', 'streetlight-' + (1000 + Math.floor(Math.random() * 9000))]);
  });
}

function doGet() {
  return json(attempt(readState));
}

function doPost(e) {
  return json(attempt(function () {
    const p = JSON.parse(e.postData.contents);
    const lock = LockService.getScriptLock();
    lock.waitLock(15000);
    try {
      checkPasscode(p.passcode);
      if (p.action === 'join') join(p);
      else if (p.action === 'progress') saveProgress(p);
      else if (p.action === 'suggest') saveSuggestion(p);
      else if (p.action === 'vote') saveVote(p);
      else throw new Error('Unknown action.');
      SpreadsheetApp.flush();
      return readState();
    } finally {
      lock.releaseLock();
    }
  }));
}

function attempt(fn) {
  try { return fn(); } catch (err) { return { error: err.message }; }
}

function json(data) {
  return ContentService.createTextOutput(JSON.stringify(data)).setMimeType(ContentService.MimeType.JSON);
}

function tab(name) {
  const sheet = SpreadsheetApp.getActive().getSheetByName(name);
  if (!sheet) throw new Error('The ' + name + ' tab is missing. Run setup() in Apps Script.');
  return sheet;
}

function rows(name) {
  return tab(name).getDataRange().getValues().slice(1);
}

function timezone() {
  return SpreadsheetApp.getActive().getSpreadsheetTimeZone();
}

function today() {
  return Utilities.formatDate(new Date(), timezone(), 'yyyy-MM-dd');
}

function text(v) {
  if (Object.prototype.toString.call(v) === '[object Date]') return Utilities.formatDate(v, timezone(), 'yyyy-MM-dd');
  return String(v === null || v === undefined ? '' : v).trim();
}

function same(a, b) {
  return text(a).toLowerCase() === text(b).toLowerCase();
}

function clean(v, max) {
  return text(v).slice(0, max);
}

// The leading apostrophe makes Sheets store plain text, so nothing typed can run as a formula.
function plain(row) {
  return row.map(function (v) { return v === '' ? '' : "'" + v; });
}

function checkPasscode(given) {
  const row = rows('Settings').filter(function (r) { return same(r[0], 'Passcode'); })[0];
  const real = row ? text(row[1]) : '';
  if (!real) throw new Error('No passcode is set in the Settings tab.');
  if (!same(given, real)) throw new Error("That passcode isn't right. Check the WhatsApp group.");
}

function books() {
  return rows('Books').filter(function (r) { return text(r[0]); }).map(function (r) {
    return { month: text(r[0]), book: text(r[1]), author: text(r[2]), genre: text(r[3]), opens: text(r[4]), closes: text(r[5]) };
  });
}

function readState() {
  const votes = rows('Votes');
  const progress = rows('Progress');
  return {
    today: today(),
    books: books(),
    members: rows('Members').filter(function (r) { return text(r[0]); }).map(function (r) {
      return {
        name: text(r[0]),
        done: progress.filter(function (x) { return same(x[0], r[0]); }).map(function (x) { return text(x[1]); }),
      };
    }),
    suggestions: rows('Suggestions').filter(function (r) { return text(r[0]); }).map(function (r) {
      return {
        id: text(r[0]), month: text(r[1]), title: text(r[2]), author: text(r[3]), by: text(r[4]),
        votes: votes.filter(function (v) { return same(v[2], r[0]); }).length,
      };
    }),
  };
}

function memberName(given) {
  const row = rows('Members').filter(function (r) { return text(r[0]) && same(r[0], given); })[0];
  if (!row) throw new Error('Pick your name under Progress first.');
  return text(row[0]);
}

function poll(month) {
  const b = books().filter(function (x) { return x.month === month; })[0];
  if (!b || !b.opens || !b.closes || b.book || today() > b.closes) throw new Error('That vote is closed.');
  return b;
}

function join(p) {
  const name = clean(p.name, 40);
  if (!name) throw new Error('Add your first name.');
  const exists = rows('Members').some(function (r) { return same(r[0], name); });
  if (p.isNew && exists) throw new Error("There's already a " + name + '. Pick it from the list if that is you, or add an initial.');
  if (!p.isNew) return memberName(name);
  tab('Members').appendRow(plain([name]));
}

function saveProgress(p) {
  const name = memberName(p.name);
  const b = books().filter(function (x) { return x.month === p.month; })[0];
  if (!b || !b.book) throw new Error("That month's book isn't picked yet.");
  const i = rows('Progress').findIndex(function (r) { return same(r[0], name) && text(r[1]) === b.month; });
  if (p.done && i < 0) tab('Progress').appendRow(plain([name, b.month]));
  if (!p.done && i >= 0) tab('Progress').deleteRow(i + 2);
}

function saveSuggestion(p) {
  const b = poll(p.month);
  const by = memberName(p.name);
  const title = clean(p.title, 120);
  const author = clean(p.author, 80);
  if (!title || !author) throw new Error('Add a title and an author.');
  const dupe = rows('Suggestions').some(function (r) { return text(r[1]) === b.month && same(r[2], title); });
  if (dupe) throw new Error('That book is already on the list.');
  tab('Suggestions').appendRow(plain([Utilities.getUuid(), b.month, title, author, by]));
}

function saveVote(p) {
  const b = poll(p.month);
  if (today() < b.opens) throw new Error("Voting hasn't opened yet.");
  const name = memberName(p.name);
  const ok = rows('Suggestions').some(function (r) { return text(r[0]) && text(r[0]) === p.id && text(r[1]) === b.month; });
  if (!ok) throw new Error('Pick a book from the list.');
  const row = plain([b.month, name, p.id]);
  const i = rows('Votes').findIndex(function (r) { return text(r[0]) === b.month && same(r[1], name); });
  if (i >= 0) tab('Votes').getRange(i + 2, 1, 1, 3).setValues([row]);
  else tab('Votes').appendRow(row);
}
