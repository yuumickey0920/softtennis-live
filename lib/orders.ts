// 団体戦のオーダー票(可変枠・チーム代表者のスマホ提出・進行表への自動反映)。純粋関数。
import { newMatch } from './bracket';
import type { Change } from './flow';
import { formatOf, rubberLabels } from './team';
import type { Entry, Match, MatchPatch, Orders, PairInfo, TournamentSettings } from './types';

export interface OrderSlot {
  /** ダブルス=2名 / シングルス=1名 */
  names: string[];
  /** ふりがな(names と同じ並び) */
  kana: string[];
}
export interface OrderPayload {
  slots: OrderSlot[];
}
export type OrderSide = 'A' | 'B';
export interface OrderSubmission {
  id: string;
  tournament_id: string;
  tie_id: string;
  side: OrderSide;
  payload: OrderPayload;
  /** submitted=提出済み / returned=差し戻し(再提出可) */
  status: 'submitted' | 'returned';
  /** 提出時刻 HH:MM(日本時間) */
  submitted_hm: string;
  submitted_at: string;
  by_admin: boolean;
}
export interface SlotSpec {
  /** 1始まり(1番, 2番, …) */
  no: number;
  kind: 'D' | 'S';
  /** D1 / S1 / D2 … */
  label: string;
  /** 任意枠(控え・予備・空欄提出可) */
  optional: boolean;
}

/** 大会設定からオーダー票の枠(種類・必須/任意)を作る */
export function slotSpecs(s: Pick<TournamentSettings, 'team_format' | 'team_rubbers' | 'order_optional'> | undefined): SlotSpec[] {
  const fmt = formatOf(s);
  const labels = rubberLabels(fmt);
  const opt = new Set(s?.order_optional ?? []);
  return fmt.split('').map((c, i) => ({ no: i + 1, kind: c === 'S' ? 'S' : 'D', label: labels[i], optional: opt.has(i + 1) }));
}

/** 枠の種類を表す短い説明(例: 1番 D1 ダブルス) */
export const slotTitle = (sp: SlotSpec): string => `${sp.no}番 ${sp.kind === 'S' ? 'シングルス' : 'ダブルス'}${sp.optional ? '(任意)' : ''}`;

export const FORMAT_CHOICES: { key: string; label: string }[] = [
  { key: 'DSD', label: 'D-S-D(複単複 3試合)' },
  { key: 'DDS', label: 'D-D-S(複複単 3試合)' },
  { key: 'DDDD', label: '4枠制(全複 4試合)' },
  { key: 'DSDS', label: '4枠制(複単複単 4試合)' },
  { key: 'DSDSD', label: '5本勝負(複単複単複)' },
  { key: 'DDDDD', label: '5本勝負(全複)' },
];

export const emptyPayload = (specs: SlotSpec[]): OrderPayload => ({
  slots: specs.map((sp) => ({ names: Array(sp.kind === 'S' ? 1 : 2).fill(''), kana: Array(sp.kind === 'S' ? 1 : 2).fill('') })),
});

const clean = (xs: string[]): string[] => xs.map((x) => (x ?? '').trim());
export const slotFilled = (sl: OrderSlot | undefined): boolean => !!sl && clean(sl.names).some(Boolean);

/** 提出内容の検証。必須枠は全員の氏名が必要。任意枠は「完全に空」か「完全に記入」のどちらか。 */
export function checkOrderPayload(specs: SlotSpec[], p: OrderPayload): string | null {
  if (!p || !Array.isArray(p.slots) || p.slots.length !== specs.length) return `オーダーは${specs.length}枠分必要です`;
  const all: string[] = [];
  for (const sp of specs) {
    const sl = p.slots[sp.no - 1];
    const need = sp.kind === 'S' ? 1 : 2;
    const names = clean(sl.names ?? []).slice(0, need);
    const got = names.filter(Boolean).length;
    if (got === 0) {
      if (sp.optional) continue;
      return `${sp.no}番(${sp.label})の選手名を入力してください`;
    }
    if (got < need) return `${sp.no}番(${sp.label}・${sp.kind === 'S' ? 'シングルス' : 'ダブルス'})は${need}名の選手名が必要です`;
    if (new Set(names).size < names.length) return `${sp.no}番(${sp.label})に同じ選手名が2回入っています`;
    all.push(...names);
  }
  return null;
}

/** 保存用に整形(空白除去・枠ごとの人数に合わせる) */
export function normalizePayload(specs: SlotSpec[], p: OrderPayload): OrderPayload {
  return {
    slots: specs.map((sp) => {
      const need = sp.kind === 'S' ? 1 : 2;
      const sl = p.slots[sp.no - 1] ?? { names: [], kana: [] };
      const names = clean(sl.names ?? []).slice(0, need);
      const kana = clean(sl.kana ?? []).slice(0, need);
      while (names.length < need) names.push('');
      while (kana.length < need) kana.push('');
      return { names, kana };
    }),
  };
}

const pairOf = (sl: OrderSlot | undefined, affiliation: string): PairInfo | null => {
  if (!sl || !slotFilled(sl)) return null;
  const names = clean(sl.names).filter(Boolean);
  const kana = clean(sl.kana ?? []);
  return { pair: names.join('・'), players: names, kana: kana.some(Boolean) ? kana : undefined, affiliation };
};

export interface Reflect {
  adds: Match[];
  updates: Change[];
  deletes: string[];
  error?: string;
}

/**
 * 提出されたオーダー(片側だけでも可)を、団体戦の対戦の個別試合(進行表・OOP・試合一覧の元データ)へ反映する。
 * - 片方のチームだけが提出済みなら、そのチーム側のペアを先に入れ、相手側は提出されたら埋める
 * - 両チームとも空の任意枠は、個別試合を作らない(すでにあって未開始なら削除)
 * - 始まっている個別試合は変更しない
 */
export function reflectOrders(all: Match[], tie: Match, subs: OrderSubmission[], entries: Map<string, Entry>, specs: SlotSpec[]): Reflect {
  const out: Reflect = { adds: [], updates: [], deletes: [] };
  const sub = (side: OrderSide) => subs.find((s) => s.tie_id === tie.id && s.side === side);
  const sA = sub('A');
  const sB = sub('B');
  const affA = (tie.entry_a && entries.get(tie.entry_a)?.name) || '';
  const affB = (tie.entry_b && entries.get(tie.entry_b)?.name) || '';
  const exist = all.filter((m) => m.parent_id === tie.id).sort((a, b) => (a.rubber_no ?? 0) - (b.rubber_no ?? 0));
  const orders: Orders = { A: [], B: [] };
  let created = 0;
  for (const sp of specs) {
    const slA = sA?.payload.slots[sp.no - 1];
    const slB = sB?.payload.slots[sp.no - 1];
    orders.A.push(slA ? clean(slA.names) : ['', '']);
    orders.B.push(slB ? clean(slB.names) : ['', '']);
    const pa = pairOf(slA, affA);
    const pb = pairOf(slB, affB);
    const ex = exist.find((r) => r.rubber_no === sp.no);
    const wanted = !!(pa || pb) || (!sp.optional && !!(sA || sB));
    if (!wanted) {
      if (ex && ex.status === 'wait') out.deletes.push(ex.id);
      continue;
    }
    if (ex) {
      if (ex.status === 'wait' || ex.status === 'calling') out.updates.push({ id: ex.id, patch: { pair_a: pa, pair_b: pb } as MatchPatch });
      continue;
    }
    created++;
    out.adds.push(
      newMatch(tie.tournament_id, {
        category: tie.category, draw: tie.draw, kind: tie.kind, round_no: tie.round_no, slot: sp.no - 1,
        round_label: `${tie.round_label} ${sp.label}`.trim(), parent_id: tie.id, rubber_no: sp.no, entry_a: tie.entry_a, entry_b: tie.entry_b,
        game_format: tie.game_format, final_points: tie.final_points, venue_id: tie.venue_id, court_no: tie.court_no, day_no: tie.day_no,
        order_no: tie.order_no != null ? tie.order_no + sp.no - 1 : null, pair_a: pa, pair_b: pb,
      }),
    );
  }
  out.updates.push({ id: tie.id, patch: { orders } as MatchPatch });
  // 新しく作った分だけ、同じコートの後続試合の順番をずらす(最初に個別試合を作るときだけ)
  if (created && exist.length === 0 && tie.court_no != null && tie.order_no != null) {
    all.filter((m) => m.id !== tie.id && !m.parent_id && m.venue_id === tie.venue_id && m.court_no === tie.court_no && (m.order_no ?? 0) > (tie.order_no as number))
      .forEach((m) => out.updates.push({ id: m.id, patch: { order_no: (m.order_no as number) + created } as MatchPatch }));
  }
  return out;
}

/** 提出の受付可否(個別試合が始まっていたら不可) */
export function orderLockedReason(all: Match[], tie: Match): string | null {
  if (tie.status === 'done') return 'この対戦はすでに終了しています';
  if (all.some((m) => m.parent_id === tie.id && m.status !== 'wait' && m.status !== 'calling')) return 'この対戦の試合がすでに始まっています';
  return null;
}

/** チーム代表者が提出できる対戦(両チームが決まっていて、まだ始まっていない) */
export const submittableTies = (all: Match[], teamId: string): Match[] =>
  all.filter((m) => !m.parent_id && !m.bye && (m.entry_a === teamId || m.entry_b === teamId) && m.entry_a && m.entry_b && !orderLockedReason(all, m));

/** 提出状況(管理画面の一覧用) */
export type OrderState = 'none' | 'submitted' | 'returned';
export const stateOf = (subs: OrderSubmission[], tieId: string, side: OrderSide): OrderState => subs.find((s) => s.tie_id === tieId && s.side === side)?.status ?? 'none';
export const STATE_LABEL: Record<OrderState, string> = { none: '未提出', submitted: '提出済み', returned: '差し戻し中' };

/** 日本時間の HH:MM */
export function jstHm(d: Date = new Date()): string {
  const j = new Date(d.getTime() + 9 * 3600 * 1000);
  return `${String(j.getUTCHours()).padStart(2, '0')}:${String(j.getUTCMinutes()).padStart(2, '0')}`;
}

/** チーム代表者用のURLパス */
export const orderPath = (tid: string): string => `/order?tournament=${tid}`;

// ───── チーム代表者(未ログイン)向けの取得・提出 ─────
export interface OrderTeamTie {
  tie_id: string;
  round_label: string;
  draw: string;
  category: string;
  court_no: number | null;
  order_no: number | null;
  opponent: string;
  /** この対戦に出る自チームのエントリー(男子/女子で別) */
  team_id?: string;
  team_no?: number | null;
  side: OrderSide;
  status: OrderState;
  /** 自チームが提出済みの内容(相手チームの内容は絶対に含めない) */
  own: OrderPayload | null;
  own_hm: string;
  opponent_submitted: boolean;
}
export interface OrderTeamView {
  team_id: string;
  team_name: string;
  /** 通し番号(No.) */
  team_no: number | null;
  ties: OrderTeamTie[];
}
export type OrderError = 'bad' | 'locked' | 'closed' | 'started' | 'already' | 'invalid' | 'notfound';
export type OrderListResult = { ok: true; view: OrderTeamView } | { ok: false; error: OrderError };
export type OrderSubmitResult = { ok: true; submitted_hm: string } | { ok: false; error: OrderError; message?: string };
export const ORDER_ERROR_TEXT: Record<OrderError, string> = {
  bad: 'チーム名または4桁のコードが違います',
  locked: '入力ミスが続いたため、しばらく入力できません(10分後にお試しください)',
  closed: 'この大会ではオーダー票の提出を受け付けていません',
  started: 'この対戦はすでに始まっているため、提出できません。本部へご連絡ください',
  already: 'すでに提出済みです。変更したい場合は本部に「差し戻し」を依頼してください',
  invalid: '入力内容を確認してください',
  notfound: '対戦が見つかりません',
};
