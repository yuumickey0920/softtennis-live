// ソフトテニス試合進行エンジン(純粋関数のみ。React・ストレージ・時計に依存しない)
//
// ■ ルール
//  ・マッチ形式: 3ゲーム=2先取(1-1でファイナル) / 5ゲーム=3先取(2-2でファイナル) / 7ゲーム=4先取(3-3でファイナル) / 9ゲーム=5先取(4-4でファイナル)
//  ・通常ゲーム: 4ポイント先取。3-3(デュース)以降は2ポイント差がつくまで続行。表示は 0,1,2,3,G
//  ・ファイナルゲーム: 7ポイント先取(4ポイント先取に切替可)。(先取-1)-(先取-1)以降は2ポイント差
//  ・サーブ権: 試合前に「最初にサーブを打つ側」を決めれば、以降は自動。
//      通常ゲーム … ゲームごとに交代(奇数ゲーム=最初のサーバー側 / 偶数ゲーム=相手側)
//      ファイナル … そのゲームのサーバー側から開始し、2ポイントごとに交代 (floor(ゲーム内合計/2) % 2)
//  ・チェンジサイズ: 通常ゲーム=奇数ゲーム終了時(1,3,5,7…) / ファイナル=ゲーム内合計が 2,6,10,14…(合計%4===2)
//  ・サービスを打つ選手: ペア内の「最初のサーバー(1番手)」は試合前に選ぶ(Toss.order)。
//      通常ゲーム … サービスゲーム内で2ポイントごとにペア内交代(1-2点目=1番手, 3-4点目=2番手, …デュース以降も継続)。次のサービスゲームは再び1番手から。
//      ファイナル … 最初のサーバーペア = 直前ゲームでサービスを打ったペアの反対。2ポイントごとに
//        (前ゲームがAのサービス)B1→A1→B2→A2→B1… (前ゲームがBのサービス)A1→B1→A2→B2→A1…(1/2はペア内の確定順)
//  ・レシーバー: ゲームごとに受けるペアの選手を指定(Toss.receivers[ゲーム番号])。未指定は players[0](A1/B1)。
//      指定した選手がデュースサイド(ゲーム内の打つ前の合計ポイントが偶数)を受け、パートナーがアドバンテージサイドを受ける。
//  ・ロック: ペアの1番手はそのペアの最初のサーブ開始後は変更不可。レシーバーはそのゲームの1点目以降は変更不可(次ゲームで再指定可)。
//
// 状態は「得点した側の列(points)」からの再生(replay)で常に導出する。
// そのため Undo は末尾の1点を除いて再生するだけで、履歴・サーブ・ゲーム数がすべて整合する。

export type Side = 'A' | 'B';
/** 1ゲームマッチは練習試合専用(公式大会は3/5/7/9) */
export type GameFormat = 1 | 3 | 5 | 7 | 9;
/** サーブの方向(練習試合の記録用): cross=クロス / rcross=逆クロス */
export type ServeDir = 'cross' | 'rcross';
export type FinalPoints = 7 | 4;
export type FinishReason = 'normal' | 'def' | 'ret' | 'wo' | 'dq';

export interface EngineConfig {
  gameFormat: GameFormat;
  /** ファイナルゲームの先取ポイント(7 または 4) */
  finalPoints: FinalPoints;
  /** ノーアドバンテージ(通常ゲームの3-3で次の1ポイントが決着)。練習試合用 */
  noAd?: boolean;
  /** ファイナルゲームを行わない(最後の同点ゲームも通常ゲーム)。練習試合用 */
  noFinal?: boolean;
}

/** トス結果。この2点だけで全ゲームのS/Rが決まる。 */
export interface Toss {
  /** 最初にサーブ(S)を打つ側 */
  firstServer: Side;
  /** サイドを選択したペア */
  sidePair: Side;
  /** ペアごとの最初のサーバー(0=選手1 / 1=選手2)。未指定は0 */
  order?: Partial<Record<Side, PIdx>>;
  /** ゲーム番号ごとのレシーバー指定(そのゲームで受ける選手の最初の人=デュースサイド)。未指定は0(A1/B1) */
  receivers?: Record<string, Partial<Record<Side, PIdx>>>;
}
export type PIdx = 0 | 1;

export interface PairNames {
  /** ペア表示名(例: 山田・鈴木) */
  pair: string;
  /** 選手名(サーバー選手の表示に使用。最大2名) */
  players: string[];
}
export type Names = Record<Side, PairNames>;

/** 1点分の入力(得点側と任意の時刻) */
export interface Scored {
  side: Side;
  /** サーブ方向(任意・練習試合) */
  dir?: ServeDir;
  /** ISO 時刻(任意) */
  t?: string;
}

/** ポイント履歴 1件 */
export interface PointRecord {
  /** 通算ポイント番号 P1, P2, … */
  n: number;
  /** ゲーム番号 */
  game: number;
  /** ゲーム内ポイント番号(1〜) */
  gp: number;
  /** 得点した側 */
  scorer: Side;
  isFinal: boolean;
  server: Side;
  receiver: Side;
  serverName: string;
  receiverName: string;
  /** 実際のサーバー/レシーバー選手のID(A1/A2/B1/B2) */
  serverId: string;
  receiverId: string;
  /** サーバーが選んだサーブ方向(未選択は無し) */
  dir?: ServeDir;
  /** 打つ前の合計ポイントが偶数ならデュースサイド('D')、奇数ならアドバンテージサイド('A') */
  court: 'D' | 'A';
  /** この1点を取った直後のゲームスコア表示(0,1,2,3,G / DEUCE / AD / ファイナルは数字) */
  scoreA: string;
  scoreB: string;
  /** この1点後のゲーム内ポイント(生の値) */
  ptsA: number;
  ptsB: number;
  /** この1点後のゲームカウント */
  gamesA: number;
  gamesB: number;
  /** この1点後の試合累計ポイント */
  totalA: number;
  totalB: number;
  gameWon: Side | null;
  matchWon: Side | null;
  /** この1点でチェンジサイズが発生する */
  changeSides: boolean;
  t?: string;
}

export interface GameResult {
  no: number;
  a: number;
  b: number;
  final: boolean;
  /** そのゲームの(開始時の)サーバー側。トス不明なら null */
  server: Side | null;
  winner: Side;
}

export interface CurrentGame {
  no: number;
  isFinal: boolean;
  ptsA: number;
  ptsB: number;
  labelA: string;
  labelB: string;
  server: Side;
  receiver: Side;
  serverName: string;
  receiverName: string;
  serverId: string;
  receiverId: string;
  /** 次の1点を打つサイド(デュース/アド) */
  court: 'D' | 'A';
  /** 各ペアが「デュースサイドを受ける選手」(0/1)。このゲームでの有効値 */
  recvFirst: Record<Side, PIdx>;
  /** このゲームでレシーバーが明示指定されているか */
  recvExplicit: Record<Side, boolean>;
  /** このゲームの先取ポイント(通常4 / ファイナルは設定値) */
  target: number;
}

export interface ChangeNotice {
  kind: 'game' | 'final';
  text: string;
}

export interface MatchState {
  cfg: EngineConfig;
  toss: Toss;
  names: Names;
  points: Scored[];
  history: PointRecord[];
  games: GameResult[];
  gamesA: number;
  gamesB: number;
  current: CurrentGame;
  totalA: number;
  totalB: number;
  pointNo: number;
  finished: boolean;
  winner: Side | null;
  notice: ChangeNotice | null;
  /** これまでのチェンジサイズ回数 */
  swaps: number;
  /** サイド選択ペアが現在「選んだサイド側」にいるか(false なら反対側) */
  onChosenSide: Record<Side, boolean>;
  /** ペアの1番手(確定順)。lockedがtrueなら変更不可 */
  serveOrder: Record<Side, PIdx>;
  orderLocked: Record<Side, boolean>;
  /** 現ゲームのレシーバー指定がロック済み(1点目以降) */
  receiverLocked: boolean;
}

// ───────────────────────── 基本ヘルパー ─────────────────────────

export const other = (s: Side): Side => (s === 'A' ? 'B' : 'A');

/** 勝利に必要なゲーム数(5→3, 7→4, 9→5) */
export const gamesToWin = (f: GameFormat): number => (f + 1) / 2;

/** ファイナルに入る時の双方のゲーム数(5→2, 7→3, 9→4) */
export const finalEntryGames = (f: GameFormat): number => gamesToWin(f) - 1;

/** 試合で最大何ゲームあるか(5→5, 7→7, 9→9) */
export const maxGames = (f: GameFormat): number => f;

export const isFinalGame = (cfg: EngineConfig, gamesA: number, gamesB: number): boolean => {
  if (cfg.noFinal) return false;
  const k = finalEntryGames(cfg.gameFormat);
  return gamesA === k && gamesB === k;
};

/** ゲーム番号(1〜)の開始サーバー。奇数=最初のサーバー、偶数=相手。 */
export const gameServer = (firstServer: Side, gameNo: number): Side => (gameNo % 2 === 1 ? firstServer : other(firstServer));

/** ゲーム内でこれまでに打たれた合計ポイント(gp)の時点でのサーバー */
export const serverAt = (firstServer: Side, gameNo: number, isFinal: boolean, gp: number): Side => {
  const base = gameServer(firstServer, gameNo);
  return isFinal && Math.floor(gp / 2) % 2 === 1 ? other(base) : base;
};

/** ゲームの勝者(決着していなければ null) */
export function gameWinner(a: number, b: number, target: number, noAd = false): Side | null {
  if (noAd) {
    // ノーアドバンテージ: 先に target 点を取った側の勝ち(3-3の次の1点で決着)
    if (a >= target) return 'A';
    if (b >= target) return 'B';
    return null;
  }
  if (a >= target && a - b >= 2) return 'A';
  if (b >= target && b - a >= 2) return 'B';
  return null;
}

/** ゲーム内スコアの表示(通常: 0,1,2,3,G / DEUCE / AD。ファイナル: 数字) */
export function gameLabels(a: number, b: number, isFinal: boolean, winner: Side | null, noAd = false): { a: string; b: string } {
  if (isFinal) return { a: String(a), b: String(b) };
  if (noAd && !winner && a >= 3 && b >= 3) return { a: '3', b: '3' };
  if (winner) {
    return winner === 'A' ? { a: 'G', b: String(Math.min(b, 3)) } : { a: String(Math.min(a, 3)), b: 'G' };
  }
  if (a >= 3 && b >= 3) {
    if (a === b) return { a: 'DEUCE', b: 'DEUCE' };
    return a > b ? { a: 'AD', b: '-' } : { a: '-', b: 'AD' };
  }
  return { a: String(a), b: String(b) };
}

function serverPlayer(names: Names, side: Side, idx: number): string {
  const p = names[side].players;
  return p[idx] || names[side].pair || `ペア${side}`;
}
/** シングルス(選手1名)かどうか。選手名未登録はダブルス扱い */
const isSingles = (names: Names, side: Side): boolean => names[side].players.filter(Boolean).length === 1;
const pid = (side: Side, idx: number) => `${side}${idx + 1}`;

/** ゲーム内の打つ前の合計ポイント gp(0始まり)での サーバー側・サーバー選手index */
export function serveAt(
  firstServer: Side,
  gameNo: number,
  isFinal: boolean,
  gp: number,
  order: Partial<Record<Side, PIdx>> | undefined,
  singles: Record<Side, boolean> = { A: false, B: false },
): { side: Side; idx: PIdx } {
  const k = Math.floor(gp / 2);
  const base = gameServer(firstServer, gameNo);
  let side: Side;
  let turn: number; // そのペアの何番目の2点ブロックか(0始まり)
  if (isFinal) {
    side = k % 2 === 0 ? base : other(base);
    turn = Math.floor(k / 2);
  } else {
    side = base;
    turn = k;
  }
  const first = order?.[side] ?? 0;
  const idx = (singles[side] ? 0 : (first + turn) % 2) as PIdx;
  return { side, idx };
}

/** 受ける選手index。firstRecv=デュースサイドを受ける選手 */
export function receiveIdx(firstRecv: PIdx, gp: number, single = false): PIdx {
  if (single) return 0;
  return (gp % 2 === 0 ? firstRecv : 1 - firstRecv) as PIdx;
}

const recvChoice = (toss: Toss, gameNo: number, side: Side): { v: PIdx; explicit: boolean } => {
  const r = toss.receivers?.[String(gameNo)]?.[side];
  return r === 0 || r === 1 ? { v: r, explicit: true } : { v: 0, explicit: false };
};

// ── ロック付きの設定変更(UI・ロジック共通。変更不可なら null) ──
/** ペアの最初のサーバー変更が可能か(そのペアがサーブを1点でも打ったら不可) */
export const canSetOrder = (st: MatchState, side: Side): boolean => !st.orderLocked[side] && !st.finished;
export function setServeOrder(st: MatchState, side: Side, first: PIdx): Toss | null {
  if (!canSetOrder(st, side)) return null;
  return { ...st.toss, order: { ...st.toss.order, [side]: first } };
}
/** 現ゲームのレシーバー指定が可能か(ゲームの1点目を打つ前のみ) */
export const canSetReceiver = (st: MatchState): boolean => !st.receiverLocked && !st.finished;
export function setReceiver(st: MatchState, side: Side, first: PIdx): Toss | null {
  if (!canSetReceiver(st)) return null;
  const k = String(st.current.no);
  return { ...st.toss, receivers: { ...st.toss.receivers, [k]: { ...st.toss.receivers?.[k], [side]: first } } };
}
export const EMPTY_NAMES: Names = { A: { pair: '', players: [] }, B: { pair: '', players: [] } };

// ───────────────────────── 再生(状態の導出) ─────────────────────────

export function replay(cfg: EngineConfig, toss: Toss, names: Names, points: Scored[]): MatchState {
  const w = gamesToWin(cfg.gameFormat);
  let gamesA = 0;
  let gamesB = 0;
  let gameNo = 1;
  let pa = 0;
  let pb = 0;
  let totalA = 0;
  let totalB = 0;
  let finished = false;
  let winner: Side | null = null;
  let swaps = 0;
  const singles: Record<Side, boolean> = { A: isSingles(names, 'A'), B: isSingles(names, 'B') };
  const served: Record<Side, boolean> = { A: false, B: false };
  const games: GameResult[] = [];
  const history: PointRecord[] = [];
  const used: Scored[] = [];

  for (const pt of points) {
    if (finished) break; // 決着後の入力は無視
    const isFinal = isFinalGame(cfg, gamesA, gamesB);
    const gp = pa + pb;
    const sv = serveAt(toss.firstServer, gameNo, isFinal, gp, toss.order, singles);
    const server = sv.side;
    const idx = sv.idx;
    served[server] = true;
    const rcvSide = other(server);
    const ridx = receiveIdx(recvChoice(toss, gameNo, rcvSide).v, gp, singles[rcvSide]);

    if (pt.side === 'A') {
      pa += 1;
      totalA += 1;
    } else {
      pb += 1;
      totalB += 1;
    }
    const target = isFinal ? cfg.finalPoints : 4;
    const noAd = !!cfg.noAd && !isFinal;
    const gw = gameWinner(pa, pb, target, noAd);
    const labels = gameLabels(pa, pb, isFinal, gw, noAd);
    let matchWon: Side | null = null;
    let change = false;
    const recGameNo = gameNo;
    const recPa = pa;
    const recPb = pb;

    if (gw) {
      games.push({ no: gameNo, a: pa, b: pb, final: isFinal, server: gameServer(toss.firstServer, gameNo), winner: gw });
      if (gw === 'A') gamesA += 1;
      else gamesB += 1;
      if (gamesA === w || gamesB === w) {
        finished = true;
        winner = gamesA === w ? 'A' : 'B';
        matchWon = winner;
      } else {
        // 通常ゲーム終了: 奇数ゲーム終了時(累計ゲーム数が奇数)にチェンジサイズ
        if ((gamesA + gamesB) % 2 === 1) change = true;
        gameNo += 1;
        pa = 0;
        pb = 0;
      }
    } else if (isFinal && (pa + pb) % 4 === 2) {
      change = true; // ファイナル: 合計ポイント 2,6,10,14…
    }
    if (change) swaps += 1;

    const rec: PointRecord = {
      n: history.length + 1,
      game: recGameNo,
      gp: recPa + recPb,
      scorer: pt.side,
      isFinal,
      server,
      receiver: other(server),
      serverName: serverPlayer(names, server, idx),
      receiverName: serverPlayer(names, other(server), ridx),
      serverId: pid(server, idx),
      receiverId: pid(other(server), ridx),
      court: gp % 2 === 0 ? 'D' : 'A',
      ...(pt.dir ? { dir: pt.dir } : {}),
      scoreA: labels.a,
      scoreB: labels.b,
      ptsA: recPa,
      ptsB: recPb,
      gamesA,
      gamesB,
      totalA,
      totalB,
      gameWon: gw,
      matchWon,
      changeSides: change,
    };
    if (pt.t) rec.t = pt.t;
    history.push(rec);
    used.push(pt);
  }

  // 現在のゲーム状態
  const curFinal = finished ? (games[games.length - 1]?.final ?? false) : isFinalGame(cfg, gamesA, gamesB);
  const curNo = finished ? games.length : gameNo;
  const gp = pa + pb;
  const csv = serveAt(toss.firstServer, curNo, curFinal, gp, toss.order, singles);
  const curServer = csv.side;
  const curIdx = csv.idx;
  const curRcv = other(curServer);
  const rcA = recvChoice(toss, curNo, 'A');
  const rcB = recvChoice(toss, curNo, 'B');
  const curRidx = receiveIdx(curRcv === 'A' ? rcA.v : rcB.v, gp, singles[curRcv]);
  const target = curFinal ? cfg.finalPoints : 4;
  const curWinner = finished ? winner : null;
  const curNoAd = !!cfg.noAd && !curFinal;
  const lab = gameLabels(pa, pb, curFinal, finished ? gameWinner(pa, pb, target, curNoAd) : null, curNoAd);
  void curWinner;

  let notice: ChangeNotice | null = null;
  if (!finished) {
    if (curFinal && gp > 0 && gp % 4 === 2) {
      notice = { kind: 'final', text: `ファイナルゲーム 合計${gp}ポイント — チェンジサイズ` };
    } else if (!curFinal && gp === 0 && gamesA + gamesB > 0 && (gamesA + gamesB) % 2 === 1) {
      notice = { kind: 'game', text: `第${gamesA + gamesB}ゲーム終了 — チェンジサイズ` };
    }
  }

  return {
    cfg,
    toss,
    names,
    points: used,
    history,
    games,
    gamesA,
    gamesB,
    current: {
      no: curNo,
      isFinal: curFinal,
      ptsA: pa,
      ptsB: pb,
      labelA: lab.a,
      labelB: lab.b,
      server: curServer,
      receiver: other(curServer),
      serverName: serverPlayer(names, curServer, curIdx),
      receiverName: serverPlayer(names, curRcv, curRidx),
      serverId: pid(curServer, curIdx),
      receiverId: pid(curRcv, curRidx),
      court: gp % 2 === 0 ? 'D' : 'A',
      recvFirst: { A: rcA.v, B: rcB.v },
      recvExplicit: { A: rcA.explicit, B: rcB.explicit },
      target,
    },
    totalA,
    totalB,
    pointNo: history.length,
    finished,
    winner,
    notice,
    swaps,
    onChosenSide: {
      A: toss.sidePair === 'A' ? swaps % 2 === 0 : swaps % 2 === 1,
      B: toss.sidePair === 'B' ? swaps % 2 === 0 : swaps % 2 === 1,
    },
    serveOrder: { A: toss.order?.A ?? 0, B: toss.order?.B ?? 0 },
    orderLocked: { A: served.A, B: served.B },
    receiverLocked: gp > 0 || finished,
  };
}

export function initialState(cfg: EngineConfig, toss: Toss, names: Names = EMPTY_NAMES): MatchState {
  return replay(cfg, toss, names, []);
}

/** 1ポイント加算(決着済みなら変更なし) */
export function addPoint(state: MatchState, side: Side, t?: string, dir?: ServeDir): MatchState {
  if (state.finished) return state;
  return replay(state.cfg, state.toss, state.names, [...state.points, { side, t, ...(dir ? { dir } : {}) }]);
}

/** 直前の1ポイントを戻す */
export function undo(state: MatchState): MatchState {
  if (state.points.length === 0) return state;
  return replay(state.cfg, state.toss, state.names, state.points.slice(0, -1));
}

/** 名前やトス変更後に、同じ得点列で再計算する */
export function rebuild(state: MatchState, patch: { toss?: Toss; names?: Names; cfg?: EngineConfig }): MatchState {
  return replay(patch.cfg ?? state.cfg, patch.toss ?? state.toss, patch.names ?? state.names, state.points);
}

/** 得点列だけから状態を作る(保存済み履歴の復元用) */
export function fromScoreLog(cfg: EngineConfig, toss: Toss, names: Names, log: Pick<PointRecord, 'scorer' | 't' | 'dir'>[]): MatchState {
  return replay(cfg, toss, names, log.map((r) => ({ side: r.scorer, t: r.t, ...(r.dir ? { dir: r.dir } : {}) })));
}

// ───────────────────────── 結果入力(本部・選手送信)の検証 ─────────────────────────

/** 1ゲームのスコアとして成立するか(target: 通常4 / ファイナル=finalPoints) */
export function validGameScore(a: number, b: number, target: number, noAd = false): boolean {
  if (!Number.isInteger(a) || !Number.isInteger(b) || a < 0 || b < 0) return false;
  const hi = Math.max(a, b);
  const lo = Math.min(a, b);
  if (noAd) return hi === target && lo <= target - 1;
  if (hi < target) return false;
  if (hi === target) return lo <= target - 2;
  return hi - lo === 2;
}

export interface ResultInput {
  reason: FinishReason;
  gamesA: number;
  gamesB: number;
  /** ゲーム内訳(任意)。通常終了では入力した場合のみ検証する */
  games: { a: number; b: number }[];
  winner: Side | null;
}

export type ResultCheck =
  | { ok: true; winner: Side; games: GameResult[]; gamesA: number; gamesB: number }
  | { ok: false; error: string };

export const REASON_LABEL: Record<FinishReason, string> = {
  normal: '通常終了',
  def: 'R(棄権)',
  ret: 'R(途中棄権)',
  wo: 'R(不戦・棄権)',
  dq: '失格(DQ)',
};

export function checkResult(cfg: EngineConfig, input: ResultInput, firstServer: Side | null = null): ResultCheck {
  const w = gamesToWin(cfg.gameFormat);
  const { reason } = input;
  const ga = input.gamesA;
  const gb = input.gamesB;
  if (!Number.isInteger(ga) || !Number.isInteger(gb) || ga < 0 || gb < 0) return { ok: false, error: 'ゲームカウントは0以上の整数で入力してください' };
  if (ga > w || gb > w) return { ok: false, error: `この形式(${cfg.gameFormat}ゲーム)では ${w} ゲームを超えるカウントは入力できません` };

  const breakdown = input.games.filter((g) => !(Number.isNaN(g.a) && Number.isNaN(g.b)));

  const toGames = (list: { a: number; b: number }[]): GameResult[] =>
    list.map((g, i) => ({
      no: i + 1,
      a: g.a,
      b: g.b,
      final: i === 2 * (w - 1),
      server: firstServer ? gameServer(firstServer, i + 1) : null,
      winner: g.a > g.b ? 'A' : 'B',
    }));

  if (reason === 'normal') {
    const aWins = ga === w && gb < w;
    const bWins = gb === w && ga < w;
    if (!aWins && !bWins) return { ok: false, error: `通常終了は、どちらかが ${w} ゲームを取り、もう一方が ${w - 1} ゲーム以下である必要があります` };
    const winner: Side = aWins ? 'A' : 'B';
    if (input.winner && input.winner !== winner) return { ok: false, error: '勝者がゲームカウントと一致しません' };
    if (breakdown.length === 0) return { ok: true, winner, games: [], gamesA: ga, gamesB: gb };
    if (breakdown.length !== ga + gb) return { ok: false, error: `ゲーム内訳の件数(${breakdown.length})がゲームカウントの合計(${ga + gb})と一致しません` };
    let ta = 0;
    let tb = 0;
    for (let i = 0; i < breakdown.length; i++) {
      const g = breakdown[i];
      const isFinal = !cfg.noFinal && i === 2 * (w - 1);
      const target = isFinal ? cfg.finalPoints : 4;
      if (!validGameScore(g.a, g.b, target, !!cfg.noAd && !isFinal)) {
        return { ok: false, error: `第${i + 1}ゲームのスコア ${g.a}-${g.b} は${isFinal ? `ファイナル(${cfg.finalPoints}ポイント先取)` : '通常ゲーム(4ポイント先取・3-3以降2ポイント差)'}として成立しません` };
      }
      if (ta === w || tb === w) return { ok: false, error: '勝敗が決まった後にゲームが続いています' };
      if (g.a > g.b) ta++;
      else tb++;
    }
    if (ta !== ga || tb !== gb) return { ok: false, error: `ゲーム内訳の勝敗(${ta}-${tb})がゲームカウント(${ga}-${gb})と一致しません` };
    return { ok: true, winner, games: toGames(breakdown), gamesA: ga, gamesB: gb };
  }

  // 通常終了以外: 勝者は必須
  if (!input.winner) return { ok: false, error: '勝者を選択してください' };
  if (reason === 'ret') {
    if (ga >= w || gb >= w) return { ok: false, error: '途中棄権は、双方のゲームカウントが勝利ゲーム数に達していない状態で入力してください(達している場合は通常終了)' };
  }
  const games = breakdown.length > 0 && breakdown.every((g) => Number.isInteger(g.a) && Number.isInteger(g.b) && g.a >= 0 && g.b >= 0 && g.a !== g.b) ? toGames(breakdown) : [];
  return { ok: true, winner: input.winner, games, gamesA: ga, gamesB: gb };
}

/** 棄権系(画面表記はすべて「R」) */
export const isRetire = (r: FinishReason): boolean => r === 'def' || r === 'ret' || r === 'wo';

/** 一覧用の結果テキスト(例: 4-2 / R / 2-1 R)。棄権はすべて「R」に統一 */
export function resultText(reason: FinishReason, gamesA: number, gamesB: number): string {
  if (isRetire(reason)) return gamesA + gamesB > 0 ? `${gamesA}-${gamesB} R` : 'R';
  if (reason === 'dq') return gamesA + gamesB > 0 ? `${gamesA}-${gamesB} DQ` : 'DQ';
  return `${gamesA}-${gamesB}`;
}
