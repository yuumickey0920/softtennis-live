'use client';

import { useMemo } from 'react';
import type { Repository } from '@/lib/repository';
import type { Match, Tournament } from '@/lib/types';
import { groupDraws, type DrawGroup } from '@/lib/draw';
import type { Board } from './useBoard';

const MAX_DAYS = 5;

/** 複数日開催: 開催日数と、ドロー・回戦ごとの開催日(1日目・2日目…)を決める */
export function DaysPanel({ repo, t, board, cat, onChanged }: { repo: Repository; t: Tournament; board: Board; cat: string; onChanged(t: Tournament): void }) {
  const days = t.settings.days ?? 1;
  const groups = useMemo(() => groupDraws(board.matches.filter((m) => m.category === cat)), [board.matches, cat]);

  const setDays = async (n: number) => {
    onChanged(await repo.updateSettings(t.id, { ...t.settings, days: n }));
    if (n < days) {
      // 減らした場合は範囲外の日を最終日へ寄せる
      const over = board.matches.filter((m) => m.day_no > n);
      for (const m of over) await board.patchMatch(m.id, { day_no: n });
    }
  };
  /** 指定した試合(と団体戦の個別試合)の日目を変更 */
  const setDay = async (ms: Match[], day: number) => {
    const ids = new Set(ms.map((m) => m.id));
    const targets = board.matches.filter((m) => ids.has(m.id) || (m.parent_id && ids.has(m.parent_id)));
    for (const m of targets) if (m.day_no !== day) await board.patchMatch(m.id, { day_no: day });
  };

  return (
    <section className="card space-y-3" aria-label="複数日開催の日程" data-testid="days-panel">
      <div className="flex flex-wrap items-end gap-3">
        <h3 className="text-base font-bold">開催日(複数日開催)</h3>
        <label className="text-sm">開催日数
          <select className="input w-auto" value={days} onChange={(e) => void setDays(Number(e.target.value))} aria-label="開催日数">
            {Array.from({ length: MAX_DAYS }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n}日間</option>)}
          </select>
        </label>
      </div>
      {days === 1 ? (
        <p className="text-xs text-slate-600">2日以上にすると、ドローごと・回戦ごとに「何日目に行うか」を決められます(例: 1日目はベスト64まで)。</p>
      ) : groups.length === 0 ? (
        <p className="text-xs text-slate-500">先にドローを作成してください。</p>
      ) : (
        <div className="space-y-3">{groups.map((g) => <GroupDays key={g.key} g={g} days={days} setDay={setDay} />)}</div>
      )}
    </section>
  );
}

function DaySelect({ value, days, label, onChange }: { value: number; days: number; label: string; onChange(d: number): void }) {
  return (
    <select className="input w-auto !min-h-[34px] !py-0.5 text-xs" aria-label={label} value={value} onChange={(e) => onChange(Number(e.target.value))}>
      {Array.from({ length: days }, (_, i) => i + 1).map((d) => <option key={d} value={d}>{d}日目</option>)}
    </select>
  );
}

function GroupDays({ g, days, setDay }: { g: DrawGroup; days: number; setDay(ms: Match[], d: number): Promise<void> }) {
  const title = g.draw || (g.kind === 'league' ? 'リーグ' : 'トーナメント');
  const dayOf = (ms: Match[]) => (ms.length ? Math.min(...ms.map((m) => m.day_no)) : 1);
  if (g.kind === 'league')
    return (
      <div className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2">
        <p className="text-sm font-bold">{title}(全{g.matches.length}試合)</p>
        <DaySelect value={dayOf(g.matches)} days={days} label={`${title}の開催日`} onChange={(d) => void setDay(g.matches, d)} />
      </div>
    );
  const rounds = [...new Set(g.matches.map((m) => m.round_no))].sort((a, b) => a - b);
  const size = 2 ** rounds.length;
  const byRound = (r: number) => g.matches.filter((m) => m.round_no === r);
  /** 「ベストN まで」= N人が残るまでを1日目にする(残り人数が N 以上になる回戦まで) */
  const preset = async (n: number) => {
    for (const r of rounds) await setDay(byRound(r), size / 2 ** r >= n ? 1 : 2);
  };
  const options = rounds.slice(0, -1).map((r) => size / 2 ** r).filter((n) => n >= 2);
  return (
    <div className="space-y-2 rounded-xl bg-slate-50 px-3 py-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-bold">{title}</p>
        {options.length > 0 && (
          <label className="text-xs">1日目の範囲
            <select className="input ml-1 inline-block w-auto !min-h-[34px] !py-0.5 text-xs" defaultValue="" aria-label={`${title}の1日目の範囲`} onChange={(e) => e.target.value && void preset(Number(e.target.value))}>
              <option value="">選択して一括設定</option>
              {options.map((n) => <option key={n} value={n}>1日目はベスト{n}まで(以降2日目)</option>)}
            </select>
          </label>
        )}
      </div>
      <div className="grid gap-1 sm:grid-cols-2">
        {rounds.map((r) => (
          <div key={r} className="flex items-center justify-between gap-2 text-xs">
            <span className="min-w-0 truncate">{byRound(r)[0]?.round_label || `${r}回戦`}(残り{size / 2 ** (r - 1)}→{size / 2 ** r}・{byRound(r).filter((m) => !m.bye).length}試合)</span>
            <DaySelect value={dayOf(byRound(r))} days={days} label={`${title} ${byRound(r)[0]?.round_label ?? r}の開催日`} onChange={(d) => void setDay(byRound(r), d)} />
          </div>
        ))}
      </div>
    </div>
  );
}
