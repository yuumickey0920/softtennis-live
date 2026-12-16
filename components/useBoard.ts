'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Repository } from '@/lib/repository';
import type { Entry, Match, MatchPatch, Submission, Umpire } from '@/lib/types';
import { toEntryMap, type EntryMap } from '@/lib/matchOps';

export interface Board {
  entries: Entry[];
  matches: Match[];
  umpires: Umpire[];
  submissions: Submission[];
  entryMap: EntryMap;
  loading: boolean;
  error: string;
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
      setMatches(m);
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
        .then(() => undefined)
        .catch((err) => {
          if (alive.current) setError(`保存に失敗しました: ${err instanceof Error ? err.message : String(err)}`);
          void reload();
        });
      queue.current = job;
      return job;
    },
    [repo, reload],
  );

  const entryMap = useMemo(() => toEntryMap(entries), [entries]);

  return { entries, matches, umpires, submissions, entryMap, loading, error, setError, reload, setEntries, setMatches, setUmpires, setSubmissions, patchMatch };
}
