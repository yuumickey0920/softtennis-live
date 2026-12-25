import type { FinishReason, GameResult, PointRecord, Side } from './tennisEngine';

// データモデル。フィールド名は Supabase のテーブル列(snake_case)と一致させている。

export type TournamentKind = 'individual' | 'team';
export type GameFormat = 1 | 3 | 5 | 7 | 9;

export interface Organization {
  id: string;
  name: string;
}

/** 会場。コート数は会場ごとに持つ。 */
export interface Venue {
  id: string;
  name: string;
  courts: number;
}

export interface TournamentSettings {
  /** 結果の二者確認(選手・審判)を使う */
  two_step?: boolean;
  /** 選手のスマホからのセルフチェックインを受け付ける */
  self_check_in?: boolean;
  /** 現在適用中の進行表パターンID */
  schedule_pattern?: string;
  /** 事前登録した進行表パターン(晴天/雨天など) */
  patterns?: SchedulePattern[];
  /** 団体戦: 1対戦あたりの試合数(オーダー枠数) 既定3 */
  team_rubbers?: number;
  /** 団体戦の試合形式。D=ダブルス S=シングルス の並び(例: DSD=複単複)。未設定は DSD */
  team_format?: string;
  /** 練習試合モード(順位・勝ち上がりを前提にしない、自由な組合せ) */
  practice_mode?: boolean;
  /** 練習試合モードの設定(自校名・メンバー・既定ルール)。公式大会では使わない */
  practice?: PracticeCfg;
  /** リーグ・順番対戦で、同じチーム(所属)同士の対戦を避ける */
  avoid_same_team?: boolean;
  /** 運営からのお知らせ(ゲストのホームに表示) */
  notices?: Notice[];
  /** 団体戦: 連続する試合のオーダー提出・コート整列の期限 */
  team_deadlines?: TeamDeadlines;
  /** 予選リーグ→決勝トーナメントの連動設定 */
  finals?: FinalsLink[];
  /** 開催日数(複数日開催) 既定1 */
  days?: number;
  /** ドローごとのゲーム数(キー: `${種別}|${ドロー名}`)。予選リーグと決勝などで別々にできる */
  draw_formats?: Record<string, GameFormat>;
  /** 全体お知らせバナー(ゲストの速報の最上部に表示) */
  banner?: { text: string; on: boolean; at?: string };
  /** 団体戦: 任意枠(控え・予備・空欄提出可)の番号(1始まり) */
  order_optional?: number[];
  /** 団体戦: オーダー票の提出を受け付ける(チーム代表者のスマホ提出) */
  order_open?: boolean;
}

/** 練習試合のルール: win=何ゲーム先取か(1〜5) / final=ファイナルゲームあり / no_ad=ノーアドバンテージ */
export interface PracticeRules {
  win: 1 | 2 | 3 | 4 | 5;
  final: boolean;
  no_ad: boolean;
}
export interface PracticeMember {
  id: string;
  name: string;
  /** 所属(学校・チーム名) */
  school: string;
  /** 当日出席(欠席なら false) */
  present: boolean;
}
export interface PracticeCfg {
  /** 自校名(所属がこれと同じなら「自校」) */
  home?: string;
  members?: PracticeMember[];
  /** 既定ルール(新しく組む試合・「未開始に適用」に使う) */
  rules?: PracticeRules;
  /** コートごとのルール(キー: コート番号) */
  court_rules?: Record<string, PracticeRules>;
}

/** 決勝トーナメントの1枠の出どころ(block=0始まりのブロック番号, rank=1始まりの順位) */
export interface FinalSlot {
  block: number;
  rank: number;
}
/** 予選リーグ(各ブロック上位N組)から決勝トーナメントへつなぐ設定 */
export interface FinalsLink {
  category: string;
  /** 決勝トーナメントのドロー名 */
  draw: string;
  per_block: number;
  /** 予選リーグのドロー名(ブロック順) */
  blocks: string[];
  /** 決勝トーナメントの枠ごとの出どころ('BYE' は不戦勝枠) */
  slots: (FinalSlot | 'BYE')[];
  /** 最後に反映したときの進出者の署名(同じ結果なら再反映しない) */
  applied?: string;
}

export type NoticeKind = 'info' | 'withdraw' | 'change';
export interface Notice {
  id: string;
  kind: NoticeKind;
  title: string;
  body: string;
  pinned?: boolean;
  /** ISO 日時 */
  at: string;
}
export interface TeamDeadlines {
  enabled: boolean;
  /** 前の対戦終了から、オーダー提出までの分数(既定10) */
  order_min: number;
  /** 前の対戦終了から、コート整列までの分数(既定15) */
  assemble_min: number;
  /** 期限を過ぎてイエローカードとなるまでの猶予分数(既定5) */
  yellow_min: number;
}

export interface SchedulePattern {
  id: string;
  name: string;
  /** 試合ID → コート割当 */
  assign: Record<string, { venue_id: string | null; court_no: number | null; order_no: number | null }>;
  /** このパターンで使う会場(コート数の上書きなし。表示用メモ) */
  note?: string;
}

export interface Tournament {
  id: string;
  org_id: string;
  name: string;
  /** 開催日 YYYY-MM-DD */
  held_on: string;
  kind: TournamentKind;
  game_format: GameFormat;
  /** 全会場のコート数の合計 */
  court_count: number;
  venues: Venue[];
  /** ゲストサイト(/live)の公開スイッチ */
  published: boolean;
  archived: boolean;
  settings: TournamentSettings;
  created_at: string;
  updated_at: string;
}

export interface TournamentInput {
  name: string;
  held_on: string;
  kind: TournamentKind;
  game_format: GameFormat;
  venues: Venue[];
}

export interface Session {
  user_id: string;
  email: string;
  org_id: string;
  org_name: string;
  /** ブラウザ内モック(デモ)のセッションか */
  demo: boolean;
}

// ───── 第2段階以降で使うテーブルの型(スキーマは supabase/schema.sql に作成済み) ─────

export interface Umpire {
  id: string;
  tournament_id: string;
  name: string;
  affiliation: string;
  role: string;
}

export interface EntryInput {
  /** 表示名(個人戦は選手名を「・」でつないだ形が既定) */
  name: string;
  affiliation: string;
  /** 選手名(最大2名。サーバー選手の表示に使用) */
  players: string[];
  seed?: number | null;
  /** 種別(男/女/混合 など。同じ種別のエントリーで1つのドローを作る) */
  category?: string;
  /** 棄権 */
  withdrawn?: boolean;
}

export interface Entry {
  id: string;
  tournament_id: string;
  seed: number | null;
  name: string;
  affiliation: string;
  players: string[];
  checked_in: boolean;
  checked_in_at: string | null;
  withdrawn: boolean;
  category: string;
}

export type MatchStatus = 'wait' | 'calling' | 'live' | 'review' | 'done';

export interface Warning {
  side: Side;
  /** Y=イエロー(警告) R=レッド */
  card: 'Y' | 'R';
  /** 該当事項 */
  note: string;
}
export interface TimeoutNote {
  side: Side;
  note: string;
}

export interface Match {
  id: string;
  tournament_id: string;
  round_no: number;
  slot: number;
  round_label: string;
  /** 種別(男/女/混合 など) */
  category: string;
  venue_id: string | null;
  court_no: number | null;
  order_no: number | null;
  day_no: number;
  entry_a: string | null;
  entry_b: string | null;
  umpire_id: string | null;
  /** 正審 / 副審 / 線審(名前。未登録の手入力も可) */
  chief_umpire: string;
  assistant_umpire: string;
  line_umpire: string;
  status: MatchStatus;
  game_format: GameFormat;
  /** ファイナルゲームの先取ポイント(7 or 4) */
  final_points: number;
  /** トス: 最初にサーブを打つ側 / サイドを選択したペア */
  first_server: Side | null;
  side_pair: Side | null;
  games_a: number;
  games_b: number;
  /** 進行中ゲームのポイント(生の値) */
  points_a: number;
  points_b: number;
  winner_entry_id: string | null;
  finish_reason: FinishReason;
  input_mode: 'umpire' | 'hq' | 'self';
  /** 確定したゲームの内訳 */
  games: GameResult[];
  /** ポイント履歴(P1, P2, …) */
  score_log: PointRecord[];
  warnings: Warning[];
  timeouts: TimeoutNote[];
  winner_no: string;
  sign_confirmed: boolean;
  /** HH:MM */
  start_time: string;
  end_time: string;
  started_at: string | null;
  ended_at: string | null;
  // ── 第3段階 ──
  /** ドロー(シート)名。例: 第1トーナメント / 決勝トーナメント / コンソレーション / リーグA */
  draw: string;
  /** ドローの種類 */
  kind: DrawKind;
  /** 勝者の進出先(省略時は同じドローの次ラウンド) */
  next_id: string | null;
  next_slot: Side | null;
  /** 敗者の進出先(コンソレーション・交流戦) */
  loser_next_id: string | null;
  loser_next_slot: Side | null;
  /** 不戦勝枠(片側が BYE)。空いている側が BYE */
  bye: boolean;
  /** 団体戦: 個別試合の親(対戦)ID と試合番号 */
  parent_id: string | null;
  rubber_no: number | null;
  /** 個別試合の出場ペア(団体戦)。指定時はエントリー名より優先 */
  pair_a: PairInfo | null;
  pair_b: PairInfo | null;
  /** 団体戦: 提出されたオーダー(試合番号ごとの選手名) */
  orders: Orders | null;
  /** 棄権(R)などの理由メモ(体調不良・遅刻 など) */
  finish_note: string;
  /** サーブ順・レシーバー指定: {order:{A:0|1,B:0|1}, receivers:{"ゲーム番号":{A?,B?}}} */
  serve_cfg: ServeCfg | null;
}

/** 練習試合のルール(試合単位)。未設定は公式ルール */
export interface MatchRules {
  /** ノーアドバンテージ */
  no_ad?: boolean;
  /** ファイナルゲームなし */
  no_final?: boolean;
}

export interface ServeCfg {
  rules?: MatchRules;
  order?: Partial<Record<Side, 0 | 1>>;
  receivers?: Record<string, Partial<Record<Side, 0 | 1>>>;
}

export type DrawKind = 'main' | 'consolation' | 'league';
export interface PairInfo {
  pair: string;
  players: string[];
  /** ふりがな(オーダー票から) */
  kana?: string[];
  affiliation?: string;
}
export interface Orders {
  A: string[][];
  B: string[][];
}

export type MatchPatch = Partial<Omit<Match, 'id' | 'tournament_id'>>;

export interface Submission {
  id: string;
  tournament_id: string;
  match_id: string;
  side: Side | null;
  payload: SubmissionPayload;
  status: 'pending' | 'approved' | 'rejected';
  created_at: string;
}
export interface SubmissionPayload {
  reason: FinishReason;
  games_a: number;
  games_b: number;
  games: { a: number; b: number }[];
  winner: Side | null;
  note?: string;
}

export interface TeamTie {
  id: string;
  tournament_id: string;
  round_no: number;
  slot: number;
  team_a: string | null;
  team_b: string | null;
  status: MatchStatus;
  winner_team: string | null;
  rubbers: unknown[];
}
