'use client';
// お気に入り(☆)。この端末のブラウザにだけ保存する(ログイン不要)。
import { useCallback, useEffect, useState } from 'react';

const key = (tid: string) => `sugulive:fav:${tid}`;

function read(tid: string): string[] {
  try {
    const raw = window.localStorage.getItem(key(tid));
    const v = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export interface Favorites {
  /** 試合ID */
  matches: Set<string>;
  /** ペア・選手(エントリー)ID */
  entries: Set<string>;
  toggleMatch(id: string): void;
  toggleEntry(id: string): void;
}

/** 試合は "m:ID"、エントリーは "e:ID" として保存 */
export function useFavorites(tid: string): Favorites {
  const [list, setList] = useState<string[]>([]);
  useEffect(() => {
    setList(read(tid));
  }, [tid]);
  const write = useCallback(
    (next: string[]) => {
      setList(next);
      try {
        window.localStorage.setItem(key(tid), JSON.stringify(next));
      } catch {
        /* 保存できない環境では、この画面を開いている間だけ有効 */
      }
    },
    [tid],
  );
  const toggle = useCallback(
    (k: string) => {
      const cur = read(tid);
      const base = cur.length >= list.length ? cur : list;
      write(base.includes(k) ? base.filter((x) => x !== k) : [...base, k]);
    },
    [tid, list, write],
  );
  const matches = new Set(list.filter((x) => x.startsWith('m:')).map((x) => x.slice(2)));
  const entries = new Set(list.filter((x) => x.startsWith('e:')).map((x) => x.slice(2)));
  return { matches, entries, toggleMatch: (id) => toggle(`m:${id}`), toggleEntry: (id) => toggle(`e:${id}`) };
}

/** お気に入りの試合: 試合自体を☆、またはお気に入りのペア・選手が出る試合 */
export const isFavMatch = (fav: Favorites, m: { id: string; entry_a: string | null; entry_b: string | null }): boolean =>
  fav.matches.has(m.id) || (!!m.entry_a && fav.entries.has(m.entry_a)) || (!!m.entry_b && fav.entries.has(m.entry_b));
