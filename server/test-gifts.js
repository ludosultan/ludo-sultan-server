// 3.17 live gifts + server-owned emotes + badge items. node server/test-gifts.js
const {spawn}=require('child_process'),WebSocket=require('ws'),a=require('assert'),path=require('path'),fs=require('fs'),os=require('os');
// ---- unit: wallet spend / buy / badge items ----
{process.env.DATA_FILE=os.tmpdir()+'/ls-gf-'+process.pid+'.json';const W=require('./wallet.js'),CO=require('./cosmetics.js');
 a.strictEqual(Object.keys(CO.GIFTS).length,106);a.strictEqual(CO.GIFTS.rose,1);a.strictEqual(CO.GIFTS.fireworks,20);a.strictEqual(CO.GIFTS.sultanpalace,1250);a.strictEqual(CO.GIFTS.legend,3000);
 ['lionthrone','skyfalcon','galaxyportal','desertstallion','oasisnight','grandpalace'].forEach(k=>a.ok(CO.GIFTS[k]>=3500&&CO.GIFTS[k]<=5000,k));a.strictEqual(CO.GIFTS.grandpalace,5000);
 a.ok(Object.values(CO.GIFTS).every(p=>Number.isInteger(p)&&p>=1&&p<=5000));
 W.credit('pg',1000,600,'seed',[],true);
 let r=W.spend('pg',0,50,'gift x');a.ok(r.ok);a.strictEqual(W.get('pg').g,550);
 r=W.spend('pg',0,5000,'gift big');a.ok(!r.ok&&r.error==='funds');a.strictEqual(W.get('pg').g,550,'no partial spend');
 r=W.spend('nowallet',0,1,'x');a.ok(!r.ok&&r.error==='nowallet');
 r=W.buy('pg',{kind:'emote',id:'shocked'});a.ok(r.ok&&r.spent.c===100);a.strictEqual(W.get('pg').c,900);a.ok(W.owns('pg','e:shocked'));
 r=W.buy('pg',{kind:'emote',id:'shocked'});a.ok(r.ok&&r.dup);a.strictEqual(W.get('pg').c,900,'charged once');
 r=W.buy('pg',{kind:'emote',id:'sultanmode'});a.ok(!r.ok&&r.error==='item');
 r=W.buy('pg',{kind:'emote',id:'salute'});a.ok(!r.ok&&r.error==='badgeonly');
 r=W.buy('pg',{kind:'emote',id:'laugh'});a.ok(!r.ok,'legacy emotes are not server items');
 const g3=Object.keys(CO.EMOTES).find(k=>CO.EMOTES[k].g===300);r=W.buy('pg',{kind:'emote',id:g3});a.ok(r.ok&&r.spent.g===300);a.strictEqual(W.get('pg').g,250);
 r=W.buy('pg',{kind:'dice',id:'emerald'});a.ok(!r.ok&&r.error==='kind');
 r=W.badge('pg',{i:4},{games:60,wins:30,kills:10,deaths:10});a.ok(r.ok&&r.granted.c===5000);a.deepStrictEqual(r.items,[{k:'emote',id:'salute'}]);a.ok(W.owns('pg','e:salute'),'badge grants the exclusive emote');
 r=W.badge('pg',{i:3},{games:60,wins:30,kills:10,deaths:10});a.ok(r.ok&&r.items.length===0);
 console.log('unit OK')}
// ---- online: lgift relay + emote ownership on chat ----
const PORT=23180+Math.floor(Math.random()*800);const D=fs.mkdtempSync(path.join(os.tmpdir(),'lsgift-'));
const env={...process.env,PORT,TURN_MS:300,BOT_MS:8,OFFLINE_MS:30,QUICK_MS:250,ANIM_MS:5,NOMOVE_MS:5,REROLL_WIN:5,FORGET_MS:600000,GIFT_COOL:60,
 DATA_FILE:D+'/s.json',TOUR_FILE:D+'/t.json',EVENTS_FILE:D+'/e.json',LB_FILE:D+'/l.json',LO_FILE:D+'/lo.json',LOP_FILE:D+'/lop.json',WAL_FILE:D+'/w.json',EV3_FILE:D+'/ev3.json'};
delete env.DATABASE_URL;
const srv=spawn('node',[path.join(__dirname,'index.js')],{env,stdio:['ignore','pipe','inherit']});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const until=(fn,label,ms=15000)=>new Promise((ok,ko)=>{const t0=Date.now();const i=setInterval(()=>{let v=false;try{v=fn()}catch(e){}if(v){clearInterval(i);ok()}else if(Date.now()-t0>ms){clearInterval(i);ko(new Error('timeout '+label))}},8)});
const post=async(p,b)=>{const r=await fetch('http://localhost:'+PORT+p,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(b)});return r.json()};
function client(name){return new Promise((res,rej)=>{const pid='t-'+name+'-'+Math.random().toString(36).slice(2,10);const ws=new WebSocket('ws://localhost:'+PORT);const c={ws,name,pid,room:null,state:null,chats:[],toasts:[],gifts:[],ok:[],no:[]};
 ws.on('open',()=>ws.send(JSON.stringify({t:'hello',name,pid})));ws.on('error',rej);
 ws.on('message',b=>{const m=JSON.parse(b);if(m.t==='welcome')res(c);if(m.t==='room')c.room=m;if(m.t==='state')c.state=m;if(m.t==='chat')c.chats.push(m);if(m.t==='toast')c.toasts.push(m);if(m.t==='lgift')c.gifts.push(m);if(m.t==='lgiftok')c.ok.push(m);if(m.t==='lgiftno')c.no.push(m)})})}
const S=(c,o)=>c.ws.send(JSON.stringify(o));
(async()=>{try{await new Promise(r=>srv.stdout.on('data',d=>{if(/server on/.test(d))r()}));
 const A=await client('Amira'),B=await client('Bilal');
 const ha=await post('/api/hello',{pid:A.pid});a.ok(ha.key,'device key');A.key=ha.key;
 let w=await post('/api/wallet',{pid:A.pid,key:A.key,op:'sync',seed:{c:5000,g:300}});a.strictEqual(w.w.g,300);
 S(A,{t:'create',size:2,opts:{mode:'classic'}});await until(()=>A.room&&A.room.code,'room');S(B,{t:'join',code:A.room.code});await until(()=>A.room.players.length===2,'join');if(!A.room.started)S(A,{t:'start'});await until(()=>A.state&&B.state,'start');
 // gift without key / unknown gift / not enough diamonds
 S(A,{t:'lgift',gid:'rose'});await until(()=>A.no.length===1,'nokey');a.strictEqual(A.no[0].error,'key');
 S(A,{t:'lgift',gid:'nope',key:A.key});await until(()=>A.no.length===2,'nogift');a.strictEqual(A.no[1].error,'gift');
 S(A,{t:'lgift',gid:'sultanpalace',key:A.key});await until(()=>A.no.length===3,'funds');a.strictEqual(A.no[2].error,'funds');a.strictEqual(B.gifts.length,0,'nothing relayed when not paid');
 // paid gift: charged once, relayed to both with sender name, combo counts up
 await wait(80);S(A,{t:'lgift',gid:'fireworks',key:A.key,to:B.room.you});await until(()=>A.ok.length===1&&B.gifts.length===1&&A.gifts.length===1,'relay');
 a.strictEqual(A.ok[0].w.g,280);a.strictEqual(B.gifts[0].gid,'fireworks');a.strictEqual(B.gifts[0].name,'Amira');a.strictEqual(B.gifts[0].from,A.room.you);a.strictEqual(B.gifts[0].to,B.room.you);a.strictEqual(B.gifts[0].combo,1);
 await wait(80);S(A,{t:'lgift',gid:'fireworks',key:A.key});await until(()=>B.gifts.length===2,'combo');a.strictEqual(B.gifts[1].combo,2);
 S(A,{t:'lgift',gid:'rose',key:A.key});await until(()=>A.no.length===4,'cool');a.strictEqual(A.no[3].error,'slow');
 w=await post('/api/wallet',{pid:A.pid,key:A.key,op:'get'});a.strictEqual(w.w.g,260,'300 - 20 - 20');
 // emotes: legacy passes, new emote blocked until bought on the server
 S(A,{t:'chat',text:'\u00a7e:laugh'});await until(()=>B.chats.some(m=>m.text==='\u00a7e:laugh'),'legacy emote');
 S(A,{t:'chat',text:'\u00a7e:shocked'});await until(()=>A.toasts.some(m=>/Unlock/.test(m.msg)),'blocked');a.ok(!B.chats.some(m=>m.text==='\u00a7e:shocked'));
 const bu=await post('/api/wallet',{pid:A.pid,key:A.key,op:'buy',kind:'emote',id:'shocked'});a.ok(bu.ok&&bu.spent.c===100&&bu.w.items['e:shocked']);
 S(A,{t:'chat',text:'\u00a7e:shocked'});await until(()=>B.chats.some(m=>m.text==='\u00a7e:shocked'),'owned emote relayed');
 S(B,{t:'chat',text:'hello'});await until(()=>A.chats.some(m=>m.text==='hello'),'plain chat');
 console.log('online OK');console.log('test-gifts OK');srv.kill();process.exit(0)}catch(e){console.error(e);srv.kill();process.exit(1)}})();
