/** Evening out costs one member of a household paid for everyone — pure math. */

export interface Transfer {
  from: number;
  to: number;
  amount: number;
}

const cents = (v: number) => Math.round(v * 100);

/**
 * What each member is still owed (positive) or owes: what they paid for the
 * household minus an equal share, corrected for what was already settled.
 * Counted in cents; a cent that can't be split goes to the first members.
 */
export function openBalances(
  members: number[],
  paid: Map<number, number>,
  settled: Transfer[],
): Map<number, number> {
  const total = members.reduce((t, id) => t + cents(paid.get(id) ?? 0), 0);
  const share = Math.floor(total / members.length);
  const rest = total - share * members.length;
  const balance = new Map(
    members.map((id, i) => [id, cents(paid.get(id) ?? 0) - share - (i < rest ? 1 : 0)]),
  );
  for (const s of settled) {
    if (!balance.has(s.from) || !balance.has(s.to)) continue;
    balance.set(s.from, balance.get(s.from)! + cents(s.amount));
    balance.set(s.to, balance.get(s.to)! - cents(s.amount));
  }
  return new Map([...balance].map(([id, v]) => [id, v / 100]));
}

/** The fewest payments that bring everyone to zero: biggest debt to biggest credit. */
export function transfersFor(balances: Map<number, number>): Transfer[] {
  const left = [...balances].map(([id, v]) => ({ id, v: cents(v) }));
  const out: Transfer[] = [];
  for (;;) {
    left.sort((a, b) => a.v - b.v);
    const from = left[0];
    const to = left[left.length - 1];
    const amount = Math.min(-(from?.v ?? 0), to?.v ?? 0);
    if (amount < 1) return out;
    out.push({ from: from.id, to: to.id, amount: amount / 100 });
    from.v += amount;
    to.v -= amount;
  }
}
