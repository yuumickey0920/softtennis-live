'use client';

import { analyze, byGame, fmtRate, type Rate } from '@/lib/analytics';
import { namesOf, nameOfSide, resultTextOf, type EntryMap } from '@/lib/matchOps';
import type { Match } from '@/lib/types';

const A_COLOR = '#0a7a5a';
const B_COLOR = '#d9531e';

function Bar({ label, a, b }: { label: string; a: Rate; b: Rate }) {
  const w = (r: Rate) => `${r.pct ?? 0}%`;
  return (
    <div className="space-y-1">
      <p className="text-xs font-bold text-slate-600">{label}</p>
      {([['A', a, A_COLOR], ['B', b, B_COLOR]] as const).map(([s, r, c]) => (
        <div key={s} className="flex items-center gap-2 text-xs">
          <span className="w-4 font-bold" style={{ color: c }}>{s}</span>
          <div className="h-3 flex-1 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full" style={{ width: w(r), background: c }} /></div>
          <span className="w-32 text-right tabular-nums">{fmtRate(r)}</span>
        </div>
      ))}
    </div>
  );
}

function LineChart({ title, xs, lines, zero }: { title: string; xs: number[]; lines: { name: string; color: string; values: number[] }[]; zero?: boolean }) {
  const W = 360, H = 170, P = { l: 30, r: 10, t: 10, b: 22 };
  const all = lines.flatMap((l) => l.values);
  const min = Math.min(0, ...all), max = Math.max(1, ...all);
  const x = (i: number) => P.l + (xs.length <= 1 ? 0 : (i / (xs.length - 1)) * (W - P.l - P.r));
  const y = (v: number) => P.t + (1 - (v - min) / (max - min || 1)) * (H - P.t - P.b);
  return (
    <figure className="space-y-1">
      <figcaption className="text-xs font-bold text-slate-600">{title}</figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={title}>
        <rect x={P.l} y={P.t} width={W - P.l - P.r} height={H - P.t - P.b} fill="#f8fafc" />
        {zero && <line x1={P.l} x2={W - P.r} y1={y(0)} y2={y(0)} stroke="#94a3b8" strokeDasharray="3 3" />}
        <text x={4} y={y(max) + 4} fontSize="9" fill="#64748b">{max}</text>
        <text x={4} y={y(min) + 4} fontSize="9" fill="#64748b">{min}</text>
        <text x={P.l} y={H - 6} fontSize="9" fill="#64748b">P{xs[0] ?? 1}</text>
        <text x={W - P.r} y={H - 6} fontSize="9" textAnchor="end" fill="#64748b">P{xs[xs.length - 1] ?? 1}</text>
        {lines.map((l) => (
          <polyline key={l.name} fill="none" stroke={l.color} strokeWidth="2" points={l.values.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ')} />
        ))}
      </svg>
      <div className="flex gap-3 text-xs">{lines.map((l) => <span key={l.name} className="flex items-center gap-1"><i className="inline-block h-2 w-4 rounded" style={{ background: l.color }} />{l.name}</span>)}</div>
    </figure>
  );
}

/** アナリティクス詳細: 統計・選手別スタッツ・ポイント推移・得点差推移・全スコア履歴 */
export function AnalyticsView({ m, map }: { m: Match; map: EntryMap }) {
  const names = namesOf(m, map);
  const an = analyze(m.score_log, { A: names.A.players, B: names.B.players });
  const nameA = nameOfSide(m, 'A', map);
  const nameB = nameOfSide(m, 'B', map);
  const groups = byGame(m.score_log);

  return (
    <div className="space-y-4">
      <section className="card space-y-1">
        <h2 className="text-base font-extrabold">試合サマリー</h2>
        <p className="text-sm"><span className="font-bold" style={{ color: A_COLOR }}>A {nameA}</span> <span className="text-slate-400">vs</span> <span className="font-bold" style={{ color: B_COLOR }}>B {nameB}</span></p>
        <p className="text-sm text-slate-600">ゲームカウント {m.games_a}-{m.games_b}{m.status === 'done' ? `(${resultTextOf(m)})` : ''}</p>
        {m.games.length > 0 && <p className="text-xs text-slate-500">{m.games.map((g) => `${g.a}-${g.b}`).join(' / ')}</p>}
      </section>

      {!an.hasData ? (
        <p className="card text-sm text-slate-600">この試合にはポイントごとの履歴がないため、統計・推移グラフは表示できません(本部入力・選手送信の結果、または開始前の試合です)。</p>
      ) : (
        <>
          <section className="card space-y-3">
            <h2 className="text-base font-extrabold">統計データ</h2>
            <Bar label="サーブポイント獲得率" a={an.A.servePts} b={an.B.servePts} />
            <Bar label="レシーブポイント獲得率" a={an.A.receivePts} b={an.B.receivePts} />
            <Bar label="キープゲーム獲得率" a={an.A.keepGames} b={an.B.keepGames} />
            <Bar label="ブレークゲーム獲得率" a={an.A.breakGames} b={an.B.breakGames} />
          </section>

          <section className="card space-y-3">
            <h2 className="text-base font-extrabold">選手別スタッツ</h2>
            {(['A', 'B'] as const).map((s) => (
              <div key={s} className="overflow-x-auto">
                <p className="mb-1 text-sm font-bold" style={{ color: s === 'A' ? A_COLOR : B_COLOR }}>{s === 'A' ? nameA : nameB}</p>
                <table className="w-full min-w-[320px] text-xs">
                  <thead className="bg-slate-100 text-slate-600"><tr><th className="p-1 text-left">選手</th><th className="p-1">サーブポイント獲得率</th><th className="p-1">レシーブポイント獲得率</th><th className="p-1">レシーブ(デュース)</th><th className="p-1">レシーブ(アド)</th></tr></thead>
                  <tbody>
                    <tr className="border-b border-slate-100 font-bold"><td className="p-1">ペア全体</td><td className="p-1 text-center tabular-nums">{fmtRate(an[s].servePts)}</td><td className="p-1 text-center tabular-nums">{fmtRate(an[s].receivePts)}</td><td className="p-1 text-center tabular-nums">{fmtRate(an[s].courts.D.receive)}</td><td className="p-1 text-center tabular-nums">{fmtRate(an[s].courts.A.receive)}</td></tr>
                    {an[s].players.map((p) => (
                      <tr key={p.id} className="border-b border-slate-100"><td className="p-1">{p.id}:{p.name === p.id ? '' : p.name}</td><td className="p-1 text-center tabular-nums">{fmtRate(p.servePts)}</td><td className="p-1 text-center tabular-nums">{fmtRate(p.receivePts)}</td><td className="p-1 text-center tabular-nums">{fmtRate(p.receiveDeuce)}</td><td className="p-1 text-center tabular-nums">{fmtRate(p.receiveAd)}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ))}
            <p className="text-[11px] text-slate-500">審判入力で記録した実際のサーバー・レシーバー(2ポイントごとのペア内交代、ゲームごとのレシーバー指定)から集計しています。以前の形式の履歴は推定値です。</p>
          </section>

          {(an.A.serveDir.cross.total + an.A.serveDir.rcross.total + an.B.serveDir.cross.total + an.B.serveDir.rcross.total > 0) && (
            <section className="card space-y-1" data-testid="serve-dir-stats">
              <h2 className="text-base font-extrabold">サーブ方向別のポイント獲得率</h2>
              <table className="w-full text-center text-xs">
                <thead className="bg-slate-100 text-slate-600"><tr><th className="p-1 text-left">ペア</th><th className="p-1">クロス</th><th className="p-1">逆クロス</th></tr></thead>
                <tbody>
                  {(['A', 'B'] as const).map((s) => <tr key={s} className="border-b border-slate-100"><td className="p-1 text-left font-bold">{s === 'A' ? nameA : nameB}</td><td className="p-1 tabular-nums">{fmtRate(an[s].serveDir.cross)}</td><td className="p-1 tabular-nums">{fmtRate(an[s].serveDir.rcross)}</td></tr>)}
                </tbody>
              </table>
            </section>
          )}

          <section className="card space-y-2">
            <h2 className="text-base font-extrabold">ゲーム別のサーブ・レシーブ</h2>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[420px] text-center text-xs" data-testid="pergame">
                <thead className="bg-slate-100 text-slate-600"><tr><th className="p-1">ゲーム</th><th className="p-1">サービス開始</th><th className="p-1">A サーブ/レシーブ</th><th className="p-1">B サーブ/レシーブ</th></tr></thead>
                <tbody>
                  {an.perGame.map((g) => (
                    <tr key={g.game} className="border-b border-slate-100">
                      <td className="p-1">第{g.game}{g.isFinal ? '(F)' : ''}</td><td className="p-1">{g.server}</td>
                      <td className="p-1 tabular-nums">{fmtRate(g.A.serve)} / {fmtRate(g.A.receive)}</td>
                      <td className="p-1 tabular-nums">{fmtRate(g.B.serve)} / {fmtRate(g.B.receive)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="card space-y-4">
            <h2 className="text-base font-extrabold">ポイント推移</h2>
            <LineChart title="合計ポイント推移(P1, P2, …)" xs={an.series.map((s) => s.n)} lines={[{ name: 'A', color: A_COLOR, values: an.series.map((s) => s.a) }, { name: 'B', color: B_COLOR, values: an.series.map((s) => s.b) }]} />
            <LineChart title="合計得点差推移(A − B)" zero xs={an.series.map((s) => s.n)} lines={[{ name: 'A−B', color: '#334155', values: an.series.map((s) => s.diff) }]} />
          </section>
        </>
      )}

      <section className="card space-y-3">
        <h2 className="text-base font-extrabold">全スコア履歴</h2>
        {groups.length === 0 && m.games.length === 0 && <p className="text-sm text-slate-500">履歴はまだありません。</p>}
        {groups.map((g) => (
          <div key={g.game} className="overflow-x-auto">
            <p className="mb-1 text-xs font-bold text-slate-600">第{g.game}ゲーム{g.isFinal ? '(ファイナル)' : ''}</p>
            <table className="w-full min-w-[360px] text-center text-xs">
              <thead className="bg-slate-100 text-slate-600"><tr><th className="p-1">P</th><th className="p-1">#</th><th className="p-1">A</th><th className="p-1">B</th><th className="p-1 text-left">サーバー → レシーバー</th></tr></thead>
              <tbody>
                {g.points.map((p) => (
                  <tr key={p.n} className="border-b border-slate-100">
                    <td className="p-1 text-slate-500">P{p.n}</td><td className="p-1 text-slate-500">{p.gp}</td>
                    <td className={`p-1 font-bold ${p.scorer === 'A' ? 'text-brand' : ''}`}>{p.scoreA}</td>
                    <td className={`p-1 font-bold ${p.scorer === 'B' ? 'text-accent' : ''}`}>{p.scoreB}</td>
                    <td className="p-1 text-left">{p.serverId ?? p.server}:{p.serverName || p.server} → {p.receiverId ?? p.receiver}:{p.receiverName || p.receiver}{p.court ? `(${p.court === 'D' ? 'デュース' : 'アド'})` : ''}{p.dir ? ` / ${p.dir === 'cross' ? 'クロス' : '逆クロス'}` : ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}
        {groups.length === 0 && m.games.length > 0 && <ul className="text-sm">{m.games.map((g) => <li key={g.no}>第{g.no}ゲーム {g.a}-{g.b}</li>)}</ul>}
      </section>
    </div>
  );
}
