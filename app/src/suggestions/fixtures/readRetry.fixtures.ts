/**
 * readRetry.fixtures — one more try for an empty wallet-read step, and a line saying which step failed (2026-12-13).
 *   RRT-1 a step that answers is used at once, with no log line
 *   RRT-2 a step that misses once (timeout, error or empty) is tried again and its answer used; the log names the step
 *         and the miss, never an address
 *   RRT-3 a step that misses twice stays empty (fail-closed); the Kamino step in the wallet read uses it for the slot,
 *         the reserve and USDC's price, within the old 12 s
 */
import { readFileSync } from "node:fs";
import type { FixtureCheck } from "./fixtureCheck";
import { readWithOneRetry } from "../../wallet/readRetry";

export async function runReadRetryFixtureChecks(): Promise<FixtureCheck[]> {
  const checks: FixtureCheck[] = [];
  const add = (name: string, pass: boolean, detail: string) => checks.push({ name, pass, detail });
  const opts = (lines: string[]) => ({ firstMs: 50, pauseMs: 5, secondMs: 50, log: (l: string) => lines.push(l) });

  const l1: string[] = [];
  const ok = await readWithOneRetry("Kamino reserve", async () => 42, opts(l1));
  add("RRT-1: an answer is used at once, with no log line", ok === 42 && l1.length === 0, JSON.stringify(l1));

  const cases: Array<[string, () => () => Promise<number | null>, string]> = [
    ["timeout", () => { let n = 0; return () => (n++ === 0 ? new Promise<number>(() => {}) : Promise.resolve(7)); }, "timeout"],
    ["error", () => { let n = 0; return async () => { if (n++ === 0) { const e = new Error("x"); e.name = "SolanaError"; throw e; } return 7; }; }, "error:SolanaError"],
    ["empty", () => { let n = 0; return async () => (n++ === 0 ? null : 7); }, "empty"],
  ];
  const results: string[] = [];
  let allOk = true;
  for (const [label, make, miss] of cases) {
    const lines: string[] = [];
    const v = await readWithOneRetry("Kamino reserve", make(), opts(lines));
    results.push(`${label}:${v}:${lines.join(" / ")}`);
    allOk = allOk && v === 7 && lines[0] === `[wallet read] Kamino reserve: ${miss} — trying once more` && lines[1] === "[wallet read] Kamino reserve: ok on the second try";
  }
  add("RRT-2: a miss (timeout, error, empty) is tried once more and its answer used; the log names the step and the miss only", allOk, results.join(" | "));

  const l3: string[] = [];
  const twice = await readWithOneRetry("USDC price", async () => null, { ...opts(l3), firstMiss: "empty" });
  const hook = readFileSync(`${process.cwd()}/src/wallet/useWalletPortfolio.ts`, "utf8");
  add("RRT-3: missing twice stays empty (fail-closed); the wallet read retries the Kamino slot, reserve and USDC price within 12 s",
    twice === null && l3.length === 2 && l3[1] === "[wallet read] USDC price: empty again — left unverified for this read"
      && hook.includes('readWithOneRetry("Kamino slot"') && hook.includes('readWithOneRetry("Kamino reserve", () => fetchKlendDirectReserveSnapshot(connection.rpcEndpoint, currentSlot), { firstMs: 6_000, pauseMs: 1_000, secondMs: 5_000')
      && hook.includes('readWithOneRetry("USDC price"'), l3.join(" / "));
  return checks;
}
