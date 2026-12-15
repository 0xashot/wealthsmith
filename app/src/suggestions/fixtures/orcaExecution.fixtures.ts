/**
 * orcaExecution.fixtures — the Orca Withdraw / Add lane's SERVER and RULE-SET half (orcaExecutionDecision, 2026-12-15).
 *   ORX-1 the kill switch: off unless exactly "true", checked before anything else; one switch for both actions
 *   ORX-2 validation: a caller names the position, the action, the wallet, the share or the amount — never a URL, a
 *         credential, a pool, a vault, a destination, a cap or a floor
 *   ORX-3 the math is Orca's own: vectors taken from @orca-so/whirlpools-core 2.0.0 (the WASM) hold, with no WASM here
 *   ORX-4 amounts: a share of the liquidity; the floors; an Add from one typed side (in range, one-sided outside it),
 *         Max, the limits never exceeded — by the estimate or by the cap
 *   ORX-5 instructions: the discriminators are the program's; two REAL mainnet transactions are reproduced byte for
 *         byte (but for the wrapped-SOL account); the derived addresses are the ones the chain used
 *   ORX-6 verification: every plan shape passes; every tampered transaction is refused, with the reason
 *   ORX-7 the server from the chain: what it refuses before building, what it builds, what its simulation checks
 *   ORX-8 wiring: the route, the dev proxy, and no WASM on the server
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Buffer } from "buffer";
import { AddressLookupTableAccount, PublicKey, SystemProgram, TransactionInstruction, TransactionMessage, VersionedTransaction } from "@solana/web3.js";
import type { FixtureCheck } from "./fixtureCheck";
import {
  ORCA_EXECUTE_ROUTE, ORCA_EXECUTION_ENABLED_KEY, ORCA_MAX_NETWORK_FEE_LAMPORTS, ORCA_MEMO_PROGRAM, ORCA_PLAN_TTL_MS, ORCA_SLIPPAGE_BPS,
  ORCA_TOKEN_2022_PROGRAM, ORCA_TOKEN_PROGRAM, ORCA_WHIRLPOOL_PROGRAM, ORCA_WSOL_MINT,
  type OrcaAddQuote, type OrcaExpectation, type OrcaPlan, type OrcaRequest,
} from "../orcaExecution/orcaContracts";
import {
  ORCA_IX, ORCA_REFUSED_IX, orcaClosePositionIx, orcaCollectFeesIx, orcaCollectRewardIx, orcaComputePriceIx,
  orcaCreateAtaIx, orcaDecreaseLiquidityIx, orcaIncreaseLiquidityIx, orcaPlanInstructions, orcaPositionAddress, orcaSyncNativeIx, orcaTickArrayAddress,
  orcaWalletTokenAccount, orcaWrapTransferIx,
} from "../orcaExecution/orcaInstructions";
import { ORCA_VERIFICATION_VERSION, orcaExpectationProblem, verifyOrcaPlan, type OrcaVerifyResult } from "../orcaExecution/orcaVerification";
import { orcaAddQuote, orcaAddSides, orcaWithdrawLiquidity, orcaWithdrawQuote } from "../orcaExecution/orcaAmounts";
import {
  orcaCollectFeesQuote, orcaCollectRewardsQuote, orcaDecreaseLiquidityQuote, orcaIncreaseLiquidityQuoteA, orcaIncreaseLiquidityQuoteB, orcaPositionRange,
  orcaTickArrayStartIndex, orcaTickIndexToSqrtPrice,
} from "../../wallet/orcaMath";
import { ORCA_WHIRLPOOL_PROGRAM_ID, decodeOrcaMint } from "../../wallet/orcaAccounts";
import { ORCA_MAX_TRANSACTION_BYTES, buildOrca, compileOrcaTransaction, orcaSimulationFailure, simulateOrca } from "../../server/orcaExecution/orcaClient";
import { createOrcaHandler, isOrcaExecutionEnabled, orcaSolMoved, type OrcaHttpResponse } from "../../server/orcaExecution/orcaHandler";
import { ORCA_ASSESSMENT_BINDING } from "../orcaRubricV1AutomatedAssessment";
import { ORCA_REAL_OPEN_ADD, ORCA_REAL_WITHDRAW_CLOSE } from "./orcaRealTransactions";
import { SCENE, USDC, key, mintData, scene, simulated, tokenAccountData, transferFeeExtension, transferHookExtension, type FixtureSimulation, type Scene } from "./orcaFixtureChain";

const T = ORCA_TOKEN_PROGRAM, T22 = ORCA_TOKEN_2022_PROGRAM;
const BLOCKHASH = key(250);
const STRANGER = key(200);
const hex = (b: Uint8Array) => Buffer.from(b).toString("hex");
const J = (v: unknown) => JSON.stringify(v, (_k, x) => (typeof x === "bigint" ? x.toString() : x));
const disc = (name: string) => createHash("sha256").update(`global:${name}`).digest().subarray(0, 8).toString("hex");

/** An expectation on pretend addresses: SOL/USDC, the real position's range. */
function expectation(o: { action?: "withdraw" | "add"; bps?: number; nft?: string; rewards?: NonNullable<OrcaExpectation["withdraw"]>["rewards"]; liquidity?: string; tokenA?: OrcaExpectation["tokenA"]; tokenB?: OrcaExpectation["tokenB"]; maxA?: string; maxB?: string } = {}): OrcaExpectation {
  const positionMint = key(2);
  const action = o.action ?? "withdraw";
  const bps = o.bps ?? 10_000;
  return {
    walletPublicKey: key(1), action, position: orcaPositionAddress(positionMint) as string, positionMint, positionMintProgram: o.nft ?? T22, whirlpool: key(3),
    tokenA: o.tokenA ?? { mint: ORCA_WSOL_MINT, program: T, decimals: 9 }, tokenB: o.tokenB ?? { mint: USDC, program: T, decimals: 6 },
    vaultA: key(4), vaultB: key(5), tickLower: SCENE.tickLower, tickUpper: SCENE.tickUpper, tickSpacing: SCENE.tickSpacing,
    liquidity: o.liquidity ?? (action === "add" ? "122296938" : bps === 10_000 ? "893681677" : "446840838"),
    withdraw: action === "withdraw" ? { bps, closes: bps === 10_000, minA: "723439905", minB: "59448576", rewards: o.rewards ?? [] } : null,
    add: action === "add" ? { maxA: o.maxA ?? "101000000", maxB: o.maxB ?? "8299662" } : null,
  };
}

function encode(e: OrcaExpectation, ixs: TransactionInstruction[], o: { payer?: string; legacy?: boolean; table?: AddressLookupTableAccount } = {}): string {
  const message = new TransactionMessage({ payerKey: new PublicKey(o.payer ?? e.walletPublicKey), recentBlockhash: BLOCKHASH, instructions: ixs });
  const compiled = o.legacy ? message.compileToLegacyMessage() : message.compileToV0Message(o.table ? [o.table] : undefined);
  return Buffer.from(new VersionedTransaction(compiled).serialize()).toString("base64");
}
const verifyIxs = (e: OrcaExpectation, ixs: TransactionInstruction[], o: Parameters<typeof encode>[2] = {}): OrcaVerifyResult => verifyOrcaPlan([encode(e, ixs, o)], e);
const why = (r: OrcaVerifyResult) => (r.ok ? "ok" : `${r.reason}${r.detail ? `:${r.detail}` : ""}`);
const meta = (a: string, isSigner = false, isWritable = false) => ({ pubkey: new PublicKey(a), isSigner, isWritable });
/** The same instruction with one account swapped, one appended, or its data replaced. */
const withKey = (ix: TransactionInstruction, index: number, address: string) => new TransactionInstruction({ programId: ix.programId, data: ix.data, keys: ix.keys.map((k, i) => (i === index ? { ...k, pubkey: new PublicKey(address) } : k)) });
const withData = (ix: TransactionInstruction, data: Buffer) => new TransactionInstruction({ programId: ix.programId, data, keys: ix.keys });
const whirlpoolIx = (code: string, keys: TransactionInstruction["keys"], tail = "") => new TransactionInstruction({ programId: new PublicKey(ORCA_WHIRLPOOL_PROGRAM), data: Buffer.from(code + tail, "hex"), keys });

interface DecodedReal { payer: string; version: string | number; ixs: Array<{ program: string; data: string; accounts: string[] }> }
function decodeReal(base64: string): DecodedReal {
  const tx = VersionedTransaction.deserialize(Uint8Array.from(Buffer.from(base64, "base64")));
  const keys = tx.message.staticAccountKeys.map((k) => k.toBase58());
  return { payer: keys[0], version: tx.message.version, ixs: tx.message.compiledInstructions.map((ix) => ({ program: keys[ix.programIdIndex], data: hex(ix.data), accounts: ix.accountKeyIndexes.map((i) => keys[i]) })) };
}

export async function runOrcaExecutionFixtureChecks(): Promise<FixtureCheck[]> {
  const checks: FixtureCheck[] = [];
  const add = (name: string, pass: boolean, detail: string) => checks.push({ name, pass, detail });
  const root = join(process.cwd(), "src");
  const read = (f: string) => readFileSync(join(root, f), "utf8");

  /* ORX-1 — the kill switch */
  {
    let built = 0;
    const handler = (value: string | undefined) => createOrcaHandler({ env: (k) => (k === ORCA_EXECUTION_ENABLED_KEY ? value : undefined), build: async () => { built += 1; return { ok: false, error: "unavailable" }; }, simulate: async () => { throw new Error("no"); } });
    const off = await Promise.all([undefined, "", "TRUE", "1", "yes", "true ", "false"].map((v) => handler(v)({ method: "POST", body: { rpcUrl: "https://x", action: "nonsense" } })));
    add("ORX-1: the switch is ORCA_EXECUTION_ENABLED, off unless exactly \"true\" — 503 execution_disabled before the request is even read, and nothing is built",
      ORCA_EXECUTION_ENABLED_KEY === "ORCA_EXECUTION_ENABLED" && off.every((r) => r.status === 503 && (r.body as { error: string }).error === "execution_disabled") && built === 0
        && isOrcaExecutionEnabled((k) => (k === "ORCA_EXECUTION_ENABLED" ? "true" : undefined)) && !isOrcaExecutionEnabled(() => undefined), off.map((r) => r.status).join(","));
    const on = await handler("true")({ method: "POST", body: { actionId: "a", walletPublicKey: key(1), position: key(9), action: "withdraw", bps: 5000 } });
    const onAdd = await handler("true")({ method: "POST", body: { actionId: "a", walletPublicKey: key(1), position: key(9), action: "add", mode: "plan", input: { max: true }, limits: { a: "1", b: "1" } } });
    add("ORX-1: one switch for Withdraw and Add — on, both reach the builder", on.status === 503 && onAdd.status === 503 && built === 2, `${built}`);
    const repo = [read("server/orcaExecution/orcaFromEnv.ts"), read("server/swapExecution/executionServer.ts")].join("\n");
    add("ORX-1: nothing in the repository sets the switch", !/ORCA_EXECUTION_ENABLED\s*[:=]\s*["']?true/.test(repo + readFileSync(join(process.cwd(), "vite.config.ts"), "utf8")), "unset");
  }

  /* ORX-2 — validation */
  {
    let built = 0;
    const handler = createOrcaHandler({ env: () => "true", build: async () => { built += 1; return { ok: false, error: "no_position" }; }, simulate: async () => { throw new Error("no"); } });
    const w = { actionId: "orca-withdraw:x", walletPublicKey: key(1), position: key(9), action: "withdraw", bps: 5000 };
    const a = { actionId: "orca-add:x", walletPublicKey: key(1), position: key(9), action: "add", mode: "plan", input: { side: "a", raw: "1000" }, limits: { a: "5000", b: "5000" } };
    const ask = async (body: unknown, method = "POST") => { const r = await handler({ method, body }); return `${r.status}:${(r.body as { error?: string }).error}`; };
    add("ORX-2: only POST", (await ask(w, "GET")) === "405:method_not_allowed", await ask(w, "GET"));
    const urls = await Promise.all(["rpcUrl", "providerUrl", "apiBase", "url"].map((k) => ask({ ...w, [k]: "https://evil.example" })));
    add("ORX-2: a URL in the request is refused", urls.every((x) => x === "400:arbitrary_url_not_allowed"), urls.join(","));
    const creds = await Promise.all(["signer", "secretKey", "privateKey", "keypair", "signature"].map((k) => ask({ ...w, [k]: "x" })));
    add("ORX-2: a credential in the request is refused", creds.every((x) => x === "400:credential_in_request"), creds.join(","));
    const named = ["whirlpool", "pool", "mintA", "tokenB", "vaultA", "tokenVaultB", "tickArrayLower", "tickLower", "positionMint", "positionTokenAccount", "tokenOwnerAccountA", "rewardOwnerAccount", "destination", "receiver", "owner", "feePayer", "liquidity", "tokenMinA", "tokenMaxB", "minA", "maxB", "slippageBps", "remainingAccounts", "lookupTable", "closes"];
    const dest = await Promise.all(named.map((k) => ask({ ...w, [k]: key(7) })));
    add("ORX-2: where anything comes from or goes, a floor, a cap, the liquidity, a lookup table, extra accounts — none is the caller's to name", dest.every((x) => x === "400:destination_not_selectable"), dest.filter((x) => x !== "400:destination_not_selectable").join(",") || `${named.length} keys`);
    const shape = [
      await ask({ ...w, actionId: "" }), await ask({ ...w, action: "close" }), await ask({ ...w, position: "not-a-key" }), await ask({ ...w, walletPublicKey: "x" }),
      await ask({ ...w, bps: 0 }), await ask({ ...w, bps: 10_001 }), await ask({ ...w, bps: 50.5 }), await ask({ ...w, bps: "5000" }), await ask({ ...w, input: { max: true } }), await ask({ ...w, limits: { a: "1", b: "1" } }),
    ];
    add("ORX-2: a withdrawal is a share of 1–10,000 basis points and nothing else",
      shape.join(",") === "400:invalid_action,400:invalid_kind,400:invalid_position,400:invalid_wallet,400:invalid_amount,400:invalid_amount,400:invalid_amount,400:invalid_amount,400:invalid_amount,400:invalid_amount", shape.join(","));
    const addShape = [
      await ask({ ...a, bps: 5000 }), await ask({ ...a, mode: "send" }), await ask({ ...a, input: { side: "c", raw: "1" } }), await ask({ ...a, input: { side: "a", raw: "0" } }),
      await ask({ ...a, input: { side: "a", raw: "1.5" } }), await ask({ ...a, input: { side: "a", raw: "-1" } }), await ask({ ...a, input: { max: true, raw: "5" } }), await ask({ ...a, input: { side: "a", raw: "18446744073709551616" } }),
      await ask({ ...a, limits: { a: "x", b: "1" } }), await ask({ ...a, limits: undefined }), await ask({ ...a, limits: { a: "1" } }),
    ];
    add("ORX-2: an Add is one typed side (a whole number of base units) or exactly Max, with both limits",
      addShape.join(",") === "400:invalid_amount,400:invalid_mode,400:invalid_amount,400:invalid_amount,400:invalid_amount,400:invalid_amount,400:invalid_amount,400:invalid_amount,400:invalid_limits,400:invalid_limits,400:invalid_limits", addShape.join(","));
    add("ORX-2: none of those reached the builder; a well-formed request does, and its refusal is passed on (422)",
      built === 0 && (await ask(w)) === "422:no_position" && (await ask(a)) === "422:no_position" && (await ask({ ...a, input: { max: true }, mode: "quote" })) === "422:no_position", `${built}`);
  }

  /* ORX-3 — the math, against vectors from the WASM */
  {
    const ticks: Array<[number, string]> = [[-443636, "4295048016"], [-35904, "3064172765697150000"], [-35564, "3116706346400331946"], [-24576, "5398652135344465287"], [-2851, "15996101062790912799"], [-1, "18445821805675392311"], [0, "18446744073709551616"], [1, "18447666387855959850"], [4, "18450433606991734263"], [24576, "63030985955390970324"], [443636, "79226673515401279992447579055"]];
    add("ORX-3: a tick's sqrt price is core's (11 ticks across the whole range, both ends included)", ticks.every(([t, v]) => orcaTickIndexToSqrtPrice(t).toString() === v), ticks.filter(([t, v]) => orcaTickIndexToSqrtPrice(t).toString() !== v).map(([t]) => t).join(",") || "all");
    const sp = SCENE.sqrtPrice, lo = SCENE.tickLower, hi = SCENE.tickUpper;
    const qa = orcaIncreaseLiquidityQuoteA(100_000_000n, 100, sp, lo, hi), qb = orcaIncreaseLiquidityQuoteB(5_000_000n, 100, sp, lo, hi);
    add("ORX-3: an add from 0.1 SOL and from 5 USDC, in range, 1% — core's liquidity, estimates and caps",
      J(qa) === J({ liquidityDelta: "122296938", tokenEstA: "100000000", tokenEstB: "8217487", tokenMaxA: "101000000", tokenMaxB: "8299662" })
        && J(qb) === J({ liquidityDelta: "74412618", tokenEstA: "60845855", tokenEstB: "5000000", tokenMaxA: "61454314", tokenMaxB: "5050000" }), J([qa, qb]));
    const dec = orcaDecreaseLiquidityQuote(893681677n, 100, sp, lo, hi), half = orcaDecreaseLiquidityQuote(446840838n, 100, sp, lo, hi);
    add("ORX-3: a withdrawal of all and of half — core's estimates and floors",
      J(dec) === J({ liquidityDelta: "893681677", tokenEstA: "730747379", tokenEstB: "60049067", tokenMinA: "723439905", tokenMinB: "59448576" })
        && J(half) === J({ liquidityDelta: "446840838", tokenEstA: "365373689", tokenEstB: "30024533", tokenMinA: "361719952", tokenMinB: "29724287" }), J([dec, half]));
    const below = orcaTickIndexToSqrtPrice(-40000), above = orcaTickIndexToSqrtPrice(-20000);
    const sided = [orcaIncreaseLiquidityQuoteA(100_000_000n, 100, below, lo, hi), orcaIncreaseLiquidityQuoteB(5_000_000n, 100, below, lo, hi), orcaIncreaseLiquidityQuoteA(100_000_000n, 100, above, lo, hi), orcaIncreaseLiquidityQuoteB(5_000_000n, 100, above, lo, hi)];
    add("ORX-3: outside the range only one token buys liquidity — below it token A (39972028), above it token B (40418891); the other buys none",
      sided.map((q) => q.liquidityDelta.toString()).join(",") === "39972028,0,0,40418891" && sided[0].tokenEstB === 0n && sided[3].tokenEstA === 0n && sided[0].tokenMaxA === 101_000_000n && sided[3].tokenMaxB === 5_050_000n, sided.map((q) => q.liquidityDelta).join(","));
    const st = [orcaPositionRange(sp, lo, hi), orcaPositionRange(below, lo, hi), orcaPositionRange(above, lo, hi), orcaPositionRange(orcaTickIndexToSqrtPrice(lo), lo, hi), orcaPositionRange(orcaTickIndexToSqrtPrice(hi), lo, hi), orcaPositionRange(sp, lo, lo)];
    add("ORX-3: in range / below / above as core's positionStatus — exactly at the lower bound is below, at the upper is above; an empty range is none", st.join(",") === "in,below,above,below,above,", st.join(","));
    const feeIn = {
      tickCurrentIndex: SCENE.tickCurrent, feeGrowthGlobalA: SCENE.growthA, feeGrowthGlobalB: SCENE.growthB,
      position: { liquidity: SCENE.liquidity, tickLowerIndex: lo, tickUpperIndex: hi, feeGrowthCheckpointA: SCENE.checkpointA, feeOwedA: SCENE.owedA, feeGrowthCheckpointB: SCENE.checkpointB, feeOwedB: SCENE.owedB },
      tickLower: { feeGrowthOutsideA: SCENE.lowerOutside.a, feeGrowthOutsideB: SCENE.lowerOutside.b }, tickUpper: { feeGrowthOutsideA: SCENE.upperOutside.a, feeGrowthOutsideB: SCENE.upperOutside.b },
    };
    const fees = orcaCollectFeesQuote(feeIn);
    add("ORX-3: the fees a position could collect now — owed plus the growth inside its range since (core: 3313906 / 1839214), not the stale 7 / 11 the account records",
      fees.feeOwedA === 3313906n && fees.feeOwedB === 1839214n && fees.feeOwedA === SCENE.feesA && fees.feeOwedB === SCENE.feesB, J(fees));
    const rewards = orcaCollectRewardsQuote({
      tickCurrentIndex: SCENE.tickCurrent, poolLiquidity: SCENE.poolLiquidity, rewardLastUpdatedTimestamp: 1797300000n, currentTimestamp: 1797303600n,
      rewards: [{ emissionsPerSecondX64: 36893488147419103232n, growthGlobalX64: 4903944807059099939n }, { emissionsPerSecondX64: 0n, growthGlobalX64: 0n }, { emissionsPerSecondX64: 0n, growthGlobalX64: 0n }],
      position: { liquidity: SCENE.liquidity, tickLowerIndex: lo, tickUpperIndex: hi, rewards: [{ growthInsideCheckpoint: 4000000000000000000n, amountOwed: 5n }, { growthInsideCheckpoint: 0n, amountOwed: 0n }, { growthInsideCheckpoint: 0n, amountOwed: 0n }] },
      tickLower: { rewardGrowthsOutside: [300000000000000000n, 0n, 0n] }, tickUpper: { rewardGrowthsOutside: [100000000000000000n, 0n, 0n] },
    });
    add("ORX-3: rewards owed now, an hour of emissions counted in (core: 24414407, 0, 0)", rewards.join(",") === "24414407,0,0", rewards.join(","));
    const starts = [orcaTickArrayStartIndex(-35564, 4), orcaTickArrayStartIndex(-24576, 4), orcaTickArrayStartIndex(-1, 64), orcaTickArrayStartIndex(5632, 64)];
    add("ORX-3: a tick's array starts where core says (negative ticks round down)", starts.join(",") === "-35904,-24640,-5632,5632", starts.join(","));
    const mathSource = read("wallet/orcaMath.ts");
    add("ORX-3: the math imports nothing — no WASM, no SDK — so it bundles into the server, the fixtures and the browser alike",
      !/^import /m.test(mathSource) && !/whirlpools-core["']/.test(mathSource.replace(/\/\*[\s\S]*?\*\//g, "")), "no imports");
  }

  /* ORX-4 — amounts */
  {
    const L = 893681677n;
    const shares = [2500, 5000, 7500, 10_000].map((b) => orcaWithdrawLiquidity(L, b));
    add("ORX-4: 25 / 50 / 75 / Max of the liquidity, rounded down; Max is all of it",
      shares.join(",") === "223420419,446840838,670261257,893681677" && orcaWithdrawLiquidity(L, 0) === null && orcaWithdrawLiquidity(L, 10_001) === null && orcaWithdrawLiquidity(L, 12.5) === null && orcaWithdrawLiquidity(3n, 1) === 0n, shares.join(","));
    const pos = { liquidity: L, sqrtPrice: SCENE.sqrtPrice, tickLower: SCENE.tickLower, tickUpper: SCENE.tickUpper };
    const q = orcaWithdrawQuote(pos, 5000);
    add("ORX-4: a withdrawal's floors are its estimate less 1% (ORCA_SLIPPAGE_BPS = 100)",
      ORCA_SLIPPAGE_BPS === 100 && q != null && q.liquidity === 446840838n && q.estA === 365373689n && q.minA === 361719952n && q.minB === 29724287n && orcaWithdrawQuote(pos, 0) === null && orcaWithdrawQuote({ ...pos, tickUpper: pos.tickLower }, 5000) === null, J(q));
    const base = { sqrtPrice: SCENE.sqrtPrice, tickLower: SCENE.tickLower, tickUpper: SCENE.tickUpper };
    const big = { a: 10_000_000_000n, b: 10_000_000_000n };
    const typedA = orcaAddQuote({ ...base, input: { side: "a", raw: 100_000_000n }, limits: big });
    const typedB = orcaAddQuote({ ...base, input: { side: "b", raw: 5_000_000n }, limits: big });
    add("ORX-4: Add in range from one typed side — the typed amount is kept exactly, the other follows, caps = estimate + 1%",
      typedA.ok && J(typedA.quote) === J({ sides: "both", range: "in", liquidity: "122296938", amountA: "100000000", amountB: "8217487", maxA: "101000000", maxB: "8299662" })
        && typedB.ok && J(typedB.quote) === J({ sides: "both", range: "in", liquidity: "74412618", amountA: "60845855", amountB: "5000000", maxA: "61454314", maxB: "5050000" }), J([typedA, typedB]));
    const tight = orcaAddQuote({ ...base, input: { side: "a", raw: 100_000_000n }, limits: { a: 100_500_000n, b: 8_250_000n } });
    add("ORX-4: a cap never exceeds the limit — typed right up to the spare funds, the cap is cut to them (less price room, never more money)",
      tight.ok && tight.quote.amountA === 100_000_000n && tight.quote.maxA === 100_500_000n && tight.quote.maxB === 8_250_000n, J(tight));
    const overA = orcaAddQuote({ ...base, input: { side: "a", raw: 100_000_000n }, limits: { a: 99_999_999n, b: big.b } });
    const overB = orcaAddQuote({ ...base, input: { side: "a", raw: 100_000_000n }, limits: { a: big.a, b: 8_217_486n } });
    add("ORX-4: above a limit → over_limit, naming the token that ran over (the typed one, or the one that follows)",
      !overA.ok && overA.error === "over_limit" && overA.side === "a" && !overB.ok && overB.error === "over_limit" && overB.side === "b", J([overA, overB]));
    const below = { ...base, sqrtPrice: orcaTickIndexToSqrtPrice(-40000) }, above = { ...base, sqrtPrice: orcaTickIndexToSqrtPrice(-20000) };
    const oneA = orcaAddQuote({ ...below, input: { side: "a", raw: 100_000_000n }, limits: big }), wrongB = orcaAddQuote({ ...below, input: { side: "b", raw: 5_000_000n }, limits: big });
    const oneB = orcaAddQuote({ ...above, input: { side: "b", raw: 5_000_000n }, limits: big }), wrongA = orcaAddQuote({ ...above, input: { side: "a", raw: 100_000_000n }, limits: big });
    add("ORX-4: OUT OF RANGE the Add is one-sided — below the range only token A (the other's amount and cap are 0), above it only token B; the other side typed → wrong_side",
      oneA.ok && oneA.quote.sides === "a_only" && oneA.quote.range === "below" && oneA.quote.amountB === 0n && oneA.quote.maxB === 0n && oneA.quote.liquidity === 39972028n
        && oneB.ok && oneB.quote.sides === "b_only" && oneB.quote.range === "above" && oneB.quote.amountA === 0n && oneB.quote.maxA === 0n && oneB.quote.liquidity === 40418891n
        && !wrongB.ok && wrongB.error === "wrong_side" && !wrongA.ok && wrongA.error === "wrong_side"
        && orcaAddSides("in") === "both" && orcaAddSides("below") === "a_only" && orcaAddSides("above") === "b_only", J([oneA, oneB, wrongA, wrongB]));
    const maxA = orcaAddQuote({ ...base, input: { max: true }, limits: { a: 101_000_000n, b: 900_000_000n } });
    const maxB = orcaAddQuote({ ...base, input: { max: true }, limits: { a: 3_000_000_000n, b: 5_050_000n } });
    add("ORX-4: Max is the largest add whose CAPS fit both limits — token A leads when token B covers it, else token B",
      maxA.ok && maxA.quote.amountA === 100_000_000n && maxA.quote.maxA === 101_000_000n && maxA.quote.maxB === 8_299_662n
        && maxB.ok && maxB.quote.amountB === 5_000_000n && maxB.quote.maxB === 5_050_000n && maxB.quote.maxA === 61_454_314n, J([maxA, maxB]));
    const none = orcaAddQuote({ ...base, input: { max: true }, limits: { a: 3_000_000_000n, b: 0n } });
    const noneOneSided = orcaAddQuote({ ...below, input: { max: true }, limits: { a: 0n, b: 900_000_000n } });
    // One base unit of token B where the price is high buys no liquidity at all.
    const dust = orcaAddQuote({ sqrtPrice: orcaTickIndexToSqrtPrice(24576), tickLower: 0, tickUpper: 49152, input: { side: "b", raw: 1n }, limits: big });
    add("ORX-4: nothing spare → a Max quote of zeros (the dialog says which token is missing); a typed amount too small to buy any liquidity → nothing_to_add",
      none.ok && none.quote.liquidity === 0n && none.quote.maxA === 0n && noneOneSided.ok && noneOneSided.quote.liquidity === 0n && noneOneSided.quote.sides === "a_only" && !dust.ok && dust.error === "nothing_to_add", J([none, dust]));
    // The limits are never exceeded, whatever is asked: sweep typed amounts and limits.
    let breach = "";
    for (const sqrtPrice of [SCENE.sqrtPrice, below.sqrtPrice, above.sqrtPrice]) {
      for (const limits of [{ a: 50_000_000n, b: 3_000_000n }, { a: 1n, b: 900_000_000n }, { a: 2_000_000_000n, b: 1n }, { a: 0n, b: 0n }]) {
        for (const input of [{ max: true as const }, { side: "a" as const, raw: 49_900_000n }, { side: "b" as const, raw: 2_990_000n }, { side: "a" as const, raw: 60_000_000n }]) {
          const r = orcaAddQuote({ ...base, sqrtPrice, input, limits });
          if (r.ok && (r.quote.maxA > limits.a || r.quote.maxB > limits.b || r.quote.amountA > r.quote.maxA || r.quote.amountB > r.quote.maxB)) breach = J({ sqrtPrice, limits, input, r });
        }
      }
    }
    add("ORX-4: swept — no quote's cap is ever above its limit, no estimate above its cap", breach === "", breach || "36 cases");
  }

  /* ORX-5 — instructions */
  {
    const names: Array<[string, string]> = [
      [ORCA_IX.decreaseLiquidityV2, "decrease_liquidity_v2"], [ORCA_IX.increaseLiquidityV2, "increase_liquidity_v2"], [ORCA_IX.collectFeesV2, "collect_fees_v2"],
      [ORCA_IX.collectRewardV2, "collect_reward_v2"], [ORCA_IX.closePosition, "close_position"], [ORCA_IX.closePositionWithTokenExtensions, "close_position_with_token_extensions"],
    ];
    add("ORX-5: the six instructions a plan may contain carry the program's own discriminators (sha256 of their names)", names.every(([code, name]) => code === disc(name)) && Object.keys(ORCA_IX).length === 6, names.map(([c]) => c).join(","));
    const refused = Object.entries(ORCA_REFUSED_IX);
    add("ORX-5: the refused ones are named by their real discriminators — lock, transfer-locked, reset range, reposition, the V1 forms, open, bundle close",
      refused.every(([code, name]) => code === disc(name)) && ["lock_position", "transfer_locked_position", "reset_position_range", "reposition_liquidity_v2", "close_bundled_position", "decrease_liquidity", "increase_liquidity", "collect_fees", "collect_reward"].every((n) => refused.some(([, name]) => name === n))
        && refused.every(([code]) => !(Object.values(ORCA_IX) as string[]).includes(code)), `${refused.length}`);
    add("ORX-5: the program is the one the vetting record names", ORCA_WHIRLPOOL_PROGRAM === ORCA_ASSESSMENT_BINDING.whirlpoolsProgram && ORCA_WHIRLPOOL_PROGRAM_ID === ORCA_WHIRLPOOL_PROGRAM, ORCA_WHIRLPOOL_PROGRAM);

    // GOLDEN: the real 100% withdraw + close, and the real add.
    const w = decodeReal(ORCA_REAL_WITHDRAW_CLOSE.base64), a = decodeReal(ORCA_REAL_OPEN_ADD.base64);
    const real = (d: DecodedReal, code: string) => d.ixs.find((ix) => ix.program === ORCA_WHIRLPOOL_PROGRAM && ix.data.startsWith(code));
    const rDec = real(w, ORCA_IX.decreaseLiquidityV2), rFees = real(w, ORCA_IX.collectFeesV2), rClose = real(w, ORCA_IX.closePositionWithTokenExtensions), rInc = real(a, ORCA_IX.increaseLiquidityV2);
    const e: OrcaExpectation = {
      walletPublicKey: w.payer, action: "withdraw", position: "3GcHn1L8ekdSD9wWjQ5Jcr2hp2rq17c1DWsYHSYXB9Rm", positionMint: "6svPGcBbovSeMbDWBmQEHvjmdnAKhjpTk9MEPBWK7P9V", positionMintProgram: T22,
      whirlpool: "Czfq3xZZDmsdGdUyrNLtRhGc47cXcZtLG4crryfu44zE", tokenA: { mint: ORCA_WSOL_MINT, program: T, decimals: 9 }, tokenB: { mint: USDC, program: T, decimals: 6 },
      vaultA: "EUuUbDcafPrmVTD5M6qoJAoyyNbihBhugADAxRMn5he9", vaultB: "2WLWEuKDgkDUccTpbwYp1GToYktiSB1cXvreHUwiSUVP", tickLower: -35564, tickUpper: -24576, tickSpacing: 4,
      liquidity: "893681677", withdraw: { bps: 10_000, closes: true, minA: "686410021", minB: "61534229", rewards: [] }, add: null,
    };
    const eAdd: OrcaExpectation = { ...e, action: "add", withdraw: null, add: { maxA: "694518224", maxB: "62634894" } };
    // AMENDED 2026-12-15: the recorded transactions are anonymized (orcaRealTransactions header) — a synthetic wallet and
    // its re-derived accounts, zeroed signatures, no signature/slot fields — so the detail names the instruction counts.
    add("ORX-5: GOLDEN — both real transactions are on record (mainnet, Orca's SOL/USDC pool, one wallet), legacy, and found",
      w.version === "legacy" && a.version === "legacy" && rDec != null && rFees != null && rClose != null && rInc != null && w.payer === a.payer, `${w.ixs.length} + ${a.ixs.length} instructions`);
    add("ORX-5: GOLDEN — the addresses we DERIVE are the ones the chain used: the position from its mint, the NFT's and USDC's token accounts, both tick arrays",
      orcaPositionAddress(e.positionMint) === e.position && orcaWalletTokenAccount(e.walletPublicKey, e.positionMint, T22) === rDec?.accounts[6] && orcaWalletTokenAccount(e.walletPublicKey, USDC, T) === rDec?.accounts[10]
        && orcaTickArrayAddress(e.whirlpool, -35564, 4) === rDec?.accounts[13] && orcaTickArrayAddress(e.whirlpool, -24576, 4) === rDec?.accounts[14] && orcaExpectationProblem(e) === null && orcaExpectationProblem(eAdd) === null, rDec?.accounts.slice(13).join(",") ?? "");
    const same = (ours: TransactionInstruction, theirs: { data: string; accounts: string[] } | undefined, wsolAt: number[]) =>
      theirs != null && hex(ours.data) === theirs.data && ours.keys.length === theirs.accounts.length && ours.keys.every((k, i) => wsolAt.includes(i) || k.pubkey.toBase58() === theirs.accounts[i]);
    const ourWsol = orcaWalletTokenAccount(e.walletPublicKey, ORCA_WSOL_MINT, T) as string;
    const dec = orcaDecreaseLiquidityIx(e, "893681677", "686410021", "61534229"), fees = orcaCollectFeesIx(e), close = orcaClosePositionIx(e), inc = orcaIncreaseLiquidityIx(eAdd, "893681677", "694518224", "62634894");
    add("ORX-5: GOLDEN — our decrease_liquidity_v2 is the real one byte for byte: its 41 bytes of data and all 15 accounts in order (only the wrapped-SOL account is ours: the wallet's own, where theirs was a temporary one)",
      same(dec, rDec, [9]) && dec.keys[9].pubkey.toBase58() === ourWsol && rDec?.accounts[9] !== ourWsol && dec.data.length === 41, hex(dec.data));
    add("ORX-5: GOLDEN — our collect_fees_v2 (13 accounts: owner A, vault A, owner B, vault B) and close_position_with_token_extensions (6 accounts) are the real ones",
      same(fees, rFees, [6]) && fees.keys[6].pubkey.toBase58() === ourWsol && same(close, rClose, []) && hex(close.data) === ORCA_IX.closePositionWithTokenExtensions, `${hex(fees.data)} ${hex(close.data)}`);
    add("ORX-5: GOLDEN — our increase_liquidity_v2 is the real one byte for byte (same 15 accounts, liquidity and both caps)", same(inc, rInc, [9]) && inc.data.length === 41, hex(inc.data));
    add("ORX-5: the real transactions themselves are NOT plans of ours — legacy, a temporary account, an update instruction — and are refused as such",
      why(verifyOrcaPlan([ORCA_REAL_WITHDRAW_CLOSE.base64], e)) === "not_versioned" && why(verifyOrcaPlan([ORCA_REAL_OPEN_ADD.base64], eAdd)) === "not_versioned", why(verifyOrcaPlan([ORCA_REAL_WITHDRAW_CLOSE.base64], e)));
    const classic = orcaClosePositionIx({ ...e, positionMintProgram: T });
    add("ORX-5: a classic position NFT closes with close_position and the classic token program; a Token-2022 one with the extensions form",
      hex(classic.data) === ORCA_IX.closePosition && classic.keys[5].pubkey.toBase58() === T && close.keys[5].pubkey.toBase58() === T22, hex(classic.data));
    const order = (x: OrcaExpectation) => orcaPlanInstructions(x).map((ix) => (ix.programId.toBase58() === ORCA_WHIRLPOOL_PROGRAM ? hex(ix.data.subarray(0, 8)) : ix.programId.toBase58().slice(0, 4))).join(" ");
    const reward = { index: 1, mint: key(30), program: T, vault: key(31), decimals: 6 };
    add("ORX-5: a closing withdrawal, in order: compute budget ×2, the wallet's token accounts, decrease, collect fees, each reward, close the position, unwrap",
      order(expectation({ rewards: [reward] })) === `Comp Comp ATok ATok ATok ${ORCA_IX.decreaseLiquidityV2} ${ORCA_IX.collectFeesV2} ${ORCA_IX.collectRewardV2} ${ORCA_IX.closePositionWithTokenExtensions} Toke`, order(expectation({ rewards: [reward] })));
    add("ORX-5: a partial withdrawal: decrease and collect fees — no reward, NO CLOSE; an add: wrap (transfer + sync), increase, unwrap",
      order(expectation({ bps: 5000 })) === `Comp Comp ATok ATok ${ORCA_IX.decreaseLiquidityV2} ${ORCA_IX.collectFeesV2} Toke`
        && order(expectation({ action: "add" })) === `Comp Comp ATok ATok 1111 Toke ${ORCA_IX.increaseLiquidityV2} Toke`, order(expectation({ bps: 5000 })));
    const every = [expectation(), expectation({ bps: 5000 }), expectation({ action: "add" }), expectation({ rewards: [reward] })].flatMap((x) => orcaPlanInstructions(x)).filter((ix) => ix.programId.toBase58() === ORCA_WHIRLPOOL_PROGRAM && !hex(ix.data).startsWith(ORCA_IX.closePosition) && !hex(ix.data).startsWith(ORCA_IX.closePositionWithTokenExtensions));
    add("ORX-5: every liquidity, fee and reward instruction ends in 0x00 — remaining_accounts_info is None, always", every.length === 8 && every.every((ix) => ix.data[ix.data.length - 1] === 0), `${every.length}`);
  }

  /* ORX-6 — verification */
  {
    const reward = { index: 1, mint: key(30), program: T, vault: key(31), decimals: 6 };
    const usdcReward = { index: 0, mint: USDC, program: T, vault: key(32), decimals: 6 };
    const t22a = { mint: key(33), program: T22, decimals: 6 }, other = { mint: key(34), program: T, decimals: 6 };
    const shapes: Array<[string, OrcaExpectation]> = [
      ["max+close (Token-2022 NFT)", expectation()], ["max+close (classic NFT)", expectation({ nft: T })], ["max+close with a reward", expectation({ rewards: [reward] })],
      ["max+close, two rewards (one paid in a pool token)", expectation({ rewards: [usdcReward, reward] })], ["max on an empty position (fees only)", expectation({ liquidity: "0" })],
      ["50%", expectation({ bps: 5000 })], ["1 bp", expectation({ bps: 1, liquidity: "89368" })], ["add, SOL side", expectation({ action: "add" })],
      ["add, no SOL in the pool", expectation({ action: "add", tokenA: other })], ["add one-sided (USDC only)", expectation({ action: "add", maxA: "0", maxB: "5050000", liquidity: "40418891" })],
      ["Token-2022 pool token", expectation({ tokenA: t22a })],
    ];
    const verdicts = shapes.map(([label, e]) => [label, verifyIxs(e, orcaPlanInstructions(e)), compileOrcaTransaction(e, BLOCKHASH)] as const);
    add("ORX-6: every plan shape the builder makes passes its own rule set and fits one transaction", verdicts.every(([, v, tx]) => v.ok && tx != null), verdicts.filter(([, v]) => !v.ok).map(([l, v]) => `${l}: ${why(v)}`).join("; ") || `${shapes.length} shapes`);
    const v0 = verdicts[2][1], vHalf = verdicts[5][1];
    add("ORX-6: a pass says what the plan is: closes or not, how many rewards, the fee (11,000 lamports; cap 0.005 SOL)",
      v0.ok && v0.closes && v0.rewards === 1 && v0.networkFeeLamports === 11_000n && vHalf.ok && !vHalf.closes && vHalf.rewards === 0 && ORCA_MAX_NETWORK_FEE_LAMPORTS === 5_000_000n && ORCA_VERIFICATION_VERSION === "orca_whirlpool_verification_v1", J(v0));

    const e = expectation({ rewards: [reward] });
    const ixs = orcaPlanInstructions(e);
    // Indexes in the closing plan: 0,1 budget · 2,3,4 creates · 5 decrease · 6 fees · 7 reward · 8 close · 9 unwrap.
    const swap = (i: number, ix: TransactionInstruction) => ixs.map((x, j) => (j === i ? ix : x));
    const insert = (i: number, ix: TransactionInstruction) => [...ixs.slice(0, i), ix, ...ixs.slice(i)];
    const otherMint = key(60);
    const otherPosition = orcaPositionAddress(otherMint) as string;
    const tampered: Array<[string, OrcaVerifyResult, string]> = [
      ["another position in the decrease", verifyIxs(e, swap(5, withKey(ixs[5], 5, otherPosition))), "account_mismatch:decrease"],
      ["another position in the close", verifyIxs(e, swap(8, withKey(ixs[8], 2, otherPosition))), "account_mismatch:close_position"],
      ["another pool", verifyIxs(e, swap(5, withKey(ixs[5], 0, STRANGER))), "account_mismatch:decrease"],
      ["a foreign vault", verifyIxs(e, swap(5, withKey(ixs[5], 11, STRANGER))), "account_mismatch:decrease"],
      ["a foreign tick array", verifyIxs(e, swap(5, withKey(ixs[5], 13, STRANGER))), "account_mismatch:decrease"],
      ["the tokens paid to a foreign account (decrease, token B)", verifyIxs(e, swap(5, withKey(ixs[5], 10, orcaWalletTokenAccount(STRANGER, USDC, T) as string))), "account_mismatch:decrease"],
      ["the fees paid to a foreign account", verifyIxs(e, swap(6, withKey(ixs[6], 8, orcaWalletTokenAccount(STRANGER, USDC, T) as string))), "account_mismatch:fees"],
      ["the reward paid to a foreign account", verifyIxs(e, swap(7, withKey(ixs[7], 4, STRANGER))), "account_mismatch:reward"],
      ["the close's rent sent to someone else", verifyIxs(e, swap(8, withKey(ixs[8], 1, STRANGER))), "account_mismatch:close_position"],
      ["the NFT taken from another token account", verifyIxs(e, swap(5, withKey(ixs[5], 6, STRANGER))), "account_mismatch:decrease"],
      ["another memo program", verifyIxs(e, swap(5, withKey(ixs[5], 3, STRANGER))), "account_mismatch:decrease"],
      ["an extra instruction: SOL sent to a stranger", verifyIxs(e, insert(9, SystemProgram.transfer({ fromPubkey: new PublicKey(e.walletPublicKey), toPubkey: new PublicKey(STRANGER), lamports: 1 }))), "instruction_not_allowed:system"],
      ["an extra instruction: a token transfer out of the wallet's USDC", verifyIxs(e, insert(9, new TransactionInstruction({ programId: new PublicKey(T), data: Buffer.from([3, 1, 0, 0, 0, 0, 0, 0, 0]), keys: [meta(orcaWalletTokenAccount(e.walletPublicKey, USDC, T) as string, false, true), meta(STRANGER, false, true), meta(e.walletPublicKey, true)] }))), "instruction_not_allowed:token"],
      ["an extra instruction from another program", verifyIxs(e, insert(9, new TransactionInstruction({ programId: new PublicKey(STRANGER), data: Buffer.from([1]), keys: [] }))), `program_not_allowed:${STRANGER}`],
      ["the decrease sent to another program (same bytes)", verifyIxs(e, swap(5, new TransactionInstruction({ programId: new PublicKey(STRANGER), data: ixs[5].data, keys: ixs[5].keys }))), `program_not_allowed:${STRANGER}`],
      ["a second signer", verifyIxs(e, insert(9, new TransactionInstruction({ programId: new PublicKey(ORCA_MEMO_PROGRAM), data: Buffer.from("x"), keys: [meta(STRANGER, true)] }))), "signer_mismatch"],
      ["another fee payer", verifyIxs(e, ixs, { payer: STRANGER }), "signer_mismatch"],
      ["lock_position", verifyIxs(e, insert(9, whirlpoolIx("e33e02fcf70aabb9", ixs[8].keys, "00"))), "instruction_not_allowed:whirlpool:lock_position"],
      ["transfer_locked_position", verifyIxs(e, insert(9, whirlpoolIx("b379e52e438ac28a", ixs[8].keys))), "instruction_not_allowed:whirlpool:transfer_locked_position"],
      ["reset_position_range", verifyIxs(e, insert(9, whirlpoolIx("a47bb48dc264a0af", ixs[8].keys, "0000000001000000"))), "instruction_not_allowed:whirlpool:reset_position_range"],
      ["reposition_liquidity_v2", verifyIxs(e, swap(5, whirlpoolIx("bfa9e00b83139efd", ixs[5].keys, "00".repeat(33)))), "instruction_not_allowed:whirlpool:reposition_liquidity_v2"],
      ["the V1 decrease_liquidity", verifyIxs(e, swap(5, whirlpoolIx("a026d06f685b2c01", ixs[5].keys, hex(ixs[5].data.subarray(8, 40))))), "instruction_not_allowed:whirlpool:decrease_liquidity"],
      ["update_fees_and_rewards (not ours)", verifyIxs(e, insert(5, whirlpoolIx("9ae6fa0decd14bdf", [ixs[5].keys[0], ixs[5].keys[5], ixs[5].keys[13], ixs[5].keys[14]]))), "instruction_not_allowed:whirlpool:update_fees_and_rewards"],
      ["an unknown Whirlpool instruction", verifyIxs(e, insert(9, whirlpoolIx("0102030405060708", ixs[8].keys))), "instruction_not_allowed:whirlpool:0102030405060708"],
      ["an increase inside a withdrawal", verifyIxs(e, insert(6, withData(ixs[5], Buffer.concat([Buffer.from(ORCA_IX.increaseLiquidityV2, "hex"), ixs[5].data.subarray(8)])))), "instruction_not_allowed:increase_not_expected"],
      ["remaining accounts stated (Some) in the decrease", verifyIxs(e, swap(5, withData(ixs[5], Buffer.concat([ixs[5].data.subarray(0, 40), Buffer.from([1, 1, 0, 0, 0, 0, 1])])))), "instruction_not_allowed:remaining_accounts"],
      ["an account after the fixed list (a transfer-hook account)", verifyIxs(e, swap(5, new TransactionInstruction({ programId: ixs[5].programId, data: ixs[5].data, keys: [...ixs[5].keys, meta(STRANGER)] }))), "account_mismatch:decrease"],
      ["remaining accounts stated in collect_fees", verifyIxs(e, swap(6, withData(ixs[6], Buffer.concat([ixs[6].data.subarray(0, 8), Buffer.from([1, 0, 0, 0, 0])])))), "instruction_not_allowed:remaining_accounts"],
      ["remaining accounts stated in collect_reward", verifyIxs(e, swap(7, withData(ixs[7], Buffer.concat([ixs[7].data.subarray(0, 9), Buffer.from([1, 0, 0, 0, 0])])))), "instruction_not_allowed:remaining_accounts"],
      ["a floor lowered (token A)", verifyIxs(e, swap(5, orcaDecreaseLiquidityIx(e, e.liquidity, "1", e.withdraw!.minB))), "amount_mismatch:floors"],
      ["a floor removed (token B = 0)", verifyIxs(e, swap(5, orcaDecreaseLiquidityIx(e, e.liquidity, e.withdraw!.minA, "0"))), "amount_mismatch:floors"],
      ["another liquidity amount", verifyIxs(e, swap(5, orcaDecreaseLiquidityIx(e, "893681676", e.withdraw!.minA, e.withdraw!.minB))), "amount_mismatch:decrease_liquidity"],
      ["a reward slot the plan does not expect", verifyIxs(e, swap(7, orcaCollectRewardIx(e, { ...reward, index: 2 }))), "instruction_not_allowed:reward_not_expected"],
      ["the reward collected twice", verifyIxs(e, insert(8, ixs[7])), "structure:reward_twice"],
      ["the reward left out before the close", verifyIxs(e, ixs.filter((_, i) => i !== 7)), "structure:reward_count"],
      ["the fees left out", verifyIxs(e, ixs.filter((_, i) => i !== 6)), "structure:fees_count"],
      ["the decrease left out", verifyIxs(e, ixs.filter((_, i) => i !== 5)), "structure:decrease_count"],
      ["the decrease twice", verifyIxs(e, insert(6, ixs[5])), "structure:decrease_count"],
      ["the close left out of a full withdrawal", verifyIxs(e, ixs.filter((_, i) => i !== 8)), "structure:close_count"],
      ["the wrong close for the NFT's token program (classic close, Token-2022 NFT)", verifyIxs(e, swap(8, orcaClosePositionIx({ ...e, positionMintProgram: T }))), "instruction_not_allowed:close_kind"],
      ["collect fees before the decrease", verifyIxs(e, [...ixs.slice(0, 5), ixs[6], ixs[5], ...ixs.slice(7)]), "structure:order:decrease"],
      ["the close before the fees", verifyIxs(e, [...ixs.slice(0, 6), ixs[8], ixs[6], ixs[7], ixs[9]]), "structure:order:fees"],
      ["the unwrap left out", verifyIxs(e, ixs.slice(0, 9)), "structure:unwrap"],
      ["the unwrap sent to a stranger", verifyIxs(e, swap(9, withKey(ixs[9], 1, STRANGER))), "account_mismatch:unwrap"],
      ["a wrap (sync) inside a withdrawal", verifyIxs(e, insert(5, orcaSyncNativeIx(e.walletPublicKey))), "instruction_not_allowed:sync"],
      ["a token account created for a stranger", verifyIxs(e, swap(3, orcaCreateAtaIx(STRANGER, USDC, T))), "signer_mismatch"],
      ["a token account created for a mint outside the plan", verifyIxs(e, insert(5, orcaCreateAtaIx(e.walletPublicKey, key(61), T))), "account_mismatch:ata_mint"],
      ["a token account under the wrong token program", verifyIxs(e, swap(3, orcaCreateAtaIx(e.walletPublicKey, USDC, T22))), "account_mismatch:ata"],
      ["a token account whose owner is a stranger (paid by the wallet)", verifyIxs(e, swap(3, withKey(withKey(ixs[3], 2, STRANGER), 1, orcaWalletTokenAccount(STRANGER, USDC, T) as string))), "account_mismatch:ata"],
      ["a plain create (not create_idempotent)", verifyIxs(e, swap(3, withData(ixs[3], Buffer.alloc(0)))), "instruction_not_allowed:ata"],
      ["a pool token's account not created", verifyIxs(e, ixs.filter((_, i) => i !== 3)), "structure:create_missing"],
      ["a priority fee above the cap", verifyIxs(e, swap(1, orcaComputePriceIx(20_000_000n))), "fee_too_high"],
      ["no compute limit (the fee would be unreadable)", verifyIxs(e, ixs.slice(1)), "structure:compute_limit_missing"],
      ["the compute price stated twice", verifyIxs(e, insert(2, orcaComputePriceIx(1n))), "structure:compute_budget_twice"],
      ["another compute-budget instruction", verifyIxs(e, insert(2, new TransactionInstruction({ programId: ixs[0].programId, data: Buffer.from([4, 0, 0, 0, 1]), keys: [] }))), "instruction_not_allowed:compute_budget"],
      ["a legacy transaction", verifyIxs(e, ixs, { legacy: true }), "not_versioned"],
      ["an address lookup table", verifyIxs(e, ixs, { table: new AddressLookupTableAccount({ key: new PublicKey(key(62)), state: { deactivationSlot: BigInt("18446744073709551615"), lastExtendedSlot: 0, lastExtendedSlotStartIndex: 0, addresses: [new PublicKey(e.vaultA), new PublicKey(e.vaultB), new PublicKey(reward.vault)] } }) }), "lookup_table"],
      ["two transactions", verifyOrcaPlan([encode(e, ixs), encode(e, ixs)], e), "structure:transaction_count"],
      ["no transaction", verifyOrcaPlan([], e), "structure:transaction_count"],
      ["bytes that are not a transaction", verifyOrcaPlan(["AAAA"], e), "undecodable"],
    ];
    const wrongWithdraw = tampered.filter(([, r, expected]) => why(r) !== expected);
    add(`ORX-6: WITHDRAW, tampered — ${tampered.length} variants, each refused for its own reason: wrong position / pool / vault / tick array, a foreign destination, an extra instruction, a second signer, another program, lock / reposition / reset / V1 instructions, remaining accounts, altered floors or liquidity, a missing or doubled step, a lookup table, a legacy or second transaction`,
      wrongWithdraw.length === 0, wrongWithdraw.map(([l, r, x]) => `${l}: got ${why(r)}, expected ${x}`).join("; ") || "all refused as expected");

    // A PARTIAL WITHDRAWAL NEVER CLOSES, and collects no reward.
    const half = expectation({ bps: 5000 });
    const hx = orcaPlanInstructions(half); // 0,1 budget · 2,3 creates · 4 decrease · 5 fees · 6 unwrap
    const partial: Array<[string, OrcaVerifyResult, string]> = [
      ["a close added to a 50% withdrawal", verifyIxs(half, [...hx.slice(0, 6), orcaClosePositionIx(half), hx[6]]), "instruction_not_allowed:close_not_expected"],
      ["a reward collected in a 50% withdrawal", verifyIxs(half, [...hx.slice(0, 6), orcaCollectRewardIx(half, reward), hx[6]]), "instruction_not_allowed:reward_not_expected"],
      ["all the liquidity taken in a 50% plan", verifyIxs(half, hx.map((x, i) => (i === 4 ? orcaDecreaseLiquidityIx(half, "893681677", half.withdraw!.minA, half.withdraw!.minB) : x))), "amount_mismatch:decrease_liquidity"],
    ];
    const badPartial = partial.filter(([, r, x]) => why(r) !== x);
    const lying: Array<[string, OrcaExpectation, string]> = [
      ["an expectation that closes at 50%", { ...half, withdraw: { ...half.withdraw!, closes: true } }, "close_shape"],
      ["an expectation that does not close at 100%", { ...e, withdraw: { ...e.withdraw!, closes: false } }, "close_shape"],
      ["rewards in a partial expectation", { ...half, withdraw: { ...half.withdraw!, rewards: [reward] } }, "rewards_shape"],
      ["a partial withdrawal of no liquidity", { ...half, liquidity: "0" }, "liquidity"],
      ["a BUNDLED position (not the program's account for its mint)", { ...e, position: key(63) }, "position_address"],
      ["both actions at once", { ...e, add: { maxA: "1", maxB: "1" } }, "action_shape"],
      ["an action with no body", { ...e, withdraw: null }, "action_shape"],
      ["an unknown token program for the NFT", { ...e, positionMintProgram: STRANGER }, "token_program"],
      ["wrapped SOL under Token-2022", { ...e, tokenA: { ...e.tokenA, program: T22 } }, "wsol_program"],
      ["an inverted range", { ...e, tickLower: e.tickUpper, tickUpper: e.tickLower }, "range"],
      ["tick spacing 0", { ...e, tickSpacing: 0 }, "tick_spacing"],
      ["the same reward slot twice", { ...e, withdraw: { ...e.withdraw!, rewards: [reward, { ...reward, mint: key(64) }] } }, "reward_index"],
      ["a reward in a pool token under another token program", { ...e, withdraw: { ...e.withdraw!, rewards: [{ ...usdcReward, program: T22 }] } }, "reward"],
      ["a share of 0", { ...half, withdraw: { ...half.withdraw!, bps: 0 } }, "bps"],
      ["a floor that is not a number", { ...e, withdraw: { ...e.withdraw!, minA: "-1" } }, "floors"],
    ];
    const badLying = lying.filter(([, x, expected]) => orcaExpectationProblem(x) !== expected || why(verifyIxs(x, ixs)) !== `bad_expectation:${expected}`);
    add("ORX-6: A PARTIAL WITHDRAWAL NEVER CLOSES — a close or a reward in it, or all the liquidity, is refused; and an expectation that says otherwise (closes at 50%, a bundled position, both actions, an unknown token program, a bad range…) is itself refused",
      badPartial.length === 0 && badLying.length === 0, [...badPartial.map(([l, r]) => `${l}: ${why(r)}`), ...badLying.map(([l, x]) => `${l}: ${orcaExpectationProblem(x)}`)].join("; ") || `${partial.length} + ${lying.length}`);

    // ADD: the caps are pinned to the plan.
    const ea = expectation({ action: "add" });
    const ax = orcaPlanInstructions(ea); // 0,1 budget · 2,3 creates · 4 transfer · 5 sync · 6 increase · 7 unwrap
    const sw = (i: number, ix: TransactionInstruction) => ax.map((x, j) => (j === i ? ix : x));
    const addTampered: Array<[string, OrcaVerifyResult, string]> = [
      ["a cap raised (token A)", verifyIxs(ea, sw(6, orcaIncreaseLiquidityIx(ea, ea.liquidity, "101000001", ea.add!.maxB))), "amount_mismatch:caps"],
      ["a cap raised (token B, to everything)", verifyIxs(ea, sw(6, orcaIncreaseLiquidityIx(ea, ea.liquidity, ea.add!.maxA, "18446744073709551615"))), "amount_mismatch:caps"],
      ["more liquidity than planned", verifyIxs(ea, sw(6, orcaIncreaseLiquidityIx(ea, "122296939", ea.add!.maxA, ea.add!.maxB))), "amount_mismatch:increase_liquidity"],
      ["another position", verifyIxs(ea, sw(6, withKey(ax[6], 5, otherPosition))), "account_mismatch:increase"],
      ["tokens taken from a foreign account", verifyIxs(ea, sw(6, withKey(ax[6], 10, orcaWalletTokenAccount(STRANGER, USDC, T) as string))), "account_mismatch:increase"],
      ["a foreign vault", verifyIxs(ea, sw(6, withKey(ax[6], 12, STRANGER))), "account_mismatch:increase"],
      ["remaining accounts stated", verifyIxs(ea, sw(6, withData(ax[6], Buffer.concat([ax[6].data.subarray(0, 40), Buffer.from([1, 0, 0, 0, 0])])))), "instruction_not_allowed:remaining_accounts"],
      ["more SOL wrapped than the cap", verifyIxs(ea, sw(4, orcaWrapTransferIx(ea.walletPublicKey, 101_000_001n))), "amount_mismatch:wrap"],
      ["the wrap sent to a stranger", verifyIxs(ea, sw(4, SystemProgram.transfer({ fromPubkey: new PublicKey(ea.walletPublicKey), toPubkey: new PublicKey(STRANGER), lamports: 101_000_000 }))), "account_mismatch:wrap"],
      ["a second SOL transfer", verifyIxs(ea, [...ax.slice(0, 5), ax[4], ...ax.slice(5)]), "structure:wrap"],
      ["a System instruction that is not a transfer (assign)", verifyIxs(ea, sw(4, SystemProgram.assign({ accountPubkey: new PublicKey(ea.walletPublicKey), programId: new PublicKey(STRANGER) }))), "instruction_not_allowed:system"],
      ["a decrease inside an add", verifyIxs(ea, [...ax.slice(0, 7), orcaDecreaseLiquidityIx(ea, "1", "0", "0"), ax[7]]), "instruction_not_allowed:decrease_not_expected"],
      ["fees collected inside an add", verifyIxs(ea, [...ax.slice(0, 7), orcaCollectFeesIx(ea), ax[7]]), "instruction_not_allowed:fees_not_expected"],
      ["a close inside an add", verifyIxs(ea, [...ax.slice(0, 7), orcaClosePositionIx(ea), ax[7]]), "instruction_not_allowed:close_not_expected"],
      ["two increases", verifyIxs(ea, [...ax.slice(0, 7), ax[6], ax[7]]), "structure:increase_count"],
      ["no increase", verifyIxs(ea, ax.filter((_, i) => i !== 6)), "structure:increase_count"],
      ["lock_position after the add", verifyIxs(ea, [...ax.slice(0, 7), whirlpoolIx("e33e02fcf70aabb9", ax[6].keys.slice(0, 6), "00"), ax[7]]), "instruction_not_allowed:whirlpool:lock_position"],
      ["the unwrap sent to a stranger", verifyIxs(ea, sw(7, withKey(ax[7], 1, STRANGER))), "account_mismatch:unwrap"],
      ["a wrap in a pool with no SOL", verifyIxs(expectation({ action: "add", tokenA: other }), [...orcaPlanInstructions(expectation({ action: "add", tokenA: other })).slice(0, 4), orcaWrapTransferIx(key(1), 5n), ...orcaPlanInstructions(expectation({ action: "add", tokenA: other })).slice(4)]), "instruction_not_allowed:system"],
    ];
    const wrongAdd = addTampered.filter(([, r, x]) => why(r) !== x);
    const addLying = [orcaExpectationProblem({ ...ea, liquidity: "0" }), orcaExpectationProblem({ ...ea, add: { maxA: "0", maxB: "0" } }), orcaExpectationProblem({ ...ea, add: { maxA: "18446744073709551616", maxB: "1" } })];
    add(`ORX-6: ADD, tampered — ${addTampered.length} variants refused: a raised cap, more liquidity, another position, a foreign source or vault, remaining accounts, more SOL wrapped than the cap or wrapped to a stranger, a decrease / fee / close / lock beside it; an Add of nothing or with a cap past u64 is no expectation`,
      wrongAdd.length === 0 && addLying.join(",") === "liquidity,caps,caps", wrongAdd.map(([l, r, x]) => `${l}: got ${why(r)}, expected ${x}`).join("; ") || addLying.join(","));
    add("ORX-6: the rule set states its rules — refusals by name, a partial withdrawal never closes, no lookup tables, remaining accounts None",
      ["lock_position", "reset_position_range", "reposition_liquidity_v2", "transfer_locked_position", "A PARTIAL WITHDRAWAL", "No address lookup tables", "`remaining_accounts_info` is None"].every((s) => read("suggestions/orcaExecution/orcaVerification.ts").includes(s))
        && read("suggestions/orcaExecution/orcaVerification.ts").includes('import { Buffer } from "buffer"') && read("suggestions/orcaExecution/orcaInstructions.ts").includes('import { Buffer } from "buffer"'), "stated");
  }

  /* ORX-7 — the server, from the (pretend) chain */
  {
    const handlerFor = (s: Scene) => createOrcaHandler({ env: () => "true", build: (r) => buildOrca(s.chain.connection, r), simulate: (tx, e) => simulateOrca(s.chain.connection, tx, e), now: () => 1_800_000_000_000, planId: () => "plan-1", tokenUsdPrice: async (m) => (m === ORCA_WSOL_MINT ? 55 : m === USDC ? 1 : null) });
    const wReq = (s: Scene, bps = 10_000): OrcaRequest => ({ actionId: "orca-withdraw:x", walletPublicKey: s.wallet, position: s.position, action: "withdraw", bps });
    const aReq = (s: Scene, o: Partial<Extract<OrcaRequest, { action: "add" }>> = {}): OrcaRequest => ({ actionId: "orca-add:x", walletPublicKey: s.wallet, position: s.position, action: "add", mode: "plan", input: { side: "a", raw: "100000000" }, limits: { a: "2900000000", b: "500000000" }, ...o });
    const ask = async (s: Scene, r: OrcaRequest): Promise<OrcaHttpResponse> => handlerFor(s)({ method: "POST", body: r });
    const tag = (r: OrcaHttpResponse) => `${r.status}${r.status === 200 ? "" : `:${(r.body as { error: string }).error}`}`;
    const usdcOf = (s: Scene) => orcaWalletTokenAccount(s.wallet, USDC, T) as string;
    const FEE = 11_000;

    // Refusals before anything is built.
    const refusals: Array<[string, string, string]> = [];
    const refuse = async (label: string, s: Scene, expected: string, r?: OrcaRequest) => { refusals.push([label, tag(await ask(s, r ?? wReq(s))), expected]); };
    { const s = scene(); s.chain.accounts.delete(s.position); await refuse("no such position", s, "422:no_position"); }
    { const s = scene(); s.chain.accounts.get(s.position)!.owner = STRANGER; await refuse("an account of another program", s, "400:invalid_position"); }
    { const s = scene(); await refuse("the pool's own account named as the position", s, "400:invalid_position", { ...wReq(s), position: s.whirlpool }); }
    { const s = scene(); const elsewhere = key(70); s.chain.accounts.set(elsewhere, s.chain.accounts.get(s.position)!); await refuse("a BUNDLED position (a Position account that is not its mint's own)", s, "422:bundled", { ...wReq(s), position: elsewhere }); }
    await refuse("the NFT is not in this wallet at all", scene({ nft: "other_wallet" }), "422:no_position");
    await refuse("the NFT is nowhere", scene({ nft: "missing" }), "422:no_position");
    await refuse("the wallet holds the NFT, but not in its own associated account", scene({ nft: "elsewhere" }), "422:nft_outside_wallet_account");
    { const s = scene(); await refuse("another wallet asks for this position", s, "422:no_position", { ...wReq(s), walletPublicKey: key(71) }); }
    await refuse("LOCKED: the NFT's token account is frozen", scene({ nft: "frozen" }), "422:locked");
    await refuse("LOCKED: a lock record exists", scene({ locked: true }), "422:locked");
    await refuse("LOCKED: an Add too", scene({ locked: true }), "422:locked", aReq(scene({ locked: true })));
    await refuse("a pool token with a TRANSFER HOOK", scene({ mintB: { address: key(72), program: T22, data: mintData(6, [transferHookExtension(key(73))]) } }), "422:unsupported_token");
    await refuse("a pool token with a transfer fee", scene({ mintA: { address: key(74), program: T22, data: mintData(6, [transferFeeExtension(25)]) } }), "422:unsupported_token");
    await refuse("a reward token with a transfer hook, at close", scene({ rewards: [{ mint: key(75), owed: 5n, program: T22, mintData: mintData(6, [transferHookExtension(key(73))]) }] }), "422:unsupported_token");
    await refuse("a close that must collect THREE rewards first (does not fit one transaction)", scene({ rewards: [{ mint: key(76), owed: 1n }, { mint: key(77), owed: 1n }, { mint: key(78), owed: 1n }] }), "422:rewards_do_not_fit");
    await refuse("a share that rounds to no liquidity", scene({ liquidity: 3n }), "422:nothing_to_withdraw", wReq(scene({ liquidity: 3n }), 1));
    await refuse("Add: the side the range does not take", scene({ sqrtPrice: orcaTickIndexToSqrtPrice(-40000), tickCurrent: -40000 }), "422:wrong_side", aReq(scene({ sqrtPrice: orcaTickIndexToSqrtPrice(-40000), tickCurrent: -40000 }), { input: { side: "b", raw: "5000000" } }));
    await refuse("Add: above the limit", scene(), "422:over_limit", aReq(scene(), { limits: { a: "99999999", b: "500000000" } }));
    await refuse("Add: a plan of nothing (Max with nothing spare)", scene(), "422:nothing_to_add", aReq(scene(), { input: { max: true }, limits: { a: "0", b: "0" } }));
    const wrongRefusals = refusals.filter(([, got, expected]) => got !== expected);
    add(`ORX-7: refused BEFORE anything is built, each with its reason (${refusals.length}): not this wallet's position, bundled, the NFT outside the wallet's own account, locked (frozen account or lock record), a transfer-hook or transfer-fee token, three rewards before a close, nothing to withdraw; Add's wrong side / over limit / nothing`,
      wrongRefusals.length === 0, wrongRefusals.map(([l, g, x]) => `${l}: got ${g}, expected ${x}`).join("; ") || "all");
    { const s = scene({ mintA: { address: key(79), program: T22, data: mintData(6, [transferFeeExtension(0), transferHookExtension("11111111111111111111111111111111")]) } });
      const m = decodeOrcaMint(T22, s.chain.accounts.get(key(79))!.data);
      add("ORX-7: a Token-2022 mint whose fee is 0 and whose hook names no program is an ordinary token (PYUSD's shape) — not refused",
        m != null && m.transferFeeBps === 0 && !m.transferHook && m.program === T22 && decodeOrcaMint(T, mintData(9))?.decimals === 9 && decodeOrcaMint(STRANGER, mintData(9)) === null, J(m)); }

    // WITHDRAW ALL: the plan, checked and simulated.
    /* AMENDED 2026-12-15 (review finding 2): the simulation is measured on the WALLET's side only. These answers used
       to name the pool's vaults (what left them was the plan's "receive", and had to arrive); the vaults are no longer
       read — other people's swaps move them between the read and the simulation — so every answer below is written as
       what happens to the wallet's own accounts, and the checks that compared a vault with the wallet are restated as
       what must ARRIVE. */
    {
      const s = scene({ rewards: [{ mint: key(80), owed: 0n }, { mint: key(81), emissions: 1n << 64n, owed: 5n }] });
      const outA = SCENE.estA + SCENE.feesA, outB = SCENE.estB + SCENE.feesB, rewardOut = 24_414_407n;
      const rewardAta = orcaWalletTokenAccount(s.wallet, key(81), T) as string;
      const nftAta = orcaWalletTokenAccount(s.wallet, s.positionMint, T22) as string;
      const POSITION_RENT = 2_394_240, ACCOUNT_RENT = 2_039_280;
      // The close pays the wallet the position's deposit and (a Token-2022 NFT) its mint's and its token account's.
      const closed = { [s.position]: { gone: true }, [s.positionMint]: { gone: true }, [nftAta]: { gone: true } };
      const CLOSED = POSITION_RENT + 2 * ACCOUNT_RENT;
      const answer = (o: { sol?: bigint; usdc?: bigint; reward?: bigint | null; rewardAccountLamports?: number; stays?: boolean } = {}) => {
        const reward = o.reward === undefined ? rewardOut : o.reward;
        const newAccount = ACCOUNT_RENT + (o.rewardAccountLamports ?? 0);
        return simulated(s, {
          [usdcOf(s)]: { amount: o.usdc ?? outB },
          ...(reward == null ? {} : { [rewardAta]: { amount: reward, mint: key(81), lamports: o.rewardAccountLamports ?? 0 } }),
          ...(o.stays ? {} : closed),
          [s.wallet]: { lamports: Number(o.sol ?? outA) + (o.stays ? 0 : CLOSED) - FEE - (reward == null ? 0 : newAccount) },
        });
      };
      const good = () => answer();
      s.chain.simulation = good();
      const before = s.chain.requests;
      const res = await ask(s, wReq(s));
      const plan = res.status === 200 ? (res.body as OrcaPlan) : null;
      add("ORX-7: WITHDRAW ALL — a plan: one transaction, closes, the pool tokens that ARRIVE in the wallet (liquidity + fees, SOL unwrapped) and the reward; the fee estimate beside it; 25 s to approve",
        plan != null && plan.transactions.length === 1 && plan.closes && plan.bps === 10_000 && plan.action === "withdraw"
          && J(plan.receive.map((r) => [r.mint === ORCA_WSOL_MINT ? "SOL" : r.mint === USDC ? "USDC" : "reward", r.raw, r.kind, r.priceUsd])) === J([["SOL", outA.toString(), "pool_token", 55], ["USDC", outB.toString(), "pool_token", 1], ["reward", rewardOut.toString(), "reward", null]])
          && J(plan.fees) === J({ a: "3313906", b: "1839214" }) && plan.networkFeeLamports === "11000" && plan.solPriceUsd === 55 && plan.verificationVersion === ORCA_VERIFICATION_VERSION
          && Date.parse(plan.expiresAt) === 1_800_000_000_000 + ORCA_PLAN_TTL_MS && ORCA_PLAN_TTL_MS === 25_000 && plan.quote === null && plan.spend.length === 0, plan ? J(plan.receive) : tag(res));
      add("ORX-7: THE SOL FIGURE IS EXACT — the wallet's SOL change (" + (plan?.solDeltaLamports ?? "?") + ") with the fee and the new reward account's deposit added back and the closed accounts' deposits (position, NFT mint, NFT account) taken out is the pool's SOL, to the lamport",
        plan != null && BigInt(plan.solDeltaLamports) === outA + BigInt(CLOSED - FEE - ACCOUNT_RENT) && plan.receive[0].raw === outA.toString()
          && orcaSolMoved({ lamportsDelta: BigInt(plan.solDeltaLamports), createdLamports: BigInt(ACCOUNT_RENT), closedLamports: BigInt(CLOSED) }, 11_000n) === outA, plan ? plan.solDeltaLamports : tag(res));
      add("ORX-7: only the reward that owes is collected (slot 1: owed and still emitted) — the empty slot 0 would cost the wallet a token account for nothing; the expectation carries the floors from the chain's price",
        plan != null && J(plan.expectation.withdraw) === J({ bps: 10_000, closes: true, minA: SCENE.minA.toString(), minB: SCENE.minB.toString(), rewards: [{ index: 1, mint: key(81), program: T, vault: s.rewards[1].vault, decimals: 6 }] })
          && plan.expectation.liquidity === SCENE.liquidity.toString() && plan.expectation.positionMintProgram === T22 && plan.expectation.vaultA === s.vaultA, plan ? J(plan.expectation.withdraw) : "");
      const sig = plan ? VersionedTransaction.deserialize(Uint8Array.from(Buffer.from(plan.transactions[0], "base64"))) : null;
      add("ORX-7: the transaction is unsigned (one empty signature slot, the wallet's), v0, no lookup table, under the size limit, and passes the rule set again as the browser will run it; six RPC requests in all (three reads, a blockhash, the before-read, the simulation)",
        plan != null && sig != null && sig.signatures.length === 1 && sig.signatures[0].every((b) => b === 0) && sig.message.version === 0 && sig.message.addressTableLookups.length === 0
          && sig.message.staticAccountKeys[0].toBase58() === s.wallet && sig.serialize().length <= ORCA_MAX_TRANSACTION_BYTES && verifyOrcaPlan(plan.transactions, plan.expectation).ok && s.chain.requests - before === 6, `${sig?.serialize().length} bytes, ${s.chain.requests - before} requests`);

      // Review finding 2: the pool's vaults move between the before-read and the simulation (someone else's swap
      // lands) — one up, one down, by far more than the plan itself. The plan is the same, to the unit.
      {
        const watched = s.chain.lastWatched;
        const setVault = (address: string, amount: bigint) => { const a = s.chain.accounts.get(address)!; const d = Buffer.from(a.data); d.writeBigUInt64LE(amount, 64); a.data = d; };
        const calm = good();
        let swaps = 0;
        s.chain.simulation = (addresses, chain) => {
          // The swap lands after the before-read and before the simulation: 50 SOL into the pool, 4,000 USDC out.
          swaps += 1;
          setVault(s.vaultA, 200_000_000_000_000n + 50_000_000_000n);
          setVault(s.vaultB, 2_000_000_000_000n - 4_000_000_000n);
          return calm(addresses, chain);
        };
        const swapped = await ask(s, wReq(s));
        const sp = swapped.status === 200 ? (swapped.body as OrcaPlan) : null;
        setVault(s.vaultA, 200_000_000_000_000n);
        setVault(s.vaultB, 2_000_000_000_000n);
        add("ORX-7: THE VAULTS MOVE BETWEEN THE READ AND THE SIMULATION (another swap lands: +50 SOL, −4,000 USDC in the pool) — the plan is still offered and its figures are the same to the unit, because nothing of the pool is measured: the simulation watches only the wallet, the position, its NFT's mint and account, and the wallet's own token accounts",
          plan != null && sp != null && swaps === 1 && J(sp.receive) === J(plan.receive) && sp.solDeltaLamports === plan.solDeltaLamports && !watched.includes(s.vaultA) && !watched.includes(s.vaultB) && !watched.includes(s.rewards[1].vault)
            && J(watched) === J([s.wallet, s.position, s.positionMint, nftAta, orcaWalletTokenAccount(s.wallet, ORCA_WSOL_MINT, T), usdcOf(s), rewardAta])
            && !/vaultDelta|rewardVaultDelta/.test(read("server/orcaExecution/orcaHandler.ts") + read("server/orcaExecution/orcaClient.ts")), sp ? `${watched.length} accounts watched, none a vault` : tag(swapped));
      }
      // A wrapped-SOL account the wallet ALREADY had (0.5 wrapped SOL in it): the plan unwraps it with the rest. Its
      // lamports are a closed account's, not the pool's — the SOL line is still the pool's SOL.
      {
        const wsolAta = orcaWalletTokenAccount(s.wallet, ORCA_WSOL_MINT, T) as string;
        const HELD = 500_000_000;
        s.chain.set(wsolAta, T, tokenAccountData(ORCA_WSOL_MINT, s.wallet, BigInt(HELD)), ACCOUNT_RENT + HELD);
        s.chain.simulation = simulated(s, {
          [usdcOf(s)]: { amount: outB }, [rewardAta]: { amount: rewardOut, mint: key(81) }, ...closed, [wsolAta]: { gone: true },
          [s.wallet]: { lamports: Number(outA) + CLOSED + ACCOUNT_RENT + HELD - FEE - ACCOUNT_RENT },
        });
        const held = await ask(s, wReq(s));
        const hp = held.status === 200 ? (held.body as OrcaPlan) : null;
        s.chain.accounts.delete(wsolAta);
        add("ORX-7: wrapped SOL the wallet ALREADY held (0.5) is unwrapped by the plan and comes back as SOL — it is not counted as SOL from the pool: the SOL line is unchanged, the rest is in the wallet's SOL change",
          hp != null && plan != null && hp.receive[0].raw === outA.toString() && BigInt(hp.solDeltaLamports) - BigInt(plan.solDeltaLamports) === BigInt(ACCOUNT_RENT + HELD), hp ? `${hp.receive[0].raw} / ${hp.solDeltaLamports}` : tag(held));
      }

      // The simulation's checks: each of these must stop the plan.
      const bad: Array<[string, FixtureSimulation, string]> = [
        ["a pool token LEAVES the wallet (USDC goes down)", answer({ usdc: -1n }), "503:unavailable"],
        /* AMENDED 2026-12-15: was "the USDC leaves the vault but does not arrive" (one unit short of the vault's figure). */
        ["less USDC ARRIVES than its floor", answer({ usdc: SCENE.minB - 1n }), "503:unavailable"],
        ["the SOL does not arrive", answer({ sol: 0n }), "503:unavailable"],
        /* AMENDED 2026-12-15: was "less than the floor comes out" (of the vault). */
        ["less SOL ARRIVES than its floor", answer({ sol: SCENE.minA - 1n }), "503:unavailable"],
        /* AMENDED 2026-12-15: was "tokens go INTO the pool" — on the wallet's side that is SOL leaving it. */
        ["SOL LEAVES the wallet beyond the fee and deposits", answer({ sol: -5n }), "503:unavailable"],
        ["the position is still there after a full withdrawal", answer({ stays: true }), "503:unavailable"],
        /* AMENDED 2026-12-15: was "the wallet's SOL drops by more than the fee and rent" — a figure the exact SOL measure now reads as a lower payout; the bound that remains is on what a new account may cost. */
        ["a new token account takes more than a deposit", answer({ rewardAccountLamports: 2_500_001 - ACCOUNT_RENT }), "503:unavailable"],
        ["the program says LOCKED (6059)", simulated(s, {}, { InstructionError: [5, { Custom: 6059 }] }), "422:locked"],
        ["the program's slippage check (6018)", simulated(s, {}, { InstructionError: [5, { Custom: 6018 }] }), "422:price_moved"],
        ["any other program error", simulated(s, {}, { InstructionError: [8, { Custom: 6005 }] }), "422:simulation_failed"],
        ["a program failing without a number", simulated(s, {}, { InstructionError: [4, "ProgramFailedToComplete"] }), "422:simulation_failed"],
        ["the RPC cannot simulate", () => "throw", "503:unavailable"],
      ];
      const got: string[] = [];
      for (const [label, sim, expected] of bad) { s.chain.simulation = sim; const r = tag(await ask(s, wReq(s))); if (r !== expected) got.push(`${label}: got ${r}, expected ${expected}`); }
      s.chain.simulation = good();
      add(`ORX-7: WITHDRAW, the simulation's checks (${bad.length}), all on the wallet's side: NO POOL TOKEN LEAVES THE WALLET; each pool token ARRIVES by at least its floor (SOL as SOL); no SOL leaves beyond the fee and deposits; a new account costs no more than a deposit; a full withdrawal leaves no position; the program's own refusal is passed on as locked / price_moved / simulation_failed`,
        got.length === 0 && tag(await ask(s, wReq(s))) === "200", got.join("; ") || "all");
      // A reward that pays nothing is not a failure (it was collected so the close cannot be refused): no line for it.
      s.chain.simulation = answer({ reward: 0n });
      const noReward = await ask(s, wReq(s));
      add("ORX-7: a collected reward that pays NOTHING does not stop the plan and gets no line (only what arrives is shown)",
        noReward.status === 200 && (noReward.body as OrcaPlan).receive.length === 2 && (noReward.body as OrcaPlan).receive.every((r) => r.kind === "pool_token"), tag(noReward));

      /* Review finding 5 — what a FAILED simulation means. AMENDED 2026-12-15: "a failure with no program number"
         (BlockhashNotFound) used to answer 422 simulation_failed — "Orca turned this down" — though no program ever ran. */
      const failures: Array<[string, unknown, string]> = [
        ["not enough SOL for the fee (InsufficientFundsForFee)", "InsufficientFundsForFee", "422:not_enough_funds"],
        ["not enough SOL for a new account's deposit (InsufficientFundsForRent)", { InsufficientFundsForRent: { account_index: 4 } }, "422:not_enough_funds"],
        ["a fee payer with no SOL at all (AccountNotFound)", "AccountNotFound", "422:not_enough_funds"],
        ["a transfer that ran short (Custom 1) — on a WITHDRAWAL too", { InstructionError: [3, { Custom: 1 }] }, "422:not_enough_funds"],
        ["an instruction's own InsufficientFunds", { InstructionError: [3, "InsufficientFunds"] }, "422:not_enough_funds"],
        ["an expired blockhash (BlockhashNotFound)", "BlockhashNotFound", "503:unavailable"],
        ["an account in use (AccountInUse)", "AccountInUse", "503:unavailable"],
        ["an error of an unknown shape", { SomethingNew: 1 }, "503:unavailable"],
      ];
      const wrongFailures: string[] = [];
      for (const [label, err, expected] of failures) { s.chain.simulation = simulated(s, {}, err); const r = tag(await ask(s, wReq(s))); if (r !== expected) wrongFailures.push(`${label}: got ${r}, expected ${expected}`); }
      s.chain.simulation = good();
      add(`ORX-7: A FAILED SIMULATION IS SAID AS WHAT IT IS (${failures.length}) — the wallet cannot pay (fee, a new account's deposit, a transfer that ran short) → not_enough_funds, on a withdrawal as on an add; a failure that never reached a program (an expired blockhash, an unknown error) → 503 unavailable, to be tried again — never "Orca turned this down"; only an instruction's own error is a program's refusal`,
        wrongFailures.length === 0
          && J(orcaSimulationFailure({ InstructionError: [5, { Custom: 6018 }] })) === J({ kind: "program", code: 6018 }) && J(orcaSimulationFailure({ InstructionError: [5, "InvalidAccountData"] })) === J({ kind: "program", code: null })
          && orcaSimulationFailure("BlockhashNotFound").kind === "other" && orcaSimulationFailure(null).kind === "other" && orcaSimulationFailure({ InsufficientFundsForRent: { account_index: 1 } }).kind === "funds",
        wrongFailures.join("; ") || "all");
    }
    /* Review finding 7 — a close collects every reward that is STILL EMITTED, whatever the range said at read time. */
    {
      const out = { sqrtPrice: orcaTickIndexToSqrtPrice(-40000), tickCurrent: -40000 };
      const emitting = 1n << 64n;
      const built = async (x: Scene) => buildOrca(x.chain.connection, wReq(x));
      const slots = (b: Awaited<ReturnType<typeof built>>) => (b.ok ? `${b.planned.expectation.withdraw?.rewards.map((r) => r.index).join(",")}|${b.planned.optionalRewards.join(",")}` : b.error);
      // Out of range at read time, nothing owed, still emitted: collected (the price may come back before it lands).
      const one = scene({ ...out, rewards: [{ mint: key(82), emissions: emitting, owed: 0n }, { mint: key(83), emissions: 0n, owed: 0n }] });
      const b1 = await built(one);
      // Two the close cannot go without, one precaution: three do not fit — the precaution is left out, not the close.
      const b2 = await built(scene({ ...out, rewards: [{ mint: key(84), owed: 1n }, { mint: key(85), emissions: emitting, owed: 0n }, { mint: key(86), owed: 1n }] }));
      // One needed, two precautions: the LAST precaution is left out, the other kept (two fit).
      const b3 = await built(scene({ ...out, rewards: [{ mint: key(84), emissions: emitting, owed: 0n }, { mint: key(85), owed: 1n }, { mint: key(86), emissions: emitting, owed: 0n }] }));
      // Three precautions: two kept.
      const b4 = await built(scene({ ...out, rewards: [{ mint: key(84), emissions: emitting }, { mint: key(85), emissions: emitting }, { mint: key(86), emissions: emitting }] }));
      // Three the close cannot go without: still refused.
      const b5 = await built(scene({ ...out, rewards: [{ mint: key(84), owed: 1n }, { mint: key(85), owed: 1n }, { mint: key(86), owed: 1n }] }));
      // A precaution whose token the lane cannot build for (a transfer hook) is left out, never a refusal.
      const b6 = await built(scene({ ...out, rewards: [{ mint: key(87), emissions: emitting, owed: 0n, program: T22, mintData: mintData(6, [transferHookExtension(key(73))]) }] }));
      // A partial withdrawal still collects none.
      const b7 = await buildOrca(one.chain.connection, wReq(one, 5000));
      add("ORX-7: A CLOSE COLLECTS EVERY REWARD STILL BEING EMITTED, in range or not at read time (the price can return before it lands, and a close with a reward owed fails and loses its fee) — a slot that neither owes nor emits is still skipped; when three would not fit, the precautions are left out last-first and the close goes; three that are OWED are still refused; a precaution on a transfer-hook token is left out; a partial withdrawal collects none",
        slots(b1) === "0|0" && slots(b2) === "0,2|" && slots(b3) === "0,1|0" && slots(b4) === "0,1|0,1" && slots(b5) === "rewards_do_not_fit" && slots(b6) === "|" && slots(b7) === "|"
          && [b1, b2, b3, b4, b6].every((b) => b.ok && b.transaction != null && b.transaction.serialize().length <= ORCA_MAX_TRANSACTION_BYTES),
        [b1, b2, b3, b4, b5, b6, b7].map(slots).join(" ; "));
      // …and the server offers the plan when the precaution pays nothing (out of range: nothing is owed).
      const ata = orcaWalletTokenAccount(one.wallet, key(82), T) as string;
      const q = orcaWithdrawQuote({ liquidity: SCENE.liquidity, sqrtPrice: out.sqrtPrice, tickLower: SCENE.tickLower, tickUpper: SCENE.tickUpper }, 10_000);
      const solOut = (q?.estA ?? 0n) + SCENE.owedA;
      one.chain.simulation = simulated(one, { [ata]: { amount: 0n, mint: key(82) }, [usdcOf(one)]: { amount: SCENE.owedB }, [one.position]: { gone: true }, [one.wallet]: { lamports: Number(solOut) + 2_394_240 - FEE - 2_039_280 } });
      const res = await ask(one, wReq(one));
      const plan = res.status === 200 ? (res.body as OrcaPlan) : null;
      add("ORX-7: …and that plan is offered: the precaution's token account is opened, it pays nothing, the review shows the pool's two tokens only",
        plan != null && plan.closes && J(plan.expectation.withdraw?.rewards.map((r) => r.index)) === "[0]" && plan.receive.length === 2 && plan.receive[0].raw === solOut.toString() && plan.receive[1].raw === SCENE.owedB.toString(), plan ? J(plan.receive) : tag(res));
    }
    // 50%: never closes; the rest of the liquidity stays.
    {
      const s = scene({ rewards: [{ mint: key(81), emissions: 1n << 64n, owed: 5n }] });
      const half = 446_840_838n, outA = 365_373_689n + SCENE.feesA, outB = 30_024_533n + SCENE.feesB;
      const after = (liquidity: bigint) => { const d = Buffer.from(s.chain.accounts.get(s.position)!.data); d.writeBigUInt64LE(liquidity, 72); return d; };
      const sim = (left: bigint | "gone") => simulated(s, { [usdcOf(s)]: { amount: outB }, [s.position]: left === "gone" ? { gone: true } : { data: after(left) }, [s.wallet]: { lamports: Number(outA) - FEE } });
      s.chain.simulation = sim(SCENE.liquidity - half);
      const res = await ask(s, wReq(s, 5000));
      const plan = res.status === 200 ? (res.body as OrcaPlan) : null;
      s.chain.simulation = sim("gone");
      const closed = tag(await ask(s, wReq(s, 5000)));
      s.chain.simulation = sim(SCENE.liquidity - half - 1n);
      const more = tag(await ask(s, wReq(s, 5000)));
      add("ORX-7: WITHDRAW 50% — exactly half the liquidity, fees collected, NO close and no reward; a simulation that closes the position or takes more liquidity stops the plan",
        plan != null && !plan.closes && plan.bps === 5000 && plan.expectation.liquidity === half.toString() && plan.expectation.withdraw?.rewards.length === 0 && plan.receive.length === 2 && plan.receive[0].raw === outA.toString()
          && !VersionedTransaction.deserialize(Uint8Array.from(Buffer.from(plan.transactions[0], "base64"))).message.compiledInstructions.some((ix) => hex(ix.data).startsWith(ORCA_IX.closePosition) || hex(ix.data).startsWith(ORCA_IX.closePositionWithTokenExtensions) || hex(ix.data).startsWith(ORCA_IX.collectRewardV2))
          && closed === "503:unavailable" && more === "503:unavailable", plan ? `${plan.expectation.liquidity} ${closed} ${more}` : tag(res));
    }
    // A position with no liquidity left but fees to collect: Max collects and closes; the classic NFT closes the classic way.
    {
      const s = scene({ liquidity: 0n, owedA: 700n, owedB: 900n, positionMintProgram: T });
      s.chain.simulation = simulated(s, { [usdcOf(s)]: { amount: 900n }, [s.position]: { gone: true }, [s.wallet]: { lamports: 700 + 2_394_240 - FEE } });
      const res = await ask(s, wReq(s));
      const plan = res.status === 200 ? (res.body as OrcaPlan) : null;
      const codes = plan ? VersionedTransaction.deserialize(Uint8Array.from(Buffer.from(plan.transactions[0], "base64"))).message.compiledInstructions.map((ix) => hex(ix.data).slice(0, 16)) : [];
      add("ORX-7: a position with NO liquidity left but fees owed — Max collects them and closes (no decrease at all); a classic NFT gets close_position; 50% of nothing is refused",
        plan != null && plan.closes && J(plan.fees) === J({ a: "700", b: "900" }) && plan.receive[0].raw === "700" && !codes.includes(ORCA_IX.decreaseLiquidityV2) && codes.includes(ORCA_IX.collectFeesV2) && codes.includes(ORCA_IX.closePosition) && !codes.includes(ORCA_IX.closePositionWithTokenExtensions)
          && tag(await ask(s, wReq(s, 5000))) === "422:nothing_to_withdraw", plan ? codes.join(" ") : tag(res));
    }
    // ADD.
    {
      const s = scene();
      const after = (liquidity: bigint) => { const d = Buffer.from(s.chain.accounts.get(s.position)!.data); d.writeBigUInt64LE(liquidity, 72); return d; };
      /* AMENDED 2026-12-15 (review finding 2): what goes in is measured as what LEAVES THE WALLET (its USDC account,
         its SOL beyond the fee), not as what the pool's vaults gained — those move with other people's swaps. */
      const sim = (inA: bigint, inB: bigint, o: { usdc?: bigint; lamports?: number; liquidity?: bigint } = {}) => simulated(s, {
        [usdcOf(s)]: { amount: o.usdc ?? -inB }, [s.position]: { data: after(o.liquidity ?? SCENE.liquidity + 122_296_938n) }, [s.wallet]: { lamports: o.lamports ?? -Number(inA) - FEE },
      });
      const quoteRes = await ask(s, aReq(s, { mode: "quote" }));
      const q = quoteRes.status === 200 ? (quoteRes.body as OrcaAddQuote) : null;
      add("ORX-7: ADD, quote mode — the amounts only (typed 0.1 SOL kept exactly, USDC follows, caps +1%), nothing built, nothing simulated",
        q != null && !("transactions" in q) && q.position === s.position && q.sides === "both" && q.amountA === "100000000" && q.amountB === "8217487" && q.maxA === "101000000" && q.maxB === "8299662" && q.liquidity === "122296938"
          && q.tokenA.mint === ORCA_WSOL_MINT && q.tokenB.decimals === 6 && s.chain.lastSimulated === null, q ? J(q) : tag(quoteRes));
      s.chain.simulation = sim(100_000_000n, 8_217_487n);
      const res = await ask(s, aReq(s));
      const plan = res.status === 200 ? (res.body as OrcaPlan) : null;
      add("ORX-7: ADD, plan — the caps in the transaction are the quote's; the review's figures are what the simulation took; in range",
        plan != null && plan.action === "add" && J(plan.expectation.add) === J({ maxA: "101000000", maxB: "8299662" }) && plan.expectation.liquidity === "122296938" && plan.quote?.amountA === "100000000"
          && J(plan.spend.map((x) => [x.raw, x.priceUsd])) === J([["100000000", 55], ["8217487", 1]]) && plan.range === "in" && !plan.closes && plan.bps === null && plan.receive.length === 0 && verifyOrcaPlan(plan.transactions, plan.expectation).ok, plan ? J(plan.spend) : tag(res));
      const bad: Array<[string, FixtureSimulation, string]> = [
        ["more than the cap goes in (token A)", sim(101_000_001n, 8_217_487n), "503:unavailable"],
        ["more than the cap goes in (token B)", sim(100_000_000n, 8_299_663n), "503:unavailable"],
        /* AMENDED 2026-12-15: were "more USDC leaves the wallet than went into the pool" and "more SOL leaves the wallet
           than the SOL side, the fee and rent" (one unit over the vault's figure). What leaves the wallet IS the spend
           now, so one unit more is a spend one unit higher (checked below); the bound is the cap, on the wallet's side. */
        ["more USDC leaves the wallet than its cap", sim(100_000_000n, 8_217_487n, { usdc: -8_299_663n }), "503:unavailable"],
        ["more SOL leaves the wallet than its cap, beyond the fee", sim(100_000_000n, 8_217_487n, { lamports: -101_000_001 - FEE }), "503:unavailable"],
        ["nothing goes in", sim(0n, 0n), "503:unavailable"],
        /* AMENDED 2026-12-15: was "tokens come OUT of the pool". */
        ["SOL ARRIVES in the wallet", sim(-1n, 8_217_487n), "503:unavailable"],
        ["USDC ARRIVES in the wallet", sim(100_000_000n, 8_217_487n, { usdc: 1n }), "503:unavailable"],
        ["the position's liquidity grows by another amount", sim(100_000_000n, 8_217_487n, { liquidity: SCENE.liquidity + 1n }), "503:unavailable"],
        ["the wallet lacks the tokens (token program: insufficient funds)", simulated(s, {}, { InstructionError: [6, { Custom: 1 }] }), "422:not_enough_funds"],
        ["the program's cap check (6017)", simulated(s, {}, { InstructionError: [6, { Custom: 6017 }] }), "422:price_moved"],
        ["LOCKED (6059)", simulated(s, {}, { InstructionError: [6, { Custom: 6059 }] }), "422:locked"],
        ["not enough SOL for the fee (InsufficientFundsForFee)", simulated(s, {}, "InsufficientFundsForFee"), "422:not_enough_funds"],
        ["not enough SOL for a new account's deposit", simulated(s, {}, { InsufficientFundsForRent: { account_index: 3 } }), "422:not_enough_funds"],
        ["an expired blockhash (no program ran)", simulated(s, {}, "BlockhashNotFound"), "503:unavailable"],
      ];
      const got: string[] = [];
      for (const [label, simulation, expected] of bad) { s.chain.simulation = simulation; const r = tag(await ask(s, aReq(s))); if (r !== expected) got.push(`${label}: got ${r}, expected ${expected}`); }
      // One unit more leaving the wallet, inside the caps: the review says so (the spend is the wallet's own change).
      s.chain.simulation = sim(100_000_000n, 8_217_487n, { usdc: -8_217_488n, lamports: -100_000_001 - FEE });
      const more = await ask(s, aReq(s));
      const moreSpend = more.status === 200 ? J((more.body as OrcaPlan).spend.map((x) => x.raw)) : tag(more);
      // The pool's vaults moving under it (someone's swap) changes nothing: they are not watched.
      s.chain.simulation = sim(100_000_000n, 8_217_487n);
      const calm = await ask(s, aReq(s));
      const watched = s.chain.lastWatched;
      add(`ORX-7: ADD, the simulation's checks (${bad.length}), all on the wallet's side: what leaves the wallet is within the stated caps (SOL beyond the fee), something goes in, nothing arrives, the liquidity grows by exactly the plan's; not enough funds / price moved / locked are said as such, an expired blockhash is "unavailable"; the review's spend is what left the wallet; no vault is watched`,
        got.length === 0 && moreSpend === J(["100000001", "8217488"]) && calm.status === 200 && !watched.includes(s.vaultA) && !watched.includes(s.vaultB) && watched[0] === s.wallet && watched[1] === s.position, got.join("; ") || moreSpend);
      // Out of range: one-sided.
      const below = scene({ sqrtPrice: orcaTickIndexToSqrtPrice(-40000), tickCurrent: -40000 });
      const afterBelow = Buffer.from(below.chain.accounts.get(below.position)!.data); afterBelow.writeBigUInt64LE(SCENE.liquidity + 39_972_028n, 72);
      below.chain.simulation = simulated(below, { [below.position]: { data: afterBelow }, [below.wallet]: { lamports: -100_000_000 - FEE } });
      const oneSided = await ask(below, aReq(below));
      const op = oneSided.status === 200 ? (oneSided.body as OrcaPlan) : null;
      const maxQuote = await ask(below, aReq(below, { mode: "quote", input: { max: true } }));
      add("ORX-7: ADD OUT OF RANGE — one-sided: only SOL goes in (USDC's amount and cap are 0), the plan says the range is \"below\" so the review can say it earns nothing until the price returns; Max fills only that side",
        op != null && op.range === "below" && op.quote?.sides === "a_only" && op.quote.amountB === "0" && op.expectation.add?.maxB === "0" && op.spend.length === 1 && op.spend[0].mint === ORCA_WSOL_MINT
          && maxQuote.status === 200 && (maxQuote.body as OrcaAddQuote).sides === "a_only" && (maxQuote.body as OrcaAddQuote).amountA === "2871287128" && BigInt((maxQuote.body as OrcaAddQuote).maxA) <= 2_900_000_000n && BigInt((maxQuote.body as OrcaAddQuote).maxA) >= 2_899_999_990n && (maxQuote.body as OrcaAddQuote).amountB === "0", op ? J(op.quote) : tag(oneSided));
    }
    // A builder that answers for something else is not believed.
    {
      const s = scene();
      const other = scene({}, 100);
      const lying = createOrcaHandler({ env: () => "true", build: (r) => buildOrca(other.chain.connection, { ...r, walletPublicKey: other.wallet, position: other.position } as OrcaRequest), simulate: async () => { throw new Error("not reached"); } });
      const res = await lying({ method: "POST", body: wReq(s) });
      const capLie = createOrcaHandler({ env: () => "true", build: async (r) => { const b = await buildOrca(s.chain.connection, { ...r, limits: { a: "9000000000", b: "9000000000" }, input: { side: "a", raw: "200000000" } } as OrcaRequest); return b; }, simulate: async () => { throw new Error("not reached"); } });
      const res2 = await capLie({ method: "POST", body: aReq(s, { mode: "quote" }) });
      add("ORX-7: a builder that answers for another wallet or position, or with another amount than typed, is not believed (503) — the handler compares the answer with the question",
        tag(res) === "503:unavailable" && tag(res2) === "503:unavailable", `${tag(res)} ${tag(res2)}`);
      const noRpc = createOrcaHandler({ env: () => "true", build: null, simulate: null });
      add("ORX-7: no RPC configured → 503 unavailable (never a plan built from nothing)", tag(await noRpc({ method: "POST", body: wReq(s) })) === "503:unavailable", "503");
    }
    add("ORX-7: a transaction over 1,232 bytes is no plan — the compiler refuses it (web3.js would serialise it without complaint)",
      ORCA_MAX_TRANSACTION_BYTES === 1232 && compileOrcaTransaction(expectation({ rewards: [0, 1, 2].map((i) => ({ index: i, mint: key(90 + i), program: T, vault: key(94 + i), decimals: 6 })) }), BLOCKHASH) === null
        && compileOrcaTransaction(expectation({ rewards: [0, 1].map((i) => ({ index: i, mint: key(90 + i), program: T, vault: key(94 + i), decimals: 6 })) }), BLOCKHASH) !== null, "3 rewards over, 2 fit");
  }

  /* ORX-8 — wiring */
  {
    const server = read("server/swapExecution/executionServer.ts");
    const vite = readFileSync(join(process.cwd(), "vite.config.ts"), "utf8");
    add("ORX-8: the route is /api/orca-execute on the execution server — its own handler, in the not-found gate and the dispatch — and on the Vite dev proxy",
      ORCA_EXECUTE_ROUTE === "/api/orca-execute" && server.includes('import { createOrcaHandlerFromEnv } from "../orcaExecution/orcaFromEnv";') && server.includes('req.url?.startsWith("/api/orca-execute") === true')
        && server.includes("&& !isOrca &&") && server.includes("isOrca ? await orcaHandler({ method: \"POST\", body })") && vite.includes('"/api/orca-execute": { target: process.env.SWAP_EXECUTE_DEV_TARGET ?? "http://localhost:8788", changeOrigin: true }'), "wired");
    const serverFiles = ["server/orcaExecution/orcaClient.ts", "server/orcaExecution/orcaHandler.ts", "server/orcaExecution/orcaFromEnv.ts", "suggestions/orcaExecution/orcaInstructions.ts", "suggestions/orcaExecution/orcaVerification.ts", "suggestions/orcaExecution/orcaAmounts.ts", "suggestions/orcaExecution/orcaContracts.ts", "wallet/orcaAccounts.ts", "wallet/orcaMath.ts"];
    const importsWasm = serverFiles.filter((f) => /from\s+["']@orca-so\//.test(read(f)));
    add("ORX-8: NO WASM ON THE SERVER — nothing the Orca server is built from imports @orca-so/whirlpools-core (the single-file bundle cannot carry its .wasm); the math is plain bigint",
      importsWasm.length === 0, importsWasm.join(",") || `${serverFiles.length} files clean`);
    const fromEnv = read("server/orcaExecution/orcaFromEnv.ts");
    add("ORX-8: the RPC comes from the server's own environment (https only); the handler never signs or submits",
      fromEnv.includes('env("SOLANA_RPC_URL")') && fromEnv.includes("/^https:\\/\\//") && !/sendTransaction|sendRawTransaction|\.sign\(|Keypair/.test(read("server/orcaExecution/orcaHandler.ts") + read("server/orcaExecution/orcaClient.ts") + fromEnv), "env only");
  }

  return checks;
}
