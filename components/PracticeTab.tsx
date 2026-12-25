'use client';

import { useMemo, useState } from 'react';
import type { Repository } from '@/lib/repository';
import type { Entry, Match, PracticeCfg, PracticeMember, PracticeRules, Tournament } from '@/lib/types';
import { courtCols } from '@/lib/oop';
import { affOfSide, lineOf, matchResultText, nameOfSide } from '@/lib/matchOps';
import { downloadCsv } from '@/lib/csv';
import {
  canChangeRules, courtBoard, DEFAULT_RULES, memberId, moveInQueue, normRules, pairLoads, pairsWithAbsent, practiceCsv, rulesFor, rulesOfMatch, rulesPatch, rulesText,
  shufflePairs, suggestNext, summarize, summaryText, swapPairPatch, isTimeUp,
} from '@/lib/practice';
import { AffBadge } from './AffBadge';
import type { Board } from './useBoard';

type Sub = 'courts' | 'members' | 'rules' | 'summary';

/** 練習試合専用の運営画面: コート進行・メンバー/ペア・ルール・集計共有(公式大会では表示されない) */
export function PracticeTab({ repo, t, board, onChanged, onOpenMatch }: { repo: Repository; t: Tournament; board: Board; onChanged(t: Tournament): void; onOpenMatch(id: string): void }) {
  const [sub, setSub] = useState<Sub>('courts');
  const [msg, setMsg] = useState('');
  const cfg: PracticeCfg = t.settings.practice ?? {};
  const save = async (patch: Partial<PracticeCfg>) => {
    try {
      onChanged(await repo.updateSettings(t.id, { ...t.settings, practice: { ...cfg, ...patch } }));
    } catch (e) {
      setMsg(e instanceof Error ? e.message : String(e));
    }
  };
  return (
    <div className="space-y-4" data-testid="practice-tab">
      <div className="flex flex-wrap gap-1.5">
        {([['courts', 'コート進行'], ['members', 'メンバー・ペア'], ['rules', 'ルール'], ['summary', '集計・共有']] as const).map(([k, l]) => (
          <button key={k} data-testid={`pt-${k}`} onClick={() => setSub(k)} aria-pressed={sub === k} className={`min-h-[40px] rounded-full border px-4 text-sm font-bold ${sub === k ? 'border-brand bg-brand text-white' : 'border-slate-300 bg-white text-slate-700'}`}>{l}</button>
        ))}
      </div>
      {msg && <p role="alert" className="notice border-red-200 bg-red-50 text-red-800">{msg}</p>}
      {sub === 'courts' && <CourtsSection t={t} board={board} cfg={cfg} onOpenMatch={onOpenMatch} />}
      {sub === 'members' && <MembersSection repo={repo} t={t} board={board} cfg={cfg} save={save} setMsg={setMsg} />}
      {sub === 'rules' && <RulesSection board={board} t={t} cfg={cfg} save={save} />}
      {sub === 'summary' && <SummarySection t={t} board={board} cfg={cfg} />}
    </div>
  );
}

// ───────── コート進行 ─────────
function PairLine({ m, side, board, home }: { m: Match; side: 'A' | 'B'; board: Board; home?: string }) {
  return (
    <span className="inline-flex min-w-0 max-w-full flex-wrap items-center gap-1">
      <b className="truncate">{nameOfSide(m, side, board.entryMap)}</b>
      <AffBadge aff={affOfSide(m, side, board.entryMap)} home={home} />
    </span>
  );
}

function CourtsSection({ t, board, cfg, onOpenMatch }: { t: Tournament; board: Board; cfg: PracticeCfg; onOpenMatch(id: string): void }) {
  const cols = courtCols(t);
  const cs = courtBoard(board.matches, cols);
  const now = new Date();
  const loads = pairLoads(board.matches, board.entries, now);
  const sugg = suggestNext(board.matches, board.entries, now, 5);
  const [pick, setPick] = useState<Record<string, string>>({});
  const idle = cs.find((c) => c.key !== 'none' && c.live.length === 0) ?? cs[0];
  const entryOpts = board.entries.filter((e) => !e.withdrawn);

  const place = (m: Match, key: string) => {
    const c = cs.find((x) => x.key === key);
    if (!c || c.key === 'none') return;
    const order = Math.max(0, ...[...c.live, ...c.queue].map((x) => x.order_no ?? 0)) + 1;
    void board.patchMatch(m.id, { venue_id: c.venue_id, court_no: c.court_no, order_no: order });
  };
  const move = (c: (typeof cs)[number], id: string, d: -1 | 1) => moveInQueue(c.queue, id, d).forEach((u) => void board.patchMatch(u.id, u.patch));

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2" data-testid="court-board">
        {cs.map((c) => (
          <section key={c.key} className="card space-y-2" data-testid={`court-${c.key}`}>
            <h3 className="text-sm font-extrabold">{c.label}</h3>
            {c.live.map((m) => {
              const l = lineOf(m, board.entryMap);
              return (
                <article key={m.id} className="rounded-xl border-2 border-emerald-400 bg-emerald-50 p-2 text-sm">
                  <div className="flex items-center gap-2 text-xs font-bold text-emerald-800">
                    <span>{m.status === 'calling' ? '呼び出し中' : m.status === 'review' ? '結果確認' : `第${l.gameNo}ゲーム${l.isFinal ? '(F)' : ''}`}</span>
                    <span className="tabular-nums" data-testid="court-score">{l.gamesA}-{l.gamesB}{m.status === 'live' ? `(${l.labelA}-${l.labelB})` : ''}</span>
                    <span className="text-slate-500">{rulesText(rulesOfMatch(m))}</span>
                    <button className="btn btn-sm ml-auto" onClick={() => onOpenMatch(m.id)}>開く</button>
                  </div>
                  <div className="mt-1 space-y-0.5"><PairLine m={m} side="A" board={board} home={cfg.home} /><br /><PairLine m={m} side="B" board={board} home={cfg.home} /></div>
                </article>
              );
            })}
            {c.live.length === 0 && <p className="text-xs text-slate-400">進行中の試合はありません</p>}
            <p className="text-xs font-bold text-slate-500">次に入る対戦カード</p>
            {c.queue.length === 0 && <p className="text-xs text-slate-400">待機カードなし</p>}
            {c.queue.slice(0, 4).map((m, i) => {
              const a = m.entry_a ? loads[m.entry_a] : null;
              const b = m.entry_b ? loads[m.entry_b] : null;
              const conflict = a?.playing || b?.playing;
              return (
                <article key={m.id} className="rounded-xl border border-slate-200 bg-white p-2 text-sm" data-testid={`queue-${m.id}`}>
                  <div className="flex items-center gap-1 text-xs text-slate-500">
                    <span className="font-bold">{i === 0 ? '次' : `${i + 1}番目`}</span>
                    {conflict && <span className="badge badge-draft">出場中のペアを含む</span>}
                    <span className="ml-auto flex gap-1">
                      <button className="btn btn-sm" aria-label="順番を前へ" data-testid={`up-${m.id}`} disabled={i === 0} onClick={() => move(c, m.id, -1)}>↑</button>
                      <button className="btn btn-sm" aria-label="順番を後ろへ" data-testid={`down-${m.id}`} disabled={i === c.queue.length - 1} onClick={() => move(c, m.id, 1)}>↓</button>
                      <button className="btn btn-sm" onClick={() => onOpenMatch(m.id)}>開く</button>
                    </span>
                  </div>
                  <div className="space-y-0.5"><PairLine m={m} side="A" board={board} home={cfg.home} /><br /><PairLine m={m} side="B" board={board} home={cfg.home} /></div>
                  <div className="mt-1 flex flex-wrap gap-1">
                    {(['A', 'B'] as const).map((s) => (
                      <select key={s} className="input !min-h-[34px] !w-auto max-w-[48%] text-xs" aria-label={`${s}側のペアを差し替え`} data-testid={`swap-${s}-${m.id}`} value="" onChange={(e) => e.target.value && void board.patchMatch(m.id, swapPairPatch(s, e.target.value))}>
                        <option value="">{s}側を差し替え…</option>
                        {entryOpts.filter((e) => e.id !== (s === 'A' ? m.entry_a : m.entry_b)).map((e) => <option key={e.id} value={e.id}>{e.name}{e.affiliation ? `(${e.affiliation})` : ''}</option>)}
                      </select>
                    ))}
                  </div>
                </article>
              );
            })}
          </section>
        ))}
      </div>

      <section className="card space-y-2">
        <h3 className="text-sm font-extrabold">次に入れる候補(休憩が長く・出場が少ないペアの対戦を優先)</h3>
        {sugg.length === 0 && <p className="text-xs text-slate-500">待機中の対戦カードがありません。</p>}
        {sugg.map((s) => (
          <div key={s.match.id} className="flex flex-wrap items-center gap-2 rounded-lg bg-slate-50 p-2 text-sm" data-testid="suggestion">
            <span className="min-w-0 flex-1"><PairLine m={s.match} side="A" board={board} home={cfg.home} /> <span className="text-slate-400">vs</span> <PairLine m={s.match} side="B" board={board} home={cfg.home} />
              {s.warn.map((w) => <span key={w} className="ml-1 badge badge-draft">{w}</span>)}</span>
            <select className="input !min-h-[36px] !w-auto text-xs" aria-label="入れるコート" value={pick[s.match.id] ?? idle?.key ?? ''} onChange={(e) => setPick((p) => ({ ...p, [s.match.id]: e.target.value }))}>
              {cs.filter((c) => c.key !== 'none').map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
            </select>
            <button className="btn btn-primary btn-sm" data-testid={`place-${s.match.id}`} onClick={() => place(s.match, pick[s.match.id] ?? idle?.key ?? '')}>このコートに入れる</button>
          </div>
        ))}
      </section>

      <section className="card space-y-1">
        <h3 className="text-sm font-extrabold">ペアの状況</h3>
        <div className="flex flex-wrap gap-1.5 text-xs">
          {board.entries.filter((e) => !e.withdrawn).map((e) => {
            const l = loads[e.id];
            return (
              <span key={e.id} className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 ${l?.playing ? 'border-emerald-400 bg-emerald-50' : 'border-slate-200 bg-white'}`}>
                <b>{e.name}</b><AffBadge aff={e.affiliation} home={cfg.home} />
                <span className="text-slate-500">{l?.playing ? '試合中' : `待機 ${l?.played ?? 0}試合済${l && l.restMin < 9999 ? `・休憩${l.restMin}分` : ''}`}</span>
              </span>
            );
          })}
        </div>
      </section>
    </div>
  );
}

// ───────── メンバー・ペア ─────────
function MembersSection({ repo, t, board, cfg, save, setMsg }: { repo: Repository; t: Tournament; board: Board; cfg: PracticeCfg; save(p: Partial<PracticeCfg>): Promise<void>; setMsg(s: string): void }) {
  const members = cfg.members ?? [];
  const home = cfg.home ?? '';
  const [name, setName] = useState('');
  const [school, setSchool] = useState('');
  const [homeIn, setHomeIn] = useState(home);
  const [cat, setCat] = useState(board.entries[0]?.category ?? '');
  const [p1, setP1] = useState('');
  const [p2, setP2] = useState('');
  const [shSchool, setShSchool] = useState('');
  const [preview, setPreview] = useState<ReturnType<typeof shufflePairs> | null>(null);
  const [edit, setEdit] = useState<string | null>(null);
  const [e1, setE1] = useState('');
  const [e2, setE2] = useState('');
  const schools = useMemo(() => [...new Set([home, ...members.map((m) => m.school), ...board.entries.map((e) => e.affiliation)].map((s) => s.trim()).filter(Boolean))], [home, members, board.entries]);
  const run = async (fn: () => Promise<void>) => {
    setMsg('');
    try {
      await fn();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : String(e));
    }
  };
  const addMember = () => {
    if (!name.trim()) return;
    void save({ members: [...members, { id: memberId(), name: name.trim(), school: (school || home).trim(), present: true }] });
    setName('');
  };
  const upd = (id: string, patch: Partial<PracticeMember>) => void save({ members: members.map((m) => (m.id === id ? { ...m, ...patch } : m)) });
  const mkPair = (a: PracticeMember, b: PracticeMember) => ({ name: `${a.name}・${b.name}`, affiliation: a.school, players: [a.name, b.name], category: cat.trim() });
  const byId = (id: string) => members.find((m) => m.id === id);
  const absentIds = pairsWithAbsent(board.entries, members);

  return (
    <div className="space-y-4">
      <section className="card space-y-2">
        <h3 className="text-sm font-extrabold">自校名</h3>
        <div className="flex gap-2">
          <input id="home" className="input flex-1" value={homeIn} onChange={(e) => setHomeIn(e.target.value)} placeholder="例: 中央高校" aria-label="自校名" />
          <button className="btn btn-primary" data-testid="save-home" onClick={() => void save({ home: homeIn.trim() })}>保存</button>
        </div>
        <p className="text-xs text-slate-500">所属が自校名と同じなら緑のバッジ、他校は学校ごとに別の色で表示されます。</p>
      </section>

      <section className="card space-y-2">
        <h3 className="text-sm font-extrabold">メンバー({members.filter((m) => m.present).length}/{members.length}名 出席)</h3>
        <div className="flex flex-wrap gap-2">
          <input className="input !w-40" placeholder="選手名" value={name} onChange={(e) => setName(e.target.value)} aria-label="メンバー名" data-testid="member-name" />
          <input className="input !w-40" list="schools" placeholder={`所属(空欄=${home || '自校'})`} value={school} onChange={(e) => setSchool(e.target.value)} aria-label="メンバーの所属" data-testid="member-school" />
          <datalist id="schools">{schools.map((s) => <option key={s} value={s} />)}</datalist>
          <button className="btn btn-primary" onClick={addMember} data-testid="member-add">追加</button>
        </div>
        <ul className="divide-y divide-slate-100 text-sm">
          {members.map((m) => (
            <li key={m.id} className="flex items-center gap-2 py-1.5" data-testid="member-row">
              <label className="flex flex-1 items-center gap-2"><input type="checkbox" className="h-5 w-5" checked={m.present} onChange={(e) => upd(m.id, { present: e.target.checked })} aria-label={`${m.name} 出席`} data-testid={`present-${m.name}`} /><span className={m.present ? '' : 'text-slate-400 line-through'}>{m.name}</span></label>
              <AffBadge aff={m.school} home={home} />
              <button className="btn btn-sm" onClick={() => void save({ members: members.filter((x) => x.id !== m.id) })} aria-label={`${m.name}を削除`}>削除</button>
            </li>
          ))}
          {members.length === 0 && <li className="py-2 text-xs text-slate-500">メンバーを追加すると、当日の欠席・ペアの組み替えがここでできます。</li>}
        </ul>
      </section>

      <section className="card space-y-2">
        <h3 className="text-sm font-extrabold">ペアを作る(固定)</h3>
        <div className="flex flex-wrap items-center gap-2">
          <label className="text-xs">種別 <input className="input !w-32" value={cat} onChange={(e) => setCat(e.target.value)} aria-label="ペアの種別" /></label>
          {[[p1, setP1, 'p1'], [p2, setP2, 'p2']].map(([v, set, k]) => (
            <select key={k as string} className="input !w-auto" value={v as string} onChange={(e) => (set as (s: string) => void)(e.target.value)} aria-label={k === 'p1' ? '選手1' : '選手2'} data-testid={`pair-${k}`}>
              <option value="">選手…</option>
              {members.filter((m) => m.present).map((m) => <option key={m.id} value={m.id}>{m.name}({m.school || '所属なし'})</option>)}
            </select>
          ))}
          <button className="btn btn-primary" data-testid="pair-create" disabled={!p1 || !p2 || p1 === p2} onClick={() => void run(async () => {
            const a = byId(p1)!; const b = byId(p2)!;
            const added = await repo.addEntries(t.id, [mkPair(a, b)]);
            board.setEntries((p) => [...p, ...added]);
            setP1(''); setP2('');
          })}>ペア作成</button>
        </div>
        <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-2">
          <span className="text-xs font-bold">即席シャッフル</span>
          <select className="input !w-auto" value={shSchool} onChange={(e) => { setShSchool(e.target.value); setPreview(null); }} aria-label="シャッフルする所属" data-testid="shuffle-school">
            <option value="">所属を選択…</option>
            {schools.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
          <button className="btn" data-testid="shuffle" disabled={!shSchool} onClick={() => setPreview(shufflePairs(members.filter((m) => m.school.trim() === shSchool)))}>シャッフル</button>
          {preview && (
            <div className="w-full space-y-1 text-sm" data-testid="shuffle-preview">
              {preview.pairs.map(([a, b]) => <p key={a.id + b.id}>{a.name}・{b.name}</p>)}
              {preview.rest && <p className="text-xs text-amber-700">{preview.rest.name} は余り(1人)です</p>}
              <div className="flex gap-2">
                <button className="btn" onClick={() => setPreview(shufflePairs(members.filter((m) => m.school.trim() === shSchool)))}>もう一度</button>
                <button className="btn btn-primary" data-testid="shuffle-confirm" disabled={preview.pairs.length === 0} onClick={() => void run(async () => {
                  const added = await repo.addEntries(t.id, preview.pairs.map(([a, b]) => mkPair(a, b)));
                  board.setEntries((p) => [...p, ...added]);
                  setPreview(null);
                })}>この組み合わせで確定</button>
              </div>
            </div>
          )}
        </div>
      </section>

      <section className="card space-y-2">
        <h3 className="text-sm font-extrabold">ペア一覧(組み替え・欠場)</h3>
        {absentIds.length > 0 && (
          <p className="notice flex flex-wrap items-center gap-2 border-amber-200 bg-amber-50 text-sm text-amber-900" data-testid="absent-warn">
            欠席メンバーを含むペアが{absentIds.length}組あります。
            <button className="btn btn-sm" data-testid="withdraw-absent" onClick={() => void run(async () => {
              for (const id of absentIds) {
                const u = await repo.updateEntry(id, { withdrawn: true });
                board.setEntries((p) => p.map((x) => (x.id === id ? u : x)));
              }
            })}>そのペアを欠場にする</button>
          </p>
        )}
        <ul className="divide-y divide-slate-100 text-sm">
          {board.entries.map((e: Entry) => (
            <li key={e.id} className="space-y-1 py-1.5" data-testid="pair-row">
              <div className="flex items-center gap-2">
                <span className={`flex-1 font-bold ${e.withdrawn ? 'text-slate-400 line-through' : ''}`}>{e.name}</span>
                <AffBadge aff={e.affiliation} home={home} />
                {absentIds.includes(e.id) && <span className="badge badge-draft">欠席あり</span>}
                <button className="btn btn-sm" onClick={() => { setEdit(edit === e.id ? null : e.id); setE1(e.players[0] ?? ''); setE2(e.players[1] ?? ''); }}>組み替え</button>
                <button className="btn btn-sm" onClick={() => void run(async () => { const u = await repo.updateEntry(e.id, { withdrawn: !e.withdrawn }); board.setEntries((p) => p.map((x) => (x.id === e.id ? u : x))); })}>{e.withdrawn ? '復帰' : '欠場'}</button>
              </div>
              {edit === e.id && (
                <div className="flex flex-wrap gap-2">
                  {[[e1, setE1], [e2, setE2]].map(([v, set], i) => (
                    <input key={i} className="input !w-36" list={`pl-${e.id}`} value={v as string} onChange={(ev) => (set as (s: string) => void)(ev.target.value)} aria-label={`選手${i + 1}`} data-testid={`edit-p${i + 1}`} />
                  ))}
                  <datalist id={`pl-${e.id}`}>{members.map((m) => <option key={m.id} value={m.name} />)}</datalist>
                  <button className="btn btn-primary btn-sm" data-testid="edit-save" onClick={() => void run(async () => {
                    const players = [e1.trim(), e2.trim()].filter(Boolean);
                    const aff = members.find((m) => m.name === players[0])?.school || e.affiliation;
                    const u = await repo.updateEntry(e.id, { name: players.join('・'), players, affiliation: aff });
                    board.setEntries((p) => p.map((x) => (x.id === e.id ? u : x)));
                    setEdit(null);
                  })}>保存</button>
                </div>
              )}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

// ───────── ルール ─────────
export function RulesEditor({ value, onChange, idp }: { value: PracticeRules; onChange(r: PracticeRules): void; idp: string }) {
  const r = normRules(value);
  return (
    <div className="flex flex-wrap items-center gap-3 text-sm">
      <label className="flex items-center gap-1">ゲーム数
        <select className="input !w-auto" data-testid={`${idp}-win`} aria-label="何ゲーム先取か" value={r.win} onChange={(e) => onChange({ ...r, win: Number(e.target.value) as PracticeRules['win'] })}>
          {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}ゲーム先取</option>)}
        </select>
      </label>
      <label className="flex items-center gap-1"><input type="checkbox" className="h-5 w-5" data-testid={`${idp}-final`} checked={r.final} disabled={r.win === 1} onChange={(e) => onChange({ ...r, final: e.target.checked })} />ファイナルゲームあり</label>
      <label className="flex items-center gap-1"><input type="checkbox" className="h-5 w-5" data-testid={`${idp}-noad`} checked={r.no_ad} onChange={(e) => onChange({ ...r, no_ad: e.target.checked })} />ノーアドバンテージ</label>
    </div>
  );
}

function RulesSection({ board, t, cfg, save }: { board: Board; t: Tournament; cfg: PracticeCfg; save(p: Partial<PracticeCfg>): Promise<void> }) {
  const def = cfg.rules ?? DEFAULT_RULES;
  const cols = courtCols(t);
  const [done, setDone] = useState('');
  const apply = async (court: number | null, venue: string | null | undefined, r: PracticeRules) => {
    const targets = board.matches.filter((m) => !m.bye && !m.parent_id && canChangeRules(m) && (court === null || (m.court_no === court && (m.venue_id ?? null) === (venue ?? null))));
    for (const m of targets) await board.patchMatch(m.id, rulesPatch(m, r));
    setDone(`${targets.length}試合に「${rulesText(r)}」を適用しました(開始済みの試合は変更されません)。`);
  };
  return (
    <div className="space-y-4">
      <section className="card space-y-2">
        <h3 className="text-sm font-extrabold">既定のルール(全コート)</h3>
        <RulesEditor idp="def" value={def} onChange={(r) => void save({ rules: normRules(r) })} />
        <button className="btn btn-primary" data-testid="apply-all" onClick={() => void apply(null, null, def)}>未開始の全試合に適用</button>
      </section>
      <section className="card space-y-3">
        <h3 className="text-sm font-extrabold">コートごとのルール</h3>
        {cols.map((c) => {
          const key = String(c.court_no);
          const own = cfg.court_rules?.[key];
          return (
            <div key={c.key} className="space-y-1 rounded-xl bg-slate-50 p-2">
              <div className="flex items-center gap-2 text-sm font-bold">{c.label}<span className="text-xs font-normal text-slate-500">{rulesText(own ?? def)}{own ? '' : '(既定)'}</span></div>
              <RulesEditor idp={`c${c.court_no}`} value={own ?? def} onChange={(r) => void save({ court_rules: { ...(cfg.court_rules ?? {}), [key]: normRules(r) } })} />
              <button className="btn btn-sm" data-testid={`apply-c${c.court_no}`} onClick={() => void apply(c.court_no, c.venue_id, rulesFor(cfg, c.court_no))}>このコートの未開始試合に適用</button>
            </div>
          );
        })}
        <p className="text-xs text-slate-500">試合ごとのルールは、審判入力画面の開始前にも変更できます。</p>
        {done && <p role="status" className="notice border-emerald-200 bg-emerald-50 text-emerald-800">{done}</p>}
      </section>
    </div>
  );
}

// ───────── 集計・共有 ─────────
function SummarySection({ t, board, cfg }: { t: Tournament; board: Board; cfg: PracticeCfg }) {
  const s = useMemo(() => summarize(board.matches, board.entryMap, cfg.home), [board.matches, board.entryMap, cfg.home]);
  const text = useMemo(() => summaryText(t, board.matches, board.entryMap, cfg.home), [t, board.matches, board.entryMap, cfg.home]);
  const [copied, setCopied] = useState('');
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied('コピーしました');
    } catch {
      setCopied('コピーできませんでした。下の文章を長押しして選択してください');
    }
  };
  const tbl = (title: string, rows: ReturnType<typeof summarize>['bySchool'], tid: string) => (
    <section className="card space-y-1" data-testid={tid}>
      <h3 className="text-sm font-extrabold">{title}</h3>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[420px] text-center text-xs">
          <thead className="bg-slate-100 text-slate-600"><tr><th className="p-1 text-left">名前</th><th className="p-1">試合</th><th className="p-1">勝</th><th className="p-1">敗</th><th className="p-1">分</th><th className="p-1">ゲーム</th><th className="p-1">取得率</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key} className="border-b border-slate-100"><td className="p-1 text-left font-bold">{r.label}</td><td>{r.played}</td><td>{r.win}</td><td>{r.lose}</td><td>{r.draw}</td><td className="tabular-nums">{r.gamesFor}-{r.gamesAgainst}</td><td className="tabular-nums">{r.gameRate === null ? '-' : `${r.gameRate}%`}</td></tr>
            ))}
            {rows.length === 0 && <tr><td colSpan={7} className="p-2 text-slate-400">結果が出た試合がまだありません</td></tr>}
          </tbody>
        </table>
      </div>
    </section>
  );
  return (
    <div className="space-y-4">
      <p className="notice border-slate-200 bg-slate-50 text-xs text-slate-700">この集計はこの練習試合の記録だけを対象にしており、公式大会の成績・ランキング・集計とは別に管理されます。</p>
      {tbl('学校別', s.bySchool, 'sum-school')}
      {s.homeVs.length > 0 && tbl('自校 vs 他校', s.homeVs, 'sum-homevs')}
      {tbl('ペア別', s.byPair, 'sum-pair')}
      <section className="card space-y-2">
        <h3 className="text-sm font-extrabold">結果一覧(共有用)</h3>
        <ul className="text-xs" data-testid="result-list">
          {board.matches.filter((m) => m.status === 'done' && !m.bye).map((m) => (
            <li key={m.id} className="flex flex-wrap items-center gap-1 border-b border-slate-100 py-1">
              <PairLine m={m} side="A" board={board} home={cfg.home} /><b className="tabular-nums">{matchResultText(m)}</b><PairLine m={m} side="B" board={board} home={cfg.home} />
              {isTimeUp(m) && <span className="badge badge-draft">時間切れ</span>}
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap gap-2">
          <button className="btn btn-primary" data-testid="copy-summary" onClick={() => void copy()}>テキストをコピー</button>
          <button className="btn" data-testid="dl-csv" onClick={() => downloadCsv(`${t.name}-練習試合結果.csv`, practiceCsv(board.matches, board.entryMap, cfg.home))}>CSVを保存</button>
          {copied && <span role="status" className="self-center text-xs text-emerald-700">{copied}</span>}
        </div>
        <textarea readOnly className="input h-48 w-full font-mono text-xs" value={text} data-testid="summary-text" aria-label="共有用テキスト" />
      </section>
    </div>
  );
}
