'use client';

import { useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { getRepository } from '@/lib/repository';
import type { Match, SubmissionPayload, Tournament } from '@/lib/types';
import { checkResult, gamesToWin, REASON_LABEL, type FinishReason, type Side } from '@/lib/tennisEngine';
import { cfgOf, matchResultText, toEntryMap, type EntryMap } from '@/lib/matchOps';
import { Logo } from './Logo';

const REASONS: FinishReason[] = ['normal', 'def', 'ret', 'wo'];
const num = (s: string): number => (s.trim() === '' ? NaN : Number(s));

/** 選手・ペア用: 審判がつかない試合のスコア結果を送信する(運営が承認するまで反映されません) */
export function ReportForm() {
  const sp = useSearchParams();
  const tid = sp.get('tournament') ?? '';
  const mid = sp.get('match') ?? '';
  const [t, setT] = useState<Tournament | null | undefined>(undefined);
  const [m, setM] = useState<Match | null>(null);
  const [map, setMap] = useState<EntryMap>(new Map());

  const [side, setSide] = useState<Side | ''>('');
  const [reason, setReason] = useState<FinishReason>('normal');
  const [ga, setGa] = useState('');
  const [gb, setGb] = useState('');
  const [rows, setRows] = useState<{ a: string; b: string }[]>([]);
  const [winner, setWinner] = useState<Side | ''>('');
  const [note, setNote] = useState('');
  const [err, setErr] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    const repo = getRepository();
    (async () => {
      try {
        const [tt, board] = await Promise.all([repo.getPublicTournament(tid), repo.getPublicBoard(tid)]);
        if (!alive) return;
        setT(tt);
        const mm = board?.matches.find((x) => x.id === mid) ?? null;
        setM(mm);
        setMap(toEntryMap(board?.entries ?? []));
      } catch {
        if (alive) setT(null);
      }
    })();
    return () => {
      alive = false;
    };
  }, [tid, mid]);

  const shell = (children: React.ReactNode) => (
    <main className="mx-auto min-h-screen max-w-md space-y-4 px-4 py-6">
      <div className="flex items-center gap-2">
        <Logo size={30} />
        <span className="text-base font-extrabold text-brand-dark">スグライブ 結果送信</span>
      </div>
      {children}
    </main>
  );

  if (t === undefined) return shell(<p className="text-sm text-slate-500">読み込み中…</p>);
  if (!t || !m)
    return shell(
      <section className="card py-10 text-center">
        <h1 className="text-xl font-extrabold text-brand-dark">大会準備中・公開前</h1>
        <p className="mt-2 text-sm text-slate-600">この試合の結果送信は、まだ受け付けていません。</p>
      </section>,
    );

  const nameA = (m.entry_a && map.get(m.entry_a)?.name) || 'ペアA';
  const nameB = (m.entry_b && map.get(m.entry_b)?.name) || 'ペアB';
  const w = gamesToWin(m.game_format);
  const gaN = num(ga);
  const gbN = num(gb);
  const rowCount = Number.isInteger(gaN) && Number.isInteger(gbN) ? Math.min(Math.max(gaN + gbN, 0), m.game_format) : 0;
  const derived: Side | null = reason === 'normal' ? (gaN === w && gbN < w ? 'A' : gbN === w && gaN < w ? 'B' : null) : null;

  if (m.status === 'done')
    return shell(
      <section className="card space-y-1 text-center">
        <p className="text-base font-bold">{nameA} vs {nameB}</p>
        <p className="text-sm text-slate-600">この試合は確定済みです(結果 {matchResultText(m)})。</p>
      </section>,
    );

  if (sent)
    return shell(
      <section className="card space-y-2 text-center">
        <h1 className="text-xl font-extrabold text-emerald-700">送信しました</h1>
        <p className="text-sm text-slate-600">運営(本部)が内容を確認して承認すると、試合結果として反映されます。しばらくお待ちください。</p>
        <button className="btn" onClick={() => { setSent(false); setGa(''); setGb(''); setRows([]); setNote(''); }}>修正して再送信する</button>
      </section>,
    );

  const submit = async () => {
    setErr('');
    if (!side) return setErr('あなたの側(A/B)を選択してください');
    const games = rows.slice(0, rowCount).map((r) => ({ a: num(r.a), b: num(r.b) }));
    const win = reason === 'normal' ? derived : winner || null;
    const ga0 = reason !== 'normal' && Number.isNaN(gaN) ? 0 : gaN;
    const gb0 = reason !== 'normal' && Number.isNaN(gbN) ? 0 : gbN;
    const check = checkResult(cfgOf(m), { reason, gamesA: ga0, gamesB: gb0, games, winner: win });
    if (!check.ok) return setErr(check.error);
    const payload: SubmissionPayload = {
      reason,
      games_a: check.gamesA,
      games_b: check.gamesB,
      games: games.filter((g) => Number.isInteger(g.a) && Number.isInteger(g.b)),
      winner: check.winner,
      note: note.trim().slice(0, 200) || undefined,
    };
    setBusy(true);
    try {
      const ok = await getRepository().submitResult(m.id, side, payload);
      if (!ok) setErr('送信できませんでした。公開前、または確定済みの試合の可能性があります。');
      else setSent(true);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const radio = (active: boolean) => `flex min-h-[48px] flex-1 cursor-pointer items-center justify-center rounded-lg border px-2 text-center text-sm font-bold ${active ? 'border-brand bg-brand-light text-brand-dark' : 'border-slate-300 bg-white text-slate-600'}`;

  return shell(
    <>
      <section className="card space-y-1">
        <p className="text-xs text-slate-500">{t.name} / {m.round_label || `第${m.round_no}回戦`}{m.court_no ? ` / 第${m.court_no}コート` : ''}</p>
        <p className="break-words text-lg font-extrabold"><span className="text-brand">A {nameA}</span><br /><span className="text-accent">B {nameB}</span></p>
        <p className="text-xs text-slate-500">{m.game_format}ゲームマッチ({w}ゲーム先取)</p>
      </section>

      <section className="card space-y-4">
        <fieldset>
          <legend className="label">あなたはどちらのペアですか?</legend>
          <div className="flex gap-2" role="radiogroup" aria-label="あなたの側">
            {(['A', 'B'] as const).map((s) => (
              <label key={s} className={radio(side === s)}>
                <input type="radio" className="sr-only" name="me" checked={side === s} onChange={() => setSide(s)} />
                {s}: {s === 'A' ? nameA : nameB}
              </label>
            ))}
          </div>
        </fieldset>

        <div>
          <label className="label" htmlFor="r-reason">終了の種類</label>
          <select id="r-reason" className="input" value={reason} onChange={(e) => setReason(e.target.value as FinishReason)}>
            {REASONS.map((r) => <option key={r} value={r}>{REASON_LABEL[r]}</option>)}
          </select>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label" htmlFor="r-ga">A のゲーム数</label>
            <input id="r-ga" type="number" inputMode="numeric" min={0} max={w} className="input text-center text-xl" value={ga} onChange={(e) => { setGa(e.target.value); setRows([]); }} />
          </div>
          <div>
            <label className="label" htmlFor="r-gb">B のゲーム数</label>
            <input id="r-gb" type="number" inputMode="numeric" min={0} max={w} className="input text-center text-xl" value={gb} onChange={(e) => { setGb(e.target.value); setRows([]); }} />
          </div>
        </div>

        {rowCount > 0 && (
          <fieldset>
            <legend className="label">各ゲームのスコア(わかる範囲で・任意)</legend>
            <div className="space-y-1.5">
              {Array.from({ length: rowCount }, (_, i) => (
                <div key={i} className="flex items-center gap-2">
                  <span className="w-20 shrink-0 text-xs font-bold text-slate-600">{i === 2 * (w - 1) ? 'ファイナル' : `第${i + 1}ゲーム`}</span>
                  <input aria-label={`第${i + 1}ゲーム A`} type="number" inputMode="numeric" min={0} className="input w-20 text-center" value={rows[i]?.a ?? ''} onChange={(e) => setRows((p) => { const n = [...p]; n[i] = { a: e.target.value, b: n[i]?.b ?? '' }; return n; })} />
                  <span>-</span>
                  <input aria-label={`第${i + 1}ゲーム B`} type="number" inputMode="numeric" min={0} className="input w-20 text-center" value={rows[i]?.b ?? ''} onChange={(e) => setRows((p) => { const n = [...p]; n[i] = { a: n[i]?.a ?? '', b: e.target.value }; return n; })} />
                </div>
              ))}
            </div>
          </fieldset>
        )}

        {reason === 'normal' ? (
          <p className="text-sm">勝者(自動判定): <b>{derived === 'A' ? nameA : derived === 'B' ? nameB : '―'}</b></p>
        ) : (
          <div>
            <label className="label" htmlFor="r-win">勝者</label>
            <select id="r-win" className="input" value={winner} onChange={(e) => setWinner(e.target.value as Side | '')}>
              <option value="">選択してください</option>
              <option value="A">A: {nameA}</option>
              <option value="B">B: {nameB}</option>
            </select>
          </div>
        )}

        <div>
          <label className="label" htmlFor="r-note">連絡事項(任意)</label>
          <textarea id="r-note" className="input min-h-[72px]" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} />
        </div>

        {err && <p role="alert" className="notice border-red-200 bg-red-50 text-red-800">{err}</p>}
        <button className="btn btn-primary w-full" disabled={busy} onClick={() => void submit()}>結果を送信する</button>
        <p className="text-center text-xs text-slate-500">送信後は運営の承認で確定します。相手ペアと結果を確認してから送信してください。</p>
      </section>
    </>,
  );
}
