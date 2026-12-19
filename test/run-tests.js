// Flash Loan Arbitrage Bot — executable test suite (solc 0.8.20, Ganache, ethers v6)
const fs = require("fs");
const path = require("path");
const solc = require("solc");
const ganache = require("ganache");
const { ethers } = require("ethers");
const ROOT = path.join(__dirname, "..");
let passed = 0, failed = 0;
function check(name, cond) { if (cond) { passed++; console.log("  PASS", name); } else { failed++; console.log("  FAIL", name); } }
async function expectRevert(name, promise) { try { await promise; check(name + " (reverts)", false); } catch { check(name + " (reverts)", true); } }
function compile() {
  const files = ["MockERC20.sol", "MockDEX.sol", "MockFlashLender.sol", "FlashLoanArbitrage.sol"];
  const sources = {}; for (const f of files) sources[f] = { content: fs.readFileSync(path.join(ROOT, "contracts", f), "utf8") };
  const input = { language: "Solidity", sources, settings: { outputSelection: { "*": { "*": ["abi", "evm.bytecode"] } } } };
  const out = JSON.parse(solc.compile(JSON.stringify(input)));
  const errors = (out.errors || []).filter(e => e.severity === "error");
  if (errors.length) throw new Error(errors.map(e => e.formattedMessage).join("\n"));
  const artifacts = {};
  for (const f in out.contracts) for (const c in out.contracts[f]) if (out.contracts[f][c].evm.bytecode.object) artifacts[c] = out.contracts[f][c];
  return artifacts;
}
async function main() {
  const art = compile();
  console.log("Compiled:", Object.keys(art).join(", "));
  const server = ganache.server({ logging: { quiet: true } });
  await server.listen(0);
  const provider = new ethers.JsonRpcProvider(`http://127.0.0.1:${server.address().port}`, undefined, { cacheTimeout: -1 });
  const [owner, stranger] = await Promise.all([0, 1].map(i => provider.getSigner(i)));
  const ETH = n => ethers.parseEther(String(n));
  async function deploy(name, signer, args = []) {
    const f = new ethers.ContractFactory(art[name].abi, art[name].evm.bytecode.object, signer);
    const c = await f.deploy(...args); await c.waitForDeployment(); return c;
  }

  // Setup: tokenA = asset, tokenB = money. Lender holds money, DEXes hold both.
  const tokenA = await deploy("MockERC20", owner, ["Asset Token", "AST"]);
  const tokenB = await deploy("MockERC20", owner, ["Money Token", "USD"]);
  const lender = await deploy("MockFlashLender", owner, [50]); // 0.50% fee
  const dexCheap = await deploy("MockDEX", owner, [await tokenA.getAddress(), await tokenB.getAddress(), 100]);
  const dexExp = await deploy("MockDEX", owner, [await tokenA.getAddress(), await tokenB.getAddress(), 110]);
  await (await tokenB.mint(await lender.getAddress(), ETH(100000))).wait();
  for (const dex of [dexCheap, dexExp]) {
    await (await tokenA.mint(await dex.getAddress(), ETH(10000))).wait();
    await (await tokenB.mint(await dex.getAddress(), ETH(1000000))).wait();
  }
  const arb = await deploy("FlashLoanArbitrage", owner, [await lender.getAddress(), ETH(1)]);

  console.log("\nFlashLoanArbitrage");
  await expectRevert("non-owner execute", arb.connect(stranger).executeArbitrage(await tokenB.getAddress(), ETH(1000), await dexCheap.getAddress(), await dexExp.getAddress()));
  await (await arb.connect(owner).executeArbitrage(await tokenB.getAddress(), ETH(1000), await dexCheap.getAddress(), await dexExp.getAddress())).wait();
  // Math: borrow 1000 B -> buy 10 A @100 -> sell 10 A @110 = 1100 B -> repay 1005 -> profit 95 B
  check("profit kept in contract = 95 B", (await tokenB.balanceOf(await arb.getAddress())) === ETH(95));
  const lenderBal = await tokenB.balanceOf(await lender.getAddress());
  check("lender repaid + 5 B fee", lenderBal === ETH(100005));
  await expectRevert("direct callback from non-lender", arb.connect(stranger).executeOperation(await tokenB.getAddress(), ETH(1), 0));
  await (await arb.connect(owner).withdraw(await tokenB.getAddress(), ETH(95))).wait();
  check("owner withdrew the 95 B profit", (await tokenB.balanceOf(await owner.getAddress())) === ETH(95));
  // Kill the spread: both DEXes at 100 -> proceeds 1000 < 1005 owed -> whole trade reverts
  await (await dexExp.setPrice(100)).wait();
  await expectRevert("unprofitable spread", arb.connect(owner).executeArbitrage(await tokenB.getAddress(), ETH(1000), await dexCheap.getAddress(), await dexExp.getAddress()));
  check("no loss after reverted trade (contract empty)", (await tokenB.balanceOf(await arb.getAddress())) === 0n);
  check("lender whole after reverted trade", (await tokenB.balanceOf(await lender.getAddress())) === ETH(100005));

  await server.close();
  console.log(`\nRESULT: ${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}
main().catch(e => { console.error(e); process.exit(1); });
