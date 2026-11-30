// Run: node server/test-apple.js
const crypto=require('crypto'),assert=require('assert'),os=require('os'),path=require('path'),fs=require('fs');
delete process.env.DATABASE_URL;
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'acc-apple-'));
process.env.ACC_FILE=path.join(dir,'a.json');
const {verifyApple}=require('./accounts.js');

function b64u(o){return Buffer.from(typeof o==='string'?o:JSON.stringify(o)).toString('base64url')}
const {publicKey,privateKey}=crypto.generateKeyPairSync('rsa',{modulusLength:2048});
const jwk=publicKey.export({format:'jwk'});jwk.kid='t1';jwk.alg='RS256';jwk.use='sig';
const keys=[jwk];
const other=crypto.generateKeyPairSync('rsa',{modulusLength:2048}).privateKey;
function token(body,hdr={alg:'RS256',kid:'t1',typ:'JWT'},key=privateKey){
  const h=b64u(hdr),p=b64u(body);
  const sig=crypto.sign('RSA-SHA256',Buffer.from(h+'.'+p),key);
  return h+'.'+p+'.'+sig.toString('base64url');
}
const rawNonce='raw-nonce-abc';
const nonce=crypto.createHash('sha256').update(rawNonce).digest('hex');
const now=Math.floor(Date.now()/1000);
const base={iss:'https://appleid.apple.com',aud:'com.ludosultan.game',sub:'001234.abcdef.1234',email:'player@example.com',email_verified:'true',nonce,exp:now+600,iat:now};

let n=0;const ok=(c,m)=>{assert.ok(c,m);n++;console.log('  ✓',m)};
function fails(fn,want,m){return fn().then(()=>{throw new Error('expected fail: '+m)}).catch(e=>{if(e.message==='expected fail: '+m)throw e;ok(String(e.message||e).includes(want),m+' ('+e.message+')')})}

(async()=>{
  const p=await verifyApple(token(base),rawNonce,keys);
  ok(p.sub==='001234.abcdef.1234'&&p.email==='player@example.com','valid Apple token returns sub + email');
  await fails(()=>verifyApple(token({...base,aud:'com.other.app'}),rawNonce,keys),'wrong audience','wrong aud rejected');
  await fails(()=>verifyApple(token({...base,iss:'https://example.com'}),rawNonce,keys),'bad issuer','wrong iss rejected');
  await fails(()=>verifyApple(token({...base,exp:now-120}),rawNonce,keys),'expired','expired token rejected');
  await fails(()=>verifyApple(token(base,undefined,other),rawNonce,keys),'bad signature','bad signature rejected');
  await fails(()=>verifyApple(token(base),'other-nonce',keys),'bad nonce','nonce mismatch rejected');
  await fails(()=>verifyApple(token(base,{alg:'ES256',kid:'t1'}),rawNonce,keys),'bad alg','non-RS256 rejected');
  const noNonce=await verifyApple(token({...base,nonce:undefined}),undefined,keys);
  ok(noNonce.sub===base.sub,'nonce optional when client omits it');

  const store=require('./store.js');
  await store.init({});
  const msgs=[];
  const acc=require('./accounts.js')({send:(ws,m)=>msgs.push(m),social:{}});
  await acc.ready();
  const prevFetch=global.fetch;
  global.fetch=async(url,...rest)=>{
    if(String(url).includes('appleid.apple.com/auth/keys'))return {ok:true,json:async()=>({keys})};
    return prevFetch(url,...rest);
  };
  const ws={},c={name:'Guest'};
  acc.handle({t:'acc_cfg'},'pid1',c,ws);
  await new Promise(r=>setTimeout(r,30));
  ok(msgs.some(m=>m.t==='acccfg'&&m.apple===true),'acc_cfg reports apple true');
  msgs.length=0;
  acc.handle({t:'acc_social',provider:'apple',token:token(base),nonce:rawNonce,name:'Khawar'},'pid1',c,ws);
  await new Promise(r=>setTimeout(r,80));
  const created=msgs.find(m=>m.t==='acc'&&m.ok);
  ok(created&&created.created&&created.token&&created.acct.prov==='apple'&&created.acct.name==='Khawar'&&created.pid==='pid1','social apple creates account, keeps first name');
  const tok=created.token;
  msgs.length=0;
  acc.handle({t:'acc_social',provider:'apple',token:token(base),nonce:rawNonce},'pid2',{name:'Other'},ws);
  await new Promise(r=>setTimeout(r,80));
  const again=msgs.find(m=>m.t==='acc'&&m.ok);
  ok(again&&!again.created&&again.acct.id===created.acct.id,'same Apple sub signs in to the same account');
  msgs.length=0;
  acc.handle({t:'acc_delete',token:tok},'pid1',c,ws);
  await new Promise(r=>setTimeout(r,80));
  ok(msgs.some(m=>m.t==='accdeleted'),'Apple account deletes without a password');
  msgs.length=0;
  acc.handle({t:'acc_resume',token:tok},'pid1',c,ws);
  await new Promise(r=>setTimeout(r,80));
  ok(msgs.some(m=>m.t==='acc'&&m.ok===false),'session is gone after delete');
  global.fetch=prevFetch;
  console.log('apple accounts',n,'ok');
})().catch(e=>{console.error(e);process.exit(1)});
