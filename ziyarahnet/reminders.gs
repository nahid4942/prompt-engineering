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

// ---------- Build one student's reminder ----------
function buildReminder_(p, ctx) {
  const lines = [];
  const mine = ctx.tasks.filter(function (t) { return t.r === p.role && !t.d; });
  if (mine.length) {
    lines.push('Your open tasks (' + ROLE_NAME[p.role] + '):');
    mine.forEach(function (t) { lines.push('  - ' + t.t); });
    lines.push('');
  }
  if (p.role === 'cs') {
    const open = ctx.reqs.filter(function (q) { return q.s !== 'Done'; });
    if (open.length) {
      lines.push('Open requests from the team (' + open.length + '):');
      open.slice(0, 10).forEach(function (q) { lines.push('  - ' + q.t + ' [' + q.s + '] from ' + q.u); });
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
  return { subject: 'Team workspace reminder: ' + ctx.pct + '% done', body: head + lines.join('\n') + '\n' + foot };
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

/** Run once: reminders every day at 9 am, plus a Sunday evening summary. */
function installTriggers() {
  ScriptApp.getProjectTriggers().forEach(function (t) { ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('sendReminders').timeBased().everyDays(1).atHour(9).create();
  ScriptApp.newTrigger('sendReminders').timeBased().onWeekDay(ScriptApp.WeekDay.SUNDAY).atHour(18).create();
  Logger.log('Triggers installed.');
}
