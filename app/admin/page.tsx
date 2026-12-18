'use client';

import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../providers';
import { AuthPanel } from '@/components/AuthPanel';
import { BackendBadge } from '@/components/BackendBadge';
import { Logo } from '@/components/Logo';
import { PlatformBanner } from '@/components/PlatformBanner';
import { fetchAccountSuspended } from '@/lib/operator';
import { TournamentForm } from '@/components/TournamentForm';
import { TournamentList } from '@/components/TournamentList';
import type { Tournament } from '@/lib/types';

export default function AdminPage() {
  const { session, loading, repo, signOut } = useAuth();
  const [items, setItems] = useState<Tournament[]>([]);
  const [showArchived, setShowArchived] = useState(false);
  const [creating, setCreating] = useState(false);
  const [err, setErr] = useState('');
  const [ready, setReady] = useState(false);
  const [suspended, setSuspended] = useState(false);
  useEffect(() => {
    if (session && !session.demo) void fetchAccountSuspended().then(setSuspended).catch(() => undefined);
  }, [session]);

  const orgId = session?.org_id;
  const reload = useCallback(async () => {
    if (!repo || !orgId) return;
    try {
      setItems(await repo.listTournaments(orgId, { includeArchived: showArchived }));
      setErr('');
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setReady(true);
    }
  }, [repo, orgId, showArchived]);

  useEffect(() => {
    void reload();
  }, [reload]);

  if (loading) return <main className="grid min-h-screen place-items-center text-slate-500">読み込み中…</main>;
  if (!session || !repo) return <AuthPanel />;

  return (
    <div className="min-h-screen">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-3">
          <div className="flex min-w-0 items-center gap-2">
            <Logo size={36} />
            <div className="min-w-0">
              <p className="truncate text-base font-extrabold text-brand-dark">スグライブ 運営</p>
              <p className="truncate text-xs text-slate-500">{session.org_name}{session.demo ? '' : ` ・ ${session.email}`}</p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <span className="hidden sm:inline"><BackendBadge /></span>
            <button className="btn btn-sm" onClick={() => void signOut()}>ログアウト</button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-3xl space-y-4 px-4 py-6">
        <div className="sm:hidden"><BackendBadge /></div>
        <PlatformBanner />
        {suspended && (
          <div className="rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800" data-testid="suspended-notice">
            このアカウントは運営者により一時停止されています。大会の編集・公開はできません。詳しくは運営者へお問い合わせください。
          </div>
        )}
        {repo.kind === 'local' && (
          <p className="notice border-amber-200 bg-amber-50 text-amber-900">
            ブラウザ内モードで動作中です。データはこの端末のブラウザにのみ保存され、別端末とは共有されません。別端末へリアルタイムに共有するには外部DB(Supabase)連携が必要です。
          </p>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-xl font-extrabold">大会一覧</h1>
          <div className="flex items-center gap-3">
            <label className="flex min-h-[44px] cursor-pointer items-center gap-2 text-sm text-slate-600">
              <input type="checkbox" className="h-4 w-4" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} />
              アーカイブも表示
            </label>
            {!creating && <button className="btn btn-primary" onClick={() => setCreating(true)}>＋ 新しい大会を作成</button>}
          </div>
        </div>

        {creating && (
          <section className="card" aria-label="大会を作成">
            <h2 className="mb-3 text-lg font-bold">新しい大会</h2>
            <TournamentForm
              submitLabel="大会を作成"
              onCancel={() => setCreating(false)}
              onSubmit={async (input) => {
                await repo.createTournament(session.org_id, input);
                setCreating(false);
                await reload();
              }}
            />
            <p className="mt-3 text-xs text-slate-500">操作画面のパスコードは初期値 1234 です(大会ごとに変更できます)。ゲストサイトは作成直後は「非公開」です。</p>
          </section>
        )}

        {err && <p role="alert" className="notice border-red-200 bg-red-50 text-red-800">{err}</p>}
        {!ready ? (
          <p className="text-sm text-slate-500">読み込み中…</p>
        ) : (
          <TournamentList
            items={items}
            onDuplicate={async (t) => { await repo.duplicateTournament(t.id); await reload(); }}
            onArchive={async (t, a) => { await repo.setArchived(t.id, a); await reload(); }}
            onDelete={async (t) => { await repo.deleteTournament(t.id); await reload(); }}
          />
        )}
      </main>
    </div>
  );
}
