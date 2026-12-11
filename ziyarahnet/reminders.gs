/**
 * Team Workspace: email reminders (Google Apps Script)
 *
 * SETUP
 * 1. script.google.com > New project > paste this file.
 * 2. Project Settings > Time zone: set to Asia/Dhaka (so 9 am means 9 am for you).
 * 3. Project Settings > Script properties > add:
 *      SUPABASE_URL  = https://YOUR-PROJECT.supabase.co
 *      SERVICE_KEY   = your service_role key (Supabase > Project Settings > API)
 *      APP_URL       = link to your hosted workspace (optional)
 *    The service_role key bypasses row-level security. Keep it only here,
 *    never in the web page or in a shared document.
 * 4. Run testToMe() once and approve the permissions. It emails only you.
 * 5. Run installTriggers() once to start the automatic reminders.
 *
 * Students need an email saved on their profile (the admin panel asks for it).
 * Gmail limits: about 100 recipients per day on a free account, 1,500 on
 * Google Workspace. A team of 10 is far below either limit.
 */

const ROLE_NAME = { cs: 'Computer science', mk: 'Marketing', ba: 'Business analysis' };

// ---------- Supabase helpers ----------
function cfg_() {
  const p = PropertiesService.getScriptProperties();
  const c = { url: p.getProperty('SUPABASE_URL'), key: p.getProperty('SERVICE_KEY'), app: p.getProperty('APP_URL') || '' };
  if (!c.url || !c.key) throw new Error('Add SUPABASE_URL and SERVICE_KEY under Project Settings > Script properties.');
  return c;
}

function rest_(path) {
  const c = cfg_();
  const res = UrlFetchApp.fetch(c.url + '/rest/v1/' + path, {
    headers: { apikey: c.key, Authorization: 'Bearer ' + c.key },
    muteHttpExceptions: true
  });
  if (res.getResponseCode() >= 300) throw new Error('Supabase error ' + res.getResponseCode() + ': ' + res.getContentText());
  return JSON.parse(res.getContentText());
}

function kv_(key) {
  const rows = rest_('kv?select=value&key=eq.' + encodeURIComponent(key));
  return rows.length ? rows[0].value : null;
}

function people_() {
  return rest_('profiles?select=student_id,name,role,contact_email&order=student_id')
    .filter(function (p) { return p.contact_email; });
}

function dueNote_(t, today) {
  if (!t.due) return '';
  return t.due < today ? ' [OVERDUE, was due ' + t.due + ']' : ' [due ' + t.due + ']';
}

// ---------- Build one student's reminder ----------
function buildReminder_(p, ctx) {
  const lines = [];
  const mine = ctx.tasks.filter(function (t) { return t.r === p.role && !t.d && (!t.who || t.who === p.student_id); })
    .sort(function (a, b) { return (a.due || '9') < (b.due || '9') ? -1 : 1; });
  const late = mine.filter(function (t) { return t.due && t.due < ctx.today; }).length;
  if (mine.length) {
    lines.push('Your open tasks (' + ROLE_NAME[p.role] + '):');
    mine.forEach(function (t) { lines.push('  - ' + t.t + dueNote_(t, ctx.today)); });
    lines.push('');
  }
  if (p.role === 'cs') {
    const rank = { Urgent: 0, High: 1, Normal: 2, Low: 3 };
    const open = ctx.reqs.filter(function (q) { return q.s !== 'Done' && (!q.asg || q.asg === p.student_id); })
      .sort(function (a, b) { return (rank[a.p || 'Normal'] - rank[b.p || 'Normal']) || ((a.due || '9') < (b.due || '9') ? -1 : 1); });
    if (open.length) {
      lines.push('Open requests for you or unassigned (' + open.length + '):');
      open.slice(0, 10).forEach(function (q) {
        const late = q.due && q.due < ctx.today ? ' [OVERDUE]' : '';
        lines.push('  - ' + q.t + ' [' + (q.p || 'Normal') + ', ' + q.s + (q.due ? ', needed by ' + q.due : '') + ']' + late + ' from ' + q.u);
      });
      lines.push('');
    }
  }
  if (p.role === 'mk') {
    const soon = (ctx.mk.cal || []).filter(function (c) { return c.date >= ctx.today && c.date <= ctx.week; })
      .sort(function (a, b) { return a.date < b.date ? -1 : 1; });
    if (soon.length) {
      lines.push('Coming up on the content calendar (next 7 days):');
      soon.forEach(function (c) { lines.push('  - ' + c.date + ': ' + c.title + ' (' + c.type + ', ' + c.channel + ')'); });
      lines.push('');
    }
  }
  if (!lines.length) return null; // nothing to remind: skip this person
  const head = 'Hi ' + p.name + ',\n\nProject progress: ' + ctx.done + ' of ' + ctx.tasks.length + ' tasks done (' + ctx.pct + '%).\n\n';
  const foot = ctx.app ? 'Open the workspace: ' + ctx.app + '\n' : '';
  return { subject: late ? 'Team workspace: ' + late + ' overdue task' + (late > 1 ? 's' : '') : 'Team workspace reminder: ' + ctx.pct + '% done', body: head + lines.join('\n') + '\n' + foot };
}

function context_() {
  const tasks = kv_('tasks') || [];
  const done = tasks.filter(function (t) { return t.d; }).length;
  const tz = Session.getScriptTimeZone();
  const now = new Date();
  return {
    tasks: tasks, done: done,
    pct: tasks.length ? Math.round(100 * done / tasks.length) : 0,
    reqs: kv_('reqs') || [], mk: kv_('mk') || {},
    today: Utilities.formatDate(now, tz, 'yyyy-MM-dd'),
    week: Utilities.formatDate(new Date(now.getTime() + 7 * 86400000), tz, 'yyyy-MM-dd'),
    app: cfg_().app
  };
}

// ---------- Entry points ----------
/** Sends each student their own reminder. Skips students with nothing to do. */
function sendReminders() {
  const ctx = context_();
  let sent = 0, skipped = 0;
  people_().forEach(function (p) {
    const m = buildReminder_(p, ctx);
    if (!m) { skipped++; return; }
    MailApp.sendEmail({ to: p.contact_email, subject: m.subject, body: m.body, name: 'Team Workspace' });
    sent++;
  });
  Logger.log('Reminders sent: ' + sent + ', skipped (nothing to do): ' + skipped);
}

/** Emails everyone a custom message. Edit SUBJECT and BODY, then run it by hand. */
function sendAnnouncement() {
  const SUBJECT = 'Team meeting this Thursday';
  const BODY = 'We meet Thursday at 5 pm to review the strategy board.\nPlease update your tasks before then.\n';
  const list = people_();
  list.forEach(function (p) {
    MailApp.sendEmail({ to: p.contact_email, subject: SUBJECT, body: 'Hi ' + p.name + ',\n\n' + BODY, name: 'Team Workspace' });
  });
  Logger.log('Announcement sent to ' + list.length + ' students.');
}

/** Safe test: builds the reminders and emails only you (the script owner). */
function testToMe() {
  const me = Session.getEffectiveUser().getEmail();
  const ctx = context_();
  const list = people_();
  const first = list.length ? list[0] : { name: 'Test', role: 'cs' };
  const m = buildReminder_(first, ctx) || { subject: 'Team workspace test', body: 'Connected. No open items right now.' };
  MailApp.sendEmail({ to: me, subject: '[TEST] ' + m.subject, body: m.body, name: 'Team Workspace' });
  Logger.log('Test email sent to ' + me + '. Students with an email on file: ' + list.length);
}

/** Run once: reminders at 9 am, weekly report Monday 8 am, freshness check daily, request emails every 30 min, Drive backup at 2 am. */
function installTriggers() {
  const mine = ['sendReminders', 'weeklyReport', 'freshnessCheck', 'requestStatusEmails', 'backupToDrive'];
  ScriptApp.getProjectTriggers().forEach(function (t) { if (mine.indexOf(t.getHandlerFunction()) >= 0) ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('sendReminders').timeBased().everyDays(1).atHour(9).create();
  ScriptApp.newTrigger('sendReminders').timeBased().onWeekDay(ScriptApp.WeekDay.SUNDAY).atHour(18).create();
  ScriptApp.newTrigger('weeklyReport').timeBased().onWeekDay(ScriptApp.WeekDay.MONDAY).atHour(8).create();
  ScriptApp.newTrigger('freshnessCheck').timeBased().everyDays(1).atHour(8).create();
  ScriptApp.newTrigger('requestStatusEmails').timeBased().everyMinutes(30).create();
  ScriptApp.newTrigger('backupToDrive').timeBased().everyDays(1).atHour(2).create();
  Logger.log('Triggers installed.');
}

// ---------- Storage helpers (datasets live in Supabase Storage) ----------
function storageUrl_(path) { return cfg_().url + '/storage/v1/object/team-data/' + path; }

function uploadBlob_(prefix, obj) {
  const c = cfg_();
  const path = prefix + '/' + new Date().getTime() + '-' + Math.random().toString(36).slice(2, 8) + '.json.gz';
  const gz = Utilities.gzip(Utilities.newBlob(JSON.stringify({ h: obj.h, r: obj.r }), 'application/json', 'data.json'));
  const res = UrlFetchApp.fetch(storageUrl_(path), {
    method: 'post', contentType: 'application/gzip', payload: gz.getBytes(),
    headers: { apikey: c.key, Authorization: 'Bearer ' + c.key, 'x-upsert': 'true' }, muteHttpExceptions: true
  });
  if (res.getResponseCode() >= 300) throw new Error('Storage upload failed ' + res.getResponseCode() + ': ' + res.getContentText());
  return path;
}

function downloadBlob_(path) {
  const c = cfg_();
  const res = UrlFetchApp.fetch(storageUrl_(path), { headers: { apikey: c.key, Authorization: 'Bearer ' + c.key }, muteHttpExceptions: true });
  if (res.getResponseCode() >= 300) throw new Error('Storage download failed ' + res.getResponseCode() + ' for ' + path);
  const bytes = res.getBlob().getBytes();
  const gz = bytes.length > 1 && (bytes[0] & 255) === 0x1f && (bytes[1] & 255) === 0x8b;
  const text = gz ? Utilities.ungzip(Utilities.newBlob(bytes, 'application/x-gzip', 'x.gz')).getDataAsString() : res.getContentText();
  return JSON.parse(text);
}

function deleteBlob_(path) {
  const c = cfg_();
  UrlFetchApp.fetch(storageUrl_(path), { method: 'delete', headers: { apikey: c.key, Authorization: 'Bearer ' + c.key }, muteHttpExceptions: true });
}

function writeKV_(key, value) {
  const c = cfg_();
  const res = UrlFetchApp.fetch(c.url + '/rest/v1/kv?on_conflict=key', {
    method: 'post', contentType: 'application/json',
    headers: { apikey: c.key, Authorization: 'Bearer ' + c.key, Prefer: 'resolution=merge-duplicates,return=minimal' },
    payload: JSON.stringify([{ key: key, value: value, updated_at: new Date().toISOString() }]), muteHttpExceptions: true
  });
  if (res.getResponseCode() >= 300) throw new Error('Supabase write failed ' + res.getResponseCode() + ': ' + res.getContentText());
}

function csPeople_() {
  return rest_('profiles?select=name,contact_email&role=eq.cs').filter(function (p) { return p.contact_email; });
}

function mailAll_(list, subject, body) {
  list.forEach(function (p) { MailApp.sendEmail({ to: p.contact_email, subject: subject, body: 'Hi ' + p.name + ',\n\n' + body, name: 'Team Workspace' }); });
}

// ---------- Google Sheets import ----------
/**
 * Pulls a Google Sheet into the workspace Datasets tab (CS workbench).
 * Edit the three constants, run importSheetToWorkspace() once to test, then
 * run installImportTrigger() to repeat it automatically.
 * The first row must hold the column names. Up to 100,000 rows are kept.
 * Returns { changed: true/false } (false when the sheet is identical to the last import).
 */
function importSheetToWorkspace() {
  const SHEET_ID = 'PASTE-THE-GOOGLE-SHEET-ID';   // the long id in the sheet URL
  const SHEET_TAB = 'Sheet1';
  const DATASET_NAME = 'Company sales (Google Sheet)';

  const sheet = SpreadsheetApp.openById(SHEET_ID).getSheetByName(SHEET_TAB);
  if (!sheet) throw new Error('Tab not found: ' + SHEET_TAB);
  const tz = Session.getScriptTimeZone();
  const vals = sheet.getDataRange().getValues().map(function (row) {
    return row.map(function (v) {
      if (v instanceof Date) return Utilities.formatDate(v, tz, 'yyyy-MM-dd');
      return v === null || v === undefined ? '' : String(v);
    });
  });
  if (vals.length < 2) throw new Error('The sheet needs a header row and at least one data row.');
  const h = vals[0].map(function (x, i) { return String(x).trim() || 'column ' + (i + 1); });
  const r = vals.slice(1, 100001).filter(function (row) { return row.some(function (c) { return String(c).trim() !== ''; }); });

  const digest = Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, JSON.stringify([h, r])));
  const props = PropertiesService.getScriptProperties();
  if (props.getProperty('sheetHash') === digest) { Logger.log('The sheet has not changed since the last import.'); return { changed: false }; }

  const ref = uploadBlob_('sets', { h: h, r: r });
  const sets = kv_('sets') || [];
  const entry = { name: DATASET_NAME, h: h, n: r.length, src: 'Google Sheets', w: new Date().toISOString(), ref: ref };
  const i = sets.findIndex(function (s) { return s.name === DATASET_NAME; });
  if (i >= 0) { if (sets[i].ref) deleteBlob_(sets[i].ref); sets[i] = entry; } else sets.push(entry);
  while (sets.length > 6) sets.shift();
  writeKV_('sets', sets);
  props.setProperty('sheetHash', digest);
  Logger.log('Imported ' + r.length + ' rows into "' + DATASET_NAME + '".');
  return { changed: true };
}

/** Imports the sheet, then runs the automatic pipeline (pipeline.gs) if the data changed. */
function importAndRunPipeline() {
  const res = importSheetToWorkspace();
  if (res.changed && typeof runAutoPipeline === 'function') runAutoPipeline();
}

/** Run once: checks the sheet every 6 hours. */
function installImportTrigger() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'importAndRunPipeline') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('importAndRunPipeline').timeBased().everyHours(6).create();
  Logger.log('Import trigger installed.');
}

// ---------- Freshness alert ----------
/** Emails the CS team when the published data is older than STALE_DAYS (at most once every 3 days). */
function freshnessCheck() {
  const STALE_DAYS = 7;
  const d = kv_('data') || {};
  const props = PropertiesService.getScriptProperties();
  const last = Number(props.getProperty('freshAlertAt') || 0);
  if (new Date().getTime() - last < 3 * 86400000) return;
  let msg = null;
  if (!d.ready || !d.pubAt) msg = 'No dataset is published for the analysts right now.';
  else {
    const age = Math.floor((new Date().getTime() - new Date(d.pubAt).getTime()) / 86400000);
    if (age >= STALE_DAYS) msg = 'The published data is ' + age + ' days old (published ' + d.pubAt.slice(0, 10) + '). Analysts may be working on stale numbers.';
  }
  if (!msg) return;
  mailAll_(csPeople_(), 'Workspace data needs a refresh', msg + '\n\nUpload or import the latest file, clean it, and publish it from the CS workbench.' + (cfg_().app ? '\n' + cfg_().app : ''));
  props.setProperty('freshAlertAt', String(new Date().getTime()));
}

// ---------- Weekly KPI report ----------
function tileValue_(t, D) {
  const i = D.h.indexOf(t.col);
  if (i < 0) return null;
  const all = D.r.map(function (r) { return r[i]; });
  if (t.a === 'distinct') { const s = {}; all.forEach(function (v) { if (String(v).trim() !== '') s[v] = 1; }); return Object.keys(s).length; }
  if (t.a === 'count') return all.length;
  const v = all.map(function (x) { const n = Number(String(x).replace(/[$,%\s]/g, '')); return String(x).trim() === '' || isNaN(n) ? null : n; })
    .filter(function (x) { return x !== null; });
  if (!v.length) return null;
  if (t.a === 'sum') return v.reduce(function (a, b) { return a + b; }, 0);
  if (t.a === 'avg') return v.reduce(function (a, b) { return a + b; }, 0) / v.length;
  return t.a === 'min' ? Math.min.apply(null, v) : Math.max.apply(null, v);
}

/** Emails everyone a weekly summary: KPI tiles, progress, overdue tasks, open requests. */
function weeklyReport() {
  const d = kv_('data') || {}, tiles = kv_('tiles') || [], tasks = kv_('tasks') || [], reqs = kv_('reqs') || [];
  const today = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd');
  const lines = ['WEEKLY SUMMARY', ''];
  if (d.ready && d.pub && d.pub.ref && tiles.length) {
    const D = downloadBlob_(d.pub.ref);
    lines.push('Key numbers (data published ' + String(d.pubAt || '').slice(0, 10) + '):');
    tiles.forEach(function (t) { const v = tileValue_(t, D); lines.push('  - ' + t.l + ': ' + (v === null ? 'n/a' : Math.round(v * 100) / 100)); });
    lines.push('');
  } else lines.push('No KPI tiles are published yet.\n');
  const done = tasks.filter(function (t) { return t.d; }).length;
  lines.push('Project progress: ' + done + ' of ' + tasks.length + ' tasks done (' + (tasks.length ? Math.round(100 * done / tasks.length) : 0) + '%).');
  const late = tasks.filter(function (t) { return !t.d && t.due && t.due < today; });
  if (late.length) { lines.push('', 'Overdue tasks (' + late.length + '):'); late.slice(0, 15).forEach(function (t) { lines.push('  - ' + t.t + ' (due ' + t.due + ')'); }); }
  const open = reqs.filter(function (q) { return q.s !== 'Done'; });
  lines.push('', 'Open requests to the CS team: ' + open.length);
  if (cfg_().app) lines.push('', 'Open the workspace: ' + cfg_().app);
  mailAll_(people_(), 'Team workspace: weekly summary', lines.join('\n'));
}

// ---------- Request status emails ----------
/** Emails a requester when the status of their request changes. Run every 30 minutes by installTriggers(). */
function requestStatusEmails() {
  const reqs = kv_('reqs') || [];
  const props = PropertiesService.getScriptProperties();
  const first = props.getProperty('reqState') === null;
  const state = JSON.parse(props.getProperty('reqState') || '{}');
  const byName = {};
  rest_('profiles?select=name,contact_email').forEach(function (p) { if (p.contact_email) byName[p.name] = p.contact_email; });
  let sent = 0;
  reqs.forEach(function (q) {
    const key = String(q.id || (q.t + '|' + q.u));
    if (!first && state[key] !== undefined && state[key] !== q.s && byName[q.u]) {
      MailApp.sendEmail({
        to: byName[q.u], name: 'Team Workspace', subject: 'Your request is now ' + q.s + ': ' + q.t,
        body: 'Hi ' + q.u + ',\n\nYour request "' + q.t + '" is now ' + q.s + '.' + (q.due ? '\nNeeded by: ' + q.due : '') + (q.link ? '\nAn answer is linked in the workspace.' : '') + (cfg_().app ? '\n\n' + cfg_().app : '')
      });
      sent++;
    }
    state[key] = q.s;
  });
  props.setProperty('reqState', JSON.stringify(state));
  Logger.log('Status emails sent: ' + sent + (first ? ' (first run only records the current statuses)' : ''));
}

// ---------- Backups to Google Drive ----------
/** Saves a JSON copy of all workspace data to the Drive folder "Team Workspace Backups" and keeps the newest 14. */
function backupToDrive() {
  const rows = rest_('kv?select=key,value');
  const profiles = rest_('profiles?select=student_id,name,role,perm,contact_email');
  const folders = DriveApp.getFoldersByName('Team Workspace Backups');
  const folder = folders.hasNext() ? folders.next() : DriveApp.createFolder('Team Workspace Backups');
  const stamp = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd-HHmm');
  folder.createFile('backup-' + stamp + '.json', JSON.stringify({ saved: new Date().toISOString(), profiles: profiles, kv: rows }), 'application/json');
  const files = [];
  const it = folder.getFiles();
  while (it.hasNext()) files.push(it.next());
  files.sort(function (a, b) { return b.getDateCreated() - a.getDateCreated(); });
  files.slice(14).forEach(function (f) { f.setTrashed(true); });
  Logger.log('Backup saved (' + rows.length + ' sections, ' + profiles.length + ' students). Dataset files stay in Supabase Storage.');
}

// ---------- Password reset ----------
/**
 * Resets one student's password (the in-app reset only works in the local test
 * version). Edit the constants, run once, then clear them again.
 * The student signs in with ID + NEW_KEY + NEW_PASSWORD.
 */
function resetStudentPassword() {
  const STUDENT_ID = 'MK-01';
  const NEW_KEY = 'MK-2026';
  const NEW_PASSWORD = 'change-me-123';

  const rows = rest_('profiles?select=id&student_id=eq.' + encodeURIComponent(STUDENT_ID));
  if (!rows.length) throw new Error('No student with ID ' + STUDENT_ID);
  const c = cfg_();
  const res = UrlFetchApp.fetch(c.url + '/auth/v1/admin/users/' + rows[0].id, {
    method: 'put',
    contentType: 'application/json',
    headers: { apikey: c.key, Authorization: 'Bearer ' + c.key },
    payload: JSON.stringify({ password: NEW_KEY + '|' + NEW_PASSWORD }),
    muteHttpExceptions: true
  });
  if (res.getResponseCode() >= 300) throw new Error('Reset failed ' + res.getResponseCode() + ': ' + res.getContentText());
  Logger.log('Password reset for ' + STUDENT_ID + '. Share the new key and password with them.');
}