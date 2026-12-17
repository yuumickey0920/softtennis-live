'use client';

import { useEffect, useState } from 'react';
import { deadlineItems, hhmm, remainText } from '@/lib/deadlines';
import type { TeamDeadlines } from '@/lib/types';

const TONE = { ok: 'border-slate-200 bg-white', late: 'border-amber-400 bg-amber-50', yellow: 'border-yellow-400 bg-yellow-100' } as const;

/** 団体戦: 直前の対戦の終了を起点にした、オーダー提出・コート整列の期限(秒単位で更新) */
export function DeadlineBox({ endMs, cfg, compact, onYellow }: { endMs: number; cfg: TeamDeadlines; compact?: boolean; onYellow?(label: string): void }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);
  const items = deadlineItems(endMs, cfg, now);
  if (compact)
    return (
      <p className="mt-1 text-[11px] leading-snug text-slate-600" data-testid="deadline-compact">
        {items.map((i) => (
          <span key={i.key} className={`mr-2 ${i.state === 'ok' ? '' : 'font-bold text-amber-700'}`}>{i.label} {hhmm(i.due)}まで</span>
        ))}
      </p>
    );
  return (
    <div className="grid gap-2 sm:grid-cols-2" data-testid="deadline-box">
      {items.map((i) => (
        <div key={i.key} className={`rounded-xl border p-3 ${TONE[i.state]}`}>
          <p className="text-xs font-bold text-slate-500">{i.label}の期限</p>
          <p className="text-xl font-extrabold tabular-nums">{hhmm(i.due)}<span className="ml-2 text-sm font-bold">{remainText(i.due, now)}</span></p>
          <p className="text-[11px] text-slate-600">{cfg.yellow_min}分超過({hhmm(i.yellowAt)})でイエローカード</p>
          {i.state === 'yellow' && <p className="mt-1 text-sm font-extrabold text-yellow-800">🟨 イエローカード対象</p>}
          {i.state === 'late' && <p className="mt-1 text-sm font-bold text-amber-800">期限超過(猶予中)</p>}
          {onYellow && i.state !== 'ok' && <button className="btn btn-sm mt-2" onClick={() => onYellow(i.label)}>イエローカードを記録</button>}
        </div>
      ))}
    </div>
  );
}
