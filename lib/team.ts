// 団体戦: オーダーから個別試合を作る。対戦の勝敗集計は flow.tieScore / finishPlan。
import { newMatch } from './bracket';
import type { Change } from './flow';
import type { Entry, Match, MatchPatch, Orders } from './types';

export const DEFAULT_RUBBERS = 3;

export const isTie = (m: Match, tournamentKind: 'individual' | 'team'): boolean => tournamentKind === 'team' && !m.parent_id;

export const rubbersOf = (all: Match[], tieId: string): Match[] => all.filter((m) => m.parent_id === tieId).sort((a, b) => (a.rubber_no ?? 0) - (b.rubber_no ?? 0));

export function checkOrders(orders: Orders, n: number): string | null {
  for (const side of ['A', 'B'] as const) {
    if (orders[side].length !== n) return `オーダーは${n}試合分必要です`;
    for (let i = 0; i < n; i++) {
      const ps = orders[side][i].map((x) => x.trim()).filter(Boolean);
      if (ps.length === 0) return `${side === 'A' ? 'A' : 'B'}チームの第${i + 1}試合の選手を入力してください`;
    }
  }
  return null;
}

/** オーダーから個別試合を生成(または、まだ始まっていない個別試合のペアを更新)。コートは対戦から引き継ぎ、同コート後続の順番をずらす。 */
export function applyOrders(all: Match[], tie: Match, orders: Orders, entries: Map<string, Entry>): { adds: Match[]; updates: Change[]; error?: string } {
  const n = orders.A.length;
  const err = checkOrders(orders, n);
  if (err) return { adds: [], updates: [], error: err };
  const exist = rubbersOf(all, tie.id);
  if (exist.some((r) => r.status !== 'wait')) return { adds: [], updates: [], error: '試合が始まっているため、オーダーを変更できません' };
  const pair = (names: string[], team: string | null) => {
    const ps = names.map((x) => x.trim()).filter(Boolean);
    return { pair: ps.join('・'), players: ps, affiliation: (team && entries.get(team)?.name) || '' };
  };
  const adds: Match[] = [];
  const updates: Change[] = [{ id: tie.id, patch: { orders } as MatchPatch }];
  for (let i = 0; i < n; i++) {
    const patch: MatchPatch = { pair_a: pair(orders.A[i], tie.entry_a), pair_b: pair(orders.B[i], tie.entry_b) };
    const ex = exist.find((r) => r.rubber_no === i + 1);
    if (ex) updates.push({ id: ex.id, patch });
    else
      adds.push(
        newMatch(tie.tournament_id, {
          category: tie.category, draw: tie.draw, kind: tie.kind, round_no: tie.round_no, slot: i, round_label: `${tie.round_label} 第${i + 1}試合`.trim(),
          parent_id: tie.id, rubber_no: i + 1, entry_a: tie.entry_a, entry_b: tie.entry_b, game_format: tie.game_format, final_points: tie.final_points,
          venue_id: tie.venue_id, court_no: tie.court_no, order_no: tie.order_no != null ? tie.order_no + i : null, ...patch,
        }),
      );
  }
  // 新しく追加した分だけ、同コートの後続試合の順番をずらす
  if (adds.length && tie.court_no != null && tie.order_no != null) {
    all.filter((m) => m.id !== tie.id && !m.parent_id && m.venue_id === tie.venue_id && m.court_no === tie.court_no && (m.order_no ?? 0) > (tie.order_no as number))
      .forEach((m) => updates.push({ id: m.id, patch: { order_no: (m.order_no as number) + adds.length } }));
  }
  return { adds, updates };
}
