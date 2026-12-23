'use client';

import type { Entry, Match, Tournament } from '@/lib/types';
import { gameServer, gamesToWin, isRetire, type Side } from '@/lib/tennisEngine';
import { fmtDate } from '@/lib/format';
import { matchResultText, roundTitle, type EntryMap } from '@/lib/matchOps';

interface Props {
  tournament: Pick<Tournament, 'name' | 'held_on' | 'venues' | 'game_format'>;
  match: Match;
  entries: EntryMap;
  /** 印刷ボタンを出す */
  printable?: boolean;
}

const Check = ({ on, label }: { on: boolean; label: string }) => (
  <span className="mr-3 inline-flex items-center gap-1">
    <span className={`inline-grid h-4 w-4 place-items-center border border-slate-700 text-[11px] leading-none ${on ? 'font-extrabold' : ''}`}>{on ? '✓' : ''}</span>
    {label}
  </span>
);

const th = 'border border-slate-400 bg-slate-100 px-2 py-1 text-xs font-bold';
const td = 'border border-slate-400 px-2 py-1';

/** 公式採点票(閲覧専用表示)。運営画面・公開中ゲストサイトの両方で使う。 */
export function Scoresheet({ tournament: t, match: m, entries, printable }: Props) {
  const fromPair = (pr: Match['pair_a']): Entry | undefined => (pr ? ({ name: pr.pair, affiliation: pr.affiliation ?? '', players: pr.players } as Entry) : undefined);
  const eA: Entry | undefined = fromPair(m.pair_a) ?? (m.entry_a ? entries.get(m.entry_a) : undefined);
  const eB: Entry | undefined = fromPair(m.pair_b) ?? (m.entry_b ? entries.get(m.entry_b) : undefined);
  const venue = t.venues.find((v) => v.id === m.venue_id);
  const w = gamesToWin(m.game_format);
  const finalIdx = 2 * (w - 1);
  const cols = Array.from({ length: m.game_format }, (_, i) => i);
  const inProgress = m.status === 'live' || m.status === 'review';
  const winnerSide: Side | null = m.winner_entry_id ? (m.winner_entry_id === m.entry_a ? 'A' : m.winner_entry_id === m.entry_b ? 'B' : null) : null;
  const cat = m.category.trim();
  const other_cat = cat && cat !== '男' && cat !== '女';

  const player = (side: Side, e: Entry | undefined) => (
    <tr>
      <th className={th}>プレイヤー{side}</th>
      <td className={td}>{e?.affiliation || '　'}</td>
      <td className={td}>{e ? (e.players.length ? e.players.join('・') : e.name) : '未定'}</td>
      <td className={`${td} text-center`}>{m.side_pair === side ? '◎' : ''}</td>
      <td className={`${td} text-center`}>{m.first_server === side ? 'S' : m.first_server ? 'R' : ''}</td>
    </tr>
  );

  // 各ゲームの S/R と スコア
  const cell = (side: Side, i: number) => {
    const g = m.games[i];
    const server = m.first_server ? gameServer(m.first_server, i + 1) : null;
    const sr = server ? (server === side ? 'S' : 'R') : '';
    const isCurrent = !g && inProgress && i === m.games.length;
    let score = '';
    if (g) score = String(side === 'A' ? g.a : g.b);
    else if (isCurrent) score = String(side === 'A' ? m.points_a : m.points_b);
    const showSR = sr && (g || isCurrent || m.status !== 'done');
    return (
      <td key={i} className={`${td} h-12 w-12 text-center align-middle ${i === finalIdx ? 'bg-amber-50' : ''}`}>
        <div className="flex flex-col items-center leading-tight">
          <span className="text-[10px] font-bold text-slate-500">{showSR ? (i === finalIdx ? `${sr}※` : sr) : ''}</span>
          <span className={`text-lg font-extrabold tabular-nums ${isCurrent ? 'italic text-slate-500' : ''} ${g && g.winner === side ? 'underline decoration-2' : ''}`}>{score}</span>
        </div>
      </td>
    );
  };

  const printIt = () => {
    document.body.classList.add('sheet-print');
    const done = () => {
      document.body.classList.remove('sheet-print');
      window.removeEventListener('afterprint', done);
    };
    window.addEventListener('afterprint', done);
    window.print();
  };

  return (
    <section aria-label="公式採点票" className="sheet-print-target rounded-xl border border-slate-300 bg-white p-3 text-sm text-slate-900">
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-base font-extrabold">採点票</h3>
        {printable && <button className="btn btn-sm no-print" onClick={printIt}>印刷</button>}
      </div>
      <p className="mb-2 break-words text-sm font-bold">{t.name}</p>

      <div className="mb-2 grid grid-cols-2 gap-x-3 gap-y-1 text-sm sm:grid-cols-4">
        <div><span className="text-xs text-slate-500">種別 </span><Check on={cat === '男'} label="男" /><Check on={cat === '女'} label="女" />{other_cat && <b>{cat}</b>}</div>
        <div><span className="text-xs text-slate-500">コート </span><b>{m.court_no ? `第${m.court_no}コート` : '未定'}</b>{venue && <span className="text-xs text-slate-500">({venue.name})</span>}</div>
        <div><span className="text-xs text-slate-500">回戦 </span><b>第{m.round_no}回戦</b>{m.round_label && m.round_label !== `第${m.round_no}回戦` && <span className="text-xs text-slate-500">({roundTitle(m)})</span>}</div>
        <div><span className="text-xs text-slate-500">開催日 </span><b>{fmtDate(t.held_on)}</b></div>
      </div>

      <div className="overflow-x-auto">
        <table className="mb-2 w-full min-w-[420px] border-collapse">
          <thead>
            <tr>
              <th className={th}></th>
              <th className={th}>所属</th>
              <th className={th}>氏名</th>
              <th className={th}>サイド選択ペア</th>
              <th className={th}>最初のサーブ</th>
            </tr>
          </thead>
          <tbody>
            {player('A', eA)}
            {player('B', eB)}
          </tbody>
        </table>

        <table className="mb-2 border-collapse">
          <thead>
            <tr>
              <th className={th}>ゲーム</th>
              {cols.map((i) => (
                <th key={i} className={`${th} ${i === finalIdx ? 'bg-amber-100' : ''}`}>{i === finalIdx ? 'F' : i + 1}</th>
              ))}
              <th className={th}>カウント</th>
            </tr>
          </thead>
          <tbody>
            {(['A', 'B'] as const).map((side) => (
              <tr key={side}>
                <th className={th}>{side}{side === 'A' ? '(' + (eA?.name ?? '未定') + ')' : '(' + (eB?.name ?? '未定') + ')'}</th>
                {cols.map((i) => cell(side, i))}
                <td className={`${td} w-14 text-center text-xl font-extrabold tabular-nums`}>{side === 'A' ? m.games_a : m.games_b}{m.status === 'done' && isRetire(m.finish_reason) && winnerSide !== side ? <span className="ml-1 rounded bg-red-600 px-1 align-middle text-[11px] text-white">R</span> : ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mb-2 text-[11px] text-slate-500">S=サーブ R=レシーブ(トスから自動計算) / F=ファイナルゲーム({m.final_points}ポイント先取)※ファイナルは2ポイントごとにサーブ交代 / 下線=ゲーム勝者</p>

      <table className="mb-2 w-full border-collapse">
        <tbody>
          <tr>
            <th className={th}>結果</th>
            <td className={`${td} font-bold`}>{m.status === 'done' || m.status === 'review' ? matchResultText(m) : '―'}</td>
            <th className={th}>勝者</th>
            <td className={td}>{winnerSide ? (winnerSide === 'A' ? eA?.name : eB?.name) : '―'}</td>
            <th className={th}>勝者No</th>
            <td className={td}>{m.winner_no || '　'}</td>
            <th className={th}>サイン確認</th>
            <td className={`${td} text-center`}>{m.sign_confirmed ? '☑ 済' : '☐'}</td>
          </tr>
        </tbody>
      </table>

      <div className="mb-2 grid gap-2 sm:grid-cols-2">
        <table className="w-full border-collapse">
          <thead><tr><th className={th} colSpan={3}>警告(Y=イエロー / R=レッド)</th></tr></thead>
          <tbody>
            {m.warnings.length === 0 && <tr><td className={`${td} text-center text-slate-400`} colSpan={3}>なし</td></tr>}
            {m.warnings.map((x, i) => (
              <tr key={i}>
                <td className={`${td} w-12 text-center font-bold`}>{x.side}</td>
                <td className={`${td} w-12 text-center font-extrabold ${x.card === 'R' ? 'text-red-600' : 'text-amber-600'}`}>{x.card}</td>
                <td className={td}>{x.note}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <table className="w-full border-collapse">
          <thead><tr><th className={th} colSpan={2}>タイム</th></tr></thead>
          <tbody>
            {m.timeouts.length === 0 && <tr><td className={`${td} text-center text-slate-400`} colSpan={2}>なし</td></tr>}
            {m.timeouts.map((x, i) => (
              <tr key={i}>
                <td className={`${td} w-12 text-center font-bold`}>{x.side}</td>
                <td className={td}>{x.note}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <table className="w-full border-collapse">
        <tbody>
          <tr>
            <th className={th}>正審</th><td className={td}>{m.chief_umpire || '　'}</td>
            <th className={th}>副審</th><td className={td}>{m.assistant_umpire || '　'}</td>
            <th className={th}>線審</th><td className={td}>{m.line_umpire || '　'}</td>
          </tr>
          <tr>
            <th className={th}>開始時刻</th><td className={td}>{m.start_time || '　'}</td>
            <th className={th}>終了時刻</th><td className={td}>{m.end_time || '　'}</td>
            <th className={th}>入力方式</th><td className={td}>{m.input_mode === 'umpire' ? '審判' : m.input_mode === 'hq' ? '本部' : '選手送信'}</td>
          </tr>
        </tbody>
      </table>
    </section>
  );
}
