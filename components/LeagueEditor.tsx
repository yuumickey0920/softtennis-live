'use client';

import { useEffect, useMemo, useState } from 'react';
import type { Repository } from '@/lib/repository';
import type { Entry, Match, Tournament } from '@/lib/types';
import { buildLeagueBlocks, groupDraws, leagueBlocksOf } from '@/lib/draw';

/** リーグ戦の組合せ編集: 参加者をブロック間で入れ替え・移動して、リーグの対戦表を組み直す */
export function LeagueEditor({ repo, t, matches, entries, cat, run, busy, reload }: {
  repo: Repository; t: Tournament; matches: Match[]; entries: Entry[]; cat: string;
  run(fn: () => Promise<string | void>): Promise<void>; busy: boolean; reload(): Promise<void>;
}) {
  const catMatches = useMemo(() => matches.filter((m) => m.category === cat), [matches, cat]);
  const orig = useMemo(() => leagueBlocksOf(groupDraws(catMatches)), [catMatches]);
  const origSig = JSON.stringify(orig.map((b) => b.ids));
  const [blocks, setBlocks] = useState<string[][]>(orig.map((b) => b.ids));
  const [sel, setSel] = useState<{ b: number; i: number } | null>(null);
  // 試合データの自動更新で編集中の内容が戻らないよう、組合せの中身が変わったときだけ初期化する
  useEffect(() => setBlocks(JSON.parse(origSig) as string[][]), [origSig]);
  if (orig.length === 0) return null;

  const leagueMs = catMatches.filter((m) => m.kind === 'league');
  const started = leagueMs.some((m) => m.status !== 'wait' && m.status !== 'calling');
  const dirty = JSON.stringify(blocks) !== JSON.stringify(orig.map((b) => b.ids));
  const name = (id: string) => entries.find((e) => e.id === id)?.name ?? '?';
  const label = (b: number) => orig[b]?.draw ?? `ブロック${b + 1}`;
  const bad = blocks.findIndex((b) => b.length < 2);

  const tap = (b: number, i: number) => {
    if (!sel) return setSel({ b, i });
    if (sel.b === b && sel.i === i) return setSel(null);
    const next = blocks.map((x) => x.slice());
    [next[sel.b][sel.i], next[b][i]] = [next[b][i], next[sel.b][sel.i]];
    setBlocks(next);
    setSel(null);
  };
  const move = (b: number, i: number, to: number) => {
    if (to === b) return;
    const next = blocks.map((x) => x.slice());
    const [id] = next[b].splice(i, 1);
    next[to].push(id);
    setBlocks(next);
    setSel(null);
  };

  const apply = () =>
    run(async () => {
      if (bad >= 0) throw new Error('どのブロックも2組以上にしてください');
      const aff = Object.fromEntries(entries.map((e) => [e.id, e.affiliation]));
      const prefix = orig[0].draw.replace(/[A-Z]$/, '');
      const ms = buildLeagueBlocks(t.id, blocks, { category: cat, drawPrefix: prefix, gameFormat: t.game_format, aff, avoidSameTeam: !!t.settings.avoid_same_team });
      // 日程(日目)は同じドロー名のものを引き継ぐ
      const dayOf = new Map(leagueMs.map((m) => [m.draw, m.day_no]));
      const withDay = ms.map((m) => ({ ...m, day_no: dayOf.get(m.draw) ?? 1 }));
      await repo.deleteMatches(leagueMs.map((m) => m.id));
      await repo.addMatches(t.id, withDay);
      await reload();
      return `リーグの組合せを変更しました(${withDay.length}試合を組み直しました)。コート割付は「全試合をコートへ自動割当」で付け直せます。`;
    });

  return (
    <section className="card space-y-3" aria-label="リーグ組合せの編集" data-testid="league-editor">
      <h3 className="text-base font-bold">リーグの組合せを編集</h3>
      {started ? (
        <p className="notice border-amber-200 bg-amber-50 text-amber-800">リーグの試合が始まっているため、組合せの編集はできません(結果の取り消しが必要です)。</p>
      ) : (
        <>
          <p className="text-xs text-slate-600">参加者をタップ → 入れ替えたい相手をタップで、ブロック間を入れ替えられます。「移動」で別ブロックへ動かすこともできます。最後に「組合せを反映」を押すと対戦表を組み直します。</p>
          <div className="grid gap-3 sm:grid-cols-2">
            {blocks.map((ids, b) => (
              <div key={b} className="space-y-1 rounded-xl bg-slate-50 p-2">
                <p className="text-sm font-bold">{label(b)}({ids.length}組)</p>
                {ids.map((id, i) => (
                  <div key={id} className="flex items-center gap-1">
                    <button type="button" data-testid="league-chip" aria-pressed={sel?.b === b && sel.i === i} onClick={() => tap(b, i)}
                      className={`min-h-[38px] flex-1 truncate rounded-lg border px-2 text-left text-xs ${sel?.b === b && sel.i === i ? 'border-accent bg-red-50 font-extrabold text-red-700' : 'border-slate-200 bg-white'}`}>{name(id)}</button>
                    <select className="input w-auto !min-h-[34px] !py-0.5 text-xs" aria-label={`${name(id)}の移動先`} value={b} onChange={(e) => move(b, i, Number(e.target.value))}>
                      {blocks.map((_, k) => <option key={k} value={k}>{label(k)}へ移動</option>)}
                    </select>
                  </div>
                ))}
              </div>
            ))}
          </div>
          {bad >= 0 && <p role="alert" className="notice border-red-200 bg-red-50 text-red-800">{label(bad)} が2組未満です。</p>}
          <div className="flex flex-wrap gap-2">
            <button className="btn btn-primary" disabled={busy || !dirty || bad >= 0} onClick={() => void apply()}>組合せを反映</button>
            <button className="btn" disabled={!dirty} onClick={() => setBlocks(orig.map((b) => b.ids))}>変更を取り消す</button>
          </div>
        </>
      )}
    </section>
  );
}
