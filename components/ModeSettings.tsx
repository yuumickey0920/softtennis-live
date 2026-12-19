'use client';

import { useState } from 'react';
import type { Repository } from '@/lib/repository';
import type { Tournament, TeamDeadlines } from '@/lib/types';
import { deadlineCfg } from '@/lib/deadlines';

/** 運営設定: 練習試合モード / 同チーム対戦の回避 / 団体戦の期限 */
export function ModeSettings({ repo, t, onChanged }: { repo: Repository; t: Tournament; onChanged(t: Tournament): void }) {
  const s = t.settings;
  const d = deadlineCfg(s.team_deadlines);
  const [err, setErr] = useState('');
  const save = async (patch: Partial<typeof s>) => {
    setErr('');
    try {
      onChanged(await repo.updateSettings(t.id, { ...s, ...patch }));
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  };
  const setD = (p: Partial<TeamDeadlines>) => save({ team_deadlines: { ...d, ...p } });
  const num = (label: string, k: 'order_min' | 'assemble_min' | 'yellow_min', min: number) => (
    <label className="flex items-center justify-between gap-3 text-sm">{label}
      <span className="flex items-center gap-1"><input type="number" min={min} max={120} className="input !min-h-[38px] w-20 text-right" value={d[k]} onChange={(e) => void setD({ [k]: Math.max(min, Math.min(120, Number(e.target.value) || min)) })} />分</span>
    </label>
  );
  const sw = (label: string, hint: string, on: boolean, fn: (v: boolean) => void) => (
    <label className="flex items-start justify-between gap-3 text-sm">
      <span><span className="font-bold">{label}</span><span className="block text-xs text-slate-600">{hint}</span></span>
      <input type="checkbox" role="switch" className="mt-1 h-6 w-6 shrink-0" checked={on} onChange={(e) => fn(e.target.checked)} aria-label={label} />
    </label>
  );
  return (
    <section className="card space-y-4">
      <h2 className="text-base font-bold">運営設定</h2>
      {sw('練習試合・校内戦モード', '勝ち上がり・順位を前提にしない自由な組合せ。「ドロー」タブに練習試合の組合せ作成が出ます。ゲストには「練習試合」と表示されます。審判入力の画面で「タイム → 選手交代」が使えるようになります(公式戦ではオフのままにしてください)。', !!s.practice_mode, (v) => void save({ practice_mode: v }))}
      {sw('同チーム同士の対戦を避ける', 'リーグ戦・練習試合の順番対戦で、同じ所属のペア同士を組みません(所属が空欄のエントリーは対象外)。', !!s.avoid_same_team, (v) => void save({ avoid_same_team: v }))}
      {t.kind === 'team' && (
        <div className="space-y-3 rounded-xl bg-slate-50 p-3">
          {sw('連続する対戦の期限を使う', '同じコートで対戦が続くとき、直前の対戦の終了を起点に期限を表示します(運営画面とゲストのホーム)。', d.enabled, (v) => void setD({ enabled: v }))}
          {d.enabled && (
            <div className="space-y-2">
              {num('オーダー提出(終了から)', 'order_min', 1)}
              {num('コート整列(終了から)', 'assemble_min', 1)}
              {num('期限超過でイエローカードまで', 'yellow_min', 0)}
              <p className="text-xs text-slate-600">例: 終了{d.order_min}分後までにオーダー提出、{d.assemble_min}分後までにコート整列。どちらも{d.yellow_min}分超過でイエローカード。</p>
            </div>
          )}
        </div>
      )}
      {err && <p role="alert" className="notice border-red-200 bg-red-50 text-red-800">{err}</p>}
    </section>
  );
}
