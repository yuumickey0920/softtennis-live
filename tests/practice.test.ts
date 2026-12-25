import { addPoint, initialState, undo, checkResult, type Names, type Side, type MatchState } from '../lib/tennisEngine';
import { newMatch } from '../lib/bracket';
import { cfgOf, tossOf, scorePatch, serveCfgFor, matchResultText, toEntryMap } from '../lib/matchOps';
import { analyze } from '../lib/analytics';
import {
  affStyle, canChangeRules, courtBoard, isHome, isTimeUp, moveInQueue, pairsWithAbsent, practiceCsv, rulesOfMatch, rulesPatch, rulesText, shufflePairs, suggestNext,
  summarize, summaryText, swapPairPatch, timeUpPatch, normRules, rulesFor,
} from '../lib/practice';
import type { Entry, Match } from '../lib/types';

let f = 0;
const ok = (c: boolean, m: string) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) f++; };
const names: Names = { A: { pair: 'AA', players: ['a1', 'a2'] }, B: { pair: 'BB', players: ['b1', 'b2'] } };
const toss = { firstServer: 'A' as Side, sidePair: 'A' as Side };
const play = (st: MatchState, seq: string, dir?: 'cross' | 'rcross') => seq.split('').reduce((s, c) => addPoint(s, c as Side, undefined, dir), st);

// ── ノーアドバンテージ ──
let cfg = { gameFormat: 3 as const, finalPoints: 7 as const, noAd: true };
let st = play(initialState(cfg, toss, names), 'ABABAB'); // 3-3
ok(st.current.labelA === '3' && st.current.labelB === '3' && st.current.ptsA === 3, 'no-ad: 3-3 shows 3-3 (not DEUCE)');
st = play(st, 'A');
ok(st.gamesA === 1 && st.current.no === 2, 'no-ad: next point at 3-3 decides the game');
st = play(initialState(cfg, toss, names), 'ABABAB' + 'B');
ok(st.gamesB === 1, 'no-ad: B can win at 3-3 too');
let ad = play(initialState({ ...cfg, noAd: false }, toss, names), 'ABABAB' + 'A');
ok(ad.gamesA === 0 && ad.current.labelA === 'AD', 'advantage mode unchanged (AD at 4-3)');
ok(play(initialState({ ...cfg, noAd: false }, toss, names), 'ABABAB').current.labelA === 'DEUCE', 'advantage mode DEUCE label unchanged');
// ノーアドは通常ゲームのみ。ファイナルは従来どおり2点差
let fin = initialState({ gameFormat: 3, finalPoints: 7, noAd: true }, toss, names);
fin = play(fin, 'AAAA'); fin = play(fin, 'BBBB'); // 1-1
ok(fin.current.isFinal, 'reached final');
fin = play(fin, 'ABABABABABAB' + 'A'); // 6-6 → 7-6 no win
ok(fin.gamesA === 1 && fin.current.ptsA === 7, 'final keeps 2-point rule with noAd');

// ── ファイナルなし ──
const nf = { gameFormat: 3 as const, finalPoints: 7 as const, noFinal: true };
let s2 = play(initialState(nf, toss, names), 'AAAA' + 'BBBB');
ok(!s2.current.isFinal && s2.current.target === 4, 'noFinal: decider is a normal game (4pts)');
s2 = play(s2, 'AAAA');
ok(s2.finished && s2.winner === 'A' && s2.gamesA === 2, 'noFinal: match ends after decider');
ok(initialState({ gameFormat: 3, finalPoints: 7 }, toss, names).current.isFinal === false, 'default unchanged');
// ── 1ゲーム先取 ──
const one = { gameFormat: 1 as const, finalPoints: 7 as const, noFinal: true };
let s1 = play(initialState(one, toss, names), 'AAAA');
ok(s1.finished && s1.winner === 'A' && s1.gamesA === 1, '1-game match ends after one game');
ok(!initialState(one, toss, names).current.isFinal, '1-game has no final when noFinal');
const one7 = play(initialState({ gameFormat: 1, finalPoints: 7 }, toss, names), 'AAAAAAA');
ok(one7.finished, '1-game with final flag = single 7pt game');
// 5ゲーム先取(=9ゲームマッチ)
ok(play(initialState({ gameFormat: 9, finalPoints: 7 }, toss, names), 'AAAA'.repeat(4)).finished === false, '5-game win: not finished at 4-0');
// 結果入力の検証もルールに従う
ok(checkResult({ gameFormat: 3, finalPoints: 7, noAd: true }, { reason: 'normal', gamesA: 2, gamesB: 0, games: [{ a: 4, b: 3 }, { a: 4, b: 0 }], winner: 'A' }).ok, 'checkResult accepts 4-3 under no-ad');
ok(!checkResult({ gameFormat: 3, finalPoints: 7 }, { reason: 'normal', gamesA: 2, gamesB: 0, games: [{ a: 4, b: 3 }, { a: 4, b: 0 }], winner: 'A' }).ok, 'checkResult rejects 4-3 normally');

// ── サーブ方向 ──
let d = initialState(cfg, toss, names);
d = addPoint(d, 'A', undefined, 'cross');
d = addPoint(d, 'B', undefined, 'rcross');
d = addPoint(d, 'A');
ok(d.history[0].dir === 'cross' && d.history[1].dir === 'rcross' && d.history[2].dir === undefined, 'dir recorded per point');
const d2 = undo(d);
ok(d2.history.length === 2 && d2.history[1].dir === 'rcross', 'undo keeps earlier dirs');
const re = addPoint(d2, 'B', undefined, 'cross');
ok(re.history[2].dir === 'cross', 'dir re-recorded after undo');
// 保存形式(score_log)から復元しても方向が残る
const m0 = newMatch('t1', { entry_a: 'a', entry_b: 'b', game_format: 3 });
const mm: Match = { ...m0, first_server: 'A', side_pair: 'A' };
let ms = initialState(cfgOf(mm), tossOf(mm)!, names);
ms = addPoint(ms, 'A', undefined, 'rcross');
const patched = { ...mm, ...scorePatch(mm, ms, new Date()) } as Match;
ok(patched.score_log[0].dir === 'rcross', 'dir persisted in score_log');
// 方向別の集計
const an = analyze(play(initialState(cfg, toss, names), 'A', 'cross').history.concat(play(play(initialState(cfg, toss, names), 'A', 'cross'), 'BA', 'rcross').history.slice(1)), { A: ['a1', 'a2'], B: ['b1', 'b2'] });
ok(an.A.serveDir.cross.total === 1 && an.A.serveDir.cross.won === 1, 'analytics: cross counted');
ok(an.A.serveDir.rcross.total === 2 && an.A.serveDir.rcross.won === 1, 'analytics: rcross counted');
ok(analyze(play(initialState(cfg, toss, names), 'AB').history).A.serveDir.cross.total === 0, 'no dir → not counted');

// ── ルール保存と serve_cfg の共存 ──
const rp = rulesPatch(mm, { win: 3, final: false, no_ad: true });
const m1 = { ...mm, ...rp } as Match;
ok(m1.game_format === 5 && cfgOf(m1).noAd === true && cfgOf(m1).noFinal === true, 'rules patch → cfgOf');
ok(rulesText(rulesOfMatch(m1)) === '3ゲーム先取・ファイナルなし・ノーアド', 'rules text');
ok(rulesOfMatch(m1).win === 3 && !rulesOfMatch(m1).final && rulesOfMatch(m1).no_ad, 'rulesOfMatch roundtrip');
const t2 = { firstServer: 'A' as Side, sidePair: 'B' as Side, order: { A: 1 as const } };
ok(serveCfgFor(m1, t2)?.rules?.no_ad === true && serveCfgFor(m1, t2)?.order?.A === 1, 'serve order change keeps rules');
const m1s = { ...m1, ...scorePatch(m1, initialState(cfgOf(m1), tossOf(m1)!, names), new Date()) } as Match;
ok(m1s.serve_cfg?.rules?.no_ad === true, 'scorePatch keeps rules');
ok(normRules({ win: 1, final: true, no_ad: false }).final === false, '1-game forces no final');
ok(rulesPatch(mm, { win: 1, final: true, no_ad: false }).game_format === 1, '1 game → format 1');
ok(canChangeRules(mm) && !canChangeRules({ ...mm, status: 'live' }) && !canChangeRules({ ...mm, score_log: [{} as never] }), 'rules lock after start');
ok(cfgOf(mm).noAd === undefined && cfgOf(mm).noFinal === undefined, 'official match config unaffected');
ok(rulesFor({ rules: { win: 2, final: true, no_ad: false }, court_rules: { '2': { win: 1, final: false, no_ad: true } } }, 2).win === 1 && rulesFor({}, 3).win === 2, 'court rules override default');

// ── 途中終了 ──
const live: Match = { ...mm, status: 'live', games_a: 1, games_b: 0, points_a: 2, points_b: 3, score_log: [{} as never], start_time: '10:00' };
const tp = { ...live, ...timeUpPatch(live, new Date('2026-12-26T10:30:00')) } as Match;
ok(tp.status === 'done' && tp.winner_entry_id === 'a' && isTimeUp(tp), 'time-up: leader wins, status done');
ok(tp.games_a === 1 && tp.points_a === 2 && tp.points_b === 3, 'time-up keeps score as is');
ok(matchResultText(tp).includes('時間切れ') && matchResultText(tp).startsWith('1-0(2-3)'), 'time-up result text: ' + matchResultText(tp));
const dr = { ...live, games_a: 1, games_b: 1 } as Match;
const tpd = { ...dr, ...timeUpPatch(dr, new Date()) } as Match;
ok(tpd.winner_entry_id === null && matchResultText(tpd).includes('引き分け'), 'time-up tie → draw');
ok(!isTimeUp(live), 'live is not time-up');

// ── 所属色 ──
ok(isHome('中央高', '中央高') && !isHome('東高', '中央高') && !isHome('', ''), 'isHome');
ok(affStyle('中央高', '中央高').hex === '#10b981', 'home is green');
ok(affStyle('東高', '中央高').hex === affStyle('東高', '中央高').hex && affStyle('東高', '中央高').hex !== '#10b981', 'away color stable and not home color');
ok(affStyle('', '中央高').bg === 'bg-slate-100', 'no affiliation neutral');

// ── 集計・コート・提案 ──
const E = (id: string, name: string, aff: string, players: string[] = [], withdrawn = false): Entry => ({ id, tournament_id: 't1', seed: null, name, affiliation: aff, players, checked_in: false, checked_in_at: null, withdrawn, category: '練習' });
const entries = [E('e1', 'P1', '中央高'), E('e2', 'P2', '中央高'), E('e3', 'Q1', '東高'), E('e4', 'Q2', '東高')];
const map = toEntryMap(entries);
const M = (o: Partial<Match>): Match => ({ ...newMatch('t1', { round_no: 1, slot: 0 }), kind: 'league', draw: '練習試合', ...o } as Match);
const matches: Match[] = [
  M({ id: 'm1', entry_a: 'e1', entry_b: 'e3', status: 'done', games_a: 2, games_b: 1, winner_entry_id: 'e1', court_no: 1, order_no: 1, slot: 0, ended_at: new Date(Date.now() - 20 * 60000).toISOString() }),
  M({ id: 'm2', entry_a: 'e2', entry_b: 'e4', status: 'done', games_a: 0, games_b: 2, winner_entry_id: 'e4', court_no: 2, order_no: 1, slot: 1, ended_at: new Date(Date.now() - 2 * 60000).toISOString() }),
  M({ id: 'm3', entry_a: 'e1', entry_b: 'e4', status: 'done', games_a: 1, games_b: 1, winner_entry_id: null, finish_note: '時間切れ', court_no: 1, order_no: 2, slot: 2 }),
  M({ id: 'm4', entry_a: 'e2', entry_b: 'e3', status: 'wait', court_no: 1, order_no: 3, slot: 3 }),
  M({ id: 'm5', entry_a: 'e1', entry_b: 'e2', status: 'live', court_no: 2, order_no: 2, slot: 4 }),
  M({ id: 'm6', entry_a: 'e3', entry_b: 'e4', status: 'wait', court_no: null, slot: 5 }),
];
const sm = summarize(matches, map, '中央高');
const home = sm.bySchool.find((x) => x.label === '中央高')!;
const away = sm.bySchool.find((x) => x.label === '東高')!;
ok(sm.doneCount === 3, 'only finished matches counted');
ok(home.win === 1 && home.lose === 1 && home.draw === 1 && home.played === 3, 'home W-L-D: ' + JSON.stringify([home.win, home.lose, home.draw]));
ok(away.win === 1 && away.lose === 1 && away.draw === 1, 'away W-L-D');
ok(home.gamesFor === 2 + 0 + 1 && home.gamesAgainst === 1 + 2 + 1 && home.gameRate === 42.9, 'game rate: ' + home.gameRate);
ok(sm.homeVs.length === 1 && sm.homeVs[0].label === '中央高 vs 東高' && sm.homeVs[0].played === 3, 'home vs away');
const p1 = sm.byPair.find((x) => x.label === 'P1')!;
ok(p1.win === 1 && p1.draw === 1 && p1.gamesFor === 3, 'pair tally');
// 練習試合の集計は「試合がある大会」単位 → 他の大会の試合は渡さない限り混ざらない
ok(summarize([], map, '中央高').doneCount === 0, 'empty → no mixing');
ok(summarize(matches.map((m) => ({ ...m, parent_id: 'x' })), map).doneCount === 0, 'team rubbers excluded');
const txt = summaryText({ name: 'テスト練習会', held_on: '2026-12-26' }, matches, map, '中央高');
ok(txt.includes('学校別') && txt.includes('自校 vs 他校') && txt.includes('ペア別') && txt.includes('時間切れ(引き分け)') && txt.includes('中央高: 1勝1敗1分'), 'share text');
const csv = practiceCsv(matches, map, '中央高');
ok(csv.split('\n').length === 7 && csv.includes('自校 中央高') && csv.includes('時間切れ') && csv.includes('未終了'), 'csv rows/labels');
const cols = [{ key: 'c1', label: 'コート1', venue_id: null, court_no: 1 }, { key: 'c2', label: 'コート2', venue_id: null, court_no: 2 }];
const cb = courtBoard(matches, cols);
ok(cb[0].live.length === 0 && cb[0].queue.map((m) => m.id).join() === 'm4', 'court 1 queue');
ok(cb[1].live.map((m) => m.id).join() === 'm5', 'court 2 live');
ok(cb[2].key === 'none' && cb[2].queue[0].id === 'm6', 'unassigned card listed');
// 提案: 試合中のペア(e1,e2)を含むカードは後回し、直前に終えたペアは注意
const sg = suggestNext(matches, entries, new Date());
ok(sg[0].match.id === 'm6' || sg[0].match.id === 'm4', 'suggest returns waiting only');
ok(sg.every((s) => s.match.status === 'wait') && sg.find((s) => s.match.id === 'm4')!.warn.some((w) => w.includes('出場中')), 'playing pair flagged');
ok(sg.find((s) => s.match.id === 'm6')!.warn.some((w) => w.includes('連続')), 'recent finisher flagged (e4 ended 2min ago)');
const none = suggestNext([M({ id: 'x1', entry_a: 'e1', entry_b: 'e3', status: 'wait' }), M({ id: 'x2', entry_a: 'e2', entry_b: 'e4', status: 'wait' })], entries, new Date());
ok(none.length === 2 && none.every((s) => s.warn.length === 0), 'no warnings when everyone rested');
// 差し替え・順番入れ替え
const q = cb[0].queue;
const q2 = [M({ id: 'a', order_no: 1 }), M({ id: 'b', order_no: 2 }), M({ id: 'c', order_no: 3 })];
const mv = moveInQueue(q2, 'b', -1);
ok(mv.find((u) => u.id === 'b')!.patch.order_no === 1 && mv.find((u) => u.id === 'a')!.patch.order_no === 2, 'move up swaps order');
ok(moveInQueue(q2, 'a', -1).length === 0 && moveInQueue(q2, 'c', 1).length === 0, 'edge moves ignored');
const dupe = moveInQueue([M({ id: 'a', order_no: 1 }), M({ id: 'b', order_no: 1 })], 'b', -1);
ok(dupe.find((u) => u.id === 'b')!.patch.order_no === 1 && dupe.find((u) => u.id === 'a')!.patch.order_no === 2, 'duplicate order numbers get resolved');
void q;
ok(JSON.stringify(swapPairPatch('A', 'e9')) === JSON.stringify({ entry_a: 'e9', pair_a: null }) && (swapPairPatch('B', 'e9') as { entry_b: string }).entry_b === 'e9', 'swap pair patch');

// ── メンバー・シャッフル ──
const mem = [1, 2, 3, 4, 5].map((i) => ({ id: 'm' + i, name: 'm' + i, school: '中央高', present: i !== 5 }));
let seed = 1;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const sh = shufflePairs(mem, rnd);
ok(sh.pairs.length === 2 && sh.rest === null && new Set(sh.pairs.flat().map((x) => x.id)).size === 4, 'shuffle: 4 present → 2 pairs, absent excluded');
ok(shufflePairs(mem.map((m) => ({ ...m, present: true })), rnd).rest !== null, 'odd count leaves one');
ok(pairsWithAbsent([E('e9', 'x', '中央高', ['m5', 'm1'])], mem).length === 1 && pairsWithAbsent([E('e9', 'x', '中央高', ['m1', 'm2'])], mem).length === 0, 'pairs with absent member detected');
const orig = mem.map((m) => m.present).join();
shufflePairs(mem, rnd);
ok(mem.map((m) => m.present).join() === orig, 'shuffle does not mutate input');

console.log(f ? 'FAILED ' + f : 'ALL PRACTICE TESTS PASSED');
process.exit(f ? 1 : 0);
