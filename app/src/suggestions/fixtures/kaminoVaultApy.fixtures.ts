/**
 * kaminoVaultApy.fixtures — the APY on a Kamino vault row of the Portfolio (Ashot's decision,
 * 2026-12-01): the figure Kamino PUBLISHES, shown only when the SDK's figure agrees with it.
 *
 * Figures are the mainnet readings of 2026-11-30 / 12-01 for the Steakhouse USDC vault: Kamino
 * published 3.943%, the SDK under its nominal setting computed 3.936%, and under a measured 214 ms
 * slot it had computed 9.38%.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  KAMINO_VAULT_APY_AGREEMENT_TOLERANCE, KAMINO_VAULT_METRICS_BASE, agreedKaminoVaultApyPct, fetchKaminoVaultPublishedApyPct,
} from "../../wallet/kaminoVaultApy";
import type { FixtureCheck } from "./fixtureCheck";

const VAULT = "HDsayqAsDWy3QvANGqh2yNraqcD8Fnjgh73Mhb3WRS5E";

export async function runKaminoVaultApyFixtureChecks(): Promise<FixtureCheck[]> {
  const checks: FixtureCheck[] = [];
  const add = (name: string, pass: boolean, detail: string) => checks.push({ name, pass, detail });

  add("KV-1: a vault row shows Kamino's published APY only when the SDK's figure agrees with it — otherwise no APY at all, never one of the two", (() =>
    agreedKaminoVaultApyPct(3.943, 3.936) === 3.943 && KAMINO_VAULT_APY_AGREEMENT_TOLERANCE === 0.10 &&
    // Within 10% of the published figure, either side.
    agreedKaminoVaultApyPct(3.943, 3.6) === 3.943 && agreedKaminoVaultApyPct(3.943, 4.3) === 3.943 &&
    // The SDK's figure under a measured slot (9.38%) — the bug this replaces — and a feed gone wrong the other way.
    agreedKaminoVaultApyPct(3.943, 9.38) === undefined && agreedKaminoVaultApyPct(9.38, 3.936) === undefined &&
    agreedKaminoVaultApyPct(3.943, 3.5) === undefined && agreedKaminoVaultApyPct(3.943, 4.4) === undefined &&
    // Either source missing or implausible: nothing.
    agreedKaminoVaultApyPct(null, 3.936) === undefined && agreedKaminoVaultApyPct(3.943, null) === undefined && agreedKaminoVaultApyPct(undefined, undefined) === undefined &&
    agreedKaminoVaultApyPct(Number.NaN, 3.936) === undefined && agreedKaminoVaultApyPct(3.943, Number.NaN) === undefined &&
    agreedKaminoVaultApyPct(0, 0) === undefined && agreedKaminoVaultApyPct(80, 80) === undefined && agreedKaminoVaultApyPct(-3, -3) === undefined
  )(), "agreement");

  {
    const asked: Array<{ url: string; method: string | undefined }> = [];
    // Typed without the browser's own request / response types: this suite also runs where they are not available.
    const respond = (status: number, body: unknown): typeof fetch => (async (url: unknown, init?: { method?: string }) => { asked.push({ url: String(url), method: init?.method }); return { ok: status >= 200 && status < 300, status, json: async () => body }; }) as unknown as typeof fetch;
    const published = await fetchKaminoVaultPublishedApyPct(VAULT, respond(200, { apy: "0.0396", apyActual: "0.039434", apy7d: "0.0387" }));
    const noActual = await fetchKaminoVaultPublishedApyPct(VAULT, respond(200, { apy: "0.0396" }));
    const percentNotRatio = await fetchKaminoVaultPublishedApyPct(VAULT, respond(200, { apyActual: "3.94" }));
    const zero = await fetchKaminoVaultPublishedApyPct(VAULT, respond(200, { apyActual: "0" }));
    const down = await fetchKaminoVaultPublishedApyPct(VAULT, respond(503, {}));
    const garbage = await fetchKaminoVaultPublishedApyPct(VAULT, respond(200, null));
    const offline = await fetchKaminoVaultPublishedApyPct(VAULT, (async () => { throw new Error("offline"); }) as typeof fetch);
    add("KV-2: the published figure is Kamino's own “actual” APY for that exact vault — and anything unreadable is no figure", (
      published !== null && Math.abs(published - 3.9434) < 1e-9 &&
      asked[0].url === `${KAMINO_VAULT_METRICS_BASE}/${VAULT}/metrics` && asked[0].method === "GET" && KAMINO_VAULT_METRICS_BASE.endsWith("/kvaults") &&
      noActual === null && percentNotRatio === null && zero === null && down === null && garbage === null && offline === null
    ), "published figure");
  }

  add("KV-3: the vault reader no longer feeds the SDK a measured slot duration, and no longer vanishes when that measurement is refused", (() => {
    const source = readFileSync(join(process.cwd(), "src", "wallet/kaminoVaults.ts"), "utf8");
    const code = source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
    return /new klend\.KaminoVaultClient\(rpc, NOMINAL_SLOT_MS\)/.test(code) &&
      !/measureSlotDurationLive|measuredSlotDurationMs|Refusing to substitute/.test(code) &&
      /apy = agreedKaminoVaultApyPct\(published, Number\(apys\.netAPY\) \* 100\);/.test(code) &&
      // The nominal setting is named and explained, not a bare number in this file.
      !/=\s*500\b/.test(code) && /its scaling factor is 1/.test(source) && /not a claim about how long a slot takes/.test(source);
  })(), "reader");

  return checks;
}
