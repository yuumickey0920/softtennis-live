'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { getRepository } from '@/lib/repository';
import type { Tournament } from '@/lib/types';
import { fmtDate, formatLabel, kindLabel } from '@/lib/format';
import { Logo } from './Logo';

/** ゲスト閲覧サイト。運営用の操作・リンクは一切表示しない。非公開の間は「準備中」だけを表示。 */
export function GuestSite() {
  const sp = useSearchParams();
  const router = useRouter();
  const tid = sp.get('tournament') ?? '';
  const venueParam = sp.get('venue') ?? '';

  const [t, setT] = useState<Tournament | null | undefined>(undefined);
  const [list, setList] = useState<Tournament[] | undefined>(undefined);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    const repo = getRepository();
    setError('');
    if (!tid) {
      setT(undefined);
      repo
        .listPublicTournaments()
        .then((x) => alive && setList(x))
        .catch(() => alive && (setList([]), setError('読み込みに失敗しました。通信状況をご確認ください。')));
      return () => {
        alive = false;
      };
    }
    setT(undefined);
    repo
      .getPublicTournament(tid)
      .then((x) => alive && setT(x))
      .catch(() => alive && (setT(null), setError('読み込みに失敗しました。通信状況をご確認ください。')));
    const off = repo.subscribeTournament(tid, (x) => alive && setT(x));
    return () => {
      alive = false;
      off();
    };
  }, [tid]);

  const shell = (children: React.ReactNode) => (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-3xl items-center gap-2 px-4 py-3">
          <Logo size={30} />
          <span className="text-base font-extrabold text-brand-dark">スグライブ</span>
        </div>
      </header>
      <main className="mx-auto max-w-3xl space-y-4 px-4 py-6">{children}</main>
      <footer className="py-6 text-center text-xs text-slate-400">SuguLive</footer>
    </div>
  );

  // 大会指定なし: 公開中の大会一覧
  if (!tid) {
    if (list === undefined) return shell(<p className="text-sm text-slate-500">読み込み中…</p>);
    return shell(
      <>
        <h1 className="text-xl font-extrabold">公開中の大会</h1>
        {error && <p role="alert" className="notice border-red-200 bg-red-50 text-red-800">{error}</p>}
        {list.length === 0 ? (
          <p className="card text-center text-sm text-slate-500">現在公開中の大会はありません。</p>
        ) : (
          list.map((x) => (
            <Link key={x.id} href={`/live?tournament=${x.id}`} className="card block hover:border-brand">
              <p className="text-lg font-bold">{x.name}</p>
              <p className="text-sm text-slate-600">{fmtDate(x.held_on)}</p>
            </Link>
          ))
        )}
      </>,
    );
  }

  if (t === undefined) return shell(<p className="text-sm text-slate-500">読み込み中…</p>);

  // 非公開・存在しない・アーカイブ: 大会の情報は何も出さない
  if (t === null)
    return shell(
      <section className="card py-12 text-center" aria-live="polite">
        <div className="mx-auto mb-4 w-fit opacity-90"><Logo size={72} /></div>
        <h1 className="text-2xl font-extrabold text-brand-dark">大会準備中・公開前</h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-600">この大会のライブ速報は、まだ公開されていません。<br />公開されるとこのページに自動で表示されます。</p>
        {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
      </section>,
    );

  const venue = t.venues.find((v) => v.id === venueParam) ?? null;
  const shown = venue ? [venue] : t.venues;
  const setVenue = (id: string) => {
    const q = new URLSearchParams({ tournament: t.id });
    if (id) q.set('venue', id);
    router.replace(`/live?${q.toString()}`, { scroll: false });
  };

  return shell(
    <>
      <section>
        <h1 className="break-words text-2xl font-extrabold">{t.name}</h1>
        <p className="mt-1 text-sm text-slate-600">{fmtDate(t.held_on)}</p>
        <div className="mt-2 flex flex-wrap gap-1.5">
          <span className="badge">{kindLabel(t.kind)}</span>
          <span className="badge">{formatLabel(t.game_format)}</span>
          <span className="badge badge-live">ライブ速報</span>
        </div>
      </section>

      {t.venues.length > 1 && (
        <nav aria-label="会場" className="flex flex-wrap gap-2">
          {[{ id: '', name: 'すべて' }, ...t.venues].map((v) => {
            const active = (venue?.id ?? '') === v.id;
            return (
              <button key={v.id || 'all'} onClick={() => setVenue(v.id)} aria-pressed={active}
                className={`min-h-[40px] rounded-full border px-4 text-sm font-bold ${active ? 'border-brand bg-brand text-white' : 'border-slate-300 bg-white text-slate-700'}`}>
                {v.name}
              </button>
            );
          })}
        </nav>
      )}

      {shown.map((v) => (
        <section key={v.id} aria-label={v.name} className="space-y-2">
          {t.venues.length > 1 && <h2 className="text-base font-bold text-slate-800">{v.name}</h2>}
          <div className="grid gap-2 sm:grid-cols-2">
            {Array.from({ length: v.courts }, (_, i) => (
              <div key={i} className="card py-4">
                <p className="text-sm font-bold text-brand-dark">コート {i + 1}</p>
                <p className="mt-1 text-sm text-slate-500">試合が始まるとここに速報が表示されます</p>
              </div>
            ))}
          </div>
        </section>
      ))}
    </>,
  );
}
