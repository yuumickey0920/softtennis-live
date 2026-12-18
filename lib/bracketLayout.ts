// トーナメント表の配置計算(純粋関数)。
//  whole: 左右両翼から中央の決勝へ向かう形(左半分=前半の枠、右半分=後半の枠。エントリー番号は 左上→左下→右上→右下)
//  round: 指定ラウンドから決勝へ向かって左→右に流れる形
import type { Match } from './types';

export interface LayoutOpt {
  mode: 'whole' | 'round';
  startRound?: number;
  cardW?: number;
  cardH?: number;
  gapX?: number;
  gapY?: number;
}
export interface LNode {
  m: Match;
  x: number;
  y: number;
  col: number;
  side: 'L' | 'R' | 'C';
  /** 1回戦の枠番号(1始まり)。A側/B側 */
  posA: number | null;
  posB: number | null;
}
export interface Layout {
  nodes: LNode[];
  /** 折れ線の点列 */
  lines: [number, number][][];
  /** lines と同じ並び。その試合の勝者が次の試合へ進んだ線(赤線で辿る) */
  winLines: boolean[];
  width: number;
  height: number;
  rounds: number;
  cardW: number;
  cardH: number;
  /** 列見出し(ラウンド名) */
  headers: { x: number; label: string }[];
}

export function layoutBracket(draw: Match[], opt: LayoutOpt): Layout {
  const cardW = opt.cardW ?? 188;
  const cardH = opt.cardH ?? 52;
  const gapX = opt.gapX ?? 40;
  const gapY = opt.gapY ?? 14;
  const slotH = cardH + gapY;
  const rounds = Math.max(0, ...draw.map((m) => m.round_no));
  const by = new Map(draw.map((m) => [`${m.round_no}:${m.slot}`, m]));
  const count = (r: number) => draw.filter((m) => m.round_no === r).length;
  const labelOf = (r: number) => draw.find((m) => m.round_no === r)?.round_label || `${r}R`;
  const nodes: LNode[] = [];
  const pos = new Map<string, LNode>();
  const headers: { x: number; label: string }[] = [];
  const colW = cardW + gapX;

  if (rounds === 0) return { nodes, lines: [], winLines: [], width: 0, height: 0, rounds, cardW, cardH, headers };

  if (opt.mode === 'whole') {
    const n1 = count(1) || 1;
    const cols = rounds === 1 ? 1 : 2 * rounds - 1;
    for (const m of draw) {
      const r = m.round_no;
      const total = count(r);
      let side: LNode['side'] = 'L';
      let idx = m.slot;
      if (r === rounds) side = 'C';
      else if (m.slot >= total / 2) {
        side = 'R';
        idx = m.slot - total / 2;
      }
      const col = side === 'C' ? rounds - 1 : side === 'L' ? r - 1 : 2 * rounds - 1 - r;
      const unit = slotH * 2 ** (r - 1);
      const y = side === 'C' ? (n1 / 2) * slotH * 0.5 + 0 : (idx + 0.5) * unit;
      const node: LNode = { m, x: col * colW, y, col, side, posA: r === 1 ? 2 * m.slot + 1 : null, posB: r === 1 ? 2 * m.slot + 2 : null };
      nodes.push(node);
      pos.set(`${r}:${m.slot}`, node);
    }
    // 決勝の縦位置は、準決勝(左)の位置に合わせる
    if (rounds > 1) {
      const c = nodes.find((n) => n.side === 'C');
      const l = nodes.find((n) => n.side === 'L' && n.m.round_no === rounds - 1 && n.m.slot === 0);
      if (c && l) c.y = l.y;
    }
    for (let col = 0; col < cols; col++) {
      const r = col < rounds ? col + 1 : 2 * rounds - 1 - col;
      headers.push({ x: col * colW, label: r === rounds ? labelOf(r) : labelOf(r) });
    }
    const { lines, winLines } = buildLines(nodes, pos, cardW);
    return { nodes, lines, winLines, width: cols * colW - gapX, height: (n1 / 2) * slotH + 0 || slotH, rounds, cardW, cardH, headers };
  }

  const s = Math.min(Math.max(1, opt.startRound ?? 1), rounds);
  for (const m of draw) {
    const r = m.round_no;
    if (r < s) continue;
    const unit = slotH * 2 ** (r - s);
    const node: LNode = { m, x: (r - s) * colW, y: (m.slot + 0.5) * unit, col: r - s, side: 'L', posA: r === 1 ? 2 * m.slot + 1 : null, posB: r === 1 ? 2 * m.slot + 2 : null };
    nodes.push(node);
    pos.set(`${r}:${m.slot}`, node);
  }
  for (let r = s; r <= rounds; r++) headers.push({ x: (r - s) * colW, label: labelOf(r) });
  const cs = Math.max(1, count(s));
  const bl = buildLines(nodes, pos, cardW);
  return { nodes, lines: bl.lines, winLines: bl.winLines, width: (rounds - s + 1) * colW - gapX, height: cs * slotH, rounds, cardW, cardH, headers };
}

function buildLines(nodes: LNode[], pos: Map<string, LNode>, cardW: number): { lines: [number, number][][]; winLines: boolean[] } {
  const lines: [number, number][][] = [];
  const winLines: boolean[] = [];
  for (const n of nodes) {
    const nxt = pos.get(`${n.m.round_no + 1}:${Math.floor(n.m.slot / 2)}`);
    if (!nxt) continue;
    // 出口: 左翼・通常は右端、右翼は左端
    const fromX = n.side === 'R' ? n.x : n.x + cardW;
    const toX = n.side === 'R' ? nxt.x + cardW : nxt.x;
    const midX = (fromX + toX) / 2;
    lines.push([[fromX, n.y], [midX, n.y], [midX, nxt.y], [toX, nxt.y]]);
    winLines.push(n.m.status === 'done' && !!n.m.winner_entry_id);
  }
  return { lines, winLines };
}

/** ラウンド表示で選べる開始ラウンド */
export function roundChoices(draw: Match[]): { round: number; label: string }[] {
  const rounds = Math.max(0, ...draw.map((m) => m.round_no));
  return Array.from({ length: rounds }, (_, i) => ({ round: i + 1, label: draw.find((m) => m.round_no === i + 1)?.round_label || `${i + 1}R` }));
}
