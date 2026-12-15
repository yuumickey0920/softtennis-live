'use client';

import { useAuth } from '@/app/providers';

export function BackendBadge() {
  const { repo } = useAuth();
  if (!repo) return null;
  return repo.kind === 'supabase' ? (
    <span className="badge badge-live" title="Supabase に接続して動作中">Supabase 接続中</span>
  ) : (
    <span className="badge badge-draft" title="データはこのブラウザ内にのみ保存されます">ブラウザ内モード</span>
  );
}
