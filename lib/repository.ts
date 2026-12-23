// データアクセス層。Supabase の環境変数があれば Supabase、なければ(またはデモ中は)ブラウザ内モックを使う。
import { supabaseConfigured } from './config';
import type { Entry, EntryInput, TournamentSettings, Match, MatchPatch, Session, Submission, SubmissionPayload, Tournament, TournamentInput, Umpire } from './types';
import type { Side } from './tennisEngine';
import type { OrderListResult, OrderPayload, OrderSide, OrderSubmission, OrderSubmitResult } from './orders';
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
  /** 大会の追加設定(進行表パターン・セルフチェックインON/OFFなど)を保存 */
  updateSettings(id: string, settings: TournamentSettings): Promise<Tournament>;

  // 運営: エントリー・審判(担当者)リスト・試合・選手送信
  listEntries(tid: string): Promise<Entry[]>;
  /** 通し番号(No)を自動採番して追加 */
  addEntries(tid: string, inputs: EntryInput[]): Promise<Entry[]>;
  updateEntry(id: string, patch: Partial<EntryInput>): Promise<Entry>;
  deleteEntry(id: string): Promise<void>;
  listUmpires(tid: string): Promise<Umpire[]>;
  addUmpire(tid: string, i: { name: string; affiliation: string }): Promise<Umpire>;
  updateUmpire(id: string, i: { name: string; affiliation: string }): Promise<Umpire>;
  deleteUmpire(id: string): Promise<void>;
  listMatches(tid: string): Promise<Match[]>;
  /** 大会の試合を丸ごと入れ替える(対戦表の作成・作り直し) */
  replaceMatches(tid: string, matches: Match[]): Promise<Match[]>;
  updateMatch(id: string, patch: MatchPatch): Promise<Match>;
  /** 大会コードの確認(ゲストのスコア入力用)。違えば Error */
  verifyScoreCode(tid: string, code: string): Promise<void>;
  /** 大会コードを添えた試合更新(ゲストのスコア入力用) */
  guestUpdateMatch(tid: string, code: string, id: string, patch: MatchPatch): Promise<void>;
  /** 試合を追加(ドロー作成・団体戦の個別試合) */
  addMatches(tid: string, matches: Match[]): Promise<Match[]>;
  deleteMatches(ids: string[]): Promise<void>;
  /** 受付コード(運営のみ) エントリーID → 4桁コード */
  listEntryCodes(tid: string): Promise<Record<string, string>>;
  /** 運営による到着受付の切替 */
  setCheckedIn(entryId: string, checkedIn: boolean): Promise<void>;
  listSubmissions(tid: string): Promise<Submission[]>;
  setSubmissionStatus(id: string, status: 'approved' | 'rejected'): Promise<void>;

  // 団体戦オーダー票(運営)
  listOrders(tid: string): Promise<OrderSubmission[]>;
  /** 運営による代理入力・修正(提出済みとして保存し、進行表へ反映) */
  saveOrderAdmin(tid: string, tieId: string, side: OrderSide, payload: OrderPayload): Promise<void>;
  /** 差し戻し(再提出を許可) */
  returnOrder(tid: string, tieId: string, side: OrderSide): Promise<void>;

  // 団体戦オーダー票(チーム代表者。ログイン不要・チーム名+4桁コードで本人確認)
  orderTeamList(tid: string, teamName: string, code: string): Promise<OrderListResult>;
  orderTeamSubmit(tid: string, tieId: string, teamName: string, code: string, payload: OrderPayload): Promise<OrderSubmitResult>;

  // ゲスト(公開中の大会だけ)
  listPublicTournaments(): Promise<Tournament[]>;
  /** 非公開・アーカイブ・存在しない場合は null */
  getPublicTournament(id: string): Promise<Tournament | null>;
  /** 公開状態や内容の変化を購読する。戻り値は購読解除。 */
  subscribeTournament(id: string, cb: (t: Tournament | null) => void): () => void;
  /** 公開中の大会のエントリーと試合(速報用)。非公開なら null */
  getPublicBoard(tid: string): Promise<{ entries: Entry[]; matches: Match[] } | null>;
  /** 試合・エントリーの更新を購読(更新があれば cb。取得は getPublicBoard で行う) */
  subscribeBoard(tid: string, cb: () => void): () => void;
  /** 選手・チームのスマホ受付。名前と受付コードが一致すれば到着済みにして、エントリー名を返す。失敗は null */
  selfCheckIn(tid: string, name: string, code: string): Promise<string | null>;
  /** 選手・ペア側からの結果送信(運営の承認待ちになる)。送れなければ false */
  submitResult(matchId: string, side: Side | null, payload: SubmissionPayload): Promise<boolean>;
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

/** ゲストのスコア入力用: 試合の保存を大会コード付きの更新に差し替えた Repository */
export function scorerRepo(base: Repository, tid: string, code: string): Repository {
  return new Proxy(base, {
    get(target, prop, recv) {
      if (prop === 'updateMatch') return async (id: string, patch: MatchPatch) => {
        await target.guestUpdateMatch(tid, code, id, patch);
        return undefined as unknown as Match;
      };
      if (prop === 'listSubmissions') return () => Promise.resolve([]);
      if (prop === 'listUmpires') return (t: string) => target.listUmpires(t).catch(() => []);
      const v = Reflect.get(target, prop, recv);
      return typeof v === 'function' ? v.bind(target) : v;
    },
  });
}
