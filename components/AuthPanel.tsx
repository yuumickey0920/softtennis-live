'use client';

import { useState } from 'react';
import { useAuth } from '@/app/providers';
import { Logo } from './Logo';
import { BackendBadge } from './BackendBadge';

export function AuthPanel() {
  const { repo, signIn, signUp, signInDemo } = useAuth();
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [orgName, setOrgName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError('');
    setInfo('');
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    void run(async () => {
      if (mode === 'login') await signIn(email, password);
      else {
        const needs = await signUp(email, password, orgName);
        if (needs) setInfo('確認メールを送信しました。メール内のリンクを開いたあと、ログインしてください。');
      }
    });
  };

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-4 py-10">
      <div className="mb-6 flex flex-col items-center gap-2 text-center">
        <Logo size={64} />
        <h1 className="text-2xl font-extrabold text-brand-dark">スグライブ 運営ログイン</h1>
        <p className="text-sm text-slate-600">連盟・主催者のアカウントで大会を管理します</p>
        <BackendBadge />
      </div>

      <div className="card">
        <div className="mb-4 grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1" role="tablist">
          {(['login', 'signup'] as const).map((m) => (
            <button
              key={m}
              role="tab"
              aria-selected={mode === m}
              onClick={() => { setMode(m); setError(''); setInfo(''); }}
              className={`min-h-[40px] rounded-lg text-sm font-bold ${mode === m ? 'bg-white text-brand shadow' : 'text-slate-500'}`}
            >
              {m === 'login' ? 'ログイン' : '新規登録'}
            </button>
          ))}
        </div>

        <form onSubmit={submit} className="space-y-3">
          {mode === 'signup' && (
            <div>
              <label className="label" htmlFor="org">連盟・主催者名</label>
              <input id="org" className="input" value={orgName} onChange={(e) => setOrgName(e.target.value)} placeholder="例: ○○市ソフトテニス連盟" required maxLength={80} />
            </div>
          )}
          <div>
            <label className="label" htmlFor="email">メールアドレス</label>
            <input id="email" type="email" className="input" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required />
          </div>
          <div>
            <label className="label" htmlFor="pw">パスワード(6文字以上)</label>
            <input id="pw" type="password" className="input" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} minLength={6} required />
          </div>
          {error && <p role="alert" className="notice border-red-200 bg-red-50 text-red-800">{error}</p>}
          {info && <p role="status" className="notice border-emerald-200 bg-emerald-50 text-emerald-800">{info}</p>}
          <button className="btn btn-primary w-full" disabled={busy}>
            {busy ? '処理中…' : mode === 'login' ? 'ログイン' : 'アカウントを作成'}
          </button>
        </form>

        <div className="my-4 flex items-center gap-3 text-xs text-slate-400">
          <span className="h-px flex-1 bg-slate-200" />または<span className="h-px flex-1 bg-slate-200" />
        </div>
        <button className="btn w-full border-brand text-brand hover:bg-brand-light" disabled={busy} onClick={() => void run(signInDemo)}>
          ワンクリックでデモログイン
        </button>
        <p className="mt-2 text-xs leading-relaxed text-slate-500">
          デモはこのブラウザ内だけで動作し、サンプル大会が入っています。入力したデータは他の端末・他の人には共有されません。
        </p>
      </div>
      {repo?.kind === 'local' && (
        <p className="mt-4 text-center text-xs text-slate-500">
          Supabase の環境変数が未設定のため、ブラウザ内モードで動作しています。
        </p>
      )}
    </main>
  );
}
