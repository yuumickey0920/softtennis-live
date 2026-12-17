import { Suspense } from 'react';
import { GuestSite } from '@/components/GuestSite';

export const metadata = { title: 'ライブ速報' };

export default function LivePage() {
  return (
    <Suspense fallback={<main className="grid min-h-screen place-items-center text-slate-500">読み込み中…</main>}>
      <GuestSite />
    </Suspense>
  );
}
