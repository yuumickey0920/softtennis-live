'use client';

import type { MatchState } from '@/lib/tennisEngine';

/** 審判入力用の大きなスコアボード(ゲームカウント・ゲーム内ポイント・サーバー・チェンジサイズ表示) */
export function ScoreBoard({ st }: { st: MatchState }) {
  const c = st.current;
  const row = (side: 'A' | 'B') => {
    const isServer = !st.finished && c.server === side;
    const games = side === 'A' ? st.gamesA : st.gamesB;
    const label = side === 'A' ? c.labelA : c.labelB;
    const name = st.names[side].pair || `ペア${side}`;
    const won = st.finished && st.winner === side;
    return (
      <div className={`flex items-center gap-3 rounded-xl border px-3 py-3 ${won ? 'border-emerald-400 bg-emerald-50' : 'border-slate-200 bg-white'}`}>
        <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-full text-sm font-extrabold ${side === 'A' ? 'bg-brand text-white' : 'bg-accent text-white'}`}>{side}</span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-base font-bold">
            {isServer && <span title="サーバー" className="mr-1 text-amber-500">●</span>}
            {name}
          </p>
          <p className="truncate text-xs text-slate-500">
            {isServer ? `S: ${c.serverName}` : !st.finished ? 'R' : ''}
            {' '}
            {st.onChosenSide[side] ? '・選択サイド側' : '・反対サイド側'}
          </p>
        </div>
        <div className="text-center">
          <p className="text-[10px] font-bold text-slate-500">ゲーム</p>
          <p className="text-3xl font-extrabold tabular-nums">{games}</p>
        </div>
        <div className="w-20 text-center">
          <p className="text-[10px] font-bold text-slate-500">{c.isFinal ? 'ファイナル' : 'ポイント'}</p>
          <p className={`font-extrabold tabular-nums ${label.length > 2 ? 'text-xl leading-9' : 'text-3xl'}`}>{label}</p>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-2" aria-label="スコアボード">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="badge">{st.finished ? '試合終了' : `第${c.no}ゲーム`}</span>
        {c.isFinal && <span className="badge badge-draft">ファイナルゲーム({c.target}ポイント先取{c.target === 7 ? '・6-6以降2点差' : '・3-3以降2点差'})</span>}
        <span className="text-xs text-slate-500">通算 {st.pointNo} ポイント(A {st.totalA} - B {st.totalB})</span>
      </div>
      {st.notice && (
        <div role="alert" className="rounded-xl border-2 border-amber-400 bg-amber-100 px-4 py-3 text-center text-lg font-extrabold text-amber-900">
          ⇄ チェンジサイズ
          <p className="text-sm font-semibold">{st.notice.text}</p>
        </div>
      )}
      {row('A')}
      {row('B')}
      {!st.finished && (
        <p className="text-sm text-slate-700">
          <span data-testid="cur-server">現在のサーバー: <b>{c.serverId}:{c.serverName}</b></span>　→　<span data-testid="cur-receiver">レシーバー: <b>{c.receiverId}:{c.receiverName}</b></span>　
          <span data-testid="cur-court">打つサイド: <b>{c.court === 'D' ? 'デュースサイド(右)' : 'アドバンテージサイド(左)'}</b></span>
        </p>
      )}
    </div>
  );
}
