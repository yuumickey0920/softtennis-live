'use client';

import { useState } from 'react';
import type { Repository } from '@/lib/repository';
import type { Tournament } from '@/lib/types';
import type { Board } from './useBoard';

/** 担当者(審判)名リスト。ここに登録した名前が、試合の正審・副審・線審で選択できる。 */
export function UmpiresTab({ repo, t, board }: { repo: Repository; t: Tournament; board: Board }) {
  const [name, setName] = useState('');
  const [aff, setAff] = useState('');
  const [bulk, setBulk] = useState('');
  const [editId, setEditId] = useState<string | null>(null);
  const [edit, setEdit] = useState({ name: '', aff: '' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setErr('');
    try {
      await fn();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const add = (e: React.FormEvent) => {
    e.preventDefault();
    void run(async () => {
      const u = await repo.addUmpire(t.id, { name, affiliation: aff });
      board.setUmpires((p) => [...p, u]);
      setName('');
      setAff('');
    });
  };
  const addBulk = () =>
    void run(async () => {
      const names = bulk.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      const have = new Set(board.umpires.map((u) => u.name));
      for (const line of names) {
        const [n, a] = line.split(/[,\t、]/).map((x) => x.trim());
        if (!n || have.has(n)) continue;
        have.add(n);
        const u = await repo.addUmpire(t.id, { name: n, affiliation: a ?? '' });
        board.setUmpires((p) => [...p, u]);
      }
      setBulk('');
    });

  return (
    <div className="space-y-4">
      <section className="card space-y-3">
        <h2 className="text-base font-bold">担当者(審判)を登録</h2>
        <p className="text-sm text-slate-600">登録した名前は、試合ごとの「正審・副審・線審」の候補に表示されます(未登録の名前を直接入力することもできます)。</p>
        <form onSubmit={add} className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
          <input className="input" placeholder="氏名" value={name} onChange={(e) => setName(e.target.value)} aria-label="氏名" />
          <input className="input" placeholder="所属(任意)" value={aff} onChange={(e) => setAff(e.target.value)} aria-label="所属" />
          <button className="btn btn-primary" disabled={busy || !name.trim()}>追加</button>
        </form>
        <details>
          <summary className="cursor-pointer text-sm font-semibold text-brand">まとめて追加(1行1名)</summary>
          <textarea className="input mt-2 min-h-[100px] font-mono text-sm" value={bulk} onChange={(e) => setBulk(e.target.value)} placeholder={'田中一郎,中央TC\n鈴木花子'} aria-label="まとめて追加" />
          <button className="btn mt-2" onClick={addBulk} disabled={busy || !bulk.trim()}>まとめて追加</button>
        </details>
      </section>

      <section className="card">
        <h2 className="mb-2 text-base font-bold">担当者リスト({board.umpires.length}名)</h2>
        {board.umpires.length === 0 ? (
          <p className="text-sm text-slate-500">まだ登録がありません。</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {board.umpires.map((u) => (
              <li key={u.id} className="py-2">
                {editId === u.id ? (
                  <div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto_auto]">
                    <input className="input" value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} aria-label="氏名" />
                    <input className="input" value={edit.aff} onChange={(e) => setEdit({ ...edit, aff: e.target.value })} aria-label="所属" />
                    <button className="btn btn-primary btn-sm" disabled={busy} onClick={() => void run(async () => { const x = await repo.updateUmpire(u.id, { name: edit.name, affiliation: edit.aff }); board.setUmpires((p) => p.map((y) => (y.id === u.id ? x : y))); setEditId(null); })}>保存</button>
                    <button className="btn btn-sm" onClick={() => setEditId(null)}>取消</button>
                  </div>
                ) : (
                  <div className="flex items-center gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold">{u.name}</p>
                      <p className="truncate text-xs text-slate-500">{u.affiliation || '所属なし'}</p>
                    </div>
                    <button className="btn btn-sm" onClick={() => { setEditId(u.id); setEdit({ name: u.name, aff: u.affiliation }); }}>編集</button>
                    <button className="btn btn-sm btn-danger" disabled={busy} onClick={() => { if (window.confirm(`「${u.name}」を削除しますか?(採点票に入力済みの名前は残ります)`)) void run(async () => { await repo.deleteUmpire(u.id); board.setUmpires((p) => p.filter((y) => y.id !== u.id)); }); }}>削除</button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
      {err && <p role="alert" className="notice border-red-200 bg-red-50 text-red-800">{err}</p>}
    </div>
  );
}
