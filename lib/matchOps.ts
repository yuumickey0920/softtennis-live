// 試合データ(Match)とエンジン(tennisEngine)を結ぶ補助関数。保存形式への変換・ブラケット進出・表示用データ。
import { fromScoreLog, initialState, resultText, type EngineConfig, type MatchState, type Names, type PairNames, type ResultCheck, type Side, type Toss } from './tennisEngine';
import type { Entry, Match, MatchPatch, ServeCfg } from './types';

export type EntryMap = Map<string, Entry>;

export const toEntryMap = (entries: Entry[]): EntryMap => new Map(entries.map((e) => [e.id, e]));

const pad = (n: number) => String(n).padStart(2, '0');
/** HH:MM(端末のローカル時刻) */
export const hhmm = (d: Date = new Date()): string => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

export function pairOf(e: Entry | undefined | null): PairNames {
  if (!e) return { pair: '', players: [] };
  return { pair: e.name, players: (e.players ?? []).filter(Boolean) };
}

export function namesOf(m: Pick<Match, 'entry_a' | 'entry_b'> & Partial<Pick<Match, 'pair_a' | 'pair_b'>>, map: EntryMap): Names {
  return {
    A: m.pair_a ? { pair: m.pair_a.pair, players: m.pair_a.players } : pairOf(m.entry_a ? map.get(m.entry_a) : null),
    B: m.pair_b ? { pair: m.pair_b.pair, players: m.pair_b.players } : pairOf(m.entry_b ? map.get(m.entry_b) : null),
  };
}

/** 表示名(未定は「未定」/ BYE 枠は「BYE」) */
export function nameOfSide(m: Match, side: Side, map: EntryMap): string {
  const pair = side === 'A' ? m.pair_a : m.pair_b;
  if (pair) return pair.pair;
  const id = side === 'A' ? m.entry_a : m.entry_b;
  const e = id ? map.get(id) : undefined;
  if (e) return e.name;
  return m.bye ? 'BYE' : '未定';
}
export function affOfSide(m: Match, side: Side, map: EntryMap): string {
  const pair = side === 'A' ? m.pair_a : m.pair_b;
  if (pair?.affiliation) return pair.affiliation;
  const id = side === 'A' ? m.entry_a : m.entry_b;
  return (id && map.get(id)?.affiliation) || '';
}

export const cfgOf = (m: Pick<Match, 'game_format' | 'final_points'> & Partial<Pick<Match, 'serve_cfg'>>): EngineConfig => {
  const r = m.serve_cfg?.rules;
  return {
    gameFormat: m.game_format,
    finalPoints: m.final_points === 4 ? 4 : 7,
    ...(r?.no_ad ? { noAd: true } : {}),
    ...(r?.no_final ? { noFinal: true } : {}),
  };
};

export const tossOf = (m: Pick<Match, 'first_server' | 'side_pair'> & Partial<Pick<Match, 'serve_cfg'>>): Toss | null =>
  m.first_server && m.side_pair
    ? { firstServer: m.first_server, sidePair: m.side_pair, ...(m.serve_cfg?.order ? { order: m.serve_cfg.order } : {}), ...(m.serve_cfg?.receivers ? { receivers: m.serve_cfg.receivers } : {}) }
    : null;

/** トス(サーブ順・レシーバー指定を含む)を保存用の serve_cfg に変換 */
export const serveCfgOf = (t: Toss, rules?: ServeCfg['rules']): Match['serve_cfg'] =>
  t.order || t.receivers || rules ? { order: t.order ?? {}, receivers: t.receivers ?? {}, ...(rules ? { rules } : {}) } : null;
/** 試合に保存済みのルール(ノーアド等)を保ったまま、トス・サーブ順の変更を serve_cfg にする */
export const serveCfgFor = (m: Pick<Match, 'serve_cfg'>, t: Toss): Match['serve_cfg'] => serveCfgOf(t, m.serve_cfg?.rules);

/** 保存済みの得点履歴から現在の状態を復元(トス未設定なら null) */
export function stateOf(m: Match, map: EntryMap): MatchState | null {
  const toss = tossOf(m);
  if (!toss) return null;
  const names = namesOf(m, map);
  return m.score_log.length ? fromScoreLog(cfgOf(m), toss, names, m.score_log) : initialState(cfgOf(m), toss, names);
}

/** 審判入力で状態が変わったときに保存する内容 */
export function scorePatch(m: Match, st: MatchState, now: Date): MatchPatch {
  const patch: MatchPatch = {
    score_log: st.history,
    games: st.games,
    games_a: st.gamesA,
    games_b: st.gamesB,
    points_a: st.current.ptsA,
    points_b: st.current.ptsB,
    serve_cfg: serveCfgFor(m, st.toss),
    status: st.finished ? 'review' : st.pointNo > 0 ? 'live' : 'wait',
    finish_reason: 'normal',
    input_mode: 'umpire',
    winner_entry_id: st.finished ? (st.winner === 'A' ? m.entry_a : m.entry_b) : null,
  };
  // 開始時刻: 最初のポイントで自動記録(記録済みなら維持)
  if (st.pointNo > 0 && !m.start_time) {
    patch.start_time = hhmm(now);
    patch.started_at = now.toISOString();
  }
  // 終了時刻: 試合が決着した瞬間に自動記録 / 決着を取り消したら消す
  if (st.finished && m.status !== 'review') {
    patch.end_time = hhmm(now);
    patch.ended_at = now.toISOString();
  }
  if (!st.finished && m.status === 'review') {
    patch.end_time = '';
    patch.ended_at = null;
  }
  return patch;
}

export interface ResultOpts {
  mode: 'hq' | 'self';
  reason: Match['finish_reason'];
  start_time?: string;
  end_time?: string;
  /** 棄権(R)の理由メモ */
  note?: string;
}

/** 本部入力・選手送信の承認で結果を確定する内容 */
export function resultPatch(m: Match, check: Extract<ResultCheck, { ok: true }>, opts: ResultOpts, map: EntryMap, now: Date): MatchPatch {
  const winnerId = check.winner === 'A' ? m.entry_a : m.entry_b;
  const w = winnerId ? map.get(winnerId) : undefined;
  return {
    status: 'done',
    input_mode: opts.mode,
    finish_reason: opts.reason,
    games_a: check.gamesA,
    games_b: check.gamesB,
    points_a: 0,
    points_b: 0,
    games: check.games,
    score_log: [],
    winner_entry_id: winnerId,
    winner_no: m.winner_no || (w?.seed != null ? String(w.seed) : ''),
    start_time: opts.start_time ?? m.start_time,
    end_time: opts.end_time || m.end_time || hhmm(now),
    ended_at: now.toISOString(),
    started_at: m.started_at,
    finish_note: opts.reason === 'normal' ? '' : (opts.note ?? '').trim(),
  };
}

/** 審判入力で決着した試合の「結果確定」 */
export function finalizePatch(m: Match, map: EntryMap, now: Date): MatchPatch {
  const w = m.winner_entry_id ? map.get(m.winner_entry_id) : undefined;
  return {
    status: 'done',
    winner_no: m.winner_no || (w?.seed != null ? String(w.seed) : ''),
    end_time: m.end_time || hhmm(now),
    ended_at: m.ended_at ?? now.toISOString(),
  };
}

/** 結果・得点をまっさらに戻す内容(トスや審判などの設定は残す) */
export function clearResultPatch(): MatchPatch {
  return {
    status: 'wait',
    games_a: 0,
    games_b: 0,
    points_a: 0,
    points_b: 0,
    games: [],
    score_log: [],
    winner_entry_id: null,
    finish_reason: 'normal',
    winner_no: '',
    sign_confirmed: false,
    start_time: '',
    end_time: '',
    started_at: null,
    ended_at: null,
    finish_note: '',
  };
}

// ───────── ブラケット進出 ─────────

export const drawKey = (m: Pick<Match, 'category' | 'kind' | 'draw'>): string => `${m.category}|${m.kind}|${m.draw}`;

type Field = 'entry_a' | 'entry_b';
const fieldOf = (s: Side | null): Field | null => (s === 'A' ? 'entry_a' : s === 'B' ? 'entry_b' : null);

/** 勝者の進出先。明示リンク(next_id)があればそれ、なければ同じドローの次ラウンド */
export function nextOf(m: Match, all: Match[]): { match: Match; field: Field } | null {
  if (m.parent_id || m.kind === 'league') return null;
  if (m.next_id) {
    const n = all.find((x) => x.id === m.next_id);
    const f = fieldOf(m.next_slot);
    return n && f ? { match: n, field: f } : null;
  }
  const key = drawKey(m);
  const next = all.find((x) => !x.parent_id && drawKey(x) === key && x.round_no === m.round_no + 1 && x.slot === Math.floor(m.slot / 2));
  if (!next) return null;
  return { match: next, field: m.slot % 2 === 0 ? 'entry_a' : 'entry_b' };
}

/** 敗者の進出先(コンソレーション・交流戦) */
export function loserNextOf(m: Match, all: Match[]): { match: Match; field: Field } | null {
  if (!m.loser_next_id) return null;
  const n = all.find((x) => x.id === m.loser_next_id);
  const f = fieldOf(m.loser_next_slot);
  return n && f ? { match: n, field: f } : null;
}

export type Plan = { id: string; patch: MatchPatch } | null;

/** 勝者を次の試合の枠へ入れる計画。次の試合が既に進行していて別の選手が入っている場合はエラー。 */
export function advancePlan(m: Match, all: Match[], winnerId: string | null): { plan: Plan } | { error: string } {
  const n = nextOf(m, all);
  if (!n) return { plan: null };
  const cur = n.match[n.field];
  if (cur && cur !== winnerId && n.match.status !== 'wait' && n.match.status !== 'calling') return { error: '次の試合がすでに進行・終了しているため、勝者を変更できません。先に次の試合の結果を取り消してください。' };
  return { plan: { id: n.match.id, patch: { [n.field]: winnerId } as MatchPatch } };
}

/** 確定を取り消すときに次の枠を空にする計画 */
export function unadvancePlan(m: Match, all: Match[]): { plan: Plan } | { error: string } {
  const n = nextOf(m, all);
  if (!n || !n.match[n.field]) return { plan: null };
  if (n.match.status !== 'wait' && n.match.status !== 'calling') return { error: '次の試合がすでに進行・終了しているため、取り消せません。先に次の試合の結果を取り消してください。' };
  return { plan: { id: n.match.id, patch: { [n.field]: null } as MatchPatch } };
}

// ───────── 表示用 ─────────

export const STATUS_LABEL: Record<Match['status'], string> = { wait: '試合前', calling: '呼び出し中', live: '試合中', review: '結果確認中', done: '終了' };

export const roundTitle = (m: Pick<Match, 'round_no' | 'round_label'>): string => (m.round_label ? `${m.round_label}` : `第${m.round_no}回戦`);

export const matchResultText = (m: Match): string =>
  m.status === 'done' && m.finish_note.startsWith('時間切れ')
    ? `${m.games_a}-${m.games_b}${m.points_a + m.points_b > 0 ? `(${m.points_a}-${m.points_b})` : ''} 時間切れ${m.games_a === m.games_b ? '(引き分け)' : ''}`
    : resultText(m.finish_reason, m.games_a, m.games_b);
export const resultTextOf = matchResultText;

export interface Line {
  nameA: string;
  nameB: string;
  gamesA: number;
  gamesB: number;
  /** 進行中ゲームの表示(0,1,2,3,DEUCE,AD / ファイナルは数字) */
  labelA: string;
  labelB: string;
  server: Side | null;
  isFinal: boolean;
  gameNo: number;
}

export function lineOf(m: Match, map: EntryMap): Line {
  const nameA = nameOfSide(m, 'A', map);
  const nameB = nameOfSide(m, 'B', map);
  const st = m.status === 'live' || m.status === 'review' ? stateOf(m, map) : null;
  if (st && m.input_mode === 'umpire' && m.score_log.length > 0) {
    return {
      nameA,
      nameB,
      gamesA: st.gamesA,
      gamesB: st.gamesB,
      labelA: st.current.labelA,
      labelB: st.current.labelB,
      server: m.status === 'live' ? st.current.server : null,
      isFinal: st.current.isFinal,
      gameNo: st.current.no,
    };
  }
  return { nameA, nameB, gamesA: m.games_a, gamesB: m.games_b, labelA: String(m.points_a), labelB: String(m.points_b), server: null, isFinal: false, gameNo: m.games_a + m.games_b + 1 };
}

export const entryLabel = (e: Entry | null | undefined): string => (e ? e.name : '未定');

/** 開始時刻 HH:MM の形式チェック(空は可) */
export const validHHMM = (s: string): boolean => s === '' || /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
