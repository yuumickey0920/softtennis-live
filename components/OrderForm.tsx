'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { getRepository } from '@/lib/repository';
import { ORDER_ERROR_TEXT, checkOrderPayload, emptyPayload, normalizePayload, slotSpecs, slotTitle, type OrderPayload, type OrderTeamTie, type OrderTeamView } from '@/lib/orders';
import type { Tournament } from '@/lib/types';
import { Logo } from './Logo';
import { OrderSheet } from './OrderSheet';

export const roundNo = (label: string): string => label.match(/\d+/)?.[0] ?? label;
export const catMark = (c: string): string => (/女/.test(c) ? '女' : /男/.test(c) ? '男' : '');

/** チーム代表者用(スマホ・縦スクロール): チーム名+4桁コードで本人確認 → オーダー票を入力して提出 */
export function OrderForm() {
  const sp = useSearchParams();
  const tid = sp.get('tournament') ?? '';
  const repo = useMemo(() => getRepository(), []);
  const [t, setT] = useState<Tournament | null | undefined>(undefined);
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [view, setView] = useState<OrderTeamView | null>(null);
  const [tie, setTie] = useState<OrderTeamTie | null>(null);
  const [payload, setPayload] = useState<OrderPayload | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    repo.getPublicTournament(tid).then((x) => alive && setT(x)).catch(() => alive && setT(null));
    return () => { alive = false; };
  }, [repo, tid]);

  const specs = useMemo(() => slotSpecs(t?.settings), [t]);

  const load = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setErr('');
    if (!name.trim() || !code.trim()) return setErr('チーム名と4桁のコードを入力してください');
    setBusy(true);
    try {
      const r = await repo.orderTeamList(tid, name, code);
      if (r.ok) setView(r.view);
      else setErr(ORDER_ERROR_TEXT[r.error]);
    } catch {
      setErr('通信に失敗しました。もう一度お試しください。');
    } finally {
      setBusy(false);
    }
  };
  const open = (x: OrderTeamTie) => {
    setTie(x);
    setDone(null);
    setErr('');
    setPayload(x.own ? normalizePayload(specs, x.own) : emptyPayload(specs));
  };
  const setName_ = (si: number, pi: number, key: 'names' | 'kana', v: string) =>
    setPayload((p) => (p ? { slots: p.slots.map((s, i) => (i === si ? { ...s, [key]: s[key].map((x, j) => (j === pi ? v : x)) } : s)) } : p));

  const submit = async () => {
    if (!tie || !payload) return;
    setErr('');
    const msg = checkOrderPayload(specs, payload);
    if (msg) return setErr(msg);
    if (!window.confirm('この内容で提出します。提出後は本部に依頼しないと変更できません。よろしいですか?')) return;
    setBusy(true);
    try {
      const r = await repo.orderTeamSubmit(tid, tie.tie_id, name, code, normalizePayload(specs, payload));
      if (r.ok) {
        setDone(r.submitted_hm);
        const again = await repo.orderTeamList(tid, name, code);
        if (again.ok) {
          setView(again.view);
          setTie(again.view.ties.find((x) => x.tie_id === tie.tie_id) ?? null);
        }
      } else setErr(r.error === 'invalid' && r.message ? r.message : ORDER_ERROR_TEXT[r.error]);
    } catch {
      setErr('通信に失敗しました。もう一度お試しください(入力内容は消えていません)。');
    } finally {
      setBusy(false);
    }
  };

  const closed = t === null || (t && !t.settings.order_open);
  return (
    <main className="mx-auto min-h-screen max-w-md space-y-4 px-4 py-6 pb-24">
      <div className="flex items-center gap-2"><Logo size={30} /><span className="text-base font-extrabold text-brand-dark">スグライブ オーダー票提出</span></div>
      {t === undefined ? (
        <p className="text-sm text-slate-500">読み込み中…</p>
      ) : closed ? (
        <p className="card text-center text-sm text-slate-600" data-testid="order-closed">この大会ではスマホからのオーダー票提出を受け付けていません。本部へ紙のオーダー票をご提出ください。</p>
      ) : !view ? (
        <form onSubmit={(e) => void load(e)} className="card space-y-3" noValidate>
          <h1 className="text-lg font-extrabold">{t!.name}</h1>
          <p className="text-xs text-slate-600">チーム代表者の方は、チーム名と本部から案内された4桁のコードを入力してください。</p>
          <div>
            <label className="label" htmlFor="od-name">チーム名</label>
            <input id="od-name" className="input" value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" />
          </div>
          <div>
            <label className="label" htmlFor="od-code">4桁のコード</label>
            <input id="od-code" className="input" inputMode="numeric" maxLength={4} value={code} onChange={(e) => setCode(e.target.value)} autoComplete="off" />
          </div>
          {err && <p role="alert" className="notice border-red-200 bg-red-50 text-red-800">{err}</p>}
          <button className="btn btn-primary w-full" disabled={busy}>確認して進む</button>
        </form>
      ) : !tie ? (
        <section className="space-y-3">
          <h1 className="text-lg font-extrabold">{view.team_name} のオーダー票</h1>
          {view.ties.length === 0 && <p className="card text-sm text-slate-600">提出できる対戦がまだありません。対戦相手が決まるとここに表示されます。</p>}
          {[...new Set(view.ties.map((x) => x.category))].map((cat) => (
            <div key={cat || '-'} className="space-y-2" data-testid={`cat-${cat || 'none'}`}>
              {(cat || new Set(view.ties.map((x) => x.category)).size > 1) && <h2 className="rounded-lg bg-brand-light px-3 py-1 text-sm font-extrabold text-brand-dark">{cat || '種別なし'}のオーダー票</h2>}
              {view.ties.filter((x) => x.category === cat).map((x) => (
            <button key={x.tie_id} onClick={() => open(x)} data-testid="order-tie" className="card block w-full text-left hover:border-brand">
              <p className="font-bold">{x.draw ? `${x.draw} ` : ''}{x.round_label} 対 {x.opponent}</p>
              <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-600">
                {x.court_no ? `第${x.court_no}コート` : 'コート未定'}
                <span className={`badge ${x.status === 'submitted' ? 'badge-live' : x.status === 'returned' ? 'badge-draft' : ''}`}>{x.status === 'submitted' ? `提出済み ${x.own_hm}` : x.status === 'returned' ? '差し戻し(再提出してください)' : '未提出'}</span>
              </p>
            </button>
              ))}
            </div>
          ))}
          <button className="btn w-full" onClick={() => { setView(null); setCode(''); }}>別のチームで入りなおす</button>
        </section>
      ) : (
        <section className="space-y-4">
          <button className="btn btn-sm" onClick={() => { setTie(null); setDone(null); setErr(''); }}>← 対戦一覧</button>
          <div className="card space-y-1 text-sm">
            <p className="text-xs text-slate-500">ソフトテニスオーダー票(本部提出用)</p>
            <p><b>種別</b> {catMark(tie.category) || tie.category || '—'}　<b>No.</b> {tie.team_no ?? view.team_no ?? '—'}</p>
            <p><b>チーム名</b> {view.team_name}</p>
            <p><b>第 {roundNo(tie.round_label)} 回戦</b>　対 <b>{tie.opponent}</b> 戦用</p>
            <p className="text-xs text-red-700">※対戦相手決定後10分以内に提出してください。</p>
            <p className="text-xs text-slate-600">提出時間: {tie.status === 'submitted' ? tie.own_hm : done ?? '提出時に自動で記録されます'}</p>
          </div>
          {tie.status === 'submitted' ? (
            <>
              <p role="status" className="notice border-green-200 bg-green-50 text-green-800" data-testid="order-submitted">提出済みです({tie.own_hm})。変更したい場合は本部に「差し戻し」を依頼してください。</p>
              <OrderSheet head={{ category: catMark(tie.category), no: tie.team_no ?? view.team_no, team: view.team_name, round: roundNo(tie.round_label), opponent: tie.opponent, hm: tie.own_hm }} specs={specs} payload={tie.own} className="border p-2 text-[11px]" />
            </>
          ) : (
            payload && (
              <>
                {tie.status === 'returned' && <p className="notice border-amber-200 bg-amber-50 text-amber-900">差し戻されました。修正して再提出してください。</p>}
                {specs.map((sp, si) => (
                  <fieldset key={sp.no} className="card space-y-2" data-testid={`slot-${sp.no}`}>
                    <legend className="px-1 text-sm font-extrabold">{slotTitle(sp)}</legend>
                    {payload.slots[si].names.map((_, pi) => (
                      <div key={pi} className="grid grid-cols-1 gap-1">
                        <label className="label" htmlFor={`n${si}_${pi}`}>{sp.kind === 'S' ? '選手名' : `選手${pi + 1}`}</label>
                        <input id={`n${si}_${pi}`} className="input" placeholder="氏名" value={payload.slots[si].names[pi]} onChange={(e) => setName_(si, pi, 'names', e.target.value)} autoComplete="off" />
                        <input id={`k${si}_${pi}`} aria-label={`${sp.no}番 選手${pi + 1} ふりがな`} className="input text-sm" placeholder="ふりがな" value={payload.slots[si].kana[pi]} onChange={(e) => setName_(si, pi, 'kana', e.target.value)} autoComplete="off" />
                      </div>
                    ))}
                    {sp.optional && <p className="text-xs text-slate-500">この枠は任意です。使わない場合は空欄のままで提出できます。</p>}
                  </fieldset>
                ))}
                {err && <p role="alert" className="notice border-red-200 bg-red-50 text-red-800">{err}</p>}
                <button className="btn btn-primary w-full" disabled={busy} onClick={() => void submit()} data-testid="order-submit">オーダーを提出する</button>
              </>
            )
          )}
          {tie.status === 'submitted' && err && <p role="alert" className="notice border-red-200 bg-red-50 text-red-800">{err}</p>}
          <Link href={`/live?tournament=${tid}`} className="block text-center text-sm font-bold text-brand underline">試合速報を見る</Link>
        </section>
      )}
    </main>
  );
}
