/**
 * dismissalRemote.fixtures — dismissed observations kept per wallet, and on a host's server (2026-12-08), so a
 * dismissal follows the wallet to every device. Held here:
 *   DSY-1  each wallet has its own list: one wallet's dismissals never hide another's cards;
 *   DSY-2  a new device loads the wallet's dismissals from the server;
 *   DSY-3  a dismissal made here is sent to the server, with its end time;
 *   DSY-4  what only this browser has is sent when the server is first heard from; nothing is lost either way;
 *   DSY-5  a choice made while the server was still answering wins, and is sent;
 *   DSY-6  a server with no such API → this browser only; one that cannot be reached → kept here, sent later;
 *   DSY-7  no wallet (the prototype, signed out) never asks or tells a server.
 */
import type { FixtureCheck } from "./fixtureCheck";
import {
  dismissSignature, dismissedAt, resetDismissedSuggestions, setDismissalScope, setDismissalsRemote,
  type DismissalEntry, type DismissalStorage, type DismissalsRemote,
} from "../../state/dismissedSuggestions";

const tick = (ms = 5) => new Promise<void>((r) => setTimeout(r, ms));
const DAY = 86_400_000;

function memory(): DismissalStorage {
  const m = new Map<string, string>();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v) };
}

/** A pretend server: a list per wallet. */
function server(initial: Record<string, DismissalEntry[]> = {}, mode: { missing?: boolean; down?: boolean; slowMs?: number } = {}) {
  const st = { byWallet: new Map<string, Map<string, number | null>>(Object.entries(initial).map(([w, list]) => [w, new Map(list.map((e) => [e.signature, e.untilMs]))])), loads: 0, saves: 0 };
  const remote: DismissalsRemote = {
    load: async (scope) => {
      st.loads += 1;
      await tick(mode.slowMs ?? 1);
      if (mode.down) throw new Error("unreachable");
      if (mode.missing) return null;
      return [...(st.byWallet.get(scope) ?? new Map<string, number | null>())].map(([signature, untilMs]) => ({ signature, untilMs }));
    },
    save: async (scope, entry) => {
      st.saves += 1;
      await tick(1);
      if (mode.down) throw new Error("unreachable");
      if (mode.missing) return null;
      if (!st.byWallet.has(scope)) st.byWallet.set(scope, new Map());
      st.byWallet.get(scope)?.set(entry.signature, entry.untilMs);
      return "saved";
    },
  };
  return { st, remote };
}

export async function runDismissalRemoteFixtureChecks(): Promise<FixtureCheck[]> {
  const checks: FixtureCheck[] = [];
  const add = (name: string, pass: boolean, detail: string) => checks.push({ name, pass, detail });
  const now = Date.now();
  const has = (sig: string) => dismissedAt(Date.now()).has(sig);

  try {
    // DSY-1 — per wallet, with no server at all.
    setDismissalsRemote(null);
    setDismissalScope(null);
    resetDismissedSuggestions(memory());
    setDismissalScope("WalletA");
    dismissSignature("po:v1:a");
    setDismissalScope("WalletB");
    const bSeesA = has("po:v1:a");
    dismissSignature("po:v1:b");
    setDismissalScope("WalletA");
    add("DSY-1: each wallet has its own list — one wallet's dismissals never hide another's cards, and each list is kept",
      !bSeesA && has("po:v1:a") && !has("po:v1:b"), "per wallet");

    // DSY-2 — a new device.
    setDismissalScope(null);
    resetDismissedSuggestions(memory());
    let s = server({ WalletC: [{ signature: "po:v1:c", untilMs: now + DAY }, { signature: "po:v1:forever", untilMs: null }] });
    setDismissalsRemote(s.remote);
    setDismissalScope("WalletC");
    const beforeAnswer = has("po:v1:c");
    await tick(20);
    add("DSY-2: a new device loads the wallet's dismissals from the server — timed and permanent — and sends nothing back",
      !beforeAnswer && has("po:v1:c") && has("po:v1:forever") && s.st.loads === 1 && s.st.saves === 0, "new device");

    // DSY-3 — dismissing here.
    dismissSignature("po:v1:new", now + 7 * DAY);
    await tick(20);
    add("DSY-3: a dismissal made here is sent to the server with its end time",
      s.st.byWallet.get("WalletC")?.get("po:v1:new") === now + 7 * DAY && s.st.saves === 1, "sent");

    // DSY-4 — this browser had some before the server was heard from.
    const store = memory();
    setDismissalsRemote(null);
    setDismissalScope(null);
    resetDismissedSuggestions(store);
    setDismissalScope("WalletD");
    dismissSignature("po:v1:local-only");
    setDismissalScope(null);
    s = server({ WalletD: [{ signature: "po:v1:server-only", untilMs: null }] });
    setDismissalsRemote(s.remote);
    setDismissalScope("WalletD");
    await tick(30);
    add("DSY-4: what only this browser has is sent when the server is first heard from; both lists stand afterwards",
      has("po:v1:local-only") && has("po:v1:server-only") && s.st.byWallet.get("WalletD")?.has("po:v1:local-only") === true && s.st.saves === 1, "joined");

    // DSY-5 — a choice made while the server is still answering.
    setDismissalScope(null);
    resetDismissedSuggestions(memory());
    s = server({ WalletE: [{ signature: "po:v1:x", untilMs: now + DAY }] }, { slowMs: 15 });
    setDismissalsRemote(s.remote);
    setDismissalScope("WalletE");
    dismissSignature("po:v1:x", null);
    await tick(60);
    add("DSY-5: a choice made while the server was still answering wins over its older one, and is sent",
      has("po:v1:x") && s.st.byWallet.get("WalletE")?.get("po:v1:x") === null, "latest choice");

    // DSY-6 — no API, and unreachable.
    setDismissalScope(null);
    resetDismissedSuggestions(memory());
    s = server({}, { missing: true });
    setDismissalsRemote(s.remote);
    setDismissalScope("WalletF");
    await tick(20);
    dismissSignature("po:v1:f");
    await tick(20);
    const browserOnly = has("po:v1:f") && s.st.byWallet.size === 0;
    setDismissalScope(null);
    resetDismissedSuggestions(memory());
    s = server({}, { down: true });
    setDismissalsRemote(s.remote);
    setDismissalScope("WalletG");
    dismissSignature("po:v1:g");
    await tick(20);
    add("DSY-6: a server with no such API → this browser only; one that cannot be reached → the dismissal still holds here",
      browserOnly && has("po:v1:g"), "fallbacks");

    // DSY-7 — nobody signed in.
    setDismissalScope(null);
    resetDismissedSuggestions(memory());
    s = server();
    setDismissalsRemote(s.remote);
    dismissSignature("po:v1:anon");
    await tick(20);
    add("DSY-7: with no wallet (the prototype, signed out) nothing is asked of or sent to a server",
      has("po:v1:anon") && s.st.loads === 0 && s.st.saves === 0, "no wallet");
  } finally {
    setDismissalsRemote(null);
    setDismissalScope(null);
    resetDismissedSuggestions(null);
  }
  return checks;
}
