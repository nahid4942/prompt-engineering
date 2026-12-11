/**
 * Workspace mailer. Setup:
 * 1. In the Google Sheet, add a tab named "Students" with headers: ID | Name | Email
 *    (e.g. CS-01 | Nahid | nahid@example.com).
 * 2. Extensions > Apps Script, paste this file, then Deploy > New deployment >
 *    Web app. Execute as: Me. Who has access: Anyone.
 * 3. Copy the web app URL into the "Email service" box in the CS workbench.
 */
function doPost(e) {
  try {
    var d = JSON.parse(e.postData.contents);
    var email = lookupEmail_(d.to);
    if (!email) return out_('no email for ' + d.to);

    var subject, body;
    if (d.kind === 'meeting') {
      subject = 'Meeting: ' + d.title;
      body = 'Hi,\n\n' + d.by + ' scheduled a meeting.\n\n' +
        'Title: ' + d.title + '\n' +
        'Date: ' + d.date + (d.time ? ' at ' + d.time : '') + '\n' +
        (d.agenda ? '\nAgenda:\n' + d.agenda + '\n' : '') +
        '\nOpen the workspace to see details.';
    } else {
      subject = 'New task assigned: ' + d.title;
      body = 'Hi,\n\n' + d.by + ' assigned you a task.\n\n' +
        'Task: ' + d.title + '\n' +
        (d.due ? 'Due: ' + d.due + '\n' : '') +
        (d.meeting ? 'From meeting: ' + d.meeting + '\n' : '') +
        '\nOpen the workspace to see all your tasks.';
    }
    MailApp.sendEmail(email, subject, body);
    return out_('sent');
  } catch (err) {
    return out_('error: ' + err);
  }
}

function lookupEmail_(id) {
  var sh = SpreadsheetApp.getActive().getSheetByName('Students');
  if (!sh) return null;
  var rows = sh.getDataRange().getValues();
  for (var i = 1; i < rows.length; i++) {
    if (String(rows[i][0]).trim() === String(id).trim()) return String(rows[i][2]).trim();
  }
  return null;
}

function out_(s) {
  return ContentService.createTextOutput(s);
}
