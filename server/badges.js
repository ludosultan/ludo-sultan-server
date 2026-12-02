// 3.16.5 badge rewards. Thresholds = the app's 20 badges (src/mono.js): games AND win % AND K/D (captures / times captured).
// A badge counts only if every lower badge is earned too (strict ladder, same as the app's R.top). Each badge pays once per player (wallet.badges).
// item: reserved for exclusive dice / frame / emote ids once the new catalogues ship (null = coins and diamonds only).
const LIST=[[5,0,0],[10,30,0],[20,40,.5],[35,45,.7],[55,48,.8],[80,50,1.0],[115,52,1.1],[160,54,1.2],[220,56,1.3],[300,57,1.4],[405,58,1.5],[545,60,1.7],[730,61,1.9],[975,62,2.0],[1295,63,2.2],[1715,64,2.4],[2260,66,2.6],[2970,67,2.8],[3890,69,3.0],[5000,70,3.2]].map(([g,w,k])=>({g,w,k}));
const COINS=[500,1000,2000,3000,5000,7500,10000,15000,20000,30000,40000,60000,80000,100000,150000,200000,300000,400000,600000,1000000];
const GEMS=[0,0,2,3,5,8,10,15,20,30,40,60,80,100,150,200,300,400,600,1000];
const REWARD=COINS.map((c,i)=>({c,g:GEMS[i],item:null}));
const kd=s=>{const k=s.kills|0,d=s.deaths|0;return d?k/d:k};
function earned(s){s=s||{};const g=s.games|0,w=g?100*(s.wins|0)/g:0,k=kd(s);const out=[];LIST.forEach((b,i)=>{if(g>=b.g&&w>=b.w&&k>=b.k)out.push(i)});return out}
function top(s){const e=earned(s);let t=-1;for(let i=0;i<LIST.length;i++){if(e.includes(i))t=i;else break}return t}
module.exports={LIST,REWARD,earned,top};
