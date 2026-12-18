// 予選リーグ → 決勝トーナメントの連動(純粋関数)
import { seedOrder } from './bracket';
import { BYE, leagueTable, pow2, type Slot } from './draw';
import type { FinalsLink, FinalSlot, Match } from './types';

const ceilLog2 = (n: number): number => Math.round(Math.log2(pow2(n)));

/** 並び替えの候補: ブロック順を回転・反転したもの */
function orderings(blocks: number): number[][] {
  const base = Array.from({ length: blocks }, (_, i) => i);
  const out: number[][] = [];
  for (let r = 0; r < blocks; r++) {
    const rot = base.map((_, i) => base[(i + r) % blocks]);
    out.push(rot, [...rot].reverse());
  }
  const seen = new Set<string>();
  return out.filter((o) => !seen.has(o.join()) && (seen.add(o.join()), true));
}

/** 1回戦で同じブロック同士が当たらない(当たるなら遅い回戦)ようにシード順を決める */
export function finalsSeeds(blocks: number, perBlock: number): FinalSlot[] {
  const n = blocks * perBlock;
  const size = pow2(n);
  const rounds = Math.log2(size);
  const order = seedOrder(size); // 枠番号 → シード番号
  const slotOf = new Map<number, number>();
  order.forEach((s, i) => slotOf.set(s, i));
  const cand = orderings(blocks);
  let best: FinalSlot[] = [];
  let bestPen = Infinity;
  const pick: number[] = new Array(perBlock).fill(0);
  const evalSeeds = (): number => {
    const seeds: FinalSlot[] = [];
    for (let r = 0; r < perBlock; r++) cand[pick[r]].forEach((b) => seeds.push({ block: b, rank: r + 1 }));
    let pen = 0;
    for (let i = 0; i < seeds.length; i++)
      for (let j = i + 1; j < seeds.length; j++) {
        if (seeds[i].block !== seeds[j].block) continue;
        const x = (slotOf.get(i + 1) as number) ^ (slotOf.get(j + 1) as number);
        const round = Math.floor(Math.log2(x)) + 1;
        pen += 2 ** (rounds - round);
      }
    if (pen < bestPen) {
      bestPen = pen;
      best = seeds;
    }
    return pen;
  };
  const rec = (r: number) => {
    if (r === perBlock) return void evalSeeds();
    for (let c = 0; c < cand.length; c++) {
      pick[r] = c;
      rec(r + 1);
    }
  };
  rec(0);
  return best;
}

/** 決勝トーナメントの枠ごとの出どころ(枠の並びは buildFromPositions と同じ) */
export function finalsSlots(blocks: number, perBlock: number): (FinalSlot | 'BYE')[] {
  const seeds = finalsSeeds(blocks, perBlock);
  const size = pow2(seeds.length);
  return seedOrder(size).map((s) => (s <= seeds.length ? seeds[s - 1] : 'BYE'));
}

export const finalsSize = (blocks: number, perBlock: number): number => pow2(blocks * perBlock);
export const finalsRounds = (blocks: number, perBlock: number): number => ceilLog2(blocks * perBlock);

export const slotLabel = (s: FinalSlot | 'BYE', blocks: number): string =>
  s === 'BYE' ? 'BYE' : `${blocks > 1 ? `${String.fromCharCode(65 + s.block)}ブロック` : 'リーグ'}${s.rank}位`;

export interface FinalsState {
  /** 全ブロックの全試合が終了している */
  complete: boolean;
  /** 枠ごとの配置(エントリーID / BYE / null=未定) */
  positions: Slot[];
  /** 進出者の署名 */
  signature: string;
}

/** リーグの結果から決勝トーナメントの枠配置を求める */
export function resolveFinals(link: FinalsLink, matches: Match[]): FinalsState {
  const per = link.blocks.map((draw) => matches.filter((m) => m.category === link.category && m.kind === 'league' && m.draw === draw && !m.bye));
  const complete = per.length > 0 && per.every((ms) => ms.length > 0 && ms.every((m) => m.status === 'done'));
  const ranked = per.map((ms) => leagueTable(ms).map((r) => r.entryId));
  const positions: Slot[] = link.slots.map((s) => (s === 'BYE' ? BYE : (complete ? ranked[s.block]?.[s.rank - 1] ?? null : null)));
  return { complete, positions, signature: JSON.stringify(positions) };
}
