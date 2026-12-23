'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Repository } from '@/lib/repository';
import type { Tournament } from '@/lib/types';
import { siteOrigin } from '@/lib/config';
import { qrSvg } from '@/lib/qr';
import { FORMAT_CHOICES, STATE_LABEL, checkOrderPayload, emptyPayload, normalizePayload, orderLockedReason, orderPath, slotSpecs, slotTitle, stateOf, type OrderPayload, type OrderSide, type OrderSubmission } from '@/lib/orders';
import { validFormat } from '@/lib/team';
import { downloadCsv, resultsCsv } from '@/lib/csv';
import { roundTitle } from '@/lib/matchOps';
import type { Board } from './useBoard';
import { OrderSheet } from './OrderSheet';
import { MatchScoresheet, TeamScoresheet } from './Scoresheets';
import { catMark, roundNo } from './OrderForm';

type Edit = { tie: string; side: OrderSide; payload: OrderPayload } | null;
type Preview = { kind: 'order'; tie: string; side: OrderSide } | { kind: 'team'; tie: string } | { kind: 'match'; id: string } | null;

/** 運営: 団体戦オーダー票(枠の設定・提出用URL/QR・提出状況・差し戻し・代理修正・印刷)と、帳票(スコアシート・結果CSV) */
export function OrdersTab({ repo, t, board, onChanged }: { repo: Repository; t: Tournament; board: Board; onChanged(t: Tournament): void }) {
  const team = t.kind === 'team';
  const specs = useMemo(() => slotSpecs(t.settings), [t.settings]);
  const [subs, setSubs] = useState<OrderSubmission[]>([]);
  const [codes, setCodes] = useState<Record<string, string>>({});
  const [origin, setOrigin] = useState('');
  const [err, setErr] = useState('');
  const [copied, setCopied] = useState(false);
  const [edit, setEdit] = useState<Edit>(null);
  const [prev, setPrev] = useState<Preview>(null);
  const [custom, setCustom] = useState(specs.map((s) => s.kind).join(''));
  const on = !!t.settings.order_open;

  useEffect(() => setOrigin(siteOrigin()), []);
  const load = useCallback(async () => {
    if (!team) return;
    try {
      setSubs(await repo.listOrders(t.id));
      setCodes(await repo.listEntryCodes(t.id));
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  }, [repo, t.id, team]);
  useEffect(() => {
    void load();
    const id = window.setInterval(() => document.visibilityState === 'visible' && void load(), 8000);
    return () => window.clearInterval(id);
  }, [load]);

  const saveSettings = async (patch: Partial<Tournament['settings']>) => {
    setErr('');
    try {
      onChanged(await repo.updateSettings(t.id, { ...t.settings, ...patch }));
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  };
  const setFormat = (fmt: string) => {
    if (!validFormat(fmt)) return;
    const opt = (t.settings.order_optional ?? []).filter((n) => n <= fmt.length);
    setCustom(fmt);
    void saveSettings({ team_format: fmt, team_rubbers: fmt.length, order_optional: opt });
  };
  const toggleOptional = (no: number) => {
    const cur = new Set(t.settings.order_optional ?? []);
    if (cur.has(no)) cur.delete(no);
    else cur.add(no);
    void saveSettings({ order_optional: [...cur].sort((a, b) => a - b) });
  };
  const changeKind = (i: number) => setFormat(custom.slice(0, i) + (custom[i] === 'S' ? 'D' : 'S') + custom.slice(i + 1));

  const url = origin ? `${origin}${orderPath(t.id)}` : '';
  const svg = useMemo(() => (url ? qrSvg(url, { margin: 2 }) : ''), [url]);
  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  const ties = board.matches.filter((m) => !m.parent_id && !m.bye && m.entry_a && m.entry_b).sort((a, b) => a.round_no - b.round_no || (a.court_no ?? 99) - (b.court_no ?? 99) || (a.order_no ?? 99) - (b.order_no ?? 99));
  const nameOf = (id: string | null) => (id ? board.entryMap.get(id)?.name ?? '' : '');
  const noOf = (id: string | null) => (id ? [...board.entryMap.keys()].indexOf(id) + 1 : 0);
  const subOf = (tie: string, side: OrderSide) => subs.find((s) => s.tie_id === tie && s.side === side);

  const startEdit = (tie: string, side: OrderSide) => setEdit({ tie, side, payload: subOf(tie, side) ? normalizePayload(specs, subOf(tie, side)!.payload) : emptyPayload(specs) });
  const setCell = (si: number, pi: number, key: 'names' | 'kana', v: string) =>
    setEdit((e) => (e ? { ...e, payload: { slots: e.payload.slots.map((s, i) => (i === si ? { ...s, [key]: s[key].map((x, j) => (j === pi ? v : x)) } : s)) } } : e));
  const saveEdit = async () => {
    if (!edit) return;
    const msg = checkOrderPayload(specs, edit.payload);
    if (msg) return setErr(msg);
    try {
      await repo.saveOrderAdmin(t.id, edit.tie, edit.side, normalizePayload(specs, edit.payload));
      setEdit(null);
      setErr('');
      await load();
      await board.reload();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  };
  const giveBack = async (tie: string, side: OrderSide) => {
    if (!window.confirm('差し戻して、チームに再提出を許可します。よろしいですか?')) return;
    try {
      await repo.returnOrder(t.id, tie, side);
      await load();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  };

  const pv = prev;
  const pvTie = pv && pv.kind !== 'match' ? board.matches.find((m) => m.id === pv.tie) : null;
  const rubbersOf = (id: string) => board.matches.filter((m) => m.parent_id === id).sort((a, b) => (a.rubber_no ?? 0) - (b.rubber_no ?? 0));

  return (
    <div className="space-y-4">
      {err && <p role="alert" className="notice no-print border-red-200 bg-red-50 text-red-800">{err}<button className="btn btn-sm ml-2" onClick={() => setErr('')}>閉じる</button></p>}

      {pv && (
        <section className="card space-y-3 border-brand">
          <div className="no-print flex flex-wrap items-center gap-2">
            <h2 className="text-base font-bold">プレビュー(A4)</h2>
            <button className="btn btn-primary btn-sm ml-auto" onClick={() => window.print()} data-testid="print-btn">印刷する</button>
            <button className="btn btn-sm" onClick={() => setPrev(null)}>閉じる</button>
          </div>
          <div className="print-area">
            {pv.kind === 'order' && pvTie && (() => {
              const eid = pv.side === 'A' ? pvTie.entry_a : pvTie.entry_b;
              const opp = pv.side === 'A' ? pvTie.entry_b : pvTie.entry_a;
              const s = subOf(pv.tie, pv.side);
              return <OrderSheet head={{ category: catMark(pvTie.category), no: noOf(eid) || '', team: nameOf(eid), round: roundNo(pvTie.round_label || String(pvTie.round_no)), opponent: nameOf(opp), hm: s?.submitted_hm ?? '' }} specs={specs} payload={s?.payload ?? null} />;
            })()}
            {pv.kind === 'team' && pvTie && <TeamScoresheet t={t} tie={pvTie} rubbers={rubbersOf(pvTie.id)} map={board.entryMap} />}
            {pv.kind === 'match' && (() => { const m = board.matches.find((x) => x.id === pv.id); return m ? <MatchScoresheet t={t} m={m} map={board.entryMap} /> : null; })()}
          </div>
        </section>
      )}

      {team && (
        <>
          <section className="card no-print space-y-3" data-testid="order-format">
            <h2 className="text-base font-bold">対戦方式(オーダー票の枠)</h2>
            <p className="text-xs text-slate-600">各枠をダブルス(2名)かシングルス(1名)に設定します。任意枠は、控え・予備枠として空欄のまま提出できます。すでに作られた個別試合は変わりません。</p>
            <div className="flex flex-wrap gap-2">
              {FORMAT_CHOICES.map((p) => (
                <button key={p.key} className={`min-h-[40px] rounded-full border px-3 text-sm font-bold ${specs.map((s) => s.kind).join('') === p.key ? 'border-brand bg-brand text-white' : 'border-slate-300 bg-white text-slate-700'}`} onClick={() => setFormat(p.key)}>{p.label}</button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2" aria-label="個別の枠設定">
              {specs.map((sp, i) => (
                <div key={sp.no} className="rounded-xl border border-slate-300 p-2 text-center text-xs">
                  <p className="font-bold">{sp.no}番</p>
                  <button className="btn btn-sm my-1" onClick={() => changeKind(i)} data-testid={`kind-${sp.no}`}>{sp.kind === 'S' ? 'シングルス' : 'ダブルス'}</button>
                  <label className="flex items-center justify-center gap-1"><input type="checkbox" checked={sp.optional} onChange={() => toggleOptional(sp.no)} data-testid={`opt-${sp.no}`} />任意</label>
                </div>
              ))}
              <button className="btn btn-sm" disabled={specs.length >= 9} onClick={() => setFormat(custom + 'D')} data-testid="add-slot">＋枠を追加</button>
              <button className="btn btn-sm" disabled={specs.length <= 1} onClick={() => setFormat(custom.slice(0, -1))}>−最後の枠を削除</button>
            </div>
            <p className="text-xs text-slate-500">現在: {specs.map((s) => `${s.no}番${s.kind === 'S' ? 'S' : 'D'}${s.optional ? '(任意)' : ''}`).join(' / ')}</p>
          </section>

          <section className="card no-print space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-bold">オーダー票のスマホ提出</h2>
                <p className="mt-1 text-sm text-slate-600">チーム代表者に下のURL(QR)と、チームごとの4桁コードを共有します。「チーム名＋コード」を入れたチームだけが、自分のチームの対戦を開けます。公開中の大会でのみ使えます。</p>
              </div>
              <label className="flex shrink-0 items-center gap-2 text-sm font-bold">
                <input type="checkbox" role="switch" className="h-5 w-5" checked={on} onChange={() => void saveSettings({ order_open: !on })} aria-label="オーダー票の提出を受け付ける" data-testid="order-open" />
                {on ? '受付中' : '停止中'}
              </label>
            </div>
            {on && !t.published && <p className="notice border-amber-200 bg-amber-50 text-amber-800">大会が非公開のため、チームは提出できません。「公開・共有」タブで公開してください。</p>}
            {url && (
              <div className="flex flex-wrap items-center gap-4">
                <div className="h-32 w-32 shrink-0 rounded-lg border border-slate-200 bg-white p-1" dangerouslySetInnerHTML={{ __html: svg }} aria-label="オーダー票提出用QRコード" role="img" />
                <div className="min-w-0 flex-1 space-y-2">
                  <p className="break-all rounded-lg bg-slate-50 p-2 text-xs" data-testid="order-url">{url}</p>
                  <button className="btn btn-sm" onClick={() => void copy(url)}>{copied ? 'コピーしました' : '提出用URLをコピー'}</button>
                </div>
              </div>
            )}
            <details>
              <summary className="cursor-pointer text-sm font-bold">チームごとのコード一覧</summary>
              <ul className="mt-2 grid gap-1 sm:grid-cols-2">
                {board.entries.filter((e) => !e.withdrawn).map((e) => <li key={e.id} className="flex justify-between rounded bg-slate-50 px-2 py-1 text-sm"><span className="truncate">{e.name}</span><span className="font-mono">{codes[e.id] ?? '----'}</span></li>)}
              </ul>
            </details>
          </section>

          <section className="card no-print space-y-2" data-testid="order-status">
            <h2 className="text-base font-bold">提出状況</h2>
            {ties.length === 0 && <p className="text-sm text-slate-500">対戦相手が決まった対戦がまだありません。</p>}
            <ul className="divide-y divide-slate-100">
              {ties.map((tie) => {
                const locked = orderLockedReason(board.matches, tie);
                return (
                  <li key={tie.id} className="space-y-2 py-3">
                    <p className="text-sm font-bold">{tie.draw ? `${tie.draw} ` : ''}{roundTitle(tie)}　{nameOf(tie.entry_a)} 対 {nameOf(tie.entry_b)} <span className="text-xs font-normal text-slate-500">{tie.court_no ? `第${tie.court_no}コート` : ''}</span></p>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {(['A', 'B'] as const).map((side) => {
                        const st = stateOf(subs, tie.id, side);
                        const s = subOf(tie.id, side);
                        return (
                          <div key={side} className="rounded-xl border border-slate-200 p-2 text-sm" data-testid={`ord-${tie.id}-${side}`}>
                            <p className="flex flex-wrap items-center gap-2"><b>{nameOf(side === 'A' ? tie.entry_a : tie.entry_b)}</b>
                              <span className={`badge ${st === 'submitted' ? 'badge-live' : st === 'returned' ? 'badge-draft' : ''}`}>{STATE_LABEL[st]}</span>
                              {s && <span className="text-xs text-slate-500">{s.submitted_hm}{s.by_admin ? '(本部入力)' : ''}</span>}</p>
                            <div className="mt-2 flex flex-wrap gap-1">
                              <button className="btn btn-sm" onClick={() => setPrev({ kind: 'order', tie: tie.id, side })}>票を表示・印刷</button>
                              <button className="btn btn-sm" disabled={!!locked} onClick={() => startEdit(tie.id, side)}>{s ? '代理修正' : '代理入力'}</button>
                              {st === 'submitted' && <button className="btn btn-sm" onClick={() => void giveBack(tie.id, side)}>差し戻し</button>}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>

          {edit && (
            <section className="card no-print space-y-3 border-brand" data-testid="order-edit">
              <h2 className="text-base font-bold">代理入力・修正({nameOf(edit.side === 'A' ? board.matches.find((m) => m.id === edit.tie)?.entry_a ?? null : board.matches.find((m) => m.id === edit.tie)?.entry_b ?? null)})</h2>
              {specs.map((sp, si) => (
                <fieldset key={sp.no} className="space-y-1 rounded-xl border border-slate-200 p-2">
                  <legend className="px-1 text-sm font-bold">{slotTitle(sp)}</legend>
                  {edit.payload.slots[si].names.map((_, pi) => (
                    <div key={pi} className="grid grid-cols-2 gap-2">
                      <input className="input" aria-label={`${sp.no}番 選手${pi + 1}`} placeholder="氏名" value={edit.payload.slots[si].names[pi]} onChange={(e) => setCell(si, pi, 'names', e.target.value)} />
                      <input className="input" aria-label={`${sp.no}番 選手${pi + 1} ふりがな`} placeholder="ふりがな" value={edit.payload.slots[si].kana[pi]} onChange={(e) => setCell(si, pi, 'kana', e.target.value)} />
                    </div>
                  ))}
                </fieldset>
              ))}
              <div className="flex gap-2"><button className="btn btn-primary" onClick={() => void saveEdit()} data-testid="order-edit-save">保存して進行表へ反映</button><button className="btn" onClick={() => setEdit(null)}>キャンセル</button></div>
            </section>
          )}
        </>
      )}

      <section className="card no-print space-y-3" data-testid="print-tools">
        <h2 className="text-base font-bold">帳票・出力</h2>
        <div className="flex flex-wrap gap-2">
          <button className="btn" onClick={() => downloadCsv(`${t.name}_結果.csv`, resultsCsv(t, board.matches, board.entryMap))} data-testid="csv-btn">試合結果をCSVでダウンロード</button>
          <button className="btn" onClick={() => window.print()} data-testid="draw-print-hint" title="ドロータブのトーナメント表を印刷します">ドロー(トーナメント表)の印刷は「ドロー」タブの印刷ボタンから</button>
        </div>
        <h3 className="text-sm font-bold">{team ? '団体戦スコアシート(A4)' : '公式採点票(A4)'}</h3>
        <ul className="grid gap-1 sm:grid-cols-2">
          {(team ? board.matches.filter((m) => !m.parent_id && !m.bye) : board.matches.filter((m) => !m.bye)).map((m) => (
            <li key={m.id} className="flex items-center gap-2 rounded bg-slate-50 px-2 py-1 text-sm">
              <span className="min-w-0 flex-1 truncate">{roundTitle(m)} {nameOf(m.entry_a) || '未定'} 対 {nameOf(m.entry_b) || '未定'}</span>
              <button className="btn btn-sm" onClick={() => setPrev(team ? { kind: 'team', tie: m.id } : { kind: 'match', id: m.id })}>表示・印刷</button>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
