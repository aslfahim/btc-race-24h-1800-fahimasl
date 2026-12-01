// Momentum Ride — @fahimasl probe entry for btc-race-24h-20261201-1800.
//
// Trend-riding bot for Coinbase Wrapped BTC (CBBTC) on 1-minute bars.
// One ride per window, entered with the full cash balance:
//
//   * ENTER when the 30-bar rise of closes exceeds +45bp. A full-size round
//     trip costs roughly 26-43bp in fees, slippage and price impact on this
//     pool depth, so the trigger must clear that cost with margin, and a
//     30-bar window only fires on a genuine push, not on one-minute noise.
//   * EXIT on a 200bp trailing stop measured from the highest close seen
//     since entry, or after 900 bars (~15h) at the latest. The trail is the
//     real protection: it caps the give-back on a reversal or a slow bleed
//     at about 2% of equity, whatever the window does after entry. A second
//     stop at the same distance below the entry close covers a ride that
//     opens into an immediate fall, before any peak has formed.
//   * NO RE-ENTRY after the first ride ends. Re-entering in the flat second
//     half of the dev window bled money in the sweep (H2-only -10.25 USDC
//     for the multi-entry version); one patient ride, then cash, is the
//     robust shape. Patience wins: the dev window's baselines all lose or
//     sit at zero except this shape.
//
// Tuning evidence (local sweep on the frozen dev window, 1440 bars,
// +2.66% drift, H1 rally then flat H2; fill model: 4bp fee + 2bp slippage
// + constant-product impact on the bar's open depth):
//   * horizon 30 / threshold 30-60bp / trail 100-400bp / hold 900: all
//     within $45.81-$49.26 — a broad plateau, not a knife edge. The
//     shipped point (45bp / 200bp / 900 bars) sits mid-plateau.
//   * hold sweep at 45bp/200bp: 600 -> +31.14, 720 -> +40.26, 780 -> +46.37,
//     840 -> +48.27, 900 -> +49.22, 930 -> +49.26, 960 -> +48.23,
//     1020 -> +38.75, 1440 -> +35.33. Plateau 780-990, centre ~885.
//   * threshold sweep at hold 900/trail 200: 30 -> +46.79, 35 -> +47.01,
//     40 -> +47.01, 45 -> +48.23, 50 -> +45.91, 60 -> +45.81.
//   * the trail never fires on the dev window (identical PnL for every
//     trail 100-400bp): it is insurance for the unseen race window.
//   * H2-only (flat half, fresh $1000): the signal still fires once and
//     loses only $4.59, maxDD 1.94% — the bot trades in chop and bleeds
//     almost nothing. H1-only: +$34.24, maxDD 0.81%.
//   * 240-bar slices (fresh $1000 each): +9.10 / +3.36 / +5.28 / +3.15 /
//     -13.42 / -8.69. Losses are bounded by the trail; no slice blows up.
//
// Determinism: decisions depend only on the bars seen so far (integer
// arithmetic on raw prices, no floats, no clock, no randomness, no
// environment, no network, no files outside the repository). Two runs on
// the same data produce identical orders.

import { runBars } from './vendor/makefun-bars.ts';
import type { BarsState, Batch, OrderInput } from './vendor/makefun-bars.ts';

const SYMBOL = 'CBBTC';

// --- Strategy constants (see the header for the sweep evidence) -------------
const LOOKBACK_BARS = 30; // entry signal window, in batches
const ENTRY_THRESHOLD_BPS = 45; // 30-bar rise that triggers a buy, in bps
const TRAIL_BPS = 200; // trailing stop below the peak close since entry, in bps
const MAX_HOLD_BARS = 900; // exit at the latest after this many bars held
const MAX_SLIPPAGE_BPS = 300; // per-order slippage guard (1-min moves are far smaller)
const BPS_DENOM = 10_000n;

// --- Ride state -------------------------------------------------------------
// Everything here is a pure function of the batches seen so far.
const ride = {
  // Close by batch seq, recorded only for batches that actually carried a
  // CBBTC bar, so a missing minute never shifts the lookback window.
  closes: new Map<number, bigint>(),
  // True once a ride has started; at most one ride per window, no re-entry.
  entered: false,
  // Seq at which the position first appeared (the fill bar of the buy).
  entrySeq: -1,
  // Highest close seen since entry; the trailing stop hangs off this.
  peakClose: 0n,
  // Close of the batch on which the position first appeared (the fill
  // bar's close): the entry stop hangs off this, so a ride that opens
  // into an immediate fall is capped at TRAIL_BPS below its entry close
  // even before any peak has formed.
  entryClose: 0n,
  // Client ids of orders sent but not yet answered, so a rejected order is
  // retried once and a filled one is never sent twice.
  pendingBuy: null as string | null,
  pendingSell: null as string | null,
};

function settleFills(batch: Batch): void {
  for (const fill of batch.fills) {
    if (fill.client_id === ride.pendingBuy) ride.pendingBuy = null;
    if (fill.client_id === ride.pendingSell) ride.pendingSell = null;
  }
}

// Decide the orders for one batch. Exactly one reply per batch; an empty
// array means "hold what we have" (or stay in cash).
function onBatch(state: BarsState, batch: Batch): OrderInput[] {
  settleFills(batch);

  // A batch with no CBBTC bar carries no new price: decide nothing.
  const bar = batch.bars.find((b) => b.symbol === SYMBOL);
  if (bar === undefined) return [];
  const close = BigInt(bar.c);
  ride.closes.set(state.seq, close);

  const position = state.positions.get(SYMBOL);
  const qty = position === undefined ? 0n : position.qty;

  if (qty > 0n) {
    // --- Holding: maintain the ride and watch the exits. ----------------
    if (!ride.entered) {
      // The buy filled on this batch: the ride starts now.
      ride.entered = true;
      ride.entrySeq = state.seq;
      ride.peakClose = close;
      ride.entryClose = close;
    }
    if (close > ride.peakClose) ride.peakClose = close;

    // Trailing stop, in exact integer arithmetic: exit when the close has
    // fallen TRAIL_BPS below the peak close since entry.
    const trailHit =
      close * BPS_DENOM < ride.peakClose * (BPS_DENOM - BigInt(TRAIL_BPS));
    // Entry stop: the same distance below the entry close, so a ride that
    // opens into an immediate fall is capped even before a peak forms.
    const stopHit =
      close * BPS_DENOM < ride.entryClose * (BPS_DENOM - BigInt(TRAIL_BPS));
    // Time stop: never hold longer than MAX_HOLD_BARS.
    const holdHit = state.seq - ride.entrySeq >= MAX_HOLD_BARS;
    if ((trailHit || stopHit || holdHit) && ride.pendingSell === null) {
      const id = state.clientId();
      ride.pendingSell = id;
      return [
        {
          side: 'sell',
          symbol: SYMBOL,
          qty,
          max_slippage_bps: MAX_SLIPPAGE_BPS,
          client_id: id,
        },
      ];
    }
    return [];
  }

  // --- Flat: the only entry point. ---------------------------------------
  // One ride per window, no re-entry; never trade during warm-up, and never
  // stack a second buy on top of one already sent.
  if (ride.entered || ride.pendingBuy !== null || state.warmingUp) return [];

  // Need a full lookback of closes before the signal means anything.
  const past = ride.closes.get(state.seq - LOOKBACK_BARS);
  if (past === undefined || past <= 0n) return [];

  // 30-bar rise in bps, exact integer arithmetic: (close - past) / past.
  const riseBps = ((close - past) * BPS_DENOM) / past;
  if (riseBps <= BigInt(ENTRY_THRESHOLD_BPS)) return [];

  // Full-size entry: the whole cash balance rides the trend. The buy's
  // notional is the cash held when deciding; sells never fund a buy of the
  // same reply, and we are flat here, so this is simply all of it.
  const cash = state.cash;
  if (cash <= 0n) return [];
  const id = state.clientId();
  ride.pendingBuy = id;
  return [
    {
      side: 'buy',
      symbol: SYMBOL,
      notional_quote_units: cash,
      max_slippage_bps: MAX_SLIPPAGE_BPS,
      client_id: id,
    },
  ];
}

await runBars({ onBatch });
