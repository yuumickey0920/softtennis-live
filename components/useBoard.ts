'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Repository } from '@/lib/repository';
import type { Entry, Match, MatchPatch, Submission, Umpire } from '@/lib/types';
import { toEntryMap, type EntryMap } from '@/lib/matchOps';
import { clearUnsent, flushUnsent, stashPatch, unsentCount, unsentOf } from '@/lib/offlineQueue';

export interface Board {
  entries: Entry[];
  matches: Match[];
  umpires: Umpire[];
  submissions: Submission[];
  entryMap: EntryMap;
  loading: boolean;
  error: string;
  /** 送れず端末に保存してある更新の件数(電波不安定・オフライン時) */
  unsent: number;
  /** 未送信の更新を再送信する */
  resendUnsent(): Promise<void>;
  setError(e: string): void;
  reload(): Promise<void>;
  setEntries(v: Entry[] | ((p: Entry[]) => Entry[])): void;
  setMatches(v: Match[] | ((p: Match[]) => Match[])): void;
  setUmpires(v: Umpire[] | ((p: Umpire[]) => Umpire[])): void;
  setSubmissions(v: Submission[] | ((p: Submission[]) => Submission[])): void;
  /** 画面へは即時反映(楽観更新)し、保存は順番待ちで直列に実行する */
  patchMatch(id: string, patch: MatchPatch): Promise<void>;
}

/** 運営画面用: 大会のエントリー・試合・審判・選手送信を読み込んで保持する */
export function useBoard(repo: Repository, tid: string): Board {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [matches, setMatches] = useState<Match[]>([]);
  const [umpires, setUmpires] = useState<Umpire[]>([]);
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [unsent, setUnsent] = useState(0);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const reload = useCallback(async () => {
    await queue.current.catch(() => undefined); // 保存待ちが終わってから取得
    try {
      const [e, m, u, s] = await Promise.all([repo.listEntries(tid), repo.listMatches(tid), repo.listUmpires(tid), repo.listSubmissions(tid)]);
      if (!alive.current) return;
      setEntries(e);
      // 未送信の入力は、サーバーの内容より優先して画面に残す
      const un = unsentOf(tid);
      setMatches(m.map((x) => (un[x.id] ? { ...x, ...un[x.id] } : x)));
      setUnsent(unsentCount(tid));
      setUmpires(u);
      setSubmissions(s);
      setError('');
    } catch (err) {
      if (alive.current) setError(err instanceof Error ? err.message : String(err));
    } finally {
      if (alive.current) setLoading(false);
    }
  }, [repo, tid]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const patchMatch = useCallback(
    (id: string, patch: MatchPatch) => {
      setMatches((prev) => prev.map((m) => (m.id === id ? { ...m, ...patch } : m)));
      const job = queue.current
        .catch(() => undefined)
        .then(() => repo.updateMatch(id, patch))
        .then(() => {
          clearUnsent(tid, id);
          if (alive.current) setUnsent(unsentCount(tid));
        })
        .catch((err) => {
          // 送れなかった入力は端末に保存して残す(あとで再送信)
          stashPatch(tid, id, patch);
          if (alive.current) {
            setUnsent(unsentCount(tid));
            setError(`送信に失敗しました。入力はこの端末に保存してあります(${err instanceof Error ? err.message : String(err)})`);
          }
        });
      queue.current = job;
      return job;
    },
    [repo, tid],
  );

  const resendUnsent = useCallback(async () => {
    await queue.current.catch(() => undefined);
    const r = await flushUnsent(tid, (mid, patch) => repo.updateMatch(mid, patch));
    if (!alive.current) return;
    setUnsent(unsentCount(tid));
    if (r.failed === 0) setError('');
    else setError(`まだ送信できていません(${r.failed}件)。電波の良い場所で再度お試しください。`);
    if (r.sent > 0) await reload();
  }, [repo, tid, reload]);

  // 電波が戻ったら自動で再送信
  useEffect(() => {
    const on = () => {
      if (unsentCount(tid) > 0) void resendUnsent();
    };
    window.addEventListener('online', on);
    return () => window.removeEventListener('online', on);
  }, [tid, resendUnsent]);

  const entryMap = useMemo(() => toEntryMap(entries), [entries]);

  return { entries, matches, umpires, submissions, entryMap, loading, error, unsent, resendUnsent, setError, reload, setEntries, setMatches, setUmpires, setSubmissions, patchMatch };
}
