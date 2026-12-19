// Searcher bot (demo) — the off-chain half of the arbitrage system.
// Scans two DEX prices for the same pair, estimates profit after the flash
// loan fee and a gas/slippage buffer, and only "triggers" the on-chain
// FlashLoanArbitrage contract when the spread clears the threshold.
// Demo mode uses simulated price feeds; wire `getPrice()` to real DEX
// quoters (Uniswap / PancakeSwap / etc.) and the trigger to an ethers
// contract call to run it live. No keys, no live trading in this demo.

const FLASH_FEE_BPS = 50;        // 0.50% lender fee, matches MockFlashLender
const GAS_BUFFER_USD = 15;       // estimated gas + slippage reserve
const MIN_PROFIT_USD = 25;       // do not fire below this estimated profit
const LOAN_SIZE_USD = 10000;     // simulated loan size

// Simulated feeds: price of tokenA in tokenB on each DEX
const feeds = [
  { t: 1, dexCheap: 100.0, dexExpensive: 100.4 },
  { t: 2, dexCheap: 100.0, dexExpensive: 103.0 },
  { t: 3, dexCheap: 99.5,  dexExpensive: 110.0 },
  { t: 4, dexCheap: 101.0, dexExpensive: 101.2 },
];

function evaluate({ dexCheap, dexExpensive }) {
  const amountA = LOAN_SIZE_USD / dexCheap;
  const proceeds = amountA * dexExpensive;
  const fee = (LOAN_SIZE_USD * FLASH_FEE_BPS) / 10000;
  const estProfit = proceeds - LOAN_SIZE_USD - fee - GAS_BUFFER_USD;
  return { amountA, proceeds, fee, estProfit, fire: estProfit >= MIN_PROFIT_USD };
}

for (const tick of feeds) {
  const r = evaluate(tick);
  console.log(
    `tick ${tick.t}: cheap=${tick.dexCheap} expensive=${tick.dexExpensive} ` +
    `estProfit=$${r.estProfit.toFixed(2)} -> ${r.fire ? "TRIGGER executeArbitrage()" : "skip"}`
  );
}
