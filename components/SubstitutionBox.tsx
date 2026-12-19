'use client';

import { useState } from 'react';
import type { Match, PairInfo } from '@/lib/types';
import { affOfSide, namesOf } from '@/lib/matchOps';
import type { Side } from '@/lib/tennisEngine';
import type { Board } from './useBoard';

/** 練習試合・校内戦用: タイム(理由)→ 選手交代。公式戦(練習試合モードOFF)では表示しない。 */
export function SubstitutionBox({ match, board }: { match: Match; board: Board }) {
  const names = namesOf(match, board.entryMap);
  const [open, setOpen] = useState(false);
  const [side, setSide] = useState<Side>('A');
  const [reason, setReason] = useState('');
  const [timed, setTimed] = useState(false); // タイムを記録済み
  const [subbing, setSubbing] = useState(false);
  const [idx, setIdx] = useState(0);
  const [newName, setNewName] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  const players = (side === 'A' ? names.A : names.B).players;
  const reset = () => { setOpen(false); setTimed(false); setSubbing(false); setReason(''); setNewName(''); setIdx(0); };

  const recordTime = async () => {
    if (!reason.trim()) return;
    setBusy(true);
    try {
      await board.patchMatch(match.id, { timeouts: [...match.timeouts, { side, note: reason.trim() }] });
      setTimed(true);
      setMsg('タイムを記録しました。選手を交代する場合は「選手交代」を押してください。');
    } finally {
      setBusy(false);
    }
  };

  const confirmSub = async () => {
    const nn = newName.trim();
    if (!nn || !players[idx]) return;
    setBusy(true);
    try {
      const next = players.map((p, i) => (i === idx ? nn : p));
      const pair: PairInfo = { pair: next.join('・'), players: next, affiliation: affOfSide(match, side, board.entryMap) || undefined };
      await board.patchMatch(match.id, {
        [side === 'A' ? 'pair_a' : 'pair_b']: pair,
        timeouts: [...match.timeouts, { side, note: `選手交代: ${players[idx]} → ${nn}(${reason.trim()})` }],
      });
      setMsg(`選手を交代しました: ${players[idx]} → ${nn}`);
      reset();
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3" aria-label="タイムと選手交代" data-testid="sub-box">
      {!open ? (
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs text-slate-600">練習試合・校内戦のみ: アクシデント時はタイム → 選手交代</p>
          <button className="btn btn-sm" onClick={() => { setOpen(true); setMsg(''); }}>タイム</button>
        </div>
      ) : (
        <div className="space-y-2">
          <p className="text-sm font-bold">タイム</p>
          <div className="flex gap-2" role="radiogroup" aria-label="タイムを取った側">
            {(['A', 'B'] as const).map((s) => (
              <label key={s} className={`flex min-h-[40px] flex-1 cursor-pointer items-center justify-center rounded-lg border px-2 text-sm font-bold ${side === s ? 'border-brand bg-brand-light text-brand-dark' : 'border-slate-300 bg-white'}`}>
                <input type="radio" className="sr-only" name="tmside" checked={side === s} disabled={timed} onChange={() => { setSide(s); setIdx(0); }} />{s}: {(s === 'A' ? names.A : names.B).pair || `ペア${s}`}
              </label>
            ))}
          </div>
          <input className="input" placeholder="理由(例: 足をひねった)" value={reason} disabled={timed} onChange={(e) => setReason(e.target.value)} aria-label="タイムの理由" />
          {!timed ? (
            <div className="flex gap-2">
              <button className="btn btn-primary" disabled={busy || !reason.trim()} onClick={() => void recordTime()}>タイムを記録</button>
              <button className="btn" onClick={reset}>やめる</button>
            </div>
          ) : !subbing ? (
            <div className="flex gap-2">
              <button className="btn btn-primary" onClick={() => setSubbing(true)}>選手交代</button>
              <button className="btn" onClick={reset}>交代せず試合再開</button>
            </div>
          ) : (
            <div className="space-y-2 rounded-lg bg-white p-2">
              <p className="text-sm font-bold">交代する選手</p>
              <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="交代で下がる選手">
                {players.map((p, i) => (
                  <label key={i} className={`flex min-h-[40px] cursor-pointer items-center rounded-lg border px-3 text-sm font-bold ${idx === i ? 'border-accent bg-red-50 text-red-700' : 'border-slate-300'}`}>
                    <input type="radio" className="sr-only" name="subout" checked={idx === i} onChange={() => setIdx(i)} />{p}
                  </label>
                ))}
              </div>
              <input className="input" placeholder="交代で入る選手名" value={newName} onChange={(e) => setNewName(e.target.value)} aria-label="交代で入る選手" />
              <div className="flex gap-2">
                <button className="btn btn-primary" disabled={busy || !newName.trim()} onClick={() => void confirmSub()}>交代を確定</button>
                <button className="btn" onClick={() => setSubbing(false)}>戻る</button>
              </div>
            </div>
          )}
        </div>
      )}
      {msg && <p role="status" className="text-xs text-emerald-700">{msg}</p>}
    </section>
  );
}
