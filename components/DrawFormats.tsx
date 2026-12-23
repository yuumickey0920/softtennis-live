'use client';

import { useMemo } from 'react';
import type { Repository } from '@/lib/repository';
import type { GameFormat, Tournament } from '@/lib/types';
import { drawFormatKey, formatFor, groupDraws } from '@/lib/draw';
import type { Board } from './useBoard';

export const GAME_FORMATS: GameFormat[] = [3, 5, 7, 9];

/** ドローごとのゲーム数(予選リーグは5ゲーム、決勝トーナメントは7ゲーム、など別々に設定) */
export function DrawFormats({ repo, t, board, cat, run, busy, onChanged }: {
  repo: Repository; t: Tournament; board: Board; cat: string;
  run(fn: () => Promise<string | void>): Promise<void>; busy: boolean; onChanged(t: Tournament): void;
}) {
  const groups = useMemo(() => groupDraws(board.matches.filter((m) => m.category === cat)), [board.matches, cat]);
  if (groups.length === 0) return null;

  const change = (draw: string, f: GameFormat) =>
    run(async () => {
      const df = { ...(t.settings.draw_formats ?? {}), [drawFormatKey(cat, draw)]: f };
      onChanged(await repo.updateSettings(t.id, { ...t.settings, draw_formats: df }));
      // まだ始まっていない試合(団体戦の個別試合を含む)に反映。始まった試合は変えない
      const ids = new Set(board.matches.filter((m) => m.category === cat && m.draw === draw && !m.parent_id).map((m) => m.id));
      const targets = board.matches.filter((m) => (ids.has(m.id) || (m.parent_id && ids.has(m.parent_id))) && (m.status === 'wait' || m.status === 'calling') && m.game_format !== f);
      for (const m of targets) await board.patchMatch(m.id, { game_format: f });
      const skipped = board.matches.filter((m) => (ids.has(m.id) || (m.parent_id && ids.has(m.parent_id))) && m.status !== 'wait' && m.status !== 'calling').length;
      return `「${draw}」を${f}ゲームマッチにしました(${targets.length}試合を変更${skipped ? `、始まっている${skipped}試合はそのまま` : ''})。`;
    });

  return (
    <section className="card space-y-2" aria-label="ドローごとのゲーム数" data-testid="draw-formats">
      <h3 className="text-base font-bold">ドローごとのゲーム数</h3>
      <p className="text-xs text-slate-600">予選リーグと決勝トーナメント・順位トーナメントで、ゲーム数を別々に設定できます(3・5・7・9ゲーム)。始まっていない試合に反映されます。</p>
      <div className="grid gap-1.5 sm:grid-cols-2">
        {groups.map((g) => (
          <div key={g.key} className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-1.5">
            <span className="min-w-0 truncate text-sm font-semibold">{g.draw || (g.kind === 'league' ? 'リーグ' : 'トーナメント')}</span>
            <select className="input w-auto !min-h-[34px] !py-0.5 text-sm" disabled={busy} aria-label={`${g.draw}のゲーム数`} value={formatFor(t, cat, g.draw)} onChange={(e) => void change(g.draw, Number(e.target.value) as GameFormat)}>
              {GAME_FORMATS.map((f) => <option key={f} value={f}>{f}ゲームマッチ</option>)}
            </select>
          </div>
        ))}
      </div>
    </section>
  );
}
