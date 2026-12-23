'use client';

import { RChip } from './MatchCard';
import { useMemo } from 'react';
import { layoutBracket } from '@/lib/bracketLayout';
import { affOfSide, nameOfSide, type EntryMap } from '@/lib/matchOps';
import type { Match } from '@/lib/types';

/** トーナメント表1枚(whole=左右両翼から中央の決勝 / round=指定ラウンドから決勝へ) */
export function BracketView({ matches, map, mode, startRound, scale, onOpen }: { matches: Match[]; map: EntryMap; mode: 'whole' | 'round'; startRound?: number; scale: number; onOpen(m: Match): void }) {
  const L = useMemo(() => layoutBracket(matches, { mode, startRound }), [matches, mode, startRound]);
  if (L.nodes.length === 0) return <p className="text-sm text-slate-500">試合がありません。</p>;
  const hh = 22;
  const rowCls = (win: boolean) => `flex items-center gap-1 px-1.5 ${win ? 'font-extrabold' : ''}`;
  return (
    <div style={{ width: (L.width + 8) * scale, height: (L.height + hh + 8) * scale }} data-testid="bracket">
      <div style={{ width: L.width + 8, height: L.height + hh + 8, transform: `scale(${scale})`, transformOrigin: 'top left', position: 'relative' }}>
        {L.headers.map((h, i) => (
          <div key={i} className="absolute text-center text-[11px] font-bold text-slate-500" style={{ left: h.x, top: 0, width: L.cardW }}>{h.label}</div>
        ))}
        <svg className="absolute left-0" style={{ top: hh }} width={L.width + 8} height={L.height + 8} aria-hidden>
          {L.lines.map((pts, i) => !L.winLines[i] && <polyline key={i} points={pts.map((p) => p.join(',')).join(' ')} fill="none" stroke="#94a3b8" strokeWidth={1.5} />)}
          {/* 勝ち上がった側を赤線で辿る(灰色の線の上に重ねる) */}
          {L.lines.map((pts, i) => L.winLines[i] && <polyline key={`w${i}`} data-win="1" points={pts.map((p) => p.join(',')).join(' ')} fill="none" stroke="#e11d48" strokeWidth={3} strokeLinejoin="round" />)}
        </svg>
        {L.nodes.map((n) => {
          const m = n.m;
          const winA = m.status === 'done' && !!m.winner_entry_id && m.winner_entry_id === m.entry_a;
          const winB = m.status === 'done' && !!m.winner_entry_id && m.winner_entry_id === m.entry_b;
          const row = (side: 'A' | 'B', win: boolean, pos: number | null, games: number) => (
            <div className={rowCls(win)} style={{ height: L.cardH / 2 }}>
              {pos !== null && <span className="w-5 shrink-0 text-[10px] text-slate-400">{pos}</span>}
              <span className="min-w-0 flex-1 truncate text-xs" title={affOfSide(m, side, map)}>{nameOfSide(m, side, map)}</span>
              <RChip m={m} win={win} />
              {m.status !== 'wait' && m.status !== 'calling' && !m.bye && <span className={`w-4 text-center text-xs font-extrabold tabular-nums ${win ? 'text-red-600' : ''}`}>{games}</span>}
            </div>
          );
          if (m.bye) {
            // BYE(不戦勝)は「BYE」を出さず、シード選手だけを単独の枠で表示して、そのまま次の試合へ線をつなぐ
            const side = m.entry_a ? 'A' : 'B';
            const h = L.cardH / 2;
            return (
              <button
                key={m.id}
                onClick={() => onOpen(m)}
                aria-label={`${nameOfSide(m, side, map)}(シード)`}
                data-testid="bracket-single"
                className="absolute overflow-hidden rounded-md border border-slate-300 bg-white text-left shadow-sm hover:border-brand"
                style={{ left: n.x, top: hh + n.y - h / 2, width: L.cardW, height: h }}
              >
                <div className="flex h-full items-center gap-1 px-1.5 font-extrabold">
                  {(side === 'A' ? n.posA : n.posB) !== null && <span className="w-5 shrink-0 text-[10px] font-normal text-slate-400">{side === 'A' ? n.posA : n.posB}</span>}
                  <span className="min-w-0 flex-1 truncate text-xs" title={affOfSide(m, side, map)}>{nameOfSide(m, side, map)}</span>
                </div>
              </button>
            );
          }
          return (
            <button
              key={m.id}
              onClick={() => onOpen(m)}
              aria-label={`${nameOfSide(m, 'A', map)} 対 ${nameOfSide(m, 'B', map)}`}
              className={`absolute overflow-hidden rounded-md border bg-white text-left shadow-sm hover:border-brand ${m.status === 'live' ? 'border-emerald-500 ring-1 ring-emerald-300' : m.bye ? 'border-dashed border-slate-300 opacity-70' : 'border-slate-300'}`}
              style={{ left: n.x, top: hh + n.y - L.cardH / 2, width: L.cardW, height: L.cardH }}
            >
              {row('A', winA, n.posA, m.games_a)}
              <div className="border-t border-slate-100" />
              {row('B', winB, n.posB, m.games_b)}
            </button>
          );
        })}
      </div>
    </div>
  );
}
