// 試合結果の進出処理(勝者/敗者の次枠への反映・BYE自動勝ち上がり・団体戦の対戦集計)。純粋関数。
import { loserNextOf, nextOf } from './matchOps';
import type { Match, MatchPatch } from './types';

export interface Change {
  id: string;
  patch: MatchPatch;
}
export type PlanResult = { changes: Change[] } | { error: string };

const FIELDS = ['entry_a', 'entry_b', 'status', 'winner_entry_id', 'finish_reason', 'games_a', 'games_b', 'ended_at', 'end_time'] as const;

class Work {
  map: Map<string, Match>;
  touched = new Set<string>();
  constructor(all: Match[]) {
    this.map = new Map(all.map((m) => [m.id, { ...m }]));
  }
  list(): Match[] {
    return [...this.map.values()];
  }
  set(id: string, patch: MatchPatch) {
    const m = this.map.get(id);
    if (!m) return;
    Object.assign(m, patch);
    this.touched.add(id);
  }
  changes(skip?: string): Change[] {
    return [...this.touched]
      .filter((id) => id !== skip)
      .map((id) => {
        const m = this.map.get(id)!;
        const patch: Record<string, unknown> = {};
        FIELDS.forEach((f) => (patch[f] = m[f]));
        return { id, patch: patch as MatchPatch };
      });
  }
}

/** BYE 枠の試合は、片側が埋まった時点で自動的に終了扱い(勝ち上がり)にする。連鎖も処理。 */
function settleWork(w: Work): void {
  for (let guard = 0; guard < 1000; guard++) {
    let again = false;
    for (const m of w.list()) {
      if (!m.bye || m.status === 'done') continue;
      const who = m.entry_a ?? m.entry_b;
      if (!who || (m.entry_a && m.entry_b)) continue;
      w.set(m.id, { status: 'done', winner_entry_id: who, finish_reason: 'normal', games_a: 0, games_b: 0 });
      const n = nextOf(w.map.get(m.id)!, w.list());
      if (n) w.set(n.match.id, { [n.field]: who } as MatchPatch);
      again = true;
    }
    if (!again) break;
  }
}

/** BYE の自動勝ち上がりだけを反映する(ドロー作成直後など) */
export function settle(all: Match[]): Change[] {
  const w = new Work(all);
  settleWork(w);
  return w.changes();
}

function put(w: Work, tgt: { match: Match; field: 'entry_a' | 'entry_b' } | null, entry: string | null): string | null {
  if (!tgt || !entry) return null;
  const cur = w.map.get(tgt.match.id)!;
  const existing = cur[tgt.field];
  if (existing && existing !== entry && cur.status !== 'wait' && cur.status !== 'calling') return '次の試合がすでに進行・終了しているため、結果を変更できません。先に次の試合の結果を取り消してください。';
  w.set(cur.id, { [tgt.field]: entry } as MatchPatch);
  return null;
}

/** 通常の試合(parent なし)の確定: 勝者・敗者を進出先へ。self は呼び出し側が保存する。 */
function completeWork(w: Work, m: Match, winner: string | null): string | null {
  if (!winner) return null;
  const all = w.list();
  const e1 = put(w, nextOf(m, all), winner);
  if (e1) return e1;
  const loser = m.entry_a === winner ? m.entry_b : m.entry_a;
  const e2 = put(w, loserNextOf(m, all), loser);
  if (e2) return e2;
  settleWork(w);
  return null;
}

/** 団体戦の個別試合から対戦(親)の勝敗を集計する */
export function tieScore(tie: Match, all: Match[]): { winsA: number; winsB: number; total: number; need: number; decided: Match['entry_a'] } {
  const rs = all.filter((x) => x.parent_id === tie.id);
  const winsA = rs.filter((r) => r.status === 'done' && r.winner_entry_id && r.winner_entry_id === tie.entry_a).length;
  const winsB = rs.filter((r) => r.status === 'done' && r.winner_entry_id && r.winner_entry_id === tie.entry_b).length;
  const total = rs.length;
  const need = Math.floor(total / 2) + 1;
  const decided = total > 0 && winsA >= need ? tie.entry_a : total > 0 && winsB >= need ? tie.entry_b : null;
  return { winsA, winsB, total, need, decided };
}

/**
 * 試合の確定計画。self(その試合自身の更新内容)を適用した状態で、
 * 進出先・BYE連鎖・団体戦の親対戦の勝敗集計をまとめた変更一覧を返す(self 自体は含まない)。
 */
export function finishPlan(all: Match[], m: Match, selfPatch: MatchPatch): PlanResult {
  const w = new Work(all);
  w.set(m.id, selfPatch);
  const self = w.map.get(m.id)!;
  if (self.parent_id) {
    const tie = w.map.get(self.parent_id);
    if (!tie) return { changes: [] };
    return recomputeTie(w, tie, m.id);
  }
  const err = completeWork(w, self, self.winner_entry_id);
  if (err) return { error: err };
  return { changes: w.changes(m.id) };
}

function recomputeTie(w: Work, tie: Match, selfId: string): PlanResult {
  const sc = tieScore(tie, w.list());
  const rs = w.list().filter((x) => x.parent_id === tie.id);
  const started = rs.some((r) => r.status !== 'wait' && r.status !== 'calling');
  if (sc.decided) {
    if (tie.status !== 'done' || tie.winner_entry_id !== sc.decided) {
      w.set(tie.id, { status: 'done', games_a: sc.winsA, games_b: sc.winsB, winner_entry_id: sc.decided, finish_reason: 'normal', ended_at: new Date().toISOString() });
      const err = completeWork(w, w.map.get(tie.id)!, sc.decided);
      if (err) return { error: err };
    } else w.set(tie.id, { games_a: sc.winsA, games_b: sc.winsB });
  } else {
    w.set(tie.id, { status: started ? 'live' : 'wait', games_a: sc.winsA, games_b: sc.winsB, winner_entry_id: null });
  }
  return { changes: w.changes(selfId) };
}

/** 取り消す(再開): 進出先から勝者・敗者を外す。連鎖で自動勝ち上がりした BYE 試合も戻す。 */
function removeFrom(w: Work, tgt: { match: Match; field: 'entry_a' | 'entry_b' } | null, entry: string | null): string | null {
  if (!tgt || !entry) return null;
  const cur = w.map.get(tgt.match.id)!;
  if (cur[tgt.field] !== entry) return null;
  const auto = cur.bye && cur.status === 'done';
  if (cur.status !== 'wait' && cur.status !== 'calling' && !auto) return '次の試合がすでに進行・終了しているため、取り消せません。先に次の試合の結果を取り消してください。';
  w.set(cur.id, { [tgt.field]: null, ...(auto ? { status: 'wait', winner_entry_id: null } : {}) } as MatchPatch);
  if (auto) return removeFrom(w, nextOf(cur, w.list()), entry);
  return null;
}

function uncompleteWork(w: Work, m: Match): string | null {
  const win = m.winner_entry_id;
  if (!win) return null;
  const all = w.list();
  const e1 = removeFrom(w, nextOf(m, all), win);
  if (e1) return e1;
  const loser = m.entry_a === win ? m.entry_b : m.entry_a;
  return removeFrom(w, loserNextOf(m, all), loser);
}

/** 確定の取り消し計画(self の更新内容は適用後の状態で集計) */
export function reopenPlan(all: Match[], m: Match, selfPatch: MatchPatch): PlanResult {
  const w = new Work(all);
  if (m.parent_id) {
    const tie = w.map.get(m.parent_id);
    if (!tie) return { changes: [] };
    if (tie.status === 'done') {
      const err = uncompleteWork(w, tie);
      if (err) return { error: err };
      w.set(tie.id, { status: 'live', winner_entry_id: null });
    }
    w.set(m.id, selfPatch);
    return recomputeTie(w, w.map.get(tie.id)!, m.id);
  }
  const err = uncompleteWork(w, m);
  if (err) return { error: err };
  w.set(m.id, selfPatch);
  return { changes: w.changes(m.id) };
}
