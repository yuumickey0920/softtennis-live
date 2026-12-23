'use client';

import type { OrderPayload, SlotSpec } from '@/lib/orders';

export interface OrderHeader {
  category: string; // 男 / 女 / ''
  no: number | string | null;
  team: string;
  round: string; // 例: 2(第〇回戦の数字だけ or ラベル)
  opponent: string;
  hm: string; // 提出時刻 HH:MM
}

/** ソフトテニスオーダー票(本部提出用)の様式。プレビューとA4印刷の両方に使う */
export function OrderSheet({ head, specs, payload, className = '' }: { head: OrderHeader; specs: SlotSpec[]; payload: OrderPayload | null; className?: string }) {
  const sel = (g: string) => (head.category.includes(g) ? 'rounded-full border-2 border-black px-1' : 'px-1');
  return (
    <div className={`sheet-a4 mx-auto w-full max-w-[210mm] p-6 text-[13px] ${className}`} data-testid="order-sheet">
      <h2 className="text-center text-2xl font-bold tracking-wide">ソフトテニスオーダー票(本部提出用)</h2>
      <div className="mt-4 flex items-stretch gap-3">
        <div className="bx w-28">
          <p className="border-b border-black px-1 text-xs">種別(男・女)</p>
          <p className="grid h-12 place-items-center text-lg font-bold"><span><span className={sel('男')}>男</span>・<span className={sel('女')}>女</span></span></p>
        </div>
        <div className="bx flex-1">
          <div className="flex border-b border-black text-xs"><span className="w-16 border-r border-black px-1">No.</span><span className="flex-1 text-center">チーム名</span></div>
          <div className="flex h-12"><span className="grid w-16 place-items-center border-r border-black text-lg font-bold">{head.no ?? ''}</span><span className="grid flex-1 place-items-center px-2 text-lg font-bold">{head.team}</span></div>
        </div>
      </div>
      <div className="mt-5 flex items-end gap-4">
        <p className="border-b-2 border-black px-2 text-2xl">第 <b className="px-4">{head.round}</b> 回戦</p>
        <div className="flex-1 space-y-1 text-xs">
          <p className="flex items-center gap-2 border-b border-black pb-0.5"><span className="inline-block h-3.5 w-3.5 border border-black text-center leading-3">{head.hm ? '✓' : ''}</span>オーダー票提出時間<span className="ml-auto pr-6 font-mono text-base font-bold">{head.hm || '　:　'}</span></p>
          <p className="flex items-center gap-2 border-b border-black pb-0.5"><span className="inline-block h-3.5 w-3.5 border border-black" />対戦相手決定後10分以内に提出</p>
        </div>
      </div>
      <p className="mt-5 border-b-4 border-double border-black pb-1 text-2xl">対 <b className="px-6">{head.opponent}</b> 戦用</p>

      <table className="mt-5 w-full border-collapse border border-black">
        <tbody>
          {specs.map((sp) => {
            const sl = payload?.slots[sp.no - 1];
            const cell = (i: number) => {
              const off = sp.kind === 'S' && i === 1;
              return (
                <td key={i} className={`bx h-20 w-[45%] align-top ${off ? 'bg-slate-100' : ''}`}>
                  <p className="border-b border-slate-300 px-1 text-[9px] leading-3 text-slate-600">ふりがな {sl?.kana?.[i] ?? ''}</p>
                  <p className="px-2 pt-2 text-lg font-bold">{off ? '' : sl?.names?.[i] ?? ''}</p>
                </td>
              );
            };
            return (
              <tr key={sp.no}>
                <td className="bx w-[10%] text-center text-lg"><div>{sp.no}</div><div className="text-[9px] text-slate-500">{sp.kind === 'S' ? 'S' : 'D'}{sp.optional ? '(任意)' : ''}</div></td>
                {cell(0)}
                {cell(1)}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
