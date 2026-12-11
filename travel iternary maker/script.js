const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const KEY = 'itineraryLab.v1';
const TYPES = { sight: 'Sightseeing', food: 'Food & tea', stay: 'Stay', travel: 'Travel' };
const THEMES = { mountain: 'Mountains & tea gardens', coast: 'Coast', forest: 'Forest' };

const DARJEELING = {
  title: 'Darjeeling, Queen of the Hills',
  dest: 'Darjeeling, West Bengal',
  dates: '5 days, 4 nights',
  tagline: 'Toy trains, tea gardens and sunrise over Kanchenjunga.',
  theme: 'mountain',
  hotels: [
    { name: 'Heritage hotel on Observatory Hill', area: 'Observatory Hill', nights: '2 nights', price: '', contact: '', notes: 'Colonial-era charm and garden views. Add your booking details here.' },
    { name: 'Mall Road guesthouse', area: 'Near Chowrasta', nights: '2 nights', price: '', contact: '', notes: 'Walkable to cafes and shops. Ask for a Kanchenjunga-facing room.' }
  ],
  foods: [
    { name: 'Keventer’s', place: 'Clive Road', dish: 'Sausages, bacon and hot chocolate', price: '', notes: 'A classic rooftop breakfast with a view.' },
    { name: 'Glenary’s', place: 'Mall Road', dish: 'Bakery items and Darjeeling tea', price: '', notes: 'Good for an evening snack and a warm room.' },
    { name: 'Momo and thukpa stop', place: 'Chowk Bazaar', dish: 'Steamed momos, thukpa', price: '', notes: 'Ask locals for their favourite small place.' },
    { name: 'Tea tasting', place: 'Happy Valley', dish: 'First-flush and second-flush Darjeeling', price: '', notes: 'Compare flushes before you buy.' }
  ],
  tips: 'Carry a warm jacket, even in summer; mornings at Tiger Hill are cold.\nStart for Tiger Hill by 3:45 AM and book a shared jeep the night before.\nKeep cash for small cafes and taxis; ATMs are on Mall Road.\nBook the Toy Train joyride a few days ahead in peak season.\nMist can hide the peaks. Plan a spare morning for a second sunrise attempt.',
  days: [
    { title: 'Arrive and settle in', note: 'Reach the hills from NJP or Bagdogra and spend the evening on foot around the Mall.', stops: [
      { time: '10:00', name: 'NJP / Bagdogra to Darjeeling', type: 'travel', note: 'Shared jeep or private cab, about 3 to 4 hours uphill.' },
      { time: '14:00', name: 'Hotel check-in', type: 'stay', note: 'Ask for a Kanchenjunga-facing room.' },
      { time: '16:30', name: 'Chowrasta and Mall Road', type: 'sight', note: 'The town square. Watch the light change on the ridge.' },
      { time: '18:00', name: 'Keventer’s or Glenary’s', type: 'food', note: 'Hot chocolate, sausages and a first cup of Darjeeling tea.' } ] },
    { title: 'Sunrise and the toy train', note: 'An early start for the peaks, then the little blue train that made the town famous.', stops: [
      { time: '04:00', name: 'Tiger Hill sunrise', type: 'sight', note: 'Kanchenjunga turns gold. Bring gloves.' },
      { time: '06:30', name: 'Ghoom Monastery', type: 'sight', note: 'Yiga Choeling, a quiet Tibetan Buddhist monastery.' },
      { time: '07:30', name: 'Batasia Loop and War Memorial', type: 'sight', note: 'Where the railway spirals around a garden.' },
      { time: '10:30', name: 'Darjeeling Himalayan Railway joyride', type: 'travel', note: 'Steam engine from Darjeeling station to Ghoom and back.' },
      { time: '14:00', name: 'Himalayan Mountaineering Institute', type: 'sight', note: 'Everest museum and Tenzing Norgay’s memorial.' } ] },
    { title: 'Tea gardens and temples', note: 'A slow day among the estates, pagodas and small markets.', stops: [
      { time: '09:00', name: 'Happy Valley Tea Estate', type: 'sight', note: 'Walk the rows and watch leaves being processed.' },
      { time: '11:30', name: 'Japanese Peace Pagoda', type: 'sight', note: 'White stupa with wide valley views.' },
      { time: '13:00', name: 'Lunch of momos and thukpa', type: 'food', note: 'Try the small places near Chowk Bazaar.' },
      { time: '15:00', name: 'Padmaja Naidu Zoological Park', type: 'sight', note: 'Red pandas and snow leopards, plus the Everest Museum.' },
      { time: '17:30', name: 'Tea tasting and shopping', type: 'food', note: 'Buy first-flush and second-flush Darjeeling from a trusted shop.' } ] },
    { title: 'Day out in Mirik', note: 'A lake, pine forests and a gentler pace away from town.', stops: [
      { time: '08:30', name: 'Drive to Mirik', type: 'travel', note: 'About 2 hours through Ghoom and Sukhiapokhri.' },
      { time: '10:30', name: 'Sumendu Lake', type: 'sight', note: 'Boating and a walk around the lake.' },
      { time: '12:30', name: 'Lunch by the lake', type: 'food', note: 'Simple Nepali and Tibetan thali.' },
      { time: '14:30', name: 'Bokar Monastery and tea gardens', type: 'sight', note: 'Mirik’s Tibetan monastery with views over the plains.' },
      { time: '17:30', name: 'Return to Darjeeling', type: 'travel', note: 'Back in time for dinner.' } ] },
    { title: 'Farewell and departure', note: 'One last walk and a cup of tea before heading down.', stops: [
      { time: '07:00', name: 'Morning walk on the Mall', type: 'sight', note: 'Quiet streets and a clearer view on some days.' },
      { time: '09:00', name: 'Last-minute tea and souvenirs', type: 'food', note: 'Woollens, thangka paintings and Darjeeling tea.' },
      { time: '11:00', name: 'Drive to NJP / Bagdogra', type: 'travel', note: 'Leave at least 5 hours before your train or flight.' } ] }
  ]
};
const BLANK = { title: 'My new trip', dest: '', dates: '', tagline: 'A few words about this journey.', theme: 'mountain', tips: '', hotels: [], foods: [], days: [{ title: 'Day one', note: '', stops: [{ time: '09:00', name: '', type: 'sight', note: '' }] }] };

let trip, spread = 0;
try { trip = JSON.parse(localStorage.getItem(KEY)) } catch (e) {}
if (!trip || !trip.days) trip = structuredClone(DARJEELING);
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(trip)) } catch (e) {} };

/* ---------- Generated travel-guide art ---------- */
function rng(str) {
  let h = 1779033703 ^ str.length;
  for (let i = 0; i < str.length; i++) { h = Math.imul(h ^ str.charCodeAt(i), 3432918353); h = h << 13 | h >>> 19; }
  return () => { h = Math.imul(h ^ h >>> 16, 2246822507); h = Math.imul(h ^ h >>> 13, 3266489909); return ((h ^= h >>> 16) >>> 0) / 4294967296; };
}
const SKIES = [['#f3b79f', '#f6e7d8'], ['#8fc5df', '#e8f3f1'], ['#3e3d72', '#e09a92']];
const RIDGES = {
  mountain: ['#a9bccd', '#7f9aa5', '#47735f', '#1f3a2e'],
  coast: ['#b4d3df', '#82b5c8', '#3f8a9c', '#1d5c6e'],
  forest: ['#b2cba9', '#7aa684', '#41775a', '#1d4a35']
};
function scene(theme, seed, idx) {
  const r = rng(seed), sky = SKIES[idx % 3], col = RIDGES[theme] || RIDGES.mountain, W = 400, H = 560;
  let s = `<svg class="scene" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Illustration of the destination">`;
  s += `<defs><linearGradient id="g${idx}${seed.length}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${sky[0]}"/><stop offset="1" stop-color="${sky[1]}"/></linearGradient></defs>`;
  s += `<rect width="${W}" height="${H}" fill="url(#g${idx}${seed.length})"/>`;
  s += `<circle cx="${80 + r() * 240}" cy="${110 + r() * 60}" r="${26 + r() * 14}" fill="${idx % 3 === 2 ? '#f6e3b5' : '#fff6dc'}" opacity=".9"/>`;
  const bases = [300, 350, 400, 450], amps = [150, 110, 90, 70];
  col.forEach((c, i) => {
    let d = `M0,${H} L0,${bases[i]}`;
    const n = 6 + i * 2;
    for (let k = 1; k <= n; k++) {
      const x = W * k / n, peak = k % 2 ? r() * amps[i] : r() * amps[i] * .35;
      d += ` L${x.toFixed(1)},${(bases[i] - peak).toFixed(1)}`;
    }
    s += `<path d="${d} L${W},${H} Z" fill="${c}"/>`;
    if (i === 0 && theme === 'mountain') s += `<path d="M0,${bases[0] - 20} H${W}" stroke="#fff" stroke-width="40" opacity=".18"/>`;
    s += `<rect y="${bases[i] - 14}" width="${W}" height="26" fill="#fff" opacity=".13"/>`;
  });
  if (theme === 'mountain') for (let i = 0; i < 9; i++) s += `<path d="M-10,${470 + i * 11} Q200,${448 + i * 11} 410,${474 + i * 11}" stroke="#bfe3a8" stroke-width="2" fill="none" opacity=".25"/>`;
  if (theme === 'coast') for (let i = 0; i < 7; i++) s += `<path d="M0,${470 + i * 13} q25,-9 50,0 t50,0 t50,0 t50,0 t50,0 t50,0 t50,0 t50,0" stroke="#fff" stroke-width="2" fill="none" opacity=".35"/>`;
  if (theme === 'forest') for (let i = 0; i < 14; i++) { const x = r() * W, y = 470 + r() * 80, h = 30 + r() * 40; s += `<path d="M${x},${y} l-${h / 3},0 l${h / 3},-${h} l${h / 3},${h} z" fill="#143a29" opacity=".85"/>`; }
  return s + '</svg>';
}
const artPage = (kicker, head, seed, idx, photo) => `<div class="page art">${photo ? `<div class="photo" style="background-image:url(${photo})"></div>` : scene(trip.theme, seed, idx)}<div class="shade"></div><div class="cap"><div class="k">${esc(kicker)}</div><h2>${esc(head)}</h2></div></div>`;

/* ---------- Book ---------- */
const norm = t => { t.hotels = t.hotels || []; t.foods = t.foods || []; return t; };
norm(trip);
const flipOf = x => !!trip.flipAll !== !!(x && x.flip);
const pair = (art, text, x) => flipOf(x) ? [text, art] : [art, text];
const meta = a => a.filter(Boolean).map(esc).join(', ');
function listPage(title, lead, items, line) {
  return `<div class="page text"><h3>${title}</h3><p class="lead">${lead}</p><ul class="info">${items.map(it => `<li><b>${esc(it.name || 'Untitled')}</b><span class="m">${line(it)}</span>${it.contact ? `<span class="n">Contact: ${esc(it.contact)}</span>` : ''}${it.notes ? `<span class="n">${esc(it.notes)}</span>` : ''}</li>`).join('')}</ul></div>`;
}
function buildSpreads() {
  const out = [], n = trip.days.length, add = (id, p) => out.push({ id, pair: p });
  add('cover', pair(artPage(trip.dest, trip.title || 'Untitled trip', trip.title + trip.dest, 0, trip.photo),
    `<div class="page text"><h3>${esc(trip.dates || 'Your trip')}</h3><p class="lead">${esc(trip.tagline)}</p><ul class="ov">${trip.days.map((d, i) => `<li><span>Day ${i + 1}</span>${esc(d.title)}<em>${d.stops.length} stops</em></li>`).join('')}</ul></div>`, { flip: trip.coverFlip }));
  trip.days.forEach((d, i) => add('day' + i, pair(
    artPage(`Day ${i + 1} of ${n}`, d.title, d.title + i, i, d.photo),
    `<div class="page text"><h3>${esc(d.title)}</h3><p class="lead">${esc(d.note)}</p><ol class="stops" style="list-style:none">${d.stops.map(p => `<li><span class="t">${esc(p.time)}</span><b>${esc(p.name || 'Untitled stop')}</b> <small>${esc(TYPES[p.type] || '')}</small>${p.note ? `<span class="n">${esc(p.note)}</span>` : ''}</li>`).join('')}</ol></div>`, d)));
  if (trip.hotels.length) add('hotels', pair(artPage('Your stays', 'Where you’ll sleep', 'hotels' + trip.title, 2, trip.hotelPhoto),
    listPage('Hotel details', `${trip.hotels.length} ${trip.hotels.length > 1 ? 'places' : 'place'} to stay`, trip.hotels, h => meta([h.area, h.nights, h.price])), { flip: trip.hotelsFlip }));
  if (trip.foods.length) add('foods', pair(artPage('Taste the place', 'What to eat', 'foods' + trip.title, 1, trip.foodPhoto),
    listPage('Food guide', 'Cafes, local dishes and tea stops', trip.foods, f => meta([f.place, f.dish, f.price])), { flip: trip.foodsFlip }));
  add('notes', pair(artPage('Before you go', 'Travel notes', 'notes' + trip.title, n + 1),
    `<div class="page text"><h3>Good to know</h3><p class="pg tips">${esc(trip.tips) || 'Add packing lists and local tips in the editor.'}</p></div>`));
  return out;
}
function renderBook(animate) {
  const sp = buildSpreads();
  spread = Math.max(0, Math.min(spread, sp.length - 1));
  const b = $('#book'), p = sp[spread].pair;
  b.innerHTML = p[0] + p[1].replace('class="page text"', 'class="page text right"').replace('class="page art"', 'class="page art right"');
  if (animate) { b.classList.remove('flip'); void b.offsetWidth; b.classList.add('flip'); }
  $('#pageInfo').textContent = `Spread ${spread + 1} of ${sp.length}`;
  $('#printArea').innerHTML = sp.map(x => `<div class="book">${x.pair[0]}${x.pair[1]}</div>`).join('');
}
function jumpTo(id) { const i = buildSpreads().findIndex(s => s.id === id); if (i >= 0) spread = i; }
function idFor(p) {
  let m = p.match(/^days\.(\d+)\./); if (m) return 'day' + m[1];
  if (/^hotels|^hotelPhoto|^hotelsFlip/.test(p)) return 'hotels';
  if (/^foods|^foodPhoto|^foodsFlip/.test(p)) return 'foods';
  if (/^photo$|^coverFlip/.test(p)) return 'cover';
}

/* ---------- Editor ---------- */
const f = (label, path, val, tag = 'input') => `<label>${label}</label><${tag} data-p="${path}" ${tag === 'input' ? `value="${esc(val)}"` : ''}>${tag === 'textarea' ? esc(val) + '</textarea>' : ''}`;
const photo = (label, path, has) => `<label>${label}</label><input type="file" accept="image/*" data-photo="${path}">${has ? `<button class="small" data-clear="${path}">Remove photo</button>` : ''}`;
const chk = (label, path, on) => `<label class="chk"><input type="checkbox" data-chk="${path}" ${on ? 'checked' : ''}> ${label}</label>`;
function renderEditor() {
  let h = `<h2>Trip details</h2>${f('Title', 'title', trip.title)}${f('Destination', 'dest', trip.dest)}${f('Dates or length', 'dates', trip.dates)}${f('Tagline', 'tagline', trip.tagline)}
  <label>Illustration style</label><select data-p="theme">${Object.entries(THEMES).map(([k, v]) => `<option value="${k}" ${trip.theme === k ? 'selected' : ''}>${v}</option>`).join('')}</select>
  ${photo('Cover photo', 'photo', trip.photo)}${chk('Cover: image on the right', 'coverFlip', trip.coverFlip)}
  ${chk('Swap image and details on every page', 'flipAll', trip.flipAll)}${f('Travel notes (one per line)', 'tips', trip.tips, 'textarea')}<h2>Days</h2>`;
  trip.days.forEach((d, i) => {
    h += `<div class="day"><header>Day ${i + 1}<button class="small" data-del-day="${i}">Remove day</button></header>${f('Day title', `days.${i}.title`, d.title)}${f('Summary', `days.${i}.note`, d.note, 'textarea')}
    ${photo('Cover photo for this day', `days.${i}.photo`, d.photo)}${chk('Swap image and details', `days.${i}.flip`, d.flip)}`;
    d.stops.forEach((p, j) => {
      h += `<div class="stop"><input data-p="days.${i}.stops.${j}.time" value="${esc(p.time)}" aria-label="Time"><input data-p="days.${i}.stops.${j}.name" value="${esc(p.name)}" placeholder="Location" aria-label="Location"><button class="x" data-del-stop="${i}.${j}" aria-label="Remove stop">×</button>
      <select data-p="days.${i}.stops.${j}.type" aria-label="Type">${Object.entries(TYPES).map(([k, v]) => `<option value="${k}" ${p.type === k ? 'selected' : ''}>${v}</option>`).join('')}</select>
      <input class="wide" data-p="days.${i}.stops.${j}.note" value="${esc(p.note)}" placeholder="Short note" aria-label="Note"></div>`;
    });
    h += `<button class="small" data-add-stop="${i}">Add location</button></div>`;
  });
  h += `<button data-act="add-day">Add day</button>`;
  const list = (key, title, label, fields, pk, fk) => {
    let s = `<h2>${title}</h2>${photo('Page image', pk, trip[pk])}${chk('Image on the other side', fk, trip[fk])}`;
    trip[key].forEach((it, i) => {
      s += `<div class="day"><header>${label} ${i + 1}<button class="small" data-del-item="${key}.${i}">Remove</button></header>${fields.map(([l, k, t]) => f(l, `${key}.${i}.${k}`, it[k], t)).join('')}</div>`;
    });
    return s + `<button data-add-list="${key}">Add ${label.toLowerCase()}</button>`;
  };
  h += list('hotels', 'Hotel details page', 'Hotel', [['Hotel name', 'name'], ['Area', 'area'], ['Nights or dates', 'nights'], ['Price', 'price'], ['Contact or booking ref', 'contact'], ['Notes', 'notes', 'textarea']], 'hotelPhoto', 'hotelsFlip');
  h += list('foods', 'Food page', 'Food stop', [['Restaurant or stall', 'name'], ['Area', 'place'], ['Must-try dishes', 'dish'], ['Price range', 'price'], ['Notes', 'notes', 'textarea']], 'foodPhoto', 'foodsFlip');
  $('#editor').innerHTML = h;
}
function setPath(path, val) {
  const k = path.split('.'); let o = trip;
  while (k.length > 1) o = o[k.shift()];
  o[k[0]] = val;
}
const refresh = () => { save(); renderEditor(); renderBook(); };
function readImg(file, cb) {
  const fr = new FileReader();
  fr.onload = () => {
    const im = new Image();
    im.onload = () => {
      const sc = Math.min(1, 1400 / Math.max(im.width, im.height)), c = document.createElement('canvas');
      c.width = im.width * sc; c.height = im.height * sc;
      c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
      cb(c.toDataURL('image/jpeg', .82));
    };
    im.src = fr.result;
  };
  fr.readAsDataURL(file);
}

$('#editor').addEventListener('input', e => {
  const p = e.target.dataset.p; if (!p) return;
  setPath(p, e.target.value); save();
  const id = idFor(p); if (id) jumpTo(id);
  renderBook();
});
$('#editor').addEventListener('change', e => {
  const d = e.target.dataset;
  if (d.p === 'theme') renderBook();
  if (d.chk) { setPath(d.chk, e.target.checked); save(); const id = idFor(d.chk); if (id) jumpTo(id); renderBook(true); }
  if (d.photo && e.target.files[0]) readImg(e.target.files[0], url => {
    setPath(d.photo, url); save(); renderEditor(); const id = idFor(d.photo); if (id) jumpTo(id); renderBook(true);
  });
});
document.addEventListener('click', e => {
  const t = e.target.closest('button'); if (!t) return;
  const d = t.dataset;
  if (d.addStop !== undefined) { trip.days[d.addStop].stops.push({ time: '', name: '', type: 'sight', note: '' }); return refresh(); }
  if (d.delStop) { const [i, j] = d.delStop.split('.'); trip.days[i].stops.splice(j, 1); return refresh(); }
  if (d.delDay !== undefined) { if (trip.days.length > 1) trip.days.splice(d.delDay, 1); return refresh(); }
  if (d.clear) { setPath(d.clear, ''); const id = idFor(d.clear); if (id) jumpTo(id); return refresh(); }
  if (d.addList) { trip[d.addList].push(d.addList === 'hotels' ? { name: '', area: '', nights: '', price: '', contact: '', notes: '' } : { name: '', place: '', dish: '', price: '', notes: '' }); save(); renderEditor(); jumpTo(d.addList); return renderBook(true); }
  if (d.delItem) { const [k, i] = d.delItem.split('.'); trip[k].splice(i, 1); return refresh(); }
  const a = d.act; if (!a) return;
  if (a === 'add-day') { trip.days.push({ title: `Day ${trip.days.length + 1}`, note: '', stops: [{ time: '09:00', name: '', type: 'sight', note: '' }] }); refresh(); jumpTo('day' + (trip.days.length - 1)); renderBook(true); }
  if (a === 'darjeeling') { trip = norm(structuredClone(DARJEELING)); spread = 0; refresh(); }
  if (a === 'blank') { trip = norm(structuredClone(BLANK)); spread = 0; refresh(); }
  if (a === 'prev') { spread--; renderBook(true); }
  if (a === 'next') { spread++; renderBook(true); }
  if (a === 'print') window.print();
  if (a === 'export') {
    const l = document.createElement('a');
    l.href = URL.createObjectURL(new Blob([JSON.stringify(trip, null, 2)], { type: 'application/json' }));
    l.download = (trip.title || 'trip').replace(/\W+/g, '-').toLowerCase() + '.json'; l.click();
  }
});
$('#importFile').addEventListener('change', e => {
  const fl = e.target.files[0]; if (!fl) return;
  fl.text().then(t => { try { const j = JSON.parse(t); if (!j.days) throw 0; trip = norm(j); spread = 0; refresh(); } catch (err) { alert('That file is not a valid trip JSON.'); } });
});
document.addEventListener('keydown', e => {
  if (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
  if (e.key === 'ArrowLeft') { spread--; renderBook(true); }
  if (e.key === 'ArrowRight') { spread++; renderBook(true); }
});

renderEditor(); renderBook();