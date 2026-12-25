// 練習試合モード専用の純粋関数(公式大会のロジックには触れない)。
import type { Entry, Match, MatchPatch, PracticeCfg, PracticeMember, PracticeRules, Tournament } from './types';
import { affOfSide, nameOfSide, type EntryMap } from './matchOps';
import { gamesToWin, type GameFormat, type Side } from './tennisEngine';

export const DEFAULT_RULES: PracticeRules = { win: 2, final: true, no_ad: false };

/** 練習試合の大会か(公式大会の成績・集計と混ぜないための判定) */
export const isPractice = (t: Pick<Tournament, 'settings'>): boolean => !!t.settings.practice_mode;

export const formatOfWin = (win: number): GameFormat => (2 * win - 1) as GameFormat;
export const rulesOfMatch = (m: Pick<Match, 'game_format' | 'serve_cfg'>): PracticeRules => ({
  win: Math.max(1, Math.min(5, gamesToWin(m.game_format))) as PracticeRules['win'],
  final: !m.serve_cfg?.rules?.no_final,
  no_ad: !!m.serve_cfg?.rules?.no_ad,
});
/** 1ゲームマッチはファイナルを行わない(1ゲームだけを行う) */
export const normRules = (r: PracticeRules): PracticeRules => (r.win === 1 ? { ...r, final: false } : r);

export const rulesText = (r: PracticeRules): string => {
  const n = normRules(r);
  return `${n.win}ゲーム先取${n.final ? '' : '・ファイナルなし'}${n.no_ad ? '・ノーアド' : ''}`;
};

/** ルールを変えられるのは、まだ1点も入っていない試合だけ */
export const canChangeRules = (m: Pick<Match, 'status' | 'score_log' | 'games_a' | 'games_b'>): boolean =>
  (m.status === 'wait' || m.status === 'calling') && m.score_log.length === 0 && m.games_a + m.games_b === 0;

export function rulesPatch(m: Pick<Match, 'serve_cfg'>, r: PracticeRules): MatchPatch {
  const n = normRules(r);
  const cfg = m.serve_cfg ?? {};
  return {
    game_format: formatOfWin(n.win),
    serve_cfg: { ...cfg, rules: { ...(n.no_ad ? { no_ad: true } : {}), ...(n.final ? {} : { no_final: true }) } },
  };
}

/** 規則の適用先: コート指定があればそのコートのルール、なければ既定 */
export function rulesFor(cfg: PracticeCfg | undefined, court: number | null): PracticeRules {
  return cfg?.court_rules?.[String(court ?? '')] ?? cfg?.rules ?? DEFAULT_RULES;
}

// ───────── 所属の色分け ─────────
const PALETTE = [
  { bg: 'bg-sky-100', text: 'text-sky-800', border: 'border-sky-400', hex: '#0ea5e9' },
  { bg: 'bg-rose-100', text: 'text-rose-800', border: 'border-rose-400', hex: '#f43f5e' },
  { bg: 'bg-violet-100', text: 'text-violet-800', border: 'border-violet-400', hex: '#8b5cf6' },
  { bg: 'bg-amber-100', text: 'text-amber-900', border: 'border-amber-400', hex: '#f59e0b' },
  { bg: 'bg-teal-100', text: 'text-teal-800', border: 'border-teal-400', hex: '#14b8a6' },
  { bg: 'bg-fuchsia-100', text: 'text-fuchsia-800', border: 'border-fuchsia-400', hex: '#d946ef' },
];
const HOME = { bg: 'bg-emerald-100', text: 'text-emerald-800', border: 'border-emerald-500', hex: '#10b981' };
const NONE = { bg: 'bg-slate-100', text: 'text-slate-600', border: 'border-slate-300', hex: '#94a3b8' };

export function isHome(aff: string, home?: string): boolean {
  return !!home && !!aff.trim() && aff.trim() === home.trim();
}
/** 所属ごとの色(自校は緑固定。他校は名前から安定して決まる) */
export function affStyle(aff: string, home?: string): typeof HOME {
  const a = aff.trim();
  if (!a) return NONE;
  if (isHome(a, home)) return HOME;
  let h = 0;
  for (const ch of a) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return PALETTE[h % PALETTE.length];
}
export const affLabel = (aff: string, home?: string): string => (isHome(aff, home) ? `自校 ${aff.trim()}` : aff.trim());

// ───────── 途中終了(時間切れ) ─────────
export const TIMEUP_NOTE = '時間切れ';
export const isTimeUp = (m: Pick<Match, 'finish_note' | 'status'>): boolean => m.status === 'done' && m.finish_note.startsWith(TIMEUP_NOTE);

/** その時点のスコアのまま終了する内容。ゲーム数が多い方が勝ち(同数は引き分け=勝者なし)。 */
export function timeUpPatch(m: Match, now: Date, entryA = m.entry_a, entryB = m.entry_b): MatchPatch {
  const winner: Side | null = m.games_a > m.games_b ? 'A' : m.games_b > m.games_a ? 'B' : null;
  const pad = (n: number) => String(n).padStart(2, '0');
  return {
    status: 'done',
    input_mode: 'umpire',
    finish_reason: 'normal',
    finish_note: `${TIMEUP_NOTE}${m.points_a + m.points_b > 0 ? `(第${m.games_a + m.games_b + 1}ゲーム ${m.points_a}-${m.points_b})` : ''}`,
    winner_entry_id: winner === 'A' ? entryA : winner === 'B' ? entryB : null,
    end_time: m.end_time || `${pad(now.getHours())}:${pad(now.getMinutes())}`,
    ended_at: m.ended_at ?? now.toISOString(),
  };
}
export function timeUpText(m: Match): string {
  const base = `${m.games_a}-${m.games_b}`;
  const tail = m.points_a + m.points_b > 0 ? `(${m.points_a}-${m.points_b})` : '';
  return `${base}${tail} 時間切れ${m.games_a === m.games_b ? '(引き分け)' : ''}`;
}

// ───────── 学校別・ペア別サマリー ─────────
export interface Tally {
  key: string;
  label: string;
  school: string;
  played: number;
  win: number;
  lose: number;
  draw: number;
  gamesFor: number;
  gamesAgainst: number;
  /** ゲーム取得率 0〜100(ゲームなしは null) */
  gameRate: number | null;
}
const blank = (key: string, label: string, school: string): Tally => ({ key, label, school, played: 0, win: 0, lose: 0, draw: 0, gamesFor: 0, gamesAgainst: 0, gameRate: null });
const fin = (t: Tally): Tally => ({ ...t, gameRate: t.gamesFor + t.gamesAgainst === 0 ? null : Math.round((t.gamesFor / (t.gamesFor + t.gamesAgainst)) * 1000) / 10 });

export interface PracticeSummary {
  /** 結果が確定している試合数 */
  doneCount: number;
  bySchool: Tally[];
  byPair: Tally[];
  /** 自校 vs 他校ごと */
  homeVs: Tally[];
}

/** 結果が出ている(done)試合から集計。BYE・団体戦の個別試合は除く。 */
export function summarize(matches: Match[], map: EntryMap, home?: string): PracticeSummary {
  const done = matches.filter((m) => m.status === 'done' && !m.bye && !m.parent_id && m.entry_a && m.entry_b);
  const school = new Map<string, Tally>();
  const pair = new Map<string, Tally>();
  const vs = new Map<string, Tally>();
  const add = (mp: Map<string, Tally>, key: string, label: string, sch: string, gf: number, ga: number, res: 'w' | 'l' | 'd') => {
    const t = mp.get(key) ?? blank(key, label, sch);
    t.played++;
    t.gamesFor += gf;
    t.gamesAgainst += ga;
    if (res === 'w') t.win++;
    else if (res === 'l') t.lose++;
    else t.draw++;
    mp.set(key, t);
  };
  for (const m of done) {
    const sides: Side[] = ['A', 'B'];
    for (const s of sides) {
      const o: Side = s === 'A' ? 'B' : 'A';
      const gf = s === 'A' ? m.games_a : m.games_b;
      const ga = s === 'A' ? m.games_b : m.games_a;
      const id = s === 'A' ? m.entry_a : m.entry_b;
      const res: 'w' | 'l' | 'd' = !m.winner_entry_id ? 'd' : m.winner_entry_id === id ? 'w' : 'l';
      const sch = affOfSide(m, s, map).trim() || '(所属なし)';
      const osch = affOfSide(m, o, map).trim() || '(所属なし)';
      add(school, sch, sch, sch, gf, ga, res);
      add(pair, `${id}`, nameOfSide(m, s, map), sch, gf, ga, res);
      if (isHome(sch, home) && !isHome(osch, home)) add(vs, osch, `${sch} vs ${osch}`, osch, gf, ga, res);
    }
  }
  const out = (mp: Map<string, Tally>) => [...mp.values()].map(fin).sort((a, b) => b.win - a.win || (b.gameRate ?? -1) - (a.gameRate ?? -1) || a.label.localeCompare(b.label));
  return { doneCount: done.length, bySchool: out(school), byPair: out(pair), homeVs: out(vs) };
}

const rateText = (t: Tally) => (t.gameRate === null ? '-' : `${t.gameRate}%`);
const wl = (t: Tally) => `${t.win}勝${t.lose}敗${t.draw ? `${t.draw}分` : ''}`;

/** LINEなどに貼れる共有テキスト */
export function summaryText(t: Pick<Tournament, 'name' | 'held_on'>, matches: Match[], map: EntryMap, home?: string): string {
  const s = summarize(matches, map, home);
  const lines: string[] = [`【${t.name}】練習試合結果${t.held_on ? `(${t.held_on})` : ''}`, ''];
  lines.push('■ 学校別');
  s.bySchool.forEach((x) => lines.push(`${x.label}: ${wl(x)} / ゲーム ${x.gamesFor}-${x.gamesAgainst}(取得率${rateText(x)})`));
  if (s.homeVs.length) {
    lines.push('', '■ 自校 vs 他校');
    s.homeVs.forEach((x) => lines.push(`${x.label}: ${wl(x)} / ゲーム ${x.gamesFor}-${x.gamesAgainst}(${rateText(x)})`));
  }
  lines.push('', '■ ペア別');
  s.byPair.forEach((x) => lines.push(`${x.label}(${x.school}): ${wl(x)} / ゲーム ${x.gamesFor}-${x.gamesAgainst}(${rateText(x)})`));
  lines.push('', '■ 試合結果');
  matches
    .filter((m) => m.status === 'done' && !m.bye)
    .sort((a, b) => (a.court_no ?? 99) - (b.court_no ?? 99) || (a.order_no ?? 99) - (b.order_no ?? 99) || a.round_no - b.round_no || a.slot - b.slot)
    .forEach((m) => {
      const a = nameOfSide(m, 'A', map);
      const b = nameOfSide(m, 'B', map);
      const aa = affOfSide(m, 'A', map);
      const ba = affOfSide(m, 'B', map);
      const r = isTimeUp(m) ? timeUpText(m) : `${m.games_a}-${m.games_b}`;
      lines.push(`${m.court_no ? `C${m.court_no} ` : ''}${a}${aa ? `(${aa})` : ''} ${r} ${b}${ba ? `(${ba})` : ''}`);
    });
  return lines.join('\n');
}

const esc = (v: string | number): string => {
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
/** 結果一覧(試合ごと)のCSV。公式大会のCSVとは別形式 */
export function practiceCsv(matches: Match[], map: EntryMap, home?: string): string {
  const head = ['コート', '順', 'ペアA', 'A所属', 'ペアB', 'B所属', 'Aゲーム', 'Bゲーム', '進行中ポイントA', '進行中ポイントB', '勝者', '区分', 'ルール', '開始', '終了'];
  const rows = matches
    .filter((m) => !m.bye && !m.parent_id)
    .sort((a, b) => (a.court_no ?? 99) - (b.court_no ?? 99) || (a.order_no ?? 99) - (b.order_no ?? 99) || a.round_no - b.round_no || a.slot - b.slot)
    .map((m) => {
      const aa = affOfSide(m, 'A', map);
      const ba = affOfSide(m, 'B', map);
      const win = m.winner_entry_id ? (m.winner_entry_id === m.entry_a ? nameOfSide(m, 'A', map) : nameOfSide(m, 'B', map)) : m.status === 'done' ? '引き分け' : '';
      const kind = m.status !== 'done' ? '未終了' : isTimeUp(m) ? '時間切れ' : '通常';
      return [m.court_no ?? '', m.order_no ?? '', nameOfSide(m, 'A', map), affLabel(aa, home), nameOfSide(m, 'B', map), affLabel(ba, home), m.games_a, m.games_b, m.points_a, m.points_b, win, kind, rulesText(rulesOfMatch(m)), m.start_time, m.end_time].map(esc).join(',');
    });
  return '\uFEFF' + [head.map(esc).join(','), ...rows].join('\n');
}

// ───────── メンバー・ペア ─────────
let _id = 0;
export const memberId = (): string => `m${Date.now().toString(36)}${(_id++).toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;

/** 即席シャッフル: 出席メンバーをランダムに2人組へ。奇数なら1人余る。rnd は 0〜1 を返す関数(テスト用に差し替え可) */
export function shufflePairs(members: PracticeMember[], rnd: () => number = Math.random): { pairs: [PracticeMember, PracticeMember][]; rest: PracticeMember | null } {
  const a = members.filter((m) => m.present);
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  const pairs: [PracticeMember, PracticeMember][] = [];
  for (let i = 0; i + 1 < a.length; i += 2) pairs.push([a[i], a[i + 1]]);
  return { pairs, rest: a.length % 2 === 1 ? a[a.length - 1] : null };
}

/** 欠席メンバーを含むペア(エントリー)のID */
export function pairsWithAbsent(entries: Entry[], members: PracticeMember[]): string[] {
  const absent = new Set(members.filter((m) => !m.present).map((m) => m.name));
  return entries.filter((e) => !e.withdrawn && e.players.some((p) => absent.has(p))).map((e) => e.id);
}

// ───────── コート進行・次カードの提案 ─────────
export interface CourtStatus {
  key: string;
  label: string;
  venue_id: string | null;
  court_no: number | null;
  live: Match[];
  queue: Match[];
}
const isActive = (m: Match) => m.status === 'live' || m.status === 'review' || m.status === 'calling';
const byOrder = (a: Match, b: Match) => (a.order_no ?? 999) - (b.order_no ?? 999) || a.round_no - b.round_no || a.slot - b.slot;

/** コートごとの「いま」と「次」。cols は進行表のコート列(courtCols)。コート未定の待機カードは別枠 */
export function courtBoard(matches: Match[], cols: { key: string; label: string; venue_id: string | null; court_no: number | null }[]): CourtStatus[] {
  const list = matches.filter((m) => !m.bye && !m.parent_id);
  const out: CourtStatus[] = cols.map((c) => {
    const here = list.filter((m) => (m.venue_id ?? null) === c.venue_id && m.court_no === c.court_no);
    return { ...c, live: here.filter(isActive).sort(byOrder), queue: here.filter((m) => m.status === 'wait').sort(byOrder) };
  });
  const placed = new Set(out.flatMap((c) => [...c.live, ...c.queue].map((m) => m.id)));
  const un = list.filter((m) => !placed.has(m.id) && m.status !== 'done');
  if (un.length) out.push({ key: 'none', label: 'コート未定', venue_id: null, court_no: null, live: [], queue: un.sort(byOrder) });
  return out;
}

export interface PairLoad {
  id: string;
  playing: boolean;
  played: number;
  /** 直近の試合終了からの経過分(未出場は大きな値) */
  restMin: number;
}
export function pairLoads(matches: Match[], entries: Entry[], now: Date): Record<string, PairLoad> {
  const out: Record<string, PairLoad> = {};
  for (const e of entries) out[e.id] = { id: e.id, playing: false, played: 0, restMin: 9999 };
  for (const m of matches) {
    if (m.bye || m.parent_id) continue;
    for (const id of [m.entry_a, m.entry_b]) {
      if (!id || !out[id]) continue;
      if (isActive(m)) out[id].playing = true;
      if (m.status === 'done') {
        out[id].played++;
        const t = m.ended_at ? (now.getTime() - new Date(m.ended_at).getTime()) / 60000 : 0;
        out[id].restMin = Math.min(out[id].restMin, Math.max(0, Math.round(t)));
      }
    }
  }
  return out;
}

export interface Suggestion {
  match: Match;
  /** 低いほど優先 */
  score: number;
  /** 連続出場などの注意(空なら問題なし) */
  warn: string[];
}
/** 待機中の試合を「出場が少なく・休憩が長いペア同士」から順に提案(試合中のペアを含む試合は後回し) */
export function suggestNext(matches: Match[], entries: Entry[], now: Date, limit = 5): Suggestion[] {
  const load = pairLoads(matches, entries, now);
  return matches
    .filter((m) => m.status === 'wait' && !m.bye && !m.parent_id && m.entry_a && m.entry_b)
    .map((m) => {
      const a = load[m.entry_a!];
      const b = load[m.entry_b!];
      const warn: string[] = [];
      if (a?.playing || b?.playing) warn.push('出場中のペアを含む');
      const minRest = Math.min(a?.restMin ?? 9999, b?.restMin ?? 9999);
      if (minRest < 5) warn.push('直前に試合を終えたペアを含む(連続出場)');
      const score = (a?.playing || b?.playing ? 100000 : 0) + (minRest < 5 ? 1000 : 0) + ((a?.played ?? 0) + (b?.played ?? 0)) * 10 - Math.min(minRest, 120) / 10;
      return { match: m, score, warn };
    })
    .sort((x, y) => x.score - y.score)
    .slice(0, limit);
}

/** 待機カードの順番を1つ入れ替える(同じコートのキュー内)。戻り値は更新内容 */
export function moveInQueue(queue: Match[], id: string, dir: -1 | 1): { id: string; patch: MatchPatch }[] {
  const i = queue.findIndex((m) => m.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= queue.length) return [];
  const order = queue.map((m, k) => m.order_no ?? k + 1);
  // 順番番号が重複していても入れ替わるよう、位置ベースで振り直す
  const nums = order.slice().sort((x, y) => x - y);
  const uniq = new Set(nums).size === nums.length ? nums : queue.map((_, k) => k + 1);
  const next = queue.map((m) => m.id);
  [next[i], next[j]] = [next[j], next[i]];
  return next.map((mid, k) => ({ id: mid, patch: { order_no: uniq[k] } }));
}

/** 試合の片方のペアを別のペアに差し替える */
export function swapPairPatch(side: Side, entryId: string): MatchPatch {
  return side === 'A' ? { entry_a: entryId, pair_a: null } : { entry_b: entryId, pair_b: null };
}
