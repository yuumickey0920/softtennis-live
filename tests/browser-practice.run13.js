const {chromium}=require('/opt/node22/lib/node_modules/playwright');
const fs=require('fs');
const bundle=fs.readFileSync(__dirname+'/bundle.js','utf8');
let fails=0;const ok=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m);if(!c)fails++};
(async()=>{
const b=await chromium.launch();
const ctx=await b.newContext({viewport:{width:430,height:1000}});
await ctx.route('http://t.local/**',r=>r.fulfill({contentType:'text/html',body:`<!doctype html><html><body><div id="root"></div><script>${bundle.replace(/<\/script>/g,'<\\/script>')}</script></body></html>`}));
const errs=[];
const mk=async(path)=>{const p=await ctx.newPage();p.on('pageerror',e=>errs.push(path+' '+e.message));p.on('console',m=>m.type()==='error'&&errs.push(path+' console '+m.text()));p.on('dialog',d=>d.accept());await p.goto('http://t.local'+path);return p};
const a=await mk('/admin');
await a.getByText('ワンクリックでデモログイン').click();
await a.getByText('大会一覧').waitFor();
const open=async(name)=>{const href=await a.locator('article',{hasText:name}).getByText('開く').getAttribute('href');const t=await mk(href);await t.fill('#pass','1234');await t.getByRole('button',{name:'解除'}).click();await t.getByText('大会概要').waitFor();return [t,href.split('/').pop()]};
const [t,tid]=await open('デモ 市民ソフトテニス大会');
const nav=(n)=>t.getByRole('navigation',{name:'大会メニュー'}).getByRole('button',{name:n,exact:false}).first().click();
// settings
await t.getByRole('switch',{name:'練習試合・校内戦モード'}).check();
await nav('ドロー');
await t.getByRole('button',{name:'練習試合を組む'}).click();
await t.getByText(/練習試合を\d+試合組みました/).waitFor();ok(true,'practice matches created');
await nav('試合・コート');
await t.getByRole('button',{name:'コート自動割当'}).click();
await t.waitForTimeout(400);
await nav('練習試合');
await t.getByTestId('practice-tab').waitFor();ok(true,'practice tab visible only in practice mode');
// 所属バッジ(自校未設定でも他校色)
await t.getByTestId('pt-members').click();
await t.getByTestId('pt-courts').click();
await t.getByTestId('court-board').waitFor();
ok(await t.locator('[data-testid^="court-"]').count()>=2,'court cards listed');
ok(await t.locator('[data-testid="aff-badge"]').count()>0,'affiliation badges shown');
// 自校名の設定 → 緑バッジ
const firstAff=await t.locator('[data-testid="aff-badge"]').first().getAttribute('data-aff');
await t.getByTestId('pt-members').click();
await t.locator('#home').fill(firstAff);await t.getByTestId('save-home').click();
await t.getByTestId('pt-courts').click();
ok((await t.locator('[data-testid="aff-badge"]').first().innerText()).includes('自校'),'home school labelled 自校');
// 待機カードの並べ替え
const q0=await t.locator('[data-testid^="queue-"]').first().getAttribute('data-testid');
const firstQ=async()=> (await t.locator('[data-testid^="queue-"]').first().getAttribute('data-testid'));
const firstCourt=t.locator('[data-testid^="court-"]:has([data-testid^="queue-"])').first();
const ids=await firstCourt.locator('[data-testid^="queue-"]').evaluateAll(n=>n.map(x=>x.getAttribute('data-testid')));
if(ids.length>=2){
  await firstCourt.getByTestId('down-'+ids[0].slice(6)).click();await t.waitForTimeout(300);
  const ids2=await firstCourt.locator('[data-testid^="queue-"]').evaluateAll(n=>n.map(x=>x.getAttribute('data-testid')));
  ok(ids2[0]===ids[1]&&ids2[1]===ids[0],'queue order swapped by ↓');
}else ok(true,'(single queue)');
// ペア差し替え
const mid=ids[0].slice(6);
const sel=firstCourt.getByTestId('swap-A-'+mid);
const opt=await sel.locator('option').nth(1).getAttribute('value');
await sel.selectOption(opt);await t.waitForTimeout(300);
ok(true,'pair swapped without error');
// 提案
ok(await t.getByTestId('suggestion').count()>0,'suggestions listed');
// メンバー・シャッフル
await t.getByTestId('pt-members').click();
for(const n of ['甲','乙','丙','丁']){await t.getByTestId('member-name').fill(n);await t.getByTestId('member-school').fill('他校X');await t.getByTestId('member-add').click();}
ok(await t.getByTestId('member-row').count()===4,'4 members added');
await t.getByTestId('shuffle-school').selectOption('他校X');
await t.getByTestId('shuffle').click();
ok((await t.getByTestId('shuffle-preview').locator('p').count())===2,'shuffle preview 2 pairs');
const pairsBefore=await t.getByTestId('pair-row').count();
await t.getByTestId('shuffle-confirm').click();await t.waitForTimeout(400);
ok(await t.getByTestId('pair-row').count()===pairsBefore+2,'shuffled pairs created as entries');
// 欠席 → 警告
await t.getByTestId('present-甲').uncheck();await t.waitForTimeout(300);
ok(await t.getByTestId('absent-warn').isVisible(),'absent member pair warning');
await t.getByTestId('withdraw-absent').click();await t.waitForTimeout(300);
ok(await t.getByTestId('absent-warn').count()===0,'absent pairs withdrawn');
// ルール: 1ゲーム先取・ノーアド → 全試合に適用
await t.getByTestId('pt-rules').click();
await t.getByTestId('def-win').selectOption('1');
await t.getByTestId('def-noad').check();
ok(await t.getByTestId('def-final').isDisabled(),'final disabled for 1-game');
await t.getByTestId('apply-all').click();await t.waitForTimeout(500);
ok(await t.getByText(/試合に「1ゲーム先取・ファイナルなし・ノーアド」を適用/).isVisible(),'rules applied to unstarted matches');
// 審判入力
await nav('試合・コート');
await t.getByRole('button',{name:'開く',exact:true}).first().click();
await t.getByText('試合前の設定(トス結果)').waitFor();
ok((await t.getByTestId('rules-text').innerText())==='1ゲーム先取・ファイナルなし・ノーアド','match shows applied rules');
ok(await t.getByTestId('aff-row').isVisible(),'umpire screen shows affiliation row');
await t.getByTestId('mr-win').selectOption('2');
ok((await t.getByTestId('rules-text').innerText()).startsWith('2ゲーム先取'),'per-match rules editable before start');
await t.getByTestId('mr-win').selectOption('1');
await t.getByRole('radiogroup',{name:'最初にサーブを打つ側'}).getByText(/^A:/).click();
await t.getByRole('radiogroup',{name:'サイドを選択したペア'}).getByText(/^B:/).click();
await t.getByRole('button',{name:'設定を保存'}).click();
await t.getByRole('button',{name:/^Aに1ポイント/}).waitFor();
ok((await t.getByTestId('rules-text').innerText()).includes('ノーアド'),'rules kept after toss save');
const A=()=>t.getByRole('button',{name:/^Aに1ポイント/}).click();
const B=()=>t.getByRole('button',{name:/^Bに1ポイント/}).click();
await t.getByTestId('dir-cross').click();
await A();await B();
await t.getByTestId('dir-rcross').click();
await A();await B();await A();await B(); // 3-3
ok(await t.getByText('🔒 試合が始まったためルールは変更できません').isVisible(),'rules locked after start');
await t.getByTestId('dir-none').click();
await t.getByRole('button',{name:/Undo/}).click();await t.getByRole('button',{name:/Undo/}).click();
await A();await B(); // 3-3 again
const txt=await t.locator('main').innerText();
ok(/クロス/.test(txt),'history shows serve direction');
await A(); // no-ad: decides
await t.getByText('試合終了').first().waitFor();ok(true,'no-ad: point at 3-3 ended the 1-game match');
await t.getByRole('button',{name:'結果を確定(次の枠へ反映)'}).click();
await t.getByRole('button',{name:'← 試合一覧'}).click();
// 途中終了(時間切れ)
await t.getByRole('button',{name:'開く',exact:true}).nth(1).click();
await t.getByText('試合前の設定(トス結果)').waitFor();
await t.getByRole('radiogroup',{name:'最初にサーブを打つ側'}).getByText(/^A:/).click();
await t.getByRole('radiogroup',{name:'サイドを選択したペア'}).getByText(/^B:/).click();
await t.getByTestId('mr-win').selectOption('3');
await t.getByRole('button',{name:'設定を保存'}).click();
await t.getByRole('button',{name:/^Aに1ポイント/}).waitFor();
await A();await A();
await t.getByTestId('timeup-btn').click();
await t.getByTestId('timeup-done').waitFor();ok(true,'time-up saved with current score');
ok((await t.getByTestId('timeup-done').innerText()).includes('時間切れ'),'time-up text');
// 練習試合タブの集計
await t.getByRole('button',{name:'← 試合一覧'}).click();
await nav('練習試合');
await t.getByTestId('pt-summary').click();
ok(await t.getByTestId('sum-school').isVisible()&&await t.getByTestId('sum-pair').isVisible(),'summary tables');
const st=await t.getByTestId('summary-text').inputValue();
ok(st.includes('学校別')&&st.includes('時間切れ'),'share text includes time-up');
ok(await t.getByTestId('result-list').locator('li').count()===2,'2 finished matches listed');
const [dl]=await Promise.all([t.waitForEvent('download'),t.getByTestId('dl-csv').click()]);
const csvTxt=require('fs').readFileSync(await dl.path(),'utf8');ok(csvTxt.includes('コート,順,ペアA')&&csvTxt.includes('時間切れ'),'csv content');
// 公式(練習OFF)ではタブ・バッジなし
await nav('概要・設定');
await t.getByRole('switch',{name:'練習試合・校内戦モード'}).uncheck();
await t.waitForTimeout(300);
ok(await t.getByRole('navigation',{name:'大会メニュー'}).getByRole('button',{name:'練習試合'}).count()===0,'practice tab hidden when mode off');
await nav('試合・コート');
ok(await t.locator('[data-testid="aff-badge"]').count()===0,'no badges in official mode');
console.log('ERRS',errs.join('|'));
console.log(fails?'FAILED':'ALL PRACTICE UI PASSED');
await b.close();
})();
