'use client';

import { useState } from 'react';
import type { Repository } from '@/lib/repository';
import type { FinalsLink, GameFormat, Match, Tournament } from '@/lib/types';
import { drawFormatKey, formatFor, leagueBlocksOf, groupDraws } from '@/lib/draw';
import { GAME_FORMATS } from './DrawFormats';
import { finalsSlots, resolveFinals, slotLabel } from '@/lib/finals';
import { applyFinalsPositions, createFinalsMatches, finalsStarted } from '@/lib/finalsOps';

export const FINALS_DRAW = '決勝トーナメント';

/** 予選リーグ → 決勝トーナメントの連動(作成・状況・手動反映) */
export function FinalsPanel({ repo, t, matches, cat, run, busy, onChanged, reload }: {
  repo: Repository; t: Tournament; matches: Match[]; cat: string;
  run(fn: () => Promise<string | void>): Promise<void>; busy: boolean; onChanged(t: Tournament): void; reload(): Promise<void>;
}) {
  const leagues = leagueBlocksOf(groupDraws(matches.filter((m) => m.category === cat)));
  const link = (t.settings.finals ?? []).find((l) => l.category === cat);
  const [per, setPer] = useState(link?.per_block ?? 2);
  const [ff, setFf] = useState<GameFormat | 0>(0);
  if (leagues.length === 0) return null;
  /** 決勝トーナメントのゲーム数(未選択なら設定済み、なければリーグと同じ) */
  const finalsFmt: GameFormat = ff || formatFor(t, cat, leagues.length ? (t.settings.draw_formats?.[drawFormatKey(cat, FINALS_DRAW)] ? FINALS_DRAW : leagues[0].draw) : FINALS_DRAW);
  const maxPer = Math.min(...leagues.map((l) => l.ids.length));
  const hasDraw = matches.some((m) => m.category === cat && m.draw === FINALS_DRAW);

  const save = async (next: FinalsLink | null) => {
    const others = (t.settings.finals ?? []).filter((l) => l.category !== cat);
    onChanged(await repo.updateSettings(t.id, { ...t.settings, draw_formats: { ...(t.settings.draw_formats ?? {}), [drawFormatKey(cat, FINALS_DRAW)]: finalsFmt }, finals: next ? [...others, next] : others }));
  };
  const create = () =>
    run(async () => {
      if (hasDraw && !window.confirm('決勝トーナメントを作り直します。入力済みの結果は消えます。よろしいですか?')) return;
      const old = matches.filter((m) => m.category === cat && m.draw === FINALS_DRAW).map((m) => m.id);
      if (old.length) await repo.deleteMatches(old);
      const nl: FinalsLink = { category: cat, draw: FINALS_DRAW, per_block: per, blocks: leagues.map((l) => l.draw), slots: finalsSlots(leagues.length, per) };
      await createFinalsMatches(repo, { ...t, settings: { ...t.settings, draw_formats: { ...(t.settings.draw_formats ?? {}), [drawFormatKey(cat, FINALS_DRAW)]: finalsFmt } } }, nl);
      await save(nl);
      await reload();
      return `決勝トーナメントを作成しました。各リーグが全て終わると、順位に応じて自動で枠が埋まります。`;
    });
  const remove = () =>
    run(async () => {
      if (!window.confirm('決勝トーナメントを削除します。よろしいですか?')) return;
      await repo.deleteMatches(matches.filter((m) => m.category === cat && m.draw === FINALS_DRAW).map((m) => m.id));
      await save(null);
      await reload();
      return '決勝トーナメントを削除しました。';
    });
  const applyNow = () =>
    run(async () => {
      if (!link) return;
      const st = resolveFinals(link, matches);
      if (!st.complete) throw new Error('まだ終わっていないリーグの試合があります');
      if (finalsStarted(matches, link)) throw new Error('決勝トーナメントが始まっているため反映できません');
      await applyFinalsPositions(repo, t, matches, link, st.positions);
      await save({ ...link, applied: st.signature });
      await reload();
      return 'リーグの順位を決勝トーナメントへ反映しました。';
    });

  const st = link ? resolveFinals(link, matches) : null;
  return (
    <section className="card space-y-2" aria-label="決勝トーナメント連動" data-testid="finals-panel">
      <h3 className="text-base font-bold">予選リーグ → 決勝トーナメント</h3>
      {!link ? (
        <div className="flex flex-wrap items-end gap-3">
          <label className="text-sm">各ブロック上位
            <select className="input w-auto" value={per} onChange={(e) => setPer(Number(e.target.value))} aria-label="進出人数">
              {Array.from({ length: maxPer }, (_, i) => i + 1).filter((n) => n * leagues.length >= 2).map((n) => <option key={n} value={n}>{n}組</option>)}
            </select>
          </label>
          <label className="text-sm">決勝のゲーム数
            <select className="input w-auto" value={finalsFmt} onChange={(e) => setFf(Number(e.target.value) as GameFormat)} aria-label="決勝トーナメントのゲーム数">
              {GAME_FORMATS.map((g) => <option key={g} value={g}>{g}ゲームマッチ</option>)}
            </select>
          </label>
          <button className="btn btn-primary" disabled={busy} onClick={() => void create()}>決勝トーナメントを作成</button>
          <p className="basis-full text-xs text-slate-600">リーグの順位(勝数→ゲーム差→取得ゲーム)に応じて、全リーグが終わると自動で枠に入ります。同じブロック同士が1回戦で当たらないよう配置します。</p>
        </div>
      ) : (
        <>
          <p className="text-sm">各ブロック上位{link.per_block}組が進出 ・ {st?.complete ? '全リーグ終了(反映済み/反映可能)' : 'リーグ進行中(終了すると自動で反映されます)'}</p>
          <ol className="grid gap-1 text-xs sm:grid-cols-2" aria-label="決勝トーナメントの枠">
            {link.slots.reduce<[typeof link.slots[number], typeof link.slots[number]][]>((a, _, i) => (i % 2 ? a : [...a, [link.slots[i], link.slots[i + 1]]]), []).map(([x, y], i) => (
              <li key={i} className="rounded-lg bg-slate-50 px-2 py-1">{i + 1}. {slotLabel(x, link.blocks.length)} vs {slotLabel(y, link.blocks.length)}</li>
            ))}
          </ol>
          <div className="flex flex-wrap gap-2">
            <button className="btn btn-sm" disabled={busy || !st?.complete || finalsStarted(matches, link)} onClick={() => void applyNow()}>今すぐ順位を反映</button>
            <button className="btn btn-sm" disabled={busy} onClick={() => void create()}>作り直す</button>
            <button className="btn btn-sm btn-danger" disabled={busy} onClick={() => void remove()}>削除</button>
          </div>
        </>
      )}
    </section>
  );
}
