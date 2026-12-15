// ブラウザ内モック(localStorage)。Supabase 未設定時・デモ時に同じ画面フローを動かすための実装。
// 別端末とは共有されない。
import type { Repository } from './repository';
import type { Session, Tournament, TournamentInput } from './types';
import { buildTournament, newVenue, normalizeInput, sumCourts, validatePasscode } from './tournament';
import { shortId } from './ids';
import { DEFAULT_PASSCODE } from './config';

const KEY = 'sugulive:local:v1';
const EVENT = 'sugulive:local-changed';
const DEMO_USER = 'demo-user';
const DEMO_ORG = 'demo-org';

interface LocalUser {
  id: string;
  email: string;
  hash: string;
  org_id: string;
}
interface Db {
  users: LocalUser[];
  orgs: { id: string; name: string }[];
  tournaments: Tournament[];
  passcodes: Record<string, string>;
  sessionUserId: string | null;
  demoSeeded: boolean;
}

const empty = (): Db => ({ users: [], orgs: [], tournaments: [], passcodes: {}, sessionUserId: null, demoSeeded: false });

function load(): Db {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (raw) return { ...empty(), ...(JSON.parse(raw) as Partial<Db>) };
  } catch {
    /* 壊れていたら初期化 */
  }
  return empty();
}
function save(db: Db): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(db));
  } catch {
    throw new Error('ブラウザの保存領域に書き込めません(プライベートモード等)');
  }
  window.dispatchEvent(new Event(EVENT));
}

async function hash(s: string): Promise<string> {
  try {
    if (globalThis.crypto?.subtle) {
      const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('sugulive:' + s));
      return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
    }
  } catch {
    /* fallthrough */
  }
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return 'x' + (h >>> 0).toString(16);
}

function sessionOf(db: Db, u: LocalUser): Session {
  const org = db.orgs.find((o) => o.id === u.org_id);
  return { user_id: u.id, email: u.email, org_id: u.org_id, org_name: org?.name ?? '', demo: u.id === DEMO_USER };
}

function seedDemo(db: Db): void {
  if (!db.orgs.some((o) => o.id === DEMO_ORG)) db.orgs.push({ id: DEMO_ORG, name: 'デモ連盟(ブラウザ内)' });
  if (!db.users.some((u) => u.id === DEMO_USER))
    db.users.push({ id: DEMO_USER, email: 'demo@sugulive.local', hash: '', org_id: DEMO_ORG });
  if (db.demoSeeded) return;
  const year = new Date().getFullYear();
  const a = buildTournament(DEMO_ORG, {
    name: 'デモ 市民ソフトテニス大会',
    held_on: `${year}-12-20`,
    kind: 'individual',
    game_format: 7,
    venues: [
      { id: shortId(6), name: '中央公園テニスコート', courts: 4 },
      { id: shortId(6), name: '市民体育館', courts: 2 },
    ],
  });
  a.published = true;
  const b = buildTournament(DEMO_ORG, {
    name: 'デモ 秋季団体戦(準備中)',
    held_on: `${year + 1}-01-17`,
    kind: 'team',
    game_format: 5,
    venues: [newVenue('メイン会場', 6)],
  });
  db.tournaments.push(a, b);
  db.passcodes[a.id] = DEFAULT_PASSCODE;
  db.passcodes[b.id] = DEFAULT_PASSCODE;
  db.demoSeeded = true;
}

const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

export function createLocalRepository(): Repository {
  const mustOrg = (db: Db): string => {
    const u = db.users.find((x) => x.id === db.sessionUserId);
    if (!u) throw new Error('ログインが必要です');
    return u.org_id;
  };
  const mustOwn = (db: Db, id: string): Tournament => {
    const org = mustOrg(db);
    const t = db.tournaments.find((x) => x.id === id);
    if (!t || t.org_id !== org) throw new Error('大会が見つかりません');
    return t;
  };
  const touch = (t: Tournament) => {
    t.updated_at = new Date().toISOString();
  };
  const isPublic = (t: Tournament) => t.published && !t.archived;

  return {
    kind: 'local',

    async getSession() {
      const db = load();
      const u = db.users.find((x) => x.id === db.sessionUserId);
      return u ? sessionOf(db, u) : null;
    },

    async signUp({ email, password, orgName }) {
      const mail = email.trim().toLowerCase();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(mail)) throw new Error('メールアドレスの形式が正しくありません');
      if (password.length < 6) throw new Error('パスワードは6文字以上で入力してください');
      const name = orgName.trim();
      if (!name) throw new Error('連盟・主催者名を入力してください');
      const db = load();
      if (db.users.some((u) => u.email === mail)) throw new Error('このメールアドレスは既に登録されています');
      const org = { id: shortId(10), name: name.slice(0, 80) };
      const user: LocalUser = { id: shortId(12), email: mail, hash: await hash(password), org_id: org.id };
      db.orgs.push(org);
      db.users.push(user);
      db.sessionUserId = user.id;
      save(db);
      return { session: sessionOf(db, user), needsConfirmation: false };
    },

    async signIn(email, password) {
      const db = load();
      const mail = email.trim().toLowerCase();
      const u = db.users.find((x) => x.email === mail && x.id !== DEMO_USER);
      if (!u || u.hash !== (await hash(password))) throw new Error('メールアドレスまたはパスワードが正しくありません');
      db.sessionUserId = u.id;
      save(db);
      return sessionOf(db, u);
    },

    async signInDemo() {
      const db = load();
      seedDemo(db);
      db.sessionUserId = DEMO_USER;
      save(db);
      return sessionOf(db, db.users.find((u) => u.id === DEMO_USER) as LocalUser);
    },

    async signOut() {
      const db = load();
      db.sessionUserId = null;
      save(db);
    },

    async listTournaments(orgId, opts) {
      const db = load();
      return clone(
        db.tournaments
          .filter((t) => t.org_id === orgId && (opts?.includeArchived || !t.archived))
          .sort((a, b) => (a.held_on < b.held_on ? 1 : a.held_on > b.held_on ? -1 : a.created_at < b.created_at ? 1 : -1)),
      );
    },

    async getTournament(id) {
      const db = load();
      const org = db.users.find((x) => x.id === db.sessionUserId)?.org_id;
      const t = db.tournaments.find((x) => x.id === id && x.org_id === org);
      return t ? clone(t) : null;
    },

    async createTournament(orgId, input) {
      const db = load();
      if (mustOrg(db) !== orgId) throw new Error('権限がありません');
      const t = buildTournament(orgId, input);
      db.tournaments.push(t);
      db.passcodes[t.id] = DEFAULT_PASSCODE;
      save(db);
      return clone(t);
    },

    async updateTournament(id, input) {
      const db = load();
      const t = mustOwn(db, id);
      const n = normalizeInput(input);
      Object.assign(t, n, { court_count: sumCourts(n.venues) });
      touch(t);
      save(db);
      return clone(t);
    },

    async duplicateTournament(id) {
      const db = load();
      const src = mustOwn(db, id);
      const copy = buildTournament(src.org_id, {
        name: `${src.name} (コピー)`.slice(0, 120),
        held_on: src.held_on,
        kind: src.kind,
        game_format: src.game_format,
        venues: src.venues.map((v) => ({ ...v })),
      });
      copy.settings = { ...src.settings };
      db.tournaments.push(copy);
      db.passcodes[copy.id] = db.passcodes[src.id] ?? DEFAULT_PASSCODE;
      save(db);
      return clone(copy);
    },

    async setArchived(id, archived) {
      const db = load();
      const t = mustOwn(db, id);
      t.archived = archived;
      if (archived) t.published = false; // アーカイブ時は必ず非公開に戻す
      touch(t);
      save(db);
      return clone(t);
    },

    async deleteTournament(id) {
      const db = load();
      mustOwn(db, id);
      db.tournaments = db.tournaments.filter((t) => t.id !== id);
      delete db.passcodes[id];
      save(db);
    },

    async setPublished(id, published) {
      const db = load();
      const t = mustOwn(db, id);
      if (published && t.archived) throw new Error('アーカイブ済みの大会は公開できません。先に復元してください');
      t.published = published;
      touch(t);
      save(db);
      return clone(t);
    },

    async getPasscode(id) {
      const db = load();
      mustOwn(db, id);
      return db.passcodes[id] ?? DEFAULT_PASSCODE;
    },

    async setPasscode(id, code) {
      const db = load();
      mustOwn(db, id);
      db.passcodes[id] = validatePasscode(code);
      save(db);
    },

    async listPublicTournaments() {
      return clone(load().tournaments.filter(isPublic));
    },

    async getPublicTournament(id) {
      const t = load().tournaments.find((x) => x.id === id);
      return t && isPublic(t) ? clone(t) : null;
    },

    subscribeTournament(id, cb) {
      let last = '';
      const fire = () => {
        const t = load().tournaments.find((x) => x.id === id);
        const out = t && isPublic(t) ? clone(t) : null;
        const sig = JSON.stringify(out);
        if (sig !== last) {
          last = sig;
          cb(out);
        }
      };
      const onStorage = (e: StorageEvent) => {
        if (e.key === KEY || e.key === null) fire();
      };
      window.addEventListener(EVENT, fire);
      window.addEventListener('storage', onStorage);
      return () => {
        window.removeEventListener(EVENT, fire);
        window.removeEventListener('storage', onStorage);
      };
    },
  };
}
