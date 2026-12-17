'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { getRepository } from '@/lib/repository';
import type { Tournament } from '@/lib/types';
import { Logo } from './Logo';

/** 選手・チーム用: スマホから名前と受付コードで到着受付 */
export function CheckinForm() {
  const sp = useSearchParams();
  const tid = sp.get('tournament') ?? '';
  const [t, setT] = useState<Tournament | null | undefined>(undefined);
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [err, setErr] = useState('');
  const [done, setDone] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    getRepository()
      .getPublicTournament(tid)
      .then((x) => alive && setT(x))
      .catch(() => alive && setT(null));
    return () => {
      alive = false;
    };
  }, [tid]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    if (!name.trim() || !code.trim()) return setErr('お名前(選手名またはペア・チーム名)と受付コードを入力してください');
    setBusy(true);
    try {
      const r = await getRepository().selfCheckIn(tid, name, code);
      if (r) setDone(r);
      else setErr('お名前と受付コードが一致しません。受付コードは大会のご案内(または運営)でご確認ください。');
    } catch {
      setErr('通信に失敗しました。もう一度お試しください。');
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="mx-auto min-h-screen max-w-md space-y-4 px-4 py-6">
      <div className="flex items-center gap-2"><Logo size={30} /><span className="text-base font-extrabold text-brand-dark">スグライブ 到着受付</span></div>
      {t === undefined ? (
        <p className="text-sm text-slate-500">読み込み中…</p>
      ) : t === null || !t.settings.self_check_in ? (
        <p className="card text-center text-sm text-slate-600">この大会ではスマホからの到着受付を受け付けていません。受付(本部)でお申し出ください。</p>
      ) : done ? (
        <section className="card space-y-2 text-center" role="status">
          <p className="text-3xl">✅</p>
          <h1 className="text-lg font-extrabold">受付が完了しました</h1>
          <p className="text-sm text-slate-600">{done} さん(チーム)の到着を受け付けました。試合の呼び出しをお待ちください。</p>
          <Link href={`/live?tournament=${t.id}`} className="btn mt-2 inline-flex">試合速報を見る</Link>
        </section>
      ) : (
        <form onSubmit={submit} className="card space-y-3" noValidate>
          <h1 className="text-lg font-extrabold">{t.name}</h1>
          <div>
            <label className="label" htmlFor="ci-name">お名前(選手名・ペア名・チーム名のいずれか)</label>
            <input id="ci-name" className="input" value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" />
          </div>
          <div>
            <label className="label" htmlFor="ci-code">受付コード(4桁)</label>
            <input id="ci-code" className="input" inputMode="numeric" maxLength={4} value={code} onChange={(e) => setCode(e.target.value)} autoComplete="off" />
          </div>
          {err && <p role="alert" className="notice border-red-200 bg-red-50 text-red-800">{err}</p>}
          <button className="btn btn-primary w-full" disabled={busy}>到着を受け付ける</button>
        </form>
      )}
    </main>
  );
}
