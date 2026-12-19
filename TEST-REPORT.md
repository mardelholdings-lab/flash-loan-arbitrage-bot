# Flash Loan Arbitrage Bot — Test Report

**Run:** Dec 19, 2026 · solc 0.8.20 · local Ganache chain · ethers v6
**Result: 8 passed, 0 failed** (`npm install && npm test`)

- Non-owner execution reverts
- Profitable run: borrow 1,000, buy @100, sell @110, repay 1,005 → contract keeps exactly 95
- Lender balance after the trade: repaid in full + 5 fee
- Direct callback from a non-lender address reverts
- Owner withdraws the full 95 profit
- Spread killed (both DEXes @100): trade reverts, contract loses nothing, lender stays whole

Searcher demo (`node bot/searcher.js`): 4 simulated ticks — thin spreads skip
(est. -$25 / -$45), real spreads trigger (est. +$235 / +$990).

Functional tests on local mocks. Not an audit, not mainnet.
