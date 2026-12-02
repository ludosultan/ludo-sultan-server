// 3.16.4 b16: a match lost on the server (restart / deploy) is reported as {t:'gone'} on hello and on sync. node server/test-gone.js
const {spawn}=require('child_process'),WebSocket=require('ws'),assert=require('assert'),path=require('path'),fs=require('fs'),os=require('os');
const PORT=23080+Math.floor(Math.random()*800);const D=fs.mkdtempSync(path.join(os.tmpdir(),'lsgone-'));
const env={...process.env,PORT,TURN_MS:300,BOT_MS:8,OFFLINE_MS:30,QUICK_MS:250,ANIM_MS:5,NOMOVE_MS:5,REROLL_WIN:5,FORGET_MS:600000,
 DATA_FILE:D+'/s.json',TOUR_FILE:D+'/t.json',EVENTS_FILE:D+'/e.json',LB_FILE:D+'/l.json',LO_FILE:D+'/lo.json',LOP_FILE:D+'/lop.json',WAL_FILE:D+'/w.json',EV3_FILE:D+'/ev3.json'};
delete env.DATABASE_URL;
const srv=spawn('node',[path.join(__dirname,'index.js')],{env,stdio:['ignore','pipe','inherit']});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const until=(fn,label,ms=10000)=>new Promise((ok,ko)=>{const t0=Date.now();const i=setInterval(()=>{let v=false;try{v=fn()}catch(e){}if(v){clearInterval(i);ok()}else if(Date.now()-t0>ms){clearInterval(i);ko(new Error('timeout '+label))}},10)});
function client(name,pid,room){return new Promise((res,rej)=>{const ws=new WebSocket('ws://localhost:'+PORT);const c={ws,name,pid:pid||('t-'+name+'-'+Math.random().toString(36).slice(2,8)),gone:null,state:null,room:null};
 ws.on('open',()=>ws.send(JSON.stringify(Object.assign({t:'hello',name,pid:c.pid},room?{room}:{}))));ws.on('error',rej);
 ws.on('message',b=>{const m=JSON.parse(b);if(m.t==='welcome')res(c);if(m.t==='gone')c.gone=m;if(m.t==='state')c.state=m;if(m.t==='room')c.room=m})})}
const S=(c,o)=>c.ws.send(JSON.stringify(o));
(async()=>{await new Promise(r=>srv.stdout.on('data',d=>{if(/server on/.test(d))r()}));const R=[];
 {const A=await client('A',null,'S7VNX');await until(()=>A.gone,'gone on hello');assert.strictEqual(A.gone.code,'S7VNX');R.push('hello with a lost match -> gone');A.ws.close()}
 {const A=await client('B');S(A,{t:'sync',code:'ZZZZZ'});await until(()=>A.gone,'gone on sync');R.push('sync without a match -> gone');A.ws.close()}
 {const A=await client('C');S(A,{t:'create',size:2,opts:{mode:'classic'}});await until(()=>A.room&&A.room.code,'room');S(A,{t:'addbot'});await wait(80);S(A,{t:'start'});await until(()=>A.state,'start');
  const code=A.room.code,pid=A.pid;A.ws.close();await wait(60);const B=await client('C',pid,code);await until(()=>B.state,'state resent on reconnect');await wait(150);assert.ok(!B.gone,'live match is not gone');
  S(B,{t:'sync',code});await wait(150);assert.ok(!B.gone,'sync in a live match is not gone');R.push('reconnect to a live match -> state, no gone');B.ws.close()}
 console.log(R.map(x=>'ok - '+x).join('\n'));srv.kill();process.exit(0)})().catch(e=>{console.error('FAIL',e.message);srv.kill();process.exit(1)});
