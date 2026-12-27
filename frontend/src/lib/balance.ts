/** Shares a handful of cards between two columns so they end as level as they can. Tries every split,
 *  and keeps the cards in their usual order, so a report always reads the same way down. */
export function balance<T extends { height: number }>(cards: T[]): [T[], T[]] {
  const total = cards.reduce((sum, c) => sum + c.height, 0);
  let best = 0, gap = Infinity;
  // Each bit puts one card in the second column. The first card always stays in the first.
  for (let split = 0; split < 2 ** cards.length; split += 2) {
    const second = cards.reduce((sum, c, i) => sum + (split >> i & 1 ? c.height : 0), 0), off = Math.abs(total - 2 * second);
    if (off < gap) { gap = off; best = split; }
  }
  return [cards.filter((_, i) => !(best >> i & 1)), cards.filter((_, i) => best >> i & 1)];
}
