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
  players: { id: string; name: string; servePts: Rate; receivePts: Rate; receiveDeuce: Rate; receiveAd: Rate }[];
  /** サイド別(デュース/アド)のペア成績 */
  /** サーブ方向別(練習試合で記録した場合のみ): サーバー側のポイント獲得 */
  serveDir: { cross: Rate; rcross: Rate };
  courts: { D: { serve: Rate; receive: Rate }; A: { serve: Rate; receive: Rate } };
}

export interface GameStat {
  game: number;
  isFinal: boolean;
  /** そのゲームのサービス開始ペア */
  server: Side;
  A: { serve: Rate; receive: Rate };
  B: { serve: Rate; receive: Rate };
}

export interface Analytics {
  hasData: boolean;
  A: SideStats;
  B: SideStats;
  /** P1.. ごとの累計ポイント */
  series: { n: number; a: number; b: number; diff: number }[];
  /** ゲームごとのサーブ/レシーブ成績(記録された実際のサーバー・レシーバーから集計) */
  perGame: GameStat[];
}

/**
 * ポイント履歴(score_log)から集計する。サーバー/レシーバーは記録された実際の選手(serverId/receiverId)を使う。
 * 旧形式の履歴(serverId なし)だけは従来の推定(サーバー名・レシーバーは奇数/偶数ポイント仮定)で補う。
 * Undo・得点修正後は score_log 自体が再生成されるため、ここは常に最新の確定状態から再集計される。
 */
export function analyze(log: PointRecord[], players?: Record<Side, string[]>): Analytics {
  const legacyRecv = new Map<string, number>();
  const turn: Record<Side, number> = { A: 0, B: 0 };
  const legacy = log.some((p) => !p.serverId);
  if (legacy) {
    log.forEach((p) => {
      const rcv = other(p.server);
      const k = `${p.game}:${rcv}`;
      if (!legacyRecv.has(k)) legacyRecv.set(k, turn[rcv]++);
    });
  }
  const idxOfName = (side: Side, name: string): number => Math.max(0, (players?.[side] ?? []).indexOf(name));
  const srvId = (p: PointRecord): string => p.serverId ?? `${p.server}${idxOfName(p.server, p.serverName) + 1}`;
  const rcvId = (p: PointRecord): string => {
    if (p.receiverId) return p.receiverId;
    const rcv = other(p.server);
    const names = players?.[rcv] ?? [];
    if (names.length < 2) return `${rcv}1`;
    return `${rcv}${((p.gp - 1 + (legacyRecv.get(`${p.game}:${rcv}`) ?? 0)) % 2) + 1}`;
  };
  const nameOfId = (id: string): string => {
    const s = id[0] as Side;
    const i = Number(id.slice(1)) - 1;
    return players?.[s]?.[i] || id;
  };
  type PAcc = { sw: number; st: number; rw: number; rt: number; dw: number; dt: number; aw: number; at: number };
  const init = () => ({
    sw: 0, st: 0, rw: 0, rt: 0, kw: 0, kt: 0, bw: 0, bt: 0,
    dir: { cross: { w: 0, t: 0 }, rcross: { w: 0, t: 0 } },
    c: { D: { sw: 0, st: 0, rw: 0, rt: 0 }, A: { sw: 0, st: 0, rw: 0, rt: 0 } },
    pl: new Map<string, PAcc>(),
  });
  const acc: Record<Side, ReturnType<typeof init>> = { A: init(), B: init() };
  const pl = (s: Side, id: string): PAcc => {
    if (!acc[s].pl.has(id)) acc[s].pl.set(id, { sw: 0, st: 0, rw: 0, rt: 0, dw: 0, dt: 0, aw: 0, at: 0 });
    return acc[s].pl.get(id)!;
  };
  const gm = new Map<number, { isFinal: boolean; server: Side; A: { sw: number; st: number; rw: number; rt: number }; B: { sw: number; st: number; rw: number; rt: number } }>();
  log.forEach((p) => {
    const srv = p.server;
    const rcv = other(srv);
    const srvWon = p.scorer === srv;
    const court: 'D' | 'A' = p.court ?? (p.gp % 2 === 1 ? 'D' : 'A'); // gp は打った後の本数(1点目=デュース)
    acc[srv].st++;
    acc[rcv].rt++;
    acc[srv].c[court].st++;
    acc[rcv].c[court].rt++;
    if (srvWon) {
      acc[srv].sw++;
      acc[srv].c[court].sw++;
    } else {
      acc[rcv].rw++;
      acc[rcv].c[court].rw++;
    }
    if (p.dir) {
      acc[srv].dir[p.dir].t++;
      if (srvWon) acc[srv].dir[p.dir].w++;
    }
    const ps = pl(srv, srvId(p));
    ps.st++;
    if (srvWon) ps.sw++;
    const pr = pl(rcv, rcvId(p));
    pr.rt++;
    if (!srvWon) pr.rw++;
    if (court === 'D') {
      pr.dt++;
      if (!srvWon) pr.dw++;
    } else {
      pr.at++;
      if (!srvWon) pr.aw++;
    }
    let g = gm.get(p.game);
    if (!g) gm.set(p.game, (g = { isFinal: p.isFinal, server: srv, A: { sw: 0, st: 0, rw: 0, rt: 0 }, B: { sw: 0, st: 0, rw: 0, rt: 0 } }));
    g[srv].st++;
    g[rcv].rt++;
    if (srvWon) g[srv].sw++;
    else g[rcv].rw++;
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
    players: [...acc[s].pl.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([id, v]) => ({ id, name: nameOfId(id), servePts: rate(v.sw, v.st), receivePts: rate(v.rw, v.rt), receiveDeuce: rate(v.dw, v.dt), receiveAd: rate(v.aw, v.at) })),
    serveDir: { cross: rate(acc[s].dir.cross.w, acc[s].dir.cross.t), rcross: rate(acc[s].dir.rcross.w, acc[s].dir.rcross.t) },
    courts: {
      D: { serve: rate(acc[s].c.D.sw, acc[s].c.D.st), receive: rate(acc[s].c.D.rw, acc[s].c.D.rt) },
      A: { serve: rate(acc[s].c.A.sw, acc[s].c.A.st), receive: rate(acc[s].c.A.rw, acc[s].c.A.rt) },
    },
  });
  return {
    hasData: log.length > 0,
    A: side('A'),
    B: side('B'),
    series: log.map((p) => ({ n: p.n, a: p.totalA, b: p.totalB, diff: p.totalA - p.totalB })),
    perGame: [...gm.entries()].map(([game, g]) => ({
      game,
      isFinal: g.isFinal,
      server: g.server,
      A: { serve: rate(g.A.sw, g.A.st), receive: rate(g.A.rw, g.A.rt) },
      B: { serve: rate(g.B.sw, g.B.st), receive: rate(g.B.rw, g.B.rt) },
    })),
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
