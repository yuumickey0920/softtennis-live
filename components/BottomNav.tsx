'use client';

export type GuestView = 'home' | 'schedule' | 'draw' | 'list' | 'fav';
const ITEMS: [GuestView, string, string][] = [['home', 'ホーム', '🏠'], ['schedule', '進行表', '📋'], ['draw', 'ドロー', '🏆'], ['list', '試合一覧', '📄'], ['fav', 'お気に入り', '★']];

/** スマホ向けの固定ボトムナビ */
export function BottomNav({ view, onChange }: { view: GuestView; onChange(v: GuestView): void }) {
  return (
    <nav aria-label="メインメニュー" className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)]">
      <ul className="mx-auto grid max-w-3xl grid-cols-5">
        {ITEMS.map(([k, l, icon]) => (
          <li key={k}>
            <button onClick={() => onChange(k)} aria-current={view === k ? 'page' : undefined} className={`flex min-h-[56px] w-full flex-col items-center justify-center gap-0.5 text-[11px] font-bold ${view === k ? 'text-brand' : 'text-slate-500'}`}>
              <span aria-hidden className="text-lg leading-none">{icon}</span>
              {l}
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}
