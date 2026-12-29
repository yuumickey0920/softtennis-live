'use client';

import { useState } from 'react';
import type { Repository } from '@/lib/repository';
import type { MatchPatch, Tournament } from '@/lib/types';
import { SheetImage } from './SheetImage';
import { isTimeUp } from '@/lib/practice';
import { checkResult, REASON_LABEL, type FinishReason, type ResultInput } from '@/lib/tennisEngine';
import { cfgOf, clearResultPatch, finalizePatch, lineOf, resultPatch, roundTitle, STATUS_LABEL, stateOf } from '@/lib/matchOps';
import { finishPlan, reopenPlan, type Change } from '@/lib/flow';
import { HqPanel } from './HqPanel';
import { UnsentBar } from './UnsentBar';
import { Scoresheet } from './Scoresheet';
import { SelfPanel } from './SelfPanel';
import { SheetEditor } from './SheetEditor';
import { UmpirePanel } from './UmpirePanel';
import type { Board } from './useBoard';

type Mode = 'umpire' | 'hq' | 'self';
const MODES: [Mode, string][] = [['umpire', '審判(進行入力)'], ['hq', '本部(結果入力)'], ['self', '選手結果送信']];

/** 1試合の操作画面。3種類の入力方式(審判/本部/選手送信)と採点票を扱う。 */
export function MatchConsole({ repo, t, board, matchId, onBack }: { repo: Repository; t: Tournament; board: Board; matchId: string; onBack(): void }) {
  const match = board.matches.find((m) => m.id === matchId);
  const [mode, setMode] = useState<Mode>(match?.input_mode ?? 'umpire');
  const [err, setErr] = useState('');
  const [hqReason, setHqReason] = useState<FinishReason>('normal');

  if (!match)
    return (
      <div className="space-y-3">
        <p className="card text-center text-sm text-slate-500">試合が見つかりません。</p>
        <button className="btn" onClick={onBack}>← 試合一覧へ</button>
      </div>
    );

  const applyAll = async (changes: Change[]) => {
    for (const c of changes) await board.patchMatch(c.id, c.patch);
  };
  const line = lineOf(match, board.entryMap);
  const venue = t.venues.find((v) => v.id === match.venue_id);

  /** 本部入力・選手送信の承認: 検証 → 試合を確定 → 勝者を次の枠へ反映。エラー文字列 or null を返す */
  const commit = async (input: ResultInput, opts: { mode: 'hq' | 'self'; reason: FinishReason; start_time?: string; end_time?: string; note?: string }): Promise<string | null> => {
    if (!match.entry_a || !match.entry_b) return '対戦相手が決まっていません';
    const check = checkResult(cfgOf(match), input, match.first_server);
    if (!check.ok) return check.error;
    const self = resultPatch(match, check, opts, board.entryMap, new Date());
    const plan = finishPlan(board.matches, match, self);
    if ('error' in plan) return plan.error;
    await board.patchMatch(match.id, self);
    await applyAll(plan.changes);
    return null;
  };

  /** 審判入力で決着した試合の確定 */
  const finalize = async () => {
    setErr('');
    const st = stateOf(match, board.entryMap);
    if (!st?.finished || !match.winner_entry_id) return setErr('試合がまだ決着していません');
    const self = finalizePatch(match, board.entryMap, new Date());
    const plan = finishPlan(board.matches, match, self);
    if ('error' in plan) return setErr(plan.error);
    await board.patchMatch(match.id, self);
    await applyAll(plan.changes);
  };

  /** 確定の取り消し: 次の枠を空にして、審判入力なら結果確認中へ、それ以外はまっさらに戻す */
  const reopen = async () => {
    setErr('');
    const self: MatchPatch = isTimeUp(match)
      ? { status: match.score_log.length > 0 ? 'live' : 'wait', finish_note: '', winner_entry_id: null, end_time: '', ended_at: null }
      : match.input_mode === 'umpire' && match.score_log.length > 0 ? { status: 'review' as const } : clearResultPatch();
    const plan = reopenPlan(board.matches, match, self);
    if ('error' in plan) return setErr(plan.error);
    if (!window.confirm('この試合の確定を取り消します。次の試合の枠からも勝者・敗者が外れます。よろしいですか?')) return;
    await board.patchMatch(match.id, self);
    await applyAll(plan.changes);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <button className="btn btn-sm" onClick={onBack}>← 試合一覧</button>
        <span className={`badge ${match.status === 'calling' ? 'badge-call' : match.status === 'live' ? 'badge-live' : match.status === 'review' ? 'badge-draft' : ''}`}>{STATUS_LABEL[match.status]}</span>
        {(match.status === 'wait' || match.status === 'calling') && match.entry_a && match.entry_b && (
          <button className={`btn btn-sm ${match.status === 'calling' ? 'btn-primary' : ''}`} data-testid="toggle-calling" onClick={() => void board.patchMatch(match.id, { status: match.status === 'calling' ? 'wait' : 'calling' })}>
            {match.status === 'calling' ? '呼び出しを取り消す' : '📣 呼び出し中にする'}
          </button>
        )}
        <span className="text-xs text-slate-500">{match.draw ? `${match.draw} ` : ''}{roundTitle(match)} / {venue ? `${venue.name} ` : ''}{match.court_no ? `第${match.court_no}コート` : 'コート未定'}{match.order_no ? ` ${match.order_no}試合目` : ''}</span>
      </div>
      <h2 className="break-words text-lg font-extrabold">
        <span className="text-brand">{line.nameA}</span> <span className="text-slate-400">vs</span> <span className="text-accent">{line.nameB}</span>
      </h2>

      <UnsentBar board={board} />
      {(err || board.error) && (
        <p role="alert" className="notice border-red-200 bg-red-50 text-red-800">
          {err || board.error}
          <button className="btn btn-sm ml-2" onClick={() => { setErr(''); board.setError(''); }}>閉じる</button>
        </p>
      )}

      <div className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1" role="tablist" aria-label="入力方式">
        {MODES.map(([k, l]) => (
          <button key={k} role="tab" aria-selected={mode === k} onClick={() => setMode(k)} className={`min-h-[44px] rounded-lg px-1 text-xs font-bold sm:text-sm ${mode === k ? 'bg-white text-brand shadow' : 'text-slate-500'}`}>{l}</button>
        ))}
      </div>

      <section className="card">
        {mode === 'umpire' && <UmpirePanel match={match} board={board} onFinalize={finalize} onReopen={reopen} practice={!!t.settings.practice_mode} onSwitchHq={() => { setHqReason('normal'); setMode('hq'); }} onRetire={() => { setHqReason('def'); setMode('hq'); }} />}
        {mode === 'hq' && <HqPanel key={hqReason} match={match} board={board} commit={commit} onReopen={reopen} initialReason={hqReason} />}
        {mode === 'self' && <SelfPanel repo={repo} t={t} match={match} board={board} commit={commit} />}
      </section>

      <SheetEditor match={match} board={board} />
      <Scoresheet tournament={t} match={match} entries={board.entryMap} printable />
      <SheetImage t={t} m={match} map={board.entryMap} />
      <p className="text-center text-xs text-slate-400">入力方式: {mode === 'umpire' ? '審判' : mode === 'hq' ? '本部' : '選手送信'} ／ 終了理由の種類: {Object.values(REASON_LABEL).join('・')}</p>
    </div>
  );
}
