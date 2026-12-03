// 3.17 VIP Club: diamonds spent on the server wallet, expiry set server-side. Play subscriptions (ls_vip_*) are not touched.
const {spawn}=require('child_process'),a=require('assert'),path=require('path'),fs=require('fs'),os=require('os');
{process.env.DATA_FILE=os.tmpdir()+'/ls-vip-'+process.pid+'.json';const W=require('./wallet.js');
 a.strictEqual(W.VIPP[7].g,1000);a.strictEqual(W.VIPP[30].g,3500);
 W.credit('pv',0,5000,'seed',[],true);
 let r=W.vipBuy('pv',{d:7});a.ok(r.ok&&r.spent.g===1000&&r.spent.c===0,JSON.stringify(r));
 a.strictEqual(W.get('pv').g,4000);
 a.ok((W.get('pv').vip||0)>Date.now()+6.9*864e5);a.ok((W.get('pv').vip||0)<Date.now()+7.1*864e5);
 a.strictEqual(W.pub(W.get('pv')).vip,W.get('pv').vip);
 const first=W.get('pv').vip;
 r=W.vipBuy('pv',{d:7});a.ok(r.ok&&r.spent.g===1000);a.strictEqual(W.get('pv').g,3000);
 a.ok(W.get('pv').vip-first>6.9*864e5&&W.get('pv').vip-first<7.1*864e5,'stacks on current expiry');
 r=W.vipBuy('pv',{d:30});a.ok(!r.ok&&r.error==='funds');a.strictEqual(W.get('pv').g,3000,'no spend on fail');a.strictEqual(W.get('pv').vip, first + 7*864e5);
 W.credit('pv',0,500,'topup');
 r=W.vipBuy('pv',{d:30});a.ok(r.ok&&r.spent.g===3500);a.strictEqual(W.get('pv').g,0);
 a.ok(W.get('pv').vip-first>36.9*864e5&&W.get('pv').vip-first<37.2*864e5,'7+7+30 days from first expiry');
 r=W.vipBuy('nowallet',{d:7});a.ok(!r.ok&&r.error==='nowallet');
 r=W.vipBuy('pv',{d:14});a.ok(!r.ok&&r.error==='tier');
 r=W.vipBuy('pv',{});a.ok(!r.ok&&r.error==='tier');
 a.strictEqual(W.get('pv').g,0,'invalid tier spends nothing');
 console.log('unit OK')}
const PORT=24180+Math.floor(Math.random()*800);const D=fs.mkdtempSync(path.join(os.tmpdir(),'lsvip-'));
const env={...process.env,PORT,TURN_MS:300,BOT_MS:8,OFFLINE_MS:30,QUICK_MS:250,ANIM_MS:5,NOMOVE_MS:5,REROLL_WIN:5,FORGET_MS:600000,
 DATA_FILE:D+'/s.json',TOUR_FILE:D+'/t.json',EVENTS_FILE:D+'/e.json',LB_FILE:D+'/l.json',LO_FILE:D+'/lo.json',LOP_FILE:D+'/lop.json',WAL_FILE:D+'/w.json',EV3_FILE:D+'/ev3.json'};
delete env.DATABASE_URL;
const srv=spawn('node',[path.join(__dirname,'index.js')],{env,stdio:['ignore','pipe','inherit']});
const post=async(p,b)=>{const r=await fetch('http://localhost:'+PORT+p,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(b||{})});return {s:r.status,j:await r.json().catch(()=>null)}};
(async()=>{try{await new Promise((ok,ko)=>{const t=setTimeout(()=>ko(new Error('server start')),15000);srv.stdout.on('data',d=>{if(/server on/.test(d)){clearTimeout(t);ok()}})});
 let r=await post('/api/wallet',{pid:'x',op:'vip',d:7});a.ok(r.s===401&&r.j.error==='key','no key');
 const pid='t-vip-'+Math.random().toString(36).slice(2,10);
 const ha=await post('/api/hello',{pid});a.ok(ha.j&&ha.j.key,'hello key');const key=ha.j.key;
 let w=await post('/api/wallet',{pid,key,op:'sync',seed:{c:100,g:1200}});a.ok(w.j.ok);a.strictEqual(w.j.w.g,1200);a.strictEqual(w.j.w.vip||0,0);
 r=await post('/api/wallet',{pid,key,op:'vip',d:7});a.ok(r.j.ok&&r.j.spent.g===1000,JSON.stringify(r.j));
 a.strictEqual(r.j.w.g,200);a.ok(r.j.vip>Date.now()+6.9*864e5);
 const got=await post('/api/wallet',{pid,key,op:'get'});a.strictEqual(got.j.w.g,200);a.strictEqual(got.j.w.vip,r.j.vip);
 r=await post('/api/wallet',{pid,key,op:'vip',d:30});a.ok(!r.j.ok&&r.j.error==='funds');a.strictEqual((await post('/api/wallet',{pid,key,op:'get'})).j.w.g,200);
 r=await post('/api/wallet',{pid,key,op:'vip',d:99});a.ok(!r.j.ok&&r.j.error==='tier');
 console.log('http OK');console.log('test-vip OK');srv.kill();process.exit(0)}catch(e){console.error(e);srv.kill();process.exit(1)}})();
