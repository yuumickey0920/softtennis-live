// ロゴマーク(文字なし): テニスボール + 再生マーク。QR中央・ヘッダー・favicon で共通利用。
// viewBox は 0 0 100 100。白い角丸の下地つき。
export const LOGO_BLUE = '#2451a2';

export const LOGO_INNER = `<rect width="100" height="100" rx="20" fill="#fff"/>
<circle cx="50" cy="50" r="38" fill="${LOGO_BLUE}"/>
<path d="M20.9 25.6C46 40 46 60 20.9 74.4" fill="none" stroke="#fff" stroke-width="4"/>
<path d="M79.1 25.6C54 40 54 60 79.1 74.4" fill="none" stroke="#fff" stroke-width="4"/>
<circle cx="50" cy="50" r="18" fill="#fff"/>
<path d="M44 40v20l17-10z" fill="${LOGO_BLUE}"/>`;

export const LOGO_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" role="img" aria-label="スグライブ">${LOGO_INNER}</svg>`;
