// 3.16.5 badge rewards: ladder validation, once per badge, credited to the server wallet
const a=require('assert'),os=require('os');process.env.DATA_FILE=os.tmpdir()+'/ls-bd-'+process.pid+'.json';
const BD=require('./badges.js'),W=require('./wallet.js');
a.strictEqual(BD.LIST.length,20);a.strictEqual(BD.REWARD.length,20);
a.strictEqual(BD.top({games:4}),-1);a.strictEqual(BD.top({games:5,wins:0,kills:0,deaths:0}),0);a.strictEqual(BD.top({games:10,wins:3,kills:0,deaths:0}),1);
a.strictEqual(BD.top({games:160,wins:100,kills:50,deaths:30}),7,'Striker: 160 games, 62%, K/D 1.67');a.strictEqual(BD.top({games:5000,wins:4000,kills:900,deaths:100}),19);
a.strictEqual(BD.top({games:300,wins:10,kills:0,deaths:50}),0,'win% too low blocks the ladder at Newcomer... then First Steps needs 30%');
W.credit('pb',100,1,'seed',[],true);
let r=W.badge('pb',{i:0},{games:5});a.ok(r.ok&&r.granted.c===500&&r.granted.g===0);a.strictEqual(W.get('pb').c,600);
r=W.badge('pb',{i:0},{games:5});a.ok(r.ok&&r.dup&&r.granted.c===0);a.strictEqual(W.get('pb').c,600,'paid once');
r=W.badge('pb',{i:2},{games:5});a.ok(!r.ok&&r.error==='locked');
r=W.badge('pb',{i:1},{games:12,wins:5,kills:3,deaths:3});a.ok(r.ok&&r.granted.c===1000);
r=W.badge('pb',{i:2},{games:30,wins:15,kills:6,deaths:6});a.ok(r.ok&&r.granted.c===2000&&r.granted.g===2);a.deepStrictEqual(r.w.badges,[0,1,2]);
r=W.badge('pb',{i:99},{games:1e6});a.ok(!r.ok&&r.error==='badge');r=W.badge('nowallet',{i:0},{games:5});a.ok(!r.ok&&r.error==='nowallet');
console.log('test-badges OK');process.exit(0);
