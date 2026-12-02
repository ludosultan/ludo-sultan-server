// 3.16.5 public player profile (Leaderboard tap). Pure builder, used by app.js ('pprofile' message) and test-pubprofile.js.
// WHITELIST only: nothing from this file's output may carry email, device ids, pid, key, IP, messages, friend lists or purchase history.
const lbg=require('./lbg.js');
const cap=(n,m)=>Math.max(0,Math.min(m,Math.floor(+n)||0));
const KEYS=['fid','num','name','avatar','avx','level','cc','frame','skin','online','club','friend','pending','incoming','blocked','self'];
// pubObj = social.pub(user, viewer); entries = LB entries (already real-only); wallet = wallet.get(pid) or null
function build(u,pubObj,entries,wallet,viewerFid){
 if(!u||!pubObj)return null;
 const out={};KEYS.forEach(k=>{if(pubObj[k]!==undefined)out[k]=pubObj[k]});
 const fid=String(u.fid||'').toUpperCase();
 const e=entries.find(x=>String(x.fid||'').toUpperCase()===fid)||null;
 // trophies and rank come from the Trophy board (same rule as the public Global board: real installs only)
 const board=entries.filter(x=>(x.tr|0)>0).sort((a,b)=>(b.tr|0)-(a.tr|0)||(b.wins|0)-(a.wins|0)||(a.t|0)-(b.t|0));
 const ri=board.findIndex(x=>String(x.fid||'').toUpperCase()===fid);
 const games=cap(u.games,1e6),wins=Math.min(games,cap(u.wins,1e6));
 out.stats={
  trophies:e?cap(e.tr,1e6):0,
  rank:ri<0?0:ri+1,rankTotal:board.length,
  games,wins,winRate:games?Math.round(100*wins/games):0,
  captures:cap(u.caps,1e7),bestStreak:cap(u.best,9999),kills:cap(u.kills,1e7),deaths:cap(u.deaths,1e7),
  // hide my wealth: the owner turned it on, so the values are not put on the wire at all (hidden:true tells the app to show a lock). The owner still sees their own.
 // balances: the server wallet is the truth (3.15+ apps); older apps fall back to the number the phone last reported (null = unknown)
  coins:wallet?cap(wallet.c,1e12):(u.coins!=null?cap(u.coins,1e12):null),
  gems:wallet?cap(wallet.g,1e9):(u.gems!=null?cap(u.gems,1e9):null),
  // lifetime coins earned: the phone's own lifetime counter or what the server saw credited since 3.16.5, whichever is larger
  earned:Math.max(cap(u.earn,1e13),wallet?cap(wallet.earned,1e13):0),
  items:u.items&&typeof u.items==='object'?u.items:null,
  games_by:e&&e.gm?e.gm:{},
  since:u.created?cap(u.created,4e12):0
 };
 const hide=!!u.hideWealth&&String(viewerFid||'').toUpperCase()!==fid;
 if(hide){delete out.stats.coins;delete out.stats.gems;delete out.stats.earned;out.stats.hidden=true}
 return out}
module.exports={build,KEYS};
