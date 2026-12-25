'use client';

import { affOfSide, lineOf, matchResultText, roundTitle, STATUS_LABEL, type EntryMap } from '@/lib/matchOps';
import type { Favorites } from '@/lib/favorites';
import { isRetire } from '@/lib/tennisEngine';
import { AffBadge, usePractice } from './AffBadge';
import type { Match } from '@/lib/types';

/** 棄権(R)した側に付ける「R」の印。画面上の棄権表記はすべてこれに統一 */
export function RChip({ m, win }: { m: Match; win: boolean }) {
  if (m.status !== 'done' || !isRetire(m.finish_reason) || win) return null;
  return <span className="shrink-0 rounded bg-red-600 px-1 text-[10px] font-extrabold leading-4 text-white" title="棄権" data-testid="r-chip">R</span>;
}

export function StatusBadge({ m }: { m: Match }) {
  const tone = m.status === 'calling' ? 'animate-pulse border-orange-600 bg-orange-500 text-white' : m.status === 'live' ? 'border-emerald-500 bg-emerald-50 text-emerald-800' : m.status === 'review' ? 'border-amber-500 bg-amber-50 text-amber-800' : 'border-brand bg-brand-light text-brand-dark';
  return <span className={`inline-flex items-center border-l-4 px-2 py-0.5 text-xs font-extrabold ${tone}`}>{STATUS_LABEL[m.status]}</span>;
}

export function FavStar({ on, onToggle, label }: { on: boolean; onToggle(): void; label: string }) {
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onToggle();
      }}
      aria-pressed={on}
      aria-label={`${label}をお気に入り${on ? 'から外す' : 'に追加'}`}
      className={`grid h-9 w-9 shrink-0 place-items-center rounded-full text-xl ${on ? 'text-amber-500' : 'text-slate-300'}`}
    >
      {on ? '★' : '☆'}
    </button>
  );
}

/** 進行表・一覧・ドロー共通の試合カード */
export function MatchCard({ m, map, fav, onOpen, compact, showCourt }: { m: Match; map: EntryMap; fav: Favorites | null; onOpen(m: Match): void; compact?: boolean; showCourt?: boolean }) {
  const pr = usePractice();
  const l = lineOf(m, map);
  const active = m.status === 'live' || m.status === 'review';
  const winA = m.status === 'done' && !!m.winner_entry_id && m.winner_entry_id === m.entry_a;
  const winB = m.status === 'done' && !!m.winner_entry_id && m.winner_entry_id === m.entry_b;
  const on = fav ? fav.matches.has(m.id) : false;
  const row = (side: 'A' | 'B', name: string, games: number, label: string, win: boolean) => (
    <div className={`flex items-center gap-1.5 ${win ? 'font-extrabold' : ''}`}>
      <span className="w-2.5 shrink-0 text-amber-500" aria-hidden>{l.server === side ? '●' : ''}</span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm leading-tight">{name}</span>
        {pr.on && affOfSide(m, side, map) && <AffBadge aff={affOfSide(m, side, map)} home={pr.home} />}
        {!pr.on && !compact && affOfSide(m, side, map) && <span className="block truncate text-[11px] font-normal leading-tight text-slate-500">{affOfSide(m, side, map)}</span>}
      </span>
      <RChip m={m} win={win} />
      {m.status !== 'wait' && m.status !== 'calling' && <span className={`grid h-7 w-8 place-items-center rounded-md text-base font-extrabold tabular-nums ${win ? 'bg-red-100 text-red-600' : 'bg-slate-200/80 text-slate-800'}`}>{games}</span>}
      {active && <span className="w-9 text-center text-sm font-bold tabular-nums text-brand-dark">{label}</span>}
    </div>
  );
  return (
    <article
      role="button"
      tabIndex={0}
      onClick={() => onOpen(m)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onOpen(m);
        }
      }}
      aria-label={`${l.nameA} 対 ${l.nameB} の試合詳細を開く`}
      className={`cursor-pointer rounded-2xl border bg-slate-100 p-2.5 text-left hover:border-brand ${m.status === 'live' ? 'border-emerald-400' : m.status === 'done' ? 'border-transparent opacity-90' : 'border-transparent'}`}
    >
      <div className="mb-1 flex items-center gap-1.5">
        <StatusBadge m={m} />
        {m.category && <span className="text-xs font-bold text-slate-700">・{m.category}</span>}
        <span className="min-w-0 flex-1 truncate text-[11px] text-slate-500">
          {m.draw ? `${m.draw} ` : ''}{roundTitle(m)} #{m.slot + 1}
          {showCourt && m.court_no ? ` / コート${m.court_no}` : ''}
        </span>
        {fav && <FavStar on={on} onToggle={() => fav.toggleMatch(m.id)} label="この試合" />}
      </div>
      {row('A', l.nameA, l.gamesA, l.labelA, winA)}
      {row('B', l.nameB, l.gamesB, l.labelB, winB)}
      {m.status === 'done' && <p className="mt-0.5 text-[11px] text-slate-500">結果 {matchResultText(m)}</p>}
      {active && l.isFinal && <p className="mt-0.5 text-[11px] font-bold text-amber-700">ファイナルゲーム</p>}
    </article>
  );
}
