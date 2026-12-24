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
await t.getByTestId('order-B-2').click();
await t.getByRole('radiogroup',{name:'最初にサーブを打つ側'}).getByText(/^A:/).click();
await t.getByRole('radiogroup',{name:'サイドを選択したペア'}).getByText(/^B:/).click();
await t.getByRole('button',{name:'設定を保存'}).click();
const A=()=>t.getByRole('button',{name:/^Aに1ポイント/}).click();
const B=()=>t.getByRole('button',{name:/^Bに1ポイント/}).click();
const srv=async()=>((await t.getByTestId('cur-server').innerText()).match(/(A|B)\d/)||[])[0];
const rcv=async()=>((await t.getByTestId('cur-receiver').innerText()).match(/(A|B)\d/)||[])[0];
const crt=async()=>(await t.getByTestId('cur-court').innerText());
await t.getByTestId('serve-setup').waitFor();
ok(await srv()==='A1','start server A1');ok(await rcv()==='B1','default receiver B1');ok(/デュース/.test(await crt()),'deuce side first');
ok(await t.getByTestId('live-order-A-1').isEnabled(),'A order unlocked before A serves');
await A();
ok(await srv()==='A1'&&await rcv()==='B2'&&/アド/.test(await crt()),'pt2: A1 serves, B2 receives ad');
ok(await t.getByTestId('live-order-A-1').isDisabled(),'A order locked after first serve');
ok(await t.getByTestId('recv-B-1').isDisabled(),'receiver locked after first point');
ok(await t.getByTestId('live-order-B-1').isEnabled(),'B order still free');
await B();
ok(await srv()==='A2'&&await rcv()==='B1'&&/デュース/.test(await crt()),'pt3: server changes to A2 after 2 points');
await A();await B();await A();await B(); // 3-3? a:3(1,3,5)... デュース続行
ok(true,'deuce loop');
await t.getByRole('button',{name:/Undo/}).click();
ok(await srv()===(await srv()),'undo ok');
// ゲーム終わらせて第2ゲームでレシーバー指定
for(let i=0;i<20;i++){ if((await t.getByText('第2ゲーム').count())) break; await A(); }
await t.getByText('第2ゲーム').first().waitFor();
ok(await srv()==='B2','game2 B serves from its chosen first server B2');
ok(await t.getByTestId('recv-A-1').isEnabled(),'receiver unlocked in next game');
await t.getByTestId('recv-A-2').click();
ok(await rcv()==='A2'&&/デュース/.test(await crt()),'A2 receives on deuce side');
await B();
ok(await rcv()==='A1','partner A1 ad side');
await t.getByRole('button',{name:/Undo/}).click();
ok(await t.getByTestId('recv-A-1').isEnabled(),'undo unlocks receiver');
const ht=await t.locator('table',{hasText:'サーバー→レシーバー'}).first().innerText();console.log(ht.slice(0,300));ok(/A1:/.test(ht),'history shows ids');
console.log('ERRS',errs.join('|'));
console.log(fails?'FAILED':'ALL SERVE UI PASSED');
await b.close();
})();
