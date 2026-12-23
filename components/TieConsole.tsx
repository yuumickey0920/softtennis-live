'use client';

import { useEffect, useMemo, useState } from 'react';
import type { Repository } from '@/lib/repository';
import type { Orders, Tournament } from '@/lib/types';
import { applyOrders, formatOf, isSingles, rubberLabelOf, rubberLabels, rubbersOf } from '@/lib/team';
import { tieScore } from '@/lib/flow';
import { lineOf, roundTitle, STATUS_LABEL } from '@/lib/matchOps';
import { deadlineCfg, prevTieEnd } from '@/lib/deadlines';
import { DeadlineBox } from './DeadlineBox';
import type { Board } from './useBoard';

/** 団体戦の対戦: オーダー提出 → 個別試合の生成 → 勝敗の自動集計 */
export function TieConsole({ repo, t, board, tieId, onBack, onOpenMatch, onSingle }: { repo: Repository; t: Tournament; board: Board; tieId: string; onBack(): void; onOpenMatch(id: string): void; onSingle(): void }) {
  const tie = board.matches.find((m) => m.id === tieId);
  const labels = rubberLabels(formatOf(t.settings));
  const n = labels.length;
  const rubbers = useMemo(() => (tie ? rubbersOf(board.matches, tie.id) : []), [board.matches, tie]);
  const count = rubbers.length || n;
  const blank = (): Orders => ({ A: Array.from({ length: count }, () => ['', '']), B: Array.from({ length: count }, () => ['', '']) });
  const [orders, setOrders] = useState<Orders>(tie?.orders ?? blank());
  const [err, setErr] = useState('');
  const [ok, setOk] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (tie?.orders) setOrders(tie.orders);
  }, [tie?.orders]);

  if (!tie)
    return (
      <div className="space-y-3">
        <p className="card text-center text-sm text-slate-500">対戦が見つかりません。</p>
        <button className="btn" onClick={onBack}>← 試合一覧へ</button>
      </div>
    );
  const eA = tie.entry_a ? board.entryMap.get(tie.entry_a) : undefined;
  const eB = tie.entry_b ? board.entryMap.get(tie.entry_b) : undefined;
  const l = lineOf(tie, board.entryMap);
  const sc = tieScore(tie, board.matches);
  const locked = rubbers.some((r) => r.status !== 'wait' && r.status !== 'calling');
  const dcfg = deadlineCfg(t.settings.team_deadlines);
  const prevEnd = dcfg.enabled ? prevTieEnd(tie, board.matches) : null;
  const yellow = async (label: string) => {
    const side = (window.prompt(`${label}の遅れ: どちらのチームにイエローカードを記録しますか?(A または B)`, 'A') ?? '').trim().toUpperCase();
    if (side !== 'A' && side !== 'B') return;
    await repo.updateMatch(tie.id, { warnings: [...tie.warnings, { side, card: 'Y', note: `${label}の遅れ` }] });
    await board.reload();
    setOk(`${side}チームにイエローカード(${label}の遅れ)を記録しました。`);
  };

  const setName = (side: 'A' | 'B', i: number, j: number, v: string) =>
    setOrders((o) => ({ ...o, [side]: o[side].map((pair, k) => (k === i ? pair.map((x, jj) => (jj === j ? v : x)) : pair)) }));

  const submit = async () => {
    setErr('');
    setOk('');
    if (!tie.entry_a || !tie.entry_b) return setErr('対戦相手のチームが決まっていません');
    setBusy(true);
    try {
      const r = applyOrders(board.matches, tie, orders, board.entryMap, labels);
      if (r.error) throw new Error(r.error);
      if (r.adds.length) await repo.addMatches(t.id, r.adds);
      for (const u of r.updates) await repo.updateMatch(u.id, u.patch);
      await board.reload();
      setOk('オーダーを確定しました。各試合は「試合・コート」「進行表」に表示されます。');
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const teamBox = (side: 'A' | 'B', name: string, players: string[]) => (
    <div className="space-y-2">
      <p className={`text-sm font-extrabold ${side === 'A' ? 'text-brand' : 'text-accent'}`}>{side} {name}</p>
      {orders[side].map((pair, i) => (
        <div key={i} className="flex items-center gap-1.5">
          <span className="w-12 shrink-0 text-xs font-bold text-slate-500">{labels[i] ?? `第${i + 1}試合`}</span>
          {(isSingles(labels[i]) ? [0] : [0, 1]).map((j) => (
            <span key={j} className="flex-1">
              <input className="input !min-h-[38px] w-full text-sm" list={`mem-${side}`} value={pair[j] ?? ''} onChange={(e) => setName(side, i, j, e.target.value)} placeholder={isSingles(labels[i]) ? '選手' : `選手${j + 1}`} aria-label={`${side}チーム ${labels[i] ?? `第${i + 1}試合`} 選手${j + 1}`} disabled={locked} />
            </span>
          ))}
        </div>
      ))}
      <datalist id={`mem-${side}`}>{players.map((p) => <option key={p} value={p} />)}</datalist>
    </div>
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <button className="btn btn-sm" onClick={onBack}>← 試合一覧</button>
        <span className="badge">{STATUS_LABEL[tie.status]}</span>
        <span className="text-xs text-slate-500">{tie.draw ? `${tie.draw} ` : ''}{roundTitle(tie)}</span>
      </div>
      <h2 className="break-words text-lg font-extrabold"><span className="text-brand">{l.nameA}</span> <span className="text-slate-400">vs</span> <span className="text-accent">{l.nameB}</span></h2>
      <p className="text-sm font-bold" data-testid="tie-score">チーム勝敗 {sc.winsA}-{sc.winsB}{sc.total ? `(${sc.need}勝で決着)` : ''}{tie.status === 'done' ? ' 決着' : ''}</p>
      {(err) && <p role="alert" className="notice border-red-200 bg-red-50 text-red-800">{err}</p>}
      {ok && <p role="status" className="notice border-emerald-200 bg-emerald-50 text-emerald-800">{ok}</p>}

      {prevEnd !== null && rubbers.length === 0 && (
        <section className="card space-y-2">
          <h3 className="text-base font-bold">連続する対戦の期限</h3>
          <DeadlineBox endMs={prevEnd} cfg={dcfg} onYellow={(l) => void yellow(l)} />
        </section>
      )}
      {tie.warnings.length > 0 && <p className="text-sm font-bold text-yellow-800">🟨 {tie.warnings.map((w) => `${w.side}チーム ${w.note}`).join(' / ')}</p>}

      <section className="card space-y-3">
        <h3 className="text-base font-bold">オーダー提出</h3>
        <p className="text-xs text-slate-600">各チームの試合ごとの出場ペア(選手名)を入力します。メンバー登録済みの選手は候補から選べます。確定すると個別試合が作られ、各試合の勝敗からチームの勝敗が自動集計されます。</p>
        <div className="grid gap-4 md:grid-cols-2">
          {teamBox('A', l.nameA, eA?.players ?? [])}
          {teamBox('B', l.nameB, eB?.players ?? [])}
        </div>
        <button className="btn btn-primary" onClick={() => void submit()} disabled={busy || locked}>{rubbers.length ? 'オーダーを更新' : 'オーダーを確定して試合を作成'}</button>
        {locked && <p className="text-xs text-amber-700">試合が始まっているため、オーダーは変更できません。</p>}
      </section>

      {rubbers.length > 0 && (
        <section className="card space-y-2">
          <h3 className="text-base font-bold">各試合</h3>
          <ul className="space-y-2">
            {rubbers.map((r) => {
              const rl = lineOf(r, board.entryMap);
              return (
                <li key={r.id} className="flex flex-wrap items-center gap-2 rounded-lg bg-slate-50 p-2 text-sm">
                  <span className="badge">{STATUS_LABEL[r.status]}</span>
                  <span className="text-xs font-bold text-slate-500">{rubberLabelOf(r, labels)}</span>
                  <span className="min-w-0 flex-1 truncate">{rl.nameA} vs {rl.nameB}</span>
                  {r.status !== 'wait' && r.status !== 'calling' && <span className="font-extrabold tabular-nums">{rl.gamesA}-{rl.gamesB}</span>}
                  <button className="btn btn-primary btn-sm" onClick={() => onOpenMatch(r.id)}>開く</button>
                </li>
              );
            })}
          </ul>
        </section>
      )}
      {rubbers.length === 0 && (
        <button className="btn btn-sm" onClick={onSingle}>オーダーなしで、この対戦を1試合として入力する</button>
      )}
    </div>
  );
}
