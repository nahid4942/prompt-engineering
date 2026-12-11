/**
 * Team Workspace: automatic pipeline (Google Apps Script)
 *
 * Paste this file into the SAME Apps Script project as reminders.gs (it uses
 * the helpers there: cfg_, rest_, kv_, uploadBlob_, downloadBlob_, writeKV_,
 * csPeople_, mailAll_).
 *
 * What it does, each time a new version of the Google Sheet has been imported:
 *   1. applies the recipe chosen in the CS workbench (cleaning rules + steps)
 *   2. runs the recipe's validation checks
 *   3. if every check passes: saves the cleaned data, and publishes it for the
 *      analysts when "Publish automatically" is ticked (otherwise it holds the
 *      data for review); if a check fails: leaves the published data untouched
 *      and emails the CS team which rows failed
 *
 * Turn it on in the CS workbench: Pipeline tab > Automatic pipeline.
 * Run runAutoPipeline() by hand to test. importAndRunPipeline() (reminders.gs)
 * calls it automatically after each changed import.
 *
 * The cleaning code below is the same code the web app uses, so results match.
 */

const PIPE_ROWCAP = 100000;
const PIPE_OPS = { notempty: 'is not empty', positive: 'is positive', gte: 'is at least', lte: 'is at most', between: 'is between', notfuture: 'is a date not in the future', regex: 'matches pattern', oneof: 'is one of', unique: 'is unique' };
const num = function (v) { const s = String(v).replace(/[$,\u20ac\u09f3\s%]/g, ''); return s !== '' && !isNaN(s) ? +s : null; };

// ---------- shared cleaning engine (copied from the web app) ----------

const dd=v=>{const d=new Date(v);return isNaN(d)?null:d.toISOString().slice(0,10)};
const nextM=s=>{let y=+s.slice(0,4),m=+s.slice(5,7)+1;if(m>12){m=1;y++}return y+'-'+String(m).padStart(2,'0')};
function cont(a){const mp=Object.fromEntries(a),out=[],last=a[a.length-1][0];let k=a[0][0];
for(let g=0;g<600&&k<=last;g++){out.push([k,mp[k]]);k=nextM(k)}
const kn=out.filter(x=>x[1]!==undefined).map(x=>x[1]),mean=kn.reduce((s,v)=>s+v,0)/kn.length;
return out.map(x=>[x[0],x[1]===undefined?mean:x[1]])}
function fcore(y,h){const n=y.length,seas=n>=12,mean=y.reduce((s,v)=>s+v,0)/n||1;let S12=Array(12).fill(1);
if(seas){const sum=Array(12).fill(0),cnt=Array(12).fill(0);y.forEach((v,i)=>{sum[i%12]+=v;cnt[i%12]++});S12=sum.map((s,i)=>cnt[i]?s/cnt[i]/mean:1)}
const d=y.map((v,i)=>v/(S12[i%12]||1)),tm=(n-1)/2,dm=d.reduce((s,v)=>s+v,0)/n;let nu=0,de=0;d.forEach((v,i)=>{nu+=(i-tm)*(v-dm);de+=(i-tm)**2});
const b=de?nu/de:0,a=dm-b*tm,fit=y.map((_,i)=>(a+b*i)*S12[i%12]),sig=Math.sqrt(y.reduce((s,v,i)=>s+(v-fit[i])**2,0)/Math.max(n-2,1));
return{fit,sig,seas,pred:Array.from({length:h},(_,k)=>Math.max(0,(a+b*(n+k))*S12[(n+k)%12]))}}
function rfmCalc(R){const m={};let mx='';
R.forEach(r=>{if(!r.cid||!r.dt)return;const c=m[r.cid]=m[r.cid]||{id:r.cid,last:'',f:0,m:0};if(r.dt>c.last)c.last=r.dt;c.f++;c.m+=r.rev;if(r.dt>mx)mx=r.dt});
const L=Object.values(m);if(!L.length)return null;const ref=new Date(mx).getTime()+864e5;
L.forEach(c=>{c.r=Math.round((ref-new Date(c.last).getTime())/864e5)});
const so=k=>L.map(c=>c[k]).sort((a,b)=>a-b),rs=so('r'),fs=so('f'),ms=so('m');
const pc=(s,v)=>{let lo=0,hi=s.length;while(lo<hi){const k=(lo+hi)>>1;if(s[k]<v)lo=k+1;else hi=k}let j=lo;while(j<s.length&&s[j]===v)j++;return(lo+j)/2/s.length},sc=p=>Math.min(5,Math.floor(p*5)+1);
L.forEach(c=>{c.R=6-sc(pc(rs,c.r));c.F=sc(pc(fs,c.f));c.M=sc(pc(ms,c.m));
c.seg=c.R>=4&&c.F>=4?'Champions':c.F>=4?'Loyal':c.R>=4&&c.F<=2?'New and promising':c.R<=2&&c.F>=3?'At risk':c.R<=2?'Lost':'Need attention'});
return{L,ref:new Date(ref).toISOString().slice(0,10)}}
function qscore(D){const n=D.r.length;if(!n)return null;let empty=0,cells=0;
D.r.forEach(r=>r.forEach(v=>{cells++;if(String(v).trim()==='')empty++}));
const s=new Set();let dup=0;D.r.forEach(r=>{const k=r.map(v=>String(v).trim()).join('\u0001').toLowerCase();if(s.has(k))dup++;else s.add(k)});
let bad=0,tot=0;
D.h.forEach((h,i)=>{const ne=D.r.map(r=>String(r[i])).filter(v=>v.trim()!=='');if(!ne.length)return;tot+=ne.length;
if(ne.filter(v=>num(v)!==null).length/ne.length>=.8)bad+=ne.filter(v=>num(v)===null||v!==String(num(v))).length;
else{const g={};ne.forEach(v=>{const k=v.trim().toLowerCase();g[k]=g[k]||{};g[k][v]=(g[k][v]||0)+1});for(const k in g){const vs=Object.values(g[k]);bad+=vs.reduce((a,b)=>a+b,0)-Math.max(...vs)}}});
const comp=100*(1-empty/cells),uniq=100*(1-dup/n),cons=tot?100*(1-bad/tot):100;
return{comp:Math.round(comp),uniq:Math.round(uniq),cons:Math.round(cons),score:Math.round(.4*comp+.3*uniq+.3*cons)}}
function sqlTable(D){const used={},cols=D.h.map((h,i)=>{let n=h.replace(/[^A-Za-z0-9_]+/g,'_').replace(/^_+|_+$/g,'')||'col'+(i+1);if(/^\d/.test(n))n='c_'+n;while(used[n])n+='_';used[n]=1;return n});
const numc=D.h.map((h,i)=>{const ne=D.r.map(r=>r[i]).filter(v=>String(v).trim()!=='');return ne.length>0&&ne.filter(v=>num(v)!==null).length/ne.length>=.8});
return{cols,numc,rows:D.r.map(r=>{const o={};cols.forEach((c,i)=>{o[c]=numc[i]?num(r[i]):r[i]});return o})}}
const SQLDENY=/\b(into|insert|update|delete|drop|create|alter|attach|http|https|csv\s*\(|json\s*\(|xlsx\s*\(|xls\s*\(|txt\s*\(|tab\s*\(|file\s*\()/i;

const median=a=>{const s=a.slice().sort((x,y)=>x-y),n=s.length;return n?(n%2?s[(n-1)/2]:(s[n/2-1]+s[n/2])/2):0};
const quant=(s,p)=>{const i=(s.length-1)*p,lo=Math.floor(i),hi=Math.ceil(i);return s[lo]+(s[hi]-s[lo])*(i-lo)};
const kindOf=(D,i)=>{const ne=D.r.map(r=>String(r[i]).trim()).filter(v=>v!=='');if(!ne.length)return'text';
if(ne.filter(v=>num(v)!==null).length/ne.length>=.8)return'number';
if(ne.filter(v=>/\d/.test(v)&&/[-\/.]/.test(v)&&(dd(v)!==null||/^\d{1,2}[\/.-]\d{1,2}[\/.-]\d{2,4}/.test(v))).length/ne.length>=.8)return'date';return'text'};
const pdate=(v,mode)=>{v=String(v).trim();if(mode==='dmy'){const m=v.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})/);if(m){const y=m[3].length===2?'20'+m[3]:m[3];return y+'-'+m[2].padStart(2,'0')+'-'+m[1].padStart(2,'0')}return null}return dd(v)};
const RC=()=>typeof ROWCAP!=='undefined'?ROWCAP:5000;
function joinSets(A,B,ka,kb,type,bn){const ia=A.h.indexOf(ka),ib=B.h.indexOf(kb);if(ia<0||ib<0)throw new Error('Choose a join column in both datasets.');
const nk=v=>String(v).trim().toLowerCase(),mp={};B.r.forEach(r=>{const k=nk(r[ib]);if(k!=='')(mp[k]=mp[k]||[]).push(r)});
const bi=B.h.map((h,i)=>i).filter(i=>i!==ib),h=A.h.concat(bi.map(i=>A.h.includes(B.h[i])?B.h[i]+' ('+bn+')':B.h[i])),out=[];let matched=0,un=0;
for(const r of A.r){const ms=mp[nk(r[ia])];if(ms){matched++;for(const m of ms){out.push(r.concat(bi.map(i=>m[i])));if(out.length>=RC())break}}else{un++;if(type==='left')out.push(r.concat(bi.map(()=>'')))}if(out.length>=RC())break}
return{h,r:out,matched,unmatched:un}}
function cleanRun(R,rl){rl=rl||{};const log=[],h=R.h.slice();let tr=0;
let rows=R.r.map(r=>r.map(v=>{const t=String(v).trim().replace(/\s+/g,' ');if(t!==v)tr++;return t}));if(tr)log.push('Trimmed extra spaces in '+tr+' cells');
if(rl._dd!==false){const seen=new Set(),n1=rows.length;rows=rows.filter(r=>{const k=r.join('\u0001').toLowerCase();if(seen.has(k))return false;seen.add(k);return true});if(n1-rows.length)log.push('Removed '+(n1-rows.length)+' duplicate rows')}
const drop=new Set(),extra=[];
R.h.forEach((c,i)=>{const o=rl[c]||{},kd=kindOf({r:rows},i);
if(kd==='number'){let cv=0,f=0;rows.forEach(r=>{const x=num(r[i]);if(x!==null&&r[i]!==String(x)){r[i]=String(x);cv++}});if(cv)log.push('Converted '+cv+' cells in "'+c+'" to plain numbers');
const vals=rows.map(r=>num(r[i])).filter(x=>x!==null),fl=o.fill||'auto';
if(fl!=='keep'){const fv=fl==='mean'?vals.reduce((a,b)=>a+b,0)/(vals.length||1):fl==='zero'?0:median(vals),fs=String(Math.round(fv*100)/100);rows.forEach(r=>{if(num(r[i])===null){r[i]=fs;f++}});if(f)log.push('Filled '+f+' missing values in "'+c+'" with '+(fl==='mean'?'the mean':fl==='zero'?'zero':'the median')+' ('+fs+')')}
const ov=o.out||'none';
if(ov!=='none'){const s=rows.map(r=>num(r[i])).filter(x=>x!==null).sort((a,b)=>a-b);
if(s.length>3){const q1=quant(s,.25),q3=quant(s,.75),lo=q1-1.5*(q3-q1),hi=q3+1.5*(q3-q1);let cnt=0;
if(ov==='flag'){const col=rows.map(r=>{const x=num(r[i]),b=x!==null&&(x<lo||x>hi);if(b)cnt++;return b?'outlier':''});extra.push([c+' (outlier)',col])}
else rows.forEach((r,ri)=>{const x=num(r[i]);if(x===null)return;if(x<lo||x>hi){cnt++;if(ov==='cap')r[i]=String(Math.round(Math.min(hi,Math.max(lo,x))*100)/100);else drop.add(ri)}});
if(cnt)log.push((ov==='flag'?'Flagged ':ov==='cap'?'Capped ':'Removed rows with ')+cnt+' outlier'+(cnt>1?'s':'')+' in "'+c+'" (outside '+Math.round(lo)+' to '+Math.round(hi)+')')}}}
else{if(kd==='date'&&(o.date||'iso')!=='keep'){let cv=0;rows.forEach(r=>{if(r[i]==='')return;const p=pdate(r[i],o.date);if(p&&p!==r[i]){r[i]=p;cv++}});if(cv)log.push('Standardized '+cv+' dates in "'+c+'" to YYYY-MM-DD')}
const fl=o.fill||(kd==='date'?'keep':'auto');
if(fl!=='keep'){const cnt={};rows.forEach(r=>{if(r[i]!=='')cnt[r[i]]=(cnt[r[i]]||0)+1});const top=Object.entries(cnt).sort((a,b)=>b[1]-a[1])[0],fv=fl==='mode'&&top?top[0]:fl==='zero'?'0':'Unknown';let f=0;rows.forEach(r=>{if(r[i]===''){r[i]=fv;f++}});if(f)log.push('Filled '+f+' empty cells in "'+c+'" with "'+fv+'"')}
if(kd==='text'){const g={};rows.forEach(r=>{const k=r[i].toLowerCase();g[k]=g[k]||{};g[k][r[i]]=(g[k][r[i]]||0)+1});const best={};for(const k in g)best[k]=Object.entries(g[k]).sort((a,b)=>b[1]-a[1])[0][0];let cs=0;rows.forEach(r=>{const b=best[r[i].toLowerCase()];if(b!==r[i]){r[i]=b;cs++}});if(cs)log.push('Standardized capitalization in '+cs+' cells of "'+c+'"')}}});
if(drop.size){rows=rows.filter((r,ri)=>!drop.has(ri));extra.forEach(x=>{x[1]=x[1].filter((v,ri)=>!drop.has(ri))})}
extra.forEach(x=>{h.push(x[0]);rows.forEach((r,ri)=>r.push(x[1][ri]))});
return{h,r:rows,log:log.length?log:['No issues found: the data was already clean']}}
function profCol(D,i){const raw=D.r.map(r=>String(r[i]).trim()),ne=raw.filter(v=>v!==''),kd=kindOf(D,i),cnt={};ne.forEach(v=>{cnt[v]=(cnt[v]||0)+1});
const o={name:D.h[i],kind:kd,n:raw.length,missing:raw.length-ne.length,distinct:Object.keys(cnt).length,top:Object.entries(cnt).sort((a,b)=>b[1]-a[1]).slice(0,5)};
if(kd==='number'){const s=ne.map(num).filter(x=>x!==null).sort((a,b)=>a-b);if(s.length){const q1=quant(s,.25),q3=quant(s,.75),lo=q1-1.5*(q3-q1),hi=q3+1.5*(q3-q1),mean=s.reduce((a,b)=>a+b,0)/s.length,mn=s[0],mx=s[s.length-1],bins=Array(10).fill(0);
s.forEach(v=>{bins[mx===mn?0:Math.min(9,Math.floor((v-mn)/(mx-mn)*10))]++});
o.num={min:mn,q1,med:quant(s,.5),mean,q3,max:mx,sd:Math.sqrt(s.reduce((a,b)=>a+(b-mean)**2,0)/s.length),bins,out:s.filter(v=>v<lo||v>hi).length,lo,hi}}}
return o}
function runChecks(D,ck){const today=new Date().toISOString().slice(0,10);
return ck.map((k,ci)=>{const i=D.h.indexOf(k.col),bad=[],seen={};if(i<0)return{ci,fail:0,rows:[],miss:true};
D.r.forEach((r,ri)=>{const v=String(r[i]).trim(),x=num(v);let ok=true;
switch(k.op){case'notempty':ok=v!=='';break;case'positive':ok=x!==null&&x>0;break;case'gte':ok=x!==null&&x>=num(k.a);break;case'lte':ok=x!==null&&x<=num(k.a);break;case'between':ok=x!==null&&x>=num(k.a)&&x<=num(k.b);break;
case'notfuture':{const d=dd(v);ok=d!==null&&d<=today;break}
case'regex':try{ok=new RegExp(k.a).test(v)}catch(z){ok=true}break;
case'oneof':ok=String(k.a).split(',').map(s=>s.trim().toLowerCase()).includes(v.toLowerCase());break;
case'unique':ok=!(v in seen);seen[v]=1;break}
if(!ok)bad.push({row:ri+1,val:v})});
return{ci,fail:bad.length,rows:bad.slice(0,8)}})}
function solve(A,b){const n=b.length;for(let i=0;i<n;i++){let p=i;for(let r=i+1;r<n;r++)if(Math.abs(A[r][i])>Math.abs(A[p][i]))p=r;[A[i],A[p]]=[A[p],A[i]];[b[i],b[p]]=[b[p],b[i]];const d=A[i][i]||1e-12;for(let r=i+1;r<n;r++){const f=A[r][i]/d;for(let c=i;c<n;c++)A[r][c]-=f*A[i][c];b[r]-=f*b[i]}}
const x=Array(n).fill(0);for(let i=n-1;i>=0;i--){let s=b[i];for(let c=i+1;c<n;c++)s-=A[i][c]*x[c];x[i]=s/(A[i][i]||1e-12)}return x}
function linReg(X,y){const p=X[0].length+1,A=Array.from({length:p},()=>Array(p).fill(0)),b=Array(p).fill(0);
X.forEach((r,k)=>{const v=[1].concat(r);for(let i=0;i<p;i++){b[i]+=v[i]*y[k];for(let j=0;j<p;j++)A[i][j]+=v[i]*v[j]}});for(let i=1;i<p;i++)A[i][i]+=1e-6;return solve(A,b)}
const lpred=(w,r)=>w[0]+r.reduce((s,v,i)=>s+v*w[i+1],0);
function regMetrics(y,p){const n=y.length,m=y.reduce((a,b)=>a+b,0)/n,sse=y.reduce((s,v,i)=>s+(v-p[i])**2,0),sst=y.reduce((s,v)=>s+(v-m)**2,0)||1;return{r2:1-sse/sst,rmse:Math.sqrt(sse/n),mae:y.reduce((s,v,i)=>s+Math.abs(v-p[i]),0)/n}}
function stdz(X){const d=X[0].length,mu=Array(d).fill(0),sd=Array(d).fill(0);X.forEach(r=>r.forEach((v,j)=>{mu[j]+=v/X.length}));X.forEach(r=>r.forEach((v,j)=>{sd[j]+=(v-mu[j])**2/X.length}));const s=sd.map(v=>Math.sqrt(v)||1);return{Z:X.map(r=>r.map((v,j)=>(v-mu[j])/s[j])),mu,s}}
function kmeans(Z,k){let seed=7;const rnd=()=>(seed=(seed*1664525+1013904223)%4294967296)/4294967296,dist=(a,b)=>a.reduce((s,v,j)=>s+(v-b[j])**2,0);
const C=[Z[Math.floor(rnd()*Z.length)].slice()];while(C.length<k){const d=Z.map(z=>Math.min(...C.map(c=>dist(z,c)))),t=d.reduce((a,b)=>a+b,0);let r=rnd()*t,i=0;while(i<Z.length-1&&(r-=d[i])>0)i++;C.push(Z[i].slice())}
const lab=Array(Z.length).fill(0);
for(let it=0;it<60;it++){let ch=false;Z.forEach((z,i)=>{let b=0,bd=1e18;C.forEach((c,ci)=>{const q=dist(z,c);if(q<bd){bd=q;b=ci}});if(lab[i]!==b){lab[i]=b;ch=true}});
C.forEach((c,ci)=>{const m=Z.filter((z,i)=>lab[i]===ci);if(m.length)c.forEach((_,j)=>{c[j]=m.reduce((s,z)=>s+z[j],0)/m.length})});if(!ch)break}
return{lab,C}}
function silh(Z,lab,k){const step=Math.max(1,Math.floor(Z.length/400)),idx=[];for(let i=0;i<Z.length;i+=step)idx.push(i);const dist=(a,b)=>Math.sqrt(a.reduce((s,v,j)=>s+(v-b[j])**2,0));let tot=0,cnt=0;
idx.forEach(i=>{const a=Array(k).fill(0),c=Array(k).fill(0);idx.forEach(j=>{if(j===i)return;a[lab[j]]+=dist(Z[i],Z[j]);c[lab[j]]++});const own=c[lab[i]]?a[lab[i]]/c[lab[i]]:0;let nb=1e18;for(let q=0;q<k;q++)if(q!==lab[i]&&c[q])nb=Math.min(nb,a[q]/c[q]);if(nb===1e18)return;tot+=(nb-own)/Math.max(own,nb,1e-12);cnt++});return cnt?tot/cnt:0}
function logit(Z,y){const d=Z[0].length,w=Array(d+1).fill(0);for(let it=0;it<500;it++){const g=Array(d+1).fill(0);Z.forEach((z,i)=>{const p=1/(1+Math.exp(-(w[0]+z.reduce((s,v,j)=>s+v*w[j+1],0)))),q=p-y[i];g[0]+=q;z.forEach((v,j)=>{g[j+1]+=q*v})});for(let j=0;j<=d;j++)w[j]-=.3*(g[j]/Z.length+(j?.001*w[j]:0))}return w}
const lprob=(w,z)=>1/(1+Math.exp(-(w[0]+z.reduce((s,v,j)=>s+v*w[j+1],0))));
function churnData(R,hz){let mx='';R.forEach(r=>{if(r.dt&&r.dt>mx)mx=r.dt});const cut=new Date(mx).getTime()-hz*864e5,m={};
R.forEach(r=>{if(!r.cid||!r.dt)return;const t=new Date(r.dt).getTime(),c=m[r.cid]=m[r.cid]||{id:r.cid,pre:[],post:0};if(t<=cut)c.pre.push([t,r.rev]);else c.post++});
const L=Object.values(m).filter(c=>c.pre.length),X=L.map(c=>{const ts=c.pre.map(p=>p[0]),last=Math.max(...ts),first=Math.min(...ts);return[(cut-last)/864e5,c.pre.length,c.pre.reduce((s,p)=>s+p[1],0),(cut-first)/864e5]});
return{L,X,y:L.map(c=>c.post?0:1),cut:new Date(cut).toISOString().slice(0,10)}}

const truthy=v=>v===true||(typeof v==='number'&&v!==0&&!isNaN(v))||(typeof v==='string'&&v!==''&&v.toLowerCase()!=='false');
const num2=v=>{if(typeof v==='number')return v;const n=num(v);return n===null?NaN:n};
const dpar=v=>pdate(v,'auto');
const FN={year:v=>{const d=dpar(v);return d?+d.slice(0,4):''},month:v=>{const d=dpar(v);return d?+d.slice(5,7):''},day:v=>{const d=dpar(v);return d?+d.slice(8,10):''},ym:v=>{const d=dpar(v);return d?d.slice(0,7):''},
quarter:v=>{const d=dpar(v);return d?'Q'+Math.ceil(+d.slice(5,7)/3):''},weekday:v=>{const d=dpar(v);return d?['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'][new Date(d).getUTCDay()]:''},
days:(a,b)=>{const x=dpar(a),y=dpar(b);return x&&y?Math.round((new Date(y)-new Date(x))/864e5):''},
round:(x,n)=>{const f=Math.pow(10,n||0);return Math.round(num2(x)*f)/f},abs:x=>Math.abs(num2(x)),min:(...a)=>Math.min(...a.map(num2)),max:(...a)=>Math.max(...a.map(num2)),
'if':(c,a,b)=>truthy(c)?a:b,concat:(...a)=>a.join(''),upper:x=>String(x).toUpperCase(),lower:x=>String(x).toLowerCase(),trim:x=>String(x).trim(),len:x=>String(x).length,
contains:(s,t)=>String(s).toLowerCase().includes(String(t).toLowerCase()),isblank:x=>x===''||x===null||x===undefined,
band:(x,...b)=>{const v=num2(x);if(isNaN(v))return'';const s=b.map(num2).sort((p,q)=>p-q);if(v<s[0])return'<'+s[0];for(let i=0;i<s.length;i++){if(i===s.length-1)return s[i]+'+';if(v<s[i+1])return s[i]+'-'+(s[i+1]-1)}return''}};
function tokenize(s){const t=[];let i=0;while(i<s.length){const c=s[i];if(/\s/.test(c)){i++;continue}
if(c==='['){const j=s.indexOf(']',i);if(j<0)throw new Error('Missing ] in the formula');t.push({k:'col',v:s.slice(i+1,j).trim()});i=j+1;continue}
if(c==='"'||c==="'"){let j=i+1,v='';while(j<s.length&&s[j]!==c){v+=s[j];j++}if(j>=s.length)throw new Error('Missing closing quote in the formula');t.push({k:'str',v});i=j+1;continue}
if(/[0-9.]/.test(c)){let j=i;while(j<s.length&&/[0-9.]/.test(s[j]))j++;t.push({k:'num',v:parseFloat(s.slice(i,j))});i=j;continue}
if(/[A-Za-z_]/.test(c)){let j=i;while(j<s.length&&/[A-Za-z0-9_]/.test(s[j]))j++;t.push({k:'id',v:s.slice(i,j).toLowerCase()});i=j;continue}
const two=s.substr(i,2);if(['<=','>=','!=','<>','==','&&','||'].includes(two)){t.push({k:'op',v:two});i+=2;continue}
if('+-*/%(),<>='.includes(c)){t.push({k:'op',v:c});i++;continue}
throw new Error('Unexpected character "'+c+'" in the formula')}return t}
function compileExpr(src,headers){const toks=tokenize(src);let p=0;const hi=headers.map(h=>h.toLowerCase()),peek=()=>toks[p],take=()=>toks[p++],isOp=v=>peek()&&peek().k==='op'&&peek().v===v,isId=v=>peek()&&peek().k==='id'&&peek().v===v;
function primary(){const t=take();if(!t)throw new Error('The formula ends too early');
if(t.k==='num')return()=>t.v;if(t.k==='str')return()=>t.v;
if(t.k==='col'){const i=hi.indexOf(t.v.toLowerCase());if(i<0)throw new Error('No column named "'+t.v+'"');return r=>{const v=r[i];if(v===undefined||String(v).trim()==='')return'';const n=num(v);return n!==null?n:v}}
if(t.k==='id'){if(t.v==='true')return()=>true;if(t.v==='false')return()=>false;
if(isOp('(')){take();const args=[];if(!isOp(')')){args.push(or());while(isOp(',')){take();args.push(or())}}if(!isOp(')'))throw new Error('Missing ) after '+t.v);take();const f=FN[t.v];if(!f)throw new Error('Unknown function "'+t.v+'"');return r=>f(...args.map(a=>a(r)))}
throw new Error('Unknown word "'+t.v+'". Put column names in [square brackets]')}
if(t.k==='op'&&t.v==='('){const e=or();if(!isOp(')'))throw new Error('Missing )');take();return e}
if(t.k==='op'&&t.v==='-'){const e=primary();return r=>-num2(e(r))}
throw new Error('Unexpected "'+t.v+'" in the formula')}
function mul(){let l=primary();while(isOp('*')||isOp('/')||isOp('%')){const o=take().v,q=primary(),a=l;l=r=>{const x=num2(a(r)),y=num2(q(r));return o==='*'?x*y:o==='/'?(y===0?NaN:x/y):x%y}}return l}
function add(){let l=mul();while(isOp('+')||isOp('-')){const o=take().v,q=mul(),a=l;l=r=>{const x=a(r),y=q(r);if(o==='+'&&((typeof x==='string'&&isNaN(num2(x)))||(typeof y==='string'&&isNaN(num2(y)))))return String(x)+String(y);const nx=num2(x),ny=num2(y);return o==='+'?nx+ny:nx-ny}}return l}
function cmp(){let l=add();while(peek()&&peek().k==='op'&&['<','>','<=','>=','=','==','!=','<>'].includes(peek().v)){const o=take().v,q=add(),a=l;l=r=>{let x=a(r),y=q(r);const nx=num2(x),ny=num2(y);if(!isNaN(nx)&&!isNaN(ny)&&x!==''&&y!==''){x=nx;y=ny}else{x=String(x).toLowerCase();y=String(y).toLowerCase()}
switch(o){case'<':return x<y;case'>':return x>y;case'<=':return x<=y;case'>=':return x>=y;case'=':case'==':return x===y;default:return x!==y}}}return l}
function not(){if(isId('not')){take();const e=not();return r=>!truthy(e(r))}return cmp()}
function and(){let l=not();while(isId('and')||isOp('&&')){take();const q=not(),a=l;l=r=>truthy(a(r))&&truthy(q(r))}return l}
function or(){let l=and();while(isId('or')||isOp('||')){take();const q=and(),a=l;l=r=>truthy(a(r))||truthy(q(r))}return l}
const f=or();if(p<toks.length)throw new Error('Unexpected "'+toks[p].v+'" in the formula');return f}
const fmtVal=v=>{if(v===undefined||v===null)return'';if(typeof v==='number')return isFinite(v)?String(Math.round(v*1e6)/1e6):'';if(typeof v==='boolean')return v?'true':'false';return String(v)};
function applySteps(D,steps,cap){cap=cap||5000;let h=D.h.slice(),r=D.r.map(x=>x.slice());const log=[];
for(const s of steps||[]){try{const ci=c=>{const i=h.indexOf(c);if(i<0)throw new Error('No column "'+c+'"');return i};
switch(s.op){
case'derive':{const f=compileExpr(s.expr,h),vals=r.map(row=>fmtVal(f(row)));let i=h.indexOf(s.name);if(i<0){h.push(s.name);r.forEach((row,k)=>row.push(vals[k]))}else r.forEach((row,k)=>{row[i]=vals[k]});log.push('Added column "'+s.name+'" = '+s.expr);break}
case'rename':{h[ci(s.from)]=s.to;log.push('Renamed "'+s.from+'" to "'+s.to+'"');break}
case'drop':{const i=ci(s.col);h.splice(i,1);r.forEach(row=>row.splice(i,1));log.push('Dropped column "'+s.col+'"');break}
case'type':{const i=ci(s.col);let bad=0;r.forEach(row=>{const v=String(row[i]).trim();if(v==='')return;if(s.to==='number'){const n=num(v);if(n===null){row[i]='';bad++}else row[i]=String(n)}else if(s.to==='date'){const d=pdate(v,s.fmt||'auto');if(!d){row[i]='';bad++}else row[i]=d}});log.push('Changed "'+s.col+'" to '+s.to+(bad?' ('+bad+' values could not be converted and were emptied)':''));break}
case'filter':{const f=compileExpr(s.expr,h),n=r.length;r=r.filter(row=>truthy(f(row)));log.push('Kept rows where '+s.expr+': removed '+(n-r.length)+' of '+n+' rows');break}
case'merge':{const i=ci(s.col);let c=0;r.forEach(row=>{const m=s.map[row[i]];if(m!==undefined&&m!==row[i]){row[i]=m;c++}});log.push('Merged near-duplicate values in "'+s.col+'": '+c+' cells updated');break}
case'pivot':{const ii=ci(s.index),cj=ci(s.col),vi=s.val?ci(s.val):-1,colv=[...new Set(r.map(x=>x[cj]))].sort().slice(0,40),m={};
r.forEach(row=>{const k=row[ii];m[k]=m[k]||{};(m[k][row[cj]]=m[k][row[cj]]||[]).push(vi>=0?(num(row[vi])||0):1)});
const ag=a=>s.agg==='count'?a.length:s.agg==='avg'?a.reduce((x,y)=>x+y,0)/a.length:a.reduce((x,y)=>x+y,0);
r=Object.keys(m).sort().map(k=>[k].concat(colv.map(c=>m[k][c]?fmtVal(ag(m[k][c])):'0')));h=[s.index].concat(colv);log.push('Pivoted: rows by "'+s.index+'", columns by "'+s.col+'" ('+(s.agg||'sum')+')');break}
case'unpivot':{const cols=s.cols.map(ci),keep=h.map((x,i)=>i).filter(i=>!cols.includes(i)),out=[];
outer:for(const row of r){for(const c of cols){out.push(keep.map(i=>row[i]).concat([h[c],row[c]]));if(out.length>=cap)break outer}}
h=keep.map(i=>h[i]).concat([s.name||'variable',s.value||'value']);r=out;log.push('Unpivoted '+cols.length+' columns into "'+(s.name||'variable')+'" and "'+(s.value||'value')+'"');break}
default:throw new Error('unknown step')}}catch(err){throw new Error('Step "'+s.op+'": '+err.message)}}
return{h,r,log}}
const STOPW=new Set(['ltd','limited','inc','co','company','corp','corporation','llc','pvt','pte','the','and','of']);
const normKey=s=>String(s).toLowerCase().replace(/[^a-z0-9\u0980-\u09ff ]+/g,' ').split(/\s+/).filter(w=>w&&!STOPW.has(w)).map(w=>w.length>3&&w.endsWith('s')?w.slice(0,-1):w).join(' ');
function lev(a,b){const m=a.length,n=b.length;let p=Array.from({length:n+1},(_,j)=>j);for(let i=1;i<=m;i++){const c=[i];for(let j=1;j<=n;j++)c[j]=Math.min(p[j]+1,c[j-1]+1,p[j-1]+(a[i-1]===b[j-1]?0:1));p=c}return p[n]}
function fuzzyClusters(counts,thr){const vals=Object.keys(counts).map(v=>({v,c:counts[v],k:normKey(v)})).filter(x=>x.k).sort((a,b)=>a.k<b.k?-1:a.k>b.k?1:0),par=vals.map((_,i)=>i),f=i=>par[i]===i?i:(par[i]=f(par[i]));
for(let i=0;i<vals.length;i++)for(let j=i+1;j<vals.length&&j<i+80;j++){const a=vals[i].k,b=vals[j].k;if(b[0]!==a[0])break;if(a===b){par[f(j)]=f(i);continue}const L=Math.max(a.length,b.length);if(Math.abs(a.length-b.length)/L>1-thr)continue;if(1-lev(a,b)/L>=thr)par[f(j)]=f(i)}
const g={};vals.forEach((x,i)=>{(g[f(i)]=g[f(i)]||[]).push(x)});
return Object.values(g).filter(a=>a.length>1).map(a=>{a.sort((x,y)=>y.c-x.c||x.v.length-y.v.length);return{canon:a[0].v,members:a.map(x=>({v:x.v,c:x.c}))}}).sort((a,b)=>b.members.length-a.members.length)}
function fnv(s){let h=2166136261;for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619)}return(h>>>0).toString(36)}
function maskData(D,dict){const idx=[];D.h.forEach((c,i)=>{const p=dict&&dict[c]&&dict[c].priv;if(p)idx.push([i,p])});if(!idx.length)return D;
return{h:D.h,r:D.r.map(row=>{const x=row.slice();idx.forEach(q=>{const v=String(x[q[0]]);if(v!=='')x[q[0]]=q[1]==='mask'?'\u2022\u2022\u2022\u2022\u2022':'P-'+fnv(v.toLowerCase())});return x})}}
function toCSV(D){const q=v=>{v=String(v);return /[",\n\r]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v};return[D.h.map(q).join(',')].concat(D.r.map(r=>r.map(q).join(','))).join('\r\n')}
function design(D,target,feats){const ti=D.h.indexOf(target),info=feats.map(f=>{const i=D.h.indexOf(f);if(kindOf(D,i)==='number')return{i,name:f,cat:false};const cnt={};D.r.forEach(r=>{cnt[r[i]]=(cnt[r[i]]||0)+1});const lv=Object.entries(cnt).sort((a,b)=>b[1]-a[1]).slice(0,9).map(x=>x[0]);return{i,name:f,cat:true,levels:lv.slice(1)}}),names=[];
info.forEach(f=>{if(f.cat)f.levels.forEach(l=>names.push(f.name+' = '+l));else names.push(f.name)});
const X=[],y=[],ri=[];D.r.forEach((r,k)=>{const t=num(r[ti]);if(t===null)return;const row=[];let ok=true;info.forEach(f=>{if(f.cat)f.levels.forEach(l=>row.push(r[f.i]===l?1:0));else{const v=num(r[f.i]);if(v===null)ok=false;row.push(v)}});if(ok){X.push(row);y.push(t);ri.push(k)}});return{X,y,ri,names}}
function cvReg(X,y,k){const n=X.length,pred=Array(n).fill(0),r2s=[];for(let f=0;f<k;f++){const tr=[],te=[];for(let i=0;i<n;i++)(i%k===f?te:tr).push(i);const w=linReg(tr.map(i=>X[i]),tr.map(i=>y[i]));te.forEach(i=>{pred[i]=lpred(w,X[i])});r2s.push(regMetrics(te.map(i=>y[i]),te.map(i=>pred[i])).r2)}
const m=regMetrics(y,pred),mean=r2s.reduce((a,b)=>a+b,0)/k;return{pred,m,mean,sd:Math.sqrt(r2s.reduce((a,b)=>a+(b-mean)**2,0)/k)}}
function cvChurn(X,y,k){const n=X.length,pred=Array(n).fill(0),f1s=[],accs=[];
for(let f=0;f<k;f++){const tr=[],te=[];for(let i=0;i<n;i++)(i%k===f?te:tr).push(i);const{Z,mu,s}=stdz(tr.map(i=>X[i])),w=logit(Z,tr.map(i=>y[i]));te.forEach(i=>{pred[i]=lprob(w,X[i].map((v,j)=>(v-mu[j])/s[j]))});
const pb=te.map(i=>pred[i]>=.5?1:0),yt=te.map(i=>y[i]),tp=pb.filter((p,i)=>p&&yt[i]).length,fp=pb.filter((p,i)=>p&&!yt[i]).length,fn=pb.filter((p,i)=>!p&&yt[i]).length;f1s.push(2*tp/(2*tp+fp+fn||1));accs.push(pb.filter((p,i)=>p===yt[i]).length/te.length)}
const st=a=>{const m=a.reduce((x,z)=>x+z,0)/a.length;return{m,sd:Math.sqrt(a.reduce((x,z)=>x+(z-m)**2,0)/a.length)}};return{pred,f1:st(f1s),acc:st(accs)}}
function churnData2(R,hz){let mx='';R.forEach(r=>{if(r.dt&&r.dt>mx)mx=r.dt});const cut=new Date(mx).getTime()-hz*864e5,m={};
R.forEach(r=>{if(!r.cid||!r.dt)return;const t=new Date(r.dt).getTime(),c=m[r.cid]=m[r.cid]||{id:r.cid,pre:[],post:0};if(t<=cut)c.pre.push([t,r.rev,r.cat]);else c.post++});
const L=Object.values(m).filter(c=>c.pre.length),hasCat=R.some(r=>r.cat!==undefined),cnt={};
L.forEach(c=>{if(!hasCat)return;const k={};c.pre.forEach(p=>{k[p[2]]=(k[p[2]]||0)+1});c.cat=Object.entries(k).sort((a,b)=>b[1]-a[1])[0][0];cnt[c.cat]=(cnt[c.cat]||0)+1});
const lv=Object.entries(cnt).sort((a,b)=>b[1]-a[1]).slice(0,7).map(x=>x[0]).slice(1);
const names=['Days since last order','Orders','Total spend','Days since first order'].concat(lv.map(l=>'Category = '+l));
const X=L.map(c=>{const ts=c.pre.map(p=>p[0]),last=Math.max(...ts),first=Math.min(...ts);return[(cut-last)/864e5,c.pre.length,c.pre.reduce((s,p)=>s+p[1],0),(cut-first)/864e5].concat(lv.map(l=>c.cat===l?1:0))});
return{L,X,names,y:L.map(c=>c.post?0:1),cut:new Date(cut).toISOString().slice(0,10)}}
function fcBacktest(y,h){const n=y.length;if(n<h+6)return null;const tr=y.slice(0,n-h),act=y.slice(n-h),mape=p=>act.reduce((s,v,i)=>s+Math.abs(v-p[i])/Math.max(v,1),0)/h*100,
naive=act.map((v,i)=>n-h+i-12>=0?y[n-h+i-12]:tr[tr.length-1]),mean=Array(h).fill(tr.reduce((a,b)=>a+b,0)/tr.length);return{trend:mape(fcore(tr,h).pred),naive:mape(naive),mean:mape(mean)}}

// ---------- pipeline ----------
function pipeRecord_(auto, runRow, lastRun) {
  const runs = kv_('runs') || [];
  runs.unshift(runRow);
  writeKV_('runs', runs.slice(0, 60));
  writeKV_('auto', Object.assign({}, auto, { lastRun: lastRun }));
}

function pipeFail_(message, auto, extra) {
  const stamp = new Date().toISOString().slice(0, 16).replace('T', ' ');
  pipeRecord_(auto || {}, { w: new Date().toISOString(), u: 'Automatic pipeline', a: 'FAILED: ' + message.slice(0, 80), i: 0, o: 0 }, 'FAILED ' + stamp + ': ' + message.slice(0, 120));
  mailAll_(csPeople_(), 'Automatic pipeline failed', message + (extra ? '\n\n' + extra : '') + '\n\nThe published data was not changed.' + (cfg_().app ? '\n' + cfg_().app : ''));
  Logger.log('Pipeline failed: ' + message);
  return { ok: false };
}

function runAutoPipeline() {
  const auto = kv_('auto') || {};
  if (!auto.on) { Logger.log('The automatic pipeline is switched off in the CS workbench.'); return { ok: false, off: true }; }
  const recipe = (kv_('recipes') || []).filter(function (r) { return r.name === auto.recipe; })[0];
  const entry = (kv_('sets') || []).filter(function (s) { return s.name === auto.dataset; })[0];
  if (!recipe) return pipeFail_('No recipe named "' + auto.recipe + '". Choose one in the CS workbench, Pipeline tab.', auto);
  if (!entry || !entry.ref) return pipeFail_('The dataset "' + auto.dataset + '" is not in the dataset library yet.', auto);

  const raw = downloadBlob_(entry.ref);
  let res;
  try {
    const c = cleanRun({ h: raw.h, r: raw.r }, recipe.rules || {});
    const t = applySteps({ h: c.h, r: c.r }, recipe.steps || [], PIPE_ROWCAP);
    res = { h: t.h, r: t.r, log: c.log.concat(t.log) };
  } catch (e) { return pipeFail_('Cleaning stopped: ' + e.message, auto); }

  const checks = recipe.checks || [];
  const results = runChecks({ h: res.h, r: res.r }, checks);
  const failing = [];
  results.forEach(function (x, i) { if (x.fail > 0) failing.push({ r: x, k: checks[i] }); });
  if (failing.length) {
    const detail = failing.map(function (f) {
      return '- ' + f.k.col + ' ' + (PIPE_OPS[f.k.op] || f.k.op) + (f.k.a ? ' ' + f.k.a : '') + (f.k.b ? ' and ' + f.k.b : '') + ': ' + f.r.fail + ' rows fail' +
        (f.r.rows.length ? ' (e.g. ' + f.r.rows.slice(0, 3).map(function (q) { return 'row ' + q.row + ' = "' + q.val + '"'; }).join(', ') + ')' : '');
    }).join('\n');
    return pipeFail_(failing.length + ' validation check' + (failing.length > 1 ? 's' : '') + ' failed on the new data from "' + entry.name + '".', auto, detail);
  }

  const clean = { h: res.h, r: res.r }, pub = maskData(clean, kv_('dict') || {});
  const cleanRef = uploadBlob_('clean', clean), pubRef = uploadBlob_('pub', pub);
  const data = kv_('data') || { ready: false, log: [], ver: [] }, publish = auto.publish !== false, now = new Date().toISOString();
  const meta = {
    ready: publish,
    log: ['Loaded "' + entry.name + '" by the automatic pipeline: ' + raw.r.length + ' rows'].concat(res.log),
    ver: (data.ver || []).concat([{ n: 'Auto-cleaned (' + recipe.name + ')', rows: res.r.length, w: new Date().toLocaleString(), set: entry.name, rules: recipe.rules || {}, steps: recipe.steps || [] }]).slice(-40),
    raw: { h: raw.h, name: entry.name, n: raw.r.length, ref: entry.ref },
    clean: { h: clean.h, n: clean.r.length, ref: cleanRef },
    pub: { h: pub.h, n: pub.r.length, ref: pubRef }
  };
  if (publish) meta.pubAt = now; else if (data.pubAt) meta.pubAt = data.pubAt;
  writeKV_('data', meta);
  writeKV_('rules', recipe.rules || {});
  writeKV_('steps', recipe.steps || []);
  writeKV_('checks', checks);
  const verdict = publish ? 'published for the analysts' : 'held for your review (publish it from the CS workbench)';
  pipeRecord_(auto, { w: now, u: 'Automatic pipeline', a: 'Cleaned and ' + (publish ? 'published' : 'held for review'), i: raw.r.length, o: res.r.length }, 'OK ' + now.slice(0, 16).replace('T', ' ') + ': ' + res.r.length + ' rows, ' + verdict);
  mailAll_(csPeople_(), 'Automatic pipeline finished', 'New data from "' + entry.name + '": ' + raw.r.length + ' rows in, ' + res.r.length + ' rows out. ' + checks.length + ' checks passed. The data is ' + verdict + '.');
  Logger.log('Pipeline finished: ' + res.r.length + ' rows, ' + verdict);
  return { ok: true, rows: res.r.length, published: publish };
}
