// 試合結果CSV(種別・ラウンド・ペア名・スコア・終了理由[棄権は「R」]・時刻)
import { isRetire, type FinishReason } from './tennisEngine';
import { nameOfSide, roundTitle, type EntryMap } from './matchOps';
import { rubberLabelOf, rubberLabels, formatOf } from './team';
import type { Match, Tournament } from './types';

const esc = (v: string | number | null | undefined): string => {
  const s = v == null ? '' : String(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** 終了理由の表示(棄権系はすべて「R」) */
export const reasonCode = (r: FinishReason, status: string): string => (status !== 'done' ? '' : isRetire(r) ? 'R' : r === 'dq' ? 'DQ' : '');

export const CSV_HEAD = ['種別', 'ドロー', 'ラウンド', '試合', 'コート', '順番', 'A(ペア名)', 'B(ペア名)', 'スコアA', 'スコアB', '勝者', '終了理由', 'メモ', '開始', '終了', '状態'];

export function resultsCsv(t: Tournament, matches: Match[], map: EntryMap): string {
  const labels = rubberLabels(formatOf(t.settings));
  const sorted = matches.filter((m) => !m.bye).sort((a, b) => (a.day_no ?? 1) - (b.day_no ?? 1) || (a.court_no ?? 99) - (b.court_no ?? 99) || (a.order_no ?? 9999) - (b.order_no ?? 9999) || a.round_no - b.round_no || a.slot - b.slot);
  const rows = sorted.map((m) => {
    const win = m.winner_entry_id ? (m.winner_entry_id === m.entry_a ? nameOfSide(m, 'A', map) : nameOfSide(m, 'B', map)) : '';
    const rub = m.parent_id ? rubberLabelOf(m, labels) : t.kind === 'team' ? '団体' : '';
    return [m.category, m.draw, roundTitle(m), rub, m.court_no ?? '', m.order_no ?? '', nameOfSide(m, 'A', map), nameOfSide(m, 'B', map), m.status === 'wait' ? '' : m.games_a, m.status === 'wait' ? '' : m.games_b, win, reasonCode(m.finish_reason, m.status), m.finish_note ?? '', m.start_time, m.end_time, m.status].map(esc).join(',');
  });
  return '\uFEFF' + [CSV_HEAD.join(','), ...rows].join('\r\n');
}

export function downloadCsv(name: string, csv: string): void {
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
