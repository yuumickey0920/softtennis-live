import type { Match, TeamDeadlines } from './types';

export const DEFAULT_DEADLINES: TeamDeadlines = { enabled: false, order_min: 10, assemble_min: 15, yellow_min: 5 };

export function deadlineCfg(d: TeamDeadlines | undefined): TeamDeadlines {
  return { ...DEFAULT_DEADLINES, ...(d ?? {}) };
}

/** 同じコートで直前に終了した対戦(団体戦の対戦=parent なし)の終了時刻(ms)。なければ null */
export function prevTieEnd(tie: Match, matches: Match[]): number | null {
  if (tie.court_no == null || tie.order_no == null) return null;
  let best: Match | null = null;
  for (const m of matches) {
    if (m.parent_id || m.id === tie.id || m.status !== 'done' || !m.ended_at) continue;
    if (m.venue_id !== tie.venue_id || m.court_no !== tie.court_no) continue;
    if (m.order_no == null || m.order_no >= tie.order_no) continue;
    if (!best || (m.order_no ?? 0) > (best.order_no ?? 0)) best = m;
  }
  const t = best?.ended_at ? Date.parse(best.ended_at) : NaN;
  return Number.isFinite(t) ? t : null;
}

export interface DeadlineItem {
  key: 'order' | 'assemble';
  label: string;
  /** 期限(ms) */
  due: number;
  /** イエローカードになる時刻(ms) */
  yellowAt: number;
  state: 'ok' | 'late' | 'yellow';
}

/** 終了時刻 endMs を起点とした期限一覧。now 時点の状態つき。 */
export function deadlineItems(endMs: number, cfg: TeamDeadlines, now: number): DeadlineItem[] {
  const mk = (key: 'order' | 'assemble', label: string, min: number): DeadlineItem => {
    const due = endMs + min * 60000;
    const yellowAt = due + cfg.yellow_min * 60000;
    return { key, label, due, yellowAt, state: now >= yellowAt ? 'yellow' : now >= due ? 'late' : 'ok' };
  };
  return [mk('order', 'オーダー提出', cfg.order_min), mk('assemble', 'コート整列', cfg.assemble_min)];
}

export function hhmm(ms: number): string {
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function remainText(ms: number, now: number): string {
  const s = Math.round((ms - now) / 1000);
  const a = Math.abs(s);
  const t = `${Math.floor(a / 60)}分${String(a % 60).padStart(2, '0')}秒`;
  return s >= 0 ? `あと${t}` : `${t}超過`;
}
