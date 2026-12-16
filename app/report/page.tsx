import { Suspense } from 'react';
import { ReportForm } from '@/components/ReportForm';

export const metadata = { title: '試合結果の送信' };

export default function ReportPage() {
  return (
    <Suspense fallback={<main className="grid min-h-screen place-items-center text-slate-500">読み込み中…</main>}>
      <ReportForm />
    </Suspense>
  );
}
