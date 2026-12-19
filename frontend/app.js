// FlashLoan arbitrage searcher dashboard — ethers v6, MetaMask, local/testnet mocks only.
// Mirrors bot/searcher.js: amountA = loan / cheapPrice; proceeds = amountA * dearPrice;
// profit = proceeds - loan - flashFee - gasBuffer; fire only if profit >= searcher threshold.
const ARB_ABI = [
  "function executeArbitrage(address tokenB, uint256 amount, address dexCheap, address dexExpensive)",
  "function minProfit() view returns (uint256)",
  "function owner() view returns (address)",
  "function lender() view returns (address)"
];
const DEX_ABI = [
  "function price() view returns (uint256)",
  "function tokenA() view returns (address)",
  "function tokenB() view returns (address)"
];
const LENDER_ABI = ["function feeBps() view returns (uint256)"];

// Searcher constants — same values as bot/searcher.js
const GAS_BUFFER = 15n;        // GAS_BUFFER_USD in searcher.js
const SEARCHER_MIN_PROFIT = 25n; // MIN_PROFIT_USD in searcher.js

let provider, signer, account;
let state = null; // { priceA, priceB, feeBps, minProfit, tokenB, cheapAddr, dearAddr, cheapPrice, dearPrice }
const $ = (id) => document.getElementById(id);
const status = (m) => { $("status").textContent = m; };
const fmt = (v) => ethers.formatEther(v);

async function connect() {
  if (!window.ethereum) { status("MetaMask not detected. Install MetaMask to use this demo."); return; }
  provider = new ethers.BrowserProvider(window.ethereum);
  await provider.send("eth_requestAccounts", []);
  signer = await provider.getSigner();
  account = await signer.getAddress();
  $("account").textContent = "Connected: " + account;
  status("Wallet connected. Paste the contract addresses and read prices.");
  refresh();
}

function addr(id) {
  const v = $(id).value.trim();
  return ethers.isAddress(v) ? v : null;
}

async function refresh() {
  const arbAddr = addr("arbAddr"), dexAAddr = addr("dexAAddr"), dexBAddr = addr("dexBAddr"), lenderAddr = addr("lenderAddr");
  if (!signer) { status("Connect MetaMask first."); return; }
  if (!arbAddr || !dexAAddr || !dexBAddr) { status("Enter valid FlashLoanArbitrage, DEX A and DEX B addresses."); return; }
  try {
    const arb = new ethers.Contract(arbAddr, ARB_ABI, signer);
    const dexA = new ethers.Contract(dexAAddr, DEX_ABI, signer);
    const dexB = new ethers.Contract(dexBAddr, DEX_ABI, signer);
    const priceA = await dexA.price();
    const priceB = await dexB.price();
    const tokenB = await dexA.tokenB();
    const minProfit = await arb.minProfit();
    // Fee: from the lender field if given, else from the arb contract's own lender.
    const lender = new ethers.Contract(lenderAddr || (await arb.lender()), LENDER_ABI, signer);
    const feeBps = await lender.feeBps();

    const aIsCheap = priceA <= priceB;
    state = {
      priceA, priceB, feeBps, minProfit, tokenB,
      cheapAddr: aIsCheap ? dexAAddr : dexBAddr,
      dearAddr: aIsCheap ? dexBAddr : dexAAddr,
      cheapPrice: aIsCheap ? priceA : priceB,
      dearPrice: aIsCheap ? priceB : priceA
    };
    $("priceA").textContent = priceA.toString();
    $("priceB").textContent = priceB.toString();
    $("spread").textContent = (state.dearPrice - state.cheapPrice).toString() + " tokenB per tokenA";
    $("feeBps").textContent = feeBps.toString() + " bps (" + (Number(feeBps) / 100).toString() + "%)";
    $("minProfit").textContent = fmt(minProfit) + " tokenB";
    $("tokenB").textContent = tokenB;
    status("Prices read. Cheap DEX: " + state.cheapAddr + " @ " + state.cheapPrice.toString() +
           " · Dear DEX: " + state.dearAddr + " @ " + state.dearPrice.toString() + ". Now evaluate a trade size.");
    evaluate();
  } catch (e) { status("Read failed: " + (e.shortMessage || e.message)); }
}

// The searcher's evaluate(), with on-chain prices and fee instead of simulated feeds.
function evaluate() {
  if (!state) { return; }
  const raw = $("tradeSize").value || "0";
  let amount;
  try { amount = ethers.parseEther(raw); } catch { amount = 0n; }
  if (amount <= 0n) {
    $("verdict").className = "verdict skip";
    $("verdict").textContent = "ENTER A TRADE SIZE";
    return;
  }
  // MockDEX.buyA: amountA = amountBIn / price (integer division, as on-chain)
  const amountA = amount / state.cheapPrice;
  // MockDEX.sellA: amountBOut = amountAIn * price
  const proceeds = amountA * state.dearPrice;
  // MockFlashLender: fee = amount * feeBps / 10000
  const fee = (amount * state.feeBps) / 10000n;
  const estProfit = proceeds - amount - fee - GAS_BUFFER * 10n ** 18n;
  const contractOk = proceeds - amount - fee >= state.minProfit && amountA > 0n;
  const fire = estProfit >= SEARCHER_MIN_PROFIT * 10n ** 18n && contractOk;

  $("amountA").textContent = fmt(amountA) + " tokenA";
  $("proceeds").textContent = fmt(proceeds) + " tokenB";
  $("feeAmt").textContent = fmt(fee) + " tokenB";
  $("expProfit").textContent = fmt(estProfit) + " tokenB";
  $("verdict").className = "verdict " + (fire ? "go" : "skip");
  $("verdict").textContent = fire
    ? "WOULD EXECUTE — expected profit " + fmt(estProfit) + " tokenB"
    : "WOULD SKIP — expected profit " + fmt(estProfit) + " tokenB is below the searcher threshold" +
      (contractOk ? "" : " (and the contract itself would revert: spread does not cover fee + min profit)");
}

async function execute() {
  if (!state) { status("Read prices first."); return; }
  const arbAddr = addr("arbAddr");
  const raw = $("tradeSize").value || "0";
  let amount;
  try { amount = ethers.parseEther(raw); } catch { amount = 0n; }
  if (!arbAddr || amount <= 0n) { status("Enter a valid arbitrage address and trade size."); return; }
  try {
    const arb = new ethers.Contract(arbAddr, ARB_ABI, signer);
    status("Executing arbitrage… confirm in MetaMask. Borrow " + raw + " tokenB, buy cheap @ " +
           state.cheapPrice.toString() + ", sell dear @ " + state.dearPrice.toString() + ".");
    const tx = await arb.executeArbitrage(state.tokenB, amount, state.cheapAddr, state.dearAddr);
    await tx.wait();
    status("Arbitrage executed. Profit stays in the arbitrage contract — sweep it with the contract's withdraw(). Tx: " + tx.hash);
    refresh();
  } catch (e) { status("Execute failed (unprofitable trades revert by design): " + (e.shortMessage || e.message)); }
}

$("connect").onclick = connect;
$("refresh").onclick = refresh;
$("evaluate").onclick = evaluate;
$("execute").onclick = execute;
