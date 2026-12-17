// ソフトテニスのルール(純粋関数)。画面にもDBにも依存しない。
export const SL={live:'試合中',review:'結果確認中',wait:'待機',done:'終了'};
export const need=m=>(m.fmt+1)/2;                       // 5G→3 / 7G→4 / 9G→5 ゲーム先取
export const isFinal=m=>{const n=need(m);return m.status!=='done'&&m.ga===n-1&&m.gb===n-1};
export const server=m=>Math.floor((m.pa+m.pb+1)/2)%2===0?'a':'b'; // ファイナル: 1本目A、以降は合計が奇数になるごとに交代
export const ptl=(a,b)=>a>=3&&b>=3?(a===b?'デュース':a>b?'A アド':'B アド'):a+'-'+b;
export const cur=m=>isFinal(m)?m.pa+'-'+m.pb:ptl(m.pa,m.pb);
export const team=(S,id)=>S.teams.find(t=>t.id===id);
const snap=m=>({ga:m.ga,gb:m.gb,pa:m.pa,pb:m.pb,status:m.status,win:m.win,chg:m.chg,how:m.how??null,mode:m.mode??null,t0:m.t0??null,t1:m.t1??null,pw:m.pw??null,cf:m.cf?{...m.cf}:null,n:m.log.length,gl:(m.games??[]).length});
const push=m=>{m.hist.push(snap(m));if(m.hist.length>300)m.hist.shift()};
// ポイント加算。戻り値=チェンジサイズのタイミングか(通常: 奇数ゲーム終了時 / ファイナル: 合計6の倍数)
// 最終ポイントで試合終了。二者確認が有効なら『結果確認中』で止め、選手・審判の確認後に送信して確定する。
function finalize(S,m){m.status='done';m.win=m.pw;m.how='normal';m.mode='point';m.t1=Date.now();m.pw=null;m.cf=null}
export const twoStep=S=>S.tournament?.twoStep!==false;
export function addPoint(S,m,k){if(m.status==='done'||m.status==='review')return false;push(m);
 const fin=isFinal(m),T=fin?m.fp:4,o=k==='a'?'b':'a';m.chg=false;m.games??=[];if(m.status==='wait')m.status='live';m.t0??=Date.now();
 m.log.push({k,g:m.ga+m.gb,f:fin});m['p'+k]++;
 if(m['p'+k]>=T&&m['p'+k]-m['p'+o]>=2){m.games.push({a:m.pa,b:m.pb,f:fin});m['g'+k]++;m.pa=m.pb=0;
  if(m['g'+k]>=need(m)){m.pw=m[k];if(twoStep(S)){m.status='review';m.cf={p:false,r:false}}else finalize(S,m)}else if((m.ga+m.gb)%2===1)m.chg=true;
 }else if(fin&&(m.pa+m.pb)%6===0)m.chg=true;
 sync(S);return m.chg}
export function undo(S,m){const s=m.hist.pop();if(!s)return;const{n,gl,...r}=s;Object.assign(m,r);m.log.length=n;m.games??=[];m.games.length=gl;sync(S)}
export function setStatus(S,m,s){push(m);m.status=s;m.win=s==='done'&&m.ga!==m.gb?(m.ga>m.gb?m.a:m.b):null;m.how=m.win?'normal':null;m.mode=m.win?'point':null;m.chg=false;m.pw=null;m.cf=null;if(s!=='wait')m.t0??=Date.now();m.t1=s==='done'?(m.t1??Date.now()):null;if(s==='wait')m.t0=null;sync(S)}
// 試合を未開始に戻す(スコア・内訳・ログを消す)
export const resetMatch=m=>{Object.assign(m,{win:null,status:'wait',ga:0,gb:0,pa:0,pb:0,chg:false,how:null,mode:null,games:[],t0:null,t1:null,pw:null,cf:null});m.log.length=0;m.hist.length=0};
export const started=m=>m.status!=='wait'||m.ga||m.gb||m.pa||m.pb||m.log.length>0;
export const nextOf=(S,m)=>S.matches.find(y=>y.ev===m.ev&&y.r===m.r+1&&y.i===Math.floor(m.i/2));
// 勝者を次ラウンドへ反映。対戦相手が変わった次戦が既に始まっていたら、その試合は未開始に戻す。
export function sync(S){const M=S.matches;for(const m of M.filter(x=>x.r>0).sort((x,y)=>x.r-y.r)){
 const f=i=>M.find(y=>y.ev===m.ev&&y.r===m.r-1&&y.i===i),oa=m.a,ob=m.b;m.a=f(m.i*2)?.win??null;m.b=f(m.i*2+1)?.win??null;
 if((oa!==m.a||ob!==m.b)&&started(m)||(m.win&&m.win!==m.a&&m.win!==m.b))resetMatch(m)}}

// ───── 本部(結果入力) ─────
// 終了理由。通常終了以外は勝者を直接指定する。
export const HOW={normal:'通常終了',def:'棄権(DEF)',ret:'途中棄権(RET)',wo:'不戦勝(W.O.)',dq:'失格(DQ)'};
export const HOWS={def:'棄権',ret:'途中棄権',wo:'不戦勝',dq:'失格'};
// 1ゲームの点数が正しいか。T=先取ポイント(通常4 / ファイナルは7か4)。T-T(デュース)以降は2ポイント差ちょうどで決着。
export const validGame=(a,b,T)=>{const h=Math.max(a,b),l=Math.min(a,b);return h>=T&&h-l>=2&&(h===T||h-l===2)};
const isInt=x=>Number.isInteger(x)&&x>=0;
// 入力内容を検査して、確定してよい結果(res)かエラー文(err)を返す。r={ga,gb,games:[{a,b}|null..],win:'a'|'b'|null,how}
export function checkResult(m,r){const n=need(m),how=r.how||'normal';let ga=r.ga,gb=r.gb,win=r.win;
 if(!HOW[how])return{err:'終了理由が不正です'};
 if(how==='wo'){ga=gb=0}
 if(!isInt(ga)||!isInt(gb))return{err:'ゲームカウントは0以上の整数で入力してください'};
 const rows=how==='wo'?[]:(r.games||[]).slice(0,ga+gb),has=rows.map(g=>g&&Number.isInteger(g.a)&&Number.isInteger(g.b));
 let games=[];
 if(rows.some((g,i)=>g&&(g.a!=null||g.b!=null)&&!has[i]))return{err:'ゲーム内訳は A・B 両方の点数を整数で入力してください'};
 if(rows.some((g,i)=>has[i])){
  if(rows.length<ga+gb||has.some(x=>!x))return{err:'ゲーム内訳は全ゲーム分を入力するか、すべて空欄にしてください'};
  let ca=0,cb=0;
  for(let i=0;i<rows.length;i++){const{a,b}=rows[i],fin=ca===n-1&&cb===n-1,T=fin?m.fp:4;
   if(ca>=n||cb>=n)return{err:`第${i}ゲームでカウントが${n}に達しているため、第${i+1}ゲーム以降は入力できません`};
   if(a<0||b<0||!validGame(a,b,T))return{err:`${fin?'FINAL':'第'+(i+1)+'ゲーム'}の点数 ${a}-${b} がルールに合いません(${T}ポイント先取・${T-1}-${T-1}以降は2ポイント差)`};
   a>b?ca++:cb++;games.push({a,b,f:fin})}
  if(ca!==ga||cb!==gb)return{err:`ゲーム内訳から数えたカウントは ${ca}-${cb} で、入力した ${ga}-${gb} と一致しません`}}
 if(how==='normal'){
  if(!((ga===n&&gb<n)||(gb===n&&ga<n)))return{err:`通常終了は、どちらかが${n}ゲームを先取し、相手が${n-1}ゲーム以下である必要があります(${m.fmt}ゲームマッチ)`};
  win=ga>gb?'a':'b'}
 else{
  if(ga>=n||gb>=n)return{err:`ゲームカウントが${n}に達しています。通常終了として入力してください`};
  if(win!=='a'&&win!=='b')return{err:'勝者(A/B)を選択してください'}}
 return{res:{ga,gb,games,win,how}}}
// 結果を確定: 状態を終了にして勝者を次ラウンドへ反映。進行入力の途中経過(ポイント・ログ)は破棄する。
export function applyResult(S,m,res){Object.assign(m,{ga:res.ga,gb:res.gb,pa:0,pb:0,status:'done',win:m[res.win],how:res.how,mode:'result',games:res.games,chg:false,t0:res.t0??m.t0??null,t1:res.t1??Date.now(),pw:null,cf:null});
 m.log.length=0;m.hist.length=0;sync(S)}
// 二者確認: key='p'(選手) / 'r'(審判)。両方そろうと送信できる。
export function confirmSide(S,m,key){if(m.status!=='review'||!m.cf)return;m.cf[key]=!m.cf[key]}
export function sendResult(S,m){if(m.status!=='review'||!m.cf||!m.cf.p||!m.cf.r)return false;finalize(S,m);sync(S);return true}
// 結果を取り消して未開始に戻す(次戦が始まっていれば次戦も戻る)
export function clearResult(S,m){resetMatch(m);sync(S)}
