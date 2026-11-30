/**
 * stakeActivation.fixtures — how much of a stake account is effective, warming up or cooling down is
 * DERIVED from the account's delegation and the cluster's StakeHistory, the way the validator does it.
 *
 * The RPC method that used to answer this (getStakeActivation) was removed; on 2026-11-30 every stake
 * account read as "unresolved" because of it, and no in-app Unstake could be offered.
 *
 * SA-1 uses a real account read that day: 5,611,876,316 lamports, rent reserve 2,282,880, delegated
 * 5,608,179,711 since epoch 996, never deactivated, read at epoch 1101.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { NEW_RATE_FIRST_EPOCH, ORIGINAL_WARMUP_COOLDOWN_RATE, STAKE_HISTORY_SYSVAR_ADDRESS, WARMUP_COOLDOWN_RATE, deriveStakeActivation, parseStakeHistory, type ClusterStake } from "../../wallet/stakeActivation";
import type { FixtureCheck } from "./fixtureCheck";

const NEVER = "18446744073709551615";
const NOW = 1101;
const SOL = 1_000_000_000;
/** A quiet cluster: 400M SOL effective, a little moving each epoch — well inside the 9% limit. */
const quiet = (over: Record<number, Partial<ClusterStake>> = {}): Map<number, ClusterStake> => {
  const m = new Map<number, ClusterStake>();
  for (let e = NOW - 511; e <= NOW - 1; e++) m.set(e, { effective: 400_000_000 * SOL, activating: 2_000_000 * SOL, deactivating: 2_000_000 * SOL, ...(over[e] ?? {}) });
  return m;
};
const account = (stake: number, activationEpoch: number | string, deactivationEpoch: number | string, extra = 1_000_000) => ({
  delegation: { stake: String(stake), activationEpoch: String(activationEpoch), deactivationEpoch: String(deactivationEpoch) },
  accountLamports: stake + 2_282_880 + extra,
  rentExemptReserveLamports: "2282880",
});

export function runStakeActivationFixtureChecks(): FixtureCheck[] {
  const checks: FixtureCheck[] = [];
  const add = (name: string, pass: boolean, detail: string) => checks.push({ name, pass, detail });
  const derive = (a: ReturnType<typeof account>, history: Map<number, ClusterStake> | null = quiet(), epoch: number | null = NOW) =>
    deriveStakeActivation({ ...a, currentEpoch: epoch, stakeHistory: history });

  add("SA-1: stake delegated long ago and never deactivated is ACTIVE for its whole delegation — the real account that read as “unresolved”", (() => {
    const real = deriveStakeActivation({
      delegation: { stake: "5608179711", activationEpoch: "996", deactivationEpoch: NEVER },
      accountLamports: 5_611_876_316, rentExemptReserveLamports: "2282880", currentEpoch: NOW, stakeHistory: quiet(),
    });
    // Older than the 512-epoch history: nothing to walk, fully effective.
    const ancient = derive(account(10 * SOL, 300, NEVER));
    return real?.state === "active" && real.activeLamports === 5_608_179_711 &&
      // What sits above the delegation and the rent reserve (rewards paid outside the stake) is the inactive part.
      real.inactiveLamports === 5_611_876_316 - 5_608_179_711 - 2_282_880 && real.inactiveLamports === 1_413_725 &&
      ancient?.state === "active" && ancient.activeLamports === 10 * SOL && ancient.inactiveLamports === 1_000_000;
  })(), "active");

  add("SA-2: a stake made this epoch is ACTIVATING — none of it is effective yet — and is fully active from the next epoch on a quiet cluster", (() => {
    const today = derive(account(5 * SOL, NOW, NEVER));
    const yesterday = derive(account(5 * SOL, NOW - 1, NEVER));
    const future = derive(account(5 * SOL, NOW + 3, NEVER));
    return today?.state === "activating" && today.activeLamports === 0 && today.inactiveLamports === 5 * SOL + 1_000_000 &&
      yesterday?.state === "active" && yesterday.activeLamports === 5 * SOL &&
      future?.state === "inactive" && future.activeLamports === 0;
  })(), "activating");

  add("SA-3: when the whole cluster is warming up more than 9% of its stake, a stake takes several epochs — as the validator computes it, not “activated last epoch, so active”", (() => {
    // 100M SOL activating into a 400M SOL cluster: only 9% of 400M = 36M becomes effective per epoch.
    const crowded = quiet({ [NOW - 1]: { activating: 100_000_000 * SOL } });
    const one = derive(account(1_000 * SOL, NOW - 1, NEVER), crowded);
    // Our share of the newly effective stake: 1,000 / 100,000,000 of 36,000,000 SOL = 360 SOL.
    const expected = Math.trunc((1_000 * SOL / (100_000_000 * SOL)) * (400_000_000 * SOL * WARMUP_COOLDOWN_RATE));
    // Two crowded epochs: 360 SOL, then the remaining 640 over the next epoch's activating stake.
    const twoEpochs = quiet({ [NOW - 2]: { activating: 100_000_000 * SOL }, [NOW - 1]: { activating: 100_000_000 * SOL } });
    const two = derive(account(1_000 * SOL, NOW - 2, NEVER), twoEpochs);
    return one?.state === "activating" && one.activeLamports === expected && Math.abs(expected - 360 * SOL) < 10 &&
      one.inactiveLamports === 1_000 * SOL - expected + 1_000_000 &&
      two?.state === "activating" && two.activeLamports > 360 * SOL && two.activeLamports < 1_000 * SOL &&
      WARMUP_COOLDOWN_RATE === 0.09;
  })(), "limited warm-up");

  add("SA-4: unstaked this epoch is DEACTIVATING and still fully effective; from the next epoch on a quiet cluster it is INACTIVE and can be withdrawn", (() => {
    const today = derive(account(5 * SOL, 900, NOW));
    const yesterday = derive(account(5 * SOL, 900, NOW - 1));
    const longAgo = derive(account(5 * SOL, 300, 400));
    // Staked and unstaked within one epoch: it never became effective.
    const sameEpoch = derive(account(5 * SOL, NOW - 4, NOW - 4));
    return today?.state === "deactivating" && today.activeLamports === 5 * SOL && today.inactiveLamports === 1_000_000 &&
      yesterday?.state === "inactive" && yesterday.activeLamports === 0 && yesterday.inactiveLamports === 5 * SOL + 1_000_000 &&
      longAgo?.state === "inactive" && longAgo.activeLamports === 0 &&
      sameEpoch?.state === "inactive" && sameEpoch.activeLamports === 0;
  })(), "deactivating");

  add("SA-5: when the whole cluster is cooling down more than 9% of its stake, an unstake takes several epochs — the part still effective is still DEACTIVATING", (() => {
    const crowded = quiet({ [NOW - 1]: { deactivating: 100_000_000 * SOL } });
    const one = derive(account(1_000 * SOL, 900, NOW - 1), crowded);
    const left = 1_000 * SOL - Math.trunc((1_000 * SOL / (100_000_000 * SOL)) * (400_000_000 * SOL * WARMUP_COOLDOWN_RATE));
    return one?.state === "deactivating" && one.activeLamports === left && Math.abs(left - 640 * SOL) < 10 && one.inactiveLamports === 1_000 * SOL - left + 1_000_000;
  })(), "limited cool-down");

  add("SA-6: nothing is invented — a missing input, an unreadable history, or a transition this module has not verified the rate for is UNRESOLVED", (() => {
    const good = account(5 * SOL, NOW - 1, NEVER);
    // A stake that began warming up in a SATURATED epoch before the 9% rate is known to apply: the two
    // possible rates give different answers, so there is none.
    const saturatedEarly = new Map<number, ClusterStake>([[650, { effective: 400_000_000 * SOL, activating: 100_000_000 * SOL, deactivating: 0 }]]);
    const parsed = parseStakeHistory([{ epoch: 1100, stakeHistory: { effective: 400_000_000 * SOL, activating: 5, deactivating: 7 } }, { epoch: 1099, stakeHistory: { effective: "399000000000000000", activating: "1", deactivating: "2" } }]);
    return derive(good, null) === null && derive(good, quiet(), null) === null &&
      deriveStakeActivation({ delegation: null, accountLamports: 1, rentExemptReserveLamports: 1, currentEpoch: NOW, stakeHistory: quiet() }) === null &&
      derive({ ...good, delegation: { ...good.delegation, stake: "five" } }) === null && derive({ ...good, delegation: { ...good.delegation, activationEpoch: "" } }) === null &&
      derive({ ...good, accountLamports: Number.NaN }) === null && derive({ ...good, rentExemptReserveLamports: "-1" }) === null &&
      NEW_RATE_FIRST_EPOCH === 700 && ORIGINAL_WARMUP_COOLDOWN_RATE === 0.25 && derive(account(1_000 * SOL, 650, NEVER), saturatedEarly, 651) === null &&
      // The same early epoch on a quiet cluster: both rates agree (fully effective after one epoch), so it resolves —
      // a stake made a year ago and never touched is not left "unresolved" on a technicality.
      derive(account(1_000 * SOL, 650, NEVER))?.state === "active" && derive(account(1_000 * SOL, 650, NEVER))?.activeLamports === 1_000 * SOL &&
      derive(account(1_000 * SOL, 620, 660))?.state === "inactive" &&
      // A bootstrap delegation (activation epoch = u64::MAX) is effective from the start.
      derive(account(5 * SOL, NEVER, NEVER))?.state === "active" &&
      parsed !== null && parsed.size === 2 && parsed.get(1100)?.deactivating === 7 && parsed.get(1099)?.effective === 399_000_000 * SOL &&
      parseStakeHistory([]) === null && parseStakeHistory(null) === null && parseStakeHistory([{ epoch: 5 }]) === null && parseStakeHistory([{ epoch: "x", stakeHistory: { effective: 1, activating: 1, deactivating: 1 } }]) === null &&
      STAKE_HISTORY_SYSVAR_ADDRESS === "SysvarStakeHistory1111111111111111111111111";
  })(), "unresolved");

  add("SA-7: the wallet reader derives activation itself — it no longer asks the RPC for a method that does not exist", (() => {
    const reader = readFileSync(join(process.cwd(), "src", "wallet/protocolPositions.ts"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
    return !/getStakeActivation/.test(reader) && /deriveStakeActivation\(\{/.test(reader) && /getParsedAccountInfo\(new PublicKey\(STAKE_HISTORY_SYSVAR_ADDRESS\)\)/.test(reader);
  })(), "reader");

  return checks;
}
