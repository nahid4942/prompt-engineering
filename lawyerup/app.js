const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const bdt = n => 'BDT ' + n.toLocaleString('en-US');

/* ---------- Legal categories (general information, verify before launch) ---------- */
const CATS = {
  land: {n:'Land & property', d:'Ownership, boundaries, illegal possession, forged deeds, inheritance, eviction',
    laws:[['State Acquisition and Tenancy Act, 1950','Land holding, tenant rights and record corrections (khatian, mutation).'],
          ['Registration Act, 1908','Sale and gift deeds must be registered to be valid.'],
          ['Transfer of Property Act, 1882','Sale, lease, mortgage and gift of property.'],
          ['Premises Rent Control Act, 1991','Rent and eviction rules for houses and shops.']],
    steps:['Gather your deed, khatian (CS/RS/BS), mutation papers and land tax (khajna) receipts.','Check the official land record at the Upazila Land Office and compare it with your papers.','Do not sign any paper or hand over originals until a lawyer has read it.'],
    aid:['District Legal Aid Office can provide a free lawyer for civil land cases if you qualify.']},
  family: {n:'Family & marriage', d:'Divorce, dower, maintenance, child custody, family inheritance',
    laws:[['Muslim Family Laws Ordinance, 1961','Marriage registration, divorce notice, polygamy rules.'],
          ['Family Courts Ordinance, 1985','Family courts hear dower, maintenance and custody cases.'],
          ['Guardians and Wards Act, 1890','Child custody and guardianship.'],
          ['Personal laws by religion','Hindu, Christian and other communities follow their own personal laws.']],
    steps:['Keep your marriage certificate (nikahnama), registration and any divorce notice.','Write down dates, amounts of dower or maintenance owed, and children\'s details.','Mediation is part of family court procedure, so a lawyer can prepare you for it.'],
    aid:['Free legal aid is available for women and children who cannot afford a lawyer.']},
  criminal: {n:'Criminal case or police', d:'FIR, false case, arrest, bail, threats, theft or assault',
    laws:[['Penal Code, 1860','Defines most crimes and punishments.'],
          ['Code of Criminal Procedure, 1898','How arrest, FIR, bail, trial and appeal work.']],
    steps:['Ask for a copy of the FIR or GD and note the case number and thana.','Do not sign a statement you have not read. You may ask to speak to a lawyer.','Note every hearing date (tarikh); missing one can lead to an arrest warrant.'],
    aid:['An accused person who cannot afford a lawyer can request a State-funded lawyer through the court or District Legal Aid Office.']},
  women: {n:'Violence against women & children', d:'Domestic violence, dowry, acid attack, rape, child abuse, harassment',
    laws:[['Prevention of Women and Children Repression Act, 2000','Serious offences against women and children, with special tribunals.'],
          ['Domestic Violence (Prevention and Protection) Act, 2010','Protection orders and shelter for victims of domestic violence.'],
          ['Penal Code, 1860','Assault, harassment and related offences.']],
    steps:['Get to a safe place first. Keep any medical report and photos of injuries.','Save messages, call logs and names of witnesses.','Ask for a protection order or shelter through the court or a support centre.'],
    aid:['Women and Children Helpline: 109 (toll free).','One-Stop Crisis Centres in several government medical college hospitals give medical, police and legal help.']},
  cyber: {n:'Cyber crime & online abuse', d:'Hacking, fake profiles, online threats, leaked photos, online fraud',
    laws:[['Cyber Security Act, 2023','Online offences such as hacking, identity fraud and harmful content.'],
          ['Pornography Control Act, 2012','Covers sharing or threatening to share intimate images.'],
          ['Penal Code, 1860','Defamation, threats and cheating also apply online.']],
    steps:['Take screenshots showing the account name, URL, date and time. Do not delete anything.','Report the content to the platform and secure your accounts (new passwords, 2-step login).','File a GD or complaint at your nearest thana or the police cyber unit.'],
    aid:['National Emergency Service: 999 if you are being threatened.']},
  labour: {n:'Job & labour rights', d:'Unpaid wages, wrongful termination, workplace injury, no contract',
    laws:[['Bangladesh Labour Act, 2006','Wages, termination, benefits, working hours and workplace safety.'],
          ['Bangladesh Labour Rules, 2015','Procedures for complaints and Labour Court cases.']],
    steps:['Keep your appointment letter, ID card, payslips and any termination letter.','Send your employer a written complaint and keep a copy. Time limits apply, so act early.','Raise the matter with the labour office or Labour Court with a lawyer\'s help.'],
    aid:['DIFE labour helpline: 16357.','Trade unions and labour NGOs often give free advice.']},
  consumer: {n:'Consumer & business dispute', d:'Fake or faulty goods, overcharging, cheating, bounced cheques, contracts',
    laws:[['Consumer Rights Protection Act, 2009','Complaints about defective goods, false ads, overpricing and fraud.'],
          ['Negotiable Instruments Act, 1881','Bounced cheque cases (Section 138).'],
          ['Contract Act, 1872','Enforcing or cancelling agreements.']],
    steps:['Keep receipts, invoices, the agreement, chats and the cheque or dishonour slip.','Send a written complaint or legal notice to the seller or company first.','Complaints to the consumer rights directorate should be filed soon after the incident.'],
    aid:['National Consumer Rights hotline: 16121.']}
};
const COMMON_AID = ['National Legal Aid helpline: 16430. Free information and referral to the District Legal Aid Committee.','Every district has a Legal Aid Office at the District Judge\'s Court. Free help depends on income and case type.','National Emergency Service: 999.'];

const Q = [
  {k:'cat', t:'What is your problem mostly about?', o:Object.entries(CATS).map(([k,c])=>[k,c.n,c.d])},
  {k:'urg', t:'How urgent is it?', o:[['danger','Someone is in danger right now','Immediate threat or violence'],['notice','I received a police, court or legal notice',''],['ongoing','There is an ongoing dispute',''],['info','I want to understand my rights','']]},
  {k:'doc', t:'Do you have papers or proof?', o:[['all','Yes, I have the main documents',''],['some','I have some',''],['none','I have none yet','']]},
  {k:'stp', t:'What have you done so far?', o:[['none','Nothing yet',''],['police','Contacted police or local leaders',''],['court','A case is already filed',''],['lawyer','I had a lawyer before','']]}
];
const DOCTIP = {all:'Make copies and keep the originals safe. Show a lawyer copies first.', some:'List what is missing and ask the issuing office for certified copies.', none:'Start collecting ID, agreements, receipts, messages and photos. A lawyer can tell you which matter most.'};
const STPTIP = {none:'You are at the start, which is a good time to talk to a lawyer before approaching the other side.', police:'Keep your GD or FIR copy and number. Ask what stage it is at.', court:'Bring every court paper and your next hearing date (tarikh) to a lawyer right away.', lawyer:'Ask your previous lawyer for your file and a written summary of the case so far.'};

/* ---------- Sample lawyers ---------- */
const LAW = [
 {id:1,name:'Adv. Farhana Rahman',cats:['land','consumer'],yrs:14,solved:420,win:78,rating:4.8,fee:1500,from:25000,loc:'Dhaka Judge Court',courts:'Dhaka District Courts, High Court Division',bio:'Focuses on land title, mutation and forged-deed cases for families and small landowners.',wins:['Recovered 12 kathas of wrongly mutated land for a family in Savar (2026)','Had a forged sale deed cancelled at the Dhaka Joint District Judge Court (2026)','Defended 6 shop tenants against eviction (2025)']},
 {id:2,name:'Adv. Mahmudul Karim',cats:['land','criminal'],yrs:19,solved:610,win:74,rating:4.7,fee:2000,from:35000,loc:'Chattogram Court Building',courts:'Chattogram District Courts, High Court Division',bio:'Handles possession disputes and related criminal cases such as trespass and forgery.',wins:['Won possession of 40 decimals of farmland after a 6-year dispute (2026)','Secured bail in a land-grabbing case within 9 days (2026)','Dismissed a false forgery case against a retired teacher (2025)']},
 {id:3,name:'Adv. Nusrat Jahan',cats:['family','women'],yrs:11,solved:350,win:81,rating:4.9,fee:1000,from:20000,loc:'Dhaka, Family Court',courts:'Dhaka Family Courts, Nari-o-Shishu Tribunal',bio:'Supports women with dower, maintenance, custody and domestic violence protection.',wins:['Obtained full custody for a mother of two (2026)','Recovered unpaid dower and 2 years of maintenance (2026)','Got a protection order within 3 days of filing (2025)']},
 {id:4,name:'Adv. Tanvir Ahmed',cats:['criminal','cyber'],yrs:16,solved:480,win:71,rating:4.6,fee:2500,from:40000,loc:'Supreme Court Bar, Dhaka',courts:'High Court Division, Cyber Tribunal',bio:'Criminal defence and cyber-crime cases, from online fraud to image abuse.',wins:['Won acquittal in a cheating case after a 3-year trial (2026)','Got a harmful fake profile removed and the offender charged (2026)','Quashed a false FIR at the High Court (2025)']},
 {id:5,name:'Adv. Salma Akter',cats:['labour','consumer'],yrs:9,solved:290,win:76,rating:4.7,fee:800,from:15000,loc:'Gazipur Court',courts:'Labour Courts, Consumer Courts',bio:'Represents garment and factory workers and consumers against large sellers.',wins:['Recovered 4 months of unpaid wages for 38 workers (2026)','Won reinstatement for a wrongly terminated supervisor (2026)','Got a full refund and compensation for a faulty appliance (2025)']},
 {id:6,name:'Adv. Rafiqul Islam',cats:['land','family','consumer'],yrs:22,solved:750,win:73,rating:4.5,fee:1800,from:30000,loc:'Sylhet District Court',courts:'Sylhet District Courts, High Court Division',bio:'Long practice in inheritance, land partition and business disputes.',wins:['Partitioned inherited land among 5 heirs without a trial (2026)','Recovered a bounced-cheque amount of BDT 18 lakh (2026)','Settled a family property dispute through mediation (2025)']}
];

/* ---------- State & helpers ---------- */
let ans = {}, flt = 'all', pick = null;
const views = ['home','intake','result','lawyers','bookings'];
const store = {get(){try{return JSON.parse(localStorage.getItem('lu_bookings')||'[]')}catch(e){return []}}, set(v){try{localStorage.setItem('lu_bookings',JSON.stringify(v))}catch(e){}}};
const lab = (k,v) => { const o = (Q.find(q=>q.k===k)||{o:[]}).o.find(x=>x[0]===v); return o ? o[1] : ''; };
function go(v){ views.forEach(x => $('#'+x).hidden = x!==v); if(v==='lawyers') renderLawyers(); if(v==='bookings') renderBookings(); window.scrollTo(0,0); }

/* ---------- Intake ---------- */
function step(i){
  const total = Q.length + 1; $('#intake').innerHTML = '';
  let h = `<div class="prog">Question ${i+1} of ${total}</div><div class="bar"><i style="width:${(i+1)/total*100}%"></i></div>`;
  if(i < Q.length){
    const q = Q[i];
    h += `<h2>${q.t}</h2><div class="opts">${q.o.map(o=>`<button class="opt" data-q="${q.k}" data-v="${o[0]}" data-i="${i}">${esc(o[1])}${o[2]?`<small>${esc(o[2])}</small>`:''}</button>`).join('')}</div>`;
  } else {
    h += `<h2>Describe it in a few words (optional)</h2><label for="note" class="note">This is shared with a lawyer only if you book one.</label><textarea id="note" rows="4" maxlength="500" placeholder="Example: My uncle built a fence on my plot and says it is his."></textarea><p></p><button class="btn big" id="done">See my legal category</button>`;
  }
  if(i>0) h += `<p><button class="link" data-back="${i-1}">Back</button></p>`;
  $('#intake').innerHTML = h; go('intake');
}

/* ---------- Result ---------- */
function result(){
  const c = CATS[ans.cat];
  const L = LAW.filter(l=>l.cats.includes(ans.cat)).sort((a,b)=>b.rating-a.rating);
  const rows = [['Category',c.n],['Urgency',lab('urg',ans.urg)],['Documents',lab('doc',ans.doc)],['Steps taken',lab('stp',ans.stp)],['Your note',ans.note]].filter(r=>r[1]);
  const aid = [...c.aid, ...COMMON_AID];
  $('#result').innerHTML = `
  ${ans.urg==='danger'?`<div class="sos" role="alert"><h3>If you are in danger, call 999 now.</h3><p>${ans.cat==='women'?'For women and children, you can also call 109.':'Get to a safe place first. The steps below can wait.'}</p></div>`:''}
  <div class="res"><div>
    <div class="stamp">Your category</div><h1>${c.n}</h1><p class="lead">${c.d}.</p>
    <div class="panel"><h3>Laws that may apply</h3><ul>${c.laws.map(l=>`<li><b>${l[0]}</b>. ${l[1]}</li>`).join('')}</ul></div>
    <div class="panel"><h3>What to do first</h3><ul>${c.steps.map(s=>`<li>${s}</li>`).join('')}${ans.doc?`<li>${DOCTIP[ans.doc]}</li>`:''}${ans.stp?`<li>${STPTIP[ans.stp]}</li>`:''}</ul></div>
    <div class="panel aid"><h3>Free legal aid and support</h3><ul>${aid.map(a=>`<li>${a}</li>`).join('')}</ul></div>
    <h2>Lawyers for ${c.n.toLowerCase()}</h2>
    <div class="grid">${L.slice(0,3).map(lawyerCard).join('')}</div>
    <p><button class="link" data-flt="${ans.cat}">See all ${L.length} lawyers in this area</button></p>
  </div>
  <aside class="sheet"><div class="stamp">Case sheet</div><dl>${rows.map(r=>`<dt>${r[0]}</dt><dd>${esc(r[1])}</dd>`).join('')}</dl><p></p><button class="btn ghost" data-go="intake">Start over</button></aside></div>`;
  go('result');
}

/* ---------- Lawyers ---------- */
const initials = n => n.replace('Adv. ','').split(' ').map(w=>w[0]).join('');
function lawyerCard(l){
  return `<article class="lc"><header><div class="av" aria-hidden="true">${initials(l.name)}</div><div><h3 style="margin:0">${l.name}</h3><p class="meta">${l.loc}</p></div></header>
  <p class="meta">${l.cats.map(k=>CATS[k].n).join(', ')}</p>
  <p class="meta">${l.yrs} years · ${l.solved} cases solved · ${l.win}% win rate · ${l.rating} rating</p>
  <p><b>${bdt(l.fee)}</b> consultation</p>
  <div class="row"><button class="btn ghost" data-profile="${l.id}">View profile</button><button class="btn" data-book="${l.id}">Book</button></div></article>`;
}
function renderLawyers(){
  $('#filter').innerHTML = [['all','All areas'],...Object.entries(CATS).map(([k,c])=>[k,c.n])].map(f=>`<button class="chip ${flt===f[0]?'on':''}" data-flt="${f[0]}">${f[1]}</button>`).join('');
  const L = LAW.filter(l=>flt==='all'||l.cats.includes(flt));
  $('#lawyerList').innerHTML = L.map(lawyerCard).join('') || '<p>No lawyers in this area yet.</p>';
}
function profile(id){
  const l = LAW.find(x=>x.id==id);
  $('#dlg').innerHTML = `<div class="row" style="justify-content:space-between"><div class="row" style="align-items:center"><div class="av">${initials(l.name)}</div><div><h2 style="margin:0">${l.name}</h2><p class="meta">${l.loc}</p></div></div><button class="link" data-close>Close</button></div>
  <div class="stats"><div><b>${l.yrs}</b><span>years</span></div><div><b>${l.solved}</b><span>cases solved</span></div><div><b>${l.win}%</b><span>win rate</span></div><div><b>${l.rating}</b><span>rating</span></div></div>
  <p>${l.bio}</p><h3>Practice areas</h3><p>${l.cats.map(k=>CATS[k].n).join(', ')}</p>
  <h3>Recent case wins</h3><ul>${l.wins.map(w=>`<li>${w}</li>`).join('')}</ul>
  <h3>Fees</h3><p>Consultation: <b>${bdt(l.fee)}</b><br>Case fees: from <b>${bdt(l.from)}</b>, depending on the case<br>Courts: ${l.courts}</p>
  <button class="btn big" data-book="${l.id}">Book appointment</button>`;
  $('#dlg').showModal();
}

/* ---------- Booking ---------- */
const SLOTS = ['10:00 AM','11:30 AM','3:00 PM','4:30 PM','7:00 PM'];
function book(id){
  const l = LAW.find(x=>x.id==id); pick = {l, slot:''};
  const today = new Date().toISOString().slice(0,10);
  $('#dlg').innerHTML = `<div class="row" style="justify-content:space-between"><h2 style="margin:0">Book ${l.name}</h2><button class="link" data-close>Close</button></div>
  <p class="meta">Consultation fee ${bdt(l.fee)}, paid to the lawyer.</p>
  <form id="bf" novalidate><label for="bd">Date</label><input type="date" id="bd" min="${today}" required>
  <label>Time</label><div class="slots">${SLOTS.map(s=>`<button type="button" class="slot" data-slot="${s}">${s}</button>`).join('')}</div>
  <label for="bm">How to meet</label><select id="bm"><option>At chamber</option><option>Video call</option><option>Phone call</option></select>
  <label for="bn">Your name</label><input id="bn" required autocomplete="name">
  <label for="bp">Phone number</label><input id="bp" type="tel" required autocomplete="tel" placeholder="01XXXXXXXXX">
  <label for="bt">About your case</label><textarea id="bt" rows="3" maxlength="500">${esc(ans.note||(ans.cat?CATS[ans.cat].n:''))}</textarea>
  <p class="err" id="be" role="alert"></p><button class="btn big">Confirm appointment</button></form>`;
  if(!$('#dlg').open) $('#dlg').showModal();
}
function submitBooking(e){
  e.preventDefault();
  const v = id => $('#'+id).value.trim(), err = m => { $('#be').textContent = m; };
  if(!v('bd')) return err('Choose a date.');
  if(!pick.slot) return err('Choose a time.');
  if(!v('bn')) return err('Enter your name.');
  if(!/^(\+?88)?01\d{9}$/.test(v('bp').replace(/[\s-]/g,''))) return err('Enter a valid Bangladeshi mobile number, like 01712345678.');
  const b = {ref:'LU-'+Math.random().toString(36).slice(2,7).toUpperCase(), lawyer:pick.l.name, date:v('bd'), slot:pick.slot, mode:v('bm'), name:v('bn'), phone:v('bp'), note:v('bt')};
  store.set([b,...store.get()]);
  $('#dlg').innerHTML = `<h2>Appointment requested</h2><p>Reference <b>${b.ref}</b>. ${esc(b.lawyer)} on ${esc(b.date)} at ${esc(b.slot)} (${esc(b.mode.toLowerCase())}). The lawyer will confirm by phone.</p><div class="row"><button class="btn" data-go="bookings" data-close>View my appointments</button><button class="btn ghost" data-close>Close</button></div>`;
}
function renderBookings(){
  const B = store.get();
  $('#bookingList').innerHTML = B.length ? B.map(b=>`<div class="panel bk"><div><h3 style="margin:0">${esc(b.lawyer)}</h3><p class="meta">${esc(b.date)} at ${esc(b.slot)} · ${esc(b.mode)} · Ref ${esc(b.ref)}</p></div><button class="link" data-cancel="${esc(b.ref)}">Cancel</button></div>`).join('')
    : '<p>No appointments yet. <button class="link" data-go="lawyers">Find a lawyer</button></p>';
}

/* ---------- Events ---------- */
document.addEventListener('click', e => {
  const t = e.target.closest('button'); if(!t) return; const d = t.dataset;
  if(d.slot){ pick.slot = d.slot; document.querySelectorAll('.slot').forEach(s=>s.classList.toggle('on', s===t)); return; }
  if(d.q){ ans[d.q] = d.v; step(+d.i+1); return; }
  if(d.back !== undefined){ step(+d.back); return; }
  if(t.id==='done'){ ans.note = $('#note').value.trim(); result(); return; }
  if(d.profile){ profile(d.profile); return; }
  if(d.book){ book(d.book); return; }
  if(d.cat){ ans = {cat:d.cat}; result(); return; }
  if(d.flt){ flt = d.flt; if($('#lawyers').hidden) go('lawyers'); else renderLawyers(); return; }
  if(d.cancel){ store.set(store.get().filter(b=>b.ref!==d.cancel)); renderBookings(); return; }
  if(d.close !== undefined) $('#dlg').close();
  if(d.go){ if(d.go==='intake'){ ans = {}; step(0); } else go(d.go); }
});
document.addEventListener('submit', e => { if(e.target.id==='bf') submitBooking(e); });
$('#catChips').innerHTML = Object.entries(CATS).map(([k,c])=>`<button class="chip" data-cat="${k}">${c.n}</button>`).join('');
