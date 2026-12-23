import { resultText, REASON_LABEL, checkResult } from '../lib/tennisEngine';
import { newMatch } from '../lib/bracket';
import { finishPlan, tieScore } from '../lib/flow';
import { checkOrderPayload, emptyPayload, normalizePayload, reflectOrders, slotSpecs, submittableTies, orderLockedReason, jstHm, type OrderSubmission } from '../lib/orders';
import { STATUS_LABEL, resultPatch } from '../lib/matchOps';
import { oopOf } from '../lib/oop';
import { loadUnsent, stashPatch, unsentCount, flushUnsent, clearUnsent } from '../lib/offlineQueue';
let f = 0; const ok = (c: boolean, m: string) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) f++; };

// ── 棄権は画面上すべて「R」 ──
ok(resultText('def', 0, 0) === 'R', 'def → R');
ok(resultText('wo', 0, 0) === 'R', 'wo → R');
ok(resultText('ret', 2, 1) === '2-1 R', 'ret 2-1 → "2-1 R"');
ok(resultText('def', 1, 0) === '1-0 R', 'def with games');
ok(resultText('normal', 4, 2) === '4-2', 'normal unchanged');
ok(!/W\.O\.|DEF|RET/.test(Object.values(REASON_LABEL).join(',') + resultText('wo', 0, 0)), 'no W.O./DEF/RET in labels');
ok(Object.values(REASON_LABEL).filter((x) => x.startsWith('R')).length === 3, 'three retire labels start with R');
ok(STATUS_LABEL.calling === '呼び出し中', 'calling label');
ok(checkResult({ gameFormat: 7, finalPoints: 7 }, { reason: 'def', gamesA: 0, gamesB: 0, games: [], winner: 'B' } as any, null).ok === true, 'def with winner accepted');
ok(checkResult({ gameFormat: 7, finalPoints: 7 }, { reason: 'def', gamesA: 0, gamesB: 0, games: [], winner: null } as any, null).ok === false, 'def requires winner');

// resultPatch records memo and end time
const m0 = newMatch('t', { round_no: 1, slot: 0, entry_a: 'a', entry_b: 'b' });
const chk = checkResult({ gameFormat: 7, finalPoints: 7 }, { reason: 'def', gamesA: 0, gamesB: 0, games: [], winner: 'B' } as any, null) as any;
const rp = resultPatch(m0, chk, { mode: 'hq', reason: 'def', end_time: '10:30', note: ' 体調不良 ' }, new Map(), new Date());
ok(rp.finish_note === '体調不良' && rp.end_time === '10:30' && rp.winner_entry_id === 'b' && rp.finish_reason === 'def', 'retire memo + end time + winner recorded');
const rp2 = resultPatch(m0, { ...chk, ok: true } as any, { mode: 'hq', reason: 'normal', note: 'x' }, new Map(), new Date());
ok(rp2.finish_note === '', 'memo cleared for normal finish');

// ── 棄権の次戦反映(トーナメント) ──
const r1a = newMatch('t', { round_no: 1, slot: 0, entry_a: 'A', entry_b: 'B' });
const r1b = newMatch('t', { round_no: 1, slot: 1, entry_a: 'C', entry_b: 'D' });
const fin = newMatch('t', { round_no: 2, slot: 0 });
const cons = newMatch('t', { round_no: 1, slot: 0 });
r1a.loser_next_id = cons.id; r1a.loser_next_slot = 'A';
const all = [r1a, r1b, fin, cons];
const pl = finishPlan(all, r1a, { status: 'done', winner_entry_id: 'B', finish_reason: 'def', games_a: 0, games_b: 0 });
ok('changes' in pl && pl.changes.some((c) => c.id === fin.id && c.patch.entry_a === 'B'), 'retire winner advances to next round');
ok('changes' in pl && pl.changes.some((c) => c.id === cons.id && c.patch.entry_a === 'A'), 'retirer goes to consolation');

// ── 団体戦の勝敗集計(棄権含む) ──
const tie = newMatch('t', { round_no: 1, slot: 0, entry_a: 'TA', entry_b: 'TB' });
const rs = [1, 2, 3].map((i) => newMatch('t', { round_no: 1, slot: i - 1, parent_id: tie.id, rubber_no: i, entry_a: 'TA', entry_b: 'TB' }));
rs[0].status = 'done'; rs[0].winner_entry_id = 'TA';
const all2 = [tie, ...rs];
const p2 = finishPlan(all2, rs[1], { status: 'done', winner_entry_id: 'TA', finish_reason: 'ret', games_a: 3, games_b: 1 });
ok('changes' in p2 && p2.changes.some((c) => c.id === tie.id && c.patch.winner_entry_id === 'TA' && c.patch.status === 'done'), 'rubber R counts toward tie win');
ok(tieScore(tie, all2).winsA === 1, 'tieScore counts done rubbers');

// ── 呼び出し中は「次の試合」の先頭 ──
const c1 = newMatch('t', { round_no: 1, slot: 0, entry_a: 'A', entry_b: 'B', order_no: 1 });
const c2 = newMatch('t', { round_no: 1, slot: 1, entry_a: 'C', entry_b: 'D', order_no: 2, status: 'calling' });
ok(oopOf([c1, c2]).next?.id === c2.id, 'calling match surfaces first in OOP next');

// ── 可変枠のオーダー票 ──
const s3 = slotSpecs({ team_format: 'DSD' });
ok(s3.length === 3 && s3.map((x) => x.kind).join('') === 'DSD' && s3.every((x) => !x.optional), 'D-S-D default slots');
const s4 = slotSpecs({ team_format: 'DDSD', order_optional: [4] });
ok(s4.length === 4 && s4[3].optional && !s4[2].optional && s4[2].kind === 'S', '4-slot custom with optional 4th');
ok(slotSpecs({ team_format: 'DSDSD' }).length === 5, '5-slot preset');
const full = (specs = s4) => { const p = emptyPayload(specs); specs.forEach((sp, i) => { if (sp.optional) return; p.slots[i].names = sp.kind === 'S' ? ['選手' + i] : ['甲' + i, '乙' + i]; p.slots[i].kana = sp.kind === 'S' ? ['せ'] : ['こう', 'おつ']; }); return p; };
ok(checkOrderPayload(s4, full()) === null, 'full order valid');
const noOpt = full(); const fullAll = full(); fullAll.slots[3].names = ['控1', '控2'];
ok(checkOrderPayload(s4, fullAll) === null, 'optional slot filled valid');
ok(checkOrderPayload(s4, noOpt) === null, 'optional slot may be blank');
const noReq = full(); noReq.slots[1] = { names: ['', ''], kana: ['', ''] };
ok(/2番/.test(checkOrderPayload(s4, noReq) ?? ''), 'required slot blank rejected');
const half = full(); half.slots[0].names = ['甲0', ''];
ok(/2名/.test(checkOrderPayload(s4, half) ?? ''), 'doubles needs two names');
const halfOpt = full(); halfOpt.slots[3].names = ['x', ''];
ok(checkOrderPayload(s4, halfOpt) !== null, 'optional half-filled rejected');
const dup = full(); dup.slots[0].names = ['同', '同'];
ok(checkOrderPayload(s4, dup) !== null, 'same player twice in pair rejected');
ok(checkOrderPayload(s4, { slots: [] }) !== null, 'wrong slot count rejected');
ok(normalizePayload(s4, { slots: s4.map(() => ({ names: [' a ', ' b ', 'c'], kana: [] })) }).slots[2].names.length === 1, 'singles trimmed to one name');

// ── 提出 → 進行表(個別試合)への自動反映 ──
const ents = new Map([['TA', { id: 'TA', name: 'Aチーム' }], ['TB', { id: 'TB', name: 'Bチーム' }]] as any);
const tie2 = newMatch('t', { round_no: 1, slot: 0, entry_a: 'TA', entry_b: 'TB', court_no: 1, order_no: 1, venue_id: 'v', round_label: '1回戦' });
const next = newMatch('t', { round_no: 1, slot: 1, entry_a: 'TC', entry_b: 'TD', court_no: 1, order_no: 2, venue_id: 'v' });
const sub = (side: 'A' | 'B', p = full()): OrderSubmission => ({ id: 's' + side, tournament_id: 't', tie_id: tie2.id, side, payload: p, status: 'submitted', submitted_hm: '09:00', submitted_at: '', by_admin: false });
const rA = reflectOrders([tie2, next], tie2, [sub('A')], ents as any, s4);
ok(rA.adds.length === 3, 'A only: 3 required rubbers created (optional blank skipped)');
ok(rA.adds.every((m) => m.pair_a && !m.pair_b), 'A only: only A side filled');
ok(rA.adds[0].pair_a?.pair === '甲0・乙0' && rA.adds[0].pair_a?.kana?.[0] === 'こう', 'names + furigana reflected');
ok(rA.adds.map((m) => m.rubber_no).join() === '1,2,3' && rA.adds[2].pair_a?.players.length === 1, 'singles rubber has one player');
ok(rA.updates.some((u) => u.id === next.id && u.patch.order_no === 5), 'later matches on court shifted by created rubbers');
ok(rA.adds[0].order_no === 1 && rA.adds[1].order_no === 2 && rA.adds[0].court_no === 1, 'rubbers inherit court & order');
const tieA = { ...tie2, orders: (rA.updates.find((u) => u.id === tie2.id)!.patch as any).orders };
ok(tieA.orders.A[0][0] === '甲0' && tieA.orders.B[0].join('') === '', 'tie.orders has A side, B blank');
// 相手が提出 → 既存の個別試合へ埋める(追加なし)
const exist = rA.adds;
const rB = reflectOrders([tie2, next, ...exist], tie2, [sub('A'), sub('B', full())], ents as any, s4);
ok(rB.adds.length === 0 && rB.updates.filter((u) => exist.some((e) => e.id === u.id)).every((u) => (u.patch as any).pair_a && (u.patch as any).pair_b), 'B submits: existing rubbers get both sides, none added');
ok(!rB.updates.some((u) => u.id === next.id), 'no second shift when rubbers already exist');
// 任意枠に両チーム記入 → 4つ目が作られる
const withOpt = full(); withOpt.slots[3] = { names: ['控1', '控2'], kana: ['', ''] };
const rO = reflectOrders([tie2, next, ...exist], tie2, [sub('A', withOpt)], ents as any, s4);
ok(rO.adds.length === 1 && rO.adds[0].rubber_no === 4, 'optional slot filled → 4th rubber added');
// 差し戻し修正(未開始) → 更新、開始後は変更しない
const exStarted = exist.map((e, i) => (i === 0 ? { ...e, status: 'live' as const } : e));
const edited = full(); edited.slots[0].names = ['新1', '新2']; edited.slots[1].names = ['新3', '新4'];
const rE = reflectOrders([tie2, ...exStarted], tie2, [sub('A', edited)], ents as any, s4);
ok(!rE.updates.some((u) => u.id === exStarted[0].id) && rE.updates.some((u) => u.id === exStarted[1].id && (u.patch as any).pair_a.pair === '新3・新4'), 'edit updates unstarted rubbers, leaves started one');
ok(orderLockedReason([tie2, ...exStarted], tie2) !== null && orderLockedReason([tie2, ...exist], tie2) === null, 'lock reason when a rubber has started');
// 任意枠を空に直すと、未開始の個別試合を消す
const rD = reflectOrders([tie2, ...exist, rO.adds[0]], tie2, [sub('A', full())], ents as any, s4);
ok(rD.deletes.includes(rO.adds[0].id), 'optional slot cleared → unstarted rubber deleted');
ok(submittableTies([tie2, next], 'TA').length === 1 && submittableTies([tie2, next], 'TC').length === 1 && submittableTies([tie2, next], 'TZ').length === 0, 'team only sees its own ties');
ok(jstHm(new Date('2026-12-23T00:05:00Z')) === '09:05', 'JST HH:MM');

// ── 未送信データの保護(localStorage) ──
const store: Record<string, string> = {};
(globalThis as any).window = { localStorage: { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; } } };
stashPatch('T1', 'm1', { games_a: 1, points_a: 2 } as any);
stashPatch('T1', 'm1', { games_a: 2 } as any);
stashPatch('T1', 'm2', { games_b: 1 } as any);
ok(unsentCount('T1') === 2 && (loadUnsent().T1.m1 as any).points_a === 2 && (loadUnsent().T1.m1 as any).games_a === 2, 'unsent merged per match');
const sentLog: string[] = [];
(async () => {
  const r1 = await flushUnsent('T1', async (mid) => { if (mid === 'm2') throw new Error('offline'); sentLog.push(mid); });
  ok(r1.sent === 1 && r1.failed === 1 && unsentCount('T1') === 1, 'resend: failed ones stay');
  const r2 = await flushUnsent('T1', async (mid) => { sentLog.push(mid); });
  ok(r2.sent === 1 && unsentCount('T1') === 0, 'resend all after reconnect');
  clearUnsent('T1', 'zzz');
  console.log(f ? 'FAILED ' + f : 'ALL PASSED');
  if (f) process.exit(1);
})();
