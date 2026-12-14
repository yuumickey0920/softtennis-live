import {SL,HOW,isFinal,server,cur,team} from './rules.js';
export const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const hm=t=>{if(!t)return'';const d=new Date(t);return d.getHours()+':'+String(d.getMinutes()).padStart(2,'0')};
export const tspan=m=>m.t0?(m.status==='done'&&m.t1?`${hm(m.t0)}〜${hm(m.t1)}`:`${hm(m.t0)}開始`):(m.status==='done'&&m.t1?`${hm(m.t1)}終了`:'');
export const cname=(S,id)=>S.courts.find(c=>c.id===id)?.name??'未定';
export const sname=(S,id)=>S.staff.find(s=>s.id===id)?.name??'未定';
export const tname=(S,id)=>esc(team(S,id)?.name??'未定');
export const sv=(m,k)=>m.status==='live'&&isFinal(m)&&server(m)===k?'<span class="sv">●</span>':'';
const row=(S,m,k)=>{const t=team(S,m[k]),w=m.status==='done'&&m.win&&m.win===m[k];
 return`<div class="tm ${w?'w':''}"><span class="sd">${t?t.seed:''}</span><span class="nm"><b>${sv(m,k)}${t?esc(t.name):'未定'}</b><small>${t?esc(t.affil):'&nbsp;'}</small></span>${m.status==='wait'?'':`<span class="sc">${m['g'+k]}</span>`}</div>`};
export const badges=m=>m.status==='review'?`<div class="bd"><span class="pl chg">結果確認中</span></div>`:m.status==='done'&&m.how&&m.how!=='normal'?`<div class="bd"><span class="pl dq">${HOW[m.how]}</span></div>`:m.status!=='live'?'':`<div class="bd">${isFinal(m)?'<span class="pl fin">FINAL</span>':''}<span class="pt">ポイント ${cur(m)}</span>${m.chg?'<span class="pl chg">🔄 チェンジサイズ</span>':''}</div>`;
export const card=(S,m)=>`<div class="card ${m.status}" data-id="${m.id}"><div class="tg"><b>${SL[m.status]}・${m.ev}</b></div><div class="rd">本戦 ${m.rn}(${m.i+1}) ・ ${esc(cname(S,m.court))} ・ ${m.fmt}Gマッチ${tspan(m)?' ・ '+tspan(m):''}</div>${badges(m)}${row(S,m,'a')}${row(S,m,'b')}</div>`;
export const grid=(S,a)=>a.length?`<div class="list">${a.map(m=>card(S,m)).join('')}</div>`:'<div class="empty">該当する試合がありません</div>';
export function toast(t){const d=document.createElement('div');d.className='toast';d.textContent=t;document.body.appendChild(d);setTimeout(()=>d.remove(),3000)}
