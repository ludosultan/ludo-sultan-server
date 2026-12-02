// 3.16.5 public profile (Leaderboard tap): whitelisted stats, wallet balances, earned, rank, no private data, blocked viewers get nothing
const a=require('assert'),{spawn}=require('child_process'),WS=require('ws'),fs=require('fs'),os=require('os'),path=require('path');
const PP=require('./pubprofile.js');
// unit
{const u={fid:'BBB111',pid:'SECRETPID',email:'x@y.z',games:20,wins:30,caps:5,best:4,earn:123456,coins:99,gems:7,created:1700000000000,items:{dice:3,token:2}};
 const pubObj={fid:'BBB111',num:123456,name:'Bob',avatar:'🐯',level:9,cc:'PK',frame:'gold',online:true,friend:false,pid:'LEAK',email:'LEAK'};
 const E=[{pid:'p1',fid:'AAA111',tr:50,wins:5},{pid:'p2',fid:'BBB111',tr:70,wins:7,gm:{ludo:{g:9,w:4}}}];
 const p=PP.build(u,pubObj,E,{c:5000,g:12,earned:900});
 a.strictEqual(p.stats.rank,1);a.strictEqual(p.stats.rankTotal,2);a.strictEqual(p.stats.trophies,70);a.strictEqual(p.stats.coins,5000);a.strictEqual(p.stats.gems,12);
 a.strictEqual(p.stats.earned,123456);a.strictEqual(p.stats.wins,20,'wins clamped to games');a.strictEqual(p.stats.winRate,100);a.strictEqual(p.stats.games_by.ludo.g,9);
 const s=JSON.stringify(p);['SECRETPID','LEAK','x@y.z','pid','email'].forEach(k=>a.ok(!s.includes(k),'leaks '+k));
 const hu=Object.assign({},u,{hideWealth:1});const hp=PP.build(hu,pubObj,E,{c:5000,g:12,earned:900},'AAA111');a.strictEqual(hp.stats.hidden,true);['coins','gems','earned'].forEach(k=>a.ok(!(k in hp.stats),k+' must not be sent when hidden'));a.ok(!JSON.stringify(hp).includes('5000'));
 const own=PP.build(hu,pubObj,E,{c:5000,g:12,earned:900},'BBB111');a.strictEqual(own.stats.coins,5000);
 const q=PP.build(u,pubObj,E,null);a.strictEqual(q.stats.coins,99);a.strictEqual(q.stats.gems,7);
 a.strictEqual(PP.build(null,pubObj,E,null),null)}
// wallet earned counter
{process.env.DATA_FILE=require('os').tmpdir()+'/ls-pp-wal-'+process.pid+'.json';const W=require('./wallet.js');W.credit('pw',1000,0,'t',[],true);W.credit('pw',500,2,'t');W.sync('pw',{dc:300,dg:0,n:1});a.strictEqual(W.get('pw').earned,1800,'wallet tracks lifetime earned')}
// end to end
const PORT=8231,DATA=path.join(os.tmpdir(),'ls-pp-test-'+process.pid+'.json');try{fs.unlinkSync(DATA)}catch(e){}
let srv;const start=()=>new Promise(res=>{srv=spawn('node',[path.join(__dirname,'index.js')],{env:Object.assign({},process.env,{PORT,DATA_FILE:DATA,LB_FILE:DATA+'.lb',TOUR_FILE:DATA+'.t',PERSIST_MS:20,BOT_MS:100})});srv.stdout.once('data',()=>res())});
function client(pid,name,prof){return new Promise(res=>{const ws=new WS('ws://localhost:'+PORT);const q=[],waits=[];const C={ws,pid,name,q,send:o=>ws.send(JSON.stringify(o)),
 wait:(pred,ms=3000)=>new Promise((ok,ko)=>{const i=q.findIndex(pred);if(i>=0){ok(q.splice(i,1)[0]);return}const w={pred,ok};waits.push(w);setTimeout(()=>{const k=waits.indexOf(w);if(k>=0){waits.splice(k,1);ko(new Error('timeout '+name))}},ms)})};
 ws.on('message',d=>{const m=JSON.parse(d);const i=waits.findIndex(w=>w.pred(m));if(i>=0){const w=waits.splice(i,1)[0];w.ok(m)}else q.push(m)});
 ws.on('open',()=>C.send({t:'hello',pid,name,avatar:'🦁',prof}));
 C.wait(m=>m.t==='welcome').then(w=>{C.fid=w.fid;return C.wait(m=>m.t==='social')}).then(()=>res(C))})}
const T=t=>m=>m.t===t,sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{try{await start();
 const A=await client('pidA-'+Date.now(),'Alice',{level:5,wins:3,games:9}),B=await client('pidB-'+Date.now(),'Bobby',{level:9,wins:12,games:30,caps:44,best:6,cc:'PK'});
 B.send({t:'prof',prof:{level:9,wins:12,games:30,caps:44,best:6,cc:'PK',earn:250000,coins:777,gems:5,items:{dice:3,token:2,'bad key':9}}});
 B.send({t:'lbpost',name:'Bobby',av:'🐯',tr:40,wins:12,cc:'PK',city:'Lahore',gm:{ludo:{g:30,w:12}}});await sleep(300);
 A.send({t:'pprofile',fid:B.fid});let r=await A.wait(T('pprofile'));a.ok(r.p,'profile returned');a.strictEqual(r.p.name,'Bobby');a.strictEqual(r.p.level,9);a.strictEqual(r.p.cc,'PK');
 a.strictEqual(r.p.stats.trophies,40);a.strictEqual(r.p.stats.rank,1);a.strictEqual(r.p.stats.games,30);a.strictEqual(r.p.stats.winRate,40);a.strictEqual(r.p.stats.earned,250000);a.strictEqual(r.p.stats.coins,777);a.strictEqual(r.p.stats.gems,5);
 a.deepStrictEqual(r.p.stats.items,{dice:3,token:2});a.strictEqual(r.p.stats.games_by.ludo.w,12);a.strictEqual(r.p.friend,false);a.strictEqual(r.p.self,false);
 const s=JSON.stringify(r);['pid','email','key','"pidB'].forEach(k=>a.ok(!s.toLowerCase().includes(k.toLowerCase()),'leaks '+k));
 // hide my wealth over the wire
 B.send({t:'prof',prof:{level:9,wins:12,games:30,hw2:1}});await sleep(200);A.send({t:'pprofile',fid:B.fid});r=await A.wait(T('pprofile'));a.strictEqual(r.p.stats.hidden,true);a.ok(!('coins' in r.p.stats)&&!('gems' in r.p.stats)&&!('earned' in r.p.stats));a.ok(!JSON.stringify(r).includes('250000')&&!JSON.stringify(r).includes('777'));
 B.send({t:'pprofile',fid:B.fid});r=await B.wait(T('pprofile'));a.strictEqual(r.p.stats.coins,777,'owner sees own wealth');
 B.send({t:'prof',prof:{level:9,wins:12,games:30,hw2:0}});await sleep(200);
 // numeric player id works too
 A.send({t:'pprofile',fid:String(r.p.num)});r=await A.wait(T('pprofile'));a.strictEqual(r.p.name,'Bobby');
 // unknown id -> p:null
 A.send({t:'pprofile',fid:'ZZZZZZ'});r=await A.wait(T('pprofile'));a.strictEqual(r.p,null);
 // own profile
 A.send({t:'pprofile',fid:A.fid});r=await A.wait(T('pprofile'));a.strictEqual(r.p.self,true);
 // blocked: Bobby blocks Alice -> Alice sees nothing
 B.send({t:'block',fid:A.fid});await sleep(300);A.send({t:'pprofile',fid:B.fid});r=await A.wait(T('pprofile'));a.strictEqual(r.p,null,'blocked viewer gets nothing');
 console.log('test-pubprofile OK');process.exitCode=0}catch(e){console.error('test-pubprofile FAIL',e);process.exitCode=1}finally{srv&&srv.kill();setTimeout(()=>process.exit(),100)}})();
