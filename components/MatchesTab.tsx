'use client';

import { useMemo, useState } from 'react';
import type { Tournament } from '@/lib/types';
import { autoAssignCourts } from '@/lib/bracket';
import { lineOf, matchResultText, roundTitle, STATUS_LABEL } from '@/lib/matchOps';
import { AffBadge, usePractice } from './AffBadge';
import { affOfSide } from '@/lib/matchOps';
import type { Board } from './useBoard';

const STATUS_CLS = { wait: '', calling: 'badge-call', live: 'badge-live', review: 'badge-draft', done: '' } as const;

export function MatchesTab({ t, board, onOpen }: { t: Tournament; board: Board; onOpen(id: string): void }) {
  const pr = usePractice();
  const [filter, setFilter] = useState<'all' | 'live' | 'todo' | 'done' | 'pending'>('all');
  const pendingBy = useMemo(() => {
    const m = new Map<string, number>();
    board.submissions.filter((s) => s.status === 'pending').forEach((s) => m.set(s.match_id, (m.get(s.match_id) ?? 0) + 1));
    return m;
  }, [board.submissions]);

  if (board.matches.length === 0)
    return <p className="card text-center text-sm text-slate-500">対戦表がまだありません。「エントリー・対戦表」タブでエントリーを登録し、対戦表を作成してください。</p>;

  const autoAssign = () => {
    if (!window.confirm('未終了の試合をコートへ自動で割り当てます(現在の割付は上書きされます)。よろしいですか?')) return;
    const plan = autoAssignCourts(board.matches, t.venues);
    Object.entries(plan).forEach(([id, p]) => void board.patchMatch(id, p));
  };

  const list = board.matches.filter((m) => {
    if (filter === 'live') return m.status === 'live' || m.status === 'review';
    if (filter === 'todo') return (m.status === 'wait' || m.status === 'calling');
    if (filter === 'done') return m.status === 'done';
    if (filter === 'pending') return (pendingBy.get(m.id) ?? 0) > 0;
    return true;
  });
  const rounds = [...new Set(list.map((m) => m.round_no))].sort((a, b) => a - b);
  const pendingTotal = [...pendingBy.values()].reduce((a, b) => a + b, 0);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        {([['all', 'すべて'], ['live', '進行中'], ['todo', '試合前'], ['done', '終了'], ['pending', `選手送信待ち${pendingTotal ? `(${pendingTotal})` : ''}`]] as const).map(([k, l]) => (
          <button key={k} onClick={() => setFilter(k)} aria-pressed={filter === k} className={`min-h-[36px] rounded-full border px-3 text-xs font-bold ${filter === k ? 'border-brand bg-brand text-white' : 'border-slate-300 bg-white text-slate-700'}`}>{l}</button>
        ))}
        <button className="btn btn-sm ml-auto" onClick={autoAssign}>コート自動割当</button>
      </div>

      {rounds.map((r) => (
        <section key={r} className="space-y-2">
          <h2 className="text-sm font-extrabold text-slate-600">{roundTitle(list.find((m) => m.round_no === r)!)}</h2>
          {list.filter((m) => m.round_no === r).map((m) => {
            const line = lineOf(m, board.entryMap);
            const venue = t.venues.find((v) => v.id === m.venue_id);
            const pend = pendingBy.get(m.id) ?? 0;
            return (
              <article key={m.id} className="card space-y-2 py-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`badge ${STATUS_CLS[m.status]}`}>{STATUS_LABEL[m.status]}</span>
                  {pend > 0 && <span className="badge badge-draft">選手送信 {pend}件</span>}
                  <span className="text-xs text-slate-500">{m.round_label || `第${m.round_no}回戦`} #{m.slot + 1}</span>
                  <button className="btn btn-primary btn-sm ml-auto" onClick={() => onOpen(m.id)}>開く</button>
                </div>
                <p className="break-words text-base font-bold">
                  {line.nameA}{pr.on && <> <AffBadge aff={affOfSide(m, 'A', board.entryMap)} home={pr.home} /></>} <span className="text-slate-400">vs</span> {line.nameB}{pr.on && <> <AffBadge aff={affOfSide(m, 'B', board.entryMap)} home={pr.home} /></>}
                </p>
                {(m.status === 'live' || m.status === 'review') && (
                  <p className="text-sm text-slate-700">ゲーム {line.gamesA}-{line.gamesB}(現在 {line.labelA}-{line.labelB})</p>
                )}
                {m.status === 'done' && <p className="text-sm font-semibold text-emerald-700">結果 {matchResultText(m)}</p>}
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <label className="sr-only" htmlFor={`v-${m.id}`}>会場</label>
                  <select id={`v-${m.id}`} className="input w-auto min-w-[8rem] !min-h-[36px] !py-1 text-sm" value={m.venue_id ?? ''} onChange={(e) => void board.patchMatch(m.id, { venue_id: e.target.value || null, court_no: e.target.value ? m.court_no ?? 1 : null })}>
                    <option value="">会場未定</option>
                    {t.venues.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
                  </select>
                  <label className="sr-only" htmlFor={`c-${m.id}`}>コート</label>
                  <select id={`c-${m.id}`} className="input w-auto !min-h-[36px] !py-1 text-sm" disabled={!venue} value={m.court_no ?? ''} onChange={(e) => void board.patchMatch(m.id, { court_no: e.target.value ? Number(e.target.value) : null })}>
                    <option value="">コート</option>
                    {Array.from({ length: venue?.courts ?? 0 }, (_, i) => <option key={i} value={i + 1}>第{i + 1}コート</option>)}
                  </select>
                  <label className="flex items-center gap-1 text-xs text-slate-500">試合順
                    <input type="number" min={1} className="input w-16 !min-h-[36px] !py-1 text-sm" value={m.order_no ?? ''} onChange={(e) => void board.patchMatch(m.id, { order_no: e.target.value ? Number(e.target.value) : null })} />
                  </label>
                </div>
              </article>
            );
          })}
        </section>
      ))}
      {list.length === 0 && <p className="text-center text-sm text-slate-500">該当する試合はありません。</p>}
    </div>
  );
}
