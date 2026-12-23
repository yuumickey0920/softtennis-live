import { Suspense } from 'react';
import { OrderForm } from '@/components/OrderForm';

export const metadata = { title: 'オーダー票の提出' };

export default function OrderPage() {
  return (
    <Suspense fallback={<main className="grid min-h-screen place-items-center text-slate-500">読み込み中…</main>}>
      <OrderForm />
    </Suspense>
  );
}
