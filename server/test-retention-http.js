// Run: node server/test-retention-http.js   (real server on temp data: /api/ret auth, a real online match feeds league/track, claims pay the wallet)
const os=require('os'),path=require('path'),fs=require('fs'),assert=require('assert'),{spawn}=require('child_process'),WebSocket=require('ws');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'rth-')),PORT=19900+Math.floor(Math.random()*90);
const f=n=>path.join(dir,n);
const env=Object.assign({},process.env,{PORT:String(PORT),DATA_FILE:f('s.json'),TOUR_FILE:f('t.json'),EVENTS_FILE:f('e.json'),LB_FILE:f('lb.json'),LO_FILE:f('lo.json'),LOP_FILE:f('lop.json'),WAL_FILE:f('w.json'),EV3_FILE:f('ev3.json'),RET_FILE:f('ret.json'),
 TURN_MS:'400',BOT_MS:'5',OFFLINE_MS:'20',QUICK_MS:'600',ANIM_MS:'5',NOMOVE_MS:'5',PLAY_RTDN_SECRET:'sekrit'});delete env.DATABASE_URL;
const B='http://127.0.0.1:'+PORT;let n=0;const ok=(c,m)=>{assert.ok(c,m);n++;console.log('  ✓',m)};
const post=async(p,b)=>{const r=await fetch(B+p,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(b)});let j=null;try{j=await r.json()}catch(e){}return {s:r.status,j}};
const wait=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{const srv=spawn(process.execPath,[path.join(__dirname,'index.js')],{env,stdio:['ignore','pipe','pipe']});let log='';srv.stdout.on('data',d=>log+=d);srv.stderr.on('data',d=>log+=d);
 for(let i=0;i<60;i++){try{if((await fetch(B+'/health')).ok)break}catch(e){}await wait(250)}
 try{
  const pid='retpid-'+Math.random().toString(36).slice(2,10);const h=await post('/api/hello',{pid,ver:'3.16.3',vc:68,name:'Ret'});const key=h.j.key;ok(key,'device registered');
  const R=(o)=>post('/api/ret',Object.assign({pid,key},o));
  ok((await post('/api/ret',{pid,op:'state'})).s===401,'no key: 401');ok((await post('/api/ret',{pid,key:'bad',op:'state'})).s===401,'wrong key: 401');
  let s=await R({op:'state'});ok(s.s===200&&s.j.ok&&s.j.league.band===0&&s.j.guess.left===3&&s.j.track.levels===20&&s.j.vip.active===false,'state works for a registered device');
  ok(s.j.cfg.products.weekly==='ls_vip_weekly'&&s.j.cfg.products.monthly==='ls_vip_monthly','state lists the two subscription product ids');
  ok((await R({op:'vip_verify',product:'ls_vip_weekly',token:'x'.repeat(30)})).j.error==='unconfigured','VIP verification refuses while Play credentials are not configured');
  ok((await post('/api/billing/rtdn',{})).s===403,'RTDN webhook needs the secret');ok((await post('/api/billing/rtdn?token=sekrit',{message:{data:Buffer.from('{"testNotification":{}}').toString('base64')}})).j.ok,'RTDN test notification accepted with the secret');
  ok((await fetch(B+'/admin/api/ret/cfg')).status===403,'admin config needs an owner login');
  const w=await post('/api/wallet',{pid,key,op:'sync',seed:{c:5000,g:50}});ok(w.j.w.c===5000,'wallet seeded');
  const g=await R({op:'guess_play',pick:'over'});ok(g.j.ok&&typeof g.j.total==='number'&&g.j.total>=2&&g.j.total<=12&&g.j.guess.left===2&&(g.j.win?g.j.granted.c===800||g.j.granted.c===2500:g.j.granted.c===100),'a guess is rolled on the server and pays '+JSON.stringify(g.j.granted));
  const wb=await post('/api/wallet',{pid,key,op:'get'});ok(wb.j.w.c>=5100,'the reward is in the server wallet ('+wb.j.w.c+')');
  const ft=await R({op:'ft_save',name:'Test Table',rules:{six:false},seats:4});ok(ft.j.ok&&ft.j.table.code.length===5,'family table saved over HTTP');
  // a real online match (the server fills with computer players) feeds the league and the track
  await new Promise((res,rej)=>{const ws=new WebSocket('ws://127.0.0.1:'+PORT);let seat=-1,done=false;const to=setTimeout(()=>rej(new Error('match timeout')),150000);
   ws.on('open',()=>ws.send(JSON.stringify({t:'hello',name:'Ret',pid})));
   ws.on('message',b=>{const m=JSON.parse(b);if(m.t==='welcome')ws.send(JSON.stringify({t:'quick',mode:'quick',size:2,night:false}));if(m.t==='room')seat=m.you;
    if(m.t==='state'&&m.phase==='roll'&&m.g.turn===seat)ws.send(JSON.stringify({t:'roll'}));
    if(m.t==='rolled'&&m.pi===seat&&m.moves.length){const o=m.moves[Math.floor(Math.random()*m.moves.length)];ws.send(JSON.stringify({t:'move',ti:o.ti,di:o.di}))}
    if(m.t==='over'&&!done){done=true;clearTimeout(to);setTimeout(()=>{ws.close();res()},300)}})});
  s=await R({op:'state'});ok(s.j.league.g===1&&s.j.league.s>=1&&s.j.track.pts>=10,'a finished online match counts for the league ('+s.j.league.s+' pts) and the track ('+s.j.track.pts+' pts)');
  const l=await R({op:'league'});ok(l.j.league.rows.length===1&&l.j.league.rows[0].me,'league standings list the player');
  console.log('retention http',n,'ok');srv.kill();process.exit(0)
 }catch(e){console.error('FAIL',e.message);console.error(log.slice(-1500));srv.kill();process.exit(1)}})();
