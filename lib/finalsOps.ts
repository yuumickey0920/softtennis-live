// 決勝トーナメントの作成・反映(Repository を使う処理)
import type { Repository } from './repository';
import type { FinalsLink, Match, Tournament } from './types';
import { BYE, buildFromPositions, diffMatches, formatFor, type Slot } from './draw';

const opt = (t: Tournament, link: FinalsLink) => ({ category: link.category, draw: link.draw, gameFormat: formatFor(t, link.category, link.draw) });

/** 決勝トーナメントの試合を(全枠未定で)追加する */
export async function createFinalsMatches(repo: Repository, t: Tournament, link: FinalsLink): Promise<number> {
  const ms = buildFromPositions(t.id, link.slots.map((s) => (s === 'BYE' ? BYE : null)), opt(t, link));
  await repo.addMatches(t.id, ms);
  return ms.length;
}

export const finalsGroup = (all: Match[], link: FinalsLink): Match[] => all.filter((m) => m.category === link.category && m.draw === link.draw && m.kind === 'main' && !m.parent_id);

/** 枠配置を決勝トーナメントへ反映(既存の試合IDを引き継ぐ) */
export async function applyFinalsPositions(repo: Repository, t: Tournament, all: Match[], link: FinalsLink, positions: Slot[]): Promise<void> {
  const group = finalsGroup(all, link);
  const next = buildFromPositions(t.id, positions, opt(t, link));
  const d = diffMatches(group, next);
  for (const u of d.updates) await repo.updateMatch(u.id, u.patch);
  if (d.adds.length) await repo.addMatches(t.id, d.adds);
  if (d.deletes.length) await repo.deleteMatches(d.deletes);
}

/** 決勝トーナメントがすでに始まっている(結果が入っている)か */
export const finalsStarted = (all: Match[], link: FinalsLink): boolean => finalsGroup(all, link).some((m) => m.status !== 'wait' && m.status !== 'calling' && !m.bye);
