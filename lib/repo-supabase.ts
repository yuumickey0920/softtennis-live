// Supabase 実装。Auth / PostgreSQL(RLS) / Realtime を使う。
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { normalizeMatch } from './bracket';
import type { OrderError, OrderSubmission, OrderTeamView } from './orders';
import type { Repository } from './repository';
import type { Entry, EntryInput, TournamentSettings, Match, MatchPatch, Session, Submission, SubmissionPayload, Tournament, TournamentInput, Umpire, Venue } from './types';
import type { Side } from './tennisEngine';
import { normalizeInput, sumCourts, validatePasscode } from './tournament';
import { DEFAULT_PASSCODE } from './config';

let client: SupabaseClient | null = null;
function sb(): SupabaseClient {
  if (!client) {
    client = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL as string, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY as string, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    });
  }
  return client;
}

export const getSupabase = (): SupabaseClient => sb();

const CODE_ERR: Record<string, string> = { bad: '大会コードが違います', locked: '失敗が続いたため10分間ロックされています', closed: 'この大会は現在スコア入力を受け付けていません', nomatch: '試合が見つかりません' };

/** Supabase のエラーを日本語メッセージの Error に */
function fail(e: { message?: string; code?: string } | null | undefined, fallback = '通信に失敗しました'): never {
  const m = e?.message ?? '';
  let msg = fallback;
  if (/Invalid login credentials/i.test(m)) msg = 'メールアドレスまたはパスワードが正しくありません';
  else if (/already registered|already been registered/i.test(m)) msg = 'このメールアドレスは既に登録されています';
  else if (/Email not confirmed/i.test(m)) msg = 'メールの確認が完了していません。届いたメールのリンクを開いてください';
  else if (/at least \d+ characters|weak password/i.test(m)) msg = 'パスワードは6文字以上で入力してください';
  else if (/rate limit|too many/i.test(m)) msg = 'リクエストが多すぎます。しばらく待ってからお試しください';
  else if (/Failed to fetch|NetworkError/i.test(m)) msg = 'ネットワークに接続できません';
  else if (/row-level security|permission denied/i.test(m)) msg = '権限がありません';
  else if (m) msg = `${fallback}(${m})`;
  throw new Error(msg);
}

interface Row {
  id: string;
  org_id: string;
  name: string;
  held_on: string | null;
  kind: Tournament['kind'];
  game_format: Tournament['game_format'];
  court_count: number;
  venues: Venue[] | null;
  published: boolean;
  archived: boolean;
  settings: Tournament['settings'] | null;
  created_at: string;
  updated_at: string;
}
const toT = (r: Row): Tournament => ({
  ...r,
  held_on: r.held_on ?? '',
  venues: r.venues ?? [],
  settings: r.settings ?? {},
});

const toPayload = (n: TournamentInput) => ({
  name: n.name,
  held_on: n.held_on,
  kind: n.kind,
  game_format: n.game_format,
  venues: n.venues,
  court_count: sumCourts(n.venues),
});

async function buildSession(): Promise<Session | null> {
  const { data } = await sb().auth.getSession();
  const user = data.session?.user;
  if (!user) return null;
  const mem = await sb().from('organization_members').select('org_id').eq('user_id', user.id).limit(1);
  if (mem.error) fail(mem.error, '連盟情報の取得に失敗しました');
  let orgId = mem.data?.[0]?.org_id as string | undefined;
  if (!orgId) {
    // メール確認後の初回ログインなど、まだ連盟が無い場合はサインアップ時の入力から作成する
    const meta = (user.user_metadata ?? {}) as { org_name?: string };
    const r = await sb().rpc('create_organization', { org_name: meta.org_name ?? '' });
    if (r.error) fail(r.error, '連盟の作成に失敗しました');
    orgId = r.data as string;
  }
  const org = await sb().from('organizations').select('name').eq('id', orgId).maybeSingle();
  return { user_id: user.id, email: user.email ?? '', org_id: orgId, org_name: (org.data?.name as string) ?? '', demo: false };
}

const toMatch = (r: Match): Match => normalizeMatch({
  ...r,
  games: r.games ?? [],
  score_log: r.score_log ?? [],
  warnings: r.warnings ?? [],
  timeouts: r.timeouts ?? [],
});
const toEntry = (r: Entry): Entry => ({ ...r, players: r.players ?? [], category: r.category ?? '' });

export function createSupabaseRepository(): Repository {
  const one = async (id: string): Promise<Tournament | null> => {
    const r = await sb().from('tournaments').select('*').eq('id', id).maybeSingle();
    if (r.error) fail(r.error, '大会の取得に失敗しました');
    return r.data ? toT(r.data as Row) : null;
  };
  const patch = async (id: string, values: Record<string, unknown>): Promise<Tournament> => {
    const r = await sb().from('tournaments').update(values).eq('id', id).select('*').maybeSingle();
    if (r.error) fail(r.error, '更新に失敗しました');
    if (!r.data) throw new Error('大会が見つかりません');
    return toT(r.data as Row);
  };
  const publicOne = async (id: string): Promise<Tournament | null> => {
    // ログイン中の運営者にも「公開中」のものだけを返す(ゲスト画面は常に公開状態で判定)
    const r = await sb().from('tournaments').select('*').eq('id', id).eq('published', true).eq('archived', false).maybeSingle();
    if (r.error) fail(r.error, '大会の取得に失敗しました');
    return r.data ? toT(r.data as Row) : null;
  };

  return {
    kind: 'supabase',

    getSession: buildSession,

    async signUp({ email, password, orgName }) {
      const name = orgName.trim();
      if (!name) throw new Error('連盟・主催者名を入力してください');
      const r = await sb().auth.signUp({
        email: email.trim(),
        password,
        options: { data: { org_name: name.slice(0, 80) } },
      });
      if (r.error) fail(r.error, '登録に失敗しました');
      // 既存メールの場合 Supabase は identities が空の user を返す
      if (r.data.user && (r.data.user.identities?.length ?? 1) === 0) throw new Error('このメールアドレスは既に登録されています');
      if (!r.data.session) return { session: null, needsConfirmation: true };
      return { session: await buildSession(), needsConfirmation: false };
    },

    async signIn(email, password) {
      const r = await sb().auth.signInWithPassword({ email: email.trim(), password });
      if (r.error) fail(r.error, 'ログインに失敗しました');
      const s = await buildSession();
      if (!s) throw new Error('ログインに失敗しました');
      return s;
    },

    async signInDemo() {
      throw new Error('デモはブラウザ内モックで動作します');
    },

    async signOut() {
      await sb().auth.signOut();
    },

    async listTournaments(orgId, opts) {
      let q = sb().from('tournaments').select('*').eq('org_id', orgId);
      if (!opts?.includeArchived) q = q.eq('archived', false);
      const r = await q.order('held_on', { ascending: false }).order('created_at', { ascending: false });
      if (r.error) fail(r.error, '大会一覧の取得に失敗しました');
      return (r.data as Row[]).map(toT);
    },

    getTournament: one,

    async createTournament(orgId, input) {
      const n = normalizeInput(input);
      const r = await sb()
        .from('tournaments')
        .insert({ org_id: orgId, ...toPayload(n), settings: { two_step: true, self_check_in: false, schedule_pattern: 'standard' } })
        .select('*')
        .single();
      if (r.error) fail(r.error, '大会の作成に失敗しました');
      return toT(r.data as Row);
    },

    async updateTournament(id, input) {
      return patch(id, toPayload(normalizeInput(input)));
    },

    async duplicateTournament(id) {
      const src = await one(id);
      if (!src) throw new Error('大会が見つかりません');
      const n = normalizeInput({
        name: `${src.name} (コピー)`.slice(0, 100),
        held_on: src.held_on,
        kind: src.kind,
        game_format: src.game_format,
        venues: src.venues,
      });
      const r = await sb()
        .from('tournaments')
        .insert({ org_id: src.org_id, ...toPayload(n), settings: src.settings, published: false })
        .select('*')
        .single();
      if (r.error) fail(r.error, '複製に失敗しました');
      const copy = toT(r.data as Row);
      const code = await this.getPasscode(src.id).catch(() => DEFAULT_PASSCODE);
      if (code !== DEFAULT_PASSCODE) await this.setPasscode(copy.id, code);
      return copy;
    },

    async setArchived(id, archived) {
      return patch(id, archived ? { archived: true, published: false } : { archived: false });
    },

    async deleteTournament(id) {
      const r = await sb().from('tournaments').delete().eq('id', id);
      if (r.error) fail(r.error, '削除に失敗しました');
    },

    async setPublished(id, published) {
      return patch(id, { published });
    },

    async getPasscode(id) {
      const r = await sb().from('tournament_secrets').select('admin_passcode').eq('tournament_id', id).maybeSingle();
      if (r.error) fail(r.error, 'パスコードの取得に失敗しました');
      return (r.data?.admin_passcode as string | undefined) ?? DEFAULT_PASSCODE;
    },

    async setPasscode(id, code) {
      const c = validatePasscode(code);
      const r = await sb().from('tournament_secrets').upsert({ tournament_id: id, admin_passcode: c });
      if (r.error) fail(r.error, 'パスコードの保存に失敗しました');
    },

    async listEntries(tid) {
      const r = await sb().from('entries').select('*').eq('tournament_id', tid).order('seed', { ascending: true, nullsFirst: false }).order('created_at', { ascending: true });
      if (r.error) fail(r.error, 'エントリーの取得に失敗しました');
      return (r.data as Entry[]).map(toEntry);
    },

    async addEntries(tid, inputs) {
      if (inputs.some((i) => !i.name.trim())) throw new Error('名前が空のエントリーがあります');
      const last = await sb().from('entries').select('seed').eq('tournament_id', tid).order('seed', { ascending: false, nullsFirst: false }).limit(1);
      if (last.error) fail(last.error, 'エントリーの追加に失敗しました');
      let next = ((last.data?.[0]?.seed as number | null) ?? 0) + 1;
      const rows = inputs.map((i) => ({
        tournament_id: tid,
        seed: i.seed ?? next++,
        name: i.name.trim(),
        affiliation: i.affiliation.trim(),
        players: i.players.map((p) => p.trim()).filter(Boolean).slice(0, 12),
        category: (i.category ?? '').trim(),
      }));
      const r = await sb().from('entries').insert(rows).select('*');
      if (r.error) fail(r.error, 'エントリーの追加に失敗しました');
      return (r.data as Entry[]).map(toEntry).sort((a, b) => (a.seed ?? 1e9) - (b.seed ?? 1e9));
    },

    async updateEntry(id, patch) {
      const v: Record<string, unknown> = {};
      if (patch.name !== undefined) {
        if (!patch.name.trim()) throw new Error('名前を入力してください');
        v.name = patch.name.trim();
      }
      if (patch.affiliation !== undefined) v.affiliation = patch.affiliation.trim();
      if (patch.players !== undefined) v.players = patch.players.map((p) => p.trim()).filter(Boolean).slice(0, 12);
      if (patch.seed !== undefined) v.seed = patch.seed;
      if (patch.category !== undefined) v.category = patch.category.trim();
      if (patch.withdrawn !== undefined) v.withdrawn = patch.withdrawn;
      const r = await sb().from('entries').update(v).eq('id', id).select('*').single();
      if (r.error) fail(r.error, 'エントリーの更新に失敗しました');
      return toEntry(r.data as Entry);
    },

    async deleteEntry(id) {
      const used = await sb().from('matches').select('id').or(`entry_a.eq.${id},entry_b.eq.${id}`).limit(1);
      if (used.error) fail(used.error, '削除に失敗しました');
      if ((used.data?.length ?? 0) > 0) throw new Error('対戦表に組み込まれているため削除できません。先に対戦表を作り直してください');
      const r = await sb().from('entries').delete().eq('id', id);
      if (r.error) fail(r.error, '削除に失敗しました');
    },

    async listUmpires(tid) {
      const r = await sb().from('umpires').select('*').eq('tournament_id', tid).order('created_at', { ascending: true });
      if (r.error) fail(r.error, '担当者リストの取得に失敗しました');
      return r.data as Umpire[];
    },

    async addUmpire(tid, i) {
      const name = i.name.trim();
      if (!name) throw new Error('名前を入力してください');
      const r = await sb().from('umpires').insert({ tournament_id: tid, name, affiliation: i.affiliation.trim() }).select('*').single();
      if (r.error) fail(r.error, '追加に失敗しました');
      return r.data as Umpire;
    },

    async updateUmpire(id, i) {
      if (!i.name.trim()) throw new Error('名前を入力してください');
      const r = await sb().from('umpires').update({ name: i.name.trim(), affiliation: i.affiliation.trim() }).eq('id', id).select('*').single();
      if (r.error) fail(r.error, '更新に失敗しました');
      return r.data as Umpire;
    },

    async deleteUmpire(id) {
      const r = await sb().from('umpires').delete().eq('id', id);
      if (r.error) fail(r.error, '削除に失敗しました');
    },

    async listMatches(tid) {
      const r = await sb().from('matches').select('*').eq('tournament_id', tid).order('round_no', { ascending: true }).order('slot', { ascending: true });
      if (r.error) fail(r.error, '試合の取得に失敗しました');
      return (r.data as Match[]).map(toMatch);
    },

    async replaceMatches(tid, matches) {
      const del = await sb().from('matches').delete().eq('tournament_id', tid);
      if (del.error) fail(del.error, '対戦表の作成に失敗しました');
      const out: Match[] = [];
      for (let i = 0; i < matches.length; i += 100) {
        const r = await sb().from('matches').insert(matches.slice(i, i + 100)).select('*');
        if (r.error) fail(r.error, '対戦表の作成に失敗しました');
        out.push(...(r.data as Match[]));
      }
      return out.map(toMatch).sort((a, b) => a.round_no - b.round_no || a.slot - b.slot);
    },

    async verifyScoreCode(tid, code) {
      const r = await sb().rpc('guest_check_code', { tid, code });
      if (r.error) fail(r.error, '通信に失敗しました');
      const d = r.data as { ok: boolean; error?: string };
      if (!d?.ok) throw new Error(CODE_ERR[d?.error ?? ''] ?? '確認に失敗しました');
    },

    async guestUpdateMatch(tid, code, id, patch: MatchPatch) {
      const r = await sb().rpc('guest_update_match', { tid, code, mid: id, patch });
      if (r.error) fail(r.error, '試合の保存に失敗しました');
      const d = r.data as { ok: boolean; error?: string };
      if (!d?.ok) throw new Error(CODE_ERR[d?.error ?? ''] ?? '試合の保存に失敗しました');
    },

    async updateMatch(id, patch: MatchPatch) {
      const r = await sb().from('matches').update(patch).eq('id', id).select('*').single();
      if (r.error) fail(r.error, '試合の保存に失敗しました');
      return toMatch(r.data as Match);
    },

    async addMatches(tid, matches) {
      const out: Match[] = [];
      for (let i = 0; i < matches.length; i += 100) {
        const r = await sb().from('matches').insert(matches.slice(i, i + 100).map((m) => ({ ...m, tournament_id: tid }))).select('*');
        if (r.error) fail(r.error, '試合の追加に失敗しました');
        out.push(...(r.data as Match[]));
      }
      return out.map(toMatch);
    },

    async deleteMatches(ids) {
      for (let i = 0; i < ids.length; i += 100) {
        const r = await sb().from('matches').delete().in('id', ids.slice(i, i + 100));
        if (r.error) fail(r.error, '試合の削除に失敗しました');
      }
    },

    async listEntryCodes(tid) {
      const r = await sb().from('entry_codes').select('entry_id,code').eq('tournament_id', tid);
      if (r.error) fail(r.error, '受付コードの取得に失敗しました');
      return Object.fromEntries((r.data as { entry_id: string; code: string }[]).map((x) => [x.entry_id, x.code]));
    },

    async setCheckedIn(entryId, checkedIn) {
      const r = await sb().from('entries').update({ checked_in: checkedIn, checked_in_at: checkedIn ? new Date().toISOString() : null }).eq('id', entryId);
      if (r.error) fail(r.error, '受付の更新に失敗しました');
    },

    async listOrders(tid) {
      const r = await sb().from('order_submissions').select('*').eq('tournament_id', tid);
      if (r.error) fail(r.error, 'オーダー票の取得に失敗しました');
      return r.data as OrderSubmission[];
    },

    async saveOrderAdmin(_tid, tieId, side, payload) {
      const r = await sb().rpc('order_admin_save', { p_tie: tieId, p_side: side, p_payload: payload });
      if (r.error) fail(r.error, 'オーダーの保存に失敗しました');
    },

    async returnOrder(tid, tieId, side) {
      const r = await sb().from('order_submissions').update({ status: 'returned' }).eq('tournament_id', tid).eq('tie_id', tieId).eq('side', side);
      if (r.error) fail(r.error, '差し戻しに失敗しました');
    },

    async orderTeamList(tid, teamName, code) {
      const r = await sb().rpc('order_team_list', { p_tid: tid, p_name: teamName, p_code: code });
      if (r.error) fail(r.error, 'オーダー票の取得に失敗しました');
      const d = r.data as { ok: boolean; error?: OrderError } & Partial<OrderTeamView>;
      if (!d?.ok) return { ok: false, error: d?.error ?? 'bad' };
      return { ok: true, view: { team_id: d.team_id!, team_name: d.team_name!, team_no: d.team_no ?? null, ties: d.ties ?? [] } };
    },

    async orderTeamSubmit(tid, tieId, teamName, code, payload) {
      const r = await sb().rpc('order_team_submit', { p_tid: tid, p_tie: tieId, p_name: teamName, p_code: code, p_payload: payload });
      if (r.error) fail(r.error, '提出に失敗しました');
      const d = r.data as { ok: boolean; error?: OrderError; submitted_hm?: string };
      return d?.ok ? { ok: true, submitted_hm: d.submitted_hm ?? '' } : { ok: false, error: d?.error ?? 'invalid' };
    },

    async selfCheckIn(tid, name, code) {
      const r = await sb().rpc('self_check_in_code', { p_tid: tid, p_name: name, p_code: code });
      if (r.error) fail(r.error, '受付に失敗しました');
      return (r.data as string | null) ?? null;
    },

    async updateSettings(id, settings: TournamentSettings) {
      return patch(id, { settings });
    },

    async listSubmissions(tid) {
      const r = await sb().from('match_submissions').select('*').eq('tournament_id', tid).order('created_at', { ascending: false });
      if (r.error) fail(r.error, '選手送信の取得に失敗しました');
      return r.data as Submission[];
    },

    async setSubmissionStatus(id, status) {
      const r = await sb().from('match_submissions').update({ status }).eq('id', id);
      if (r.error) fail(r.error, '更新に失敗しました');
    },

    async getPublicBoard(tid) {
      const t = await publicOne(tid);
      if (!t) return null;
      const [e, m] = await Promise.all([
        sb().from('entries').select('*').eq('tournament_id', tid).order('seed', { ascending: true, nullsFirst: false }),
        sb().from('matches').select('*').eq('tournament_id', tid).order('round_no', { ascending: true }).order('slot', { ascending: true }),
      ]);
      if (e.error) fail(e.error, '読み込みに失敗しました');
      if (m.error) fail(m.error, '読み込みに失敗しました');
      return { entries: (e.data as Entry[]).map(toEntry), matches: (m.data as Match[]).map(toMatch) };
    },

    subscribeBoard(tid, cb) {
      let timer: ReturnType<typeof setTimeout> | null = null;
      const fire = () => {
        if (timer) return;
        timer = setTimeout(() => {
          timer = null;
          cb();
        }, 150);
      };
      const ch = sb()
        .channel(`board:${tid}`)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'matches', filter: `tournament_id=eq.${tid}` }, fire)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'entries', filter: `tournament_id=eq.${tid}` }, fire)
        .subscribe();
      // Realtime が届かない環境向けに定期取得でも補う
      const poll = setInterval(() => {
        if (document.visibilityState === 'visible') cb();
      }, 8000);
      return () => {
        if (timer) clearTimeout(timer);
        clearInterval(poll);
        void sb().removeChannel(ch);
      };
    },

    async submitResult(matchId: string, side: Side | null, payload: SubmissionPayload) {
      const r = await sb().rpc('submit_match_result', { p_match_id: matchId, p_side: side, p_payload: payload });
      if (r.error) {
        if (/too many pending/i.test(r.error.message)) throw new Error('送信が多すぎます。運営の承認をお待ちください');
        fail(r.error, '送信に失敗しました');
      }
      return r.data === true;
    },

    async listPublicTournaments() {
      const r = await sb().from('tournaments').select('*').eq('published', true).eq('archived', false).order('held_on', { ascending: false });
      if (r.error) fail(r.error, '大会一覧の取得に失敗しました');
      return (r.data as Row[]).map(toT);
    },

    getPublicTournament: publicOne,

    subscribeTournament(id, cb) {
      let last = '';
      let alive = true;
      const refresh = async () => {
        try {
          const t = await publicOne(id);
          const sig = JSON.stringify(t);
          if (alive && sig !== last) {
            last = sig;
            cb(t);
          }
        } catch {
          /* 一時的な通信エラーは次回に任せる */
        }
      };
      const ch = sb()
        .channel(`tournament:${id}`)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'tournaments', filter: `id=eq.${id}` }, () => void refresh())
        .subscribe();
      // 非公開に戻した更新は RLS によりゲストへ Realtime 配信されないため、定期取得でも補う
      const timer = setInterval(() => void refresh(), 10000);
      const onVis = () => {
        if (document.visibilityState === 'visible') void refresh();
      };
      document.addEventListener('visibilitychange', onVis);
      return () => {
        alive = false;
        clearInterval(timer);
        document.removeEventListener('visibilitychange', onVis);
        void sb().removeChannel(ch);
      };
    },
  };
}
