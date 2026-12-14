import {addPoint,sync,isFinal,need} from './rules.js';
const rng=s=>()=>{s|=0;s=s+0x6D2B79F5|0;let t=Math.imul(s^s>>>15,1|s);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296};
const AFF=['日本学連','日本連盟','高体連','東京','三重','愛知','北海道','広島'],ORG=['早稲田大学','天理大学','日本体育大学','ヨネックス','岡崎城西高校','NTT西日本','上宮高校','CROSSTY'];
const SUR='植田 亀安 米澤 上岡 川﨑 白川 本倉 船水 岡崎 御手洗 中村 福田 飯田 山本 石井 長谷部 農上 釜田 飯降 増田 野口 山口 小林 渡辺'.split(' '),GN='璃音 隼豆 優 俊介 康平 雄己 健太郎 颯人 光琉 友哉 海斗 喜大 航仁 一輝 佑一 凱大'.split(' ');
export function makeSeed(){const R=rng(7),teams=[],matches=[];let id=1;
 const courts=['ショーコート','B01','B02','B03'].map((n,i)=>({id:'c'+(i+1),name:n}));
 const staff=[['山田 太郎','審判'],['佐藤 花子','審判'],['鈴木 一郎','審判'],['高橋 美咲','記録']].map(([name,role],i)=>({id:'s'+(i+1),name,role}));
 for(const [ev,n,g] of [['男子ダブルス',16,'M'],['女子ダブルス',8,'W']]){
  for(let i=0;i<n;i++)teams.push({id:g+(i+1),ev,seed:i+1,name:SUR[(i*3+(g==='W'?5:0))%SUR.length]+GN[i%GN.length]+'/'+SUR[(i*5+2)%SUR.length]+GN[(i+7)%GN.length],affil:'['+AFF[i%8]+']'+ORG[(i*3)%8],ci:false,cit:null});
  const names=n===16?['1R','QF','SF','FR']:['QF','SF','FR'];
  names.forEach((rn,r)=>{for(let i=0;i<n/2**(r+1);i++)matches.push({id:id++,ev,rn,r,i,rr:n===16?r:r+1,a:r===0?g+(i*2+1):null,b:r===0?g+(i*2+2):null,
   status:'wait',ga:0,gb:0,pa:0,pb:0,win:null,fmt:n===16?[7,7,9,9][r]:[5,7,9][r],fp:7,chg:false,how:null,mode:null,games:[],t0:null,t1:null,court:null,order:0,day:1,ref:null,log:[],hist:[]})})}
 matches.sort((x,y)=>x.rr-y.rr||x.ev.localeCompare(y.ev)||x.i-y.i);
 const cnt={};matches.forEach(m=>{m.day=m.rr<=1?1:2;const k=cnt[m.day]=(cnt[m.day]??-1)+1;m.court=courts[k%4].id;m.order=Math.floor(k/4)+1;m.ref=staff[k%3].id});
 const S={v:1,tournament:{name:'第1回 ソフトテニス オープン',date:'2026-11-07',twoStep:false},courts,staff,teams,matches};sync(S);
 const game=(m,k)=>{const o=k==='a'?'b':'a';for(let j=R()*3|0;j>0;j--)addPoint(S,m,o);for(let j=0;j<4;j++)addPoint(S,m,k)};
 for(const m of matches){if(!m.a||!m.b)continue;
  if(m.rr===0||(m.rr===1&&m.i<2)){for(let g=0;m.status!=='done'&&g<3000;g++)addPoint(S,m,R()<.5?'a':'b')}
  else if(m.rr===1&&m.i===2){if(m.ev==='男子ダブルス'){for(let g=0;!isFinal(m);g++)game(m,g%2?'b':'a');for(let j=0;j<6;j++)addPoint(S,m,j%2?'b':'a')}else{game(m,'a');game(m,'b');addPoint(S,m,'a');addPoint(S,m,'b')}}}
 S.tournament.twoStep=true;
 const base=new Date(S.tournament.date+'T09:00:00').getTime();
 // チェックイン(受付): 試合済みのペアは受付済み。未試合のペアは一部を未受付にしてモックにする
 const played=new Set(matches.filter(m=>m.status!=='wait').flatMap(m=>[m.a,m.b]));
 teams.forEach(t=>{t.ci=played.has(t.id)||t.seed%4!==0;t.cit=t.ci?base-(30-(t.seed%6)*4)*60000:null});
 for(const m of matches){if(m.status==='wait')continue;const t=base+((m.day-1)*24*60+(m.order-1)*40)*60000;m.t0=t;if(m.status==='done')m.t1=t+(20+(m.ga+m.gb)*3)*60000}
 return S}
