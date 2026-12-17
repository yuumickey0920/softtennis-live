'use client';

import { useState } from 'react';
import type { Repository } from '@/lib/repository';
import type { Tournament } from '@/lib/types';
import type { Board } from './useBoard';

function parseBulk(text: string, team: boolean, category: string): { name: string; affiliation: string; players: string[]; category: string }[] {
  return text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((line) => {
      const c = line.split(/[,\t、]/).map((x) => x.trim());
      if (team) return { name: c[0] ?? '', affiliation: c[1] ?? '', players: (c[2] ?? '').split(/[;；／/]/).map((x) => x.trim()).filter(Boolean), category: c[3] || category };
      const players = [c[0], c[1]].filter(Boolean);
      return { name: players.join('・'), affiliation: c[2] ?? '', players, category: c[3] || category };
    });
}

export function EntriesTab({ repo, t, board }: { repo: Repository; t: Tournament; board: Board }) {
  const team = t.kind === 'team';
  const [p1, setP1] = useState('');
  const [p2, setP2] = useState('');
  const [aff, setAff] = useState('');
  const [teamName, setTeamName] = useState('');
  const [bulk, setBulk] = useState('');
  const [category, setCategory] = useState('');
  const [members, setMembers] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [edit, setEdit] = useState({ p1: '', p2: '', aff: '', name: '', cat: '', members: '' });
  const splitMembers = (x: string) => x.split(/[,、;；\s]+/).map((y) => y.trim()).filter(Boolean);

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
        ? { name: teamName, affiliation: aff, players: splitMembers(members), category: category.trim() }
        : { name: [p1, p2].map((x) => x.trim()).filter(Boolean).join('・'), affiliation: aff, players: [p1, p2], category: category.trim() };
      const added = await repo.addEntries(t.id, [input]);
      board.setEntries((p) => [...p, ...added]);
      setP1('');
      setP2('');
      setTeamName('');
      setMembers('');
    });
  };

  const addBulk = () =>
    void run(async () => {
      const rows = parseBulk(bulk, team, category.trim());
      if (rows.length === 0) throw new Error('追加する行がありません');
      const added = await repo.addEntries(t.id, rows);
      board.setEntries((p) => [...p, ...added]);
      setBulk('');
      return `${added.length}組を追加しました`;
    });

  const saveEdit = (id: string) =>
    void run(async () => {
      const patch = team ? { name: edit.name, affiliation: edit.aff, players: splitMembers(edit.members), category: edit.cat } : { name: [edit.p1, edit.p2].filter((x) => x.trim()).join('・'), affiliation: edit.aff, players: [edit.p1, edit.p2], category: edit.cat };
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

  return (
    <div className="space-y-4">
      <section className="card space-y-3">
        <h2 className="text-base font-bold">エントリーを追加</h2>
        <div>
          <label className="label" htmlFor="cat">種別(このあと追加するエントリーに付きます)</label>
          <input id="cat" list="cats" className="input w-56" value={category} onChange={(e) => setCategory(e.target.value)} placeholder="男子ダブルス / 女子ダブルス など" />
          <datalist id="cats"><option value="男" /><option value="女" /><option value="混合" /><option value="男子ダブルス" /><option value="女子ダブルス" /><option value="団体戦" /></datalist>
        </div>
        <form onSubmit={addOne} className="grid gap-2 sm:grid-cols-[1fr_1fr_1fr_auto]">
          {team ? (
            <>
              <input className="input" placeholder="チーム名" value={teamName} onChange={(e) => setTeamName(e.target.value)} aria-label="チーム名" />
              <input className="input" placeholder="メンバー(カンマ区切り)" value={members} onChange={(e) => setMembers(e.target.value)} aria-label="メンバー" />
            </>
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
          <p className="mt-2 text-xs text-slate-500">{team ? '形式: チーム名,所属,メンバー(;区切り),種別' : '形式: 選手1,選手2,所属,種別(カンマまたはタブ区切り。種別は省略すると上の種別)'}</p>
          <textarea className="input mt-1 min-h-[120px] font-mono text-sm" value={bulk} onChange={(e) => setBulk(e.target.value)} placeholder={team ? '北高校,北高,山田;鈴木;佐藤;高橋\n南高校,南高,田中;伊藤;渡辺;小林' : '山田太郎,鈴木次郎,中央TC\n佐藤健,高橋翔,北高校'} aria-label="まとめて追加" />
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
                  <div className="grid gap-2 sm:grid-cols-[1fr_1fr_1fr_1fr_auto_auto]">
                    {team ? (
                      <>
                        <input className="input" value={edit.name} onChange={(x) => setEdit({ ...edit, name: x.target.value })} aria-label="チーム名" />
                        <input className="input" value={edit.members} onChange={(x) => setEdit({ ...edit, members: x.target.value })} aria-label="メンバー" placeholder="メンバー(カンマ区切り)" />
                      </>
                    ) : (
                      <>
                        <input className="input" value={edit.p1} onChange={(x) => setEdit({ ...edit, p1: x.target.value })} aria-label="選手1" />
                        <input className="input" value={edit.p2} onChange={(x) => setEdit({ ...edit, p2: x.target.value })} aria-label="選手2" />
                      </>
                    )}
                    <input className="input" value={edit.aff} onChange={(x) => setEdit({ ...edit, aff: x.target.value })} aria-label="所属" />
                    <input className="input" value={edit.cat} onChange={(x) => setEdit({ ...edit, cat: x.target.value })} aria-label="種別" placeholder="種別" />
                    <button className="btn btn-primary btn-sm" onClick={() => saveEdit(e.id)} disabled={busy}>保存</button>
                    <button className="btn btn-sm" onClick={() => setEditId(null)}>取消</button>
                  </div>
                ) : (
                  <div className="flex items-center gap-2">
                    <span className="grid h-7 min-w-[28px] place-items-center rounded-full bg-brand-light px-1 text-xs font-extrabold text-brand-dark">{e.seed ?? '-'}</span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold">{e.name}</p>
                      <p className="truncate text-xs text-slate-500">{e.category ? `[${e.category}] ` : ''}{e.affiliation || '所属なし'}{team && e.players.length ? ` / ${e.players.join('・')}` : ''}</p>
                    </div>
                    <button className="btn btn-sm" onClick={() => { setEditId(e.id); setEdit({ p1: e.players[0] ?? '', p2: e.players[1] ?? '', aff: e.affiliation, name: e.name, cat: e.category, members: e.players.join(', ') }); }}>編集</button>
                    <button className="btn btn-sm btn-danger" onClick={() => del(e.id, e.name)} disabled={busy}>削除</button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {msg && <p role="status" className={`notice ${msg.ok ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-red-200 bg-red-50 text-red-800'}`}>{msg.text}</p>}
    </div>
  );
}
