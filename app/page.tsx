import type { Metadata } from 'next';
import Link from 'next/link';
import { Logo } from '@/components/Logo';

export const metadata: Metadata = {
  title: { absolute: 'スグライブ | ソフトテニス大会ライブ速報・スコア管理' },
  description:
    '学校の部活動や連盟のソフトテニス大会向けの運営アプリです。組み合わせ、試合進行、スコア記録、結果のライブ速報に対応しています。',
};

export default function Home() {
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center gap-5 px-4 py-10 text-center">
      <Logo size={96} />
      <h1 className="text-3xl font-extrabold text-brand-dark">スグライブ</h1>
      <p className="text-slate-600">ソフトテニス大会のライブ速報・スコア管理</p>
      <Link href="/admin" className="btn btn-primary w-full">連盟・主催者ログイン</Link>
      <p className="text-xs text-slate-400">観戦の方は、大会会場のQRコードまたは共有URLからアクセスしてください。</p>

      <section className="w-full border-t border-slate-200 pt-5 text-left text-sm leading-relaxed text-slate-600">
        <h2 className="mb-2 font-bold text-slate-800">このサイトについて</h2>
        <p>
          スグライブは、学校の部活動や地域の連盟が開催するソフトテニス大会のための、
          スポーツ大会運営アプリです。
        </p>
        <h3 className="mb-1 mt-4 font-bold text-slate-800">できること</h3>
        <ul className="list-disc space-y-1 pl-5">
          <li>トーナメント・組み合わせの作成</li>
          <li>コート割りと試合進行の管理</li>
          <li>試合のスコア入力と結果集計</li>
          <li>選手・保護者・観戦者向けのライブ速報</li>
        </ul>
        <h3 className="mb-1 mt-4 font-bold text-slate-800">ご利用について</h3>
        <p>大会の作成・運営には、主催者アカウントでのログインが必要です。</p>
      </section>
    </main>
  );
}
