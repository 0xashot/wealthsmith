/**
 * readRetry — one more try for a wallet-read step that came back empty, and a console line saying which step failed
 * (Ashot, 2026-12-13: the Kamino SOL/BTC row sometimes read "Current value could not be verified" for one refresh, and
 * nothing said why).
 *
 * Still FAIL-CLOSED: a step that is empty after its second try stays empty (the row stays unverified); nothing is
 * guessed or carried over from an earlier read. The log line names the step and a category only — never an address,
 * an amount or the RPC URL.
 */

/** Why an attempt gave nothing: it timed out, threw (the error's name only), or answered with nothing usable. */
export type ReadMiss = "timeout" | "empty" | `error:${string}`;

const timeoutOf = <T>(p: Promise<T>, ms: number): Promise<T> =>
  Promise.race([p, new Promise<never>((_, reject) => setTimeout(() => reject(new Error("__timeout__")), ms))]);

async function attempt<T>(run: () => Promise<T | null>, ms: number): Promise<{ value: T } | { miss: ReadMiss }> {
  try {
    const value = await timeoutOf(run(), ms);
    return value == null ? { miss: "empty" } : { value };
  } catch (e) {
    const err = e as Error;
    if (err?.message === "__timeout__") return { miss: "timeout" };
    return { miss: `error:${err?.name || "Error"}` };
  }
}

/**
 * Run `run`; if it gives nothing, wait `pauseMs` and run it once more. The two tries together stay within
 * firstMs + pauseMs + secondMs. `log` receives one line per miss (the caller decides where it goes).
 */
export async function readWithOneRetry<T>(
  step: string,
  run: () => Promise<T | null>,
  opts: {
    firstMs: number; pauseMs: number; secondMs: number; log?: (line: string) => void; cancelled?: () => boolean;
    /** The first try already happened elsewhere (e.g. the price pass) and missed this way: go straight to the retry. */
    firstMiss?: ReadMiss;
  },
): Promise<T | null> {
  const log = opts.log ?? ((line: string) => console.warn(line)); // eslint-disable-line no-console
  const first = opts.firstMiss ? { miss: opts.firstMiss } : await attempt(run, opts.firstMs);
  if ("value" in first) return first.value;
  log(`[wallet read] ${step}: ${first.miss} — trying once more`);
  if (opts.cancelled?.()) return null;
  await new Promise((r) => setTimeout(r, opts.pauseMs));
  if (opts.cancelled?.()) return null;
  const second = await attempt(run, opts.secondMs);
  if ("value" in second) {
    log(`[wallet read] ${step}: ok on the second try`);
    return second.value;
  }
  log(`[wallet read] ${step}: ${second.miss} again — left unverified for this read`);
  return null;
}
