var DB_NAME = 'HouseHub Database';
var FOLDER = 'HouseHub Documents';
var SCHEMA = {
  Flats: ['id','name','bld','floor','bed','rent','svc','tenant'],
  Tenants: ['id','name','phone','email','nid','flat','start','end','dep','out','docs','pin'],
  Payments: ['id','tenant','month','amt','m','date'],
  Maintenance: ['id','flat','issue','pr','st'],
  MailLog: ['time','tenant','month','kind','to','status']
};
var KEYMAP = {flats:'Flats', tenants:'Tenants', pays:'Payments', maint:'Maintenance'};

function doGet() {
  return HtmlService.createHtmlOutputFromFile('Index')
    .setTitle('HouseHub')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

// Finds the existing database sheet (saved ID, then by name in Drive) or creates it.
function getSS_() {
  var p = PropertiesService.getScriptProperties(), id = p.getProperty('SS_ID'), ss = null;
  if (id) { try { ss = SpreadsheetApp.openById(id); } catch (e) {} }
  if (!ss) {
    var it = DriveApp.getFilesByName(DB_NAME);
    while (it.hasNext()) {
      var f = it.next();
      if (f.getMimeType() === MimeType.GOOGLE_SHEETS && !f.isTrashed()) { ss = SpreadsheetApp.open(f); break; }
    }
  }
  if (!ss) ss = SpreadsheetApp.create(DB_NAME);
  p.setProperty('SS_ID', ss.getId());
  Object.keys(SCHEMA).forEach(function (n) {
    var sh = ss.getSheetByName(n) || ss.insertSheet(n), cols = SCHEMA[n];
    if (sh.getRange(1, 1, 1, cols.length).getValues()[0].join() !== cols.join()) {
      sh.getRange(1, 1, 1, cols.length).setValues([cols]).setFontWeight('bold');
      sh.setFrozenRows(1);
    }
  });
  var d = ss.getSheetByName('Sheet1');
  if (d && d.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(d);
  return ss;
}

function loadAll(tok) { auth_(tok, 'owner'); return loadAll_(); }
function loadAll_() {
  var ss = getSS_(), out = {}, tz = Session.getScriptTimeZone();
  Object.keys(KEYMAP).forEach(function (k) {
    var name = KEYMAP[k], cols = SCHEMA[name], sh = ss.getSheetByName(name), n = sh.getLastRow() - 1;
    var rows = n > 0 ? sh.getRange(2, 1, n, cols.length).getValues() : [];
    out[k] = rows.filter(function (r) { return r[0] !== ''; }).map(function (r) {
      var o = {};
      cols.forEach(function (c, i) {
        var v = r[i];
        if (v instanceof Date) v = Utilities.formatDate(v, tz, c === 'month' ? 'yyyy-MM' : 'yyyy-MM-dd');
        o[c] = v;
      });
      if (k === 'tenants') {
        try { o.docs = JSON.parse(o.docs || '[]'); } catch (e) { o.docs = []; }
        if (o.flat === '') o.flat = null;
      }
      if (k === 'flats' && o.tenant === '') o.tenant = null;
      return o;
    });
  });
  var ml = ss.getSheetByName('MailLog'), mn = ml.getLastRow() - 1;
  out.mails = mn > 0 ? ml.getRange(2, 1, mn, 6).getDisplayValues().map(function (r) { return {time: r[0], tenant: r[1], month: r[2], kind: r[3], to: r[4], status: r[5]}; }) : [];
  return out;
}

function saveAll(tok, json) {
  auth_(tok, 'owner');
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var S = JSON.parse(json), ss = getSS_();
    Object.keys(KEYMAP).forEach(function (k) {
      var name = KEYMAP[k], cols = SCHEMA[name], sh = ss.getSheetByName(name);
      var pins = {};
      if (name === 'Tenants' && sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, cols.length).getValues().forEach(function (r) { pins[String(r[0])] = r[cols.indexOf('pin')]; });
      var rows = (S[k] || []).map(function (o) {
        if (name === 'Tenants') o.pin = o.newPin ? hash_(o.newPin) : (o.pin || pins[String(o.id)] || '');
        return cols.map(function (c) {
          var v = o[c];
          if (c === 'docs') return JSON.stringify(v || []);
          return v == null ? '' : v;
        });
      });
      if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, cols.length).clearContent();
      if (rows.length) { var rg = sh.getRange(2, 1, rows.length, cols.length); rg.setNumberFormat('@'); rg.setValues(rows); }
    });
    return true;
  } finally { lock.releaseLock(); }
}

// Saves an uploaded tenant document into Drive and returns its link.
function uploadDoc(tok, name, mime, b64) {
  auth_(tok, 'owner');
  var it = DriveApp.getFoldersByName(FOLDER), fd = it.hasNext() ? it.next() : DriveApp.createFolder(FOLDER);
  var f = fd.createFile(Utilities.newBlob(Utilities.base64Decode(b64), mime || 'application/octet-stream', name));
  return f.getUrl();
}

// ---------- Bills, emails and reminders ----------
function esc_(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]; }); }
function money_(n) { return '৳' + String(Math.round(Number(n || 0))).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }

// p = {t: tenant, f: flat, month: 'yyyy-MM', paid: number, kind: 'bill'|'receipt'|'reminder1'|'reminder2'}
function buildBill_(p) {
  var t = p.t, f = p.f || {}, m = p.month, kind = p.kind || 'bill';
  var due = Number(f.rent || 0) + Number(f.svc || 0), paid = Number(p.paid || 0), bal = Math.max(due - paid, 0);
  var titles = {bill: 'Rent Bill', receipt: 'Payment Receipt', reminder1: 'Rent Reminder', reminder2: 'Second Reminder - Rent Overdue'};
  var msg = {
    bill: 'Please find your rent bill below.',
    receipt: bal > 0 ? 'We received your payment. A balance remains.' : 'Thank you! Your rent for this month is fully paid.',
    reminder1: 'This is a friendly reminder that your rent was due on the 5th.',
    reminder2: 'Your rent is still unpaid after the 9th. Please pay as soon as possible.'
  };
  var no = 'HH-' + String(m).replace('-', '') + '-' + String(t.id).slice(-4).toUpperCase();
  var td = 'padding:8px;border-bottom:1px solid #e3e7ee;';
  var row = function (a, b, st) { return '<tr><td style="' + td + '">' + a + '</td><td style="' + td + 'text-align:right;' + (st || '') + '">' + b + '</td></tr>'; };
  var html = '<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;color:#1b2430">' +
    '<h2 style="margin:0;color:#1f7a5c">HouseHub</h2><h3 style="margin:4px 0 12px">' + titles[kind] + '</h3>' +
    '<p>Dear ' + esc_(t.name) + ',<br>' + msg[kind] + '</p>' +
    '<table style="width:100%;border-collapse:collapse;font-size:14px">' +
    row('Bill no.', no) + row('Month', esc_(m)) + row('Flat', esc_(f.name) + (f.bld ? ' - ' + esc_(f.bld) : '')) +
    row('Monthly rent', money_(f.rent)) + row('Service charge', money_(f.svc)) +
    row('<b>Total due</b>', '<b>' + money_(due) + '</b>') + row('Paid', money_(paid)) +
    row('<b>Balance</b>', '<b>' + money_(bal) + '</b>', 'color:' + (bal > 0 ? '#c8453b' : '#1f7a5c')) +
    '</table><p style="font-size:13px;color:#6b7686">Rent is due by the 5th of each month.</p></div>';
  return {subject: titles[kind] + ' - ' + m + ' - Flat ' + (f.name || ''), html: html};
}

function getBill(tok, p) { auth_(tok, 'owner'); return buildBill_(p); }

function log_(tenant, month, kind, to, status) {
  var sh = getSS_().getSheetByName('MailLog'), r = sh.getLastRow() + 1, rg = sh.getRange(r, 1, 1, 6);
  rg.setNumberFormat('@');
  rg.setValues([[Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm'), tenant, month, kind, to, status]]);
}

function emailBill(tok, p) { auth_(tok, 'owner'); return sendBill_(p); }
function sendBill_(p) {
  if (!p.t.email) throw new Error('No email on file for ' + p.t.name);
  var b = buildBill_(p);
  MailApp.sendEmail({to: p.t.email, subject: b.subject, htmlBody: b.html, name: 'HouseHub'});
  log_(p.t.id, p.month, p.kind, p.t.email, 'sent');
  return 'Email sent to ' + p.t.email;
}

// Runs daily (trigger). 5th: first reminder if unpaid. 9th onwards: second reminder if still unpaid.
function checkReminders() {
  var tz = Session.getScriptTimeZone(), now = new Date();
  var day = Number(Utilities.formatDate(now, tz, 'd')), month = Utilities.formatDate(now, tz, 'yyyy-MM'), today = Utilities.formatDate(now, tz, 'yyyy-MM-dd');
  if (day < 5) return;
  var D = loadAll_();
  var sent = D.mails.filter(function (x) { return x.month === month && x.status === 'sent'; });
  D.tenants.forEach(function (t) {
    var f = D.flats.filter(function (x) { return String(x.id) === String(t.flat); })[0];
    if (!f || !t.email || (t.end && String(t.end) < today)) return;
    var due = Number(f.rent || 0) + Number(f.svc || 0);
    var paid = D.pays.filter(function (p) { return String(p.tenant) === String(t.id) && p.month === month; }).reduce(function (a, p) { return a + Number(p.amt); }, 0);
    if (paid >= due) return;
    var has = function (k) { return sent.some(function (x) { return String(x.tenant) === String(t.id) && x.kind === k; }); };
    var kind = day >= 9 ? (has('reminder2') ? null : 'reminder2') : (has('reminder1') ? null : 'reminder1');
    if (!kind) return;
    try { sendBill_({t: t, f: f, month: month, paid: paid, kind: kind}); }
    catch (e) { log_(t.id, month, kind, t.email, 'failed: ' + e.message); }
  });
}

// Creates the daily time-driven trigger (about 8 AM in the script's time zone).
function installTriggers(tok) { auth_(tok, 'owner'); return installTriggers_(); }
function installTriggers_() {
  ScriptApp.getProjectTriggers().forEach(function (tr) { if (tr.getHandlerFunction() === 'checkReminders') ScriptApp.deleteTrigger(tr); });
  ScriptApp.newTrigger('checkReminders').timeBased().everyDays(1).atHour(8).create();
  return 'Auto reminders enabled (daily check around 8 AM)';
}

// ---------- Login, sessions and tenant portal ----------
function hash_(s) {
  var p = PropertiesService.getScriptProperties(), salt = p.getProperty('SALT');
  if (!salt) { salt = Utilities.getUuid(); p.setProperty('SALT', salt); }
  return Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, salt + String(s)));
}
function newSession_(role, id) {
  var tok = Utilities.getUuid() + Utilities.getUuid();
  CacheService.getScriptCache().put('S_' + tok, JSON.stringify({role: role, id: id || ''}), 21600);
  return tok;
}
function auth_(tok, role) {
  var v = tok && CacheService.getScriptCache().get('S_' + tok);
  if (!v) throw new Error('Not signed in');
  var s = JSON.parse(v);
  if (s.role !== role) throw new Error('Not signed in');
  return s;
}
function throttle_(key) {
  var c = CacheService.getScriptCache(), n = Number(c.get(key) || 0);
  if (n >= 5) throw new Error('Too many attempts. Try again in 10 minutes.');
  return function (fail) { c.put(key, String(fail ? n + 1 : 0), 600); };
}
function digits_(s) { return String(s || '').replace(/\D/g, '').slice(-10); }

// Run ONCE from the editor before first login: logs a one-time setup code.
function initOwner() {
  var c = String(Math.floor(100000 + Math.random() * 900000));
  PropertiesService.getScriptProperties().setProperty('SETUP_CODE', hash_(c));
  Logger.log('Setup code: ' + c + '  -> enter it on the login page with your new owner password');
}
// Run from the editor if you forget the owner password, then run initOwner again.
function resetOwner() { PropertiesService.getScriptProperties().deleteProperty('OWNER_HASH'); }

function authStatus() { return {ownerSet: !!PropertiesService.getScriptProperties().getProperty('OWNER_HASH')}; }

function setupOwner(code, pw) {
  var p = PropertiesService.getScriptProperties(), done = throttle_('F_setup');
  if (p.getProperty('OWNER_HASH')) throw new Error('Owner already set up');
  if (!pw || String(pw).length < 6) throw new Error('Password must be at least 6 characters');
  if (!p.getProperty('SETUP_CODE') || hash_(String(code).trim()) !== p.getProperty('SETUP_CODE')) { done(true); throw new Error('Wrong setup code. Run initOwner in the editor and check the log.'); }
  done(false);
  p.setProperty('OWNER_HASH', hash_(pw));
  p.deleteProperty('SETUP_CODE');
  return {token: newSession_('owner')};
}
function loginOwner(pw) {
  var done = throttle_('F_owner'), h = PropertiesService.getScriptProperties().getProperty('OWNER_HASH');
  if (!h || hash_(pw) !== h) { done(true); throw new Error('Wrong password'); }
  done(false);
  return {token: newSession_('owner')};
}
function loginTenant(phone, pin) {
  var ph = digits_(phone);
  if (ph.length < 6) throw new Error('Enter your phone number');
  var done = throttle_('F_t' + ph), D = loadAll_();
  var t = D.tenants.filter(function (x) { return x.flat && digits_(x.phone) === ph; })[0];
  if (!t || !t.pin || hash_(String(pin).trim()) !== t.pin) { done(true); throw new Error('Wrong phone number or PIN'); }
  done(false);
  return {token: newSession_('tenant', t.id)};
}
function logout(tok) { if (tok) CacheService.getScriptCache().remove('S_' + tok); }

function tenantCtx_(tok) {
  var s = auth_(tok, 'tenant'), D = loadAll_();
  var t = D.tenants.filter(function (x) { return String(x.id) === String(s.id); })[0];
  if (!t) throw new Error('Not signed in');
  var f = D.flats.filter(function (x) { return String(x.id) === String(t.flat); })[0] || {};
  return {t: t, f: f, D: D};
}
function paidFor_(D, t, month) {
  return D.pays.filter(function (p) { return String(p.tenant) === String(t.id) && p.month === month; }).reduce(function (a, p) { return a + Number(p.amt); }, 0);
}
function tenantData(tok) {
  var c = tenantCtx_(tok), t = c.t, f = c.f, D = c.D, tz = Session.getScriptTimeZone(), now = new Date();
  var due = Number(f.rent || 0) + Number(f.svc || 0), months = [], total = 0, out = 0;
  if (t.start) {
    var y = Number(String(t.start).slice(0, 4)), mo = Number(String(t.start).slice(5, 7));
    var cy = Number(Utilities.formatDate(now, tz, 'yyyy')), cm = Number(Utilities.formatDate(now, tz, 'M')), g = 0;
    while ((y < cy || (y === cy && mo <= cm)) && g++ < 60) {
      var key = y + '-' + (mo < 10 ? '0' : '') + mo, paid = paidFor_(D, t, key), bal = Math.max(due - paid, 0);
      months.push({month: key, due: due, paid: paid, bal: bal});
      out += bal;
      mo++; if (mo > 12) { mo = 1; y++; }
    }
  }
  var pays = D.pays.filter(function (p) { return String(p.tenant) === String(t.id); }).map(function (p) {
    total += Number(p.amt);
    return {date: p.date || '', month: p.month, amt: Number(p.amt), m: p.m};
  }).reverse();
  return {
    tenant: {name: t.name, phone: t.phone, start: t.start, end: t.end, dep: t.dep},
    flat: {name: f.name, bld: f.bld, floor: f.floor, bed: f.bed, rent: f.rent, svc: f.svc},
    due: due, totalPaid: total, outstanding: out, months: months.reverse(), pays: pays
  };
}
function getMyBill(tok, month) {
  var c = tenantCtx_(tok);
  return buildBill_({t: c.t, f: c.f, month: month, paid: paidFor_(c.D, c.t, month), kind: 'bill'});
}