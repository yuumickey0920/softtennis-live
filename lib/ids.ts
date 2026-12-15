const ALPHABET = '0123456789abcdefghijklmnopqrstuvwxyz';

/** 短いランダムID(URLやQRを短くするため)。 */
export function shortId(length = 10): string {
  const bytes = new Uint8Array(length);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) crypto.getRandomValues(bytes);
  else for (let i = 0; i < length; i++) bytes[i] = Math.floor(Math.random() * 256);
  let out = '';
  for (const b of bytes) out += ALPHABET[b % ALPHABET.length];
  return out;
}
