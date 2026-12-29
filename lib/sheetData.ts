// スコアシート(公式の手書き用紙)の枠に記入する内容を、試合データから組み立てる純粋関数。
import type { Match } from './types';
import { gameServer, gamesToWin, isRetire, type Side } from './tennisEngine';

export type Mark = 'o' | 'x';
export interface SheetSide {
  /** ポイントの記録(○=その側が取った / ×=取られた)。ポイント単位の記録がない試合は空 */
  marks: Mark[];
  /** そのゲームの取得ポイント(未実施は null) */
  pts: number | null;
  /** S/R のどちらに○を付けるか(そのゲームの最初のサーブがこちら側ならS) */
  sr: 'S' | 'R' | '';
  /** ゲームの勝者側(数字に○) */
  win: boolean;
}
export interface SheetRow {
  /** 1〜(ファイナルも通し番号) */
  game: number;
  isFinal: boolean;
  /** 表示ラベル: ①②… / Ⓕ */
  label: string;
  /** ゲームが終わっているか(進行中は pts は途中経過) */
  done: boolean;
  A: SheetSide;
  B: SheetSide;
}
export interface SheetWarn {
  /** その側のイエロー(最大2)・レッド(最大1)の数 */
  yellow: number;
  red: number;
  notes: string[];
}
export interface SheetData {
  /** 通常ゲーム行(①〜)。ファイナルは final に分ける */
  rows: SheetRow[];
  final: SheetRow | null;
  gamesA: number;
  gamesB: number;
  /** 勝者側(確定していれば) */
  winner: Side | null;
  /** 結果の補足(R / 時間切れ など) */
  note: string;
  warn: Record<Side, SheetWarn>;
  /** タイムを取った回数(A/B ごと) */
  timeouts: Record<Side, number>;
  /** 先攻サーバーとサイド選択ペア */
  firstServer: Side | null;
  sidePair: Side | null;
}

const CIRC = '①②③④⑤⑥⑦⑧⑨';
export const circled = (n: number): string => CIRC[n - 1] ?? String(n);

/** 勝者(確定済みのときだけ) */
export function winnerOf(m: Pick<Match, 'winner_entry_id' | 'entry_a' | 'entry_b' | 'status'>): Side | null {
  if (m.status !== 'done' || !m.winner_entry_id) return null;
  return m.winner_entry_id === m.entry_a ? 'A' : m.winner_entry_id === m.entry_b ? 'B' : null;
}

export function sheetData(m: Match): SheetData {
  const log = m.score_log ?? [];
  const w = gamesToWin(m.game_format);
  const noFinal = !!m.serve_cfg?.rules?.no_final;
  const finalNo = noFinal ? -1 : 2 * (w - 1) + 1;
  const byGame = new Map<number, typeof log>();
  log.forEach((p) => byGame.set(p.game, [...(byGame.get(p.game) ?? []), p]));
  const gameNos = new Set<number>([...byGame.keys(), ...m.games.map((_, i) => i + 1)]);
  const inProg = m.status === 'live' || m.status === 'review';
  // 進行中のゲーム(まだ games に入っていない)
  const lastNo = Math.max(0, ...gameNos);
  const mk = (g: number): SheetRow => {
    const recs = byGame.get(g) ?? [];
    const done = !!m.games[g - 1];
    const rec = m.games[g - 1];
    const isFinal = g === finalNo || (recs[0]?.isFinal ?? false);
    const first = recs[0]?.server ?? (m.first_server ? gameServer(m.first_server, g) : null);
    const side = (s: Side): SheetSide => {
      const ptsLog = recs.length ? recs[recs.length - 1][s === 'A' ? 'ptsA' : 'ptsB'] : null;
      const pts = done ? (s === 'A' ? rec.a : rec.b) : ptsLog;
      return {
        marks: recs.map((p) => (p.scorer === s ? 'o' : 'x')),
        pts: pts === null || pts === undefined ? null : pts,
        sr: first ? (first === s ? 'S' : 'R') : '',
        win: done ? rec.winner === s : false,
      };
    };
    return { game: g, isFinal, label: isFinal ? 'Ⓕ' : circled(g), done, A: side('A'), B: side('B') };
  };
  const all = [...gameNos].sort((a, b) => a - b).map(mk);
  void lastNo;
  void inProg;
  const warn = (s: Side): SheetWarn => {
    const ws = (m.warnings ?? []).filter((x) => x.side === s);
    return { yellow: Math.min(2, ws.filter((x) => x.card === 'Y').length), red: Math.min(1, ws.filter((x) => x.card === 'R').length), notes: ws.map((x) => x.note).filter(Boolean) };
  };
  const winner = winnerOf(m);
  const note = m.status === 'done' ? (m.finish_note.startsWith('時間切れ') ? '時間切れ' : isRetire(m.finish_reason) ? 'R' : m.finish_reason === 'dq' ? 'DQ' : '') : '';
  return {
    rows: all.filter((r) => !r.isFinal),
    final: all.find((r) => r.isFinal) ?? null,
    gamesA: m.games_a,
    gamesB: m.games_b,
    winner,
    note,
    warn: { A: warn('A'), B: warn('B') },
    timeouts: { A: (m.timeouts ?? []).filter((x) => x.side === 'A').length, B: (m.timeouts ?? []).filter((x) => x.side === 'B').length },
    firstServer: m.first_server,
    sidePair: m.side_pair,
  };
}
