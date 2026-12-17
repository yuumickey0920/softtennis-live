'use client';

export type GuestView = 'home' | 'schedule' | 'draw' | 'list' | 'fav';

const P = { fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
const ICONS: Record<GuestView, React.ReactNode> = {
  home: <path {...P} d="M4 11l8-7 8 7v9a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z" />,
  schedule: <path {...P} d="M4 4h16v16H4zM4 10h16M4 15h16M10 4v16M15 4v16" />,
  draw: <path {...P} d="M8 4H5v16h3M16 4h3v16h-3" />,
  list: <path {...P} d="M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01" />,
  fav: <path {...P} d="M12 3.5l2.7 5.6 6.1.8-4.5 4.2 1.1 6-5.4-3-5.4 3 1.1-6-4.5-4.2 6.1-.8z" />,
};
const ITEMS: [GuestView, string][] = [['home', 'ホーム'], ['schedule', '進行表'], ['draw', 'ドロー'], ['list', '試合一覧'], ['fav', 'お気に入り']];

/** 画面下に浮かぶピル型のナビ */
export function BottomNav({ view, onChange }: { view: GuestView; onChange(v: GuestView): void }) {
  return (
    <nav aria-label="メインメニュー" className="pointer-events-none fixed inset-x-0 bottom-0 z-40 flex justify-center px-3 pb-[max(12px,env(safe-area-inset-bottom))]">
      <ul className="pointer-events-auto flex gap-1 rounded-full border border-slate-100 bg-white/95 p-1.5 shadow-[0_6px_24px_rgba(15,23,42,.18)] backdrop-blur">
        {ITEMS.map(([k, l]) => {
          const on = view === k;
          return (
            <li key={k}>
              <button onClick={() => onChange(k)} aria-current={on ? 'page' : undefined} className={`flex min-h-[56px] min-w-[64px] flex-col items-center justify-center gap-0.5 rounded-full px-3 text-[11px] font-extrabold ${on ? 'bg-slate-200/80 text-accent' : 'text-slate-800'}`}>
                <svg aria-hidden viewBox="0 0 24 24" className="h-6 w-6">{ICONS[k]}</svg>
                {l}
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
