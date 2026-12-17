'use client';

import { useMemo, useState } from 'react';
import type { Favorites } from '@/lib/favorites';
import { isFavMatch } from '@/lib/favorites';
import { affOfSide, matchResultText, nameOfSide, roundTitle, STATUS_LABEL, type EntryMap } from '@/lib/matchOps';
import type { Entry, Match, Tournament } from '@/lib/types';
import { FavStar, StatusBadge } from './MatchCard';

type Status = 'all' | 'wait' | 'live' | 'done';

/** 試合一覧: 種別タブ・検索・フィルター・ペア/選手別の戦績アコーディオン */
export function MatchListView({ t, matches, entries, map, fav, onOpen, onDetail }: { t: Tournament; matches: Match[]; entries: Entry[]; map: EntryMap; fav: Favorites; onOpen(m: Match): void; onDetail(m: Match): void }) {
  const team = t.kind === 'team';
  const base = useMemo(() => matches.filter((m) => !m.parent_id && !m.bye), [matches]);
  const cats = useMemo(() => [...new Set(base.map((m) => m.category))].sort(), [base]);
  const [cat, setCat] = useState('all');
  const [q, setQ] = useState('');
  const [favOnly, setFavOnly] = useState(false);
  const [status, setStatus] = useState<Status>('all');
  const [day, setDay] = useState('all');
  const [venue, setVenue] = useState('all');
  const days = useMemo(() => [...new Set(base.map((m) => m.day_no))].sort((a, b) => a - b), [base]);

  const filtered = useMemo(() => {
    const kw = q.trim().toLowerCase().replace(/[\s　]/g, '');
    return base.filter((m) => {
      if (cat !== 'all' && m.category !== cat) return false;
      if (favOnly && !isFavMatch(fav, m)) return false;
      if (status === 'wait' && m.status !== 'wait') return false;
      if (status === 'live' && m.status !== 'live' && m.status !== 'review') return false;
      if (status === 'done' && m.status !== 'done') return false;
      if (day !== 'all' && String(m.day_no) !== day) return false;
      if (venue !== 'all' && m.venue_id !== venue) return false;
      if (kw) {
        const hay = [m.entry_a, m.entry_b].flatMap((id) => {
          const e = id ? map.get(id) : undefined;
          return e ? [e.name, e.affiliation, ...e.players] : [];
        }).join(' ').toLowerCase().replace(/[\s　]/g, '');
        if (!hay.includes(kw)) return false;
      }
      return true;
    });
  }, [base, cat, favOnly, status, day, venue, q, fav, map]);

  // ペア/選手ごとの戦績
  const groups = useMemo(() => {
    const by = new Map<string, Match[]>();
    filtered.forEach((m) => [m.entry_a, m.entry_b].forEach((id) => id && by.set(id, [...(by.get(id) ?? []), m])));
    const order = new Map(entries.map((e, i) => [e.id, i]));
    const kw = q.trim().toLowerCase().replace(/[\s\u3000]/g, '');
    const mine = (id: string) => {
      const e = map.get(id);
      return !kw || (!!e && [e.name, e.affiliation, ...e.players].join(' ').toLowerCase().replace(/[\s\u3000]/g, '').includes(kw));
    };
    return [...by.entries()].filter(([id]) => mine(id)).sort((a, b) => (order.get(a[0]) ?? 0) - (order.get(b[0]) ?? 0));
  }, [filtered, entries, q, map]);

  const chip = (on: boolean) => `min-h-[36px] rounded-full border px-3 text-xs font-bold ${on ? 'border-brand bg-brand text-white' : 'border-slate-300 bg-white text-slate-700'}`;

  return (
    <section className="space-y-3" aria-label="試合一覧">
      {cats.length > 1 && (
        <div className="flex gap-1.5 overflow-x-auto pb-1" role="tablist" aria-label="種別">
          {[['all', 'すべて'], ...cats.map((c) => [c, c || '種別なし'])].map(([k, l]) => (
            <button key={k} role="tab" aria-selected={cat === k} onClick={() => setCat(k)} className={`shrink-0 ${chip(cat === k)}`}>{l}</button>
          ))}
        </div>
      )}
      <input className="input" type="search" placeholder="選手名・ペア名・所属で検索" value={q} onChange={(e) => setQ(e.target.value)} aria-label="検索" />
      <div className="flex flex-wrap items-center gap-1.5">
        <button className={chip(favOnly)} aria-pressed={favOnly} onClick={() => setFavOnly((v) => !v)}>★ お気に入りのみ</button>
        {([['all', 'すべて'], ['live', '試合中'], ['wait', '試合前'], ['done', '終了']] as const).map(([k, l]) => (
          <button key={k} className={chip(status === k)} aria-pressed={status === k} onClick={() => setStatus(k)}>{l}</button>
        ))}
        {days.length > 1 && (
          <select className="input w-auto !min-h-[36px] !py-1 text-xs" value={day} onChange={(e) => setDay(e.target.value)} aria-label="日付">
            <option value="all">全日程</option>
            {days.map((d) => <option key={d} value={d}>{d}日目</option>)}
          </select>
        )}
        {t.venues.length > 1 && (
          <select className="input w-auto !min-h-[36px] !py-1 text-xs" value={venue} onChange={(e) => setVenue(e.target.value)} aria-label="会場">
            <option value="all">全会場</option>
            {t.venues.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
          </select>
        )}
      </div>
      <p className="text-xs text-slate-500">{groups.length}{team ? 'チーム' : '組'} / {filtered.length}試合</p>

      {groups.length === 0 && <p className="card text-center text-sm text-slate-500">該当する試合がありません。</p>}
      {groups.map(([id, ms]) => {
        const e = map.get(id);
        if (!e) return null;
        const done = ms.filter((m) => m.status === 'done' && m.winner_entry_id);
        const wins = done.filter((m) => m.winner_entry_id === id).length;
        const sorted = [...ms].sort((a, b) => a.round_no - b.round_no || a.slot - b.slot);
        return (
          <details key={id} className="card !p-0" data-testid="entry-accordion">
            <summary className="flex cursor-pointer items-center gap-2 p-3">
              <span className="min-w-0 flex-1">
                <span className="block truncate font-bold">{e.name}</span>
                <span className="block truncate text-xs text-slate-500">{e.affiliation || '所属なし'}{e.category ? ` / ${e.category}` : ''}</span>
              </span>
              <span className="shrink-0 text-xs text-slate-600">{ms.length}試合{done.length ? ` ${wins}勝${done.length - wins}敗` : ''}</span>
              <FavStar on={fav.entries.has(id)} onToggle={() => fav.toggleEntry(id)} label={e.name} />
            </summary>
            <ul className="divide-y divide-slate-100 border-t border-slate-100">
              {sorted.map((m) => {
                const mine = m.entry_a === id ? 'A' : 'B';
                const opp = mine === 'A' ? 'B' : 'A';
                const venueName = t.venues.find((v) => v.id === m.venue_id)?.name;
                const won = m.status === 'done' && m.winner_entry_id ? m.winner_entry_id === id : null;
                const my = mine === 'A' ? m.games_a : m.games_b;
                const their = mine === 'A' ? m.games_b : m.games_a;
                return (
                  <li key={m.id} className="space-y-1 p-3 text-sm">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <StatusBadge m={m} />
                      <span className="text-xs text-slate-500">{m.draw ? `${m.draw} ` : ''}{roundTitle(m)}</span>
                      <span className="text-xs text-slate-500">{t.held_on.replaceAll('-', '/')}{m.day_no > 1 ? ` ${m.day_no}日目` : ''}</span>
                      <span className="text-xs text-slate-500">{venueName ?? ''}{m.court_no ? ` コート${m.court_no}` : ''}</span>
                      <span className="ml-auto"><FavStar on={fav.matches.has(m.id)} onToggle={() => fav.toggleMatch(m.id)} label="この試合" /></span>
                    </div>
                    <button className="block w-full text-left" onClick={() => onOpen(m)}>
                      <span className="font-semibold">vs {nameOfSide(m, opp, map)}</span>
                      {affOfSide(m, opp, map) && <span className="text-xs text-slate-500"> ({affOfSide(m, opp, map)})</span>}
                      {m.status !== 'wait' && <span className="ml-2 font-extrabold tabular-nums">{my}-{their}</span>}
                      {won !== null && <span className={`ml-2 text-xs font-bold ${won ? 'text-emerald-700' : 'text-slate-500'}`}>{won ? '勝ち' : '負け'}</span>}
                      {m.status === 'done' && m.finish_reason !== 'normal' && <span className="ml-1 text-xs text-slate-500">{matchResultText(m)}</span>}
                    </button>
                    <button className="text-sm font-bold text-brand underline" onClick={() => onDetail(m)}>詳細を見る →</button>
                    <span className="sr-only">{STATUS_LABEL[m.status]}</span>
                  </li>
                );
              })}
            </ul>
          </details>
        );
      })}
    </section>
  );
}
