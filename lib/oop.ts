// 進行表(OOP): コート列×進行順のグリッド、コート別の「現在/次/その次」、並べ替え、晴天/雨天パターン。純粋関数。
import type { Change } from './flow';
import type { Match, MatchPatch, SchedulePattern, Tournament } from './types';

export interface Col {
  key: string;
  venue_id: string;
  court_no: number;
  label: string;
}

export const colKey = (venue_id: string | null, court_no: number | null): string => `${venue_id ?? ''}#${court_no ?? ''}`;

/** コート列(会場順→コート番号順)。会場が複数ならラベルに会場名を付ける */
export function courtCols(t: Pick<Tournament, 'venues'>): Col[] {
  const multi = t.venues.length > 1;
  return t.venues.flatMap((v) =>
    Array.from({ length: v.courts }, (_, i) => ({ key: colKey(v.id, i + 1), venue_id: v.id, court_no: i + 1, label: multi ? `${v.name} ${i + 1}` : `コート${i + 1}` })),
  );
}

/** 進行表に載せる試合: 団体戦は個別試合を載せ(個別試合ができるまでは対戦を載せ)、BYE と不要になった個別試合は除く */
export function scheduleMatches(all: Match[]): Match[] {
  const parentsWithRubbers = new Set(all.filter((m) => m.parent_id).map((m) => m.parent_id as string));
  const byId = new Map(all.map((m) => [m.id, m]));
  return all.filter((m) => {
    if (m.bye) return false;
    if (parentsWithRubbers.has(m.id)) return false;
    if (m.parent_id) {
      const p = byId.get(m.parent_id);
      if (p?.status === 'done' && (m.status === 'wait' || m.status === 'calling')) return false;
    }
    return true;
  });
}

const sortQueue = (a: Match, b: Match): number =>
  (a.order_no ?? 1e9) - (b.order_no ?? 1e9) || a.round_no - b.round_no || a.slot - b.slot || (a.rubber_no ?? 0) - (b.rubber_no ?? 0);

export function queues(ms: Match[], cols: Col[], opt: { showDone: boolean }): Map<string, Match[]> {
  const out = new Map<string, Match[]>(cols.map((c) => [c.key, []]));
  ms.forEach((m) => {
    if (!opt.showDone && m.status === 'done') return;
    const k = colKey(m.venue_id, m.court_no);
    if (out.has(k)) out.get(k)!.push(m);
  });
  out.forEach((v) => v.sort(sortQueue));
  return out;
}

/** コート未割当(または存在しないコート)の試合 */
export function unassigned(ms: Match[], cols: Col[], opt: { showDone: boolean }): Match[] {
  const keys = new Set(cols.map((c) => c.key));
  return ms.filter((m) => (opt.showDone || m.status !== 'done') && !keys.has(colKey(m.venue_id, m.court_no))).sort(sortQueue);
}

/** OOP: 現在試合中 / 次の試合 / その次 */
export function oopOf(queue: Match[]): { now: Match | null; next: Match | null; after: Match | null } {
  const now = queue.find((m) => m.status === 'live' || m.status === 'review') ?? null;
  // 対戦相手が両方決まっている試合を先に(未定の試合は、決まるまで後ろ)
  const w0 = [...queue.filter((m) => m.status === 'calling'), ...queue.filter((m) => m.status === 'wait')];
  const waiting = [...w0.filter((m) => m.entry_a && m.entry_b), ...w0.filter((m) => !(m.entry_a && m.entry_b))];
  return { now, next: waiting[0] ?? null, after: waiting[1] ?? null };
}

/** グリッドの行数(最長のコート列) */
export function gridRowCount(q: Map<string, Match[]>): number {
  return Math.max(0, ...[...q.values()].map((v) => v.length));
}

/** 試合のコート順を 1..n に詰め直す変更 */
export function compactChanges(all: Match[], key: string): Change[] {
  const q = all.filter((m) => colKey(m.venue_id, m.court_no) === key).sort(sortQueue);
  return q.flatMap((m, i) => (m.order_no === i + 1 ? [] : [{ id: m.id, patch: { order_no: i + 1 } as MatchPatch }]));
}

/** 同じコート内で試合を上下に動かす(delta=-1 で前へ) */
export function moveChanges(all: Match[], id: string, delta: -1 | 1): Change[] {
  const m = all.find((x) => x.id === id);
  if (!m || m.court_no == null) return [];
  const key = colKey(m.venue_id, m.court_no);
  const q = all.filter((x) => colKey(x.venue_id, x.court_no) === key).sort(sortQueue);
  const i = q.findIndex((x) => x.id === id);
  const j = i + delta;
  if (i < 0 || j < 0 || j >= q.length) return [];
  const order = q.map((x) => x.id);
  [order[i], order[j]] = [order[j], order[i]];
  return order.map((oid, k) => ({ id: oid, patch: { order_no: k + 1 } as MatchPatch })).filter((c) => all.find((x) => x.id === c.id)!.order_no !== c.patch.order_no);
}

/** 別コート(末尾)へ移す。null で割当解除 */
export function moveToCourt(all: Match[], id: string, col: Col | null): Change[] {
  const m = all.find((x) => x.id === id);
  if (!m) return [];
  if (!col) return [{ id, patch: { venue_id: null, court_no: null, order_no: null } }];
  const n = all.filter((x) => x.id !== id && colKey(x.venue_id, x.court_no) === col.key).length;
  return [{ id, patch: { venue_id: col.venue_id, court_no: col.court_no, order_no: n + 1 } }];
}

export function snapshotPattern(all: Match[], id: string, name: string): SchedulePattern {
  const assign: SchedulePattern['assign'] = {};
  all.forEach((m) => {
    assign[m.id] = { venue_id: m.venue_id, court_no: m.court_no, order_no: m.order_no };
  });
  return { id, name, assign };
}

/** パターンを適用する変更(存在しない試合は無視。終了済みも割当は変更する) */
export function patternChanges(all: Match[], p: SchedulePattern, t: Pick<Tournament, 'venues'>): Change[] {
  const valid = new Map(t.venues.map((v) => [v.id, v.courts]));
  return all.flatMap((m) => {
    const a = p.assign[m.id];
    if (!a) return [];
    // 会場やコートが無くなっていたら未割当にする
    const ok = a.venue_id && a.court_no && valid.has(a.venue_id) && a.court_no <= (valid.get(a.venue_id) ?? 0);
    const next = ok ? a : { venue_id: null, court_no: null, order_no: null };
    if (m.venue_id === next.venue_id && m.court_no === next.court_no && m.order_no === next.order_no) return [];
    return [{ id: m.id, patch: next as MatchPatch }];
  });
}

/** 登録済みの全コート割当を「晴天」として自動で最初のパターンにする補助(都合のよい初期値) */
export function defaultPatterns(all: Match[]): SchedulePattern[] {
  return [snapshotPattern(all, 'sunny', '晴天時'), { id: 'rain', name: '雨天時', assign: {} }];
}
