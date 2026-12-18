'use client';

import { useCallback, useEffect, useState } from 'react';
import { Logo } from './Logo';
import {
  getPass, opChangePass, opDelete, opLogin, opMatches, opNoticeDelete, opNoticeSave, opOverview, opResetMatch,
  opResetPasscode, opSetSuspended, opUpdateTournament, operatorAvailable, setPass,
  type OpMatch, type OpNotice, type OpOverview, type OpTournament,
} from '@/lib/operator';

type Tab = 'overview' | 'orgs' | 'notices' | 'log' | 'settings';
const TABS: [Tab, string][] = [['overview', '概要'], ['orgs', '連盟・大会'], ['notices', 'お知らせ配信'], ['log', '操作ログ'], ['settings', '設定']];
const KIND: Record<string, string> = { singles: 'シングルス', doubles: 'ダブルス', team: '団体戦' };
const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function OperatorConsole() {
  const [authed, setAuthed] = useState(false);
  const [pass, setPassIn] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [data, setData] = useState<OpOverview | null>(null);
  const [tab, setTab] = useState<Tab>('overview');
  const [flash, setFlash] = useState('');

  const load = useCallback(async () => {
    try {
      setData(await opOverview());
      setErr('');
    } catch (e) {
      setErr(msg(e));
    }
  }, []);

  useEffect(() => {
    if (operatorAvailable && getPass()) {
      void opOverview().then((d) => { setData(d); setAuthed(true); }).catch(() => setPass(''));
    }
  }, []);

  const login = async () => {
    setBusy(true);
    setErr('');
    try {
      await opLogin(pass);
      setPass(pass);
      setPassIn('');
      setAuthed(true);
      await load();
    } catch (e) {
      setErr(msg(e));
    } finally {
      setBusy(false);
    }
  };
  const logout = () => { setPass(''); setAuthed(false); setData(null); };
  /** 操作を実行して再読み込み */
  const act = async (fn: () => Promise<unknown>, done: string) => {
    try {
      await fn();
      setFlash(done);
      await load();
    } catch (e) {
      setErr(msg(e));
    }
  };

  if (!operatorAvailable) {
    return (
      <main className="mx-auto grid min-h-screen max-w-md place-items-center px-4">
        <div className="card text-center text-sm text-slate-600">運営者管理画面は Supabase に接続している環境でのみ利用できます。</div>
      </main>
    );
  }

  if (!authed) {
    return (
      <main className="mx-auto grid min-h-screen max-w-sm place-items-center px-4">
        <form className="card w-full space-y-3" onSubmit={(e) => { e.preventDefault(); void login(); }}>
          <div className="flex items-center gap-2"><Logo size={32} /><p className="font-extrabold text-brand-dark">サービス運営者</p></div>
          <label className="block text-sm font-semibold">合言葉
            <input className="input mt-1" type="password" autoComplete="off" value={pass} onChange={(e) => setPassIn(e.target.value)} aria-label="運営者の合言葉" />
          </label>
          {err && <p className="text-sm text-red-600" role="alert">{err}</p>}
          <button className="btn btn-primary w-full" disabled={busy || !pass}>入る</button>
        </form>
      </main>
    );
  }

  return (
    <div className="min-h-screen">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-2"><Logo size={32} /><p className="font-extrabold text-brand-dark">スグライブ 運営者</p></div>
          <button className="btn btn-sm" onClick={logout}>ログアウト</button>
        </div>
        <nav className="mx-auto flex max-w-5xl gap-1 overflow-x-auto px-4" aria-label="運営者メニュー">
          {TABS.map(([k, l]) => (
            <button key={k} onClick={() => setTab(k)} className={`whitespace-nowrap border-b-2 px-3 py-2 text-sm font-semibold ${tab === k ? 'border-brand text-brand-dark' : 'border-transparent text-slate-500'}`}>{l}</button>
          ))}
        </nav>
      </header>
      <main className="mx-auto max-w-5xl space-y-4 px-4 py-6">
        {err && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">{err}</p>}
        {flash && <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700" role="status">{flash}</p>}
        {!data ? <p className="text-slate-500">読み込み中…</p> : (
          <>
            {tab === 'overview' && <Overview d={data} />}
            {tab === 'orgs' && <Orgs d={data} act={act} />}
            {tab === 'notices' && <Notices d={data} act={act} />}
            {tab === 'log' && <Log d={data} />}
            {tab === 'settings' && <Settings act={act} onChanged={logout} />}
          </>
        )}
      </main>
    </div>
  );
}

type Act = (fn: () => Promise<unknown>, done: string) => Promise<void>;

function Overview({ d }: { d: OpOverview }) {
  const s = d.stats;
  const items: [string, number][] = [['連盟', s.orgs], ['大会', s.tournaments], ['公開中の大会', s.published], ['参加者(組)', s.entries], ['試合', s.matches], ['進行中の試合', s.live]];
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3" data-testid="op-stats">
      {items.map(([l, n]) => (
        <div key={l} className="card text-center"><p className="text-3xl font-extrabold text-brand-dark">{n}</p><p className="text-xs text-slate-500">{l}</p></div>
      ))}
    </div>
  );
}

function Orgs({ d, act }: { d: OpOverview; act: Act }) {
  const [open, setOpen] = useState<string | null>(null);
  const confirmDel = (what: string) => window.confirm(`${what}を完全に削除します。元に戻せません。よろしいですか?`);
  return (
    <div className="space-y-3">
      {d.orgs.map((o) => {
        const ts = d.tournaments.filter((t) => t.org_id === o.id);
        return (
          <section key={o.id} className="card space-y-2" data-testid="op-org">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="font-bold">{o.name || '(名称なし)'} {o.suspended && <span className="badge badge-draft">停止中</span>}</p>
                <p className="truncate text-xs text-slate-500">{o.owner_email ?? '-'} ・ 大会 {o.tournaments} ・ メンバー {o.members}</p>
              </div>
              <div className="flex gap-2">
                <button className="btn btn-sm" onClick={() => void act(() => opSetSuspended('org', o.id, !o.suspended), o.suspended ? '再開しました' : '停止しました')}>{o.suspended ? '再開' : '停止'}</button>
                <button className="btn btn-sm btn-danger" onClick={() => confirmDel(`連盟「${o.name}」と全ての大会データ`) && void act(() => opDelete('org', o.id), '連盟を削除しました')}>削除</button>
              </div>
            </div>
            {ts.map((t) => (
              <div key={t.id} className="rounded-lg border border-slate-200 p-2 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button className="min-w-0 text-left" onClick={() => setOpen(open === t.id ? null : t.id)} aria-expanded={open === t.id}>
                    <p className="truncate font-semibold">{t.name}</p>
                    <p className="text-xs text-slate-500">{t.held_on ?? '日付未定'} ・ {KIND[t.kind] ?? t.kind} ・ 参加 {t.entries} ・ 試合 {t.done}/{t.matches}
                      {t.published && !t.archived ? ' ・ 公開中' : ' ・ 非公開'}{t.archived ? ' ・ 保管' : ''}{t.suspended ? ' ・ 停止中' : ''}</p>
                  </button>
                  <button className="btn btn-sm" onClick={() => void act(() => opSetSuspended('tournament', t.id, !t.suspended), t.suspended ? '大会を再開しました' : '大会を停止しました')}>{t.suspended ? '再開' : '停止'}</button>
                </div>
                {open === t.id && <TournamentTools t={t} act={act} confirmDel={confirmDel} />}
              </div>
            ))}
          </section>
        );
      })}
    </div>
  );
}

function TournamentTools({ t, act, confirmDel }: { t: OpTournament; act: Act; confirmDel: (w: string) => boolean }) {
  const [name, setName] = useState(t.name);
  const [matches, setMatches] = useState<OpMatch[] | null>(null);
  useEffect(() => {
    void opMatches(t.id).then((r) => setMatches(r.matches)).catch(() => setMatches([]));
  }, [t.id, t.done]);
  return (
    <div className="mt-2 space-y-2 border-t border-slate-100 pt-2" data-testid="op-tournament-tools">
      <div className="flex gap-2">
        <input className="input" value={name} onChange={(e) => setName(e.target.value)} aria-label="大会名" />
        <button className="btn btn-primary btn-sm" onClick={() => void act(() => opUpdateTournament(t.id, name, t.published, t.archived), '大会名を更新しました')}>保存</button>
      </div>
      <div className="flex flex-wrap gap-2">
        <button className="btn btn-sm" onClick={() => void act(() => opUpdateTournament(t.id, t.name, !t.published, t.archived), t.published ? '非公開にしました' : '公開にしました')}>{t.published ? '非公開にする' : '公開する'}</button>
        <button className="btn btn-sm" onClick={() => void act(() => opUpdateTournament(t.id, t.name, t.published, !t.archived), t.archived ? '保管を解除しました' : '保管しました')}>{t.archived ? '保管を解除' : '保管する'}</button>
        <button className="btn btn-sm" onClick={() => window.confirm('大会の合言葉を 1234 に戻します。よろしいですか?') && void act(() => opResetPasscode(t.id), '合言葉を 1234 に戻しました')}>合言葉を1234に戻す</button>
        <button className="btn btn-sm btn-danger" onClick={() => confirmDel(`大会「${t.name}」`) && void act(() => opDelete('tournament', t.id), '大会を削除しました')}>大会を削除</button>
      </div>
      <div className="max-h-64 overflow-y-auto rounded-lg border border-slate-100">
        {matches === null ? <p className="p-2 text-xs text-slate-500">読み込み中…</p> : matches.length === 0 ? <p className="p-2 text-xs text-slate-500">試合はありません</p> : matches.map((m) => (
          <div key={m.id} className="flex items-center justify-between gap-2 border-b border-slate-100 px-2 py-1 text-xs last:border-0">
            <span className="min-w-0 truncate">{m.round_label ?? ''} {m.a ?? '未定'} vs {m.b ?? '未定'} ({m.games_a}-{m.games_b}) [{m.status}]</span>
            <span className="flex shrink-0 gap-1">
              <button className="btn btn-sm" onClick={() => window.confirm('この試合の結果を消して未開始に戻します。よろしいですか?') && void act(() => opResetMatch(m.id).then(() => opMatches(t.id).then((r) => setMatches(r.matches))), '試合をリセットしました')}>結果リセット</button>
              <button className="btn btn-sm btn-danger" onClick={() => confirmDel('この試合') && void act(() => opDelete('match', m.id).then(() => opMatches(t.id).then((r) => setMatches(r.matches))), '試合を削除しました')}>削除</button>
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

function Notices({ d, act }: { d: OpOverview; act: Act }) {
  const [kind, setKind] = useState<OpNotice['kind']>('info');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  return (
    <div className="space-y-3">
      <section className="card space-y-2">
        <p className="font-bold">全体のお知らせを配信</p>
        <p className="text-xs text-slate-500">ゲストサイトのホームと各連盟の運営画面の上部に表示されます。</p>
        <select className="input" value={kind} onChange={(e) => setKind(e.target.value as OpNotice['kind'])} aria-label="種類">
          <option value="info">お知らせ</option><option value="warn">注意</option><option value="urgent">重要</option>
        </select>
        <input className="input" placeholder="タイトル" value={title} onChange={(e) => setTitle(e.target.value)} aria-label="お知らせタイトル" />
        <textarea className="input" rows={3} placeholder="本文(任意)" value={body} onChange={(e) => setBody(e.target.value)} aria-label="お知らせ本文" />
        <button className="btn btn-primary" disabled={!title.trim()} onClick={() => void act(async () => { await opNoticeSave({ kind, title: title.trim(), body, active: true }); setTitle(''); setBody(''); }, '配信しました')}>配信する</button>
      </section>
      {d.notices.map((n) => (
        <div key={n.id} className="card flex flex-wrap items-center justify-between gap-2" data-testid="op-notice">
          <div className="min-w-0"><p className="font-semibold">{n.title} {!n.active && <span className="badge badge-draft">停止中</span>}</p><p className="truncate text-xs text-slate-500">{n.body}</p></div>
          <div className="flex gap-2">
            <button className="btn btn-sm" onClick={() => void act(() => opNoticeSave({ ...n, active: !n.active }), n.active ? '配信を止めました' : '配信を再開しました')}>{n.active ? '配信停止' : '再開'}</button>
            <button className="btn btn-sm btn-danger" onClick={() => window.confirm('このお知らせを削除しますか?') && void act(() => opNoticeDelete(n.id), '削除しました')}>削除</button>
          </div>
        </div>
      ))}
    </div>
  );
}

const ACTIONS: Record<string, string> = {
  suspend: '停止', resume: '再開', update_tournament: '大会更新', reset_match: '試合リセット', reset_passcode: '合言葉リセット',
  delete_org: '連盟削除', delete_tournament: '大会削除', delete_match: '試合削除', notice_save: 'お知らせ保存', notice_delete: 'お知らせ削除', change_pass: '運営者合言葉変更',
};
function Log({ d }: { d: OpOverview }) {
  return (
    <div className="card divide-y divide-slate-100 text-sm">
      {d.log.length === 0 && <p className="text-slate-500">操作ログはまだありません</p>}
      {d.log.map((l) => (
        <div key={l.id} className="flex flex-wrap gap-x-3 py-1.5"><span className="text-xs text-slate-500">{new Date(l.at).toLocaleString('ja-JP')}</span><span className="font-semibold">{ACTIONS[l.action] ?? l.action}</span><span className="truncate text-xs text-slate-500">{l.target} {l.detail}</span></div>
      ))}
    </div>
  );
}

function Settings({ act, onChanged }: { act: Act; onChanged: () => void }) {
  const [np, setNp] = useState('');
  return (
    <section className="card max-w-md space-y-2">
      <p className="font-bold">運営者の合言葉を変更</p>
      <p className="text-xs text-slate-500">10文字以上。連盟のパスワードとは別のものにしてください。変更後は再ログインになります。</p>
      <input className="input" type="password" autoComplete="new-password" value={np} onChange={(e) => setNp(e.target.value)} aria-label="新しい合言葉" />
      <button className="btn btn-primary" disabled={np.length < 10} onClick={() => void act(async () => { await opChangePass(np); setNp(''); onChanged(); }, '変更しました')}>変更する</button>
    </section>
  );
}
