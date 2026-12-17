'use client';

import { useMemo } from 'react';
import { teamLeague, type TieCell } from '@/lib/teamLeague';
import type { EntryMap } from '@/lib/matchOps';
import type { Match } from '@/lib/types';

const sgn = (n: number) => (n > 0 ? `+${n}` : String(n));

/** 団体リーグ戦の星取表。マスをタップすると対戦結果(各試合の結果)を表示する。 */
export function TeamLeagueTable({ ties, all, map, onOpen }: { ties: Match[]; all: Match[]; map: EntryMap; onOpen(tie: Match): void }) {
  const res = useMemo(() => teamLeague(ties, all, [...map.keys()]), [ties, all, map]);
  const byId = new Map(ties.map((t) => [t.id, t]));
  const nameOf = (id: string) => map.get(id)?.name ?? '-';
  const th = 'border border-slate-400 bg-white px-2 py-1.5 text-xs font-semibold text-slate-700';
  const td = 'border border-slate-400 px-2 py-1.5';
  const cell = (key: string, c: TieCell | undefined) => {
    if (!c) return <td key={key} className={`${td} bg-white`} />;
    const tie = byId.get(c.tieId);
    const started = c.won + c.lost > 0 || c.done;
    return (
      <td key={key} className={`${td} p-0 text-center ${c.win ? 'bg-sky-100' : ''}`}>
        <button className="grid h-9 w-full min-w-[34px] place-items-center text-sm" onClick={() => tie && onOpen(tie)} aria-label="対戦結果を開く">
          {!started ? <span className="text-slate-300">–</span> : c.win ? <span className="grid h-6 w-6 place-items-center rounded-full border-2 border-sky-700 text-sky-800">{c.won}</span> : <span className={c.done ? '' : 'text-slate-500'}>{c.won}</span>}
        </button>
      </td>
    );
  };
  return (
    <div className="space-y-4">
      <div className="overflow-x-auto bg-white p-3">
        <table className="mx-auto border-collapse text-center text-sm" data-testid="team-league-table">
          <thead>
            <tr>
              <th className={`${th} text-left`}>チーム</th>
              {res.rows.map((r) => <th key={r.entryId} className={th}>{r.no}</th>)}
              <th className={th}>勝利数</th><th className={th}>得失マッチ</th><th className={th}>得失ゲーム</th><th className={th}>順位</th>
            </tr>
          </thead>
          <tbody>
            {res.rows.map((r) => (
              <tr key={r.entryId}>
                <td className={`${td} whitespace-nowrap text-left text-xs`}><span className="mr-3 text-slate-600">{r.no}</span><span className="font-semibold">{nameOf(r.entryId)}</span></td>
                {res.rows.map((c) => (c.entryId === r.entryId
                  ? <td key={c.entryId} className={td} style={{ background: 'linear-gradient(to top right, transparent calc(50% - 1px), #6b7280 calc(50% - 1px), #6b7280 calc(50% + 1px), transparent calc(50% + 1px))' }} />
                  : cell(c.entryId, r.cells.get(c.entryId))))}
                <td className={td}>{r.wins}/{r.played}</td>
                <td className={td}>{sgn(r.matchFor - r.matchAgainst)}</td>
                <td className={td}>{sgn(r.gamesFor - r.gamesAgainst)}</td>
                <td className={`${td} font-bold`}>{r.rank}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {res.breaks.map((b) => (
        <div key={b.nos.join('-')} className="overflow-x-auto bg-white p-3">
          <p className="mb-1 text-xs font-bold text-slate-700">同率者比較({b.nos.join('・')}番)</p>
          <table className="border-collapse text-center text-sm" data-testid="tiebreak-table">
            <thead><tr><th className={`${th} text-left`}>チーム</th>{['勝率', '得マッチ', 'マッチ差', '得ゲーム', 'ゲーム差', '得ポイント', 'ポイント差', '順位'].map((h) => <th key={h} className={th}>{h}</th>)}</tr></thead>
            <tbody>
              {[...b.rows].sort((x, y) => x.no - y.no).map((r) => (
                <tr key={r.entryId}>
                  <td className={`${td} whitespace-nowrap text-left text-xs`}><span className="mr-3 text-slate-600">{r.no}</span><span className="font-semibold">{nameOf(r.entryId)}</span></td>
                  <td className={td}>{r.wins}/{r.played}</td><td className={td}>{r.matchFor}</td><td className={td}>{sgn(r.matchDiff)}</td><td className={td}>{r.gamesFor}</td><td className={td}>{sgn(r.gamesDiff)}</td><td className={td}>{r.ptsFor || '—'}</td><td className={td}>{r.ptsFor || r.ptsDiff ? sgn(r.ptsDiff) : '—'}</td><td className={`${td} font-bold`}>{r.rank}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
    </div>
  );
}
