'use client';

import { useEffect } from 'react';
import { byGame } from '@/lib/analytics';
import { fmtDate } from '@/lib/format';
import type { Favorites } from '@/lib/favorites';
import { lineOf, matchResultText, nameOfSide, roundTitle, type EntryMap } from '@/lib/matchOps';
import type { Match, Tournament } from '@/lib/types';
import { FavStar, StatusBadge } from './MatchCard';

/** 試合カードをタップしたときのクイック履歴モーダル */
export function MatchModal({ t, m, map, fav, onClose, onAnalytics, children }: { t: Tournament; m: Match; map: EntryMap; fav: Favorites | null; onClose(): void; onAnalytics(m: Match): void; children?: React.ReactNode }) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [onClose]);
  const l = lineOf(m, map);
  const venue = t.venues.find((v) => v.id === m.venue_id);
  const groups = byGame(m.score_log);
  const active = m.status === 'live' || m.status === 'review';

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label="試合の履歴" className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-t-2xl bg-white p-4 shadow-xl sm:rounded-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-2 flex items-center gap-2">
          <StatusBadge m={m} />
          {m.category && <span className="badge">{m.category}</span>}
          <span className="min-w-0 flex-1 truncate text-xs text-slate-500">{m.draw ? `${m.draw} ` : ''}{roundTitle(m)}</span>
          <button className="btn btn-sm" onClick={onClose} aria-label="閉じる">✕</button>
        </div>

        <div className="space-y-1.5 rounded-xl bg-slate-50 p-3">
          {(['A', 'B'] as const).map((s) => {
            const id = s === 'A' ? m.entry_a : m.entry_b;
            const name = nameOfSide(m, s, map);
            const games = s === 'A' ? l.gamesA : l.gamesB;
            const lab = s === 'A' ? l.labelA : l.labelB;
            const win = m.status === 'done' && !!m.winner_entry_id && m.winner_entry_id === id;
            return (
              <div key={s} className={`flex items-center gap-2 ${win ? 'font-extrabold' : ''}`}>
                <span className={`w-2 text-amber-500`}>{l.server === s ? '●' : ''}</span>
                <span className="min-w-0 flex-1 break-words text-base">{name}</span>
                {fav && id && <FavStar on={fav.entries.has(id)} onToggle={() => fav.toggleEntry(id)} label={name} />}
                {m.status !== 'wait' && m.status !== 'calling' && <span className="w-7 text-center text-2xl font-extrabold tabular-nums">{games}</span>}
                {active && <span className="w-10 text-center text-lg font-bold tabular-nums text-brand-dark">{lab}</span>}
              </div>
            );
          })}
          {m.status === 'done' && <p className="text-sm font-semibold text-emerald-700">結果 {matchResultText(m)}</p>}
        </div>

        <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
          <div><dt className="text-xs text-slate-500">日程</dt><dd className="font-semibold">{fmtDate(t.held_on)}{m.day_no > 1 ? `(${m.day_no}日目)` : ''}</dd></div>
          <div><dt className="text-xs text-slate-500">会場・コート</dt><dd className="font-semibold">{venue ? `${venue.name} ` : ''}{m.court_no ? `第${m.court_no}コート` : '未定'}{m.order_no ? ` ${m.order_no}試合目` : ''}</dd></div>
          {(m.start_time || m.end_time) && <div className="col-span-2"><dt className="text-xs text-slate-500">時刻</dt><dd className="font-semibold">{m.start_time || '--:--'} 〜 {m.end_time || '--:--'}</dd></div>}
        </dl>

        {fav && (
          <button className={`btn btn-sm mt-3 ${fav.matches.has(m.id) ? '!border-amber-400 !bg-amber-50' : ''}`} aria-pressed={fav.matches.has(m.id)} onClick={() => fav.toggleMatch(m.id)}>
            {fav.matches.has(m.id) ? '★ お気に入り登録済み' : '☆ お気に入りに登録'}
          </button>
        )}

        <div className="mt-4 space-y-3">
          <h3 className="text-sm font-extrabold">ポイント履歴</h3>
          {groups.length === 0 && m.games.length === 0 && <p className="text-sm text-slate-500">ポイント履歴はまだありません。</p>}
          {groups.map((g) => (
            <div key={g.game} className="overflow-x-auto">
              <p className="mb-1 text-xs font-bold text-slate-600">第{g.game}ゲーム{g.isFinal ? '(ファイナル)' : ''}</p>
              <table className="w-full min-w-[320px] text-center text-xs">
                <thead className="bg-slate-100 text-slate-600"><tr><th className="p-1">#</th><th className="p-1">A</th><th className="p-1">B</th><th className="p-1 text-left">サーバー → レシーバー</th></tr></thead>
                <tbody>
                  {g.points.map((p) => (
                    <tr key={p.n} className="border-b border-slate-100">
                      <td className="p-1 text-slate-500">{p.gp}</td>
                      <td className={`p-1 font-bold ${p.scorer === 'A' ? 'text-brand' : ''}`}>{p.scoreA}</td>
                      <td className={`p-1 font-bold ${p.scorer === 'B' ? 'text-accent' : ''}`}>{p.scoreB}</td>
                      <td className="p-1 text-left">{p.serverName || p.server} → {p.receiverName || p.receiver}{p.court ? `(${p.court === 'D' ? 'デュース' : 'アド'})` : ''}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
          {groups.length === 0 && m.games.length > 0 && (
            <ul className="space-y-0.5 text-sm">{m.games.map((g) => <li key={g.no}>第{g.no}ゲーム {g.a}-{g.b}{g.final ? '(ファイナル)' : ''}</li>)}</ul>
          )}
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          <button className="btn btn-primary" onClick={() => onAnalytics(m)}>アナリティクスはこちら →</button>
          {children}
        </div>
      </div>
    </div>
  );
}
