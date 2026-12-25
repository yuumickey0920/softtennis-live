'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { Tournament } from '@/lib/types';
import { fmtDate, formatLabel, kindLabel } from '@/lib/format';
import { Logo } from './Logo';
import { PublishSwitch } from './PublishSwitch';
import { ShareQR } from './ShareQR';
import { TournamentForm } from './TournamentForm';
import { useLock } from './LockGate';
import { BackendBadge } from './BackendBadge';
import { useAuth } from '@/app/providers';
import { validatePasscode } from '@/lib/tournament';
import { EntriesTab } from './EntriesTab';
import { MatchConsole } from './MatchConsole';
import { MatchesTab } from './MatchesTab';
import { UmpiresTab } from './UmpiresTab';
import { AnalyticsView } from './AnalyticsView';
import { CheckinTab } from './CheckinTab';
import { DrawTab } from './DrawTab';
import { ModeSettings } from './ModeSettings';
import { NoticesTab } from './NoticesTab';
import { ScheduleTab } from './ScheduleTab';
import { TieConsole } from './TieConsole';
import { isTie } from '@/lib/team';
import { useBoard } from './useBoard';
import { UnsentBar } from './UnsentBar';
import { OrdersTab } from './OrdersTab';
import { PracticeCtx } from './AffBadge';
import { PracticeTab } from './PracticeTab';

type Tab = 'overview' | 'entries' | 'draw' | 'schedule' | 'matches' | 'checkin' | 'notices' | 'orders' | 'umpires' | 'share' | 'practice';

interface Props {
  tournament: Tournament;
  onChanged(t: Tournament): void;
}

export function TournamentConsole({ tournament, onChanged }: Props) {
  const { repo } = useAuth();
  if (!repo) return null;
  return <ConsoleInner repo={repo} t={tournament} onChanged={onChanged} />;
}

type Repo = NonNullable<ReturnType<typeof useAuth>['repo']>;

function ConsoleInner({ repo, t, onChanged }: { repo: Repo; t: Tournament; onChanged(t: Tournament): void }) {
  const lock = useLock();
  const [tab, setTab] = useState<Tab>('overview');
  const [openMatch, setOpenMatch] = useState<string | null>(null);
  const [analyticsId, setAnalyticsId] = useState<string | null>(null);
  const [single, setSingle] = useState<string | null>(null);
  const board = useBoard(repo, t.id);
  // 試合一覧は他端末(選手送信など)の更新を取り込むため定期更新。試合コンソールを開いている間は止める。
  useEffect(() => {
    if (openMatch) return;
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') void board.reload();
    }, 10000);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openMatch, board.reload]);
  const pending = board.submissions.filter((s) => s.status === 'pending').length;

  return (
    <PracticeCtx.Provider value={{ on: !!t.settings.practice_mode, home: t.settings.practice?.home }}>
    <div className="min-h-screen">
      <header className="sticky top-0 z-10 border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-2 px-4 py-2.5">
          <div className="flex min-w-0 items-center gap-2">
            <Link href="/admin" className="btn btn-sm shrink-0" aria-label="大会一覧へ戻る">← 一覧</Link>
            <Logo size={28} className="shrink-0" />
            <h1 className="truncate text-base font-extrabold text-brand-dark">{t.name}</h1>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <span className="hidden sm:inline"><BackendBadge /></span>
            <button className="btn btn-sm" onClick={() => lock?.relock()} title="操作画面をロックする">🔒 ロック</button>
          </div>
        </div>
        <nav className="mx-auto flex max-w-5xl gap-1 overflow-x-auto px-4 pb-2" aria-label="大会メニュー">
          {([['overview', '概要・設定'], ['entries', 'エントリー'], ['draw', 'ドロー'], ['schedule', '進行表'], ['matches', `試合・コート${pending ? `(${pending})` : ''}`], ['checkin', '受付'], ['notices', '掲示板'], ['orders', t.kind === 'team' ? 'オーダー・帳票' : '帳票・出力'], ['umpires', '審判・担当者'], ['share', '公開・共有'], ...(t.settings.practice_mode ? [['practice', '練習試合']] : [])] as [Tab, string][]).map(([k, l]) => (
            <button key={k} onClick={() => { setTab(k); setOpenMatch(null); setAnalyticsId(null); }} aria-current={tab === k ? 'page' : undefined}
              className={`min-h-[40px] shrink-0 rounded-lg px-4 text-sm font-bold ${tab === k ? 'bg-brand text-white' : 'bg-slate-100 text-slate-700'}`}>
              {l}
            </button>
          ))}
        </nav>
      </header>

      <main className="mx-auto max-w-5xl space-y-4 px-4 py-6">
        {!openMatch && <UnsentBar board={board} />}
        {!analyticsId && tab === 'overview' && <Overview t={t} onChanged={onChanged} />}
        {!analyticsId && tab === 'overview' && <ModeSettings repo={repo} t={t} onChanged={onChanged} />}
        {!analyticsId && tab === 'orders' && <OrdersTab repo={repo} t={t} board={board} onChanged={onChanged} />}
        {!analyticsId && tab === 'notices' && <NoticesTab repo={repo} t={t} board={board} onChanged={onChanged} />}
        {analyticsId && (() => {
          const am = board.matches.find((m) => m.id === analyticsId);
          return (
            <div className="space-y-3">
              <button className="btn btn-sm" onClick={() => setAnalyticsId(null)}>← 戻る</button>
              {am ? <AnalyticsView m={am} map={board.entryMap} /> : <p className="card text-sm text-slate-500">試合が見つかりません。</p>}
            </div>
          );
        })()}
        {!analyticsId && tab === 'entries' && <EntriesTab repo={repo} t={t} board={board} />}
        {!analyticsId && tab === 'draw' && !openMatch && <DrawTab repo={repo} t={t} board={board} onChanged={onChanged} onOpenMatch={(id) => { setOpenMatch(id); setTab('matches'); }} onAnalytics={setAnalyticsId} />}
        {!analyticsId && tab === 'schedule' && !openMatch && <ScheduleTab repo={repo} t={t} board={board} onChanged={onChanged} onOpenMatch={(id) => { setOpenMatch(id); setTab('matches'); }} onAnalytics={setAnalyticsId} />}
        {!analyticsId && tab === 'checkin' && <CheckinTab repo={repo} t={t} board={board} onChanged={onChanged} />}
        {!analyticsId && tab === 'matches' && !openMatch && <MatchesTab t={t} board={board} onOpen={setOpenMatch} />}
        {!analyticsId && tab === 'matches' && openMatch && (() => {
          const om = board.matches.find((m) => m.id === openMatch);
          const back = () => { setOpenMatch(null); setSingle(null); void board.reload(); };
          if (om && isTie(om, t.kind) && single !== om.id)
            return <TieConsole repo={repo} t={t} board={board} tieId={om.id} onBack={back} onOpenMatch={setOpenMatch} onSingle={() => setSingle(om.id)} />;
          return <MatchConsole repo={repo} t={t} board={board} matchId={openMatch} onBack={om?.parent_id ? () => setOpenMatch(om.parent_id) : back} />;
        })()}
        {!analyticsId && tab === 'practice' && t.settings.practice_mode && !openMatch && <PracticeTab repo={repo} t={t} board={board} onChanged={onChanged} onOpenMatch={(id) => { setOpenMatch(id); setTab('matches'); }} />}
        {!analyticsId && tab === 'umpires' && <UmpiresTab repo={repo} t={t} board={board} />}
        {!analyticsId && tab === 'share' && (
          <>
            <PublishSwitch
              published={t.published}
              archived={t.archived}
              onChange={async (next) => onChanged(await repo.setPublished(t.id, next))}
            />
            <ShareQR tournament={t} backend={repo.kind} />
          </>
        )}
      </main>
    </div>
    </PracticeCtx.Provider>
  );
}

function Overview({ t, onChanged }: { t: Tournament; onChanged(t: Tournament): void }) {
  const { repo } = useAuth();
  const [editing, setEditing] = useState(false);
  const [code, setCode] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  if (!repo) return null;

  const savePass = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const c = validatePasscode(code);
      await repo.setPasscode(t.id, c);
      // この端末の解除状態も新しいパスコードに更新(他の端末・タブは再ロックされる)
      try {
        if (window.sessionStorage.getItem(`sugulive:unlock:${t.id}`) !== null) window.sessionStorage.setItem(`sugulive:unlock:${t.id}`, c);
        if (window.localStorage.getItem(`sugulive:keep:${t.id}`) !== null) window.localStorage.setItem(`sugulive:keep:${t.id}`, c);
      } catch { /* 無視 */ }
      setCode('');
      setMsg({ ok: true, text: 'パスコードを変更しました。他の端末では次回アクセス時に再入力が必要です。' });
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : String(err) });
    }
  };

  return (
    <>
      <section className="card">
        <div className="flex items-start justify-between gap-2">
          <h2 className="text-base font-bold">大会概要</h2>
          {!editing && <button className="btn btn-sm" onClick={() => setEditing(true)}>編集</button>}
        </div>
        {editing ? (
          <div className="mt-3">
            <TournamentForm
              initial={t}
              submitLabel="保存"
              onCancel={() => setEditing(false)}
              onSubmit={async (input) => {
                onChanged(await repo.updateTournament(t.id, input));
                setEditing(false);
              }}
            />
          </div>
        ) : (
          <dl className="mt-3 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
            <div><dt className="text-slate-500">大会名</dt><dd className="font-semibold">{t.name}</dd></div>
            <div><dt className="text-slate-500">開催日</dt><dd className="font-semibold">{fmtDate(t.held_on)}</dd></div>
            <div><dt className="text-slate-500">種別</dt><dd className="font-semibold">{kindLabel(t.kind)}</dd></div>
            <div><dt className="text-slate-500">形式</dt><dd className="font-semibold">{formatLabel(t.game_format)}</dd></div>
            <div className="sm:col-span-2">
              <dt className="text-slate-500">会場・コート(合計 {t.court_count} コート)</dt>
              <dd className="mt-1 flex flex-wrap gap-1.5">{t.venues.map((v) => <span key={v.id} className="badge">{v.name} {v.courts}面</span>)}</dd>
            </div>
            <div><dt className="text-slate-500">ゲストサイト</dt><dd className="font-semibold">{t.archived ? 'アーカイブ' : t.published ? '公開中' : '非公開・準備中'}</dd></div>
          </dl>
        )}
      </section>

      <section className="card">
        <h2 className="text-base font-bold">操作画面のパスコード</h2>
        <p className="mt-1 text-sm text-slate-600">この大会の操作画面を開くときに入力する簡易ロックです(初期値 1234)。大会ごとに変更できます。</p>
        <form onSubmit={savePass} className="mt-3 flex flex-wrap gap-2">
          <label className="sr-only" htmlFor="newpass">新しいパスコード</label>
          <input id="newpass" className="input max-w-[220px]" value={code} onChange={(e) => setCode(e.target.value)} placeholder="半角英数4〜12文字" autoComplete="off" />
          <button className="btn" disabled={!code}>変更する</button>
        </form>
        {msg && <p role="status" className={`notice mt-2 ${msg.ok ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-red-200 bg-red-50 text-red-800'}`}>{msg.text}</p>}
      </section>

    </>
  );
}
