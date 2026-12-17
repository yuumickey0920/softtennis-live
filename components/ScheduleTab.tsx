'use client';

import { useMemo, useState } from 'react';
import type { Repository } from '@/lib/repository';
import type { SchedulePattern, Tournament } from '@/lib/types';
import { autoAssignCourts } from '@/lib/bracket';
import { lineOf } from '@/lib/matchOps';
import { compactChanges, courtCols, moveChanges, moveToCourt, oopOf, patternChanges, queues, scheduleMatches, snapshotPattern, unassigned } from '@/lib/oop';
import { shortId } from '@/lib/ids';
import { normalizeInput } from '@/lib/tournament';
import { MatchModal } from './MatchModal';
import { ScheduleGrid } from './ScheduleGrid';
import type { Board } from './useBoard';

/** 運営: 進行表(OOP)。コート数・割当・進行順の変更、晴天/雨天パターンのワンタップ切替。変更はゲストサイトへ自動同期。 */
export function ScheduleTab({ repo, t, board, onChanged, onOpenMatch, onAnalytics }: { repo: Repository; t: Tournament; board: Board; onChanged(t: Tournament): void; onOpenMatch(id: string): void; onAnalytics(id: string): void }) {
  const [modalId, setModalId] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [newName, setNewName] = useState('');
  const patterns = t.settings.patterns ?? [];
  const active = t.settings.schedule_pattern ?? '';
  const cols = useMemo(() => courtCols(t), [t]);
  const sm = useMemo(() => scheduleMatches(board.matches), [board.matches]);
  const q = useMemo(() => queues(sm, cols, { showDone: false }), [sm, cols]);
  const loose = useMemo(() => unassigned(sm, cols, { showDone: false }), [sm, cols]);
  const modal = modalId ? board.matches.find((m) => m.id === modalId) : undefined;

  const run = async (fn: () => Promise<string | void>) => {
    setMsg(null);
    try {
      const r = await fn();
      if (r) setMsg({ ok: true, text: r });
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : String(e) });
    }
  };
  const apply = async (changes: { id: string; patch: Parameters<Board['patchMatch']>[1] }[]) => {
    for (const c of changes) await board.patchMatch(c.id, c.patch);
  };
  const savePatterns = async (next: SchedulePattern[], activeId: string) => {
    onChanged(await repo.updateSettings(t.id, { ...t.settings, patterns: next, schedule_pattern: activeId }));
  };

  const applyPattern = (p: SchedulePattern) =>
    run(async () => {
      const ch = patternChanges(board.matches, p, t);
      await apply(ch);
      await savePatterns(patterns, p.id);
      return `「${p.name}」を適用しました(${ch.length}試合の割当を更新)。ゲストサイトにも反映されます。`;
    });
  const saveCurrent = (p: SchedulePattern) =>
    run(async () => {
      if (!window.confirm(`「${p.name}」を現在の割当で上書き保存します。よろしいですか?`)) return;
      const snap = snapshotPattern(board.matches, p.id, p.name);
      await savePatterns(patterns.map((x) => (x.id === p.id ? snap : x)), p.id);
      return `「${p.name}」に現在のコート割当を保存しました。`;
    });
  const addPattern = () =>
    run(async () => {
      const name = newName.trim();
      if (!name) throw new Error('パターン名を入力してください');
      if (patterns.some((p) => p.name === name)) throw new Error('同じ名前のパターンがあります');
      const p = snapshotPattern(board.matches, shortId(6), name);
      await savePatterns([...patterns, p], active);
      setNewName('');
      return `「${name}」を現在の割当で登録しました。`;
    });
  const delPattern = (p: SchedulePattern) =>
    run(async () => {
      if (!window.confirm(`パターン「${p.name}」を削除しますか?`)) return;
      await savePatterns(patterns.filter((x) => x.id !== p.id), active === p.id ? '' : active);
    });
  const initDefaults = () =>
    run(async () => {
      await savePatterns([snapshotPattern(board.matches, 'sunny', '晴天時'), snapshotPattern(board.matches, 'rain', '雨天時')], 'sunny');
      return '「晴天時」「雨天時」を現在の割当で登録しました。雨天用に割当を変更して「現在の割当を保存」してください。';
    });

  const setCourts = (venueId: string, courts: number) =>
    run(async () => {
      const venues = t.venues.map((v) => (v.id === venueId ? { ...v, courts: Math.min(50, Math.max(1, courts)) } : v));
      onChanged(await repo.updateTournament(t.id, normalizeInput({ name: t.name, held_on: t.held_on, kind: t.kind, game_format: t.game_format, venues })));
    });

  const autoAssign = () =>
    run(async () => {
      if (!window.confirm('未終了の試合をコートへ自動で割り当てます(現在の割付は上書きされます)。よろしいですか?')) return;
      const plan = autoAssignCourts(sm, t.venues);
      await apply(Object.entries(plan).map(([id, patch]) => ({ id, patch })));
    });

  const colOptions = cols.map((c) => <option key={c.key} value={c.key}>{c.label}</option>);

  return (
    <div className="space-y-4">
      <section className="card space-y-3">
        <h2 className="text-base font-bold">晴天・雨天パターン</h2>
        <p className="text-xs text-slate-600">コート割当・進行順を事前に登録しておき、ワンタップで切り替えます。切り替えるとゲストサイトの進行表にもすぐ反映されます。</p>
        {patterns.length === 0 ? (
          <button className="btn" onClick={() => void initDefaults()}>「晴天時」「雨天時」を作成(現在の割当から)</button>
        ) : (
          <ul className="space-y-2">
            {patterns.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-2">
                <button className={`btn ${active === p.id ? 'btn-primary' : ''}`} aria-pressed={active === p.id} onClick={() => void applyPattern(p)}>{p.name}{active === p.id ? '(適用中)' : ''}</button>
                <span className="text-xs text-slate-500">{Object.keys(p.assign).length}試合分</span>
                <button className="btn btn-sm" onClick={() => void saveCurrent(p)}>現在の割当を保存</button>
                <button className="btn btn-sm btn-danger" onClick={() => void delPattern(p)}>削除</button>
              </li>
            ))}
          </ul>
        )}
        <div className="flex flex-wrap gap-2">
          <input className="input max-w-[200px]" placeholder="新しいパターン名(例: 体育館のみ)" value={newName} onChange={(e) => setNewName(e.target.value)} aria-label="新しいパターン名" />
          <button className="btn" onClick={() => void addPattern()} disabled={!newName.trim()}>現在の割当で登録</button>
        </div>
      </section>

      <section className="card space-y-2">
        <h2 className="text-base font-bold">コート数</h2>
        <ul className="space-y-1.5">
          {t.venues.map((v) => (
            <li key={v.id} className="flex flex-wrap items-center gap-2 text-sm">
              <span className="min-w-[8rem] font-semibold">{v.name}</span>
              <button className="btn btn-sm" aria-label={`${v.name}のコートを減らす`} onClick={() => void setCourts(v.id, v.courts - 1)} disabled={v.courts <= 1}>−</button>
              <span className="w-12 text-center font-bold tabular-nums">{v.courts}面</span>
              <button className="btn btn-sm" aria-label={`${v.name}のコートを増やす`} onClick={() => void setCourts(v.id, v.courts + 1)}>＋</button>
            </li>
          ))}
        </ul>
        <p className="text-xs text-slate-500">減らしたコートに割り当てた試合は「コート未割当」に戻ります。</p>
      </section>

      {msg && <p role="status" className={`notice ${msg.ok ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-red-200 bg-red-50 text-red-800'}`}>{msg.text}</p>}

      <ScheduleGrid t={t} matches={board.matches} map={board.entryMap} fav={null} onOpen={(m) => setModalId(m.id)} />

      <section className="card space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold">OOP(コート別の進行順)</h2>
          <button className="btn btn-sm" onClick={() => void autoAssign()}>自動割当</button>
        </div>
        {cols.map((c) => {
          const queue = q.get(c.key) ?? [];
          const o = oopOf(queue);
          return (
            <div key={c.key} className="rounded-xl border border-slate-200 p-2">
              <p className="mb-1 flex items-center gap-2 text-sm font-extrabold text-brand-dark">
                {c.label}
                <button className="btn btn-sm !min-h-[28px] !py-0 text-xs" onClick={() => void apply(compactChanges(board.matches, c.key))}>順番を詰める</button>
              </p>
              {queue.length === 0 && <p className="text-xs text-slate-400">試合なし</p>}
              <ol className="space-y-1">
                {queue.map((m, i) => {
                  const l = lineOf(m, board.entryMap);
                  const tag = m === o.now ? '現在試合中' : m === o.next ? '次の試合' : m === o.after ? 'その次' : '';
                  return (
                    <li key={m.id} className="flex flex-wrap items-center gap-1.5 rounded-lg bg-slate-50 p-1.5 text-sm">
                      <span className="w-6 text-center text-xs font-bold text-slate-500">{i + 1}</span>
                      {tag && <span className={`badge ${tag === '現在試合中' ? 'badge-live' : ''}`}>{tag}</span>}
                      <button className="min-w-0 flex-1 truncate text-left" onClick={() => setModalId(m.id)}>{l.nameA} vs {l.nameB}</button>
                      <button className="btn btn-sm !px-2" aria-label="1つ前へ" onClick={() => void apply(moveChanges(board.matches, m.id, -1))} disabled={i === 0}>↑</button>
                      <button className="btn btn-sm !px-2" aria-label="1つ後ろへ" onClick={() => void apply(moveChanges(board.matches, m.id, 1))} disabled={i === queue.length - 1}>↓</button>
                      <select className="input w-auto !min-h-[32px] !py-0 text-xs" aria-label="コート移動" value={c.key} onChange={(e) => void apply(moveToCourt(board.matches, m.id, cols.find((x) => x.key === e.target.value) ?? null))}>
                        {colOptions}
                      </select>
                    </li>
                  );
                })}
              </ol>
            </div>
          );
        })}
        {loose.length > 0 && (
          <div className="rounded-xl border border-dashed border-slate-300 p-2">
            <p className="mb-1 text-sm font-bold text-slate-600">コート未割当({loose.length})</p>
            <ul className="space-y-1">
              {loose.map((m) => {
                const l = lineOf(m, board.entryMap);
                return (
                  <li key={m.id} className="flex items-center gap-2 rounded-lg bg-slate-50 p-1.5 text-sm">
                    <span className="min-w-0 flex-1 truncate">{m.draw ? `${m.draw} ` : ''}{l.nameA} vs {l.nameB}</span>
                    <select className="input w-auto !min-h-[32px] !py-0 text-xs" aria-label="コートへ割当" value="" onChange={(e) => void apply(moveToCourt(board.matches, m.id, cols.find((x) => x.key === e.target.value) ?? null))}>
                      <option value="">コートを選択</option>
                      {colOptions}
                    </select>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </section>

      {modal && (
        <MatchModal t={t} m={modal} map={board.entryMap} fav={null} onClose={() => setModalId(null)} onAnalytics={(m) => onAnalytics(m.id)}>
          <button className="btn" onClick={() => onOpenMatch(modal.id)}>操作画面を開く</button>
        </MatchModal>
      )}
    </div>
  );
}
