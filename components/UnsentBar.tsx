'use client';

import { useState } from 'react';
import type { Board } from './useBoard';

/** 電波不安定・オフライン時に送れなかった入力がある間、目立つ警告と再送信ボタンを出す */
export function UnsentBar({ board }: { board: Board }) {
  const [busy, setBusy] = useState(false);
  if (board.unsent <= 0) return null;
  return (
    <div role="alert" data-testid="unsent-bar" className="flex flex-wrap items-center gap-2 rounded-xl border-2 border-red-500 bg-red-50 px-4 py-3 text-sm font-bold text-red-800">
      <span>⚠ 未送信データあり({board.unsent}試合分)。この端末に保存してあります。</span>
      <button className="btn btn-sm btn-primary" disabled={busy} data-testid="resend-unsent" onClick={() => { setBusy(true); void board.resendUnsent().finally(() => setBusy(false)); }}>
        再送信
      </button>
    </div>
  );
}
