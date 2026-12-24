import { addPoint, initialState, rebuild, undo, replay, canSetOrder, canSetReceiver, setServeOrder, setReceiver, type MatchState, type Names, type Side, type Toss } from '../lib/tennisEngine';
import { analyze } from '../lib/analytics';
import { tossOf, serveCfgOf } from '../lib/matchOps';

let f = 0;
const ok = (c: boolean, m: string) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) f++; };
const cfg = { gameFormat: 5 as const, finalPoints: 7 as const };
const names: Names = { A: { pair: 'AA', players: ['a1', 'a2'] }, B: { pair: 'BB', players: ['b1', 'b2'] } };
const run = (toss: Toss, seq: string): MatchState => seq.split('').reduce((s, c) => addPoint(s, c as Side), initialState(cfg, toss, names));
const T = (o: Partial<Toss> = {}): Toss => ({ firstServer: 'A', sidePair: 'A', ...o });
const srv = (st: MatchState) => st.history.map((r) => r.serverId).join(',');

// 1) 通常ゲーム: 2ポイントごとにペア内交代(デュース以降も継続)
let st = run(T(), 'AABB');
ok(srv(st) === 'A1,A1,A2,A2', 'normal: A1,A1,A2,A2');
st = run(T(), 'ABABABAB'); // 4-4にはならず…3-3→デュース継続
ok(srv(st) === 'A1,A1,A2,A2,A1,A1,A2,A2', 'normal through deuce: 2-pt rotation continues');
ok(st.current.serverId === 'A1' && st.current.no === 1, 'deuce continues game 1; next server A1');
// 次のサービスゲーム(第3ゲーム)は1番手から再開
st = run(T(), 'AAAA' + 'BBBB' + 'A');
ok(st.current.no === 3 && st.current.serverId === 'A1', 'game3 restarts from first server');
ok(st.history[4].serverId === 'B1' && st.history[5].serverId === 'B1' && st.history[6].serverId === 'B2', 'B game: B1,B1,B2');
// 2) 1番手を2番手にする
st = run(T({ order: { A: 1, B: 0 } }), 'AAAB');
ok(srv(st) === 'A2,A2,A1,A1', 'order A=A2 first');
ok(run(T({ order: { A: 0, B: 1 } }), 'AAAA' + 'BB').history[5].serverId === 'B2', 'order B=B2 first');

// 3) ファイナル: 前ゲームがAサービス → B1,A1,B2,A2
const toFinal = (first: Side, order?: Toss['order']): MatchState => {
  // 5ゲーム: 2-2でファイナル。ゲーム1..4 を交互に勝つ(1,2=A,B ... )
  let s = initialState(cfg, T({ firstServer: first, order }), names);
  const w: Side[] = ['A', 'A', 'B', 'B'];
  for (const x of w) for (let i = 0; i < 4; i++) s = addPoint(s, x);
  return s;
};
let fs = toFinal('A');
ok(fs.current.isFinal && fs.current.no === 5, 'final reached 2-2');
// ゲーム4は B のサービス(firstServer=A: 奇数A, 偶数B) → ファイナルは A 先行
fs = 'AAAAAAAA'.split('').reduce((s, c) => addPoint(s, c as Side), fs);
let seq = toFinal('A');
const ids: string[] = [];
for (let i = 0; i < 8; i++) { ids.push(seq.current.serverId); seq = addPoint(seq, i % 2 ? 'A' : 'B'); }
ok(ids.join(',') === 'A1,A1,B1,B1,A2,A2,B2,B2', 'final (prev=B serve): A1,A1,B1,B1,A2,A2,B2,B2 [blocks of 2: A1→B1→A2→B2]');
// ※ブロック単位(2点)で A1→B1→A2→B2
ok(ids.filter((_, i) => i % 2 === 0).join(',') === 'A1,B1,A2,B2', 'final block order A1→B1→A2→B2');
// 前ゲームがAサービスの場合(firstServer=B: ゲーム4はA)
let s2 = toFinal('B');
const ids2: string[] = [];
for (let i = 0; i < 8; i++) { ids2.push(s2.current.serverId); s2 = addPoint(s2, i % 2 ? 'A' : 'B'); }
ok(ids2.filter((_, i) => i % 2 === 0).join(',') === 'B1,A1,B2,A2', 'final (prev=A serve): B1→A1→B2→A2');
// 順序を入れ替えた場合
let s3 = toFinal('B', { A: 1, B: 1 });
const ids3: string[] = [];
for (let i = 0; i < 8; i++) { ids3.push(s3.current.serverId); s3 = addPoint(s3, i % 2 ? 'A' : 'B'); }
ok(ids3.filter((_, i) => i % 2 === 0).join(',') === 'B2,A2,B1,A1', 'final honors confirmed order');

// 4) レシーバー: 既定は1番手(A1/B1)がデュース、パートナーがアド
st = run(T(), '');
ok(st.current.receiverId === 'B1' && st.current.court === 'D', 'default receiver B1 on deuce side');
st = run(T(), 'A');
ok(st.current.receiverId === 'B2' && st.current.court === 'A', '2nd point: partner B2 on ad side');
st = run(T(), 'AB');
ok(st.current.receiverId === 'B1', '3rd point back to B1 (deuce through game)');
// 指定
let g = initialState(cfg, T(), names);
let t = setReceiver(g, 'B', 1)!;
ok(!!t, 'receiver settable before first point');
g = rebuild(g, { toss: t });
ok(g.current.receiverId === 'B2' && g.current.court === 'D', 'explicit receiver B2 takes deuce side');
g = addPoint(g, 'A');
ok(g.current.receiverId === 'B1', 'partner takes ad side');
ok(setReceiver(g, 'B', 0) === null && !canSetReceiver(g), 'receiver locked after first point');
// 次のゲームで再指定できる & 前ゲームの指定は保持
let g2 = run(T({ receivers: { '1': { B: 1 } } }), 'AAAA');
ok(g2.current.no === 2 && canSetReceiver(g2), 'unlocked at next game');
ok(g2.history[0].receiverId === 'B2' && g2.history[1].receiverId === 'B1', 'game1 receivers recorded: B2,B1');
ok(g2.current.recvFirst.A === 0 && !g2.current.recvExplicit.A, 'game2 default A1');
const t2 = setReceiver(g2, 'A', 1)!;
g2 = rebuild(g2, { toss: t2 });
ok(g2.current.serverId === 'B1' && g2.current.receiverId === 'A2', 'game2: A receiver A2 specified');
ok(g2.history[0].receiverId === 'B2', 'game1 unchanged by game2 selection');
// サイドチェンジ後もコートサイド担当維持(担当はgp偶奇)
let g3 = run(T({ receivers: { '1': { B: 1 } } }), 'AAAAB'); // game2 first point
const c1 = run(T({ receivers: { '1': { B: 1 } } }), 'AAAAB').history[4];
ok(c1.court === 'D', 'court side depends only on game point parity (unaffected by change sides)');
void g3;

// 5) ロック(サーブ順)
let o = initialState(cfg, T(), names);
ok(canSetOrder(o, 'A') && canSetOrder(o, 'B'), 'order free before play');
o = rebuild(o, { toss: setServeOrder(o, 'A', 1)! });
ok(o.current.serverId === 'A2', 'order applied');
o = addPoint(o, 'A');
ok(!canSetOrder(o, 'A') && setServeOrder(o, 'A', 0) === null && o.orderLocked.A, 'A order locked after A serves');
ok(canSetOrder(o, 'B'), 'B still free (has not served)');
// ゲーム2(B サービス)開始後 B もロック
o = 'AAABB'.split('').reduce((s, c) => addPoint(s, c as Side), o);
ok(o.current.no === 2 && o.orderLocked.B && !canSetOrder(o, 'B'), 'B locked once B served');
// Undoでロック解除・順序再計算
let u = run(T({ order: { A: 1 } }), 'AAAAB'); // game2 first point (B served)
ok(u.orderLocked.B, 'locked after B serves');
u = undo(u);
ok(!u.orderLocked.B && canSetOrder(u, 'B'), 'undo unlocks B order');
let u2 = run(T(), 'AAB');
const u3 = undo(u2);
ok(u3.current.serverId === 'A2' && u3.pointNo === 2, 'undo recomputes server: after 2 pts, A2');
ok(undo(undo(u3)).current.serverId === 'A1', 'undo again -> A1');
// ロック中は変更できない(終了後も)
ok(!canSetReceiver(run(T(), 'AAAAAAAAAAAAAAAAAAAA')), 'no changes when finished');

// 6) シングルス
const sn: Names = { A: { pair: 'x', players: ['x'] }, B: { pair: 'y', players: ['y'] } };
let sg = initialState(cfg, T(), sn);
for (const c of 'AABB') sg = addPoint(sg, c as Side);
ok(sg.history.every((r) => r.serverId === 'A1' && r.receiverId === 'B1'), 'singles unaffected');

// 7) 保存形式往復
const sc = serveCfgOf(T({ order: { A: 1 }, receivers: { '2': { B: 1 } } }));
const back = tossOf({ first_server: 'A', side_pair: 'B', serve_cfg: sc })!;
ok(back.order?.A === 1 && back.receivers?.['2']?.B === 1 && back.sidePair === 'B', 'serve_cfg roundtrip');
ok(serveCfgOf(T()) === null && tossOf({ first_server: 'A', side_pair: 'A', serve_cfg: null })!.order === undefined, 'no cfg -> null');
const rr = replay(cfg, back, names, [{ side: 'A' }, { side: 'A' }, { side: 'A' }]);
ok(rr.history[0].serverId === 'A2' && rr.history[2].serverId === 'A1', 'replay from stored cfg');

// 8) 分析: 記録された実サーバー/レシーバーで集計
const pl = { A: ['a1', 'a2'], B: ['b1', 'b2'] };
let an = run(T({ receivers: { '1': { B: 1 } } }), 'AABA'); // G1: 4点 A勝ち 3-1
let r = analyze(an.history, pl);
const pa1 = r.A.players.find((p) => p.id === 'A1')!;
const pa2 = r.A.players.find((p) => p.id === 'A2')!;
ok(pa1.servePts.total === 2 && pa1.servePts.won === 2, 'A1 served pts 1-2 won 2/2');
ok(pa2.servePts.total === 2 && pa2.servePts.won === 1, 'A2 served pts 3-4: won 1/2');
const pb2 = r.B.players.find((p) => p.id === 'B2')!; // B2 は デュース(1,3点目)を受ける
ok(pb2.receivePts.total === 2 && pb2.receiveDeuce.total === 2 && pb2.receiveAd.total === 0, 'B2 received deuce-side pts 1,3');
const pb1 = r.B.players.find((p) => p.id === 'B1')!;
ok(pb1.receivePts.total === 2 && pb1.receivePts.won === 0 && pb1.receiveAd.total === 2, 'B1 ad side pts 2,4 won 0');
ok(r.A.servePts.total === 4 && r.B.receivePts.total === 4 && r.A.servePts.won === 3, 'pair totals');
ok(r.A.courts.D.serve.total === 2 && r.A.courts.A.serve.total === 2, 'court split');
ok(r.perGame.length === 1 && r.perGame[0].A.serve.total === 4, 'perGame aggregate');
// ファイナルの集計
let fin = toFinal('A');
for (const c of 'ABABABAB') fin = addPoint(fin, c as Side);
r = analyze(fin.history.filter((p) => p.isFinal), pl);
ok(['A1', 'A2'].every((id) => r.A.players.find((p) => p.id === id)!.servePts.total === 2) && ['B1', 'B2'].every((id) => r.B.players.find((p) => p.id === id)!.servePts.total === 2), 'final: each player served 2 pts');
// Undo/修正後の再集計
const before = analyze(run(T(), 'AAAB').history, pl);
const afterUndo = analyze(undo(run(T(), 'AAAB')).history, pl);
ok(before.A.servePts.total === 4 && afterUndo.A.servePts.total === 3, 'analytics follows undo');
ok(afterUndo.A.players.find((p) => p.id === 'A2')!.servePts.total === 1, 'after undo A2 served 1');
// 旧形式ログ(serverIdなし)も落ちない
const legacy = run(T(), 'AAB').history.map((p) => { const q: any = { ...p }; delete q.serverId; delete q.receiverId; delete q.court; return q; });
ok(analyze(legacy, pl).A.servePts.total === 3, 'legacy log still analyzable');

console.log(f ? 'FAILED ' + f : 'ALL SERVE TESTS PASSED');
process.exit(f ? 1 : 0);
