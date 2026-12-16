'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { getRepository } from '@/lib/repository';
import type { Entry, Match, Tournament } from '@/lib/types';
import { fmtDate, formatLabel, kindLabel } from '@/lib/format';
import { lineOf, matchResultText, roundTitle, STATUS_LABEL, toEntryMap, type EntryMap } from '@/lib/matchOps';
import { Logo } from './Logo';
import { Scoresheet } from './Scoresheet';

/** コート1面に表示する試合: 進行中 → 次の試合(試合順) → 直近の終了 */
function pickForCourt(matches: Match[], venueId: string, courtNo: number): Match | null {
  const ms = matches.filter((m) => m.venue_id === venueId && m.court_no === courtNo);
  if (ms.length === 0) return null;
  const live = ms.find((m) => m.status === 'live') ?? ms.find((m) => m.status === 'review');
  if (live) return live;
  const waiting = ms.filter((m) => m.status === 'wait').sort((a, b) => (a.order_no ?? 1e9) - (b.order_no ?? 1e9) || a.round_no - b.round_no);
  // 対戦相手が両方決まっている次の試合を優先。まだ決まっていなければ直近の終了試合を見せる
  const ready = waiting.find((m) => m.entry_a && m.entry_b);
  if (ready) return ready;
  const lastDone = ms.filter((m) => m.status === 'done').sort((a, b) => (b.ended_at ?? '').localeCompare(a.ended_at ?? ''))[0];
  return lastDone ?? waiting[0] ?? null;
}

function MatchBadge({ m }: { m: Match }) {
  const cls = m.status === 'live' ? 'badge-live' : m.status === 'review' ? 'badge-draft' : '';
  return <span className={`badge ${cls}`}>{STATUS_LABEL[m.status]}</span>;
}

function MatchLine({ m, map }: { m: Match; map: EntryMap }) {
  const l = lineOf(m, map);
  const active = m.status === 'live' || m.status === 'review';
  const row = (name: string, games: number, label: string, serving: boolean, win: boolean) => (
    <div className={`flex items-center gap-2 ${win ? 'font-extrabold' : ''}`}>
      <span className="w-3 shrink-0 text-amber-500" aria-label={serving ? 'サーバー' : undefined}>{serving ? '●' : ''}</span>
      <span className="min-w-0 flex-1 truncate">{name}</span>
      <span className="w-8 text-center text-xl font-extrabold tabular-nums">{m.status === 'wait' ? '' : games}</span>
      {active && <span className="w-14 text-center text-lg font-bold tabular-nums text-brand-dark">{label}</span>}
    </div>
  );
  const winA = m.status === 'done' && m.winner_entry_id !== null && m.winner_entry_id === m.entry_a;
  const winB = m.status === 'done' && m.winner_entry_id !== null && m.winner_entry_id === m.entry_b;
  return (
    <div className="space-y-1">
      {row(l.nameA, l.gamesA, l.labelA, l.server === 'A', winA)}
      {row(l.nameB, l.gamesB, l.labelB, l.server === 'B', winB)}
      {active && l.isFinal && <p className="text-xs font-bold text-amber-700">ファイナルゲーム</p>}
      {m.status === 'done' && <p className="text-xs text-slate-500">結果 {matchResultText(m)}{m.end_time ? `(終了 ${m.end_time})` : ''}</p>}
    </div>
  );
}

/** ゲスト閲覧サイト。運営用の操作・リンクは一切表示しない。非公開の間は「準備中」だけを表示。 */
export function GuestSite() {
  const sp = useSearchParams();
  const router = useRouter();
  const tid = sp.get('tournament') ?? '';
  const venueParam = sp.get('venue') ?? '';
  const matchParam = sp.get('match') ?? '';

  const [data, setData] = useState<{ entries: Entry[]; matches: Match[] } | null>(null);
  const [view, setView] = useState<'court' | 'list'>('court');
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
    // 試合速報(得点の更新)
    const load = () =>
      repo
        .getPublicBoard(tid)
        .then((b) => alive && setData(b))
        .catch(() => undefined);
    void load();
    const offBoard = repo.subscribeBoard(tid, () => void load());
    return () => {
      alive = false;
      off();
      offBoard();
    };
  }, [tid]);

  // 公開状態が変わったら(公開→非公開→公開)速報データも取り直す
  const published = t !== undefined && t !== null;
  useEffect(() => {
    if (!tid || !published) {
      setData(null);
      return;
    }
    let alive = true;
    getRepository()
      .getPublicBoard(tid)
      .then((b) => alive && setData(b))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [tid, published]);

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
  const map = toEntryMap(data?.entries ?? []);
  const matches = data?.matches ?? [];
  const detail = matchParam ? matches.find((m) => m.id === matchParam) : undefined;
  const backHref = `/live?${new URLSearchParams({ tournament: t.id, ...(venue ? { venue: venue.id } : {}) }).toString()}`;
  const detailHref = (id: string) => `/live?${new URLSearchParams({ tournament: t.id, ...(venue ? { venue: venue.id } : {}), match: id }).toString()}`;

  // 試合の詳細(採点票・閲覧専用)
  if (matchParam) {
    return shell(
      <>
        <Link href={backHref} className="btn btn-sm">← 速報に戻る</Link>
        {!data ? (
          <p className="text-sm text-slate-500">読み込み中…</p>
        ) : !detail ? (
          <p className="card text-center text-sm text-slate-500">試合が見つかりません。</p>
        ) : (
          <>
            <section className="card space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <MatchBadge m={detail} />
                <span className="text-xs text-slate-500">{roundTitle(detail)}{detail.court_no ? ` / 第${detail.court_no}コート` : ''}</span>
              </div>
              <MatchLine m={detail} map={map} />
            </section>
            <Scoresheet tournament={t} match={detail} entries={map} />
          </>
        )}
      </>,
    );
  }

  const rounds = [...new Set(matches.map((m) => m.round_no))].sort((a, b) => a - b);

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

      <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1" role="tablist" aria-label="表示切替">
        {([['court', 'コート別速報'], ['list', '試合一覧・結果']] as const).map(([k, l]) => (
          <button key={k} role="tab" aria-selected={view === k} onClick={() => setView(k)} className={`min-h-[40px] rounded-lg text-sm font-bold ${view === k ? 'bg-white text-brand shadow' : 'text-slate-500'}`}>{l}</button>
        ))}
      </div>

      {view === 'court' &&
        shown.map((v) => (
          <section key={v.id} aria-label={v.name} className="space-y-2">
            {t.venues.length > 1 && <h2 className="text-base font-bold text-slate-800">{v.name}</h2>}
            <div className="grid gap-2 sm:grid-cols-2">
              {Array.from({ length: v.courts }, (_, i) => {
                const m = pickForCourt(matches, v.id, i + 1);
                return (
                  <div key={i} className="card py-4">
                    <div className="mb-1 flex items-center justify-between gap-2">
                      <p className="text-sm font-bold text-brand-dark">コート {i + 1}</p>
                      {m && <MatchBadge m={m} />}
                    </div>
                    {m ? (
                      <>
                        <p className="mb-1 text-xs text-slate-500">{roundTitle(m)}{m.order_no ? ` / ${m.order_no}試合目` : ''}</p>
                        <MatchLine m={m} map={map} />
                        <Link href={detailHref(m.id)} className="mt-2 inline-block text-sm font-bold text-brand underline">採点票を見る</Link>
                      </>
                    ) : (
                      <p className="mt-1 text-sm text-slate-500">試合が始まるとここに速報が表示されます</p>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        ))}

      {view === 'list' && (
        <div className="space-y-4">
          {rounds.length === 0 && <p className="card text-center text-sm text-slate-500">対戦表は準備中です。</p>}
          {rounds.map((r) => (
            <section key={r} className="space-y-2">
              <h2 className="text-sm font-extrabold text-slate-600">{roundTitle(matches.find((m) => m.round_no === r)!)}</h2>
              {matches
                .filter((m) => m.round_no === r && (!venue || m.venue_id === venue.id || m.venue_id === null))
                .map((m) => (
                  <Link key={m.id} href={detailHref(m.id)} className="card block py-3 hover:border-brand">
                    <div className="mb-1 flex items-center gap-2">
                      <MatchBadge m={m} />
                      <span className="text-xs text-slate-500">{m.court_no ? `第${m.court_no}コート` : ''}{m.order_no ? ` ${m.order_no}試合目` : ''}</span>
                    </div>
                    <MatchLine m={m} map={map} />
                  </Link>
                ))}
            </section>
          ))}
        </div>
      )}
    </>,
  );
}
