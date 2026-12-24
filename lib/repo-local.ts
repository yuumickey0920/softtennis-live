// ブラウザ内モック(localStorage)。Supabase 未設定時・デモ時に同じ画面フローを動かすための実装。
// 別端末とは共有されない。
import type { Repository } from './repository';
import type { Entry, EntryInput, TournamentSettings, Match, MatchPatch, Session, Submission, SubmissionPayload, Tournament, TournamentInput, Umpire } from './types';
import type { Side } from './tennisEngine';
import { buildTournament, newVenue, normalizeInput, sumCourts, validatePasscode } from './tournament';
import { shortId } from './ids';
import { DEFAULT_PASSCODE } from './config';
import { autoAssignCourts, buildBracket, normalizeMatch } from './bracket';
import { checkOrderPayload, jstHm, normalizePayload, orderLockedReason, reflectOrders, slotSpecs, type OrderSide, type OrderSubmission, type OrderTeamTie } from './orders';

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
  entries: Entry[];
  umpires: Umpire[];
  matches: Match[];
  submissions: Submission[];
  codes: Record<string, string>;
  orders: OrderSubmission[];
}

const empty = (): Db => ({ users: [], orgs: [], tournaments: [], passcodes: {}, sessionUserId: null, demoSeeded: false, entries: [], umpires: [], matches: [], submissions: [], codes: {}, orders: [] });

function load(): Db {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (raw) {
      const db = { ...empty(), ...(JSON.parse(raw) as Partial<Db>) };
      db.matches = db.matches.map(normalizeMatch);
      db.entries = db.entries.map((e) => ({ ...e, category: e.category ?? '' }));
      db.orders = db.orders ?? [];
      return db;
    }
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
  // デモ用のエントリー8組と対戦表(コート割付済み)
  const demoNames: [string, string, string][] = [
    ['山田太郎', '鈴木次郎', '中央TC'], ['佐藤健', '高橋翔', '北高校'], ['田中大輔', '伊藤誠', '南クラブ'], ['渡辺亮', '小林優', '東大学'],
    ['加藤翼', '吉田蓮', '西TC'], ['山本悠', '中村陸', '港クラブ'], ['松本駿', '井上航', '緑ヶ丘高'], ['木村海', '林拓真', '桜TC'],
  ];
  const ents: Entry[] = demoNames.map(([p1, p2, club], i) => ({
    id: shortId(10), tournament_id: a.id, seed: i + 1, name: `${p1}・${p2}`, affiliation: club, players: [p1, p2], checked_in: false, checked_in_at: null, withdrawn: false, category: '男',
  }));
  db.entries.push(...ents);
  const ms = buildBracket(a.id, ents, { gameFormat: a.game_format, category: '男' }).map(normalizeMatch);
  ents.forEach((e) => (db.codes[e.id] = String(1000 + Math.floor(Math.random() * 9000))));
  const assign = autoAssignCourts(ms, a.venues);
  ms.forEach((m) => Object.assign(m, assign[m.id] ?? {}));
  db.matches.push(...ms);
  ['田中 主審', '森 副審', '清水 審判'].forEach((n) => db.umpires.push({ id: shortId(10), tournament_id: a.id, name: n, affiliation: '', role: 'umpire' }));
  db.passcodes[a.id] = DEFAULT_PASSCODE;
  db.passcodes[b.id] = DEFAULT_PASSCODE;
  db.demoSeeded = true;
}

const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

/** チーム名(正式名のみ)+4桁コードで本人確認 */
function sameTeamIds(db: Db, tid: string, team: Entry): Set<string> {
  const norm = (x: string) => x.replace(/[\s\u3000]/g, '');
  return new Set(db.entries.filter((e) => e.tournament_id === tid && !e.withdrawn && norm(e.name) === norm(team.name)).map((e) => e.id));
}

function teamByCode(db: Db, tid: string, name: string, code: string): Entry | null {
  const norm = (x: string) => x.replace(/[\s\u3000]/g, '');
  const nm = norm(name);
  if (!nm || nm.length > 60) return null;
  return db.entries.find((e) => e.tournament_id === tid && !e.withdrawn && db.codes[e.id] === code.trim() && norm(e.name) === nm) ?? null;
}

/** オーダーを保存し、個別試合(進行表)へ反映する */
function storeOrder(db: Db, tid: string, tieId: string, side: OrderSide, payload: OrderSubmission['payload'], byAdmin: boolean): OrderSubmission {
  const now = new Date();
  let o = db.orders.find((x) => x.tie_id === tieId && x.side === side);
  if (!o) {
    o = { id: shortId(10), tournament_id: tid, tie_id: tieId, side, payload, status: 'submitted', submitted_hm: jstHm(now), submitted_at: now.toISOString(), by_admin: byAdmin };
    db.orders.push(o);
  } else Object.assign(o, { payload, status: 'submitted', submitted_hm: jstHm(now), submitted_at: now.toISOString(), by_admin: byAdmin });
  const t = db.tournaments.find((x) => x.id === tid)!;
  const all = db.matches.filter((m) => m.tournament_id === tid);
  const tie = all.find((m) => m.id === tieId)!;
  const emap = new Map(db.entries.filter((e) => e.tournament_id === tid).map((e) => [e.id, e]));
  const r = reflectOrders(all, tie, db.orders.filter((x) => x.tie_id === tieId), emap, slotSpecs(t.settings));
  r.updates.forEach((u) => {
    const m = db.matches.find((x) => x.id === u.id);
    if (m) Object.assign(m, clone(u.patch));
  });
  const del = new Set(r.deletes);
  db.matches = db.matches.filter((m) => !del.has(m.id));
  db.matches.push(...clone(r.adds).map(normalizeMatch));
  return o;
}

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
      db.entries = db.entries.filter((x) => x.tournament_id !== id);
      db.umpires = db.umpires.filter((x) => x.tournament_id !== id);
      db.matches = db.matches.filter((x) => x.tournament_id !== id);
      db.submissions = db.submissions.filter((x) => x.tournament_id !== id);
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

    async updateSettings(id, settings: TournamentSettings) {
      const db = load();
      const t = mustOwn(db, id);
      t.settings = clone(settings);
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

    async listEntries(tid) {
      const db = load();
      mustOwn(db, tid);
      return clone(db.entries.filter((e) => e.tournament_id === tid).sort((a, b) => (a.seed ?? 1e9) - (b.seed ?? 1e9)));
    },

    async addEntries(tid, inputs) {
      const db = load();
      mustOwn(db, tid);
      let next = Math.max(0, ...db.entries.filter((e) => e.tournament_id === tid).map((e) => e.seed ?? 0)) + 1;
      const added: Entry[] = inputs.map((i) => ({
        id: shortId(10),
        tournament_id: tid,
        seed: i.seed ?? next++,
        name: i.name.trim(),
        affiliation: i.affiliation.trim(),
        players: i.players.map((p) => p.trim()).filter(Boolean).slice(0, 12),
        checked_in: false,
        checked_in_at: null,
        withdrawn: false,
        category: (i.category ?? '').trim(),
      }));
      if (added.some((e) => !e.name)) throw new Error('名前が空のエントリーがあります');
      db.entries.push(...added);
      added.forEach((e) => {
        const same = db.entries.find((x) => x.id !== e.id && x.tournament_id === e.tournament_id && x.name.replace(/[\s\u3000]/g, '') === e.name.replace(/[\s\u3000]/g, '') && db.codes[x.id]);
        db.codes[e.id] = same ? db.codes[same.id] : String(Math.floor(Math.random() * 10000)).padStart(4, '0');
      });
      save(db);
      return clone(added);
    },

    async updateEntry(id, patch) {
      const db = load();
      const e = db.entries.find((x) => x.id === id);
      if (!e) throw new Error('エントリーが見つかりません');
      mustOwn(db, e.tournament_id);
      if (patch.name !== undefined) {
        if (!patch.name.trim()) throw new Error('名前を入力してください');
        e.name = patch.name.trim();
      }
      if (patch.affiliation !== undefined) e.affiliation = patch.affiliation.trim();
      if (patch.players !== undefined) e.players = patch.players.map((p) => p.trim()).filter(Boolean).slice(0, 12);
      if (patch.seed !== undefined) e.seed = patch.seed;
      if (patch.category !== undefined) e.category = patch.category.trim();
      if (patch.withdrawn !== undefined) e.withdrawn = patch.withdrawn;
      save(db);
      return clone(e);
    },

    async deleteEntry(id) {
      const db = load();
      const e = db.entries.find((x) => x.id === id);
      if (!e) return;
      mustOwn(db, e.tournament_id);
      if (db.matches.some((m) => m.entry_a === id || m.entry_b === id)) throw new Error('対戦表に組み込まれているため削除できません。先に対戦表を作り直してください');
      db.entries = db.entries.filter((x) => x.id !== id);
      save(db);
    },

    async listUmpires(tid) {
      const db = load();
      mustOwn(db, tid);
      return clone(db.umpires.filter((u) => u.tournament_id === tid));
    },

    async addUmpire(tid, i) {
      const db = load();
      mustOwn(db, tid);
      const name = i.name.trim();
      if (!name) throw new Error('名前を入力してください');
      if (db.umpires.some((u) => u.tournament_id === tid && u.name === name)) throw new Error('同じ名前がすでに登録されています');
      const u: Umpire = { id: shortId(10), tournament_id: tid, name, affiliation: i.affiliation.trim(), role: 'umpire' };
      db.umpires.push(u);
      save(db);
      return clone(u);
    },

    async updateUmpire(id, i) {
      const db = load();
      const u = db.umpires.find((x) => x.id === id);
      if (!u) throw new Error('見つかりません');
      mustOwn(db, u.tournament_id);
      if (!i.name.trim()) throw new Error('名前を入力してください');
      u.name = i.name.trim();
      u.affiliation = i.affiliation.trim();
      save(db);
      return clone(u);
    },

    async deleteUmpire(id) {
      const db = load();
      const u = db.umpires.find((x) => x.id === id);
      if (!u) return;
      mustOwn(db, u.tournament_id);
      db.umpires = db.umpires.filter((x) => x.id !== id);
      save(db);
    },

    async listMatches(tid) {
      const db = load();
      mustOwn(db, tid);
      return clone(db.matches.filter((m) => m.tournament_id === tid).sort((a, b) => a.round_no - b.round_no || a.slot - b.slot));
    },

    async replaceMatches(tid, matches) {
      const db = load();
      mustOwn(db, tid);
      const old = new Set(db.matches.filter((m) => m.tournament_id === tid).map((m) => m.id));
      db.matches = db.matches.filter((m) => m.tournament_id !== tid).concat(clone(matches));
      db.submissions = db.submissions.filter((s) => !old.has(s.match_id));
      db.orders = db.orders.filter((o) => !old.has(o.tie_id));
      save(db);
      return clone(matches);
    },

    async verifyScoreCode(tid, code) {
      const db = load();
      if ((db.passcodes[tid] ?? DEFAULT_PASSCODE) !== code) throw new Error('大会コードが違います');
    },

    async guestUpdateMatch(tid, code, id, patch: MatchPatch) {
      const db = load();
      if ((db.passcodes[tid] ?? DEFAULT_PASSCODE) !== code) throw new Error('大会コードが違います');
      const m = db.matches.find((x) => x.id === id && x.tournament_id === tid);
      if (!m) throw new Error('試合が見つかりません');
      Object.assign(m, clone(patch));
      save(db);
    },

    async updateMatch(id, patch: MatchPatch) {
      const db = load();
      const m = db.matches.find((x) => x.id === id);
      if (!m) throw new Error('試合が見つかりません');
      mustOwn(db, m.tournament_id);
      Object.assign(m, clone(patch));
      save(db);
      return clone(m);
    },

    async addMatches(tid, matches) {
      const db = load();
      mustOwn(db, tid);
      db.matches.push(...clone(matches).map(normalizeMatch));
      save(db);
      return clone(matches);
    },

    async deleteMatches(ids) {
      const db = load();
      const set = new Set(ids);
      db.matches = db.matches.filter((m) => !set.has(m.id) && !(m.parent_id && set.has(m.parent_id)));
      db.submissions = db.submissions.filter((s) => !set.has(s.match_id));
      db.orders = db.orders.filter((o) => !set.has(o.tie_id));
      save(db);
    },

    async listOrders(tid) {
      const db = load();
      mustOwn(db, tid);
      return clone(db.orders.filter((o) => o.tournament_id === tid));
    },

    async saveOrderAdmin(tid, tieId, side, payload) {
      const db = load();
      mustOwn(db, tid);
      const t = db.tournaments.find((x) => x.id === tid);
      const tie = db.matches.find((m) => m.id === tieId && m.tournament_id === tid && !m.parent_id);
      if (!t || !tie) throw new Error('対戦が見つかりません');
      const specs = slotSpecs(t.settings);
      const err = checkOrderPayload(specs, payload);
      if (err) throw new Error(err);
      const lock = orderLockedReason(db.matches.filter((m) => m.tournament_id === tid), tie);
      if (lock) throw new Error(lock);
      storeOrder(db, tid, tieId, side, normalizePayload(specs, payload), true);
      save(db);
    },

    async returnOrder(tid, tieId, side) {
      const db = load();
      mustOwn(db, tid);
      const o = db.orders.find((x) => x.tie_id === tieId && x.side === side);
      if (o) o.status = 'returned';
      save(db);
    },

    async orderTeamList(tid, teamName, code) {
      const db = load();
      const t = db.tournaments.find((x) => x.id === tid);
      if (!t || !isPublic(t) || !t.settings.order_open) return { ok: false, error: 'closed' };
      const team = teamByCode(db, tid, teamName, code);
      if (!team) return { ok: false, error: 'bad' };
      const ids = sameTeamIds(db, tid, team);
      const mine = db.matches.filter((m) => m.tournament_id === tid && !m.parent_id && !m.bye && ((m.entry_a && ids.has(m.entry_a)) || (m.entry_b && ids.has(m.entry_b))) && m.entry_a && m.entry_b);
      const nameOf = (id: string | null) => db.entries.find((e) => e.id === id)?.name ?? '';
      const ties: OrderTeamTie[] = mine.map((m) => {
        const side: OrderSide = m.entry_a && ids.has(m.entry_a) ? 'A' : 'B';
        const tid2 = (side === 'A' ? m.entry_a : m.entry_b) as string;
        const own = db.orders.find((o) => o.tie_id === m.id && o.side === side);
        const opp = db.orders.find((o) => o.tie_id === m.id && o.side !== side);
        return {
          tie_id: m.id, round_label: m.round_label, draw: m.draw, category: m.category, court_no: m.court_no, order_no: m.order_no,
          opponent: nameOf(side === 'A' ? m.entry_b : m.entry_a), team_id: tid2, team_no: db.entries.filter((e) => e.tournament_id === tid).findIndex((e) => e.id === tid2) + 1 || null, side, status: own?.status ?? 'none', own: own ? clone(own.payload) : null,
          own_hm: own?.submitted_hm ?? '', opponent_submitted: opp?.status === 'submitted',
        };
      });
      const no = db.entries.filter((e) => e.tournament_id === tid).findIndex((e) => e.id === team.id);
      return { ok: true, view: { team_id: team.id, team_name: team.name, team_no: no >= 0 ? no + 1 : null, ties } };
    },

    async orderTeamSubmit(tid, tieId, teamName, code, payload) {
      const db = load();
      const t = db.tournaments.find((x) => x.id === tid);
      if (!t || !isPublic(t) || !t.settings.order_open) return { ok: false, error: 'closed' };
      const team = teamByCode(db, tid, teamName, code);
      if (!team) return { ok: false, error: 'bad' };
      const tie = db.matches.find((m) => m.id === tieId && m.tournament_id === tid && !m.parent_id);
      const ids = sameTeamIds(db, tid, team);
      if (!tie || !((tie.entry_a && ids.has(tie.entry_a)) || (tie.entry_b && ids.has(tie.entry_b)))) return { ok: false, error: 'notfound' };
      const side: OrderSide = tie.entry_a && ids.has(tie.entry_a) ? 'A' : 'B';
      const cur = db.orders.find((o) => o.tie_id === tieId && o.side === side);
      if (cur && cur.status === 'submitted') return { ok: false, error: 'already' };
      if (orderLockedReason(db.matches.filter((m) => m.tournament_id === tid), tie)) return { ok: false, error: 'started' };
      const specs = slotSpecs(t.settings);
      const err = checkOrderPayload(specs, payload);
      if (err) return { ok: false, error: 'invalid', message: err };
      const o = storeOrder(db, tid, tieId, side, normalizePayload(specs, payload), false);
      save(db);
      return { ok: true, submitted_hm: o.submitted_hm };
    },

    async listEntryCodes(tid) {
      const db = load();
      mustOwn(db, tid);
      const out: Record<string, string> = {};
      db.entries.filter((e) => e.tournament_id === tid).forEach((e) => (out[e.id] = db.codes[e.id] ?? ''));
      return out;
    },

    async setCheckedIn(entryId, checkedIn) {
      const db = load();
      const e = db.entries.find((x) => x.id === entryId);
      if (!e) return;
      mustOwn(db, e.tournament_id);
      e.checked_in = checkedIn;
      e.checked_in_at = checkedIn ? new Date().toISOString() : null;
      save(db);
    },

    async selfCheckIn(tid, name, code) {
      const db = load();
      const t = db.tournaments.find((x) => x.id === tid);
      if (!t || !isPublic(t) || !t.settings.self_check_in) return null;
      const norm = (s: string) => s.replace(/[\s\u3000]/g, '');
      const nm = norm(name);
      if (!nm || nm.length > 60) return null;
      const e = db.entries.find((x) => x.tournament_id === tid && !x.withdrawn && db.codes[x.id] === code.trim() && (norm(x.name) === nm || x.players.some((p) => norm(p) === nm)));
      if (!e) return null;
      e.checked_in = true;
      e.checked_in_at = e.checked_in_at ?? new Date().toISOString();
      save(db);
      return e.name;
    },

    async listSubmissions(tid) {
      const db = load();
      mustOwn(db, tid);
      return clone(db.submissions.filter((s) => s.tournament_id === tid).sort((a, b) => (a.created_at < b.created_at ? 1 : -1)));
    },

    async setSubmissionStatus(id, status) {
      const db = load();
      const s = db.submissions.find((x) => x.id === id);
      if (!s) return;
      mustOwn(db, s.tournament_id);
      s.status = status;
      save(db);
    },

    async getPublicBoard(tid) {
      const db = load();
      const t = db.tournaments.find((x) => x.id === tid);
      if (!t || !isPublic(t)) return null;
      return clone({
        entries: db.entries.filter((e) => e.tournament_id === tid).sort((a, b) => (a.seed ?? 1e9) - (b.seed ?? 1e9)),
        matches: db.matches.filter((m) => m.tournament_id === tid).sort((a, b) => a.round_no - b.round_no || a.slot - b.slot),
      });
    },

    subscribeBoard(_tid, cb) {
      const onStorage = (e: StorageEvent) => {
        if (e.key === KEY || e.key === null) cb();
      };
      window.addEventListener(EVENT, cb);
      window.addEventListener('storage', onStorage);
      return () => {
        window.removeEventListener(EVENT, cb);
        window.removeEventListener('storage', onStorage);
      };
    },

    async submitResult(matchId: string, side: Side | null, payload: SubmissionPayload) {
      const db = load();
      const m = db.matches.find((x) => x.id === matchId);
      if (!m) return false;
      const t = db.tournaments.find((x) => x.id === m.tournament_id);
      if (!t || !isPublic(t) || m.status === 'done') return false;
      if (db.submissions.filter((s) => s.match_id === matchId && s.status === 'pending').length >= 5) throw new Error('送信が多すぎます。運営の承認をお待ちください');
      db.submissions.push({ id: shortId(10), tournament_id: m.tournament_id, match_id: matchId, side, payload: clone(payload), status: 'pending', created_at: new Date().toISOString() });
      save(db);
      return true;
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
