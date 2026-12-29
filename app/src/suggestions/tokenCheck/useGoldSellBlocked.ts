/**
 * useGoldSellBlocked — does our server's sale test say right now that PAXG cannot be sold ("Can't sell")? The test is a real
 * Jupiter quote of about $50 of PAXG for USDC, at most once a minute (owner, 2026-12-29; CoinGecko's flag before that, which never answered for PAXG).
 *
 * While it says so PAXG is not bought: not by the monthly plan, not by "Buy PAXG" (owner, 2026-12-28: "yes, pause PAXG purchases
 * while Can't sell shows"; GOLD_SELL_BLOCKED_RECORD in wallet/goldClass.ts). The very answer the Portfolio's token check shows,
 * from the same server route, asked for the one mint — also for a user who holds none yet. Asked again with every wallet read.
 *
 * NO ANSWER PAUSES NOTHING: the pause follows the warning. The last answer stands until another one comes, so a failed read
 * — of the token check, or of the sale test alone (the record then says null) — neither starts nor ends it. With `enabled` false (the purchase button is off, or the user has RWA off) nothing is asked.
 */
import { useEffect, useState } from "react";
import { APPROVED_GOLD_MINT } from "../../wallet/goldClass";
import { fetchTokenChecks } from "./tokenCheckClient";
import { TOKEN_CHECK_ENABLED, type TokenCheckFacts } from "./tokenCheckContracts";

/** PURE. The last answer stands when there is no new one. */
export function goldSellBlockedFrom(answer: ReadonlyMap<string, TokenCheckFacts> | null, before: boolean): boolean {
  const facts = answer?.get(APPROVED_GOLD_MINT);
  return facts && facts.honeypot != null ? facts.honeypot : before;
}

export function useGoldSellBlocked(enabled: boolean, readAtMs: number | null): boolean {
  const [blocked, setBlocked] = useState(false);
  const ask = enabled && TOKEN_CHECK_ENABLED && readAtMs != null;
  useEffect(() => {
    if (!ask) return;
    const controller = new AbortController();
    void fetchTokenChecks([APPROVED_GOLD_MINT], { signal: controller.signal }).then((m) => {
      if (!controller.signal.aborted) setBlocked((before) => goldSellBlockedFrom(m, before));
    });
    return () => controller.abort();
  }, [ask, readAtMs]);
  return ask && blocked;
}
