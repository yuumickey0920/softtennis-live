'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { demoMode, getRepository, setDemoMode, type Repository } from '@/lib/repository';
import type { Session } from '@/lib/types';

interface AuthCtx {
  repo: Repository | null;
  session: Session | null;
  loading: boolean;
  signIn(email: string, password: string): Promise<void>;
  /** メール確認が必要なら true を返す */
  signUp(email: string, password: string, orgName: string): Promise<boolean>;
  signInDemo(): Promise<void>;
  signOut(): Promise<void>;
}

const Ctx = createContext<AuthCtx | null>(null);

export function useAuth(): AuthCtx {
  const v = useContext(Ctx);
  if (!v) throw new Error('AuthProvider がありません');
  return v;
}

export function Providers({ children }: { children: React.ReactNode }) {
  const [repo, setRepo] = useState<Repository | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    const r = getRepository();
    setRepo(r);
    r.getSession()
      .then((s) => alive && setSession(s))
      .catch(() => alive && setSession(null))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, []);

  const signIn = useCallback(async (email: string, password: string) => {
    const r = getRepository();
    setSession(await r.signIn(email, password));
    setRepo(r);
  }, []);

  const signUp = useCallback(async (email: string, password: string, orgName: string) => {
    const r = getRepository();
    const res = await r.signUp({ email, password, orgName });
    setRepo(r);
    setSession(res.session);
    return res.needsConfirmation;
  }, []);

  const signInDemo = useCallback(async () => {
    setDemoMode(true); // 以降はブラウザ内モックを使う
    const r = getRepository();
    try {
      setSession(await r.signInDemo());
      setRepo(r);
    } catch (e) {
      setDemoMode(false);
      throw e;
    }
  }, []);

  const signOut = useCallback(async () => {
    const wasDemo = demoMode();
    await getRepository().signOut();
    if (wasDemo) setDemoMode(false);
    setSession(null);
    setRepo(getRepository());
  }, []);

  const value = useMemo(
    () => ({ repo, session, loading, signIn, signUp, signInDemo, signOut }),
    [repo, session, loading, signIn, signUp, signInDemo, signOut],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
