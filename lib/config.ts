export const APP_NAME = 'スグライブ';
export const APP_NAME_EN = 'SuguLive';
export const DEFAULT_PASSCODE = '1234';

/** Supabase の環境変数が設定されているか。未設定ならブラウザ内モックで動く。 */
export const supabaseConfigured = Boolean(
  process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
);

/** 共有URLの基準。NEXT_PUBLIC_SITE_URL があれば優先、なければ表示中のドメイン。 */
export function siteOrigin(): string {
  const env = process.env.NEXT_PUBLIC_SITE_URL;
  if (env) return env.replace(/\/+$/, '');
  if (typeof window !== 'undefined') return window.location.origin;
  return '';
}
