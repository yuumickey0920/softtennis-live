'use client';

import { useEffect, useMemo, useState } from 'react';
import type { Repository } from '@/lib/repository';
import type { Match, Submission, Tournament } from '@/lib/types';
import { REASON_LABEL, type FinishReason, type ResultInput } from '@/lib/tennisEngine';
import { namesOf } from '@/lib/matchOps';
import { siteOrigin } from '@/lib/config';
import { qrRender } from '@/lib/qr';
import type { Board } from './useBoard';

interface Props {
  repo: Repository;
  t: Tournament;
  match: Match;
  board: Board;
  commit(input: ResultInput, opts: { mode: 'hq' | 'self'; reason: FinishReason; start_time?: string; end_time?: string }): Promise<string | null>;
}

export function reportUrl(origin: string, tid: string, mid: string): string {
  return `${origin}/report?tournament=${tid}&match=${mid}`;
}

/** 選手結果送信(セルフジャッジ向け): 選手が送った結果を、運営がここで承認して反映する */
export function SelfPanel({ repo, t, match, board, commit }: Props) {
  const names = namesOf(match, board.entryMap);
  const [origin, setOrigin] = useState('');
  const [showQr, setShowQr] = useState(false);
  const [copied, setCopied] = useState(false);
  const [err, setErr] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  useEffect(() => setOrigin(siteOrigin()), []);

  const url = origin ? reportUrl(origin, t.id, match.id) : '';
  const qr = useMemo(() => (url && showQr ? qrRender(url, { logo: true, margin: 2 }).svg : ''), [url, showQr]);
  const subs = board.submissions.filter((s) => s.match_id === match.id);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = url;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };

  const mark = (id: string, status: Submission['status']) => board.setSubmissions((p) => p.map((s) => (s.id === id ? { ...s, status } : s)));

  const approve = async (s: Submission) => {
    setErr('');
    setBusyId(s.id);
    try {
      const p = s.payload;
      const e = await commit({ reason: p.reason, gamesA: p.games_a, gamesB: p.games_b, games: p.games ?? [], winner: p.winner }, { mode: 'self', reason: p.reason });
      if (e) {
        setErr(e);
        return;
      }
      await repo.setSubmissionStatus(s.id, 'approved');
      mark(s.id, 'approved');
      // 同じ試合の他の未処理は却下扱いにする
      for (const o of subs.filter((x) => x.id !== s.id && x.status === 'pending')) {
        await repo.setSubmissionStatus(o.id, 'rejected');
        mark(o.id, 'rejected');
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusyId(null);
    }
  };
  const reject = async (s: Submission) => {
    setBusyId(s.id);
    try {
      await repo.setSubmissionStatus(s.id, 'rejected');
      mark(s.id, 'rejected');
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusyId(null);
    }
  };

  const who = (side: 'A' | 'B' | null) => (side === 'A' ? names.A.pair || 'ペアA' : side === 'B' ? names.B.pair || 'ペアB' : '―');

  return (
    <div className="space-y-4">
      <p className="text-sm text-slate-600">審判がつかない試合向けです。下の専用URL(QR)を選手に伝えると、選手・ペア側からスコア結果を送信できます。送信内容はここで確認・承認すると、試合結果として反映されます。</p>
      {!t.published && <p className="notice border-amber-200 bg-amber-50 text-amber-900">ゲストサイトが「非公開・準備中」の間は、選手の送信ページも利用できません。「公開・共有」タブで公開してください。</p>}
      <div>
        <label className="label" htmlFor="rurl">選手送信用URL</label>
        <div className="flex gap-2">
          <input id="rurl" readOnly className="input min-w-0 flex-1 font-mono text-sm" value={url} onFocus={(e) => e.currentTarget.select()} />
          <button className="btn btn-primary shrink-0" onClick={() => void copy()} disabled={!url}>{copied ? 'コピーしました' : 'コピー'}</button>
        </div>
        <button className="btn btn-sm mt-2" onClick={() => setShowQr((v) => !v)}>{showQr ? 'QRを隠す' : 'QRを表示'}</button>
        {qr && <div className="mx-auto mt-2 w-full max-w-[240px]" dangerouslySetInnerHTML={{ __html: qr }} />}
      </div>

      <section>
        <h3 className="mb-2 text-base font-bold">選手からの送信({subs.length}件)</h3>
        {subs.length === 0 && <p className="text-sm text-slate-500">まだ送信はありません。</p>}
        <ul className="space-y-2">
          {subs.map((s) => (
            <li key={s.id} className="rounded-xl border border-slate-200 p-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className={`badge ${s.status === 'pending' ? 'badge-draft' : s.status === 'approved' ? 'badge-live' : ''}`}>{s.status === 'pending' ? '承認待ち' : s.status === 'approved' ? '承認済み' : '却下'}</span>
                <span className="text-xs text-slate-500">{new Date(s.created_at).toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' })} 送信 / 送信者: {s.side ? `${s.side}側` : '不明'}</span>
              </div>
              <p className="mt-1 text-sm">
                <b>{REASON_LABEL[s.payload.reason]}</b>　ゲーム {s.payload.games_a}-{s.payload.games_b}　勝者: <b>{who(s.payload.winner)}</b>
              </p>
              {s.payload.games?.length > 0 && <p className="text-xs text-slate-600">内訳: {s.payload.games.map((g) => `${g.a}-${g.b}`).join(' / ')}</p>}
              {s.payload.note && <p className="text-xs text-slate-600">メモ: {s.payload.note}</p>}
              {s.status === 'pending' && match.status !== 'done' && (
                <div className="mt-2 flex gap-2">
                  <button className="btn btn-primary btn-sm" disabled={busyId === s.id} onClick={() => void approve(s)}>承認して確定</button>
                  <button className="btn btn-sm btn-danger" disabled={busyId === s.id} onClick={() => void reject(s)}>却下</button>
                </div>
              )}
            </li>
          ))}
        </ul>
        {err && <p role="alert" className="notice mt-2 border-red-200 bg-red-50 text-red-800">{err}</p>}
        {match.status === 'done' && <p className="mt-2 text-xs text-slate-500">この試合は確定済みです。修正するには他の入力方式のタブから「確定を取り消して修正」してください。</p>}
      </section>
    </div>
  );
}
