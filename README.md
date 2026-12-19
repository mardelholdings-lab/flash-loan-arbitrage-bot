# Flash Loan Arbitrage Bot

An original flash-loan arbitrage system in Solidity ^0.8.20: borrow capital
for a single transaction, buy an asset where it's cheap, sell it where it's
expensive, repay the loan + fee, keep the spread. If the spread can't beat
loan + fee + minimum profit, the whole transaction reverts — the loan is
never owed and nothing is lost but gas.

Built Dec 19, 2026 as portfolio project #3 in a Solidity series aimed at
senior blockchain engineering roles. Concepts inspired by the public
flash-loan/arbitrage space (Aave-style loans, DEX searcher bots); all code
here is an original implementation, tested locally against mocks.

## How it works
1. `bot/searcher.js` (off-chain) scans two DEX prices, estimates profit after
   fee + gas buffer, and only triggers when the spread clears the threshold.
   Demo run: 2 of 4 simulated ticks trigger, 2 skip.
2. `FlashLoanArbitrage.executeArbitrage()` (owner-only) asks the lender for
   a flash loan of the money token.
3. In the lender callback it buys tokenA on the cheap DEX, sells all of it on
   the expensive DEX, checks proceeds ≥ loan + fee + minProfit, and stages
   repayment. Profit stays in the contract for the owner to withdraw.

**Test math (exact):** borrow 1,000 → buy 10 A @100 → sell @110 = 1,100 →
repay 1,005 (0.50% fee) → **95 profit**.

## Contracts
- `FlashLoanArbitrage.sol` — the strategy contract (owner-only, lender-callback-only)
- `MockFlashLender.sol` — Aave-style flash loan pool, fee in bps (test/demo)
- `MockDEX.sol` — fixed-price exchange; two instances create the spread (test/demo)
- `MockERC20.sol` — mintable test token (test/demo)

## Demo front-end (`frontend/`)
A monitoring + control dashboard for the searcher: MetaMask connect, live
MockDEX prices with the implied spread and the lender's fee, an opportunity
preview that runs the exact math of `bot/searcher.js` (buy cheap, sell dear,
minus flash fee and the searcher's gas buffer / profit threshold) and calls
WOULD EXECUTE or WOULD SKIP with the expected profit, and an execute button
that fires `executeArbitrage(tokenB, amount, dexCheap, dexExpensive)` on a
local / testnet deployment. Static HTML + ethers v6 — open
`frontend/index.html`, deploy the contracts, paste the addresses.

## Tests
`npm install && npm test` — **8/8 checks pass** (see TEST-REPORT.md):
profit math exact to the token, lender repaid + fee, unprofitable trade
reverts with zero loss, non-owner and fake-callback calls revert.

## Honest scope
Local mocks, not mainnet integrations. A production version swaps the mocks
for a real lender (Aave V3 `flashLoanSimple`) and real DEX routers (Uniswap
V2/V3), adds slippage/deadline protection and private orderflow (MEV), and
gets audited before real capital. The strategy economics — spread must clear
fee + costs or revert — are the same.
