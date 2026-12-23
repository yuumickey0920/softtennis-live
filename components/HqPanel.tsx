'use client';

import { useMemo, useState } from 'react';
import type { Match } from '@/lib/types';
import { gamesToWin, REASON_LABEL, type FinishReason, type ResultInput, type Side } from '@/lib/tennisEngine';
import { cfgOf, namesOf, STATUS_LABEL } from '@/lib/matchOps';
import type { Board } from './useBoard';

interface Props {
  match: Match;
  board: Board;
  commit(input: ResultInput, opts: { mode: 'hq' | 'self'; reason: FinishReason; start_time?: string; end_time?: string; note?: string }): Promise<string | null>;
  onReopen(): Promise<void>;
  initialReason?: FinishReason;
}

const num = (s: string): number => (s.trim() === '' ? NaN : Number(s));
const REASONS: FinishReason[] = ['normal', 'def', 'ret', 'wo', 'dq'];

/** 本部(結果入力): 途中の1点入力なしで、最終ゲームカウント・各ゲーム内訳・勝者・終了理由を直接入力して確定する */
export function HqPanel({ match, board, commit, onReopen, initialReason }: Props) {
  const names = namesOf(match, board.entryMap);
  const cfg = cfgOf(match);
  const w = gamesToWin(cfg.gameFormat);
  const [reason, setReason] = useState<FinishReason>(initialReason ?? 'normal');
  const [note, setNote] = useState(match.finish_note ?? '');
  // 審判入力の途中から切り替えた場合は、ここまでに決まったゲームを引き継いで入力済みにする
  const carry = match.status !== 'done' && match.score_log.length > 0;
  const [ga, setGa] = useState(carry ? String(match.games_a) : '');
  const [gb, setGb] = useState(carry ? String(match.games_b) : '');
  const [rows, setRows] = useState<{ a: string; b: string }[]>(() =>
    Array.from({ length: cfg.gameFormat }, (_, i) => (carry && match.games[i] ? { a: String(match.games[i].a), b: String(match.games[i].b) } : { a: '', b: '' })),
  );
  const [winner, setWinner] = useState<Side | ''>('');
  const [start, setStart] = useState(match.start_time);
  const [end, setEnd] = useState(match.end_time);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const gaN = num(ga);
  const gbN = num(gb);
  const rowCount = useMemo(() => (Number.isInteger(gaN) && Number.isInteger(gbN) ? Math.min(Math.max(gaN + gbN, 0), cfg.gameFormat) : 0), [gaN, gbN, cfg.gameFormat]);
  const derived: Side | null = reason === 'normal' ? (gaN === w && gbN < w ? 'A' : gbN === w && gaN < w ? 'B' : null) : null;

  if (!match.entry_a || !match.entry_b)
    return <p className="notice border-amber-200 bg-amber-50 text-amber-900">対戦相手が決まっていないため、結果を入力できません。</p>;

  if (match.status === 'done')
    return (
      <div className="space-y-2">
        <p className="notice border-emerald-200 bg-emerald-50 font-bold text-emerald-800">確定済み: {STATUS_LABEL.done} {match.games_a}-{match.games_b}({REASON_LABEL[match.finish_reason]}) 勝者 {match.winner_entry_id === match.entry_a ? names.A.pair : names.B.pair}{match.finish_note ? `(${match.finish_note})` : ''}</p>
        <button className="btn" disabled={busy} onClick={() => { setBusy(true); void onReopen().finally(() => setBusy(false)); }}>確定を取り消して修正する</button>
      </div>
    );

  const submit = async () => {
    setErr('');
    setBusy(true);
    try {
      const input: ResultInput = {
        reason,
        // 通常終了以外(棄権・不戦勝など)は、空欄のゲーム数を0として扱う
        gamesA: reason !== 'normal' && Number.isNaN(gaN) ? 0 : gaN,
        gamesB: reason !== 'normal' && Number.isNaN(gbN) ? 0 : gbN,
        games: rows.slice(0, rowCount).map((r) => ({ a: num(r.a), b: num(r.b) })),
        winner: reason === 'normal' ? derived : winner || null,
      };
      const e = await commit(input, { mode: 'hq', reason, start_time: start, end_time: end, note });
      if (e) setErr(e);
    } finally {
      setBusy(false);
    }
  };

  const winnerName = (s: Side | null) => (s === 'A' ? names.A.pair || 'ペアA' : s === 'B' ? names.B.pair || 'ペアB' : '―');

  return (
    <div className="space-y-4">
      {match.score_log.length > 0 && <p className="notice border-amber-200 bg-amber-50 text-amber-900">審判入力の途中データ(P1〜P{match.score_log.length})があります。ここまでに決まったゲーム({match.games_a}-{match.games_b})を入力済みにしてあります。残りの結果を入力して確定すると、ポイントごとの履歴は結果のみの記録に置き換わります。</p>}
      <div>
        <label className="label" htmlFor="reason">終了理由</label>
        <select id="reason" className="input" value={reason} onChange={(e) => setReason(e.target.value as FinishReason)}>
          {REASONS.map((r) => <option key={r} value={r}>{REASON_LABEL[r]}</option>)}
        </select>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="label" htmlFor="ga">A ゲーム数 <span className="font-normal text-slate-500">({names.A.pair || 'ペアA'})</span></label>
          <input id="ga" type="number" inputMode="numeric" min={0} max={w} className="input text-center text-xl" value={ga} onChange={(e) => setGa(e.target.value)} />
        </div>
        <div>
          <label className="label" htmlFor="gb">B ゲーム数 <span className="font-normal text-slate-500">({names.B.pair || 'ペアB'})</span></label>
          <input id="gb" type="number" inputMode="numeric" min={0} max={w} className="input text-center text-xl" value={gb} onChange={(e) => setGb(e.target.value)} />
        </div>
      </div>

      {rowCount > 0 && (
        <fieldset>
          <legend className="label">各ゲームの内訳(任意・入力した場合は検証します)</legend>
          <div className="space-y-1.5">
            {Array.from({ length: rowCount }, (_, i) => {
              const isFinal = i === 2 * (w - 1);
              return (
                <div key={i} className="flex items-center gap-2">
                  <span className={`w-16 shrink-0 text-xs font-bold ${isFinal ? 'text-amber-700' : 'text-slate-600'}`}>{isFinal ? 'ファイナル' : `第${i + 1}ゲーム`}</span>
                  <input aria-label={`第${i + 1}ゲーム A`} type="number" inputMode="numeric" min={0} className="input w-20 text-center" value={rows[i]?.a ?? ''} onChange={(e) => setRows((p) => p.map((r, k) => (k === i ? { ...r, a: e.target.value } : r)))} />
                  <span>-</span>
                  <input aria-label={`第${i + 1}ゲーム B`} type="number" inputMode="numeric" min={0} className="input w-20 text-center" value={rows[i]?.b ?? ''} onChange={(e) => setRows((p) => p.map((r, k) => (k === i ? { ...r, b: e.target.value } : r)))} />
                </div>
              );
            })}
          </div>
        </fieldset>
      )}

      {reason === 'normal' ? (
        <p className="text-sm">勝者(ゲームカウントから自動判定): <b>{winnerName(derived)}</b></p>
      ) : (
        <div>
          <label className="label" htmlFor="winner">勝者</label>
          <select id="winner" className="input" value={winner} onChange={(e) => setWinner(e.target.value as Side | '')}>
            <option value="">選択してください</option>
            <option value="A">A: {names.A.pair || 'ペアA'}</option>
            <option value="B">B: {names.B.pair || 'ペアB'}</option>
          </select>
        </div>
      )}

      {reason !== 'normal' && reason !== 'dq' && (
        <div>
          <label className="label" htmlFor="rnote">棄権(R)の理由メモ(任意)</label>
          <input id="rnote" className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="例: 体調不良・遅刻" />
        </div>
      )}
      <div className="grid grid-cols-2 gap-3">
        <div><label className="label" htmlFor="hs">開始時刻(任意)</label><input id="hs" type="time" className="input" value={start} onChange={(e) => setStart(e.target.value)} /></div>
        <div><label className="label" htmlFor="he">終了時刻(空欄なら確定時刻)</label><input id="he" type="time" className="input" value={end} onChange={(e) => setEnd(e.target.value)} /></div>
      </div>

      {err && <p role="alert" className="notice border-red-200 bg-red-50 text-red-800">{err}</p>}
      <button className="btn btn-primary w-full" disabled={busy} onClick={() => void submit()}>結果を確定して次の枠へ反映</button>
    </div>
  );
}
