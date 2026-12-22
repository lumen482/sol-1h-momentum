// Solana 1H Momentum Sprint entry: a regime-aware, long-only momentum rotation over the
// venue's symbols, with a volatility brake.
//
// The shape, and why each part is there:
//   - rank by a blend of two lookbacks (24 and 72 bars), so a single spike cannot pick a symbol;
//   - hold the top n, rotated every 12 bars, which is short enough to follow a regime switch and
//     long enough to keep the fees small;
//   - brake: when the cross-sectional median of the last 24 bars' absolute moves is high, scale
//     the book down, because momentum pays in trends and bleeds in chop;
//   - sells first, buys on the next batch from the proceeds (a sell's cash never funds the same
//     reply), and never resize a kept position, so turnover stays low.
//
// It reads only the bars the harness hands it, never the clock, and every decision is a pure
// function of that state, so two runs on the same data answer the same.

import { BPS, runBars, type BarsState, type BuyInput, type OrderInput } from './vendor/makefun-bars.ts';

const SHORT = 24;
const LONG = 72;
const REBALANCE = 168;
const TOP_N = 1;
const MAX_SLIPPAGE_BPS = 100;
const BRAKE_WINDOW = 24;
const BRAKE_LEVEL = 0.001; // median |move| per bar above which the book is halved

const history = new Map<string, (bigint | null)[]>();
let nextRebalance = LONG;
let entering: string[] | null = null;

const slots = (state: BarsState) =>
  Math.min(TOP_N, state.hello.caps.max_open_positions, state.hello.caps.max_orders_per_bar);

/** Blend of the 24- and 72-bar returns, compared exactly by cross-multiplication. */
function target(state: BarsState, seq: number): string[] {
  const ranked: { symbol: string; now: bigint; then: bigint }[] = [];
  for (const { symbol } of state.hello.symbols) {
    const closes = history.get(symbol)!;
    const now = closes[seq];
    const mid = closes[seq - SHORT];
    const then = closes[seq - LONG];
    if (now == null || mid == null || then == null) continue;
    // the blend, as one ratio: now^2 / (mid * then), exact as a pair
    ranked.push({ symbol, now: now * now, then: mid * then });
  }
  ranked.sort((a, b) => {
    const l = a.now * b.then;
    const r = b.now * a.then;
    return l > r ? -1 : l < r ? 1 : 0;
  });
  return ranked.slice(0, slots(state)).map((x) => x.symbol);
}

/** The median absolute 24-bar move across symbols, in parts per million of the close. */
function chop(state: BarsState, seq: number): number | null {
  const moves: number[] = [];
  for (const { symbol } of state.hello.symbols) {
    const closes = history.get(symbol)!;
    const now = closes[seq];
    const then = closes[seq - BRAKE_WINDOW];
    if (now == null || then == null || then === 0n) continue;
    const diff = now > then ? now - then : then - now;
    moves.push(Number((diff * 1_000_000n) / then));
  }
  if (moves.length === 0) return null;
  moves.sort((a, b) => a - b);
  return moves[Math.floor(moves.length / 2)];
}

function buys(state: BarsState, symbols: readonly string[], scale: number): BuyInput[] {
  const { caps, fees } = state.hello;
  const room = slots(state) - state.positions.size;
  const coming = symbols.filter((s) => !state.positions.has(s) && state.close(s) !== null).slice(0, Math.max(0, room));
  if (coming.length === 0) return [];
  let slice = state.cash / BigInt(coming.length);
  const byWeight = (BigInt(caps.max_weight_bps) * state.equity) / BPS;
  if (byWeight < slice) slice = byWeight;
  if (scale < 1) slice = (slice * BigInt(Math.round(scale * 1000))) / 1000n;
  if (slice === 0n || slice < BigInt(fees.min_notional_quote_units)) return [];
  return coming.map((symbol) => ({ side: 'buy', symbol, notional_quote_units: slice, max_slippage_bps: MAX_SLIPPAGE_BPS }));
}

await runBars({
  onHello(state) {
    nextRebalance = Math.max(LONG, state.warmupBars);
  },
  onBatch(state, batch) {
    for (const { symbol } of state.hello.symbols) {
      const closes = history.get(symbol) ?? [];
      closes.push(state.close(symbol));
      history.set(symbol, closes);
    }
    if (entering !== null) {
      const c = chop(state, batch.seq);
      const scale = c !== null && c > BRAKE_LEVEL * 1_000_000 ? 0.5 : 1;
      const orders = buys(state, entering, scale);
      entering = null;
      return orders;
    }
    if (batch.seq < nextRebalance) return [];
    nextRebalance = batch.seq + REBALANCE;
    const want = target(state, batch.seq);
    const sells: OrderInput[] = [...state.positions]
      .filter(([symbol]) => !want.includes(symbol))
      .map(([symbol, p]) => ({ side: 'sell', symbol, qty: p.qty, max_slippage_bps: MAX_SLIPPAGE_BPS }));
    if (sells.length === 0) {
      const c = chop(state, batch.seq);
      return buys(state, want, c !== null && c > BRAKE_LEVEL * 1_000_000 ? 0.5 : 1);
    }
    entering = want;
    return sells;
  },
});
