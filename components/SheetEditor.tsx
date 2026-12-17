'use client';

import { useState } from 'react';
import type { Match } from '@/lib/types';
import { rebuild, type Side } from '@/lib/tennisEngine';
import { scorePatch, stateOf } from '@/lib/matchOps';
import { BufferedInput } from './BufferedInput';
import type { Board } from './useBoard';

/** 採点票の項目編集: 種別・審判(正審/副審/線審)・開始/終了時刻・警告・タイム・勝者No・サイン確認 */
export function SheetEditor({ match, board }: { match: Match; board: Board }) {
  const patch = (p: Parameters<Board['patchMatch']>[1]) => void board.patchMatch(match.id, p);
  const [wSide, setWSide] = useState<Side>('A');
  const [wCard, setWCard] = useState<'Y' | 'R'>('Y');
  const [wNote, setWNote] = useState('');
  const [tSide, setTSide] = useState<Side>('A');
  const [tNote, setTNote] = useState('');

  const changeFinalPoints = (v: number) => {
    const st = stateOf(match, board.entryMap);
    if (st && st.pointNo > 0) {
      if (!window.confirm('ファイナルゲームの先取ポイントを変更すると、入力済みの履歴が再計算されます。よろしいですか?')) return;
      const ns = rebuild(st, { cfg: { ...st.cfg, finalPoints: v === 4 ? 4 : 7 } });
      patch({ final_points: v, ...scorePatch({ ...match, final_points: v }, ns, new Date()) });
    } else patch({ final_points: v });
  };

  return (
    <details className="rounded-xl border border-slate-200 bg-white p-3" open>
      <summary className="cursor-pointer text-base font-bold">試合設定・採点票の項目</summary>
      <div className="mt-3 space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="sc-cat">種別(男・女など)</label>
            <BufferedInput id="sc-cat" list="sc-cats" value={match.category} onCommit={(v) => patch({ category: v.trim() })} placeholder="男 / 女 / 混合" />
            <datalist id="sc-cats"><option value="男" /><option value="女" /><option value="混合" /></datalist>
          </div>
          <div>
            <label className="label" htmlFor="sc-fp">ファイナルゲーム</label>
            <select id="sc-fp" className="input" value={match.final_points === 4 ? 4 : 7} onChange={(e) => changeFinalPoints(Number(e.target.value))}>
              <option value={7}>7ポイント先取(6-6以降2点差)</option>
              <option value={4}>4ポイント先取(3-3以降2点差)</option>
            </select>
          </div>
        </div>

        <fieldset>
          <legend className="label">審判(登録済みの名前から選択、または直接入力)</legend>
          <datalist id="sc-umps">{board.umpires.map((u) => <option key={u.id} value={u.name} />)}</datalist>
          <div className="grid gap-2 sm:grid-cols-3">
            {([['chief_umpire', '正審'], ['assistant_umpire', '副審'], ['line_umpire', '線審']] as const).map(([k, l]) => (
              <div key={k}>
                <label className="label" htmlFor={`sc-${k}`}>{l}</label>
                <BufferedInput id={`sc-${k}`} list="sc-umps" value={match[k]} onCommit={(v) => patch({ [k]: v.trim() } as Parameters<Board['patchMatch']>[1])} placeholder="選択または入力" />
              </div>
            ))}
          </div>
          {board.umpires.length === 0 && <p className="mt-1 text-xs text-slate-500">「審判・担当者」タブで名前を登録すると、ここから選べます。</p>}
        </fieldset>

        <fieldset>
          <legend className="label">時刻(自動記録・手動修正可)</legend>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label !mb-0 text-xs text-slate-500" htmlFor="sc-st">開始時刻</label>
              <input id="sc-st" type="time" className="input" value={match.start_time} onChange={(e) => patch({ start_time: e.target.value })} />
              <p className="mt-0.5 text-[11px] text-slate-500">最初のポイント入力で自動記録</p>
            </div>
            <div>
              <label className="label !mb-0 text-xs text-slate-500" htmlFor="sc-et">終了時刻</label>
              <input id="sc-et" type="time" className="input" value={match.end_time} onChange={(e) => patch({ end_time: e.target.value })} />
              <p className="mt-0.5 text-[11px] text-slate-500">試合終了・確定時に自動記録</p>
            </div>
          </div>
        </fieldset>

        <fieldset>
          <legend className="label">警告(Y=イエロー / R=レッド)と該当事項</legend>
          <ul className="mb-2 space-y-1">
            {match.warnings.map((w, i) => (
              <li key={i} className="flex items-center gap-2 text-sm">
                <span className="badge">{w.side}</span>
                <b className={w.card === 'R' ? 'text-red-600' : 'text-amber-600'}>{w.card}</b>
                <span className="min-w-0 flex-1 truncate">{w.note}</span>
                <button className="btn btn-sm btn-danger" onClick={() => patch({ warnings: match.warnings.filter((_, k) => k !== i) })} aria-label={`警告${i + 1}を削除`}>削除</button>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap gap-2">
            <select className="input w-auto" aria-label="警告を受けた側" value={wSide} onChange={(e) => setWSide(e.target.value as Side)}><option value="A">A</option><option value="B">B</option></select>
            <select className="input w-auto" aria-label="カード" value={wCard} onChange={(e) => setWCard(e.target.value as 'Y' | 'R')}><option value="Y">Y(警告)</option><option value="R">R(レッド)</option></select>
            <input className="input min-w-[10rem] flex-1" placeholder="該当事項" aria-label="該当事項" value={wNote} onChange={(e) => setWNote(e.target.value)} />
            <button className="btn" onClick={() => { patch({ warnings: [...match.warnings, { side: wSide, card: wCard, note: wNote.trim() }] }); setWNote(''); }}>警告を追加</button>
          </div>
        </fieldset>

        <fieldset>
          <legend className="label">タイム</legend>
          <ul className="mb-2 space-y-1">
            {match.timeouts.map((x, i) => (
              <li key={i} className="flex items-center gap-2 text-sm">
                <span className="badge">{x.side}</span>
                <span className="min-w-0 flex-1 truncate">{x.note}</span>
                <button className="btn btn-sm btn-danger" onClick={() => patch({ timeouts: match.timeouts.filter((_, k) => k !== i) })} aria-label={`タイム${i + 1}を削除`}>削除</button>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap gap-2">
            <select className="input w-auto" aria-label="タイムを取った側" value={tSide} onChange={(e) => setTSide(e.target.value as Side)}><option value="A">A</option><option value="B">B</option></select>
            <input className="input min-w-[10rem] flex-1" placeholder="内容(例: 第3ゲーム中 タイム)" aria-label="タイムの内容" value={tNote} onChange={(e) => setTNote(e.target.value)} />
            <button className="btn" onClick={() => { patch({ timeouts: [...match.timeouts, { side: tSide, note: tNote.trim() }] }); setTNote(''); }}>タイムを追加</button>
          </div>
        </fieldset>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="sc-wno">勝者No</label>
            <BufferedInput id="sc-wno" value={match.winner_no} onCommit={(v) => patch({ winner_no: v.trim() })} placeholder="確定時に自動入力" />
          </div>
          <label className="flex min-h-[44px] cursor-pointer items-center gap-2 self-end text-sm">
            <input type="checkbox" className="h-4 w-4" checked={match.sign_confirmed} onChange={(e) => patch({ sign_confirmed: e.target.checked })} />
            勝者サイン確認済み
          </label>
        </div>
      </div>
    </details>
  );
}
