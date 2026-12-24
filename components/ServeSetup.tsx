'use client';

import { canSetOrder, canSetReceiver, other, setReceiver, setServeOrder, type MatchState, type PIdx, type Side, type Toss } from '@/lib/tennisEngine';

const pname = (st: Pick<MatchState, 'names'>, side: Side, i: number) => {
  const n = st.names[side].players[i];
  return `${side}${i + 1}${n ? `:${n}` : ''}`;
};
const single = (st: Pick<MatchState, 'names'>, side: Side) => st.names[side].players.filter(Boolean).length === 1;

/** 試合前: ペアごとの最初のサーバー(1番手)選択 */
export function OrderPicker({ names, value, onChange }: { names: MatchState['names']; value: Record<Side, PIdx>; onChange(side: Side, v: PIdx): void }) {
  const st = { names };
  return (
    <fieldset className="space-y-2">
      <legend className="label">各ペアの最初のサーバー(ペア内のサーブ順)</legend>
      {(['A', 'B'] as const).filter((s) => !single(st, s)).map((s) => (
        <div key={s} className="flex items-center gap-2" role="radiogroup" aria-label={`${s}ペアの最初のサーバー`}>
          <span className="w-8 text-sm font-bold">{s}</span>
          {([0, 1] as const).map((i) => (
            <button key={i} type="button" data-testid={`order-${s}-${i + 1}`} aria-pressed={value[s] === i} onClick={() => onChange(s, i)}
              className={`flex min-h-[44px] flex-1 items-center justify-center rounded-lg border px-2 text-sm font-bold ${value[s] === i ? 'border-brand bg-brand-light text-brand-dark' : 'border-slate-300 bg-white text-slate-600'}`}>
              {pname(st, s, i)}
            </button>
          ))}
        </div>
      ))}
    </fieldset>
  );
}

/** 試合中: サーブ順(1番手)とそのゲームのレシーバー指定。ロック済みは変更不可 */
export function ServeSetup({ st, onToss }: { st: MatchState; onToss(t: Toss): void }) {
  if (st.finished) return null;
  const c = st.current;
  const recvSides: Side[] = c.isFinal ? ['A', 'B'] : [other(c.server)];
  const recvOk = canSetReceiver(st);
  return (
    <section className="space-y-2 rounded-xl border border-slate-200 bg-white p-3" data-testid="serve-setup">
      <h3 className="text-sm font-bold">サーブ順・レシーバー</h3>
      <div className="space-y-1">
        <p className="text-xs font-semibold text-slate-600">ペア内の最初のサーバー(そのペアの最初のサーブ開始後はロック)</p>
        {(['A', 'B'] as const).filter((s) => !single(st, s)).map((s) => {
          const ok = canSetOrder(st, s);
          return (
            <div key={s} className="flex items-center gap-2">
              <span className="w-12 text-sm font-bold">{s}{ok ? '' : ' 🔒'}</span>
              {([0, 1] as const).map((i) => (
                <button key={i} type="button" disabled={!ok} data-testid={`live-order-${s}-${i + 1}`} aria-pressed={st.serveOrder[s] === i}
                  onClick={() => { const t = setServeOrder(st, s, i); if (t) onToss(t); }}
                  className={`min-h-[40px] flex-1 rounded-lg border px-2 text-xs font-bold disabled:opacity-60 ${st.serveOrder[s] === i ? 'border-brand bg-brand-light text-brand-dark' : 'border-slate-300 bg-white text-slate-600'}`}>
                  {pname(st, s, i)}
                </button>
              ))}
            </div>
          );
        })}
      </div>
      <div className="space-y-1">
        <p className="text-xs font-semibold text-slate-600">第{c.no}ゲームのレシーバー(デュースサイドを受ける選手。1点目以降はロック。未指定は{recvSides.map((s) => `${s}1`).join('/')})</p>
        {recvSides.filter((s) => !single(st, s)).map((s) => (
          <div key={s} className="flex items-center gap-2">
            <span className="w-12 text-sm font-bold">{s}{recvOk ? '' : ' 🔒'}</span>
            {([0, 1] as const).map((i) => (
              <button key={i} type="button" disabled={!recvOk} data-testid={`recv-${s}-${i + 1}`} aria-pressed={c.recvFirst[s] === i}
                onClick={() => { const t = setReceiver(st, s, i); if (t) onToss(t); }}
                className={`min-h-[40px] flex-1 rounded-lg border px-2 text-xs font-bold disabled:opacity-60 ${c.recvFirst[s] === i ? 'border-brand bg-brand-light text-brand-dark' : 'border-slate-300 bg-white text-slate-600'}`}>
                {pname(st, s, i)}{c.recvFirst[s] === i && !c.recvExplicit[s] ? '(既定)' : ''}
              </button>
            ))}
          </div>
        ))}
      </div>
    </section>
  );
}
