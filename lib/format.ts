import type { GameFormat, Tournament, TournamentKind } from './types';

export const kindLabel = (k: TournamentKind): string => (k === 'team' ? '団体戦' : '個人戦');
export const formatLabel = (f: GameFormat): string => `${f}ゲームマッチ`;

export function fmtDate(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return iso;
  return `${m[1]}年${Number(m[2])}月${Number(m[3])}日`;
}

export const totalCourts = (t: Pick<Tournament, 'venues'>): number =>
  t.venues.reduce((s, v) => s + v.courts, 0);
