'use client';

import { useState } from 'react';

interface Props {
  published: boolean;
  archived: boolean;
  onChange(next: boolean): Promise<void>;
}

/** ゲストサイト公開スイッチ(非公開・準備中 ／ 公開中) */
export function PublishSwitch({ published, archived, onChange }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const toggle = async () => {
    setBusy(true);
    setError('');
    try {
      await onChange(!published);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="card">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold">ゲストサイト公開</h2>
          <p className={`mt-0.5 text-lg font-extrabold ${published ? 'text-emerald-700' : 'text-amber-700'}`} aria-live="polite">
            {published ? '公開中' : '非公開・準備中'}
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={published}
          aria-label="ゲストサイト公開"
          disabled={busy || archived}
          onClick={() => void toggle()}
          className={`relative inline-flex h-10 w-[72px] shrink-0 items-center rounded-full border-2 transition disabled:opacity-50 ${published ? 'border-emerald-600 bg-emerald-600' : 'border-slate-300 bg-slate-200'}`}
        >
          <span className={`inline-block h-7 w-7 rounded-full bg-white shadow transition-transform ${published ? 'translate-x-[34px]' : 'translate-x-1'}`} />
        </button>
      </div>
      <p className="mt-2 text-sm leading-relaxed text-slate-600">
        {published
          ? 'URL・QRコードを知っている人は誰でもゲストサイトを閲覧できます。いつでも「非公開」に戻せます。'
          : '非公開の間、ゲストサイトには「大会準備中・公開前」とだけ表示され、大会の情報は一切見えません。'}
      </p>
      {archived && <p className="mt-2 text-sm text-amber-700">アーカイブ済みの大会は公開できません。</p>}
      {error && <p role="alert" className="notice mt-2 border-red-200 bg-red-50 text-red-800">{error}</p>}
    </div>
  );
}
