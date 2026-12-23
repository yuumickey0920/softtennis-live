'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import type { Repository } from '@/lib/repository';
import type { Entry, GameFormat, Match, Tournament } from '@/lib/types';
import { applySeedSet, BYE, buildConsolation, drawFormatKey, formatFor, buildFromPositions, buildLeague, buildMultiSheet, buildPractice, diffMatches, duplicatesIn, positionsOf, swapPositions, type DrawGroup, type Slot } from '@/lib/draw';
import { autoAssignCourts } from '@/lib/bracket';
import { MatchModal } from './MatchModal';
import { TieModal } from './TieModal';
import { teamNos } from './TieCards';
import { FORMAT_PRESETS, formatOf, isTie, rubberLabels, validFormat } from '@/lib/team';
import { DrawView } from './DrawView';
import { DaysPanel } from './DaysPanel';
import { DrawFormats, GAME_FORMATS } from './DrawFormats';
import { FinalsPanel } from './FinalsPanel';
import { LeagueEditor } from './LeagueEditor';
import { applyFinalsPositions, finalsGroup, finalsStarted } from '@/lib/finalsOps';
import { resolveFinals } from '@/lib/finals';
import type { Board } from './useBoard';

type Method = 'tournament' | 'league';

/** 運営: ドロー生成(複数枚・リーグ)・枠編集(入替・BYE・未定)・シード指定・コンソレーション */
export function DrawTab({ repo, t, board, onOpenMatch, onAnalytics, onChanged }: { repo: Repository; t: Tournament; board: Board; onOpenMatch(id: string): void; onAnalytics(id: string): void; onChanged(t: Tournament): void }) {
  const [modalId, setModalId] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [cat, setCat] = useState('');
  const [method, setMethod] = useState<Method>('tournament');
  const [sheets, setSheets] = useState(1);
  const [blocks, setBlocks] = useState(1);
  const [fmt, setFmt] = useState<GameFormat>(t.game_format);
  const team = t.kind === 'team';

  const cats = useMemo(() => [...new Set(board.entries.filter((e) => !e.withdrawn).map((e) => e.category))].sort(), [board.entries]);
  useEffect(() => {
    if (!cats.includes(cat)) setCat(cats[0] ?? '');
  }, [cats, cat]);
  const catEntries = useMemo(() => board.entries.filter((e) => !e.withdrawn && e.category === cat), [board.entries, cat]);
  const modal = modalId ? board.matches.find((m) => m.id === modalId) : undefined;

  const run = async (fn: () => Promise<string | void>) => {
    setBusy(true);
    setMsg(null);
    try {
      const r = await fn();
      if (r) setMsg({ ok: true, text: r });
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(false);
    }
  };

  /** この種別の決勝トーナメント連動設定を外す(ドローを作り直したとき) */
  const dropFinals = async () => {
    const cur = t.settings.finals ?? [];
    if (cur.some((l) => l.category === cat)) onChanged(await repo.updateSettings(t.id, { ...t.settings, finals: cur.filter((l) => l.category !== cat) }));
  };

  // 予選リーグが全て終わったら、順位に応じて決勝トーナメントの枠を自動で埋める
  const applying = useRef(false);
  useEffect(() => {
    if (applying.current) return;
    const link = (t.settings.finals ?? []).find((l) => {
      if (finalsGroup(board.matches, l).length === 0) return false;
      const st = resolveFinals(l, board.matches);
      return st.complete && st.signature !== l.applied && !finalsStarted(board.matches, l);
    });
    if (!link) return;
    applying.current = true;
    void (async () => {
      try {
        const st = resolveFinals(link, board.matches);
        await applyFinalsPositions(repo, t, board.matches, link, st.positions);
        const upd = await repo.updateSettings(t.id, { ...t.settings, finals: (t.settings.finals ?? []).map((l) => (l.category === link.category ? { ...l, applied: st.signature } : l)) });
        onChanged(upd);
        await board.reload();
        setMsg({ ok: true, text: `「${link.category || '種別なし'}」: リーグの順位を決勝トーナメントへ自動反映しました。` });
      } catch (e) {
        setMsg({ ok: false, text: e instanceof Error ? e.message : String(e) });
      } finally {
        applying.current = false;
      }
    })();
  }, [board.matches, t.settings.finals]); // eslint-disable-line react-hooks/exhaustive-deps

  const create = () => {
    const old = board.matches.filter((m) => m.category === cat);
    const started = old.some((m) => m.status !== 'wait' && m.status !== 'calling' && !m.bye);
    if (old.length > 0 && !window.confirm(started ? `「${cat || '種別なし'}」のドローを作り直します。入力済みの結果・得点はすべて消えます。よろしいですか?` : `「${cat || '種別なし'}」のドローを作り直します(コート割付も初期化されます)。よろしいですか?`)) return;
    void run(async () => {
      const ids = catEntries.map((e) => e.id);
      const base = { category: cat, gameFormat: fmt };
      const aff = Object.fromEntries(catEntries.map((e) => [e.id, e.affiliation]));
      const ms = method === 'league' ? buildLeague(t.id, ids, { ...base, blocks, aff, avoidSameTeam: !!t.settings.avoid_same_team }) : buildMultiSheet(t.id, ids, { ...base, sheets });
      if (old.length) await repo.deleteMatches(old.map((m) => m.id));
      await repo.addMatches(t.id, ms);
      await dropFinals();
      // 作成したドローのゲーム数を記録(あとから枠を編集して試合が増えても同じゲーム数になる)
      const df = { ...(t.settings.draw_formats ?? {}) };
      new Set(ms.map((m) => m.draw)).forEach((d) => (df[drawFormatKey(cat, d)] = fmt));
      onChanged(await repo.updateSettings(t.id, { ...t.settings, draw_formats: df }));
      await board.reload();
      return `「${cat || '種別なし'}」のドローを作成しました(${ms.length}試合)。`;
    });
  };

  const [rounds, setRounds] = useState(3);
  const practice = () => {
    const old = board.matches.filter((m) => m.category === cat);
    if (old.length > 0 && !window.confirm(`「${cat || '種別なし'}」の既存の試合を消して、練習試合を組み直します。よろしいですか?`)) return;
    void run(async () => {
      const aff = Object.fromEntries(catEntries.map((e) => [e.id, e.affiliation]));
      const ms = buildPractice(t.id, catEntries.map((e) => e.id), { category: cat, rounds, gameFormat: fmt, aff, avoidSameTeam: !!t.settings.avoid_same_team });
      if (!ms.length) throw new Error('組める対戦がありません(同チーム回避の設定をご確認ください)');
      if (old.length) await repo.deleteMatches(old.map((m) => m.id));
      await repo.addMatches(t.id, ms);
      await dropFinals();
      await board.reload();
      return `練習試合を${ms.length}試合組みました。「進行表」タブでコートに割り当てられます。`;
    });
  };

  const autoCourt = () =>
    run(async () => {
      if (!window.confirm('試合をコートへ自動割当します(現在の割付は上書きされます)。よろしいですか?')) return;
      const plan = autoAssignCourts(board.matches.filter((m) => !m.bye && !m.parent_id), t.venues);
      for (const [id, patch] of Object.entries(plan)) await board.patchMatch(id, patch);
      return 'コートへ自動割当しました。「進行表」タブで確認・調整できます。';
    });

  return (
    <div className="space-y-4">
      <section className="card space-y-3">
        <h2 className="text-base font-bold">ドローを作成</h2>
        {cats.length === 0 ? (
          <p className="text-sm text-slate-500">先に「エントリー」タブでエントリーを登録してください。</p>
        ) : (
          <>
            <div className="flex flex-wrap items-end gap-3">
              <div>
                <label className="label" htmlFor="dcat">種別</label>
                <select id="dcat" className="input w-auto" value={cat} onChange={(e) => setCat(e.target.value)}>
                  {cats.map((c) => <option key={c} value={c}>{c || '種別なし'}({board.entries.filter((e) => !e.withdrawn && e.category === c).length}組)</option>)}
                </select>
              </div>
              <div>
                <label className="label" htmlFor="dmethod">形式</label>
                <select id="dmethod" className="input w-auto" value={method} onChange={(e) => setMethod(e.target.value as Method)}>
                  <option value="tournament">トーナメント</option>
                  <option value="league">リーグ戦(総当たり)</option>
                </select>
              </div>
              {method === 'tournament' ? (
                <div>
                  <label className="label" htmlFor="dsheets">トーナメント枚数</label>
                  <select id="dsheets" className="input w-auto" value={sheets} onChange={(e) => setSheets(Number(e.target.value))}>
                    <option value={1}>1枚</option>
                    <option value={2}>2枚(+決勝トーナメント)</option>
                    <option value={4}>4枚(+決勝トーナメント)</option>
                  </select>
                </div>
              ) : (
                <div>
                  <label className="label" htmlFor="dblocks">ブロック数</label>
                  <select id="dblocks" className="input w-auto" value={blocks} onChange={(e) => setBlocks(Number(e.target.value))}>
                    {[1, 2, 3, 4].map((n) => <option key={n} value={n}>{n}ブロック</option>)}
                  </select>
                </div>
              )}
              <div>
                <label className="label" htmlFor="dfmt">ゲーム数(このドロー)</label>
                <select id="dfmt" className="input w-auto" value={fmt} onChange={(e) => setFmt(Number(e.target.value) as GameFormat)}>
                  {GAME_FORMATS.map((g) => <option key={g} value={g}>{g}ゲームマッチ</option>)}
                </select>
              </div>
              <button className="btn btn-primary" onClick={create} disabled={busy || catEntries.length < 2}>{board.matches.some((m) => m.category === cat) ? 'ドローを作り直す' : 'ドローを作成'}</button>
            </div>
            <p className="text-xs text-slate-600">エントリー番号(No)順がシード順です。枠が埋まらない場合は BYE(不戦勝)として自動で勝ち上がります。{team && ' 団体戦では各対戦のオーダーを「試合・コート」から提出します。'}</p>
            {team && <TeamFormatSelect t={t} onSave={(f) => void run(async () => { onChanged(await repo.updateSettings(t.id, { ...t.settings, team_format: f, team_rubbers: f.length })); })} />}
          </>
        )}
        {t.settings.practice_mode && cats.length > 0 && (
          <div className="flex flex-wrap items-end gap-3 rounded-xl bg-brand-light p-3">
            <div>
              <p className="text-sm font-bold text-brand-dark">練習試合の組合せ(順番に対戦)</p>
              <p className="text-xs text-slate-600">上で選んだ種別のエントリーを、未対戦の相手を優先して組みます。{t.settings.avoid_same_team ? '同チーム同士は組みません。' : '同チーム回避は「概要・設定」でON/OFFできます。'}</p>
            </div>
            <label className="text-sm">試合数(回戦)
              <select className="input w-auto" value={rounds} onChange={(e) => setRounds(Number(e.target.value))}>{[1, 2, 3, 4, 5, 6].map((n) => <option key={n} value={n}>{n}</option>)}</select>
            </label>
            <button className="btn btn-primary" onClick={practice} disabled={busy || catEntries.length < 2}>練習試合を組む</button>
          </div>
        )}
        {board.matches.length > 0 && <button className="btn btn-sm" onClick={() => void autoCourt()} disabled={busy}>全試合をコートへ自動割当</button>}
      </section>

      {cats.length > 0 && cat && board.matches.some((m) => m.category === cat) && (
        <>
          <DrawFormats repo={repo} t={t} board={board} cat={cat} run={run} busy={busy} onChanged={onChanged} />
          <FinalsPanel repo={repo} t={t} matches={board.matches} cat={cat} run={run} busy={busy} onChanged={onChanged} reload={board.reload} />
          <LeagueEditor repo={repo} t={t} matches={board.matches} entries={board.entries.filter((e) => !e.withdrawn && e.category === cat)} cat={cat} run={run} busy={busy} reload={board.reload} />
          <DaysPanel repo={repo} t={t} board={board} cat={cat} onChanged={onChanged} />
        </>
      )}

      {msg && <p role="status" className={`notice ${msg.ok ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-red-200 bg-red-50 text-red-800'}`}>{msg.text}</p>}

      <DrawView
        team={team}
        matches={board.matches}
        map={board.entryMap}
        fav={null}
        onOpen={(m) => setModalId(m.id)}
        adminSlot={(g) => (g ? <DrawEditor key={g.key} repo={repo} t={t} board={board} group={g} entries={board.entries.filter((e) => !e.withdrawn && e.category === g.category)} run={run} busy={busy} /> : null)}
      />

      {modal && isTie(modal, t.kind) && (
        <TieModal tie={modal} all={board.matches} map={board.entryMap} nos={teamNos(board.entryMap)} labels={rubberLabels(formatOf(t.settings))} fav={null} onClose={() => setModalId(null)} onDetail={(m) => onAnalytics(m.id)}>
          <button className="btn" onClick={() => onOpenMatch(modal.id)}>操作画面を開く</button>
        </TieModal>
      )}
      {modal && !isTie(modal, t.kind) && (
        <MatchModal t={t} m={modal} map={board.entryMap} fav={null} onClose={() => setModalId(null)} onAnalytics={(m) => onAnalytics(m.id)}>
          <button className="btn" onClick={() => onOpenMatch(modal.id)}>操作画面を開く</button>
        </MatchModal>
      )}
    </div>
  );
}

function DrawEditor({ repo, t, board, group, entries, run, busy }: { repo: Repository; t: Tournament; board: Board; group: DrawGroup; entries: Entry[]; run(fn: () => Promise<string | void>): Promise<void>; busy: boolean }) {
  const isMain = group.kind === 'main';
  const original = useMemo(() => (isMain ? positionsOf(group.matches) : []), [group.matches, isMain]);
  const [pos, setPos] = useState<Slot[]>(original);
  const [a, setA] = useState(-1);
  const [b, setB] = useState(-1);
  const [seed, setSeed] = useState({ group: 0, seed: '', r1a: '', r1b: '', mirror: false });
  const origSig = JSON.stringify(original);
  // 試合データの自動更新で編集中の内容が戻らないよう、枠の中身が変わったときだけ初期化する
  useEffect(() => setPos(JSON.parse(origSig) as Slot[]), [origSig]);

  const hasFeeder = group.matches.some((m) => board.matches.some((x) => x.next_id === m.id || x.loser_next_id === m.id));
  const started = group.matches.some((m) => m.status !== 'wait' && m.status !== 'calling' && !m.bye);
  const dirty = JSON.stringify(pos) !== JSON.stringify(original);
  const dups = duplicatesIn(pos);
  const groupsOf4 = Math.floor(pos.length / 4);
  const nameOf = (id: string) => entries.find((e) => e.id === id)?.name ?? '?';
  const consolation = board.matches.some((m) => m.category === group.category && m.kind === 'consolation');
  const locked = started || (consolation && group.draw !== 'コンソレーション');

  if (!isMain)
    return null;

  const apply = () =>
    run(async () => {
      if (dups.length) throw new Error(`同じエントリーが複数の枠にいます: ${dups.map(nameOf).join('、')}`);
      const next = buildFromPositions(t.id, pos, { category: group.category, draw: group.draw, gameFormat: formatFor(t, group.category, group.draw) });
      const d = diffMatches(group.matches, next);
      for (const u of d.updates) await repo.updateMatch(u.id, u.patch);
      if (d.adds.length) await repo.addMatches(t.id, d.adds);
      if (d.deletes.length) await repo.deleteMatches(d.deletes);
      await board.reload();
      return '枠の配置を反映しました。BYE は自動で勝ち上がり、次ラウンドの枠にも反映されています。';
    });

  const makeConsolation = () =>
    run(async () => {
      const { created, links } = buildConsolation(t.id, group.matches, { category: group.category, draw: 'コンソレーション', gameFormat: formatFor(t, group.category, 'コンソレーション') });
      await repo.addMatches(t.id, created);
      for (const l of links) await repo.updateMatch(l.id, l.patch);
      await board.reload();
      return 'コンソレーション(敗者戦)を作成しました。1回戦の敗者が自動で進出します。';
    });

  const sel = (i: number) => (
    <select key={i} className="input w-full !min-h-[34px] !py-0.5 text-xs" aria-label={`枠${i + 1}`} value={pos[i] ?? ''} onChange={(e) => setPos(pos.map((x, k) => (k === i ? (e.target.value === '' ? null : e.target.value) : x)))}>
      <option value="">未定</option>
      <option value={BYE}>BYE(不戦勝)</option>
      {entries.map((en) => <option key={en.id} value={en.id}>{en.seed ?? '-'} {en.name}</option>)}
    </select>
  );

  return (
    <section className="card space-y-3" aria-label="ドロー編集">
      <h3 className="text-base font-bold">「{group.draw || 'トーナメント'}」の編集</h3>
      {locked && <p className="notice border-amber-200 bg-amber-50 text-amber-800">{started ? '試合が始まっているため、枠の編集はできません(結果の取り消しが必要です)。' : 'コンソレーションを作成済みのため、枠の編集はできません(ドローを作り直してください)。'}</p>}
      {!locked && (
        <>
          <p className="text-xs text-slate-600">枠番号は 左上→左下→右上→右下 の順(上から下へ連番)です。プルダウンで変更し、最後に「配置を反映」を押します。</p>
          <div className="space-y-1.5 rounded-xl bg-slate-50 p-2">
            <p className="text-xs font-bold text-slate-700">枠をタップして入れ替え(1つ目をタップ → 入れ替えたい2つ目をタップ)</p>
            <div className="grid max-h-60 gap-1 overflow-y-auto sm:grid-cols-2" role="group" aria-label="枠の入れ替え">
              {pos.map((x, i) => (
                <button
                  key={i}
                  type="button"
                  aria-pressed={a === i}
                  data-testid="slot-chip"
                  onClick={() => {
                    if (a < 0) return setA(i);
                    if (a === i) return setA(-1);
                    setPos(swapPositions(pos, a, i));
                    setA(-1);
                  }}
                  className={`flex min-h-[38px] items-center gap-2 rounded-lg border px-2 text-left text-xs ${a === i ? 'border-accent bg-red-50 font-extrabold text-red-700' : x === BYE ? 'border-dashed border-slate-300 bg-white text-slate-400' : 'border-slate-200 bg-white'}`}
                >
                  <span className="w-6 shrink-0 text-right font-bold text-slate-500">{i + 1}</span>
                  <span className="min-w-0 flex-1 truncate">{x === BYE ? 'BYE' : x ? nameOf(x) : '未定'}</span>
                </button>
              ))}
            </div>
          </div>
          <div className="grid max-h-80 gap-1.5 overflow-y-auto sm:grid-cols-2">
            {pos.map((_, i) => (
              <label key={i} className="flex items-center gap-1.5 text-xs">
                <span className="w-7 shrink-0 text-right font-bold text-slate-500">{i + 1}</span>
                {sel(i)}
              </label>
            ))}
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <label className="text-xs">入れ替え 枠
              <select className="input ml-1 inline-block w-auto !min-h-[34px] !py-0.5" value={a} onChange={(e) => setA(Number(e.target.value))} aria-label="入れ替え元"><option value={-1}>-</option>{pos.map((_, i) => <option key={i} value={i}>{i + 1}</option>)}</select>
            </label>
            <label className="text-xs">⇔
              <select className="input ml-1 inline-block w-auto !min-h-[34px] !py-0.5" value={b} onChange={(e) => setB(Number(e.target.value))} aria-label="入れ替え先"><option value={-1}>-</option>{pos.map((_, i) => <option key={i} value={i}>{i + 1}</option>)}</select>
            </label>
            <button className="btn btn-sm" disabled={a < 0 || b < 0 || a === b} onClick={() => { setPos(swapPositions(pos, a, b)); setA(-1); setB(-1); }}>入れ替える</button>
          </div>

          {groupsOf4 > 0 && (
            <fieldset className="space-y-2 rounded-xl border border-slate-200 p-3">
              <legend className="px-1 text-sm font-bold">シード指定(2回戦待機)</legend>
              <p className="text-xs text-slate-600">シードペアと、それに絡む1回戦の2ペアをセットで指定します。4枠のブロックに [シード・BYE・1回戦の2組] を配置します。</p>
              <div className="grid gap-2 sm:grid-cols-4">
                <label className="text-xs">ブロック
                  <select className="input mt-0.5 w-full !min-h-[34px] !py-0.5" value={seed.group} onChange={(e) => setSeed({ ...seed, group: Number(e.target.value) })} aria-label="シードのブロック">
                    {Array.from({ length: groupsOf4 }, (_, i) => <option key={i} value={i}>枠{i * 4 + 1}〜{i * 4 + 4}</option>)}
                  </select>
                </label>
                {([['seed', 'シードペア(エントリー番号)'], ['r1a', '1回戦ペアA'], ['r1b', '1回戦ペアB']] as const).map(([k, l]) => (
                  <label key={k} className="text-xs">{l}
                    <select className="input mt-0.5 w-full !min-h-[34px] !py-0.5" value={seed[k]} onChange={(e) => setSeed({ ...seed, [k]: e.target.value })} aria-label={l}>
                      <option value="">選択</option>
                      {entries.map((en) => <option key={en.id} value={en.id}>{en.seed ?? '-'} {en.name}</option>)}
                    </select>
                  </label>
                ))}
              </div>
              <label className="flex items-center gap-1.5 text-xs"><input type="checkbox" checked={seed.mirror} onChange={(e) => setSeed({ ...seed, mirror: e.target.checked })} />シードを下側に置く(1回戦の2組を上側に)</label>
              <button className="btn btn-sm" onClick={() => {
                try {
                  // 同じエントリーが他の枠にいたら外して未定にする
                  const ids = [seed.seed, seed.r1a, seed.r1b];
                  const cleared = pos.map((x) => (x && ids.includes(x) ? null : x));
                  setPos(applySeedSet(cleared, seed.group, { seed: seed.seed, r1a: seed.r1a, r1b: seed.r1b }, seed.mirror));
                  setSeed({ ...seed, seed: '', r1a: '', r1b: '' });
                } catch (e) {
                  window.alert(e instanceof Error ? e.message : String(e));
                }
              }}>この指定を枠に入れる</button>
            </fieldset>
          )}
          {dups.length > 0 && <p role="alert" className="notice border-red-200 bg-red-50 text-red-800">重複: {dups.map(nameOf).join('、')}</p>}
          <div className="flex flex-wrap gap-2">
            <button className="btn btn-primary" onClick={() => void apply()} disabled={busy || !dirty || dups.length > 0}>配置を反映</button>
            <button className="btn" onClick={() => setPos(original)} disabled={!dirty}>変更を取り消す</button>
          </div>
        </>
      )}
      <div className="border-t border-slate-100 pt-3">
        <button className="btn btn-sm" onClick={() => void makeConsolation()} disabled={busy || consolation || hasFeeder}>コンソレーション(敗者戦)を作成</button>
        {consolation && <span className="ml-2 text-xs text-slate-500">作成済み</span>}
        <p className="mt-1 text-xs text-slate-500">1回戦で負けたペアが進む敗者戦(交流戦)の枠を作ります。</p>
      </div>
    </section>
  );
}

/** 団体戦の試合形式(複単複 など)の選択 */
function TeamFormatSelect({ t, onSave }: { t: Tournament; onSave(f: string): void }) {
  const cur = formatOf(t.settings);
  const preset = FORMAT_PRESETS.some((p) => p.key === cur);
  const [custom, setCustom] = useState(preset ? '' : cur);
  return (
    <div className="flex flex-wrap items-end gap-3 text-sm">
      <label>団体戦の試合形式(D=複 S=単)
        <select className="input w-auto" aria-label="団体戦の試合形式" value={preset ? cur : 'custom'} onChange={(e) => e.target.value !== 'custom' && onSave(e.target.value)}>
          {FORMAT_PRESETS.map((p) => <option key={p.key} value={p.key}>{p.label}:{rubberLabels(p.key).join(' ')}</option>)}
          <option value="custom">自由入力</option>
        </select>
      </label>
      <label>自由入力(例 DSDSD)
        <input className="input w-32" value={custom} onChange={(e) => setCustom(e.target.value.toUpperCase().replace(/[^DS]/g, '').slice(0, 9))} aria-label="試合形式の自由入力" />
      </label>
      <button className="btn btn-sm" disabled={!validFormat(custom) || custom === cur} onClick={() => onSave(custom)}>この形式にする</button>
      <span className="text-xs text-slate-600">現在: {rubberLabels(cur).join(' / ')}</span>
    </div>
  );
}
