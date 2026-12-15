'use client';

import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { Logo } from './Logo';

const LockCtx = createContext<{ relock(): void } | null>(null);
export const useLock = () => useContext(LockCtx);

const sKey = (id: string) => `sugulive:unlock:${id}`;
const kKey = (id: string) => `sugulive:keep:${id}`;

function read(store: 'session' | 'local', key: string): string | null {
  try {
    return (store === 'session' ? window.sessionStorage : window.localStorage).getItem(key);
  } catch {
    return null;
  }
}
function write(store: 'session' | 'local', key: string, val: string | null) {
  try {
    const s = store === 'session' ? window.sessionStorage : window.localStorage;
    if (val === null) s.removeItem(key);
    else s.setItem(key, val);
  } catch {
    /* ストレージ不可なら毎回ロック */
  }
}

interface Props {
  tournamentId: string;
  tournamentName: string;
  getPasscode(): Promise<string>;
  children: React.ReactNode;
}

/** 大会ごとの簡易パスコードロック。解除状態はタブ内(または「この端末で解除を保持」)で保持される。 */
export function LockGate({ tournamentId, tournamentName, getPasscode, children }: Props) {
  const [state, setState] = useState<'checking' | 'locked' | 'open'>('checking');
  const [code, setCode] = useState('');
  const [keep, setKeep] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // 保存済みの解除が現在のパスコードと一致するときだけ開く(パスコード変更で他端末は再ロック)
  useEffect(() => {
    let alive = true;
    (async () => {
      const saved = read('session', sKey(tournamentId)) ?? read('local', kKey(tournamentId));
      if (saved === null) return alive && setState('locked');
      try {
        const cur = await getPasscode();
        if (alive) setState(cur === saved ? 'open' : 'locked');
      } catch {
        if (alive) setState('locked');
      }
    })();
    return () => {
      alive = false;
    };
  }, [tournamentId, getPasscode]);

  const unlock = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const cur = await getPasscode();
      if (code.trim() !== cur) {
        setError('パスコードが違います');
        return;
      }
      write('session', sKey(tournamentId), cur);
      write('local', kKey(tournamentId), keep ? cur : null);
      setCode('');
      setState('open');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const relock = useCallback(() => {
    write('session', sKey(tournamentId), null);
    write('local', kKey(tournamentId), null);
    setState('locked');
  }, [tournamentId]);

  if (state === 'checking') return <main className="grid min-h-screen place-items-center text-slate-500">確認中…</main>;
  if (state === 'open') return <LockCtx.Provider value={{ relock }}>{children}</LockCtx.Provider>;

  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center px-4 py-10">
      <div className="mb-5 flex flex-col items-center gap-2 text-center">
        <Logo size={56} />
        <h1 className="text-xl font-extrabold text-brand-dark">操作画面ロック</h1>
        <p className="break-words text-sm text-slate-600">{tournamentName}</p>
      </div>
      <form onSubmit={unlock} className="card space-y-3">
        <div>
          <label className="label" htmlFor="pass">パスコード</label>
          <input id="pass" className="input text-center text-2xl tracking-[.4em]" type="password" inputMode="text" autoComplete="off" value={code} onChange={(e) => setCode(e.target.value)} autoFocus />
        </div>
        <label className="flex min-h-[40px] cursor-pointer items-center gap-2 text-sm text-slate-600">
          <input type="checkbox" className="h-4 w-4" checked={keep} onChange={(e) => setKeep(e.target.checked)} />
          この端末では解除状態を保持する
        </label>
        {error && <p role="alert" className="notice border-red-200 bg-red-50 text-red-800">{error}</p>}
        <button className="btn btn-primary w-full" disabled={busy || !code}>解除</button>
        <p className="text-center text-xs text-slate-500">初期パスコードは 1234 です</p>
      </form>
    </main>
  );
}
