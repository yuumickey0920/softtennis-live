'use client';

import Link from 'next/link';
import { useState } from 'react';
import type { Tournament } from '@/lib/types';
import { fmtDate, formatLabel, kindLabel } from '@/lib/format';

interface Props {
  items: Tournament[];
  onDuplicate(t: Tournament): Promise<void>;
  onArchive(t: Tournament, archived: boolean): Promise<void>;
  onDelete(t: Tournament): Promise<void>;
}

export function TournamentList({ items, onDuplicate, onArchive, onDelete }: Props) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState('');

  const act = async (id: string, fn: () => Promise<void>) => {
    setBusyId(id);
    setError('');
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusyId(null);
    }
  };

  if (items.length === 0)
    return <p className="card text-center text-sm text-slate-500">大会がまだありません。「新しい大会を作成」から始めましょう。</p>;

  return (
    <div className="space-y-3">
      {error && <p role="alert" className="notice border-red-200 bg-red-50 text-red-800">{error}</p>}
      {items.map((t) => (
        <article key={t.id} className={`card ${t.archived ? 'opacity-70' : ''}`}>
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <h3 className="break-words text-lg font-bold">{t.name}</h3>
              <p className="mt-0.5 text-sm text-slate-600">{fmtDate(t.held_on)}</p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {t.archived ? <span className="badge">アーカイブ</span> : t.published ? <span className="badge badge-live">ゲスト公開中</span> : <span className="badge badge-draft">非公開・準備中</span>}
            </div>
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <span className="badge">{kindLabel(t.kind)}</span>
            <span className="badge">{formatLabel(t.game_format)}</span>
            <span className="badge">{t.venues.length}会場・{t.court_count}コート</span>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            {!t.archived && <Link href={`/admin/t/${t.id}`} className="btn btn-primary btn-sm">開く</Link>}
            <button className="btn btn-sm" disabled={busyId === t.id} onClick={() => void act(t.id, () => onDuplicate(t))}>複製</button>
            <button className="btn btn-sm" disabled={busyId === t.id} onClick={() => void act(t.id, () => onArchive(t, !t.archived))}>
              {t.archived ? '復元' : 'アーカイブ'}
            </button>
            <button
              className="btn btn-sm btn-danger"
              disabled={busyId === t.id}
              onClick={() => {
                if (window.confirm(`「${t.name}」を完全に削除します。\nエントリー・試合などすべてのデータが消え、元に戻せません。よろしいですか?\n(残しておきたい場合は「アーカイブ」を使ってください)`))
                  void act(t.id, () => onDelete(t));
              }}
            >
              削除
            </button>
          </div>
        </article>
      ))}
    </div>
  );
}
