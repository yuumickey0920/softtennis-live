import { shortId } from './ids';
import type { Tournament, TournamentInput, Venue } from './types';

export const MAX_COURTS_PER_VENUE = 50;

export function newVenue(name = 'メイン会場', courts = 4): Venue {
  return { id: shortId(6), name, courts };
}

/** 入力の検証と正規化。エラーなら Error を投げる。ローカル/Supabase 共通。 */
export function normalizeInput(input: TournamentInput): TournamentInput {
  const name = input.name.trim();
  if (!name) throw new Error('大会名を入力してください');
  if (name.length > 120) throw new Error('大会名は120文字以内で入力してください');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.held_on)) throw new Error('開催日を入力してください');
  if (input.kind !== 'individual' && input.kind !== 'team') throw new Error('個人戦/団体戦を選択してください');
  if (![3, 5, 7, 9].includes(input.game_format)) throw new Error('ゲーム数は3・5・7・9から選択してください');
  if (input.venues.length === 0) throw new Error('会場を1つ以上設定してください');
  const seen = new Set<string>();
  const venues = input.venues.map((v, i) => {
    const vname = v.name.trim() || `会場${i + 1}`;
    const courts = Math.trunc(Number(v.courts));
    if (!Number.isFinite(courts) || courts < 1 || courts > MAX_COURTS_PER_VENUE)
      throw new Error(`コート数は1〜${MAX_COURTS_PER_VENUE}で入力してください(${vname})`);
    let id = v.id || shortId(6);
    while (seen.has(id)) id = shortId(6);
    seen.add(id);
    return { id, name: vname, courts };
  });
  return { ...input, name, venues };
}

export function sumCourts(venues: Venue[]): number {
  return venues.reduce((s, v) => s + v.courts, 0);
}

export function buildTournament(orgId: string, raw: TournamentInput): Tournament {
  const input = normalizeInput(raw);
  const now = new Date().toISOString();
  return {
    id: shortId(10),
    org_id: orgId,
    ...input,
    court_count: sumCourts(input.venues),
    published: false,
    archived: false,
    settings: { two_step: true, self_check_in: false },
    created_at: now,
    updated_at: now,
  };
}

export function validatePasscode(code: string): string {
  const c = code.trim();
  if (!/^[0-9A-Za-z]{4,12}$/.test(c)) throw new Error('パスコードは半角英数字4〜12文字で入力してください');
  return c;
}
