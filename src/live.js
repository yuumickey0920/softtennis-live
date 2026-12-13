// 閲覧ページ(/live): 表示のみ。編集系UIは持たない。
import './style.css';
import {init,get,onChange} from './data/index.js';
import {esc,cname,sname,tname,card,grid} from './ui.js';
import {HOW} from './rules.js';
const $=s=>document.querySelector(s),V={tab:'now',ev:null,sel:null};
const TABS=[['now','速報'],['court','コート別'],['draw','ドロー'],['sheet','採点票']];
const vNow=S=>{const M=S.matches;return`<h3>🔴 試合中</h3>${grid(S,M.filter(m=>m.status==='live'))}<h3>次の試合</h3>${grid(S,M.filter(m=>m.status==='wait'&&m.a&&m.b).slice(0,4))}<h3>最近の結果</h3>${grid(S,M.filter(m=>m.status==='done').slice(-6).reverse())}`};
const vCourt=S=>S.courts.map(c=>{const ms=S.matches.filter(m=>m.court===c.id).sort((x,y)=>x.day-y.day||x.order-y.order),l=ms.find(m=>m.status==='live'),q=ms.filter(m=>m.status==='wait').slice(0,4);
 return`<h3>${esc(c.name)}</h3>${l?`<div class="list">${card(S,l)}</div>`:'<div class="empty s">試合中の試合なし</div>'}<div class="q">${q.map(m=>`<div data-id="${m.id}"><b>${m.day}日目 #${m.order}</b> ${m.ev} ${m.rn}(${m.i+1}) ${tname(S,m.a)} vs ${tname(S,m.b)}</div>`).join('')}</div>`}).join('');
function vDraw(S){const evs=[...new Set(S.matches.map(m=>m.ev))];V.ev??=evs[0];const ms=S.matches.filter(m=>m.ev===V.ev),rs=[...new Set(ms.sort((a,b)=>a.r-b.r).map(m=>m.rn))];
 return`<div class="tabs sub">${evs.map(e=>`<button class="${V.ev===e?'on':''}" data-ev="${e}">${e}</button>`).join('')}</div><div class="scr"><div class="rs">${rs.map(r=>`<div class="rc"><h4>${r}</h4>${ms.filter(m=>m.rn===r).sort((a,b)=>a.i-b.i).map(m=>card(S,m)).join('')}</div>`).join('')}</div></div>`}
function vSheet(S){const L=S.matches.filter(m=>m.a&&m.b&&m.status!=='wait');if(!L.length)return'<div class="empty">採点票はまだありません</div>';
 const m=L.find(x=>x.id===V.sel)??L.find(x=>x.status==='live')??L[0],g={};m.log.forEach(e=>(g[e.g]??=[]).push(e));
 const opt=L.map(x=>`<option value="${x.id}" ${x.id===m.id?'selected':''}>${x.ev} ${x.rn}(${x.i+1}) ${esc(cname(S,x.court))}</option>`).join('');
 return`<select id="sel" class="full">${opt}</select><div class="card sheet"><div class="rd">${m.fmt}ゲームマッチ(${(m.fmt+1)/2}先取) ・ ${esc(cname(S,m.court))} ・ 審判 ${esc(sname(S,m.ref))}${m.status==='done'&&m.how&&m.how!=='normal'?' ・ <b>'+HOW[m.how]+'</b>':''}</div>
 <div class="sb"><b>${tname(S,m.a)}</b><b class="g">${m.ga}</b></div><div class="sb"><b>${tname(S,m.b)}</b><b class="g">${m.gb}</b></div></div>
 ${Object.entries(g).map(([n,p])=>{const a=p.filter(e=>e.k==='a').length;return`<div class="gr"><div class="sw"><b>${p[0].f?'FINAL':'第'+(+n+1)+'ゲーム'}</b><span>${a} - ${p.length-a}</span></div><div class="ch">${p.map(e=>`<i class="${e.k}">${e.k==='a'?'A':'B'}</i>`).join('')}</div></div>`}).join('')||(m.games?.length?m.games.map((x,i)=>`<div class="gr"><div class="sw"><b>${x.f?'FINAL':'第'+(i+1)+'ゲーム'}</b><span>${x.a} - ${x.b}</span></div></div>`).join(''):'<div class="empty">まだポイントがありません</div>')}`}
function render(){const S=get();$('#app').innerHTML=`<header class="top"><b>🎾 ${esc(S.tournament.name)}</b><div class="pg"><a class="on" href="/live">閲覧</a><a href="/admin">運営</a></div></header><main>${{now:vNow,court:vCourt,draw:vDraw,sheet:vSheet}[V.tab](S)}</main><nav>${TABS.map(([k,l])=>`<button class="${V.tab===k?'on':''}" data-t="${k}">${l}</button>`).join('')}</nav>`}
document.addEventListener('click',e=>{const g=s=>e.target.closest(s);
 if(g('[data-t]')){V.tab=g('[data-t]').dataset.t;render();scrollTo(0,0)}
 else if(g('[data-ev]')){V.ev=g('[data-ev]').dataset.ev;render()}
 else if(g('[data-id]')){V.sel=+g('[data-id]').dataset.id;V.tab='sheet';render();scrollTo(0,0)}});
document.addEventListener('change',e=>{if(e.target.id==='sel'){V.sel=+e.target.value;render()}});
init().then(()=>{onChange(render);render()});
