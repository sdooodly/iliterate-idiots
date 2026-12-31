/**
 * Iliterate idiots: the bit between the website and the Google Sheet.
 * Paste into Extensions > Apps Script, run setup() once, then deploy as a web app.
 * Each member has a private key. It is the only thing that proves who they are.
 */
const SITE = 'https://sdooodly.github.io/iliterate-idiots/';

// Your own tabs. The script only reads these and never changes them.
const PLAN = 'Reading plan 2027'; // Month, Book, Author, Genre
const OPTIONS = 'Book options'; // Month, Genre, Book, Author, Pages, Why it fits

// The tabs setup() adds.
const TABS = {
  Members: ['Name', 'Key (private)', 'Personal link (send only to them)', 'Organizer (type yes)', 'Goodreads profile (optional)'],
  Progress: ['Name', 'Month finished', 'Ticked on', 'Posted to WhatsApp', 'Status', 'Stars'],
  Suggestions: ['Id', 'Month', 'Title', 'Author', 'Suggested by', 'Pages', 'Cover'],
  'Vote dates': ['Month', 'Vote opens', 'Vote closes'],
  Votes: ['Month', 'Name', 'Suggestion id'],
};

const VOTE_DATES = [
  ['March', '2027-02-15', '2027-02-21'],
  ['June', '2027-05-01', '2027-05-07'],
  ['September', '2027-08-01', '2027-08-07'],
  ['December', '2027-11-01', '2027-11-07'],
];

/** Run once. Makes the tabs. Safe to run again: it never touches a tab that exists. */
function setup() {
  const ss = SpreadsheetApp.getActive();
  Object.keys(TABS).forEach(function (name) {
    if (ss.getSheetByName(name)) return;
    const sheet = ss.insertSheet(name);
    sheet.appendRow(TABS[name]);
    sheet.setFrozenRows(1);
    if (name === 'Vote dates') VOTE_DATES.forEach(function (row) { sheet.appendRow(row); });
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
      else if (p.action === 'rate') saveStars(p, name);
      else if (p.action === 'profile') saveProfile(p, name);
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
  const dates = rows('Vote dates');
  return rows(PLAN).filter(function (r) { return text(r[0]); }).map(function (r) {
    const d = dates.filter(function (x) { return same(x[0], r[0]); })[0] || [];
    const picked = !/by vote/i.test(text(r[1]));
    return {
      month: text(r[0]), book: picked ? text(r[1]) : '', author: picked ? text(r[2]) : '', genre: text(r[3]),
      opens: text(d[1]), closes: text(d[2]),
    };
  });
}

// Everything people can vote on: the shortlist in Book options, then members' own suggestions.
function choices() {
  const shortlist = rows(OPTIONS).filter(function (r) { return text(r[0]) && text(r[2]); }).map(function (r) {
    return {
      id: 'option: ' + text(r[0]) + ': ' + text(r[2]), month: text(r[0]), title: text(r[2]), author: text(r[3]),
      pages: text(r[4]), why: text(r[5]), by: '',
    };
  });
  const suggested = rows('Suggestions').filter(function (r) { return text(r[0]); }).map(function (r) {
    return { id: text(r[0]), month: text(r[1]), title: text(r[2]), author: text(r[3]), pages: text(r[5]), why: '', by: text(r[4]), cover: text(r[6]) };
  });
  return shortlist.concat(suggested);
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
    steps: true, // tells the page this script understands 'reading'
    extras: true, // and stars, profiles and covers
    organizer: organizer,
    unposted: !organizer ? [] : progress.filter(function (x) { return text(x[0]) && !text(x[3]) && !isReading(x); }).map(function (x) {
      return { name: text(x[0]), month: text(x[1]) };
    }),
    updates: progress.filter(function (x) { return text(x[0]); }).slice(-8).reverse().map(function (x) {
      return { name: text(x[0]), month: text(x[1]), on: text(x[2]), reading: isReading(x) };
    }),
    books: books(),
    members: rows('Members').filter(function (r) { return text(r[0]); }).map(function (r) {
      const stars = {};
      progress.forEach(function (x) {
        const n = Number(text(x[5]));
        if (same(x[0], r[0]) && !isReading(x) && n >= 1 && n <= 5) stars[text(x[1])] = n;
      });
      return {
        name: text(r[0]),
        stars: stars,
        goodreads: profile(r[4]),
        done: progress.filter(function (x) { return same(x[0], r[0]) && !isReading(x); }).map(function (x) { return text(x[1]); }),
        reading: progress.filter(function (x) { return same(x[0], r[0]) && isReading(x); }).map(function (x) { return text(x[1]); }),
      };
    }),
    suggestions: choices().map(function (c) {
      c.votes = votes.filter(function (v) { return text(v[2]) === c.id; }).length;
      return c;
    }),
  };
}

function poll(month) {
  const b = books().filter(function (x) { return x.month === month; })[0];
  if (!b || !b.opens || !b.closes || b.book || today() > b.closes) throw new Error('That vote is closed.');
  return b;
}

// status is 'reading', 'finished' or '' to clear. A blank Status in the sheet means finished.
function saveProgress(p, name) {
  const b = books().filter(function (x) { return x.month === p.month; })[0];
  if (!b || !b.book) throw new Error("That month's book isn't picked yet.");
  const status = p.status === undefined ? (p.done ? 'finished' : '') : text(p.status);
  if (['reading', 'finished', ''].indexOf(status) < 0) throw new Error('Unknown status.');
  const sheet = tab('Progress');
  const all = rows('Progress');
  const i = all.findIndex(function (r) { return same(r[0], name) && text(r[1]) === b.month; });
  if (!status) {
    if (i >= 0) sheet.deleteRow(i + 2);
    return;
  }
  if (i >= 0 && isReading(all[i]) === (status === 'reading')) return;
  if (i >= 0) sheet.deleteRow(i + 2); // so the newest change is always last
  heading('Progress', 5, 'Status');
  sheet.appendRow(plain([name, b.month, today(), '', status]));
}

function isReading(row) {
  return same(row[4], 'reading');
}

// 1 to 5 stars for a book this member has finished, or 0 to take them back.
function saveStars(p, name) {
  const n = Number(p.stars);
  if ([0, 1, 2, 3, 4, 5].indexOf(n) < 0) throw new Error('Pick 1 to 5 stars.');
  const i = rows('Progress').findIndex(function (r) { return same(r[0], name) && text(r[1]) === text(p.month) && !isReading(r); });
  if (i < 0) throw new Error('Finish the book first, then rate it.');
  heading('Progress', 6, 'Stars');
  tab('Progress').getRange(i + 2, 6, 1, 1).setValues([[n || '']]);
}

// Returns a clean Goodreads profile link, or '' for anything else.
function profile(v) {
  const m = text(v).split(/[?#]/)[0].match(/^(?:https?:\/\/)?(?:www\.|m\.)?goodreads\.com\/(user\/show\/\d+[\w.-]*|[A-Za-z0-9_.-]+)\/?$/i);
  return m ? 'https://www.goodreads.com/' + m[1] : '';
}

function saveProfile(p, name) {
  const link = profile(p.url);
  if (text(p.url) && !link) throw new Error("That doesn't look like a Goodreads profile link.");
  const i = rows('Members').findIndex(function (r) { return same(r[0], name); });
  heading('Members', 5, 'Goodreads profile (optional)');
  tab('Members').getRange(i + 2, 5, 1, 1).setValues([[link]]);
}

// Tabs made by an older version of this script don't have the newer columns yet.
function heading(name, column, label) {
  tab(name).getRange(1, column, 1, 1).setValues([[label]]);
}

function digits(v, max) {
  return /^\d+$/.test(text(v)) && text(v).length <= max ? text(v) : '';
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
  const dupe = choices().some(function (c) { return c.month === b.month && same(c.title, title); });
  if (dupe) throw new Error('That book is already on the list.');
  heading('Suggestions', 6, 'Pages');
  heading('Suggestions', 7, 'Cover');
  tab('Suggestions').appendRow(plain([Utilities.getUuid(), b.month, title, author, by, digits(p.pages, 5), digits(p.cover, 12)]));
}

function saveVote(p, name) {
  const b = poll(p.month);
  if (today() < b.opens) throw new Error("Voting hasn't opened yet.");
  const ok = choices().some(function (c) { return c.id === p.id && c.month === b.month; });
  if (!ok) throw new Error('Pick a book from the list.');
  const row = plain([b.month, name, p.id]);
  const i = rows('Votes').findIndex(function (r) { return text(r[0]) === b.month && same(r[1], name); });
  if (i >= 0) tab('Votes').getRange(i + 2, 1, 1, 3).setValues([row]);
  else tab('Votes').appendRow(row);
}
