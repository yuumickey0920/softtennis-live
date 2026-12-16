'use client';

import { useState } from 'react';
import type { Repository } from '@/lib/repository';
import type { Tournament } from '@/lib/types';
import { buildBracket } from '@/lib/bracket';
import type { Board } from './useBoard';

function parseBulk(text: string, team: boolean): { name: string; affiliation: string; players: string[] }[] {
  return text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((line) => {
      const c = line.split(/[,\t、]/).map((x) => x.trim());
      if (team) return { name: c[0] ?? '', affiliation: c[1] ?? '', players: [] };
      const players = [c[0], c[1]].filter(Boolean);
      return { name: players.join('・'), affiliation: c[2] ?? '', players };
    });
}

export function EntriesTab({ repo, t, board, onBracketCreated }: { repo: Repository; t: Tournament; board: Board; onBracketCreated(): void }) {
  const team = t.kind === 'team';
  const [p1, setP1] = useState('');
  const [p2, setP2] = useState('');
  const [aff, setAff] = useState('');
  const [teamName, setTeamName] = useState('');
  const [bulk, setBulk] = useState('');
  const [category, setCategory] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [edit, setEdit] = useState({ p1: '', p2: '', aff: '', name: '' });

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

  const addOne = (e: React.FormEvent) => {
    e.preventDefault();
    void run(async () => {
      const input = team
        ? { name: teamName, affiliation: aff, players: [] as string[] }
        : { name: [p1, p2].map((x) => x.trim()).filter(Boolean).join('・'), affiliation: aff, players: [p1, p2] };
      const added = await repo.addEntries(t.id, [input]);
      board.setEntries((p) => [...p, ...added]);
      setP1('');
      setP2('');
      setTeamName('');
    });
  };

  const addBulk = () =>
    void run(async () => {
      const rows = parseBulk(bulk, team);
      if (rows.length === 0) throw new Error('追加する行がありません');
      const added = await repo.addEntries(t.id, rows);
      board.setEntries((p) => [...p, ...added]);
      setBulk('');
      return `${added.length}組を追加しました`;
    });

  const saveEdit = (id: string) =>
    void run(async () => {
      const patch = team ? { name: edit.name, affiliation: edit.aff } : { name: [edit.p1, edit.p2].filter((x) => x.trim()).join('・'), affiliation: edit.aff, players: [edit.p1, edit.p2] };
      const upd = await repo.updateEntry(id, patch);
      board.setEntries((p) => p.map((x) => (x.id === id ? upd : x)));
      setEditId(null);
    });

  const del = (id: string, name: string) => {
    if (!window.confirm(`「${name}」を削除しますか?`)) return;
    void run(async () => {
      await repo.deleteEntry(id);
      board.setEntries((p) => p.filter((x) => x.id !== id));
    });
  };

  const makeBracket = () => {
    const hasMatches = board.matches.length > 0;
    const hasResults = board.matches.some((m) => m.status !== 'wait');
    if (hasMatches && !window.confirm(hasResults ? '対戦表を作り直します。入力済みの試合結果・得点はすべて消えます。よろしいですか?' : '対戦表を作り直します(コート割付も初期化されます)。よろしいですか?')) return;
    void run(async () => {
      const entries = board.entries.filter((e) => !e.withdrawn);
      const ms = buildBracket(t.id, entries, { gameFormat: t.game_format, category: category.trim() });
      const saved = await repo.replaceMatches(t.id, ms);
      board.setMatches(saved);
      board.setSubmissions([]);
      onBracketCreated();
      return `対戦表を作成しました(${saved.length}試合)。「試合・コート」タブで確認できます。`;
    });
  };

  return (
    <div className="space-y-4">
      <section className="card space-y-3">
        <h2 className="text-base font-bold">エントリーを追加</h2>
        <form onSubmit={addOne} className="grid gap-2 sm:grid-cols-[1fr_1fr_1fr_auto]">
          {team ? (
            <input className="input sm:col-span-2" placeholder="チーム名" value={teamName} onChange={(e) => setTeamName(e.target.value)} aria-label="チーム名" />
          ) : (
            <>
              <input className="input" placeholder="選手1(前衛など)" value={p1} onChange={(e) => setP1(e.target.value)} aria-label="選手1" />
              <input className="input" placeholder="選手2" value={p2} onChange={(e) => setP2(e.target.value)} aria-label="選手2" />
            </>
          )}
          <input className="input" placeholder="所属" value={aff} onChange={(e) => setAff(e.target.value)} aria-label="所属" />
          <button className="btn btn-primary" disabled={busy || (team ? !teamName.trim() : !p1.trim())}>追加</button>
        </form>
        <details>
          <summary className="cursor-pointer text-sm font-semibold text-brand">まとめて追加(1行1組)</summary>
          <p className="mt-2 text-xs text-slate-500">{team ? '形式: チーム名,所属' : '形式: 選手1,選手2,所属(カンマまたはタブ区切り)'}</p>
          <textarea className="input mt-1 min-h-[120px] font-mono text-sm" value={bulk} onChange={(e) => setBulk(e.target.value)} placeholder={team ? '北高校,北高\n南高校,南高' : '山田太郎,鈴木次郎,中央TC\n佐藤健,高橋翔,北高校'} aria-label="まとめて追加" />
          <button className="btn mt-2" onClick={addBulk} disabled={busy || !bulk.trim()}>まとめて追加</button>
        </details>
      </section>

      <section className="card">
        <h2 className="mb-2 text-base font-bold">エントリー一覧({board.entries.length}組)</h2>
        {board.entries.length === 0 ? (
          <p className="text-sm text-slate-500">まだエントリーがありません。</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {board.entries.map((e) => (
              <li key={e.id} className="py-2">
                {editId === e.id ? (
                  <div className="grid gap-2 sm:grid-cols-[1fr_1fr_1fr_auto_auto]">
                    {team ? (
                      <input className="input sm:col-span-2" value={edit.name} onChange={(x) => setEdit({ ...edit, name: x.target.value })} aria-label="チーム名" />
                    ) : (
                      <>
                        <input className="input" value={edit.p1} onChange={(x) => setEdit({ ...edit, p1: x.target.value })} aria-label="選手1" />
                        <input className="input" value={edit.p2} onChange={(x) => setEdit({ ...edit, p2: x.target.value })} aria-label="選手2" />
                      </>
                    )}
                    <input className="input" value={edit.aff} onChange={(x) => setEdit({ ...edit, aff: x.target.value })} aria-label="所属" />
                    <button className="btn btn-primary btn-sm" onClick={() => saveEdit(e.id)} disabled={busy}>保存</button>
                    <button className="btn btn-sm" onClick={() => setEditId(null)}>取消</button>
                  </div>
                ) : (
                  <div className="flex items-center gap-2">
                    <span className="grid h-7 min-w-[28px] place-items-center rounded-full bg-brand-light px-1 text-xs font-extrabold text-brand-dark">{e.seed ?? '-'}</span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold">{e.name}</p>
                      <p className="truncate text-xs text-slate-500">{e.affiliation || '所属なし'}</p>
                    </div>
                    <button className="btn btn-sm" onClick={() => { setEditId(e.id); setEdit({ p1: e.players[0] ?? '', p2: e.players[1] ?? '', aff: e.affiliation, name: e.name }); }}>編集</button>
                    <button className="btn btn-sm btn-danger" onClick={() => del(e.id, e.name)} disabled={busy}>削除</button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card space-y-2">
        <h2 className="text-base font-bold">対戦表を作成</h2>
        <p className="text-sm text-slate-600">エントリー番号(No)順をシード順として、シングルエリミネーションの対戦表を作ります。2のべき乗に満たない場合は不戦勝枠として2回戦へ進みます。</p>
        <div className="flex flex-wrap items-end gap-2">
          <div>
            <label className="label" htmlFor="cat">種別(採点票に印字)</label>
            <input id="cat" list="cats" className="input w-40" value={category} onChange={(e) => setCategory(e.target.value)} placeholder="男 / 女 など" />
            <datalist id="cats"><option value="男" /><option value="女" /><option value="混合" /></datalist>
          </div>
          <button className="btn btn-primary" onClick={makeBracket} disabled={busy || board.entries.length < 2}>
            {board.matches.length ? '対戦表を作り直す' : '対戦表を作成'}
          </button>
        </div>
        {board.entries.length < 2 && <p className="text-xs text-slate-500">2組以上のエントリーが必要です。</p>}
      </section>
      {msg && <p role="status" className={`notice ${msg.ok ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-red-200 bg-red-50 text-red-800'}`}>{msg.text}</p>}
    </div>
  );
}
