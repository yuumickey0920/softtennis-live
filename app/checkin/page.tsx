import { Suspense } from 'react';
import { CheckinForm } from '@/components/CheckinForm';

export const metadata = { title: '到着受付(チェックイン)' };

export default function CheckinPage() {
  return (
    <Suspense fallback={<main className="grid min-h-screen place-items-center text-slate-500">読み込み中…</main>}>
      <CheckinForm />
    </Suspense>
  );
}
