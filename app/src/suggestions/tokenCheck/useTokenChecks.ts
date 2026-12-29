/**
 * useTokenChecks — the token-check facts for the wallet rows on screen, by mint.
 *
 * Asks our server once per distinct set of tokens (most valuable first, at most TOKEN_CHECK_MAX_MINTS). Demo Mode
 * never asks: it reads the real facts recorded for its tokens (demoTokenChecks.ts). With the app switch off it
 * returns an empty map and makes no request.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import type { WalletPosition } from "../../wallet/walletPosition";
import { TOKEN_CHECK_ENABLED, TOKEN_CHECK_MAX_MINTS, type TokenCheckFacts } from "./tokenCheckContracts";
import { tokenCheckSubject } from "./tokenCheckRules";
import { fetchTokenChecks } from "./tokenCheckClient";
import { DEMO_TOKEN_CHECKS } from "./demoTokenChecks";

const EMPTY: ReadonlyMap<string, TokenCheckFacts> = new Map();
const NONE: ReadonlySet<string> = new Set();
const DEMO: ReadonlyMap<string, TokenCheckFacts> = new Map(DEMO_TOKEN_CHECKS.map((f) => [f.mint, f]));

/** The mints to ask about, most valuable first. Exported for the fixture checks. */
export function tokenCheckMints(positions: readonly WalletPosition[]): string[] {
  const seen = new Set<string>();
  return [...positions]
    .sort((a, b) => (b.valueUsd ?? -1) - (a.valueUsd ?? -1))
    .map((p) => tokenCheckSubject(p)?.mint)
    .filter((m): m is string => typeof m === "string")
    .filter((m) => (seen.has(m) ? false : (seen.add(m), true)))
    .slice(0, TOKEN_CHECK_MAX_MINTS);
}

export interface TokenChecks {
  facts: ReadonlyMap<string, TokenCheckFacts>;
  /** The tokens asked about that got no answer (our server failed, or left them out). Empty while the read is still going. */
  unanswered: ReadonlySet<string>;
  /** Asks our server again (the drawer's Try Again). */
  retry: () => void;
  /** A retry is on its way: what was shown stays until its answer comes. */
  retrying: boolean;
}

export function useTokenChecks(positions: readonly WalletPosition[], opts: { demo?: boolean } = {}): TokenChecks {
  const mints = useMemo(() => (TOKEN_CHECK_ENABLED ? tokenCheckMints(positions) : []), [positions]);
  const key = mints.join(",");
  const [facts, setFacts] = useState<ReadonlyMap<string, TokenCheckFacts>>(EMPTY);
  const [settledKey, setSettledKey] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [settledAttempt, setSettledAttempt] = useState(0);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  const unanswered = useMemo(() => (key.length > 0 && settledKey === key ? new Set(key.split(",").filter((m) => !facts.has(m))) : NONE), [key, settledKey, facts]);

  useEffect(() => {
    if (opts.demo || key.length === 0) return;
    const controller = new AbortController();
    void fetchTokenChecks(key.split(","), { signal: controller.signal }).then((m) => {
      if (controller.signal.aborted) return;
      setFacts(m ?? EMPTY);
      setSettledKey(key);
      setSettledAttempt(attempt);
    });
    return () => controller.abort();
  }, [key, opts.demo, attempt]);

  if (!TOKEN_CHECK_ENABLED) return { facts: EMPTY, unanswered: NONE, retry, retrying: false };
  return opts.demo ? { facts: DEMO, unanswered: NONE, retry, retrying: false } : { facts, unanswered, retry, retrying: attempt !== settledAttempt };
}
