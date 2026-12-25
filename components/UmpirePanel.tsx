'use client';

import { useMemo, useState } from 'react';
import type { Match } from '@/lib/types';
import { addPoint, rebuild, undo, type PIdx, type ServeDir, type Side, type Toss } from '@/lib/tennisEngine';
import { canChangeRules, isTimeUp, rulesOfMatch, rulesPatch, rulesText, timeUpPatch, timeUpText } from '@/lib/practice';
import { AffBadge, usePractice } from './AffBadge';
import { RulesEditor } from './PracticeTab';
import { affOfSide, namesOf, scorePatch, serveCfgFor, stateOf } from '@/lib/matchOps';
import { ScoreBoard } from './ScoreBoard';
import { OrderPicker, ServeSetup } from './ServeSetup';
import { SubstitutionBox } from './SubstitutionBox';
import type { Board } from './useBoard';

interface Props {
  match: Match;
  board: Board;
  onFinalize(): Promise<void>;
  onReopen(): Promise<void>;
  /** 練習試合・校内戦モード(タイム→選手交代を使える) */
  practice?: boolean;
  /** 途中から結果入力(本部入力)に切り替える */
  onSwitchHq?(): void;
  /** 棄権(R)で終了する(本部入力の棄権フォームへ) */
  onRetire?(): void;
}

/** 審判(進行入力): A/Bのポイント加算とUndoだけで、スコア・ゲーム・ファイナル・サーブ権を自動計算する */
export function UmpirePanel({ match, board, onFinalize, onReopen, practice, onSwitchHq, onRetire }: Props) {
  const st = useMemo(() => stateOf(match, board.entryMap), [match, board.entryMap]);
  const names = namesOf(match, board.entryMap);
  const [firstServer, setFirst] = useState<Side | null>(match.first_server);
  const [sidePair, setSide] = useState<Side | null>(match.side_pair);
  const [orderSel, setOrderSel] = useState<Record<Side, PIdx>>({ A: match.serve_cfg?.order?.A ?? 0, B: match.serve_cfg?.order?.B ?? 0 });
  const [editToss, setEditToss] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [busy, setBusy] = useState(false);
  const [dir, setDir] = useState<ServeDir | null>(null);
  const pr = usePractice();

  const nameA = names.A.pair || 'ペアA';
  const nameB = names.B.pair || 'ペアB';
  const affA = affOfSide(match, 'A', board.entryMap);
  const affB = affOfSide(match, 'B', board.entryMap);
  const affRow = practice && (affA || affB) && (
    <div className="flex flex-wrap items-center gap-2 text-xs" data-testid="aff-row">
      <span>A: {nameA} <AffBadge aff={affA} home={pr.home} /></span>
      <span>B: {nameB} <AffBadge aff={affB} home={pr.home} /></span>
    </div>
  );
  const rulesBox = practice && match.status !== 'done' && (
    <div className="space-y-1 rounded-xl border border-slate-200 bg-slate-50 p-2" data-testid="rules-box">
      <p className="text-xs font-bold">この試合のルール: <span data-testid="rules-text">{rulesText(rulesOfMatch(match))}</span></p>
      {canChangeRules(match) ? (
        <RulesEditor idp="mr" value={rulesOfMatch(match)} onChange={(r) => void board.patchMatch(match.id, rulesPatch(match, r))} />
      ) : (
        <p className="text-xs text-slate-500">🔒 試合が始まったためルールは変更できません</p>
      )}
    </div>
  );

  if (!match.entry_a || !match.entry_b)
    return <p className="notice border-amber-200 bg-amber-50 text-amber-900">対戦相手が決まっていないため、スコアを入力できません(前の試合の結果が反映されると入力できます)。</p>;

  if (match.status === 'done' && match.input_mode !== 'umpire')
    return (
      <div className="space-y-2">
        <p className="notice border-slate-200 bg-slate-50 text-slate-800">この試合は「{match.input_mode === 'hq' ? '本部(結果入力)' : '選手送信'}」で確定済みです。</p>
        <button className="btn" disabled={busy} onClick={() => { setBusy(true); void onReopen().finally(() => setBusy(false)); }}>確定を取り消して修正する</button>
      </div>
    );

  if (!st && match.status === 'done' && isTimeUp(match))
    return (
      <div className="space-y-2">
        <p className="notice border-amber-200 bg-amber-50 font-bold text-amber-900" data-testid="timeup-done">時間切れで終了 — {timeUpText(match)}</p>
        <button className="btn" disabled={busy} onClick={() => { setBusy(true); void onReopen().finally(() => setBusy(false)); }}>確定を取り消して修正する</button>
      </div>
    );

  const saveToss = () => {
    if (!firstServer || !sidePair) return;
    // ペアの1番手は、そのペアがサーブを打った後はロック(ロック済みは現在値を維持)
    const order = {
      A: st?.orderLocked.A ? st.serveOrder.A : orderSel.A,
      B: st?.orderLocked.B ? st.serveOrder.B : orderSel.B,
    };
    const toss: Toss = { ...(st?.toss ?? {}), firstServer, sidePair, order };
    let patch: Parameters<Board['patchMatch']>[1] = { first_server: firstServer, side_pair: sidePair, serve_cfg: serveCfgFor(match, toss) };
    if (st && st.pointNo > 0) {
      const ns = rebuild(st, { toss });
      patch = { ...patch, ...scorePatch(match, ns, new Date()) };
    }
    void board.patchMatch(match.id, patch);
    setEditToss(false);
  };

  const radio = (active: boolean) => `flex min-h-[48px] flex-1 cursor-pointer items-center justify-center rounded-lg border px-2 text-center text-sm font-bold ${active ? 'border-brand bg-brand-light text-brand-dark' : 'border-slate-300 bg-white text-slate-600'}`;

  if (!st || editToss) {
    return (
      <div className="space-y-4">
        <h3 className="text-base font-bold">試合前の設定(トス結果)</h3>
        {affRow}
        {rulesBox}
        <p className="text-sm text-slate-600">この2点を設定すると、全ゲーム・ファイナルのサーブ権(S/R)とサイドが自動で計算されます。</p>
        <fieldset>
          <legend className="label">最初にサーブ(S)を打つ側</legend>
          <div className="flex gap-2" role="radiogroup" aria-label="最初にサーブを打つ側">
            {(['A', 'B'] as const).map((s) => (
              <label key={s} className={radio(firstServer === s)}>
                <input type="radio" className="sr-only" name="first" checked={firstServer === s} onChange={() => setFirst(s)} />
                {s}: {s === 'A' ? nameA : nameB}
              </label>
            ))}
          </div>
        </fieldset>
        <fieldset>
          <legend className="label">サイドを選択したペア</legend>
          <div className="flex gap-2" role="radiogroup" aria-label="サイドを選択したペア">
            {(['A', 'B'] as const).map((s) => (
              <label key={s} className={radio(sidePair === s)}>
                <input type="radio" className="sr-only" name="side" checked={sidePair === s} onChange={() => setSide(s)} />
                {s}: {s === 'A' ? nameA : nameB}
              </label>
            ))}
          </div>
        </fieldset>
        <OrderPicker names={names} value={st ? { A: st.orderLocked.A ? st.serveOrder.A : orderSel.A, B: st.orderLocked.B ? st.serveOrder.B : orderSel.B } : orderSel} onChange={(s, v) => { if (!st?.orderLocked[s]) setOrderSel((o) => ({ ...o, [s]: v })); }} />
        <p className="text-xs text-slate-500">サーブ順はそのペアが最初のサーブを打った後は変更できません(試合終了まで固定)。レシーバーは各ゲームの1点目の前に指定できます(未指定はA1/B1)。</p>
        <div className="flex gap-2">
          <button className="btn btn-primary" disabled={!firstServer || !sidePair} onClick={() => {
            if (st && st.pointNo > 0 && !window.confirm('サーブ側を変更すると、入力済みポイントのサーバー表示・履歴が再計算されます。よろしいですか?')) return;
            saveToss();
          }}>設定を保存</button>
          {editToss && <button className="btn" onClick={() => { setEditToss(false); setFirst(match.first_server); setSide(match.side_pair); }}>キャンセル</button>}
        </div>
        {onRetire && match.status !== 'done' && !editToss && (
          <button className="btn btn-danger w-full" onClick={onRetire} data-testid="retire-r">棄権(R)で終了する(試合開始前)</button>
        )}
      </div>
    );
  }

  const locked = busy || match.status === 'done' || st.finished;
  const add = (side: Side) => {
    if (locked && !(match.status === 'live' || (match.status === 'wait' || match.status === 'calling'))) return;
    if (st.finished || match.status === 'done') return;
    const now = new Date();
    void board.patchMatch(match.id, scorePatch(match, addPoint(st, side, now.toISOString(), practice && dir ? dir : undefined), now));
  };
  const doUndo = () => {
    if (st.pointNo === 0 || match.status === 'done') return;
    void board.patchMatch(match.id, scorePatch(match, undo(st), new Date()));
  };
  const winnerName = st.winner === 'A' ? nameA : st.winner === 'B' ? nameB : '';
  const hist = [...st.history].reverse();
  const rows = showAll ? hist : hist.slice(0, 12);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
        <span>最初のサーブ: <b>{match.first_server}({match.first_server === 'A' ? nameA : nameB})</b></span>
        <span>サイド選択: <b>{match.side_pair}({match.side_pair === 'A' ? nameA : nameB})</b></span>
        {match.status !== 'done' && <button className="btn btn-sm" onClick={() => setEditToss(true)}>トスを変更</button>}
      </div>

      {affRow}
      <ScoreBoard st={st} />
      {rulesBox}
      {match.status !== 'done' && (
        <ServeSetup st={st} onToss={(toss) => {
          const ns = rebuild(st, { toss });
          void board.patchMatch(match.id, { serve_cfg: serveCfgFor(match, toss), ...(st.pointNo > 0 ? scorePatch(match, ns, new Date()) : {}) });
        }} />
      )}

      {practice && match.status !== 'done' && !st.finished && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white p-2" role="radiogroup" aria-label="サーブの方向" data-testid="dir-picker">
          <span className="text-xs font-bold">サーブ方向(次の1点に記録)</span>
          {([['cross', 'クロス'], ['rcross', '逆クロス'], [null, '記録しない']] as const).map(([k, l]) => (
            <button key={String(k)} type="button" role="radio" aria-checked={dir === k} data-testid={`dir-${k ?? 'none'}`} onClick={() => setDir(k)}
              className={`min-h-[40px] rounded-lg border px-3 text-sm font-bold ${dir === k ? 'border-brand bg-brand-light text-brand-dark' : 'border-slate-300 bg-white text-slate-600'}`}>{l}</button>
          ))}
        </div>
      )}
      {match.status !== 'done' && (
        <div className="grid grid-cols-2 gap-3">
          <button className="btn !min-h-[88px] border-brand bg-brand text-lg font-extrabold text-white hover:bg-brand-dark" disabled={st.finished} onClick={() => add('A')} aria-label={`Aに1ポイント(${nameA})`}>
            A +1<span className="block truncate text-xs font-semibold opacity-90">{nameA}</span>
          </button>
          <button className="btn !min-h-[88px] border-accent bg-accent text-lg font-extrabold text-white hover:opacity-90" disabled={st.finished} onClick={() => add('B')} aria-label={`Bに1ポイント(${nameB})`}>
            B +1<span className="block truncate text-xs font-semibold opacity-90">{nameB}</span>
          </button>
        </div>
      )}
      {match.status !== 'done' && (
        <button className="btn w-full" disabled={st.pointNo === 0} onClick={doUndo}>↶ 1ポイント戻す(Undo)</button>
      )}
      {practice && match.status !== 'done' && <SubstitutionBox match={match} board={board} />}
      {practice && match.status !== 'done' && (
        <button className="btn w-full" data-testid="timeup-btn" disabled={busy} onClick={() => {
          if (!window.confirm(`時間切れで終了します。現在のスコア(${match.games_a}-${match.games_b}${match.points_a + match.points_b > 0 ? `・進行中ゲーム ${match.points_a}-${match.points_b}` : ''})のまま結果として保存します。ゲーム数が同じ場合は引き分けになります。よろしいですか?`)) return;
          void board.patchMatch(match.id, timeUpPatch(match, new Date()));
        }}>⏱ 時間切れで終了(この時点のスコアで保存)</button>
      )}
      {onRetire && match.status !== 'done' && (
        <button className="btn btn-danger w-full" onClick={onRetire} data-testid="retire-r">棄権(R)で終了する</button>
      )}
      {onSwitchHq && match.status !== 'done' && (
        <button className="btn w-full" onClick={onSwitchHq} data-testid="switch-hq">ここから結果だけの入力に切り替える(ここまでのゲームを引き継ぎます)</button>
      )}

      {match.status === 'review' && st.finished && (
        <div className="rounded-xl border-2 border-emerald-400 bg-emerald-50 p-3">
          <p className="text-base font-extrabold text-emerald-800">試合終了 — 勝者: {winnerName}({st.gamesA}-{st.gamesB})</p>
          <p className="mt-1 text-xs text-emerald-900">内容を確認して「結果を確定」を押すと、次の試合の枠へ勝者が反映されます。間違いがあれば上の「1ポイント戻す」で修正できます。</p>
          <label className="mt-2 flex min-h-[40px] cursor-pointer items-center gap-2 text-sm">
            <input type="checkbox" className="h-4 w-4" checked={match.sign_confirmed} onChange={(e) => void board.patchMatch(match.id, { sign_confirmed: e.target.checked })} />
            勝者のサイン確認済み(採点票)
          </label>
          <button className="btn btn-primary mt-2 w-full" disabled={busy} onClick={() => { setBusy(true); void onFinalize().finally(() => setBusy(false)); }}>結果を確定(次の枠へ反映)</button>
        </div>
      )}
      {match.status === 'done' && (
        <div className="space-y-2">
          {isTimeUp(match) ? (
            <p className="notice border-amber-200 bg-amber-50 font-bold text-amber-900" data-testid="timeup-done">時間切れで終了 — {timeUpText(match)}{match.winner_entry_id ? `(勝者: ${match.winner_entry_id === match.entry_a ? nameA : nameB})` : ''}</p>
          ) : (
            <p className="notice border-emerald-200 bg-emerald-50 font-bold text-emerald-800">確定済み — 勝者: {winnerName}({st.gamesA}-{st.gamesB})</p>
          )}
          <button className="btn" disabled={busy} onClick={() => { setBusy(true); void onReopen().finally(() => setBusy(false)); }}>確定を取り消して修正する</button>
        </div>
      )}

      <section>
        <h3 className="mb-1 text-sm font-bold">ポイント履歴({st.history.length}点)</h3>
        {hist.length === 0 ? (
          <p className="text-sm text-slate-500">まだポイントが入力されていません。</p>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full min-w-[560px] border-collapse text-xs">
              <thead className="bg-slate-100 text-left">
                <tr>{['通算', 'ゲーム', '得点', 'サーバー→レシーバー(サイド)', 'ゲームスコア', 'ゲーム数', '累計'].map((h) => <th key={h} className="px-2 py-1.5">{h}</th>)}</tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.n} className={`border-t border-slate-100 ${r.gameWon ? 'bg-emerald-50' : ''}`}>
                    <td className="px-2 py-1 font-bold">P{r.n}</td>
                    <td className="px-2 py-1">{r.game}{r.isFinal ? '(F)' : ''}-{r.gp}</td>
                    <td className="px-2 py-1 font-bold">{r.scorer}{r.gameWon ? ' ★G' : ''}</td>
                    <td className="px-2 py-1">{r.serverId}:{r.serverName} → {r.receiverId}:{r.receiverName}({r.court === 'D' ? 'デュース' : 'アド'}){r.dir ? ` / ${r.dir === 'cross' ? 'クロス' : '逆クロス'}` : ''}</td>
                    <td className="px-2 py-1 tabular-nums">{r.scoreA}-{r.scoreB}{r.changeSides ? ' ⇄' : ''}</td>
                    <td className="px-2 py-1 tabular-nums">{r.gamesA}-{r.gamesB}</td>
                    <td className="px-2 py-1 tabular-nums">{r.totalA}-{r.totalB}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {hist.length > 12 && <button className="btn btn-sm mt-1" onClick={() => setShowAll((v) => !v)}>{showAll ? '最新12点のみ表示' : `すべて表示(${hist.length}点)`}</button>}
      </section>
    </div>
  );
}
