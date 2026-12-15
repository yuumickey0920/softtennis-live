// 運営システム: パスコード解除後に操作できる。(閲覧用は別アプリ。viewer-later/ 参照)
import './style.css';
import {init,get,update,reset,onChange} from './data/index.js';
import {esc,cname,sname,tname,sv,card,grid,toast,hm} from './ui.js';
import {qrSvg} from './qr.js';
import {SL,HOW,need,isFinal,server,addPoint,undo,setStatus,team,checkResult,applyResult,clearResult,nextOf,started,confirmSide,sendResult,twoStep} from './rules.js';
const PASS=String(import.meta.env.VITE_ADMIN_PASSCODE||'1234'),$=s=>document.querySelector(s);
const A={tab:'score',sel:null,fs:'all',fc:'all',pm:'ref',rf:null,rid:null,rerr:'',qrbig:false},mt=S=>S.matches.find(m=>m.id===A.sel);
const TABS=[['score','スコア'],['checkin','受付'],['court','コート割当'],['draw','ドロー編集'],['staff','担当者'],['share','設定・共有']];
// ロック: タブを閉じるまで維持(sessionStorage)。「この端末で維持」を選ぶと localStorage にも保存して再ロックまで維持。
const unlocked=()=>{try{return sessionStorage.getItem('stt:auth')==='1'||localStorage.getItem('stt:auth:keep')==='1'}catch{return false}};
const lock=()=>{try{sessionStorage.removeItem('stt:auth');localStorage.removeItem('stt:auth:keep')}catch{}};
// 閲覧用(ゲスト向け)アプリのURL。大会ごとに共有タブで入力(または VITE_LIVE_URL)。
const liveUrl=()=>String(get()?.tournament?.liveUrl||import.meta.env.VITE_LIVE_URL||'').trim();
const isLocalDB=import.meta.env.VITE_DATA_PROVIDER!=='supabase';
const vShare=S=>{const u=liveUrl();return`<h3>大会名</h3><input class="full" data-tn value="${esc(S.tournament.name)}">
 <label class="chk"><input type="checkbox" data-two ${twoStep(S)?'checked':''}><span><b>試合結果の二者確認を使う</b><br><small class="sub">試合終了後、選手と審判の両方が確認してから送信すると、結果がトーナメントに反映されます。</small></span></label>
 <h3>閲覧用(ゲスト向け)のURL</h3><p class="sub">観戦者・選手・関係者に共有する、運営システムとは別の「見るだけ」のアプリのURLです。公開したらここに入力してください。</p>
 <div class="urlbox"><input id="lu" data-lu type="url" inputmode="url" placeholder="https://(閲覧用アプリのURL)" value="${esc(u)}" aria-label="閲覧用URL"><button class="pri" data-copy ${u?'':'disabled'}>コピー</button></div>
 ${u?'':'<div class="bn">閲覧用アプリはまだ公開されていません。URLを入力するとQRコードを作成できます。</div>'}
 ${u?`<div class="qrcard"><div class="qrsvg">${qrSvg(u)}</div><div class="qrcap">${esc(S.tournament.name)}<br><small>スマホで読み取るとライブ速報が開きます</small></div></div>
 <div class="sg"><button data-qrbig>大きく表示(会場掲示)</button><button data-qrprint>印刷</button></div>`:''}
 ${isLocalDB?'<div class="bn warn">⚠ いまはブラウザ内保存(ローカル)で動作しています。<br>別端末のスマホへリアルタイムでスコアを届けるには外部DB連携が必要です。<br><small>Supabase / Firebase などの無料枠DBへ差し込めます。運営システムと閲覧用は別URLのため、外部DB連携までは閲覧用に反映されません。</small></div>':''}`};
const qrOverlay=S=>`<div id="qrov"><div class="qrbox"><div class="qrt">${esc(S.tournament.name)}</div><div class="qrbig">${qrSvg(liveUrl())}</div><div class="qru">${esc(liveUrl())}</div><p class="qrs">スマホのカメラで読み取ってください</p><div class="qrbtn"><button data-qrprint>印刷</button><button class="pri" data-qrclose>閉じる</button></div></div></div>`;
async function copyText(t){try{await navigator.clipboard.writeText(t)}catch{const i=$('#lu');i.select();document.execCommand('copy')}toast('📋 URLをコピーしました')}
const opts=(L,v,none)=>`<option value="">${none}</option>`+L.map(([id,n])=>`<option value="${id}" ${id===v?'selected':''}>${esc(n)}</option>`).join('');
function vScore(S){const L=S.matches.filter(m=>m.a&&m.b&&(A.fs==='all'||m.status===A.fs)&&(A.fc==='all'||m.court===A.fc));
 return`<div class="flt"><select data-fl="fs">${[['all','全状態'],['live','試合中'],['review','結果確認中'],['wait','待機'],['done','終了']].map(([k,l])=>`<option value="${k}" ${A.fs===k?'selected':''}>${l}</option>`).join('')}</select><select data-fl="fc"><option value="all">全コート</option>${S.courts.map(c=>`<option value="${c.id}" ${A.fc===c.id?'selected':''}>${esc(c.name)}</option>`).join('')}</select></div>${grid(S,L)}`}
const fmtT=t=>t?hm(t).padStart(5,'0'):'';
function vCheckin(S){return[...new Set(S.teams.map(t=>t.ev))].map(ev=>{const L=S.teams.filter(t=>t.ev===ev),n=L.filter(t=>t.ci).length;
  return`<div class="cisum"><b>${ev}</b><span class="chip ${n===L.length?'':'no'}">受付済 ${n} / ${L.length}</span></div>${L.map(t=>`<div class="cirow" data-q="${esc((t.name+t.affil).toLowerCase())}"><span class="sd">${t.seed}</span><span class="nm"><b>${esc(t.name)}</b><small>${esc(t.affil)}</small></span>${t.ci?`<span class="chip">${fmtT(t.cit)} 受付済</span>`:'<span class="chip no">未受付</span>'}<button class="${t.ci?'':'pri'}" data-ci="${t.id}">${t.ci?'取消':'受付'}</button></div>`).join('')}`}).join('')
  +`<button data-ciall class="dng">全員を受付済みにする</button>`}
const ciHead=S=>`<div class="flt"><input id="ciq" type="search" placeholder="ペア名・所属で検索"></div>`;
const vCourt=S=>`<div class="scr"><table><tr><th>順</th><th>試合</th><th>コート</th><th>担当</th></tr>${[...S.matches].sort((x,y)=>x.day-y.day||x.order-y.order).map(m=>`<tr><td><input type="number" min="1" value="${m.order}" data-f="order" data-id="${m.id}" style="width:56px"></td><td>${m.day}日 ${m.ev} ${m.rn}(${m.i+1})<br><small>${tname(S,m.a)} vs ${tname(S,m.b)}</small></td><td><select data-f="court" data-id="${m.id}">${opts(S.courts.map(c=>[c.id,c.name]),m.court,'未定')}</select></td><td><select data-f="ref" data-id="${m.id}">${opts(S.staff.map(s=>[s.id,s.name+'('+s.role+')']),m.ref,'未定')}</select></td></tr>`).join('')}</table></div>`;
const vDraw=S=>`<p class="sub">ペア名・所属を修正できます。対戦の組み合わせ構造は初期データのままです。</p><div class="scr"><table><tr><th>種目</th><th>#</th><th>ペア名</th><th>所属</th></tr>${S.teams.map(t=>`<tr><td>${t.ev}</td><td>${t.seed}</td><td><input value="${esc(t.name)}" data-tid="${t.id}" data-tf="name"></td><td><input value="${esc(t.affil)}" data-tid="${t.id}" data-tf="affil"></td></tr>`).join('')}</table></div><button data-reset class="dng">サンプルデータに戻す</button>`;
const vStaff=S=>`<div class="flt"><input id="sn" placeholder="氏名"><select id="sr"><option>審判</option><option>記録</option><option>進行</option></select><button data-addstaff class="pri">追加</button></div>${S.staff.map(s=>`<div class="srow"><span>${esc(s.name)} <small>${s.role}</small></span><button data-delstaff="${s.id}">削除</button></div>`).join('')||'<div class="empty">担当者がいません</div>'}`;
// 入力方式の初期値: 本部が結果入力で確定した試合は「本部」、それ以外は「審判」
const defPM=m=>m.status==='done'&&m.mode==='result'?'hq':'ref';
const rfInit=m=>({ga:m.ga,gb:m.gb,games:Array.from({length:2*need(m)-1},(_,i)=>({a:m.games?.[i]?.a??null,b:m.games?.[i]?.b??null})),win:m.win?(m.win===m.a?'a':'b'):null,how:m.how||'normal',t0:m.t0?hm(m.t0).padStart(5,'0'):'',t1:m.status==='done'&&m.t1?hm(m.t1).padStart(5,'0'):''});
const toMs=s=>{if(!/^\d{1,2}:\d{2}$/.test(s||''))return null;const[h,mi]=s.split(':').map(Number),d=new Date();d.setHours(h,mi,0,0);return d.getTime()};
const inum=(v,a)=>`<input type="number" inputmode="numeric" min="0" ${a} value="${v??''}">`;
const sb=(S,m,k)=>`<div class="sb"><b>${sv(m,k)}${tname(S,m[k])}</b><b class="g">${m['g'+k]}</b><b class="p">${m.status==='wait'?'':m['p'+k]}</b></div>`;
function reviewBody(S,m){const c=m.cf||{},w=m.pw,ok=c.p&&c.r;
 return`<div class="bn f">試合終了です。結果を確認してください</div>
 <div class="bn">勝者: ${w?tname(S,w):''}　(${m.ga} - ${m.gb})</div>
 ${m.games?.length?`<div class="lbl">ゲームごとの結果</div><div class="rvg">${m.games.map((g,i)=>`<span>${g.f?'FINAL':'第'+(i+1)}　${g.a}-${g.b}</span>`).join('')}</div>`:''}
 <div class="lbl">確認(間違いがなければ、選手と審判がそれぞれタップ)</div>
 <div class="cfrow"><button class="${c.p?'on':''}" data-cf="p">${c.p?'✅':'⬜'} 選手が確認</button><button class="${c.r?'on':''}" data-cf="r">${c.r?'✅':'⬜'} 審判が確認</button></div>
 <button class="pri sendbtn" data-send ${ok?'':'disabled'}>結果を送信(トーナメントに反映)</button>
 <button class="ghost" data-undo>↩ 訂正する(1ポイント戻す)</button>`}
function refBody(S,m){if(m.status==='review')return reviewBody(S,m);const fin=isFinal(m),st=m.status!=='wait'||m.hist.length>0,sk=server(m),nc=['a','b'].filter(k=>team(S,m[k])&&!team(S,m[k]).ci);
 return`${nc.length?`<div class="bn warn">⚠ 未受付: ${nc.map(k=>tname(S,m[k])).join(' / ')}</div>`:''}${m.status==='done'&&m.mode==='result'?`<div class="bn">本部が結果入力で確定済みです(${HOW[m.how]})。訂正は「本部」タブから行ってください。</div>`:''}
 ${fin&&m.status==='live'?`<div class="bn f">FINAL ・ ${m.fp}ポイント先取 ・ 合計${m.pa+m.pb}ポイント<br>サーブ: ${sk==='a'?'A':'B'}側 ${tname(S,m[sk])}</div>`:''}
 ${m.chg&&m.status==='live'?'<div class="bn c">🔄 チェンジサイズ(コート交代) <button data-chgok>完了</button></div>':''}
 <div class="big"><button data-pt="a" ${m.status==='done'?'disabled':''}>A +1</button><button data-pt="b" ${m.status==='done'?'disabled':''}>B +1</button><button class="u" data-undo ${m.hist.length?'':'disabled'}>↩ 1ポイント戻す(訂正)</button></div>
 <div class="lbl">試合形式${st?'(開始後は変更不可)':''}</div><div class="sg">${[5,7,9].map(f=>`<button class="${m.fmt===f?'on':''}" data-fmt="${f}" ${st?'disabled':''}>${f}ゲーム</button>`).join('')}</div>
 <div class="lbl">ファイナル${fin?'(ファイナル中は変更不可)':''}</div><div class="sg">${[7,4].map(p=>`<button class="${m.fp===p?'on':''}" data-fp="${p}" ${fin?'disabled':''}>${p}ポイント先取</button>`).join('')}</div>
 <div class="lbl">状態</div><div class="sg">${['wait','live','done'].map(s=>`<button class="${m.status===s?'on':''}" data-st="${s}">${SL[s]}</button>`).join('')}</div>`}
const winBox=(S,m,r)=>{const n=need(m),w=r.ga===n&&r.gb<n?'a':r.gb===n&&r.ga<n?'b':null;return`<div id="rfw" class="bn ${w?'f':''}">${w?`${w.toUpperCase()}　${tname(S,m[w])}(カウントから自動判定)`:'カウントを入力してください'}</div>`};
// カウント変更時は再描画せず、内訳行の表示/非表示・ラベル・勝者表示だけを更新する(Tab移動で入力欄が消えないように)
function hqSync(){const S=get(),m=mt(S),r=A.rf,n=need(m),tot=r.ga+r.gb,fin=tot===2*n-1;
 document.querySelectorAll('.rg').forEach((el,i)=>{el.hidden=i>=tot;el.firstElementChild.textContent=fin&&i===tot-1?'FINAL':'第'+(i+1)+'ゲーム'});
 const h=$('#rgl');if(h)h.hidden=!tot;const w=$('#rfw');if(w&&r.how==='normal')w.outerHTML=winBox(S,m,r)}
function hqBody(S,m){if(A.rid!==m.id){A.rf=rfInit(m);A.rid=m.id}
 const r=A.rf,n=need(m),tot=r.ga+r.gb,wo=r.how==='wo',nx=nextOf(S,m);
 return`${m.status==='live'&&(m.log.length||m.pa||m.pb)?'<div class="bn">進行入力の途中経過(ポイント記録)があります。確定すると破棄されます。</div>':''}
 <div class="lbl">終了理由</div><select data-rf="how" class="full">${Object.entries(HOW).map(([k,l])=>`<option value="${k}" ${r.how===k?'selected':''}>${l}</option>`).join('')}</select>
 <div class="lbl">${wo?'不戦勝のスコアは 0-0 で記録されます':`最終ゲームカウント(${m.fmt}ゲームマッチ・${n}ゲーム先取)`}</div>
 ${['a','b'].map(k=>`<div class="rfr"><b>${k.toUpperCase()}　${tname(S,m[k])}</b>${inum(r['g'+k],`max="${n}" data-rf="g${k}" ${wo?'disabled':''}`)}</div>`).join('')}
 <div class="lbl">勝者</div>${r.how==='normal'?winBox(S,m,r)
  :`<div class="sg">${['a','b'].map(k=>`<button class="${r.win===k?'on':''}" data-rwin="${k}">${k.toUpperCase()} ${tname(S,m[k])}</button>`).join('')}</div>`}
 ${wo?'':`<div class="lbl" id="rgl" ${tot?'':'hidden'}>ゲーム内訳(点数。入力する場合は全ゲーム分/不要なら空欄)</div>${r.games.map((g,i)=>{const fin=tot===2*n-1&&i===tot-1;
  return`<div class="rg" ${i<tot?'':'hidden'}><span>${fin?'FINAL':'第'+(i+1)+'ゲーム'}</span>${inum(g.a,`data-rg="${i}" data-rk="a" placeholder="A"`)}<i>-</i>${inum(g.b,`data-rg="${i}" data-rk="b" placeholder="B"`)}</div>`}).join('')}`}
 <div class="lbl">試合時刻(任意。空欄の開始は記録なし、終了は確定時刻)</div><div class="rgt"><span>開始</span><input type="time" data-rt="t0" value="${r.t0||''}"><i>〜</i><input type="time" data-rt="t1" value="${r.t1||''}"><span></span></div>
 ${nx?`<div class="sub">勝者は ${nx.ev} ${nx.rn}(${nx.i+1}) の${m.i%2?'B':'A'}側へ進みます</div>`:'<div class="sub">決勝です。勝者が優勝になります</div>'}
 ${A.rerr?`<div class="bn err">${esc(A.rerr)}</div>`:''}
 <div class="sg"><button class="pri" data-hqok>結果を確定</button>${m.status==='done'?'<button class="dng" data-hqclear>結果を取り消す</button>':''}</div>`}
function panel(S,m){const reason=m.status==='done'&&m.how&&m.how!=='normal';
 return`<div class="panel"><div class="sw"><b>${esc(cname(S,m.court))}・${m.ev} ${m.rn}(${m.i+1})</b><button data-close>閉じる</button></div>
 <div class="seg"><button class="${A.pm==='ref'?'on':''}" data-pm="ref">審判(進行入力)</button><button class="${A.pm==='hq'?'on':''}" data-pm="hq">本部(結果入力)</button></div>
 <div class="bd"><span class="pl">${m.fmt}ゲームマッチ(${need(m)}先取)</span>${isFinal(m)?'<span class="pl fin">FINAL</span>':''}<span class="pl">${SL[m.status]}</span>${reason?`<span class="pl dq">${HOW[m.how]}</span>`:''}</div>
 <div class="sb h"><span></span><span>ゲーム</span><span>${isFinal(m)?'FINAL':'ポイント'}</span></div>${sb(S,m,'a')}${sb(S,m,'b')}
 ${A.pm==='hq'?hqBody(S,m):refBody(S,m)}</div>`}
function gate(){$('#app').innerHTML=`<form class="gate"><img class="logo" src="/icon-192.png" alt="スグライブ" width="96" height="96"><h2>スグライブ 運営</h2><p>パスコードを入力してください</p><input name="pc" type="password" inputmode="numeric" autocomplete="off" autofocus><label class="keep"><input type="checkbox" name="keep"> この端末でロック解除を維持する</label><button class="pri">開く</button><p class="er"></p></form>`}
function render(){if(!unlocked())return gate();const S=get();if(!S)return;const m=A.sel&&mt(S);
 $('#app').innerHTML=`<header class="top"><b class="brand"><img src="/icon-192.png" alt="" width="28" height="28">スグライブ 運営</b><div class="hr"><button data-lock title="再ロック">🔒 ロック</button></div></header><div class="tabs">${TABS.map(([k,l])=>`<button class="${A.tab===k?'on':''}" data-t="${k}">${l}</button>`).join('')}</div><main>${{score:vScore,checkin:S=>ciHead(S)+vCheckin(S),court:vCourt,draw:vDraw,staff:vStaff,share:vShare}[A.tab](S)}</main><div id="ov" class="${m?'open':''}">${m?panel(S,m):''}</div>${A.qrbig?qrOverlay(S):''}`;document.body.classList.toggle('qp',A.qrbig)}
document.addEventListener('submit',e=>{e.preventDefault();if(e.target.pc.value===PASS){try{sessionStorage.setItem('stt:auth','1');if(e.target.keep.checked)localStorage.setItem('stt:auth:keep','1')}catch{}render()}else e.target.querySelector('.er').textContent='パスコードが違います'});
document.addEventListener('click',e=>{const t=e.target,g=s=>t.closest(s);
 if(g('[data-t]')){A.tab=g('[data-t]').dataset.t;return render()}
 if(g('[data-ci]')){const id=g('[data-ci]').dataset.ci;update(S=>{const t=team(S,id);t.ci=!t.ci;t.cit=t.ci?Date.now():null});return}
 if(g('[data-ciall]')){if(confirm('すべてのペアを受付済みにします。よろしいですか?'))update(S=>S.teams.forEach(t=>{if(!t.ci){t.ci=true;t.cit=Date.now()}}));return}
 if(g('[data-lock]')){lock();A.sel=null;A.qrbig=false;return render()}
 if(g('[data-copy]')){if(liveUrl())copyText(liveUrl());return}
 if(g('[data-qrbig]')){if(!liveUrl())return;A.qrbig=true;return render()}
 if(g('[data-qrclose]')){A.qrbig=false;return render()}
 if(g('[data-qrprint]')){if(!liveUrl())return;if(!A.qrbig){A.qrbig=true;render()}return void setTimeout(()=>print(),150)}
 if(g('[data-reset]')){if(confirm('すべてのデータをサンプルに戻します。よろしいですか?'))reset();return}
 if(g('[data-addstaff]')){const n=$('#sn').value.trim();if(n)update(S=>S.staff.push({id:'s'+Date.now(),name:n,role:$('#sr').value}));return}
 if(g('[data-delstaff]')){const id=g('[data-delstaff]').dataset.delstaff;update(S=>{S.staff=S.staff.filter(s=>s.id!==id);S.matches.forEach(m=>{if(m.ref===id)m.ref=null})});return}
 if(!$('#ov'))return;
 if(t.id==='ov'||g('[data-close]')){A.sel=null;A.rid=null;return render()}
 if(g('[data-pm]')){A.pm=g('[data-pm]').dataset.pm;A.rid=null;A.rerr='';return render()}
 if(g('[data-rwin]')){A.rf.win=g('[data-rwin]').dataset.rwin;A.rerr='';return render()}
 if(g('[data-hqok]')){const S=get(),m=mt(S),c=checkResult(m,A.rf);if(c.err){A.rerr=c.err;return render()}
  const nx=nextOf(S,m),ask=[];
  if(m.status!=='done'&&(m.log.length||m.pa||m.pb))ask.push('進行入力の途中経過(ポイント記録)は破棄されます。');
  if(nx&&started(nx)&&m.win!==m[c.res.win])ask.push(`次戦(${nx.rn}(${nx.i+1}))は対戦相手が変わるため、入力済みのスコアが消えて未開始に戻ります。`);
  if(ask.length&&!confirm(ask.join('\n')+'\n結果を確定しますか?'))return;
  c.res.t0=toMs(A.rf.t0);c.res.t1=toMs(A.rf.t1);if(c.res.t0&&c.res.t1&&c.res.t1<c.res.t0){A.rerr='終了時刻が開始時刻より前になっています';return render()}
  A.rerr='';A.rid=null;update(S=>applyResult(S,mt(S),c.res));toast('✅ 結果を確定しました');return}
 if(g('[data-hqclear]')){const S=get(),m=mt(S),nx=nextOf(S,m);
  if(!confirm('この試合の結果を取り消して未開始に戻します。'+(nx&&started(nx)?'\n次戦も入力済みのスコアが消えて未開始に戻ります。':'')+'\nよろしいですか?'))return;
  A.rerr='';A.rid=null;update(S=>clearResult(S,mt(S)));return}
 if(g('#ov .panel')){if(!g('button'))return;let chg=false;
  if(g('[data-pt]')){const S0=get(),m0=mt(S0);if(m0.status==='wait'&&['a','b'].some(k=>team(S0,m0[k])&&!team(S0,m0[k]).ci)&&!confirm('未受付のペアがいます。このまま試合を開始しますか?'))return}
  const was=mt(get()).status;let sent=false;update(S=>{const m=mt(S);if(g('[data-cf]'))confirmSide(S,m,g('[data-cf]').dataset.cf);else if(g('[data-send]'))sent=sendResult(S,m);else if(g('[data-pt]'))chg=addPoint(S,m,g('[data-pt]').dataset.pt);else if(g('[data-undo]'))undo(S,m);else if(g('[data-chgok]'))m.chg=false;
   else if(g('[data-fmt]'))m.fmt=+g('[data-fmt]').dataset.fmt;else if(g('[data-fp]'))m.fp=+g('[data-fp]').dataset.fp;else if(g('[data-st]'))setStatus(S,m,g('[data-st]').dataset.st)});
  if(sent)toast('✅ 結果を送信しました(トーナメントに反映)');
  else if(was!=='review'&&mt(get())?.status==='review')toast('🏁 試合終了。結果を確認してください');
  if(chg)toast('🔄 チェンジサイズ(コート交代)');return}
 if(A.tab==='score'&&g('.card[data-id]')){A.sel=+g('.card[data-id]').dataset.id;A.pm=defPM(mt(get()));A.rid=null;A.rerr='';render()}});
document.addEventListener('input',e=>{const t=e.target,d=t.dataset;if(d.rt&&A.rf)A.rf[d.rt]=t.value;if(d.rg!==undefined&&A.rf)A.rf.games[+d.rg][d.rk]=t.value===''?null:Math.trunc(+t.value)});
document.addEventListener('change',e=>{const t=e.target,d=t.dataset;
 if(d.rf&&A.rf){const r=A.rf,n=need(mt(get()));
  if(d.rf==='how'){r.how=t.value;if(r.how==='wo')r.ga=r.gb=0}else r[d.rf]=Math.max(0,Math.min(n,Math.trunc(+t.value)||0));
  A.rerr='';if(d.rf==='how')render();else{const e=$('.bn.err');if(e)e.remove();hqSync()}}
 else if(d.fl){A[d.fl]=t.value;render()}
 else if(d.lu!==undefined){const v=t.value.trim();if(v&&!/^https?:\/\/\S+$/.test(v)){toast('⚠ http:// または https:// で始まるURLを入力してください');t.value=liveUrl();return}update(S=>{S.tournament.liveUrl=v})}
 else if(d.two!==undefined)update(S=>{S.tournament.twoStep=t.checked})
 else if(d.tn!==undefined)update(S=>{S.tournament.name=t.value.trim()||S.tournament.name})
 else if(d.f)update(S=>{const m=S.matches.find(x=>x.id===+d.id);m[d.f]=d.f==='order'?+t.value||1:t.value||null});
 else if(d.tid)update(S=>{team(S,d.tid)[d.tf]=t.value.trim()})});
init().then(()=>{onChange(render);render()});render();
addEventListener('keydown',e=>{if(e.key==='Escape'&&A.qrbig){A.qrbig=false;render()}});
document.addEventListener('input',e=>{if(e.target.id==='ciq'){const q=e.target.value.trim().toLowerCase();document.querySelectorAll('.cirow').forEach(r=>r.hidden=!!q&&!r.dataset.q.includes(q))}});
