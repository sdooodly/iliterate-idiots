/**
 * Iliterate idiots: the bit between the website and the Google Sheet.
 * Paste into Extensions > Apps Script, run setup() once, then deploy as a web app.
 * Each member has a private key. It is the only thing that proves who they are.
 */
const SITE = 'https://sdooodly.github.io/iliterate-idiots/';

const TABS = {
  Books: ['Month', 'Book', 'Author', 'Genre', 'Vote opens', 'Vote closes'],
  Members: ['Name', 'Key (private)', 'Personal link (send only to them)', 'Organizer (type yes)'],
  Progress: ['Name', 'Month finished', 'Ticked on', 'Posted to WhatsApp'],
  Suggestions: ['Id', 'Month', 'Title', 'Author', 'Suggested by'],
  Votes: ['Month', 'Name', 'Suggestion id'],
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
  });
}

/** Adds a Book club menu to the sheet. */
function onOpen() {
  SpreadsheetApp.getUi().createMenu('Book club').addItem('Make personal links', 'makeLinks').addToUi();
}

/** Gives every name in the Members tab a key and a link. Existing keys stay the same. */
function makeLinks() {
  const seen = {};
  rows('Members').forEach(function (r) {
    const name = text(r[0]).toLowerCase();
    if (name && seen[name]) throw new Error('Two members are called ' + text(r[0]) + '. Add an initial to one of them.');
    seen[name] = true;
  });
  rows('Members').forEach(function (r, i) {
    if (!text(r[0])) return;
    const key = text(r[1]) || Utilities.getUuid().replace(/-/g, '');
    tab('Members').getRange(i + 2, 2, 1, 2).setValues([["'" + key, SITE + '#me=' + key]]);
  });
}

// Without a key, a visitor gets the reading list and nothing about the members.
function doGet() {
  return json(attempt(function () { return readState(''); }));
}

function doPost(e) {
  return json(attempt(function () {
    const p = JSON.parse(e.postData.contents);
    if (p.action === 'read') {
      const known = findMember(p.key);
      const state = readState(known);
      state.badKey = !known;
      return state;
    }
    const lock = LockService.getScriptLock();
    lock.waitLock(15000);
    try {
      const name = findMember(p.key);
      if (!name) throw new Error("Your link doesn't work any more. Ask whoever runs the club for a new one.");
      if (p.action === 'progress') saveProgress(p, name);
      else if (p.action === 'posted') markPosted(p, name);
      else if (p.action === 'suggest') saveSuggestion(p, name);
      else if (p.action === 'vote') saveVote(p, name);
      else throw new Error('Unknown action.');
      SpreadsheetApp.flush();
      return readState(name);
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

// Returns the member's name, or '' if the key isn't theirs. Short keys never match.
function findMember(key) {
  const given = text(key);
  if (given.length < 32) return '';
  const row = rows('Members').filter(function (r) { return text(r[0]) && text(r[1]) === given; })[0];
  return row ? text(row[0]) : '';
}

function isOrganizer(name) {
  return rows('Members').some(function (r) { return same(r[0], name) && same(r[3], 'yes'); });
}

function books() {
  return rows('Books').filter(function (r) { return text(r[0]); }).map(function (r) {
    return { month: text(r[0]), book: text(r[1]), author: text(r[2]), genre: text(r[3]), opens: text(r[4]), closes: text(r[5]) };
  });
}

function readState(name) {
  if (!name) return { today: today(), me: '', myVotes: {}, books: books(), members: [], updates: [], suggestions: [] };
  const votes = rows('Votes');
  const progress = rows('Progress');
  const organizer = isOrganizer(name);
  const myVotes = {};
  votes.forEach(function (v) { if (same(v[1], name)) myVotes[text(v[0])] = text(v[2]); });
  return {
    today: today(),
    me: name,
    myVotes: myVotes,
    organizer: organizer,
    unposted: !organizer ? [] : progress.filter(function (x) { return text(x[0]) && !text(x[3]); }).map(function (x) {
      return { name: text(x[0]), month: text(x[1]) };
    }),
    updates: progress.filter(function (x) { return text(x[0]); }).slice(-8).reverse().map(function (x) {
      return { name: text(x[0]), month: text(x[1]), on: text(x[2]) };
    }),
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

function poll(month) {
  const b = books().filter(function (x) { return x.month === month; })[0];
  if (!b || !b.opens || !b.closes || b.book || today() > b.closes) throw new Error('That vote is closed.');
  return b;
}

function saveProgress(p, name) {
  const b = books().filter(function (x) { return x.month === p.month; })[0];
  if (!b || !b.book) throw new Error("That month's book isn't picked yet.");
  const i = rows('Progress').findIndex(function (r) { return same(r[0], name) && text(r[1]) === b.month; });
  if (p.done && i < 0) tab('Progress').appendRow(plain([name, b.month, today()]));
  if (!p.done && i >= 0) tab('Progress').deleteRow(i + 2);
}

// Marks only the updates the organizer was shown, so a tick made meanwhile waits for the next post.
function markPosted(p, name) {
  if (!isOrganizer(name)) throw new Error('Only an organizer can do that.');
  const shown = Array.isArray(p.items) ? p.items : [];
  rows('Progress').forEach(function (r, i) {
    const hit = shown.some(function (s) { return same(s.name, r[0]) && same(s.month, r[1]); });
    if (hit && !text(r[3])) tab('Progress').getRange(i + 2, 4, 1, 1).setValues([["'" + today()]]);
  });
}

function saveSuggestion(p, by) {
  const b = poll(p.month);
  const title = clean(p.title, 120);
  const author = clean(p.author, 80);
  if (!title || !author) throw new Error('Add a title and an author.');
  const dupe = rows('Suggestions').some(function (r) { return text(r[1]) === b.month && same(r[2], title); });
  if (dupe) throw new Error('That book is already on the list.');
  tab('Suggestions').appendRow(plain([Utilities.getUuid(), b.month, title, author, by]));
}

function saveVote(p, name) {
  const b = poll(p.month);
  if (today() < b.opens) throw new Error("Voting hasn't opened yet.");
  const ok = rows('Suggestions').some(function (r) { return text(r[0]) && text(r[0]) === p.id && text(r[1]) === b.month; });
  if (!ok) throw new Error('Pick a book from the list.');
  const row = plain([b.month, name, p.id]);
  const i = rows('Votes').findIndex(function (r) { return text(r[0]) === b.month && same(r[1], name); });
  if (i >= 0) tab('Votes').getRange(i + 2, 1, 1, 3).setValues([row]);
  else tab('Votes').appendRow(row);
}
