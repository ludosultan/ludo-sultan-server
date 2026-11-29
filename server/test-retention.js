// Run: node server/test-retention.js   (unit checks with a fake clock and a fake Google Play; temp data dir, never touches live data)
const os=require('os'),path=require('path'),fs=require('fs'),assert=require('assert'),crypto=require('crypto');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'ret-'));
const store=require('./store.js');let n=0;const ok=(c,m)=>{assert.ok(c,m);n++;console.log('  ✓',m)};
store.init({loplayers:{file:path.join(dir,'lp.json'),def:{}},liveops:{file:path.join(dir,'lo.json'),def:{},split:true},ret:{file:path.join(dir,'r.json'),def:{},split:true},wallet:{file:path.join(dir,'w.json'),def:{},split:true}}).then(async()=>{
 const R=require('./retention.js'),W=require('./wallet.js'),B=require('./billing.js');
 const fid=pid=>crypto.createHash('sha256').update('ls-friend:'+pid).digest('hex').slice(0,6).toUpperCase();
 const D={users:{},clubs:{}};R.bind({social:{D},fidOf:fid});
 const mk=(pid,name)=>{D.users[fid(pid)]={fid:fid(pid),pid,name,avatar:'a1',friends:[],club:null,games:0};W.sync(pid,{seed:{c:1000,g:10}});return pid};
 const befriend=(a,b)=>{D.users[fid(a)].friends.push(fid(b));D.users[fid(b)].friends.push(fid(a))};
 let T=Date.UTC(2026,10,29,12,0,0);R._setNow(()=>T);const day=d=>{T+=d*864e5};
 const op=(pid,m)=>R.op(pid,m);
 const A=mk('pidAAAA01','Ana'),Bp=mk('pidBBBB02','Bilal'),C=mk('pidCCCC03','Carla');

 console.log('Madrid calendar');
 const w1=R.weekInfo(Date.UTC(2026,10,29,12));// Sunday 29 Nov 2026
 ok(w1.key==='2026-11-23','week starts Monday 23 Nov (Sunday belongs to that week)');
 ok(w1.end===Date.UTC(2026,10,29,23),'week ends Monday 00:00 Madrid = 23:00 UTC on Sunday in winter');
 ok(R.weekInfo(Date.UTC(2026,10,29,23,0,1)).key==='2026-11-30','one second after the reset is the new week');
 ok(R.weekInfo(Date.UTC(2027,2,28,12)).key==='2027-03-22'&&R.weekInfo(Date.UTC(2027,2,28,12)).end===Date.UTC(2027,2,28,22),'summer time week ends 22:00 UTC (CEST)');
 ok(R.monthInfo(Date.UTC(2026,11,31,23,30)).key==='2027-01','31 Dec 23:30 UTC is already January in Madrid');

 console.log('comeback gift');
 let s=await op(A,{op:'state'});ok(s.ok&&s.pend.length===0,'first visit: no gift');
 day(1);s=await op(A,{op:'state'});ok(s.pend.length===0,'1 day away: no gift');
 day(4);s=await op(A,{op:'state'});ok(s.pend.length===1&&s.pend[0].kind==='comeback'&&s.pend[0].c===5000&&s.pend[0].days===4,'4 days away: 5,000 coin gift');
 s=await op(A,{op:'state'});ok(s.pend.length===1,'opening again does not create a second gift');
 let c=await op(A,{op:'claim',id:s.pend[0].id});ok(c.ok&&c.granted.c===5000&&W.get(A).c===6000,'claim pays the wallet');
 c=await op(A,{op:'claim',id:s.pend[0].id});ok(c.ok&&c.dup&&W.get(A).c===6000,'claiming twice pays once');
 day(8);s=await op(A,{op:'state'});ok(s.pend[0].c===10000&&s.pend[0].g===5,'8 days away: 10,000 coins + 5 diamonds');
 day(20);s=await op(A,{op:'state'});ok(s.pend.length===1&&s.pend[0].c===20000&&s.pend[0].g===10&&s.pend[0].days===20,'20 days away: the old gift is replaced by the 14+ day tier');

 console.log('invite friend');
 let r=await op(Bp,{op:'ref_redeem',code:fid(Bp)});ok(!r.ok&&r.error==='self','own code refused');
 r=await op(Bp,{op:'ref_redeem',code:'ZZZZZZ'});ok(!r.ok&&r.error==='nocode','unknown code refused');
 r=await op(Bp,{op:'ref_redeem',code:fid(A)});ok(r.ok&&r.by.name==='Ana','friend code redeemed');
 r=await op(Bp,{op:'ref_redeem',code:fid(C)});ok(!r.ok&&r.error==='already','only one code per player');
 let b0=W.get(Bp).c,a0=W.get(A).c;
 const room=(a,b,win=0,pub=0)=>({mg:0,g:{},public:pub,seats:[{pid:a},{pid:b}],_w:win});
 R.onMatchOver(room(Bp,C),[0,1]);
 let sb=await op(Bp,{op:'state'}),sa=await op(A,{op:'state'});
 ok(sb.pend.some(e=>e.kind==='invitee'&&e.c===10000&&e.g===5),'invited player gets a reward after the first finished game');
 ok(sa.pend.some(e=>e.kind==='invite'&&e.c===10000&&e.who.name==='Bilal'),'inviter gets a reward after the same game');
 R.onMatchOver(room(Bp,C),[0,1]);sa=await op(A,{op:'state'});ok(sa.pend.filter(e=>e.kind==='invite').length===1,'second game does not pay again');
 ok(sa.ref.n===1&&sa.ref.cap===20,'inviter counter');
 const gi=sb.pend.find(e=>e.kind==='invitee');c=await op(Bp,{op:'claim',id:gi.id});ok(c.ok&&W.get(Bp).c===b0+10000&&W.get(Bp).g===10+5,'invitee claim pays wallet');
 // bots-only room does not count
 const Dd=mk('pidDDDD04','Dan');await op(Dd,{op:'ref_redeem',code:fid(A)});R.onMatchOver({mg:0,g:{},public:0,seats:[{pid:Dd},{bot:1}]},[0,1]);ok(!((await op(Dd,{op:'state'})).pend.some(e=>e.kind==='invitee')),'a private table with only computers does not count');

 console.log('friend streak');
 befriend(A,C);let st;
 for(let i=0;i<3;i++){R.onMatchOver(room(A,C),[0,1]);if(i<2)day(1)}
 st=await op(A,{op:'state'});ok(st.pend.some(e=>e.kind==='streak'&&e.c===3000&&e.g===1),'3 days with the same friend in a week pays the streak reward');
 ok(st.streaks.length===1&&st.streaks[0].days===3&&st.streaks[0].done,'streak list shows 3 days and done');
 const sn=st.pend.filter(e=>e.kind==='streak').length;R.onMatchOver(room(A,C),[0,1]);st=await op(A,{op:'state'});ok(st.pend.filter(e=>e.kind==='streak').length===sn,'only once per pair per week');
 const x=mk('pidXXXX09','Xena');R.onMatchOver(room(A,x),[0,1]);ok(!(await op(A,{op:'state'})).streaks.some(q=>q.fid===fid(x)),'players who are not friends do not make a streak');

 console.log('weekly league');
 T=Date.UTC(2027,1,17,10);// Wed 17 Feb 2027
 const L1=[];for(let i=0;i<12;i++)L1.push(mk('pidLG'+String(i).padStart(5,'0'),'P'+i));
 L1.forEach((p,i)=>{for(let g=0;g<6;g++)R.onMatchOver({mg:0,g:{},public:1,seats:[{pid:p},{bot:1}]},[g<i/2?0:1,g<i/2?1:0])});// player i wins ~i/2 of 6 games
 let lg=(await op(L1[11],{op:'league'})).league;ok(lg.band===0&&lg.g===6&&lg.w===6&&lg.s===24,'win = 4 points (3 + 1), 6 wins = 24');ok(lg.rank===1&&lg.of>=12,'rank 1 of '+lg.of);
 ok(lg.rows[0].me&&lg.rows[0].s===24&&lg.rows.length>=12,'standings list');
 const w0=R.weekInfo(T);const l5=(await op(L1[0],{op:'state'})).league;ok(l5.end===w0.end,'league end = next Monday 00:00 Madrid');
 // league game cap per day
 const capP=mk('pidCAPP10','Cap');R._P(capP,true).lg={wk:R.weekInfo(T).key,s:0,g:0,w:0,band:3,cap:{k:'',n:0}};for(let g=0;g<40;g++)R.onMatchOver({mg:0,g:{},public:1,seats:[{pid:capP},{bot:1}]},[0,1]);ok((await op(capP,{op:'league'})).league.g===30,'at most 30 league games per day');
 T=w0.end+3600e3;// Monday 01:00
 let ns=await op(L1[11],{op:'state'});const pl=ns.pend.find(e=>e.kind==='league');ok(pl&&pl.rank===1&&pl.c===20000&&pl.g===10,'week end: rank 1 gets 20,000 coins + 10 diamonds (Bronze x1)');ok(pl.promo===1&&ns.league.band===1&&ns.league.g===0,'promoted to Silver, new week starts at 0');
 const last=ns.league.last;ok(last&&last.rank===1&&last.promo===1,'last week summary');
 ns=await op(L1[0],{op:'state'});ok(ns.league.band===0,'a low ranked Bronze player is not demoted');
 const lowP=ns.pend.find(e=>e.kind==='league');ok(!lowP||lowP.c<=4000,'low rank gets at most the top-10 reward or the played reward');
 const few=mk('pidFEW_11','Few');T=w0.end+3600e3;R.onMatchOver({mg:0,g:{},public:1,seats:[{pid:few},{bot:1}]},[0,1]);day(7);R._rollWeeks();ok(!(await op(few,{op:'state'})).pend.some(e=>e.kind==='league'),'fewer than 5 games = no league reward');
 // demotion
 T=Date.UTC(2027,2,17,10);const sil=[];for(let i=0;i<10;i++){const p=mk('pidSL'+String(i).padStart(6,'0'),'S'+i);sil.push(p);R._P(p,true).lg={wk:R.weekInfo(T).key,s:0,g:0,w:0,band:1,cap:{k:'',n:0}}}
 sil.forEach((p,i)=>{for(let g=0;g<5;g++)R.onMatchOver({mg:0,g:{},public:1,seats:[{pid:p},{bot:1}]},[i%2?0:1,i%2?1:0])});
 day(7);const sx=await op(sil[0],{op:'state'});ok(sx.league.band===0||sx.league.band===1,'settlement ran');
 const bands=[];for(const p of sil)bands.push((await op(p,{op:'state'})).league.band);ok(bands.filter(b=>b===0).length===2&&bands.filter(b=>b===2).length===2,'with 10 players: top 20% (2) promoted, bottom 20% (2) demoted: '+bands.join(','));

 console.log('club weekly challenge');
 const cl={id:'club1',name:'Falcon Squad',badge:'🦅',members:[],max:30,level:3};D.clubs.club1=cl;
 const cm=['pidCL000001','pidCL000002','pidCL000003'].map((p,i)=>mk(p,'C'+i));cm.forEach(p=>{cl.members.push(fid(p));D.users[fid(p)].club='club1'});
 T=Date.UTC(2027,0,5,10);let ci=await op(cm[0],{op:'club'});ok(ci.club.name==='Falcon Squad'&&ci.goal===20&&ci.wins===0,'goal for a 3 member club is 20 (minimum), progress 0');
 for(let i=0;i<8;i++)R.onMatchOver({mg:0,g:{},public:1,seats:[{pid:cm[0]},{pid:cm[1]}]},[0,1]);
 ci=await op(cm[1],{op:'club'});ok(ci.wins===8&&ci.mine===0,'wins are counted for the winner only');
 ci=await op(cm[0],{op:'club'});ok(ci.ms[0].at===5&&ci.ms[1].at===10&&ci.ms[2].at===20&&ci.wins>=5,'milestones at 5, 10 and 20 wins for a goal of 20');
 let cc=await op(cm[0],{op:'club_claim',i:1});ok(!cc.ok&&cc.error==='locked','milestone 2 (10 wins) still locked at 8');
 cc=await op(cm[0],{op:'club_claim',i:0});ok(cc.ok&&cc.granted.c===3000,'milestone 1 pays 3,000 coins to a member with 8 wins');
 cc=await op(cm[1],{op:'club_claim',i:0});ok(!cc.ok&&cc.error==='minwins','a member with fewer than 3 wins cannot claim');
 R.onMatchOver({mg:0,g:{},public:1,seats:[{pid:cm[1]},{pid:cm[0]}]},[0,1]);R.onMatchOver({mg:0,g:{},public:1,seats:[{pid:cm[1]},{pid:cm[0]}]},[0,1]);R.onMatchOver({mg:0,g:{},public:1,seats:[{pid:cm[1]},{pid:cm[0]}]},[0,1]);
 cc=await op(cm[1],{op:'club_claim',i:0});ok(cc.ok&&cc.granted.c===3000,'member with 3 wins claims milestone 1 (3,000 coins)');
 cc=await op(cm[1],{op:'club_claim',i:0});ok(cc.ok&&cc.dup,'second claim pays nothing');
 T=Date.UTC(2027,0,12,10);ci=await op(cm[0],{op:'club'});ok(ci.wins===0,'new week = new challenge');

 console.log('monthly track');
 T=Date.UTC(2027,0,5,10);const tp=mk('pidTRK00001','Trk');let tk=(await op(tp,{op:'track'})).track;ok(tk.levels===20&&tk.per===100&&tk.pts===0&&tk.rewards.length===20,'20 levels, 100 points each');
 for(let i=0;i<6;i++)R.onMatchOver({mg:0,g:{},public:1,seats:[{pid:tp},{bot:1}]},[0,1]);
 tk=(await op(tp,{op:'track'})).track;ok(tk.pts===6*35&&tk.level===2,'win = 35 points (10 game + 25 win); 210 points = level 2');
 let tc=await op(tp,{op:'track_claim',lvl:3});ok(!tc.ok&&tc.error==='locked','level 3 locked');
 tc=await op(tp,{op:'track_claim',lvl:1});ok(tc.ok&&tc.granted.c===1000,'level 1: 1,000 coins');tc=await op(tp,{op:'track_claim',lvl:1});ok(tc.dup,'level 1 only once');
 tc=await op(tp,{op:'track_claim',lvl:2});ok(tc.ok&&tc.granted.g===2,'level 2: 2 diamonds');
 for(let i=0;i<30;i++)R.onMatchOver({mg:0,g:{},public:1,seats:[{pid:tp},{bot:1}]},[0,1]);tk=(await op(tp,{op:'track'})).track;ok(tk.pts<=2000&&tk.level>=8,'daily game cap keeps points bounded ('+tk.pts+')');
 ok(tk.rewards[3].it&&tk.rewards[3].it.type==='dice'&&tk.rewards[3].it.id,'level 4 is a cosmetic with a concrete item id');
 T=Date.UTC(2027,1,2,10);ok((await op(tp,{op:'track'})).track.pts===0,'new month resets the track');

 console.log('Lucky 7 Daily Guess');
 T=Date.UTC(2027,0,5,10);const gp=mk('pidGES00001','Gus');let g=(await op(gp,{op:'guess'})).guess;ok(g.left===3&&g.adLeft===1&&g.max===3,'3 free tries, 1 extra by video');
 ok(Math.abs(g.chance.under+g.chance.seven+g.chance.over-1)<1e-9&&Math.abs(g.chance.seven-6/36)<1e-9,'chances 15/36, 6/36, 15/36');
 const fake=(a,b)=>()=>[a,b];const gold=W.get(gp).c;
 // play with a deterministic roll through the module internals: call op with rnd by temporarily using exported hook
 const play=async(pick,a,b)=>{const m=require('./retention.js');return m._guess(gp,pick,fake(a,b))};
 let p1=await play('over',4,5);ok(p1.ok&&p1.win&&p1.total===9&&p1.granted.c===800&&W.get(gp).c===gold+800,'over 7 and total 9: wins 800 coins');
 let p2=await play('under',6,6);ok(p2.ok&&!p2.win&&p2.granted.c===100&&p2.granted.g===0&&W.get(gp).c===gold+900,'wrong guess: only a 100 coin thank you, balance never goes down');
 let p3=await play('seven',3,4);ok(p3.win&&p3.granted.c===2500&&p3.granted.g===1,'exactly 7: 2,500 coins + 1 diamond');
 let p4=await play('under',1,2);ok(!p4.ok&&p4.error==='notries','4th try is refused');
 let ad=await op(gp,{op:'guess_ad'});ok(ad.ok&&ad.guess.left===1,'rewarded video gives one extra try');ad=await op(gp,{op:'guess_ad'});ok(!ad.ok&&ad.error==='limit','only one video try per day');
 p4=await play('under',1,2);ok(p4.ok&&p4.win,'extra try can be played');p4=await play('under',1,2);ok(!p4.ok,'no more tries');
 ok(!(await op(gp,{op:'guess_buy'})).ok&&(await op(gp,{op:'guess_buy'})).error==='op','tries cannot be bought (no such operation)');
 day(1);ok((await op(gp,{op:'guess'})).guess.left===3,'new day: 3 tries again');
 ok(!(await op(gp,{op:'guess_play',pick:'bet'})).ok,'bad pick refused');
 const stat={under:0,seven:0,over:0};for(let i=0;i<3600;i++){const a=crypto.randomInt(1,7)+crypto.randomInt(1,7);stat[a<7?'under':a>7?'over':'seven']++}ok(Math.abs(stat.seven/3600-1/6)<.03,'dice sanity');

 console.log('Ramadan / Eid card');
 T=Date.UTC(2027,1,10,10);const ep=mk('pidEVT00001','Evt');let es=(await op(ep,{op:'state'})).events;const ram=es.find(e=>e.id==='ram27');ok(ram&&ram.state==='live'&&ram.est===1&&ram.goals.length===3,'Ramadan event is live in the estimated window (dates are estimates)');
 const play8=()=>{for(let i=0;i<12;i++)R.onMatchOver({mg:0,g:{},public:1,seats:[{pid:ep},{bot:1}]},[0,1])};
 play8();es=(await op(ep,{op:'state'})).events;ok(es.find(e=>e.id==='ram27').n===8,'8 games per day count toward Ramadan goals');
 let ec=await op(ep,{op:'ev_claim',id:'ram27',which:0});ok(!ec.ok&&ec.error==='locked','goal 1 needs 10 games');
 day(1);play8();ec=await op(ep,{op:'ev_claim',id:'ram27',which:0});ok(ec.ok&&ec.granted.c===5000,'goal 1 (10 games): 5,000 coins');ec=await op(ep,{op:'ev_claim',id:'ram27',which:0});ok(ec.dup,'goal paid once');
 ec=await op(ep,{op:'ev_claim',id:'eidf27',which:'gift'});ok(!ec.ok&&ec.error==='time','Eid gift is not claimable before Eid');
 T=Date.UTC(2027,2,10,10);ec=await op(ep,{op:'ev_claim',id:'eidf27',which:'gift'});ok(ec.ok&&ec.granted.c===10000&&ec.granted.g===5,'Eid gift: 10,000 coins + 5 diamonds');ec=await op(ep,{op:'ev_claim',id:'eidf27',which:'gift'});ok(ec.dup,'Eid gift once');

 console.log('family tables');
 const fp=mk('pidFAM00001','Fam');let f1=await op(fp,{op:'ft_save',name:'Sunday Family Table',rules:{unlock:'16',safePair:true},seats:4});ok(f1.ok&&/^[A-Z2-9]{5}$/.test(f1.table.code)&&f1.table.rules,'table saved with a 5 character code and normalised rules');
 const code=f1.table.code;let f2=await op(fp,{op:'ft_save',code,name:'Sunday Family Table 2',rules:null});ok(f2.ok&&f2.table.code===code&&f2.table.name.endsWith('2')&&f2.table.rules===null,'same code after editing (classic rules stored as null)');
 ok((await op(Bp,{op:'ft_get',code})).ok,'anyone can read a table by code');ok(!(await op(Bp,{op:'ft_save',code,name:'x'})).ok,'only the owner can edit');
 ok((await op(fp,{op:'ft_live',code,room:'AB12CD'})).ok&&(await op(Bp,{op:'ft_get',code})).table.live==='AB12CD','owner publishes the live room code');
 T+=4*3600e3;ok((await op(Bp,{op:'ft_get',code})).table.live==='','live room expires after 3 hours');
 for(let i=0;i<4;i++)await op(fp,{op:'ft_save',name:'T'+i});ok(!(await op(fp,{op:'ft_save',name:'six'})).ok,'at most 5 tables per player');
 ok((await op(fp,{op:'ft_del',code})).ok&&!(await op(Bp,{op:'ft_get',code})).ok,'delete');

 console.log('Sultan VIP (Google Play)');
 const vp=mk('pidVIP00001','Vip');T=Date.UTC(2027,0,5,10);const tok='tok_'+'x'.repeat(40),acct=B.acctOf(vp);
 let vr=await op(vp,{op:'vip_verify',product:'ls_vip_weekly',token:tok});ok(!vr.ok&&vr.error==='unconfigured'&&vr.retry,'without Play credentials nothing is granted (app keeps the purchase pending)');
 let gp_={st:'SUBSCRIPTION_STATE_ACTIVE',exp:T+7*864e5,prod:'ls_vip_weekly',ack:false,acct};const calls=[];
 B.setFetcher(async(method,url)=>{calls.push(method+' '+url);if(/tokens\/[^/]+:acknowledge$/.test(url)){gp_.ack=true;return {s:200,j:{}}}
  if(/subscriptionsv2\/tokens/.test(url))return {s:200,j:{subscriptionState:gp_.st,acknowledgementState:gp_.ack?'ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED':'ACKNOWLEDGEMENT_STATE_PENDING',lineItems:[{productId:gp_.prod,expiryTime:new Date(gp_.exp).toISOString()}],externalAccountIdentifiers:{obfuscatedExternalAccountId:gp_.acct}}};return {s:404,j:null}});
 vr=await op(vp,{op:'vip_verify',product:'ls_bogus',token:tok});ok(!vr.ok&&vr.error==='product','unknown product refused');
 vr=await op(vp,{op:'vip_verify',product:'ls_vip_weekly',token:tok});ok(vr.ok&&vr.vip.active&&vr.vip.prod==='ls_vip_weekly'&&vr.vip.auto,'verified purchase: VIP active, auto-renewing');
 ok(calls.some(c=>/acknowledge/.test(c))&&gp_.ack,'the server acknowledges the purchase (Google refunds unacknowledged purchases after 3 days)');
 let vd=await op(vp,{op:'vip_daily'});ok(vd.ok&&vd.granted.g===10,'daily VIP gift: 10 diamonds');vd=await op(vp,{op:'vip_daily'});ok(vd.dup&&W.get(vp).g===20,'only once per day');day(1);vd=await op(vp,{op:'vip_daily'});ok(vd.ok&&vd.granted.g===10,'next day again');
 const thief=mk('pidTHF00001','Thief');vr=await op(thief,{op:'vip_verify',product:'ls_vip_weekly',token:tok});ok(!vr.ok,'another player cannot reuse the token ('+vr.error+')');
 gp_.acct='someone-else';const thief2=mk('pidTHF00002','Thief2');vr=await op(thief2,{op:'vip_verify',product:'ls_vip_weekly',token:'tok2_'+'y'.repeat(40)});ok(!vr.ok&&vr.error==='account','purchase made for another account id is refused');gp_.acct=acct;
 // renewal / cancel / expiry through RTDN
 const msg=(type)=>({message:{data:Buffer.from(JSON.stringify({version:'1.0',packageName:'com.ludosultan.game',subscriptionNotification:{version:'1.0',notificationType:type,purchaseToken:tok,subscriptionId:'ls_vip_weekly'}})).toString('base64')}});
 gp_.exp=T+14*864e5;let rt=await R.rtdn(msg(2));ok(rt.ok&&(await op(vp,{op:'vip'})).vip.exp===gp_.exp,'renewal notification extends the expiry');
 gp_.st='SUBSCRIPTION_STATE_CANCELED';await R.rtdn(msg(3));let vi=(await op(vp,{op:'vip'})).vip;ok(vi.active&&!vi.auto,'cancelled: still VIP until the paid period ends, no auto-renew');
 T=gp_.exp+1000;vi=(await op(vp,{op:'vip'})).vip;ok(!vi.active,'after the paid period: VIP off');
 gp_.st='SUBSCRIPTION_STATE_ON_HOLD';gp_.exp=T+864e5;await R.rtdn(msg(5));ok(!(await op(vp,{op:'vip'})).vip.active,'account hold: VIP off');
 gp_.st='SUBSCRIPTION_STATE_IN_GRACE_PERIOD';await R.rtdn(msg(6));ok((await op(vp,{op:'vip'})).vip.active,'grace period keeps VIP');
 rt=await R.rtdn({message:{data:Buffer.from(JSON.stringify({testNotification:{version:'1.0'}})).toString('base64')}});ok(rt.ok&&rt.ignored,'test notifications are acknowledged');
 B.setFetcher(async()=>({s:503,j:null}));rt=await R.rtdn(msg(2));ok(!rt.ok&&rt.retry,'Google error: ask Pub/Sub to retry');B.setFetcher(null);
 ok((await op(vp,{op:'nothing'})).error==='op','unknown ops are refused');

 console.log('retention',n,'ok');
 await store.flush();process.exit(0);
}).catch(e=>{console.error(e);process.exit(1)});
