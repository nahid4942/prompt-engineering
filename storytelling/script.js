/* Life in Panels — storage uses IndexedDB (images are too big for localStorage) */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const DAYS = ['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'];

/* ---------- DB ---------- */
let db;
const dbReady = new Promise((res, rej) => {
  const rq = indexedDB.open('life-in-panels', 1);
  rq.onupgradeneeded = () => rq.result.createObjectStore('episodes', { keyPath: 'id' });
  rq.onsuccess = () => { db = rq.result; res(); };
  rq.onerror = () => rej(rq.error);
});
const tx = (mode, fn) => new Promise((res, rej) => {
  const t = db.transaction('episodes', mode), st = t.objectStore('episodes'), rq = fn(st);
  t.oncomplete = () => res(rq && rq.result); t.onerror = () => rej(t.error);
});
const getAll = () => tx('readonly', s => s.getAll()).then(a => a.sort((x, y) => y.created - x.created));
const put = ep => tx('readwrite', s => s.put(ep));
const del = id => tx('readwrite', s => s.delete(id));

/* ---------- helpers ---------- */
const readFile = f => new Promise(res => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(f); });
// shrink big uploads so many episodes fit in the browser
async function shrink(file, max = 1000) {
  const src = await readFile(file);
  return new Promise(res => {
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, max / img.width), c = document.createElement('canvas');
      c.width = img.width * k; c.height = img.height * k;
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      res(c.toDataURL('image/jpeg', .85));
    };
    img.src = src;
  });
}
const esc = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const sha = async t => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)))].map(b => b.toString(16).padStart(2, '0')).join('');

/* sample episode drawn in SVG so the page is never empty */
function samplePanel(n, text) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="900"><rect width="800" height="900" fill="#fff"/><rect x="30" y="30" width="740" height="840" fill="none" stroke="#000" stroke-width="8"/><circle cx="400" cy="380" r="150" fill="#fff" stroke="#000" stroke-width="10"/><path d="M250 330q150-220 300 0" fill="#000"/><circle cx="350" cy="390" r="12"/><circle cx="450" cy="390" r="12"/><path d="M350 450q50 40 100 0" fill="none" stroke="#000" stroke-width="10"/><rect x="60" y="60" width="680" height="110" rx="14" fill="#fff" stroke="#000" stroke-width="6"/><text x="400" y="132" font-family="Arial Black,sans-serif" font-size="36" text-anchor="middle">${text}</text><text x="400" y="820" font-family="Arial Black,sans-serif" font-size="40" text-anchor="middle">PANEL ${n}</text></svg>`;
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}
const sample = () => {
  const panels = ['Sunday night. New week loading…', 'Coffee: 1. Deadlines: 4.', 'Somehow I survived. Mostly.'].map((t, i) => samplePanel(i + 1, t));
  return { id: 'sample', title: 'Sample: The Week Begins', week: 'Week 0', summary: 'A placeholder episode. Delete it from Admin → Manage.', cover: panels[0], panels, created: 0, sample: true };
};

/* ---------- episodes grid ---------- */
async function render() {
  await dbReady;
  let eps = await getAll();
  if (!eps.length && !localStorage.getItem('lip-sample-gone')) eps = [sample()];
  $('#grid').innerHTML = eps.length ? eps.map(e => `
    <button class="ep" data-id="${e.id}">
      <img src="${e.cover}" alt="Cover of ${esc(e.title)}">
      <div><small>${esc(e.week)}</small><h3>${esc(e.title)}</h3><p>${esc(e.summary || '')}</p></div>
    </button>`).join('') : `<div class="empty"><h3>No episodes yet</h3><p>Open Admin and upload the first episode.</p></div>`;
  $$('.ep').forEach(b => b.onclick = () => openReader(eps.find(e => e.id === b.dataset.id)));
  renderManage(eps);
}

function openReader(e) {
  $('#readerTitle').textContent = e.title;
  $('#readerWeek').textContent = e.week;
  $('#readerStrip').innerHTML = e.panels.map((p, i) => `<img src="${p}" alt="${esc(e.title)} panel ${i + 1}">`).join('') + '<div class="reader-end">TO BE CONTINUED…</div>';
  $('#reader').hidden = false; $('#reader').scrollTop = 0;
  document.body.style.overflow = 'hidden';
}
$('#closeReader').onclick = () => { $('#reader').hidden = true; document.body.style.overflow = ''; };
document.addEventListener('keydown', e => { if (e.key === 'Escape') { $('#closeReader').click(); $('#closeAdmin').click(); } });

/* ---------- admin ---------- */
const adminEl = $('#admin');
$('#openAdmin').onclick = () => { adminEl.hidden = false; (sessionStorage.getItem('lip-auth') ? showApp : showLogin)(); };
$('#closeAdmin').onclick = () => adminEl.hidden = true;
const showLogin = () => { $('#loginForm').hidden = false; $('#adminApp').hidden = true; $('#passcode').focus(); };
const showApp = () => { $('#loginForm').hidden = true; $('#adminApp').hidden = false; };

$('#loginForm').onsubmit = async e => {
  e.preventDefault();
  const stored = localStorage.getItem('lip-pass') || await sha('panel123');
  if (await sha($('#passcode').value) === stored) {
    sessionStorage.setItem('lip-auth', '1'); $('#passcode').value = ''; showApp();
  } else $('#loginHint').textContent = 'Wrong passcode. Try again.';
};

$$('.tabs button').forEach(b => b.onclick = () => {
  $$('.tabs button').forEach(x => x.classList.toggle('on', x === b));
  $$('.tab').forEach(p => p.hidden = p.dataset.pane !== b.dataset.tab);
});

/* upload */
$('#epPanels').onchange = async e => {
  const files = [...e.target.files];
  $('#previewRow').innerHTML = (await Promise.all(files.map(readFile))).map(s => `<img src="${s}" alt="">`).join('');
};
$('#uploadForm').onsubmit = async e => {
  e.preventDefault();
  const msg = $('#uploadMsg'); msg.textContent = 'Publishing…';
  try {
    const panels = await Promise.all([...$('#epPanels').files].map(f => shrink(f)));
    const cf = $('#epCover').files[0];
    await put({
      id: 'ep' + Date.now(), title: $('#epTitle').value.trim(), week: $('#epWeek').value.trim(),
      summary: $('#epSummary').value.trim(), cover: cf ? await shrink(cf, 600) : panels[0], panels, created: Date.now()
    });
    e.target.reset(); $('#previewRow').innerHTML = ''; msg.textContent = 'Published. Episode is live on the site.';
    render();
  } catch (err) { msg.textContent = 'Upload failed: ' + err.message + '. Try fewer or smaller images.'; }
};

/* manage */
function renderManage(eps) {
  $('#manageList').innerHTML = eps.length ? eps.map(e => `<div class="mrow"><span>${esc(e.title)} <small>${esc(e.week)}</small></span><button data-del="${e.id}">Delete</button></div>`).join('') : '<p class="hint">No episodes to manage.</p>';
  $$('[data-del]').forEach(b => b.onclick = async () => {
    if (!confirm('Delete this episode?')) return;
    if (b.dataset.del === 'sample') localStorage.setItem('lip-sample-gone', '1'); else await del(b.dataset.del);
    render();
  });
}
$('#pwForm').onsubmit = async e => {
  e.preventDefault();
  localStorage.setItem('lip-pass', await sha($('#newPass').value)); e.target.reset(); alert('Passcode changed.');
};

/* ---------- prompt builder ---------- */
$('#days').innerHTML = DAYS.map(d => `<label>${d}<textarea rows="2" data-day="${d}" placeholder="What happened? e.g. missed the bus, ran to class, aced the quiz"></textarea></label>`).join('');

$('#makePrompt').onclick = () => {
  const char = $('#pChar').value.trim() || 'the main character (describe once, reuse every panel)';
  const style = $('#pStyle').value, n = +$('#pCount').value;
  const beats = ['Establishing shot: where and when it happens', 'The action or problem', 'Close-up on the reaction', 'Punchline or quiet ending'];
  const entries = $$('[data-day]').filter(t => t.value.trim());
  if (!entries.length) { $('#promptOut').value = 'Write at least one day first.'; return; }
  let out = `WEBTOON EPISODE — vertical scroll, ${entries.length * n} panels\nStyle: ${style}\nCharacter (keep identical in every panel): ${char}\n\n`;
  entries.forEach(t => {
    out += `== ${t.dataset.day} ==\nWhat happened: ${t.value.trim()}\n`;
    for (let i = 0; i < n; i++) {
      const beat = n === 1 ? 'The key moment of the day' : beats[Math.min(i, 3)];
      out += `Panel ${i + 1} — ${beat}\n  Image prompt: ${char}, ${t.value.trim()}. ${beat}. ${style}, expressive faces, speech bubble space, tall vertical composition.\n  Caption/dialogue: (write one short line)\n`;
    }
    out += '\n';
  });
  out += 'Tip: generate every panel with the same character line and style line so the episode looks consistent. Then upload the images in the Upload tab.';
  $('#promptOut').value = out;
};
$('#copyPrompt').onclick = async () => {
  const t = $('#promptOut').value; if (!t) return;
  try { await navigator.clipboard.writeText(t); $('#copyPrompt').textContent = 'Copied'; } catch { $('#promptOut').select(); }
  setTimeout(() => $('#copyPrompt').textContent = 'Copy all', 1500);
};

render();
