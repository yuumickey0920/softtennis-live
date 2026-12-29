'use client';

import type { Side } from '@/lib/tennisEngine';
import { circled, sheetData, winnerOf, type Mark, type SheetData, type SheetRow, type SheetWarn } from '@/lib/sheetData';
import { roundTitle, type EntryMap } from '@/lib/matchOps';
import { formatOf, rubberLabels } from '@/lib/team';
import type { Match, Tournament } from '@/lib/types';
import { tieScore } from '@/lib/flow';

const noOf = (map: EntryMap, id: string | null): string => {
  if (!id) return '';
  const i = [...map.keys()].indexOf(id);
  return i >= 0 ? String(i + 1) : '';
};
const mark = (cat: string, g: string) => (cat.includes(g) ? 'rounded-full border-2 border-black px-0.5' : '');
const hmLabel = (hm: string) => (hm && /^\d{1,2}:\d{2}$/.test(hm) ? hm.split(':') : ['', '']);

function Cell({ className = '', children, ...rest }: { className?: string; children?: React.ReactNode; 'data-testid'?: string }) {
  return <div className={`border border-black px-1 ${className}`} {...rest}>{children}</div>;
}

/** 公式採点票の見出し部(種別・コート・回戦・時刻・審判・チーム) */
function Head({ t, tie, m, map, withPlayers, title }: { t: Tournament; tie: Match; m: Match; map: EntryMap; withPlayers?: boolean; title: string }) {
  const [sh, sm] = hmLabel(m.start_time);
  const [eh, em] = hmLabel(m.end_time);
  const aName = tie.entry_a ? map.get(tie.entry_a)?.name ?? '' : '';
  const bName = tie.entry_b ? map.get(tie.entry_b)?.name ?? '' : '';
  const aff = (id: string | null, side: 'A' | 'B') => (side === 'A' ? tie.pair_a : tie.pair_b)?.affiliation || (id ? map.get(id)?.affiliation ?? '' : '');
  return (
    <div className="text-[11px]">
      <div className="relative">
        <h2 className="text-center text-xl font-extrabold">{title}</h2>
        <p className="absolute right-2 top-1 text-sm">No. <span className="inline-block w-24 border-b border-black align-bottom">{m.order_no ?? ''}</span></p>
      </div>
      <div className="mt-1 grid grid-cols-[2.2fr_2.2fr_3fr_3fr] border-2 border-black">
        <Cell className="h-9"><span className="mr-6">種別</span><span className="float-right text-center leading-tight"><span className={mark(tie.category, '男')}>男</span><br /><span className={mark(tie.category, '女')}>女</span></span></Cell>
        <Cell>第 <b>{tie.court_no ?? ''}</b> コート</Cell>
        <Cell>正審 <b>{m.chief_umpire}</b></Cell>
        <Cell>副審 <b>{m.assistant_umpire}</b></Cell>
        <Cell className="h-9">第 <b>{roundTitle(tie).replace(/[^0-9]/g, '') || roundTitle(tie)}</b> 回戦</Cell>
        <Cell>開始 {sh}:{sm}分<br />終了 {eh}:{em}分</Cell>
        <Cell>線審 <b>{m.line_umpire}</b></Cell>
        <Cell>線審</Cell>
      </div>
      <div className="grid grid-cols-[0.5fr_0.8fr_0.9fr_3.8fr_0.5fr_0.8fr_0.9fr_3.8fr] border-x-2 border-b-2 border-black">
        <Cell>No</Cell><Cell className="font-bold">{noOf(map, tie.entry_a)}</Cell><Cell>{withPlayers ? '所属' : 'チーム'}</Cell><Cell className="font-bold">{withPlayers ? aff(tie.entry_a, 'A') : aName}</Cell>
        <Cell>No</Cell><Cell className="font-bold">{noOf(map, tie.entry_b)}</Cell><Cell>{withPlayers ? '所属' : 'チーム'}</Cell><Cell className="font-bold">{withPlayers ? aff(tie.entry_b, 'B') : bName}</Cell>
      </div>
    </div>
  );
}

const NCELL = 14;
/** S R の表示。記入済みなら該当する側を○で囲む */
function SideSR({ sr }: { sr: 'S' | 'R' | '' }) {
  const c = (l: 'S' | 'R') => <span className={`inline-grid h-4 w-4 place-items-center ${sr === l ? 'rounded-full border-2 border-black' : ''}`}>{l}</span>;
  return <div className="flex w-9 shrink-0 items-center justify-center gap-px border-r border-black text-[11px] font-bold" data-sr={sr}>{c('S')}{c('R')}</div>;
}
function Cells({ marks, dots }: { marks: Mark[]; dots?: boolean }) {
  const n = Math.max(NCELL, marks.length);
  return (
    <div className="flex flex-1" data-testid="marks">
      {Array.from({ length: n }, (_, i) => (
        <div key={i} className="relative flex flex-1 items-center justify-center border-l border-slate-400 text-[12px] font-bold leading-none first:border-l-0">
          {dots && i % 2 === 1 && <span className="absolute -right-[2px] top-0 text-[8px] leading-none">•</span>}
          {marks[i] === 'o' ? '○' : marks[i] === 'x' ? '×' : ''}
        </div>
      ))}
    </div>
  );
}
const Pt = ({ v, win }: { v: number | null; win: boolean }) => (
  <span className={`inline-grid h-5 min-w-5 place-items-center text-[13px] font-bold tabular-nums ${win ? 'rounded-full border-2 border-black' : ''}`}>{v === null ? '' : v}</span>
);

function GameRow({ label, r, final }: { label: string; r?: SheetRow; final?: boolean }) {
  const h = final ? 'h-[8mm]' : 'h-[5.2mm]';
  return (
    <div className={`grid ${h} grid-cols-[1fr_22mm_1fr] border-t border-black`} data-testid={final ? 'row-final' : 'row'}>
      <div className="flex"><SideSR sr={r?.A.sr ?? ''} /><Cells marks={r?.A.marks ?? []} dots={final} /></div>
      <div className="flex items-center justify-between border-x border-black px-0.5 text-[11px]"><Pt v={r?.A.pts ?? null} win={!!r?.A.win} /><span>-{label}-</span><Pt v={r?.B.pts ?? null} win={!!r?.B.win} /></div>
      <div className="flex"><SideSR sr={r?.B.sr ?? ''} /><Cells marks={r?.B.marks ?? []} dots={final} /></div>
    </div>
  );
}

const YYR = ({ w }: { w: SheetWarn }) => (
  <>
    {[w.yellow >= 1, w.yellow >= 2, w.red >= 1].map((on, i) => (
      <span key={i} className={`flex flex-1 items-center justify-center ${i === 1 ? 'border-x border-black' : ''}`}><span className={`inline-grid h-4 w-4 place-items-center ${on ? 'rounded-full border-2 border-black' : ''}`}>{i === 2 ? 'R' : 'Y'}</span></span>
    ))}
  </>
);
function GameRows({ n, d }: { n: number; d?: SheetData }) {
  const nm = (side: Side) => (
    <span className="inline-block leading-tight">タイム<br />{side} {[0, 1].map((k) => <span key={k} className={`mx-0.5 inline-grid h-4 w-4 place-items-center ${(d?.timeouts[side] ?? 0) > k ? 'rounded-full border-2 border-black' : ''}`}>5</span>)}<br />{side === 'A' ? 'B' : 'A'} {[0, 1].map((k) => <span key={k} className={`mx-0.5 inline-grid h-4 w-4 place-items-center ${(d?.timeouts[side === 'A' ? 'B' : 'A'] ?? 0) > k ? 'rounded-full border-2 border-black' : ''}`}>5</span>)}</span>
  );
  return (
    <>
      {Array.from({ length: n }, (_, i) => (
        <GameRow key={i} label={circled(i + 1)} r={d?.rows.find((x) => x.game === i + 1)} />
      ))}
      <GameRow label="Ⓕ" r={d?.final ?? undefined} final />
      <div className="grid grid-cols-[1fr_22mm_1fr] border-t border-black text-[10px]">
        <div className="flex"><span className="w-12 border-r border-black px-1">(警告)</span>{d ? <YYR w={d.warn.A} /> : <YYR w={{ yellow: 0, red: 0, notes: [] }} />}<span className="w-24 border-l border-black px-1 leading-tight">{nm('A')}</span></div>
        <div className="border-x border-black" />
        <div className="flex"><span className="w-24 border-r border-black px-1 leading-tight">{nm('B')}</span><span className="w-12 border-r border-black px-1">(警告)</span>{d ? <YYR w={d.warn.B} /> : <YYR w={{ yellow: 0, red: 0, notes: [] }} />}</div>
      </div>
      <div className="grid h-[6mm] grid-cols-[1fr_22mm_1fr] border-t border-black text-[9px]">
        <div className="overflow-hidden px-1">該当事項 {d?.warn.A.notes.join(' / ')}</div><div className="border-x border-black" /><div className="overflow-hidden px-1">該当事項 {d?.warn.B.notes.join(' / ')}</div>
      </div>
    </>
  );
}

function Block({ title, m, ga, gb, games }: { title: string; m?: Match; ga: string[]; gb: string[]; games: number }) {
  const d = m ? sheetData(m) : undefined;
  const started = !!m && (m.status === 'done' || m.status === 'live' || m.status === 'review' || m.games.length > 0 || m.score_log.length > 0);
  const lab = (side: Side) => (
    <div className={`border-r border-black px-0.5 text-center leading-tight`}>{title}<br /><span className={d?.sidePair === side ? 'rounded-full border border-black px-0.5' : ''}>サイド</span></div>
  );
  const circ = (side: Side, v: number) => <span className={`inline-grid h-6 min-w-6 place-items-center text-base font-extrabold ${d?.winner === side ? 'rounded-full border-2 border-black' : ''}`}>{v}</span>;
  return (
    <div className="border-2 border-black text-[11px]" data-testid="sheet-block">
      <div className="grid grid-cols-[1fr_22mm_1fr]">
        <div className="grid grid-cols-[9mm_1fr_1fr]">
          {lab('A')}
          <div className="h-9 px-1" data-testid="pa"><span className="text-[9px]">A</span> {ga[0]}</div><div className="border-l border-black px-1"><span className="text-[9px]">B</span> {ga[1]}</div>
        </div>
        <div className="border-x border-black text-center text-[10px] leading-tight">(スコア)<br />
          {started && d ? <span className="inline-flex items-center gap-1" data-testid="center-score">{circ('A', d.gamesA)}<span>–</span>{circ('B', d.gamesB)}{d.note && <b className="ml-0.5 text-[10px]">{d.note}</b>}</span> : <b className="text-base">―</b>}
        </div>
        <div className="grid grid-cols-[9mm_1fr_1fr]">
          {lab('B')}
          <div className="px-1" data-testid="pb"><span className="text-[9px]">A</span> {gb[0]}</div><div className="border-l border-black px-1"><span className="text-[9px]">B</span> {gb[1]}</div>
        </div>
      </div>
      <GameRows n={games} d={d} />
    </div>
  );
}

const players = (m: Match, side: 'A' | 'B', map?: EntryMap): string[] => {
  const p = side === 'A' ? m.pair_a : m.pair_b;
  if (p?.players?.length) return [p.players[0] ?? '', p.players[1] ?? ''];
  const e = map?.get((side === 'A' ? m.entry_a : m.entry_b) ?? '');
  if (e?.players?.length) return [e.players[0] ?? '', e.players[1] ?? ''];
  // 選手名が未登録のときはペア名/エントリー名を1段目に
  return [p?.pair ?? e?.name ?? '', ''];
};
const winnerName = (m: Match, map: EntryMap): string => {
  const w = winnerOf(m);
  if (!w) return '';
  const p = players(m, w, map).filter(Boolean);
  return p.length ? p.map((x) => x.split(/[\s　]/)[0]).join('・') : '';
};

/** 団体戦スコアシート(A4・1枚): 対戦の個別試合(ペア1,2,3…)を縦に並べる */
export function TeamScoresheet({ t, tie, rubbers, map }: { t: Tournament; tie: Match; rubbers: Match[]; map: EntryMap }) {
  const labels = rubberLabels(formatOf(t.settings));
  const n = Math.max(labels.length, rubbers.length);
  const sc = tieScore(tie, rubbers);
  const first = rubbers[0] ?? tie;
  const winNo = tie.winner_entry_id ? noOf(map, tie.winner_entry_id) : '';
  const aName = tie.entry_a ? map.get(tie.entry_a)?.name ?? 'A' : 'A';
  const bName = tie.entry_b ? map.get(tie.entry_b)?.name ?? 'B' : 'B';
  return (
    <div className="sheet-a4 mx-auto w-full max-w-[200mm] p-2" data-testid="team-scoresheet">
      <Head t={t} tie={tie} m={{ ...first, start_time: first.start_time, end_time: rubbers[rubbers.length - 1]?.end_time ?? '' }} map={map} title="団体戦 スコアシート" />
      {Array.from({ length: n }, (_, i) => {
        const r = rubbers.find((x) => x.rubber_no === i + 1);
        const blank = { pair_a: null, pair_b: null } as unknown as Match;
        const m = r ?? blank;
        return <Block key={i} title={`ペア${i + 1}`} m={r} ga={players(m, 'A', map)} gb={players(m, 'B', map)} games={6} />;
      })}
      <div className="grid grid-cols-[1fr_auto_1fr] border-2 border-black text-[11px]">
        <div className="px-1" /><div className="border-x border-black px-4 py-1 text-center font-bold">試合結果</div><div className="px-2 py-1">{aName} {sc.winsA} - {sc.winsB} {bName}</div>
      </div>
      <div className="grid grid-cols-[1.5fr_0.7fr_1fr_0.8fr_1fr_0.8fr_1fr_0.8fr_1fr] border-x-2 border-b-2 border-black text-[11px]">
        <Cell>勝者番号</Cell><Cell>No</Cell><Cell className="font-bold">{winNo}</Cell><Cell>進行</Cell><Cell /><Cell>点検</Cell><Cell /><Cell>記録</Cell><Cell />
      </div>
    </div>
  );
}

/** ダブルス・シングルス採点票(1試合・A4) */
export function MatchScoresheet({ t, m, map }: { t: Tournament; m: Match; map: EntryMap }) {
  const winNo = winnerOf(m) ? noOf(map, m.winner_entry_id) : '';
  return (
    <div className="sheet-a4 mx-auto w-full max-w-[200mm] p-2" data-testid="match-scoresheet">
      <Head t={t} tie={m} m={m} map={map} withPlayers title="ダブルス・シングルス採点票" />
      <Block title="プレーヤー" m={m} ga={players(m, 'A', map)} gb={players(m, 'B', map)} games={8} />
      <div className="grid grid-cols-[1.3fr_1fr_0.9fr_0.8fr_0.7fr_1fr_0.7fr_1fr_0.7fr_1fr] border-x-2 border-b-2 border-black text-[11px]">
        <Cell>勝者サイン</Cell><Cell className="font-bold" data-testid="win-sign">{m.sign_confirmed ? winnerName(m, map) : ''}</Cell><Cell>勝者No</Cell><Cell className="font-bold">{winNo}</Cell><Cell>進行</Cell><Cell /><Cell>点検</Cell><Cell /><Cell>記録</Cell><Cell />
      </div>
      <p className="mt-1 text-center text-sm font-bold">(財)日本ソフトテニス連盟</p>
    </div>
  );
}
