const {chromium}=require('/opt/node22/lib/node_modules/playwright');
const fs=require('fs');
const bundle=fs.readFileSync(__dirname+'/bundle.js','utf8');
let fails=0;const ok=(c,m)=>{console.log((c?"PASS ":"FAIL ")+m);if(!c)fails++};
(async()=>{
const b=await chromium.launch();
const ctx=await b.newContext({viewport:{width:430,height:1000}});
await ctx.route('http://t.local/**',r=>r.fulfill({contentType:'text/html',body:`<!doctype html><html><body><div id="root"></div><script>${bundle.replace(/<\/script>/g,'<\\/script>')}</script></body></html>`}));
const errs=[];
const mk=async(path)=>{const p=await ctx.newPage();p.on('pageerror',e=>errs.push(path+' '+e.message));p.on('console',m=>m.type()==='error'&&errs.push(path+' console '+m.text()));await p.goto('http://t.local'+path);return p};
// --- ログイン→デモ大会を開く
const a=await mk('/admin');
await a.getByText('ワンクリックでデモログイン').click();
await a.getByText('大会一覧').waitFor();
const href=await a.locator('article',{hasText:'デモ 市民ソフトテニス大会'}).getByText('開く').getAttribute('href');
const tid=href.split('/').pop();
const t=await mk(href);
await t.fill('#pass','1234');await t.getByRole('button',{name:'解除'}).click();
await t.getByText('大会概要').waitFor();
await t.getByRole('button',{name:/^試合・コート/}).click();
await t.getByText('準々決勝').first().waitFor();
const openBtns=()=>t.getByRole('button',{name:'開く',exact:true});
ok(await openBtns().count()===7,'7 matches in bracket (8 entries)');
// --- 試合1: 審判入力
await openBtns().nth(0).click();
await t.getByText('試合前の設定(トス結果)').waitFor();
await t.getByRole('radiogroup',{name:'最初にサーブを打つ側'}).getByText(/^A:/).click();
await t.getByRole('radiogroup',{name:'サイドを選択したペア'}).getByText(/^B:/).click();
await t.getByRole('button',{name:'設定を保存'}).click();
const A=()=>t.getByRole('button',{name:/^Aに1ポイント/}).click();
const B=()=>t.getByRole('button',{name:/^Bに1ポイント/}).click();
const srv=async()=>((await t.getByTestId('cur-server').innerText()).match(/(A|B)\d/)||[])[0];
const rcv=async()=>((await t.getByTestId('cur-receiver').innerText()).match(/(A|B)\d/)||[])[0];
const crt=async()=>(await t.getByTestId('cur-court').innerText());
await t.getByTestId('serve-setup').waitFor();
for(const c of 'AABBAA') await (c==='A'?A():B());   // ①: A 4-2
for(const c of 'BBABB') await (c==='A'?A():B());   // ②: B 4-1
await t.getByTestId('show-sheet').click();
const sh=t.getByTestId('match-scoresheet');await sh.waitFor();
const rows=sh.getByTestId('row');
const m1=await rows.nth(0).getByTestId('marks').allInnerTexts();
ok(m1[0].replace(/\s/g,'').startsWith('○○××○○')&&m1[1].replace(/\s/g,'').startsWith('××○○××'),'game1 marks on sheet: '+JSON.stringify(m1.map(x=>x.replace(/\s/g,''))));
const m2=await rows.nth(1).getByTestId('marks').allInnerTexts();
ok(m2[0].replace(/\s/g,'').startsWith('××○××')&&m2[1].replace(/\s/g,'').startsWith('○○×○○'),'game2 marks (B won)');
ok(await rows.nth(0).locator('[data-sr="S"]').count()===1&&await rows.nth(0).locator('[data-sr="R"]').count()===1,'game1 S/R circled per side');
ok((await sh.getByTestId('center-score').innerText()).replace(/\s/g,'')==='1–1','center score 1–1: '+(await sh.getByTestId('center-score').innerText()));
const rowTxt=await rows.nth(0).innerText();
ok(/4/.test(rowTxt)&&/2/.test(rowTxt)&&rowTxt.includes('①'),'row ① shows 4 / 2');
ok(await sh.getByTestId('row-final').count()===1,'final row present');
ok((await sh.innerText()).includes('山田'),'players on sheet');
await t.getByTestId('show-sheet').click();
ok(await t.getByTestId('match-scoresheet').count()===0,'sheet closes');
console.log('ERRS',errs.join('|'));
console.log(fails?'FAILED':'ALL SHEET UI PASSED');
await b.close();
})();
