import type { Metadata, Viewport } from 'next';
import './globals.css';
import { Providers } from './providers';

export const metadata: Metadata = {
  title: { default: 'スグライブ | ソフトテニス大会ライブ速報', template: '%s | スグライブ' },
  description: 'ソフトテニス大会のライブ速報・スコア管理',
  manifest: '/manifest.webmanifest',
  icons: { icon: [{ url: '/favicon-32.png', sizes: '32x32' }, { url: '/favicon.ico' }], apple: '/apple-touch-icon.png' },
  robots: { index: false, follow: false },
};
export const viewport: Viewport = { themeColor: '#2451a2', width: 'device-width', initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ja">
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
