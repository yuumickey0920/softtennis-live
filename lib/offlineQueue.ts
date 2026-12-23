// 電波不安定・オフライン時の入力保護: 送れなかった試合の更新を端末に保存し、あとで再送信する。
// スコア更新は「その時点の全体の状態」を丸ごと送る形なので、同じ試合の未送信は新しいもので上書き(マージ)する。
import type { MatchPatch } from './types';

const KEY = 'sugulive:unsent:v1';
export type Unsent = Record<string, Record<string, MatchPatch>>; // 大会ID → 試合ID → 未送信の更新

export function loadUnsent(): Unsent {
  try {
    const raw = typeof window === 'undefined' ? null : window.localStorage.getItem(KEY);
    const v = raw ? JSON.parse(raw) : {};
    return v && typeof v === 'object' ? (v as Unsent) : {};
  } catch {
    return {};
  }
}
function save(u: Unsent): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(u));
  } catch {
    /* 保存できない環境では何もしない */
  }
}

export function stashPatch(tid: string, mid: string, patch: MatchPatch): void {
  const u = loadUnsent();
  u[tid] = { ...(u[tid] ?? {}), [mid]: { ...(u[tid]?.[mid] ?? {}), ...patch } };
  save(u);
}
export function unsentOf(tid: string): Record<string, MatchPatch> {
  return loadUnsent()[tid] ?? {};
}
export function unsentCount(tid: string): number {
  return Object.keys(unsentOf(tid)).length;
}
export function clearUnsent(tid: string, mid: string): void {
  const u = loadUnsent();
  if (!u[tid]) return;
  delete u[tid][mid];
  if (Object.keys(u[tid]).length === 0) delete u[tid];
  save(u);
}

/** 未送信をすべて再送信する。送れた分は消し、失敗した分は残す。 */
export async function flushUnsent(tid: string, send: (mid: string, patch: MatchPatch) => Promise<unknown>): Promise<{ sent: number; failed: number }> {
  let sent = 0;
  let failed = 0;
  for (const [mid, patch] of Object.entries(unsentOf(tid))) {
    try {
      await send(mid, patch);
      clearUnsent(tid, mid);
      sent++;
    } catch {
      failed++;
    }
  }
  return { sent, failed };
}
