// Run: node server/test-wallet-skus.js
const os=require('os'),path=require('path'),fs=require('fs'),assert=require('assert');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'wsku-'));
const store=require('./store.js');
let n=0;const ok=(c,m)=>{assert.ok(c,m);n++;console.log('  ✓',m)};
store.init({wallet:{file:path.join(dir,'w.json'),def:{},split:true}}).then(()=>{
  const W=require('./wallet.js');
  ok(W.SKUS.ls_gems_100.g===200&&W.SKUS.ls_gems_100_ios.g===200,'android and iOS 100 packs both grant 200 gems');
  W.sync('and',{seed:{c:0,g:0}});
  W.sync('ios',{seed:{c:0,g:0}});
  let r=W.iap('and','ls_gems_100','androidtoken1');
  ok(r.ok&&r.w.g===200,'ls_gems_100 credits 200 gems');
  r=W.iap('ios','ls_gems_100_ios','iostoken001');
  ok(r.ok&&r.w.g===200,'ls_gems_100_ios credits 200 gems');
  r=W.iap('ios','ls_gems_100_ios','iostoken001');
  ok(r.ok&&r.dup&&r.w.g===200,'same iOS token is not granted twice');
  console.log('wallet skus',n,'ok');
}).catch(e=>{console.error(e);process.exit(1)});
