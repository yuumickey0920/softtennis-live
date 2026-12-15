// データモデル。フィールド名は Supabase のテーブル列(snake_case)と一致させている。

export type TournamentKind = 'individual' | 'team';
export type GameFormat = 5 | 7 | 9;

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
  /** 進行表パターン(第2段階以降で使用) */
  schedule_pattern?: string;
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
}

export type MatchStatus = 'wait' | 'live' | 'review' | 'done';

export interface Match {
  id: string;
  tournament_id: string;
  round_no: number;
  slot: number;
  round_label: string;
  venue_id: string | null;
  court_no: number | null;
  order_no: number | null;
  day_no: number;
  entry_a: string | null;
  entry_b: string | null;
  umpire_id: string | null;
  status: MatchStatus;
  game_format: GameFormat;
  final_points: number;
  games_a: number;
  games_b: number;
  points_a: number;
  points_b: number;
  winner_entry_id: string | null;
  /** normal=通常 def=棄権 ret=途中棄権 wo=不戦勝 dq=失格 */
  finish_reason: 'normal' | 'def' | 'ret' | 'wo' | 'dq';
  /** umpire=審判(進行入力) hq=本部(結果入力) */
  input_mode: 'umpire' | 'hq';
  games: { a: number; b: number; final: boolean }[];
  score_log: { k: 'a' | 'b'; g: number; f: boolean }[];
  started_at: string | null;
  ended_at: string | null;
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
