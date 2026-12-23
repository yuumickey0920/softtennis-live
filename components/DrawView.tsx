'use client';

import { useEffect, useMemo, useState } from 'react';
import { groupDraws, leagueTable, type DrawGroup } from '@/lib/draw';
import { roundChoices } from '@/lib/bracketLayout';
import type { Favorites } from '@/lib/favorites';
import type { EntryMap } from '@/lib/matchOps';
import type { Match } from '@/lib/types';
import { BracketView } from './BracketView';
import { MatchCard } from './MatchCard';
import { TeamLeagueTable } from './TeamLeagueTable';

const KIND_LABEL = { main: 'トーナメント', consolation: 'コンソレーション', league: 'リーグ' } as const;

function LeagueView({ g, map, fav, onOpen, team, all }: { g: DrawGroup; map: EntryMap; fav: Favorites | null; onOpen(m: Match): void; team?: boolean; all: Match[] }) {
  if (team) return <TeamLeagueTable ties={g.matches} all={all} map={map} onOpen={onOpen} />;
  const rows = leagueTable(g.matches);
  const rounds = [...new Set(g.matches.map((m) => m.round_no))].sort((a, b) => a - b);
  return (
    <div className="space-y-3">
      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="w-full min-w-[420px] text-center text-sm" data-testid="league-table">
          <thead className="bg-slate-100 text-xs text-slate-600"><tr><th className="p-2">順位</th><th className="p-2 text-left">ペア・チーム</th><th className="p-2">試合</th><th className="p-2">勝</th><th className="p-2">敗</th><th className="p-2">得失ゲーム</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.entryId} className="border-t border-slate-100">
                <td className="p-2 font-bold">{r.rank}</td>
                <td className="p-2 text-left font-semibold">{map.get(r.entryId)?.name ?? '-'}</td>
                <td className="p-2">{r.played}</td><td className="p-2">{r.wins}</td><td className="p-2">{r.losses}</td>
                <td className="p-2 tabular-nums">{r.gamesFor}-{r.gamesAgainst}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rounds.map((r) => (
        <div key={r} className="space-y-1.5">
          <h4 className="text-xs font-extrabold text-slate-600">第{r}節</h4>
          <div className="grid gap-2 sm:grid-cols-2">
            {g.matches.filter((m) => m.round_no === r).map((m) => <MatchCard key={m.id} m={m} map={map} fav={fav} onOpen={onOpen} compact showCourt />)}
          </div>
        </div>
      ))}
    </div>
  );
}

/** ドロー: 種別タブ・全体/ラウンド切替・複数枚切替・拡大率・2列表示 */
export function DrawView({ matches, map, fav, onOpen, adminSlot, team }: { matches: Match[]; map: EntryMap; fav: Favorites | null; onOpen(m: Match): void; team?: boolean; adminSlot?: (g: DrawGroup | null) => React.ReactNode }) {
  const groups = useMemo(() => groupDraws(matches), [matches]);
  const cats = useMemo(() => [...new Set(groups.map((g) => g.category))], [groups]);
  const [cat, setCat] = useState<string>('');
  const [key, setKey] = useState('');
  const [view, setView] = useState<'whole' | 'round'>('whole');
  const [startRound, setStartRound] = useState(1);
  const [zoom, setZoom] = useState(100);
  const [two, setTwo] = useState(false);

  useEffect(() => {
    if (!cats.includes(cat)) setCat(cats[0] ?? '');
  }, [cats, cat]);
  const inCat = groups.filter((g) => g.category === cat);
  useEffect(() => {
    if (!inCat.some((g) => g.key === key)) setKey(inCat[0]?.key ?? '');
  }, [inCat, key]);
  const g = inCat.find((x) => x.key === key) ?? null;
  const choices = g && g.kind !== 'league' ? roundChoices(g.matches) : [];
  useEffect(() => {
    if (startRound > choices.length) setStartRound(1);
  }, [choices.length, startRound]);

  const chip = (on: boolean) => `min-h-[38px] shrink-0 rounded-full border px-3 text-sm font-bold ${on ? 'border-brand bg-brand text-white' : 'border-slate-300 bg-white text-slate-700'}`;
  const scale = zoom / 100;

  if (groups.length === 0)
    return (
      <div className="space-y-3">
        <p className="card text-center text-sm text-slate-500">ドロー(トーナメント表)は準備中です。</p>
        {adminSlot?.(null)}
      </div>
    );

  const drawsToShow = two && view === 'whole' ? inCat.filter((x) => x.kind !== 'league') : g ? [g] : [];

  return (
    <section className="space-y-3" aria-label="ドロー">
      {cats.length > 1 && (
        <div className="flex gap-1.5 overflow-x-auto pb-1" role="tablist" aria-label="種別">
          {cats.map((c) => <button key={c} role="tab" aria-selected={cat === c} className={chip(cat === c)} onClick={() => setCat(c)}>{c || '種別なし'}</button>)}
        </div>
      )}
      {inCat.length > 1 && (
        <div className="flex gap-1.5 overflow-x-auto pb-1" role="tablist" aria-label="ドロー切替">
          {inCat.map((x) => <button key={x.key} role="tab" aria-selected={key === x.key} className={chip(key === x.key)} onClick={() => setKey(x.key)}>{x.draw || KIND_LABEL[x.kind]}</button>)}
        </div>
      )}

      {g && g.kind !== 'league' && (
        <div className="flex flex-wrap items-center gap-2">
          <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1" role="tablist" aria-label="表示切替">
            {([['whole', '全体'], ['round', 'ラウンド']] as const).map(([k, l]) => (
              <button key={k} role="tab" aria-selected={view === k} onClick={() => setView(k)} className={`min-h-[36px] rounded-lg px-4 text-sm font-bold ${view === k ? 'bg-white text-brand shadow' : 'text-slate-500'}`}>{l}</button>
            ))}
          </div>
          {view === 'round' ? (
            <label className="flex items-center gap-1 text-xs text-slate-600">開始ラウンド
              <select className="input w-auto !min-h-[36px] !py-1 text-sm" value={startRound} onChange={(e) => setStartRound(Number(e.target.value))}>
                {choices.map((c) => <option key={c.round} value={c.round}>{c.label}</option>)}
              </select>
            </label>
          ) : (
            <div className="flex flex-wrap items-center gap-1 text-xs">
              <button className="btn btn-sm" aria-label="縮小" onClick={() => setZoom((z) => Math.max(40, z - 10))}>−</button>
              <span className="w-12 text-center font-bold tabular-nums" data-testid="zoom">{zoom}%</span>
              <button className="btn btn-sm" aria-label="拡大" onClick={() => setZoom((z) => Math.min(160, z + 10))}>＋</button>
              <button className="btn btn-sm" onClick={() => setZoom(100)}>リセット</button>
              {inCat.filter((x) => x.kind !== 'league').length > 1 && <button className="btn btn-sm" aria-pressed={two} onClick={() => setTwo((v) => !v)}>2列表示</button>}
            </div>
          )}
        </div>
      )}

      {g && <div className="no-print"><button className="btn btn-sm" onClick={() => window.print()} data-testid="draw-print">🖨 この表をA4で印刷</button></div>}
      {g?.kind === 'league' ? (
        <div className="print-area"><LeagueView g={g} map={map} fav={fav} onOpen={onOpen} team={team} all={matches} /></div>
      ) : (
        <div className={`print-area print-draw grid gap-4 ${two && view === 'whole' ? 'md:grid-cols-2' : ''}`}>
          {drawsToShow.map((d) => (
            <div key={d.key} className="space-y-1">
              {(two || inCat.length > 1) && <h3 className="text-sm font-extrabold text-slate-700">{d.draw || KIND_LABEL[d.kind]}</h3>}
              <div className="overflow-auto rounded-xl border border-slate-200 bg-white p-2" style={{ maxHeight: '75vh' }}>
                <BracketView matches={d.matches} map={map} mode={view} startRound={startRound} scale={scale} onOpen={onOpen} />
              </div>
            </div>
          ))}
        </div>
      )}
      {adminSlot?.(g)}
    </section>
  );
}
