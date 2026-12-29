'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { getRepository } from '@/lib/repository';
import type { Entry, Match, Tournament } from '@/lib/types';
import { fmtDate, formatLabel, kindLabel } from '@/lib/format';
import { lineOf, matchResultText, roundTitle, STATUS_LABEL, toEntryMap, type EntryMap } from '@/lib/matchOps';
import { useFavorites, isFavMatch } from '@/lib/favorites';
import { courtCols, oopOf, queues, scheduleMatches } from '@/lib/oop';
import { formatOf, isTie, rubberLabelOf, rubberLabels, rubbersOf } from '@/lib/team';
import { deadlineCfg, prevTieEnd } from '@/lib/deadlines';
import { DeadlineBox } from './DeadlineBox';
import { NoticeBoard } from './NoticeBoard';
import { PlatformBanner } from './PlatformBanner';
import { GuestScorer } from './GuestScorer';
import { Logo } from './Logo';
import { Scoresheet } from './Scoresheet';
import { AnalyticsView } from './AnalyticsView';
import { BottomNav, type GuestView } from './BottomNav';
import { DrawView } from './DrawView';
import { MatchCard, RChip } from './MatchCard';
import { PracticeCtx } from './AffBadge';
import { SheetImage } from './SheetImage';
import { MatchListView } from './MatchListView';
import { MatchModal } from './MatchModal';
import { TieModal } from './TieModal';
import { teamNos } from './TieCards';
import { ScheduleGrid } from './ScheduleGrid';

function MatchBadge({ m }: { m: Match }) {
  const cls = m.status === 'calling' ? 'badge-call' : m.status === 'live' ? 'badge-live' : m.status === 'review' ? 'badge-draft' : '';
  return <span className={`badge ${cls}`}>{STATUS_LABEL[m.status]}</span>;
}

function MatchLine({ m, map }: { m: Match; map: EntryMap }) {
  const l = lineOf(m, map);
  const active = m.status === 'live' || m.status === 'review';
  const row = (name: string, games: number, label: string, serving: boolean, win: boolean) => (
    <div className={`flex items-center gap-2 ${win ? 'font-extrabold' : ''}`}>
      <span className="w-3 shrink-0 text-amber-500" aria-label={serving ? 'サーバー' : undefined}>{serving ? '●' : ''}</span>
      <span className="min-w-0 flex-1 truncate">{name}</span>
      <RChip m={m} win={win} />
      <span className="w-8 text-center text-xl font-extrabold tabular-nums">{(m.status === 'wait' || m.status === 'calling') ? '' : games}</span>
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
  const setView = (v: GuestView) => {
    setViewState(v);
    setModalId(null);
    window.scrollTo({ top: 0 });
  };
  const [view, setViewState] = useState<GuestView>((['home', 'schedule', 'draw', 'list', 'fav'] as const).find((x) => x === sp.get('view')) ?? 'home');
  const [modalId, setModalId] = useState<string | null>(null);
  const [scoring, setScoring] = useState(false);
  const fav = useFavorites(tid);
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

  const share = async () => {
    const url = window.location.href;
    try {
      if (navigator.share) await navigator.share({ title: t?.name ?? 'スグライブ', url });
      else await navigator.clipboard.writeText(url);
    } catch { /* キャンセル等は無視 */ }
  };
  const shell = (children: React.ReactNode, opt: { title?: string; wide?: boolean; banner?: string } = {}) => (
    <PracticeCtx.Provider value={{ on: !!t?.settings?.practice_mode, home: t?.settings?.practice?.home }}>
    <div className="min-h-screen bg-slate-50">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white">
        <div className={`mx-auto grid ${opt.wide ? 'max-w-6xl' : 'max-w-3xl'} grid-cols-[48px_1fr_48px] items-center px-3 py-2.5`}>
          <Logo size={28} />
          <h1 className="text-center text-base font-extrabold tracking-wide">{opt.title ?? 'スグライブ'}</h1>
          {t ? (
            <button onClick={() => void share()} aria-label="このページを共有" className="grid h-10 w-10 place-items-center justify-self-end rounded-full border border-slate-300 text-slate-700">
              <svg aria-hidden viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 15V4M8 8l4-4 4 4M5 12v7h14v-7" /></svg>
            </button>
          ) : <span />}
        </div>
      </header>
      {t?.settings?.banner?.on && t.settings.banner.text.trim() && (
        <div className="sticky top-0 z-20 border-y-4 border-red-700 bg-red-600 text-white shadow-lg" role="alert" data-testid="live-banner">
          <p className={`mx-auto ${opt.wide ? 'max-w-6xl' : 'max-w-3xl'} whitespace-pre-wrap px-4 py-3 text-base font-extrabold leading-snug sm:text-lg`}><span aria-hidden className="mr-2">🚨</span>{t.settings.banner.text}</p>
        </div>
      )}
      {opt.banner && (
        <div className="bg-slate-700 text-white" role="note">
          <p className={`mx-auto ${opt.wide ? 'max-w-6xl' : 'max-w-3xl'} px-4 py-3 text-xs leading-relaxed sm:text-sm`}><span aria-hidden className="mr-2 text-accent">📣</span>{opt.banner}</p>
        </div>
      )}
      <main className={`mx-auto ${opt.wide ? 'max-w-6xl' : 'max-w-3xl'} space-y-4 px-4 py-5 pb-32`}>{children}</main>
      <footer className="pb-28 text-center text-xs text-slate-400">SuguLive</footer>
    </div>
    </PracticeCtx.Provider>
  );

  // 大会指定なし: 公開中の大会一覧
  if (!tid) {
    if (list === undefined) return shell(<p className="text-sm text-slate-500">読み込み中…</p>);
    return shell(
      <>
        <h2 className="text-xl font-extrabold">公開中の大会</h2>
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
        <h2 className="text-2xl font-extrabold text-brand-dark">大会準備中・公開前</h2>
        <p className="mt-2 text-sm leading-relaxed text-slate-600">この大会のライブ速報は、まだ公開されていません。<br />公開されるとこのページに自動で表示されます。</p>
        {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
      </section>,
    );

  const notices = t.settings.notices ?? [];
  const bannerText = notices.find((n) => n.pinned && n.kind === 'info')?.title ?? '進行表ページ右上の「表示設定」から「終了済みの試合」の表示ができます。各試合カードのお気に入り機能もぜひご活用ください。';
  const dcfg = deadlineCfg(t.settings.team_deadlines);
  const TITLE: Record<GuestView, string> = { home: t.name, schedule: '進行表', draw: 'DRAW', list: 'MATCHES', fav: 'FAVORITES' };
  const venue = t.venues.find((v) => v.id === venueParam) ?? null;
  const setVenue = (id: string) => {
    const q = new URLSearchParams({ tournament: t.id });
    if (id) q.set('venue', id);
    router.replace(`/live?${q.toString()}`, { scroll: false });
  };
  const map = toEntryMap(data?.entries ?? []);
  const matches = data?.matches ?? [];
  const detail = matchParam ? matches.find((m) => m.id === matchParam) : undefined;
  const backHref = `/live?${new URLSearchParams({ tournament: t.id, ...(venue ? { venue: venue.id } : {}) }).toString()}`;
  const goDetail = (m: Match) => {
    setModalId(null);
    router.push(`/live?${new URLSearchParams({ tournament: t.id, ...(venue ? { venue: venue.id } : {}), match: m.id }).toString()}`);
  };
  const modal = modalId ? matches.find((m) => m.id === modalId) : undefined;
  const labels = rubberLabels(formatOf(t.settings));
  const modalEl = modal ? (
    isTie(modal, t.kind) ? (
      <TieModal tie={modal} all={matches} map={map} nos={teamNos(map)} labels={labels} fav={fav} onClose={() => setModalId(null)} onDetail={goDetail} />
    ) : (
      <MatchModal t={t} m={modal} map={map} fav={fav} onClose={() => setModalId(null)} onAnalytics={goDetail} />
    )
  ) : null;

  // 試合の詳細: アナリティクス + 採点票(閲覧専用)
  if (matchParam) {
    const navTo = (v: GuestView) => router.push(`/live?${new URLSearchParams({ tournament: t.id, view: v }).toString()}`);
    return (<>{shell(
      <>
        <Link href={backHref} className="btn btn-sm">← 戻る</Link>
        {!data ? (
          <p className="text-sm text-slate-500">読み込み中…</p>
        ) : !detail ? (
          <p className="card text-center text-sm text-slate-500">試合が見つかりません。</p>
        ) : (
          <>
            <section className="card space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <MatchBadge m={detail} />
                <span className="text-xs text-slate-500">{detail.draw ? `${detail.draw} ` : ''}{roundTitle(detail)}{detail.court_no ? ` / 第${detail.court_no}コート` : ''}</span>
              </div>
              <MatchLine m={detail} map={map} />
            </section>
            {rubbersOf(matches, detail.id).length > 0 && (
              <section className="card space-y-2">
                <h2 className="text-base font-extrabold">団体戦 各試合({detail.games_a}-{detail.games_b})</h2>
                <div className="grid gap-2 sm:grid-cols-2">
                  {rubbersOf(matches, detail.id).map((r) => <div key={r.id}><span className="mb-1 inline-block rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-extrabold">{rubberLabelOf(r, labels)}</span><MatchCard m={r} map={map} fav={fav} onOpen={goDetail} compact /></div>)}
                </div>
              </section>
            )}
            <AnalyticsView m={detail} map={map} />
            <h2 className="pt-2 text-base font-extrabold">公式採点票</h2>
            <Scoresheet tournament={t} match={detail} entries={map} />
            {rubbersOf(matches, detail.id).length === 0 && <SheetImage t={t} m={detail} map={map} />}
          </>
        )}
      </>,
      { title: 'MATCH DETAIL', banner: bannerText },
    )}<BottomNav view="list" onChange={navTo} /></>);
  }

  const sm = scheduleMatches(matches);
  const cols = courtCols(t);
  const q = queues(sm, cols, { showDone: true });
  const shown = venue ? cols.filter((c) => c.venue_id === venue.id) : cols;
  const openModal = (m: Match) => setModalId(t.kind === 'team' ? (m.parent_id ?? m.id) : m.id);
  const favMatches = matches.filter((m) => !m.bye && !m.parent_id && isFavMatch(fav, m));

  return (
    <>
      {shell(
        <>
          {view === 'home' && <section>
            <h2 className="break-words text-2xl font-extrabold">{t.name}</h2>
            <p className="mt-1 text-sm text-slate-600">{fmtDate(t.held_on)}</p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              <span className="badge">{kindLabel(t.kind)}</span>
              <span className="badge">{formatLabel(t.game_format)}</span>
              <span className="badge badge-live">ライブ速報</span>
              {t.settings.practice_mode && <span className="badge badge-draft">練習試合</span>}
            </div>
            {t.settings.self_check_in && (
              <Link href={`/checkin?tournament=${t.id}`} className="mt-2 inline-block text-sm font-bold text-brand underline">到着受付(チェックイン)はこちら</Link>
            )}
            <div className="mt-2"><button className="btn btn-sm" onClick={() => setScoring(true)}>スコア入力(大会コード)</button></div>
          </section>}

          {view === 'home' && <PlatformBanner />}
          {view === 'home' && <NoticeBoard notices={notices} entries={data?.entries ?? []} />}

          {view === 'home' && t.venues.length > 1 && (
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

          {!data && <p className="text-sm text-slate-500">読み込み中…</p>}

          {data && view === 'home' && (
            <section className="space-y-2" aria-label="コート別速報">
              {t.venues.filter((v) => !venue || v.id === venue.id).map((v) => (
              <div key={v.id} className="space-y-2">
                {t.venues.length > 1 && <h2 className="text-base font-bold text-slate-800">{v.name}</h2>}
              <div className="grid gap-2 sm:grid-cols-2">
                {shown.filter((c) => c.venue_id === v.id).map((c) => {
                  const queue = q.get(c.key) ?? [];
                  const o = oopOf(queue);
                  const nextReady = o.next && o.next.entry_a && o.next.entry_b ? o.next : null;
                  const main = o.now ?? nextReady ?? [...queue].reverse().find((m) => m.status === 'done') ?? o.next ?? null;
                  const upcoming: [string, Match][] = (o.now ? [['次', o.next], ['その次', o.after]] : main === o.next ? [['その次', o.after]] : [['次', o.next], ['その次', o.after]]).filter((x): x is [string, Match] => !!x[1]);
                  return (
                    <div key={c.key} className="card py-4">
                      <div className="mb-1 flex items-center justify-between gap-2">
                        <p className="text-sm font-bold text-brand-dark">コート {c.court_no}</p>
                        {main && <MatchBadge m={main} />}
                      </div>
                      {main ? (
                        <>
                          <p className="mb-1 text-xs text-slate-500">{o.now ? '現在試合中' : main === o.next ? '次の試合' : '直近の結果'} / {main.draw ? `${main.draw} ` : ''}{roundTitle(main)}{main.order_no ? ` / ${main.order_no}試合目` : ''}</p>
                          <MatchLine m={main} map={map} />
                          <div className="mt-2 flex flex-wrap gap-3 text-sm">
                            <button className="font-bold text-brand underline" onClick={() => openModal(main)}>履歴</button>
                            <button className="font-bold text-brand underline" onClick={() => goDetail(main)}>詳細・採点票</button>
                          </div>
                          {upcoming.map(([label, m]) => {
                            const l = lineOf(m, map);
                            const end = dcfg.enabled && isTie(m, t.kind) && rubbersOf(matches, m.id).length === 0 ? prevTieEnd(m, matches) : null;
                            return (
                              <div key={m.id}>
                                <p className="mt-1 truncate text-xs text-slate-600">{label}: {l.nameA} vs {l.nameB}</p>
                                {end !== null && <DeadlineBox endMs={end} cfg={dcfg} compact />}
                              </div>
                            );
                          })}
                        </>
                      ) : (
                        <p className="mt-1 text-sm text-slate-500">試合が始まるとここに速報が表示されます</p>
                      )}
                    </div>
                  );
                })}
              </div>
              </div>
              ))}
            </section>
          )}

          {data && view === 'schedule' && <ScheduleGrid t={t} matches={matches} map={map} fav={fav} onOpen={openModal} />}
          {data && view === 'draw' && <DrawView matches={matches} map={map} fav={fav} onOpen={openModal} team={t.kind === 'team'} />}
          {data && view === 'list' && <MatchListView t={t} matches={matches} entries={data.entries} map={map} fav={fav} onOpen={openModal} onDetail={goDetail} />}
          {data && view === 'fav' && (
            <section className="space-y-2" aria-label="お気に入り">
              <h2 className="text-base font-extrabold">お気に入り</h2>
              {favMatches.length === 0 ? (
                <p className="card text-center text-sm text-slate-500">☆ を押した試合・ペア・選手がここに表示されます。<br />この端末のブラウザにだけ保存されます。</p>
              ) : (
                <div className="grid gap-2 sm:grid-cols-2">{favMatches.map((m) => <MatchCard key={m.id} m={m} map={map} fav={fav} onOpen={openModal} showCourt />)}</div>
              )}
            </section>
          )}
        </>,
        { title: TITLE[view], wide: view === 'schedule' || view === 'draw' || view === 'list', banner: view === 'home' ? undefined : bannerText },
      )}
      {modalEl}
      {scoring && <GuestScorer t={t} onClose={() => setScoring(false)} />}
      <BottomNav view={view} onChange={setView} />
    </>
  );
}
