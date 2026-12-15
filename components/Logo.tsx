import { LOGO_INNER } from '@/lib/logo';

/** 文字なしロゴマーク(ボール+再生マーク) */
export function Logo({ size = 32, className = '' }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 100 100"
      role="img"
      aria-label="スグライブ"
      className={className}
      dangerouslySetInnerHTML={{ __html: LOGO_INNER }}
    />
  );
}
