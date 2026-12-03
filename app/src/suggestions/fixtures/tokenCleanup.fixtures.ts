/**
 * tokenCleanup.fixtures — burning tokens we do not count, and closing emptied accounts (Long Tail hackathon, Ashot
 * 2026-12-02). Offline: the chain is a fake. What is pinned: the server refuses before building anything it should
 * not; what it builds passes the shared rule set; the app refuses a plan that was tampered with in any way that
 * matters — a different destination for the rent, an extra account, a different amount, a token not asked for.
 */
import { Keypair, PublicKey, TransactionInstruction, TransactionMessage, VersionedTransaction } from "@solana/web3.js";
import { buildTokenCleanupTransaction, isProtectedFromBurn, type TokenCleanupBuildRpc, type TokenCleanupChainAccount } from "../tokenCleanup/tokenCleanupBuilder";
import { createTokenCleanupHandler, judgeTokenCleanupSimulation, type TokenCleanupSimulationRpc } from "../../server/tokenCleanup/tokenCleanupHandler";
import { resolveTokenCleanupPlan, sameCleanupTerms, type TokenCleanupClientResult } from "../tokenCleanup/tokenCleanupClient";
import type { TokenCleanupPlan } from "../tokenCleanup/tokenCleanupContracts";
import { reduceTokenCleanupFlow, TOKEN_CLEANUP_FLOW_INITIAL } from "../tokenCleanup/tokenCleanupFlow";
import { verifyTokenCleanupTransaction } from "../tokenCleanup/tokenCleanupVerification";
import { TOKEN_2022_PROGRAM_ID, TOKEN_PROGRAM_ID } from "../../wallet/walletPosition";
import type { FixtureCheck } from "./fixtureCheck";
import { BURN_LEFT_OUT_SUGGESTION_ID, SELL_LEFT_OUT_SUGGESTION_ID, buildLeftOutCleanupRail, burnCardId, isCleanupCandidate, withLeftOutCleanup } from "../../tokenCleanup/leftOutCleanupRail";
import { buildTrimWalkthroughRail } from "../../pages/endToEndTestingFixtures";
import { DEMO_LEFT_OUT_DISPOSITIONS, dispositionFromQuote, leftOutSaleLeg } from "../../tokenCleanup/leftOutDispositions";
import { DEMO_TOKEN_CHECK_LEFT_OUT } from "../tokenCheck/demoTokenCheckPositions";
import { demoAssessment } from "../swapQuote/demoSwapQuote";
import type { WalletPosition } from "../../wallet/walletPosition";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const WALLET = Keypair.generate().publicKey.toBase58();
const ATTACKER = Keypair.generate().publicKey.toBase58();
const CAT = "BqscMS3Kvdhp8oUSwSRBWwqstfCruyMoYVWowqB3pump";
const AURA = "35Kv7XK83172amaa75erRbxuihA1eiAhGjiery2Wpump";
const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const NOW = Date.parse("2026-12-02T12:00:00Z");
const RENT = 2_039_280n;
const acct = (programId: string, amountRaw: string, over: Partial<TokenCleanupChainAccount> = {}): TokenCleanupChainAccount => ({
  address: Keypair.generate().publicKey.toBase58(), programId, amountRaw, decimals: 6, lamports: RENT, frozen: false, ...over,
});

function fakeRpc(holdings: Record<string, TokenCleanupChainAccount[]>, opts: { walletLamports?: bigint; simulate?: (addresses: string[]) => Array<bigint | null> } = {}): TokenCleanupBuildRpc & TokenCleanupSimulationRpc {
  const walletLamports = opts.walletLamports ?? 50_000_000n;
  return {
    async getLatestBlockhash() { return { blockhash: Keypair.generate().publicKey.toBase58(), lastValidBlockHeight: 1000 }; },
    async getTokenAccounts(_w, mint) { return holdings[mint] ?? []; },
    async getLamports() { return walletLamports; },
    async simulate({ addresses }) {
      if (opts.simulate) return { err: null, lamports: opts.simulate(addresses) };
      // Every account closed and its rent to the wallet, with no fee taken: tests that need the fee pass `simulate`.
      const reclaim = Object.values(holdings).flat().filter((a) => addresses.includes(a.address)).reduce((s, a) => s + a.lamports, 0n);
      return { err: null, lamports: [walletLamports + reclaim, ...addresses.slice(1).map(() => null)] };
    },
  };
}

const on = (k: string) => (k === "BURN_EXECUTION_ENABLED" ? "true" : undefined);

export async function runTokenCleanupFixtureChecks(): Promise<FixtureCheck[]> {
  const checks: FixtureCheck[] = [];
  const add = (name: string, pass: boolean, detail: string) => checks.push({ name, pass, detail });

  // BRN-1 — off by default: nothing is read, nothing is built.
  {
    let reads = 0;
    const rpc = fakeRpc({});
    const counting = { ...rpc, getTokenAccounts: async (w: string, m: string) => { reads++; return rpc.getTokenAccounts(w, m); } };
    const res = await createTokenCleanupHandler({ env: () => undefined, rpc: counting })({ method: "POST", body: { actionId: "a", kind: "burn", walletPublicKey: WALLET, mints: [CAT] } });
    const off = await createTokenCleanupHandler({ env: (k) => (k === "BURN_EXECUTION_ENABLED" ? "TRUE" : undefined), rpc: counting })({ method: "POST", body: {} });
    add("BRN-1: burn is OFF unless BURN_EXECUTION_ENABLED is the literal \"true\" — 503, and the chain is not read", res.status === 503 && off.status === 503 && reads === 0, `status ${res.status}/${off.status}, reads ${reads}`);
  }

  // BRN-2 — the caller cannot name an account, an amount or a destination, nor a protected token.
  {
    const h = createTokenCleanupHandler({ env: on, rpc: fakeRpc({ [CAT]: [acct(TOKEN_2022_PROGRAM_ID, "2400000000000")] }) });
    const asked = await Promise.all([
      h({ method: "POST", body: { actionId: "a", kind: "burn", walletPublicKey: WALLET, mints: [CAT], destination: ATTACKER } }),
      h({ method: "POST", body: { actionId: "a", kind: "burn", walletPublicKey: WALLET, mints: [CAT], amountRaw: "1" } }),
      h({ method: "POST", body: { actionId: "a", kind: "burn", walletPublicKey: WALLET, mints: [CAT], accounts: [ATTACKER] } }),
      h({ method: "POST", body: { actionId: "a", kind: "transfer", walletPublicKey: WALLET, mints: [CAT] } }),
      h({ method: "POST", body: { actionId: "a", kind: "burn", walletPublicKey: WALLET, mints: Array.from({ length: 9 }, () => Keypair.generate().publicKey.toBase58()) } }),
    ]);
    const usdc = await h({ method: "POST", body: { actionId: "a", kind: "burn", walletPublicKey: WALLET, mints: [USDC] } });
    add("BRN-2: a destination, amount or account in the request, an unknown kind or more than 8 tokens is refused; USDC (our list) is never burned",
      asked.every((r) => r.status === 400) && usdc.status === 422 && (usdc.body as { error: string }).error === "protected_token" && isProtectedFromBurn("So11111111111111111111111111111111111111112") && !isProtectedFromBurn(CAT),
      asked.map((r) => r.status).join(",") + ` · USDC ${usdc.status}`);
  }

  // BRN-3 — refusals read from the chain.
  {
    const build = (mint: string, accounts: TokenCleanupChainAccount[], kind: "burn" | "close" = "burn") =>
      buildTokenCleanupTransaction({ kind, walletPublicKey: WALLET, mints: [mint] }, { rpc: fakeRpc({ [mint]: accounts }), now: () => NOW });
    const frozen = await build(CAT, [acct(TOKEN_PROGRAM_ID, "5", { frozen: true })]);
    const nft = await build(CAT, [acct(TOKEN_PROGRAM_ID, "1", { decimals: 0 })]);
    const notEmpty = await build(CAT, [acct(TOKEN_PROGRAM_ID, "5")], "close");
    const none = await build(CAT, []);
    const reasons = [frozen, nft, notEmpty, none].map((r) => (r.kind === "refused" ? r.reason : r.kind));
    add("BRN-3: a frozen account, an NFT (0 decimals), a close of an account still holding tokens, and a token the wallet does not hold are refused",
      reasons.join(",") === "frozen,not_fungible,not_empty,not_found", reasons.join(","));
  }

  // BRN-4 — what is built: BurnChecked of the whole balance + CloseAccount to the wallet, per account; classic and Token-2022.
  const holdings = { [CAT]: [acct(TOKEN_2022_PROGRAM_ID, "2400000000000")], [AURA]: [acct(TOKEN_PROGRAM_ID, "48000000000", { lamports: 1_461_600n })] };
  const built = await buildTokenCleanupTransaction({ kind: "burn", walletPublicKey: WALLET, mints: [CAT, AURA] }, { rpc: fakeRpc(holdings), now: () => NOW });
  add("BRN-4: a burn plan burns each account's whole balance and closes it to the wallet, for both token programs, and passes the shared rule set",
    built.kind === "built" && built.accounts.length === 2 && built.accounts[0].amountRaw === "2400000000000" && built.accounts[0].programId === TOKEN_2022_PROGRAM_ID
      && built.reclaimLamports === RENT + 1_461_600n && verifyTokenCleanupTransaction(built.unsignedTransaction, built.expectation).ok,
    built.kind);

  // BRN-5 — the shared rule set refuses a transaction that sends the rent elsewhere, burns less, or does anything else.
  if (built.kind === "built") {
    const wallet = new PublicKey(WALLET);
    const a = built.accounts[0];
    const compile = (ixs: TransactionInstruction[]) => Buffer.from(new VersionedTransaction(new TransactionMessage({ payerKey: wallet, recentBlockhash: Keypair.generate().publicKey.toBase58(), instructions: ixs }).compileToV0Message()).serialize()).toString("base64");
    const decoded = VersionedTransaction.deserialize(Buffer.from(built.unsignedTransaction, "base64"));
    const keys = decoded.message.staticAccountKeys;
    const original = decoded.message.compiledInstructions.map((ix) => new TransactionInstruction({
      programId: keys[ix.programIdIndex],
      keys: ix.accountKeyIndexes.map((k) => ({ pubkey: keys[k], isSigner: decoded.message.isAccountSigner(k), isWritable: decoded.message.isAccountWritable(k) })),
      data: Buffer.from(ix.data),
    }));
    const withRentTo = (to: string) => original.map((ix, i) => (i === 3 ? new TransactionInstruction({ ...ix, keys: [ix.keys[0], { pubkey: new PublicKey(to), isSigner: false, isWritable: true }, ix.keys[2]] }) : ix));
    const lessBurned = original.map((ix, i) => (i === 2 ? new TransactionInstruction({ ...ix, data: Buffer.from([15, 1, 0, 0, 0, 0, 0, 0, 0, a.decimals]) }) : ix));
    const extra = [...original, new TransactionInstruction({ programId: new PublicKey(TOKEN_PROGRAM_ID), keys: [], data: Buffer.from([3]) })];
    const results = [withRentTo(ATTACKER), lessBurned, extra].map((ixs) => verifyTokenCleanupTransaction(compile(ixs), built.expectation));
    add("BRN-5: the rule set refuses rent sent to another address, a smaller burn, and any extra instruction",
      results.every((r) => !r.ok) && verifyTokenCleanupTransaction(compile(original), built.expectation).ok,
      results.map((r) => (r.ok ? "ok" : r.reason)).join(","));
  }

  // BRN-6 — the handler offers a plan only when the simulation shows the stated effect, to the lamport.
  {
    const short = await createTokenCleanupHandler({ env: on, rpc: fakeRpc(holdings, { simulate: (addrs) => [50_000_000n + RENT - 5_000n, ...addrs.slice(1).map(() => null)] }), now: () => NOW })({ method: "POST", body: { actionId: "a", kind: "burn", walletPublicKey: WALLET, mints: [CAT, AURA] } });
    const judged = [
      judgeTokenCleanupSimulation({ walletBefore: 10n, walletAfter: 10n + 100n - 5n, accountsAfter: [null, 0n], reclaimLamports: 100n, networkFeeLamports: 5n }),
      judgeTokenCleanupSimulation({ walletBefore: 10n, walletAfter: 10n + 90n, accountsAfter: [null], reclaimLamports: 100n, networkFeeLamports: 5n }),
      judgeTokenCleanupSimulation({ walletBefore: 10n, walletAfter: 105n, accountsAfter: [RENT], reclaimLamports: 100n, networkFeeLamports: 5n }),
    ];
    add("BRN-6: a simulation that returns less than the stated rent, or leaves an account open, is never offered",
      short.status === 503 && judged[0] === null && judged[1] === "wallet_delta_mismatch" && judged[2] === "account_not_closed",
      `short ${short.status} · judged ${judged.join(",")}`);
  }

  // BRN-7 — the app's own check of a plan.
  {
    const honest = fakeRpc(holdings);
    // A real plan through the handler, with a simulation that returns the rent less whatever fee the transaction states.
    let plan: TokenCleanupPlan | null = null;
    const res = await createTokenCleanupHandler({
      env: on, now: () => NOW,
      rpc: { ...honest, async getLamports() { return 50_000_000n; }, async simulate({ transaction, addresses }) {
        const { tokenCleanupNetworkFeeLamports, decodeTokenCleanupTransaction } = await import("../tokenCleanup/tokenCleanupVerification");
        const d = decodeTokenCleanupTransaction(Buffer.from(transaction.serialize()).toString("base64"));
        const fee = d.ok ? tokenCleanupNetworkFeeLamports(d.instructions) ?? 0n : 0n;
        return { err: null, lamports: [50_000_000n + RENT + 1_461_600n - fee, ...addresses.slice(1).map(() => null)] };
      } },
    })({ method: "POST", body: { actionId: "a", kind: "burn", walletPublicKey: WALLET, mints: [CAT, AURA] } });
    if (res.status === 200) plan = res.body;
    const ctx = { kind: "burn" as const, mints: [CAT, AURA], walletPublicKey: WALLET, nowMs: NOW };
    const ok = (p: TokenCleanupPlan): TokenCleanupClientResult => ({ ok: true, plan: p });
    if (plan) {
      const p = plan;
      const accepted = resolveTokenCleanupPlan(ok(p), ctx).ok;
      const tampered = [
        { ...p, terms: { ...p.terms, reclaimLamports: (BigInt(p.terms.reclaimLamports) + 1n).toString() } },
        { ...p, terms: { ...p.terms, accounts: p.terms.accounts.slice(0, 1) } },
        { ...p, terms: { ...p.terms, kind: "close" as const } },
        { ...p, expiresAt: new Date(NOW - 1).toISOString() },
        { ...p, verification: { ...p.verification, simulatedWalletDeltaLamports: "1" } },
      ].map((t) => resolveTokenCleanupPlan(ok(t), ctx));
      const otherWallet = resolveTokenCleanupPlan(ok(p), { ...ctx, walletPublicKey: ATTACKER });
      const fewerAsked = resolveTokenCleanupPlan(ok(p), { ...ctx, mints: [CAT] });
      add("BRN-7: the app accepts the honest plan and refuses changed figures, a missing token, another kind, an expired plan, a changed simulation, another wallet, or a token not asked for",
        accepted && tampered.every((r) => !r.ok) && !otherWallet.ok && !fewerAsked.ok && sameCleanupTerms(p.terms, p.terms),
        `accepted ${accepted} · tampered ${tampered.map((r) => (r.ok ? "ok" : r.failure)).join(",")}`);
    } else {
      add("BRN-7: the app accepts the honest plan and refuses tampered ones", false, `handler ${res.status} ${JSON.stringify(res.body)}`);
    }
  }

  // BRN-8 — the confirm step's machine: a plan is approved once; a transaction that may still land is never retried.
  {
    let s = reduceTokenCleanupFlow(TOKEN_CLEANUP_FLOW_INITIAL, { type: "prepare" });
    s = reduceTokenCleanupFlow(s, { type: "plan", resolution: { ok: false, failure: "disabled" } });
    const disabledNoRetry = s.phase === "failed" && reduceTokenCleanupFlow(s, { type: "prepare" }).phase === "failed";
    const timedOut = { phase: "failed" as const, plan: null, failure: "confirm_timeout" as const, signature: "sig" };
    add("BRN-8: a switched-off burn is not retried; a transaction that may still land is never offered again",
      disabledNoRetry && reduceTokenCleanupFlow(timedOut, { type: "prepare" }).phase === "failed", s.phase);
  }

  // BRN-9 — the cards: Sell for the sellable, Burn for the rest; never an NFT, an empty token or one on our list.
  {
    const rail = buildLeftOutCleanupRail({ leftOut: DEMO_TOKEN_CHECK_LEFT_OUT, dispositions: DEMO_LEFT_OUT_DISPOSITIONS, solPriceUsd: 150, generatedAt: "2026-12-02T12:00:00.000Z" });
    const sell = rail.cards.find((c) => c.id === SELL_LEFT_OUT_SUGGESTION_ID);
    const burn = rail.cards.find((c) => c.type === "burn_left_out");
    const swap = rail.swapActionById[SELL_LEFT_OUT_SUGGESTION_ID];
    const leg = swap?.status === "ready" ? swap.legs : [];
    const burnTokens = burn ? rail.burnReviewById[burn.id]?.tokens.map((t) => t.symbol).join(",") : "";
    const base = DEMO_TOKEN_CHECK_LEFT_OUT[0];
    const never: WalletPosition[] = [
      { ...base, id: "nft", decimals: 0, amount: "1" } as WalletPosition,
      { ...base, id: "empty", amount: "0" } as WalletPosition,
      { ...base, id: "usdc", mint: USDC } as WalletPosition,
      { ...base, id: "wsol", mint: "So11111111111111111111111111111111111111112" } as WalletPosition,
    ];
    add("BRN-9: Demo Mode shows a Trim card for Chubby (in Trim's own wording) (its whole balance to USDC, Trim steps) and a Burn card for $CAT, $AURA and the unknown token; NFTs, empty tokens, USDC and wrapped SOL are never candidates",
      sell != null && burn != null && leg.length === 1 && leg[0].inputAsset.symbol === "Chubby" && leg[0].inputAmountRaw === "310000000000" &&
        leg[0].outputAsset.symbol === "USDC" && leg[0].suggestionCategory === "trim" && sell.title === "Reduce Chubby Exposure" && sell.impact_text === "Swap $0.62 of Chubby to USDC" &&
        burnTokens === "CAT,AURA,WSde\u20261111" && never.every((p) => !isCleanupCandidate(p)) && rail.cards.every((c) => !c.is_top_pick),
      `sell ${sell?.impact_text ?? "none"} · burn ${burnTokens}`);
  }

  // BRN-10 — the decision: a quote that passes → Sell; no route → Burn; a refused route → Burn ("worth less"); no answer → nothing.
  {
    const chubby = DEMO_TOKEN_CHECK_LEFT_OUT.find((p) => p.mint === "8GgEJE1ujS52C6TeStRSauqLYa5HFxFUUx2s7Lzkpump") as WalletPosition;
    const priced = { ...chubby, valueUsd: 0.62 } as WalletPosition;
    const leg = leftOutSaleLeg(priced, new Date(NOW).toISOString());
    const good = leg ? demoAssessment(leg, NOW) : null;
    if (leg && good) {
      const sell = dispositionFromQuote(priced, leg, { ok: true, assessment: good }, NOW);
      const noRoute = dispositionFromQuote(priced, leg, { ok: true, assessment: { ...good, status: "no_valid_route", selectedProviderId: null, candidates: [], expectedOutputTokens: null } }, NOW);
      const refused = dispositionFromQuote(priced, leg, { ok: true, assessment: { ...good, status: "no_valid_route", selectedProviderId: null, candidates: good.candidates.map((c) => ({ ...c, eligible: false })) } }, NOW);
      const down = dispositionFromQuote(priced, leg, { ok: false, error: "unavailable" }, NOW);
      // A $15 sale the limits refuse (it would cost ~1.8%): real value — no suggestion, never a Burn.
      const valuable = dispositionFromQuote(priced, leg, { ok: true, assessment: { ...good, status: "no_valid_route", selectedProviderId: null, candidates: good.candidates.map((c) => ({ ...c, eligible: false, expectedOutputUsd: 14.73 })) } }, NOW);
      add("BRN-10: a quote that passes the Trim checks means Sell; no route means Burn; a refused sale under $1 means Burn (worth less); a refused sale worth $1+ or no answer means no suggestion — never burn value, never burn on a guess",
        sell?.kind === "sell" && noRoute?.kind === "burn" && noRoute.reason === "no_route" && refused?.kind === "burn" && refused.reason === "worth_less" && down === undefined && valuable === undefined,
        [sell, noRoute, refused, down].map((d) => (d == null ? "none" : d.kind === "sell" ? "sell" : `burn:${d.reason}`)).join(","));
    } else {
      add("BRN-10: the sell-or-burn decision", false, "no demo leg");
    }
  }

  // BRN-11 — the Burn card's id names its tokens: a new set is a new card (the rail hides one it just acted on).
  {
    const [cat, aura] = DEMO_TOKEN_CHECK_LEFT_OUT;
    add("BRN-11: the Burn card's id changes when its tokens or amounts change, and only then",
      burnCardId([cat, aura]) === burnCardId([cat, aura]) && burnCardId([cat]) !== burnCardId([cat, aura]) &&
        burnCardId([{ ...cat, amount: "1" } as WalletPosition]) !== burnCardId([cat]) && burnCardId([cat]).startsWith(`${BURN_LEFT_OUT_SUGGESTION_ID}:`),
      burnCardId([cat]));
  }

  // BRN-12 — a wallet that already has a Trim: the uncounted token joins it (rows + swaps), no second Trim card.
  {
    const base = buildTrimWalkthroughRail("three");
    const trim = base.cards.find((c) => c.type === "trim_long_tail");
    const chubby = DEMO_TOKEN_CHECK_LEFT_OUT.find((p) => p.mint === "8GgEJE1ujS52C6TeStRSauqLYa5HFxFUUx2s7Lzkpump") as WalletPosition;
    const extra = buildLeftOutCleanupRail({ leftOut: [chubby], dispositions: DEMO_LEFT_OUT_DISPOSITIONS, solPriceUsd: 150, generatedAt: "2026-12-02T12:00:00.000Z" });
    const merged = withLeftOutCleanup(base, extra);
    const before = trim ? base.swapActionById?.[trim.id] : undefined;
    const after = trim ? merged.swapActionById?.[trim.id] : undefined;
    const legs = after?.status === "ready" ? after.legs : [];
    const beforeLegs = before?.status === "ready" ? before.legs : [];
    const rows = trim ? merged.reviewDetailsById[trim.id]?.involvedAssets.map((a) => a.symbol) ?? [] : [];
    add("BRN-12: when the wallet already has a Trim, an uncounted token worth selling joins it — one more row and one more swap of the same Trim, no second Trim card",
      trim != null && legs.length === beforeLegs.length + 1 && legs.every((l) => l.actionId === trim.id && l.totalLegs === legs.length) &&
        legs[legs.length - 1].inputAsset.symbol === "Chubby" && rows[rows.length - 1] === "Chubby" &&
        !merged.cards.some((c) => c.id === SELL_LEFT_OUT_SUGGESTION_ID) && merged.cards.length === base.cards.length &&
        new Set(legs.map((l) => l.generatedAt)).size === 1,
      `legs ${beforeLegs.length} → ${legs.length}; rows ${rows.join(",")}`);
  }

  // PRODUCTION INCIDENT 2026-12-03: the host app (Vahan's frontend) sets no global Buffer, so `Buffer.from(...)` threw
  // inside the transaction decoder, the catch read it as "undecodable", and every live Burn ended on "We Couldn't
  // Verify This Burn" before the wallet was asked. Code that can run in the browser imports Buffer itself.
  {
    const root = join(process.cwd(), "src");
    const files: string[] = [];
    const walk = (d: string): void => {
      for (const e of readdirSync(d, { withFileTypes: true })) {
        const p = join(d, e.name);
        if (e.isDirectory()) { if (e.name !== "server" && e.name !== "fixtures") walk(p); }
        else if (/\.tsx?$/.test(e.name) && !e.name.endsWith(".d.ts") && e.name !== "main.tsx") files.push(p);
      }
    };
    walk(root);
    const offenders = files.filter((f) => {
      const s = readFileSync(f, "utf8");
      return /\bBuffer\.(from|alloc|concat|isBuffer|byteLength)\b/.test(s) && !/^import \{ Buffer \} from "buffer";/m.test(s);
    }).map((f) => f.slice(root.length + 1));
    add("BRN-13: every browser-side file that calls Buffer imports it from \"buffer\" — production's host app has no global Buffer, and a bare Buffer.from made every live Burn fail its own check",
      offenders.length === 0, offenders.join(", ") || "none");
  }

  return checks;
}
