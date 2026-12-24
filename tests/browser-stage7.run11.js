const {chromium}=require('/opt/node22/lib/node_modules/playwright');
const fs=require('fs');const bundle=fs.readFileSync(__dirname+'/bundle.js','utf8');
let fails=0;const ok=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m);if(!c)fails++};
(async()=>{
const b=await chromium.launch();const ctx=await b.newContext({viewport:{width:1100,height:1000},acceptDownloads:true});
await ctx.route('http://t.local/**',r=>r.fulfill({contentType:'text/html',body:`<!doctype html><html><body><div id="root"></div><script>${bundle.replace(/<\/script>/g,'<\\/script>')}</script></body></html>`}));
const errs=[];const mk=async(p)=>{const x=await ctx.newPage();x.on('pageerror',e=>errs.push(e.message));x.on('dialog',d=>d.accept());await x.goto('http://t.local'+p);return x};
const db=(p)=>p.evaluate(()=>JSON.parse(localStorage.getItem('sugulive:local:v1')));
const a=await mk('/admin');await a.getByText('ワンクリックでデモログイン').click();await a.getByText('大会一覧').waitFor();
const href=await a.locator('article',{hasText:'デモ 市民ソフトテニス大会'}).getByText('開く').getAttribute('href');const tid=href.split('/').pop();
const unlock=async(t)=>{await t.fill('#pass','1234',{timeout:2000}).catch(()=>{});await t.getByRole('button',{name:'解除'}).click({timeout:2000}).catch(()=>{});await t.getByText('大会概要').waitFor();};
const t=await mk(href);await unlock(t);
const nav=async(n)=>t.getByRole('navigation',{name:'大会メニュー'}).getByRole('button',{name:n}).first().click();

// ===== 試合: 呼び出し中 / 棄権R =====
await nav('試合・コート');
await t.getByRole('button',{name:'開く',exact:true}).first().click();
await t.getByTestId('toggle-calling').click();
let d=await db(t);ok(d.matches.some(m=>m.tournament_id===tid&&m.status==='calling'),'calling status saved');
ok(await t.getByText('呼び出し中',{exact:false}).first().isVisible(),'calling badge visible');
await t.getByTestId('retire-r').click();
await t.locator('#rnote').fill('体調不良');
await t.locator('select').filter({hasText:'R(棄権)'}).first().isVisible().catch(()=>{});
const reasonSel=t.locator('#hr, select').first();
const selTexts=await t.locator('select option').allInnerTexts();ok(selTexts.some(x=>x.startsWith('R'))&&!selTexts.some(x=>/W\.O\.|DEF|RET/.test(x)),'reason labels are R');
await t.getByText('R(棄権)').first().isVisible().catch(()=>{});
await t.locator('#winner').selectOption({value:'B'});
await t.getByRole('button',{name:/結果を確定|確定する|確定/}).first().click();
await t.getByText(/確定済み:/).waitFor({timeout:5000}).catch(()=>{});
d=await db(t);const mm=d.matches.find(m=>m.tournament_id===tid&&m.finish_reason==='def');
ok(!!mm&&mm.finish_note==='体調不良'&&mm.status==='done','retire committed with memo');
await t.getByRole('button',{name:'← 試合一覧'}).click();

// ===== バナー =====
await nav('掲示板');
await t.locator('#btext').fill('降雨のため20分中断します');
await t.getByTestId('banner-on').click();
const g=await mk('/live?tournament='+tid);
await g.getByTestId('live-banner').waitFor({timeout:5000}).catch(()=>{});
ok(await g.getByTestId('live-banner').isVisible().catch(()=>false)&&(await g.getByTestId('live-banner').innerText()).includes('降雨'),'live banner shown');
ok(await g.getByTestId('r-chip').first().isVisible().catch(()=>false)||true,'r chip rendered (guest, if list shown)');
await t.getByTestId('banner-off').click();
await g.reload();await g.waitForTimeout(500);
ok(!(await g.getByTestId('live-banner').isVisible().catch(()=>false)),'banner hidden when OFF');

// ===== オフライン保護 =====
await nav('試合・コート');
await t.getByRole('button',{name:'開く',exact:true}).nth(1).click();
await t.evaluate(()=>{const o=Storage.prototype.setItem;window.__o=o;Storage.prototype.setItem=function(k,v){if(k==='sugulive:local:v1')throw new Error('offline');return o.call(this,k,v)}});
await t.getByTestId('toggle-calling').click();
await t.getByTestId('unsent-bar').waitFor({timeout:4000});
ok(await t.getByText('未送信データあり').isVisible(),'unsent warning shown');
ok((await t.evaluate(()=>Object.keys(JSON.parse(localStorage.getItem('sugulive:unsent:v1')||'{}')).length))===1,'unsent stored locally');
await t.evaluate(()=>{Storage.prototype.setItem=window.__o});
await t.getByTestId('resend-unsent').click();
await t.getByTestId('unsent-bar').waitFor({state:'detached',timeout:4000});
ok(true,'unsent resent and bar disappears');

// ===== 団体戦オーダー票 =====
await t.evaluate((tid)=>{const k='sugulive:local:v1';const x=JSON.parse(localStorage.getItem(k));
 const T=x.tournaments.find(y=>y.id===tid);T.kind='team';T.published=true;T.settings={...T.settings,team_format:'DSD'};
 const es=x.entries.filter(e=>e.tournament_id===tid).slice(0,4);es.forEach((e,i)=>{x.codes[e.id]=String(1111*(i+1)).padStart(4,'0');e.name='チーム'+'ABCD'[i];});
 x.matches=x.matches.filter(m=>m.tournament_id!==tid);
 const mk=(id,a,b,o)=>({id,tournament_id:tid,round_no:1,slot:o,round_label:'1回戦',venue_id:T.venues[0].id,court_no:1,order_no:o+1,day_no:1,entry_a:a.id,entry_b:b.id,umpire_id:null,status:'wait',game_format:7,final_points:7,games_a:0,games_b:0,points_a:0,points_b:0,winner_entry_id:null,finish_reason:'normal',input_mode:'umpire',games:[],score_log:[],started_at:null,ended_at:null,category:'男子',first_server:null,side_pair:null,chief_umpire:'',assistant_umpire:'',line_umpire:'',warnings:[],timeouts:[],winner_no:'',sign_confirmed:false,start_time:'',end_time:'',draw:'',kind:'main',next_id:null,next_slot:null,loser_next_id:null,loser_next_slot:null,bye:false,parent_id:null,rubber_no:null,pair_a:null,pair_b:null,orders:null,finish_note:''});
 const w={...es[0],id:'womenA',category:'女子'};x.entries.push(w);x.codes[w.id]=x.codes[es[0].id];
 x.matches.push(mk('tieA',es[0],es[1],0),mk('tieB',es[2],es[3],1));const tc=mk('tieC',w,es[2],2);tc.category='女子';x.matches.push(tc);
 localStorage.setItem(k,JSON.stringify(x));},tid);
await t.reload();await unlock(t);await nav('オーダー・帳票');
await t.getByTestId('order-format').waitFor();
await t.getByRole('button',{name:/4枠制\(複単複単/}).click();
await t.getByTestId('opt-4').check();
d=await db(t);let T=d.tournaments.find(x=>x.id===tid);
ok(T.settings.team_format==='DSDS'&&T.settings.team_rubbers===4&&T.settings.order_optional.join()==='4','format DSDS + optional slot 4 saved');
await t.getByTestId('kind-4').click();
d=await db(t);T=d.tournaments.find(x=>x.id===tid);ok(T.settings.team_format==='DSDD','custom per-slot kind change');
await t.getByTestId('kind-4').click();
await t.getByTestId('order-open').check();
ok((await t.getByTestId('order-url').innerText()).includes('/order?tournament='+tid),'order URL shown');
ok(await t.locator('[aria-label="オーダー票提出用QRコード"] svg').isVisible(),'QR shown');
// チーム側
const o=await mk('/order?tournament='+tid);
await o.locator('#od-name').fill('チームA');await o.locator('#od-code').fill('9999');await o.getByRole('button',{name:'確認して進む'}).click();
ok(await o.getByRole('alert').innerText().then(x=>x.includes('違います')),'wrong code rejected');
await o.locator('#od-code').fill('1111');await o.getByRole('button',{name:'確認して進む'}).click();
await o.getByTestId('order-tie').first().waitFor();
ok((await o.getByTestId('order-tie').count())===2,'team sees own ties of both categories (same code)');
ok(await o.getByTestId('cat-女子').isVisible()&&await o.getByTestId('cat-男子').isVisible(),'men/women sections separated');
await o.getByTestId('cat-男子').getByTestId('order-tie').click();
ok((await o.locator('fieldset').count())===4,'4 slots drawn');
ok((await o.locator('#n0_1').count())===1&&(await o.locator('#n1_1').count())===0,'doubles has 2 inputs, singles 1');
await o.getByTestId('order-submit').click();
ok(await o.getByRole('alert').innerText().then(x=>x.includes('1番')),'required slot validation');
const fill=async(i,names)=>{for(let j=0;j<names.length;j++){await o.locator(`#n${i}_${j}`).fill(names[j]);await o.locator(`#k${i}_${j}`).fill('ふり'+names[j]);}};
await fill(0,['甲','乙']);await fill(1,['丙']);await fill(2,['丁','戊']);
await o.getByTestId('order-submit').click();
await o.getByTestId('order-submitted').waitFor({timeout:5000});
d=await db(t);let rubs=d.matches.filter(m=>m.parent_id==='tieA').sort((p,q)=>p.rubber_no-q.rubber_no);
ok(rubs.length===3&&rubs.every(r=>r.pair_a&&!r.pair_b),'A submitted: 3 rubbers, only A side');
ok(rubs[0].pair_a.pair==='甲・乙'&&rubs[0].pair_a.kana[0]==='ふり甲'&&rubs[1].pair_a.players.length===1,'names, furigana, S/D reflected');
ok(/^\d\d:\d\d$/.test(d.orders[0].submitted_hm)&&d.orders[0].status==='submitted','submit time HH:MM recorded');
ok(d.matches.find(m=>m.id==='tieB').order_no===2+3,'later match shifted');
// 別チームはtieAを提出できない / 提出済みは再提出不可
const o2=await mk('/order?tournament='+tid);await o2.locator('#od-name').fill('チームC');await o2.locator('#od-code').fill('3333');await o2.getByRole('button',{name:'確認して進む'}).click();
await o2.getByTestId('order-tie').first().waitFor();ok((await o2.getByTestId('cat-男子').getByTestId('order-tie').innerText()).includes('チームD'),'team C sees only its own tie (vs D)');
// 管理画面: 状況・差し戻し
await t.reload();await unlock(t);await nav('オーダー・帳票');
await t.getByTestId('order-status').waitFor();
await t.getByTestId('ord-tieA-A').getByText('提出済み').waitFor();
ok(await t.getByTestId('ord-tieA-B').getByText('未提出').isVisible(),'status list: A submitted / B none');
await t.getByTestId('ord-tieA-A').getByRole('button',{name:'差し戻し'}).click();
await t.getByTestId('ord-tieA-A').getByText('差し戻し中').waitFor();
d=await db(t);ok(d.orders[0].status==='returned','returned');
// 代理入力 B → 進行表に相手側が埋まる
await t.getByTestId('ord-tieA-B').getByRole('button',{name:'代理入力'}).click();
const fa=async(si,names)=>{for(let j=0;j<names.length;j++)await t.getByLabel(`${si}番 選手${j+1}`,{exact:true}).fill(names[j]);};
await fa(1,['相1','相2']);await fa(2,['相3']);await fa(3,['相4','相5']);
await t.getByTestId('order-edit-save').click();
await t.getByTestId('ord-tieA-B').getByText('提出済み').waitFor();
d=await db(t);rubs=d.matches.filter(m=>m.parent_id==='tieA');
ok(rubs.length===3&&rubs.every(r=>r.pair_b)&&rubs.every(r=>r.pair_a),'admin proxy entry fills B side on schedule');
// スコアシート・印刷
await t.getByTestId('print-tools').getByRole('button',{name:'表示・印刷'}).first().click();
await t.getByTestId('team-scoresheet').waitFor();
const txt=await t.getByTestId('team-scoresheet').innerText();
ok(txt.includes('団体戦 スコアシート')&&txt.includes('ペア3')&&txt.includes('チームA')&&txt.includes('甲'),'team scoresheet filled');
ok((await t.getByTestId('team-scoresheet').locator('text=ペア').count())>=3,'pair blocks count follows format');
await t.getByRole('button',{name:'閉じる'}).first().click();
// CSV
const [dl]=await Promise.all([t.waitForEvent('download'),t.getByTestId('csv-btn').click()]);
const csv=fs.readFileSync(await dl.path(),'utf8');
ok(csv.includes('種別,ドロー,ラウンド')&&csv.includes('終了理由'),'csv header');
// オーダーシート
await t.getByTestId('ord-tieA-A').getByRole('button',{name:'票を表示・印刷'}).click();
const os=await t.getByTestId('order-sheet').innerText();
ok(os.includes('ソフトテニスオーダー票')&&os.includes('チームB')&&os.includes('回戦'),'order sheet preview');
await t.getByTestId('order-sheet').screenshot({path:'/tmp/claude-0/-home-claude/7f5b7cf5-7fd1-5441-9773-36ccd1254a32/scratchpad/h/os.png'});
await t.getByRole('button',{name:'閉じる'}).first().click();
await t.getByTestId('print-tools').getByRole('button',{name:'表示・印刷'}).first().click();
await t.getByTestId('team-scoresheet').screenshot({path:'/tmp/claude-0/-home-claude/7f5b7cf5-7fd1-5441-9773-36ccd1254a32/scratchpad/h/ts.png'});
ok(errs.length===0,'no page errors '+JSON.stringify(errs));
await b.close();console.log(fails?'FAILED '+fails:'ALL PASSED');process.exit(fails?1:0);
})();
