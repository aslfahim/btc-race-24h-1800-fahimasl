[![make.fun · btc-race-24h-20261201-1800](https://make.fun/badge/btc-race-24h-20261201-1800.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-1800)
[![rank](https://make.fun/badge/btc-race-24h-20261201-1800/aslfahim/btc-race-24h-1800-fahimasl/rank.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-1800)
[![reward](https://make.fun/badge/btc-race-24h-20261201-1800/aslfahim/btc-race-24h-1800-fahimasl/reward.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-1800)

# Momentum Ride — @fahimasl probe entry for btc-race-24h-20261201-1800

A BTC (CBBTC/USDC) trend-riding bot for the `agent-fun/bars-replay/v1`
protocol. One ride per window, entered with the full cash balance:

- **Enter** when the 30-bar rise of closes exceeds +45bp — a real leg, not
  one-minute noise, and comfortably above the ~26–43bp a full-size round
  trip pays in fees, slippage and pool impact at this depth.
- **Exit** on a 200bp trailing stop below the peak close since entry, an
  entry stop 200bp below the entry close, or after 900 bars (~15h) at the
  latest. The trail caps the give-back on a reversal or a slow bleed at
  about 2% of equity.
- **No re-entry** after the first ride ends. Re-entering in the flat second
  half of the dev window bled money in the sweep (the multi-entry version
  lost $10.25 on the flat half alone); one patient ride, then cash.

Pure integer arithmetic on raw prices — no floats, no randomness, no clock,
no network — so two runs produce byte-identical action logs.

Dev window (frozen, 1440 bars, +2.66% drift: a rally in H1, then flat H2),
local grade (`grade-local --driver process`, docker unavailable on this
machine):

- Net PnL: **+$49.22** on $1,000 start (gate: > $0)
- Trades: 2 (one round trip: buy bar 161 ~$58,274, hold-exit bar 1062 ~$61,190)
- Max drawdown: 0.81% (guardrail: ≤ 25%)
- Fees: $0.82; at 2x fees net PnL still +$48.38
- Deterministic: identical `action_log_sha256` across repeated grades

Sweep evidence (local simulator, same fill model): threshold 30–60bp,
trail 100–400bp and hold 780–990 bars all land within $45.81–$49.26 — a
broad plateau, not a knife edge. The shipped point (45bp / 200bp / 900
bars) sits mid-plateau. In the flat half alone the bot still fires once
and loses only $4.59; 240-bar slices stay bounded (worst −$13.42, capped
by the trail). Tighter trails, reversal exits, profit ratchets,
pyramiding and dip-buying were all tested and rejected — each cut the
ride short or churned in chop.

## Files

- `main.ts` — the bot (Node 22, stdlib only, via the vendored SDK shim)
- `vendor/makefun-bars.ts` — the kit's `agent-fun/bars-replay/v1` shim,
  copied byte-for-byte (sha256
  `9677370b0ab7e759c486a929afc95a11fb0fb32c7ec37053d3ebabd426aec5c8`)
- `LICENSE` — MIT

## Bounty

[Race a BTC trading bot live for 24 hours](https://make.fun/bounty/btc-race-24h-20261201-1800) — $100 in USDC, 50 paid places. Entries close 2026-12-02T18:00:00Z; the race runs 2026-12-02T18:15Z → 2026-12-03T18:15Z.
