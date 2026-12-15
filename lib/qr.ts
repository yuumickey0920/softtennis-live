// 依存なしのQRコード生成(バイトモード / 誤り訂正 L・M・Q・H / バージョン1〜40)。
// 使い方: qrSvg('https://…', { ecc: 'H', logo: true }) → SVG文字列
import { LOGO_INNER } from './logo';

export type Ecc = 'L' | 'M' | 'Q' | 'H';
const ECC_IDX: Record<Ecc, number> = { L: 0, M: 1, Q: 2, H: 3 };
// フォーマット情報の誤り訂正ビット: L=01, M=00, Q=11, H=10
const ECC_FMT: Record<Ecc, number> = { L: 1, M: 0, Q: 3, H: 2 };

// [レベル][バージョン] (index 0 は未使用)
const ECC_PER_BLOCK = [
  [-1, 7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28, 28, 28, 30, 30, 26, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
  [-1, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28],
  [-1, 13, 22, 18, 26, 18, 24, 18, 22, 20, 24, 28, 26, 24, 20, 30, 24, 28, 28, 26, 30, 28, 30, 30, 30, 30, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
  [-1, 17, 28, 22, 16, 22, 28, 26, 26, 24, 28, 24, 28, 22, 24, 24, 30, 28, 28, 26, 28, 30, 24, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
];
const NUM_BLOCKS = [
  [-1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8, 8, 9, 9, 10, 12, 12, 12, 13, 14, 15, 16, 17, 18, 19, 19, 20, 21, 22, 24, 25],
  [-1, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23, 25, 26, 28, 29, 31, 33, 35, 37, 38, 40, 43, 45, 47, 49],
  [-1, 1, 1, 2, 2, 4, 4, 6, 6, 8, 8, 8, 10, 12, 16, 12, 17, 16, 18, 21, 20, 23, 23, 25, 27, 29, 34, 34, 35, 38, 40, 43, 45, 48, 51, 53, 56, 59, 62, 65, 68],
  [-1, 1, 1, 2, 4, 4, 4, 5, 6, 8, 8, 11, 11, 16, 16, 18, 16, 19, 21, 25, 25, 25, 34, 30, 32, 35, 37, 40, 42, 45, 48, 51, 54, 57, 60, 63, 66, 70, 74, 77, 81],
];

const rawModules = (v: number): number => {
  let r = (16 * v + 128) * v + 64;
  if (v >= 2) {
    const a = Math.floor(v / 7) + 2;
    r -= (25 * a - 10) * a - 55;
    if (v >= 7) r -= 36;
  }
  return r;
};
const gfMul = (x: number, y: number): number => {
  let z = 0;
  for (let i = 7; i >= 0; i--) {
    z = (z << 1) ^ ((z >>> 7) * 0x11d);
    z ^= ((y >>> i) & 1) * x;
  }
  return z;
};
const rsDivisor = (d: number): number[] => {
  const r = Array<number>(d).fill(0);
  r[d - 1] = 1;
  let root = 1;
  for (let i = 0; i < d; i++) {
    for (let j = 0; j < d; j++) {
      r[j] = gfMul(r[j], root);
      if (j + 1 < d) r[j] ^= r[j + 1];
    }
    root = gfMul(root, 2);
  }
  return r;
};
const rsRemainder = (data: number[], div: number[]): number[] => {
  const r = Array<number>(div.length).fill(0);
  for (const b of data) {
    const f = b ^ (r.shift() as number);
    r.push(0);
    div.forEach((c, i) => (r[i] ^= gfMul(c, f)));
  }
  return r;
};
const bit = (x: number, i: number) => ((x >>> i) & 1) !== 0;

function dataCapacity(v: number, e: number): number {
  return Math.floor(rawModules(v) / 8) - ECC_PER_BLOCK[e][v] * NUM_BLOCKS[e][v];
}

function dataCodewords(bytes: number[], v: number, e: number): number[] {
  const cap = dataCapacity(v, e);
  const bits: number[] = [];
  const put = (x: number, n: number) => {
    for (let i = n - 1; i >= 0; i--) bits.push((x >>> i) & 1);
  };
  put(4, 4);
  put(bytes.length, v < 10 ? 8 : 16);
  bytes.forEach((b) => put(b, 8));
  put(0, Math.min(4, cap * 8 - bits.length));
  put(0, (8 - (bits.length % 8)) % 8);
  const out: number[] = [];
  for (let i = 0; i < bits.length; i += 8) out.push(parseInt(bits.slice(i, i + 8).join(''), 2));
  for (let p = 0xec; out.length < cap; p ^= 0xec ^ 0x11) out.push(p);
  return out;
}

function interleave(data: number[], v: number, e: number): number[] {
  const nb = NUM_BLOCKS[e][v];
  const el = ECC_PER_BLOCK[e][v];
  const rc = Math.floor(rawModules(v) / 8);
  const ns = nb - (rc % nb);
  const sl = Math.floor(rc / nb);
  const div = rsDivisor(el);
  const blocks: number[][] = [];
  for (let i = 0, k = 0; i < nb; i++) {
    const d = data.slice(k, k + sl - el + (i < ns ? 0 : 1));
    k += d.length;
    const ec = rsRemainder(d, div);
    if (i < ns) d.push(0);
    blocks.push(d.concat(ec));
  }
  const res: number[] = [];
  for (let i = 0; i < blocks[0].length; i++)
    blocks.forEach((b, j) => {
      if (i !== sl - el || j >= ns) res.push(b[i]);
    });
  return res;
}

export interface QrOptions {
  ecc?: Ecc;
  /** 最小バージョン。ロゴを載せる時はモジュール数を確保するため5以上にする */
  minVersion?: number;
}

export function qrMatrix(text: string, opts: QrOptions = {}): boolean[][] {
  const eccName = opts.ecc ?? 'M';
  const e = ECC_IDX[eccName];
  const bytes = [...new TextEncoder().encode(text)];
  let v = Math.max(1, opts.minVersion ?? 1);
  for (; ; v++) {
    if (v > 40) throw new Error('QR: テキストが長すぎます');
    if (4 + (v < 10 ? 8 : 16) + bytes.length * 8 <= dataCapacity(v, e) * 8) break;
  }
  const N = v * 4 + 17;
  const M = Array.from({ length: N }, () => Array<boolean>(N).fill(false));
  const F = Array.from({ length: N }, () => Array<boolean>(N).fill(false));
  const set = (x: number, y: number, d: boolean) => {
    M[y][x] = d;
    F[y][x] = true;
  };
  for (let i = 0; i < N; i++) {
    set(6, i, i % 2 === 0);
    set(i, 6, i % 2 === 0);
  }
  const finder = (cx: number, cy: number) => {
    for (let dy = -4; dy <= 4; dy++)
      for (let dx = -4; dx <= 4; dx++) {
        const d = Math.max(Math.abs(dx), Math.abs(dy));
        const x = cx + dx;
        const y = cy + dy;
        if (x >= 0 && x < N && y >= 0 && y < N) set(x, y, d !== 2 && d !== 4);
      }
  };
  finder(3, 3);
  finder(N - 4, 3);
  finder(3, N - 4);
  const na = v === 1 ? 0 : Math.floor(v / 7) + 2;
  const step = v === 1 ? 0 : v === 32 ? 26 : Math.ceil((v * 4 + 4) / (na * 2 - 2)) * 2;
  const ap: number[] = v === 1 ? [] : [6];
  if (v > 1) for (let p = N - 7; ap.length < na; p -= step) ap.splice(1, 0, p);
  ap.forEach((x, i) =>
    ap.forEach((y, j) => {
      if ((i === 0 && j === 0) || (i === 0 && j === na - 1) || (i === na - 1 && j === 0)) return;
      for (let dy = -2; dy <= 2; dy++)
        for (let dx = -2; dx <= 2; dx++) set(x + dx, y + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
    }),
  );
  const fmt = (mask: number) => {
    const d = (ECC_FMT[eccName] << 3) | mask;
    let r = d;
    for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537);
    const b = ((d << 10) | r) ^ 0x5412;
    for (let i = 0; i <= 5; i++) set(8, i, bit(b, i));
    set(8, 7, bit(b, 6));
    set(8, 8, bit(b, 7));
    set(7, 8, bit(b, 8));
    for (let i = 9; i < 15; i++) set(14 - i, 8, bit(b, i));
    for (let i = 0; i < 8; i++) set(N - 1 - i, 8, bit(b, i));
    for (let i = 8; i < 15; i++) set(8, N - 15 + i, bit(b, i));
    set(8, N - 8, true);
  };
  fmt(0);
  if (v >= 7) {
    let r = v;
    for (let i = 0; i < 12; i++) r = (r << 1) ^ ((r >>> 11) * 0x1f25);
    const b = (v << 12) | r;
    for (let i = 0; i < 18; i++) {
      const a = N - 11 + (i % 3);
      const c = Math.floor(i / 3);
      set(a, c, bit(b, i));
      set(c, a, bit(b, i));
    }
  }
  const cw = interleave(dataCodewords(bytes, v, e), v, e);
  let k = 0;
  for (let right = N - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < N; vert++)
      for (let j = 0; j < 2; j++) {
        const x = right - j;
        const up = ((right + 1) & 2) === 0;
        const y = up ? N - 1 - vert : vert;
        if (!F[y][x] && k < cw.length * 8) {
          M[y][x] = bit(cw[k >>> 3], 7 - (k & 7));
          k++;
        }
      }
  }
  const mk: ((x: number, y: number) => boolean)[] = [
    (x, y) => (x + y) % 2 === 0,
    (_x, y) => y % 2 === 0,
    (x) => x % 3 === 0,
    (x, y) => (x + y) % 3 === 0,
    (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
    (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
    (x, y) => ((((x * y) % 2) + ((x * y) % 3)) % 2) === 0,
    (x, y) => ((((x + y) % 2) + ((x * y) % 3)) % 2) === 0,
  ];
  const mask = (m: number) => {
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (!F[y][x] && mk[m](x, y)) M[y][x] = !M[y][x];
  };
  const penalty = () => {
    let p = 0;
    for (let t = 0; t < 2; t++)
      for (let a = 0; a < N; a++) {
        let run = 1;
        for (let b = 1; b < N; b++) {
          const c = t ? M[b][a] : M[a][b];
          const q = t ? M[b - 1][a] : M[a][b - 1];
          if (c === q) {
            run++;
            if (run === 5) p += 3;
            else if (run > 5) p++;
          } else run = 1;
        }
      }
    for (let y = 0; y < N - 1; y++)
      for (let x = 0; x < N - 1; x++) {
        const c = M[y][x];
        if (c === M[y][x + 1] && c === M[y + 1][x] && c === M[y + 1][x + 1]) p += 3;
      }
    const dark = M.flat().filter(Boolean).length;
    p += Math.floor(Math.abs(dark * 20 - N * N * 10) / (N * N)) * 10;
    return p;
  };
  let best = 0;
  let bp = Infinity;
  for (let m = 0; m < 8; m++) {
    mask(m);
    fmt(m);
    const p = penalty();
    if (p < bp) {
      bp = p;
      best = m;
    }
    mask(m);
  }
  mask(best);
  fmt(best);
  return M;
}

export interface QrSvgOptions extends QrOptions {
  margin?: number;
  dark?: string;
  light?: string;
  /** 中央にロゴを重ねる(誤り訂正は自動的に H) */
  logo?: boolean;
  /** ロゴ(白下地込み)の一辺が QR 全体幅に占める割合。既定 0.22(20〜25%) */
  logoRatio?: number;
}

export interface QrResult {
  svg: string;
  /** モジュール数(一辺) */
  size: number;
  ecc: Ecc;
  /** ロゴ下地が QR シンボル(余白を除く)の幅に占める割合 */
  logoRatio: number;
}

export function qrRender(text: string, o: QrSvgOptions = {}): QrResult {
  const margin = o.margin ?? 4;
  const dark = o.dark ?? '#000';
  const light = o.light ?? '#fff';
  const logo = o.logo ?? false;
  const ecc: Ecc = logo ? 'H' : (o.ecc ?? 'M');
  const M = qrMatrix(text, { ecc, minVersion: logo ? Math.max(5, o.minVersion ?? 5) : o.minVersion });
  const n = M.length;
  const total = n + margin * 2;
  const ratio = Math.min(0.25, Math.max(0.2, o.logoRatio ?? 0.22));

  // ロゴ領域(モジュール単位・中央寄せ)。奇数サイズにして中心を揃える
  let box = 0;
  if (logo) {
    box = Math.round(n * ratio);
    if ((n - box) % 2 !== 0) box += 1;
  }
  const lo = (n - box) / 2;
  const inLogo = (x: number, y: number) => logo && x >= lo && x < lo + box && y >= lo && y < lo + box;

  let d = '';
  M.forEach((row, y) => {
    for (let x = 0; x < n; x++) if (row[x] && !inLogo(x, y)) d += `M${x + margin} ${y + margin}h1v1h-1z`;
  });
  let logoSvg = '';
  if (logo) {
    const pad = box * 0.1; // 白下地の余白
    const sz = box;
    const inner = sz - pad * 2;
    logoSvg =
      `<rect x="${lo + margin}" y="${lo + margin}" width="${sz}" height="${sz}" rx="${sz * 0.2}" fill="#fff"/>` +
      `<svg x="${lo + margin + pad}" y="${lo + margin + pad}" width="${inner}" height="${inner}" viewBox="0 0 100 100">${LOGO_INNER}</svg>`;
  }
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" shape-rendering="crispEdges" role="img" aria-label="QRコード">` +
    `<rect width="${total}" height="${total}" fill="${light}"/><path d="${d}" fill="${dark}"/>${logoSvg}</svg>`;
  return { svg, size: n, ecc, logoRatio: logo ? box / n : 0 };
}

export function qrSvg(text: string, o: QrSvgOptions = {}): string {
  return qrRender(text, o).svg;
}
