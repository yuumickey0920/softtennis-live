import type { Match } from './types';
import { tieScore } from './flow';

export interface TieCell {
  tieId: string;
  /** 行のチームが取った試合数 / 取られた試合数 */
  won: number;
  lost: number;
  /** 対戦が決着済みか */
  done: boolean;
  /** 行のチームの勝ちか */
  win: boolean;
}
export interface TeamRow {
  entryId: string;
  no: number;
  played: number;
  wins: number;
  matchFor: number;
  matchAgainst: number;
  gamesFor: number;
  gamesAgainst: number;
  cells: Map<string, TieCell>;
  rank: number;
}
export interface TieBreakRow {
  entryId: string;
  no: number;
  wins: number;
  played: number;
  matchFor: number;
  matchDiff: number;
  gamesFor: number;
  gamesDiff: number;
  ptsFor: number;
  ptsDiff: number;
  rank: number;
}
export interface TeamLeagueResult {
  rows: TeamRow[];
  /** 勝利数が並んだグループごとの同率者比較(2チーム以上) */
  breaks: { nos: number[]; rows: TieBreakRow[] }[];
}

const pts = (r: Match, side: 'A' | 'B') => r.score_log.filter((p) => p.scorer === side).length;

interface Acc { w: number; p: number; mf: number; ma: number; gf: number; ga: number; pf: number; pa: number }
const blank = (): Acc => ({ w: 0, p: 0, mf: 0, ma: 0, gf: 0, ga: 0, pf: 0, pa: 0 });

/** 団体リーグ戦の星取表。ties=リーグ内の対戦、all=全試合(個別試合を含む)、order=チームの並び(登録順) */
export function teamLeague(ties: Match[], all: Match[], order: string[]): TeamLeagueResult {
  const ids = order.filter((id) => ties.some((t) => t.entry_a === id || t.entry_b === id));
  const no = new Map(ids.map((id, i) => [id, i + 1]));
  const rows = new Map<string, TeamRow>(ids.map((id) => [id, { entryId: id, no: no.get(id)!, played: 0, wins: 0, matchFor: 0, matchAgainst: 0, gamesFor: 0, gamesAgainst: 0, cells: new Map(), rank: 0 }]));
  // 対戦ごとの集計(チーム別の累計 / 2チーム間の累計)
  const pair = new Map<string, Acc>();
  const key = (a: string, b: string) => `${a}>${b}`;
  const bump = (a: string, b: string, f: (x: Acc) => void) => f(pair.get(key(a, b)) ?? (pair.set(key(a, b), blank()), pair.get(key(a, b))!));

  for (const tie of ties) {
    if (!tie.entry_a || !tie.entry_b) continue;
    const sc = tieScore(tie, all);
    const done = tie.status === 'done' && !!tie.winner_entry_id;
    const rs = all.filter((r) => r.parent_id === tie.id && r.status === 'done');
    const a = rows.get(tie.entry_a)!;
    const b = rows.get(tie.entry_b)!;
    a.cells.set(tie.entry_b, { tieId: tie.id, won: sc.winsA, lost: sc.winsB, done, win: done && tie.winner_entry_id === tie.entry_a });
    b.cells.set(tie.entry_a, { tieId: tie.id, won: sc.winsB, lost: sc.winsA, done, win: done && tie.winner_entry_id === tie.entry_b });
    if (!done) continue;
    for (const [me, op, ms, os, side] of [[tie.entry_a, tie.entry_b, sc.winsA, sc.winsB, 'A'], [tie.entry_b, tie.entry_a, sc.winsB, sc.winsA, 'B']] as const) {
      const row = rows.get(me)!;
      const other = side === 'A' ? 'B' : 'A';
      const gf = rs.reduce((n, r) => n + (side === 'A' ? r.games_a : r.games_b), 0);
      const ga = rs.reduce((n, r) => n + (side === 'A' ? r.games_b : r.games_a), 0);
      const pf = rs.reduce((n, r) => n + pts(r, side), 0);
      const pa = rs.reduce((n, r) => n + pts(r, other), 0);
      row.played++;
      if (tie.winner_entry_id === me) row.wins++;
      row.matchFor += ms; row.matchAgainst += os; row.gamesFor += gf; row.gamesAgainst += ga;
      bump(me, op, (x) => { x.p++; if (tie.winner_entry_id === me) x.w++; x.mf += ms; x.ma += os; x.gf += gf; x.ga += ga; x.pf += pf; x.pa += pa; });
    }
  }

  const list = [...rows.values()];
  const overall = (r: TeamRow) => [r.matchFor - r.matchAgainst, r.gamesFor - r.gamesAgainst];
  const byWins = new Map<number, TeamRow[]>();
  list.forEach((r) => byWins.set(r.wins, [...(byWins.get(r.wins) ?? []), r]));
  const breaks: TeamLeagueResult['breaks'] = [];
  const ordered: TeamRow[] = [];
  [...byWins.keys()].sort((x, y) => y - x).forEach((w) => {
    const group = byWins.get(w)!;
    if (group.length === 1) return ordered.push(group[0]);
    const gids = new Set(group.map((r) => r.entryId));
    const mini = group.map((r) => {
      const t = blank();
      gids.forEach((o) => {
        const x = pair.get(key(r.entryId, o));
        if (x && o !== r.entryId) { t.w += x.w; t.p += x.p; t.mf += x.mf; t.ma += x.ma; t.gf += x.gf; t.ga += x.ga; t.pf += x.pf; t.pa += x.pa; }
      });
      return { r, t };
    });
    const rate = (t: Acc) => (t.p ? t.w / t.p : 0);
    mini.sort((x, y) => rate(y.t) - rate(x.t) || (y.t.mf - y.t.ma) - (x.t.mf - x.t.ma) || (y.t.gf - y.t.ga) - (x.t.gf - x.t.ga) || (y.t.pf - y.t.pa) - (x.t.pf - x.t.pa) || overall(y.r)[0] - overall(x.r)[0] || overall(y.r)[1] - overall(x.r)[1] || x.r.no - y.r.no);
    const start = ordered.length;
    mini.forEach((m) => ordered.push(m.r));
    breaks.push({
      nos: group.map((r) => r.no),
      rows: mini.map((m, i) => ({ entryId: m.r.entryId, no: m.r.no, wins: m.t.w, played: m.t.p, matchFor: m.t.mf, matchDiff: m.t.mf - m.t.ma, gamesFor: m.t.gf, gamesDiff: m.t.gf - m.t.ga, ptsFor: m.t.pf, ptsDiff: m.t.pf - m.t.pa, rank: start + i + 1 })),
    });
  });
  ordered.forEach((r, i) => (r.rank = i + 1));
  // 表示は登録順
  return { rows: list, breaks: breaks.filter((b) => b.rows.some((r) => r.played > 0)) };
}
