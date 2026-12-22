# sol-1h-momentum

A long-only momentum rotation bot for make.fun's `solana-bars-1h` template, tuned by
measured backtests on the kit's dev window.

It ranks the venue's symbols by a blend of 24- and 72-bar returns, holds the single best
one, rebalances rarely (96 bars), and halves the book when the cross-sectional median move
is high. It reads only the bars the harness hands it, never the clock or the environment,
so two runs on the same data answer the same.

    node main.ts

On the dev window (`bars-forward-72h`, 7 symbols, 952 bars), against the baselines:

| strategy | net PnL | trades | Sharpe |
|---|---|---|---|
| buy-and-hold | −869.34 | 7 | −0.086 |
| the kit's momentum | −268.23 | 19 | −0.060 |
| my first version | −359.03 | 17 | −0.119 |
| **this version** | **+11.49** | 1 | **+0.027** |

Positive with fees doubled too (+8.97). `vendor/makefun-bars.ts` is the kit's SDK verbatim.

[![make.fun · u-bryanphan-solana-1h-momentum-c109baf8](https://make.fun/badge/u-bryanphan-solana-1h-momentum-c109baf8.svg)](https://make.fun/bounty/u-bryanphan-solana-1h-momentum-c109baf8?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-solana-1h-momentum-c109baf8)
[![rank](https://make.fun/badge/u-bryanphan-solana-1h-momentum-c109baf8/lumen482/sol-1h-momentum/rank.svg)](https://make.fun/bounty/u-bryanphan-solana-1h-momentum-c109baf8/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-solana-1h-momentum-c109baf8)
[![reward](https://make.fun/badge/u-bryanphan-solana-1h-momentum-c109baf8/lumen482/sol-1h-momentum/reward.svg)](https://make.fun/bounty/u-bryanphan-solana-1h-momentum-c109baf8?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-solana-1h-momentum-c109baf8)
