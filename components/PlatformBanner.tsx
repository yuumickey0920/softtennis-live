'use client';

import { useEffect, useState } from 'react';
import { fetchPlatformNotices, type OpNotice } from '@/lib/operator';

const TONE: Record<string, string> = {
  info: 'border-sky-200 bg-sky-50 text-sky-900',
  warn: 'border-amber-300 bg-amber-50 text-amber-900',
  urgent: 'border-red-300 bg-red-50 text-red-800',
};

/** サービス運営者からの全体のお知らせ(ゲストサイト・運営画面の上部に表示) */
export function PlatformBanner() {
  const [items, setItems] = useState<OpNotice[]>([]);
  useEffect(() => {
    let alive = true;
    void fetchPlatformNotices().then((v) => alive && setItems(v)).catch(() => undefined);
    return () => { alive = false; };
  }, []);
  if (!items.length) return null;
  return (
    <div className="space-y-2" data-testid="platform-banner">
      {items.map((n) => (
        <div key={n.id} className={`rounded-xl border px-3 py-2 text-sm ${TONE[n.kind] ?? TONE.info}`}>
          <p className="font-bold">{n.kind === 'urgent' ? '【重要】' : ''}{n.title}</p>
          {n.body && <p className="mt-0.5 whitespace-pre-wrap text-xs">{n.body}</p>}
        </div>
      ))}
    </div>
  );
}
