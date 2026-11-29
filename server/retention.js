// 3.17 retention pack (server side). Everything here is additive: older apps never call /api/ret, so nothing changes for them.
// Comeback gift, invite reward, friend streaks, weekly league (Monday 00:00 Europe/Madrid), club weekly challenge, family tables,
// monthly free track, Lucky 7 Daily Guess (free, nothing staked), Ramadan/Eid event card and the paid VIP entitlement.
// Rewards are decided here and paid into the server wallet (wallet.js). Store key 'ret' (one row per player id; rows starting with ~ are shared).
const crypto=require('crypto'),path=require('path');
const store=require('./store.js'),WAL=require('./wallet.js');
const BILL=require('./billing.js');
const TZ='Europe/Madrid';
let nowFn=()=>Date.now();const now=()=>nowFn();
const N=(v,d)=>{const x=+v;return Number.isFinite(x)?x:d};
const int=(v,a,b)=>Math.max(a,Math.min(b,Math.trunc(N(v,a))));
// ---------------- Madrid calendar helpers ----------------
const FMT=new Intl.DateTimeFormat('en-GB',{timeZone:TZ,year:'numeric',month:'2-digit',day:'2-digit',weekday:'short',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
const WD=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
function parts(ts){const o={};for(const p of FMT.formatToParts(new Date(ts)))o[p.type]=p.value;return {y:+o.year,m:+o.month,d:+o.day,wd:WD.indexOf(o.weekday),h:+o.hour,mi:+o.minute,s:+o.second}}
function offsetMs(ts){const p=parts(ts);return Date.UTC(p.y,p.m-1,p.d,p.h,p.mi,p.s)-Math.floor(ts/1000)*1000}
function midnight(y,m,d){const g=Date.UTC(y,m-1,d);return g-offsetMs(g-offsetMs(g))}// 00:00 Madrid of that calendar date, as UTC ms
const p2=n=>String(n).padStart(2,'0');
const dayKey=ts=>{const p=parts(ts);return p.y+'-'+p2(p.m)+'-'+p2(p.d)};
const dayNum=ts=>{const p=parts(ts);return Math.floor(Date.UTC(p.y,p.m-1,p.d)/864e5)};
function weekInfo(ts){const p=parts(ts),mon=new Date(Date.UTC(p.y,p.m-1,p.d)-p.wd*864e5),nxt=new Date(mon.getTime()+7*864e5);
 return {key:mon.getUTCFullYear()+'-'+p2(mon.getUTCMonth()+1)+'-'+p2(mon.getUTCDate()),start:midnight(mon.getUTCFullYear(),mon.getUTCMonth()+1,mon.getUTCDate()),end:midnight(nxt.getUTCFullYear(),nxt.getUTCMonth()+1,nxt.getUTCDate())}}
function monthInfo(ts){const p=parts(ts),ny=p.m===12?p.y+1:p.y,nm=p.m===12?1:p.m+1;return {key:p.y+'-'+p2(p.m),start:midnight(p.y,p.m,1),end:midnight(ny,nm,1)}}
const weekKeyOf=ts=>weekInfo(ts).key;
// ---------------- config (defaults; owner can override pieces with POST /admin/api/ret/cfg) ----------------
const DEF={
 comeback:{tiers:[{d:3,c:5000,g:0},{d:7,c:10000,g:5},{d:14,c:20000,g:10}],expDays:7},
 invite:{cap:20,inviter:{c:10000,g:5},invitee:{c:10000,g:5},maxGames:5,maxDays:14},
 streak:{need:3,window:7,c:3000,g:1,weekCap:3},
 league:{bands:['Bronze','Silver','Gold','Platinum','Diamond','Sultan'],mult:[1,1.25,1.5,2,2.5,3],minGames:5,dayGames:30,rank:[{c:20000,g:10},{c:12000,g:5},{c:8000,g:3}],top10:{c:4000,g:0},played:{c:1500,g:0},promoPct:.2,demotePct:.2,minPromote:5},
 club:{minWins:3,goalMin:20,goalMax:100,perMember:5,dayWins:15,ms:[{p:.25,c:3000,g:0},{p:.5,c:0,g:5},{p:1,c:8000,g:0,badge:1}]},
 guess:{tries:3,adTries:1,under:{c:800},over:{c:800},seven:{c:2500,g:1},wrong:{c:100}},
 track:{levels:20,per:100,game:10,win:25,dayGames:30,
  rewards:[{c:1000},{g:2},{c:1500},{it:{type:'dice',id:'$d1'}},{c:2000},{g:3},{c:2000},{it:{type:'token',id:'$t1'}},{c:2500},{g:5},{c:3000},{it:{type:'frame',id:'$f1'}},{c:3000},{g:5},{c:4000},{it:{type:'dice',id:'$d2'}},{c:4000},{g:8},{c:5000},{c:10000,g:10,it:{type:'token',id:'$t2'}}],
  items:{}},// items: month key -> {$d1:'id',...}; falls back to defaultItems
 vip:{daily:{g:10},products:{weekly:'ls_vip_weekly',monthly:'ls_vip_monthly'}},
 events:[
  {id:'ram27',kind:'ramadan',name:'Ramadan Nights',start:Date.UTC(2027,1,8),end:Date.UTC(2027,2,9),dayGames:8,goals:[{n:10,c:5000,g:0},{n:30,c:12000,g:5},{n:60,c:20000,g:10}],est:1},
  {id:'eidf27',kind:'eid',name:'Eid al-Fitr',start:Date.UTC(2027,2,9),end:Date.UTC(2027,2,12),gift:{c:10000,g:5},est:1},
  {id:'eida27',kind:'eid',name:'Eid al-Adha',start:Date.UTC(2027,4,16),end:Date.UTC(2027,4,19),gift:{c:10000,g:5},est:1}]};
const DEFAULT_ITEMS={'$d1':['dice','wood'],'$d2':['dice','diya'],'$t1':['token','camel'],'$t2':['token','crescent'],'$f1':['frame','ice']};
const clone=x=>JSON.parse(JSON.stringify(x));
function CFG(){const o=store.get('ret');const c=o&&o['~cfg'];const cfg=clone(DEF);if(c&&typeof c==='object')for(const k of Object.keys(c)){if(k in cfg&&c[k]&&typeof c[k]==='object')cfg[k]=Array.isArray(c[k])?c[k]:Object.assign(cfg[k],c[k])}return cfg}
// ---------------- storage ----------------
function R(){let d=store.get('ret');if(!d||typeof d!=='object'){d={};store.set('ret',d)}return d}
function save(){store.set('ret',R(),1500)}
const meta=k=>{const d=R();if(!d[k]||typeof d[k]!=='object')d[k]={};return d[k]};
function P(pid,create){const d=R();let p=d[pid];if(!p&&create){p=d[pid]={u:1,created:now(),pend:[],done:{}};save()}return p&&p.u===1?p:null}
const players=()=>{const d=R();return Object.keys(d).filter(k=>d[k]&&d[k].u===1).map(k=>[k,d[k]])};
let ctx={social:null,fidOf:pid=>crypto.createHash('sha256').update('ls-friend:'+pid).digest('hex').slice(0,6).toUpperCase(),clients:null};
function bind(c){ctx=Object.assign(ctx,c)}
const SD=()=>ctx.social&&ctx.social.D||{users:{},clubs:{}};
const fid=pid=>ctx.fidOf(pid);
const userOf=f=>SD().users[f]||null;
const pidOfFid=f=>{const u=userOf(f);return u&&u.pid||null};
const nameOf=f=>{const u=userOf(f);return u?{fid:f,name:u.name||'Player',av:u.avatar||'',avx:u.avx||''}:{fid:f,name:'Player',av:''}};
const rid=(k)=>k+crypto.randomBytes(5).toString('hex');
// ---------------- rewards ----------------
function pay(pid,rw,why){const c=int(rw.c||0,0,1e7),g=int(rw.g||0,0,1e5);const w=(c||g)?WAL.credit(pid,c,g,why,null,false):null;return {c,g,wallet:!!w}}
function addPend(p,e){p.pend=p.pend||[];if(p.pend.length>60)p.pend=p.pend.slice(-60);p.pend.push(Object.assign({id:rid('r'),t:now()},e));save()}
const pubPend=e=>({id:e.id,kind:e.kind,c:e.c|0,g:e.g|0,t:e.t,exp:e.exp||0,days:e.days||0,who:e.who||null,wk:e.wk||'',rank:e.rank||0,of:e.of||0,band:e.band==null?-1:e.band,promo:e.promo||0,demote:e.demote||0})
function claim(pid,id){const p=P(pid);if(!p)return {ok:false,error:'none'};const done=p.done||(p.done={});
 if(done[id])return {ok:true,dup:true,granted:done[id].g,wallet:true};
 const i=(p.pend||[]).findIndex(e=>e.id===id);if(i<0)return {ok:false,error:'gone'};const e=p.pend[i];
 if(e.exp&&e.exp<now()){p.pend.splice(i,1);save();return {ok:false,error:'expired'}}
 const g=pay(pid,e,'ret '+e.kind);p.pend.splice(i,1);done[id]={g:{c:g.c,g:g.g},t:now()};const ks=Object.keys(done);if(ks.length>40)ks.sort((a,b)=>done[a].t-done[b].t).slice(0,ks.length-40).forEach(k=>delete done[k]);save();
 return {ok:true,granted:{c:g.c,g:g.g},wallet:g.wallet,kind:e.kind}}
// ---------------- comeback ----------------
function touch(pid,p){const t=now(),dk=dayNum(t),C=CFG().comeback;
 p.pend=(p.pend||[]).filter(e=>!e.exp||e.exp>t);
 if(p.lastDay!=null){const away=dk-p.lastDay;if(away>=C.tiers[0].d&&!(p.pend||[]).some(e=>e.kind==='comeback')){let tier=C.tiers[0];for(const x of C.tiers)if(away>=x.d)tier=x;addPend(p,{kind:'comeback',c:tier.c,g:tier.g,days:away,exp:t+C.expDays*864e5})}}
 p.lastDay=dk;p.last=t;
 p.pend=(p.pend||[]).filter(e=>!e.exp||e.exp>t)}
// ---------------- friends: invite reward + streak ----------------
function refInfo(pid,p){const C=CFG().invite,r=p.ref||{};return {code:fid(pid),n:r.n|0,cap:C.cap,redeemed:!!r.by,done:!!r.done,by:r.by?nameOf(fid(r.by)):null,list:(r.list||[]).slice(-10).reverse().map(x=>Object.assign(nameOf(x.f),{done:x.done?1:0})),reward:{inviter:C.inviter,invitee:C.invitee}}}
function redeem(pid,code){const p=P(pid,true),C=CFG().invite;code=String(code||'').trim().toUpperCase();
 if(!/^[A-Z0-9]{6}$/.test(code))return {ok:false,error:'code'};if(p.ref&&p.ref.by)return {ok:false,error:'already'};
 const ip=pidOfFid(code);if(!ip)return {ok:false,error:'nocode'};if(ip===pid)return {ok:false,error:'self'};
 const me=userOf(fid(pid)),reg=(()=>{try{return require('./liveops.js')._P()[pid]}catch(e){return null}})();if(me&&(me.games|0)>C.maxGames)return {ok:false,error:'old'};if((p.og|0)>C.maxGames)return {ok:false,error:'old'};
 if(reg&&reg.first&&now()-reg.first>C.maxDays*864e5)return {ok:false,error:'old'};
 const q=P(ip,true);if((q.ref&&q.ref.n|0)>=C.cap)return {ok:false,error:'full'};
 p.ref=Object.assign(p.ref||{},{by:ip,at:now(),done:0});q.ref=q.ref||{};q.ref.list=(q.ref.list||[]).filter(x=>x.f!==fid(pid)).concat([{f:fid(pid),at:now(),done:0}]).slice(-30);save();return {ok:true,by:nameOf(code)}}
function refDone(pid,p){const r=p.ref;if(!r||!r.by||r.done)return;const C=CFG().invite;r.done=1;
 const q=P(r.by);addPend(p,Object.assign({kind:'invitee',who:nameOf(fid(r.by))},C.invitee));
 if(q&&q.ref&&q.ref.list){const x=q.ref.list.find(y=>y.f===fid(pid));if(x)x.done=1}
 if(q&&((q.ref&&q.ref.n)|0)<C.cap){q.ref=q.ref||{};q.ref.n=(q.ref.n|0)+1;addPend(q,Object.assign({kind:'invite',who:nameOf(fid(pid))},C.inviter))}}
function areFriends(a,b){const u=userOf(fid(a)),v=userOf(fid(b));return !!(u&&v&&(u.friends||[]).includes(v.fid)&&(v.friends||[]).includes(u.fid))}
function streakHit(pid,p,other,day){const C=CFG().streak,f=fid(other);p.fs=p.fs||{};const s=p.fs[f]=p.fs[f]||{d:[],rw:''};
 if(!s.d.includes(day))s.d.push(day);s.d=s.d.filter(x=>x>day-C.window).sort((a,b)=>a-b).slice(-C.window);
 const wk=weekKeyOf(now());p.fsw=p.fsw&&p.fsw.wk===wk?p.fsw:{wk,n:0};
 if(s.d.length>=C.need&&s.rw!==wk&&p.fsw.n<C.weekCap){s.rw=wk;p.fsw.n++;addPend(p,{kind:'streak',c:C.c,g:C.g,who:nameOf(f),days:s.d.length})}}
function streaks(pid,p){const C=CFG().streak,t=dayNum(now()),out=[];const me=userOf(fid(pid));
 for(const f of Object.keys(p.fs||{})){const s=p.fs[f],d=s.d.filter(x=>x>t-C.window);if(!d.length)continue;if(me&&!(me.friends||[]).includes(f))continue;
  out.push(Object.assign(nameOf(f),{days:d.length,need:C.need,today:d.includes(t),marks:Array.from({length:C.window},(_,i)=>d.includes(t-(C.window-1)-0+i)?1:0),done:s.rw===weekKeyOf(now())}))}
 return out.sort((a,b)=>b.days-a.days).slice(0,10)}
// ---------------- weekly league ----------------
function lgOf(p,wk){if(!p.lg||p.lg.wk!==wk)p.lg={wk,s:0,g:0,w:0,band:p.lg?p.lg.band|0:0,cap:{k:'',n:0}};return p.lg}
function settleWeek(wk){const C=CFG().league,all=players().filter(([,p])=>p.lg&&p.lg.wk===wk);const bands={};all.forEach(([pid,p])=>{if(p.lg.g>0)(bands[p.lg.band|0]=bands[p.lg.band|0]||[]).push([pid,p])});
 for(const b of Object.keys(bands)){const L=bands[b].sort((x,y)=>y[1].lg.s-x[1].lg.s||y[1].lg.w-x[1].lg.w||x[1].lg.g-y[1].lg.g||(x[0]<y[0]?-1:1)),n=L.length,band=+b;
  const prom=band<C.bands.length-1&&n>=C.minPromote?Math.max(1,Math.floor(n*C.promoPct)):0,dem=band>0&&n>=10?Math.floor(n*C.demotePct):0,m=C.mult[band]||1;
  L.forEach(([pid,p],i)=>{const rank=i+1;let rw=null;
   if(p.lg.g>=C.minGames){rw=rank<=3?C.rank[rank-1]:rank<=10?C.top10:C.played}
   const promo=rank<=prom?1:0,demote=!promo&&dem&&rank>n-dem?1:0;
   const r={wk,band,rank,of:n,promo,demote,s:p.lg.s};
   if(rw&&(rw.c||rw.g)){const c=Math.round((rw.c||0)*m/100)*100,g=rw.g||0;r.c=c;r.g=g;addPend(p,{kind:'league',c,g,wk,rank,of:n,band,promo,demote,exp:now()+21*864e5})}
   p.lgLast=r;p.lg.band=Math.max(0,Math.min(C.bands.length-1,band+(promo?1:0)-(demote?1:0)))})}
 // players with no games keep their band
 const ms=meta('~m');ms.lgDone=ms.lgDone||{};lgCache.at=0;ms.lgDone[wk]=now();const ks=Object.keys(ms.lgDone).sort();if(ks.length>8)ks.slice(0,ks.length-8).forEach(k=>delete ms.lgDone[k]);save()}
function rollWeeks(){const cur=weekKeyOf(now()),ms=meta('~m');ms.lgDone=ms.lgDone||{};const olds=new Set();players().forEach(([,p])=>{if(p.lg&&p.lg.wk<cur&&!ms.lgDone[p.lg.wk])olds.add(p.lg.wk)});[...olds].sort().forEach(settleWeek)}
let lgCache={at:0,wk:'',rows:{}};
function board(band,wk){const t=now();if(lgCache.wk!==wk||t-lgCache.at>15000){lgCache={at:t,wk,rows:{}}}
 if(!lgCache.rows[band]){const L=players().filter(([,p])=>p.lg&&p.lg.wk===wk&&(p.lg.band|0)===band&&p.lg.g>0).sort((x,y)=>y[1].lg.s-x[1].lg.s||y[1].lg.w-x[1].lg.w||x[1].lg.g-y[1].lg.g||(x[0]<y[0]?-1:1));lgCache.rows[band]=L.map(([pid,p],i)=>({pid,rank:i+1,s:p.lg.s,g:p.lg.g,w:p.lg.w}))}
 return lgCache.rows[band]}
function leagueInfo(pid,p,full){const C=CFG().league,w=weekInfo(now());rollWeeks();const l=lgOf(p,w.key),b=board(l.band|0,w.key),me=b.find(x=>x.pid===pid);
 const o={wk:w.key,end:w.end,band:l.band|0,bands:C.bands,s:l.s,g:l.g,w:l.w,rank:me?me.rank:0,of:b.length,rewards:{rank:C.rank,top10:C.top10,played:C.played,mult:C.mult[l.band|0]||1,minGames:C.minGames},last:p.lgLast?{wk:p.lgLast.wk,band:p.lgLast.band,rank:p.lgLast.rank,of:p.lgLast.of,promo:p.lgLast.promo,demote:p.lgLast.demote,c:p.lgLast.c|0,g:p.lgLast.g|0}:null};
 if(full){const rows=b.slice(0,30);if(me&&me.rank>30)rows.push(me);o.rows=rows.map(x=>Object.assign({rank:x.rank,s:x.s,g:x.g,w:x.w,me:x.pid===pid},nameOf(fid(x.pid))))}return o}
// ---------------- clubs: weekly challenge ----------------
function clubOf(pid){const u=userOf(fid(pid));return u&&u.club&&SD().clubs&&SD().clubs[u.club]?SD().clubs[u.club]:null}
function ccGet(cl,wk){const all=meta('~cc');let c=all[cl.id];if(!c||c.wk!==wk)c=all[cl.id]={wk,wins:0,by:{}};return c}
function clubInfo(pid,p){const cl=clubOf(pid);if(!cl)return {club:null};const C=CFG().club,w=weekInfo(now()),c=ccGet(cl,w.key),mem=(cl.members||[]).length||1,goal=int(mem*C.perMember,C.goalMin,C.goalMax);
 const myF=fid(pid),mine=c.by[myF]|0,cl2=(p.cc&&p.cc.wk===w.key?p.cc.cl:[])||[];
 const top=Object.keys(c.by).map(f=>Object.assign(nameOf(f),{wins:c.by[f]})).sort((a,b)=>b.wins-a.wins).slice(0,5);
 return {club:{id:cl.id,name:cl.name,badge:cl.badge||'',members:mem,max:cl.max||30,level:cl.level||1},wk:w.key,end:w.end,goal,wins:c.wins,mine,minWins:C.minWins,top,
  ms:C.ms.map((m,i)=>({i,at:Math.max(1,Math.ceil(goal*m.p)),c:m.c|0,g:m.g|0,badge:m.badge?1:0,claimed:cl2.includes(i)}))}}
function clubClaim(pid,i){const p=P(pid);if(!p)return {ok:false,error:'none'};const info=clubInfo(pid,p);if(!info.club)return {ok:false,error:'noclub'};const m=info.ms[i|0];if(!m)return {ok:false,error:'bad'};
 if(info.wins<m.at)return {ok:false,error:'locked'};if(info.mine<info.minWins)return {ok:false,error:'minwins'};if(m.claimed)return {ok:true,dup:true,granted:{c:0,g:0}};
 p.cc=p.cc&&p.cc.wk===info.wk?p.cc:{wk:info.wk,cl:[]};p.cc.cl.push(m.i);const g=pay(pid,m,'ret club');if(m.badge){p.badges=p.badges||[];if(!p.badges.includes('club'+info.wk))p.badges.push('club'+info.wk)}save();return {ok:true,granted:{c:g.c,g:g.g},wallet:g.wallet,badge:m.badge}}
// ---------------- monthly track ----------------
function trkOf(p,mk){if(!p.tr||p.tr.m!==mk)p.tr={m:mk,pts:0,cl:[],d:{k:'',n:0}};return p.tr}
function trackItems(mk){const T=CFG().track,o=Object.assign({},T.items&&T.items[mk]||{});for(const k of Object.keys(DEFAULT_ITEMS))if(!o[k])o[k]=DEFAULT_ITEMS[k][1];return o}
function trackInfo(pid,p){const T=CFG().track,m=monthInfo(now()),t=trkOf(p,m.key),it=trackItems(m.key),lvl=Math.min(T.levels,Math.floor(t.pts/T.per));
 return {m:m.key,end:m.end,pts:t.pts,per:T.per,level:lvl,levels:T.levels,claimed:t.cl.slice(),rewards:T.rewards.slice(0,T.levels).map((r,i)=>({lvl:i+1,c:r.c|0,g:r.g|0,it:r.it?{type:r.it.type,id:String(r.it.id).startsWith('$')?(it[r.it.id]||''):r.it.id}:null}))}}
function trackClaim(pid,lvl){const p=P(pid);if(!p)return {ok:false,error:'none'};const info=trackInfo(pid,p);lvl=lvl|0;const r=info.rewards[lvl-1];if(!r)return {ok:false,error:'bad'};if(info.level<lvl)return {ok:false,error:'locked'};
 if(info.claimed.includes(lvl))return {ok:true,dup:true,granted:{c:0,g:0}};p.tr.cl.push(lvl);const g=pay(pid,r,'ret track '+lvl);save();return {ok:true,granted:{c:g.c,g:g.g},wallet:g.wallet,item:r.it}}
// ---------------- Lucky 7 Daily Guess (free, nothing staked, never buyable) ----------------
function gsOf(p){const k=dayKey(now());if(!p.gs||p.gs.k!==k)p.gs={k,used:0,ad:0,wins:0};return p.gs}
function guessInfo(p){const C=CFG().guess,s=gsOf(p),max=C.tries+s.ad;return {tries:C.tries,max,used:s.used,left:Math.max(0,max-s.used),adLeft:Math.max(0,C.adTries-s.ad),rewards:{under:C.under,over:C.over,seven:C.seven,wrong:C.wrong},chance:{under:15/36,seven:6/36,over:15/36},last:s.last||null}}
function guessAd(pid){const p=P(pid,true),C=CFG().guess,s=gsOf(p);if(s.ad>=C.adTries)return {ok:false,error:'limit',guess:guessInfo(p)};s.ad++;save();return {ok:true,guess:guessInfo(p)}}
function guessPlay(pid,pick,rnd){const p=P(pid,true),C=CFG().guess,s=gsOf(p);pick=String(pick||'');if(!['under','seven','over'].includes(pick))return {ok:false,error:'pick'};
 if(s.used>=C.tries+s.ad)return {ok:false,error:'notries',guess:guessInfo(p)};s.used++;
 const r=rnd||(()=>[crypto.randomInt(1,7),crypto.randomInt(1,7)]);const [a,b]=r(),tot=a+b,res=tot<7?'under':tot>7?'over':'seven',win=res===pick;
 const rw=win?C[pick]:C.wrong;const g=pay(pid,rw,'ret guess '+(win?'win':'try'));s.last={a,b,tot,pick,win,c:g.c,g:g.g};if(win)s.wins++;save();
 return {ok:true,a,b,total:tot,result:res,pick,win,granted:{c:g.c,g:g.g},wallet:g.wallet,guess:guessInfo(p)}}
// ---------------- Ramadan / Eid event card ----------------
function evList(){return (CFG().events||[]).filter(e=>e&&e.id&&e.start&&e.end)}
function evInfo(p){const t=now();return evList().filter(e=>e.end+30*864e5>t&&e.start-120*864e5<t).map(e=>{const s=(p.ev&&p.ev[e.id])||{n:0,cl:[]};
 return {id:e.id,kind:e.kind,name:e.name,start:e.start,end:e.end,est:e.est?1:0,state:t<e.start?'soon':t<e.end?'live':'over',n:s.n|0,gift:e.gift||null,gc:(s.cl||[]).includes('gift'),goals:(e.goals||[]).map((x,i)=>({i,n:x.n,c:x.c|0,g:x.g|0,claimed:(s.cl||[]).includes(i)}))}})}
function evClaim(pid,id,which){const p=P(pid);if(!p)return {ok:false,error:'none'};const e=evList().find(x=>x.id===id);if(!e)return {ok:false,error:'bad'};const t=now();if(t<e.start||t>=e.end+864e5)return {ok:false,error:'time'};
 p.ev=p.ev||{};const s=p.ev[id]=p.ev[id]||{n:0,cl:[],d:{k:'',n:0}};let rw;
 if(which==='gift'){if(!e.gift)return {ok:false,error:'bad'};if(s.cl.includes('gift'))return {ok:true,dup:true,granted:{c:0,g:0}};rw=e.gift;s.cl.push('gift')}
 else{const gl=(e.goals||[])[which|0];if(!gl)return {ok:false,error:'bad'};if((s.n|0)<gl.n)return {ok:false,error:'locked'};if(s.cl.includes(which|0))return {ok:true,dup:true,granted:{c:0,g:0}};rw=gl;s.cl.push(which|0)}
 const g=pay(pid,rw,'ret event '+id);save();return {ok:true,granted:{c:g.c,g:g.g},wallet:g.wallet}}
// ---------------- family tables ----------------
const TAB='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const tcode=()=>Array.from({length:5},()=>TAB[crypto.randomInt(TAB.length)]).join('');
function cleanName(s){return String(s||'').replace(/[\u0000-\u001f<>]/g,' ').trim().slice(0,24)}
function ftSave(pid,m){const T=meta('~ft'),L=require('../logic.js');const mine=Object.values(T).filter(t=>t.owner===pid);
 const rules=L.normRules(m.rules)||null,name=cleanName(m.name)||'Family Table';let t=m.code&&T[String(m.code).toUpperCase()];
 if(t&&t.owner!==pid)return {ok:false,error:'owner'};
 if(!t){if(mine.length>=5)return {ok:false,error:'limit'};let c;for(let i=0;i<20;i++){c=tcode();if(!T[c])break}if(T[c])return {ok:false,error:'busy'};t=T[c]={code:c,owner:pid,created:now()}}
 t.name=name;t.rules=rules;t.seats=Math.max(2,Math.min(4,m.seats|0||4));t.upd=now();save();return {ok:true,table:ftPub(t,pid)}}
const ftPub=(t,pid)=>({code:t.code,name:t.name,rules:t.rules,seats:t.seats,owner:t.owner===pid?1:0,host:nameOf(fid(t.owner)),live:t.live&&t.live.at>now()-3*3600e3?t.live.room:'',upd:t.upd});
function ftList(pid){const T=meta('~ft');return Object.values(T).filter(t=>t.owner===pid).sort((a,b)=>b.upd-a.upd).map(t=>ftPub(t,pid))}
function ftGet(pid,code){const t=meta('~ft')[String(code||'').toUpperCase()];return t?{ok:true,table:ftPub(t,pid)}:{ok:false,error:'none'}}
function ftLive(pid,code,room){const t=meta('~ft')[String(code||'').toUpperCase()];if(!t||t.owner!==pid)return {ok:false,error:'owner'};room=String(room||'').replace(/[^A-Za-z0-9]/g,'').slice(0,8);t.live=room?{room,at:now()}:null;save();return {ok:true}}
function ftDel(pid,code){const T=meta('~ft'),c=String(code||'').toUpperCase();if(!T[c]||T[c].owner!==pid)return {ok:false,error:'owner'};delete T[c];save();return {ok:true}}
// ---------------- VIP subscription entitlement ----------------
const vipInfo=p=>{const v=p.vip||null,t=now();const act=!!(v&&v.exp>t&&['ACTIVE','CANCELED','GRACE'].includes(v.st));
 return {active:act,exp:act?v.exp:0,prod:act?v.prod:'',st:v?v.st:'',auto:!!(act&&v.st==='ACTIVE'),daily:act&&(p.vd||'')!==dayKey(t),dailyG:CFG().vip.daily.g|0}}
function applyEntitlement(pid,e){const p=P(pid,true);p.vip={tok:e.tokHash,prod:e.prod,st:e.st,exp:e.exp,upd:now(),ack:e.ack?1:0};const idx=meta('~vt');idx[e.tokHash]=pid;save();return vipInfo(p)}
async function vipVerify(pid,m){const prod=String(m.product||''),tok=String(m.token||'');const pr=CFG().vip.products;if(!Object.values(pr).includes(prod))return {ok:false,error:'product'};if(tok.length<20||tok.length>600)return {ok:false,error:'token'};
 const r=await BILL.check(prod,tok);if(!r.ok)return {ok:false,error:r.error||'verify',retry:!!r.retry};
 const th=crypto.createHash('sha256').update(tok).digest('hex').slice(0,32);const idx=meta('~vt');if(idx[th]&&idx[th]!==pid)return {ok:false,error:'other'};
 if(r.acct&&r.acct!==BILL.acctOf(pid))return {ok:false,error:'account'};
 const info=applyEntitlement(pid,{tokHash:th,prod:r.prod||prod,st:r.st,exp:r.exp,ack:r.ack});if(r.needAck){const a=await BILL.ack(r.prod||prod,tok);if(a.ok){const p=P(pid);if(p&&p.vip){p.vip.ack=1;save()}}}
 return {ok:true,vip:info}}
async function rtdn(body){const m=body&&body.message&&body.message.data;if(!m)return {ok:false,error:'bad'};let d;try{d=JSON.parse(Buffer.from(m,'base64').toString())}catch(e){return {ok:false,error:'bad'}}
 const sn=d.subscriptionNotification;if(!sn||!sn.purchaseToken)return {ok:true,ignored:1};const tok=sn.purchaseToken,th=crypto.createHash('sha256').update(tok).digest('hex').slice(0,32);
 const r=await BILL.check(sn.subscriptionId,tok);if(!r.ok)return {ok:false,error:r.error||'verify',retry:!!r.retry};
 let pid=meta('~vt')[th]||(r.linked&&meta('~vt')[crypto.createHash('sha256').update(r.linked).digest('hex').slice(0,32)])||(r.acct&&acctPid(r.acct));if(!pid)return {ok:true,ignored:1,unknown:1};
 applyEntitlement(pid,{tokHash:th,prod:r.prod||sn.subscriptionId,st:r.st,exp:r.exp,ack:r.ack});return {ok:true}}
const acctPid=a=>{const d=R();for(const [pid] of players())if(BILL.acctOf(pid)===a)return pid;return null};
function vipDaily(pid){const p=P(pid);if(!p)return {ok:false,error:'none'};const v=vipInfo(p);if(!v.active)return {ok:false,error:'novip'};if(!v.daily)return {ok:true,dup:true,granted:{c:0,g:0}};
 p.vd=dayKey(now());const g=pay(pid,{g:v.dailyG},'ret vip daily');save();return {ok:true,granted:{c:0,g:g.g},wallet:g.wallet}}
// ---------------- online match hook ----------------
function onMatchOver(r,order){try{if(!r||r.mg||!r.g||!Array.isArray(order)||!order.length)return;
 const humans=r.seats.map((s,i)=>({s,i})).filter(x=>x.s&&x.s.pid&&!x.s.bot&&!x.s.left);if(!humans.length)return;if(!r.public&&!r.tour&&humans.length<2)return;
 const winSeat=order[0],t=now(),w=weekInfo(t),mk=monthInfo(t).key,dk=dayKey(t),dn=dayNum(t),CF=CFG();rollWeeks();
 for(const {s,i} of humans){const pid=s.pid,p=P(pid,true),win=i===winSeat;
  p.og=(p.og|0)+1;
  const l=lgOf(p,w.key);if(l.cap.k!==dk)l.cap={k:dk,n:0};if(l.cap.n<CF.league.dayGames){l.cap.n++;l.g++;l.s+=win?4:1;if(win)l.w++}
  const tr=trkOf(p,mk);if(tr.d.k!==dk)tr.d={k:dk,n:0};if(tr.d.n<CF.track.dayGames){tr.d.n++;tr.pts=Math.min(CF.track.levels*CF.track.per,tr.pts+CF.track.game+(win?CF.track.win:0))}
  const cl=clubOf(pid);if(cl&&win){const c=ccGet(cl,w.key),me=fid(pid);p.ccd=p.ccd&&p.ccd.k===dk?p.ccd:{k:dk,n:0};if(p.ccd.n<CF.club.dayWins){p.ccd.n++;c.wins++;c.by[me]=(c.by[me]|0)+1}}
  for(const e of evList()){if(e.kind!=='ramadan'||t<e.start||t>=e.end)continue;p.ev=p.ev||{};const st=p.ev[e.id]=p.ev[e.id]||{n:0,cl:[],d:{k:'',n:0}};if(st.d.k!==dk)st.d={k:dk,n:0};if(st.d.n<(e.dayGames||8)){st.d.n++;st.n++}}
  refDone(pid,p);
  for(const o of humans){if(o.s.pid!==pid&&areFriends(pid,o.s.pid))streakHit(pid,p,o.s.pid,dn)}}
 save()}catch(e){console.error('ret match',e.message)}}
// ---------------- ops ----------------
function stateOf(pid,p){const t=now(),w=weekInfo(t);rollWeeks();touch(pid,p);
 return {ok:true,now:t,tz:TZ,week:{key:w.key,end:w.end},pend:(p.pend||[]).map(pubPend),ref:refInfo(pid,p),streaks:streaks(pid,p),league:leagueInfo(pid,p,false),track:trackInfo(pid,p),guess:guessInfo(p),club:clubInfo(pid,p),events:evInfo(p),vip:vipInfo(p),tables:ftList(pid),
  cfg:{products:CFG().vip.products,bands:CFG().league.bands}}}
async function op(pid,m){m=m||{};const p=P(pid,true);
 switch(m.op){
  case 'state':{const r=stateOf(pid,p);save();return r}
  case 'claim':return claim(pid,String(m.id||''));
  case 'ref_redeem':return redeem(pid,m.code);
  case 'league':return Object.assign({ok:true},{league:leagueInfo(pid,p,true)});
  case 'club':return Object.assign({ok:true},clubInfo(pid,p));
  case 'club_claim':return clubClaim(pid,m.i);
  case 'track':return {ok:true,track:trackInfo(pid,p)};
  case 'track_claim':return trackClaim(pid,m.lvl);
  case 'guess':return {ok:true,guess:guessInfo(p)};
  case 'guess_ad':return guessAd(pid);
  case 'guess_play':return guessPlay(pid,m.pick);
  case 'ev_claim':return evClaim(pid,String(m.id||''),m.which==='gift'?'gift':m.which|0);
  case 'ft_save':return ftSave(pid,m);
  case 'ft_list':return {ok:true,tables:ftList(pid)};
  case 'ft_get':return ftGet(pid,m.code);
  case 'ft_live':return ftLive(pid,m.code,m.room);
  case 'ft_del':return ftDel(pid,m.code);
  case 'vip_verify':return vipVerify(pid,m);
  case 'vip_daily':return vipDaily(pid);
  case 'vip':return {ok:true,vip:vipInfo(p),acct:BILL.acctOf(pid)};
  default:return {ok:false,error:'op'}}}
// ---------------- HTTP ----------------
function handle(req,res,u){
 const J=(c,o)=>{res.writeHead(c,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(o))};
 const LO=require('./liveops.js');
 if(u==='/api/billing/rtdn'){if(req.method!=='POST'){J(405,{error:'method'});return true}const sec=process.env.PLAY_RTDN_SECRET||'';const q=new URL(req.url,'http://x').searchParams;if(!sec||q.get('token')!==sec){J(403,{error:'token'});return true}
  let b='';req.on('data',d=>{b+=d;if(b.length>20000)req.destroy()});req.on('end',async()=>{let j;try{j=JSON.parse(b||'{}')}catch(e){return J(400,{error:'bad'})}const r=await rtdn(j).catch(e=>({ok:false,error:'server',retry:1}));J(r.ok||!r.retry?200:500,r)});return true}
 if(u==='/admin/api/ret/cfg'){const a=LO.adminOf(req);if(!a||a.role!=='owner'){J(403,{error:'owner only'});return true}
  if(req.method==='GET'){J(200,{cfg:CFG(),def:DEF});return true}
  let b='';req.on('data',d=>{b+=d;if(b.length>40000)req.destroy()});req.on('end',()=>{let j;try{j=JSON.parse(b||'{}')}catch(e){return J(400,{error:'bad'})}
   const m=meta('~cfg');for(const k of Object.keys(DEF)){if(j[k]!==undefined&&j[k]&&typeof j[k]==='object')m[k]=j[k]}if(j.reset===true)for(const k of Object.keys(m))delete m[k];save();J(200,{ok:true,cfg:CFG()})});return true}
 if(u!=='/api/ret')return false;
 res.setHeader('Access-Control-Allow-Origin','*');res.setHeader('Access-Control-Allow-Headers','Content-Type');
 if(req.method==='OPTIONS'){res.writeHead(204);res.end();return true}if(req.method!=='POST'){J(405,{error:'method'});return true}
 let b='';req.on('data',d=>{b+=d;if(b.length>12000)req.destroy()});req.on('end',async()=>{let m;try{m=JSON.parse(b||'{}')}catch(e){return J(400,{error:'bad'})}
  if(LO.limited(req,'ret',120,60e3))return J(429,{error:'slow down'});const a=LO.authDev(m);if(!a)return J(401,{error:'key'});if(LO.banned(a.pid))return J(403,{error:'banned'});
  try{const r=await op(a.pid,m);J(200,r)}catch(e){console.error('ret',e.message);J(500,{error:'server'})}});return true}
module.exports={handle,bind,op,onMatchOver,rtdn,vipInfo,CFG,DEF,weekInfo,monthInfo,dayKey,midnight,parts,_P:P,_players:players,_setNow:f=>{nowFn=f||(()=>Date.now())},_rollWeeks:rollWeeks,_guess:guessPlay,_stateOf:stateOf,_settle:settleWeek,_applyEntitlement:applyEntitlement,TZ};
