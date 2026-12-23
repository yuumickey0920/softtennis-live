'use client';

import { useEffect, useMemo, useState } from 'react';
import { getRepository, scorerRepo } from '@/lib/repository';
import type { Match, Tournament } from '@/lib/types';
import { lineOf, roundTitle, STATUS_LABEL } from '@/lib/matchOps';
import { MatchConsole } from './MatchConsole';
import { useBoard } from './useBoard';

const key = (tid: string) => `sugulive:scorecode:${tid}`;
const read = (tid: string): string => {
  try { return sessionStorage.getItem(key(tid)) ?? ''; } catch { return ''; }
};
const write = (tid: string, v: string) => {
  try { if (v) sessionStorage.setItem(key(tid), v); else sessionStorage.removeItem(key(tid)); } catch { /* 保存できなくても動作する */ }
};

/** ゲストが大会コードを入力してスコアを入力する画面(全画面) */
export function GuestScorer({ t, onClose }: { t: Tournament; onClose(): void }) {
  const [code, setCode] = useState('');
  const [input, setInput] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const saved = read(t.id);
    if (!saved) return;
    getRepository().verifyScoreCode(t.id, saved).then(() => setCode(saved)).catch(() => write(t.id, ''));
  }, [t.id]);

  const unlock = async () => {
    setBusy(true);
    setErr('');
    try {
      await getRepository().verifyScoreCode(t.id, input.trim());
      write(t.id, input.trim());
      setCode(input.trim());
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-50" role="dialog" aria-label="スコア入力" data-testid="guest-scorer">
      <header className="sticky top-0 z-10 flex items-center justify-between gap-2 border-b border-slate-200 bg-white px-4 py-2">
        <p className="min-w-0 truncate font-extrabold text-brand-dark">スコア入力 ・ {t.name}</p>
        <button className="btn btn-sm" onClick={onClose}>閉じる</button>
      </header>
      <div className="mx-auto max-w-2xl space-y-3 px-4 py-4">
        {!code ? (
          <form className="card space-y-3" onSubmit={(e) => { e.preventDefault(); void unlock(); }}>
            <p className="text-sm text-slate-600">運営から案内された「大会コード」を入力するとスコアを入力できます。</p>
            <input className="input" inputMode="numeric" autoComplete="off" placeholder="大会コード" value={input} onChange={(e) => setInput(e.target.value)} aria-label="大会コード" />
            {err && <p className="text-sm text-red-600" role="alert">{err}</p>}
            <button className="btn btn-primary w-full" disabled={busy || !input.trim()}>入力を開始</button>
          </form>
        ) : (
          <Scorer t={t} code={code} onLock={() => { write(t.id, ''); setCode(''); setInput(''); }} />
        )}
      </div>
    </div>
  );
}

function Scorer({ t, code, onLock }: { t: Tournament; code: string; onLock(): void }) {
  const repo = useMemo(() => scorerRepo(getRepository(), t.id, code), [t.id, code]);
  const board = useBoard(repo, t.id);
  const [open, setOpen] = useState<string | null>(null);
  const [filter, setFilter] = useState<'active' | 'todo' | 'done'>('active');

  // 試合を開いていない間は定期的に最新化
  useEffect(() => {
    if (open) return;
    const id = window.setInterval(() => void board.reload(), 8000);
    return () => window.clearInterval(id);
  }, [open, board]);

  const parents = useMemo(() => new Set(board.matches.filter((m) => m.parent_id).map((m) => m.parent_id as string)), [board.matches]);
  const list = board.matches.filter((m) => {
    if (m.bye || parents.has(m.id) || !m.entry_a || !m.entry_b) return false;
    if (filter === 'active') return m.status === 'live' || m.status === 'review';
    if (filter === 'done') return m.status === 'done';
    return (m.status === 'wait' || m.status === 'calling');
  });

  if (open)
    return (
      <MatchConsole repo={repo} t={t} board={board} matchId={open} onBack={() => { setOpen(null); void board.reload(); }} />
    );

  const row = (m: Match) => {
    const l = lineOf(m, board.entryMap);
    return (
      <button key={m.id} className="card w-full text-left" onClick={() => setOpen(m.id)}>
        <p className="text-xs text-slate-500">{m.draw ? `${m.draw} ` : ''}{roundTitle(m)}{m.court_no ? ` / 第${m.court_no}コート` : ''} ・ {STATUS_LABEL[m.status]}</p>
        <p className="mt-0.5 font-bold">{l.nameA} <span className="tabular-nums text-brand-dark">{(m.status === 'wait' || m.status === 'calling') ? '' : l.gamesA}</span></p>
        <p className="font-bold">{l.nameB} <span className="tabular-nums text-brand-dark">{(m.status === 'wait' || m.status === 'calling') ? '' : l.gamesB}</span></p>
      </button>
    );
  };
  const tabs: ['active' | 'todo' | 'done', string][] = [['active', '進行中'], ['todo', 'これから'], ['done', '終了']];
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex gap-1.5" role="tablist">
          {tabs.map(([k, l]) => (
            <button key={k} role="tab" aria-selected={filter === k} onClick={() => setFilter(k)} className={`min-h-[40px] rounded-full border px-4 text-sm font-bold ${filter === k ? 'border-brand bg-brand text-white' : 'border-slate-300 bg-white'}`}>{l}</button>
          ))}
        </div>
        <button className="text-xs font-bold text-slate-500 underline" onClick={onLock}>コードを入れ直す</button>
      </div>
      {board.error && <p className="text-sm text-red-600" role="alert">{board.error}</p>}
      {board.loading ? <p className="text-sm text-slate-500">読み込み中…</p> : list.length === 0 ? <p className="card text-center text-sm text-slate-500">該当する試合はありません</p> : <div className="space-y-2" data-testid="scorer-list">{list.map(row)}</div>}
    </div>
  );
}
