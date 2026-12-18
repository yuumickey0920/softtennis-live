'use client';

import { useMemo, useState } from 'react';
import type { Favorites } from '@/lib/favorites';
import type { EntryMap } from '@/lib/matchOps';
import { courtCols, gridRowCount, oopOf, queues, scheduleMatches, unassigned } from '@/lib/oop';
import type { Match, Tournament } from '@/lib/types';
import { rubberLabelOf, rubberLabels, formatOf } from '@/lib/team';
import { MatchCard } from './MatchCard';
import { RubberCard, teamNos, toneIndexes } from './TieCards';

type Mode = 'order' | 'court';

/** 進行表: 横=コート / 縦=進行順。ヘッダー行と左端の順番列は sticky。上下左右スクロール。 */
export function ScheduleGrid({ t, matches: allMatches, map, fav, onOpen }: { t: Tournament; matches: Match[]; map: EntryMap; fav: Favorites | null; onOpen(m: Match): void }) {
  const dayList = useMemo(() => [...new Set(allMatches.map((m) => m.day_no ?? 1))].sort((a, b) => a - b), [allMatches]);
  const [day, setDay] = useState(0);
  const curDay = dayList.includes(day) ? day : dayList[0] ?? 1;
  const matches = useMemo(() => (dayList.length > 1 ? allMatches.filter((m) => (m.day_no ?? 1) === curDay) : allMatches), [allMatches, dayList, curDay]);
  const [showDone, setShowDone] = useState(false);
  const [mode, setMode] = useState<Mode>('order');
  const [menu, setMenu] = useState(false);
  const cols = useMemo(() => courtCols(t), [t]);
  const sm = useMemo(() => scheduleMatches(matches), [matches]);
  const q = useMemo(() => queues(sm, cols, { showDone }), [sm, cols, showDone]);
  const rows = gridRowCount(q);
  const loose = useMemo(() => unassigned(sm, cols, { showDone }), [sm, cols, showDone]);
  const colW = 'minmax(220px, 1fr)';
  const team = t.kind === 'team';
  const tones = useMemo(() => toneIndexes(matches), [matches]);
  const nos = useMemo(() => teamNos(map), [map]);
  const labels = rubberLabels(formatOf(t.settings));
  const card = (m: Match) =>
    team ? (
      <RubberCard m={m} tie={m.parent_id ? matches.find((x) => x.id === m.parent_id) : undefined} map={map} nos={nos} tone={tones.get(m.parent_id ?? m.id) ?? 0} label={rubberLabelOf(m, labels)} fav={fav} onOpen={onOpen} compact />
    ) : (
      <MatchCard m={m} map={map} fav={fav} onOpen={onOpen} compact />
    );

  return (
    <section className="space-y-2" aria-label="進行表">
      <div className="relative flex items-center justify-between gap-2">
        <h2 className="text-base font-extrabold">進行表</h2>
        <button className="btn btn-sm" aria-expanded={menu} onClick={() => setMenu((v) => !v)}>表示設定 ▾</button>
        {menu && (
          <div className="absolute right-0 top-full z-30 mt-1 w-64 space-y-3 rounded-xl border border-slate-200 bg-white p-3 shadow-lg" role="menu">
            <label className="flex items-center justify-between gap-3 text-sm font-semibold">
              終了済みを表示
              <input type="checkbox" role="switch" className="h-5 w-5" checked={showDone} onChange={(e) => setShowDone(e.target.checked)} />
            </label>
            <fieldset>
              <legend className="mb-1 text-xs font-bold text-slate-500">表示順</legend>
              <div className="grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1">
                {([['order', '試合順'], ['court', 'コート順']] as const).map(([k, l]) => (
                  <button key={k} aria-pressed={mode === k} onClick={() => setMode(k)} className={`min-h-[36px] rounded-md text-sm font-bold ${mode === k ? 'bg-white text-brand shadow' : 'text-slate-500'}`}>{l}</button>
                ))}
              </div>
            </fieldset>
            <button className="btn btn-sm w-full" onClick={() => setMenu(false)}>閉じる</button>
          </div>
        )}
      </div>
      {dayList.length > 1 && (
        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="開催日">
          {dayList.map((d) => (
            <button key={d} role="tab" aria-selected={curDay === d} onClick={() => setDay(d)} className={`min-h-[36px] rounded-full border px-4 text-sm font-bold ${curDay === d ? 'border-brand bg-brand text-white' : 'border-slate-300 bg-white text-slate-700'}`}>{d}日目</button>
          ))}
        </div>
      )}
      <p className="text-xs text-slate-500">{showDone ? '終了済みも表示中' : '進行中・待機中を優先表示(終了済みは非表示)'}・{mode === 'order' ? '試合順(横=コート、縦=進行順)' : 'コート順(コートごとに横へ並べて表示)'}</p>

      {rows === 0 && loose.length === 0 ? (
        <p className="card text-center text-sm text-slate-500">表示できる試合がありません。{!showDone && '「表示設定」で終了済みを表示できます。'}</p>
      ) : mode === 'order' ? (
        <div className="max-h-[72vh] overflow-auto rounded-2xl border border-slate-200 bg-white" data-testid="schedule-grid">
          <div className="grid min-w-max" style={{ gridTemplateColumns: `3rem repeat(${cols.length}, ${colW})` }}>
            <div className="sticky left-0 top-0 z-20 border-b border-r border-slate-700 bg-slate-800 p-1 text-center text-sm font-extrabold text-white">#</div>
            {cols.map((c) => {
              const o = oopOf(q.get(c.key) ?? []);
              return (
                <div key={c.key} className="sticky top-0 z-10 border-b border-r border-slate-700 bg-slate-800 p-2 text-center">
                  <p className="text-base font-extrabold text-white">{c.label}</p>
                  <p className="text-[10px] text-slate-300">{o.now ? '試合中' : o.next ? '次の試合待ち' : '空き'}</p>
                </div>
              );
            })}
            {Array.from({ length: rows }, (_, r) => (
              <div key={`row-${r}`} className="contents">
                <div className="sticky left-0 z-10 grid place-items-center border-b border-r border-slate-700 bg-slate-800 text-base font-extrabold text-white">{r + 1}</div>
                {cols.map((c) => {
                  const m = q.get(c.key)?.[r];
                  return (
                    <div key={c.key + r} className="min-h-[72px] border-b border-r border-slate-200 p-1.5">
                      {m && card(m)}
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="max-h-[72vh] overflow-auto rounded-2xl border border-slate-200 bg-white" data-testid="schedule-grid-court">
          <div className="min-w-max">
            {cols.map((c) => (
              <div key={c.key} className="flex items-stretch border-b border-slate-200">
                <div className="sticky left-0 z-10 flex w-24 shrink-0 items-center border-r border-slate-700 bg-slate-800 p-2 text-sm font-extrabold text-white">{c.label}</div>
                <div className="flex gap-2 p-2">
                  {(q.get(c.key) ?? []).map((m, i) => (
                    <div key={m.id} className="w-52 shrink-0">
                      <p className="mb-0.5 text-[10px] font-bold text-slate-500">{i + 1}番目</p>
                      {card(m)}
                    </div>
                  ))}
                  {(q.get(c.key) ?? []).length === 0 && <p className="self-center px-2 text-xs text-slate-400">試合なし</p>}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {loose.length > 0 && (
        <details className="card">
          <summary className="cursor-pointer text-sm font-bold">コート未割当の試合({loose.length})</summary>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            {loose.map((m) => <div key={m.id}>{card(m)}</div>)}
          </div>
        </details>
      )}
    </section>
  );
}
