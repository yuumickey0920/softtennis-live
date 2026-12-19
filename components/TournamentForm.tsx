'use client';

import { useState } from 'react';
import type { GameFormat, Tournament, TournamentInput, TournamentKind, Venue } from '@/lib/types';
import { MAX_COURTS_PER_VENUE, newVenue, normalizeInput, sumCourts } from '@/lib/tournament';

function today(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

interface Props {
  initial?: Tournament;
  submitLabel: string;
  onSubmit(input: TournamentInput): Promise<void>;
  onCancel?(): void;
}

export function TournamentForm({ initial, submitLabel, onSubmit, onCancel }: Props) {
  const [name, setName] = useState(initial?.name ?? '');
  const [heldOn, setHeldOn] = useState(initial?.held_on || today());
  const [kind, setKind] = useState<TournamentKind>(initial?.kind ?? 'individual');
  const [format, setFormat] = useState<GameFormat>(initial?.game_format ?? 7);
  const [venues, setVenues] = useState<Venue[]>(initial?.venues?.length ? initial.venues.map((v) => ({ ...v })) : [newVenue()]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const setVenue = (i: number, patch: Partial<Venue>) => setVenues((vs) => vs.map((v, k) => (k === i ? { ...v, ...patch } : v)));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const input = normalizeInput({ name, held_on: heldOn, kind, game_format: format, venues });
      await onSubmit(input);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const radio = (active: boolean) =>
    `flex min-h-[44px] flex-1 cursor-pointer items-center justify-center rounded-lg border px-3 text-sm font-bold ${active ? 'border-brand bg-brand-light text-brand-dark' : 'border-slate-300 bg-white text-slate-600'}`;

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <div>
        <label className="label" htmlFor="tname">大会名</label>
        <input id="tname" className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="例: 第30回 ○○市民ソフトテニス大会" maxLength={120} required />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="tdate">開催日</label>
          <input id="tdate" type="date" className="input" value={heldOn} onChange={(e) => setHeldOn(e.target.value)} required />
        </div>
        <div>
          <span className="label">種別</span>
          <div className="flex gap-2" role="radiogroup" aria-label="種別">
            {([['individual', '個人戦'], ['team', '団体戦']] as const).map(([k, l]) => (
              <label key={k} className={radio(kind === k)}>
                <input type="radio" className="sr-only" name="kind" checked={kind === k} onChange={() => setKind(k)} />{l}
              </label>
            ))}
          </div>
        </div>
      </div>
      <div>
        <span className="label">ゲーム数(1試合)</span>
        <div className="flex gap-2" role="radiogroup" aria-label="ゲーム数">
          {([3, 5, 7, 9] as const).map((g) => (
            <label key={g} className={radio(format === g)}>
              <input type="radio" className="sr-only" name="fmt" checked={format === g} onChange={() => setFormat(g)} />{g}ゲームマッチ
            </label>
          ))}
        </div>
      </div>

      <fieldset className="space-y-2">
        <legend className="label">会場・コート数(合計 {sumCourts(venues.map((v) => ({ ...v, courts: Number(v.courts) || 0 })))} コート)</legend>
        {venues.map((v, i) => (
          <div key={v.id} className="flex items-end gap-2">
            <div className="flex-1">
              <label className="sr-only" htmlFor={`vn${i}`}>会場名 {i + 1}</label>
              <input id={`vn${i}`} className="input" value={v.name} onChange={(e) => setVenue(i, { name: e.target.value })} placeholder={`会場${i + 1}の名前`} maxLength={40} />
            </div>
            <div className="w-28">
              <label className="sr-only" htmlFor={`vc${i}`}>コート数 {i + 1}</label>
              <div className="flex items-center gap-1">
                <input id={`vc${i}`} type="number" inputMode="numeric" min={1} max={MAX_COURTS_PER_VENUE} className="input" value={v.courts} onChange={(e) => setVenue(i, { courts: e.target.value === '' ? ('' as unknown as number) : Number(e.target.value) })} />
                <span className="text-sm text-slate-500">面</span>
              </div>
            </div>
            <button type="button" className="btn btn-sm btn-danger" disabled={venues.length === 1} onClick={() => setVenues((vs) => vs.filter((_, k) => k !== i))} aria-label={`会場${i + 1}を削除`}>
              削除
            </button>
          </div>
        ))}
        <button type="button" className="btn btn-sm" onClick={() => setVenues((vs) => [...vs, newVenue(`会場${vs.length + 1}`, 2)])}>
          ＋ 会場を追加
        </button>
      </fieldset>

      {error && <p role="alert" className="notice border-red-200 bg-red-50 text-red-800">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <button className="btn btn-primary" disabled={busy}>{busy ? '保存中…' : submitLabel}</button>
        {onCancel && <button type="button" className="btn" onClick={onCancel} disabled={busy}>キャンセル</button>}
      </div>
    </form>
  );
}
