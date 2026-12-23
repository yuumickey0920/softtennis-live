'use client';

import { useEffect } from 'react';
import { rubberLabelOf, rubbersOf } from '@/lib/team';
import { nameOfSide, STATUS_LABEL, type EntryMap } from '@/lib/matchOps';
import type { Favorites } from '@/lib/favorites';
import type { Match } from '@/lib/types';
import { FavStar } from './MatchCard';

function scoreText(r: Match): React.ReactNode {
  if ((r.status === 'wait' || r.status === 'calling')) return <span className="text-slate-400">-</span>;
  const fin = r.games.find((g) => g.final);
  const lose = fin ? Math.min(fin.a, fin.b) : null;
  const a = r.games_a;
  const b = r.games_b;
  return (
    <>
      <span className={a > b ? 'text-3xl' : 'text-2xl'}>{a}</span>-<span className={b > a ? 'text-3xl' : 'text-2xl'}>{b}</span>
      {lose !== null && <span className="text-xl">({lose})</span>}
    </>
  );
}

/** 団体戦の対戦結果: チームのスコアと、各試合(D1/S1/D2…)の結果。各試合から詳細へ。 */
export function TieModal({ tie, all, map, nos, labels, fav, onClose, onDetail, children }: { tie: Match; all: Match[]; map: EntryMap; nos: Map<string, number>; labels: string[]; fav: Favorites | null; onClose(): void; onDetail(m: Match): void; children?: React.ReactNode }) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [onClose]);
  const rs = rubbersOf(all, tie.id);
  const nameA = nameOfSide(tie, 'A', map);
  const nameB = nameOfSide(tie, 'B', map);
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label="対戦結果" className="max-h-[90vh] w-full max-w-2xl space-y-3 overflow-y-auto rounded-t-2xl bg-white p-4 shadow-xl sm:rounded-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex justify-end"><button className="btn btn-sm" onClick={onClose} aria-label="閉じる">✕</button></div>
        <div className="rounded-2xl border border-slate-200 p-3">
          <p className="mb-2 flex flex-wrap items-center gap-1.5 text-xs text-slate-600">
            <span>{tie.category}</span><span>・</span><span>{tie.draw || tie.round_label}</span><span className="rounded-full border border-slate-300 px-2 py-0.5 font-bold">{STATUS_LABEL[tie.status]}</span>
          </p>
          <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2" data-testid="tie-header">
            <p className="flex items-center gap-2 text-sm font-extrabold sm:text-base"><span className="rounded bg-slate-100 px-1.5 text-xs font-normal">{tie.entry_a ? nos.get(tie.entry_a) : ''}</span>{nameA}</p>
            <p className="text-3xl font-extrabold tabular-nums">{tie.games_a}<span className="mx-1 text-xl">-</span>{tie.games_b}</p>
            <p className="flex items-center justify-end gap-2 text-right text-sm font-extrabold sm:text-base">{nameB}<span className="rounded bg-slate-100 px-1.5 text-xs font-normal">{tie.entry_b ? nos.get(tie.entry_b) : ''}</span></p>
          </div>
        </div>
        {rs.length === 0 && <p className="rounded-xl bg-slate-50 p-4 text-center text-sm text-slate-500">オーダー交換が完了すると、各試合が表示されます。</p>}
        {rs.map((r) => (
          <div key={r.id} className="rounded-2xl border border-slate-200 p-3" data-testid="rubber-row">
            <div className="mb-2 flex items-center gap-2 text-xs">
              <span className="rounded-full bg-slate-100 px-2.5 py-1 text-sm font-extrabold">{rubberLabelOf(r, labels)}</span>
              <span className="text-slate-600">{tie.draw}</span>
              <span className="ml-auto rounded-full bg-slate-100 px-2 py-0.5 font-bold">{STATUS_LABEL[r.status]}</span>
            </div>
            <div className="grid grid-cols-[1fr_auto_1fr_auto] items-center gap-2">
              <p className="text-center text-sm leading-snug">{(r.pair_a?.players ?? [nameOfSide(r, 'A', map)]).map((p, i) => <span key={i} className="block">{p}</span>)}</p>
              <p className="min-w-[7.5rem] rounded-lg border border-slate-200 py-2 text-center font-extrabold tabular-nums">{scoreText(r)}</p>
              <p className="text-center text-sm leading-snug">{(r.pair_b?.players ?? [nameOfSide(r, 'B', map)]).map((p, i) => <span key={i} className="block">{p}</span>)}</p>
              {fav && <FavStar on={fav.matches.has(r.id)} onToggle={() => fav.toggleMatch(r.id)} label="この試合" />}
            </div>
            <button className="mt-1 block w-full text-right text-sm font-extrabold" onClick={() => onDetail(r)}>詳細を見る →</button>
          </div>
        ))}
        {children}
      </div>
    </div>
  );
}
