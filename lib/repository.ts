// データアクセス層。Supabase の環境変数があれば Supabase、なければ(またはデモ中は)ブラウザ内モックを使う。
import { supabaseConfigured } from './config';
import type { Session, Tournament, TournamentInput } from './types';
import { createLocalRepository } from './repo-local';
import { createSupabaseRepository } from './repo-supabase';

export interface SignUpResult {
  session: Session | null;
  /** メール確認が必要でまだログインできない */
  needsConfirmation: boolean;
}

export interface Repository {
  kind: 'supabase' | 'local';

  // 認証
  getSession(): Promise<Session | null>;
  signUp(i: { email: string; password: string; orgName: string }): Promise<SignUpResult>;
  signIn(email: string, password: string): Promise<Session>;
  signInDemo(): Promise<Session>;
  signOut(): Promise<void>;

  // 運営(連盟メンバー)
  listTournaments(orgId: string, opts?: { includeArchived?: boolean }): Promise<Tournament[]>;
  getTournament(id: string): Promise<Tournament | null>;
  createTournament(orgId: string, input: TournamentInput): Promise<Tournament>;
  updateTournament(id: string, input: TournamentInput): Promise<Tournament>;
  duplicateTournament(id: string): Promise<Tournament>;
  setArchived(id: string, archived: boolean): Promise<Tournament>;
  deleteTournament(id: string): Promise<void>;
  setPublished(id: string, published: boolean): Promise<Tournament>;
  getPasscode(id: string): Promise<string>;
  setPasscode(id: string, code: string): Promise<void>;

  // ゲスト(公開中の大会だけ)
  listPublicTournaments(): Promise<Tournament[]>;
  /** 非公開・アーカイブ・存在しない場合は null */
  getPublicTournament(id: string): Promise<Tournament | null>;
  /** 公開状態や内容の変化を購読する。戻り値は購読解除。 */
  subscribeTournament(id: string, cb: (t: Tournament | null) => void): () => void;
}

const DEMO_KEY = 'sugulive:demo';

export function demoMode(): boolean {
  try {
    return typeof window !== 'undefined' && window.localStorage.getItem(DEMO_KEY) === '1';
  } catch {
    return false;
  }
}

export function setDemoMode(on: boolean): void {
  try {
    if (on) window.localStorage.setItem(DEMO_KEY, '1');
    else window.localStorage.removeItem(DEMO_KEY);
  } catch {
    /* ストレージ不可の環境では何もしない */
  }
}

let supa: Repository | null = null;
let loc: Repository | null = null;

export function getRepository(): Repository {
  if (supabaseConfigured && !demoMode()) return (supa ??= createSupabaseRepository());
  return (loc ??= createLocalRepository());
}
