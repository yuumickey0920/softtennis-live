// シングルエリミネーションの対戦表を作る(純粋関数)。
import { shortId } from './ids';
import type { Entry, GameFormat, Match } from './types';

export function newMatch(tournamentId: string, p: Partial<Match> & { round_no: number; slot: number }): Match {
  return {
    id: shortId(10),
    tournament_id: tournamentId,
    round_label: '',
    category: '',
    venue_id: null,
    court_no: null,
    order_no: null,
    day_no: 1,
    entry_a: null,
    entry_b: null,
    umpire_id: null,
    chief_umpire: '',
    assistant_umpire: '',
    line_umpire: '',
    status: 'wait',
    game_format: 7,
    final_points: 7,
    first_server: null,
    side_pair: null,
    games_a: 0,
    games_b: 0,
    points_a: 0,
    points_b: 0,
    winner_entry_id: null,
    finish_reason: 'normal',
    input_mode: 'umpire',
    games: [],
    score_log: [],
    warnings: [],
    timeouts: [],
    winner_no: '',
    sign_confirmed: false,
    start_time: '',
    end_time: '',
    started_at: null,
    ended_at: null,
    draw: '',
    kind: 'main',
    next_id: null,
    next_slot: null,
    loser_next_id: null,
    loser_next_slot: null,
    bye: false,
    parent_id: null,
    rubber_no: null,
    pair_a: null,
    pair_b: null,
    orders: null,
    finish_note: '',
    serve_cfg: null,
    ...p,
  };
}

/** 標準的なシード配置の並び(1-based シード番号)。size は2のべき乗。 */
export function seedOrder(size: number): number[] {
  let order = [1];
  while (order.length < size) {
    const n = order.length * 2;
    order = order.flatMap((s) => [s, n + 1 - s]);
  }
  return order;
}

export function roundLabel(round: number, rounds: number): string {
  const rest = rounds - round;
  if (rest === 0) return '決勝';
  if (rest === 1) return '準決勝';
  if (rest === 2) return '準々決勝';
  return `第${round}回戦`;
}

export interface BracketOptions {
  gameFormat: GameFormat;
  finalPoints?: number;
  category?: string;
}

/** エントリー(並び順=シード順。不戦勝枠は2回戦へ直接進出)から全試合を生成する */
export function buildBracket(tournamentId: string, entries: Pick<Entry, 'id'>[], opt: BracketOptions): Match[] {
  const n = entries.length;
  if (n < 2) throw new Error('対戦表を作るには2組以上のエントリーが必要です');
  let size = 2;
  while (size < n) size *= 2;
  const rounds = Math.log2(size);
  const order = seedOrder(size);
  const at = (seed: number) => (seed <= n ? entries[seed - 1].id : null);

  const base = { game_format: opt.gameFormat, final_points: opt.finalPoints ?? 7, category: opt.category ?? '' };
  const matches: Match[] = [];
  const byKey = new Map<string, Match>();
  const put = (m: Match) => {
    matches.push(m);
    byKey.set(`${m.round_no}:${m.slot}`, m);
  };
  for (let r = 2; r <= rounds; r++) {
    for (let s = 0; s < size / 2 ** r; s++) put(newMatch(tournamentId, { ...base, round_no: r, slot: s, round_label: roundLabel(r, rounds) }));
  }
  for (let s = 0; s < size / 2; s++) {
    const a = at(order[2 * s]);
    const b = at(order[2 * s + 1]);
    if (a && b) {
      put(newMatch(tournamentId, { ...base, round_no: 1, slot: s, round_label: roundLabel(1, rounds), entry_a: a, entry_b: b }));
    } else {
      // 不戦勝: 2回戦の該当枠へ直接配置
      const next = byKey.get(`2:${Math.floor(s / 2)}`);
      const who = a ?? b;
      if (next && who) {
        if (s % 2 === 0) next.entry_a = who;
        else next.entry_b = who;
      }
    }
  }
  return matches.sort((x, y) => x.round_no - y.round_no || x.slot - y.slot);
}

/** コートへ順番に自動割当(1回戦から順、会場→コートの順に巡回し、各コートで試合順を採番) */
export function autoAssignCourts(matches: Match[], venues: { id: string; courts: number }[]): Record<string, { venue_id: string; court_no: number; order_no: number }> {
  const slots = venues.flatMap((v) => Array.from({ length: v.courts }, (_, i) => ({ venue_id: v.id, court_no: i + 1 })));
  const out: Record<string, { venue_id: string; court_no: number; order_no: number }> = {};
  if (slots.length === 0) return out;
  // 複数日開催: 日ごとに最初のコートから順に割り当て、試合順も日ごとに採番し直す
  const days = [...new Set(matches.map((m) => m.day_no ?? 1))].sort((a, b) => a - b);
  for (const day of days) {
    const counters = slots.map(() => 0);
    const list = matches.filter((m) => (m.day_no ?? 1) === day && m.status !== 'done').sort((a, b) => a.round_no - b.round_no || a.slot - b.slot);
    list.forEach((m, i) => {
      const k = i % slots.length;
      counters[k] += 1;
      out[m.id] = { ...slots[k], order_no: counters[k] };
    });
  }
  return out;
}

/** 古いデータ(第2段階以前)に新しい列の既定値を補う */
export function normalizeMatch(m: Match): Match {
  const d = newMatch(m.tournament_id, { round_no: m.round_no, slot: m.slot });
  const out = { ...d, ...m } as Match;
  (['draw', 'kind', 'bye', 'next_id', 'next_slot', 'loser_next_id', 'loser_next_slot', 'parent_id', 'rubber_no', 'pair_a', 'pair_b', 'orders', 'finish_note', 'serve_cfg'] as const).forEach((k) => {
    if (out[k] === undefined) (out as unknown as Record<string, unknown>)[k] = d[k];
  });
  return out;
}
