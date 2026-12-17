'use client';

import { useEffect, useMemo, useState } from 'react';
import type { Repository } from '@/lib/repository';
import type { Tournament } from '@/lib/types';
import { siteOrigin } from '@/lib/config';
import { qrSvg } from '@/lib/qr';
import type { Board } from './useBoard';

/** 運営: 到着受付(チェックイン)。セルフ受付のON/OFF・URL/QR・未着一覧・手動受付 */
export function CheckinTab({ repo, t, board, onChanged }: { repo: Repository; t: Tournament; board: Board; onChanged(t: Tournament): void }) {
  const [codes, setCodes] = useState<Record<string, string>>({});
  const [origin, setOrigin] = useState('');
  const [onlyMissing, setOnlyMissing] = useState(false);
  const [err, setErr] = useState('');
  const [copied, setCopied] = useState(false);
  const on = !!t.settings.self_check_in;

  useEffect(() => setOrigin(siteOrigin()), []);
  useEffect(() => {
    let alive = true;
    repo.listEntryCodes(t.id).then((c) => alive && setCodes(c)).catch((e) => alive && setErr(e instanceof Error ? e.message : String(e)));
    return () => {
      alive = false;
    };
  }, [repo, t.id, board.entries.length]);
  // セルフ受付の結果を取り込むための定期更新
  useEffect(() => {
    const id = window.setInterval(() => document.visibilityState === 'visible' && void board.reload(), 8000);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [board.reload]);

  const url = origin ? `${origin}/checkin?tournament=${t.id}` : '';
  const svg = useMemo(() => (url ? qrSvg(url, { margin: 2 }) : ''), [url]);
  const list = board.entries.filter((e) => !e.withdrawn);
  const missing = list.filter((e) => !e.checked_in);

  const toggleSelf = async () => {
    try {
      onChanged(await repo.updateSettings(t.id, { ...t.settings, self_check_in: !on }));
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  };
  const mark = async (id: string, v: boolean) => {
    try {
      await repo.setCheckedIn(id, v);
      board.setEntries((p) => p.map((e) => (e.id === id ? { ...e, checked_in: v, checked_in_at: v ? new Date().toISOString() : null } : e)));
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="space-y-4">
      <section className="card space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-bold">セルフチェックイン</h2>
            <p className="mt-1 text-sm text-slate-600">選手・チームがスマホで「お名前+受付コード」を入力して到着受付します。大会が公開中のときだけ使えます。</p>
          </div>
          <label className="flex shrink-0 items-center gap-2 text-sm font-bold">
            <input type="checkbox" role="switch" className="h-5 w-5" checked={on} onChange={() => void toggleSelf()} aria-label="セルフチェックインを受け付ける" />
            {on ? 'ON' : 'OFF'}
          </label>
        </div>
        {on && !t.published && <p className="notice border-amber-200 bg-amber-50 text-amber-800">大会が非公開のため、選手は受付できません。「公開・共有」タブで公開してください。</p>}
        {on && url && (
          <div className="flex flex-wrap items-center gap-4">
            <div className="h-32 w-32 shrink-0 rounded-lg border border-slate-200 bg-white p-1" dangerouslySetInnerHTML={{ __html: svg }} aria-label="受付用QRコード" role="img" />
            <div className="min-w-0 flex-1 space-y-2">
              <p className="break-all rounded-lg bg-slate-50 p-2 text-xs">{url}</p>
              <button className="btn btn-sm" onClick={() => void copy()}>{copied ? 'コピーしました' : '受付URLをコピー'}</button>
            </div>
          </div>
        )}
      </section>

      <section className="card space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold">到着状況 <span className="text-sm font-semibold text-slate-600" data-testid="checkin-count">未着 {missing.length} / {list.length}</span></h2>
          <label className="flex items-center gap-1.5 text-sm"><input type="checkbox" checked={onlyMissing} onChange={(e) => setOnlyMissing(e.target.checked)} />未着のみ</label>
        </div>
        {err && <p role="alert" className="notice border-red-200 bg-red-50 text-red-800">{err}</p>}
        {list.length === 0 && <p className="text-sm text-slate-500">エントリーがありません。</p>}
        <ul className="divide-y divide-slate-100">
          {(onlyMissing ? missing : list).map((e) => (
            <li key={e.id} className="flex items-center gap-2 py-2">
              <span className={`badge ${e.checked_in ? 'badge-live' : ''}`}>{e.checked_in ? '到着' : '未着'}</span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold">{e.name}</p>
                <p className="truncate text-xs text-slate-500">{e.affiliation}{e.checked_in_at ? ` / ${new Date(e.checked_in_at).toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' })}受付` : ''}</p>
              </div>
              <span className="shrink-0 rounded bg-slate-100 px-2 py-1 font-mono text-xs" title="受付コード">コード {codes[e.id] ?? '----'}</span>
              <button className="btn btn-sm" onClick={() => void mark(e.id, !e.checked_in)}>{e.checked_in ? '取消' : '受付'}</button>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
