'use client';

import { resultText } from '@/lib/tennisEngine';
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

function Cell({ className = '', children }: { className?: string; children?: React.ReactNode }) {
  return <div className={`border border-black px-1 ${className}`}>{children}</div>;
}

/** 公式採点票の見出し部(種別・コート・回戦・時刻・審判・チーム) */
function Head({ t, tie, m, map, withPlayers, title }: { t: Tournament; tie: Match; m: Match; map: EntryMap; withPlayers?: boolean; title: string }) {
  const [sh, sm] = hmLabel(m.start_time);
  const [eh, em] = hmLabel(m.end_time);
  const aName = tie.entry_a ? map.get(tie.entry_a)?.name ?? '' : '';
  const bName = tie.entry_b ? map.get(tie.entry_b)?.name ?? '' : '';
  const aff = (id: string | null) => (id ? map.get(id)?.affiliation ?? '' : '');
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
        <Cell>No</Cell><Cell className="font-bold">{noOf(map, tie.entry_a)}</Cell><Cell>{withPlayers ? '所属' : 'チーム'}</Cell><Cell className="font-bold">{withPlayers ? aff(tie.entry_a) : aName}</Cell>
        <Cell>No</Cell><Cell className="font-bold">{noOf(map, tie.entry_b)}</Cell><Cell>{withPlayers ? '所属' : 'チーム'}</Cell><Cell className="font-bold">{withPlayers ? aff(tie.entry_b) : bName}</Cell>
      </div>
    </div>
  );
}

const GRID = 'grid grid-cols-7';
function Side({ label }: { label: string }) {
  return <div className="flex w-8 shrink-0 items-center justify-center border-r border-black text-[11px] font-bold">{label}</div>;
}
function Cells() {
  return (
    <div className={`${GRID} flex-1`}>
      {Array.from({ length: 7 }, (_, i) => <div key={i} className="border-l border-slate-400 first:border-l-0" />)}
    </div>
  );
}
function GameRows({ n }: { n: number }) {
  const circ = '①②③④⑤⑥⑦⑧⑨';
  return (
    <>
      {Array.from({ length: n }, (_, i) => (
        <div key={i} className="grid h-[5.2mm] grid-cols-[1fr_16mm_1fr] border-t border-black">
          <div className="flex"><Side label="S R" /><Cells /></div>
          <div className="grid place-items-center border-x border-black text-[11px]">-{circ[i]}-</div>
          <div className="flex"><Side label="S R" /><Cells /></div>
        </div>
      ))}
      <div className="grid h-[8mm] grid-cols-[1fr_16mm_1fr] border-t border-black">
        <div className="flex"><Side label="S R" /><Cells /></div>
        <div className="grid place-items-center border-x border-black text-[11px]">-Ⓕ-</div>
        <div className="flex"><Side label="S R" /><Cells /></div>
      </div>
      <div className="grid grid-cols-[1fr_16mm_1fr] border-t border-black text-[10px]">
        <div className="flex"><span className="w-12 border-r border-black px-1">(警告)</span><span className="flex-1 text-center">Y</span><span className="flex-1 border-x border-black text-center">Y</span><span className="flex-1 text-center">R</span><span className="w-24 border-l border-black px-1 leading-tight">タイム<br />A 5・5<br />B 5・5</span></div>
        <div className="border-x border-black" />
        <div className="flex"><span className="w-24 border-r border-black px-1 leading-tight">タイム<br />A 5・5<br />B 5・5</span><span className="w-12 border-r border-black px-1">(警告)</span><span className="flex-1 text-center">Y</span><span className="flex-1 border-x border-black text-center">Y</span><span className="flex-1 text-center">R</span></div>
      </div>
      <div className="grid h-[6mm] grid-cols-[1fr_16mm_1fr] border-t border-black text-[9px]">
        <div className="px-1">該当事項</div><div className="border-x border-black" /><div className="px-1">該当事項</div>
      </div>
    </>
  );
}

function Block({ title, center, ga, gb, games }: { title: string; center: string; ga: string[]; gb: string[]; games: number }) {
  return (
    <div className="border-2 border-black text-[11px]">
      <div className="grid grid-cols-[1fr_16mm_1fr]">
        <div className="grid grid-cols-[8mm_1fr_1fr]">
          <div className="border-r border-black px-0.5 text-center leading-tight">{title}<br />サイド</div>
          <div className="h-9 px-1">A {ga[0]}</div><div className="border-l border-black px-1">B {ga[1]}</div>
        </div>
        <div className="border-x border-black text-center text-[10px] leading-tight">(スコアー)<br /><b className="text-base">{center}</b></div>
        <div className="grid grid-cols-[8mm_1fr_1fr]">
          <div className="border-r border-black px-0.5 text-center leading-tight">{title}<br />サイド</div>
          <div className="px-1">A {gb[0]}</div><div className="border-l border-black px-1">B {gb[1]}</div>
        </div>
      </div>
      <GameRows n={games} />
    </div>
  );
}

const players = (m: Match, side: 'A' | 'B'): string[] => {
  const p = side === 'A' ? m.pair_a : m.pair_b;
  return [p?.players?.[0] ?? '', p?.players?.[1] ?? ''];
};
const centerOf = (m: Match): string => (m.status === 'done' ? resultText(m.finish_reason, m.games_a, m.games_b) : '―');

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
        return <Block key={i} title={`ペア${i + 1}`} ga={players(m, 'A')} gb={players(m, 'B')} center={r ? centerOf(r) : '―'} games={6} />;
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
  const winNo = m.winner_entry_id ? noOf(map, m.winner_entry_id) : '';
  return (
    <div className="sheet-a4 mx-auto w-full max-w-[200mm] p-2" data-testid="match-scoresheet">
      <Head t={t} tie={m} m={m} map={map} withPlayers title="ダブルス・シングルス採点票" />
      <Block title="プレーヤー" ga={players(m, 'A').length ? players(m, 'A') : ['', '']} gb={players(m, 'B')} center={centerOf(m)} games={8} />
      <div className="grid grid-cols-[1.3fr_1fr_0.9fr_0.8fr_0.7fr_1fr_0.7fr_1fr_0.7fr_1fr] border-x-2 border-b-2 border-black text-[11px]">
        <Cell>勝者サイン</Cell><Cell /><Cell>勝者No</Cell><Cell className="font-bold">{winNo}</Cell><Cell>進行</Cell><Cell /><Cell>点検</Cell><Cell /><Cell>記録</Cell><Cell />
      </div>
      <p className="mt-1 text-center text-sm font-bold">(財)日本ソフトテニス連盟</p>
    </div>
  );
}
