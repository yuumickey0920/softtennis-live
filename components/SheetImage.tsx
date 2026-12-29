'use client';

import { useState } from 'react';
import type { Match, Tournament } from '@/lib/types';
import type { EntryMap } from '@/lib/matchOps';
import { MatchScoresheet } from './Scoresheets';

/** 公式スコアシート(用紙)の枠に入力内容を記入した表示。開いたときだけ描画して印刷もできる */
export function SheetImage({ t, m, map }: { t: Tournament; m: Match; map: EntryMap }) {
  const [open, setOpen] = useState(false);
  const printIt = () => {
    document.body.classList.add('sheet-print');
    const done = () => {
      document.body.classList.remove('sheet-print');
      window.removeEventListener('afterprint', done);
    };
    window.addEventListener('afterprint', done);
    window.print();
  };
  return (
    <section className="space-y-2" data-testid="sheet-image">
      <div className="flex flex-wrap items-center gap-2 no-print">
        <button className="btn" data-testid="show-sheet" aria-expanded={open} onClick={() => setOpen((v) => !v)}>{open ? 'スコアシート(用紙)を閉じる' : 'スコアシート(用紙の枠)で見る'}</button>
        {open && <button className="btn" data-testid="print-sheet" onClick={printIt}>印刷</button>}
      </div>
      {open && (
        <div className="sheet-print-target overflow-x-auto rounded-xl border border-slate-300 bg-white">
          <div className="min-w-[640px]"><MatchScoresheet t={t} m={m} map={map} /></div>
        </div>
      )}
    </section>
  );
}
