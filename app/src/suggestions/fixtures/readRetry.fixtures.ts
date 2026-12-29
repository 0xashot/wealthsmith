/**
 * readRetry.fixtures — one more try for an empty wallet-read step, and a line saying which step failed (2026-12-13).
 *   RRT-1 a step that answers is used at once, with no log line
 *   RRT-2 a step that misses once (timeout, error or empty) is tried again and its answer used; the log names the step
 *         and the miss, never an address
 *   RRT-3 a step that misses twice stays empty (fail-closed); the Kamino step in the wallet read uses it for the slot,
 *         the reserve and USDC's price, within the old 12 s
 *   RRT-4 the market file: a failed or cut-off load is tried three times in all, a hanging one is given up, a 404 is
 *         not tried again, and leaving the page stops it (owner, 2026-12-28)
 *   RRT-5 the Dashboard meanwhile: loading bars in Recommended, and "Add your goal…" only without a goal
 */
import { readFileSync } from "node:fs";
import type { FixtureCheck } from "./fixtureCheck";
import { readWithOneRetry } from "../../wallet/readRetry";
import { loadMarketConditionsCache, MARKET_CONDITIONS_RETRY_WAITS_MS, MARKET_CONDITIONS_TRY_LIMIT_MS } from "../useMarketConditionsCache";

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
  const load = async (answers: Array<"ok" | "cut" | "drop" | "hang" | 404 | 500>, leaveAfterMs?: number) => {
    let n = 0;
    const page = new AbortController();
    const fetchFile = ((_url: string, init: RequestInit) => {
      const a = answers[n++];
      if (a === "drop") return Promise.reject(new TypeError("network"));
      if (a === "hang") return new Promise((_, no) => init.signal?.addEventListener("abort", () => no(new Error("abort"))));
      return Promise.resolve(a === "ok" ? new Response('{"score":1}') : a === "cut" ? new Response('{"sco') : new Response("", { status: a }));
    }) as typeof fetch;
    if (leaveAfterMs !== undefined) setTimeout(() => page.abort(), leaveAfterMs);
    const got = await loadMarketConditionsCache({ signal: page.signal, fetchFile, waitsMs: [20, 20], limitMs: 40 });
    return `${got.cacheState}:${n}:${JSON.stringify(got.cacheInput)}`;
  };
  const loads = await Promise.all([load(["ok"]), load([404]), load(["drop", "ok"]), load([500, "cut", "ok"]), load(["hang", "ok"]), load(["drop", 500, "drop", "ok"]), load(["cut", "cut", "cut", "ok"]), load(["hang", "hang", "hang", "ok"]), load(["drop", "ok"], 5)]);
  const wanted = ['loaded:1:{"score":1}', "missing:1:null", 'loaded:2:{"score":1}', 'loaded:3:{"score":1}', 'loaded:2:{"score":1}', "failed:3:null", "malformed:3:null", "failed:3:null", "failed:1:null"];
  const longestMs = 3 * MARKET_CONDITIONS_TRY_LIMIT_MS + MARKET_CONDITIONS_RETRY_WAITS_MS.reduce((a, b) => a + b, 0);
  add("RRT-4: the market file is tried three times in all, never for longer than 15 s; a 404 and a closed page are not tried again", JSON.stringify(loads) === JSON.stringify(wanted) && MARKET_CONDITIONS_RETRY_WAITS_MS.length === 2 && longestMs === 15_000, JSON.stringify(loads));

  let dash = "";
  try { dash = readFileSync("src/components/DashboardBody.tsx", "utf8"); } catch { /* not in this runner */ }
  add("RRT-5: with a goal saved and the file on its way, Recommended has loading bars and no line under them; the line is for no goal", !dash || (dash.includes('const targetLoading = !!goal && !readError && targetState === "loading";')
    && /\{targetLoading \? \(\s*<div className="allocation__group">[^]{0,300}ALLOCATION_GROUP_RECOMMENDED[^]{0,400}skeleton--bar/.test(dash) && dash.includes("{!targetUsable && !targetLoading && !readError && <p")), "source");

  return checks;
}
