'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Tournament } from '@/lib/types';
import { siteOrigin } from '@/lib/config';
import { qrRender } from '@/lib/qr';

interface Props {
  tournament: Tournament;
  /** 'local' のときは別端末へ共有できない旨を表示 */
  backend: 'supabase' | 'local';
}

export function liveUrl(origin: string, t: Pick<Tournament, 'id'>, venueId: string): string {
  const q = new URLSearchParams({ tournament: t.id });
  if (venueId) q.set('venue', venueId);
  return `${origin}/live?${q.toString()}`;
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    } catch {
      return false;
    }
  }
}

export function ShareQR({ tournament: t, backend }: Props) {
  const [origin, setOrigin] = useState('');
  const [venueId, setVenueId] = useState('');
  const [copied, setCopied] = useState<'ok' | 'ng' | ''>('');
  const [big, setBig] = useState(false);
  const closeBig = useCallback(() => setBig(false), []);

  useEffect(() => setOrigin(siteOrigin()), []);
  // 会場が削除された等で選択肢が無くなったら全会場に戻す
  useEffect(() => {
    if (venueId && !t.venues.some((v) => v.id === venueId)) setVenueId('');
  }, [t.venues, venueId]);

  const url = origin ? liveUrl(origin, t, venueId) : '';
  const qr = useMemo(() => (url ? qrRender(url, { logo: true, margin: 2 }) : null), [url]);
  const venue = t.venues.find((v) => v.id === venueId);

  const copy = async () => {
    setCopied((await copyText(url)) ? 'ok' : 'ng');
    window.setTimeout(() => setCopied(''), 2500);
  };

  const saveSvg = () => {
    if (!qr) return;
    const blob = new Blob([qr.svg], { type: 'image/svg+xml' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `sugulive-qr-${t.id}${venueId ? '-' + venueId : ''}.svg`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <div className="space-y-3">
      {!t.published && (
        <p className="notice border-amber-200 bg-amber-50 text-amber-900" role="status">
          ゲストサイトは現在【非公開・準備中】です。このURL・QRコードを読み取っても「大会準備中・公開前」と表示されるだけです。公開するには上のスイッチを「公開中」にしてください。
        </p>
      )}
      {backend === 'local' && (
        <p className="notice border-sky-200 bg-sky-50 text-sky-900" role="status">
          別端末のスマホへリアルタイムで共有するには外部DB連携(Supabase)が必要です。現在はブラウザ内モードのため、このQRコードは<b>この端末のブラウザ内</b>でのみ有効です。
        </p>
      )}

      <div className="card space-y-4">
        <h2 className="text-base font-bold">共有URL・QRコード</h2>

        {t.venues.length > 1 && (
          <div>
            <label className="label" htmlFor="venue">共有する会場</label>
            <select id="venue" className="input" value={venueId} onChange={(e) => setVenueId(e.target.value)}>
              <option value="">全会場(大会トップ)</option>
              {t.venues.map((v) => (
                <option key={v.id} value={v.id}>{v.name}({v.courts}コート)</option>
              ))}
            </select>
          </div>
        )}

        <div>
          <label className="label" htmlFor="url">ゲスト閲覧用URL{venue ? `(${venue.name})` : ''}</label>
          <div className="flex gap-2">
            <input id="url" readOnly className="input min-w-0 flex-1 font-mono text-sm" value={url} onFocus={(e) => e.currentTarget.select()} />
            <button className="btn btn-primary shrink-0" onClick={() => void copy()} disabled={!url}>
              {copied === 'ok' ? 'コピーしました' : 'コピー'}
            </button>
          </div>
          <p aria-live="polite" className="mt-1 min-h-[1.25rem] text-sm">
            {copied === 'ng' && <span className="text-red-700">自動コピーできませんでした。URL欄を長押しして選択してください。</span>}
          </p>
        </div>

        <div className="flex flex-col items-center gap-3">
          <div className="w-full max-w-[320px] rounded-xl border border-slate-200 bg-white p-2">
            {qr ? <div dangerouslySetInnerHTML={{ __html: qr.svg }} /> : <div className="aspect-square animate-pulse rounded bg-slate-100" />}
          </div>
          <div className="flex flex-wrap justify-center gap-2">
            <button className="btn" onClick={() => setBig(true)} disabled={!qr}>大画面で表示</button>
            <button className="btn" onClick={saveSvg} disabled={!qr}>SVGで保存</button>
          </div>
          <p className="text-center text-xs text-slate-500">誤り訂正レベルH・中央ロゴ付き。会場掲示や印刷にはこの「大画面表示」が便利です。</p>
        </div>
      </div>

      {big && qr && <BigQr svg={qr.svg} title={t.name} venue={venue?.name} url={url} onClose={closeBig} />}
    </div>
  );
}

function BigQr({ svg, title, venue, url, onClose }: { svg: string; title: string; venue?: string; url: string; onClose(): void }) {
  const [root, setRoot] = useState<HTMLElement | null>(null);

  useEffect(() => {
    const el = document.createElement('div');
    el.className = 'qr-overlay-root';
    document.body.appendChild(el);
    setRoot(el);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
      document.body.classList.remove('qr-print');
      document.body.removeChild(el);
    };
  }, [onClose]);

  const print = () => {
    document.body.classList.add('qr-print');
    const done = () => {
      document.body.classList.remove('qr-print');
      window.removeEventListener('afterprint', done);
    };
    window.addEventListener('afterprint', done);
    window.print();
  };

  if (!root) return null;
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label="QRコード大画面表示" className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-4 overflow-auto bg-white p-4">
      <h2 className="max-w-3xl break-words text-center text-2xl font-extrabold text-brand-dark sm:text-4xl">{title}</h2>
      {venue && <p className="text-xl font-bold text-slate-700 sm:text-2xl">{venue}</p>}
      <p className="text-lg font-bold text-slate-800">スマホで読み取ると、ライブ速報が見られます</p>
      <div className="aspect-square w-[min(88vw,70vh)]" dangerouslySetInnerHTML={{ __html: svg }} />
      <p className="max-w-full break-all text-center font-mono text-xs text-slate-500">{url}</p>
      <div className="no-print flex gap-2">
        <button className="btn btn-primary" onClick={print}>印刷</button>
        <button className="btn" onClick={onClose}>閉じる</button>
      </div>
    </div>,
    root,
  );
}
