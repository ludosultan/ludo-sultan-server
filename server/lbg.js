// Per-game leaderboards (Ludo, Snakes & Ladders, Chess and each mini game). Pure helpers, used by app.js and test-lbg.js.
const GKEYS=['ludo','snl','chess','callbreak','tarneeb','baloot','jackaroo','domino','okey','tavla','carrom'];
const cap=(n,m)=>Math.max(0,Math.min(m,n|0));
// client sends {key:{g,w}}; keep only known games, ints, w<=g
function clean(gm){const out={};if(!gm||typeof gm!=='object')return out;for(const k of GKEYS){const x=gm[k];if(!x||typeof x!=='object')continue;const g=cap(x.g,1e6),w=Math.min(g,cap(x.w,1e6));if(g>0)out[k]={g,w}}return out}
const score=x=>x.w*3+x.g;                 // 3 points per win, 1 per game played
// entries: [{pid,fid,name,av,cc,city,gm}] -> sorted rows of one game
function board(entries,game){return entries.filter(e=>e&&e.gm&&e.gm[game]&&e.gm[game].g>0).map(e=>({e,x:e.gm[game]})).sort((a,b)=>score(b.x)-score(a.x)||b.x.w-a.x.w||a.x.g-b.x.g||String(a.e.fid).localeCompare(String(b.e.fid)))}
const row=(r,i)=>({rank:i+1,fid:r.e.fid||'',num:r.e.num||0,name:r.e.name,av:r.e.av,cc:r.e.cc||'',g:r.x.g,w:r.x.w,pts:score(r.x)});
function top(entries,game,pid,n){const b=board(entries,game);const i=b.findIndex(r=>r.e.pid===pid);return {rows:b.slice(0,n||100).map(row),rank:i<0?0:i+1,total:b.length,me:i<0?null:row(b[i],i)}}
function ranksFor(entries,pid){const out={};for(const k of GKEYS){const b=board(entries,k);const i=b.findIndex(r=>r.e.pid===pid);if(i>=0)out[k]={rank:i+1,total:b.length,g:b[i].x.g,w:b[i].x.w}}return out}

// 3.16.5 real boards: only real player installs. Hidden (filter only, nothing is deleted): our own QA/test installs, trophy totals that
// cannot be earned (a win is worth at most 30), and duplicate installs (same name, country, city, avatar, trophies and wins).
const TEST_FIDS=new Set(['48B935','404F64','877FF6','77D36A','56602B','F7C564','02D40C','3DF551','F6B63A','031AD0','D782BB','4F3821','944C2C','7F0035']);
const TEST_NAME=/^\s*(qa\s*tester|tester|test)\s*\d*\s*$/i;
function realOk(e){if(!e||!e.fid)return false;if(TEST_FIDS.has(String(e.fid).toUpperCase()))return false;if(TEST_NAME.test(String(e.name||'')))return false;
 const tr=e.tr|0,w=e.wins|0;if(tr>60*Math.max(1,w))return false;return true}
function dedupe(list){const best=new Map();for(const e of list){const k=[e.name,e.cc,e.city,e.av,e.tr,e.wins].join('|').toLowerCase();const o=best.get(k);if(!o||(e.t|0)>(o.t|0))best.set(k,e)}return [...best.values()]}
function real(entries){return dedupe(entries.filter(realOk))}
// trophy board rows (Local / National / Friends / Global). Zero-trophy installs are left out, except for the Friends tab.
// users = social profiles by fid, used to show the player's current avatar and photo key instead of the one posted with the score
function trophyRows(entries,scope,users,n,numFor,dispName){let a=real(entries);if(scope!=='friends')a=a.filter(e=>(e.tr|0)>0);
 a.sort((x,y)=>(y.tr|0)-(x.tr|0)||(y.wins|0)-(x.wins|0)||(x.t|0)-(y.t|0));
 return a.slice(0,n||100).map((e,i)=>{const u=users&&users[e.fid];const nm=(u&&u.name)||e.name;const r={rank:i+1,fid:e.fid,num:numFor?numFor(e.fid):0,name:dispName?dispName(nm,e.fid):nm,av:(u&&u.avatar)||e.av,cc:e.cc||'',city:e.city||'',tr:e.tr|0,wins:e.wins|0};if(u&&u.avx)r.avx=u.avx;if(u&&u.level)r.level=u.level;return r})}
module.exports={GKEYS,clean,score,board,top,ranksFor,realOk,real,trophyRows,TEST_FIDS};
