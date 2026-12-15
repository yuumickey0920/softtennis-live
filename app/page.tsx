import Link from 'next/link';
import { Logo } from '@/components/Logo';

export default function Home() {
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center gap-5 px-4 text-center">
      <Logo size={96} />
      <h1 className="text-3xl font-extrabold text-brand-dark">スグライブ</h1>
      <p className="text-slate-600">ソフトテニス大会のライブ速報・スコア管理</p>
      <Link href="/admin" className="btn btn-primary w-full">連盟・主催者ログイン</Link>
      <p className="text-xs text-slate-400">観戦の方は、大会会場のQRコードまたは共有URLからアクセスしてください。</p>
    </main>
  );
}
