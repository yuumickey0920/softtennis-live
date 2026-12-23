'use client';

import { useState } from 'react';
import type { Repository } from '@/lib/repository';
import type { Notice, NoticeKind, Tournament } from '@/lib/types';
import type { Board } from './useBoard';

export const NOTICE_LABEL: Record<NoticeKind, string> = { info: 'お知らせ', withdraw: '棄権', change: '選手変更' };

/** 運営: ゲストのホームに出す掲示板(お知らせ・棄権・選手変更) */
export function NoticesTab({ repo, t, board, onChanged }: { repo: Repository; t: Tournament; board: Board; onChanged(t: Tournament): void }) {
  const notices = t.settings.notices ?? [];
  const [kind, setKind] = useState<NoticeKind>('info');
  const [entryId, setEntryId] = useState('');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [pinned, setPinned] = useState(false);
  const [err, setErr] = useState('');
  const save = async (next: Notice[]) => {
    setErr('');
    try {
      onChanged(await repo.updateSettings(t.id, { ...t.settings, notices: next }));
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  };
  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    const ent = board.entries.find((x) => x.id === entryId);
    const ttl = title.trim() || (ent ? `${ent.name}${kind === 'withdraw' ? ' が棄権' : kind === 'change' ? ' 選手変更' : ''}` : '');
    if (!ttl && !body.trim()) return setErr('タイトルか本文を入力してください');
    const n: Notice = { id: `n${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`, kind, title: ttl, body: body.trim(), pinned, at: new Date().toISOString() };
    await save([n, ...notices]);
    setTitle('');
    setBody('');
    setPinned(false);
    setEntryId('');
  };
  const toggleWithdraw = async (id: string, on: boolean) => {
    await repo.updateEntry(id, { withdrawn: on });
    await board.reload();
  };

  const bn = t.settings.banner ?? { text: '', on: false };
  const [btext, setBtext] = useState(bn.text);
  const saveBanner = async (on: boolean) => {
    setErr('');
    try {
      onChanged(await repo.updateSettings(t.id, { ...t.settings, banner: { text: btext, on, at: new Date().toISOString() } }));
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <div className="space-y-4">
      <section className="card space-y-3 border-red-300" data-testid="banner-editor">
        <h2 className="text-base font-bold">🚨 全体お知らせバナー(ゲストの速報の最上部に目立つ表示)</h2>
        <p className="text-xs text-slate-600">雨天中断・コート変更など、全員に今すぐ伝えたい連絡用です。「公開する」にするとすぐに /live の最上部に赤いバナーで出ます。</p>
        <label className="label" htmlFor="btext">バナーの文章</label>
        <textarea id="btext" className="input min-h-[72px]" value={btext} onChange={(e) => setBtext(e.target.value)} placeholder="例: 降雨のため20分中断します。B03コートの試合はB05コートへ変更します。" />
        <div className="flex flex-wrap items-center gap-2">
          <button className="btn btn-primary" disabled={!btext.trim()} onClick={() => void saveBanner(true)} data-testid="banner-on">{bn.on ? '内容を更新して公開中のまま' : '公開する'}</button>
          <button className="btn" disabled={!bn.on} onClick={() => void saveBanner(false)} data-testid="banner-off">非公開にする</button>
          <span className={`badge ${bn.on ? 'badge-call' : ''}`}>{bn.on ? '公開中' : '非公開'}</span>
        </div>
      </section>
      <section className="card space-y-3">
        <h2 className="text-base font-bold">掲示板に投稿(ゲストのホームに表示)</h2>
        <form onSubmit={(e) => void add(e)} className="space-y-3">
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="種類">
            {(Object.keys(NOTICE_LABEL) as NoticeKind[]).map((k) => (
              <button type="button" key={k} role="radio" aria-checked={kind === k} onClick={() => setKind(k)} className={`min-h-[40px] rounded-full border px-4 text-sm font-bold ${kind === k ? 'border-brand bg-brand text-white' : 'border-slate-300 bg-white text-slate-700'}`}>{NOTICE_LABEL[k]}</button>
            ))}
          </div>
          {kind !== 'info' && (
            <div>
              <label className="label" htmlFor="nent">対象のエントリー(任意)</label>
              <select id="nent" className="input" value={entryId} onChange={(e) => setEntryId(e.target.value)}>
                <option value="">選択しない</option>
                {board.entries.map((e) => <option key={e.id} value={e.id}>{e.name}{e.affiliation ? `(${e.affiliation})` : ''}</option>)}
              </select>
            </div>
          )}
          <div>
            <label className="label" htmlFor="ntitle">タイトル</label>
            <input id="ntitle" className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder={kind === 'withdraw' ? '例: ○○/△△ ペアが棄権' : kind === 'change' ? '例: ○○/△△ ペアの選手変更' : '例: 雨天のため進行表を変更します'} />
          </div>
          <div>
            <label className="label" htmlFor="nbody">本文</label>
            <textarea id="nbody" className="input min-h-[88px]" value={body} onChange={(e) => setBody(e.target.value)} placeholder={kind === 'change' ? '例: 山田 → 佐藤(第2試合から)' : ''} />
          </div>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-5 w-5" checked={pinned} onChange={(e) => setPinned(e.target.checked)} />最上部に固定する</label>
          <button className="btn btn-primary">投稿する</button>
        </form>
        {err && <p role="alert" className="notice border-red-200 bg-red-50 text-red-800">{err}</p>}
      </section>

      <section className="card space-y-2">
        <h2 className="text-base font-bold">投稿済み({notices.length})</h2>
        {notices.length === 0 && <p className="text-sm text-slate-500">まだ投稿はありません。</p>}
        <ul className="space-y-2">
          {notices.map((n) => (
            <li key={n.id} className="rounded-lg bg-slate-50 p-3 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <span className="badge">{NOTICE_LABEL[n.kind]}</span>
                {n.pinned && <span className="badge badge-draft">固定</span>}
                <span className="min-w-0 flex-1 font-bold">{n.title}</span>
                <button className="btn btn-sm" onClick={() => void save(notices.map((x) => (x.id === n.id ? { ...x, pinned: !x.pinned } : x)))}>{n.pinned ? '固定を外す' : '固定'}</button>
                <button className="btn btn-sm btn-danger" onClick={() => void save(notices.filter((x) => x.id !== n.id))}>削除</button>
              </div>
              {n.body && <p className="mt-1 whitespace-pre-wrap text-slate-700">{n.body}</p>}
            </li>
          ))}
        </ul>
      </section>

      <section className="card space-y-2">
        <h2 className="text-base font-bold">棄権の設定</h2>
        <p className="text-xs text-slate-600">棄権にしたエントリーは、ゲストのホームの「棄権・選手変更」に自動で一覧表示されます(ドローの結果への反映は「試合・コート」で行ってください)。</p>
        <ul className="space-y-1">
          {board.entries.map((e) => (
            <li key={e.id} className="flex items-center gap-2 text-sm">
              <span className="min-w-0 flex-1 truncate">{e.name}{e.affiliation ? `(${e.affiliation})` : ''}</span>
              <label className="flex items-center gap-1.5 text-xs font-bold"><input type="checkbox" className="h-5 w-5" checked={e.withdrawn} onChange={(ev) => void toggleWithdraw(e.id, ev.target.checked)} />棄権</label>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
