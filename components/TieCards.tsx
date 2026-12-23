'use client';

import { affOfSide, nameOfSide, STATUS_LABEL, type EntryMap } from '@/lib/matchOps';
import type { Favorites } from '@/lib/favorites';
import type { Match } from '@/lib/types';
import { FavStar, RChip } from './MatchCard';

/** 対戦ごとの色(背景 / 内側) */
export const TONES: { bg: string; inner: string }[] = [
  { bg: '#fde2ee', inner: '#fff8fb' },
  { bg: '#fbeedd', inner: '#fffbf6' },
  { bg: '#fdf1c4', inner: '#fffdf2' },
  { bg: '#fddede', inner: '#fff8f8' },
  { bg: '#d3f3ef', inner: '#f7fefd' },
  { bg: '#d9e8fd', inner: '#f7faff' },
  { bg: '#e4defa', inner: '#faf8ff' },
  { bg: '#d6f1fb', inner: '#f6fcff' },
];

/** 対戦(親)の並び順から色番号を決める: リーグ・ラウンド・スロット順 */
export function toneIndexes(matches: Match[]): Map<string, number> {
  const ties = matches.filter((m) => !m.parent_id).sort((a, b) => a.category.localeCompare(b.category) || a.draw.localeCompare(b.draw, 'ja', { numeric: true }) || a.round_no - b.round_no || a.slot - b.slot);
  return new Map(ties.map((m, i) => [m.id, i % TONES.length]));
}

export function teamNos(map: EntryMap): Map<string, number> {
  return new Map([...map.keys()].map((k, i) => [k, i + 1]));
}

/** 団体戦の進行表カード: 個別試合(D1/S1/D2…)または、オーダー前の対戦。対戦ごとに色分け。 */
export function RubberCard({ m, tie, map, nos, tone, label, fav, onOpen, compact }: { m: Match; tie?: Match; map: EntryMap; nos: Map<string, number>; tone: number; label: string; fav: Favorites | null; onOpen(m: Match): void; compact?: boolean }) {
  const c = TONES[tone % TONES.length];
  const on = fav ? fav.matches.has(m.id) : false;
  const row = (side: 'A' | 'B') => {
    const id = side === 'A' ? m.entry_a : m.entry_b;
    const pair = side === 'A' ? m.pair_a : m.pair_b;
    const games = side === 'A' ? m.games_a : m.games_b;
    const win = m.status === 'done' && !!id && m.winner_entry_id === id;
    const team = id ? map.get(id)?.name ?? '' : '';
    const players = pair ? pair.players.join(' / ') : compact ? '' : affOfSide(m, side, map);
    return (
      <div key={side} className="flex items-center gap-2">
        <span className="w-4 shrink-0 text-right text-sm text-slate-500">{id ? nos.get(id) ?? '' : ''}</span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-extrabold leading-tight">{m.parent_id ? team || nameOfSide(m, side, map) : nameOfSide(m, side, map)}</span>
          {players && <span className="block truncate text-[11px] leading-tight text-slate-500">{players}</span>}
        </span>
        <RChip m={m} win={win} />
        {m.status !== 'wait' && m.status !== 'calling' && <span className={`grid h-8 w-9 shrink-0 place-items-center rounded-md text-base font-extrabold tabular-nums ${win ? 'bg-red-100 text-red-600' : 'bg-slate-200/80 text-slate-800'}`}>{games}</span>}
      </div>
    );
  };
  const kind = m.parent_id ? label : 'オーダー待ち';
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
      aria-label={`${nameOfSide(m, 'A', map)} 対 ${nameOfSide(m, 'B', map)} の試合詳細を開く`}
      className="cursor-pointer rounded-2xl p-2.5 text-left shadow-sm"
      style={{ background: c.bg }}
      data-tone={tone}
    >
      <div className="mb-1 flex items-center gap-2">
        <span className={`rounded px-2 py-0.5 text-xs font-extrabold ${m.status === 'calling' ? 'animate-pulse bg-orange-500 text-white' : 'bg-white/80'}`}>{STATUS_LABEL[m.status]}{m.category ? ` ・${m.category}` : ''}</span>
        <span className="flex-1" />
        {fav && <FavStar on={on} onToggle={() => fav.toggleMatch(m.id)} label="この試合" />}
      </div>
      <div className="mb-1.5 flex items-center justify-between gap-2 text-xs text-slate-600">
        <span className="truncate">{(tie ?? m).draw || (tie ?? m).round_label}</span>
        <span className="shrink-0 rounded-full bg-white/80 px-2 py-0.5 text-xs font-bold text-slate-700">{kind}</span>
      </div>
      <div className="space-y-1.5 rounded-xl p-2" style={{ background: c.inner }}>{row('A')}{row('B')}</div>
    </article>
  );
}
