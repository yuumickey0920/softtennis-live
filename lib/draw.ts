// ドロー(トーナメント表)の生成・編集・複数枚・シード指定・コンソレーション・リーグ戦。純粋関数。
import { newMatch, roundLabel, seedOrder } from './bracket';
import { settle } from './flow';
import { drawKey } from './matchOps';
import type { Entry, GameFormat, Match, MatchPatch, TournamentSettings } from './types';

/** 枠: エントリーID / 'BYE' / null(未定) */
export type Slot = string | null;
export const BYE = 'BYE';

export const pow2 = (n: number): number => {
  let s = 2;
  while (s < n) s *= 2;
  return s;
};

export interface DrawOpt {
  category: string;
  draw: string;
  gameFormat: GameFormat;
  finalPoints?: number;
}

/** エントリー順(=シード順)から標準的なシード配置+BYE の枠配列を作る */
export function autoPositions(ids: string[], size = pow2(ids.length)): Slot[] {
  const order = seedOrder(size);
  return order.map((s) => (s <= ids.length ? ids[s - 1] : BYE));
}

/** 枠配列(2のべき乗)から1枚のトーナメントの全試合を生成。BYE は自動で勝ち上がる。 */
export function buildFromPositions(tid: string, positions: Slot[], opt: DrawOpt): Match[] {
  const size = positions.length;
  if (size < 2 || (size & (size - 1)) !== 0) throw new Error('枠数は2のべき乗にしてください');
  const rounds = Math.log2(size);
  const base = { category: opt.category, draw: opt.draw, kind: 'main' as const, game_format: opt.gameFormat, final_points: opt.finalPoints ?? 7 };
  const out: Match[] = [];
  for (let r = 1; r <= rounds; r++) {
    for (let s = 0; s < size / 2 ** r; s++) {
      const m = newMatch(tid, { ...base, round_no: r, slot: s, round_label: roundLabel(r, rounds) });
      if (r === 1) {
        const a = positions[2 * s];
        const b = positions[2 * s + 1];
        m.entry_a = a && a !== BYE ? a : null;
        m.entry_b = b && b !== BYE ? b : null;
        m.bye = a === BYE || b === BYE;
      }
      out.push(m);
    }
  }
  return applyChanges(out, settle(out));
}

export function applyChanges(all: Match[], changes: { id: string; patch: MatchPatch }[]): Match[] {
  const by = new Map(changes.map((c) => [c.id, c.patch]));
  return all.map((m) => (by.has(m.id) ? { ...m, ...by.get(m.id)! } : m));
}

/** 現在のドロー(1回戦)から枠配列を復元 */
export function positionsOf(drawMatches: Match[]): Slot[] {
  const r1 = drawMatches.filter((m) => m.round_no === 1).sort((a, b) => a.slot - b.slot);
  return r1.flatMap((m): Slot[] => {
    if (!m.bye) return [m.entry_a, m.entry_b];
    // BYE 試合: 空いている側が BYE(両方空なら B 側を BYE とみなし A は未定)
    if (m.entry_a) return [m.entry_a, BYE];
    if (m.entry_b) return [BYE, m.entry_b];
    return [null, BYE];
  });
}

export interface SeedSet {
  /** シードペア(2回戦待機)のエントリーID */
  seed: string;
  /** それに絡む1回戦の2ペア */
  r1a: string;
  r1b: string;
}

/** 4枠のグループ g(0始まり)にシードセットを配置: [シード, BYE, 1回戦A, 1回戦B] */
export function applySeedSet(positions: Slot[], group: number, set: SeedSet, mirror = false): Slot[] {
  if (positions.length < 4) throw new Error('シード指定は枠が4以上のドローで使えます');
  if (group < 0 || group * 4 + 3 >= positions.length) throw new Error('グループ番号が範囲外です');
  const ids = [set.seed, set.r1a, set.r1b];
  if (ids.some((x) => !x)) throw new Error('シードと1回戦の2ペアをすべて選択してください');
  if (new Set(ids).size !== 3) throw new Error('同じエントリーを重複して指定できません');
  const p = positions.slice();
  const g = [set.seed, BYE, set.r1a, set.r1b];
  const g2 = [set.r1a, set.r1b, set.seed, BYE];
  (mirror ? g2 : g).forEach((x, i) => (p[group * 4 + i] = x));
  return p;
}

/** 同じエントリーが複数枠にいないか/検証。重複エントリー ID を返す */
export function duplicatesIn(positions: Slot[]): string[] {
  const seen = new Set<string>();
  const dup = new Set<string>();
  positions.forEach((x) => {
    if (!x || x === BYE) return;
    if (seen.has(x)) dup.add(x);
    seen.add(x);
  });
  return [...dup];
}

export function swapPositions(positions: Slot[], i: number, j: number): Slot[] {
  const p = positions.slice();
  [p[i], p[j]] = [p[j], p[i]];
  return p;
}

/** 複数枚に蛇行(スネーク)配分。sheets=2 なら 1,4,5,8… と 2,3,6,7… */
export function splitSheets(ids: string[], sheets: number): string[][] {
  const out: string[][] = Array.from({ length: sheets }, () => []);
  ids.forEach((id, i) => {
    const r = Math.floor(i / sheets);
    const k = i % sheets;
    out[r % 2 === 0 ? k : sheets - 1 - k].push(id);
  });
  return out;
}

export interface MultiOpt extends Omit<DrawOpt, 'draw'> {
  sheets: number;
}

/** 複数枚トーナメント+各シートの勝者が進む決勝トーナメント。sheets=1 なら1枚のみ。 */
export function buildMultiSheet(tid: string, ids: string[], opt: MultiOpt): Match[] {
  const k = opt.sheets;
  if (![1, 2, 4].includes(k)) throw new Error('シート数は1・2・4から選んでください');
  if (ids.length < 2 * k) throw new Error(`${k}枚に分けるには${2 * k}組以上のエントリーが必要です`);
  if (k === 1) return buildFromPositions(tid, autoPositions(ids), { ...opt, draw: 'トーナメント' });
  const sheets = splitSheets(ids, k);
  const all: Match[] = [];
  const finals: Match[] = [];
  sheets.forEach((sids, j) => {
    const ms = buildFromPositions(tid, autoPositions(sids), { ...opt, draw: `第${j + 1}トーナメント` });
    const maxR = Math.max(...ms.map((m) => m.round_no));
    finals.push(ms.find((m) => m.round_no === maxR)!);
    all.push(...ms);
  });
  const stage = buildFromPositions(tid, Array.from({ length: k }, () => null), { ...opt, draw: '決勝トーナメント' });
  const order = seedOrder(k);
  const r1 = stage.filter((m) => m.round_no === 1).sort((a, b) => a.slot - b.slot);
  order.forEach((sheetNo, i) => {
    const f = finals[sheetNo - 1];
    const tgt = r1[Math.floor(i / 2)];
    f.next_id = tgt.id;
    f.next_slot = i % 2 === 0 ? 'A' : 'B';
  });
  return [...all, ...stage];
}

/** コンソレーション(敗者戦): 本戦の1回戦で負けた組が進む。BYE の1回戦は対象外。 */
export function buildConsolation(tid: string, main: Match[], opt: { category: string; draw: string; gameFormat: GameFormat; finalPoints?: number }): { created: Match[]; links: { id: string; patch: MatchPatch }[] } {
  const feeders = main.filter((m) => m.round_no === 1 && !m.bye).sort((a, b) => a.slot - b.slot);
  if (feeders.length < 2) throw new Error('コンソレーションには2試合以上の1回戦(BYE除く)が必要です');
  const size = pow2(feeders.length);
  const order = seedOrder(size);
  const created = buildFromPositions(tid, order.map((s) => (s <= feeders.length ? null : BYE)), opt).map((m) => ({ ...m, kind: 'consolation' as const }));
  // buildFromPositions は null=未定。BYE 側は bye フラグ済み。feeder を割り当てる
  const r1 = created.filter((m) => m.round_no === 1).sort((a, b) => a.slot - b.slot);
  const links: { id: string; patch: MatchPatch }[] = [];
  order.forEach((s, i) => {
    if (s > feeders.length) return;
    const f = feeders[s - 1];
    links.push({ id: f.id, patch: { loser_next_id: r1[Math.floor(i / 2)].id, loser_next_slot: i % 2 === 0 ? 'A' : 'B' } });
  });
  return { created, links };
}

/** リーグ戦(総当たり)。blocks 個のリーグに蛇行配分。節ごとにサークル法で組み合わせ。 */
export interface LeagueOpt { category: string; drawPrefix?: string; gameFormat: GameFormat; finalPoints?: number; /** entryId → 所属。avoidSameTeam 時に同所属の対戦を作らない */ aff?: Record<string, string>; avoidSameTeam?: boolean }
export function buildLeague(tid: string, ids: string[], opt: LeagueOpt & { blocks: number }): Match[] {
  if (ids.length < 2 * opt.blocks) throw new Error('リーグを作るにはブロックごとに2組以上必要です');
  return buildLeagueBlocks(tid, splitSheets(ids, opt.blocks), opt);
}

/** ブロックの割り振り(各ブロックのエントリーID)を指定してリーグ戦を作る */
export function buildLeagueBlocks(tid: string, blocks: string[][], opt: LeagueOpt): Match[] {
  if (blocks.some((b) => b.length < 2)) throw new Error('どのブロックも2組以上にしてください');
  const out: Match[] = [];
  blocks.forEach((bids, b) => {
    const draw = leagueDrawName(opt.drawPrefix, blocks.length, b);
    const list: (string | null)[] = bids.slice();
    if (list.length % 2) list.push(null);
    const n = list.length;
    let slot = 0;
    for (let r = 0; r < n - 1; r++) {
      for (let i = 0; i < n / 2; i++) {
        const a = list[i];
        const bb = list[n - 1 - i];
        if (!a || !bb) continue;
        if (opt.avoidSameTeam && sameTeam(opt.aff, a, bb)) continue;
        out.push(newMatch(tid, { category: opt.category, draw, kind: 'league', round_no: r + 1, slot: slot++, round_label: `第${r + 1}節`, entry_a: a, entry_b: bb, game_format: opt.gameFormat, final_points: opt.finalPoints ?? 7 }));
      }
      list.splice(1, 0, list.pop() as string | null);
    }
  });
  return out;
}

/** ドローごとのゲーム数(設定がなければ大会の標準) */
export const drawFormatKey = (category: string, draw: string): string => `${category}|${draw}`;
export const formatFor = (t: { game_format: GameFormat; settings: TournamentSettings }, category: string, draw: string): GameFormat => t.settings.draw_formats?.[drawFormatKey(category, draw)] ?? t.game_format;

export const leagueDrawName = (prefix: string | undefined, blocks: number, b: number): string => `${prefix ?? 'リーグ'}${blocks > 1 ? String.fromCharCode(65 + b) : ''}`;

/** 既存のリーグ(ドロー名ごとの試合)から、ブロックごとの参加エントリーID(登場順)を取り出す */
export function leagueBlocksOf(groups: DrawGroup[]): { draw: string; ids: string[] }[] {
  return groups
    .filter((g) => g.kind === 'league')
    .map((g) => {
      const ids: string[] = [];
      [...g.matches].sort((a, b) => a.round_no - b.round_no || a.slot - b.slot).forEach((m) => [m.entry_a, m.entry_b].forEach((x) => x && !ids.includes(x) && ids.push(x)));
      return { draw: g.draw, ids };
    });
}

export interface LeagueRow {
  entryId: string;
  played: number;
  wins: number;
  losses: number;
  gamesFor: number;
  gamesAgainst: number;
  rank: number;
}
export function leagueTable(drawMatches: Match[]): LeagueRow[] {
  const rows = new Map<string, LeagueRow>();
  const row = (id: string) => {
    if (!rows.has(id)) rows.set(id, { entryId: id, played: 0, wins: 0, losses: 0, gamesFor: 0, gamesAgainst: 0, rank: 0 });
    return rows.get(id)!;
  };
  drawMatches.forEach((m) => {
    if (m.entry_a) row(m.entry_a);
    if (m.entry_b) row(m.entry_b);
    if (m.status !== 'done' || !m.entry_a || !m.entry_b || !m.winner_entry_id) return;
    const a = row(m.entry_a);
    const b = row(m.entry_b);
    a.played++;
    b.played++;
    a.gamesFor += m.games_a;
    a.gamesAgainst += m.games_b;
    b.gamesFor += m.games_b;
    b.gamesAgainst += m.games_a;
    if (m.winner_entry_id === m.entry_a) (a.wins++, b.losses++);
    else (b.wins++, a.losses++);
  });
  const list = [...rows.values()].sort((x, y) => y.wins - x.wins || y.gamesFor - y.gamesAgainst - (x.gamesFor - x.gamesAgainst) || y.gamesFor - x.gamesFor);
  list.forEach((r, i) => {
    const prev = list[i - 1];
    const same = prev && prev.wins === r.wins && prev.gamesFor - prev.gamesAgainst === r.gamesFor - r.gamesAgainst && prev.gamesFor === r.gamesFor;
    r.rank = same ? prev.rank : i + 1;
  });
  return list;
}

/** ドローごとにまとめる(種別→ドロー名→試合)。団体戦の個別試合(parent あり)は含めない。 */
export interface DrawGroup {
  key: string;
  category: string;
  kind: Match['kind'];
  draw: string;
  matches: Match[];
}
const KIND_ORDER = { main: 0, consolation: 1, league: 2 } as const;
export function groupDraws(all: Match[]): DrawGroup[] {
  const map = new Map<string, DrawGroup>();
  all.filter((m) => !m.parent_id).forEach((m) => {
    const key = drawKey(m);
    if (!map.has(key)) map.set(key, { key, category: m.category, kind: m.kind, draw: m.draw, matches: [] });
    map.get(key)!.matches.push(m);
  });
  return [...map.values()].sort((a, b) => a.category.localeCompare(b.category) || KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || Number(a.draw.includes('決勝')) - Number(b.draw.includes('決勝')) || a.draw.localeCompare(b.draw, 'ja', { numeric: true }));
}

/** 再生成時に既存IDを引き継ぐ(同じ round/slot は同じ id。割当・リンクも保持)。 */
export function diffMatches(old: Match[], next: Match[]): { updates: { id: string; patch: MatchPatch }[]; adds: Match[]; deletes: string[] } {
  const key = (m: Match) => `${m.round_no}:${m.slot}`;
  const oldBy = new Map(old.map((m) => [key(m), m]));
  const updates: { id: string; patch: MatchPatch }[] = [];
  const adds: Match[] = [];
  const used = new Set<string>();
  next.forEach((n) => {
    const o = oldBy.get(key(n));
    if (!o) return adds.push(n);
    used.add(o.id);
    const { id: _id, tournament_id: _t, venue_id: _v, court_no: _c, order_no: _o, next_id: _n, next_slot: _ns, loser_next_id: _l, loser_next_slot: _ls, ...rest } = n;
    void _id; void _t; void _v; void _c; void _o; void _n; void _ns; void _l; void _ls;
    updates.push({ id: o.id, patch: rest });
  });
  return { updates, adds, deletes: old.filter((o) => !used.has(o.id)).map((o) => o.id) };
}

/** 登録エントリーのうち、出場取り消し以外を番号順に */
export const activeIds = (entries: Entry[]): string[] => entries.filter((e) => !e.withdrawn).map((e) => e.id);

/** 同じ所属(空欄は別扱い)か */
export function sameTeam(aff: Record<string, string> | undefined, a: string, b: string): boolean {
  const x = (aff?.[a] ?? '').trim();
  const y = (aff?.[b] ?? '').trim();
  return x !== '' && x === y;
}

/**
 * 練習試合の「順番に対戦」: rounds 回戦ぶん、未対戦の相手を優先して組む。
 * avoidSameTeam なら同チーム同士は組まない(組めなければその組は休み)。
 */
export function buildPractice(tid: string, ids: string[], opt: { category: string; rounds: number; gameFormat: GameFormat; aff?: Record<string, string>; avoidSameTeam?: boolean; finalPoints?: number }): Match[] {
  if (ids.length < 2) throw new Error('練習試合を組むには2組以上必要です');
  const key = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);
  let seed = 12345;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  const full = Math.floor(ids.length / 2) * opt.rounds;

  // 全回戦ぶんを貪欲に組み、並びを変えて繰り返して「組数が多く・再戦が少ない」案を採用する
  const attempt = (shuffle: boolean) => {
    const met = new Set<string>();
    const played = new Map<string, number>(ids.map((i) => [i, 0]));
    const rounds: [string, string][][] = [];
    let repeats = 0;
    let total = 0;
    for (let r = 0; r < opt.rounds; r++) {
      const pool = ids.slice().sort((x, y) => (played.get(x) ?? 0) - (played.get(y) ?? 0) || (shuffle ? rnd() - 0.5 : ids.indexOf(x) - ids.indexOf(y)));
      const used = new Set<string>();
      const pairs: [string, string][] = [];
      for (const a of pool) {
        if (used.has(a)) continue;
        const cand = pool.filter((b) => b !== a && !used.has(b) && !(opt.avoidSameTeam && sameTeam(opt.aff, a, b)));
        const b = cand.find((x) => !met.has(key(a, x))) ?? cand[0];
        if (!b) continue;
        used.add(a);
        used.add(b);
        if (met.has(key(a, b))) repeats++;
        met.add(key(a, b));
        played.set(a, (played.get(a) ?? 0) + 1);
        played.set(b, (played.get(b) ?? 0) + 1);
        pairs.push([a, b]);
      }
      total += pairs.length;
      rounds.push(pairs);
    }
    return { rounds, total, repeats };
  };
  let best = attempt(false);
  for (let i = 0; i < 400 && !(best.total === full && best.repeats === 0); i++) {
    const c = attempt(true);
    if (c.total > best.total || (c.total === best.total && c.repeats < best.repeats)) best = c;
  }
  const out: Match[] = [];
  let slot = 0;
  best.rounds.forEach((pairs, r) => {
    for (const [a, b] of pairs) out.push(newMatch(tid, { category: opt.category, draw: '練習試合', kind: 'league', round_no: r + 1, slot: slot++, round_label: `第${r + 1}戦`, entry_a: a, entry_b: b, game_format: opt.gameFormat, final_points: opt.finalPoints ?? 7 }));
  });
  return out;
}
