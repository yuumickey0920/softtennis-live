'use client';

import { createContext, useContext } from 'react';
import { affLabel, affStyle } from '@/lib/practice';

/** 練習試合モードの所属表示設定。Provider の外(公式大会)では何も変えない */
export const PracticeCtx = createContext<{ on: boolean; home?: string }>({ on: false });
export const usePractice = (): { on: boolean; home?: string } => useContext(PracticeCtx) as { on: boolean; home?: string };

/** 所属(学校・チーム)のバッジ。自校は緑、他校は名前ごとの色 */
export function AffBadge({ aff, home, className = '' }: { aff: string; home?: string; className?: string }) {
  if (!aff.trim()) return null;
  const s = affStyle(aff, home);
  return (
    <span data-testid="aff-badge" data-aff={aff} className={`inline-flex max-w-full items-center truncate rounded-full border px-1.5 py-px text-[10px] font-bold leading-4 ${s.bg} ${s.text} ${s.border} ${className}`}>
      {affLabel(aff, home)}
    </span>
  );
}
