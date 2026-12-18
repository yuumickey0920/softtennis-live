// サービス運営者(プラットフォーム管理者)用 API。Supabase の op_* RPC を呼ぶ。
// 合言葉はこのタブの sessionStorage にだけ保持し、呼び出しごとにサーバーで検証する。
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { supabaseConfigured } from './config';

export interface OpOrg { id: string; name: string; suspended: boolean; created_at: string; owner_email: string | null; members: number; tournaments: number }
export interface OpTournament {
  id: string; name: string; org_id: string; org_name: string; held_on: string | null; kind: string;
  published: boolean; archived: boolean; suspended: boolean; entries: number; matches: number; done: number;
}
export interface OpNotice { id: string; kind: 'info' | 'warn' | 'urgent'; title: string; body: string; active: boolean; created_at: string }
export interface OpLog { id: number; at: string; action: string; target: string | null; detail: string | null }
export interface OpStats { orgs: number; tournaments: number; published: number; entries: number; matches: number; live: number }
export interface OpOverview { stats: OpStats; orgs: OpOrg[]; tournaments: OpTournament[]; notices: OpNotice[]; log: OpLog[] }
export interface OpMatch { id: string; status: string; draw: string | null; round_label: string | null; parent_id: string | null; a: string | null; b: string | null; games_a: number; games_b: number }

let client: SupabaseClient | null = null;
function sb(): SupabaseClient {
  if (!client) {
    client = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL as string, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY as string, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
  }
  return client;
}

export const operatorAvailable = supabaseConfigured;
const KEY = 'sugulive.operator.pass';
export const getPass = (): string => {
  try { return sessionStorage.getItem(KEY) ?? ''; } catch { return ''; }
};
export const setPass = (v: string) => {
  try { if (v) sessionStorage.setItem(KEY, v); else sessionStorage.removeItem(KEY); } catch { /* 保存できなくても動作する */ }
};

export const OP_ERRORS: Record<string, string> = {
  bad: '合言葉が違います',
  locked: '失敗が続いたため15分ロックされています。しばらくしてからお試しください',
  short: '合言葉は10文字以上にしてください',
  kind: '操作の種類が不正です',
};

async function call<T = Record<string, unknown>>(fn: string, args: Record<string, unknown>): Promise<T> {
  const r = await sb().rpc(fn, args);
  if (r.error) throw new Error('通信に失敗しました');
  const d = r.data as { ok: boolean; error?: string } & T;
  if (!d?.ok) throw new Error(OP_ERRORS[d?.error ?? ''] ?? '操作に失敗しました');
  return d;
}

export const opLogin = (p: string) => call('op_login', { p });
export const opOverview = async (): Promise<OpOverview> => (await call<OpOverview>('op_overview', { p: getPass() }));
export const opSetSuspended = (kind: 'org' | 'tournament', id: string, on: boolean) => call('op_set_suspended', { p: getPass(), k: kind, tid: id, v: on });
export const opUpdateTournament = (id: string, name: string, published: boolean, archived: boolean) =>
  call('op_update_tournament', { p: getPass(), tid: id, nm: name, pub: published, arch: archived });
export const opMatches = (tid: string) => call<{ matches: OpMatch[] }>('op_matches', { p: getPass(), tid });
export const opResetMatch = (id: string) => call('op_reset_match', { p: getPass(), mid: id });
export const opResetPasscode = (tid: string) => call('op_reset_passcode', { p: getPass(), tid });
export const opDelete = (kind: 'org' | 'tournament' | 'match', id: string) => call('op_delete', { p: getPass(), k: kind, tid: id });
export const opNoticeSave = (n: { id?: string; kind: string; title: string; body: string; active: boolean }) =>
  call('op_notice_save', { p: getPass(), nid: n.id ?? '', k: n.kind, t: n.title, b: n.body, act: n.active });
export const opNoticeDelete = (id: string) => call('op_notice_delete', { p: getPass(), nid: id });
export const opChangePass = (np: string) => call('op_change_pass', { p: getPass(), np });

/** 利用者向けに表示する全体のお知らせ(有効なもののみ) */
export async function fetchPlatformNotices(): Promise<OpNotice[]> {
  if (!supabaseConfigured) return [];
  const r = await sb().from('platform_notices').select('*').eq('active', true).order('created_at', { ascending: false });
  return r.error ? [] : ((r.data ?? []) as OpNotice[]);
}
export async function fetchAccountSuspended(): Promise<boolean> {
  if (!supabaseConfigured) return false;
  // 連盟ログイン済みのセッションが必要なため、通常の(セッション保持する)クライアントを使う
  const { getSupabase } = await import('./repo-supabase');
  const r = await getSupabase().rpc('account_suspended');
  return r.error ? false : Boolean(r.data);
}
