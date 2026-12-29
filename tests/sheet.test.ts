import { addPoint, initialState, type Names, type Side } from '../lib/tennisEngine';
import { newMatch } from '../lib/bracket';
import { cfgOf, tossOf, scorePatch } from '../lib/matchOps';
import { sheetData, circled, winnerOf } from '../lib/sheetData';
import type { Match } from '../lib/types';

let f = 0;
const ok = (c: boolean, m: string) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) f++; };
const names: Names = { A: { pair: 'AA', players: ['前田', '中谷'] }, B: { pair: 'BB', players: ['安保', '山口'] } };
const base: Match = { ...newMatch('t1', { entry_a: 'a', entry_b: 'b', game_format: 9, round_no: 1, slot: 0 }), first_server: 'A', side_pair: 'A', status: 'live' };
const play = (m: Match, seq: string): Match => {
  let st = initialState(cfgOf(m), tossOf(m)!, names);
  for (const p of m.score_log) st = addPoint(st, p.scorer);
  for (const c of seq) st = addPoint(st, c as Side);
  return { ...m, ...scorePatch(m, st, new Date()) } as Match;
};
const o = (s: string) => s; // A,B で得点者
// 写真のゲーム①: Aが ○○××○○ (A 4-2) → 左 ○○××○○ / 右 ××○○××
let m = play(base, 'AABBAA');
let d = sheetData(m);
ok(d.rows.length === 1 && d.rows[0].game === 1, 'one game row');
ok(d.rows[0].A.marks.join('') === 'ooxxoo' && d.rows[0].B.marks.join('') === 'xxooxx', 'marks: A ooxxoo / B xxooxx');
ok(d.rows[0].A.pts === 4 && d.rows[0].B.pts === 2 && d.rows[0].A.win && !d.rows[0].B.win, 'game score 4-2, winner A');
ok(d.rows[0].A.sr === 'S' && d.rows[0].B.sr === 'R', 'game1: A served (S circled on A, R on B)');
ok(d.gamesA === 1 && d.gamesB === 0 && d.winner === null, 'games 1-0, no match winner yet');
// ゲーム② B のサービスゲーム。Bが 4-1
m = play(m, 'BBABB');
d = sheetData(m);
ok(d.rows.length === 2 && d.rows[1].A.sr === 'R' && d.rows[1].B.sr === 'S', 'game2: B served first');
ok(d.rows[1].B.win && d.rows[1].B.pts === 4 && d.rows[1].A.pts === 1, 'game2 B 4-1');
// 進行中ゲーム③: ポイント途中経過(勝者の○なし)
m = play(m, 'AB');
d = sheetData(m);
ok(d.rows[2].done === false && d.rows[2].A.pts === 1 && d.rows[2].B.pts === 1 && !d.rows[2].A.win && d.rows[2].A.marks.join('') === 'ox', 'in-progress game 3 shows marks without winner circle');
// デュースを含むゲームは全ポイントを並べる
const dm = play(base, 'ABABAB' + 'AB' + 'AA');
const dd = sheetData(dm);
ok(dd.rows[0].A.marks.length === 10 && dd.rows[0].A.pts === 6 && dd.rows[0].B.pts === 4, 'deuce game: all 10 points recorded');
// ファイナル: ゲーム番号 = game_format(9)ではなく、2*(w-1)+1 = 9。5ゲーム形式でF行が出る
const five: Match = { ...base, game_format: 5 };
let fm = play(five, 'AAAA' + 'BBBB' + 'AAAA' + 'BBBB'); // 2-2
fm = play(fm, 'AABB' + 'A');
const fd = sheetData(fm);
ok(fd.rows.length === 4 && fd.final && fd.final.isFinal && fd.final.label === 'Ⓕ' && fd.final.game === 5, 'final row is game 5 (Ⓕ)');
ok(fd.final!.A.marks.join('') === 'ooxxo', 'final marks recorded');
// 前ゲームがBのサーブ(ゲーム4)→ファイナルはA先攻
ok(fd.final!.A.sr === 'S', 'final first server A');
// 試合終了: 勝者の数字に○ / 勝者サイン
let done = play(five, 'AAAA' + 'AAAA' + 'AAAA');
done = { ...done, status: 'done', winner_entry_id: 'a' } as Match;
const dn = sheetData(done);
ok(dn.winner === 'A' && dn.gamesA === 3 && dn.gamesB === 0 && winnerOf(done) === 'A', 'winner A circled in center');
// R / 時間切れの注記
ok(sheetData({ ...done, finish_reason: 'ret' } as Match).note === 'R', 'retire note R');
ok(sheetData({ ...done, finish_note: '時間切れ' } as Match).note === '時間切れ', 'time-up note');
ok(sheetData(done).note === '', 'no note for normal');
// ポイント単位の記録がない(本部入力)試合: ゲームスコアだけ書く
const hq: Match = { ...base, status: 'done', score_log: [], games: [{ a: 4, b: 2, winner: 'A' }, { a: 1, b: 4, winner: 'B' }], games_a: 1, games_b: 1, winner_entry_id: null } as Match;
const hd = sheetData(hq);
ok(hd.rows.length === 2 && hd.rows[0].A.marks.length === 0 && hd.rows[0].A.pts === 4 && hd.rows[0].B.win === false && hd.rows[1].B.win, 'HQ result: scores only, no marks');
ok(hd.rows[0].A.sr === 'S' && hd.rows[1].A.sr === 'R', 'S/R computed from toss when no log');
// 警告・タイム
const wm = { ...done, warnings: [{ side: 'A', card: 'Y', note: '遅延' }, { side: 'A', card: 'Y', note: '遅延2' }, { side: 'B', card: 'R', note: '暴言' }], timeouts: [{ side: 'A', note: 'x' }, { side: 'B', note: 'y' }, { side: 'B', note: 'z' }] } as Match;
const wd = sheetData(wm);
ok(wd.warn.A.yellow === 2 && wd.warn.A.red === 0 && wd.warn.B.red === 1 && wd.warn.B.notes[0] === '暴言', 'warnings → Y Y R cells');
ok(wd.timeouts.A === 1 && wd.timeouts.B === 2, 'timeout counts');
// ノーファイナル: 最終ゲームも通常番号
const nf: Match = { ...base, game_format: 3, serve_cfg: { rules: { no_final: true } } } as Match;
const nfm = play(nf, 'AAAA' + 'BBBB' + 'AAAA');
const nfd = sheetData(nfm);
ok(nfd.final === null && nfd.rows.length === 3 && nfd.rows[2].label === circled(3), 'no-final: decider numbered ③');
ok(circled(1) === '①' && circled(9) === '⑨', 'circled numerals');
console.log(f ? 'FAILED ' + f : 'ALL SHEET TESTS PASSED');
process.exit(f ? 1 : 0);
