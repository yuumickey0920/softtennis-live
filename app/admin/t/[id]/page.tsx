'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '@/app/providers';
import { LockGate } from '@/components/LockGate';
import { TournamentConsole } from '@/components/TournamentConsole';
import type { Tournament } from '@/lib/types';

export default function TournamentAdminPage({ params }: { params: { id: string } }) {
  const { id } = params;
  const { repo, session, loading } = useAuth();
  const [t, setT] = useState<Tournament | null | undefined>(undefined);
  const [err, setErr] = useState('');

  useEffect(() => {
    if (!repo || !session) return;
    let alive = true;
    repo
      .getTournament(id)
      .then((x) => alive && setT(x))
      .catch((e) => {
        if (!alive) return;
        setErr(e instanceof Error ? e.message : String(e));
        setT(null);
      });
    return () => {
      alive = false;
    };
  }, [repo, session, id]);

  const getPasscode = useCallback(() => (repo ? repo.getPasscode(id) : Promise.reject(new Error('未接続'))), [repo, id]);

  if (loading || (session && t === undefined)) return <main className="grid min-h-screen place-items-center text-slate-500">読み込み中…</main>;
  if (!session)
    return (
      <main className="mx-auto max-w-sm px-4 py-20 text-center">
        <p className="mb-4 text-slate-700">運営ログインが必要です。</p>
        <Link href="/admin" className="btn btn-primary">ログインへ</Link>
      </main>
    );
  if (!t)
    return (
      <main className="mx-auto max-w-sm px-4 py-20 text-center">
        <p className="mb-4 text-slate-700">{err || '大会が見つかりません(または権限がありません)。'}</p>
        <Link href="/admin" className="btn">大会一覧へ戻る</Link>
      </main>
    );

  return (
    <LockGate tournamentId={t.id} tournamentName={t.name} getPasscode={getPasscode}>
      <TournamentConsole tournament={t} onChanged={setT} />
    </LockGate>
  );
}
