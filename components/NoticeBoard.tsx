'use client';

import type { Entry, Notice } from '@/lib/types';

const KIND: Record<Notice['kind'], string> = { info: 'お知らせ', withdraw: '棄権', change: '選手変更' };
const TONE: Record<Notice['kind'], string> = { info: 'border-brand bg-brand-light text-brand-dark', withdraw: 'border-red-400 bg-red-50 text-red-800', change: 'border-amber-400 bg-amber-50 text-amber-900' };

function when(iso: string) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/** ゲストのホーム: 運営からの掲示板と、棄権・選手変更の情報 */
export function NoticeBoard({ notices, entries }: { notices: Notice[]; entries: Entry[] }) {
  const sorted = [...notices].sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned) || b.at.localeCompare(a.at));
  const info = sorted.filter((n) => n.kind === 'info');
  const alerts = sorted.filter((n) => n.kind !== 'info');
  const out = entries.filter((e) => e.withdrawn);
  if (info.length === 0 && alerts.length === 0 && out.length === 0) return null;
  const item = (n: Notice) => (
    <li key={n.id} className={`rounded-xl border-l-4 px-3 py-2 text-sm ${TONE[n.kind]}`}>
      <p className="flex flex-wrap items-center gap-2 font-bold">
        <span className="rounded-full bg-white/70 px-2 text-[11px]">{KIND[n.kind]}</span>
        {n.pinned && <span aria-label="固定">📌</span>}
        <span className="min-w-0 flex-1 break-words">{n.title}</span>
        <span className="text-[11px] font-normal opacity-70">{when(n.at)}</span>
      </p>
      {n.body && <p className="mt-1 whitespace-pre-wrap text-[13px] leading-relaxed">{n.body}</p>}
    </li>
  );
  return (
    <section aria-label="運営からの掲示板" className="space-y-3">
      {info.length > 0 && (
        <div className="space-y-2">
          <h2 className="text-base font-extrabold">掲示板</h2>
          <ul className="space-y-2">{info.map(item)}</ul>
        </div>
      )}
      {(alerts.length > 0 || out.length > 0) && (
        <div className="space-y-2">
          <h2 className="text-base font-extrabold">棄権・選手変更</h2>
          <ul className="space-y-2">
            {alerts.map(item)}
            {out.map((e) => (
              <li key={e.id} className="rounded-xl border-l-4 border-red-400 bg-red-50 px-3 py-2 text-sm text-red-800">
                <span className="mr-2 rounded-full bg-white/70 px-2 text-[11px] font-bold">棄権</span>
                <span className="font-bold">{e.name}</span>{e.affiliation && <span className="ml-1 text-xs">({e.affiliation})</span>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
