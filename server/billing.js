// Google Play subscription check for Sultan VIP (subscriptions v2 API). Needs two things from the owner (see docs/RETENTION-SETUP.md):
//   GOOGLE_PLAY_SA_JSON  service account JSON (raw or base64) that has "View financial data" + "Manage orders and subscriptions" in Play Console
//   PLAY_PACKAGE         defaults to com.ludosultan.game
// Without them check() answers {ok:false,error:'unconfigured'} and the app keeps the purchase pending (never acknowledged, never granted).
const crypto=require('crypto'),https=require('https');
const PKG=()=>process.env.PLAY_PACKAGE||'com.ludosultan.game';
const acctOf=pid=>crypto.createHash('sha256').update('ls-vip:'+pid).digest('hex').slice(0,32);
let fetcher=null;// tests replace this: (method,url,headers,body)=>Promise<{s,j}>
function setFetcher(f){fetcher=f;tokenCache={t:'',e:0}}
function raw(method,url,headers,body){if(fetcher)return fetcher(method,url,headers,body);
 return new Promise((res,rej)=>{const u=new URL(url);const rq=https.request({method,hostname:u.hostname,path:u.pathname+u.search,headers,timeout:12000},r=>{let b='';r.on('data',d=>b+=d);r.on('end',()=>{let j=null;try{j=JSON.parse(b)}catch(e){}res({s:r.statusCode,j})})});rq.on('error',rej);rq.on('timeout',()=>rq.destroy(new Error('timeout')));if(body)rq.write(body);rq.end()})}
function sa(){let s=process.env.GOOGLE_PLAY_SA_JSON||'';if(!s)return null;try{if(!s.trim().startsWith('{'))s=Buffer.from(s,'base64').toString();const j=JSON.parse(s);return j.client_email&&j.private_key?j:null}catch(e){return null}}
let tokenCache={t:'',e:0};
async function accessToken(){if(tokenCache.t&&tokenCache.e>Date.now()+60e3)return tokenCache.t;const k=sa();if(!k)return '';
 const b64=o=>Buffer.from(JSON.stringify(o)).toString('base64url'),iat=Math.floor(Date.now()/1000);
 const head=b64({alg:'RS256',typ:'JWT'}),claim=b64({iss:k.client_email,scope:'https://www.googleapis.com/auth/androidpublisher',aud:'https://oauth2.googleapis.com/token',iat,exp:iat+3000});
 const sig=crypto.createSign('RSA-SHA256').update(head+'.'+claim).sign(k.private_key).toString('base64url');
 const body='grant_type='+encodeURIComponent('urn:ietf:params:oauth:grant-type:jwt-bearer')+'&assertion='+head+'.'+claim+'.'+sig;
 const r=await raw('POST','https://oauth2.googleapis.com/token',{'Content-Type':'application/x-www-form-urlencoded','Content-Length':Buffer.byteLength(body)},body);
 if(r.s===200&&r.j&&r.j.access_token){tokenCache={t:r.j.access_token,e:Date.now()+(r.j.expires_in||3000)*1000-60e3};return tokenCache.t}return ''}
const STATE={SUBSCRIPTION_STATE_ACTIVE:'ACTIVE',SUBSCRIPTION_STATE_CANCELED:'CANCELED',SUBSCRIPTION_STATE_IN_GRACE_PERIOD:'GRACE',SUBSCRIPTION_STATE_ON_HOLD:'HOLD',SUBSCRIPTION_STATE_PAUSED:'PAUSED',SUBSCRIPTION_STATE_EXPIRED:'EXPIRED',SUBSCRIPTION_STATE_PENDING:'PENDING'};
// {ok,st,exp,prod,acct,linked,ack,needAck} | {ok:false,error,retry}
async function check(prod,tok){if(!fetcher&&!sa())return {ok:false,error:'unconfigured',retry:true};
 let t;try{t=fetcher&&!sa()?'test':await accessToken()}catch(e){return {ok:false,error:'auth',retry:true}}if(!t)return {ok:false,error:'auth',retry:true};
 let r;try{r=await raw('GET','https://androidpublisher.googleapis.com/androidpublisher/v3/applications/'+encodeURIComponent(PKG())+'/purchases/subscriptionsv2/tokens/'+encodeURIComponent(tok),{Authorization:'Bearer '+t})}catch(e){return {ok:false,error:'net',retry:true}}
 if(r.s===404||r.s===400||r.s===410)return {ok:false,error:'invalid'};if(r.s!==200||!r.j)return {ok:false,error:'http'+r.s,retry:r.s>=500||r.s===401||r.s===403||r.s===429};
 const j=r.j,li=(j.lineItems||[])[0];if(!li)return {ok:false,error:'noitem'};const exp=Date.parse(li.expiryTime||'')||0,st=STATE[j.subscriptionState]||'EXPIRED';
 if(prod&&li.productId&&li.productId!==prod)return {ok:false,error:'product'};
 const ack=j.acknowledgementState==='ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED';
 return {ok:true,st,exp,prod:li.productId||prod,acct:(j.externalAccountIdentifiers&&j.externalAccountIdentifiers.obfuscatedExternalAccountId)||'',linked:j.linkedPurchaseToken||'',ack,needAck:!ack&&(st==='ACTIVE'||st==='GRACE'||st==='CANCELED'),test:!!j.testPurchase}}
async function ack(prod,tok){if(!fetcher&&!sa())return {ok:false};try{const t=fetcher&&!sa()?'test':await accessToken();const r=await raw('POST','https://androidpublisher.googleapis.com/androidpublisher/v3/applications/'+encodeURIComponent(PKG())+'/purchases/subscriptions/'+encodeURIComponent(prod)+'/tokens/'+encodeURIComponent(tok)+':acknowledge',{Authorization:'Bearer '+t,'Content-Type':'application/json','Content-Length':2},'{}');return {ok:r.s===200||r.s===204}}catch(e){return {ok:false}}}
module.exports={check,ack,acctOf,setFetcher,STATE};
