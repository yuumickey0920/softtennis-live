// 試合のアナリティクス(ポイント履歴 score_log から集計)。純粋関数。
import type { PointRecord, Side } from './tennisEngine';
import { other } from './tennisEngine';
import type { Match } from './types';

export interface Rate {
  won: number;
  total: number;
  /** 0〜100(総数0なら null) */
  pct: number | null;
}
const rate = (won: number, total: number): Rate => ({ won, total, pct: total === 0 ? null : Math.round((won / total) * 1000) / 10 });
export const fmtRate = (r: Rate): string => `${r.won}/${r.total}（${r.pct === null ? '-' : r.pct.toFixed(1).replace(/\.0$/, '')}%）`;

export interface SideStats {
  servePts: Rate;
  receivePts: Rate;
  /** キープ(自分のサービスゲームを取った)率 */
  keepGames: Rate;
  /** ブレーク(相手のサービスゲームを取った)率 */
  breakGames: Rate;
  players: { name: string; servePts: Rate; receivePts: Rate }[];
}

export interface Analytics {
  hasData: boolean;
  A: SideStats;
  B: SideStats;
  /** P1.. ごとの累計ポイント */
  series: { n: number; a: number; b: number; diff: number }[];
}

/**
 * レシーブ選手の推定: エンジンはペア単位でレシーブ側を持つため、個人は次の仮定で割り当てる。
 * 「レシーブ側ペアの1人目が、そのペアの最初のレシーブゲームで奇数ポイント(右ボックス)を受け、
 *  レシーブゲームごとに右/左の担当を入れ替える」
 */
export function analyze(log: PointRecord[], players?: Record<Side, string[]>): Analytics {
  const recvIndexByGame = new Map<string, number>();
  const turn: Record<Side, number> = { A: 0, B: 0 };
  log.forEach((p) => {
    const rcv = other(p.server);
    const k = `${p.game}:${rcv}`;
    if (!recvIndexByGame.has(k)) recvIndexByGame.set(k, turn[rcv]++);
  });
  const recvName = (p: PointRecord): string => {
    const rcv = other(p.server);
    const names = players?.[rcv] ?? [];
    if (names.length < 2) return names[0] ?? p.receiverName;
    const idx = (p.gp - 1 + (recvIndexByGame.get(`${p.game}:${rcv}`) ?? 0)) % 2;
    return names[idx];
  };
  const init = () => ({ sw: 0, st: 0, rw: 0, rt: 0, kw: 0, kt: 0, bw: 0, bt: 0, pl: new Map<string, { sw: number; st: number; rw: number; rt: number }>() });
  const acc: Record<Side, ReturnType<typeof init>> = { A: init(), B: init() };
  const pl = (s: Side, name: string) => {
    const k = name || '(不明)';
    if (!acc[s].pl.has(k)) acc[s].pl.set(k, { sw: 0, st: 0, rw: 0, rt: 0 });
    return acc[s].pl.get(k)!;
  };
  log.forEach((p) => {
    const srv = p.server;
    const rcv = other(srv);
    const srvWon = p.scorer === srv;
    acc[srv].st++;
    acc[rcv].rt++;
    if (srvWon) acc[srv].sw++;
    else acc[rcv].rw++;
    const ps = pl(srv, p.serverName);
    ps.st++;
    if (srvWon) ps.sw++;
    const pr = pl(rcv, recvName(p));
    pr.rt++;
    if (!srvWon) pr.rw++;
    // ゲーム終了: そのゲームのサーバー(ファイナルは開始時サーバー)で判定
    if (p.gameWon) {
      const gs = gameServerOf(log, p.game);
      const gr = other(gs);
      acc[gs].kt++;
      acc[gr].bt++;
      if (p.gameWon === gs) acc[gs].kw++;
      else acc[gr].bw++;
    }
  });
  const side = (s: Side): SideStats => ({
    servePts: rate(acc[s].sw, acc[s].st),
    receivePts: rate(acc[s].rw, acc[s].rt),
    keepGames: rate(acc[s].kw, acc[s].kt),
    breakGames: rate(acc[s].bw, acc[s].bt),
    players: [...acc[s].pl.entries()].map(([name, v]) => ({ name, servePts: rate(v.sw, v.st), receivePts: rate(v.rw, v.rt) })),
  });
  return {
    hasData: log.length > 0,
    A: side('A'),
    B: side('B'),
    series: log.map((p) => ({ n: p.n, a: p.totalA, b: p.totalB, diff: p.totalA - p.totalB })),
  };
}

/** そのゲームの最初のサーバー(ゲーム内1点目のサーバー) */
function gameServerOf(log: PointRecord[], game: number): Side {
  const first = log.find((p) => p.game === game && p.gp === 1);
  return first ? first.server : 'A';
}

/** ゲームごとのポイント履歴にまとめる */
export function byGame(log: PointRecord[]): { game: number; isFinal: boolean; points: PointRecord[] }[] {
  const out: { game: number; isFinal: boolean; points: PointRecord[] }[] = [];
  log.forEach((p) => {
    let g = out.find((x) => x.game === p.game);
    if (!g) out.push((g = { game: p.game, isFinal: p.isFinal, points: [] }));
    g.points.push(p);
  });
  return out;
}

/** 分析できる試合か(審判入力でポイント履歴がある) */
export const hasPoints = (m: Pick<Match, 'score_log'>): boolean => m.score_log.length > 0;
