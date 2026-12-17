'use client';

import { affOfSide, lineOf, matchResultText, roundTitle, STATUS_LABEL, type EntryMap } from '@/lib/matchOps';
import type { Favorites } from '@/lib/favorites';
import type { Match } from '@/lib/types';

export function StatusBadge({ m }: { m: Match }) {
  const cls = m.status === 'live' ? 'badge-live' : m.status === 'review' ? 'badge-draft' : '';
  return <span className={`badge ${cls}`}>{STATUS_LABEL[m.status]}</span>;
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
        {!compact && affOfSide(m, side, map) && <span className="block truncate text-[11px] font-normal leading-tight text-slate-500">{affOfSide(m, side, map)}</span>}
      </span>
      {m.status !== 'wait' && <span className="w-6 text-center text-base font-extrabold tabular-nums">{games}</span>}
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
      className={`cursor-pointer rounded-xl border bg-white p-2 text-left shadow-sm hover:border-brand ${m.status === 'live' ? 'border-emerald-400' : 'border-slate-200'}`}
    >
      <div className="mb-1 flex items-center gap-1.5">
        <StatusBadge m={m} />
        {m.category && <span className="badge">{m.category}</span>}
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
